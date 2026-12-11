// merge on the service backend (records store, design B3): the wait is decided by the service merge-queue view, not jobWaits.
// It merges only on verdict 'merges'; 'waits', 'unknown' (an incomplete log, e.g. a module whose uses the store does not yet
// hold) and a job the store does not list ready all hold — fail-safe. The GitHub path (jobWaits) is unchanged, covered
// elsewhere. The owner's stop and a held merge are still read from the dual records (readState).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { merge } from '../lib/commands.mjs';
import { config, ctxFor, fakeGitHub, makeRepo, productFiles } from './helpers.mjs';

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const serviceFiles = () => ({ ...productFiles(), 'process.json': config(STATE) });

function fakeService({ records = { 'standing-notes': { data: { notes: [] }, words: '' } }, queue = { ready: [], not_ready: [] }, down = false } = {}) {
  const posted = [];
  const call = (_cfg, path, { method = 'GET', body } = {}) => {
    if (down) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; }
    if (method === 'GET' && /\/records(\?|$)/.test(path)) return records;
    if (method === 'GET' && /\/merge-queue(\?|$)/.test(path)) return queue;
    if (method === 'POST' && /\/events$/.test(path)) { posted.push(body); return { seq: posted.length, at: '2026-12-01T00:00:00Z', duplicate: false }; }
    throw new Error(`fake service: no ${method} ${path}`);
  };
  return { call, posted };
}

function jobPR(gh) {
  return gh.createPR('o/product', { head: 'job/orders.1', base: 'tranche', draft: false });
}

test('merge on the service backend merges when the view says "merges", and mirrors job.merged', () => {
  const gh = fakeGitHub();
  const pr = jobPR(gh);
  const svc = fakeService({ queue: { ready: [{ pr: pr.number, module: 'orders', verdict: 'merges', uses_known: true, holders: [] }], not_ready: [] } });
  const { ctx, out } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  assert.ok(gh.s.calls.some((c) => c[0] === 'merge' && c[1] === pr.number), 'the pull request was merged');
  // v8: the live mirror sends the canonical shared fact job.merged {pr} (byte-identical to the import/reconcile send, so it
  // collapses on the shared key) plus the merging session on its own separate key job.mergedby {pr, by}.
  const merged = svc.posted.find((e) => e.kind === 'job.merged');
  assert.ok(merged, 'job.merged was mirrored');
  assert.deepEqual(merged.body, { pr: pr.number });
  assert.equal(merged.key, `import:job.merged:${pr.number}`);
  const mergedby = svc.posted.find((e) => e.kind === 'job.mergedby');
  assert.ok(mergedby, 'job.mergedby was mirrored on its own key');
  assert.equal(mergedby.key, `import:job.mergedby:${pr.number}`);
  assert.equal(mergedby.body.pr, pr.number);
  assert.ok('by' in mergedby.body);
  assert.match(out.join('\n'), /merged pull request/);
});

test('R7.1: merging a drop pull request mirrors tranche.dropped to the service (keyed by the tranche)', () => {
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'drop/t3', base: 'tranche', draft: false });
  const svc = fakeService();
  const { ctx, out } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  assert.ok(gh.s.calls.some((c) => c[0] === 'merge' && c[1] === pr.number), 'the drop pull request was merged');
  const ev = svc.posted.find((e) => e.kind === 'tranche.dropped');
  assert.ok(ev, 'tranche.dropped was mirrored');
  assert.equal(ev.key, 'tranche.dropped:t3');
  assert.deepEqual(ev.body, { tranche: 't3' });
  assert.ok(!svc.posted.some((e) => e.kind === 'job.merged'), 'a drop is not a job merge');
  assert.match(out.join('\n'), /merged pull request/);
});

test('merge on the service backend holds when the view says "waits", naming the holders', () => {
  const gh = fakeGitHub();
  const pr = jobPR(gh);
  const svc = fakeService({ queue: { ready: [{ pr: pr.number, module: 'orders', verdict: 'waits', uses_known: true, holders: [{ module: 'dates', pr: 99 }] }], not_ready: [] } });
  const { ctx, out } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  assert.ok(!gh.s.calls.some((c) => c[0] === 'merge'), 'nothing was merged');
  assert.match(out.join('\n'), /not merged: it waits for dates/);
});

test('merge on the service backend holds when the view says "unknown" because the module\'s uses are unrecorded', () => {
  const gh = fakeGitHub();
  const pr = jobPR(gh);
  const svc = fakeService({ queue: { ready: [{ pr: pr.number, module: 'orders', verdict: 'unknown', uses_known: false, holders: [] }], not_ready: [] } });
  const { ctx, out } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  assert.ok(!gh.s.calls.some((c) => c[0] === 'merge'));
  assert.match(out.join('\n'), /not merged: the store does not yet know its module's uses/);
});

test('merge on the service backend holds when the view says "held" — the owner\'s stop, folded in the store (PR 5, (d))', () => {
  const gh = fakeGitHub();
  const pr = jobPR(gh);
  const svc = fakeService({ queue: { halt: { words: 'stop' }, ready: [{ pr: pr.number, module: 'orders', verdict: 'held', held_by: 'halt', uses_known: true, holders: [] }], not_ready: [] } });
  const { ctx, out } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  assert.ok(!gh.s.calls.some((c) => c[0] === 'merge'));
  assert.match(out.join('\n'), /not merged: the owner's stop stands/);
});

test('merge on the service backend holds when the store does not list the job ready (blocked/not standing)', () => {
  const gh = fakeGitHub();
  const pr = jobPR(gh);
  const svc = fakeService({ queue: { ready: [], not_ready: [{ pr: pr.number, module: 'orders', why: 'blocked by dates' }] } });
  const { ctx, out } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  assert.ok(!gh.s.calls.some((c) => c[0] === 'merge'));
  assert.match(out.join('\n'), /not merged: blocked by dates/);
});

test('PR 8: the merge gate on the service backend is the store\'s alone — GitHub\'s recompute of the wait is not consulted', () => {
  // dates (a provider orders uses) has an open job on GitHub, which the GitHub path's jobWaits would hold the merge on. The store
  // says the merge goes ("merges": e.g. dates' job is blocked or its module settled) — one consumer path, the store's answer.
  const gh = fakeGitHub();
  gh.createPR('o/product', { head: 'job/dates.2', base: 'tranche', draft: false });
  const pr = jobPR(gh);
  const svc = fakeService({ queue: { ready: [{ pr: pr.number, module: 'orders', verdict: 'merges', uses_known: true, holders: [] }], not_ready: [] } });
  const { ctx, out } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.equal(merge(ctx, pr.number), 0);
  assert.ok(gh.s.calls.some((c) => c[0] === 'merge' && c[1] === pr.number), 'merged on the store\'s verdict');
  assert.doesNotMatch(out.join('\n'), /waits for dates/);
  // and the reverse: GitHub shows no open provider job, the store says it waits — it holds
  const gh2 = fakeGitHub();
  const pr2 = jobPR(gh2);
  const svc2 = fakeService({ queue: { ready: [{ pr: pr2.number, module: 'orders', verdict: 'waits', uses_known: true, holders: [{ module: 'dates', pr: 5 }] }], not_ready: [] } });
  const t2 = ctxFor(makeRepo(serviceFiles()), gh2, { serviceCall: svc2.call });
  assert.equal(merge(t2.ctx, pr2.number), 0);
  assert.ok(!gh2.s.calls.some((c) => c[0] === 'merge'));
});

test('merge on the service backend refuses a job whose tests ran before its latest notice, even where the store says "merges" (audit 2, 3)', async () => {
  const gh = fakeGitHub();
  const pr = jobPR(gh);
  const { block: blk } = await import('../lib/github.mjs');
  const { JOB_MARK } = await import('../lib/round.mjs');
  const { TEST_MARK } = await import('../lib/testrecord.mjs');
  // the job block counts one notice; the test record was made before it (notice_seq 0), and nothing records it needs no change
  gh.addComment('o/product', pr.number, blk(JOB_MARK, { module: 'orders', work: ['R1'], kind: 'ordinary', notice_seq: 1, notices: [{ from: 'dates', merged: 4 }] }));
  gh.addComment('o/product', pr.number, blk(TEST_MARK, { commit: pr.head.sha, notice_seq: 0, result: 'pass', passed: 1, failed: 0 }));
  const svc = fakeService({ queue: { ready: [{ pr: pr.number, module: 'orders', verdict: 'merges', uses_known: true, holders: [] }], not_ready: [] } });
  const { ctx } = ctxFor(makeRepo(serviceFiles()), gh, { serviceCall: svc.call });
  assert.throws(() => merge(ctx, pr.number), /a notice reached orders's job after its tests ran/);
  assert.ok(!gh.s.calls.some((c) => c[0] === 'merge'), 'nothing was merged');
});
