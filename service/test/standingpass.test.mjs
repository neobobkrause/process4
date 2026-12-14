// A module's standing pass (simulator G6 (b), 9 Dec; decision 2, Done clause 3: "its own module tests pass — a recorded
// standing pass at the current tip"). `state import`/`reconcile` read the newest merged job's test record of each converted
// module with no work and send it as that job's run, after the merge. The store keeps a run of an ended job on its row at the
// run's own time and steps no machine; the round boundary then settles the module where doneOf holds, and the build plan
// stops listing it. Unproven stays in the plan: a signal after the job, or a notice after the run, keeps it needs-work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold as foldRaw } from '../src/reducer.mjs';
import { withNotices } from './told.mjs';

const fold = (events) => foldRaw(withNotices(events));
// a job's row (kept until its round ends: reducer.mjs roundEnded)
const jobOf = (s, pr) => s.jobs[String(pr)];
import { buildPlan } from '../src/views.mjs';

const A = 'a'.repeat(40);
let seq = 0;
const t = (m) => `2026-12-07T10:${String(m).padStart(2, '0')}:00.000Z`;
const ev = (m, kind, body, key = `k${seq + 1}`) => ({ seq: ++seq, at: t(m), kind, body, key, actor: null });
// as `state import` sends a product converted before the store: each module declared converted, its conversion opened and
// merged (one job each), then the store's first round record
const decl = () => ev(0, 'module.declared', { modules: [{ name: 'dates', order: 1, uses: [], converted: true }, { name: 'orders', order: 2, uses: ['dates'], converted: true }] });
const charter = () => ev(0, 'charter.set', { words: 'all', kind: 'ordinary' });
const conversion = (m, pr, module) => [ev(m, 'job.opened', { pr, module }), ev(m, 'job.merged', { pr })];
// a run as testsBody sends it: ran_at the record's written minute, under the live send's key
const pass = (m, pr, ranAt, passed = true) => ev(m, 'job.tests', { pr, passed, count: 3, cause: 'unknown', ran_at: ranAt, run: `conv-${pr}` }, `import:job.tests:${pr}:${A}:run-conv-${pr}`);
const round = (m, n = 1, modules = []) => ev(m, 'record.put', { key: 'round', data: { data: { tranche: 't1', round: n, since: t(m), modules }, words: '' } });
const bringUp = () => [decl(), charter(), ...conversion(1, 900, 'dates'), ...conversion(1, 901, 'orders')];

test('without a recorded pass a converted module with no work stays needs-work at the boundary, in the plan (the fault)', () => {
  const s = fold([...bringUp(), round(5)]);
  assert.deepEqual([s.modules.dates.build_state, s.modules.orders.build_state], ['needs-work', 'needs-work']);
  assert.deepEqual(buildPlan(s).plan.map((e) => e.module), ['dates', 'orders']);
});

test('a pass of the merged job, sent after its merge, is kept on the job at its own time and moves no machine', () => {
  const s = fold([...bringUp(), pass(2, 900, '2026-12-07T09:50Z')]);
  assert.deepEqual(jobOf(s, 900).tests, [{ at: '2026-12-07T09:50Z', passed: true, count: 3, cause: 'unknown', ran_at: '2026-12-07T09:50Z', run: 'conv-900' }]);
  assert.equal(s.modules.dates.build_state, 'merged-frozen'); // as before the pass: no step, no flag
  // the same run again (a re-import, a reconcile) is one run
  const again = fold([...bringUp(), pass(2, 900, '2026-12-07T09:50Z'), pass(3, 900, '2026-12-07T09:50Z')]);
  assert.equal(jobOf(again, 900).tests.length, 1);
});

test('at the round boundary a module whose merged job passed settles and leaves the plan; one with no pass stays in it', () => {
  const s = fold([...bringUp(), pass(2, 900, '2026-12-07T09:50Z'), round(5)]);
  assert.equal(s.modules.dates.build_state, 'settled');
  assert.equal(s.modules.orders.build_state, 'needs-work');
  const plan = buildPlan(s);
  assert.deepEqual(plan.plan.map((e) => e.module), ['orders']);
  assert.equal(plan.settled, 1);
  // its job's row went at the round's end; its passing run is kept on the module, and proves it at the next boundary
  const later = fold([...bringUp(), pass(2, 900, '2026-12-07T09:50Z'), round(5), ev(6, 'walk.flaw', { module: 'dates' }), ev(6, 'job.opened', { pr: 902, module: 'dates' }), ev(7, 'job.closed', { pr: 902, nothing_to_change: true }, 'k-ntc'), round(8, 2)]);
  assert.deepEqual([later.jobs['900'], later.modules.dates.passed, later.modules.dates.build_state], [undefined, '2026-12-07T09:50Z', 'settled']);
});

test('unproven stays needs-work: a failed run, a signal after the job opened, a notice after the run', () => {
  const failed = fold([...bringUp(), pass(2, 900, '2026-12-07T09:50Z', false), round(5)]);
  assert.equal(failed.modules.dates.build_state, 'needs-work');
  // a requirement changed after the merged job opened (a change-signal the job did not take up)
  const signal = fold([...bringUp(), pass(2, 900, '2026-12-07T09:50Z'), ev(3, 'requirement.changed', { module: 'dates' }), round(5)]);
  assert.equal(signal.modules.dates.build_state, 'needs-work');
  // a notice that reached the job while it was open, after the run the record holds
  const before = [decl(), charter(), ev(1, 'job.opened', { pr: 900, module: 'dates' }), ev(3, 'notice.arrived', { module: 'dates', provider: 'clock', pr: 7 }),
    ev(4, 'job.merged', { pr: 900 }), pass(5, 900, '2026-12-07T10:02Z')];
  assert.equal(jobOf(fold(before), 900).tests[0].at, '2026-12-07T10:02Z');
  const noticed = fold([...before, round(6)]);
  assert.equal(noticed.modules.dates.build_state, 'needs-work');
  // the round record's `has work` verdict refutes it as before
  const work = fold([...bringUp(), pass(2, 900, '2026-12-07T09:50Z'), round(5, 1, [{ module: 'dates', state: 'has work' }])]);
  assert.equal(work.modules.dates.build_state, 'needs-work');
});

test('a late pass of an older merged job does not move the module\'s open job (no step for an ended job)', () => {
  const s = fold([...bringUp(), round(2), ev(3, 'job.opened', { pr: 902, module: 'dates' }), pass(4, 900, '2026-12-07T09:50Z')]);
  assert.equal(s.modules.dates.build_state, 'in-progress');
  assert.equal(jobOf(s, 902).tests.length, 0);
  // and a later round does not settle it while its job is open
  const r = fold([...bringUp(), round(2), ev(3, 'job.opened', { pr: 902, module: 'dates' }), pass(4, 900, '2026-12-07T09:50Z'), round(5, 2)]);
  assert.equal(r.modules.dates.build_state, 'in-progress');
});

test('a closed job\'s late run is history too: kept, in time order, with no step', () => {
  const s = fold([decl(), charter(), ev(1, 'job.opened', { pr: 903, module: 'orders' }), ev(2, 'job.tests', { pr: 903, passed: false, count: 1 }),
    ev(4, 'job.closed', { pr: 903 }), pass(5, 903, '2026-12-07T10:01Z')]);
  assert.deepEqual(jobOf(s, 903).tests.map((x) => x.passed), [true, false]); // by the run's own time
  assert.equal(s.modules.orders.build_state, 'needs-work');
});

// A told job that closes with nothing to change (the tool's `close --nothing-to-change`, sent as job.closed {pr,
// nothing_to_change: true} under a key of its own): its notices are answered and the module's DONE is proved by its earlier
// merged job. A plain close of it (what the tool sent before) left the module needs-work for ever.
const closed = (m, pr, nothing) => ev(m, 'job.closed', nothing ? { pr, nothing_to_change: true } : { pr }, `import:job.closed:${pr}${nothing ? ':nothing-to-change' : ''}`);
const settledDates = () => [...bringUp(), pass(2, 900, '2026-12-07T09:50Z'), round(3)];
const notice = (m, pr) => ev(m, 'notice.arrived', { module: 'dates', provider: 'clock', pr });

test('a told job closed with nothing to change: the store marks it, answers the notice, and the module settles', () => {
  // the notice came while the module had no job; next-job handed out the told job, which found nothing to change
  const before = [...settledDates(), notice(4, 7), ev(5, 'job.opened', { pr: 904, module: 'dates' })];
  assert.equal(fold(before).modules.dates.build_state, 'in-progress');
  const s = fold([...before, closed(6, 904, true)]);
  assert.equal(jobOf(s, 904).nothing_to_change, true);
  assert.equal(s.modules.dates.build_state, 'settled');
  assert.ok(!buildPlan(s).plan.some((e) => e.module === 'dates'));
  const plain = fold([...before, closed(6, 904, false), round(7, 2)]);
  assert.equal(plain.modules.dates.build_state, 'needs-work'); // the fault: it never settled
  // a second notice reached the told job while it was open (notice_open): the close answers it
  const during = [...before, notice(6, 8)];
  assert.equal(fold(during).modules.dates.notice_open, true);
  const answered = fold([...during, closed(7, 904, true)]);
  assert.deepEqual([answered.modules.dates.notice_open, answered.modules.dates.build_state], [false, 'settled']);
  const unanswered = fold([...during, closed(7, 904, false), round(8, 2)]);
  assert.deepEqual([unanswered.modules.dates.notice_open, unanswered.modules.dates.build_state], [true, 'needs-work']);
});

test('a nothing-to-change close reaching the store after a plain close of the same job marks it; the boundary settles the module', () => {
  const during = [...settledDates(), notice(4, 7), ev(5, 'job.opened', { pr: 904, module: 'dates' }), notice(6, 8)];
  const s = fold([...during, closed(7, 904, false), closed(8, 904, true)]);
  assert.deepEqual([jobOf(s, 904).nothing_to_change, jobOf(s, 904).closed_at, s.modules.dates.notice_open, s.modules.dates.build_state], [true, t(7), false, 'needs-work']);
  assert.equal(fold([...during, closed(7, 904, false), closed(8, 904, true), round(9, 2)]).modules.dates.build_state, 'settled');
  // not where a newer job of the module is open: that job's notice is its own
  const newer = fold([...during, closed(7, 904, false), ev(8, 'job.opened', { pr: 905, module: 'dates' }), notice(9, 9), closed(10, 904, true)]);
  assert.deepEqual([jobOf(newer, 904).nothing_to_change, newer.modules.dates.notice_open], [true, true]);
  // the flagged close again is one close (no second mark, no change)
  assert.equal(fold([...during, closed(7, 904, true), closed(8, 904, true)]).modules.dates.build_state, 'settled');
});
