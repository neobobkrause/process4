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
//
// Uses data out of GitHub, part 2 (PROCESS #74; reducer.mjs, its uses part): the tables also keep the rows of each module's set
// on each branch and of the before and after sets of each merge until its notify is done, all under their own set ids. A set
// sent as a change is formed by copying its base's kept rows where the base stays live (the current set a branch's change is
// formed from, or a merge's before or after set); otherwise — the branch's own earlier set, or a main-line base — the base's
// rows are moved (usesSwitch). A merge that makes a branch set current only re-points `uses_current` (its rows stay under their set id),
// and one that leaves a module none deletes its `uses_current` row. A module's rows are asked for by its current set, its set
// on a branch, or a merge's before or after set (`usesModuleQuery`): whole, a page of rows, or only their identities. A log
// without the branch kinds gives the very tables it gave before, so their form is unchanged.
import { applyUses, keptUsesSets, liveUsesSets, usesTouched } from './reducer.mjs';
import { applyDelta, canonical, digest, reassemble, rowId, rowNames } from './usesrows.mjs';

/**
 * The form of the uses tables. Raise it when what the tables hold for an event changes (their columns, the row form, which
 * rows a set keeps): the object then rebuilds them from the log in bounded steps. Form 1 is the form the v15 object wrote
 * (it had no `uses_meta`; uses_gone, new here, is empty for any log v15 folded), so its tables are kept as they stand.
 */
export const USES_FORM_VERSION = 1;
/** The bytes (of event bodies read, and of rows moved forming a changed set) one rebuild step takes on, one event at least. */
export const USES_REBUILD_BUDGET = 8 * 1024 * 1024;
export const USES_KINDS = new Set(['uses.set', 'uses.slice', 'uses.current']);
/** The kinds the uses state follows (reducer.mjs applyUses): a set's parts, the branch kinds, and notify.done (past sets). */
export const USES_REPLAY_KINDS = new Set([...USES_KINDS, 'uses.merged', 'uses.closed', 'uses.none', 'uses.copy', 'notify.done']);

export const USES_TABLES = [
  'CREATE TABLE IF NOT EXISTS uses_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, module TEXT NOT NULL, sid TEXT NOT NULL, slice INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS uses_rows_set ON uses_rows (module, sid, slice)',
  // a set's rows in id order (the paged reads' cursor): usesModuleQuery reads each set on from the cursor through it
  'CREATE INDEX IF NOT EXISTS uses_rows_set_id ON uses_rows (module, sid, id)',
  'CREATE TABLE IF NOT EXISTS uses_names (row INTEGER NOT NULL, module TEXT NOT NULL, sid TEXT NOT NULL, name TEXT NOT NULL, item TEXT)',
  'CREATE INDEX IF NOT EXISTS uses_names_name ON uses_names (name, item)',
  // a name's rows in row-id order (the paged reads' cursor), with all usesRowsQuery reads of a name, so it reads the index alone
  'CREATE INDEX IF NOT EXISTS uses_names_row ON uses_names (name, row, module, sid, item)',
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

// A set formed from a change (its entry, current or on a branch, names a base): its parts' rows are not added again.
const formed = (s, module, set) => [s.uses_index?.[module], ...Object.values(s.uses_branch || {}).map((on) => on[module])].some((e) => e?.set === set && e.base);

/**
 * One event's effect on the tables, applied after the fold has applied it to `s` (its state now); `plan` a changed set's
 * formation already worked out (usesSettle); `modules` the modules it touches (reducer.mjs usesTouched, read before the fold
 * applied it; where not given, a set's part, uses.current or uses.none names its own). Other kinds: nothing. Answers the work
 * done, in bytes of rows written or moved.
 */
export function usesTableApply(q, s, ev, plan = null, modules = null) {
  if (!USES_REPLAY_KINDS.has(ev.kind)) return 0;
  const b = ev.body;
  let work = 0;
  if (ev.kind === 'uses.current') work += usesSwitch(q, s, b.module, b.set, plan, b.branch ?? null);
  else if (USES_KINDS.has(ev.kind) && liveUsesSets(s, b.module).includes(b.set) && !formed(s, b.module, b.set)) {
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
  const own = USES_KINDS.has(ev.kind) || ev.kind === 'uses.none' ? [b.module] : [];
  for (const m of modules ?? own) usesKeepLive(q, s, m);
  return work;
}

// Only the module's live sets stay: a set superseded by a newer complete one, dropped while arriving, gone with its branch or
// ended with its merge's notify, goes; the removed identities only of the sets still arriving. `uses_current` names the
// module's current set (re-pointed where a merge made a branch set current), and holds no row for a module with none.
function usesKeepLive(q, s, module) {
  const live = liveUsesSets(s, module);
  const not = live.length ? ` AND sid NOT IN (${marks(live)})` : '';
  for (const t of ['uses_rows', 'uses_names', 'uses_heads']) q(`DELETE FROM ${t} WHERE module = ?${not}`, module, ...live);
  const arriving = Object.values(s.uses_pending || {}).filter((p) => p.module === module).map((p) => p.set);
  q(`DELETE FROM uses_gone WHERE module = ?${arriving.length ? ` AND sid NOT IN (${marks(arriving)})` : ''}`, module, ...arriving);
  const now = s.uses_index?.[module]?.set;
  if (now) q('INSERT INTO uses_current (module, sid) VALUES (?, ?) ON CONFLICT(module) DO UPDATE SET sid = excluded.sid', module, now);
  else q('DELETE FROM uses_current WHERE module = ?', module);
}

// ---- a changed set formed in bounded memory ----
// A change is planned on each row's small tuple — { id, k, i, p, was (its stored place), rid (its identity, rowId) } — never on
// the rows themselves: the base's and the set's rows are read FORM_BATCH at a time (in the set index's order, then put in id
// order, as they were read before), each parsed for its tuple and its text dropped. applyDelta runs on the tuples as it ran on
// the rows (it reads only k, i and p, and a base row's identity through `idOf`), so the plan is the very plan it was. The
// digest is a stream over the new set's texts in the canonical order, read again by id FORM_BATCH at a time (a moved row's
// text written as before: the stored row with its new place, JSON.stringify({ ...row, i })). usesSwitch copies or moves rows
// by id in SQL a batch at a time. What the isolate holds grows with the rows' count, not with their text: a plan keeps ~250
// bytes a row, and forming one peaks at ~0.5 KB a row (measured on node: 26 k rows of 52 MB of text formed in a 24 MB heap,
// where the code before needed over 192 MB), and ~5 s of CPU for 50 k rows (100 MB of text).

/**
 * The rows (a change's base and its own together) a change is formed from at most: ~50 MB of heap at its peak and ~10 s of
 * CPU, inside the object's 128 MB and 30 s (formed in the alarm where it is large: worker.js bigReady).
 */
export const USES_FORM_ROWS = 100000;
/** Rows read, copied or written a statement at a time while a change is formed (each at most ROW_MAX: a batch at most ~8 MB). */
export const FORM_BATCH = 512;
const FORM_SIZES = new Map(); // module, base and set -> their rows' count, once counted

// Each row of a set ({ id, data, ... } as `cols` reads), a batch at a time in the set index's order (slice, then id).
function eachRow(q, module, sid, cols, fn) {
  const from = `SELECT ${cols}, slice FROM uses_rows WHERE module = ? AND sid = ?`;
  let batch = q(`${from} ORDER BY slice, id LIMIT ?`, module, sid, FORM_BATCH);
  while (batch.length) {
    for (const r of batch) fn(r);
    if (batch.length < FORM_BATCH) return;
    const { slice, id } = batch[batch.length - 1];
    batch = q(`${from} AND slice = ? AND id > ? ORDER BY id LIMIT ?`, module, sid, slice, id, FORM_BATCH);
    if (batch.length < FORM_BATCH) batch.push(...q(`${from} AND slice > ? ORDER BY slice, id LIMIT ?`, module, sid, slice, FORM_BATCH - batch.length));
  }
}

// A set's rows as tuples, in id order (with their identities where `ids`); `fn` sees each row's text as it passes.
function setTuples(q, module, sid, ids, fn = null) {
  const out = [];
  eachRow(q, module, sid, 'id, data', (r) => {
    if (fn) fn(r);
    const row = JSON.parse(r.data);
    out.push({ id: r.id, k: row?.k, i: row?.i, p: row?.p, was: row?.i, ...(ids ? { rid: rowId(row) } : {}) });
  });
  return out.sort((x, y) => x.id - y.id);
}

// Rows' texts by id, `ids` a batch: id -> data.
const textsOf = (q, ids) => new Map(q('SELECT id, data FROM uses_rows WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids)).map((r) => [r.id, r.data]));
// A row's text at a new place, as it was always written: the stored row with its `i` replaced (or, missing, put last).
const movedText = (data, i) => JSON.stringify({ ...JSON.parse(data), i });

// Each name of a set's rows, a batch at a time by rowid through the set's index: { r (its rowid), row }.
function eachName(q, module, sid, fn) {
  let after = 0;
  for (;;) {
    const batch = q('SELECT rowid AS r, row FROM uses_names WHERE module = ? AND sid = ? AND rowid > ? ORDER BY rowid LIMIT ?', module, sid, after, 4 * FORM_BATCH);
    for (const n of batch) fn(n);
    if (batch.length < 4 * FORM_BATCH) return;
    after = batch[batch.length - 1].r;
  }
}

/**
 * How a set sent as a change is formed from its base's rows (pure over the tables): { ok, rows (the new set's rows as tuples,
 * for its digest: usesPlanDigest), kept: [[row id, new place, moved (its place changed)]], removed: [row id], work, error }.
 */
export function usesPlan(q, module, set, base, most = USES_FORM_ROWS) {
  const h = q('SELECT head FROM uses_heads WHERE module = ? AND sid = ?', module, set)[0];
  if (!h) return { ok: false, error: 'no header' };
  // A change is planned on its rows' tuples (above), so what it holds grows with its rows' count, not their text. Until 10 Dec
  // it held every row's text about four times over and, past ~24 MB of row text, ran the object past its 128 MB (civicsmith
  // store-assembly, 10 Dec 02:02-02:38: ~105 MB of rows), so it was bounded by the text; now by the count. A set over it is
  // not formed: it stays pending, its base stays the module's set (fail-safe, as a set that does not match), and it is said
  // once in the log. A ready set's rows and its base's no longer change, so their count is taken once and kept (the alarm asks
  // again on every pass: summed each time it read ~30 M rows a minute on civicsmith, 10 Dec 02:47-02:50).
  const key = `${module}\u0000${base}\u0000${set}`;
  let n = FORM_SIZES.get(key);
  if (n == null) {
    n = q('SELECT COUNT(*) AS n FROM uses_rows WHERE module = ? AND sid IN (?, ?)', module, base, set)[0].n;
    if (FORM_SIZES.size > 1000) FORM_SIZES.clear();
    FORM_SIZES.set(key, n);
  }
  if (n > most) return { ok: false, error: `too large to form (${n} rows; at most ${most})`, tooLarge: true };
  let work = 0;
  const had = setTuples(q, module, base, true, (r) => { work += r.data.length; });
  const added = setTuples(q, module, set, false);
  const gone = q('SELECT rid FROM uses_gone WHERE module = ? AND sid = ? ORDER BY slice, rowid', module, set).map((r) => r.rid);
  try {
    const d = applyDelta(JSON.parse(h.head), had, gone, added, (t) => t.rid);
    return { ok: true, rows: d.rows, kept: d.kept.map(([j, i]) => [had[j].id, i, had[j].i !== i]), removed: d.removed.map((j) => had[j].id), work };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * The digest of a planned set's rows (usesrows.mjs setDigest, the very value): of each row's text in the canonical order, read
 * by id FORM_BATCH at a time and streamed through the digest, a moved row's text at its new place.
 */
export function usesPlanDigest(q, plan) {
  const { rows } = plan;
  const order = canonical(rows);
  function* texts() {
    for (let a = 0; a < order.length; a += FORM_BATCH) {
      const part = order.slice(a, a + FORM_BATCH).map((j) => rows[j]);
      const by = textsOf(q, part.map((t) => t.id));
      for (const t of part) { const data = by.get(t.id); yield t.i === t.was ? data : movedText(data, t.i); }
    }
  }
  return digest(texts());
}

/**
 * The module's sets sent as a change that are ready (every part arrived), based on its current set (a set on a branch: on the
 * current set or on the branch's own set of the module), and whose formation matches their header (row count and digest),
 * latest first: [{ set, base, branch?, plan }] (each plan without its tuples). The object appends `uses.current` for them
 * (usesFollow; the fold then makes each the branch's set, or current); one that does not match stays pending, and its base
 * stays (fail-safe).
 */
export function usesSettle(q, s, module) {
  const cur = s.uses_index?.[module]?.set;
  const based = (p) => p.base === cur || (p.branch != null && p.base === s.uses_branch?.[p.branch]?.[module]?.set);
  const ready = Object.values(s.uses_pending || {}).filter((p) => p.module === module && p.ready && p.base && based(p)).sort((x, y) => y.seq - x.seq);
  const out = [];
  for (const p of ready) {
    const { rows, ...plan } = usesPlan(q, module, p.set, p.base);
    if (plan.ok && rows.length === p.rows && usesPlanDigest(q, { rows }) === p.digest) out.push({ set: p.set, base: p.base, ...(p.branch != null ? { branch: p.branch } : {}), plan });
  }
  return out;
}

// Each moved kept row's text written at its new place (by its id in the set: `to` maps a base row's id to its copy's).
function writeMoved(q, kept, to = null) {
  const moved = kept.filter((k) => k[2]);
  for (let a = 0; a < moved.length; a += FORM_BATCH) {
    const part = moved.slice(a, a + FORM_BATCH);
    const by = textsOf(q, part.map((k) => k[0]));
    for (const [id, i] of part) q('UPDATE uses_rows SET data = ? WHERE id = ?', movedText(by.get(id), i), to ? to.get(id) : id);
  }
}

// `uses.current`, after the fold made the set current: its rows are the base's kept rows (moved to it, at their new places)
// and its own added ones; the base's removed rows go. In a replay over retired parts (a chain later superseded whole) the
// formation may not fit; the set then keeps its own rows, and a later set replaces them all, as it did when they were live.
// Only where the base stays live — the current set a branch's first change is formed from, a set another branch points at
// (uses.copy), or a merge's before or after set — does the base keep its rows: the kept ones are copied to the set instead
// (new rows, at their new places). A base no longer live once the fold has applied the event — on a branch, typically the
// branch's own earlier set, which its next push replaces (process/research/store-stalls-09dec.md: civicsmith's filings job,
// ~676 k rows copied in one request, 9 Dec) — has its rows moved, as on the main line: a few statements, not a write a row.
// The tables are the same either way but for the rows' ids (a set's rows are read by place and identity, never by id), and
// a replay decides as the live object did (the same fold at the same event), so a rebuild gives the very tables.
// The copy from a live base is made in SQL, FORM_BATCH rows a statement in the kept rows' order (so the copies take the ids
// they took copied a row at a time), each batch's names copied from the base's names of those rows by rowid, in order (so
// they stand as rowNames gave them); only a moved row's text passes through the isolate, to be written at its new place.
function usesSwitch(q, s, module, set, plan, branch = null) {
  const cur = branch == null ? s.uses_index?.[module] : s.uses_branch?.[branch]?.[module];
  if (cur?.set !== set || !cur.base) return 0;
  const p = plan?.ok ? plan : usesPlan(q, module, set, cur.base);
  if (p.ok && liveUsesSets(s, module).includes(cur.base)) {
    const names = new Map(); // a base row's id -> the rowids of its names, in order
    eachName(q, module, cur.base, (n) => { const a = names.get(n.row); if (a) a.push(n.r); else names.set(n.row, [n.r]); });
    const to = new Map(); // a kept base row's id -> its copy's
    for (let a = 0; a < p.kept.length; a += FORM_BATCH) {
      const part = p.kept.slice(a, a + FORM_BATCH);
      // the copies' ids, given in insertion order (AUTOINCREMENT), are matched to the batch's rows in that order
      const made = q('INSERT INTO uses_rows (module, sid, slice, kind, data) SELECT r.module, ?, r.slice, r.kind, r.data FROM json_each(?) j JOIN uses_rows r ON r.id = j.value ORDER BY j.key RETURNING id',
        set, JSON.stringify(part.map((k) => k[0]))).map((r) => r.id).sort((x, y) => x - y);
      if (made.length !== part.length) throw new Error(`${module}: ${part.length - made.length} kept rows of ${cur.base} are missing`);
      const pairs = [];
      part.forEach(([id], x) => { to.set(id, made[x]); for (const r of names.get(id) || []) pairs.push([r, made[x]]); });
      for (let b = 0; b < pairs.length; b += 4 * FORM_BATCH) {
        q(`INSERT INTO uses_names (row, module, sid, name, item) SELECT json_extract(j.value, '$[1]'), n.module, ?, n.name, n.item FROM json_each(?) j
          JOIN uses_names n ON n.rowid = json_extract(j.value, '$[0]') ORDER BY j.key`, set, JSON.stringify(pairs.slice(b, b + 4 * FORM_BATCH)));
      }
    }
    writeMoved(q, p.kept, to);
  } else if (p.ok) {
    // The removed rows and their names, each found by the base set: uses_names has no index on `row`, so a delete by row
    // alone read the whole table (every module's names, ~2.5 M on civicsmith) once a removed row, and a change removing a few
    // hundred rows ran past the object's 30 s of CPU (civicsmith, 9 Dec 19:27; process/research/store-stalls-09dec.md, "The
    // names scan"). The names are read by the set's index (a batch at a time) and deleted by their own rowids, so no plan can
    // turn the delete into a scan.
    if (p.removed.length) {
      const gone = new Set(p.removed);
      const names = [];
      eachName(q, module, cur.base, (n) => { if (gone.has(n.row)) names.push(n.r); });
      for (let a = 0; a < p.removed.length; a += 4 * FORM_BATCH) q('DELETE FROM uses_rows WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(p.removed.slice(a, a + 4 * FORM_BATCH)));
      for (let a = 0; a < names.length; a += 4 * FORM_BATCH) q('DELETE FROM uses_names WHERE rowid IN (SELECT value FROM json_each(?))', JSON.stringify(names.slice(a, a + 4 * FORM_BATCH)));
    }
    q('UPDATE uses_rows SET sid = ? WHERE module = ? AND sid = ?', set, module, cur.base);
    q('UPDATE uses_names SET sid = ? WHERE module = ? AND sid = ?', set, module, cur.base);
    writeMoved(q, p.kept);
  }
  q('DELETE FROM uses_gone WHERE module = ? AND sid = ?', module, set);
  return p.ok ? p.work : 0;
}

/** The event the object writes for a checked set (its key, kind, body and the hash stored with it). */
export function usesCurrentEvent(module, c) {
  const body = { module, set: c.set, base: c.base, ...(c.branch != null ? { branch: c.branch } : {}) };
  return { key: `uses.current:${module}:${c.set}`, kind: 'uses.current', body, actor: 'p4-state', hash: digest([JSON.stringify(['uses.current', JSON.stringify(body), 'p4-state'])]) };
}

/**
 * The object's follow-up to a uses event of `module` it has folded (and, unless its tables are rebuilding, tabled): each
 * branch's latest ready change set that matches is made the branch's set, then a ready change set of the main line that
 * matches is made current (`append(event, plan)` appends, folds and tables the object's own `uses.current`; a branch's first,
 * while its base may still be the current set); then every set the module kept before (`before`, reducer.mjs keptUsesSets)
 * and keeps no longer is retired. Answers { made (the set made current, or null), branches? (the sets made a branch's), ... }.
 */
export function usesFollow(q, s, module, before, { rebuilding = false, append }) {
  let made = null; const branches = []; const on = new Set();
  if (!rebuilding) {
    // (settled again after each append, which changes what is ready; the last settling serves the main line too, as nothing
    // changed after it: a large set is planned and digested once fewer)
    let all = usesSettle(q, s, module);
    const next = () => all.find((x) => x.branch != null && !on.has(x.branch));
    for (let c = next(); c; c = next()) { on.add(c.branch); append(usesCurrentEvent(module, c), c.plan); branches.push(c.set); all = usesSettle(q, s, module); }
    const c = all.find((x) => x.branch == null);
    if (c) { append(usesCurrentEvent(module, c), c.plan); made = c.set; }
  }
  const kept = keptUsesSets(s, module);
  const gone = before.filter((x) => !kept.includes(x));
  return { made, ...(branches.length ? { branches } : {}), ...usesRetire(q, s, module, gone) };
}

/**
 * Correction (1): retires the events of a module's sets `sets` (none of them kept: superseded, or dropped while arriving) to
 * small stubs — a slice to { module, commit, reader_version, set, slice, of, base?, branch?, superseded_by, retired }, a header
 * to the same with its blob, slice and row counts (and digest) but no head — as the old blocks were (retirePlan below). Not a delete:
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
      ...q(`SELECT seq, length(body) AS n, ${['module', 'set', 'commit', 'reader_version', 'slice', 'of', 'base', 'branch', 'retired'].map(f).join(', ')} FROM events WHERE key >= ? AND key < ? AND kind = 'uses.slice'`, `uses.slice:${module}:${set}:`, `uses.slice:${module}:${set};`),
      ...q(`SELECT seq, length(body) AS n, ${['module', 'set', 'commit', 'reader_version', 'blob', 'slices', 'rows', 'base', 'digest', 'branch', 'retired'].map(f).join(', ')} FROM events WHERE key = ? AND kind = 'uses.set'`, `uses.set:${module}:${set}`),
    ];
    for (const e of found) {
      if (e.module !== module || e.set !== set || e.retired) continue;
      // (a branch set's stub names its branch, and a whole set's its digest where it had one: it folds as the part did)
      const on = e.branch != null ? { branch: e.branch } : {};
      const stub = 'slices' in e
        ? { module, commit: e.commit, reader_version: e.reader_version, blob: e.blob, set, slices: e.slices, rows: e.rows, ...(e.base ? { base: e.base, digest: e.digest } : e.digest ? { digest: e.digest } : {}), ...on, superseded_by: by, retired: true }
        : { module, commit: e.commit, reader_version: e.reader_version, set, slice: e.slice, of: e.of, ...(e.base ? { base: e.base } : {}), ...on, superseded_by: by, retired: true };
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
 * uses kinds alone, and notify.done: reducer.mjs applyUses) and applied to the tables, until about `budget` bytes are done
 * (one event at least); the cursor and that state are kept in uses_meta for the next step. Once it reaches the log's end, the
 * tables stand at it and readers read them again. Answers { done, seq, of, steps }.
 */
export function usesRebuildStep(q, budget = USES_REBUILD_BUDGET) {
  const m = usesMeta(q);
  if (!m?.rebuilding) return { done: true, seq: m?.seq ?? 0, of: m?.of ?? 0, steps: m?.steps ?? 0 };
  const st = JSON.parse(m.state);
  const top = q('SELECT COALESCE(MAX(seq), 0) AS m FROM events')[0].m;
  let seq = m.seq; let work = 0; let end = false;
  const kinds = [...USES_REPLAY_KINDS];
  while (!end && work < budget) {
    const page = q(`SELECT seq, at, kind, body FROM events WHERE seq > ? AND kind IN (${marks(kinds)}) ORDER BY seq LIMIT 8`, seq, ...kinds);
    if (!page.length) { end = true; break; }
    for (const r of page) {
      const ev = { seq: r.seq, at: r.at, kind: r.kind, body: JSON.parse(r.body) };
      const touched = usesTouched(st, ev);
      applyUses(st, ev);
      work += r.body.length + usesTableApply(q, st, ev, null, touched);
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
// A module's own rows may be asked for in pages of up to this many bytes (`cap`), and a set larger than it is not put
// together whole in one answer (`whole`: it is named in `deferred` and `paged`, to be read in pages and put together by the
// caller): a whole set of 45 MB, built as one string, ran the object (128 MB) out of memory (process/research/store-stalls-09dec.md).
export const USES_PAGE_BYTES = 8 * 1024 * 1024;
// Rows are read from the table this many at a time while a page is filled, so a page holds about its bytes, never its row limit
// of rows each as large as a row may be.
const USES_READ_BATCH = 256;

const list = (x) => (Array.isArray(x) ? x : typeof x === 'string' && x ? x.split(',') : []).map((y) => String(y).trim()).filter(Boolean);
function bounded(what, xs) {
  const u = [...new Set(xs)];
  if (u.length > USES_ASK_MAX) { const e = new Error(`at most ${USES_ASK_MAX} ${what} to a question; ask again for the rest`); e.status = 400; throw e; }
  return u;
}

// A page is read through the cursor's own order. (Before, each page of GET /uses/rows found and sorted every row naming its
// names, and each 256 rows of a GET /uses/module page every row of its sets, to give the few after the cursor: the live
// store read 1.6 billion rows in half an hour, 10 Dec 2026.) Each name, or each set, is a stream of row ids in ascending
// order, read on from the cursor through an index that holds them in that order (uses_names_row, uses_rows_set_id); the
// streams are merged, and the rows' texts read by id, a batch at a time: what is read is about what the page gives.
const STREAM_FIRST = 16;
const STREAM_MOST = 1024;
const TEXTS_AT_ONCE = 64;
const TEXTS_SQL = `SELECT id, module, sid, data FROM uses_rows WHERE id IN (${new Array(TEXTS_AT_ONCE).fill('?').join(', ')})`;

// The ids of several streams merged, ascending, each once: `reads` are (after, n) -> ids ascending after `after`, at most n
// (fewer: the stream's end). Answers a function (k) -> the next k ids at most (fewer: the end). A stream is read on only
// when what was read of it is used up, a little at first and then more at a time.
function mergedIds(reads, from) {
  const st = reads.map((read) => ({ read, buf: [], at: 0, last: from, n: 0, done: false }));
  let prev = null;
  const head = (x) => {
    for (;;) {
      while (x.at < x.buf.length && prev !== null && x.buf[x.at] <= prev) x.at += 1;
      if (x.at < x.buf.length) return x.buf[x.at];
      if (x.done) return null;
      x.n = x.n ? Math.min(x.n * 4, STREAM_MOST) : STREAM_FIRST;
      x.buf = x.read(x.last, x.n); x.at = 0;
      if (x.buf.length < x.n) x.done = true;
      if (x.buf.length) x.last = x.buf[x.buf.length - 1];
    }
  };
  return (k) => {
    const out = [];
    while (out.length < k) {
      let least = null;
      for (const x of st) { const h = head(x); if (h !== null && (least === null || h < least)) least = h; }
      if (least === null) break;
      out.push(least); prev = least;
    }
    return out;
  };
}

// A page of the rows of `ids` (a mergedIds function), in their order: at most `limit` rows and about `cap` bytes (one row at
// least): { rows: [{ id, module, sid, data }], next } — `next` the last row's id where a row follows it, null at the end.
function pageOf(q, ids, limit, cap) {
  const rows = [];
  let bytes = 0;
  for (;;) {
    const batch = ids(USES_READ_BATCH);
    // by their ids as bound values, a fixed count to a statement (the object's SQL takes at most 100): each row read once
    const got = new Map();
    for (let a = 0; a < batch.length; a += TEXTS_AT_ONCE) {
      const some = batch.slice(a, a + TEXTS_AT_ONCE);
      while (some.length < TEXTS_AT_ONCE) some.push(null);
      for (const r of q(TEXTS_SQL, ...some)) got.set(r.id, r);
    }
    for (const id of batch) {
      const r = got.get(id);
      if (!r) continue;
      if (rows.length && (rows.length >= limit || bytes >= cap)) return { rows, next: rows[rows.length - 1].id };
      rows.push(r); bytes += r.data.length;
    }
    if (batch.length < USES_READ_BATCH) return { rows, next: null };
  }
}

// A question by items under a name (`under`): at most this many (each takes five of a statement's hundred bound values).
export const USES_UNDER_MAX = 12;
// A question that keeps only some of the rows it reads (`hands`) reads about this many bytes of rows to an answer, whatever
// it keeps of them: the rows naming a much-used module are hundreds of megabytes, and few of them hand it on.
export const USES_SCAN_BYTES = 8 * 1024 * 1024;

// `under`, a list of items: a JSON list (an item's name may hold a comma), else names with commas between.
function itemList(x) {
  if (typeof x === 'string' && x.trim().startsWith('[')) {
    let v = null;
    try { v = JSON.parse(x); } catch { v = null; }
    if (!Array.isArray(v) || v.some((y) => typeof y !== 'string' || !y)) { const e = new Error('under: a JSON list of item names'); e.status = 400; throw e; }
    return v;
  }
  return list(x);
}

// Whether a row hands its provider on (the tool's usesstore.mjs selectUses, notice.mjs reExportsOf): a re-export, or an
// import of its module object (`*`). The text is looked at first, so a row that cannot be one is not parsed.
function handsOn(data) {
  if (!data.includes('"re-export"') && !data.includes('"*"')) return false;
  let row = null;
  try { row = JSON.parse(data); } catch { return false; }
  const v = row?.v;
  return (row?.k === 'use' || row?.k === 'mock') && !!v && typeof v === 'object' && (v.type === 're-export' || (v.item === '*' && v.type === 'import'));
}

// A page of the rows of `ids` that `keep` keeps, in their order: the rows are read TEXTS_AT_ONCE at a time until the kept ones
// reach `limit` rows or `cap` bytes, or `scan` bytes of rows were read: { rows, next } — `next` the last row read (kept or
// not) where more may follow, null at the end. An answer may hold no row and still name a `next`.
function pageKept(q, ids, limit, cap, scan, keep) {
  const rows = [];
  let bytes = 0; let read = 0; let last = null;
  for (;;) {
    const batch = ids(TEXTS_AT_ONCE);
    if (!batch.length) return { rows, next: null };
    const some = batch.slice();
    while (some.length < TEXTS_AT_ONCE) some.push(null);
    const got = new Map(q(TEXTS_SQL, ...some).map((r) => [r.id, r]));
    for (const id of batch) {
      last = id;
      const r = got.get(id);
      if (!r) continue;
      read += r.data.length;
      if (keep(r.data)) { rows.push(r); bytes += r.data.length; }
    }
    if (batch.length < TEXTS_AT_ONCE) return { rows, next: null };
    if (rows.length >= limit || bytes >= cap || read >= scan) return { rows, next: last };
  }
}

/**
 * The rows naming any of `names` (a provider, a middle module, a module a place may refer to), across every
 * module, each of its current set only; with `items`, a name that comes with a provider's item counts only for those items;
 * with `under` (USES_UNDER_MAX at most), also for each item under one of those: the item itself, a member or a field of it
 * (`Amount`, `Amount.cents`, `Rooms#find`: the tool's notice.mjs `matches`); with `kinds`, only those kinds of row; with
 * `hands`, only the rows that hand their provider on (a re-export, an import of its module object), about USES_SCAN_BYTES of
 * rows read for an answer, so one may hold few rows, or none, and still name a `next`. `cap`: the answer's bytes, at most
 * USES_PAGE_BYTES (USES_ANSWER_BYTES where not given). Answer: { seq, rows: [{ module, set, row }], next } — `next` the
 * cursor (`after`) for the rest, null where there is none.
 */
export function usesRowsQuery(q, s, { names, items, under, kinds, hands = false, after = 0, limit = USES_ROWS_MAX, cap = USES_ANSWER_BYTES } = {}) {
  const ns = bounded('names', list(names));
  const is = bounded('items', list(items));
  const us = [...new Set(itemList(under))];
  const ks = bounded('kinds', list(kinds));
  if (!ns.length) { const e = new Error('name a module (names=a,b)'); e.status = 400; throw e; }
  if (us.length > USES_UNDER_MAX) { const e = new Error(`at most ${USES_UNDER_MAX} items to a question by under; ask again for the rest`); e.status = 400; throw e; }
  // a name, the cursor and the limit, each item, five values for each item under, each kind: the object's SQL binds at most 100
  if (3 + is.length + 5 * us.length + ks.length > 100) { const e = new Error('too many items, items under and kinds to one question; ask again for the rest'); e.status = 400; throw e; }
  const n = Math.max(1, Math.min(Number(limit) || USES_ROWS_MAX, USES_ROWS_MAX));
  const bytes = Math.min(Number(cap) || USES_ANSWER_BYTES, USES_PAGE_BYTES);
  const m = (xs) => xs.map(() => '?').join(', ');
  // an item under `u`: `u` itself, or one that begins `u.` or `u#` (the texts from `u.` up to `u/`, and from `u#` up to `u$`:
  // the column is compared byte by byte, and `/` and `$` are the characters next after `.` and `#`)
  const underSql = us.map(() => 'n.item = ? OR (n.item >= ? AND n.item < ?) OR (n.item >= ? AND n.item < ?)');
  const underArgs = us.flatMap((u) => [u, `${u}.`, `${u}/`, `${u}#`, `${u}$`]);
  const byItem = is.length || us.length ? ` AND (n.item IS NULL${is.length ? ` OR n.item IN (${m(is)})` : ''}${us.length ? ` OR ${underSql.join(' OR ')}` : ''})` : '';
  // one name's rows on from the cursor, through uses_names_row (name, row, ...): the joins in this order, each by its key
  const sql = `SELECT n.row AS id FROM uses_names n INDEXED BY uses_names_row CROSS JOIN uses_current c ON c.module = n.module AND c.sid = n.sid
    CROSS JOIN uses_rows r ON r.id = n.row
    WHERE n.name = ? AND n.row > ?${byItem}${ks.length ? ` AND r.kind IN (${m(ks)})` : ''}
    ORDER BY n.row LIMIT ?`;
  const ids = mergedIds(ns.map((name) => (from, k) => q(sql, name, from, ...is, ...underArgs, ...ks, k).map((r) => r.id)), Number(after) || 0);
  const p = ['on', '1', 'true', true].includes(hands) ? pageKept(q, ids, n, bytes, USES_SCAN_BYTES, handsOn) : pageOf(q, ids, n, bytes);
  return { seq: s.seq, rows: p.rows.map((r) => ({ module: r.module, set: r.sid, row: JSON.parse(r.data) })), next: p.next };
}

// The identities answer (`ids`): at most this many rows to a page, and about this many bytes of their JSON read for it.
export const USES_IDS_MAX = 8000;
const USES_IDS_READ = 4 * 1024 * 1024;

const refuse = (msg) => { const e = new Error(msg); e.status = 400; throw e; };

/**
 * Which set of each module a question reads (pure over the fold): its current set; with `branch`, the branch's set of the
 * module, or its current set where the branch has none for it; with `pr` and `side` (before or after), the set that merge
 * replaced or the set it made current, kept until its notify is done. Answers module -> { set, entry } (entry what the store
 * says of the set), { none: true } (the module has no set on that side), or null (not known: missing).
 */
function usesSideOf(s, { branch = null, pr = null, side = null } = {}) {
  if (branch != null && pr != null) refuse('ask by branch or by pr and side, not both');
  if ((pr != null) !== (side != null) || (side != null && side !== 'before' && side !== 'after')) refuse('ask by pr with side=before or side=after');
  const cur = (x) => (s.uses_index?.[x] ? { set: s.uses_index[x].set, entry: s.uses_index[x] } : null);
  if (branch != null) {
    return (x) => {
      const e = s.uses_branch?.[branch]?.[x];
      if (e?.none) return { none: true };
      return e ? { set: e.set, entry: { ...e, of: 'branch' } } : cur(x) && { ...cur(x), entry: { ...cur(x).entry, of: 'current' } };
    };
  }
  if (pr != null) {
    return (x) => {
      const p = (s.uses_past?.[x] || []).find((y) => String(y.pr) === String(pr));
      if (!p || (side === 'after' && p.stale)) return null;
      const set = side === 'before' ? p.set : p.after;
      if (!set) return { none: true };
      const known = side === 'before' ? { set, ...p.was } : s.uses_index?.[x]?.set === set ? s.uses_index[x] : (() => { const o = (s.uses_past[x] || []).find((y) => y.set === set); return o ? { set, ...o.was } : { set }; })();
      return { set, entry: { ...known, of: side, pr: p.pr } };
    };
  }
  return cur;
}

/**
 * Named modules' own uses: each one's current set (its index entry and header) and its rows, read on from `after` (a
 * bounded answer, `next` for the rest; `cap` its bytes, at most USES_PAGE_BYTES, USES_ANSWER_BYTES where not given). With
 * `whole`, each module's uses file put together again from its rows instead (for an export or a rebuild), as many whole
 * modules as fit an answer, one at least; the rest named `deferred`. A set of more than `most` bytes (USES_PAGE_BYTES) is
 * not put together here: it is named in `deferred` and in `paged`, and the caller reads its rows in pages (without
 * `whole`) and puts it together itself (usesrows.mjs reassemble), as the tool does (usesread.mjs storeUses); a tool that
 * reads whole sets alone stops on it with its reason ("answered none"), as before, never takes it for none. With `ids`,
 * only each row's place and identity — [k, i, p, id] (usesrows.mjs rowId), by module — a page at a time: the base a change
 * against the set is worked out from. With `branch`, or `pr` and `side`, another set of each module than its current one
 * (usesSideOf): each set's entry then says which (`of`), and the modules with none on that side are named in `none`.
 */
export function usesModuleQuery(q, s, { modules, after = 0, limit = USES_ROWS_MAX, cap = USES_ANSWER_BYTES, whole = false, ids = false, branch = null, pr = null, side = null, most = USES_PAGE_BYTES } = {}) {
  const ms = bounded('modules', list(modules));
  if (!ms.length) refuse('name a module (modules=a,b)');
  const other = branch != null || pr != null || side != null;
  const of = usesSideOf(s, { branch: branch || null, pr: pr ?? null, side: side || null });
  const sets = {}; const none = [];
  for (const x of ms) {
    const a = of(x);
    if (a?.none) { none.push(x); continue; }
    const h = a && q('SELECT head FROM uses_heads WHERE module = ? AND sid = ?', x, a.set)[0];
    if (h) sets[x] = { ...a.entry, head: JSON.parse(h.head) };
  }
  const missing = ms.filter((x) => !sets[x] && !none.includes(x));
  const named = other ? { none } : {};
  const rowsOf = (mods, from, n) => q(`SELECT r.id AS id, r.module AS module, r.sid AS sid, r.data AS data FROM uses_rows r
    WHERE r.id > ? AND (${mods.map(() => '(r.module = ? AND r.sid = ?)').join(' OR ')}) ORDER BY r.id LIMIT ?`, from, ...mods.flatMap((x) => [x, sets[x].set]), n);
  if (whole) {
    const files = {}; const deferred = []; const paged = [];
    // as many sets as fit `cap`, itself at most USES_PAGE_BYTES (as a page's), each at most `most`: an answer bounded whoever asks
    const fits = Math.min(Number(cap) || USES_ANSWER_BYTES, USES_PAGE_BYTES);
    let bytes = 0;
    for (const x of ms.filter((y) => sets[y])) {
      if (Object.keys(files).length && bytes >= fits) { deferred.push(x); continue; }
      // its size first, from the table: a set too large to build as one answer is left to be read in pages
      const size = q('SELECT COALESCE(SUM(length(data)), 0) AS b FROM uses_rows WHERE module = ? AND sid = ?', x, sets[x].set)[0].b;
      if (size > most) { deferred.push(x); paged.push(x); continue; }
      const rows = rowsOf([x], 0, 1e9);
      files[x] = reassemble(sets[x].head, rows.map((r) => JSON.parse(r.data)));
      bytes += size;
    }
    return { seq: s.seq, sets, files, deferred, ...(paged.length ? { paged } : {}), missing, ...named };
  }
  const have = Object.keys(sets);
  // each set's rows on from the cursor, through uses_rows_set_id (module, sid, id): the index alone gives the ids
  const idsFrom = () => mergedIds(have.map((x) => (from, k) => q('SELECT id FROM uses_rows INDEXED BY uses_rows_set_id WHERE module = ? AND sid = ? AND id > ? ORDER BY id LIMIT ?', x, sets[x].set, from, k).map((r) => r.id)), Number(after) || 0);
  if (ids) {
    const n = Math.max(1, Math.min(Number(limit) || USES_IDS_MAX, USES_IDS_MAX));
    const p = have.length ? pageOf(q, idsFrom(), n, USES_IDS_READ) : { rows: [], next: null };
    const out = {};
    for (const r of p.rows) { const row = JSON.parse(r.data); (out[r.module] ||= []).push([row.k, row.i, row.p ?? null, rowId(row)]); }
    return { seq: s.seq, sets, ids: out, next: p.next, missing, ...named };
  }
  const n = Math.max(1, Math.min(Number(limit) || USES_ROWS_MAX, USES_ROWS_MAX));
  const p = have.length ? pageOf(q, idsFrom(), n, Math.min(Number(cap) || USES_ANSWER_BYTES, USES_PAGE_BYTES)) : { rows: [], next: null };
  return { seq: s.seq, sets, rows: p.rows.map((r) => ({ module: r.module, set: r.sid, row: JSON.parse(r.data) })), next: p.next, missing, ...named };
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
 * tombstone is left as it is (a second run retires nothing). Pure: `events` are { seq, body (its stored text, or only the
 * fields read here: retireCandidates), size (the stored body's length, where `body` is not all of it) }; returns the new
 * bodies by seq and what was done.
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
    bytes += (e.size ?? e.body.length) - body.length;
    done.add(b.module);
  }
  return { updates, retired: updates.length, bytes, modules: [...done].sort(), refused };
}

/**
 * The `uses.projected` events retirePlan reads for `modules`, chosen in SQL: only the named modules' events that still carry a
 * block, each body without its block (`uses` true in its place, as the fold reads it: worker.js FOLD_BODY) and with its
 * stored length (`size`), so no block is read into the isolate. Selecting every projection's body at once, blocks and all,
 * and parsing each could take the isolate's memory on a log of large blocks.
 */
export function retireCandidates(q, modules) {
  return q(`SELECT seq, length(body) AS size, json_set(json_remove(body, '$.uses'), '$.uses', json('true')) AS body FROM events
    WHERE kind = 'uses.projected' AND json_extract(body, '$.module') IN (SELECT value FROM json_each(?))
      AND json_type(body, '$.uses') IS NOT NULL AND json_type(body, '$.uses') != 'null' ORDER BY seq`, JSON.stringify(modules));
}

// ---- the takes-in rows dropped (the owner's "Decision: stop storing takes-in records", 9 Dec 2026) ----

/** The rows' kind the store no longer keeps: no reader reads it from the store (process/decisions/uses-records.md). */
export const DROPPED_KIND = 'takes-in';
const HEAD_WITH = '%"takesIn"%';
/** At most this many rows a drop step deletes, one set at least. */
export const USES_DROP_BUDGET = 60000;

/** Whether any set's header still names takes-in (a set held from before the decision). */
export const usesHasDropped = (q) => q('SELECT 1 AS x FROM uses_heads WHERE head LIKE ? LIMIT 1', HEAD_WITH).length > 0;

/**
 * One bounded step of dropping the takes-in rows from the tables, set by set, each set whole in its step so a reader never
 * sees a set half done: its takes-in rows and their names deleted (by rowid, found by the set's indexes), and `takesIn` taken
 * out of its header's keys and lists, so the set reads back as the tool now sends it (usesstore.mjs storeForm). Reads no code
 * and holds one set's row ids at a time. The fold (its entries' row counts) and the log are left: a set's next change, or the
 * module's next set, replaces them, and a rebuild from the log is followed by the same drop. Answers { done, sets, rows }.
 */
export function usesDropStep(q, budget = USES_DROP_BUDGET) {
  let sets = 0; let rows = 0;
  for (;;) {
    const h = q('SELECT module, sid, head FROM uses_heads WHERE head LIKE ? LIMIT 1', HEAD_WITH)[0];
    if (!h) return { done: true, sets, rows };
    if (sets && rows >= budget) return { done: false, sets, rows };
    const ids = q('SELECT id FROM uses_rows WHERE module = ? AND sid = ? AND kind = ?', h.module, h.sid, DROPPED_KIND).map((r) => r.id);
    if (ids.length) {
      const gone = new Set(ids);
      const names = q('SELECT rowid AS r, row FROM uses_names WHERE module = ? AND sid = ?', h.module, h.sid).filter((n) => gone.has(n.row)).map((n) => n.r);
      q('DELETE FROM uses_rows WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids));
      if (names.length) q('DELETE FROM uses_names WHERE rowid IN (SELECT value FROM json_each(?))', JSON.stringify(names));
    }
    const head = JSON.parse(h.head);
    head.keys = (head.keys || []).filter((k) => k !== 'takesIn');
    if (head.lists) delete head.lists.takesIn;
    if (head.values) delete head.values.takesIn;
    q('UPDATE uses_heads SET head = ? WHERE module = ? AND sid = ?', JSON.stringify(head), h.module, h.sid);
    sets += 1; rows += ids.length;
  }
}

// ---- the rows of places that name no module dropped (the owner's ruling, 14 Dec 2026: such a place tells no one) ----

/** Whether a row is a place outside the standard that names no module: its mayRefer none written, or only `^` and `*`. */
const unnamed = (row) => row?.k === 'outside' && !!row.v && typeof row.v === 'object' && !row.v.relabels
  && (!Array.isArray(row.v.mayRefer) || (row.v.mayRefer.length > 0 && row.v.mayRefer.every((m) => m === '*' || m === '^')));

/**
 * One bounded step of dropping, set by set, the rows an earlier tool sent for places that name no module, as usesDropStep
 * drops the takes-in rows: the sets still indexed under `^` or `*` (as that tool's rows were), each whole in its step, but
 * one still arriving or the base of one (`s`, the fold: its uses_pending), which is left for a later run. Its places that name
 * none and their names go; its other places keep their order, renumbered, and its header's count, so the set reads back as
 * the tool now sends it; the `^` and `*` names of a place that also names a module go too. The log and the fold are left: a
 * module's next set replaces them. Answers { done, sets, rows, waiting (the sets left for a later run) }.
 */
export function usesUnnamedStep(q, s, budget = USES_DROP_BUDGET) {
  const busy = new Set(Object.values(s.uses_pending || {}).flatMap((p) => [`${p.module}|${p.set}`, `${p.module}|${p.base}`]));
  const all = q("SELECT module, sid FROM uses_names WHERE name IN ('*', '^') GROUP BY module, sid");
  const todo = all.filter((x) => !busy.has(`${x.module}|${x.sid}`));
  let sets = 0; let rows = 0;
  for (const { module, sid } of todo) {
    if (sets && rows >= budget) return { done: false, sets, rows, waiting: all.length - todo.length };
    const entries = new Map(); // place in the list -> { parts: [{ id, row }], drop }
    for (const r of q("SELECT id, data FROM uses_rows WHERE module = ? AND sid = ? AND kind = 'outside'", module, sid)) {
      const row = JSON.parse(r.data);
      const e = entries.get(row.i) ?? { parts: [], drop: true };
      e.parts.push({ id: r.id, row }); e.drop &&= unnamed(row);
      entries.set(row.i, e);
    }
    const gone = [];
    let at = 0;
    for (const i of [...entries.keys()].sort((x, y) => x - y)) {
      const e = entries.get(i);
      if (e.drop) { gone.push(...e.parts.map((p) => p.id)); continue; }
      if (i !== at) for (const p of e.parts) q('UPDATE uses_rows SET data = ? WHERE id = ?', JSON.stringify({ ...p.row, i: at }), p.id);
      at += 1;
    }
    if (gone.length) {
      const ids = new Set(gone);
      const names = q('SELECT rowid AS r, row FROM uses_names WHERE module = ? AND sid = ?', module, sid).filter((n) => ids.has(n.row)).map((n) => n.r);
      q('DELETE FROM uses_rows WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(gone));
      if (names.length) q('DELETE FROM uses_names WHERE rowid IN (SELECT value FROM json_each(?))', JSON.stringify(names));
      const h = q('SELECT head FROM uses_heads WHERE module = ? AND sid = ?', module, sid)[0];
      if (h) { const head = JSON.parse(h.head); head.lists = { ...head.lists, outside: at }; q('UPDATE uses_heads SET head = ? WHERE module = ? AND sid = ?', JSON.stringify(head), module, sid); }
    }
    q("DELETE FROM uses_names WHERE module = ? AND sid = ? AND name IN ('*', '^')", module, sid);
    sets += 1; rows += gone.length;
  }
  return { done: true, sets, rows, waiting: all.length - todo.length };
}
