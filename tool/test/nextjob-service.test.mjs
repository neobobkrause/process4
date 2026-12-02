// next-job on the service backend (records store, design B3): the charter-aware pick comes from the service /next view, the
// owner's stop is still read from the dual stop record, and a service outage holds (fail-safe). The GitHub path is unchanged
// and covered by round.test.mjs / commands.test.mjs; these cover the service branch only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextJob } from '../lib/commands.mjs';
import { git } from '../lib/util.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceFiles = () => ({ ...productFiles(), 'process.json': config(STATE) });

// A repo whose tranche branch holds the module files, so readView can load them.
function repo() {
  const root = makeRepo(serviceFiles());
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  return root;
}

// A fake state service: GET /records -> the records map (serviceReadRecords' shape), GET /next -> the /next view, POST
// /events -> captured. `down` throws an unreachable error, as a real outage does.
function fakeService({ records = {}, next = null, down = false } = {}) {
  const posted = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    if (method === 'GET' && /\/records$/.test(path)) return records;
    if (method === 'GET' && /\/next(\?|$)/.test(path)) return next;
    if (method === 'POST' && /\/events$/.test(path)) { posted.push(body); return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false }; }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted };
}

const baseRecords = (over = {}) => ({
  round: { data: { tranche: 't3', round: 1, modules: [] }, words: '' },
  'standing-notes': { data: { notes: [] }, words: '' },
  'waiting-work': { data: { work: [] }, words: '' },
  ...over,
});

test('next-job on the service backend hands out the /next view\'s charter-aware pick and writes the round record', () => {
  const svc = fakeService({
    records: baseRecords(),
    next: { next: { module: 'orders', kind: 'ordinary', work: ['R2'] }, charter: { kind: 'ordinary', n: null, words: null }, why: 'the earliest work the charter (ordinary) allows' },
  });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  const text = out.join('\n');
  assert.match(text, /module: orders/);
  assert.match(text, /branch: job\/orders\.1/);
  assert.match(text, /work: R2/);
  assert.match(text, /kind: ordinary/);
  // the round record was written (a record.put event for round, carrying the orders entry)
  const roundPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'round');
  assert.ok(roundPut, 'the round record was written');
  assert.ok(roundPut.body.data.data.modules.some((m) => m.module === 'orders' && m.state === 'open'));
});

test('next-job on the service backend prints the view\'s reason and hands out nothing when /next gives no pick', () => {
  const svc = fakeService({
    records: baseRecords(),
    next: { next: null, charter: { kind: 'first-n', n: 8, words: 'first eight' }, why: 'no free slot (8 in use of 8)' },
  });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /none handed out: no free slot \(8 in use of 8\)/);
});

test('next-job on the service backend skips a job number whose branch still exists on origin (a dropped tranche left it)', () => {
  const root = repo();
  // a surviving branch from a dropped tranche: git keeps it, so its number must not be reused (fault: branch reuse after a drop)
  git(['push', '-q', 'origin', 'main:refs/heads/job/orders.1'], { cwd: root });
  const svc = fakeService({
    records: baseRecords(),
    next: { next: { module: 'orders', kind: 'ordinary', work: ['R2'] }, charter: { kind: 'ordinary', n: null, words: null }, why: 'ok' },
  });
  const { ctx, out } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /branch: job\/orders\.2/);
});

test('next-job on the service backend holds (fail-safe) when the service is unreachable', () => {
  const svc = fakeService({ down: true });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /unreachable, so the next job cannot be chosen; none handed out \(fail-safe\)/);
});

test('next-job on the service backend still refuses while the owner\'s stop stands (the dual record)', () => {
  const svc = fakeService({
    records: baseRecords({ stop: { data: { stopped: true, words: 'halt everything' }, words: '' } }),
    next: { next: { module: 'orders', kind: 'ordinary' }, charter: { kind: 'ordinary' }, why: 'x' },
  });
  const { ctx } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => nextJob(ctx), /stop stands/);
});
