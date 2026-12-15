// The uses and interface rows (design section 2: "uses", "interface"), in the row form of rows.mjs (useRows, ifaceRows).
// Uses: an entry's rows keyed by (module, line, key); line '' for the module's current rows, the job's pull request for its
// branch rows. Both uses and interface rows of a branch are held whole: the branch's own rows, which a push replaces where
// they differ (the sender compares digests of the branch's stored rows, GET /rows with its line). A job that has not pushed
// has no branch rows; its readers then read the module's current rows (pushed()). Written against one query function q(sql, ...params) -> rows.
import { refuse } from './schema.mjs';
import { digest, unpacked } from './rows.mjs';

const MODULE = /^[a-z0-9][a-z0-9-]*$/;
const KINDS = new Set(['use', 'mock', 'outside', 'order-fault', 'copy']);
export const checkModule = (m) => { if (typeof m !== 'string' || !MODULE.test(m)) refuse(`not a module name: ${JSON.stringify(m)}`); return m; };

// ---- one entry of uses: its rows on a line, in n order ----

const COLS = 'n, part, provider, item, kind, data';
const entryOn = (q, module, line, key) => q(`SELECT ${COLS} FROM uses WHERE module = ? AND line = ? AND key = ? ORDER BY n`, module, line, key);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function write(q, module, line, key, rows) {
  q('DELETE FROM uses WHERE module = ? AND line = ? AND key = ?', module, line, key);
  for (const r of rows) q('INSERT INTO uses (module, line, key, n, part, provider, item, kind, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', module, line, key, r.n, r.part, r.provider, r.item, r.kind, r.data);
}

/** The digest of an entry's rows (GET /rows), the same for the tool, which compares its rows with the store's. */
export const entryDigest = (rows) => digest([JSON.stringify(rows.map((r) => [r.n, r.part, r.provider, r.item, r.kind, r.data]))]);

// An entry's rows as sent (rows.mjs useRows, with one key), checked and put in n order.
function entryRows(key, rows) {
  const out = rows.map((r) => {
    if (!Number.isInteger(r.n) || typeof r.part !== 'string' || typeof r.provider !== 'string' || !r.provider || typeof r.item !== 'string' || !KINDS.has(r.kind) || (r.n === 0 ? typeof r.data !== 'string' : r.data != null)) {
      refuse(`a uses row is { key, n, part, provider, item, kind, data }, data on its first row only (rows.mjs useRows): ${key}`);
    }
    return { n: r.n, part: r.part, provider: r.provider, item: r.item, kind: r.kind, data: r.n === 0 ? r.data : null };
  }).sort((a, b) => a.n - b.n);
  if (new Set(out.map((r) => r.n)).size !== out.length) refuse(`${key}: two rows with the same n`);
  return out;
}

/**
 * A module's uses on a line changed: `put` (rows.mjs useRows rows, each with its key) written entry by entry, `del` [key]
 * deleted, against that line's own rows. Answers the entries written or deleted.
 */
export function usesPut(q, module, line, { put = [], del = [] } = {}) {
  if (!Array.isArray(put) || !Array.isArray(del)) refuse('uses: { put: [row], del: [key] }');
  const byKey = new Map();
  for (const r of put) {
    if (!r || typeof r.key !== 'string' || !r.key) refuse('a uses row names its key');
    if (!byKey.has(r.key)) byKey.set(r.key, []);
    byKey.get(r.key).push(r);
  }
  let written = 0;
  const change = (key, rows) => {
    const had = entryOn(q, module, line, key);
    if (rows == null) { if (had.length) { q('DELETE FROM uses WHERE module = ? AND line = ? AND key = ?', module, line, key); written += 1; } return; }
    if (!same(had, rows)) { write(q, module, line, key, rows); written += 1; }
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
 * program (part 'files'); module(provider), the rows that name that module as a module (part 'module', rows.mjs). Each row:
 * { module, line, key, n, part, provider, item, kind, data }, `data` its entry's, which only the entry's first row holds.
 */
export function lookup(q) {
  const lines = new Set(['', ...q('SELECT pr FROM jobs').map((r) => r.pr)]);
  const keep = (rows) => rows.filter((r) => lines.has(r.line));
  const cols = `u.module, u.line, u.key, u.n, u.part, u.provider, u.item, u.kind,
    CASE WHEN u.n = 0 THEN u.data ELSE (SELECT d.data FROM uses d WHERE d.module = u.module AND d.line = u.line AND d.key = u.key AND d.n = 0) END AS data`;
  return {
    naming(provider, item) {
      return keep(q(`SELECT ${cols} FROM uses u
        WHERE u.provider = ? AND (u.item = ? OR (u.item >= ? AND u.item < ?) OR (u.item >= ? AND u.item < ?))
        ORDER BY u.module, u.line, u.key, u.n`, provider, item, `${item}.`, `${item}/`, `${item}#`, `${item}$`));
    },
    content(provider) {
      return keep(q(`SELECT ${cols} FROM uses u WHERE u.provider = ? AND u.part = 'files' ORDER BY u.module, u.line, u.key, u.n`, provider));
    },
    module(provider) {
      return keep(q(`SELECT ${cols} FROM uses u WHERE u.provider = ? AND u.part = 'module' ORDER BY u.module, u.line, u.key, u.n`, provider));
    },
  };
}

/** Whether a job's line holds rows of its own (it has pushed): any uses or interface row on it. */
export const pushed = (q, module, line) => !!line && (q('SELECT 1 AS x FROM uses WHERE module = ? AND line = ? LIMIT 1', module, line).length > 0
  || q('SELECT 1 AS x FROM interface WHERE module = ? AND line = ? LIMIT 1', module, line).length > 0);

/**
 * The providers a module uses directly, by the branch's rows where its job has pushed, else by its current rows: every
 * module a use, mock, copy or place outside the standard names, but itself (requirement 18). Order faults are not uses.
 */
export function directProviders(q, module, line = '') {
  const l = pushed(q, module, line) ? line : '';
  const rows = q("SELECT DISTINCT provider FROM uses WHERE module = ? AND line = ? AND kind <> 'order-fault'", module, l);
  return [...new Set(rows.map((r) => r.provider).filter((p) => p && p !== module))].sort();
}

/**
 * A module's own rows on a line, for the sender to compare with (GET /rows): its uses entries as [key, digest] and its interface rows as [item, part, digest of data] (null data: null), a page at a time
 * (`after` the cursor `next` gave).
 */
export function rowsOf(q, module, line = '', { after = '', limit = 2000 } = {}) {
  const n = Math.min(Math.max(Number(limit) || 2000, 1), 5000);
  const [ua = '', ia = ''] = String(after || '').split('\u0001');
  const keys = q('SELECT DISTINCT key FROM uses WHERE module = ? AND line = ? AND key > ? ORDER BY key LIMIT ?', module, line, ua, n)
    .map(({ key }) => [key, entryDigest(entryOn(q, module, line, key))]);
  const [ai = '', ap = ''] = ia.split('\u0000');
  const iface = q('SELECT item, part, data FROM interface WHERE module = ? AND line = ? AND (item > ? OR (item = ? AND part > ?)) ORDER BY item, part LIMIT ?', module, line, ai, ai, ap, n)
    .map((r) => [r.item, r.part, r.data == null ? null : digest([r.data])]);
  const more = keys.length === n || iface.length === n;
  const last = `${keys.length ? keys[keys.length - 1][0] : ua}\u0001${iface.length ? `${iface[iface.length - 1][0]}\u0000${iface[iface.length - 1][1]}` : ia}`;
  return { uses: keys, interface: iface, next: more ? last : null };
}

/**
 * A job's branch interface against the module's current one (preflight): [{ item, part, was, now }], each part that differs
 * and is not a pure addition (ifaceDiffOf). None where the branch has no interface rows (not pushed). The rows hold only the
 * parts of an item's means that tell (tool/lib/notice/iface.mjs: no code digest, no constant's value), so a change to those
 * alone shows nothing.
 */
export function ifaceDiff(q, module, line) {
  const br = q('SELECT item, part, data FROM interface WHERE module = ? AND line = ?', module, line);
  if (!br.length) return [];
  return ifaceDiffOf(q("SELECT item, part, data FROM interface WHERE module = ? AND line = ''", module), br);
}

const parsed = (data) => { try { return unpacked(JSON.parse(data)); } catch { return null; } };

/** The items whose change can be member by member, each member a row of its own (rows.mjs ifaceRows). */
const MEMBERED = new Set(['kind', 'handle kind', 'class']);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const OBJ_KEYS = (o) => Object.keys(o).filter((k) => k !== 'props').sort();

/**
 * Whether written form `now` is `was` with members dropped from the objects it takes, at any depth of its parameters,
 * lists, unions and objects, and nothing else (a member's own form the same or itself only dropping members; a function
 * form the same): every value it took it still takes. `drop` is set where a member was dropped.
 */
function dropsOnly(was, now, drop) {
  if (same(was, now)) return true;
  if (Array.isArray(was) || Array.isArray(now)) return Array.isArray(was) && Array.isArray(now) && was.length === now.length && was.every((x, i) => dropsOnly(x, now[i], drop));
  if (!isObj(was) || !isObj(now) || was.k !== now.k || was.k === 'fn') return false;
  if (was.k === 'obj') {
    if (!isObj(was.props) || !isObj(now.props) || !same(OBJ_KEYS(was), OBJ_KEYS(now)) || OBJ_KEYS(was).some((k) => !same(was[k], now[k]))) return false;
    for (const [x, q] of Object.entries(now.props)) {
      const p = was.props[x];
      if (!isObj(p) || !isObj(q) || !!p.opt !== !!q.opt || !!p.ro !== !!q.ro || !same(Object.keys(p).filter((k) => k !== 't').sort(), Object.keys(q).filter((k) => k !== 't').sort()) || !dropsOnly(p.t, q.t, drop)) return false;
    }
    if (Object.keys(was.props).some((x) => !(x in now.props))) drop.dropped = true;
    return true;
  }
  const keys = [...new Set([...Object.keys(was), ...Object.keys(now)])];
  return keys.every((k) => (k in was) === (k in now) && dropsOnly(was[k], now[k], drop));
}

/** Whether written form `now` is `was` with members added to the plain objects it hands back, and nothing else (notice.mjs addsOnly). */
function addsOnly(was, now) {
  if (same(was ?? null, now ?? null)) return true;
  if (!isObj(was) || !isObj(now) || was.k !== now.k) return false;
  if (was.k === 'obj') {
    return isObj(was.props) && isObj(now.props) && was.name === now.name && same(was.index ?? null, now.index ?? null) && same(was.calls ?? null, now.calls ?? null)
      && Object.entries(was.props).every(([x, p]) => { const q = now.props[x]; return !!q && !!p.opt === !!q.opt && !!p.ro === !!q.ro && addsOnly(p.t, q.t); });
  }
  if (was.k === 'union') return Array.isArray(was.of) && Array.isArray(now.of) && was.of.length === now.of.length && was.of.every((x, i) => addsOnly(x, now.of[i]));
  if (was.k === 'arr' || was.k === 'promise') return !!was.ro === !!now.ro && addsOnly(was.of, now.of);
  return false;
}

/**
 * The "asks less" mark of the merge (tool/lib/mergeread.mjs changedParts; design part 2, section 7, point 3: "unless it only
 * asks less of what it took (... a member dropped)"), as far as an item's interface rows can show it: an item that is not
 * changed member by member, whose record before (`was`) and on the branch (`now`) differ only in what it accepts, now
 * that with members dropped, and in what it hands back only by members added (requirement 24: an addition is no change).
 * Rows compared as written cannot tell everything the merge's comparison of the code can: where they cannot show it, the
 * item is not marked, and the preflight warns of more than the merge would tell.
 */
export function asksLessOf(wasData, nowData) {
  const was = parsed(wasData); const now = parsed(nowData);
  if (!isObj(was) || !isObj(now) || was.kind !== now.kind || MEMBERED.has(now.kind)) return false;
  const keys = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => k !== 'accepts' && k !== 'handsBack');
  if (keys.some((k) => !same(was[k] ?? null, now[k] ?? null)) || !addsOnly(was.handsBack, now.handsBack)) return false;
  const drop = { dropped: false };
  return dropsOnly(was.accepts ?? null, now.accepts ?? null, drop) && drop.dropped;
}
/** An item's record with its members left out: a kind's or class's members, or a handle kind's methods, each a row of its own (rows.mjs ifaceRows). */
const withoutMembers = (rec) => {
  if (!rec || typeof rec !== 'object') return rec;
  const out = { ...rec };
  const strip = (f) => (f && typeof f === 'object' && f.k === 'obj' && f.props && typeof f.props === 'object' ? { ...f, props: 'each a row of its own' } : f);
  if (rec.kind === 'kind') { out.accepts = strip(rec.accepts); out.handsBack = strip(rec.handsBack); }
  else if (rec.kind === 'class') out.handsBack = strip(rec.handsBack);
  else if (rec.kind === 'handle kind' && rec.handsBack?.k === 'names') out.handsBack = { k: 'names' };
  return out;
};

/**
 * The comparison of ifaceDiff, of two lists of interface rows ({ item, part, data }): the current, then the branch's. Each
 * part that differs, but a pure addition (requirement 24: an addition tells no one; the design's push step: the preflight
 * shows what a merge would change and whom it would tell), which the rows tell apart part by part: an item, or a member
 * that is optional, the current rows do not hold; and an item's own row that differs only in its members, each a row of
 * its own (rows.mjs ifaceRows) compared there. A required member, or a handle kind's method, the current rows do not hold
 * is a change. What remains is a warning: a widening, or the same thing written differently, inside a part's form, which
 * rows compared as written cannot tell apart from a change that tells.
 */
export function ifaceDiffOf(cur, br) {
  const k = (r) => `${r.item}\u0000${r.part}`;
  const b = new Map(br.map((r) => [k(r), r])); const c = new Map(cur.map((r) => [k(r), r]));
  const held = new Set(cur.map((r) => r.item));
  const out = [];
  for (const key of new Set([...b.keys(), ...c.keys()])) {
    const x = c.get(key); const y = b.get(key);
    if (x && y && (x.data ?? null) === (y.data ?? null)) continue;
    const r = x || y;
    if (!x && (!held.has(r.item) || (r.part !== '' && y.data != null && parsed(y.data)?.opt))) continue;
    if (x && y && r.part === '') {
      const was = parsed(x.data); const now = parsed(y.data);
      if (was && now && JSON.stringify(withoutMembers(was)) === JSON.stringify(withoutMembers(now))) continue;
    }
    out.push({ item: r.item, part: r.part, was: x ? x.data : null, now: y ? y.data : null, in_was: !!x, in_now: !!y });
  }
  return out.sort((p, r) => (k(p) < k(r) ? -1 : 1));
}
