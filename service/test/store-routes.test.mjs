// The store's other routes (design-iteration-3.md sections 2 and 4) on workerd's SQLite through Miniflare: keys and roles,
// each route's repeat, each table's deletion point not covered by the merge and job tests, the fill's refusal of a store
// that holds rows already, and the reads the pacer and the dashboard take.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStore } from './store-local.mjs';
import { fillSmall, usesOf, openJob } from './small-product.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

let n = 0;
const fresh = async (over = {}) => { const p = `r${++n}`; await fillSmall(s, p, over); return p; };
const refused = async (fn, status) => { try { await fn(); } catch (e) { assert.equal(e.status, status, e.message); return e.body; } assert.fail('not refused'); };

test('keys as today: no key or an unknown one is refused; a reader key only reads; one object per product', async () => {
  assert.equal((await fetch(`${s.url}/p/x/plan`)).status, 401);
  assert.equal((await fetch(`${s.url}/p/x/plan`, { headers: { authorization: 'Bearer not-a-key-at-all-here' } })).status, 401);
  assert.equal((await s.call('POST', 'x', '/stop', { stopped: true }, s.keys.reader)).status, 403);
  assert.equal((await s.call('GET', 'x', '/settings', undefined, s.keys.reader)).status, 200);
  assert.equal((await fetch(`${s.url}/nowhere`)).status, 404);
  await s.post('x1', '/slots', { number: 3 });
  assert.equal((await s.get('x2', '/settings')).slots, 8, 'another product\'s object is its own');
});

test('section 6 step 3: the fill loads a store that holds no rows yet, once; its rows route too', async () => {
  const p = await fresh();
  await refused(() => s.post(p, '/fill', { commit: 'c9', modules: [{ name: 'a', place: 0, converted: true }] }), 409);
  await refused(() => s.post(p, '/fill/rows', { module: 'a', uses: { put: [] } }), 409);
  const st = await s.get(p, '/settings');
  assert.deepEqual([st.commit, st.merges], ['c0', 0]);
});

test('section 6 step 3: the fill carries open jobs with their kind, work and last run, their branch rows, the tranche\'s conversion merge rows with their rounds, flaws and records', async () => {
  const p = 'fillfull';
  await s.post(p, '/fill/rows', { module: 'a', uses: { put: [] } });
  await s.post(p, '/fill/rows', { module: 'b', uses: { put: usesOf('b') } });
  await s.post(p, '/fill/rows', { module: 'b', line: '7', uses: { put: usesOf('b', { uses: [{ provider: 'a', item: 'Rooms', type: 'call', where: ['b:2'] }] }) } });
  const out = await s.post(p, '/fill', {
    commit: 'tip', modules: [{ name: 'a', place: 0, converted: true }, { name: 'b', place: 1, converted: true }],
    merges: [{ commit: 'x1', pr: '3', module: 'a', kind: 'conversion', round: 1 }], merges_count: 40,
    jobs: [{ pr: '7', module: 'b', session: 'sb', kind: 'ordinary', work: { requirements: ['2'], flaws: [], notices: [] }, ready: true, run: { commit: 'h', result: 'pass', rows: [] } }],
    requirements: [{ module: 'b', number: '2' }], flaws: [{ module: 'a', words: 'open flaw', handed: 1, state: 'open' }],
    records: { roles: { data: { arch: 'sess-arch' } } },
    round: { tranche: 't9', number: 3 }, purposes: [{ name: 'conversions-only', kind: 'conversions-only', notices: false }, { name: 'ordinary', kind: 'ordinary', notices: true }], current: 0, stop: { stopped: true, words: 'filling' }, slots: 6,
  });
  assert.deepEqual([out.filled, out.merges, out.full_round], ['tip', 40, undefined], 'no notice: the purpose entered sends none');
  const j = await s.get(p, '/job', { pr: '7' });
  assert.deepEqual([j.kind, j.ready, j.run.commit, j.work.requirements], ['ordinary', true, 'h', ['2']]);
  assert.equal((await s.get(p, '/rows', { module: 'b', line: '7' })).uses.length, 1);
  assert.deepEqual((await s.get(p, '/happened')).merges, [{ commit: 'x1', pr: '3', module: 'a', kind: 'conversion', count: 1, round: 1 }]);
  assert.deepEqual((await s.get(p, '/statuses')).roles, { arch: { session: 'sess-arch', live: false, by: null } }, 'the roles record is carried; the fill carries no session (design section 6 step 3)');
  const st = await s.get(p, '/settings');
  assert.deepEqual([st.stop.stopped, st.slots, st.round.number, st.current.kind], [true, 6, 3, 'conversions-only']);
  assert.equal((await s.get(p, '/module', { name: 'b' })).frozen, false, 'a conversion merged in an earlier round freezes nothing now');
});

test('section 2 "records": a write equal to the record is a repeat; a write from an older copy (base) is refused; a handover is deleted by its route', async () => {
  const p = await fresh();
  const w = await s.post(p, '/records', { key: 'lanes', data: { lanes: [] } });
  assert.equal(w.seq, 1);
  assert.deepEqual(await s.post(p, '/records', { key: 'lanes', data: { lanes: [] } }), { already: 'equal', key: 'lanes', seq: 1 });
  await s.post(p, '/records', { key: 'lanes', data: { lanes: [1] }, base: 1 });
  const c = await refused(() => s.post(p, '/records', { key: 'lanes', data: { lanes: [2] }, base: 1 }), 409);
  assert.deepEqual([c.conflict, c.seq], [true, 2]);
  assert.deepEqual((await s.get(p, '/records', { key: 'lanes' })).data, { lanes: [1] });
  await s.post(p, '/records', { key: 'handover-lane-x', data: 'notes' });
  await s.post(p, '/records/delete', { key: 'handover-lane-x' });
  assert.equal((await s.post(p, '/records/delete', { key: 'handover-lane-x' })).already, 'gone');
  assert.deepEqual(Object.keys(await s.get(p, '/records')), ['lanes']);
  assert.deepEqual((await s.get(p, '/records', { versions: 'on' })).records.lanes.seq, 2);
});

test('section 2 "sessions": recorded once; archived (deleted); the statuses the pacer reads count them', async () => {
  const p = await fresh();
  await s.post(p, '/session', { id: 'w1', role: 'walk', by: 'arch' });
  assert.equal((await s.post(p, '/session', { id: 'w1', role: 'walk', by: 'arch' })).already, 'recorded');
  await s.post(p, '/records', { key: 'roles', data: { data: { arch: 'A1', coordinator: 'C1', root: 'none' } } });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  const st = await s.get(p, '/statuses');
  assert.deepEqual(Object.keys(st.roles).sort(), ['arch', 'coordinator']);
  assert.deepEqual([st.counts.open_jobs, st.counts.walk_sessions], [1, 1]);
  await s.post(p, '/session/archive', { id: 'w1' });
  assert.equal((await s.get(p, '/statuses')).counts.walk_sessions, 0);
});

test('section 2 "flaws", R7: a flaw is known by module and words; ARCH sets one aside, which stops being work; a design question is settled once', async () => {
  const p = await fresh();
  const f = await s.post(p, '/flaw', { module: 'c', words: 'c breaks' });
  assert.deepEqual(await s.post(p, '/flaw', { module: 'c', words: 'c breaks' }), { already: 'recorded', id: f.id });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['c']);
  await s.post(p, '/flaw/aside', { id: f.id });
  assert.equal((await s.post(p, '/flaw/aside', { id: f.id })).already, 'aside');
  assert.deepEqual((await s.get(p, '/plan')).hand_out, []);
  await openJob(s, p, { pr: '1', module: 'd', kind: 'ordinary' });
  for (const c of ['h1', 'h2', 'h3']) await s.post(p, '/run', { pr: '1', commit: c, pass: false, rows: [] });
  assert.deepEqual((await s.get(p, '/owed')).questions, [{ module: 'd', fails: 3, flaws: [] }], 'R7: the third failed run');
  await s.post(p, '/question/settle', { module: 'd' });
  assert.equal((await s.post(p, '/question/settle', { module: 'd' })).already, 'none');
});

test('section 2 "settings", "round", "requirements": stop, scheduled stop, slots, round and scope are repeats when equal; a scope replaces every requirement row', async () => {
  const p = await fresh();
  await s.post(p, '/stop', { stopped: true, words: 'stop all' });
  assert.equal((await s.post(p, '/stop', { stopped: true, words: 'stop all' })).already, 'set');
  await s.post(p, '/stop/scheduled', { at: 'round', words: 'stop at round end' });
  assert.equal((await s.post(p, '/stop/scheduled', { at: 'round', words: 'stop at round end' })).already, 'set');
  await s.post(p, '/slots', { number: 4 });
  assert.equal((await s.post(p, '/slots', { number: 4 })).already, 'set');
  await s.post(p, '/round', { tranche: 't1', number: 2, walks: [{ kind: 'internal', clean: false }] });
  assert.equal((await s.post(p, '/round', { tranche: 't1', number: 2, walks: [{ kind: 'internal', clean: false }] })).already, 'set');
  await s.post(p, '/scope', { scope: { modules: 'all' }, requirements: [{ module: 'b', number: '1' }, { module: 'c', number: '2' }] });
  await s.post(p, '/scope', { scope: { modules: 'some' }, requirements: [{ module: 'c', number: '2' }] });
  assert.equal((await s.post(p, '/scope', { scope: { modules: 'some' }, requirements: [{ module: 'c', number: '2' }] })).already, 'set');
  assert.deepEqual((await s.get(p, '/module', { name: 'b' })).requirements, [], 'the scope left it out');
  const st = await s.get(p, '/settings');
  assert.deepEqual([st.stop.words, st.scheduled.at, st.slots, st.round.number, st.round.scope], ['stop all', 'round', 4, 2, { modules: 'some' }]);
  const d = await s.get(p, '/dashboard');
  assert.deepEqual([d.running, d.stop.words, d.slots.number, d.round], [false, 'stop all', 4, 2]);
});

test('section 2 "conversion reports", R33 ("a message received twice is recognised ... and applied once"): kept until ARCH takes it; read first, then deleted by a request naming what was read, so a lost answer loses no report; taking it again answers none', async () => {
  const p = await fresh();
  await s.post(p, '/report', { module: 'a', text: 'renamed quote' });
  assert.equal((await s.post(p, '/report', { module: 'a', text: 'renamed quote' })).already, 'equal');
  assert.deepEqual((await s.get(p, '/reports')).modules, ['a']);
  assert.deepEqual(await s.get(p, '/reports', { module: 'a' }), { module: 'a', text: 'renamed quote' });
  // a report rewritten after it was read is not deleted by the take of the older text
  await s.post(p, '/report', { module: 'a', text: 'renamed quote; and find' });
  assert.equal((await s.post(p, '/report/take', { module: 'a', text: 'renamed quote' })).deleted, false);
  assert.deepEqual(await s.post(p, '/report/take', { module: 'a', text: 'renamed quote; and find' }), { module: 'a', deleted: true });
  assert.equal((await s.post(p, '/report/take', { module: 'a', text: 'renamed quote; and find' })).already, 'taken');
  assert.deepEqual((await s.get(p, '/reports')).modules, []);
  assert.deepEqual(await s.get(p, '/reports', { module: 'a' }), { module: 'a', text: null });
});

test('R38, section 2 "write leases": granted under the caps; ARCH\'s reserve is held back from other roles; set once', async () => {
  const p = await fresh();
  const g = await s.post(p, '/write-lease', { role: 'job' });
  assert.equal(g.go, true);
  await refused(() => s.post(p, '/write-pool/reserve', { role: 'job', count: 5 }), 403);
  await s.post(p, '/write-pool/reserve', { role: 'arch', count: 5 });
  assert.equal((await s.post(p, '/write-pool/reserve', { role: 'arch', count: 5 })).already, 'set');
  const pool = await s.get(p, '/write-pool');
  assert.deepEqual([pool.hour.used, pool.hour.left_to_others], [1, 447 - 5 - 1]);
});

test('R45: what happened and why a module came back, from the rows while they exist', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [{ module: 'a', files: false, items: [{ item: 'quote', parts: [{ part: '', text: 'narrowed' }] }] }] });
  const h = await s.get(p, '/happened', { module: 'b' });
  assert.deepEqual(h.why.notices.map((x) => [x.item, x.merge.commit]), [['quote', 'm1']]);
  assert.equal(h.state, 'waiting');
});

test('section 2 "write leases": a lease older than the hour is deleted by the next request for one (leases.mjs on node:sqlite, the clock given)', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { init } = await import('../src/store/schema.mjs');
  const { writeLease, writePool } = await import('../src/store/leases.mjs');
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...a) => { const st = db.prepare(sql); return /^\s*(SELECT|.*RETURNING)/is.test(sql) ? st.all(...a) : (st.run(...a), []); };
  init(q);
  const t0 = 1_000_000_000;
  for (let i = 0; i < 3; i++) assert.equal(writeLease(q, { role: 'job' }, t0 + i).go, true);
  assert.equal(q('SELECT COUNT(*) AS n FROM write_leases')[0].n, 3);
  writeLease(q, { role: 'arch' }, t0 + 3600000 + 1);
  assert.equal(q('SELECT COUNT(*) AS n FROM write_leases')[0].n, 2, 'the two older than the hour are gone, the new one kept');
  assert.equal(writePool(q, t0 + 3600000 + 1).hour.used, 2);
  // the minute's cap: 71 in a minute, then refused until the oldest ages out
  for (let i = 0; i < 71; i++) writeLease(q, { role: 'job' }, t0 + 7200000 + i);
  const no = writeLease(q, { role: 'job' }, t0 + 7200000 + 100);
  assert.equal(no.go, false);
  assert.equal(no.retryAt, t0 + 7200000 + 60000);
});

test('R38, the owner\'s decision of 4 Dec (pacer.md): a push lease, six in any 63.2 s per repository, the refusal naming when the oldest ages out; held in the write-leases table and deleted once older than its window', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { init } = await import('../src/store/schema.mjs');
  const { pushLease, writeLease, writePool } = await import('../src/store/leases.mjs');
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...a) => { const st = db.prepare(sql); return /^\s*(SELECT|.*RETURNING)/is.test(sql) ? st.all(...a) : (st.run(...a), []); };
  init(q);
  const t0 = 2_000_000_000;
  for (let i = 0; i < 6; i++) assert.deepEqual(pushLease(q, { slug: 'o/r', role: 'job' }, t0 + i * 1000), { go: true, at: t0 + i * 1000, granted: i + 1, cap: 6, windowMs: 63200 });
  assert.deepEqual(pushLease(q, { slug: 'o/r', role: 'job' }, t0 + 10000), { go: false, retryAt: t0 + 63200, waitMs: 53200, cap: 6, windowMs: 63200 });
  assert.equal(pushLease(q, { slug: 'o/other', role: 'job' }, t0 + 10000).go, true, 'per repository');
  assert.equal(writePool(q, t0 + 10000).hour.used, 0, 'a push is not a content write');
  writeLease(q, { role: 'job' }, t0 + 10000);
  assert.equal(pushLease(q, { slug: 'o/r', role: 'job' }, t0 + 63200).go, true, 'the oldest aged out');
  assert.equal(q('SELECT COUNT(*) AS n FROM write_leases WHERE slug IS NOT NULL')[0].n, 7, 'the push at t0 is deleted by the next request');
  assert.equal(q('SELECT COUNT(*) AS n FROM write_leases WHERE slug IS NULL')[0].n, 1, 'the content write is kept for its hour');
  // on workerd: the route the tool calls (tool/lib/build/controls.mjs pushLease: { slug, role })
  const p = await fresh();
  assert.equal((await s.post(p, '/push-lease', { slug: 'owner/repo', role: 'job' })).go, true);
  await refused(() => s.post(p, '/push-lease', { slug: 'no slash', role: 'job' }), 400);
});

test('design section 3, a version move that changes how the tool reads code: a module\'s current rows and an open job\'s branch rows replaced outside a merge; nothing else changes; equal rows write nothing', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [{ module: 'a', files: false, items: [{ item: 'quote', parts: [{ part: '', text: 'x' }] }] }] });
  await openJob(s, p, { pr: '4', module: 'c', kind: 'ordinary' });
  const before = await s.get(p, '/settings');
  const nb = (await s.get(p, '/module', { name: 'b' })).notices;
  const newB = usesOf('b', { uses: [{ provider: 'a', item: 'quote', type: 'call', value: 'none', where: ['b/x.ts:1'] }] });
  const r = await s.post(p, '/rows', { module: 'b', uses: { put: newB, del: usesOf('b').map((x) => x.key).filter((k) => !newB.some((y) => y.key === k)) } });
  assert.equal(r.written > 0, true);
  assert.equal((await s.post(p, '/rows', { module: 'b', uses: { put: newB } })).already, 'equal');
  const rows = await s.get(p, '/uses', { module: 'b' });
  assert.deepEqual(rows.entries.map((e) => e.rows[0].part), ['name'], 'the rows are in the new reading');
  await s.post(p, '/rows', { module: 'c', line: '4', uses: { put: usesOf('c', { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['c:1'] }] }) } });
  assert.equal((await s.get(p, '/rows', { module: 'c', line: '4' })).uses.length, 1);
  const after = await s.get(p, '/settings');
  assert.deepEqual([after.commit, after.merges], [before.commit, before.merges]);
  assert.deepEqual((await s.get(p, '/module', { name: 'b' })).notices, nb);
  await refused(() => s.post(p, '/rows', { module: 'c', line: '99', uses: { put: [] } }), 404);
  await refused(() => s.post(p, '/rows', { module: 'zz', uses: { put: [] } }), 404);
});

test('design section 2 round ("the walks open and whether each is without flaws"); walks unchanged (section 10): each walk\'s record is kept whole, one replaced in place by POST /round/walk, the others left; replaced with the round', async () => {
  const p = await fresh();
  const internal = { kind: 'internal', issue: 57, full: false, outcome: 'not yet', areas: ['Checkout'], sessions: [{ number: 1, session: 'sw1', live: true, copy: null }] };
  await s.post(p, '/round', { tranche: 't1', number: 2, walks: [internal] });
  const external = { kind: 'external', issue: 58, full: true, outcome: 'not yet', areas: [], sessions: [{ number: 2, session: 'sw2', live: true, copy: { name: 'walk-ext-1', address: 'https://ext1.example' } }] };
  await s.post(p, '/round/walk', { walk: external });
  assert.equal((await s.post(p, '/round/walk', { walk: external })).already, 'set');
  await s.post(p, '/round/walk', { walk: { ...internal, outcome: 'without flaws' } });
  assert.deepEqual((await s.get(p, '/settings')).round.walks, [{ ...internal, outcome: 'without flaws' }, external]);
  await refused(() => s.post(p, '/round/walk', { walk: { issue: 3 } }), 400);
  await refused(() => s.post(p, '/round', { tranche: 't1', number: 2, walks: [internal, internal] }), 400);
  await s.post(p, '/round', { tranche: 't1', number: 3, walks: [] });
  assert.deepEqual((await s.get(p, '/settings')).round.walks, []);
});

test('R44 (the dashboard\'s progress): jobs merged this round counts job merges only, not ARCH\'s own pull requests or an opening', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', pr: '1', changed: [] });
  await s.post(p, '/merge', { commit: 'm2', compared: 'm1', pr: '7', kind: 'other', changed: [] });
  await s.post(p, '/merge', { commit: 'm3', compared: 'm2', pr: '8', kind: 'opening', changed: [] });
  assert.equal((await s.get(p, '/dashboard')).jobs.merged, 1);
});
