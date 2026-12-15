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

test('his "10. as recommended" ("we don\'t rerun tests that might have already passed"), audit N20: the last run of a pull request that is not a job\'s: a run at the same commit is a repeat, never rewritten; none is never written over a fail at the same commit; deleted by the step that records its merge, and where it merged unrecorded', async () => {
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
  // merged where no merge step records it (into another base): deleted by its number; a repeat finds no row
  await s.post(p, '/pr-run', { pr: '41', commit: 'h9', result: 'pass' });
  assert.deepEqual(await s.post(p, '/close', { pr: '41', merged: true }), { closed: '41', module: null });
  assert.equal((await s.get(p, '/pr-run', { pr: '41' })).run, null);
  assert.equal((await s.post(p, '/close', { pr: '41', merged: true })).already, 'closed');
});

test('his "C: build as you\'re now recommending" (15 Dec 2026), audit round 6 jobs new 2: a close unmerged keeps the last run of a pull request that is not a job\'s, so a reopen finds the fail; a run at a new commit replaces it; every one is deleted when the tranche ends, by its merge into main and by a drop', async () => {
  for (const end of ['tranche', 'drop']) {
    const p = await fresh();
    await s.post(p, '/pr-run', { pr: '50', commit: 'h1', result: 'fail' });
    assert.equal((await s.post(p, '/close', { pr: '50' })).already, 'closed', 'a close unmerged changes nothing');
    assert.deepEqual((await s.get(p, '/pr-run', { pr: '50' })).run, { commit: 'h1', result: 'fail' });
    assert.equal((await s.post(p, '/pr-run', { pr: '50', commit: 'h1', result: 'none' })).result, 'fail', 'reopened: the fail stands at that commit');
    await s.post(p, '/pr-run', { pr: '50', commit: 'h2', result: 'pass' });
    assert.deepEqual((await s.get(p, '/pr-run', { pr: '50' })).run, { commit: 'h2', result: 'pass' }, 'replaced at a new commit');
    await s.post(p, '/pr-run', { pr: '51', commit: 'h3', result: 'fail' });
    await s.post(p, '/merge', { commit: 'e1', compared: 'c0', kind: end, changed: [] });
    for (const pr of ['50', '51']) assert.equal((await s.get(p, '/pr-run', { pr })).run, null, `after the ${end}`);
  }
});

test('his "1. as recommended" ("the module gets no work until the next round"), round.md point 4, audit round 6 store new 1: a flaw handed back, then set aside or placed again on another module in the same round, still holds the module finished for the round; the next round frees it', async () => {
  const p = await fresh();
  const id = (await s.post(p, '/flaw', { module: 'b', words: 'the sum is off' })).id;
  await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/close', { pr: '1' });
  await s.post(p, '/scope', { scope: null, requirements: [{ module: 'b', number: 'R1' }] });
  // ARCH sets the flaw aside and places it again on another module, in the same round
  await s.post(p, '/flaw/aside', { id });
  await s.post(p, '/flaw', { module: 'c', words: 'the sum is off' });
  const m = await s.get(p, '/module', { name: 'b' });
  assert.deepEqual([m.finished, m.state, m.work_for], [true, 'finished for the round', null]);
  assert.deepEqual((await s.get(p, '/plan')).finished, ['b']);
  assert.equal((await refused(() => s.post(p, '/job/open', { pr: '2', module: 'b', kind: 'ordinary' }), 409)).finished, true);
  await s.post(p, '/round', { tranche: 't1', number: 2 });
  assert.deepEqual([(await s.get(p, '/module', { name: 'b' })).finished, (await s.get(p, '/module', { name: 'b' })).work_for], [false, 'job']);
});

test('his "1. as recommended", audit round 6 store new 7 and jobs new 7: the round a flaw was handed back in does not outlive its tranche: after a drop, or the tranche\'s merge into main, a new tranche of the same name and round number holds no module by it', async () => {
  for (const end of ['drop', 'tranche']) {
    const p = await fresh();
    await s.post(p, '/flaw', { module: 'b', words: `open after the ${end}` });
    await s.post(p, '/job/open', { pr: '1', module: 'b', kind: 'ordinary' });
    await s.post(p, '/close', { pr: '1' });
    assert.equal((await s.get(p, '/module', { name: 'b' })).finished, true);
    await s.post(p, '/merge', { commit: 'e1', compared: 'c0', kind: end, changed: [] });
    // a new tranche of the same name, at round 1
    await s.post(p, '/round', { tranche: 't1', number: 1 });
    const m = await s.get(p, '/module', { name: 'b' });
    assert.deepEqual([m.finished, m.work_for, m.flaws.length, m.flaws[0].handed, m.flaws[0].handed_in], [false, 'job', 1, 1, null], `after a ${end}`);
    assert.deepEqual((await s.get(p, '/plan')).finished, []);
  }
});

test('his "10. as recommended", audit round 6 store new 6: the store refuses a kept run for a job\'s pull request (its runs are on its job row)', async () => {
  const p = await fresh();
  await s.post(p, '/scope', { scope: null, requirements: [{ module: 'b', number: 'R1' }] });
  await s.post(p, '/job/open', { pr: '7', module: 'b', kind: 'ordinary' });
  const no = await refused(() => s.post(p, '/pr-run', { pr: '7', commit: 'h1', result: 'pass' }), 409);
  assert.match(no.error, /pull request 7 is a job's: its runs are kept on its job row/);
  assert.equal((await s.get(p, '/pr-run', { pr: '7' })).run, null);
});

test('build-plan-redesign.md point 7 (the system does not run on a store not yet filled), audit round 6 store new 5 and jobs new 3: before the fill the store refuses a kept run, a flaw and a flaw set aside, as it refuses the round', async () => {
  const p = `unfilled${++n}`;
  for (const [path, body] of [['/pr-run', { pr: '40', commit: 'h1', result: 'pass' }], ['/flaw', { module: 'b', words: 'early' }], ['/flaw/aside', { id: 1 }], ['/round', { tranche: 't1', number: 1 }]]) {
    const no = await refused(() => s.post(p, path, body), 409);
    assert.equal(no.unfilled, true, path);
    assert.match(no.error, /the fill comes first/);
  }
  assert.equal((await s.get(p, '/pr-run', { pr: '40' })).run, null);
});

test('requirement 26 ("Only you set and lift it"), audit round 6 store new 3: the fill keeps a stop, a scheduled stop and a slot number written before it; its file\'s are entered only where the store holds none', async () => {
  const p = `prefill${++n}`;
  await s.post(p, '/stop', { stopped: true, words: 'Instruction: stop the build' });
  await s.post(p, '/stop/scheduled', { at: 'round', words: 'Instruction: stop at the round\'s end' });
  await s.post(p, '/slots', { number: 3 });
  await fillSmall(s, p, { stop: { stopped: false, words: 'not stopped' }, scheduled: { at: 'purpose', words: 'from the file' }, slots: 9 }, { settle: false });
  const st = await s.get(p, '/settings');
  assert.deepEqual([st.stop, st.scheduled, st.slots], [{ stopped: true, words: 'Instruction: stop the build' }, { at: 'round', words: 'Instruction: stop at the round\'s end' }, 3]);
  // none held: the file's are entered
  const q = `prefill${++n}`;
  await fillSmall(s, q, { stop: { stopped: true, words: 'from the file' }, scheduled: { at: 'round', words: 'from the file' }, slots: 5 }, { settle: false });
  const st2 = await s.get(q, '/settings');
  assert.deepEqual([st2.stop, st2.scheduled, st2.slots], [{ stopped: true, words: 'from the file' }, { at: 'round', words: 'from the file' }, 5]);  // audit round 7 store: a scheduled stop cancelled before the fill is not put back by the fill's file
  for (const first of [true, false]) {
    const c = `prefill${++n}`;
    if (first) await s.post(c, '/stop/scheduled', { at: 'round', words: 'Instruction: stop at the round\'s end' });
    await s.post(c, '/stop/scheduled', { at: null });
    await fillSmall(s, c, { scheduled: { at: 'round', words: 'from the file' } }, { settle: false });
    assert.equal((await s.get(c, '/settings')).scheduled, null);
    assert.equal((await s.post(c, '/stop/scheduled', { at: null })).already, 'set');
  }
});

test('the fill at real size (15 Dec 2026: a whole module in one request got no answer): a module\'s rows come in several requests, and a request marked first drops what an earlier pass left on that line', async () => {
  const p = `few${++n}`;
  const row = (item) => ({ item, part: '', data: `d-${item}` });
  // an earlier pass that stopped partway: two requests of module a's rows
  await s.post(p, '/fill/rows', { module: 'a', first: true, interface: { put: [row('old1')] } });
  await s.post(p, '/fill/rows', { module: 'a', interface: { put: [row('old2')] } });
  // the pass that goes on reads module a again: its first request drops both, the next adds to it
  await s.post(p, '/fill/rows', { module: 'a', first: true, interface: { put: [row('x')] } });
  await s.post(p, '/fill/rows', { module: 'a', interface: { put: [row('y')] } });
  await s.post(p, '/fill/rows', { module: 'b', first: true, interface: { put: [row('z')] } });
  await s.post(p, '/fill', { commit: 'c'.repeat(40), modules: [{ name: 'a', place: 0, converted: false }, { name: 'b', place: 1, converted: false }], stop: { stopped: true, words: 'w' } });
  assert.deepEqual((await s.get(p, '/rows', { module: 'a' })).interface.map((r) => r[0]).sort(), ['x', 'y']);
  assert.deepEqual((await s.get(p, '/rows', { module: 'b' })).interface.map((r) => r[0]), ['z']);
});

