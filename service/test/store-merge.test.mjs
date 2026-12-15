// The store's one step for a merge (design-iteration-3.md section 3, "The store's one step", parts 1-5), on workerd's
// SQLite through Miniflare: its refusals, merges recorded twice and out of order, who is told, the whole-module notice,
// the merges that tell no one, the drop and the tranche's end, and every deletion point of section 2 the merge owns.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStore, fillSmall, usesOf, ifaceOf, IFACE_A } from '../lib/store-local.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

let n = 0;
const fresh = async (over = {}) => { const p = `m${++n}`; await fillSmall(s, p, over); return p; };
const QUOTE = (text = 'narrowed', files = false) => ({ module: 'a', files, items: [{ item: 'quote', parts: [{ part: '', text }] }] });
const notices = async (p, m) => (await s.get(p, '/module', { name: m })).notices;
const settings = (p) => s.get(p, '/settings');
const refused = async (fn, status) => { try { await fn(); } catch (e) { assert.equal(e.status, status, e.message); return e.body; } assert.fail('not refused'); };

test('design step 1, R33: a merge sent twice answers "already recorded" and changes nothing; a recorded older commit too', async () => {
  const p = await fresh();
  const first = await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE()] });
  assert.equal(first.count, 1);
  const again = await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE()] });
  assert.deepEqual(again, { already: 'recorded', commit: 'm1' });
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [] });
  assert.equal((await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE()] })).already, 'recorded');
  const st = await settings(p);
  assert.deepEqual([st.merges, st.commit], [2, 'm2']);
  assert.equal((await notices(p, 'b'))[0].count, 1, 'the notice of m1 is not written again');
});

test('design step: refused where "compared against" is not the commit the rows describe, answering that commit; nothing written (merges recorded oldest first)', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [] });
  const body = await refused(() => s.post(p, '/merge', { commit: 'm3', compared: 'm2', kind: 'other', changed: [QUOTE()] }), 409);
  assert.equal(body.commit, 'm1');
  assert.deepEqual(await notices(p, 'b'), []);
  assert.equal((await settings(p)).merges, 1);
  // the unrecorded m2 recorded in its place first, then m3
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [] });
  await s.post(p, '/merge', { commit: 'm3', compared: 'm2', kind: 'other', changed: [QUOTE()] });
  assert.equal((await notices(p, 'b'))[0].count, 3);
});

test('design step parts 2-5 and R23/R24: told by the part used; rows replaced; branch rows, job row and handed flaws dealt with; answer names the open jobs told and those whose requirements changed', async () => {
  const p = await fresh();
  const { id } = await s.post(p, '/flaw', { module: 'a', words: 'quote rounds wrong' });
  await s.post(p, '/job/open', { pr: '10', module: 'a', kind: 'ordinary', session: 'sa' });
  await s.post(p, '/job/open', { pr: '11', module: 'b', kind: 'ordinary', session: 'sb' });
  await s.post(p, '/job/open', { pr: '12', module: 'c', kind: 'ordinary', session: 'sc' });
  const branchA = ifaceOf('a', { ...IFACE_A, quote: { kind: 'function', accepts: { k: 'num' }, handsBack: { k: 'num' } } });
  await s.post(p, '/push', { pr: '10', commit: 'c0', uses: { put: [] }, interface: { put: branchA } });
  await s.post(p, '/run', { pr: '10', commit: 'h1', pass: false, rows: [] });
  assert.equal((await s.get(p, '/module', { name: 'a' })).fails, 1);
  const out = await s.post(p, '/merge', {
    commit: 'm1', compared: 'c0', pr: '10', changed: [QUOTE('accepts a number, not a string', true)],
    rows: [{ module: 'a', interface: { put: branchA } }],
    requirements: [{ module: 'c', numbers: ['4'] }],
  });
  // part 2: b uses quote whole: told; d reads a's files: told; c uses only Rooms.find: not told; a (the job's own) no notice
  assert.deepEqual(await notices(p, 'b'), [{ provider: 'a', item: 'quote', part: '', count: 1, what: 'accepts a number, not a string', holder: null, failed: false }]);
  assert.deepEqual((await notices(p, 'd')).map((r) => [r.provider, r.item, r.part]), [['a', '', 'files']]);
  assert.deepEqual(await notices(p, 'c'), []);
  assert.deepEqual(await notices(p, 'a'), []);
  assert.deepEqual(out.told, [{ pr: '11', module: 'b' }]);
  assert.deepEqual(out.requirements_changed, [{ pr: '12', module: 'c' }]);
  // part 3: current interface rows are those sent; the job's branch rows are gone
  const rows = await s.get(p, '/rows', { module: 'a', line: '10' });
  assert.deepEqual([rows.uses, rows.interface], [[], []]);
  const cur = await s.get(p, '/rows', { module: 'a' });
  assert.equal(cur.interface.length, branchA.length);
  // part 4: requirement rows as sent; the flaw handed to the job fixed by this merge
  assert.deepEqual((await s.get(p, '/module', { name: 'c' })).requirements, ['4']);
  assert.deepEqual((await s.get(p, '/module', { name: 'a' })).flaws, []);
  // part 5: the merge row, count, commit; the job's row gone; the module's count of failed runs none (R7)
  const h = await s.get(p, '/happened', { module: 'a' });
  assert.deepEqual(h.merges, [{ commit: 'm1', pr: '10', module: 'a', kind: 'ordinary', count: 1, round: 1 }]);
  assert.equal((await s.get(p, '/module', { name: 'a' })).fails, 0);
  await refused(() => s.get(p, '/job', { pr: '10' }), 404);
  assert.equal(id > 0, true);
});

test('R23: a change to member .size of Rooms tells no one using only .find; a change to .find tells c', async () => {
  const p = await fresh();
  const rooms = (part) => ({ module: 'a', files: false, items: [{ item: 'Rooms', parts: [{ part, text: `${part} changed` }] }] });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [rooms('.size')] });
  assert.deepEqual(await notices(p, 'c'), []);
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [rooms('.find')] });
  assert.deepEqual((await notices(p, 'c')).map((r) => [r.item, r.part, r.count]), [['Rooms', '.find', 2]]);
  assert.deepEqual(await notices(p, 'd'), [], 'files: false tells no reader of the files');
});

test('design step 2: a module whose own files another merge changed gets a whole-module notice; it replaces its part rows keeping "check failed"', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE()] });
  // a check of b's notice fails: "check failed"
  await s.post(p, '/session', { id: 'k1', role: 'check' });
  const t = await s.post(p, '/check/take', { session: 'k1' });
  assert.equal(t.module, 'b');
  await s.post(p, '/check/result', { session: 'k1', module: 'b', pass: false, rows: t.rows });
  // a merge that is not b's job's changes b's files
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [{ module: 'b', files: true, items: [] }] });
  assert.deepEqual((await notices(p, 'b')).map((r) => [r.provider, r.item, r.part, r.count, r.failed]), [['', '', '', 2, true]]);
});

test('design section 8: a whole-module notice told again is replaced at the new count, so a pass on older code does not delete it', async () => {
  const p = await fresh();
  await s.post(p, '/job/open', { pr: '20', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [{ module: 'b', files: true, items: [] }] });
  const whole = (await notices(p, 'b'))[0];
  assert.deepEqual([whole.provider, whole.count], ['', 1]);
  // told again of a part: no part row, the whole-module row at the new count
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [QUOTE()] });
  assert.deepEqual((await notices(p, 'b')).map((r) => [r.provider, r.part, r.count]), [['', '', 2]]);
  // the job's run on code before m2 covered the row at count 1: its pass deletes nothing
  const r = await s.post(p, '/run', { pr: '20', commit: 'h1', pass: true, rows: [{ provider: '', item: '', part: '', count: 1 }] });
  assert.equal(r.deleted, 0);
  assert.equal((await notices(p, 'b')).length, 1);
  const r2 = await s.post(p, '/run', { pr: '20', commit: 'h2', pass: true, rows: [{ provider: '', item: '', part: '', count: 2 }] });
  assert.equal(r2.deleted, 1);
});

test('design step 2: a merge of a module\'s own job writes it no whole-module notice', async () => {
  const p = await fresh();
  await s.post(p, '/job/open', { pr: '30', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '30', changed: [{ module: 'b', files: true, items: [] }] });
  assert.deepEqual(await notices(p, 'b'), []);
});

test('R22, R24, his decision of 14 Dec: a conversion\'s merge, a drop and a merge under a purpose that sends no notices write no notice rows', async () => {
  const p = await fresh();
  await s.post(p, '/job/open', { pr: '40', module: 'a', kind: 'conversion' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '40', changed: [QUOTE(), { module: 'c', files: true, items: [] }] });
  for (const m of ['b', 'c', 'd']) assert.deepEqual(await notices(p, m), [], `conversion: ${m}`);
  const q = await fresh({ purposes: [{ name: 'fixes', kind: 'fixes', notices: false }, { name: 'ordinary', kind: 'ordinary', notices: true }], current: 0 });
  await s.post(q, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE(), { module: 'c', files: true, items: [] }] });
  for (const m of ['b', 'c', 'd']) assert.deepEqual(await notices(q, m), [], `no-notice purpose: ${m}`);
  const r = await fresh();
  await s.post(r, '/merge', { commit: 'd1', compared: 'c0', kind: 'drop', changed: [QUOTE(), { module: 'c', files: true, items: [] }] });
  for (const m of ['b', 'c', 'd']) assert.deepEqual(await notices(r, m), [], `drop: ${m}`);
});

test('design "A drop", R22: it unconverts the tranche\'s conversions, reopens the flaws it fixed, closes its jobs, deletes its notices and merge rows, its own among them', async () => {
  const p = await fresh();
  const { id } = await s.post(p, '/flaw', { module: 'b', words: 'b is slow' });
  await s.post(p, '/job/open', { pr: '50', module: 'a', kind: 'conversion' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '50', changed: [] });
  await s.post(p, '/job/open', { pr: '51', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', pr: '51', changed: [] });
  assert.deepEqual((await s.get(p, '/module', { name: 'b' })).flaws, []);
  assert.deepEqual((await s.get(p, '/happened')).flaws.map((x) => [x.id, x.state, x.fixed_by]), [[id, 'fixed', 'm2']], 'R22: the report reads which merge fixed it');
  await s.post(p, '/merge', { commit: 'm3', compared: 'm2', kind: 'other', changed: [QUOTE()] });
  await s.post(p, '/job/open', { pr: '52', module: 'c', kind: 'ordinary' });
  await s.post(p, '/push', { pr: '52', commit: 'm3', uses: { put: usesOf('c', { uses: [] }), del: usesOf('c').map((r) => r.key) } });
  assert.ok((await s.get(p, '/rows', { module: 'c', line: '52' })).uses.length);
  const out = await s.post(p, '/merge', { commit: 'd1', compared: 'm3', kind: 'drop', changed: [] });
  assert.equal(out.kind, 'drop');
  assert.equal((await s.get(p, '/module', { name: 'a' })).converted, false, 'the conversion merged in the tranche is undone');
  assert.deepEqual((await s.get(p, '/module', { name: 'b' })).flaws.map((f) => f.id), [id], 'the flaw the tranche fixed is open again');
  await refused(() => s.get(p, '/job', { pr: '52' }), 404);
  assert.deepEqual((await s.get(p, '/rows', { module: 'c', line: '52' })).uses, [], 'the closed job\'s branch rows are gone');
  for (const m of ['a', 'b', 'c', 'd']) assert.deepEqual(await notices(p, m), []);
  assert.deepEqual((await s.get(p, '/happened')).merges, [], 'every merge row, the drop\'s own among them');
  assert.equal((await settings(p)).commit, 'd1');
  assert.equal((await s.post(p, '/merge', { commit: 'd1', compared: 'm3', kind: 'drop' })).already, 'recorded');
});

test('design "Tranche end, merged", R22/R46: the merge rows and the flaws fixed or set aside are deleted; open flaws stay; main\'s change is told', async () => {
  const p = await fresh();
  const f1 = await s.post(p, '/flaw', { module: 'b', words: 'fixed one' });
  const f2 = await s.post(p, '/flaw', { module: 'c', words: 'set aside' });
  const f3 = await s.post(p, '/flaw', { module: 'd', words: 'still open' });
  await s.post(p, '/flaw/aside', { id: f2.id });
  await s.post(p, '/job/open', { pr: '60', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '60', changed: [] });
  await s.post(p, '/merge', { commit: 'main1', compared: 'm1', kind: 'tranche', changed: [QUOTE('an urgent fix on main')] });
  assert.deepEqual((await s.get(p, '/happened')).merges, []);
  assert.deepEqual((await s.get(p, '/module', { name: 'd' })).flaws.map((f) => f.id), [f3.id]);
  assert.deepEqual((await s.get(p, '/module', { name: 'b' })).flaws, []);
  assert.ok(f1.id && f2.id);
  assert.equal((await notices(p, 'b'))[0].what, 'an urgent fix on main');
  assert.equal((await settings(p)).commit, 'main1');
  // the next tranche opens from main: its starting commit is main's merge commit, already the rows' commit
  assert.equal((await s.post(p, '/merge', { commit: 'main1', compared: 'main1', kind: 'opening' })).already, 'recorded');
});

test('section 2 "modules" and "uses": a module taken off the list goes with every row of it', async () => {
  const p = await fresh();
  await s.post(p, '/flaw', { module: 'd', words: 'd flaw' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE('x', true)] });
  assert.equal((await notices(p, 'd')).length, 1);
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [], modules: { gone: ['d'] }, requirements: [] });
  await refused(() => s.get(p, '/module', { name: 'd' }), 404);
  assert.deepEqual(await s.get(p, '/rows', { module: 'd' }), { uses: [], interface: [], next: null });
  assert.equal((await s.get(p, '/modules')).modules.length, 3);
});

test('design step 2: a part row told again is replaced at the new count, keeps "check failed", and waits again (no holder)', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE()] });
  await s.post(p, '/session', { id: 'k2', role: 'check' });
  const t = await s.post(p, '/check/take', { session: 'k2' });
  await s.post(p, '/check/result', { session: 'k2', module: t.module, pass: false, rows: t.rows });
  await s.post(p, '/session', { id: 'k3', role: 'check' });
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [QUOTE('again')] });
  assert.deepEqual((await notices(p, 'b')).map((r) => [r.count, r.failed, r.holder, r.what]), [[2, true, null, 'again']]);
});

test('design step 4: module rows brought to what was sent (a new module joins the list, unconverted, with its requirement rows)', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [], modules: { put: [{ name: 'e', place: 4, converted: false }] }, requirements: [{ module: 'e', numbers: ['1', '2'] }], rows: [{ module: 'e', uses: { put: usesOf('e', { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['e:1'] }] }) } }] });
  const e = await s.get(p, '/module', { name: 'e' });
  assert.deepEqual([e.place, e.converted, e.requirements, e.state], [4, false, ['1', '2'], 'waiting']);
  assert.equal((await s.get(p, '/rows', { module: 'e' })).uses.length, 1);
});

test('layout section 2: the step is one transaction: a request refused part-way (a bad row in part 3) leaves no notice, row or count written', async () => {
  const p = await fresh();
  await refused(() => s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE()], rows: [{ module: 'b', uses: { put: [{ key: 'k', n: 0 }] } }] }), 400);
  assert.deepEqual(await notices(p, 'b'), []);
  const st = await settings(p);
  assert.deepEqual([st.merges, st.commit], [0, 'c0']);
});

test('section 2 "requirements": a merge whose file marks a requirement met (or no longer has it) deletes its row', async () => {
  const p = await fresh();
  await s.post(p, '/scope', { scope: null, requirements: [{ module: 'b', number: '1' }, { module: 'b', number: '2' }] });
  const out = await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [], requirements: [{ module: 'b', numbers: ['2'] }] });
  assert.deepEqual((await s.get(p, '/module', { name: 'b' })).requirements, ['2']);
  assert.deepEqual(out.requirements_changed, [], 'no open job on b');
});

test('design/02 line 43, design "A drop": the drop closes the tranche\'s jobs without handing their flaws back (no count raised)', async () => {
  const p = await fresh();
  const f = await s.post(p, '/flaw', { module: 'c', words: 'c flaw' });
  await s.post(p, '/job/open', { pr: '70', module: 'c', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'd1', compared: 'c0', kind: 'drop', changed: [] });
  assert.deepEqual((await s.get(p, '/module', { name: 'c' })).flaws, [{ id: f.id, words: 'c flaw', handed: 0 }]);
});

test('R8: walk sessions count in the slots the plan hands out by', async () => {
  const p = await fresh();
  await s.post(p, '/slots', { number: 2 });
  for (const m of ['b', 'c', 'd']) await s.post(p, '/flaw', { module: m, words: 'w' });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['b', 'c']);
  await s.post(p, '/session', { id: 'walk-1', role: 'walk' });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['b']);
  assert.equal((await s.get(p, '/slots')).walks, 1);
});

test('decision A of 27 Nov 2026 (who-is-told.md point 6): before its conversion merges, a module is told of nothing, by any point: no part row, no whole-module row, not by its conversion job\'s branch rows, not in preflight', async () => {
  const unconverted = ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: name !== 'b' && name !== 'c' }));
  const p = await fresh({ modules: unconverted });
  await s.post(p, '/job/open', { pr: '80', module: 'c', kind: 'conversion' });
  await s.post(p, '/push', { pr: '80', commit: 'c0', uses: { put: usesOf('c', { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['c:1'] }] }) } });
  await s.post(p, '/job/open', { pr: '81', module: 'a', kind: 'ordinary' });
  await s.post(p, '/push', { pr: '81', commit: 'c0', interface: { put: ifaceOf('a', { ...IFACE_A, quote: { kind: 'function', accepts: { k: 'num' } } }) } });
  assert.deepEqual((await s.get(p, '/preflight', { pr: '81' })).told.map((t) => t.module), ['d']);
  const out = await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE('x', true), { module: 'b', files: true, items: [] }] });
  assert.deepEqual(await notices(p, 'b'), [], 'no part row, no whole-module row');
  assert.deepEqual(await notices(p, 'c'), [], 'its conversion job\'s branch rows tell it nothing');
  assert.deepEqual(out.told, [{ pr: '81', module: 'a' }], 'a, converted, whose files the merge changed, is told; c is not');
  assert.deepEqual((await notices(p, 'd')).map((r) => [r.provider, r.count]), [['', 1]], 'a converted module is told as before (its full-round row, not yet checked, replaced at the new count)');
  // once its conversion merges, it is told like any other
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', pr: '80', changed: [], rows: [{ module: 'c', uses: { put: usesOf('c', { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['c:1'] }] }) } }] });
  await s.post(p, '/merge', { commit: 'm3', compared: 'm2', kind: 'other', changed: [QUOTE('y')] });
  assert.deepEqual((await notices(p, 'c')).map((r) => [r.item, r.count]), [['quote', 3]]);
  assert.deepEqual(await notices(p, 'b'), []);
});
