// The uses as plain rows, updated by key (piece 4, the owner's design of 13 Dec 2026: "usage records must be kept current and
// accurately reflect uses in the code as it evolves"). One row is one entry of a module's uses: module A uses item X of module
// B in this way, at these places (a use or mock, a place outside the standard that names a module, an order fault, a copy, a
// package), keyed by (module, line, key): `line` '' for the module's current rows, or the branch of an open job; `key` what
// the entry is apart from its places (usesrows.mjs entryKey). A push sends, for the job's line, only the rows that differ from
// what the line sees (the current rows with the line's own over them); a line row equal to the current one is not kept, and a
// use the job ended is a line row with no data. The merge makes the line's rows the current ones, by key, and deletes them; a
// close deletes them. A current entry is one row for each (provider, item) it names (rowNames: each module it names, with the
// item where it names one; `n` its place among them, a reader of the entry reading n 0), so the lookup of the users of an item
// is a plain index on (provider, item); an entry naming none, and a line's row, is one row with provider and item ''. Which
// modules have uses on a line is read from the rows' own key. An entry whose
// text is longer than a row holds (ROW_TEXT) is kept in numbered part rows under its key (`part` 0, 1, ...); one sent in
// pieces (a request holds at most ~1.8 MB) waits under its line's staging line until its last piece comes, and what an
// abandoned send left there goes at the module's next put on that line.
// Written against one query function `q(sql, ...params)`, so the object's SQL and node:sqlite (the tool's tests) run it alike.
import { cutText, digest, entryKey, rowNames } from './usesrows.mjs';

// (an object of before 15 Dec 2026 keeps its rows one an entry with a `use_names` table beside them: ARCH's step moves them,
// usesMoveStep, its old table renamed `use_keyed` first)
export const USE_TABLES = [
  'CREATE TABLE IF NOT EXISTS use_rows (module TEXT NOT NULL, line TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, part INTEGER NOT NULL, provider TEXT NOT NULL, item TEXT NOT NULL, kind TEXT NOT NULL, data TEXT, PRIMARY KEY (module, line, key, n, part)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS use_rows_provider ON use_rows (provider, item)',
];
export function useTablesInit(q) { for (const ddl of USE_TABLES) q(ddl); }

const MODULE = /^[a-z0-9-]{1,100}$/;
const KINDS = new Set(['use', 'mock', 'outside', 'order-fault', 'copy', 'package']);
const refuse = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
const list = (x) => (Array.isArray(x) ? x : typeof x === 'string' && x ? x.split(',') : []).map((y) => String(y).trim()).filter(Boolean);
const lineOf = (x) => {
  const l = x == null ? '' : String(x);
  if (l.length > 200) refuse('a line is a branch name of at most 200 characters');
  return l;
};
// a page: at most this many rows, and about this many bytes (`cap`, at most PAGE_MOST)
const ROWS_MOST = 5000;
const PAGE_BYTES = 400 * 1024;
const PAGE_MOST = 8 * 1024 * 1024;
const ASK = 40;
// the characters of rows' texts read at once for their digests (`keys`), which the answer does not carry
const KEYS_READ = 4 * 1024 * 1024;
const capOf = (cap) => Math.min(Number(cap) || PAGE_BYTES, PAGE_MOST);
const providerOf = (v) => (v && typeof v === 'object' && typeof v.provider === 'string' ? v.provider : null);

// ---- an entry's text, in one row or in parts ----

/** The characters of an entry's text one row holds: at most 3 bytes each, under the 2 MB a row. */
export const ROW_TEXT = 600 * 1024;
// the line a piece of an entry sent in pieces waits under, until its last piece comes
const staging = (line) => `${line}\u0001`;

// An entry on a line: { kind, data } (data its whole text, or null where the line ends the use), or undefined.
function readData(q, module, line, key) {
  const rows = q('SELECT part, kind, data FROM use_rows WHERE module = ? AND line = ? AND key = ? AND n = 0 ORDER BY part', module, line, key);
  if (!rows.length) return undefined;
  return { kind: rows[0].kind, data: rows[0].data == null ? null : rows.map((r) => r.data).join('') };
}

// An entry written on a line, its text in parts of ROW_TEXT where it is longer: on the current line once for each (provider,
// item) it names, elsewhere once.
function writeData(q, module, line, key, kind, data) {
  q('DELETE FROM use_rows WHERE module = ? AND line = ? AND key = ?', module, line, key);
  const parts = data == null ? [null] : cutText(data, ROW_TEXT);
  const names = line === '' && data != null ? rowNames({ k: kind, v: JSON.parse(data) }) : [];
  (names.length ? names : [{ name: '', item: null }]).forEach((x, n) => parts.forEach((d, i) => q('INSERT INTO use_rows (module, line, key, n, part, provider, item, kind, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', module, line, key, n, i, x.name, x.item ?? '', kind, d)));
}

// The modules with rows, read from the key a module at a time (each the first after the last), and whether one has rows on a
// line ('' the current rows; a staging line is no line of its own).
function* rowModules(q) {
  for (let m = q('SELECT module FROM use_rows ORDER BY module LIMIT 1')[0]?.module; m != null; m = q('SELECT module FROM use_rows WHERE module > ? ORDER BY module LIMIT 1', m)[0]?.module) yield m;
}
const hasRows = (q, module, line) => q('SELECT 1 AS x FROM use_rows WHERE module = ? AND line = ? LIMIT 1', module, line).length > 0;
// A module whose uses name nothing still has its uses known: one row with the empty key says so (kind 'none'), on a line
// where it has no other row; no read of entries reads it (each reads keys after '').
function mark(q, module, line) {
  if (q("SELECT 1 AS x FROM use_rows WHERE module = ? AND line = ? AND key <> '' LIMIT 1", module, line).length) q("DELETE FROM use_rows WHERE module = ? AND line = ? AND key = ''", module, line);
  else q("INSERT OR REPLACE INTO use_rows (module, line, key, n, part, provider, item, kind, data) VALUES (?, ?, '', 0, 0, '', '', 'none', NULL)", module, line);
}

const dropData = (q, module, line, key) => q('DELETE FROM use_rows WHERE module = ? AND line = ? AND key = ?', module, line, key);

// ---- writes ----

// One current entry written (or, with `data` null, deleted).
function putCurrent(q, module, key, kind, data) {
  const had = readData(q, module, '', key);
  if (had && had.data === data) return 0;
  if (data == null) { if (had) dropData(q, module, '', key); return had ? 1 : 0; }
  writeData(q, module, '', key, kind, data);
  return 1;
}

// A line's row: none where it says what the current row says; a row with no data where the current row is to go.
function putLine(q, module, line, key, kind, data) {
  const cur = readData(q, module, '', key);
  const had = readData(q, module, line, key);
  if ((cur ? cur.data : null) === data) {
    if (had) dropData(q, module, line, key);
    return had ? 1 : 0;
  }
  if (had && had.data === data) return 0;
  writeData(q, module, line, key, data == null ? cur.kind : kind, data);
  return 1;
}

/**
 * A push's rows of one module (`POST /uses/put`): `put` [{ key, k, v }] written and `del` [key] deleted on `line` (a job's
 * branch, or '' for the current rows: a merge's modules read at its commit). An entry too long for one request comes in
 * pieces of its text, { key, k, piece, of, text }, in order, each kept under the line's staging line until the last, which
 * writes the whole. Answers { written } (rows written or deleted).
 */
export function usesPut(q, { module, line, put = [], del = [] } = {}) {
  if (!MODULE.test(module || '')) refuse('name the module');
  const l = lineOf(line);
  if (!Array.isArray(put) || !Array.isArray(del)) refuse('put: [{ key, k, v }], del: [key]');
  let written = 0;
  for (const r of put) {
    if (!r || typeof r.key !== 'string' || !r.key || r.key.length > 64 || !KINDS.has(r.k)) refuse('a row is { key, k, v }, k one of use, mock, outside, order-fault, copy, package');
    let data = JSON.stringify(r.v ?? null);
    if (r.of != null) {
      if (!Number.isInteger(r.piece) || !Number.isInteger(r.of) || r.piece < 0 || r.piece >= r.of || typeof r.text !== 'string') refuse('a piece is { key, k, piece, of, text }');
      // an entry's first piece clears whatever an earlier send left of it, so a send begun again starts clean
      if (r.piece === 0) dropData(q, module, staging(l), r.key);
      if (r.piece < r.of - 1) { q("INSERT OR REPLACE INTO use_rows (module, line, key, n, part, provider, item, kind, data) VALUES (?, ?, ?, 0, ?, '', '', ?, ?)", module, staging(l), r.key, r.piece, r.k, r.text); continue; }
      const had = q('SELECT data FROM use_rows WHERE module = ? AND line = ? AND key = ? ORDER BY part', module, staging(l), r.key);
      // a last piece sent again once the store took the entry (its answer lost): nothing is held of it, and it is done
      if (!had.length) continue;
      if (had.length !== r.of - 1) refuse(`${r.key}: ${had.length} of its ${r.of - 1} earlier pieces are held; send the entry again from its first piece`);
      data = had.map((x) => x.data).join('') + r.text;
      dropData(q, module, staging(l), r.key);
      JSON.parse(data);
    }
    written += l ? putLine(q, module, l, r.key, r.k, data) : putCurrent(q, module, r.key, r.k, data);
  }
  for (const key of del) {
    if (typeof key !== 'string' || !key) refuse('del: [key]');
    if (!l) { written += putCurrent(q, module, key, null, null); continue; }
    if (q("SELECT 1 AS x FROM use_rows WHERE module = ? AND line = '' AND key = ? AND part = 0", module, key).length) written += putLine(q, module, l, key, null, null);
    else if (q('SELECT 1 AS x FROM use_rows WHERE module = ? AND line = ? AND key = ? AND part = 0', module, l, key).length) { dropData(q, module, l, key); written += 1; }
  }
  // what an earlier send left waiting of an entry this put does not go on with (a send abandoned) goes: an entry's pieces are
  // sent one after another, so one still on its way is named in this put
  q('DELETE FROM use_rows WHERE module = ? AND line = ? AND key NOT IN (SELECT value FROM json_each(?))', module, staging(l), JSON.stringify(put.filter((r) => r?.of != null).map((r) => r.key)));
  mark(q, module, l);
  return { written };
}

/** A merge (`POST /uses/merge`): the line's rows become the current ones, by key, and go; its modules have uses from then on. */
export function usesMerge(q, { line } = {}) {
  const l = lineOf(line);
  if (!l) refuse('name the line (the merged branch)');
  const modules = [...rowModules(q)].filter((m) => hasRows(q, m, l) || hasRows(q, m, staging(l)));
  let written = 0;
  for (const module of modules) {
    for (const { key } of q("SELECT key FROM use_rows WHERE module = ? AND line = ? AND n = 0 AND part = 0 AND key <> ''", module, l)) { const r = readData(q, module, l, key); written += putCurrent(q, module, key, r.kind, r.data); }
    for (const x of [l, staging(l)]) q('DELETE FROM use_rows WHERE module = ? AND line = ?', module, x);
    mark(q, module, '');
  }
  return { modules, written };
}

/** A module that left the module list (POST /merge): its rows on every line go. */
export const usesGone = (q, module) => q('DELETE FROM use_rows WHERE module = ?', module);

/** A close unmerged (`POST /uses/close`): the line's rows go. */
export function usesClose(q, { line } = {}) {
  const l = lineOf(line);
  if (!l) refuse('name the line (the closed branch)');
  const modules = [...rowModules(q)].filter((m) => hasRows(q, m, l) || hasRows(q, m, staging(l)));
  for (const module of modules) for (const x of [l, staging(l)]) q('DELETE FROM use_rows WHERE module = ? AND line = ?', module, x);
  return { modules };
}

// ---- reads ----

/**
 * Which modules have uses: { modules: module -> 1 (it has current rows), lines: line -> { module -> 1 } }, read from the rows'
 * key a module and a line at a time (no count is kept).
 */
export function usesHeld(q) {
  const modules = {}; const lines = {};
  for (const m of rowModules(q)) {
    for (let l = q('SELECT line FROM use_rows WHERE module = ? ORDER BY line LIMIT 1', m)[0]?.line; l != null; l = q('SELECT line FROM use_rows WHERE module = ? AND line > ? ORDER BY line LIMIT 1', m, l)[0]?.line) {
      if (l.endsWith('\u0001')) continue;
      if (l) (lines[l] ||= {})[m] = 1; else modules[m] = 1;
    }
  }
  return { modules, lines };
}

// One module's rows as `line` sees them (its current rows with the line's own over them), in key order after `after`: at most
// `n` read, those with no data (a use the line ended) left out; `last` the last key read. With `data`, each row's whole text,
// read a row at a time until they reach `budget` characters (one row at least), the rest left to the next read.
function viewOf(q, module, line, after, n, data = true, budget = Infinity) {
  const rows = line
    ? q(`SELECT key, ? AS src, kind, data IS NULL AS gone FROM use_rows WHERE module = ? AND line = ? AND key > ? AND n = 0 AND part = 0
        UNION ALL SELECT c.key, '' AS src, c.kind, 0 AS gone FROM use_rows c WHERE c.module = ? AND c.line = '' AND c.key > ? AND c.n = 0 AND c.part = 0
          AND NOT EXISTS (SELECT 1 FROM use_rows l WHERE l.module = c.module AND l.line = ? AND l.key = c.key)
        ORDER BY 1 LIMIT ?`, line, module, line, after, module, after, line, n)
    : q(`SELECT key, '' AS src, kind, data IS NULL AS gone FROM use_rows WHERE module = ? AND line = '' AND key > ? AND n = 0 AND part = 0 ORDER BY key LIMIT ?`, module, after, n);
  if (!data) return { rows: rows.filter((r) => !r.gone), last: rows.length ? rows[rows.length - 1].key : null, more: rows.length === n };
  const out = []; let used = 0; let last = null;
  for (const r of rows) {
    if (out.length && used >= budget) return { rows: out, last, more: true };
    last = r.key;
    if (r.gone) continue;
    const d = readData(q, module, r.src, r.key).data;
    out.push({ ...r, data: d }); used += d.length;
  }
  return { rows: out, last, more: rows.length === n };
}

const heldOn = (q, module, line) => hasRows(q, module, '') || (!!line && hasRows(q, module, line));

/**
 * Named modules' rows as `line` sees them (`GET /uses/of`), a page at a time: { rows: [{ module, key, k, v }], none (the
 * modules with no uses there), next (the cursor to read on from; null at the end) }. With `keys`, only each row's key and a
 * digest of its data, by module: { keys: module -> [[key, h]] } (what a push compares the module's rows with).
 */
export function usesOf(q, { modules, line, after, cap, keys = false } = {}) {
  const ms = [...new Set(list(modules))];
  if (!ms.length || ms.length > ASK || !ms.every((m) => MODULE.test(m))) refuse(`name 1 to ${ASK} modules (modules=a,b)`);
  const l = lineOf(line);
  const none = ms.filter((m) => !heldOn(q, m, l));
  const at = /^(\d+)\t(.*)$/s.exec(String(after ?? ''));
  let i = at ? Number(at[1]) : 0; let from = at ? at[2] : '';
  const bytes = capOf(cap); let used = 0; let count = 0;
  const rows = []; const out = {};
  const most = keys ? 8 * ROWS_MOST : ROWS_MOST;
  for (; i < ms.length; i += 1, from = '') {
    if (none.includes(ms[i])) continue;
    for (;;) {
      // a page ends once it holds its bytes or rows (one row at least): each read takes the rows' texts up to what is left
      if (count && (used >= bytes || count >= most)) return { ...(keys ? { keys: out } : { rows }), none, next: `${i}\t${from}` };
      const v = viewOf(q, ms[i], l, from, 256, true, keys ? KEYS_READ : bytes - used);
      for (const r of v.rows) {
        if (keys) (out[ms[i]] ||= []).push([r.key, digest([r.data])]);
        else rows.push({ module: ms[i], key: r.key, k: r.kind, v: JSON.parse(r.data) });
        used += keys ? r.key.length + 20 : r.data.length; count += 1;
      }
      if (v.last != null) from = v.last;
      if (!v.more) break;
    }
  }
  return { ...(keys ? { keys: out } : { rows }), none, next: null };
}

// Whether a row hands its provider on (a re-export, or an import of its module object), looked at in its text first.
function handsOn(k, data) {
  if (!data.includes('"re-export"') && !data.includes('"*"')) return false;
  const v = JSON.parse(data);
  return (k === 'use' || k === 'mock') && !!v && typeof v === 'object' && (v.type === 're-export' || (v.item === '*' && v.type === 'import'));
}
const UNDER_MOST = 12;
const SCAN_BYTES = 8 * 1024 * 1024;

/**
 * The current rows naming any of `names` (`GET /uses/users`): with `items`, a name that comes with an item counts only for
 * those items; with `under`, also for each item under one of those (the item, a member or a field of it: `Amount`,
 * `Amount.cents`, `Rooms#find`); with `kinds`, only those kinds; with `hands`, only the rows that hand their provider on.
 * A page at a time: { rows: [{ module, key, k, v }], next }. A row naming two of the names may come twice.
 */
export function usesUsers(q, { names, items, under, kinds, hands = false, after, cap } = {}) {
  const ns = [...new Set(list(names))];
  if (!ns.length || ns.length > ASK) refuse(`name 1 to ${ASK} modules (names=a,b)`);
  const is = [...new Set(list(items))];
  let us = [];
  if (typeof under === 'string' && under.trim().startsWith('[')) {
    try { us = JSON.parse(under); } catch { us = null; }
    if (!Array.isArray(us) || us.some((x) => typeof x !== 'string' || !x)) refuse('under: a JSON list of item names');
  } else us = list(under);
  us = [...new Set(us)];
  const ks = [...new Set(list(kinds))];
  if (us.length > UNDER_MOST) refuse(`at most ${UNDER_MOST} items to a question by under; ask again for the rest`);
  if (6 + is.length + 5 * us.length + ks.length > 100) refuse('too many items, items under and kinds to one question; ask again for the rest');
  const onlyHands = ['on', '1', 'true', true].includes(hands);
  const byItem = is.length || us.length
    ? ` AND (item = ''${is.length ? ` OR item IN (${is.map(() => '?').join(', ')})` : ''}${us.map(() => ' OR item = ? OR (item >= ? AND item < ?) OR (item >= ? AND item < ?)').join('')})` : '';
  const args = [...is, ...us.flatMap((u) => [u, `${u}.`, `${u}/`, `${u}#`, `${u}$`])];
  const sql = `SELECT item, module, key, kind FROM use_rows
    WHERE provider = ? AND line = '' AND part = 0 AND (item, module, key) > (?, ?, ?)${byItem}${ks.length ? ` AND kind IN (${ks.map(() => '?').join(', ')})` : ''}
    ORDER BY item, module, key LIMIT ?`;
  const at = /^(\d+)\t([^\t]*)\t([^\t]*)\t(.*)$/s.exec(String(after ?? ''));
  let i = at ? Number(at[1]) : 0; let from = at ? [at[2], at[3], at[4]] : ['', '', ''];
  const bytes = capOf(cap); let used = 0; let read = 0;
  const rows = [];
  for (; i < ns.length; i += 1, from = ['', '', '']) {
    for (;;) {
      const page = q(sql, ns[i], ...from, ...args, ...ks, 256);
      for (const r of page) {
        // a page ends once it holds its bytes or rows, or has read its scan (one row read at least): each row's text read alone
        if ((rows.length && (used >= bytes || rows.length >= ROWS_MOST)) || (onlyHands && read >= SCAN_BYTES)) return { rows, next: `${i}\t${from.join('\t')}` };
        const data = readData(q, r.module, '', r.key).data;
        read += data.length; from = [r.item, r.module, r.key];
        if (onlyHands && !handsOn(r.kind, data)) continue;
        rows.push({ module: r.module, key: r.key, k: r.kind, v: JSON.parse(data) });
        used += data.length;
      }
      if (page.length < 256) break;
    }
  }
  return { rows, next: null };
}

// ---- an older tool's read of a module's uses (GET /uses/module), answered from the rows ----
// An older tool reads a module's uses as a set: a header ({ keys, values: { module, providers }, lists: each list's count }) and
// its entries as rows { k, i (the entry's place in its list), v }, which it puts together again. Here each list's entries are
// in key order, the providers those its uses name. A page ends once it holds its bytes (one row at least), inside a module
// where it must (`next` 'm<module's index>.<row's index>', padded, so the older tool's check that a cursor moves on holds).
const LIST_OF = { use: 'uses', mock: 'uses', outside: 'outside', 'order-fault': 'orderFaults', copy: 'copies', package: 'packages' };
const OLD_KEYS = ['module', 'providers', 'uses', 'outside', 'orderFaults', 'copies', 'packages'];

export function usesModuleOld(q, { modules, after, cap, ids, branch } = {}) {
  if (['on', '1', 'true', true].includes(ids)) refuse('this store keeps the uses as plain rows now: an older tool\'s write of them is refused; take the version move', 410);
  const ms = [...new Set(list(modules))];
  if (!ms.length || ms.length > ASK) refuse(`name 1 to ${ASK} modules (modules=a,b)`);
  const l = lineOf(branch);
  const sets = {}; const none = []; const missing = []; const metas = {};
  for (const m of ms) {
    if (!heldOn(q, m, l)) { (l ? none : missing).push(m); continue; }
    const meta = [];
    for (let from = ''; ;) { const v = viewOf(q, m, l, from, 4096, false); meta.push(...v.rows); if (!v.more) break; from = v.last; }
    const lists = { uses: 0, outside: 0, orderFaults: 0, copies: 0, packages: 0 };
    for (const r of meta) lists[LIST_OF[r.kind]] += 1;
    // (the providers read from each use's own text)
    const providers = [...new Set(meta.filter((r) => r.kind === 'use' || r.kind === 'mock').map((r) => providerOf(JSON.parse(readData(q, m, r.src, r.key).data))).filter(Boolean))].sort();
    metas[m] = meta;
    sets[m] = { set: 'rows', complete: true, rows: meta.length, head: { keys: OLD_KEYS, values: { module: m, providers }, lists }, ...(l ? { of: hasRows(q, m, l) ? 'branch' : 'current' } : {}) };
  }
  const have = ms.filter((m) => sets[m]);
  const start = /^m(\d+)\.(\d+)$/.exec(String(after ?? ''));
  const bytes = capOf(cap); let used = 0;
  const rows = []; let next = null;
  let j = start ? Number(start[2]) : 0;
  outer: for (let x = start ? Number(start[1]) : 0; x < have.length; x += 1, j = 0) {
    const m = have[x]; const meta = metas[m]; const at = {};
    for (let y = 0; y < j && y < meta.length; y += 1) { const list = LIST_OF[meta[y].kind]; at[list] = (at[list] ?? -1) + 1; }
    for (; j < meta.length; j += 1) {
      if (rows.length && used >= bytes) { next = `m${String(x).padStart(4, '0')}.${String(j).padStart(8, '0')}`; break outer; }
      const r = meta[j]; const list = LIST_OF[r.kind];
      at[list] = (at[list] ?? -1) + 1;
      const d = readData(q, m, r.src, r.key).data;
      rows.push({ module: m, set: 'rows', row: { k: r.kind, i: at[list], v: JSON.parse(d) } });
      used += d.length;
    }
  }
  return { sets, rows, next, missing, ...(l ? { none } : {}) };
}

// ---- ARCH's step: each module's current set (or its rows one an entry) turned into plain rows, and the old tables dropped ----

// (`use_keyed`: an object's rows of before 15 Dec 2026, one an entry, renamed so by the worker's moveStart; `use_names` their lookup)
const SET_TABLES = ['uses_rows', 'uses_names', 'uses_heads', 'uses_current', 'uses_gone', 'use_keyed', 'use_names'];
const tablesHeld = (q) => new Set(q(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${SET_TABLES.map(() => '?').join(', ')})`, ...SET_TABLES).map((r) => r.name));
// the rows a set held that the move does not keep: the takes-in rows (the owner's "Decision: stop storing takes-in records",
// 9 Dec 2026), and places outside the standard that name no module (the owner's ruling, 14 Dec 2026: such a place tells no one)
const DROPPED_KIND = 'takes-in';
const unnamed = (row) => row?.k === 'outside' && !!row.v && typeof row.v === 'object' && !row.v.relabels
  && (!Array.isArray(row.v.mayRefer) || (row.v.mayRefer.length > 0 && row.v.mayRefer.every((m) => m === '*' || m === '^')));
export const MOVE_BUDGET = 20000;

// The first module (by name) still holding anything in the old tables, each asked by its own index's first column.
function nextSetModule(q, held) {
  const firsts = ['uses_heads', 'uses_rows', 'uses_current', 'uses_gone', 'use_keyed'].filter((t) => held.has(t))
    .flatMap((t) => q(`SELECT module FROM ${t} ORDER BY module LIMIT 1`)).map((r) => r.module).sort();
  return firsts[0] ?? null;
}

// A module's rows one an entry (an object of before 15 Dec 2026) written again as plain rows, each line's as it was (a piece
// still staged is not kept). Answers the rows read.
function keyedMove(q, module) {
  const rows = q('SELECT line, key, part, kind, data FROM use_keyed WHERE module = ? ORDER BY line, key, part', module);
  const lines = new Set();
  for (let i = 0; i < rows.length;) {
    const { line, key, kind } = rows[i];
    const data = [];
    for (; i < rows.length && rows[i].line === line && rows[i].key === key; i += 1) data.push(rows[i].data);
    if (line.endsWith('\u0001')) continue;
    lines.add(line);
    if (key) writeData(q, module, line, key, kind, data[0] == null ? null : data.join(''));
  }
  for (const line of lines) mark(q, module, line);
  return rows.length;
}

/**
 * One bounded step of turning the sets into plain rows: module by module (by name), its current set's entries written as its
 * current rows (an entry cut into parts put together again; a taken-in part and a place that names no module are not kept),
 * then every set row of the module — current, a branch's, one arriving — deleted, in this one transaction, until about
 * `budget` set rows are read (one module at least). Once no module holds any, the set tables are dropped. Answers { done,
 * modules (moved this step), rows (rows written) }.
 */
export function usesMoveStep(q, budget = MOVE_BUDGET) {
  useTablesInit(q);
  const held = tablesHeld(q);
  let modules = 0; let rows = 0; let read = 0;
  for (;;) {
    const module = nextSetModule(q, held);
    if (module == null) {
      for (const t of SET_TABLES) q(`DROP TABLE IF EXISTS ${t}`);
      return { done: true, modules, rows };
    }
    if (modules && read >= budget) return { done: false, modules, rows };
    if (held.has('use_keyed')) { const n = keyedMove(q, module); read += n; rows += n; }
    const sid = held.has('uses_current') ? q('SELECT sid FROM uses_current WHERE module = ?', module)[0]?.sid : null;
    if (sid) {
      const seen = new Map(); const parts = new Map();
      const add = (k, v) => {
        let key = entryKey(k, v);
        const n = seen.get(key) ?? 0; seen.set(key, n + 1);
        if (n) key = `${key}.${n}`;
        writeData(q, module, '', key, k, JSON.stringify(v));
        rows += 1;
      };
      for (let after = 0; ;) {
        const batch = q('SELECT id, kind, data FROM uses_rows WHERE module = ? AND sid = ? AND id > ? ORDER BY id LIMIT 512', module, sid, after);
        for (const r of batch) {
          read += 1;
          if (r.kind === DROPPED_KIND || !KINDS.has(r.kind)) continue;
          const row = JSON.parse(r.data);
          if (row.p == null) { if (!unnamed(row)) add(row.k, row.v); continue; }
          const id = `${row.k}|${row.i}`;
          const e = parts.get(id) ?? { n: row.n, f: row.f, ps: [] };
          e.ps[row.p] = row.v; parts.set(id, e);
          if (e.ps.filter((x) => x !== undefined).length === e.n) {
            parts.delete(id);
            const whole = { ...e.ps[0], [e.f]: e.ps.flatMap((x) => x[e.f]) };
            if (!unnamed({ k: row.k, v: whole })) add(row.k, whole);
          }
        }
        if (batch.length < 512) break;
        after = batch[batch.length - 1].id;
      }
      mark(q, module, '');
    }
    for (const t of SET_TABLES) if (held.has(t)) q(`DELETE FROM ${t} WHERE module = ?`, module);
    modules += 1;
  }
}
