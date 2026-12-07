// The store decides, part 3 (7 Dec; the simulator's G3 "twice" and the one-slot difference after a provider merge): a test
// fact may name its run by the id `p4 test` makes (`run`), and a job ready again after its block holds no slot until next-job
// hands it out again (the round record's `restarted`). A log without run ids, or without the ready-mark rule, folds as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, validate } from '../src/reducer.mjs';
import { buildPlan, dashboard } from '../src/views.mjs';

const A = 'a'.repeat(40);
let seq = 0;
const t = (m) => `2026-12-07T10:${String(m).padStart(2, '0')}:00.000Z`;
const ev = (m, kind, body, key = `k${seq + 1}`) => ({ seq: ++seq, at: t(m), kind, body, key, actor: null });
const decl = () => ev(0, 'module.declared', { modules: [{ name: 'dates', order: 1, uses: [], converted: true }, { name: 'orders', order: 2, uses: ['dates'], converted: true }] });
const charter = () => ev(0, 'charter.set', { words: 'all', kind: 'ordinary' });
const opened = (m, pr, module) => ev(m, 'job.opened', { pr, module });
const head = (m, pr, sha) => ev(m, 'job.head', { pr, head: sha }, `import:job.head:${pr}:${sha}`);
const minute = '2026-12-07T10:02Z';
const run = (m, pr, id, passed = true) => ev(m, 'job.tests', { pr, passed, count: 1, cause: 'unknown', ran_at: minute, ...(id ? { run: id } : {}) },
  id ? `import:job.tests:${pr}:${A}:run-${id}` : `import:job.tests:${pr}:${A}:${minute}:${passed ? 'pass' : 'fail'}:0`);

test('two runs at one head in one minute, each with its own id, are two runs; the same id again is one', () => {
  const s = fold([decl(), charter(), opened(1, 5, 'orders'), run(2, 5, 'aaaa1111'), run(2, 5, 'bbbb2222')]);
  assert.equal(s.jobs['5'].tests.length, 2);
  assert.deepEqual(s.jobs['5'].tests.map((x) => x.run), ['aaaa1111', 'bbbb2222']);
  const again = fold([decl(), charter(), opened(1, 5, 'orders'), run(2, 5, 'aaaa1111'), run(3, 5, 'aaaa1111')]);
  assert.equal(again.jobs['5'].tests.length, 1);
});

test('a run without an id is matched by its minute as before: the same run sent twice is one, and its row carries no id', () => {
  const s = fold([decl(), charter(), opened(1, 5, 'orders'), run(2, 5, null), run(3, 5, null)]);
  assert.equal(s.jobs['5'].tests.length, 1);
  assert.equal('run' in s.jobs['5'].tests[0], false);
});

test('validate: a run id is 4 to 64 letters, digits or hyphens', () => {
  assert.doesNotThrow(() => validate('job.tests', { pr: 5, passed: true, run: '0123abcd' }));
  assert.throws(() => validate('job.tests', { pr: 5, passed: true, run: 'x' }), /run/);
  assert.throws(() => validate('job.tests', { pr: 5, passed: true, run: 7 }), /run/);
});

// orders (5) is blocked on dates; dates (6) merges, ending the block. Under the rule (a head fact) orders is ready again: it
// holds no slot until the round record says next-job handed it out again; without the rule the store counts it at once.
const blocked = (rule) => [decl(), charter(), opened(1, 5, 'orders'), ...(rule ? [head(1, 5, A)] : []),
  ev(2, 'job.blocked', { pr: 5, by: 'dates', why: 'dates first' }, `import:job.blocked:5:${t(2)}`),
  opened(3, 6, 'dates'), ev(4, 'job.tests', { pr: 6, passed: true, count: 1 }), ev(5, 'job.merged', { pr: 6 })];
const round = (m, modules) => ev(m, 'record.put', { key: 'round', data: { data: { tranche: 't1', round: 1, since: t(0), modules }, words: '' } });

test('a job ready again after its provider merged holds no slot until next-job hands it out again (the round record)', () => {
  const s = fold(blocked(true));
  assert.equal(s.modules.orders.build_state, 'in-progress');
  assert.equal(s.jobs['5'].again, t(2));
  assert.equal(buildPlan(s).slots.in_use, 0);
  assert.equal(dashboard(s, { now: t(9) }).slots.in_use, 0);
  // a round record written before the hand-out (another module's) does not end it; the hand-out's does
  const other = fold([...blocked(true), round(6, [{ module: 'orders', state: 'has work', pull_request: 5, ready_again: true }])]);
  assert.equal(buildPlan(other).slots.in_use, 0);
  const handed = fold([...blocked(true), round(6, [{ module: 'orders', state: 'open', pull_request: 5, restarted: t(2) }])]);
  assert.equal(handed.jobs['5'].again, undefined);
  assert.equal(buildPlan(handed).slots.in_use, 1);
  // blocked again before the hand-out: an ordinary block (no slot), with nothing left of the earlier end
  const re = fold([...blocked(true), ev(7, 'job.blocked', { pr: 5, by: 'dates', why: 'again' }, `import:job.blocked:5:${t(7)}`)]);
  assert.equal(re.jobs['5'].again, undefined);
});

test('without the rule (a log with no job.ready or job.head) the store counts the job at once, as before, and keeps no `again`', () => {
  const s = fold(blocked(false));
  assert.equal(s.marks, undefined);
  assert.equal('again' in s.jobs['5'], false);
  assert.equal(buildPlan(s).slots.in_use, 1);
});
