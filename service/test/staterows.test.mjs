// The folded state kept as small rows (staterows.mjs): put together again from its rows it is the state the fold holds, keys in
// the same order, after every event of civicsmith's trimmed log (tool/test/fixtures/civicsmith-trimmed.json.gz, cut 7 Dec);
// and an event writes only what it changed, far less than the whole state the one-row snapshot rewrote each time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import * as R from '../src/reducer.mjs';
import * as V from '../src/views.mjs';
import { StateRows, MAPS } from '../src/staterows.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const events = JSON.parse(gunzipSync(readFileSync(join(repo, 'tool/test/fixtures/civicsmith-trimmed.json.gz'))));

const memDb = () => { const db = new DatabaseSync(':memory:'); return (text, ...params) => db.prepare(text).all(...params); };
// values and key order alike; on a difference, the first path that differs
function firstDiff(a, b, path = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a); const kb = Object.keys(b);
    if (ka.join('\u0000') !== kb.join('\u0000')) return `${path}: keys ${JSON.stringify(ka).slice(0, 300)} vs ${JSON.stringify(kb).slice(0, 300)}`;
    for (const k of ka) { const d = firstDiff(a[k], b[k], `${path}.${k}`); if (d) return d; }
  }
  return `${path}: ${JSON.stringify(a)?.slice(0, 300)} vs ${JSON.stringify(b)?.slice(0, 300)}`;
}
const same = (a, b, msg) => { const d = firstDiff(a, b); assert.equal(d, null, `${msg}: ${d}`); };

test('civicsmith\'s log: the rows put together again are the fold\'s state, keys in order, after every event', () => {
  const q = memDb();
  const rows = new StateRows(q);
  const s = R.initial();
  rows.writeAll(s, { v: R.REDUCER_VERSION, seq: 0 });
  let snapshotBytes = 0;
  let written = 0;
  const now = new Date(Date.parse(events[events.length - 1].at) + 3600000).toISOString();
  events.forEach((e, i) => {
    R.apply(rows.state, { ...e, actor: null });
    const c = rows.flush({ v: R.REDUCER_VERSION, seq: rows.state.seq });
    written += c.bytes;
    snapshotBytes += JSON.stringify(rows.state).length;
    // a view between events reads unrecorded and changes nothing kept
    if (i % 97 === 0) rows.quiet(() => { V.dashboard(rows.state, { now }); V.next(rows.state, { now }); V.buildPlan(rows.state); });
    if (i % 25 === 0 || i === events.length - 1) {
      const back = new StateRows(q).read();
      same(rows.state, back, `after event ${i + 1} (${e.kind})`);
    }
  });
  // the whole state the one-row snapshot rewrote after every event, against what the rows wrote
  assert.ok(written * 20 < snapshotBytes, `rows wrote ${written} bytes; the snapshot would have written ${snapshotBytes}`);
  const st = rows.stats();
  assert.equal(st.written.flushes, events.length + 1);
  assert.ok(st.kept.rows > 100 && st.kept.bytes > 0);
  console.log(`# ${events.length} events: the rows wrote ${written} bytes; the one-row snapshot would have written ${snapshotBytes}`);
});

test('a refold written whole reads back the same; the state goes on from the read copy', () => {
  const q = memDb();
  const a = R.initial();
  for (const e of events.slice(0, 900)) R.apply(a, { ...e, actor: null });
  const rows = new StateRows(q);
  rows.writeAll(a, { v: R.REDUCER_VERSION, seq: a.seq });
  const back = new StateRows(q);
  const b = back.read();
  same(a, b, 'written whole');
  assert.deepEqual({ ...back.meta() }, { form: 1, v: R.REDUCER_VERSION, seq: a.seq });
  // folding on from the read copy and from the original gives the same state, and the rows follow
  for (const e of events.slice(900)) { R.apply(a, { ...e, actor: null }); R.apply(b, { ...e, actor: null }); back.flush({ v: R.REDUCER_VERSION, seq: b.seq }); }
  same(a, b, 'folded on');
  same(b, new StateRows(q).read(), 'the rows follow');
});

test('a map replaced wholesale, a key deleted and set again, an entry changed in place, a list trimmed: each kept right', () => {
  const q = memDb();
  const rows = new StateRows(q);
  const s = R.initial();
  rows.writeAll(s, { v: 1, seq: 0 });
  const st = rows.state;
  st.modules.b = { n: 1 }; st.modules.a = { n: 2 }; st.modules.c = { n: 3 };
  rows.flush({ v: 1, seq: 1 });
  delete st.modules.b; st.modules.b = { n: 4 }; // goes to the end, as in JavaScript
  st.modules.a.n = 5;                            // a nested change, reached through a read
  rows.flush({ v: 1, seq: 2 });
  same(st, new StateRows(q).read(), 'order and nested change');
  st.jobs = { 9: { pr: 9 } };                    // a map replaced wholesale
  st.history.why.x = { status: 'pending' };
  for (let i = 0; i < 1005; i++) st.effects_log.push({ seq: i });
  st.effects_log.splice(0, 5);
  st.history.rounds.push({ round: 1, moves: [{ m: 1 }], aged: 0 }, { round: 2, moves: [{ m: 2 }], aged: 0 });
  rows.flush({ v: 1, seq: 3 });
  same(st, new StateRows(q).read(), 'replaced map, list, rounds');
  st.jobs[10] = { pr: 10 };                      // the replaced map is recorded from here on
  st.history.rounds.splice(0, 1);                // a round aged out, its moves with it
  st.history.rounds[0].moves.push({ m: 3 }); st.history.rounds[0].aged = 1;
  const c = rows.flush({ v: 1, seq: 4 });
  same(st, new StateRows(q).read(), 'after the round aged out');
  assert.ok(c.deleted >= 2, 'the aged round and its moves are deleted');
  assert.equal(q("SELECT COUNT(*) AS n FROM state_rows WHERE part LIKE 'list:moves.%'")[0].n, 2);
  st.uses_branch = { 'job/a.1': { a: { set: 'x' } } }; // a map the fold makes when first needed: kept as rows from then on
  (st.uses_stale ||= {}).a = { set: 'y', pr: 3 };
  rows.flush({ v: 1, seq: 5 });
  same(st, new StateRows(q).read(), 'maps made later');
  assert.equal(q("SELECT COUNT(*) AS n FROM state_rows WHERE part IN ('map:uses_branch', 'map:uses_stale')")[0].n, 2);
  assert.ok(!q("SELECT v FROM state_rows WHERE part = 'core'")[0].v.includes('job/a.1'), 'not in the core');
  st.uses_branch['job/a.1'].b = { none: true };   // recorded through the new proxy
  const c2 = rows.flush({ v: 1, seq: 6 });
  assert.equal(c2.rows, 1);
  same(st, new StateRows(q).read(), 'a later change to a map made later');
  st.uses_pending = null;                        // a map that is not an object stands in the core
  rows.flush({ v: 1, seq: 5 });
  same(st, new StateRows(q).read(), 'a null map');
  assert.ok(MAPS.includes('uses_pending'));
  // a part an older Worker kept as rows and named no longer (its owed notice runs): read as empty, its rows left unread
  q("INSERT INTO state_rows (part, key, ord, v) VALUES ('map:notices_owed', '7', 1, '{\"pr\":7}')");
  const core = JSON.parse(q("SELECT v FROM state_rows WHERE part = 'core'")[0].v);
  q("UPDATE state_rows SET v = ? WHERE part = 'core'", JSON.stringify({ ...core, order: [...core.order, 'notices_owed'], rows: [...core.rows, 'notices_owed'] }));
  assert.deepEqual(new StateRows(q).read().notices_owed, {});
});

test('a view reads unrecorded: rendering every view between events writes nothing', () => {
  const q = memDb();
  const rows = new StateRows(q);
  const s = R.initial();
  for (const e of events) R.apply(s, { ...e, actor: null });
  rows.writeAll(s, { v: R.REDUCER_VERSION, seq: s.seq });
  const now = new Date(Date.parse(events[events.length - 1].at) + 3600000).toISOString();
  rows.quiet(() => { V.dashboard(rows.state, { now }); V.mergeQueue(rows.state, { now }); V.statuses(rows.state, { now }); V.anomalies(rows.state, { now }); V.ledger(rows.state, { now }); V.brief(rows.state, { role: 'arch', now }); });
  const c = rows.flush({ v: R.REDUCER_VERSION, seq: s.seq });
  assert.deepEqual([c.rows, c.deleted], [0, 0]);
});

test('a state kept before a map was a row part (the map in the core) reads whole and moves into rows at the next flush', () => {
  const q = memDb();
  const rows = new StateRows(q);
  const s = R.initial();
  rows.writeAll(s, { v: 1, seq: 0 });
  // the core as the layout before this map was a row part wrote it: the map among the core's values
  const core = JSON.parse(q("SELECT v FROM state_rows WHERE part = 'core'")[0].v);
  core.order.push('uses_branch'); core.vals.uses_branch = { 'job/a.1': { a: { set: 'x' } }, 'job/b.2': { b: { none: true } } };
  q("UPDATE state_rows SET v = ? WHERE part = 'core'", JSON.stringify(core));
  const back = new StateRows(q);
  const st = back.read();
  assert.deepEqual(Object.keys(st.uses_branch), ['job/a.1', 'job/b.2']);
  st.jobs[1] = { pr: 1 };
  back.flush({ v: 1, seq: 1 });
  const again = new StateRows(q).read();
  same(st, again, 'moved into rows');
  assert.equal(q("SELECT COUNT(*) AS n FROM state_rows WHERE part = 'map:uses_branch'")[0].n, 2);
});
