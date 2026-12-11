// Migration between the backends (design part 3 §3). `state export` reads the state service through an injected transport
// (no network, no child) and writes its records back out to the in-memory GitHub, or dumps the records and the log as JSON.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { exportState, importState, jobFactEvents, reconcileState } from '../lib/migrate.mjs';
import { PRODUCT_RECORDS, create, readRecords, writeRecord } from '../lib/state.mjs';
import { block } from '../lib/github.mjs';
import { jobKey } from '../lib/jobevents.mjs';
import { JOB_MARK, RECORD_MARK } from '../lib/round.mjs';
import { TEST_MARK } from '../lib/testrecord.mjs';
import { git } from '../lib/util.mjs';
import { config, converted, ctxFor, fakeGitHub, makeRepo, productFiles, write } from './helpers.mjs';
import { apply, initial } from '../../service/src/reducer.mjs';

// A state service held in memory, seeded with records and an event log; it answers GET /records and GET /events the way
// the real Worker does (records are the packed { data, words } value; events carry a seq). It refuses any write, so the
// test also proves export never writes to the service.
function fakeService({ records = {}, events = [] } = {}) {
  const seen = [];
  const call = (cfg, path, { method = 'GET' } = {}) => {
    seen.push(`${method} ${path}`);
    if (method !== 'GET') throw new Error(`export must not ${method} the service`);
    if (path.split('?')[0].endsWith('/records')) return { ...records };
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

// A state service that enforces what the real Worker enforces for a replay: idempotency by key (a key reused with the
// same body is a duplicate; with a different body, a 409), and time order (an imported event older than the newest is a
// 409). So a test that passes proves import sent its events in ascending time order.
// It folds what it takes with the service's own reducer and answers GET /state with it, as the Worker does; `seed` events go
// in first, as a log the store already holds.
function fakeImportService({ seed = [] } = {}) {
  const byKey = new Map();
  const records = {};
  const posted = [];
  const s = initial();
  let lastAt = null;
  let seq = 0;
  const take = (body) => {
    const hash = JSON.stringify([body.kind, body.body, body.actor ?? null]);
    if (byKey.has(body.key)) {
      if (byKey.get(body.key) !== hash) throw new Error(`the state service answered 409: key ${body.key} was used for a different event`);
      return { seq, at: body.at, duplicate: true };
    }
    if (body.at && lastAt && body.at < lastAt) throw new Error(`the state service answered 409: an event at ${body.at} is older than the newest (${lastAt})`);
    byKey.set(body.key, hash);
    seq += 1;
    const at = body.at || lastAt || '2026-11-01T00:00:00Z';
    lastAt = at;
    if (body.kind === 'record.put') records[body.body.key] = body.body.data;
    apply(s, { seq, key: body.key, at, kind: body.kind, actor: body.actor ?? null, body: body.body });
    return { seq, at: body.at, duplicate: false };
  };
  for (const e of seed) take(e);
  const call = (cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && path.endsWith('/events')) { posted.push(body); return take(body); }
    if (method === 'GET' && path.split('?')[0].endsWith('/records')) return { ...records };
    if (method === 'GET' && path.endsWith('/state')) return JSON.parse(JSON.stringify(s));
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted, records };
}

// A state service reached with an ordinary WRITER key (not an import key), as a real proxy-injected key is: it refuses any
// event that carries its own time with the real Worker's 403, and stamps the time itself when none is given. It records
// only the events it accepts, so `posted` holds exactly what landed.
function fakeWriterService() {
  const byKey = new Map();
  const records = {};
  const posted = [];
  let seq = 0;
  const call = (cfg, path, { method = 'GET', body } = {}) => {
    if (method === 'POST' && path.endsWith('/events')) {
      if (body.at) throw new Error('the state service answered 403: only an import key may give an event its time; the object stamps it');
      posted.push(body);
      const hash = JSON.stringify([body.kind, body.body, body.actor ?? null]);
      if (byKey.has(body.key)) {
        if (byKey.get(body.key) !== hash) throw new Error('the state service answered 409: a key was used for a different event');
        return { seq, at: 'svc-now', duplicate: true };
      }
      byKey.set(body.key, hash);
      seq += 1;
      if (body.kind === 'record.put') records[body.body.key] = body.body.data;
      return { seq, at: 'svc-now', duplicate: false };
    }
    if (method === 'GET' && path.split('?')[0].endsWith('/records')) return { ...records };
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted, records };
}

// A product with two converted modules, a merged job (with a passing test record) and an open job, the GitHub shared-state
// issue made with its records, and process.json naming the state service.
function importRepo() {
  const root = makeRepo({
    'process.json': config({ state: { url: 'https://svc.example', product: 'proddy' }, slots: { default: 8, share: 2 } }),
    'process/modules/order.txt': 'dates\norders\n',
    'process/modules/dates.json': { name: 'dates', files: ['src/dates/'], tests: ['test/dates/'], uses: [] },
    'process/modules/orders.json': { name: 'orders', files: ['src/orders/'], tests: ['test/orders/'], uses: ['dates'] },
    'process/modules/dates.md': '- **R1** [met] one\n',
    'process/modules/orders.md': '- **R1** [met] one\n',
  });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']); // merged conversion PRs job/dates.1, job/orders.1
  const { issue, records } = create(gh, 'o/product', PRODUCT_RECORDS, () => {});
  writeRecord(gh, 'o/product', issue, records, 'roles', { process: 'session_p', arch: 'session_a' }, '');
  // a merged ordinary job for dates, with a passing test record
  const d2 = gh.createPR('o/product', { head: 'job/dates.2', base: 'tranche', title: 'dates 2', draft: false });
  Object.assign(d2, { created_at: '2026-11-10T00:00:00Z', state: 'closed', merged_at: '2026-11-10T01:00:00Z' });
  gh.addComment('o/product', d2.number, block(JOB_MARK, { module: 'dates', kind: 'ordinary', work: ['R1'] }));
  gh.addComment('o/product', d2.number, block(TEST_MARK, { commit: 'h'.repeat(40), scope: 'whole module', modules: ['dates'], passed: 3, failed: 0, result: 'pass', written: '2026-11-10T00:30Z' }));
  // an open job for orders
  const o2 = gh.createPR('o/product', { head: 'job/orders.2', base: 'tranche', title: 'orders 2', draft: false });
  Object.assign(o2, { created_at: '2026-11-12T00:00:00Z' });
  return { root, gh };
}

test('state import loads the records, the module list (converted) and each job PR fact, in time order', () => {
  const svc = fakeImportService();
  const { root, gh } = importRepo();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(importState(ctx, {}), 0);
  const kinds = svc.posted.map((e) => e.kind);
  // module list, four job.opened (two conversions + two live), three job.merged, and every record. A terminal PR's comments
  // (its test/block/kind detail) are not read — those facts are all on the PR object — save one: the newest merged job of a
  // converted module with no work and no job open, whose test record is the module's standing pass (simulator G6 b). So one
  // job.tests: dates.2's pass, right after its merge; orders has its job open, so none for it. The one open PR (orders.2)
  // emits a job.kind (its kind on its own separate key); the terminal PRs emit none.
  assert.equal(kinds.filter((k) => k === 'module.declared').length, 1);
  assert.equal(kinds.filter((k) => k === 'job.opened').length, 4);
  assert.equal(kinds.filter((k) => k === 'job.merged').length, 3);
  assert.equal(kinds.filter((k) => k === 'job.kind').length, 1);
  const d2 = gh.s.prs.find((p) => p.head.ref === 'job/dates.2').number;
  const tests = svc.posted.filter((e) => e.kind === 'job.tests');
  assert.deepEqual(tests.map((e) => e.body), [{ pr: d2, passed: true, count: 3, cause: 'unknown', ran_at: '2026-11-10T00:30Z' }]);
  assert.equal(tests[0].key, jobKey('tests', d2, `${'h'.repeat(40)}:2026-11-10T00:30Z:pass:0`)); // the live send's key
  const i = svc.posted.indexOf(tests[0]);
  assert.deepEqual([svc.posted[i - 1].kind, svc.posted[i - 1].body], ['job.merged', { pr: d2 }]);
  assert.equal(kinds.filter((k) => k === 'record.put').length, PRODUCT_RECORDS.length);
  // the module list carries each module's converted state, worked out from the merged conversion jobs
  const mod = svc.posted.find((e) => e.kind === 'module.declared');
  assert.deepEqual(mod.body.modules.map((m) => [m.name, m.converted]), [['dates', true], ['orders', true]]);
  // the records round-trip, data and words: the roles record is there
  assert.deepEqual(svc.records.roles.data, { process: 'session_p', arch: 'session_a' });
  // every event carried a time and they were sent in nondecreasing order (the fake would have thrown otherwise)
  const ats = svc.posted.map((e) => e.at);
  assert.ok(ats.every(Boolean));
  assert.deepEqual(ats, [...ats].sort());
  // the module list is first, a record is last
  assert.equal(svc.posted[0].kind, 'module.declared');
  assert.equal(svc.posted.at(-1).kind, 'record.put');
  assert.ok(out.some((l) => l.includes('new event(s)')));
});

test('state import falls back to service-stamped time on the writer-key 403, keeping fold order', () => {
  const svc = fakeWriterService(); // refuses an event that carries its own time (no import key here)
  const { root, gh } = importRepo();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(importState(ctx, {}), 0); // succeeds despite the 403 on each stamped attempt
  // every event landed, and none carried a time — the service stamped each
  assert.ok(svc.posted.length > 0);
  assert.ok(svc.posted.every((e) => e.at == null));
  // the same facts as a stamped import: the module list, four job.opened, three job.merged, every record
  const kinds = svc.posted.map((e) => e.kind);
  assert.equal(kinds.filter((k) => k === 'module.declared').length, 1);
  assert.equal(kinds.filter((k) => k === 'job.opened').length, 4);
  assert.equal(kinds.filter((k) => k === 'job.merged').length, 3);
  assert.equal(kinds.filter((k) => k === 'record.put').length, PRODUCT_RECORDS.length);
  // fold order preserved: the events were SENT in time order (module list first, a record last)
  assert.equal(svc.posted[0].kind, 'module.declared');
  assert.equal(svc.posted.at(-1).kind, 'record.put');
  // the records round-tripped, and the fallback was announced
  assert.deepEqual(svc.records.roles.data, { process: 'session_p', arch: 'session_a' });
  assert.ok(out.some((l) => /service stamp/.test(l)));
  assert.ok(out.some((l) => l.includes('new event(s)')));
});

test('jobFactEvents reads comments only for open job PRs; terminal PRs yield opened + merged/closed from the PR object', () => {
  const gh = fakeGitHub();
  // An open job PR carries its live detail in comments: a job block (kind/session), a test record, a blocked record.
  gh.addComment('o/product', 12, block(JOB_MARK, { module: 'orders', kind: 'told', session: 'session_z' }));
  gh.addComment('o/product', 12, block(TEST_MARK, { commit: 'h'.repeat(40), result: 'pass', passed: 5, written: '2026-11-12T00:30Z' }));
  gh.addComment('o/product', 12, block(RECORD_MARK, { blocked: { by: 'dates', why: 'needs dates' } }));
  const prs = [
    { number: 10, state: 'closed', created_at: '2026-11-10T00:00:00Z', merged_at: '2026-11-10T01:00:00Z', head: { ref: 'job/dates.2' } }, // merged
    { number: 11, state: 'closed', created_at: '2026-11-11T00:00:00Z', closed_at: '2026-11-11T02:00:00Z', head: { ref: 'job/dates.3' } }, // closed, unmerged
    { number: 12, state: 'open', created_at: '2026-11-12T00:00:00Z', head: { ref: 'job/orders.2' } }, // open
    { number: 13, state: 'open', created_at: '2026-11-13T00:00:00Z', head: { ref: 'drop/tranche' } }, // not a job: skipped before any read
  ];
  const read = [];
  const ctx = { slug: 'o/product', gh: { ...gh, comments: (slug, n) => { read.push(n); return gh.comments(slug, n); } } };
  const events = jobFactEvents(ctx, { prs });
  // only the open job PR's comments are read; the merged, the closed and the non-job PRs are not
  assert.deepEqual(read, [12]);
  const byKey = Object.fromEntries(events.map((e) => [e.key, e]));
  // the merged terminal PR: the canonical opened {pr, module} + merged {pr}, under the shared idempotency keys, no comments;
  // a terminal PR emits no job.kind (its kind is irrelevant; the live-sent job.kind from when it was open persists)
  assert.deepEqual(byKey[jobKey('opened', 10)].body, { pr: 10, module: 'dates' });
  assert.deepEqual(byKey[jobKey('merged', 10)].body, { pr: 10 });
  assert.ok(!byKey[jobKey('kind', 10)]); // no job.kind for a terminal PR
  assert.ok(!byKey[jobKey('tests', 10, 'h'.repeat(40))]); // historical test detail is not re-read for a terminal PR
  // the closed-unmerged terminal PR: canonical opened + closed, under the shared keys, and no job.kind
  assert.ok(byKey[jobKey('opened', 11)]);
  assert.deepEqual(byKey[jobKey('closed', 11)].body, { pr: 11 });
  assert.ok(!byKey[jobKey('merged', 11)]);
  assert.ok(!byKey[jobKey('kind', 11)]);
  // the open job PR: the canonical opened {pr, module}, its kind on its own separate job.kind key, plus its test and
  // blocked records from its comments. Import/reconcile send no job.starter (GitHub carries no session info).
  assert.deepEqual(byKey[jobKey('opened', 12)].body, { pr: 12, module: 'orders' });
  assert.deepEqual(byKey[jobKey('kind', 12)].body, { pr: 12, kind: 'told' });
  assert.ok(!byKey[jobKey('starter', 12)]);
  // the test record carries no cause, so the emitted job-fact defaults it to unknown (PR 1 plumbing)
  // keyed by the run (commit, written minute, result, failed runs), ran_at naming it
  assert.deepEqual(byKey[jobKey('tests', 12, `${'h'.repeat(40)}:2026-11-12T00:30Z:pass:0`)].body, { pr: 12, passed: true, count: 5, cause: 'unknown', ran_at: '2026-11-12T00:30Z' });
  assert.deepEqual(byKey[jobKey('blocked', 12, '2026-11-20T10:00:00Z')].body, { pr: 12, by: 'dates', why: 'needs dates' });
  // the non-job PR yields nothing
  assert.ok(!events.some((e) => e.body.pr === 13));
});

test('jobFactEvents emits the test record\'s cause when it carries one', () => {
  const gh = fakeGitHub();
  gh.addComment('o/product', 12, block(JOB_MARK, { module: 'orders', kind: 'ordinary' }));
  gh.addComment('o/product', 12, block(TEST_MARK, { commit: 'h'.repeat(40), result: 'fail', passed: 2, cause: 'provider', written: '2026-11-12T00:30Z' }));
  const prs = [{ number: 12, state: 'open', created_at: '2026-11-12T00:00:00Z', head: { ref: 'job/orders.2' } }];
  const ctx = { slug: 'o/product', gh };
  const events = jobFactEvents(ctx, { prs });
  const ev = events.find((e) => e.kind === 'job.tests');
  assert.deepEqual(ev.body, { pr: 12, passed: false, count: 2, cause: 'provider', ran_at: '2026-11-12T00:30Z' });
});

test('state import is re-runnable: a second run sends only duplicates', () => {
  const svc = fakeImportService();
  const { root, gh } = importRepo();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  importState(ctx, {});
  const afterFirst = svc.posted.length;
  out.length = 0;
  importState(ctx, {});
  assert.equal(svc.posted.length, afterFirst * 2); // every event sent again
  assert.ok(out.some((l) => /0 new event\(s\), \d+ already present/.test(l))); // but none recorded anew
});

test('state import fails plainly when no state service is configured', () => {
  const root = makeRepo(productFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  create(gh, 'o/product', PRODUCT_RECORDS, () => {});
  const { ctx } = ctxFor(root, gh, { serviceCall: fakeImportService().call });
  assert.throws(() => importState(ctx, {}), /state/i);
});

test('reconcile sends every job fact with no time, and fills a fact that appeared after an outage', () => {
  const svc = fakeImportService();
  const { root, gh } = importRepo();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(reconcileState(ctx), 0);
  assert.ok(svc.posted.length > 0);
  assert.ok(svc.posted.every((e) => e.at == null)); // GitHub wins without forcing a past time
  assert.ok(svc.posted.every((e) => e.kind.startsWith('job.') || e.kind === 'module.declared')); // PR facts, plus the module-list refresh; no record.put
  assert.equal(svc.posted.filter((e) => e.kind === 'module.declared').length, 1); // one module-list refresh (uses/order/converted)
  assert.ok(out.some((l) => /correction\(s\) sent/.test(l)));
  // a merge happens on the open orders job while the store was out of touch
  const o2 = gh.s.prs.find((p) => p.head.ref === 'job/orders.2');
  Object.assign(o2, { state: 'closed', merged_at: '2026-11-15T00:00:00Z' });
  out.length = 0;
  assert.equal(reconcileState(ctx), 0);
  // exactly the new merge is written; everything else already matched
  assert.ok(out.some((l) => /1 correction\(s\) sent, \d+ already matched/.test(l)));
});

test('reconcile is idempotent: with nothing changed, every fact already matches, and none is sent again', () => {
  const svc = fakeImportService();
  const { root, gh } = importRepo();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  reconcileState(ctx);
  out.length = 0;
  const before = svc.posted.length;
  assert.equal(reconcileState(ctx), 0);
  assert.ok(out.some((l) => /0 correction\(s\) sent, \d+ already matched/.test(l)));
  // the read-only check: only the facts the store's jobs cannot show (the module list, a block) are sent again, each a duplicate
  assert.ok(svc.posted.slice(before).every((e) => !['job.opened', 'job.merged', 'job.closed', 'job.kind', 'job.head', 'job.ready', 'job.tests'].includes(e.kind)), JSON.stringify(svc.posted.slice(before).map((e) => e.kind)));
});

test('X6 (9 Dec): reconcile matches the facts the store holds in their older form, tells a real conflict once and goes on', () => {
  // civicsmith's log holds 634 job.opened events with the job's kind and session in the body, and 47 job.merged with its
  // merger: the form before the v8 split. Re-sent under the same keys in today's form, each was refused (409), so every run
  // ended in some 680 "conflicts" and a real one was lost among them. Here the store holds every job's opening and merge in
  // that older form, and one job's opening under another module (a real difference).
  const { root, gh } = importRepo();
  const jobs = [...gh.s.earlier, ...gh.s.prs].filter((p) => /^job\//.test(p.head.ref));
  const moduleOf = (p) => p.head.ref.match(/^job\/([a-z0-9-]+)[./]/)[1];
  const wrong = jobs[0];
  const seed = [];
  for (const p of jobs) {
    seed.push({ key: jobKey('opened', p.number), kind: 'job.opened', body: { pr: p.number, module: p === wrong ? 'elsewhere' : moduleOf(p), kind: 'ordinary', session: 'S1' } });
    if (p.merged_at) seed.push({ key: jobKey('merged', p.number), kind: 'job.merged', body: { pr: p.number, by: 'ARCH1' } });
  }
  const svc = fakeImportService({ seed });
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  assert.equal(reconcileState(ctx), 1, out.join('\n'));
  const lines = out.filter((l) => /^conflict:/.test(l));
  assert.equal(lines.length, 1, out.join('\n'));
  assert.match(lines[0], new RegExp(`^conflict: job\\.opened of pull request ${wrong.number}: GitHub gives \\{"pr":${wrong.number},"module":"${moduleOf(wrong)}"\\}; the store shows the job of elsewhere`));
  // no older-form fact was sent again; the run went on past the conflict and sent what the store lacked
  assert.ok(!svc.posted.some((e) => (e.kind === 'job.opened' && e.body.pr !== wrong.number) || e.kind === 'job.merged'), JSON.stringify(svc.posted.map((e) => e.key)));
  assert.ok(out.some((l) => /\d+ correction\(s\) sent, \d+ already matched, 1 conflict\(s\)/.test(l)), out.join('\n'));
  // without the real difference, the same store reconciles clean
  const svc2 = fakeImportService({ seed: seed.map((e) => (e.body.module === 'elsewhere' ? { ...e, body: { ...e.body, module: moduleOf(wrong) } } : e)) });
  const c2 = ctxFor(root, gh, { serviceCall: svc2.call });
  assert.equal(reconcileState(c2.ctx), 0, c2.out.join('\n'));
  assert.ok(!c2.out.some((l) => /conflict/.test(l)));
});

test('import then reconcile agree: reconcile matches every fact import wrote (shared keys)', () => {
  const svc = fakeImportService();
  const { root, gh } = importRepo();
  const { ctx, out } = ctxFor(root, gh, { serviceCall: svc.call });
  importState(ctx, {}); // writes job facts (with times), the module list and the records
  out.length = 0;
  reconcileState(ctx); // re-sends the job facts without times; all collapse to duplicates
  assert.ok(out.some((l) => /0 correction\(s\) sent, \d+ already matched/.test(l)));
});

test('PR 8: import and reconcile are the rebuild path — converted from GitHub\'s facts (hasConverted, a drop reverting), no store answer read', () => {
  // The normal path reads the store's build_state (next-job, round-done, finished, round open, open); a rebuild re-derives the
  // store's inputs from GitHub, the ground truth: a drop merged after both conversions reverts them, so the module list declares
  // both unconverted — whatever the store holds. Neither command reads /build-states or /build-plan (the fake refuses them).
  for (const run of [(ctx) => importState(ctx, {}), (ctx) => reconcileState(ctx)]) {
    const svc = fakeImportService();
    const { root, gh } = importRepo();
    const drop = gh.createPR('o/product', { head: 'drop/t3', base: 'tranche', title: 'drop t3', draft: false });
    Object.assign(drop, { state: 'closed', merged_at: '2026-11-11T00:00:00Z', closed_at: '2026-11-11T00:00:00Z' });
    const seen = [];
    const call = (cfg, path, o = {}) => { seen.push(`${o.method || 'GET'} ${path}`); return svc.call(cfg, path, o); };
    const { ctx } = ctxFor(root, gh, { serviceCall: call });
    assert.equal(run(ctx), 0);
    const mod = svc.posted.find((e) => e.kind === 'module.declared');
    assert.deepEqual(mod.body.modules.map((m) => [m.name, m.converted]), [['dates', false], ['orders', false]]);
    assert.ok(!seen.some((p) => /build-(states|plan)/.test(p)), seen.join(', '));
  }
});

// A module's standing pass (simulator G6 (b); decision 2, Done clause 3). Five converted modules: `alpha`, no work, its newest
// job merged on a pass; `beta`, the same but an unmet requirement (work); `gamma`, a job open; `delta`, its newest job closed
// unmerged, its record not saying it found nothing to change; `epsilon`, its newest job a told one closed with nothing to
// change, after a merged job with a pass. alpha's and epsilon's merged jobs' test records are read for their passes and sent,
// after their merges, under the live key; epsilon's told close is sent as finding nothing (its own key).
function passRepo() {
  const mods = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'];
  const files = { 'process.json': config({ state: { url: 'https://svc.example', product: 'proddy' }, slots: { default: 8, share: 2 } }), 'process/modules/order.txt': `${mods.join('\n')}\n` };
  for (const m of mods) {
    files[`process/modules/${m}.json`] = { name: m, files: [`src/${m}/`], tests: [`test/${m}/`], uses: [] };
    files[`process/modules/${m}.md`] = m === 'beta' ? '- **R1** [met] one\n- **R2** [not yet met] two\n' : '- **R1** [met] one\n';
  }
  const root = makeRepo(files);
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, mods); // merged conversions job/<m>.1, with no test record
  create(gh, 'o/product', PRODUCT_RECORDS, () => {});
  const job = (head, at, end, written) => {
    const pr = gh.createPR('o/product', { head, base: 'tranche', title: head, draft: false });
    Object.assign(pr, { created_at: at, ...end });
    if (written) gh.addComment('o/product', pr.number, block(TEST_MARK, { commit: 'h'.repeat(40), scope: 'whole module', passed: 2, failed: 0, result: 'pass', fails_total: 0, written, run: `run-${pr.number}` }));
    return pr;
  };
  const merged = (at) => ({ state: 'closed', merged_at: at, closed_at: at });
  const a2 = job('job/alpha.2', '2026-11-10T00:00:00Z', merged('2026-11-10T01:00:00Z'), '2026-11-10T00:30Z');
  job('job/beta.2', '2026-11-10T00:00:00Z', merged('2026-11-10T01:00:00Z'), '2026-11-10T00:30Z');
  job('job/gamma.2', '2026-11-10T00:00:00Z', merged('2026-11-10T01:00:00Z'), '2026-11-10T00:30Z');
  job('job/gamma.3', '2026-11-11T00:00:00Z', {}, null);
  job('job/delta.2', '2026-11-10T00:00:00Z', merged('2026-11-10T01:00:00Z'), '2026-11-10T00:30Z');
  const d3 = job('job/delta.3', '2026-11-11T00:00:00Z', { state: 'closed', closed_at: '2026-11-11T01:00:00Z' }, null);
  gh.addComment('o/product', d3.number, block(RECORD_MARK, { blocked: null }));
  const e2 = job('job/epsilon.2', '2026-11-10T00:00:00Z', merged('2026-11-10T01:00:00Z'), '2026-11-10T00:30Z');
  const e3 = job('job/epsilon.3', '2026-11-11T00:00:00Z', { state: 'closed', closed_at: '2026-11-11T01:00:00Z' }, null);
  gh.addComment('o/product', e3.number, block(RECORD_MARK, { nothing_to_change: 'the notice changes nothing here' }));
  return { root, gh, a2: a2.number, d3: d3.number, e2: e2.number, e3: e3.number };
}

test('G6 b: import and reconcile send the standing pass of each converted module with no work, its newest merged job\'s record, read once', () => {
  const svc = fakeImportService();
  const { root, gh, a2, d3, e2, e3 } = passRepo();
  const reads = [];
  const counted = { ...gh, comments: (slug, n) => { reads.push(n); return gh.comments(slug, n); } };
  const { ctx } = ctxFor(root, counted, { serviceCall: svc.call });
  assert.equal(importState(ctx, {}), 0);
  const tests = svc.posted.filter((e) => e.kind === 'job.tests');
  const passOf = (n) => [jobKey('tests', n, `${'h'.repeat(40)}:run-run-${n}`), { pr: n, passed: true, count: 2, cause: 'unknown', ran_at: '2026-11-10T00:30Z', run: `run-${n}` }, '2026-11-10T01:00:00Z'];
  assert.deepEqual(tests.map((e) => [e.key, e.body, e.at]).sort((x, y) => x[1].pr - y[1].pr), [passOf(a2), passOf(e2)].sort((x, y) => x[1].pr - y[1].pr));
  // epsilon's told close: the plain close, then the close that found nothing, under its own key; delta's plain alone
  const closes = svc.posted.filter((e) => e.kind === 'job.closed' && [d3, e3].includes(e.body.pr));
  assert.deepEqual(closes.filter((e) => e.body.pr === d3).map((e) => [e.key, e.body]), [[jobKey('closed', d3), { pr: d3 }]]);
  assert.deepEqual(closes.filter((e) => e.body.pr === e3).map((e) => [e.key, e.body]), [[jobKey('closed', e3), { pr: e3 }],
    [jobKey('closed', e3, 'nothing-to-change'), { pr: e3, nothing_to_change: true }]]);
  // no pull request's comments are read twice in a run: the pass is read from the comments the converted check read
  assert.equal(new Set(reads).size, reads.length, reads.join(','));
  // with the machine's merged-kinds file warm (a second run), the pull requests read are the open job's, alpha's pass,
  // delta's and epsilon's newest (closed) job's record, and epsilon's pass (the shared-state issue's comments are the records)
  reads.length = 0;
  assert.equal(importState(ctx, {}), 0);
  const open = gh.s.prs.find((p) => p.head.ref === 'job/gamma.3').number;
  const issue = gh.s.issues[0].number;
  assert.deepEqual(reads.filter((x) => x !== issue).sort((x, y) => x - y), [a2, open, d3, e2, e3].sort((x, y) => x - y));
  // reconcile derives the same facts and finds the store shows each run (by its id), so it sends none again (X6: a read-only
  // check plus explicit corrections)
  const n = svc.posted.length;
  assert.equal(reconcileState(ctx), 0);
  assert.deepEqual(svc.posted.slice(n).filter((e) => e.kind === 'job.tests'), []);
  // a store that lacks them: reconcile sends the same facts import sent, with no time
  const bare = fakeImportService();
  assert.equal(reconcileState(ctxFor(root, gh, { serviceCall: bare.call }).ctx), 0);
  const sent = bare.posted.filter((e) => e.kind === 'job.tests');
  assert.deepEqual(sent.map((e) => [e.key, e.at ?? null]).sort(), tests.map((e) => [e.key, null]).sort());
});

test('G6 b: folded by the store, the imported passes settle alpha and epsilon at a round boundary; the others stay in the plan', async () => {
  const { fold, apply } = await import('../../service/src/reducer.mjs');
  const { buildPlan } = await import('../../service/src/views.mjs');
  const svc = fakeImportService();
  const { root, gh } = passRepo();
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  importState(ctx, {});
  const seen = new Set();
  const events = svc.posted.filter((e) => !seen.has(e.key) && seen.add(e.key)).map((e, i) => ({ seq: i + 1, at: e.at, kind: e.kind, body: e.body, key: e.key, actor: null }));
  const s = fold(events);
  // each conversion merged (merged-frozen); the later jobs reach a frozen module, as an import's facts always have
  const mods = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'];
  assert.deepEqual(mods.map((m) => s.modules[m].build_state), Array(5).fill('merged-frozen'));
  assert.equal(s.jobs[String(gh.s.prs.find((p) => p.head.ref === 'job/epsilon.3').number)].nothing_to_change, true);
  // ARCH's round opens (their round records): the boundaries
  const open = (n) => apply(s, { seq: events.length + n, at: `2026-12-0${n}T00:00:00Z`, kind: 'record.put', key: `round-${n}`, actor: null, body: { key: 'round', data: { data: { tranche: 't1', round: n, since: `2026-12-0${n}T00:00:00Z`, modules: [] }, words: '' } } });
  // the first: alpha's second job opened, in the import's one span with no boundary, on the module its conversion froze, which
  // the machine marks reentry_pending (Done clause 6); this boundary takes it into the plan and clears the mark
  open(1);
  assert.deepEqual(mods.map((m) => s.modules[m].build_state), Array(5).fill('needs-work'));
  assert.equal(s.modules.alpha.reentry_pending, false);
  // the next: alpha settles on its newest merged job's pass, and epsilon on its merged job's pass behind the told job that
  // found nothing to change; both leave the plan. beta (its pass not read: it has work), gamma (a job open) and delta (its
  // newest job closed, not finding nothing) stay in it
  open(2);
  assert.deepEqual(mods.map((m) => s.modules[m].build_state), ['settled', 'needs-work', 'needs-work', 'needs-work', 'settled']);
  assert.deepEqual(buildPlan(s).plan.map((e) => e.module), ['beta', 'gamma', 'delta']);
});
