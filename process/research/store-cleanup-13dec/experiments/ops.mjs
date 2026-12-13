// The target schema and its operations, written against one query function q(sql, ...params) -> rows, as the service's
// usestable.mjs is, so node:sqlite and a Durable Object's SQL run the same code.

export const DDL = [
  // ---- (1) the facts log: one small row a fact of an act; cut at each saved state
  `CREATE TABLE IF NOT EXISTS facts (seq INTEGER PRIMARY KEY, key TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, actor TEXT, body TEXT NOT NULL)`,
  // every key the store has taken and still refuses a second time (kept past the cut), with 8 bytes of its hash
  `CREATE TABLE IF NOT EXISTS fact_keys (key TEXT PRIMARY KEY, h INTEGER NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS fact_keys_seq ON fact_keys (seq)`,
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v) WITHOUT ROWID`,
  // ---- (2) uses
  `CREATE TABLE IF NOT EXISTS module (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, ord INTEGER NOT NULL, cleared INTEGER NOT NULL DEFAULT 0, wild INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS uses_head (module INTEGER NOT NULL, line INTEGER NOT NULL, "commit" TEXT NOT NULL, reader TEXT NOT NULL, n INTEGER NOT NULL, s INTEGER NOT NULL, fn INTEGER NOT NULL, fs INTEGER NOT NULL, head TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (module, line)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS uses (module INTEGER NOT NULL, line INTEGER NOT NULL, uid INTEGER NOT NULL, provider INTEGER NOT NULL, root TEXT NOT NULL, item TEXT NOT NULL, kind INTEGER NOT NULL, rest TEXT NOT NULL, sum INTEGER NOT NULL, PRIMARY KEY (module, line, uid)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS uses_item ON uses (provider, root, item, module, kind) WHERE line = 0`,
  `CREATE TABLE IF NOT EXISTS use_places (id INTEGER PRIMARY KEY, module INTEGER NOT NULL, line INTEGER NOT NULL, file TEXT NOT NULL, sum INTEGER NOT NULL, places BLOB NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS use_places_key ON use_places (module, line, file)`,
  // ---- (3) interface records: one current row a module, one a job's branch, one "before" (line = -pr) until its notices are sent
  `CREATE TABLE IF NOT EXISTS iface (module INTEGER NOT NULL, line INTEGER NOT NULL, digest TEXT NOT NULL, means_version TEXT NOT NULL, reader TEXT NOT NULL, "commit" TEXT NOT NULL, record TEXT NOT NULL, PRIMARY KEY (module, line)) WITHOUT ROWID`,
  // ---- (4) notices: one row for each (told module, provider, item, merge); deleted when handled
  `CREATE TABLE IF NOT EXISTS notices (told INTEGER NOT NULL, provider INTEGER NOT NULL, item TEXT NOT NULL, pr INTEGER NOT NULL, why INTEGER NOT NULL, part TEXT NOT NULL DEFAULT '', job INTEGER, seq INTEGER NOT NULL, PRIMARY KEY (told, provider, item, pr)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS notices_pr ON notices (pr, told)`,
  `CREATE INDEX IF NOT EXISTS notices_job ON notices (job) WHERE job IS NOT NULL`,
  // ---- (5) records, replaced in place; the waiting work as rows
  `CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, data TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT NOT NULL, by TEXT) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS work (module INTEGER NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (module, id)) WITHOUT ROWID`,
  // ---- (6) the folded state, as staterows.mjs keeps it today
  `CREATE TABLE IF NOT EXISTS state_rows (part TEXT NOT NULL, key TEXT NOT NULL, ord INTEGER NOT NULL, v TEXT NOT NULL, PRIMARY KEY (part, key))`,
  `CREATE INDEX IF NOT EXISTS state_rows_part_ord ON state_rows (part, ord)`,
];

export function init(q) { for (const d of DDL) q(d); }

const J = JSON.stringify;
const BATCH = 400; // rows to one json_each insert (one bound value, well under the statement and string limits)

/**
 * Replace a module's rows on a line by key. rows: [[uid, provider, root, item, kind, rest, sum]] to insert or replace;
 * gone: [uid]; files: [{file, sum, blob}] to insert or replace; filesGone: [file]; expect {n, s, fn, fs}: the line's row
 * count and sum of sums afterwards (rows, then place files). base 'current': where the line holds no head yet, the module's
 * current rows are copied to it first. Throws (the caller's transaction rolls back) where the line does not come out as expected.
 */
export function putUses(q, { module, line, base = null, commit = '', reader = '', head = '{}', rows = [], gone = [], files = [], filesGone = [], expect = null, seq = 0 }) {
  const had = q('SELECT 1 AS x FROM uses_head WHERE module = ? AND line = ?', module, line).length > 0;
  if (!had && base === 'current' && line !== 0) {
    q('INSERT INTO uses (module, line, uid, provider, root, item, kind, rest, sum) SELECT module, ?, uid, provider, root, item, kind, rest, sum FROM uses WHERE module = ? AND line = 0', line, module);
    q('INSERT INTO use_places (module, line, file, sum, places) SELECT module, ?, file, sum, places FROM use_places INDEXED BY use_places_key WHERE module = ? AND line = 0', line, module);
  }
  for (const uid of gone) q('DELETE FROM uses WHERE module = ? AND line = ? AND uid = ?', module, line, uid);
  for (let a = 0; a < rows.length; a += BATCH) {
    q(`INSERT OR REPLACE INTO uses (module, line, uid, provider, root, item, kind, rest, sum)
       SELECT ?, ?, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), json_extract(value, '$[4]'), json_extract(value, '$[5]'), json_extract(value, '$[6]') FROM json_each(?)`,
      module, line, J(rows.slice(a, a + BATCH)));
  }
  for (const f of filesGone) q('DELETE FROM use_places WHERE module = ? AND line = ? AND file = ?', module, line, f);
  for (const f of files) {
    q('DELETE FROM use_places WHERE module = ? AND line = ? AND file = ?', module, line, f.file);
    q('INSERT INTO use_places (module, line, file, sum, places) VALUES (?, ?, ?, ?, ?)', module, line, f.file, f.sum, f.blob);
  }
  const now = lineSums(q, module, line);
  if (expect && (now.n !== expect.n || now.s !== expect.s || now.fn !== expect.fn || now.fs !== expect.fs)) throw new Error(`the rows of module ${module} on line ${line} do not come out as sent: ${J(now)} for ${J(expect)}`);
  q('INSERT OR REPLACE INTO uses_head (module, line, "commit", reader, n, s, fn, fs, head, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', module, line, commit, reader, now.n, now.s, now.fn, now.fs, head, seq);
  return now;
}

/** A line's row count and sum of sums, read through the primary key's range (the module's rows on that line alone). */
export function lineSums(q, module, line) {
  const u = q('SELECT COUNT(*) AS n, COALESCE(SUM(sum), 0) AS s FROM uses WHERE module = ? AND line = ?', module, line)[0];
  const p = q('SELECT COUNT(*) AS n, COALESCE(SUM(sum), 0) AS s FROM use_places INDEXED BY use_places_key WHERE module = ? AND line = ?', module, line)[0];
  return { n: u.n, s: u.s, fn: p.n, fs: p.s };
}

/** A line's rows' identities and sums ([uid, sum]) and its files' ([file, sum]): what a writer diffs its new rows against. */
export function lineIds(q, module, line) {
  return {
    rows: q('SELECT uid, sum FROM uses WHERE module = ? AND line = ?', module, line).map((r) => [r.uid, r.sum]),
    files: q('SELECT file, sum FROM use_places INDEXED BY use_places_key WHERE module = ? AND line = ?', module, line).map((r) => [r.file, r.sum]),
  };
}

/** The candidates: every current use of a provider's items by their roots (the tool applies the telling rules). One bound list. */
export function usersOf(q, provider, roots) {
  return q(`SELECT u.module AS module, u.item AS item, u.kind AS kind, u.uid AS uid FROM json_each(?) j CROSS JOIN uses u INDEXED BY uses_item
    ON u.provider = ? AND u.root = j.value WHERE u.line = 0`, J(roots), provider);
}

/** The full rows of some uses of one module's current line, by uid. */
export function rowsOf(q, module, line, uids) {
  return q(`SELECT u.uid AS uid, u.provider AS provider, u.item AS item, u.kind AS kind, u.rest AS rest FROM json_each(?) j CROSS JOIN uses u ON u.module = ? AND u.line = ? AND u.uid = j.value`, J(uids), module, line);
}

/** One module's place files on a line (a page from `after`, about `cap` bytes). */
export function placesOf(q, module, line, after = '', cap = 4 << 20) {
  const out = []; let bytes = 0; let next = null;
  for (;;) {
    const page = q('SELECT file, places FROM use_places INDEXED BY use_places_key WHERE module = ? AND line = ? AND file > ? ORDER BY file LIMIT 64', module, line, after);
    for (const r of page) { out.push(r); bytes += r.places.byteLength ?? r.places.length; after = r.file; if (bytes >= cap) { next = after; break; } }
    if (next || page.length < 64) break;
  }
  return { files: out, bytes, next };
}

/**
 * The merge swap, strategy A (apply the difference): the module's rows on the job's line become its current rows. Both lines'
 * identities and sums are read through the primary key (two ranges), compared here, and only the rows that differ are written
 * to the current line (and so to the reverse index), each by its key; the job's line is then deleted. Returns the counts and
 * the uids removed and changed (kept nowhere: the caller has them for the length of the call).
 */
export function mergeSwapDiff(q, module, pr) {
  const cur = new Map(q('SELECT uid, sum FROM uses WHERE module = ? AND line = 0', module).map((r) => [r.uid, r.sum]));
  const br = q('SELECT uid, sum FROM uses WHERE module = ? AND line = ?', module, pr);
  const on = new Set(br.map((r) => r.uid));
  const removed = [...cur.keys()].filter((u) => !on.has(u));
  const changed = br.filter((r) => cur.get(r.uid) !== r.sum).map((r) => r.uid);
  for (const u of removed) q('DELETE FROM uses WHERE module = ? AND line = 0 AND uid = ?', module, u);
  for (let a = 0; a < changed.length; a += 2000) {
    q(`INSERT OR REPLACE INTO uses (module, line, uid, provider, root, item, kind, rest, sum)
      SELECT b.module, 0, b.uid, b.provider, b.root, b.item, b.kind, b.rest, b.sum FROM json_each(?) j CROSS JOIN uses b ON b.module = ? AND b.line = ? AND b.uid = j.value`, JSON.stringify(changed.slice(a, a + 2000)), module, pr);
  }
  q('DELETE FROM uses WHERE module = ? AND line = ?', module, pr);
  const cf = new Map(q('SELECT id, file, sum FROM use_places INDEXED BY use_places_key WHERE module = ? AND line = 0', module).map((r) => [r.file, r]));
  const bf = q('SELECT id, file, sum FROM use_places INDEXED BY use_places_key WHERE module = ? AND line = ?', module, pr);
  const bnames = new Set(bf.map((r) => r.file));
  let filesReplaced = 0; let filesSame = 0;
  for (const [f, c] of cf) if (!bnames.has(f)) { q('DELETE FROM use_places WHERE id = ?', c.id); filesReplaced += 1; }
  for (const b of bf) {
    const c = cf.get(b.file);
    if (c && c.sum === b.sum) { q('DELETE FROM use_places WHERE id = ?', b.id); filesSame += 1; continue; }
    if (c) q('DELETE FROM use_places WHERE id = ?', c.id);
    q('UPDATE use_places SET line = 0 WHERE id = ?', b.id); filesReplaced += 1;
  }
  q('DELETE FROM uses_head WHERE module = ? AND line = 0', module);
  q('UPDATE uses_head SET line = 0 WHERE module = ? AND line = ?', module, pr);
  return { removed: removed.length, changed: changed.length, branchDeleted: br.length, filesReplaced, filesSame };
}

/** The merge swap, strategy B (re-key): the current rows deleted, the job's rows re-keyed to line 0. */
export function mergeSwapRekey(q, module, pr) {
  const a = q('DELETE FROM uses WHERE module = ? AND line = 0 RETURNING 1 AS x', module).length;
  const b = q('UPDATE uses SET line = 0 WHERE module = ? AND line = ? RETURNING 1 AS x', module, pr).length;
  const ids = q('SELECT id, line FROM use_places INDEXED BY use_places_key WHERE module = ? AND line IN (0, ?)', module, pr);
  let c = 0; let d = 0;
  for (const r of ids) if (r.line === 0) { q('DELETE FROM use_places WHERE id = ?', r.id); c += 1; }
  for (const r of ids) if (r.line !== 0) { q('UPDATE use_places SET line = 0 WHERE id = ?', r.id); d += 1; }
  q('DELETE FROM uses_head WHERE module = ? AND line = 0', module);
  q('UPDATE uses_head SET line = 0 WHERE module = ? AND line = ?', module, pr);
  return { currentDeleted: a, rekeyed: b, filesDeleted: c, filesRekeyed: d };
}

/** A job's line dropped (close). */
export function dropLine(q, module, line) {
  q('DELETE FROM uses WHERE module = ? AND line = ?', module, line);
  for (const r of q('SELECT id FROM use_places INDEXED BY use_places_key WHERE module = ? AND line = ?', module, line)) q('DELETE FROM use_places WHERE id = ?', r.id);
  q('DELETE FROM uses_head WHERE module = ? AND line = ?', module, line);
}

/** One fact appended: refused where its key is held (duplicate where the hash is the same); the state row it changes written. */
export function appendFact(q, { key, h, at, kind, actor, body, state = null }) {
  const had = q('SELECT h, seq FROM fact_keys WHERE key = ?', key)[0];
  if (had) return { seq: had.seq, duplicate: had.h === h, conflict: had.h !== h };
  const seq = q('INSERT INTO facts (key, at, kind, actor, body) VALUES (?, ?, ?, ?, ?) RETURNING seq', key, at, kind, actor, body)[0].seq;
  q('INSERT INTO fact_keys (key, h, seq, at) VALUES (?, ?, ?, ?)', key, h, seq, Date.parse(at) || 0);
  if (state) q('INSERT INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?) ON CONFLICT(part, key) DO UPDATE SET v = excluded.v', state.part, state.key, state.ord, state.v);
  q("INSERT OR REPLACE INTO meta (k, v) VALUES ('seq', ?)", seq);
  return { seq, duplicate: false };
}

/** The log cut at a saved state `upto`: the facts up to it deleted (a step of at most `most` rows); keys older than `keysBefore` dropped. */
export function cutLog(q, upto, { most = 20000, keysBefore = 0 } = {}) {
  const from = q('SELECT COALESCE(MIN(seq), 0) AS m FROM facts')[0].m;
  const to = Math.min(upto, from + most - 1);
  const n = q('DELETE FROM facts WHERE seq >= ? AND seq <= ? RETURNING 1 AS x', from, to).length;
  // the keys to drop are read through the index on seq and each deleted by its own key: no plan can make this a scan
  let k = 0;
  if (keysBefore) for (const r of q('SELECT key FROM fact_keys INDEXED BY fact_keys_seq WHERE seq < ? ORDER BY seq LIMIT ?', keysBefore, most)) { q('DELETE FROM fact_keys WHERE key = ?', r.key); k += 1; }
  q("INSERT OR REPLACE INTO meta (k, v) VALUES ('cut', ?)", to);
  return { facts: n, keys: k, done: to >= upto };
}

/** The saved state read whole (a cold start): every state row, parsed. */
export function loadState(q) {
  const rows = q("SELECT part, key, ord, v FROM state_rows ORDER BY part, ord");
  let bytes = 0; const parts = {};
  for (const r of rows) { bytes += r.v.length; (parts[r.part] ||= {})[r.key] = JSON.parse(r.v); }
  return { rows: rows.length, bytes, parts: Object.keys(parts).length };
}
