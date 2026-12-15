// Check sessions, the full round and the plan (design-iteration-3.md section 3 "Told", "A full round", "Hand-out";
// requirements 2, 3, 8, 9, 25, 26), on workerd's SQLite through Miniflare.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStore } from '../lib/store-local.mjs';
import { fillSmall, openJob } from './small-product.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

let n = 0;
const fresh = async (over = {}, o) => { const p = `k${++n}`; await fillSmall(s, p, over, o); return p; };
const ITEM = (item, part = '') => ({ module: 'a', files: false, items: [{ item, parts: [{ part, text: `${item} changed` }] }] });
const refused = async (fn, status) => { try { await fn(); } catch (e) { assert.equal(e.status, status, e.message); return e.body; } assert.fail('not refused'); };
const notices = async (p, m) => (await s.get(p, '/module', { name: m })).notices;
const take = (p, session) => s.post(p, '/check/take', { session });

test('design Told, R26, section 2 sessions: under the stop a check session is given no module; its request deletes its row and frees the rows it held, and answers the stop', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [ITEM('quote')] });
  await s.post(p, '/session', { id: 'k', role: 'check' });
  assert.equal((await take(p, 'k')).module, 'b');
  assert.equal((await notices(p, 'b'))[0].holder, 'k');
  await s.post(p, '/stop', { stopped: true, words: 'halt' });
  assert.deepEqual(await take(p, 'k'), { module: null, stop: true, freed: 1 });
  assert.equal((await notices(p, 'b'))[0].holder, null, 'the rows it held wait again');
  assert.equal((await s.get(p, '/slots')).checks, 0, 'its row is gone: it holds no slot');
});

test('design Told: a check session never takes a module with an open job, nor one another session holds; a repeat gives the same module', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [ITEM('quote'), ITEM('Rooms')] });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/session', { id: 'k1', role: 'check' });
  await s.post(p, '/session', { id: 'k2', role: 'check' });
  const t1 = await take(p, 'k1');
  assert.equal(t1.module, 'c', 'b has an open job');
  assert.deepEqual(await take(p, 'k1'), { ...t1, already: 'given' });
  const t2 = await take(p, 'k2');
  assert.deepEqual([t2.module, t2.none], [null, true], 'c is held by k1: none waits');
  assert.deepEqual((await s.get(p, '/statuses')).counts.check_sessions, 1, 'k2\'s row is deleted on "none"');
});

test('design Told, section 8: a check session yields only to an earlier module that can be given a job now (not frozen)', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [ITEM('Rooms', '.find')] });
  await s.post(p, '/flaw', { module: 'b', words: 'b has a flaw' });
  await s.post(p, '/session', { id: 'k1', role: 'check' });
  const y = await take(p, 'k1');
  assert.deepEqual([y.module, y.yields_to], [null, 'b'], 'b, earlier, waits for a job it can be given now');
  // b frozen this round (a job on b merged in round 1): the check session no longer yields to it
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', pr: '1', changed: [] });
  await s.post(p, '/flaw', { module: 'b', words: 'another flaw' });
  assert.equal((await s.get(p, '/module', { name: 'b' })).frozen, true);
  await s.post(p, '/session', { id: 'k2', role: 'check' });
  assert.equal((await take(p, 'k2')).module, 'c');
});

test('R3, design Told: a frozen module is checked, and the job a failed check makes waits for the next round', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'd', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '1', changed: [], requirements: [{ module: 'd', numbers: [] }] });
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [ITEM('quote')] });
  const b = await s.get(p, '/module', { name: 'b' });
  assert.equal(b.frozen, true);
  await s.post(p, '/session', { id: 'k', role: 'check' });
  const t = await take(p, 'k');
  assert.equal(t.module, 'b');
  await s.post(p, '/check/result', { session: 'k', module: 'b', pass: false, rows: t.rows });
  const plan = await s.get(p, '/plan');
  assert.deepEqual(plan.waiting.map((w) => [w.module, w.for, w.frozen]), [['b', 'job', true]]);
  assert.deepEqual(plan.hand_out, [], 'frozen until the round ends');
  await s.post(p, '/round', { tranche: 't1', number: 2 });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['b']);
});

test('R25: a check\'s pass deletes the rows it covered at their counts; a fail marks them "check failed" and the module then needs a job; a repeat changes nothing', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [ITEM('quote')] });
  await s.post(p, '/session', { id: 'k', role: 'check' });
  let t = await take(p, 'k');
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [ITEM('quote')] });
  // the row was replaced at count 2 while k held it: it waits again, and k's pass at count 1 deletes nothing
  assert.equal((await notices(p, 'b'))[0].holder, null);
  const r = await s.post(p, '/check/result', { session: 'k', module: 'b', pass: true, rows: t.rows });
  assert.deepEqual([r.changed, r.already], [0, 'recorded']);
  assert.equal((await notices(p, 'b'))[0].count, 2);
  t = await take(p, 'k');
  await s.post(p, '/check/result', { session: 'k', module: 'b', pass: true, rows: t.rows });
  assert.deepEqual(await notices(p, 'b'), []);
  // a fail
  await s.post(p, '/merge', { commit: 'm3', compared: 'm2', kind: 'other', changed: [ITEM('quote')] });
  t = await take(p, 'k');
  await s.post(p, '/check/result', { session: 'k', module: 'b', pass: false, rows: t.rows });
  assert.equal((await s.post(p, '/check/result', { session: 'k', module: 'b', pass: false, rows: t.rows })).already, 'recorded');
  assert.deepEqual((await notices(p, 'b')).map((x) => [x.failed, x.holder]), [[true, null]]);
  assert.equal((await s.get(p, '/module', { name: 'b' })).work_for, 'job');
  assert.deepEqual((await take(p, 'k')).none, true);
});

test('design Told, R41: archiving a check session takes its name off the rows it held, which wait again; a repeat finds no row', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [ITEM('quote')] });
  await s.post(p, '/session', { id: 'dead', role: 'check', by: 'arch' });
  await take(p, 'dead');
  assert.equal((await notices(p, 'b'))[0].holder, 'dead');
  await s.post(p, '/session/archive', { id: 'dead' });
  assert.equal((await notices(p, 'b'))[0].holder, null);
  assert.equal((await s.post(p, '/session/archive', { id: 'dead' })).already, 'archived');
  assert.deepEqual((await s.get(p, '/plan')).check, ['b']);
});

test('design "A full round", section 8: it begins however the purpose comes to send notices after one that sent none: advance, a new list, the fill', async () => {
  // the fill, entering a purpose that sends notices
  const f = await fresh({}, { settle: false });
  for (const m of ['a', 'b', 'c', 'd']) assert.deepEqual((await notices(f, m)).map((r) => r.provider), [''], `fill: ${m}`);
  // an advance from a no-notice purpose; it names the open jobs it told
  const p = await fresh({ purposes: [{ name: 'conversions-only', kind: 'conversions-only', focus: { work: ['conversion', 'requirement'] }, notices: false }, { name: 'ordinary', kind: 'ordinary', notices: true }], current: 0 });
  await openJob(s, p, { pr: '1', module: 'c', kind: 'ordinary' });
  const a = await s.post(p, '/purposes/advance', { leaves: 0 });
  assert.deepEqual([a.left, a.full_round, a.told], [0, true, [{ pr: '1', module: 'c' }]]);
  for (const m of ['a', 'b', 'c', 'd']) assert.equal((await notices(p, m)).length, 1);
  // repeated: the purpose it names is no longer current
  assert.equal((await s.post(p, '/purposes/advance', { leaves: 0 })).already, 'left');
  // a new list
  const q = await fresh({ purposes: [{ name: 'fixes', kind: 'fixes', notices: false }], current: 0 });
  const l = await s.post(q, '/purposes', { purposes: [{ name: 'ordinary', kind: 'ordinary', notices: true }] });
  assert.equal(l.full_round, true);
  assert.equal((await notices(q, 'd'))[0].provider, '');
  assert.equal((await s.post(q, '/purposes', { purposes: [{ name: 'ordinary', kind: 'ordinary', notices: true }] })).already, 'set');
  // an advance past the last purpose: the default, which sends notices; from a sending purpose no full round
  const r = await fresh({ purposes: [{ name: 'ordinary', kind: 'ordinary', notices: true }], current: 0 });
  const d = await s.post(r, '/purposes/advance', { leaves: 0 });
  assert.deepEqual([d.current.kind, d.full_round], ['default', undefined]);
  // only converted modules
  const u = await fresh({ purposes: [{ name: 'fixes', kind: 'fixes', notices: false }], current: 0, modules: ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: name !== 'c' })) });
  await s.post(u, '/purposes', { purposes: [{ name: 'ordinary', kind: 'ordinary', notices: true }] });
  assert.deepEqual(await notices(u, 'c'), []);
});

test('R2, R5, R8, R9: the plan: earliest first, within the free slots, the purpose\'s work only (a conversion purpose still gives a blocked conversion\'s provider its fix)', async () => {
  const p = await fresh({ purposes: [{ name: 'conversions-only', kind: 'conversions-only', notices: false }], current: 0, slots: 2, modules: ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: name === 'a' })) });
  await s.post(p, '/flaw', { module: 'a', words: 'a flaw' });
  let plan = await s.get(p, '/plan');
  assert.deepEqual(plan.hand_out, ['b', 'c'], 'two slots; a\'s flaw is not a conversion purpose\'s work');
  await openJob(s, p, { pr: '1', module: 'b', kind: 'conversion' });
  await s.post(p, '/block', { pr: '1', block: 'needs a fixed', cause: 'a' });
  plan = await s.get(p, '/plan');
  assert.deepEqual(plan.hand_out, ['a', 'c'], 'a blocked job uses no slot; a\'s fix is handed out for the blocked conversion');
  await s.post(p, '/stop', { stopped: true, words: 'halt' });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, [], 'R26');
  const sl = await s.get(p, '/slots');
  assert.deepEqual([sl.number, sl.running, sl.jobs_blocked], [2, 0, 1]);
});

test('R8: check and walk sessions count within the slots; ready jobs within 1.5 times', async () => {
  const p = await fresh({ slots: 2, modules: ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: false })) });
  await s.post(p, '/session', { id: 'w', role: 'walk' });
  await openJob(s, p, { pr: '1', module: 'a', kind: 'conversion' });
  await s.post(p, '/ready', { pr: '1', ready: true });
  let sl = await s.get(p, '/slots');
  assert.deepEqual([sl.running, sl.jobs_ready, sl.free], [1, 1, 1]);
  await s.post(p, '/session', { id: 'k', role: 'check' });
  sl = await s.get(p, '/slots');
  assert.deepEqual([sl.running, sl.free], [2, 0]);
});

// eighteen modules m00..m17; m03 calls m00's `q`; every module converted; the fill's full round gives each a whole-module notice
async function big(p) {
  const names = Array.from({ length: 18 }, (_, i) => `m${String(i).padStart(2, '0')}`);
  const { usesOf } = await import('./small-product.mjs');
  await s.post(p, '/fill/rows', { module: 'm03', uses: { put: usesOf('m03', { uses: [{ provider: 'm00', item: 'q', type: 'call', where: ['m03:1'] }] }) } });
  await s.post(p, '/fill', { commit: 'c0', modules: names.map((name, place) => ({ name, place, converted: true })), round: { tranche: 't', number: 1 }, slots: 8 });
  await s.post(p, '/flaw', { module: 'm03', words: 'other work' });
  return names;
}

test('R9 (second sentence), R8: a told module earlier than the latest running job starts at once, above the slots, unless frozen', async () => {
  const p = 'atonce1';
  const names = await big(p);
  for (let i = 10; i < 18; i++) await openJob(s, p, { pr: String(i), module: names[i], kind: 'ordinary' });
  const plan = await s.get(p, '/plan');
  assert.deepEqual([plan.slots.free, plan.hand_out, plan.at_once], [0, [], ['m03']]);
  const o = await openJob(s, p, { pr: '3', module: 'm03', kind: 'ordinary' });
  assert.equal(o.opened, '3', '/job/open takes it');
  // frozen: a job on m05 merged this round
  const q = 'atonce2';
  await big(q);
  await openJob(s, q, { pr: '5', module: 'm05', kind: 'ordinary' });
  await s.post(q, '/merge', { commit: 'm1', compared: 'c0', pr: '5', changed: [] });
  for (let i = 10; i < 18; i++) await openJob(s, q, { pr: String(i), module: names[i], kind: 'ordinary' });
  const pq = await s.get(q, '/plan');
  assert.equal((await s.get(q, '/module', { name: 'm03' })).frozen, true);
  assert.deepEqual(pq.at_once, []);
});

test('R45 "what depends on what": GET /users names the modules whose current rows use a module, with the items', async () => {
  const p = await fresh();
  assert.deepEqual(await s.get(p, '/users', { module: 'a' }), { module: 'a', users: [{ module: 'b', items: ['quote'] }, { module: 'c', items: ['Rooms'] }, { module: 'd', items: [] }] });
  assert.deepEqual((await s.get(p, '/users', { module: 'd' })).users, []);
});

test('R4: a purpose is a round\'s aim and ending condition: its name and condition are kept with its kind, focus and notices, read by the plan, settings and dashboard; a list differing only in a condition is no repeat', async () => {
  const list = [{ name: 'convert all', kind: 'conversions-only', focus: { work: ['conversion'] }, condition: 'every module converted', notices: false }, { name: 'default', kind: 'ordinary', condition: 'nothing left', notices: true }];
  const p = await fresh({ purposes: list, current: 0 });
  const want = { place: 0, name: 'convert all', kind: 'conversions-only', focus: { work: ['conversion'] }, condition: 'every module converted', notices: false };
  assert.deepEqual((await s.get(p, '/plan')).purpose, want);
  assert.deepEqual((await s.get(p, '/settings')).purposes.map((x) => [x.name, x.condition, x.current]), [['convert all', 'every module converted', true], ['default', 'nothing left', false]]);
  assert.deepEqual((await s.get(p, '/dashboard')).purpose, want);
  assert.equal((await s.get(p, '/dashboard')).purposes.length, 2);
  assert.equal((await s.post(p, '/purposes', { purposes: list })).already, 'set');
  const changed = list.map((x, i) => (i === 0 ? { ...x, condition: 'half converted' } : x));
  assert.equal((await s.post(p, '/purposes', { purposes: changed })).already, undefined);
  await refused(() => s.post(p, '/purposes', { purposes: [{ kind: 'ordinary', notices: true }] }), 400);
});

test('design Told ("A row replaced at a new count while a session held it waits again"): a pass on the rows at the old count deletes nothing; the session is given the module again, at the new count, and its pass then deletes it', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [ITEM('quote')] });
  await s.post(p, '/session', { id: 'k1', role: 'check' });
  const t = await take(p, 'k1');
  assert.equal(t.module, 'b');
  const old = t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count }));
  // while the session takes in and runs, a merge tells b anew at a new count
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', kind: 'other', changed: [ITEM('quote')] });
  const r = await s.post(p, '/check/result', { session: 'k1', module: 'b', pass: true, rows: old });
  assert.equal(r.changed, 0);
  assert.deepEqual((await notices(p, 'b')).map((n) => [n.count, n.holder]), [[2, null]], 'the row waits again');
  const again = await take(p, 'k1');
  assert.deepEqual([again.module, again.rows.map((x) => x.count)], ['b', [2]], 'the session is given it again: not stuck');
  await s.post(p, '/check/result', { session: 'k1', module: 'b', pass: true, rows: again.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  assert.deepEqual(await notices(p, 'b'), []);
});
