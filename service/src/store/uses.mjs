// The uses and interface rows (design section 2: "uses", "interface"), in the row form of rows.mjs (useRows, ifaceRows).
// Uses, as the branch ref/to-the-rule-14dec kept them (service/src/useskeys.mjs): an entry's rows keyed by (module, line,
// key); line '' for the module's current rows, the job's pull request for its branch rows; a line holds only the entries that
// differ from the current ones (one row with data NULL where the branch ended a use). Interface: a module's current rows, and
// an open job's branch rows whole. Written against one query function q(sql, ...params) -> rows.
import { refuse } from './schema.mjs';
import { digest } from './rows.mjs';

const MODULE = /^[a-z0-9][a-z0-9-]{0,99}$/;
const KINDS = new Set(['use', 'mock', 'outside', 'order-fault', 'copy']);
export const checkModule = (m) => { if (typeof m !== 'string' || !MODULE.test(m)) refuse(`not a module name: ${JSON.stringify(m)}`); return m; };

// ---- one entry of uses: its rows on a line, in n order ----

const COLS = 'n, part, provider, item, kind, data';
const entryOn = (q, module, line, key) => q(`SELECT ${COLS} FROM uses WHERE module = ? AND line = ? AND key = ? ORDER BY n`, module, line, key);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const gone = (rows) => rows.length === 1 && rows[0].data == null;
function write(q, module, line, key, rows) {
  q('DELETE FROM uses WHERE module = ? AND line = ? AND key = ?', module, line, key);
  for (const r of rows) q('INSERT INTO uses (module, line, key, n, part, provider, item, kind, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', module, line, key, r.n, r.part, r.provider, r.item, r.kind, r.data);
}
const ENDED = (kind) => [{ n: 0, part: '', provider: '', item: '', kind, data: null }];

/** The digest of an entry's rows (GET /rows), the same for the tool, which compares its rows with the store's. */
export const entryDigest = (rows) => digest([JSON.stringify(rows.map((r) => [r.n, r.part, r.provider, r.item, r.kind, r.data]))]);

// An entry's rows as sent (rows.mjs useRows, with one key), checked and put in n order.
function entryRows(key, rows) {
  const out = rows.map((r) => {
    if (!Number.isInteger(r.n) || typeof r.part !== 'string' || typeof r.provider !== 'string' || !r.provider || typeof r.item !== 'string' || !KINDS.has(r.kind) || typeof r.data !== 'string') {
      refuse(`a uses row is { key, n, part, provider, item, kind, data } (rows.mjs useRows): ${key}`);
    }
    return { n: r.n, part: r.part, provider: r.provider, item: r.item, kind: r.kind, data: r.data };
  }).sort((a, b) => a.n - b.n);
  if (new Set(out.map((r) => r.n)).size !== out.length) refuse(`${key}: two rows with the same n`);
  return out;
}

/**
 * A module's uses on a line changed: `put` (rows.mjs useRows rows, each with its key) written entry by entry, `del` [key]
 * deleted, against what the line sees (the current rows with the line's own over them). Answers the entries written.
 */
export function usesPut(q, module, line, { put = [], del = [] } = {}) {
  if (!Array.isArray(put) || !Array.isArray(del)) refuse('uses: { put: [row], del: [key] }');
  const byKey = new Map();
  for (const r of put) {
    if (!r || typeof r.key !== 'string' || !r.key || r.key.length > 200) refuse('a uses row names its key');
    if (!byKey.has(r.key)) byKey.set(r.key, []);
    byKey.get(r.key).push(r);
  }
  let written = 0;
  const change = (key, rows) => {
    const cur = entryOn(q, module, '', key);
    if (!line) {
      if (rows == null) { if (cur.length) { q("DELETE FROM uses WHERE module = ? AND line = '' AND key = ?", module, key); written += 1; } return; }
      if (!same(cur, rows)) { write(q, module, '', key, rows); written += 1; }
      return;
    }
    const had = entryOn(q, module, line, key);
    const want = rows == null ? (cur.length ? ENDED(cur[0].kind) : []) : same(cur, rows) ? [] : rows;
    if (same(had, want)) return;
    if (want.length) write(q, module, line, key, want); else q('DELETE FROM uses WHERE module = ? AND line = ? AND key = ?', module, line, key);
    written += 1;
  };
  for (const [key, rows] of byKey) change(key, entryRows(key, rows));
  for (const key of del) { if (typeof key !== 'string' || !key) refuse('uses del: [key]'); change(key, null); }
  return written;
}

// ---- interface ----

/**
 * A module's interface rows on a line changed: `put` [{ item, part, data }] (rows.mjs ifaceRows), `del` [{ item, part }].
 * On a job's line the rows are the branch's whole interface. Answers the rows written or deleted.
 */
export function ifacePut(q, module, line, { put = [], del = [] } = {}) {
  if (!Array.isArray(put) || !Array.isArray(del)) refuse('interface: { put: [{ item, part, data }], del: [{ item, part }] }');
  const one = (r) => { if (!r || typeof r.item !== 'string' || !r.item || typeof r.part !== 'string') refuse('an interface row is { item, part, data } (rows.mjs ifaceRows)'); };
  let written = 0;
  for (const r of put) {
    one(r);
    if (r.data != null && typeof r.data !== 'string') refuse('an interface row\'s data is a string or null');
    const had = q('SELECT data FROM interface WHERE module = ? AND line = ? AND item = ? AND part = ?', module, line, r.item, r.part)[0];
    if (had && had.data === (r.data ?? null)) continue;
    q('INSERT INTO interface (module, line, item, part, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT(module, line, item, part) DO UPDATE SET data = excluded.data', module, line, r.item, r.part, r.data ?? null);
    written += 1;
  }
  for (const r of del) { one(r); written += q('DELETE FROM interface WHERE module = ? AND line = ? AND item = ? AND part = ? RETURNING 1 AS x', module, line, r.item, r.part).length; }
  return written;
}

/** A line's rows (uses and interface) deleted: a job's merge or close. */
export function lineGone(q, line) {
  q('DELETE FROM uses WHERE line = ?', line);
  q('DELETE FROM interface WHERE line = ?', line);
}

/** Every row of a module that left the list. */
export function moduleRowsGone(q, module) {
  q('DELETE FROM uses WHERE module = ?', module);
  q('DELETE FROM interface WHERE module = ?', module);
}

// ---- reads ----

/**
 * The lookup told.mjs reads (design section 3, the store's one step, part 2), over the current rows of every module and the
 * branch rows of every open job: naming(provider, item), the rows whose provider is that module and whose item is that item
 * or one under it (`item.`, `item#`); content(provider), the rows that read that module's files by path or start its
 * program (part 'files', rows.mjs). Each row: { module, line, key, n, part, provider, item, kind, data }.
 */
export function lookup(q) {
  const lines = new Set(['', ...q('SELECT pr FROM jobs').map((r) => r.pr)]);
  const keep = (rows) => rows.filter((r) => lines.has(r.line));
  return {
    naming(provider, item) {
      return keep(q(`SELECT module, line, key, ${COLS} FROM uses
        WHERE provider = ? AND data IS NOT NULL AND (item = ? OR (item >= ? AND item < ?) OR (item >= ? AND item < ?))
        ORDER BY module, line, key, n`, provider, item, `${item}.`, `${item}/`, `${item}#`, `${item}$`));
    },
    content(provider) {
      return keep(q(`SELECT module, line, key, ${COLS} FROM uses WHERE provider = ? AND part = 'files' AND data IS NOT NULL ORDER BY module, line, key, n`, provider));
    },
  };
}

/**
 * The providers a module uses directly, as `line` sees its rows (its current rows with the line's own over them): every
 * module a use, mock, copy or place outside the standard names, but itself (requirement 18). Order faults are not uses.
 */
export function directProviders(q, module, line = '') {
  const rows = line
    ? q(`SELECT provider FROM uses WHERE module = ? AND line = ? AND data IS NOT NULL AND kind <> 'order-fault'
         UNION SELECT c.provider FROM uses c WHERE c.module = ? AND c.line = '' AND c.kind <> 'order-fault'
           AND NOT EXISTS (SELECT 1 FROM uses l WHERE l.module = c.module AND l.line = ? AND l.key = c.key)`, module, line, module, line)
    : q("SELECT DISTINCT provider FROM uses WHERE module = ? AND line = '' AND kind <> 'order-fault'", module);
  return [...new Set(rows.map((r) => r.provider).filter((p) => p && p !== module))].sort();
}

/**
 * A module's rows on a line, for the sender to compare with (GET /rows): its uses entries as [key, digest] (digest null for
 * an ended use on a line) and its interface rows as [item, part, digest of data] (null data: null), a page at a time
 * (`after` the cursor `next` gave).
 */
export function rowsOf(q, module, line = '', { after = '', limit = 2000 } = {}) {
  const n = Math.min(Math.max(Number(limit) || 2000, 1), 5000);
  const [ua = '', ia = ''] = String(after || '').split('\u0001');
  const keys = q('SELECT DISTINCT key FROM uses WHERE module = ? AND line = ? AND key > ? ORDER BY key LIMIT ?', module, line, ua, n)
    .map(({ key }) => { const rows = entryOn(q, module, line, key); return [key, gone(rows) ? null : entryDigest(rows)]; });
  const [ai = '', ap = ''] = ia.split('\u0000');
  const iface = q('SELECT item, part, data FROM interface WHERE module = ? AND line = ? AND (item > ? OR (item = ? AND part > ?)) ORDER BY item, part LIMIT ?', module, line, ai, ai, ap, n)
    .map((r) => [r.item, r.part, r.data == null ? null : digest([r.data])]);
  const more = keys.length === n || iface.length === n;
  const last = `${keys.length ? keys[keys.length - 1][0] : ua}\u0001${iface.length ? `${iface[iface.length - 1][0]}\u0000${iface[iface.length - 1][1]}` : ia}`;
  return { uses: keys, interface: iface, next: more ? last : null };
}

/**
 * A job's branch interface against the module's current one (preflight): [{ item, part, was, now }], each part that differs
 * (was null: not in the current rows; now null: not on the branch). None where the branch has no interface rows (not pushed).
 */
export function ifaceDiff(q, module, line) {
  const br = q('SELECT item, part, data FROM interface WHERE module = ? AND line = ?', module, line);
  if (!br.length) return [];
  const cur = q("SELECT item, part, data FROM interface WHERE module = ? AND line = ''", module);
  const k = (r) => `${r.item}\u0000${r.part}`;
  const b = new Map(br.map((r) => [k(r), r])); const c = new Map(cur.map((r) => [k(r), r]));
  const out = [];
  for (const key of new Set([...b.keys(), ...c.keys()])) {
    const x = c.get(key); const y = b.get(key);
    if (x && y && x.data === y.data) continue;
    const r = x || y;
    out.push({ item: r.item, part: r.part, was: x ? x.data : null, now: y ? y.data : null, in_was: !!x, in_now: !!y });
  }
  return out.sort((p, r) => (k(p) < k(r) ? -1 : 1));
}
