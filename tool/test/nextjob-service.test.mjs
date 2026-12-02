// next-job on the service backend (records store, design B3): the charter-aware pick comes from the service /next view, the
// owner's stop is still read from the dual stop record, and a service outage holds (fail-safe). The GitHub path is unchanged
// and covered by round.test.mjs / commands.test.mjs; these cover the service branch only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextJob, roundOpenCmd } from '../lib/commands.mjs';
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

test('round open advances the round within the tranche and stamps the round\'s start (since)', () => {
  const svc = fakeService({ records: baseRecords() }); // tranche t3, round 1
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T10:00:00Z') });
  assert.equal(roundOpenCmd(ctx, {}), 0);
  assert.match(out.join('\n'), /opened t3 round 2 \(since 2026-12-02T10:00:00/);
  const put = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'round');
  assert.ok(put, 'the round record was written');
  assert.deepEqual([put.body.data.data.tranche, put.body.data.data.round, put.body.data.data.since], ['t3', 2, '2026-12-02T10:00:00.000Z']);
});

test('round open --tranche opens a new tranche at round 1, start stamped, no module entries yet', () => {
  const svc = fakeService({ records: baseRecords() });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T11:00:00Z') });
  assert.equal(roundOpenCmd(ctx, { tranche: 't4' }), 0);
  assert.match(out.join('\n'), /opened t4 round 1/);
  const put = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'round');
  assert.deepEqual([put.body.data.data.tranche, put.body.data.data.round], ['t4', 1]);
  assert.deepEqual(put.body.data.data.modules, []);
  assert.equal(put.body.data.data.since, '2026-12-02T11:00:00.000Z');
});

test('round open arms the owner\'s scheduled stop at the named round\'s end instead of opening the next round', () => {
  const recs = baseRecords({ 'standing-notes': { data: { notes: [{ kind: 'stop-after-round', round: 1, words: 'stop after round 1', written: '2026-12-02T09:00Z' }] } }, words: '' });
  const svc = fakeService({ records: recs }); // current round 1; opening round 2 crosses the end of round 1
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T12:00:00Z') });
  assert.equal(roundOpenCmd(ctx, {}), 0);
  assert.match(out.join('\n'), /scheduled stop at the end of round 1 has come; development is stopped/);
  const stopPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'stop');
  assert.ok(stopPut && stopPut.body.data.data.stopped === true, 'the stop was armed');
  assert.equal(stopPut.body.data.data.words, 'stop after round 1');
  assert.ok(!svc.posted.some((e) => e.kind === 'record.put' && e.body.key === 'round'), 'the next round was not opened');
  const notesPut = svc.posted.find((e) => e.kind === 'record.put' && e.body.key === 'standing-notes');
  assert.ok(notesPut && (notesPut.body.data.data.notes || []).every((n) => n.kind !== 'stop-after-round'), 'the fired note was dropped');
});

test('round open opens the next round normally when the scheduled stop names a later round', () => {
  const recs = baseRecords({ 'standing-notes': { data: { notes: [{ kind: 'stop-after-round', round: 5, words: 'stop after round 5', written: '2026-12-02T09:00Z' }] } }, words: '' });
  const svc = fakeService({ records: recs });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T12:00:00Z') });
  assert.equal(roundOpenCmd(ctx, {}), 0);
  assert.match(out.join('\n'), /opened t3 round 2/);
  assert.ok(!svc.posted.some((e) => e.kind === 'record.put' && e.body.key === 'stop'), 'no stop armed for a later round');
});

test('next-job arms the scheduled stop when the round is already past the named one (defensive)', () => {
  const recs = baseRecords({
    round: { data: { tranche: 't3', round: 3, modules: [] }, words: '' },
    'standing-notes': { data: { notes: [{ kind: 'stop-after-round', round: 2, words: 'stop after round 2', written: '2026-12-02T09:00Z' }] } },
  });
  const svc = fakeService({ records: recs, next: { next: { module: 'orders', kind: 'ordinary' }, charter: { kind: 'ordinary' }, why: 'x' } });
  const { ctx, out } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call, nowMs: () => Date.parse('2026-12-02T12:00:00Z') });
  assert.equal(nextJob(ctx), 0);
  assert.match(out.join('\n'), /scheduled stop at the end of round 2 has come; development is stopped; none handed out/);
  assert.ok(svc.posted.some((e) => e.kind === 'record.put' && e.body.key === 'stop' && e.body.data.data.stopped === true), 'the stop was armed');
});

test('next-job on the service backend still refuses while the owner\'s stop stands (the dual record)', () => {
  const svc = fakeService({
    records: baseRecords({ stop: { data: { stopped: true, words: 'halt everything' }, words: '' } }),
    next: { next: { module: 'orders', kind: 'ordinary' }, charter: { kind: 'ordinary' }, why: 'x' },
  });
  const { ctx } = ctxFor(repo(), fakeGitHub(), { serviceCall: svc.call });
  assert.throws(() => nextJob(ctx), /stop stands/);
});
