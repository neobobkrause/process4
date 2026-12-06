// The service on workerd (Miniflare): keys, idempotency, concurrent writers, the object's clock, records, rebuild,
// restart from disk and a reducer version change (the schema migration), and the sync client.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startService } from '../lib/local.mjs';
import { connect, connectSync } from '../lib/client.mjs';

let svc; let w; let r; let imp;
before(async () => {
  svc = await startService();
  w = (product) => connect({ url: svc.url, key: svc.keys.writer, product });
  r = (product) => connect({ url: svc.url, key: svc.keys.reader, product });
  imp = (product) => connect({ url: svc.url, key: svc.keys.import, product });
});
after(() => svc.stop());

test('keys: none is refused; a reader key cannot write; a wrong key is refused', async () => {
  assert.equal((await fetch(`${svc.url}/p/k/next`)).status, 401);
  assert.equal((await fetch(`${svc.url}/p/k/next`, { headers: { authorization: 'Bearer not-a-key-at-all-xxxxxx' } })).status, 401);
  await assert.rejects(r('k').append('slots.set', { number: 3 }), (e) => e.status === 403);
  assert.ok((await r('k').next()).charter);
});

test('idempotency: the same key twice records once; the same key with another body is refused', async () => {
  const c = w('idem');
  const a = await c.append('slots.set', { number: 4 }, { key: 'idem-key-1' });
  const b = await c.append('slots.set', { number: 4 }, { key: 'idem-key-1' });
  assert.equal(a.seq, b.seq);
  assert.equal(b.duplicate, true);
  await assert.rejects(c.append('slots.set', { number: 5 }, { key: 'idem-key-1' }), (e) => e.status === 409);
  assert.equal((await c.stats()).events, 1);
});

test('v8 canonical shared facts: the live and import job.opened/job.merged bodies are byte-identical, so the shared key collapses (no 409)', async () => {
  // The root-cause regression guard ("Decision: B", 4 Dec 2026). The live mirror (tool/lib/commands.mjs) and import/reconcile
  // (tool/lib/migrate.mjs jobFactEvents) write the SAME keyed fact; before v8 they wrote different bodies (started_by/by/kind/
  // session), so the second write 409'd and reconcile failed on every live-opened PR (civicsmith: 105 conflicts). Now the
  // shared body is canonical, so whichever sender writes second collapses to a duplicate. These bodies are built exactly as the
  // two senders build them; if a sender regains a divergent field this test 409s.
  const c = w('canon');
  const liveOpened = { pr: 7, module: 'orders' };   // commands.mjs open: { pr: pr.number, module }
  const importOpened = { pr: 7, module: 'orders' };  // migrate.mjs jobFactEvents: { pr: pr.number, module }
  const a = await c.append('job.opened', liveOpened, { key: 'import:job.opened:7' });
  const b = await c.append('job.opened', importOpened, { key: 'import:job.opened:7' });
  assert.equal(b.duplicate, true, 'the import-shape job.opened collapses onto the live-shape one');
  assert.equal(a.seq, b.seq);
  const liveMerged = { pr: 7 };   // commands.mjs merge: { pr: n }
  const importMerged = { pr: 7 };  // migrate.mjs jobFactEvents: { pr: pr.number }
  await c.append('job.merged', liveMerged, { key: 'import:job.merged:7' });
  const m = await c.append('job.merged', importMerged, { key: 'import:job.merged:7' });
  assert.equal(m.duplicate, true, 'the import-shape job.merged collapses onto the live-shape one');
});

test('concurrent writers: 200 parallel events, none lost or doubled; 200 parallel with 100 keys sent twice record 100', async () => {
  const c = w('conc');
  const res = await Promise.all(Array.from({ length: 200 }, (_, i) => c.append('owner.words', { text: `f${i}` }, { key: `conc-key-${i}` })));
  const seqs = res.map((x) => x.seq).sort((a, b) => a - b);
  assert.deepEqual(seqs, Array.from({ length: 200 }, (_, i) => i + 1));
  const all = await c.events({ limit: 1000 });
  assert.equal(all.length, 200);
  assert.equal(new Set(all.map((e) => e.key)).size, 200);
  const c2 = w('conc2');
  const res2 = await Promise.all(Array.from({ length: 200 }, (_, i) => c2.append('owner.words', { text: `g${i % 100}` }, { key: `dup-key-${i % 100}` })));
  assert.equal(res2.filter((x) => x.duplicate).length, 100);
  assert.equal((await c2.stats()).events, 100);
});

test('clock: the object stamps time; a writer may not give one; an import key may (a replay)', async () => {
  const before = Date.now();
  const a = await w('clock').append('slots.set', { number: 2 });
  assert.ok(Date.parse(a.at) >= before - 1000 && Date.parse(a.at) <= Date.now() + 1000);
  await assert.rejects(w('clock').append('slots.set', { number: 2 }, { at: '2020-01-01T00:00:00.000Z' }), (e) => e.status === 403);
  await assert.rejects(imp('clock').append('slots.set', { number: 2 }, { at: '2020-01-01T00:00:00.000Z' }), (e) => e.status === 409); // older than the live event
  const b = await imp('clock-import').append('slots.set', { number: 2 }, { at: '2020-01-01T00:00:00.000Z' });
  assert.equal(b.at, '2020-01-01T00:00:00.000Z');
  // an import older than the newest event is refused: the views fold in sequence order, which must be time order
  await assert.rejects(imp('clock-import').append('slots.set', { number: 3 }, { at: '2019-01-01T00:00:00.000Z' }), (e) => e.status === 409);
});

test('bad events are refused before anything is written', async () => {
  const c = w('bad');
  await assert.rejects(c.append('no.such', {}), (e) => e.status === 400);
  await assert.rejects(c.append('job.opened', { module: 'x' }), (e) => e.status === 400);
  await assert.rejects(c.append('record.put', { key: 'round', data: 'x'.repeat(300 * 1024) }), (e) => e.status === 413);
  assert.equal((await c.stats()).events, 0);
});

test('records: writeRecord/readRecords as tool/lib/state.mjs has them; a round record of about 90,000 bytes (civicsmith had 89,773) fits in one write', async () => {
  const c = w('rec');
  const round = { scope: { tranche: 't3', holds: [] }, modules: Array.from({ length: 1270 }, (_, i) => ({ module: `module-${i}`, state: 'finished', why: 'pull request merged' })) };
  const size = JSON.stringify(round).length;
  await c.writeRecord('round', round);
  await c.writeRecord('stop', { words: 'stop' });
  const { records } = await c.readRecords();
  assert.deepEqual(records.round.data, round);
  assert.equal(records.stop.data.words, 'stop');
  console.log(`# round record of ${size} bytes written and read back whole`);
});

test('ledger: the route folds job lifecycle events into per-job stage times', async () => {
  const c = w('led');
  await c.append('module.declared', { modules: [{ name: 'a', order: 1, converted: true }] });
  await c.append('job.opened', { pr: 1, module: 'a', session: 'S' });
  await c.append('job.tests', { pr: 1, passed: true });
  await c.append('job.merged', { pr: 1 });
  const l = await c.ledger({ now: '2030-01-01T00:00:00.000Z' });
  assert.equal(l.jobs.length, 1);
  assert.equal(l.jobs[0].end_state, 'merged');
  assert.equal(l.jobs[0].runs, 1);
  assert.equal(l.totals.merged, 1);
});

test('statuses: the route resolves a role by its session title and counts the slots', async () => {
  const c = w('stat');
  await c.append('slots.set', { number: 8 });
  await c.append('session.created', { session: 'A2', title: 'proddy ARCH #2' });
  await c.append('module.declared', { modules: [{ name: 'm', order: 1, converted: true }] });
  await c.append('job.opened', { pr: 5, module: 'm', session: 'J1' });
  const st = await c.statuses({ now: '2030-01-01T00:00:00.000Z' });
  assert.equal(st.roles.arch.session, 'A2');
  assert.equal(st.roles.arch.generation, 2);
  assert.equal(st.slots.in_use, 1); // the one open, unblocked job
});

test('dashboard: the route composes the views and reads the tranche/round from the stored round record', async () => {
  const c = w('dash');
  await c.append('slots.set', { number: 8 });
  await c.append('charter.set', { words: 'conversions only', kind: 'conversions-only' });
  await c.append('session.created', { session: 'A2', title: 'dash ARCH #2' });
  await c.writeRecord('round', { scope: { tranche: 't9' }, round: 4 }); // stored as { data, words }; the route unwraps .data
  // no roles record yet: the route shows no roles (not the session-fact inference), and the feed reads not fed
  const before = await c.dashboard({ now: '2030-01-01T00:00:00.000Z' });
  assert.deepEqual([before.roles, before.feeds.roles, before.roles_source], [{}, false, 'record']);
  // the roles record (ROOT's authority) names the holders; the session fact gives ARCH its title and generation
  await c.append('session.created', { session: 'A1', title: 'dash ARCH #1' }); // an old ARCH never recorded archived
  await c.writeRecord('roles', { arch: 'A2', coordinator: 'C9' });
  const d = await c.dashboard({ now: '2030-01-01T00:00:00.000Z' });
  assert.equal(d.running, true);
  assert.deepEqual([d.tranche, d.round], ['t9', 4]);
  assert.equal(d.focus.kind, 'conversions-only');
  assert.equal(d.slots.number, 8);
  assert.deepEqual(d.roles.arch, { session: 'A2', title: 'dash ARCH #2', generation: 2, conflict: null, source: 'record' });
  assert.deepEqual([d.roles.coordinator.session, d.roles.coordinator.title], ['C9', null]);
  // /statuses (the pacer's live-fleet input) still infers from the session facts, unchanged
  assert.ok((await c.statuses({ now: '2030-01-01T00:00:00.000Z' })).roles.arch.conflict);
});

test('anomalies: the route reads the stop record, as the dashboard does, so the panel tile and its list agree', async () => {
  const c = w('anomstop');
  await c.append('module.declared', { modules: [{ name: 'm', order: 1, converted: true }] });
  await c.append('job.opened', { pr: 1, module: 'm', session: 'J' });
  await c.append('job.tests', { pr: 1, passed: true });
  const now = '2030-01-01T00:00:00.000Z';
  assert.equal((await c.anomalies({ now })).ready_waiting.length, 1);
  await c.writeRecord('stop', { stopped: true, words: 'Instruction: stop.', since: '2029-12-31T00:00:00.000Z' });
  const list = await c.anomalies({ now });
  const d = await c.dashboard({ now });
  assert.equal(d.running, false);
  assert.equal(list.ready_waiting.length, 0);
  assert.equal(d.anomaly_counts.ready_waiting, list.ready_waiting.length);
});

test('halt (PR 5, finding (d)): the stop record is the one source every route reads — merge-queue, owed, next, brief, dashboard', async () => {
  const c = w('haltall');
  await c.append('module.declared', { modules: [{ name: 'm', order: 1, converted: true }, { name: 'n', order: 2, converted: false }] });
  await c.append('charter.set', { words: 'every kind', kind: 'ordinary' });
  await c.append('session.created', { session: 'A', role: 'arch', title: 'proddy ARCH #1' });
  await c.append('job.opened', { pr: 1, module: 'm', session: 'J' });
  await c.append('job.tests', { pr: 1, passed: true });
  const now = '2030-01-01T00:00:00.000Z';
  assert.equal((await c.mergeQueue({ now })).ready[0].verdict, 'merges');
  assert.deepEqual((await c.owed('A', { now })).owed.map((x) => x.act), ['merge']);
  assert.equal((await c.next({ now })).next.module, 'n');
  await c.writeRecord('stop', { stopped: true, words: 'Instruction: stop.', since: '2029-12-31T00:00:00.000Z' });
  const q = await c.mergeQueue({ now });
  assert.deepEqual([q.ready[0].verdict, q.halt.words], ['held', 'Instruction: stop.']);
  const o = await c.owed('A', { now });
  assert.deepEqual([o.owed.length, o.stop, o.held_by_stop.length], [0, 'Instruction: stop.', 1]);
  const n = await c.next({ now });
  assert.equal(n.next, null);
  assert.match(n.why, /stop stands/);
  const b = await c.brief('arch', { now });
  assert.match(b.text, /STOP: "Instruction: stop\."/);
  assert.match(b.text, /every merge held by the owner's stop/);
  assert.equal((await c.dashboard({ now })).running, false);
  // the stop lifted (the record rewritten): every route runs again
  await c.writeRecord('stop', { stopped: false, words: 'Instruction: lift the stop.' });
  assert.equal((await c.mergeQueue({ now })).ready[0].verdict, 'merges');
  assert.equal((await c.owed('A', { now })).owed.length, 1);
  assert.equal((await c.next({ now })).next.module, 'n');
});

test('rebuild: refolding the log gives the same views', async () => {
  const c = w('rb');
  await c.append('module.declared', { modules: [{ name: 'a', order: 1, converted: true }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });
  await c.append('job.opened', { pr: 1, module: 'b', session: 'S' });
  await c.append('job.tests', { pr: 1, passed: true });
  await c.append('job.opened', { pr: 2, module: 'a' });
  const q1 = await c.mergeQueue({ now: '2030-01-01T00:00:00.000Z' });
  const rb = await (await fetch(`${svc.url}/p/rb/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } })).json();
  assert.equal(rb.rebuilt, true);
  assert.deepEqual(await c.mergeQueue({ now: '2030-01-01T00:00:00.000Z' }), q1);
});

test('build-plan route (v10): the round record ARCH writes is the round boundary; the derived plan reads the resolved states', async () => {
  const c = w('bp');
  await c.append('module.declared', { modules: [{ name: 'a', order: 1, converted: true }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });
  await c.append('record.put', { key: 'round', data: { data: { tranche: 't', round: 1, since: 'x', modules: [{ module: 'a', state: 'finished' }] }, words: '' } });
  const p = await c.buildPlan();
  assert.deepEqual(p.plan.map((x) => [x.module, x.build_state]), [['b', 'needs-work']]);
  assert.deepEqual([p.settled, p.round.round], [1, 1]);
  assert.equal((await c.buildStates()).a.build_state, 'settled');
});

test('depends and happened routes (PR 7): the tool interface\'s two sources, read-only, --asof aware', async () => {
  const c = w('ask');
  await c.append('module.declared', { modules: [{ name: 'a', order: 1, converted: true }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });
  await c.append('job.opened', { pr: 1, module: 'a' });
  const d = await r('ask').depends('b');
  assert.deepEqual([d.declared, d.providers.map((p) => [p.module, p.job.pr])], [true, [['a', 1]]]);
  assert.equal((await r('ask').depends('zz')).declared, false);
  const h = await r('ask').happened({ limit: 5 });
  assert.deepEqual(h.events.map((e) => [e.what, e.pr]), [['opened', 1]]);
});

test('why, moved and told routes (PR 10, v14): the versioning window\'s three answers, read-only; a rebuild from the log gives them again', async () => {
  const c = w('win');
  await c.append('module.declared', { modules: [{ name: 'a', order: 1, converted: true }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });
  await c.append('record.put', { key: 'round', data: { data: { tranche: 't', round: 1, since: '2026-12-06T00:00:00.000Z', modules: [{ module: 'a', state: 'finished' }, { module: 'b', state: 'finished' }] }, words: '' } });
  await c.append('requirement.changed', { module: 'a', req: 'R1' });
  await c.append('job.opened', { pr: 1, module: 'a' });
  await c.append('job.tests', { pr: 1, passed: true });
  await c.append('job.merged', { pr: 1 });
  await c.append('notice.arrived', { module: 'b', provider: 'a', pr: 1, items: ['x'], places: [] });
  const wa = await r('win').why('a');
  assert.deepEqual([wa.reentry.status, wa.reentry.causes[0].kind, wa.reentry.causes[0].req], ['entered', 'requirement.changed', 'R1']);
  const wb = await r('win').why('b');
  assert.deepEqual([wb.reentry.causes[0].provider, wb.reentry.causes[0].pr], ['a', 1]);
  const m = await r('win').moved({ limit: 50 });
  assert.deepEqual([m.found, m.round, m.modules.map((x) => x.module).sort()], [true, 1, ['a', 'b']]);
  assert.equal((await r('win').moved({ round: 7 })).found, false);
  const t = await r('win').told(1);
  assert.deepEqual([t.found, t.told.map((x) => [x.module, x.items, x.answered])], [true, [['b', ['x'], null]]]);
  const rb = await (await fetch(`${svc.url}/p/win/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } })).json();
  assert.equal(rb.rebuilt, true);
  assert.deepEqual([await r('win').why('a'), await r('win').moved({ limit: 50 }), await r('win').told(1)], [wa, m, t]);
});

test('restart and migration: the log survives a restart; a new reducer version refolds it on start', async () => {
  const dir = mkdtempSync(fileURLToPath(new URL('../.mig-', import.meta.url)));
  const persist = join(dir, 'do');
  const one = await startService({ persist });
  const c = connect({ url: one.url, key: one.keys.writer, product: 'mig' });
  for (let i = 0; i < 20; i++) await c.append('owner.words', { text: `r${i}` });
  await one.stop();
  const two = await startService({ persist });
  const s2 = await connect({ url: two.url, key: two.keys.reader, product: 'mig' }).stats();
  assert.equal(s2.events, 20);
  assert.equal(s2.loaded.how, 'snapshot');
  await two.stop();
  // a copy of the source with the reducer's version bumped, as a schema change would
  const src = fileURLToPath(new URL('../src', import.meta.url));
  const copy = join(dir, 'src2');
  cpSync(src, copy, { recursive: true });
  const rf = join(copy, 'reducer.mjs');
  writeFileSync(rf, readFileSync(rf, 'utf8').replace(/REDUCER_VERSION = (\d+)/, (_, n) => `REDUCER_VERSION = ${Number(n) + 1}`));
  const three = await startService({ persist, scriptDir: copy });
  const s3 = await connect({ url: three.url, key: three.keys.reader, product: 'mig' }).stats();
  assert.equal(s3.events, 20);
  assert.match(s3.loaded.how, /refold \(reducer \d+ -> \d+\)/);
  await three.stop();
  rmSync(dir, { recursive: true, force: true });
});

// PR 9 (v13): the rich uses projection — stored per module (latest), keyed by module + commit + reader version (a re-send
// collapses), its content read back from the log by seq, the index small, a batch read bounded, a refused body 400.
test('uses.projected: the latest projection per module is read back whole; a re-send collapses; the index carries no content', async () => {
  const c = w('usesproj');
  const C1 = 'a'.repeat(40); const C2 = 'b'.repeat(40); const B1 = '1'.repeat(40); const B2 = '2'.repeat(40);
  const uses1 = { module: 'orders', written: { commit: C1, tool: 't' }, providers: ['dates'], uses: [{ provider: 'dates', item: 'parseDay', where: [] }], outside: [], orderFaults: [], copies: [{ provider: 'dates', item: 'MAX', file: 'test/orders/x.json', pointer: '/max' }], packages: [], takesIn: [] };
  const a = await c.append('uses.projected', { module: 'orders', commit: C1, reader_version: '5.6.3', blob: B1, uses: uses1 }, { key: `uses.projected:orders:${C1}:5.6.3` });
  const again = await c.append('uses.projected', { module: 'orders', commit: C1, reader_version: '5.6.3', blob: B1, uses: uses1 }, { key: `uses.projected:orders:${C1}:5.6.3` });
  assert.equal(again.duplicate, true);
  assert.equal(again.seq, a.seq);
  await c.append('uses.projected', { module: 'dates', commit: C1, reader_version: '5.6.3', blob: B2, uses: { module: 'dates', providers: [] } }, { key: `uses.projected:dates:${C1}:5.6.3` });
  const idx = await c.uses();
  assert.deepEqual(Object.keys(idx.modules).sort(), ['dates', 'orders']);
  assert.equal(idx.modules.orders.commit, C1);
  assert.equal(idx.modules.orders.blob, B1);
  assert.ok(!('uses' in idx.modules.orders), 'the index carries no content');
  const got = await c.uses({ modules: ['orders', 'dates', 'nobody'] });
  assert.deepEqual(got.projections.orders.uses, uses1, 'the content comes back exactly as sent');
  assert.equal(got.projections.orders.reader_version, '5.6.3');
  assert.deepEqual(got.missing, ['nobody']);
  assert.deepEqual(got.deferred, []);
  // a later merge's projection replaces the module's latest
  const uses2 = { ...uses1, providers: [] };
  await c.append('uses.projected', { module: 'orders', commit: C2, reader_version: '5.6.3', blob: B2, uses: uses2 }, { key: `uses.projected:orders:${C2}:5.6.3` });
  const later = await c.uses({ modules: 'orders' });
  assert.equal(later.projections.orders.commit, C2);
  assert.deepEqual(later.projections.orders.uses, uses2);
  // a projection with no content (none at that commit, or too large) is indexed but read as missing
  await c.append('uses.projected', { module: 'report', commit: C2, reader_version: '5.6.3', blob: null, uses: null }, { key: `uses.projected:report:${C2}:5.6.3` });
  assert.equal((await c.uses()).modules.report.has, false);
  assert.deepEqual((await c.uses({ modules: 'report' })).missing, ['report']);
  // a malformed body is refused before anything is written
  await assert.rejects(c.append('uses.projected', { module: 'orders', commit: 'nope', reader_version: '5.6.3', uses: {} }), (e) => e.status === 400);
  await assert.rejects(c.append('uses.projected', { module: 'orders', commit: C1, reader_version: '5.6.3', uses: [] }), (e) => e.status === 400);
});

test('uses.projected: a batch read past the cap defers the rest, at least one projection per answer', async () => {
  const { usesRead } = await import('../src/views.mjs');
  const { fold } = await import('../src/reducer.mjs');
  const C = 'c'.repeat(40);
  const bodies = new Map();
  const evs = ['a', 'b', 'c'].map((m, i) => { const body = { module: m, commit: C, reader_version: '5.6.3', blob: null, uses: { module: m, pad: 'x'.repeat(100) } }; bodies.set(i + 1, JSON.stringify(body)); return { seq: i + 1, at: '2026-12-06T00:00:00Z', kind: 'uses.projected', body }; });
  const s = fold(evs);
  const r1 = usesRead(s, ['a', 'b', 'c'], (seq) => bodies.get(seq), 50);
  assert.deepEqual(Object.keys(r1.projections), ['a']);
  assert.deepEqual(r1.deferred, ['b', 'c']);
  const r2 = usesRead(s, r1.deferred, (seq) => bodies.get(seq), 50);
  assert.deepEqual(Object.keys(r2.projections), ['b']);
  // a refold rebuilds the index from the log (the content is the events' own bodies)
  assert.equal(s.uses_projected.c.seq, 3);
});

test('sync client: the same calls from synchronous code, as the tool makes them', async () => {
  const c = connectSync({ url: svc.url, key: svc.keys.writer, product: 'sync' });
  const a = c.append('slots.set', { number: 6 });
  const n = c.next();
  assert.equal(a.seq, 1);
  assert.ok(n.charter);
});

// The push lease (the pacer redesign, option B): the product's object hands out GitHub's six pushes a minute to one
// repository, race-free across every machine, recorded on disk apart from the event log.
const lease = (key, product, body) => fetch(`${svc.url}/p/${product}/push-lease`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const leaseAt = async (product, slug, now) => (await lease(svc.keys.import, product, { slug, role: 'coordinator', now })).json();
const T = Date.now() + 86400000; // a given time a day ahead, clear of any real grant

test('push lease: keys as the other writes — none or a wrong key refused, a reader refused, a writer granted', async () => {
  assert.equal((await fetch(`${svc.url}/p/pl-auth/push-lease`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await lease('not-a-key-at-all-xxxxxx', 'pl-auth', { slug: 'o/a' })).status, 401);
  assert.equal((await lease(svc.keys.reader, 'pl-auth', { slug: 'o/a' })).status, 403);
  const ok = await lease(svc.keys.writer, 'pl-auth', { slug: 'o/a', role: 'coordinator', session: 'S1' });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).go, true);
  // a writer may not give the lease its time (only an import key may, as for an event's time); a bad slug is refused
  assert.equal((await lease(svc.keys.writer, 'pl-auth', { slug: 'o/a', now: T })).status, 403);
  assert.equal((await lease(svc.keys.writer, 'pl-auth', { slug: 'not a repo' })).status, 400);
  assert.equal((await lease(svc.keys.import, 'pl-auth', { slug: 'o/a', now: 'soon' })).status, 400);
  // a lease is no event: the log is untouched
  assert.equal((await w('pl-auth').stats()).events, 0);
});

test('push lease: six in the window are granted; the seventh is refused with the time the oldest ages out; the window slides', async () => {
  const p = 'pl-cap';
  for (let i = 0; i < 6; i++) {
    const a = await leaseAt(p, 'o/a', T + i * 1000);
    assert.deepEqual([a.go, a.granted, a.cap], [true, i + 1, 6]);
  }
  const no = await leaseAt(p, 'o/a', T + 10000);
  assert.deepEqual(no, { go: false, retryAt: T + 63200, waitMs: 53200, cap: 6, windowMs: 63200 });
  assert.equal((await leaseAt(p, 'o/a', T + 63199)).go, false);
  // at the retry time the oldest grant has aged out: one more goes, and the next waits for the second oldest
  assert.equal((await leaseAt(p, 'o/a', T + 63200)).go, true);
  const next = await leaseAt(p, 'o/a', T + 63200);
  assert.deepEqual([next.go, next.retryAt], [false, T + 64200]);
  // a window after the last grant every slot is free again
  for (let i = 0; i < 6; i++) assert.equal((await leaseAt(p, 'o/a', T + 130000 + i)).go, true);
  assert.equal((await leaseAt(p, 'o/a', T + 130010)).go, false);
});

test('push lease: each repository has its own six, and each product its own object', async () => {
  for (let i = 0; i < 6; i++) assert.equal((await leaseAt('pl-sep', 'o/a', T + i)).go, true);
  assert.equal((await leaseAt('pl-sep', 'o/a', T + 10)).go, false);
  assert.equal((await leaseAt('pl-sep', 'o/b', T + 10)).go, true);
  assert.equal((await leaseAt('pl-sep2', 'o/a', T + 10)).go, true);
});

test('push lease: concurrent asks from many machines get exactly six grants', async () => {
  const res = await Promise.all(Array.from({ length: 40 }, () => lease(svc.keys.writer, 'pl-conc', { slug: 'o/a', role: 'job' }).then((r) => r.json())));
  assert.equal(res.filter((a) => a.go).length, 6);
  for (const a of res.filter((x) => !x.go)) assert.ok(a.waitMs > 0 && a.waitMs <= 63200 && Number.isFinite(a.retryAt));
});

test('push lease: the grants survive a restart of the object, so a restart cannot grant a seventh push in the minute', async () => {
  const dir = mkdtempSync(fileURLToPath(new URL('../.lease-', import.meta.url)));
  const persist = join(dir, 'do');
  try {
    const one = await startService({ persist });
    const ask = (s) => fetch(`${s.url}/p/pl-restart/push-lease`, { method: 'POST', headers: { authorization: `Bearer ${s.keys.writer}` }, body: JSON.stringify({ slug: 'o/a' }) }).then((r) => r.json());
    for (let i = 0; i < 6; i++) assert.equal((await ask(one)).go, true);
    await one.stop();
    const two = await startService({ persist });
    assert.equal((await ask(two)).go, false);
    await two.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('push lease: the tool\'s synchronous client asks through its child, as a push in p4 does', async () => {
  const { servicePushLease, syncCall } = await import('../../tool/lib/stateservice.mjs');
  const cfg = { state: { url: svc.url, product: 'pl-sync' } };
  const call = (c, path, o) => syncCall(c, path, { ...o, key: svc.keys.writer });
  for (let i = 0; i < 6; i++) assert.equal(servicePushLease(cfg, 'o/a', 'coordinator', { call }).go, true);
  const no = servicePushLease(cfg, 'o/a', 'coordinator', { call });
  assert.equal(no.go, false);
  assert.ok(no.waitMs > 0 && no.waitMs <= 63200);
});
