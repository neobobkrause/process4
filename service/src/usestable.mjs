// The targeted uses index's SQL tables (the owner's Decision C, 6 Dec 2026; usesrows.mjs for the row form). The product's object
// keeps, beside its event log, every row of each module's current uses set and of the sets still arriving: `uses_rows` (one
// row each, its JSON as sent), `uses_names` (the modules each row names, with the provider's item where it names one: the
// index looked up by provider and item), `uses_heads` (each set's header), `uses_current` (each module's current set, as
// the fold's s.uses_index says) and `uses_gone` (the rows a set sent as a change removes, until it is formed). They are a
// function of the log: each `uses.slice`/`uses.set`/`uses.current` event, applied after the fold, adds its rows (or forms a
// changed set from its base's) and then keeps only the module's live sets (reducer.mjs liveUsesSets), so a replay from the
// first event (`usesTableReset`, then the events in order) rebuilds them exactly. Written against one query function
// `q(sql, ...params)` that runs a statement and gives back its rows, so the Durable Object's SQL and node:sqlite (the tool's
// tests) run the same code. Every answer is bounded: by a row count and by bytes, with `next` to read on from, never cut silently.
//
// The owner's three corrections (6 Dec 2026; process/research/uses-store-targeted-06dec.md, last section): (1) a set no
// longer kept — superseded by a newer current one, or dropped while arriving — has its events retired to small stubs
// (`usesRetire`), as the old blocks were, so the log holds the live sets and grows with the code; (2) the tables carry their
// own form version, USES_FORM_VERSION, in `uses_meta`: a reducer version change refolds the fold alone and leaves them, and
// they are rebuilt only when their form changes (or on /admin/rebuild), then in bounded steps across requests
// (`usesRebuildStep`), readers told meanwhile to read the files; (3) a set sent as a change against the current set is formed
// here from its base's rows and made current only where it matches its header (`usesSettle`, `usesSwitch`).
import { applyUses, keptUsesSets, liveUsesSets } from './reducer.mjs';
import { applyDelta, digest, reassemble, rowNames, setDigest } from './usesrows.mjs';

/**
 * The form of the uses tables. Raise it when what the tables hold for an event changes (their columns, the row form, which
 * rows a set keeps): the object then rebuilds them from the log in bounded steps. Form 1 is the form the v15 object wrote
 * (it had no `uses_meta`; uses_gone, new here, is empty for any log v15 folded), so its tables are kept as they stand.
 */
export const USES_FORM_VERSION = 1;
/** The bytes (of event bodies read, and of rows moved forming a changed set) one rebuild step takes on, one event at least. */
export const USES_REBUILD_BUDGET = 8 * 1024 * 1024;
export const USES_KINDS = new Set(['uses.set', 'uses.slice', 'uses.current']);

export const USES_TABLES = [
  'CREATE TABLE IF NOT EXISTS uses_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, module TEXT NOT NULL, sid TEXT NOT NULL, slice INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS uses_rows_set ON uses_rows (module, sid, slice)',
  'CREATE TABLE IF NOT EXISTS uses_names (row INTEGER NOT NULL, module TEXT NOT NULL, sid TEXT NOT NULL, name TEXT NOT NULL, item TEXT)',
  'CREATE INDEX IF NOT EXISTS uses_names_name ON uses_names (name, item)',
  'CREATE INDEX IF NOT EXISTS uses_names_set ON uses_names (module, sid)',
  'CREATE TABLE IF NOT EXISTS uses_heads (module TEXT NOT NULL, sid TEXT NOT NULL, head TEXT NOT NULL, PRIMARY KEY (module, sid))',
  'CREATE TABLE IF NOT EXISTS uses_current (module TEXT PRIMARY KEY, sid TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS uses_gone (module TEXT NOT NULL, sid TEXT NOT NULL, slice INTEGER NOT NULL, rid TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS uses_gone_set ON uses_gone (module, sid, slice)',
  // the tables' form, the last event they stand at, and, while they are rebuilt, the replay's own uses state and step count
  'CREATE TABLE IF NOT EXISTS uses_meta (id INTEGER PRIMARY KEY CHECK (id = 1), form INTEGER NOT NULL, seq INTEGER NOT NULL, rebuilding INTEGER NOT NULL, state TEXT, of INTEGER, steps INTEGER)',
];
const NAMES = ['uses_rows', 'uses_names', 'uses_heads', 'uses_current', 'uses_gone'];

/** Makes the tables where they are missing. */
export function usesTableInit(q) { for (const ddl of USES_TABLES) q(ddl); }

/** Empties the tables, for a replay from the first event (their form and cursor, in uses_meta, are the caller's). */
export function usesTableReset(q) { usesTableInit(q); for (const t of NAMES) q(`DELETE FROM ${t}`); }

const marks = (xs) => xs.map(() => '?').join(', ');

/**
 * One event's effect on the tables, applied after the fold has applied it to `s` (its state now); `plan` a changed set's
 * formation already worked out (usesSettle). Other kinds: nothing. Answers the work done, in bytes of rows written or moved.
 */
export function usesTableApply(q, s, ev, plan = null) {
  if (!USES_KINDS.has(ev.kind)) return 0;
  const b = ev.body;
  let work = 0;
  const cur = s.uses_index?.[b.module];
  if (ev.kind === 'uses.current') work += usesSwitch(q, s, b.module, b.set, plan);
  else if (liveUsesSets(s, b.module).includes(b.set) && !(cur?.set === b.set && cur.base)) {
    // (a retired part's stub carries no head, row or removed identity: it adds nothing, and its set is no longer live)
    if (ev.kind === 'uses.set') { if (b.head) q('INSERT INTO uses_heads (module, sid, head) VALUES (?, ?, ?) ON CONFLICT(module, sid) DO UPDATE SET head = excluded.head', b.module, b.set, JSON.stringify(b.head)); }
    else if (!q('SELECT 1 AS x FROM uses_rows WHERE module = ? AND sid = ? AND slice = ? UNION ALL SELECT 1 AS x FROM uses_gone WHERE module = ? AND sid = ? AND slice = ? LIMIT 1', b.module, b.set, b.slice, b.module, b.set, b.slice).length) {
      for (const row of b.rows || []) {
        const data = JSON.stringify(row);
        const id = q('INSERT INTO uses_rows (module, sid, slice, kind, data) VALUES (?, ?, ?, ?, ?) RETURNING id', b.module, b.set, b.slice, String(row?.k ?? ''), data)[0].id;
        for (const n of rowNames(row)) q('INSERT INTO uses_names (row, module, sid, name, item) VALUES (?, ?, ?, ?, ?)', id, b.module, b.set, n.name, n.item);
        work += data.length;
      }
      for (const rid of b.gone || []) q('INSERT INTO uses_gone (module, sid, slice, rid) VALUES (?, ?, ?, ?)', b.module, b.set, b.slice, rid);
    }
  }
  // only the module's live sets stay: a set superseded by a newer complete one, or dropped while arriving, goes; the removed
  // identities only of the sets still arriving
  const live = liveUsesSets(s, b.module);
  const not = live.length ? ` AND sid NOT IN (${marks(live)})` : '';
  for (const t of ['uses_rows', 'uses_names', 'uses_heads']) q(`DELETE FROM ${t} WHERE module = ?${not}`, b.module, ...live);
  const arriving = live.filter((x) => x !== s.uses_index?.[b.module]?.set);
  q(`DELETE FROM uses_gone WHERE module = ?${arriving.length ? ` AND sid NOT IN (${marks(arriving)})` : ''}`, b.module, ...arriving);
  const now = s.uses_index?.[b.module]?.set;
  if (now) q('INSERT INTO uses_current (module, sid) VALUES (?, ?) ON CONFLICT(module) DO UPDATE SET sid = excluded.sid', b.module, now);
  return work;
}

/**
 * How a set sent as a change is formed from its base's rows (pure over the tables): { ok, rows (the new set's rows), kept:
 * [[row id, new place, new JSON or null where its place is unchanged]], removed: [row id], error }.
 */
export function usesPlan(q, module, set, base) {
  const h = q('SELECT head FROM uses_heads WHERE module = ? AND sid = ?', module, set)[0];
  if (!h) return { ok: false, error: 'no header' };
  const had = q('SELECT id, data FROM uses_rows WHERE module = ? AND sid = ? ORDER BY id', module, base);
  const rows = had.map((r) => JSON.parse(r.data));
  const added = q('SELECT data FROM uses_rows WHERE module = ? AND sid = ? ORDER BY id', module, set).map((r) => JSON.parse(r.data));
  const gone = q('SELECT rid FROM uses_gone WHERE module = ? AND sid = ? ORDER BY slice, rowid', module, set).map((r) => r.rid);
  try {
    const d = applyDelta(JSON.parse(h.head), rows, gone, added);
    return { ok: true, rows: d.rows, kept: d.kept.map(([j, i]) => [had[j].id, i, rows[j].i === i ? null : JSON.stringify({ ...rows[j], i })]), removed: d.removed.map((j) => had[j].id), work: had.reduce((t, r) => t + r.data.length, 0) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * The module's sets sent as a change that are ready (every part arrived), based on its current set, and whose formation
 * matches their header (row count and digest), latest first: [{ set, base, plan }]. The object appends `uses.current` for the
 * first (the fold then makes it current); one that does not match stays pending, and the base stays current (fail-safe).
 */
export function usesSettle(q, s, module) {
  const cur = s.uses_index?.[module]?.set;
  const ready = Object.values(s.uses_pending || {}).filter((p) => p.module === module && p.ready && p.base && p.base === cur).sort((x, y) => y.seq - x.seq);
  const out = [];
  for (const p of ready) {
    const plan = usesPlan(q, module, p.set, p.base);
    if (plan.ok && plan.rows.length === p.rows && setDigest(plan.rows) === p.digest) out.push({ set: p.set, base: p.base, plan });
  }
  return out;
}

// `uses.current`, after the fold made the set current: its rows are the base's kept rows (moved to it, at their new places)
// and its own added ones; the base's removed rows go. In a replay over retired parts (a chain later superseded whole) the
// formation may not fit; the set then keeps its own rows, and a later set replaces them all, as it did when they were live.
function usesSwitch(q, s, module, set, plan) {
  const cur = s.uses_index?.[module];
  if (cur?.set !== set || !cur.base) return 0;
  const p = plan?.ok ? plan : usesPlan(q, module, set, cur.base);
  if (p.ok) {
    for (const id of p.removed) { q('DELETE FROM uses_rows WHERE id = ?', id); q('DELETE FROM uses_names WHERE row = ?', id); }
    q('UPDATE uses_rows SET sid = ? WHERE module = ? AND sid = ?', set, module, cur.base);
    q('UPDATE uses_names SET sid = ? WHERE module = ? AND sid = ?', set, module, cur.base);
    for (const [id, , data] of p.kept) if (data) q('UPDATE uses_rows SET data = ? WHERE id = ?', data, id);
  }
  q('DELETE FROM uses_gone WHERE module = ? AND sid = ?', module, set);
  return p.ok ? p.work : 0;
}

/** The event the object writes for a checked set (its key, kind, body and the hash stored with it). */
export function usesCurrentEvent(module, c) {
  const body = { module, set: c.set, base: c.base };
  return { key: `uses.current:${module}:${c.set}`, kind: 'uses.current', body, actor: 'p4-state', hash: digest([JSON.stringify(['uses.current', JSON.stringify(body), 'p4-state'])]) };
}

/**
 * The object's follow-up to a uses event of `module` it has folded (and, unless its tables are rebuilding, tabled): a ready
 * change set that matches is made current (`append(event, plan)` appends, folds and tables the object's own `uses.current`),
 * then every set the module kept before (`before`, reducer.mjs keptUsesSets) and keeps no longer is retired.
 */
export function usesFollow(q, s, module, before, { rebuilding = false, append }) {
  let made = null;
  if (!rebuilding) {
    const c = usesSettle(q, s, module)[0];
    if (c) { append(usesCurrentEvent(module, c), c.plan); made = c.set; }
  }
  const kept = keptUsesSets(s, module);
  const gone = before.filter((x) => !kept.includes(x));
  return { made, ...usesRetire(q, s, module, gone) };
}

/**
 * Correction (1): retires the events of a module's sets `sets` (none of them kept: superseded, or dropped while arriving) to
 * small stubs — a slice to { module, commit, reader_version, set, slice, of, base?, superseded_by, retired }, a header to the
 * same with its blob, slice and row counts (and digest) but no head — as the old blocks were (retirePlan below). Not a delete:
 * each event keeps its seq, key and stored hash (of its old body), so a replay of the old event still collapses as a
 * duplicate; the fold reads a stub as the part it stands for (it reads no row), so a refold gives the same state, and the
 * tables, which keep only live sets, the same rows. Found by their natural keys (`uses.slice:<module>:<set>:<i>`,
 * `uses.set:<module>:<set>`); a stub already made is left. An `--asof` read, or an export, of a time before the retirement
 * loses only those sets' rows, which no reader reads (the /uses routes read the current sets). Answers { retired, bytes }.
 */
export function usesRetire(q, s, module, sets) {
  let retired = 0; let bytes = 0;
  const by = s.uses_index?.[module]?.set ?? null;
  const f = (x) => `json_extract(body, '$.${x}') AS "${x}"`;
  for (const set of sets) {
    const found = [
      ...q(`SELECT seq, length(body) AS n, ${['module', 'set', 'commit', 'reader_version', 'slice', 'of', 'base', 'retired'].map(f).join(', ')} FROM events WHERE key >= ? AND key < ? AND kind = 'uses.slice'`, `uses.slice:${module}:${set}:`, `uses.slice:${module}:${set};`),
      ...q(`SELECT seq, length(body) AS n, ${['module', 'set', 'commit', 'reader_version', 'blob', 'slices', 'rows', 'base', 'digest', 'retired'].map(f).join(', ')} FROM events WHERE key = ? AND kind = 'uses.set'`, `uses.set:${module}:${set}`),
    ];
    for (const e of found) {
      if (e.module !== module || e.set !== set || e.retired) continue;
      const stub = 'slices' in e
        ? { module, commit: e.commit, reader_version: e.reader_version, blob: e.blob, set, slices: e.slices, rows: e.rows, ...(e.base ? { base: e.base, digest: e.digest } : {}), superseded_by: by, retired: true }
        : { module, commit: e.commit, reader_version: e.reader_version, set, slice: e.slice, of: e.of, ...(e.base ? { base: e.base } : {}), superseded_by: by, retired: true };
      const text = JSON.stringify(stub);
      q('UPDATE events SET body = ? WHERE seq = ?', text, e.seq);
      retired += 1; bytes += e.n - text.length;
    }
  }
  return { retired, bytes };
}

/** Every set of a module's the log holds whole and keeps no longer (an older log's superseded sets), retired: { retired, bytes }. */
export function usesRetireAll(q, s, module) {
  const sets = new Set();
  for (const [lo, hi] of [[`uses.slice:${module}:`, `uses.slice:${module};`], [`uses.set:${module}:`, `uses.set:${module};`]]) {
    for (const r of q('SELECT key FROM events WHERE key >= ? AND key < ?', lo, hi)) { const id = r.key.split(':')[2]; if (id) sets.add(id); }
  }
  const kept = keptUsesSets(s, module);
  return usesRetire(q, s, module, [...sets].filter((x) => !kept.includes(x)));
}

// ---- correction (2): the tables' own form, and their rebuild in bounded steps ----

/** The tables' form and where they stand: { form, seq, rebuilding, state, of, steps }, or null where none is written. */
export function usesMeta(q) { return q('SELECT form, seq, rebuilding, state, of, steps FROM uses_meta WHERE id = 1')[0] || null; }

export function usesMetaSet(q, m) {
  q('INSERT INTO uses_meta (id, form, seq, rebuilding, state, of, steps) VALUES (1, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET form = excluded.form, seq = excluded.seq, rebuilding = excluded.rebuilding, state = excluded.state, of = excluded.of, steps = excluded.steps',
    m.form, m.seq, m.rebuilding ? 1 : 0, m.state ?? null, m.of ?? null, m.steps ?? 0);
}

/** The tables stand at event `seq` (each event the object takes while they are not rebuilding). */
export function usesMetaAt(q, seq) { q('UPDATE uses_meta SET seq = ? WHERE id = 1 AND rebuilding = 0', seq); }

/** Starts a rebuild of the tables in this code's form: empties them; the replay starts at the first event. */
export function usesRebuildStart(q, top) {
  usesTableReset(q);
  usesMetaSet(q, { form: USES_FORM_VERSION, seq: 0, rebuilding: true, state: JSON.stringify({ uses_index: {}, uses_pending: {} }), of: top, steps: 0 });
}

/**
 * One bounded step of a rebuild: the uses events after the cursor, in order, folded into the replay's own uses state (the
 * uses kinds alone: reducer.mjs applyUses) and applied to the tables, until about `budget` bytes are done (one event at
 * least); the cursor and that state are kept in uses_meta for the next step. Once it reaches the log's end, the tables stand
 * at it and readers read them again. Answers { done, seq, of, steps }.
 */
export function usesRebuildStep(q, budget = USES_REBUILD_BUDGET) {
  const m = usesMeta(q);
  if (!m?.rebuilding) return { done: true, seq: m?.seq ?? 0, of: m?.of ?? 0, steps: m?.steps ?? 0 };
  const st = JSON.parse(m.state);
  const top = q('SELECT COALESCE(MAX(seq), 0) AS m FROM events')[0].m;
  let seq = m.seq; let work = 0; let end = false;
  while (!end && work < budget) {
    const page = q("SELECT seq, at, kind, body FROM events WHERE seq > ? AND kind IN ('uses.set', 'uses.slice', 'uses.current') ORDER BY seq LIMIT 8", seq);
    if (!page.length) { end = true; break; }
    for (const r of page) {
      const ev = { seq: r.seq, at: r.at, kind: r.kind, body: JSON.parse(r.body) };
      applyUses(st, ev);
      work += r.body.length + usesTableApply(q, st, ev);
      seq = r.seq;
      if (work >= budget) break;
    }
  }
  const steps = (m.steps ?? 0) + 1;
  if (end || seq >= top) { usesMetaSet(q, { form: m.form, seq: top, rebuilding: false, state: null, of: top, steps }); return { done: true, seq: top, of: top, steps }; }
  usesMetaSet(q, { form: m.form, seq, rebuilding: true, state: JSON.stringify(st), of: top, steps });
  return { done: false, seq, of: top, steps };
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
