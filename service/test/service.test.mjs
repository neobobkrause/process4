// The service on workerd (Miniflare): keys, idempotency, concurrent writers, the object's clock, records,
// restart from disk and a reducer version change (the schema migration), and the sync client.
import { test, before, after } from 'node:test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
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

test('idempotency: the same message twice records once; another message is taken whatever its key', async () => {
  const c = w('idem');
  const a = await c.append('slots.set', { number: 4 }, { key: 'idem-key-1' });
  const b = await c.append('slots.set', { number: 4 }, { key: 'idem-key-1' });
  assert.equal(a.seq, b.seq);
  assert.equal(b.duplicate, true);
  assert.equal((await c.append('slots.set', { number: 5 }, { key: 'idem-key-1' })).duplicate, false);
  assert.equal((await c.stats()).seq, 2);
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

test('an opening held in an older, wider body: the same opening sent again in today\'s body is a duplicate; so is another module\'s, the job being held', async () => {
  // civicsmith capture, pull request 1964 (opened 4 Dec 2026, before the canonical body): `open` on its restart was refused 409.
  const c = w('wide');
  const a = await c.append('job.opened', { pr: 9, module: 'capture', kind: 'conversion', session: null, started_by: 'cse_x' }, { key: 'import:job.opened:9' });
  const b = await c.append('job.opened', { pr: 9, module: 'capture' }, { key: 'import:job.opened:9' });
  assert.equal(b.duplicate, true);
  assert.equal(a.seq, b.seq);
  assert.equal((await c.append('job.opened', { pr: 9, module: 'orders' }, { key: 'import:job.opened:9' })).duplicate, true);
  assert.equal((await c.stats()).seq, 1);
});

test('concurrent writers: 200 parallel events, none lost or doubled; 60 parallel with 30 keys sent twice record 30', async () => {
  const c = w('conc');
  const res = await Promise.all(Array.from({ length: 200 }, (_, i) => c.append('owner.words', { text: `f${i}` }, { key: `conc-key-${i}` })));
  const seqs = res.map((x) => x.seq).sort((a, b) => a - b);
  assert.deepEqual(seqs, Array.from({ length: 200 }, (_, i) => i + 1));
  const st = await (await fetch(`${svc.url}/p/conc/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
  assert.equal(st.words.length, 50); // the newest kept
  const c2 = w('conc2');
  // (a word is known sent again among the newest the store keeps: a retry comes at once)
  const res2 = await Promise.all(Array.from({ length: 60 }, (_, i) => c2.append('owner.words', { text: `g${i % 30}` }, { key: `dup-key-${i % 30}` })));
  assert.equal(res2.filter((x) => x.duplicate).length, 30);
  assert.equal((await c2.stats()).seq, 30);
});

test('POST bodies over the bound are refused (413) before they are read whole, at the front Worker and at the object; an event at the body cap still goes', async () => {
  const c = w('big');
  // Refused unread, the connection is closed: a client still sending then sees it reset (about 1 in 100 under load), not the
  // answer; sent again, it reads the answer.
  const answer = async (send) => { for (let i = 0; ; i++) { try { return await send(); } catch (e) { if (i > 3 || e.cause?.code !== 'ECONNRESET') throw e; } } };
  const post = (path, body) => answer(() => fetch(`${svc.url}/p/big/${path}`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.writer}`, 'content-type': 'application/json' }, body: typeof body === 'function' ? body() : body, duplex: 'half' }));
  const big = JSON.stringify({ key: 'big-key-1', kind: 'owner.words', body: { text: 'x'.repeat(2 * 1024 * 1024) } });
  // by its content-length
  const a = await post('events', big);
  assert.equal(a.status, 413);
  assert.match((await a.json()).error, /over \d+ bytes/);
  // no content-length (sent in chunks): read only until it is over
  const n = big.length / 8;
  const chunks = () => new ReadableStream({ start(k) { for (let i = 0; i < 8; i++) k.enqueue(new TextEncoder().encode(big.slice(i * n, (i + 1) * n))); k.close(); } });
  assert.equal((await post('events', chunks)).status, 413);
  // the push lease is held to the same bound
  assert.equal((await post('push-lease', big)).status, 413);
  // the object itself, reached without the front Worker
  const ns = await svc.mf.getDurableObjectNamespace('P4STATE_PRODUCT');
  const d = await answer(() => ns.get(ns.idFromName('big')).fetch('https://object/events', { method: 'POST', headers: { 'x-p4-role': 'writer' }, body: big }));
  assert.equal(d.status, 413);
  assert.match((await d.json()).error, /over \d+ bytes/);
  assert.equal((await c.stats()).seq, 0, 'nothing written');
  // a body the event check takes (256 KB of characters, each 3 bytes in UTF-8) still fits the request bound
  assert.equal((await c.append('owner.words', { text: '€'.repeat(250 * 1024) }, { key: 'big-key-2' })).duplicate, false);
  await assert.rejects(c.append('owner.words', { text: '€'.repeat(300 * 1024) }, { key: 'big-key-3' }), (e) => e.status === 413);
  assert.equal((await c.stats()).seq, 1);
});

test('a record may pass an event\'s body cap, up to the record cap (civicsmith\'s waiting-work, 269,024 characters, 10 Dec)', async () => {
  const c = w('bigrec');
  // ASCII as civicsmith's, and the worst case of 3 bytes a character, both under the row limit
  const work = { work: Array.from({ length: 1700 }, (_, i) => ({ module: `module-${i}`, flaw: 'f'.repeat(300) })) };
  assert.ok(JSON.stringify(work).length > 262144);
  await c.writeRecord('waiting-work', work);
  assert.deepEqual((await c.readRecords()).records['waiting-work'].data, work);
  assert.equal((await c.append('record.put', { key: 'wide', data: '€'.repeat(590 * 1024) }, { key: 'wide-record-1' })).duplicate, false);
  await assert.rejects(c.append('record.put', { key: 'wide', data: 'x'.repeat(610 * 1024) }, { key: 'wide-record-2' }), (e) => e.status === 413 && /at most 614400/.test(e.message));
  // any other event is held to its own cap still
  await assert.rejects(c.append('owner.words', { text: 'x'.repeat(300 * 1024) }, { key: 'wide-words-1' }), (e) => e.status === 413);
});

test('a merge with its notices is one request: recorded whole, sent again a duplicate; a notice waits, goes on an open job, is dealt with; an older tool\'s notice refused', async () => {
  const P = 'merge1';
  const c = w(P);
  const go = (path, body) => fetch(`${svc.url}/p/${P}${path}`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.writer}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (x) => ({ status: x.status, ...(await x.json()) }));
  const get = (path) => fetch(`${svc.url}/p/${P}${path}`, { headers: { authorization: `Bearer ${svc.keys.reader}` } }).then((x) => x.json());
  await c.append('module.declared', { modules: [{ name: 'dates', order: 1, converted: true }, { name: 'orders', order: 2, converted: true, uses: ['dates'] }, { name: 'report', order: 3, converted: true, uses: ['dates'] }] });
  await c.append('job.opened', { pr: 7, module: 'dates' });
  await c.append('job.opened', { pr: 8, module: 'orders' });
  await go('/iface/put', { module: 'dates', line: 'job/dates.7', record: { parseDay: { kind: 'function' } } });
  const notices = [{ module: 'orders', provider: 'dates', items: ['parseDay'], line: 'parseDay: accepts' }, { module: 'report', provider: 'dates', items: ['parseDay'], line: 'parseDay: accepts' }];
  const m = await go('/merge', { key: 'merge:7:dates', pr: 7, module: 'dates', line: 'job/dates.7', notices });
  assert.deepEqual([m.status, m.duplicate, m.notices], [201, false, [{ module: 'orders', job: 8 }, { module: 'report', job: null }]]);
  assert.equal((await go('/merge', { key: 'merge:7:again', pr: 7, module: 'dates', line: 'job/dates.7', notices })).duplicate, true);
  // the job's interface record is the module's current one now
  assert.deepEqual([(await get('/iface?module=dates')).record, (await get('/iface?module=dates&line=job%2Fdates.7')).none], [{ parseDay: { kind: 'function' } }, true]);
  assert.deepEqual((await get('/notices')).notices.map((n) => [n.module, n.job]), [['orders', 8], ['report', null]]);
  assert.deepEqual((await get('/job-notices?pr=8')).notices, [{ from: 'dates', merged: 7, items: ['parseDay'], line: 'parseDay: accepts' }]);
  // the told job's passing run that covers it deals with it; the runner's pass deals with the waiting one
  await c.append('job.tests', { pr: 8, passed: true, run: 'run-0008', notice_seq: 1 });
  await c.append('notice.dealt', { module: 'report', provider: 'dates', pr: 7 });
  assert.deepEqual((await get('/notices')).notices, []);
  assert.equal((await go('/events', { key: 'old-notice', kind: 'notice.arrived', body: { module: 'orders', provider: 'dates', pr: 7 } })).status, 410);
});
test('a merge that takes a module out of the module list deletes, in its one request, its uses rows, interface records, notices to it and its row', async () => {
  const P = 'merge-left';
  const c = w(P);
  const go = (path, body) => fetch(`${svc.url}/p/${P}${path}`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.writer}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
  const get = (path) => fetch(`${svc.url}/p/${P}${path}`, { headers: { authorization: `Bearer ${svc.keys.reader}` } }).then((x) => x.json());
  await c.append('module.declared', { modules: [{ name: 'dates', order: 1, converted: true }, { name: 'old', order: 2, converted: true, uses: ['dates'] }] });
  await go('/uses/put', { module: 'old', line: '', put: [{ key: 'k1', k: 'use', v: { provider: 'dates', item: 'parseDay', where: [] } }] });
  await go('/iface/put', { module: 'old', line: '', record: { show: { kind: 'function' } } });
  await c.append('job.opened', { pr: 7, module: 'dates' });
  await go('/merge', { key: 'merge:7:dates:a', pr: 7, module: 'dates', line: 'job/dates.7', notices: [{ module: 'old', provider: 'dates', items: ['parseDay'], line: 'parseDay' }] });
  assert.deepEqual([(await get('/notices')).notices.length, (await get('/uses/users?names=dates')).rows.length, (await get('/iface?module=old')).none], [1, 1, undefined]);
  await c.append('job.opened', { pr: 9, module: 'dates' });
  const m = await go('/merge', { key: 'merge:9:dates', pr: 9, module: 'dates', line: 'job/dates.9', notices: [], left: ['old'] });
  assert.equal(m.duplicate, false);
  const s = await get('/state');
  assert.deepEqual([Object.keys(s.modules), (await get('/notices')).notices, (await get('/iface?module=old')).none, (await get('/uses/users?names=dates')).rows], [['dates'], [], true, []]);
});

test('clock: the object stamps time; a writer may not give one; an import key may (a replay)', async () => {
  const before = Date.now();
  const a = await w('clock').append('slots.set', { number: 2 });
  assert.ok(Date.parse(a.at) >= before - 1000 && Date.parse(a.at) <= Date.now() + 1000);
  await assert.rejects(w('clock').append('slots.set', { number: 2 }, { at: '2020-01-01T00:00:00.000Z' }), (e) => e.status === 403);
  await assert.rejects(imp('clock').append('slots.set', { number: 3 }, { at: '2020-01-01T00:00:00.000Z' }), (e) => e.status === 409); // older than the live event
  const b = await imp('clock-import').append('slots.set', { number: 2 }, { at: '2020-01-01T00:00:00.000Z' });
  assert.equal(b.at, '2020-01-01T00:00:00.000Z');
  // an import older than the newest event is refused: the views fold in sequence order, which must be time order
  await assert.rejects(imp('clock-import').append('slots.set', { number: 3 }, { at: '2019-01-01T00:00:00.000Z' }), (e) => e.status === 409);
});

test('bad events are refused before anything is written', async () => {
  const c = w('bad');
  await assert.rejects(c.append('no.such', {}), (e) => e.status === 400);
  await assert.rejects(c.append('job.opened', { module: 'x' }), (e) => e.status === 400);
  await assert.rejects(c.append('record.put', { key: 'round', data: 'x'.repeat(700 * 1024) }), (e) => e.status === 413);
  assert.equal((await c.stats()).seq, 0);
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
  // /statuses (the pacer's live-fleet input) resolves the roles from the record too, as the dashboard does: the record's
  // holder, no false conflict from an old ARCH never recorded archived (civicsmith, 7 Dec)
  const st = await c.statuses({ now: '2030-01-01T00:00:00.000Z' });
  assert.deepEqual([st.roles.arch.session, st.roles.arch.conflict, st.roles.coordinator.session], ['A2', null, 'C9']);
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

test('build-plan route (v10): the round record ARCH writes is the round boundary; the derived plan reads the resolved states', async () => {
  const c = w('bp');
  await c.append('module.declared', { modules: [{ name: 'a', order: 1, converted: true }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });
  await c.append('record.put', { key: 'round', data: { data: { tranche: 't', round: 1, since: 'x', modules: [{ module: 'a', state: 'finished' }] }, words: '' } });
  const p = await c.buildPlan();
  assert.deepEqual(p.plan.map((x) => [x.module, x.build_state]), [['b', 'needs-work']]);
  assert.deepEqual([p.settled, p.round.round], [1, 1]);
  assert.equal((await c.buildStates()).a.build_state, 'settled');
});

test('the depends route (PR 7): the tool interface\'s source, read-only', async () => {
  const c = w('ask');
  await c.append('module.declared', { modules: [{ name: 'a', order: 1, converted: true }, { name: 'b', order: 2, converted: true, uses: ['a'] }] });
  await c.append('job.opened', { pr: 1, module: 'a' });
  const d = await r('ask').depends('b');
  assert.deepEqual([d.declared, d.providers.map((p) => [p.module, p.job.pr])], [true, [['a', 1]]]);
  assert.equal((await r('ask').depends('zz')).declared, false);
});

test('restart: the state is kept in its rows and read back on start, nothing refolded', async () => {
  const dir = mkdtempSync(fileURLToPath(new URL('../.mig-', import.meta.url)));
  const persist = join(dir, 'do');
  const one = await startService({ persist });
  const c = connect({ url: one.url, key: one.keys.writer, product: 'mig' });
  for (let i = 0; i < 20; i++) await c.append('owner.words', { text: `r${i}` });
  const was = await (await fetch(`${one.url}/p/mig/state`, { headers: { authorization: `Bearer ${one.keys.reader}` } })).json();
  await one.stop();
  const two = await startService({ persist });
  const s2 = await connect({ url: two.url, key: two.keys.reader, product: 'mig' }).stats();
  assert.deepEqual([s2.seq, s2.loaded.state, s2.log.log], [20, 'rows', 'none']);
  assert.deepEqual(await (await fetch(`${two.url}/p/mig/state`, { headers: { authorization: `Bearer ${two.keys.reader}` } })).json(), was);
  await two.stop();
  rmSync(dir, { recursive: true, force: true });
});

// The uses as plain rows (useskeys.mjs), through the object: a job's push keeps only the rows that differ from the current ones,
// the merge makes them current by key, a close drops them; the lookup by provider and item reads the current rows alone.
const place = (i) => ({ file: 'src/orders/index.mjs', side: 'code', line: i + 1, in: `f${i}` });
const use = (item, places = 1, more = {}) => ({ provider: 'dates', item, itemKind: 'function', type: 'call', route: 'direct', standard: true, where: Array.from({ length: places }, (_, i) => place(i)), ...more });

test('uses rows: a push writes the rows that differ, kept as the line\'s; the merge makes them current by key; a close drops them; an older tool\'s set is refused', async () => {
  const { entryRows, fileOf } = await import('../src/usesrows.mjs');
  const P = 'rows';
  const go = (method, path, body) => fetch(`${svc.url}/p/${P}${path}`, { method, headers: { authorization: `Bearer ${svc.keys.writer}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (x) => ({ status: x.status, ...(await x.json()) }));
  const data = { module: 'orders', uses: [use('parseDay'), use('formatDay'), use('Day', 1, { itemKind: 'type', type: 'read', value: 'member', member: 'n' })], outside: [{ rule: 'R1', file: 'src/orders/a.mjs', line: 3, mayRefer: ['money'], tests: [] }] };
  const rows = entryRows(data);
  assert.equal((await go('POST', '/uses/put', { module: 'orders', line: '', put: rows, del: [] })).written, 4);
  const index = await go('GET', '/uses');
  assert.deepEqual([index.form, index.modules.orders.rows, index.lines, index.caps.store_only], ['rows', 1, {}, 1]);
  // a job's push: parseDay gains a place, formatDay goes, a use of Week comes: three rows on its line, nothing else
  const job = { ...data, uses: [use('parseDay', 2), data.uses[2], use('Week')] };
  const had = Object.fromEntries(rows.map((r) => [r.key, JSON.stringify(r.v)]));
  const now = entryRows(job);
  const put = now.filter((r) => had[r.key] !== JSON.stringify(r.v));
  const del = rows.filter((r) => !now.some((x) => x.key === r.key)).map((r) => r.key);
  assert.equal((await go('POST', '/uses/put', { module: 'orders', line: 'job/orders.3', put, del })).written, 3);
  const view = async (line) => { const r = await go('GET', `/uses/of?modules=orders&line=${encodeURIComponent(line)}`); return fileOf('orders', r.rows); };
  assert.deepEqual(await view('job/orders.3'), fileOf('orders', now), 'the line sees its rows over the current ones');
  assert.deepEqual(await view(''), fileOf('orders', rows), 'the current rows as they were');
  assert.deepEqual((await go('GET', '/uses')).lines, { 'job/orders.3': { orders: 1 } });
  // the keys answer a push compares with
  const keys = await go('GET', '/uses/of?modules=orders&line=job%2Forders.3&keys=on');
  assert.deepEqual(keys.keys.orders.map(([k]) => k).sort(), now.map((r) => r.key).sort());
  // sent again, a row equal to the current one is not kept as the line's
  await go('POST', '/uses/put', { module: 'orders', line: 'job/orders.3', put: [rows[0]], del: [] });
  assert.deepEqual((await go('GET', '/uses')).lines, { 'job/orders.3': { orders: 1 } });
  await go('POST', '/uses/put', { module: 'orders', line: 'job/orders.3', put: put.filter((r) => r.v.item === 'parseDay'), del: [] });
  // the lookup by provider and item reads the current rows alone
  const users = async (q) => (await go('GET', `/uses/users?${q}`)).rows.map((x) => `${x.module} ${x.v.item ?? x.v.rule}`).sort();
  assert.deepEqual(await users('names=dates'), ['orders Day', 'orders formatDay', 'orders parseDay']);
  assert.deepEqual(await users('names=dates&items=parseDay'), ['orders parseDay']);
  assert.deepEqual(await users(`names=dates&under=${encodeURIComponent(JSON.stringify(['Day']))}`), ['orders Day']);
  assert.deepEqual(await users('names=money'), ['orders R1']);
  // the merge: the line's rows current by key, the line gone
  assert.deepEqual((await go('POST', '/uses/merge', { line: 'job/orders.3' })).modules, ['orders']);
  assert.deepEqual(await view(''), fileOf('orders', now));
  assert.deepEqual(await users('names=dates'), ['orders Day', 'orders Week', 'orders parseDay']);
  const after = await go('GET', '/uses');
  assert.deepEqual([after.modules.orders.rows, after.lines], [1, {}]);
  // a close drops a line's rows, the current ones as they are
  await go('POST', '/uses/put', { module: 'orders', line: 'job/orders.4', put: [], del: now.map((r) => r.key) });
  assert.deepEqual(await view('job/orders.4'), fileOf('orders', []));
  await go('POST', '/uses/close', { line: 'job/orders.4' });
  assert.deepEqual([(await go('GET', '/uses')).lines, await view('')], [{}, fileOf('orders', now)]);
  // an older tool's set: refused, naming the version move
  const old = await go('POST', '/events', { key: 'uses.set:orders:abcdef012345', kind: 'uses.set', body: { module: 'orders', commit: 'a'.repeat(40), reader_version: 't', set: 'abcdef012345', slices: 0, rows: 0, head: { keys: [], values: {}, lists: {} } } });
  assert.equal(old.status, 410);
  assert.match(old.error, /plain rows now .*take the version move/);
});

test('uses rows: an entry of about 3 MB goes in pieces, one to a request, and is kept in part rows under its key; read, looked up and merged whole', async () => {
  const { entryRows, fileOf } = await import('../src/usesrows.mjs');
  const P = 'big';
  const go = (method, path, body) => fetch(`${svc.url}/p/${P}${path}`, { method, headers: { authorization: `Bearer ${svc.keys.writer}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (x) => ({ status: x.status, ...(await x.json()) }));
  // a use with 42,000 places and a very long expanded type name: about 3 MB of text
  const name = `Expanded<${'x'.repeat(4000)}>`;
  const big = use(name, 42000);
  const data = { module: 'orders', uses: [big, use('parseDay')] };
  const rows = entryRows(data);
  const text = JSON.stringify(rows[0].v.item === name ? rows[0].v : rows[1].v);
  assert.ok(text.length > 2.5 * 1024 * 1024, `${text.length}`);
  // as the tool sends it (usesstore.mjs sendRows): the long entry alone, its text in pieces of 400 K characters
  const send = async (line, r) => {
    const t = JSON.stringify(r.v); const of = Math.ceil(t.length / (400 * 1024));
    if (of === 1) return go('POST', '/uses/put', { module: 'orders', line, put: [r], del: [] });
    let last;
    for (let i = 0; i < of; i++) last = await go('POST', '/uses/put', { module: 'orders', line, put: [{ key: r.key, k: r.k, piece: i, of, text: t.slice(i * 409600, (i + 1) * 409600) }], del: [] });
    return last;
  };
  for (const r of rows) assert.equal((await send('', r)).status, 200);
  const read = async (q) => fileOf('orders', (await go('GET', `/uses/of?modules=orders&cap=8388608${q}`)).rows);
  assert.deepEqual(await read(''), fileOf('orders', rows));
  assert.deepEqual((await go('GET', `/uses/users?names=dates&items=${encodeURIComponent(name)}`)).rows.map((x) => x.v.where.length), [42000]);
  // a page holds about its bytes: the large entry alone, the rest named by `next`, as it is read in pages by every reader
  for (const path of ['/uses/users?names=dates&cap=1000', '/uses/of?modules=orders&cap=1000', '/uses/module?modules=orders&cap=1000']) {
    const page = await go('GET', path);
    assert.ok(page.rows.length === 1 && page.next != null, `${path}: ${page.rows.length} row(s), next ${page.next}`);
  }
  // on a job's line: one more place, the whole entry kept as the line's, and merged
  const more = { ...big, where: [...big.where, { file: 'src/orders/new.mjs', side: 'code', line: 1, in: 'g' }] };
  const r2 = entryRows({ module: 'orders', uses: [more] })[0];
  assert.equal((await send('job/orders.9', r2)).written, 1);
  assert.equal((await read('&line=job%2Forders.9')).uses.find((u) => u.item === name).where.length, 42001);
  assert.equal((await go('POST', '/uses/merge', { line: 'job/orders.9' })).written, 1);
  assert.equal((await read('')).uses.find((u) => u.item === name).where.length, 42001);
  assert.deepEqual((await go('GET', '/uses')).modules.orders.rows, 1);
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
  assert.equal((await w('pl-auth').stats()).seq, 0);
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

// The write lease (P1 of the pacer review, 11 Dec 2026): the product's object counts every content write of the product's
// machines against GitHub's 500 an hour and 80 a minute at 95%, less PROCESS's own 28 and 5 (447 and 71), race-free, recorded on disk with the role and
// session that asked; the pool's view; ARCH's reserve of the hour.
const wlease = (key, product, body) => fetch(`${svc.url}/p/${product}/write-lease`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const wleaseAt = async (product, now, role = 'job', session) => (await wlease(svc.keys.import, product, { kind: 'write', role, now, ...(session ? { session } : {}) })).json();
const pool = async (product, at) => (await fetch(`${svc.url}/p/${product}/write-pool${at !== undefined ? `?at=${at}` : ''}`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
const reserve = (key, product, body) => fetch(`${svc.url}/p/${product}/write-pool/reserve`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('write lease: keys as the other writes; a writer granted; only an import key gives the time; only kind write; no event', async () => {
  assert.equal((await fetch(`${svc.url}/p/wl-auth/write-lease`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await wlease(svc.keys.reader, 'wl-auth', { kind: 'write' })).status, 403);
  const ok = await wlease(svc.keys.writer, 'wl-auth', { kind: 'write', role: 'coordinator', session: 'S1' });
  assert.equal(ok.status, 200);
  const a = await ok.json();
  assert.deepEqual([a.go, a.hour, a.minute], [true, { granted: 1, cap: 447 }, { granted: 1, cap: 71 }]);
  assert.equal((await wlease(svc.keys.writer, 'wl-auth', { role: 'job' })).status, 200, 'kind defaults to write');
  assert.equal((await wlease(svc.keys.writer, 'wl-auth', { kind: 'write', now: T })).status, 403);
  assert.equal((await wlease(svc.keys.writer, 'wl-auth', { kind: 'push' })).status, 400);
  assert.equal((await wlease(svc.keys.import, 'wl-auth', { kind: 'write', now: 'soon' })).status, 400);
  assert.equal((await w('wl-auth').stats()).seq, 0);
});

test('write lease: 71 in a minute, then refused until the oldest ages out; 447 in the hour, then refused until the hour slides', async () => {
  const p = 'wl-cap';
  for (let i = 0; i < 71; i++) assert.equal((await wleaseAt(p, T + i)).go, true, `minute ${i}`);
  const no = await wleaseAt(p, T + 100);
  assert.deepEqual([no.go, no.retryAt, no.waitMs, no.minute], [false, T + 60000, 59900, { granted: 71, cap: 71 }]);
  assert.equal((await wleaseAt(p, T + 59999)).go, false);
  assert.equal((await wleaseAt(p, T + 60000)).go, true, 'the oldest grant aged out');
  // fill the hour in blocks of 71, each over a minute after the last
  let n = 72;
  for (let m = 0; n < 447; m++) for (let i = 0; i < 71 && n < 447; i++, n++) assert.equal((await wleaseAt(p, T + 200000 + m * 61000 + i)).go, true, `hour ${n}`);
  const full = await wleaseAt(p, T + 20 * 60000);
  assert.deepEqual([full.go, full.hour], [false, { granted: 447, cap: 447 }]);
  assert.equal(full.retryAt, T + 3600000, 'room again when the oldest grant of the hour ages out');
  // an hour after the first grants the window has room again
  assert.equal((await wleaseAt(p, T + 3600000 + 71)).go, true);
});

test('write lease: concurrent asks from many machines get exactly 71 grants in the minute; each product its own count', async () => {
  const res = await Promise.all(Array.from({ length: 120 }, (_, i) => wlease(svc.keys.writer, 'wl-conc', { kind: 'write', role: i % 2 ? 'job' : 'arch', session: `S${i % 5}` }).then((r) => r.json())));
  assert.equal(res.filter((a) => a.go).length, 71);
  for (const a of res.filter((x) => !x.go)) assert.ok(a.waitMs > 0 && a.waitMs <= 60000 && Number.isFinite(a.retryAt));
  assert.equal((await wlease(svc.keys.writer, 'wl-conc2', { kind: 'write' }).then((r) => r.json())).go, true);
  const v = await pool('wl-conc');
  assert.deepEqual([v.minute.used, v.minute.left, v.hour.used, v.hour.left], [71, 0, 71, 376]);
  assert.equal(Object.values(v.by_role).reduce((a, b) => a + b, 0), 71);
  assert.equal(Object.values(v.by_session).reduce((a, b) => a + b, 0), 71);
});

test('write pool: the view gives each window\'s cap, used and left, and the hour by role and by session; a read key reads it', async () => {
  const p = 'wl-pool';
  const v0 = await pool(p, T);
  assert.deepEqual([v0.hour, v0.minute, v0.reserve.count, v0.by_role, v0.by_session], [{ cap: 447, used: 0, left: 447, left_to_others: 447 }, { cap: 71, used: 0, left: 71 }, 0, {}, {}]);
  await wleaseAt(p, T - 30 * 60000, 'arch', 'A1');
  await wleaseAt(p, T - 30 * 60000, 'arch', 'A1');
  await wleaseAt(p, T - 10000, 'job', 'J7');
  await wleaseAt(p, T - 5000, 'coordinator');
  const v = await pool(p, T);
  assert.deepEqual([v.hour.used, v.hour.left, v.minute.used, v.minute.left], [4, 443, 2, 69]);
  assert.deepEqual(v.by_role, { arch: 2, job: 1, coordinator: 1 });
  assert.deepEqual(v.by_session, { A1: 2, J7: 1, '(none)': 1 });
  assert.deepEqual(v.limits, { hour: { cap: 447, windowMs: 3600000 }, minute: { cap: 71, windowMs: 60000 } });
  // an hour on, the grants have aged out of the view
  assert.equal((await pool(p, T + 3600000)).hour.used, 0);
});

test('write pool reserve: ARCH holds back writes of the hour; the others are refused first as the pool nears its limit; ARCH writes on', async () => {
  const p = 'wl-res';
  // only a writer key, only for arch, set by arch, a whole number up to half the hour
  assert.equal((await reserve(svc.keys.reader, p, { for: 'arch', count: 5, role: 'arch' })).status, 403);
  assert.equal((await reserve(svc.keys.writer, p, { for: 'job', count: 5, role: 'arch' })).status, 400);
  assert.equal((await reserve(svc.keys.writer, p, { for: 'arch', count: 5, role: 'coordinator' })).status, 403);
  for (const count of [-1, 2.5, '5', 224]) assert.equal((await reserve(svc.keys.writer, p, { for: 'arch', count, role: 'arch' })).status, 400, String(count));
  const set = await reserve(svc.keys.writer, p, { for: 'arch', count: 20, role: 'arch', session: 'A1' });
  assert.equal(set.status, 200);
  assert.deepEqual([(await set.json()).reserve.count, (await pool(p)).reserve.count], [20, 20]);
  // 427 grants by jobs, spread a minute apart in blocks under the minute's cap
  let n = 0;
  for (let m = 0; n < 427; m++) for (let i = 0; i < 70 && n < 427; i++, n++) assert.equal((await wleaseAt(p, T + m * 61000 + i, 'job')).go, true, `job ${n}`);
  const at = T + 10 * 61000;
  const no = await wleaseAt(p, at, 'coordinator');
  assert.deepEqual([no.go, no.hour, no.reserve], [false, { granted: 427, cap: 427 }, { for: 'arch', count: 20 }]);
  assert.equal(no.retryAt, T + 3600000, 'room for the others when the oldest grant ages out');
  const v = await pool(p, at);
  assert.deepEqual([v.hour.used, v.hour.left, v.hour.left_to_others], [427, 20, 0]);
  // ARCH writes into its reserve, up to the full 447
  for (let i = 0; i < 20; i++) assert.equal((await wleaseAt(p, at + i, 'arch')).go, true, `arch ${i}`);
  assert.equal((await wleaseAt(p, at + 30, 'arch')).go, false);
  // lifted (0), the others' hour is the full cap again
  await reserve(svc.keys.writer, p, { for: 'arch', count: 0, role: 'arch' });
  assert.deepEqual([(await pool(p, at + 30)).hour.used, (await pool(p, at + 30)).hour.left_to_others], [447, 0]);
  assert.equal((await wleaseAt(p, at + 40, 'job')).hour.cap, 447);
});

test('write lease: the grants and the reserve survive a restart of the object', async () => {
  const dir = mkdtempSync(fileURLToPath(new URL('../.wlease-', import.meta.url)));
  const persist = join(dir, 'do');
  try {
    const one = await startService({ persist });
    const ask = (s) => fetch(`${s.url}/p/wl-restart/write-lease`, { method: 'POST', headers: { authorization: `Bearer ${s.keys.writer}` }, body: JSON.stringify({ kind: 'write', role: 'job' }) }).then((r) => r.json());
    for (let i = 0; i < 71; i++) assert.equal((await ask(one)).go, true);
    await fetch(`${one.url}/p/wl-restart/write-pool/reserve`, { method: 'POST', headers: { authorization: `Bearer ${one.keys.writer}` }, body: JSON.stringify({ for: 'arch', count: 7, role: 'arch' }) });
    await one.stop();
    const two = await startService({ persist });
    assert.equal((await ask(two)).go, false);
    const v = await fetch(`${two.url}/p/wl-restart/write-pool`, { headers: { authorization: `Bearer ${two.keys.reader}` } }).then((r) => r.json());
    assert.deepEqual([v.minute.used, v.reserve.count], [71, 7]);
    await two.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('write lease: the tool\'s synchronous client asks through its child, as a write in p4 does', async () => {
  const { serviceWriteLease, serviceWritePool, syncCall } = await import('../../tool/lib/stateservice.mjs');
  const cfg = { state: { url: svc.url, product: 'wl-sync' } };
  const call = (c, path, o) => syncCall(c, path, { ...o, key: svc.keys.writer });
  for (let i = 0; i < 3; i++) assert.equal(serviceWriteLease(cfg, 'arch', { call, session: 'A1' }).go, true);
  const v = serviceWritePool(cfg, { call });
  assert.deepEqual([v.hour.used, v.by_role, v.by_session], [3, { arch: 3 }, { A1: 3 }]);
});

test('v18 through the object: the fold reads a block\'s own time from its key, live and on a refold (the key reaches apply)', async () => {
  // A block written at 02:51 reaches the object later; its time is the one its key names, not the object's stamp. Before
  // this, the object passed no key into the fold, so the stamp stood (civicsmith capture, 7 Dec: 04:06 for a 02:51 block).
  const product = 'blocktime';
  const c = w(product);
  await c.append('module.declared', { modules: [{ name: 'a', order: 1, uses: [], converted: false }, { name: 'b', order: 2, uses: ['a'], converted: false }] }, { key: 'import:modules:blocktime' });
  await c.append('job.opened', { pr: 2, module: 'b' }, { key: 'import:job.opened:2' });
  await c.append('job.blocked', { pr: 2, by: 'a', why: 'needs a' }, { key: 'import:job.blocked:2:2026-12-07T02:51:04Z' });
  const state = async () => (await fetch(`${svc.url}/p/${product}/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
  assert.equal((await state()).jobs['2'].blocked.at, '2026-12-07T02:51:04Z');
});

test('a change too large to form is not formed: it stays pending, its base stays, said by its rows\' count (civicsmith store-assembly, 10 Dec)', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { usesPlan } = await import('../src/usestable.mjs');
  const db = new DatabaseSync(':memory:');
  const q = (text, ...p) => db.prepare(text).all(...p);
  q('CREATE TABLE uses_heads (module TEXT, sid TEXT, head TEXT)');
  q('CREATE TABLE uses_rows (id INTEGER PRIMARY KEY, module TEXT, sid TEXT, slice INTEGER, kind TEXT, data TEXT)');
  q('CREATE TABLE uses_gone (module TEXT, sid TEXT, slice INTEGER, rid TEXT)');
  q('INSERT INTO uses_heads VALUES (?, ?, ?)', 'big', 'new', JSON.stringify({}));
  for (const sid of ['base', 'new']) for (let i = 0; i < 10; i++) q('INSERT INTO uses_rows (module, sid, slice, kind, data) VALUES (?, ?, 0, ?, ?)', 'big', sid, 'use', JSON.stringify({ i, pad: 'x'.repeat(100) }));
  const plan = usesPlan(q, 'big', 'new', 'base', 19);
  assert.equal(plan.ok, false);
  assert.equal(plan.tooLarge, true);
  assert.match(plan.error, /too large to form \(20 rows; at most 19\)/);
  // under the bound it is planned as before (here it fails on its made-up header, not on its size)
  assert.notEqual(usesPlan(q, 'big', 'new', 'base').tooLarge, true);
});

// A record write that names the version it was made from (10 Dec: a hand write from a copy read before a notify's write
// replaced the whole waiting-work record, and 54 notice entries were gone).
test('records: a write naming the version it was read at is taken where the record has not moved, refused (409) with the present version where it has; a write naming none is as before', async () => {
  const c = w('cas');
  const a = await c.writeRecord('waiting-work', { work: [1] }); // no base: as before
  let v = await c.readRecordVersions();
  assert.deepEqual(v['waiting-work'], { data: { work: [1] }, seq: a.seq, at: a.at });
  const b = await c.writeRecord('waiting-work', { work: [1, 2] }, '', { base: a.seq, actor: 'session_A' });
  assert.equal(b.duplicate, false);
  const events = (await c.stats()).seq;
  // a second writer that read at a.seq: refused, nothing written, the answer names where the record is
  await assert.rejects(c.writeRecord('waiting-work', { work: [1, 3] }, '', { base: a.seq }), (e) => {
    assert.equal(e.status, 409);
    assert.deepEqual({ ...e.body, error: null }, { error: null, conflict: true, record: 'waiting-work', base: a.seq, seq: b.seq, at: b.at });
    assert.match(e.body.error, /the waiting-work record changed since it was read \(seq \d+\): it is at seq \d+, written at [^;]*; nothing is written/);
    return true;
  });
  assert.equal((await c.stats()).seq, events, 'the refused write is no event');
  v = await c.readRecordVersions();
  assert.deepEqual(v['waiting-work'].data, { work: [1, 2] });
  // read again, write again: taken
  const d = await c.writeRecord('waiting-work', { work: [1, 2, 3] }, '', { base: v['waiting-work'].seq });
  assert.equal(d.duplicate, false);
  // the same write sent again under its key (a lost answer) is still that write, though the record is past its base
  const key = 'cas:record.put:again-1';
  const e1 = await c.writeRecord('lanes', { lanes: [] }, '', { base: 0, key });
  const e2 = await c.writeRecord('lanes', { lanes: [] }, '', { base: 0, key });
  assert.deepEqual([e1.duplicate, e2.duplicate, e2.seq], [false, true, e1.seq]);
  // base 0 is "never written": refused once the record is there; a base that is no seq is a bad request
  await assert.rejects(c.writeRecord('lanes', { lanes: [1] }, '', { base: 0 }), (e) => e.status === 409 && e.body.seq === e1.seq);
  await assert.rejects(c.writeRecord('lanes', { lanes: [1] }, '', { base: 'x' }), (e) => e.status === 400);
  // unconditional, as it always was: the last write stands; the plain read is the same shape as before
  await c.writeRecord('waiting-work', { work: [] });
  assert.deepEqual((await c.readRecords()).records['waiting-work'].data, { work: [] });
  assert.deepEqual(Object.keys((await c.readRecords()).records).sort(), ['lanes', 'waiting-work']);
});

test('records: an object written by the Worker before conditional writes keeps its state under this one, its records\' versions read, and a write with a base taken', async (t) => {
  const repo = fileURLToPath(new URL('../..', import.meta.url));
  const dir = mkdtempSync(fileURLToPath(new URL('../.mig-cas-', import.meta.url)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const BASE = 'db55200';
  try { execFileSync('sh', ['-c', `git -C "${repo}" archive ${BASE} service/src | tar -x -C "${dir}"`], { stdio: 'pipe' }); } catch { t.skip(`the checkout does not hold ${BASE}`); return; }
  const persist = join(dir, 'do');
  const state = async (s) => (await fetch(`${s.url}/p/old/state`, { headers: { authorization: `Bearer ${s.keys.reader}` } })).json();
  const one = await startService({ persist, scriptDir: join(dir, 'service/src') });
  const c1 = connect({ url: one.url, key: one.keys.writer, product: 'old' });
  await c1.append('module.declared', { modules: [{ name: 'a', order: 1, converted: true }] });
  await c1.writeRecord('round', { tranche: 't', round: 1, since: '2026-12-01T00:00:00.000Z', modules: [{ module: 'a', state: 'has work' }] });
  await c1.writeRecord('waiting-work', { work: [{ module: 'a', kind: 'job-flaw', from: 'b', words: 'x' }] });
  await c1.writeRecord('stop', { stopped: true, words: 'Instruction: stop.' });
  await c1.append('job.opened', { pr: 1, module: 'a' });
  const s1 = await state(one);
  await one.stop();
  const two = await startService({ persist });
  const c2 = connect({ url: two.url, key: two.keys.writer, product: 'old' });
  const { LEFT_KEYS } = await import('../src/staterows.mjs');
  assert.deepEqual(await state(two), Object.fromEntries(Object.entries(s1).filter(([k]) => !LEFT_KEYS.has(k))), 'the state as the old Worker left it, but what nothing reads');
  assert.equal((await c2.stats()).loaded.state, 'rows', 'no refold');
  // the old records carry their versions, so a write made from them is checked
  const v = await c2.readRecordVersions();
  assert.equal(v.stop.seq, s1.records.stop.seq);
  await assert.rejects(c2.writeRecord('stop', { stopped: false }, '', { base: v.stop.seq - 1 }), (e) => e.status === 409);
  const put = await c2.writeRecord('stop', { stopped: false }, '', { base: v.stop.seq, key: 'old:record.put:lift-1' });
  assert.equal(put.duplicate, false);
  await two.stop();
});
