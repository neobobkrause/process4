// Two faults civicsmith's ARCH reported on 12 Dec 2026, folded through the reducer and read through the views.
//
// (B) A notice recorded long after its merge. `p4 notify 2367` ran 14:57Z-15:39Z for a pull request merged at 00:40Z; the
// jobs of scheduler (opened 15:06Z) and tasks (15:27Z) were opened meanwhile, on a tranche that held the merge, and no carry
// told them. The fan-out's `notice.arrived`, recorded as the run ended, set notice_at on both, so merge refused them for a
// notice they could not see. A job opened after the notice's merge and not told of it is not reached (reducer.mjs
// openedAfterMerge); one opened before the merge, or told (a `notice.carried` naming it), is reached as before.
//
// (A) The merge queue and merge's decision are one function (mergeQueue), and said "waits; held by filings" for escalation
// from its pass until filings' job merged; a minute later the anomaly listed it as unheld and unmerged for 15 minutes, its
// wait counted from its pass. The unheld wait is counted from the end of its last hold (views.mjs lastHold).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold } from '../src/reducer.mjs';
import { mergeQueue, anomalies, brief } from '../src/views.mjs';

let seq = 0;
const T = (min) => new Date(Date.parse('2026-12-12T00:00:00.000Z') + min * 60000).toISOString();
const ev = (min, kind, body, key = null) => ({ seq: ++seq, at: T(min), kind, body, actor: 'test', ...(key ? { key } : {}) });
const HEAD = (n) => String(n).repeat(40).slice(0, 40);
const modules = () => ev(0, 'module.declared', { modules: [
  { name: 'a', order: 1, uses: [], converted: true }, { name: 'b', order: 2, uses: ['a'], converted: true }, { name: 'c', order: 3, uses: ['b'], converted: true },
] });
// A job opened at `min` on `module`, with its head; `pass` its passing run and ready mark, each a minute apart.
const opened = (min, pr, module, kind = 'ordinary') => [ev(min, 'job.opened', { pr, module }), ev(min, 'job.kind', { pr, kind }), ev(min, 'job.head', { pr, head: HEAD(pr) })];
const pass = (min, pr) => [ev(min, 'job.tests', { pr, passed: true, count: 3, run: `r${pr}-${min}`, commit: HEAD(pr) }), ev(min + 1, 'job.ready', { pr })];
// The provider a's job 1: opened at 1, passed, merged at 10.
const provider = () => [...opened(1, 1, 'a'), ...pass(5, 1), ev(10, 'job.merged', { pr: 1 })];
const notice = (min, extra = {}) => ev(min, 'notice.arrived', { module: 'b', provider: 'a', pr: 1, items: ['x'], places: ['b.mjs:1'], ...extra });
const states = (s) => [s.jobs['2'].notice_at, s.modules.b.build_state, s.modules.b.notice_open];

test('B: a ready job opened after the merge, and not told, is not held by the notice recorded later', () => {
  const s = fold([modules(), ...provider(), ...opened(20, 2, 'b'), ...pass(30, 2), notice(40)]);
  assert.deepEqual(states(s), [null, 'ready-to-merge', false]);
  const q = mergeQueue(s, { now: T(45) });
  assert.deepEqual(q.ready.map((r) => [r.pr, r.verdict]), [[2, 'merges']]);
  assert.deepEqual(q.not_ready, []);
  // its own pass, on code that held the merge, is the answer the history names
  assert.deepEqual(s.history.merges['1'].told.b.answered, { at: T(30), by: 'pass', pr: 2 });
  assert.equal(s.modules.b.signal_at ?? null, null);
});

test('B: a job opened after the merge with no run yet is not held either; its first pass makes it ready', () => {
  const before = fold([modules(), ...provider(), ...opened(20, 2, 'b'), notice(40)]);
  assert.deepEqual(states(before), [null, 'in-progress', false]);
  const s = fold([modules(), ...provider(), ...opened(20, 2, 'b'), notice(40), ...pass(50, 2)]);
  assert.deepEqual(states(s), [null, 'ready-to-merge', false]);
  assert.deepEqual(s.history.merges['1'].told.b.answered, { at: T(50), by: 'pass', pr: 2 });
});

test('B: a job opened before the merge is held as before, though its pass is later than the merge', () => {
  const s = fold([modules(), ...opened(1, 1, 'a'), ...pass(5, 1), ...opened(8, 2, 'b'), ev(10, 'job.merged', { pr: 1 }), ...pass(30, 2), notice(40)]);
  assert.deepEqual(states(s), [T(40), 'in-progress', true]);
  assert.match(mergeQueue(s, { now: T(45) }).not_ready[0].why, /a notice reached it at .* after its tests/);
  // and its next pass answers it
  const t = fold([modules(), ...opened(1, 1, 'a'), ...pass(5, 1), ...opened(8, 2, 'b'), ev(10, 'job.merged', { pr: 1 }), ...pass(30, 2), notice(40), ev(50, 'job.tests', { pr: 2, passed: true, count: 3, run: 'again', commit: HEAD(2) })]);
  assert.deepEqual(states(t), [T(40), 'ready-to-merge', false]);
});

test('B: a job opened after the merge that was told (a carry names it) is held as before: its count and the hold agree', () => {
  for (const carry of [{ job: 2, module: 'b', notices: [{ from: 'a', merged: 1 }], seq: 1 }, { job: 2, module: 'b', notices: [{ from: 'a', merged: 1 }] }]) {
    const s = fold([modules(), ...provider(), ...opened(20, 2, 'b'), ...pass(30, 2), ev(35, 'notice.carried', carry), notice(40)]);
    assert.deepEqual(states(s), [T(40), 'in-progress', true], JSON.stringify(carry));
  }
  // a carry of another merge's notice, or by another job, tells this job nothing of this one
  const other = fold([modules(), ...provider(), ...opened(20, 2, 'b'), ...pass(30, 2), ev(35, 'notice.carried', { job: 2, module: 'b', notices: [{ from: 'a', merged: 7 }], seq: 1 }), notice(40)]);
  assert.deepEqual(states(other), [null, 'ready-to-merge', false]);
});

test('B: a told job opened after the merge, not carrying the notice, is not held; the notice stays its module\'s work', () => {
  const s = fold([modules(), ...provider(), ...opened(20, 2, 'b', 'told'), ...pass(30, 2), notice(40)]);
  assert.deepEqual(states(s), [null, 'ready-to-merge', false]);
  assert.equal(s.modules.b.signal_at, T(40)); // a change-signal its job did not take up: the module is not done by this job
  assert.equal(s.history.merges['1'].told.b.answered, null); // its related tests did not answer it
  // the job merges; the round boundary does not settle the module on it
  const t = fold([modules(), ...provider(), ...opened(20, 2, 'b', 'told'), ...pass(30, 2), notice(40), ev(50, 'job.merged', { pr: 2 }),
    ev(60, 'record.put', { key: 'round', data: { data: { tranche: 't1', round: 2, since: T(60), modules: [] }, words: '' } })]);
  assert.equal(t.modules.b.build_state, 'needs-work');
});

test('B: a notice that proves nothing reaches the job (fail-safe): no provider named, or a merge the store does not hold', () => {
  const noProvider = fold([modules(), ...provider(), ...opened(20, 2, 'b'), ...pass(30, 2), ev(40, 'notice.arrived', { module: 'b', pr: 1 })]);
  assert.deepEqual(states(noProvider), [T(40), 'in-progress', true]);
  const unknown = fold([modules(), ...provider(), ...opened(20, 2, 'b'), ...pass(30, 2), notice(40, { pr: 99 })]);
  assert.deepEqual(states(unknown), [T(40), 'in-progress', true]);
  // an opening known only as "no later than", with no lower bound after the merge
  const bounded = fold([modules(), ...provider(), ev(20, 'job.opened', { pr: 2, module: 'b', bound: 'no-later-than' }), ev(20, 'job.head', { pr: 2, head: HEAD(2) }), ...pass(30, 2), notice(40)]);
  assert.deepEqual(states(bounded), [T(40), 'in-progress', true]);
  const lower = fold([modules(), ...provider(), ev(20, 'job.opened', { pr: 2, module: 'b', bound: 'no-later-than', opened_after: T(15) }), ev(20, 'job.head', { pr: 2, head: HEAD(2) }), ...pass(30, 2), notice(40)]);
  assert.deepEqual(states(lower), [null, 'ready-to-merge', false]);
});

test('B: a module with no open job re-enters as before, and the fold is the same on a replay', () => {
  const events = [modules(), ...provider(), ...opened(20, 2, 'b'), ...pass(30, 2), notice(40), ev(41, 'notice.arrived', { module: 'c', provider: 'a', pr: 1 })];
  const s = fold(events);
  assert.equal(s.modules.c.signal_at, T(41));
  assert.deepEqual(fold(events), s);
});

// (A)
const queueAt = (s, min) => mergeQueue(s, { now: T(min) }).ready.find((r) => r.pr === 3);
test('A: the queue names the holder while a provider\'s job is open, and counts the unheld wait from that job\'s end', () => {
  // c (job 3) uses b; b's job 2 is open and running when c's pass stands at 30; b's job passes at 40 and merges at 45
  const base = [modules(), ...opened(20, 2, 'b'), ...opened(21, 3, 'c'), ...pass(30, 3)];
  const held = fold(base);
  const r = queueAt(held, 44);
  assert.deepEqual([r.verdict, r.holders.map((h) => h.module), r.free_since ?? null], ['waits', ['b'], null]);
  assert.deepEqual(anomalies(held, { now: T(44) }).ready_waiting.map((x) => [x.pr, x.verdict, x.held_by]), [[3, 'waits', ['b (2)']]]);
  assert.match(brief(held, { now: T(44) }).text, /c \(3\): waits, ready 14 min; held by b$/m);

  const freed = fold([...base, ...pass(40, 2), ev(45, 'job.merged', { pr: 2 })]);
  const f = queueAt(freed, 46);
  assert.deepEqual([f.verdict, f.holders, f.ready_since, f.waited_min, f.free_since, f.free_min], ['merges', [], T(30), 16, T(45), 1]);
  assert.deepEqual(f.held_until, { module: 'b', pr: 2, until: T(45), how: 'merged' });
  // a minute after its holder merged it is no anomaly: until then the queue said it waits
  assert.deepEqual(anomalies(freed, { now: T(46) }).ready_waiting, []);
  assert.match(brief(freed, { now: T(46) }).text, /c \(3\): merges, ready 16 min; held by b \(2\) until it merged at .*, free 1 min$/m);
  // left unmerged past the grace, it is one, saying since when nothing holds it
  const late = anomalies(freed, { now: T(56) }).ready_waiting;
  assert.deepEqual(late.map((x) => [x.pr, x.verdict, x.held_by, x.waited_min, x.free_since, x.free_min]), [[3, 'nothing holds it; not merged', [], 26, T(45), 11]]);
});

test('A: a job no job held is free since its pass, as before', () => {
  const s = fold([modules(), ...provider(), ...opened(21, 3, 'c'), ...pass(30, 3)]);
  const r = queueAt(s, 41);
  assert.deepEqual([r.verdict, r.free_since, r.free_min, r.held_until ?? null], ['merges', T(30), 11, null]);
  assert.deepEqual(anomalies(s, { now: T(41) }).ready_waiting.map((x) => [x.pr, x.verdict, x.free_min]), [[3, 'nothing holds it; not merged', 11]]);
});
