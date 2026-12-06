// The targeted uses index's SQL tables (the owner's Decision C, 6 Dec 2026; usesrows.mjs for the row form). The product's object
// keeps, beside its event log, every row of each module's current uses set and of the sets still arriving: `uses_rows` (one
// row each, its JSON as sent), `uses_names` (the modules each row names, with the provider's item where it names one: the
// index looked up by provider and item), `uses_heads` (each set's header) and `uses_current` (each module's current set, as
// the fold's s.uses_index says). They are a function of the log: each `uses.slice`/`uses.set` event, applied after the fold,
// adds its rows and then keeps only the module's live sets (reducer.mjs liveUsesSets), so a refold from the first event
// (`usesTableReset`, then the events in order) rebuilds them exactly. Written against one query function `q(sql, ...params)`
// that runs a statement and gives back its rows, so the Durable Object's SQL and node:sqlite (the tool's tests) run the same
// code. Every answer is bounded: by a row count and by bytes, with `next` to read on from, never cut silently.
import { liveUsesSets } from './reducer.mjs';
import { reassemble, rowNames } from './usesrows.mjs';

export const USES_TABLES = [
  'CREATE TABLE IF NOT EXISTS uses_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, module TEXT NOT NULL, sid TEXT NOT NULL, slice INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS uses_rows_set ON uses_rows (module, sid, slice)',
  'CREATE TABLE IF NOT EXISTS uses_names (row INTEGER NOT NULL, module TEXT NOT NULL, sid TEXT NOT NULL, name TEXT NOT NULL, item TEXT)',
  'CREATE INDEX IF NOT EXISTS uses_names_name ON uses_names (name, item)',
  'CREATE INDEX IF NOT EXISTS uses_names_set ON uses_names (module, sid)',
  'CREATE TABLE IF NOT EXISTS uses_heads (module TEXT NOT NULL, sid TEXT NOT NULL, head TEXT NOT NULL, PRIMARY KEY (module, sid))',
  'CREATE TABLE IF NOT EXISTS uses_current (module TEXT PRIMARY KEY, sid TEXT NOT NULL)',
];
const NAMES = ['uses_rows', 'uses_names', 'uses_heads', 'uses_current'];

/** Makes the tables where they are missing. */
export function usesTableInit(q) { for (const ddl of USES_TABLES) q(ddl); }

/** Empties the tables, for a refold from the first event. */
export function usesTableReset(q) { usesTableInit(q); for (const t of NAMES) q(`DELETE FROM ${t}`); }

/** One event's effect on the tables, applied after the fold has applied it to `s` (its state now). Other kinds: nothing. */
export function usesTableApply(q, s, ev) {
  if (ev.kind !== 'uses.slice' && ev.kind !== 'uses.set') return;
  const b = ev.body;
  const live = liveUsesSets(s, b.module);
  if (live.includes(b.set)) {
    if (ev.kind === 'uses.set') q('INSERT INTO uses_heads (module, sid, head) VALUES (?, ?, ?) ON CONFLICT(module, sid) DO UPDATE SET head = excluded.head', b.module, b.set, JSON.stringify(b.head));
    else if (!q('SELECT 1 AS x FROM uses_rows WHERE module = ? AND sid = ? AND slice = ? LIMIT 1', b.module, b.set, b.slice).length) {
      for (const row of b.rows) {
        const id = q('INSERT INTO uses_rows (module, sid, slice, kind, data) VALUES (?, ?, ?, ?, ?) RETURNING id', b.module, b.set, b.slice, String(row?.k ?? ''), JSON.stringify(row))[0].id;
        for (const n of rowNames(row)) q('INSERT INTO uses_names (row, module, sid, name, item) VALUES (?, ?, ?, ?, ?)', id, b.module, b.set, n.name, n.item);
      }
    }
  }
  // only the module's live sets stay: a set superseded by a newer complete one, or dropped while arriving, goes
  const marks = live.map(() => '?').join(', ');
  const not = live.length ? ` AND sid NOT IN (${marks})` : '';
  for (const t of ['uses_rows', 'uses_names', 'uses_heads']) q(`DELETE FROM ${t} WHERE module = ?${not}`, b.module, ...live);
  const cur = s.uses_index?.[b.module]?.set;
  if (cur) q('INSERT INTO uses_current (module, sid) VALUES (?, ?) ON CONFLICT(module) DO UPDATE SET sid = excluded.sid', b.module, cur);
}

// The bounds of one question: at most this many names, items, kinds or modules (the object's SQL takes at most 100 bound
// values a statement), rows and bytes to an answer.
export const USES_ASK_MAX = 40;
export const USES_ROWS_MAX = 5000;
export const USES_ANSWER_BYTES = 400 * 1024;

const list = (x) => (Array.isArray(x) ? x : typeof x === 'string' && x ? x.split(',') : []).map((y) => String(y).trim()).filter(Boolean);
function bounded(what, xs) {
  const u = [...new Set(xs)];
  if (u.length > USES_ASK_MAX) { const e = new Error(`at most ${USES_ASK_MAX} ${what} to a question; ask again for the rest`); e.status = 400; throw e; }
  return u;
}

// Rows read in id order from `after`, at most `limit` and about `cap` bytes (one at least): { rows, next } (next: null at the end).
function page(found, limit, cap) {
  const rows = [];
  let bytes = 0;
  for (const r of found) {
    if (rows.length && (rows.length >= limit || bytes >= cap)) return { rows, next: rows[rows.length - 1].id };
    rows.push(r); bytes += r.data.length;
  }
  return { rows, next: found.length > limit ? rows[rows.length - 1].id : null };
}

/**
 * The rows naming any of `names` (a provider, a middle module, a module a place may refer to, `^` or `*`), across every
 * module, each of its current set only; with `items`, a name that comes with a provider's item counts only for those items;
 * with `kinds`, only those kinds of row. Answer: { seq, rows: [{ module, set, row }], next } — `next` the cursor (`after`)
 * for the rest, null where there is none.
 */
export function usesRowsQuery(q, s, { names, items, kinds, after = 0, limit = USES_ROWS_MAX, cap = USES_ANSWER_BYTES } = {}) {
  const ns = bounded('names', list(names));
  const is = bounded('items', list(items));
  const ks = bounded('kinds', list(kinds));
  if (!ns.length) { const e = new Error('name a module (names=a,b)'); e.status = 400; throw e; }
  const n = Math.max(1, Math.min(Number(limit) || USES_ROWS_MAX, USES_ROWS_MAX));
  const m = (xs) => xs.map(() => '?').join(', ');
  const found = q(`SELECT DISTINCT r.id AS id, r.module AS module, r.sid AS sid, r.data AS data FROM uses_names n
    JOIN uses_current c ON c.module = n.module AND c.sid = n.sid JOIN uses_rows r ON r.id = n.row
    WHERE n.name IN (${m(ns)}) AND r.id > ?${is.length ? ` AND (n.item IS NULL OR n.item IN (${m(is)}))` : ''}${ks.length ? ` AND r.kind IN (${m(ks)})` : ''}
    ORDER BY r.id LIMIT ?`, ...ns, Number(after) || 0, ...is, ...ks, n + 1);
  const p = page(found, n, Number(cap) || USES_ANSWER_BYTES);
  return { seq: s.seq, rows: p.rows.map((r) => ({ module: r.module, set: r.sid, row: JSON.parse(r.data) })), next: p.next };
}

/**
 * Named modules' own uses: each one's current set (its index entry and header) and its rows, read on from `after` (a
 * bounded answer, `next` for the rest). With `whole`, each module's uses file put together again from its rows instead
 * (for an export or a rebuild), as many whole modules as fit an answer, one at least; the rest named `deferred`.
 */
export function usesModuleQuery(q, s, { modules, after = 0, limit = USES_ROWS_MAX, cap = USES_ANSWER_BYTES, whole = false } = {}) {
  const ms = bounded('modules', list(modules));
  if (!ms.length) { const e = new Error('name a module (modules=a,b)'); e.status = 400; throw e; }
  const m = ms.map(() => '?').join(', ');
  const heads = Object.fromEntries(q(`SELECT h.module AS module, h.head AS head FROM uses_heads h JOIN uses_current c ON c.module = h.module AND c.sid = h.sid WHERE h.module IN (${m})`, ...ms).map((r) => [r.module, JSON.parse(r.head)]));
  const sets = {};
  for (const x of ms) if (s.uses_index?.[x] && heads[x]) sets[x] = { ...s.uses_index[x], head: heads[x] };
  const missing = ms.filter((x) => !sets[x]);
  const rowsOf = (mods, from, n) => q(`SELECT r.id AS id, r.module AS module, r.sid AS sid, r.data AS data FROM uses_rows r
    JOIN uses_current c ON c.module = r.module AND c.sid = r.sid WHERE r.module IN (${mods.map(() => '?').join(', ')}) AND r.id > ? ORDER BY r.id LIMIT ?`, ...mods, from, n);
  if (whole) {
    const files = {}; const deferred = [];
    let bytes = 0;
    for (const x of ms.filter((y) => sets[y])) {
      if (Object.keys(files).length && bytes >= cap) { deferred.push(x); continue; }
      const rows = rowsOf([x], 0, 1e9);
      files[x] = reassemble(sets[x].head, rows.map((r) => JSON.parse(r.data)));
      bytes += rows.reduce((t, r) => t + r.data.length, 0);
    }
    return { seq: s.seq, sets, files, deferred, missing };
  }
  const n = Math.max(1, Math.min(Number(limit) || USES_ROWS_MAX, USES_ROWS_MAX));
  const have = Object.keys(sets);
  const p = have.length ? page(rowsOf(have, Number(after) || 0, n + 1), n, Number(cap) || USES_ANSWER_BYTES) : { rows: [], next: null };
  return { seq: s.seq, sets, rows: p.rows.map((r) => ({ module: r.module, set: r.sid, row: JSON.parse(r.data) })), next: p.next, missing };
}

/**
 * The retirement of superseded whole-block uses projections (v13 `uses.projected`, one block per module; the owner's cleanup of
 * civicsmith's earlier migration, 6 Dec 2026): for each named module whose uses the store now holds as a complete set of rows,
 * each of its `uses.projected` events that still carries a block is given a tombstone body — { module, commit,
 * reader_version, blob, superseded_by: <the commit of its current set>, had_uses: true } — in place of the block. Not a
 * delete: the event keeps its seq, key and stored hash (of its old body), so a replay of the old event still collapses as a
 * duplicate, and the fold reads the tombstone as it read the block (reducer.mjs: `has` from `had_uses`), so a refold gives
 * the same state. Nothing reads a block any more (readers read the rows), so an `--asof` read, a refold or an export after
 * the retirement loses only the old blocks' bodies. A module with no complete set is refused, and an event already a
 * tombstone is left as it is (a second run retires nothing). Pure: `events` are { seq, body (its stored text) }; returns the
 * new bodies by seq and what was done.
 */
export function retirePlan(s, events, modules) {
  const want = new Set(modules);
  const refused = modules.filter((m) => !s.uses_index?.[m]?.complete);
  const updates = []; const done = new Set();
  let bytes = 0;
  for (const e of events) {
    let b;
    try { b = JSON.parse(e.body); } catch { continue; }
    if (!b || !want.has(b.module) || refused.includes(b.module) || b.superseded_by || b.uses == null) continue;
    const body = JSON.stringify({ module: b.module, commit: b.commit, reader_version: b.reader_version, blob: b.blob ?? null, superseded_by: s.uses_index[b.module].commit, had_uses: true });
    updates.push({ seq: e.seq, body });
    bytes += e.body.length - body.length;
    done.add(b.module);
  }
  return { updates, retired: updates.length, bytes, modules: [...done].sort(), refused };
}
