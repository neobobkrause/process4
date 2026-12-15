// The store's part of the four fixes the owner chose on 15 December 2026 ("build 1, 10, 17 and 25 as described"), each test
// named after the rule it holds and the audit's finding (round-3-open.txt). On workerd's SQLite through Miniflare.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStore } from './store-local.mjs';
import { fillSmall } from './small-product.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

let n = 0;
const fresh = async (over = {}, o) => { const p = `o${++n}`; await fillSmall(s, p, over, o); return p; };
const refused = async (fn, status) => { try { await fn(); } catch (e) { assert.equal(e.status, status, e.message); return e.body; } assert.fail('not refused'); };

test('round.md point 4 ("the module that handed it back is finished for the round"), his "1. as recommended", audit N23: a module whose job hands a flaw back gets no job work in the same round, its other work too; offered again when the next round opens, and in a new tranche\'s round of the same number', async () => {
  const p = await fresh();
  const id = (await s.post(p, '/flaw', { module: 'b', words: 'the total is wrong' })).id;
  assert.deepEqual((await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' })).work.flaws, [id]);
  await s.post(p, '/close', { pr: '1' });
  // other work the purpose allows does not override it
  await s.post(p, '/scope', { scope: null, requirements: [{ module: 'b', number: 'R1' }] });
  let m = await s.get(p, '/module', { name: 'b' });
  assert.deepEqual([m.flaws[0].handed, m.flaws[0].handed_in, m.finished, m.state, m.work_for], [1, { tranche: 't1', number: 1 }, true, 'finished for the round', null]);
  let plan = await s.get(p, '/plan');
  assert.ok(!plan.hand_out.includes('b') && !plan.waiting.some((w) => w.module === 'b'), 'the plan gives it no work');
  assert.deepEqual(plan.finished, ['b'], 'the plan names it finished for the round');
  const no = await refused(() => s.post(p, '/job/open', { pr: '2', module: 'b', kind: 'ordinary' }), 409);
  assert.equal(no.finished, true);
  assert.match(no.error, /finished for the round/);
  // the next round: offered again
  await s.post(p, '/round', { tranche: 't1', number: 2 });
  m = await s.get(p, '/module', { name: 'b' });
  assert.deepEqual([m.finished, m.work_for], [false, 'job']);
  plan = await s.get(p, '/plan');
  assert.ok(plan.hand_out.includes('b'));
  assert.deepEqual(plan.finished, []);
  assert.deepEqual((await s.post(p, '/job/open', { pr: '2', module: 'b', kind: 'ordinary' })).work.flaws, [id]);
  // handed back in t1 round 2, then a new tranche t2 opens at round 1: a round's number alone repeats, the pair does not
  await s.post(p, '/close', { pr: '2' });
  await s.post(p, '/round', { tranche: 't1', number: 1 });
  assert.equal((await s.get(p, '/module', { name: 'b' })).finished, false, 'the flaw was handed back in round 2, not this one');
  await s.post(p, '/round', { tranche: 't1', number: 2 });
  assert.equal((await s.get(p, '/module', { name: 'b' })).finished, true);
  await s.post(p, '/round', { tranche: 't2', number: 2 });
  assert.equal((await s.get(p, '/module', { name: 'b' })).finished, false, 'another tranche\'s round of the same number');
});

test('his "10. as recommended" ("we don\'t rerun tests that might have already passed"), audit N20: the last run of a pull request that is not a job\'s: a run at the same commit is a repeat, never rewritten; none is never written over a fail at the same commit; deleted by the step that records its merge, and by its close', async () => {
  const p = await fresh();
  assert.deepEqual(await s.get(p, '/pr-run', { pr: '40' }), { pr: '40', run: null });
  assert.deepEqual(await s.post(p, '/pr-run', { pr: '40', commit: 'h1', result: 'pass' }), { pr: '40', commit: 'h1', result: 'pass' });
  assert.deepEqual(await s.post(p, '/pr-run', { pr: '40', commit: 'h1', result: 'fail' }), { already: 'recorded', pr: '40', commit: 'h1', result: 'pass' }, 'the same commit: a repeat, not rewritten');
  await s.post(p, '/pr-run', { pr: '40', commit: 'h2', result: 'fail' });
  assert.deepEqual(await s.post(p, '/pr-run', { pr: '40', commit: 'h2', result: 'none' }), { already: 'recorded', pr: '40', commit: 'h2', result: 'fail' }, 'no none over a fail at the same commit');
  assert.deepEqual((await s.get(p, '/pr-run', { pr: '40' })).run, { commit: 'h2', result: 'fail' });
  await refused(() => s.post(p, '/pr-run', { pr: '40', commit: 'h3', result: 'maybe' }), 400);
  // its merge's step deletes it
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '40', kind: 'other', changed: [] });
  assert.equal((await s.get(p, '/pr-run', { pr: '40' })).run, null);
  // its close deletes it; a repeat finds no row
  await s.post(p, '/pr-run', { pr: '41', commit: 'h9', result: 'pass' });
  assert.deepEqual(await s.post(p, '/close', { pr: '41' }), { closed: '41', module: null });
  assert.equal((await s.get(p, '/pr-run', { pr: '41' })).run, null);
  assert.equal((await s.post(p, '/close', { pr: '41' })).already, 'closed');
});
