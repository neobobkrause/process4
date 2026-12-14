// The service on workerd (Miniflare): keys, idempotency, concurrent writers, the object's clock, records, rebuild,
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

test('an opening held in an older, wider body: the same opening sent again in today\'s body is a duplicate; another module is refused', async () => {
  // civicsmith capture, pull request 1964 (opened 4 Dec 2026, before the canonical body): `open` on its restart was refused 409.
  const c = w('wide');
  const a = await c.append('job.opened', { pr: 9, module: 'capture', kind: 'conversion', session: null, started_by: 'cse_x' }, { key: 'import:job.opened:9' });
  const b = await c.append('job.opened', { pr: 9, module: 'capture' }, { key: 'import:job.opened:9' });
  assert.equal(b.duplicate, true);
  assert.equal(a.seq, b.seq);
  await assert.rejects(c.append('job.opened', { pr: 9, module: 'orders' }, { key: 'import:job.opened:9' }), (e) => e.status === 409);
  assert.equal((await c.stats()).events, 1);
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
  // a page of the log is bounded by its bytes too (about 8 MB, one event at least: store-stalls-09dec), so a page shorter than
  // asked is not the end; reading on from its last event gives the rest
  const c3 = w('evbytes');
  const pad = 'p'.repeat(250 * 1024);
  for (let i = 0; i < 36; i++) await c3.append('session.liveness', { session: `s${i}`, live: true, pad }, { key: `evbytes-${i}` });
  // every page is cut, asked or not (a page of 5,000 events uncut passed V8's longest string); `bytes=on` is still taken
  const first = await c3.events({ limit: 100, bytes: 'on' });
  assert.ok(first.length > 0 && first.length < 36, `a page cut by its bytes (${first.length})`);
  assert.deepEqual((await c3.events({ limit: 100 })).map((e) => e.key), first.map((e) => e.key), 'a reader that does not ask is cut the same');
  const rest = await c3.events({ after: first.at(-1).seq, limit: 100, bytes: 'on' });
  assert.deepEqual([...first, ...rest].map((e) => e.key), Array.from({ length: 36 }, (_, i) => `evbytes-${i}`));
});

test('GET /events: each stored body spliced into the answer unparsed is the same event as before: its fields in order, any body', async () => {
  const c = w('evsplice');
  const bodies = [{ session: 'é€😀 "q" \\ \n', live: true, n: [1, -2.5, 1e21, null], o: { a: {} } }, {}, { more: '</script> ' }];
  for (const [i, b] of bodies.entries()) await c.append('owner.words', { text: 'x', ...b }, { key: `evsplice-${i}`, actor: i === 1 ? 'coordinator' : null });
  const raw = await (await fetch(`${svc.url}/p/evsplice/events?limit=10`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).text();
  const got = JSON.parse(raw);
  assert.deepEqual(got.map((e) => Object.keys(e)), got.map(() => ['seq', 'key', 'at', 'received', 'kind', 'actor', 'body']));
  assert.deepEqual(got.map((e) => e.body), bodies.map((b) => ({ text: 'x', ...b })));
  assert.deepEqual(got.map((e) => [e.seq, e.key, e.kind, e.actor]), bodies.map((_, i) => [i + 1, `evsplice-${i}`, 'owner.words', i === 1 ? 'coordinator' : null]));
  assert.equal(raw, JSON.stringify(got), 'the answer is the JSON the parsed page would be written as');
  assert.deepEqual(await c.events({ after: 3 }), [], 'past the end: an empty page');
});

test('POST bodies over the bound are refused (413) before they are read whole, at the front Worker and at the object; an event at the body cap still goes', async () => {
  const c = w('big');
  const post = (path, body) => fetch(`${svc.url}/p/big/${path}`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.writer}`, 'content-type': 'application/json' }, body, duplex: 'half' });
  const big = JSON.stringify({ key: 'big-key-1', kind: 'owner.words', body: { text: 'x'.repeat(2 * 1024 * 1024) } });
  // by its content-length
  const a = await post('events', big);
  assert.equal(a.status, 413);
  assert.match((await a.json()).error, /over \d+ bytes/);
  // no content-length (sent in chunks): read only until it is over
  const n = big.length / 8;
  const chunks = new ReadableStream({ start(k) { for (let i = 0; i < 8; i++) k.enqueue(new TextEncoder().encode(big.slice(i * n, (i + 1) * n))); k.close(); } });
  assert.equal((await post('events', chunks)).status, 413);
  // the retirement and the push lease are held to the same bound
  for (const path of ['uses/retire', 'push-lease']) assert.equal((await post(path, big)).status, 413, path);
  // the object itself, reached without the front Worker
  const ns = await svc.mf.getDurableObjectNamespace('P4STATE_PRODUCT');
  const d = await ns.get(ns.idFromName('big')).fetch('https://object/events', { method: 'POST', headers: { 'x-p4-role': 'writer' }, body: big });
  assert.equal(d.status, 413);
  assert.match((await d.json()).error, /over \d+ bytes/);
  assert.equal((await c.stats()).events, 0, 'nothing written');
  // a body the event check takes (256 KB of characters, each 3 bytes in UTF-8) still fits the request bound
  assert.equal((await c.append('owner.words', { text: '€'.repeat(250 * 1024) }, { key: 'big-key-2' })).duplicate, false);
  await assert.rejects(c.append('owner.words', { text: '€'.repeat(300 * 1024) }, { key: 'big-key-3' }), (e) => e.status === 413);
  assert.equal((await c.stats()).events, 1);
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

test('a notice.arrived whose item names carry very long types is kept to short names and fits (civicsmith provenance 2222, 11 Dec)', async () => {
  const c = w('bignotice');
  const items = Array.from({ length: 50 }, (_, i) => `item${i}: ${'{ a: string; '.repeat(450)}}`);
  const body = { module: 'case-disclosures', provider: 'provenance', pr: 2222, items, places: ['src/x.mjs:1'] };
  assert.ok(JSON.stringify(body).length > 262144);
  const a = await c.append('notice.arrived', body, { key: 'notice.arrived:2222:provenance:case-disclosures:aa' });
  assert.equal(a.duplicate, false);
  // the same event sent again is a duplicate, not a conflict
  assert.equal((await c.append('notice.arrived', body, { key: 'notice.arrived:2222:provenance:case-disclosures:aa' })).duplicate, true);
  const [ev] = (await c.events({ after: 0 })).filter((e) => e.kind === 'notice.arrived');
  assert.equal(ev.body.items.length, 50);
  assert.ok(ev.body.items.every((x) => x.length <= 501));
  assert.ok(ev.body.items[0].startsWith('item0: { a: string;'));
  assert.deepEqual(ev.body.places, ['src/x.mjs:1']);
  // a short notice is stored as sent
  await c.append('notice.arrived', { module: 'm', provider: 'p', pr: 3, items: ['x'], places: [] }, { key: 'notice.arrived:3:p:m:bb' });
  assert.deepEqual((await c.events({ after: 0 })).filter((e) => e.kind === 'notice.arrived')[1].body.items, ['x']);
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
  await assert.rejects(c.append('record.put', { key: 'round', data: 'x'.repeat(700 * 1024) }), (e) => e.status === 413);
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

// Decision C (v15): the uses data as a targeted reference index — a module's uses file as rows in bounded slices and a header,
// indexed by the modules each row names, a set read only once complete, rebuilt exactly from the log; and the retirement of
// PR 9's superseded whole-block projections by tombstones.
// The folded state kept as rows (staterows.mjs): an object the Worker before it wrote (the whole state in one snapshot row) moves
// into rows on its next start, once, and answers as before; from there on an event writes only the rows it changed.
const ROWS_BASE = 'db03f8ecdfadff3e93a150fa716f2ee01f9af61b';
test('state rows: an object with the one-row snapshot moves into rows on start, the same state; an event then writes a few rows', async (t) => {
  let old;
  try { old = execFileSync('git', ['show', `${ROWS_BASE}:service/src/worker.js`], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' }); } catch { old = null; }
  if (!old) { t.skip(`the checkout does not hold ${ROWS_BASE.slice(0, 10)}`); return; }
  const dir = mkdtempSync(fileURLToPath(new URL('../.rows-', import.meta.url)));
  const persist = join(dir, 'do');
  const copy = join(dir, 'src-old');
  cpSync(fileURLToPath(new URL('../src', import.meta.url)), copy, { recursive: true });
  writeFileSync(join(copy, 'worker.js'), old);
  const get = (u, key) => (path) => fetch(`${u}/p/rows${path}`, { headers: { authorization: `Bearer ${key}` } }).then((x) => x.json());
  const one = await startService({ persist, scriptDir: copy });
  const c1 = connect({ url: one.url, key: one.keys.writer, product: 'rows' });
  await c1.append('module.declared', { modules: ['a', 'b', 'c'].map((name, i) => ({ name, order: i + 1, uses: i ? ['a'] : [] })) });
  for (let i = 1; i <= 6; i++) { await c1.append('job.opened', { pr: i, module: 'abc'[i % 3] }); if (i % 2) await c1.append('job.merged', { pr: i }); }
  await c1.append('owner.words', { text: 'kept' });
  const before = await get(one.url, one.keys.reader)('/state');
  const dash = await get(one.url, one.keys.reader)('/dashboard?now=2026-12-09T00:00:00Z');
  await one.stop();
  const two = await startService({ persist });
  const r2 = get(two.url, two.keys.reader);
  const s2 = await r2('/stats');
  assert.equal(s2.loaded.how, 'snapshot');
  assert.equal(s2.loaded.state, 'moved from the one-row snapshot into rows');
  assert.deepEqual(await r2('/state'), before);
  assert.deepEqual(await r2('/dashboard?now=2026-12-09T00:00:00Z'), dash);
  const c2 = connect({ url: two.url, key: two.keys.writer, product: 'rows' });
  await c2.append('job.opened', { pr: 7, module: 'a' });
  const s3 = await r2('/stats');
  assert.ok(s3.state.last.rows > 0 && s3.state.last.rows <= 6, `one job opened wrote ${s3.state.last.rows} rows`);
  await two.stop();
  const three = await startService({ persist });
  const s4 = await get(three.url, three.keys.reader)('/stats');
  assert.equal(s4.loaded.how, 'snapshot');
  assert.equal(s4.loaded.state, undefined, 'moved once');
  assert.equal((await get(three.url, three.keys.reader)('/state')).jobs['7'].module, 'a');
  await three.stop();
  rmSync(dir, { recursive: true, force: true });
});

const C1 = 'a'.repeat(40); const C2 = 'b'.repeat(40); const B1 = '1'.repeat(40); const B2 = '2'.repeat(40);
const place = (i) => ({ file: 'src/orders/index.mjs', side: 'code', line: i + 1, in: `f${i}` });
const usesFile = (module, n = 1) => ({
  module, written: { commit: C1, tool: 't' }, providers: ['dates'],
  uses: [{ provider: 'dates', item: 'parseDay', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: Array.from({ length: n }, (_, i) => place(i)) },
    { provider: 'dates', item: 'Day', itemKind: 'type', type: 'read', route: { via: 'calendar', item: 'Slot' }, standard: true, value: 'member', member: 'n', where: [place(0)] },
    { provider: 'calendar', item: 'stub', itemKind: 'function', type: 'mock', route: 'direct', standard: true, where: [place(1)] }],
  outside: [{ rule: 'R1', file: 'src/orders/index.mjs', side: 'code', line: 3, mayRefer: ['^'], waitsOn: 'this module', tests: [] }, { rule: 'S4', file: 'src/orders/index.mjs', side: 'code', line: 4, item: 'Mine', relabels: { provider: 'money', item: 'Amount' }, mayRefer: ['money'], waitsOn: 'this module', tests: [] }],
  orderFaults: [{ provider: 'report', item: 'show', itemKind: 'function', type: 'call', file: 'src/orders/index.mjs', side: 'code', line: 9, in: 'f' }],
  copies: [{ provider: 'dates', item: 'MAX', file: 'test/orders/x.json', pointer: '/max' }], packages: [{ package: 'node', facility: 'node:fs' }], takesIn: [{ item: 'orderDay', provider: 'dates', providerItem: 'parseDay', part: 'errors' }],
});
const setEvents = async (module, commit, blob, data) => {
  const { usesRows, usesSlices } = await import('../src/usesrows.mjs');
  const { head, rows } = usesRows(data);
  const slices = usesSlices(rows);
  const set = createHash('sha256').update(JSON.stringify([module, commit, blob, head, slices])).digest('hex').slice(0, 24);
  const common = { module, commit, reader_version: 'typescript 5.6.3' };
  return { set, rows: rows.length, events: [...slices.map((r, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: slices.length, rows: r } })),
    { key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, blob, set, slices: slices.length, rows: rows.length, head } }] };
};
const send = (c, evs) => Promise.all(evs.map((e) => c.append(e.kind, e.body, { key: e.key })));

test('uses index: a module\'s rows in slices; read once complete, by provider (and items, kinds) or by module, the file put together again exactly; a re-send collapses; bounded answers page', async () => {
  const c = w('usesidx');
  const orders = await setEvents('orders', C1, B1, usesFile('orders'));
  // every part but the header: not yet the module's
  await send(c, orders.events.slice(0, -1));
  assert.deepEqual((await c.uses()).modules, {});
  assert.equal((await c.uses()).pending.orders[0].got, orders.events.length - 1);
  assert.deepEqual((await c.usesRows({ names: 'dates' })).rows, []);
  await send(c, orders.events.slice(-1));
  const idx = await c.uses();
  assert.deepEqual(idx.pending, {});
  assert.deepEqual([idx.modules.orders.commit, idx.modules.orders.blob, idx.modules.orders.set, idx.modules.orders.rows, idx.modules.orders.complete], [C1, B1, orders.set, orders.rows, true]);
  // a re-send collapses on its keys
  const again = await send(c, orders.events);
  assert.ok(again.every((r) => r.duplicate));
  // by provider: only rows naming it (as provider, middle module, mayRefer or relabelled kind's provider)
  const { rowNames } = await import('../src/usesrows.mjs');
  const dates = (await c.usesRows({ names: 'dates' })).rows;
  assert.deepEqual(dates.map((x) => x.row.k).sort(), ['copy', 'takes-in', 'use', 'use']);
  assert.ok(dates.every((x) => x.module === 'orders' && x.set === orders.set && rowNames(x.row).some((n) => n.name === 'dates')));
  assert.deepEqual((await c.usesRows({ names: 'calendar' })).rows.map((x) => x.row.k).sort(), ['mock', 'use']);
  assert.deepEqual((await c.usesRows({ names: 'money' })).rows.map((x) => x.row.v.rule), ['S4']);
  assert.deepEqual((await c.usesRows({ names: '^' })).rows, [], 'a place that names no module is found by no name');
  assert.deepEqual((await c.usesRows({ names: 'report' })).rows.map((x) => x.row.k), ['order-fault']);
  assert.deepEqual((await c.usesRows({ names: 'dates', items: 'MAX' })).rows.map((x) => x.row.k), ['copy']);
  assert.deepEqual((await c.usesRows({ names: 'dates', kinds: ['use', 'mock'] })).rows.length, 2);
  // asked narrowly (caps.narrow_rows): an item and what is under it; the rows that hand the module on; a larger page
  assert.deepEqual((await c.usesRows({ names: 'dates', under: JSON.stringify(['MAX']), kinds: ['use', 'mock', 'copy'] })).rows.map((x) => x.row.k), ['copy']);
  assert.deepEqual((await c.usesRows({ names: 'dates', under: 'nothing', kinds: ['use', 'mock', 'copy'] })).rows, []);
  assert.deepEqual((await c.usesRows({ names: 'dates', hands: 'on' })).rows, []);
  assert.equal((await c.usesRows({ names: 'dates', cap: 4194304 })).rows.length, dates.length);
  await assert.rejects(c.usesRows({ names: 'dates', under: JSON.stringify(Array.from({ length: 13 }, (_, i) => `i${i}`)) }), (e) => e.status === 400);
  // by module: the rows, and the file put together again
  const mod = await c.usesModule({ modules: 'orders,nobody' });
  assert.deepEqual(mod.missing, ['nobody']);
  assert.equal(mod.rows.length, orders.rows);
  assert.deepEqual((await c.usesModule({ modules: 'orders', whole: true })).files.orders, usesFile('orders'));
  // too many names to one question is refused, not cut
  await assert.rejects(c.usesRows({ names: Array.from({ length: 41 }, (_, i) => `m${i}`) }), (e) => e.status === 400);
  // a newer complete set replaces the module's; the old one's rows go
  const later = await setEvents('orders', C2, B2, { ...usesFile('orders'), providers: [] });
  await send(c, later.events);
  assert.equal((await c.uses()).modules.orders.commit, C2);
  assert.ok((await c.usesRows({ names: 'dates' })).rows.every((x) => x.set === later.set));
  // a malformed part is refused before anything is written
  await assert.rejects(c.append('uses.slice', { ...orders.events[0].body, slice: 5, of: 2 }, { key: 'uses.slice:bad:1' }), (e) => e.status === 400);
  await assert.rejects(c.append('uses.set', { ...orders.events.at(-1).body, blob: 'not-an-object-id' }, { key: 'uses.set:bad:1' }), (e) => e.status === 400);
});

test('uses index: no per-module size limit — a uses file over 1 MB goes as slices each well under the one-event limit, pages back, and a rebuild from the log gives the same tables', async () => {
  const c = w('usesbig');
  // with no takes-in rows: the store drops those itself, in its alarm, at a moment of its own, and a comparison across that
  // moment failed now and then (the drop, PR 769)
  const { takesIn, ...big } = usesFile('orders', 16000);
  assert.ok(JSON.stringify(big).length > 1024 * 1024);
  const s = await setEvents('orders', C1, B1, big);
  assert.ok(s.events.length > 10);
  assert.ok(s.events.every((e) => JSON.stringify(e.body).length < 128 * 1024));
  await send(c, s.events);
  const dates = await setEvents('dates', C1, B2, { module: 'dates', providers: [], uses: [], outside: [{ rule: 'R20', file: 'x', side: 'code', line: 1, mayRefer: [] }] });
  await send(c, dates.events);
  // the rows by module, a bounded page at a time
  const rows = []; let after = 0; let pages = 0;
  for (;;) { const r = await c.usesModule({ modules: 'orders', after, limit: 3 }); rows.push(...r.rows); pages += 1; if (r.next == null) break; after = r.next; }
  assert.ok(pages > 1);
  assert.equal(rows.length, s.rows);
  const { reassemble } = await import('../src/usesrows.mjs');
  assert.deepEqual(reassemble((await c.usesModule({ modules: 'orders' })).sets.orders.head, rows.map((x) => x.row)), big);
  const before = { idx: await c.uses(), rows: await c.usesRows({ names: 'dates,calendar,money,^,report' }), mod: await c.usesModule({ modules: 'orders,dates', limit: 5000 }) };
  const rb = await (await fetch(`${svc.url}/p/usesbig/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } })).json();
  assert.equal(rb.rebuilt, true);
  const after2 = { idx: await c.uses(), rows: await c.usesRows({ names: 'dates,calendar,money,^,report' }), mod: await c.usesModule({ modules: 'orders,dates', limit: 5000 }) };
  const ids = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'next' ? null : v)));
  assert.deepEqual(ids(after2), ids(before));
});

test('uses retire: superseded whole-block projections become tombstones — refused without a complete set, idempotent, a replay still a duplicate, the fold the same after a rebuild, the bytes freed', async () => {
  const c = w('usesret');
  const block = { module: 'orders', commit: C1, reader_version: 'typescript 5.6.3', blob: B1, uses: usesFile('orders', 200) };
  const key = `uses.projected:orders:${C1}:typescript 5.6.3`;
  await c.append('uses.projected', block, { key });
  await c.append('uses.projected', { module: 'report', commit: C1, reader_version: 'typescript 5.6.3', blob: null, uses: null }, { key: `uses.projected:report:${C1}:typescript 5.6.3` });
  // no complete set of rows for orders: refused, nothing retired
  await assert.rejects(c.retireUses(['orders']), (e) => e.status === 409);
  await assert.rejects(r('usesret').retireUses(['orders']), (e) => e.status === 403);
  const s = await setEvents('orders', C2, B2, usesFile('orders'));
  await send(c, s.events);
  const st0 = await (await fetch(`${svc.url}/p/usesret/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
  const bytes0 = (await c.stats({ bytes: true })).event_bytes;
  const r1 = await c.retireUses(['orders', 'nobody']);
  assert.equal(r1.retired, 1);
  assert.deepEqual(r1.refused, ['nobody']);
  assert.deepEqual(r1.modules, ['orders']);
  assert.ok(r1.bytes > 10000);
  assert.equal(bytes0 - (await c.stats({ bytes: true })).event_bytes, r1.bytes, 'the bytes freed are the log\'s');
  const ev = (await c.events({ limit: 100 })).find((e) => e.key === key);
  assert.deepEqual(ev.body, { module: 'orders', commit: C1, reader_version: 'typescript 5.6.3', blob: B1, superseded_by: C2, had_uses: true });
  // idempotent; a replay of the old event still collapses on its key (its stored hash is the old body's)
  assert.equal((await c.retireUses(['orders'])).retired, 0);
  assert.equal((await c.append('uses.projected', block, { key })).duplicate, true);
  // the fold reads the tombstone as the block: a rebuild gives the same state; the export still reads the log
  await fetch(`${svc.url}/p/usesret/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } });
  const st1 = await (await fetch(`${svc.url}/p/usesret/state`, { headers: { authorization: `Bearer ${svc.keys.reader}` } })).json();
  assert.deepEqual(st1, st0);
  assert.equal(st1.uses_projected.orders.has, true);
});

test('uses retire reads only the named modules\' projections still carrying a block, each without its block: another module\'s block is left, the answer as before', async () => {
  const c = w('usesret2');
  const block = (module, commit) => ({ module, commit, reader_version: 'typescript 5.6.3', blob: B1, uses: usesFile(module, 50) });
  await c.append('uses.projected', block('orders', C1), { key: `uses.projected:orders:${C1}` });
  await c.append('uses.projected', block('orders', C3), { key: `uses.projected:orders:${C3}` });
  await c.append('uses.projected', block('dates', C1), { key: `uses.projected:dates:${C1}` });
  await send(c, (await setEvents('orders', C2, B2, usesFile('orders'))).events);
  await send(c, (await setEvents('dates', C2, B2, usesFile('dates'))).events);
  const bytes0 = (await c.stats({ bytes: true })).event_bytes;
  const r1 = await c.retireUses(['orders']);
  assert.deepEqual([r1.retired, r1.modules, r1.refused], [2, ['orders'], []]);
  assert.equal(bytes0 - (await c.stats({ bytes: true })).event_bytes, r1.bytes, 'the bytes freed are the log\'s');
  const evs = await c.events({ limit: 100 });
  assert.deepEqual(evs.filter((e) => e.kind === 'uses.projected').map((e) => [e.body.module, e.body.commit, !!e.body.uses, e.body.superseded_by ?? null]),
    [['orders', C1, false, C2], ['orders', C3, false, C2], ['dates', C1, true, null]]);
  assert.equal((await c.retireUses(['orders'])).retired, 0, 'tombstones are not chosen again');
  // the choice itself (on SQLite's own JSON functions): named modules only, blocks still held only, no block read
  const { DatabaseSync } = await import('node:sqlite');
  const { retireCandidates, retirePlan } = await import('../src/usestable.mjs');
  const db = new DatabaseSync(':memory:');
  const q = (text, ...p) => db.prepare(text).all(...p);
  q('CREATE TABLE events (seq INTEGER PRIMARY KEY, kind TEXT, body TEXT)');
  for (const e of evs) q('INSERT INTO events (seq, kind, body) VALUES (?, ?, ?)', e.seq, e.kind, JSON.stringify(e.body));
  q('INSERT INTO events (seq, kind, body) VALUES (?, ?, ?)', 1000, 'uses.projected', JSON.stringify({ module: 'orders', commit: C4, reader_version: 'r', uses: null }));
  q('INSERT INTO events (seq, kind, body) VALUES (?, ?, ?)', 1001, 'uses.projected', JSON.stringify(block('orders', C4)));
  const got = retireCandidates(q, ['orders', 'nobody']);
  assert.deepEqual(got.map((e) => [e.seq, JSON.parse(e.body)]), [[1001, { module: 'orders', commit: C4, reader_version: 'typescript 5.6.3', blob: B1, uses: true }]]);
  assert.equal(got[0].size, JSON.stringify(block('orders', C4)).length);
  const s = { uses_index: { orders: { complete: true, commit: C2 } } };
  const full = retirePlan(s, [{ seq: 1001, body: JSON.stringify(block('orders', C4)) }], ['orders']);
  assert.deepEqual(retirePlan(s, got, ['orders']), full, 'the plan from the chosen fields is the plan from the whole body');
});

test('uses by module, whole, without `paged=on`: a set over the bound is not put together, named in deferred and paged as the paged form answers; read in pages it is the same file', async () => {
  const small = await startService({ bindings: { USES_WHOLE_BYTES: '2000' } });
  try {
    const c = connect({ url: small.url, key: small.keys.writer, product: 'whole' });
    await send(c, (await setEvents('orders', C1, B1, usesFile('orders', 100))).events);
    await send(c, (await setEvents('dates', C1, B1, usesFile('dates'))).events);
    const old = await c.usesModule({ modules: 'orders,dates', whole: true });
    const paged = await c.usesModule({ modules: 'orders,dates', whole: true, paged: 'on' });
    assert.deepEqual(old, paged, 'asked as an older tool asks, answered as the paged form');
    assert.deepEqual([Object.keys(old.files), old.deferred, old.paged], [['dates'], ['orders'], ['orders']]);
    assert.deepEqual(old.files.dates, usesFile('dates'), 'a set under the bound: whole as before');
    // the set read in pages, as the tool reads it (usesread.mjs storeUses), and put together again
    const { reassemble } = await import('../src/usesrows.mjs');
    const rows = []; let after = 0; let head = null;
    for (;;) {
      const p = await c.usesModule({ modules: 'orders', after, cap: 1500, paged: 'on' });
      head ||= p.sets.orders.head;
      rows.push(...p.rows.map((x) => x.row));
      if (p.next == null || p.next <= after) break;
      after = p.next;
    }
    assert.deepEqual(reassemble(head, rows), usesFile('orders', 100));
  } finally { await small.stop(); }
});

// The owner's three corrections (6 Dec 2026): a set sent as a change against the current one, formed and checked by the object
// and made current by its own uses.current; superseded sets retired to stubs as they go; the tables' own form, rebuilt in
// bounded steps across requests (and alarms), and left as they stand by a reducer version change.
const changeEvents = async (module, commit, blob, base, from, to) => {
  const { usesRows, usesDelta, deltaSlices, setDigest } = await import('../src/usesrows.mjs');
  const { head, rows } = usesRows(to);
  const parts = deltaSlices(usesDelta(usesRows(from).rows, rows));
  const set = createHash('sha256').update(JSON.stringify([module, commit, blob, base, parts])).digest('hex').slice(0, 24);
  const common = { module, commit, reader_version: 'typescript 5.6.3' };
  return { set, rows: rows.length, events: [...parts.map((p, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: parts.length, base, rows: p.rows, gone: p.gone } })),
    { key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, blob, set, slices: parts.length, rows: rows.length, head, base, digest: setDigest(rows) } }] };
};
// orders' uses file with `n` more references to dates, and with `at`, one more inserted there (every later entry moves on)
const manyUses = (n, at = null, item = 'added') => {
  const f = usesFile('orders');
  const gen = (i, it = `g${i}`) => ({ ...f.uses[0], item: it, where: [place(i)] });
  const uses = [...f.uses, ...Array.from({ length: n }, (_, i) => gen(i))];
  if (at != null) uses.splice(at, 0, gen(9999, item));
  return { ...f, uses };
};
// A uses file as the tool sends it since the owner's "stop storing takes-in records" (9 Dec): no takes-in. A set holding them
// is dropped of them by the object's alarm after a rebuild (usesDropStep), so a test of the rebuild alone that read its
// answers once the alarm had run would differ from the answers before it only by that drop (a full run's timing).
const plainUses = (...x) => { const { takesIn, ...rest } = manyUses(...x); return rest; };
const C3 = 'c'.repeat(40); const C4 = 'd'.repeat(40); const B3 = '3'.repeat(40); const B4 = '4'.repeat(40);
const reader = (key) => (path) => fetch(`${svc.url}${path}`, { headers: { authorization: `Bearer ${key}` } }).then((x) => x.json());
const noIds = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'next' ? null : v)));
async function untilBuilt(c, max = 500) {
  let n = 0;
  for (; n < max; n++) { const st = await c.stats(); if (!st.uses.rebuilding) return n; }
  throw new Error('the uses tables did not finish rebuilding');
}

test('uses corrections (1) and (3): a change set is formed by the object, checked and made current by its own uses.current (a writer may not send one); the file reassembles exactly; superseded sets go to stubs, a replay of them still a duplicate; a rebuild gives the same answers; a change that does not match stays pending', async () => {
  const c = w('useschg');
  const get = reader(svc.keys.reader);
  const a = await setEvents('orders', C1, B1, plainUses(800));
  await send(c, a.events);
  const d = await changeEvents('orders', C2, B2, a.set, plainUses(800), plainUses(800, 3));
  assert.deepEqual(d.events.map((e) => [e.kind, e.body.rows.length ?? e.body.rows, e.body.gone?.length]), [['uses.slice', 1, 0], ['uses.set', a.rows + 1, undefined]]);
  for (const e of d.events) await c.append(e.kind, e.body, { key: e.key });
  const idx = (await c.uses()).modules.orders;
  assert.deepEqual([idx.set, idx.commit, idx.base, idx.chain, idx.rows], [d.set, C2, a.set, [a.set], a.rows + 1]);
  assert.deepEqual((await c.usesModule({ modules: 'orders', whole: true })).files.orders, plainUses(800, 3));
  const log = async () => c.events({ limit: 5000 });
  const own = (await log()).at(-1);
  assert.deepEqual([own.kind, own.key, own.actor, own.body], ['uses.current', `uses.current:orders:${d.set}`, 'p4-state', { module: 'orders', set: d.set, base: a.set }]);
  await assert.rejects(c.append('uses.current', { module: 'orders', set: d.set }, { key: 'uses.current:x:y' }), (e) => e.status === 403);
  // the base is kept whole (the set is formed from it on a rebuild)
  assert.ok((await log()).filter((e) => e.key.startsWith(`uses.slice:orders:${a.set}:`)).every((e) => Array.isArray(e.body.rows)));
  // a whole set supersedes the chain: its sets' events become stubs (key and stored hash kept), the log shrinks
  const bytes0 = (await c.stats({ bytes: true })).event_bytes;
  const wh = await setEvents('orders', C3, B3, plainUses(10));
  await send(c, wh.events);
  assert.equal((await c.uses()).modules.orders.set, wh.set);
  const stubs = (await log()).filter((e) => e.kind !== 'uses.current' && (e.key.includes(`:${a.set}`) || e.key.includes(`:${d.set}`)));
  assert.equal(stubs.length, a.events.length + d.events.length);
  assert.ok(stubs.every((e) => e.body.retired === true && e.body.superseded_by === wh.set && !Array.isArray(e.body.rows) && !e.body.head && !e.body.gone));
  assert.ok((await c.stats({ bytes: true })).event_bytes < bytes0, 'the superseded sets\' rows are gone from the log');
  assert.ok((await send(c, [...a.events, ...d.events])).every((r) => r.duplicate), 'a replay still collapses');
  // a change that does not form what its header says: ready, but pending; the whole set stays current, its rows read
  const bad = await changeEvents('orders', C4, B4, wh.set, plainUses(10), plainUses(10, 1));
  bad.events[0].body.rows[0].v.item = 'tampered';
  await send(c, bad.events);
  const u = await c.uses();
  assert.equal(u.modules.orders.set, wh.set);
  assert.deepEqual(u.pending.orders.map((p) => [p.set, p.base, p.ready]), [[bad.set, wh.set, true]]);
  assert.deepEqual((await c.usesModule({ modules: 'orders', whole: true })).files.orders, plainUses(10));
  // a rebuild (a form change, or /admin/rebuild): the tables in bounded steps; then the same answers and the same state
  const before = { idx: await c.uses(), rows: await c.usesRows({ names: 'dates,calendar,money,^,report' }), mod: await c.usesModule({ modules: 'orders', whole: true }), state: await get('/p/useschg/state') };
  const rb = await (await fetch(`${svc.url}/p/useschg/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } })).json();
  assert.deepEqual([rb.rebuilt, rb.uses.rebuilding], [true, true]);
  await untilBuilt(c);
  const after = { idx: await c.uses(), rows: await c.usesRows({ names: 'dates,calendar,money,^,report' }), mod: await c.usesModule({ modules: 'orders', whole: true }), state: await get('/p/useschg/state') };
  assert.deepEqual(noIds(after), noIds(before));
});

// Uses data out of GitHub, part 2 (usesbranch.test.mjs has the behaviour, on the same code in memory): the object's routes
// carry it — the index's caps, a branch's change set formed by the object's own uses.current, the module question by branch,
// by pr and side and for identities, the merge and its notify, and a rebuild to the same answers.
test('uses branch sets through the object: caps, a branch change set formed by the object, the module by branch, merged, by pr and side, identities, notify.done, a rebuild', async () => {
  const { wholeSet, changeSet, usesFile: file } = await import('./usesmem.mjs');
  const c = w('usesbr');
  assert.deepEqual((await c.uses()).caps, { branch_sets: 1, copy: 1, store_only: 1, notice_reasons: 1, narrow_rows: 1, notice_answered: 2 });
  const a = wholeSet('orders', C1, B1, file('orders', 20));
  await send(c, a.events);
  const b = changeSet('orders', C2, null, a.set, file('orders', 20), file('orders', 20, 4), { branch: 'work/x' });
  for (const e of b.events) await c.append(e.kind, e.body, { key: e.key });
  const own = (await c.events({ limit: 100 })).at(-1);
  assert.deepEqual([own.kind, own.actor, own.body], ['uses.current', 'p4-state', { module: 'orders', set: b.set, base: a.set, branch: 'work/x' }]);
  const idx = await c.uses();
  assert.deepEqual([idx.modules.orders.set, idx.branch['work/x'].orders.set], [a.set, b.set]);
  assert.deepEqual((await c.usesModule({ modules: 'orders', branch: 'work/x', whole: true })).files.orders, file('orders', 20, 4));
  assert.deepEqual((await c.usesModule({ modules: 'orders', whole: true })).files.orders, file('orders', 20));
  await c.append('uses.merged', { branch: 'work/x', pr: 7, commit: C3, head: C2 }, { key: 'uses.merged:work/x:7' });
  assert.deepEqual((await c.usesModule({ modules: 'orders', pr: 7, side: 'before', whole: true })).files.orders, file('orders', 20));
  assert.deepEqual((await c.usesModule({ modules: 'orders', pr: 7, side: 'after', whole: true })).files.orders, file('orders', 20, 4));
  assert.equal((await c.usesModule({ modules: 'orders', ids: true })).ids.orders.length, b.rows);
  assert.ok((await c.usesRows({ names: 'dates' })).rows.every((r) => r.set === b.set));
  await assert.rejects(c.usesModule({ modules: 'orders', pr: 7 }), (e) => e.status === 400);
  await c.append('notify.done', { pr: 7 }, { key: 'notify.done:7' });
  assert.deepEqual((await c.uses()).past, {});
  assert.deepEqual((await c.usesModule({ modules: 'orders', pr: 7, side: 'before' })).missing, ['orders']);
  // a branch's later change that removes rows (its base the branch's own earlier set: moved, its removed rows and their names
  // deleted by that set, on workerd's SQL; process/research/store-stalls-09dec.md, "The names scan")
  const y1 = changeSet('orders', C1, null, b.set, file('orders', 20, 4), file('orders', 20, 2), { branch: 'work/y' });
  for (const e of y1.events) await c.append(e.kind, e.body, { key: e.key });
  const y2 = changeSet('orders', C2, null, y1.set, file('orders', 20, 2), file('orders', 12, 2), { branch: 'work/y' });
  for (const e of y2.events) await c.append(e.kind, e.body, { key: e.key });
  assert.equal((await c.uses()).branch['work/y'].orders.set, y2.set);
  assert.deepEqual((await c.usesModule({ modules: 'orders', branch: 'work/y', whole: true })).files.orders, file('orders', 12, 2));
  assert.deepEqual((await c.usesModule({ modules: 'orders', whole: true })).files.orders, file('orders', 20, 4));
  const before = { idx: await c.uses(), mod: await c.usesModule({ modules: 'orders', whole: true }), state: await reader(svc.keys.reader)('/p/usesbr/state') };
  await fetch(`${svc.url}/p/usesbr/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${svc.keys.import}` } });
  await untilBuilt(c);
  assert.deepEqual(noIds({ idx: await c.uses(), mod: await c.usesModule({ modules: 'orders', whole: true }), state: await reader(svc.keys.reader)('/p/usesbr/state') }), noIds(before));
});

test('uses: a large change set is formed by the alarm right after its last part, its writer answered at once; readers read the previous set meanwhile, then the new one', async () => {
  const { wholeSet, changeSet, usesFile: file } = await import('./usesmem.mjs');
  const one = await startService({ bindings: { USES_DEFER_ROWS: '10' } });
  try {
    const c = connect({ url: one.url, key: one.keys.writer, product: 'defer' });
    const a = wholeSet('orders', C1, null, file('orders', 20), { branch: 'job/orders.2' });
    for (const e of a.events) await c.append(e.kind, e.body, { key: e.key });
    const b = changeSet('orders', C2, null, a.set, file('orders', 20), file('orders', 14, 3), { branch: 'job/orders.2' });
    for (const e of b.events) await c.append(e.kind, e.body, { key: e.key });
    let idx = await c.uses();
    for (let i = 0; i < 50 && idx.branch['job/orders.2'].orders.set !== b.set; i++) { await new Promise((r) => setTimeout(r, 100)); idx = await c.uses(); }
    assert.equal(idx.branch['job/orders.2'].orders.set, b.set, 'formed by the alarm');
    assert.deepEqual(idx.pending, {});
    assert.deepEqual((await c.usesModule({ modules: 'orders', branch: 'job/orders.2', whole: true })).files.orders, file('orders', 14, 3));
  } finally { await one.stop(); }
});

test('uses: the takes-in rows a set holds are dropped by the alarm after a start, set by set, the rest of each set as it was and its names gone', async () => {
  const { wholeSet, usesFile: file } = await import('./usesmem.mjs');
  const dir = mkdtempSync(fileURLToPath(new URL('../.drop-', import.meta.url)));
  const persist = join(dir, 'do');
  const withIn = (n) => ({ ...file('orders', n), takesIn: Array.from({ length: 30 }, (_, i) => ({ item: `f${i}`, provider: 'dates', providerItem: 'parseDay', part: 'errors' })) });
  try {
    const one = await startService({ persist });
    const c1 = connect({ url: one.url, key: one.keys.writer, product: 'drop' });
    const a = wholeSet('orders', C1, B1, withIn(12));
    for (const e of a.events) await c1.append(e.kind, e.body, { key: e.key });
    const b = wholeSet('orders', C2, null, withIn(14), { branch: 'job/orders.3' });
    for (const e of b.events) await c1.append(e.kind, e.body, { key: e.key });
    assert.equal((await c1.usesModule({ modules: 'orders', whole: true })).files.orders.takesIn.length, 30);
    await one.stop();
    const two = await startService({ persist });
    try {
      const c = connect({ url: two.url, key: two.keys.writer, product: 'drop' });
      const strip = (f) => { const { takesIn, ...rest } = f; return rest; };
      let cur;
      for (let i = 0; i < 50; i++) { cur = (await c.usesModule({ modules: 'orders', whole: true })).files.orders; if (!('takesIn' in cur)) break; await new Promise((r) => setTimeout(r, 100)); }
      assert.deepEqual(cur, strip(withIn(12)), 'the current set: the same but takes-in');
      assert.deepEqual((await c.usesModule({ modules: 'orders', branch: 'job/orders.3', whole: true })).files.orders, strip(withIn(14)), 'the branch set too');
      assert.equal((await c.usesModule({ modules: 'orders', ids: true })).ids.orders.filter((r) => r[0] === 'takes-in').length, 0);
      assert.ok((await c.usesRows({ names: 'dates' })).rows.every((r) => r.row.k !== 'takes-in'), 'no name finds a takes-in row');
    } finally { await two.stop(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('uses correction (2): a reducer version change refolds the fold alone (the uses tables untouched, their row ids the same); a form change rebuilds them in bounded steps across requests, readers told to read the files meanwhile, to the same answers; alarms carry a rebuild on without requests', async () => {
  const dir = mkdtempSync(fileURLToPath(new URL('../.form-', import.meta.url)));
  const persist = join(dir, 'do');
  const src = fileURLToPath(new URL('../src', import.meta.url));
  const copy = (name, edits) => {
    const to = join(dir, name);
    cpSync(src, to, { recursive: true });
    for (const [file, re, by] of edits) { const f = join(to, file); const t = readFileSync(f, 'utf8'); assert.ok(re.test(t), `${file} ${re}`); writeFileSync(f, t.replace(re, by)); }
    return to;
  };
  const answers = async (c) => ({ idx: await c.uses(), page: await c.usesRows({ names: 'dates', limit: 1 }), rows: await c.usesRows({ names: 'dates,calendar,^' }), mod: await c.usesModule({ modules: 'orders,dates', whole: true }) });
  const at = (s) => ({ c: connect({ url: s.url, key: s.keys.writer, product: 'form' }), get: (path) => fetch(`${s.url}/p/form${path}`, { headers: { authorization: `Bearer ${s.keys.reader}` } }).then((x) => x.json()) });
  // the sets hold no takes-in, which a start drops (usesDropStep): this test is of the refold and the rebuild alone
  const noTakesIn = (...x) => { const { takesIn, ...rest } = manyUses(...x); return rest; };
  const noV = (st) => { const { v, ...rest } = st; return rest; };
  const running = [];
  const start = async (o) => { const x = await startService(o); running.push(x); return x; };
  try {
    const one = await start({ persist });
    const { c, get } = at(one);
    for (let i = 0; i < 12; i++) await c.append('owner.words', { text: `w${i}` });
    const a = await setEvents('orders', C1, B1, noTakesIn(4000));
    await send(c, a.events);
    const d = await changeEvents('orders', C2, B2, a.set, noTakesIn(4000), noTakesIn(4000, 9));
    for (const e of d.events) await c.append(e.kind, e.body, { key: e.key });
    const old = await setEvents('dates', C1, B3, { module: 'dates', providers: [], uses: [], outside: [{ rule: 'R20', file: 'x', side: 'code', line: 1, mayRefer: [] }] });
    await send(c, old.events);
    await send(c, (await setEvents('dates', C2, B4, { module: 'dates', providers: [], uses: [], outside: [{ rule: 'R21', file: 'y', side: 'code', line: 2, mayRefer: ['*'] }] })).events);
    const before = await answers(c);
    const state = await get('/state');
    assert.equal(before.idx.modules.orders.base, a.set);
    assert.equal((await c.stats()).uses.form, 1);
    await one.stop();
    // a reducer version change: refold (the fold alone); the tables stand as they were — the same rows under the same ids
    const two = await start({ persist, scriptDir: copy('src-reducer', [['reducer.mjs', /REDUCER_VERSION = (\d+)/, (_, n) => `REDUCER_VERSION = ${Number(n) + 1}`]]) });
    const t2 = at(two);
    const s2 = await t2.c.stats();
    assert.match(s2.loaded.how, /^refold \(reducer \d+ -> \d+\)$/);
    assert.equal(s2.loaded.uses, undefined, 'no rebuild of the tables');
    assert.deepEqual([s2.uses.rebuilding, s2.uses.form], [false, 1]);
    assert.deepEqual(await answers(t2.c), before, 'the same answers, row ids (the paging cursors) included');
    assert.deepEqual(noV(await t2.get('/state')), noV(state), 'the fold alone (no row read) gives the same state');
    await two.stop();
    // a form change: the tables are rebuilt from the log a bounded step at a time, one per request (no alarm here)
    const three = await start({ persist, scriptDir: copy('src-form', [
      ['reducer.mjs', /REDUCER_VERSION = (\d+)/, (_, n) => `REDUCER_VERSION = ${Number(n) + 1}`],
      ['usestable.mjs', /USES_FORM_VERSION = 1;/, 'USES_FORM_VERSION = 2;'], ['usestable.mjs', /USES_REBUILD_BUDGET = [^;]+;/, 'USES_REBUILD_BUDGET = 16 * 1024;'],
      ['worker.js', /USES_REBUILD_PAUSE = \d+;/, 'USES_REBUILD_PAUSE = 3600000;']]) });
    const t3 = at(three);
    const s3 = await t3.c.stats();
    assert.match(s3.loaded.uses, /^rebuild \(form 1 at \d+ -> form 2 at \d+\)$/);
    assert.equal(s3.loaded.how, 'snapshot', 'the fold is not refolded for a form change');
    let steps = 0;
    for (;;) {
      const idx = await t3.c.uses();
      if (!idx.rebuilding) break;
      steps += 1;
      assert.deepEqual(idx.modules, {}, 'while rebuilding the index holds nothing: its readers read the files');
      assert.ok('migrated' in idx && idx.migrated === null, 'and says whether the uses data is held there alone (store mode), from the fold');
      // (this request takes a step too, which may be the last)
      const r = await t3.c.usesRows({ names: 'dates' }).catch((e) => e);
      if (r instanceof Error) assert.ok(r.status === 503 && /rebuilding/.test(r.message), r.message);
      else assert.equal((await t3.c.stats()).uses.rebuilding, false);
    }
    assert.ok(steps >= 3, `${steps} requests saw it rebuilding`);
    const s3b = await t3.c.stats();
    assert.deepEqual([s3b.uses.form, s3b.uses.rebuilding], [2, false]);
    assert.ok(s3b.uses.steps > 8, `${s3b.uses.steps} steps`);
    assert.deepEqual(noIds(await answers(t3.c)), noIds(before));
    await three.stop();
    // alarms carry a rebuild on with no request at all
    const four = await start({ persist, scriptDir: copy('src-alarm', [
      ['reducer.mjs', /REDUCER_VERSION = (\d+)/, (_, n) => `REDUCER_VERSION = ${Number(n) + 1}`],
      ['usestable.mjs', /USES_FORM_VERSION = 1;/, 'USES_FORM_VERSION = 3;'], ['usestable.mjs', /USES_REBUILD_BUDGET = [^;]+;/, 'USES_REBUILD_BUDGET = 64 * 1024;'],
      ['worker.js', /USES_REBUILD_PAUSE = \d+;/, 'USES_REBUILD_PAUSE = 10;']]) });
    const t4 = at(four);
    await t4.c.events({ limit: 1 }); // wakes the object (it starts the rebuild and its alarm), one step
    await new Promise((r) => { setTimeout(r, 3000); });
    const s4 = await t4.c.stats();
    assert.deepEqual([s4.uses.form, s4.uses.rebuilding], [3, false]);
    assert.ok(s4.uses.steps > 3, `${s4.uses.steps} steps`);
    assert.deepEqual(noIds(await answers(t4.c)), noIds(before));
    await four.stop();
  } finally {
    for (const x of running) await x.stop().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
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
  assert.equal((await w('wl-auth').stats()).events, 0);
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
  assert.deepEqual(v['waiting-work'], { data: { work: [1] }, seq: a.seq, at: a.at, by: null });
  const b = await c.writeRecord('waiting-work', { work: [1, 2] }, '', { base: a.seq, actor: 'session_A' });
  assert.equal(b.duplicate, false);
  const events = (await c.stats()).events;
  // a second writer that read at a.seq: refused, nothing written, the answer names where the record is
  await assert.rejects(c.writeRecord('waiting-work', { work: [1, 3] }, '', { base: a.seq }), (e) => {
    assert.equal(e.status, 409);
    assert.deepEqual({ ...e.body, error: null }, { error: null, conflict: true, record: 'waiting-work', base: a.seq, seq: b.seq, at: b.at, by: 'session_A' });
    assert.match(e.body.error, /the waiting-work record changed since it was read \(seq \d+\): it is at seq \d+, written at .* by session_A; nothing is written/);
    return true;
  });
  assert.equal((await c.stats()).events, events, 'the refused write is no event');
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

test('records: a log written by the Worker before conditional writes folds to the same state under this one, and a write with a base is the same event as one without', async (t) => {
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
  const l1 = await c1.events();
  await one.stop();
  const two = await startService({ persist });
  const c2 = connect({ url: two.url, key: two.keys.writer, product: 'old' });
  assert.deepEqual(await state(two), s1, 'the state as the old Worker left it');
  assert.equal((await c2.stats()).loaded.how, 'snapshot', 'no refold: the reducer version is the same');
  const rb = await (await fetch(`${two.url}/p/old/admin/rebuild`, { method: 'POST', headers: { authorization: `Bearer ${two.keys.import}` } })).json();
  assert.equal(rb.rebuilt, true);
  assert.deepEqual(await state(two), s1, 'folded afresh from the old log: the same state');
  assert.deepEqual(await c2.events(), l1);
  // the old records carry their versions, so a write made from them is checked
  const v = await c2.readRecordVersions();
  assert.equal(v.stop.seq, l1.find((e) => e.kind === 'record.put' && e.body.key === 'stop').seq);
  const put = await c2.writeRecord('stop', { stopped: false }, '', { base: v.stop.seq, key: 'old:record.put:lift-1' });
  const ev = (await c2.events({ after: put.seq - 1 }))[0];
  assert.deepEqual(ev.body, { key: 'stop', data: { stopped: false }, words: '' }, 'the base is no part of the event');
  await two.stop();
});
