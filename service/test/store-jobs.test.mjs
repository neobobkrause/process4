// A job's messages (design-iteration-3.md sections 3 and 4) on workerd's SQLite through Miniflare: each recognised as a
// repeat by the row it would change; a message about an ended job refused; the push's commit compared in the same step; a
// run's pass deleting only the rows it names at their counts; the merge's refusals read from the store; preflight.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStore } from './store-local.mjs';
import { fillSmall, usesOf, ifaceOf, IFACE_A, openJob } from './small-product.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

let n = 0;
const fresh = async (over = {}) => { const p = `j${++n}`; await fillSmall(s, p, over); return p; };
const QUOTE = { module: 'a', files: false, items: [{ item: 'quote', parts: [{ part: '', text: 'narrowed' }] }] };
const refused = async (fn, status) => { try { await fn(); } catch (e) { assert.equal(e.status, status, e.message); return e.body; } assert.fail('not refused'); };
const job = (p, pr) => s.get(p, '/job', { pr });

test('design section 4, R33: open a job: a repeat answers the open row, or "merged" once a merge row holds that pull request', async () => {
  const p = await fresh();
  const o = await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary', session: 's1' });
  assert.equal(o.opened, '1');
  assert.deepEqual(await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary', session: 's1' }), { already: 'open', pr: '1', module: 'b' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '1', changed: [] });
  assert.deepEqual(await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' }), { already: 'merged', pr: '1' });
});

test('R26, design Hand-out: no job opens while the stop stands, on a module with an open job, or on one a check session holds', async () => {
  const p = await fresh();
  await s.post(p, '/stop', { stopped: true, words: 'stop' });
  await refused(() => openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' }), 409);
  await s.post(p, '/stop', { stopped: false, words: 'go' });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await refused(() => openJob(s, p, { pr: '2', module: 'b', kind: 'ordinary' }), 409);
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [{ module: 'a', files: false, items: [{ item: 'Rooms', parts: [{ part: '.find', text: 'x' }] }] }] });
  await s.post(p, '/session', { id: 'k', role: 'check' });
  assert.equal((await s.post(p, '/check/take', { session: 'k' })).module, 'c');
  await refused(() => openJob(s, p, { pr: '3', module: 'c', kind: 'ordinary' }), 409);
});

test('design Hand-out: the job\'s row holds the work handed out: its requirement rows, open flaws and notice rows', async () => {
  const p = await fresh();
  await s.post(p, '/scope', { scope: { all: true }, requirements: [{ module: 'b', number: '7' }] });
  const f = await s.post(p, '/flaw', { module: 'b', words: 'w' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  const o = await openJob(s, p, { pr: '5', module: 'b', kind: 'ordinary' });
  assert.deepEqual(o.work, { requirements: ['7'], flaws: [f.id], notices: [{ provider: 'a', item: 'quote', part: '', count: 1 }] });
  assert.deepEqual((await job(p, '5')).work, o.work);
});

test('design section 4: a message about a job with no row is refused, saying the job has ended', async () => {
  const p = await fresh();
  for (const [path, body] of [['/push', { commit: 'c0' }], ['/run', { commit: 'h', pass: true, rows: [] }], ['/ready', { ready: true }], ['/block', { block: 'x' }], ['/unblock', {}], ['/declare', { same: [] }], ['/nothing', { rows: [] }], ['/job/session', { session: 'x' }]]) {
    const b = await refused(() => s.post(p, path, { pr: '99', ...body }), 404);
    assert.equal(b.ended, true, path);
  }
  assert.deepEqual(await s.post(p, '/close', { pr: '99' }), { already: 'closed', pr: '99' });
});

test('design Push/Test: the push\'s commit is compared in the same step; another commit is refused, answering the rows\' commit, nothing written; equal rows are a repeat', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [] });
  const newUses = usesOf('b', { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['b/x.ts:9'] }, { provider: 'a', item: 'Rooms', type: 'call', where: ['b/y.ts:1'] }] });
  const b = await refused(() => s.post(p, '/push', { pr: '1', commit: 'c0', uses: { put: newUses } }), 409);
  assert.equal(b.commit, 'm1');
  assert.deepEqual((await s.get(p, '/rows', { module: 'b', line: '1' })).uses, []);
  const w = await s.post(p, '/push', { pr: '1', commit: 'm1', uses: { put: newUses } });
  assert.equal(w.written, 2, 'two entries differ from the current ones (places changed; one new)');
  const again = await s.post(p, '/push', { pr: '1', commit: 'm1', uses: { put: newUses } });
  assert.deepEqual([again.written, again.already], [0, 'equal']);
  // the branch's own rows, whole: an entry deleted on the branch goes from them
  await s.post(p, '/push', { pr: '1', commit: 'm1', uses: { del: [newUses[1].key] } });
  assert.equal((await s.get(p, '/rows', { module: 'b', line: '1' })).uses.length, 1);
  assert.deepEqual((await s.get(p, '/uses', { module: 'b', line: '1' })).entries.map((e) => e.key), [newUses[0].key]);
});

test('design Test: a run is recorded once per commit; a pass deletes exactly the rows it names where their counts are unchanged; a fail raises the module\'s count', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE, { module: 'a', files: false, items: [{ item: 'Rooms', parts: [{ part: '', text: 'x' }] }] }] });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  const f = await s.post(p, '/run', { pr: '1', commit: 'h1', pass: false, rows: [{ provider: 'a', item: 'quote', part: '', count: 1 }] });
  assert.equal(f.result, 'fail');
  assert.equal((await s.post(p, '/run', { pr: '1', commit: 'h1', pass: true, rows: [] })).already, 'recorded');
  assert.equal((await s.get(p, '/module', { name: 'b' })).fails, 1);
  // provider's fault taken off (R7), once
  await s.post(p, '/run/provider', { pr: '1', commit: 'h1' });
  assert.equal((await s.post(p, '/run/provider', { pr: '1', commit: 'h1' })).already, 'recorded');
  assert.equal((await s.get(p, '/module', { name: 'b' })).fails, 0);
  // a newer merge tells b again of quote: the row is at count 2 now
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [QUOTE] });
  const pass = await s.post(p, '/run', { pr: '1', commit: 'h2', pass: true, rows: [{ provider: 'a', item: 'quote', part: '', count: 1 }] });
  assert.equal(pass.deleted, 0, 'the row moved to count 2: a pass at count 1 leaves it');
  const pass2 = await s.post(p, '/run', { pr: '1', commit: 'h3', pass: true, rows: [{ provider: 'a', item: 'quote', part: '', count: 2 }] });
  assert.equal(pass2.deleted, 1);
  assert.deepEqual((await job(p, '1')).run, { commit: 'h3', result: 'pass', rows: [{ provider: 'a', item: 'quote', part: '', count: 2 }] });
});

test('design section 4: ready, block, unblock and a declared meaning are repeats where the cell holds them', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'c', kind: 'conversion' });
  assert.equal((await s.post(p, '/ready', { pr: '1', ready: true })).ready, true);
  assert.equal((await s.post(p, '/ready', { pr: '1', ready: true })).already, 'set');
  await s.post(p, '/block', { pr: '1', block: 'waits on a', cause: 'a' });
  assert.equal((await s.post(p, '/block', { pr: '1', block: 'waits on a', cause: 'a' })).already, 'set');
  assert.deepEqual((await job(p, '1')).block, { words: 'waits on a', cause: ['a'] });
  await s.post(p, '/unblock', { pr: '1' });
  assert.equal((await s.post(p, '/unblock', { pr: '1' })).already, 'unblocked');
  await s.post(p, '/declare', { pr: '1', meanings: { find: 'now returns null when absent' }, same: ['size'] });
  assert.equal((await s.post(p, '/declare', { pr: '1', meanings: { find: 'now returns null when absent' }, same: ['size'] })).already, 'declared');
  assert.deepEqual((await job(p, '1')).declared, { meanings: { find: 'now returns null when absent' }, same: ['size'] });
  await s.post(p, '/job/session', { pr: '1', session: 'new' });
  assert.equal((await s.post(p, '/job/session', { pr: '1', session: 'new' })).already, 'set');
});

test('R25, design Told: nothing to change deletes only the rows named at their counts; refused for a whole-module notice or one whose check failed; a repeat finds them gone', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE, { module: 'c', files: true, items: [] }] });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await openJob(s, p, { pr: '2', module: 'c', kind: 'ordinary' });
  const r = await s.post(p, '/nothing', { pr: '1', rows: [{ provider: 'a', item: 'quote', part: '', count: 1 }] });
  assert.equal(r.deleted, 1);
  assert.equal((await s.post(p, '/nothing', { pr: '1', rows: [{ provider: 'a', item: 'quote', part: '', count: 1 }] })).already, 'gone');
  await refused(() => s.post(p, '/nothing', { pr: '2', rows: [{ provider: '', item: '', part: '', count: 1 }] }), 409);
  // a failed check: refused
  const q = await fresh();
  await s.post(q, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  await s.post(q, '/session', { id: 'k', role: 'check' });
  const t = await s.post(q, '/check/take', { session: 'k' });
  await s.post(q, '/check/result', { session: 'k', module: 'b', pass: false, rows: t.rows });
  await openJob(s, q, { pr: '3', module: 'b', kind: 'ordinary' });
  await refused(() => s.post(q, '/nothing', { pr: '3', rows: [{ provider: 'a', item: 'quote', part: '', count: 1 }] }), 409);
});

test('section 2 "jobs", "uses": a close deletes the job\'s row and its branch rows; each flaw it was handed counts one more time handed back, in the round it was handed back (round.md point 4); a repeat finds no row', async () => {
  const p = await fresh();
  const f = await s.post(p, '/flaw', { module: 'b', words: 'w' });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/push', { pr: '1', commit: 'c0', uses: { put: usesOf('b') }, interface: { put: ifaceOf('b', { x: { kind: 'function' } }) } });
  assert.equal((await s.get(p, '/rows', { module: 'b', line: '1' })).uses.length, 1);
  await s.post(p, '/close', { pr: '1' });
  assert.deepEqual(await s.get(p, '/rows', { module: 'b', line: '1' }), { uses: [], interface: [], next: null });
  assert.deepEqual((await s.get(p, '/module', { name: 'b' })).flaws, [{ id: f.id, words: 'w', handed: 1, handed_in: { tranche: 't1', number: 1 } }]);
  assert.equal((await s.post(p, '/close', { pr: '1' })).already, 'closed');
  // the module that handed it back is finished for the round: its next job is in the next round
  await s.post(p, '/round', { tranche: 't1', number: 2 });
  await openJob(s, p, { pr: '2', module: 'b', kind: 'ordinary' });
  await s.post(p, '/close', { pr: '2' });
  const m = await s.get(p, '/module', { name: 'b' });
  assert.equal(m.question, true, 'R7: a flaw handed back twice is a design question');
});

test('R18/R19/R26, R20: the merge\'s refusals and the order ready jobs merge, from the rows (direct providers by the branch rows)', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'a', kind: 'ordinary' });
  await openJob(s, p, { pr: '2', module: 'b', kind: 'ordinary' });
  await openJob(s, p, { pr: '3', module: 'd', kind: 'ordinary' });
  for (const pr of ['1', '2', '3']) await s.post(p, '/ready', { pr, ready: true });
  let mo = await s.get(p, '/merge-order');
  assert.deepEqual(mo.ready.map((r) => [r.pr, r.may, r.waits.map((w) => w.module)]), [['1', true, []], ['2', false, ['a']], ['3', false, ['a']]]);
  // b's branch no longer uses a: it waits on nothing
  await s.post(p, '/push', { pr: '2', interface: { put: ifaceOf('b', { x: { kind: 'function' } }) } });
  mo = await s.get(p, '/merge-order');
  assert.deepEqual(mo.ready.map((r) => [r.pr, r.may]), [['1', true], ['2', true], ['3', false]]);
  // a notice row waiting for d's module refuses it too; the stop refuses every job's
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [{ module: 'a', files: true, items: [] }] });
  const c = await s.get(p, '/merge-check', { pr: '3' });
  assert.deepEqual([c.notices.length, c.providers.map((x) => x.pr)], [1, ['1']]);
  await s.post(p, '/stop', { stopped: true, words: 'halt' });
  assert.equal((await s.get(p, '/merge-check', { pr: '2' })).may, false);
  assert.equal((await s.get(p, '/merge-check', { pr: '2' })).stop, true);
  // his answer to point 7 (15 Dec 2026, "7. as recommended": PROCESS's recommendation): the tranche's pull request into main is
  // held; one that is neither a job's nor the tranche's still lands
  assert.deepEqual(await s.get(p, '/merge-check', { pr: '90', kind: 'tranche' }), { pr: '90', job: false, stop: true, may: false });
  for (const kind of ['drop', 'opening']) assert.equal((await s.get(p, '/merge-check', { pr: '92', kind })).may, false, `a ${kind} is held`);
  assert.deepEqual(await s.get(p, '/merge-check', { pr: '91' }), { pr: '91', job: false, stop: false, may: true });
  assert.equal((await s.get(p, '/merge-check', { pr: '91', kind: 'other' })).may, true);
  // his answer "22. as recommended" (15 Dec 2026): another pull request whose changes touch a module's files, sent as
  // kind=code by the tool, is held too
  assert.deepEqual(await s.get(p, '/merge-check', { pr: '93', kind: 'code' }), { pr: '93', job: false, stop: true, may: false });
  await s.post(p, '/stop', { stopped: false, words: 'go' });
  assert.equal((await s.get(p, '/merge-check', { pr: '90', kind: 'tranche' })).may, true);
  assert.deepEqual(await s.get(p, '/merge-check', { pr: '93', kind: 'code' }), { pr: '93', job: false, stop: false, may: true }, 'without the stop nothing holds it');
});

test('design Push, preflight: a branch\'s changed interface parts and whom a merge of it would tell; an added item tells no one', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'a', kind: 'ordinary' });
  await openJob(s, p, { pr: '2', module: 'c', kind: 'ordinary' });
  const rec = { ...IFACE_A, quote: { kind: 'function', accepts: { k: 'num' } }, added: { kind: 'function' } };
  await s.post(p, '/push', { pr: '1', commit: 'c0', interface: { put: ifaceOf('a', rec) } });
  const pf = await s.get(p, '/preflight', { pr: '1' });
  assert.deepEqual([...new Set(pf.changes.map((c) => c.item))], ['quote'], 'the new item is an addition: not a change');
  assert.deepEqual(pf.told.map((t) => [t.module, t.item, t.part]).sort(), [['b', 'quote', ''], ['d', '', 'files']]);
  assert.deepEqual(pf.told_jobs, []);
  // c's branch starts using quote: preflight names c's job
  await s.post(p, '/push', { pr: '2', commit: 'c0', uses: { put: usesOf('c', { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['c:1'] }] }) } });
  assert.deepEqual((await s.get(p, '/preflight', { pr: '1' })).told_jobs, [{ module: 'c', pr: '2' }]);
});

test('design Told: a merge tells an open job by its branch rows as well as the module\'s current rows', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '2', module: 'c', kind: 'ordinary' });
  await s.post(p, '/push', { pr: '2', commit: 'c0', uses: { put: usesOf('c', { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['c:1'] }] }) } });
  const out = await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  assert.deepEqual(out.told, [{ pr: '2', module: 'c' }], 'the answer names the open jobs told');
  assert.equal((await s.get(p, '/module', { name: 'b' })).notices.length, 1, 'b, with no job, has its row');
});

test('design "Push" names no comparison, "Test" does: a push without a commit replaces the branch rows whatever the rows\' commit; one with it is compared', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [] });
  assert.equal((await s.post(p, '/push', { pr: '1', uses: { put: usesOf('b') } })).written, 1, 'mid-work: no comparison');
  await refused(() => s.post(p, '/push', { pr: '1', commit: 'c0', uses: { put: [] } }), 409);
});

test('R36 with branch rows held whole: the first push sends all of the module\'s rows; a merge that replaces the module\'s current rows leaves the branch rows as pushed', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'c', kind: 'ordinary' });
  assert.deepEqual((await s.get(p, '/rows', { module: 'c', line: '1' })).uses, [], 'not pushed: no branch rows');
  assert.deepEqual((await s.get(p, '/uses', { module: 'c', line: '1' })).entries, []);
  const mine = usesOf('c');
  await s.post(p, '/push', { pr: '1', uses: { put: mine } });
  const before = await s.get(p, '/rows', { module: 'c', line: '1' });
  assert.equal(before.uses.length, 1, 'held even though equal to the current rows');
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [{ module: 'c', files: true, items: [] }], rows: [{ module: 'c', uses: { put: usesOf('c', { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['c:7'] }] }), del: mine.map((r) => r.key) } }] });
  assert.deepEqual(await s.get(p, '/rows', { module: 'c', line: '1' }), before);
  // the tool compares with the branch's own stored rows: the same rows again write nothing
  assert.equal((await s.post(p, '/push', { pr: '1', uses: { put: mine } })).already, 'equal');
});

test('R18, design Told: a job that has not pushed is read by its module\'s current rows', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'a', kind: 'ordinary' });
  await openJob(s, p, { pr: '2', module: 'b', kind: 'ordinary' });
  await s.post(p, '/ready', { pr: '2', ready: true });
  assert.deepEqual((await s.get(p, '/merge-check', { pr: '2' })).providers.map((x) => x.module), ['a']);
  const out = await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  assert.deepEqual(out.told, [{ pr: '2', module: 'b' }]);
});

test('design/02 l.35 ("When the other module merges, the job is made ready again"): a job blocked by two modules waits for both; each merge takes its module off; the last ends the block, and the merge names the job', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'a', kind: 'ordinary' });
  await openJob(s, p, { pr: '2', module: 'b', kind: 'ordinary' });
  await openJob(s, p, { pr: '3', module: 'd', kind: 'ordinary' });
  await s.post(p, '/block', { pr: '3', block: 'a, b: their kinds disagree', cause: ['a', 'b'] });
  assert.deepEqual((await job(p, '3')).block.cause, ['a', 'b']);
  assert.equal((await s.get(p, '/slots')).jobs_blocked, 1, 'a blocked job uses no slot (R8)');
  const one = await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '1', changed: [] });
  assert.deepEqual(one.unblocked, []);
  assert.deepEqual((await job(p, '3')).block, { words: 'a, b: their kinds disagree', cause: ['b'] });
  const two = await s.post(p, '/merge', { commit: 'm2', compared: 'm1', pr: '2', changed: [] });
  assert.deepEqual(two.unblocked, [{ pr: '3', module: 'd' }]);
  assert.equal((await job(p, '3')).block, null);
});

test('R5 (a conversion purpose hands out a provider\'s correction a blocked conversion waits on) reads the cause\'s list', async () => {
  const p = await fresh({ purposes: [{ name: 'convert', kind: 'conversions-only', notices: false }], current: 0, modules: ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: name !== 'd' })) }, { settle: false });
  await openJob(s, p, { pr: '4', module: 'd', kind: 'conversion' });
  await s.post(p, '/flaw', { module: 'b', words: 'its stated kind is narrower than its code' });
  assert.deepEqual((await s.get(p, '/module', { name: 'b' })).work_for, null, 'a flaw is not a conversion purpose\'s work');
  await s.post(p, '/block', { pr: '4', block: 'a, b: b must widen', cause: ['a', 'b'] });
  assert.equal((await s.get(p, '/module', { name: 'b' })).work_for, 'job');
});

test('the owner\'s "Decision: A, allow the fix now" (conversion-purpose.md, "where ARCH names the correction in the conversion\'s work"): a correction is kept in a conversion\'s work, added once; refused for any other job', async () => {
  const p = await fresh({ modules: ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: name !== 'd' })) }, { settle: false });
  const o = await openJob(s, p, { pr: '5', module: 'd', kind: 'conversion', correction: 'fix the memory bound test of d' });
  assert.deepEqual(o.work.corrections, ['fix the memory bound test of d']);
  assert.equal((await s.post(p, '/job/correction', { pr: '5', correction: 'fix the memory bound test of d' })).already, 'set');
  await s.post(p, '/job/correction', { pr: '5', correction: 'and its time bound' });
  assert.deepEqual((await job(p, '5')).work.corrections, ['fix the memory bound test of d', 'and its time bound']);
  await openJob(s, p, { pr: '6', module: 'a', kind: 'ordinary' });
  await refused(() => s.post(p, '/job/correction', { pr: '6', correction: 'x' }), 400);
  await refused(() => openJob(s, p, { pr: '7', module: 'b', kind: 'ordinary', correction: 'x' }), 400);
});

test('design Test ("the push sends its rows and the shared commit it took in as one request ... so every merge after its push sees this branch\'s rows"): the push the store takes answers the module\'s notice rows as they stand in that same step; a merge after it re-tells at a newer commit, which the next push names', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  const one = await s.post(p, '/push', { pr: '1', commit: 'm1', uses: { put: [] } });
  assert.deepEqual(one.notices.map((r) => [r.provider, r.item, r.count]), [['a', 'quote', 1]]);
  assert.equal((await s.post(p, '/push', { pr: '1', uses: { put: [] } })).notices, undefined, 'a push mid-work names no commit and answers none');
  // a provider's merge after the push: told anew at count 2; the push at the old commit is refused, the one at the new answers it
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [QUOTE] });
  await refused(() => s.post(p, '/push', { pr: '1', commit: 'm1', uses: { put: [] } }), 409);
  const two = await s.post(p, '/push', { pr: '1', commit: 'm2', uses: { put: [] } });
  assert.deepEqual(two.notices.map((r) => r.count), [2]);
  const run = await s.post(p, '/run', { pr: '1', commit: 'h2', pass: true, rows: two.notices.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  assert.equal(run.deleted, 1);
});
