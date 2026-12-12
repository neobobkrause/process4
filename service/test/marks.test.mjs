// The store decides, part 2 (7 Dec; the simulator's G4, G6 a/d and G7): a job's ready mark (job.ready) and its pull
// request's heads (job.head), sent by the tool where they happen, decide when a job is ready-to-merge. Under their rule a
// pass alone leaves the job running (in-progress, holding its slot) until it is marked ready with a pass at its current head;
// a new head takes a ready job back to running; and a held-flaw job its own unblock ends goes on. A product whose log holds
// neither fact folds as before (compat-civicsmith.test.mjs proves it on civicsmith's log).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, validate } from '../src/reducer.mjs';
import { buildPlan, buildStates, mergeQueue, next } from '../src/views.mjs';
import { step } from '../src/transition.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
let seq = 0;
const t = (m) => `2026-12-07T10:${String(m).padStart(2, '0')}:00.000Z`;
const ev = (m, kind, body, key = `k${seq + 1}`) => ({ seq: ++seq, at: t(m), kind, body, key, actor: null });
const decl = () => ev(0, 'module.declared', { modules: [{ name: 'dates', order: 1, uses: [], converted: true }, { name: 'orders', order: 2, uses: ['dates'], converted: true }] });
const charter = () => ev(0, 'charter.set', { words: 'all', kind: 'ordinary' });
const opened = (m, pr, module) => ev(m, 'job.opened', { pr, module });
const head = (m, pr, sha) => ev(m, 'job.head', { pr, head: sha }, `import:job.head:${pr}:${sha}`);
const ready = (m, pr) => ev(m, 'job.ready', { pr }, `import:job.ready:${pr}`);
const run = (m, pr, sha, passed = true) => ev(m, 'job.tests', { pr, passed, count: 1, cause: 'unknown', ran_at: t(m).slice(0, 16) + 'Z' }, `import:job.tests:${pr}:${sha}:${t(m).slice(0, 16)}Z:${passed ? 'pass' : 'fail'}:0`);
const bs = (s, m) => s.modules[m].build_state;
const verdict = (s, pr) => mergeQueue(s, { now: t(59) }).ready.find((r) => r.pr === pr)?.verdict ?? 'not ready';

test('a product whose log holds no job.ready or job.head keeps the old rule: a pass on a draft is ready to merge', () => {
  const s = fold([decl(), charter(), opened(1, 5, 'orders'), run(2, 5, A)]);
  assert.equal(s.marks, undefined);
  assert.equal(bs(s, 'orders'), 'ready-to-merge');
  assert.equal(verdict(s, 5), 'merges');
});

test('under the rule a pass alone leaves the job running, holding its slot; the mark makes it ready to merge', () => {
  const s = fold([decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), run(2, 5, A)]);
  assert.equal(s.marks.at, t(1));
  assert.equal(bs(s, 'orders'), 'in-progress');
  assert.equal(verdict(s, 5), 'not ready');
  assert.match(mergeQueue(s, { now: t(59) }).not_ready[0].why, /not marked ready/);
  assert.deepEqual([buildPlan(s).slots.in_use, buildPlan(s).slots.finished], [1, 0]);
  const r = fold([decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), run(2, 5, A), head(3, 5, A), ready(3, 5)]);
  assert.equal(bs(r, 'orders'), 'ready-to-merge');
  assert.equal(verdict(r, 5), 'merges');
  assert.deepEqual([buildPlan(r).slots.in_use, buildPlan(r).slots.finished], [0, 1]);
  // the mark before the pass: the pass at the head completes it
  const q = fold([decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), ready(2, 5), run(3, 5, A)]);
  assert.equal(bs(q, 'orders'), 'ready-to-merge');
});

test('a new head takes a ready job back to running; only a pass at the new head (not a late one at the old) makes it ready again', () => {
  const base = [decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), run(2, 5, A), ready(3, 5)];
  const s = fold([...base, head(4, 5, B)]);
  assert.equal(bs(s, 'orders'), 'in-progress');
  assert.ok(s.slot_holders.orders, 'it holds its slot, running');
  assert.equal(verdict(s, 5), 'not ready');
  assert.equal(bs(fold([...base, head(4, 5, B), run(5, 5, A)]), 'orders'), 'in-progress', 'a run at the old head does not stand');
  assert.equal(bs(fold([...base, head(4, 5, B), run(5, 5, B)]), 'orders'), 'ready-to-merge');
  // the head sent again (a re-run, or reconcile) changes nothing
  assert.equal(bs(fold([...base, head(4, 5, A)]), 'orders'), 'ready-to-merge');
});

test('a notice after the pass, and a block ended, read the mark and the head', () => {
  const s = fold([decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), run(2, 5, A), ready(3, 5), ev(4, 'notice.arrived', { module: 'orders', provider: 'dates' })]);
  assert.equal(bs(s, 'orders'), 'in-progress');
  assert.equal(bs(fold([...[decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), run(2, 5, A), ready(3, 5), ev(4, 'notice.arrived', { module: 'orders', provider: 'dates' })], run(5, 5, A)]), 'orders'), 'ready-to-merge');
  // a block's end: ready-to-merge only where marked, its pass at its head
  const blocked = [decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), run(2, 5, A), ev(3, 'job.blocked', { pr: 5, by: 'dates', why: 'x' })];
  // the build states name who blocks a module held blocked on a provider, and no one once the block ends (the tool's round
  // entry names it: an entry blocked with no `by` is ARCH's own block; civicsmith machinery-producers, 12 Dec)
  assert.equal(buildStates(fold(blocked), { blocker: true }).orders.blocked_by, 'dates');
  assert.equal('blocked_by' in buildStates(fold(blocked)).orders, false); // not asked for: the answer is the one it was
  assert.equal('blocked_by' in buildStates(fold([...blocked, ev(4, 'job.unblocked', { pr: 5 })]), { blocker: true }).orders, false);
  assert.equal(bs(fold([...blocked, ev(4, 'job.unblocked', { pr: 5 })]), 'orders'), 'in-progress');
  assert.equal(bs(fold([...blocked, ready(4, 5), ev(5, 'job.unblocked', { pr: 5 })]), 'orders'), 'ready-to-merge');
});

test('a held-flaw job its own unblock ends goes on (in-progress, its count restarted), not needs-work with its pull request open', () => {
  const fails = [run(2, 5, A, false), run(3, 5, A, false), run(4, 5, A, false)].map((e, i) => ({ ...e, key: `${e.key}:${i}` }));
  const old = fold([decl(), charter(), opened(1, 5, 'orders'), ...fails, ev(5, 'job.unblocked', { pr: 5 })]);
  assert.equal(bs(old, 'orders'), 'needs-work', 'the old rule, kept where the product sends neither fact');
  const held = [decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), ...fails];
  assert.equal(bs(fold(held), 'orders'), 'held-flaw');
  const s = fold([...held, ev(5, 'job.unblocked', { pr: 5 })]);
  assert.deepEqual([bs(s, 'orders'), s.modules.orders.own_fail_count], ['in-progress', 0]);
  assert.ok(s.slot_holders.orders);
  // a pass and the mark while held: held still (ARCH's question); the tool's ready refuses the mark there (commands.mjs)
  const h = fold([...held, run(5, 5, A), ready(6, 5)]);
  assert.equal(bs(h, 'orders'), 'held-flaw');
});

test('the jobs open with a run recorded when the rule switches on keep the old rule until they end; a job opened after takes the new', () => {
  const s = fold([decl(), charter(), opened(1, 5, 'orders'), run(2, 5, A), opened(3, 6, 'dates'), head(4, 6, A), head(5, 5, B), run(6, 5, B)]);
  assert.equal(s.jobs['5'].legacy, true);
  assert.equal(bs(s, 'orders'), 'ready-to-merge', 'legacy: a pass stands as before, the head is recorded but not read');
  assert.equal(s.jobs['6'].legacy, undefined);
  assert.equal(bs(fold([decl(), charter(), opened(3, 6, 'dates'), head(4, 6, A), run(5, 6, A)]), 'dates'), 'in-progress');
});

test('a mark or head before the job opens is queued and replayed; on an ended job it changes nothing; a refold gives the same state', () => {
  const evs = [decl(), charter(), ready(1, 5), head(1, 5, A), opened(2, 5, 'orders'), run(3, 5, A)];
  const s = fold(evs);
  assert.equal(bs(s, 'orders'), 'ready-to-merge');
  assert.equal(JSON.stringify(s), JSON.stringify(fold(evs)));
  const m = fold([decl(), charter(), opened(1, 5, 'orders'), head(1, 5, A), run(2, 5, A), ready(3, 5), ev(4, 'job.merged', { pr: 5 }), head(5, 5, B)]);
  assert.equal(bs(m, 'orders'), 'merged-frozen');
  assert.equal(m.jobs['5'].head, A);
});

test('the slots: a job that passed but is not marked counts running, so next sees no free slot', () => {
  const s = fold([decl(), charter(), ev(0, 'slots.set', { number: 1 }), ev(0, 'module.declared', { modules: [{ name: 'stock', order: 3, uses: [], converted: false }] }),
    opened(1, 5, 'orders'), head(1, 5, A), run(2, 5, A)]);
  assert.match(next(s, { now: t(59) }).why, /no free slot \(1 running of 1\)/);
});

test('validate: job.ready {pr}; job.head {pr, head: a commit}', () => {
  validate('job.ready', { pr: 5 });
  validate('job.head', { pr: 5, head: A });
  assert.throws(() => validate('job.ready', {}), /job.ready/);
  assert.throws(() => validate('job.head', { pr: 5, head: 'main' }), /job.head/);
});

test('the transition table: job.ready / job.head cells, and the old cells without `marks`', () => {
  const S = (from, kind, body = {}, cond = {}) => step(from, {}, { kind, body }, cond);
  assert.equal(S('in-progress', 'job.tests', { passed: true }).build_state, 'ready-to-merge');
  assert.equal(S('in-progress', 'job.tests', { passed: true }, { marks: true, pass_stands: false }).build_state, 'in-progress');
  assert.equal(S('in-progress', 'job.tests', { passed: true }, { marks: true, pass_stands: true }).build_state, 'ready-to-merge');
  assert.equal(S('in-progress', 'job.ready', {}, { marks: true, pass_stands: true }).build_state, 'ready-to-merge');
  assert.equal(S('ready-to-merge', 'job.head', {}, { marks: true, pass_stands: false }).build_state, 'in-progress');
  assert.equal(S('ready-to-merge', 'job.head', {}, { marks: true, pass_stands: true }).build_state, 'ready-to-merge');
  for (const st of ['blocked-provider', 'held-flaw', 'merged-frozen', 'settled']) for (const k of ['job.ready', 'job.head']) assert.deepEqual([S(st, k).build_state, S(st, k).flags], [st, []]);
  for (const st of ['needs-work', 'needs-conversion']) assert.deepEqual(S(st, 'job.ready').flags, ['lifecycle-before-opened']);
  assert.equal(S('held-flaw', 'job.unblocked').build_state, 'needs-work');
  assert.equal(S('held-flaw', 'job.unblocked', {}, { marks: true }).build_state, 'in-progress');
});
