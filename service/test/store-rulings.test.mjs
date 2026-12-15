// The store's part of PROCESS's rulings on the first audit of the store build (15 Dec 2026), each test named after the
// requirement of process/build-management-design.md ("R<n>") or the sentence of the design
// (process/research/to-the-rule-14dec/design-iteration-3.md) it encodes, with the audit's item number. On workerd's SQLite
// through Miniflare, save where a table's own form is the claim (node:sqlite over the same schema).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStore } from './store-local.mjs';
import { fillSmall, openJob } from './small-product.mjs';

let s;
before(async () => { s = await startStore(); });
after(() => s.stop());

let n = 0;
const fresh = async (over = {}, o) => { const p = `u${++n}`; await fillSmall(s, p, over, o); return p; };
const refused = async (fn, status) => { try { await fn(); } catch (e) { assert.equal(e.status, status, e.message); return e.body; } assert.fail('not refused'); };
const job = (p, pr) => s.get(p, '/job', { pr });
const QUOTE = { module: 'a', files: false, items: [{ item: 'quote', parts: [{ part: '', text: 'narrowed' }] }] };
const row = (count) => ({ provider: 'a', item: 'quote', part: '', count });

test('audit 2, design section 8 ("no refusal beyond the document\'s"): no length is refused: long words, a long flaw, a long session name, a request over 16 MB', async () => {
  const p = await fresh();
  const words = 'w'.repeat(3000);
  assert.equal((await s.post(p, '/stop', { stopped: false, words })).stop.words, words);
  const flaw = 'f'.repeat(25000);
  assert.ok((await s.post(p, '/flaw', { module: 'b', words: flaw })).id);
  const name = 's'.repeat(300);
  assert.equal((await s.post(p, '/session', { id: name, role: 'check' })).id, name);
  const key = 'k'.repeat(300);
  const row = { key, n: 0, part: '', provider: 'a', item: 'quote', kind: 'use', data: JSON.stringify({ provider: 'a', item: 'quote', where: ['b/x.ts:1'] }) };
  assert.equal((await s.post(p, '/rows', { module: 'b', uses: { put: [row] } })).written, 1, 'a uses key of 300 characters is taken');
  const r = await s.call('POST', p, '/stop', { stopped: false, words: 'go', beside: 'x'.repeat(17 * 1024 * 1024) });
  assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 200));
});

test('audit 3, rule 2 (nothing kept twice): a walk\'s record holds whether it is without flaws once, in its outcome: no `clean` is required or kept', async () => {
  const p = await fresh();
  await s.post(p, '/round', { tranche: 't1', number: 1, walks: [{ kind: 'internal', issue: 4, outcome: 'not yet' }] });
  await s.post(p, '/round/walk', { walk: { kind: 'internal', clean: true, issue: 4, outcome: 'without flaws' } });
  assert.deepEqual((await s.get(p, '/settings')).round.walks, [{ kind: 'internal', issue: 4, outcome: 'without flaws' }]);
});

test('audit 6, 84, design section 2 settings ("the stop and a scheduled stop"): the stop stores no time', async () => {
  const p = await fresh();
  await s.post(p, '/stop', { stopped: true, words: 'Instruction: stop' });
  assert.deepEqual((await s.get(p, '/settings')).stop, { stopped: true, words: 'Instruction: stop' });
  assert.deepEqual((await s.get(p, '/dashboard')).stop, { words: 'Instruction: stop' });
  const q = await fresh({ stop: { stopped: true, words: 'for the move', at: '2026-12-01T00:00:00Z' } }, { settle: false });
  assert.deepEqual((await s.get(q, '/settings')).stop, { stopped: true, words: 'for the move' });
});

test('audit 7, 8, design section 2 ("write leases: one GitHub write in the last hour"; "Nothing else is stored"): a lease stores no counter (its role, for the pool\'s "by whom": audit round 2); no table keeps a counter', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { init } = await import('../src/store/schema.mjs');
  const { writeLease, pushLease, writePool } = await import('../src/store/leases.mjs');
  const { flaw } = await import('../src/store/writes.mjs');
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...a) => { const st = db.prepare(sql); return /^\s*(SELECT|PRAGMA|.*RETURNING)/is.test(sql) ? st.all(...a) : (st.run(...a), []); };
  init(q);
  q("INSERT INTO modules (name, place, converted, fails) VALUES ('b', 0, 1, 0)");
  // a filled store: a flaw is refused before the fill (build-plan-redesign.md point 7)
  q("INSERT INTO settings (name, value) VALUES ('commit', '\"c0\"')");
  writeLease(q, { role: 'arch' }, 1000);
  pushLease(q, { slug: 'o/p', role: 'job' }, 1000);
  flaw(q, { module: 'b', words: 'one' });
  assert.deepEqual(q('PRAGMA table_info(write_leases)').map((c) => c.name), ['at', 'slug', 'role']);
  assert.deepEqual(q("SELECT name FROM sqlite_master WHERE name = 'sqlite_sequence'"), [], 'no AUTOINCREMENT counter');
  assert.deepEqual(writePool(q, 1000).by_role, { arch: 1 }, 'the pool says what the rows give: the content writes by role');
});

test('audit 16, R33 ("a message received twice is recognised by the store from the row it would change and applied once"): the fill\'s last request sent again is answered "already filled", not refused', async () => {
  const p = `u${++n}`;
  await s.post(p, '/fill/rows', { module: 'a', uses: { put: [] }, interface: { put: [] } });
  const body = { commit: 'c0', modules: [{ name: 'a', place: 0, converted: true }] };
  assert.equal((await s.post(p, '/fill', body)).filled, 'c0');
  assert.deepEqual(await s.post(p, '/fill', body), { already: 'filled', filled: 'c0' });
  await refused(() => s.post(p, '/fill', { ...body, commit: 'c9' }), 409);
});

test('his answer to point 8 (15 Dec 2026, "8. as recommended": PROCESS\'s recommendation, the design as written), design Told ("a fail gives it the change to make"; "A job with nothing to change records that"): a job\'s failed run marks no row, so nothing to change is taken for a row it covered; a row a check session\'s fail marked is still refused', async () => {
  const p = await fresh();
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  await openJob(s, p, { pr: '1', module: 'b', kind: 'told' });
  await s.post(p, '/run', { pr: '1', commit: 'h1', pass: false, rows: [row(1)] });
  assert.equal((await s.post(p, '/nothing', { pr: '1', rows: [row(1)] })).deleted, 1);
  const q = await fresh();
  await s.post(q, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  await s.post(q, '/session', { id: 'k', role: 'check' });
  const t = await s.post(q, '/check/take', { session: 'k' });
  await s.post(q, '/check/result', { session: 'k', module: t.module, pass: false, rows: [row(1)] });
  await s.post(q, '/job/open', { pr: '2', module: 'b', kind: 'told' });
  assert.match((await refused(() => s.post(q, '/nothing', { pr: '2', rows: [row(1)] }), 409)).error, /failed its check/);
  assert.equal((await job(q, '2')).notices.length, 1);
});

test('audit 37, 48, design Told ("A pass leaves a ready job ready; a fail gives it the change to make"), R8: a failed run sets the job not ready, so it counts as running, not finished-and-waiting', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  await s.post(p, '/run', { pr: '1', commit: 'h1', pass: true, rows: [] });
  await s.post(p, '/ready', { pr: '1', ready: true });
  assert.equal((await s.get(p, '/slots')).jobs_ready, 1);
  const f = await s.post(p, '/run', { pr: '1', commit: 'h2', pass: false, rows: [] });
  assert.equal(f.ready, false);
  assert.equal((await job(p, '1')).ready, false);
  assert.deepEqual([(await s.get(p, '/slots')).jobs_ready, (await s.get(p, '/slots')).jobs_working], [0, 1]);
  assert.deepEqual((await s.get(p, '/merge-order')).ready, [], 'it leaves the merge order while it makes the change');
});

test('audit 46, design section 5 ("Pass or fail of a commit ... the same command writes both, for that commit"): a run with no tests needed is recorded on the job\'s row as none', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  const r = await s.post(p, '/run', { pr: '1', commit: 'h1', pass: true, none: true, rows: [] });
  assert.equal(r.result, 'none');
  assert.deepEqual((await job(p, '1')).run, { commit: 'h1', result: 'none', rows: [] });
  // and a fail recorded at a head is what a later "none" for that head finds: never overwritten
  await s.post(p, '/run', { pr: '1', commit: 'h2', pass: false, rows: [] });
  assert.deepEqual(await s.post(p, '/run', { pr: '1', commit: 'h2', pass: true, none: true, rows: [] }), { already: 'recorded', pr: '1', commit: 'h2', result: 'fail' });
});

test('audit 75, design/04 l.41 ("At the module\'s third failed run the module is recorded as blocked with the reason, its slot is freed, and the matter goes to ARCH"): question settle ends that block', async () => {
  const p = await fresh();
  await openJob(s, p, { pr: '1', module: 'b', kind: 'ordinary' });
  for (const c of ['h1', 'h2']) assert.equal((await s.post(p, '/run', { pr: '1', commit: c, pass: false, rows: [] })).question, undefined);
  const third = await s.post(p, '/run', { pr: '1', commit: 'h3', pass: false, rows: [] });
  assert.equal(third.question, true);
  assert.equal((await job(p, '1')).question, true);
  const sl = await s.get(p, '/slots');
  assert.deepEqual([sl.jobs_blocked, sl.running], [1, 0], 'its slot is freed');
  assert.equal((await s.get(p, '/module', { name: 'b' })).question, true);
  const settled = await s.post(p, '/question/settle', { module: 'b' });
  assert.equal(settled.unblocked, '1');
  assert.equal((await job(p, '1')).question, false);
  assert.equal((await s.get(p, '/module', { name: 'b' })).fails, 0);
});

test('audit 91, R9 ("The earliest module in the order gets a free slot first; only your word puts one ahead"): a module-first standing note puts that module first in the hand-out, while the record holds it (the merge command ends it: audit round 2)', async () => {
  const p = await fresh({}, { settle: false });
  await s.post(p, '/scope', { scope: null, requirements: ['a', 'b', 'c', 'd'].map((module) => ({ module, number: 'R1' })) });
  await s.post(p, '/slots', { number: 2 });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['a', 'b']);
  await s.post(p, '/records', { key: 'standing-notes', data: { data: { notes: [{ kind: 'module-first', module: 'c', words: 'Instruction: c first' }] }, words: '' } });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['c', 'a']);
  await s.post(p, '/records', { key: 'standing-notes', data: { data: { notes: [] }, words: '' } });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['a', 'b'], 'the note ended (taken out of the record), the order stands');
});

test('audit 92, R27 ("A scheduled stop at the end of a round or a purpose"), build text 5 section 3: a stop scheduled for the end of a named purpose keeps the purpose\'s name', async () => {
  const p = await fresh();
  const v = { at: 'purpose', words: 'Instruction: stop at the end of all work', purpose: 'all work' };
  assert.deepEqual((await s.post(p, '/stop/scheduled', v)).scheduled, v);
  assert.deepEqual((await s.get(p, '/settings')).scheduled, v);
  await refused(() => s.post(p, '/stop/scheduled', { at: 'round', purpose: 'all work' }), 400);
});

test('audit 93, build text 5 section 2 ("a conversion only where holds names the module or one of its requirements"): the round\'s scope limits the conversions handed out', async () => {
  const p = await fresh({ modules: ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: false })) }, { settle: false });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['a', 'b', 'c', 'd']);
  await s.post(p, '/scope', { scope: { tranche: 't1', holds: ['c', 'd R4'] }, requirements: [] });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['c', 'd']);
  // a scope written for another tranche limits nothing
  await s.post(p, '/scope', { scope: { tranche: 't0', holds: ['c'] }, requirements: [] });
  assert.deepEqual((await s.get(p, '/plan')).hand_out, ['a', 'b', 'c', 'd']);
});

test('audit 40, R42 ("The dashboard shows what governs ... next job"): the dashboard\'s next names a told module that starts at once, above the slots', async () => {
  const p = await fresh();
  await s.post(p, '/slots', { number: 1 });
  await openJob(s, p, { pr: '1', module: 'd', kind: 'ordinary' });
  await s.post(p, '/merge', { commit: 'm1', compared: 'c0', kind: 'other', changed: [QUOTE] });
  await s.post(p, '/session', { id: 'k', role: 'check' });
  const t = await s.post(p, '/check/take', { session: 'k' });
  await s.post(p, '/check/result', { session: 'k', module: t.module, pass: false, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  const plan = await s.get(p, '/plan');
  assert.deepEqual([plan.hand_out, plan.at_once], [[], ['b']]);
  assert.deepEqual((await s.get(p, '/dashboard')).next, ['b']);
});

test('audit 49, R8 ("running plus finished-and-waiting stay within 1.5 times it"): the slots name the cap of 1.5 times the number, rounded up (round.md point 1)', async () => {
  const p = await fresh();
  await s.post(p, '/slots', { number: 3 });
  assert.equal((await s.get(p, '/slots')).cap, 5);
});
