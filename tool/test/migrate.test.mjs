// Migration between the backends (design part 3 §3). `state export` reads the state service through an injected transport
// (no network, no child) and writes its records back out to the in-memory GitHub, or dumps the records and the log as JSON.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { exportState } from '../lib/migrate.mjs';
import { readRecords } from '../lib/state.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles, write } from './helpers.mjs';

// A state service held in memory, seeded with records and an event log; it answers GET /records and GET /events the way
// the real Worker does (records are the packed { data, words } value; events carry a seq). It refuses any write, so the
// test also proves export never writes to the service.
function fakeService({ records = {}, events = [] } = {}) {
  const seen = [];
  const call = (cfg, path, { method = 'GET' } = {}) => {
    seen.push(`${method} ${path}`);
    if (method !== 'GET') throw new Error(`export must not ${method} the service`);
    if (path.endsWith('/records')) return { ...records };
    const m = path.match(/\/events\?after=(\d+)&limit=(\d+)/);
    if (m) { const after = Number(m[1]); const limit = Number(m[2]); return events.filter((e) => e.seq > after).slice(0, limit); }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, seen };
}

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceRepo = () => makeRepo({ ...productFiles(), 'process.json': config(STATE) });

test('state export --to-issue writes the service records into the GitHub issue, data and words', () => {
  const svc = fakeService({ records: {
    roles: { data: { process: 'session_x' }, words: '' },
    'handover-arch': { data: { role: 'arch', generation: 4 }, words: 'Round 2 is open.' },
  } });
  const root = serviceRepo();
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(exportState(ctx, { 'to-issue': true }), 0);
  const { records } = readRecords(gh, ctx.slug);
  assert.deepEqual(records.roles.data, { process: 'session_x' });
  assert.deepEqual(records['handover-arch'].data, { role: 'arch', generation: 4 });
  assert.equal(records['handover-arch'].words, 'Round 2 is open.');
  assert.ok(out.some((l) => l.includes('into issue')));
  assert.ok(gh.s.calls.some((c) => c[0] === 'lock')); // the issue is made and locked, as --create does
});

test('state export --to-issue is re-runnable: a second run rewrites in place and makes no duplicate record', () => {
  const svc = fakeService({ records: { stop: { data: { words: 'halted' }, words: '' } } });
  const root = serviceRepo();
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  exportState(ctx, { 'to-issue': true });
  const firstCount = gh.s.comments.length;
  exportState(ctx, { 'to-issue': true }); // identical content -> writeRecord skips, create finds the issue
  assert.equal(gh.s.comments.length, firstCount);
  assert.equal(gh.s.issues.length, 1);
});

test('state export (no --to-issue) dumps the records and the whole event log as JSON to --out', () => {
  const events = Array.from({ length: 1500 }, (_, i) => ({ seq: i + 1, key: `k${i}`, kind: 'work.waiting', body: { ref: `r${i}` } }));
  const svc = fakeService({ records: { round: { data: { tranche: 't3' }, words: '' } }, events });
  const root = serviceRepo();
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  const file = join(mkdtempSync(join(tmpdir(), 'p4-export-')), 'dump.json');
  assert.equal(exportState(ctx, { out: file }), 0);
  const dump = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(dump.product, 'proddy');
  assert.deepEqual(dump.records.round.data, { tranche: 't3' });
  assert.equal(dump.events.length, 1500); // paged past the 1000 limit
  assert.equal(dump.events[1499].seq, 1500);
  assert.equal(gh.s.issues.length, 0); // a backup touches no GitHub
  assert.ok(out.some((l) => l.includes('1500 event(s)')));
});

test('state export fails plainly when no state service is configured', () => {
  const root = makeRepo(productFiles()); // process.json names no state service
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh, { serviceCall: fakeService().call });
  assert.throws(() => exportState(ctx, { 'to-issue': true }), /state/i);
});

test('state export --to-issue refuses when the service holds no records', () => {
  const svc = fakeService({ records: {} });
  const root = serviceRepo();
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.throws(() => exportState(ctx, { 'to-issue': true }), /no records/);
});
