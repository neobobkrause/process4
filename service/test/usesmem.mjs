// An object in memory for the uses tests: an events table and the uses tables over node:sqlite, each event taken as the
// worker takes it (worker.js take/own: the fold, the tables, then a uses event's follow-up), with given reducer and table code,
// so the same events can be run through this checkout's code and through an older one's (usescompat.test.mjs). Also the
// set-building helpers the tests share: a module's uses file as a whole set, or as a change against another, optionally on a
// branch, each part under its natural key.
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import * as R0 from '../src/reducer.mjs';
import * as T0 from '../src/usestable.mjs';
import { deltaSlices, digest, rowId, setDigest, usesDelta, usesRows, usesSlices } from '../src/usesrows.mjs';

const sha = (x) => createHash('sha256').update(x).digest('hex');
const timeOf = (seq) => new Date(Date.UTC(2026, 11, 7) + seq * 1000).toISOString();

/**
 * A store over the reducer `R` and table code `T` (this checkout's by default). Where `R` has no usesTouched (code before the
 * branch kinds) an event is taken as that code's worker took it: a uses event's own module alone.
 */
export function memStore({ R = R0, T = T0 } = {}) {
  const db = new DatabaseSync(':memory:');
  const q = (text, ...params) => db.prepare(text).all(...params);
  q('CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, at TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT, body TEXT NOT NULL, hash TEXT NOT NULL)');
  T.usesTableReset(q);
  T.usesMetaSet(q, { form: T.USES_FORM_VERSION, seq: 0, rebuilding: false });
  const st = { s: R.initial() };
  const touchedOf = (s, ev) => (R.usesTouched ? R.usesTouched(s, ev) : T.USES_KINDS.has(ev.kind) ? [ev.body.module] : []);
  function take(ev, plan = null) {
    const touched = touchedOf(st.s, ev);
    const before = Object.fromEntries(touched.map((m) => [m, R.keptUsesSets(st.s, m)]));
    R.apply(st.s, ev);
    if (R.usesTouched) T.usesTableApply(q, st.s, ev, plan, touched); else T.usesTableApply(q, st.s, ev, plan);
    T.usesMetaAt(q, ev.seq);
    if (ev.kind !== 'uses.current') for (const m of touched) T.usesFollow(q, st.s, m, before[m], { rebuilding: false, append: own });
  }
  function own(e, plan) {
    if (q('SELECT 1 AS x FROM events WHERE key = ?', e.key).length) return;
    const seq = q('INSERT INTO events (key, at, kind, actor, body, hash) VALUES (?, ?, ?, ?, ?, ?) RETURNING seq', e.key, 'x', e.kind, e.actor, JSON.stringify(e.body), e.hash)[0].seq;
    q('UPDATE events SET at = ? WHERE seq = ?', timeOf(seq), seq);
    take({ seq, key: e.key, at: timeOf(seq), kind: e.kind, actor: e.actor, body: e.body }, plan);
  }
  /** One event, as POST /events takes it: validated, a key sent again collapses (or, with another body, is refused). */
  function send(kind, body, key = `k:${kind}:${sha(JSON.stringify(body)).slice(0, 16)}`) {
    R.validate(kind, body);
    if (kind === 'uses.current') throw Object.assign(new Error('uses.current is written by the object itself'), { status: 403 });
    const text = JSON.stringify(body);
    const hash = sha(JSON.stringify([kind, text, null]));
    const had = q('SELECT seq, hash FROM events WHERE key = ?', key)[0];
    if (had) { if (had.hash !== hash) throw Object.assign(new Error(`key ${key} was used for a different event`), { status: 409 }); return { seq: had.seq, duplicate: true }; }
    const seq = q('INSERT INTO events (key, at, kind, actor, body, hash) VALUES (?, ?, ?, NULL, ?, ?) RETURNING seq', key, 'x', kind, text, hash)[0].seq;
    q('UPDATE events SET at = ? WHERE seq = ?', timeOf(seq), seq);
    take({ seq, key, at: timeOf(seq), kind, actor: null, body });
    return { seq, duplicate: false };
  }
  const sendAll = (evs) => evs.map((e) => send(e.kind, e.body, e.key));
  const events = () => q('SELECT seq, key, at, kind, actor, body FROM events ORDER BY seq').map((r) => ({ ...r, body: JSON.parse(r.body) }));
  /** Every uses table as it stands, row ids included. */
  const tables = () => ({
    rows: q('SELECT id, module, sid, slice, kind, data FROM uses_rows ORDER BY id'),
    names: q('SELECT row, module, sid, name, item FROM uses_names ORDER BY row, name, item'),
    heads: q('SELECT module, sid, head FROM uses_heads ORDER BY module, sid'),
    current: q('SELECT module, sid FROM uses_current ORDER BY module'),
    gone: q('SELECT module, sid, slice, rid FROM uses_gone ORDER BY module, sid, slice, rid'),
  });
  /** The tables without row ids: each set's rows (JSON and slice) with the names each row is found by, sorted. */
  const content = () => {
    const names = new Map();
    for (const n of q('SELECT row, name, item FROM uses_names')) { if (!names.has(n.row)) names.set(n.row, []); names.get(n.row).push(`${n.name}|${n.item ?? ''}`); }
    const rows = q('SELECT id, module, sid, slice, data FROM uses_rows').map((r) => `${r.module} ${r.sid} ${r.slice} ${r.data} ${(names.get(r.id) || []).sort().join(',')}`).sort();
    const t = tables();
    return { rows, heads: t.heads, current: t.current, gone: t.gone };
  };
  /** The fold of the log as it is stored (stubs included), the uses rows, heads and removed identities left out (worker.js FOLD_BODY). */
  const refold = () => {
    const s = R.initial();
    for (const e of events()) {
      const b = { ...e.body };
      if (e.kind === 'uses.slice') { delete b.rows; delete b.gone; }
      if (e.kind === 'uses.set') delete b.head;
      R.apply(s, { ...e, body: b });
    }
    return s;
  };
  /** The tables rebuilt from the log in bounded steps (usesRebuildStart/usesRebuildStep); answers the steps taken. */
  const rebuild = (budget = 2048) => {
    T.usesRebuildStart(q, q('SELECT COALESCE(MAX(seq), 0) AS m FROM events')[0].m);
    let n = 0;
    for (; n < 10000; n++) if (T.usesRebuildStep(q, budget).done) return n + 1;
    throw new Error('the rebuild did not end');
  };
  return { q, st, send, sendAll, events, tables, content, refold, rebuild, R, T };
}

// ---- a module's uses file, and its sets ----

export const C = (c) => c.repeat(40); // a commit or blob id of one repeated hex digit
const place = (i) => ({ file: 'src/orders/index.mjs', side: 'code', line: i + 1, in: `f${i}` });
/** orders' uses file (as service.test.mjs has it), with `n` more references to dates, and with `at`, one more inserted there. */
export function usesFile(module = 'orders', n = 0, at = null, item = 'added') {
  const gen = (i, it = `g${i}`) => ({ provider: 'dates', item: it, itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [place(i)] });
  const uses = [{ provider: 'dates', item: 'parseDay', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [place(0)] },
    { provider: 'dates', item: 'Day', itemKind: 'type', type: 'read', route: { via: 'calendar', item: 'Slot' }, standard: true, value: 'member', member: 'n', where: [place(0)] },
    { provider: 'calendar', item: 'stub', itemKind: 'function', type: 'mock', route: 'direct', standard: true, where: [place(1)] },
    ...Array.from({ length: n }, (_, i) => gen(i))];
  if (at != null) uses.splice(at, 0, gen(9999, item));
  return {
    module, written: { commit: C('a'), tool: 't' }, providers: ['dates'], uses,
    outside: [{ rule: 'R1', file: 'src/orders/index.mjs', side: 'code', line: 3, mayRefer: ['^'], waitsOn: 'this module', tests: [] }],
    orderFaults: [{ provider: 'report', item: 'show', itemKind: 'function', type: 'call', file: 'src/orders/index.mjs', side: 'code', line: 9, in: 'f' }],
    copies: [{ provider: 'dates', item: 'MAX', file: 'test/orders/x.json', pointer: '/max' }],
  };
}

/** A whole set's events (each slice, then the header), optionally on a branch (no blob there where `blob` is null) and with its digest. */
export function wholeSet(module, commit, blob, data, { branch = null, digest = false } = {}) {
  const { head, rows } = usesRows(data);
  const slices = usesSlices(rows);
  const set = sha(JSON.stringify([module, commit, blob, branch, head, slices])).slice(0, 24);
  const common = { module, commit, reader_version: 'typescript 5.6.3', ...(branch != null ? { branch } : {}) };
  return { set, rows: rows.length, events: [...slices.map((r, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: slices.length, rows: r } })),
    { key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, ...(blob != null ? { blob } : {}), set, slices: slices.length, rows: rows.length, head, ...(digest ? { digest: setDigest(rows) } : {}) } }] };
}

/** A set sent as a change against `base` (whose rows are `from`'s), giving `to`'s rows, optionally on a branch. */
export function changeSet(module, commit, blob, base, from, to, { branch = null } = {}) {
  const { head, rows } = usesRows(to);
  const parts = deltaSlices(usesDelta(usesRows(from).rows, rows));
  const set = sha(JSON.stringify([module, commit, blob, branch, base, parts])).slice(0, 24);
  const common = { module, commit, reader_version: 'typescript 5.6.3', ...(branch != null ? { branch } : {}) };
  return { set, rows: rows.length, events: [...parts.map((p, i) => ({ key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: parts.length, base, rows: p.rows, gone: p.gone } })),
    { key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, ...(blob != null ? { blob } : {}), set, slices: parts.length, rows: rows.length, head, base, digest: setDigest(rows) } }] };
}

// ---- large sets, made a slice at a time (no whole file held): a base of many uses entries and changes against it ----

const bigWhere = (x, places) => Array.from({ length: places }, (_, y) => ({ file: `src/big/part${x % 97}/file${y}.mjs`, side: 'code', line: y + 1, in: `fn${x}_${y}` }));
/** Entry number `x` of a large module's uses (`places` places, ~70 bytes a place): a use, or every 7th a mock. */
export const bigEntry = (x, places = 24) => ({ provider: `p${x % 50}`, item: `it${x}`, itemKind: 'function', type: x % 7 === 3 ? 'mock' : 'call', route: x % 5 === 1 ? { via: `m${x % 9}`, item: `v${x}` } : 'direct', standard: true, where: bigWhere(x, places) });
const bigRow = (i, e) => ({ k: e.type === 'mock' ? 'mock' : 'use', i, v: e });
const bigHead = (module, n) => ({ keys: ['module', 'written', 'providers', 'uses'], values: { module, written: { commit: C('a'), tool: 't' }, providers: ['dates'] }, lists: { uses: n } });

// Rows in slices of about `max` JSON bytes, a slice at a time.
function* chunks(rows, max) {
  let cur = []; let n = 0;
  for (const r of rows) {
    const s = JSON.stringify(r).length + 1;
    if (cur.length && n + s > max) { yield cur; cur = []; n = 0; }
    cur.push(r); n += s;
  }
  if (cur.length) yield cur;
}

/**
 * A large module's sets, made a slice at a time: a set is given as the entry numbers at each place of its uses list (bigEntry
 * gives each entry). whole(entries): a whole set; change(base, from, to): a set sent as a change against `base` (whose entries
 * are `from`) giving `to` — the entries of `from` not in `to` removed, those of `to` not in `from` added, the rest kept in their
 * order. Each answers { set, rows, digest, events() (a generator of its events, a slice at a time) }.
 */
export function bigSets(module, { places = 24, max = 200 * 1024, branch = null, commit = C('b') } = {}) {
  const common = { module, commit, reader_version: 'typescript 5.6.3', ...(branch != null ? { branch } : {}) };
  const rowsOf = function* (entries) { for (let i = 0; i < entries.length; i++) yield bigRow(i, bigEntry(entries[i], places)); };
  const digestOf = (entries) => digest((function* () { for (const r of rowsOf(entries)) yield JSON.stringify(r); })());
  const idOf = (...x) => sha(JSON.stringify([module, branch, ...x])).slice(0, 24);
  return {
    whole(entries) {
      const set = idOf('whole', entries.length, entries[0], entries[entries.length - 1]);
      let of = 0;
      for (const _ of chunks(rowsOf(entries), max)) of += 1;
      function* events() {
        let i = 0;
        for (const rows of chunks(rowsOf(entries), max)) { yield { key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of, rows } }; i += 1; }
        yield { key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, set, slices: of, rows: entries.length, head: bigHead(module, entries.length) } };
      }
      return { set, rows: entries.length, digest: digestOf(entries), events };
    },
    change(base, from, to) {
      const now = new Set(to); const had = new Set(from);
      const gone = []; from.forEach((x, i) => { if (!now.has(x)) gone.push(rowId(bigRow(i, bigEntry(x, places)))); });
      const added = []; to.forEach((x, i) => { if (!had.has(x)) added.push(bigRow(i, bigEntry(x, places))); });
      const parts = deltaSlices({ gone, added });
      const set = idOf('change', base, gone, added.map((r) => [r.i, r.v.item]), to.length);
      const d = digestOf(to);
      function* events() {
        for (let i = 0; i < parts.length; i++) yield { key: `uses.slice:${module}:${set}:${i}`, kind: 'uses.slice', body: { ...common, set, slice: i, of: parts.length, base, rows: parts[i].rows, gone: parts[i].gone } };
        yield { key: `uses.set:${module}:${set}`, kind: 'uses.set', body: { ...common, set, slices: parts.length, rows: to.length, head: bigHead(module, to.length), base, digest: d } };
      }
      return { set, rows: to.length, digest: d, events };
    },
  };
}
