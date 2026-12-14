// The uses data as a targeted reference index (the owner's Decision C, 6 Dec 2026; process/research/uses-store-targeted-06dec.md).
// A module's uses file (tool/lib/usesfile.mjs) is split into small rows, one per entry of its lists — each reference to a
// provider's item with its places (`use`, or `mock` where a test replaces the member), each place outside the standard
// (`outside`, with its mayRefer), each order fault, copy, package and taken-in part — and a small header holding the rest
// (its module, written, providers and its key order). From the header and the rows the file is put together again exactly:
// `reassemble` gives back the very object, so the tool's writer (usesText) writes the very text. Rows are sent in bounded
// slices (several providers' rows to a slice, one provider's spread over several where it is large), so no module is too
// large to hold: each slice stays well under the service's one-event limit. Pure: shared by the tool (which splits and
// sends) and the state service (which indexes and answers). No Node or Worker facility is used here.

/** The lists of a uses file that become rows, and the kind of row each entry becomes. */
export const LISTS = { uses: 'use', outside: 'outside', orderFaults: 'order-fault', copies: 'copy', packages: 'package', takesIn: 'takes-in' };
const LIST_OF = { use: 'uses', mock: 'uses', outside: 'outside', 'order-fault': 'orderFaults', copy: 'copies', package: 'packages', 'takes-in': 'takesIn' };
export const ROW_KINDS = Object.keys(LIST_OF);

/** A row's JSON stays under this; an entry larger than it is cut into parts along its longest list (a use's `where`). */
export const ROW_MAX = 16 * 1024;
/** The rows one slice carries, in JSON bytes: well under the service's one-event limit (256 KB). */
export const SLICE_MAX = 96 * 1024;

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const size = (x) => JSON.stringify(x).length;

/** An entry cut into parts along its longest list field, each part's JSON under ROW_MAX where the field allows. */
function parts(v) {
  if (!isObj(v) || size(v) <= ROW_MAX) return null;
  const f = Object.keys(v).filter((k) => Array.isArray(v[k]) && v[k].length > 1).sort((a, b) => size(v[b]) - size(v[a]))[0];
  if (!f) return null;
  const rest = size({ ...v, [f]: [] });
  const out = [];
  let cur = [];
  let n = rest;
  for (const x of v[f]) {
    const s = size(x) + 1;
    if (cur.length && n + s > ROW_MAX) { out.push(cur); cur = []; n = rest; }
    cur.push(x); n += s;
  }
  if (cur.length) out.push(cur);
  return out.length > 1 ? { f, chunks: out } : null;
}

/**
 * A uses file's header and rows. The header: { keys (the file's keys in order), values (every key not a list of LISTS),
 * lists (each list's length) }. Each row: { k: its kind, i: its place in its list, v: the entry as the file holds it }, and
 * where an entry is cut into parts, { p: the part, n: how many, f: the list field cut }, `v` holding that part of it.
 */
export function usesRows(data) {
  if (!isObj(data)) throw new Error('a uses file is a JSON object');
  const head = { keys: Object.keys(data), values: {}, lists: {} };
  const rows = [];
  for (const key of head.keys) {
    const v = data[key];
    if (!(key in LISTS) || !Array.isArray(v)) { head.values[key] = v; continue; }
    head.lists[key] = v.length;
    v.forEach((x, i) => {
      const k = key === 'uses' && isObj(x) && x.type === 'mock' ? 'mock' : LISTS[key];
      const cut = parts(x);
      if (!cut) { rows.push({ k, i, v: x }); return; }
      cut.chunks.forEach((c, p) => rows.push({ k, i, p, n: cut.chunks.length, f: cut.f, v: { ...x, [cut.f]: c } }));
    });
  }
  return { head, rows };
}

/** The uses file again, from its header and every one of its rows (in any order); throws where a row is missing. */
export function reassemble(head, rows) {
  const lists = Object.fromEntries(Object.entries(head.lists || {}).map(([k, n]) => [k, new Array(n)]));
  const cut = new Map();
  for (const r of rows) {
    const key = LIST_OF[r.k];
    if (!key || !lists[key] || !Number.isInteger(r.i) || r.i < 0 || r.i >= lists[key].length) throw new Error(`a row out of place: ${r.k} ${r.i}`);
    if (r.p == null) { lists[key][r.i] = { v: r.v }; continue; }
    const id = `${key}|${r.i}`;
    if (!cut.has(id)) cut.set(id, { key, i: r.i, n: r.n, f: r.f, ps: [] });
    cut.get(id).ps[r.p] = r.v;
  }
  for (const c of cut.values()) {
    for (let p = 0; p < Math.max(c.n, c.ps.length); p++) if (c.ps[p] === undefined || c.ps.length !== c.n) throw new Error(`a part of ${c.key} ${c.i} is missing`);
    lists[c.key][c.i] = { v: { ...c.ps[0], [c.f]: c.ps.flatMap((x) => x[c.f]) } };
  }
  const data = {};
  for (const k of head.keys || []) {
    if (k in (head.values || {})) { data[k] = head.values[k]; continue; }
    const l = lists[k];
    if (!l) throw new Error(`no value for ${k}`);
    for (let i = 0; i < l.length; i++) if (l[i] === undefined) throw new Error(`${k} ${i} is missing`);
    data[k] = l.map((x) => x.v);
  }
  return data;
}

/**
 * The modules a row names, each with the provider's item where it names one: what the index is looked up by. A use or mock:
 * its provider (and item), and the middle module it came through; a copy: its provider; a taken-in part: its provider; an
 * order fault: its provider, its module and its mayRefer; a place outside the standard: the modules its mayRefer names (not
 * the `^` and `*` an earlier tool wrote for a place that names none: such a place is looked up by no name, the owner's ruling
 * of 14 Dec 2026) and the provider of the kind it relabels.
 */
export function rowNames(row) {
  const v = row?.v;
  const out = new Map();
  const add = (name, item = null) => { if (typeof name === 'string' && name && !out.has(`${name}|${item ?? ''}`)) out.set(`${name}|${item ?? ''}`, { name, item: typeof item === 'string' ? item : null }); };
  if (row?.k === 'order-fault' && typeof v === 'string') { add(v); return [...out.values()]; }
  if (!isObj(v)) return [];
  switch (row.k) {
    case 'use': case 'mock':
      add(v.provider, v.item);
      if (isObj(v.route)) add(v.route.via, v.route.item);
      break;
    case 'copy': add(v.provider, v.item); break;
    case 'takes-in': add(v.provider, v.providerItem); break;
    case 'order-fault':
      add(v.provider, v.item); add(v.module);
      for (const m of Array.isArray(v.mayRefer) ? v.mayRefer : []) add(String(m));
      break;
    case 'outside':
      for (const m of Array.isArray(v.mayRefer) ? v.mayRefer : []) if (m !== '*' && m !== '^') add(String(m));
      if (isObj(v.relabels)) add(v.relabels.provider, v.relabels.item);
      break;
    default:
  }
  return [...out.values()];
}

/** The rows in slices of at most SLICE_MAX JSON bytes, each provider's rows together (and kept in order) where they fit. */
export function usesSlices(rows) {
  const group = (r) => rowNames(r)[0]?.name ?? `~${r.k}`;
  const order = new Map();
  for (const r of rows) { const g = group(r); if (!order.has(g)) order.set(g, []); order.get(g).push(r); }
  const out = [];
  let cur = []; let n = 0;
  for (const rs of order.values()) {
    for (const r of rs) {
      const s = size(r) + 1;
      if (cur.length && n + s > SLICE_MAX) { out.push(cur); cur = []; n = 0; }
      cur.push(r); n += s;
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

// ---- A changed module's rows as a change against the store's current set (the owner's three corrections, 6 Dec 2026, (3)) ----
// A merge usually changes a few references of a module, not its 39,000; so where the store holds a complete current set for
// the module, of a uses file the tool can read again (its blob), the tool sends only the rows added and the identities of the
// rows removed, and a header naming the set it changes (`base`), the new set's row count and its digest. The store forms the
// new set from the base's rows (usesDelta below, run by both sides), and makes it current only where its rows' digest is the
// header's (else it stays pending and the base stays current: fail-safe). A row's identity is its content without its place
// (kind, part and entry), so a delta does not change with the order its rows come in, and an entry moved by an insertion
// before it is not sent again: the store gives the entries it keeps, in their old order, the places the added ones leave.

const LIST_KEYS = Object.keys(LISTS);

/**
 * A 64-bit digest (16 hex digits) of strings in order (two 32-bit multiply-xor lanes, cyrb53's mixing): fast, synchronous and
 * the same in the tool and the Worker. Not cryptographic: it checks a reconstruction against what the writer (a keyed sender)
 * meant, not against an adversary. A newline separates the strings; no JSON text holds a raw one.
 */
export function digest(strings) {
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  for (const s of strings) {
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ 10, 2654435761); h2 = Math.imul(h2 ^ 10, 1597334677);
  }
  const a = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  const b = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}

/** A row's identity: its content without its place (kind, part, parts, field cut, entry). */
export const rowId = (r) => digest([JSON.stringify([r.k, r.p ?? null, r.n ?? null, r.f ?? null, r.v])]);

/**
 * The rows' indices in the canonical order: by list (LISTS' order), place, part; rows alike in all three keep their order in
 * `rows`. Reads only each row's k, i and p, so the store orders a set by small tuples of them (usestable.mjs usesPlan).
 */
export function canonical(rows) {
  const at = (r) => LIST_KEYS.indexOf(LIST_OF[r.k]);
  return rows.map((r, j) => j).sort((x, y) => at(rows[x]) - at(rows[y]) || rows[x].i - rows[y].i || (rows[x].p ?? 0) - (rows[y].p ?? 0));
}

/** The digest of a set's rows (in any order): of each row's JSON in the canonical order. */
export const setDigest = (rows) => digest(canonical(rows).map((j) => JSON.stringify(rows[j])));

/**
 * The new set's rows from the base set's `base` rows, the identities of those removed (`gone`; each removes the first row in
 * the canonical order with it not yet removed) and the rows `added` (each at its new place), with `head` the new set's header:
 * each list's entries kept, in their old order, take the places the added entries leave. Answer: { rows, kept: [[j, i]] (the
 * base row j kept, at its new place i), removed: [j] }. Throws where the change does not fit the base (a row to remove it does
 * not hold, places that do not make the list's length). `idOf` gives a base row's identity (by default rowId; the tool, which
 * holds only the base's places and identities, gives the identity it was answered).
 */
export function applyDelta(head, base, gone, added, idOf = rowId) {
  const order = canonical(base);
  const ids = new Map();
  for (const j of order) { const id = idOf(base[j]); if (!ids.has(id)) ids.set(id, []); ids.get(id).push(j); }
  const removed = new Set();
  for (const id of gone) {
    const q = ids.get(id);
    if (!q?.length) throw new Error(`a row to remove is not in the base set (${id})`);
    removed.add(q.shift());
  }
  const byList = new Map(LIST_KEYS.map((k) => [k, { kept: [], added: [] }]));
  for (const j of order) {
    if (removed.has(j)) continue;
    const l = byList.get(LIST_OF[base[j].k]);
    const last = l.kept[l.kept.length - 1];
    if (last && last.i === base[j].i) last.js.push(j); else l.kept.push({ i: base[j].i, js: [j] });
  }
  for (const r of added) {
    const l = byList.get(LIST_OF[r?.k]);
    if (!l || !Number.isInteger(r.i)) throw new Error('an added row is out of place');
    l.added.push(r);
  }
  const rows = []; const kept = [];
  for (const [key, l] of byList) {
    const n = head.lists?.[key];
    const taken = new Set(l.added.map((r) => r.i));
    if (n == null ? l.kept.length || l.added.length : [...taken].some((i) => i < 0 || i >= n) || l.kept.length + taken.size !== n) {
      throw new Error(`${key}: ${l.kept.length} entries kept and ${taken.size} added do not make its ${n ?? 'no'} entries`);
    }
    let pos = 0;
    for (const e of l.kept) {
      while (taken.has(pos)) pos += 1;
      for (const j of e.js) { kept.push([j, pos]); rows.push(base[j].i === pos ? base[j] : { ...base[j], i: pos }); }
      pos += 1;
    }
    rows.push(...l.added);
  }
  return { rows, kept, removed: [...removed] };
}

/**
 * The change from the rows `base` to the rows `next` (pure; the tool's side): { gone, added }, entry by entry — an entry of a
 * list (all its parts) is kept where the same entry stands later in `next` than the last one kept (so the kept keep their
 * order), else its rows are removed and the new entry's rows added. Run through applyDelta it gives `next` again; the caller
 * checks that (and falls back to the whole set where it does not). `idOf` gives a base row's identity, as for applyDelta.
 */
export function usesDelta(base, next, idOf = rowId) {
  const entries = (rows, key, id = rowId) => {
    const out = [];
    for (const j of canonical(rows)) {
      const r = rows[j];
      if (LIST_OF[r.k] !== key) continue;
      const last = out[out.length - 1];
      if (last && last.i === r.i) last.rows.push(r); else out.push({ i: r.i, rows: [r] });
    }
    for (const e of out) e.key = e.rows.map(id).join(',');
    return out;
  };
  const gone = []; const added = [];
  for (const key of LIST_KEYS) {
    const old = entries(base, key, idOf);
    const where = new Map();
    old.forEach((e, j) => { if (!where.has(e.key)) where.set(e.key, []); where.get(e.key).push(j); });
    const kept = new Set();
    let last = -1;
    for (const e of entries(next, key)) {
      const q = where.get(e.key);
      while (q?.length && q[0] <= last) q.shift();
      if (q?.length) { last = q.shift(); kept.add(last); } else added.push(...e.rows);
    }
    old.forEach((e, j) => { if (!kept.has(j)) gone.push(...e.rows.map(idOf)); });
  }
  return { gone, added };
}

/** A change's rows and removed identities in slices of at most SLICE_MAX JSON bytes: [{ rows, gone }]. */
export function deltaSlices({ gone, added }) {
  const out = [];
  let cur = { rows: [], gone: [] }; let n = 0;
  const put = (what, x) => {
    const s = size(x) + 1;
    if ((cur.rows.length || cur.gone.length) && n + s > SLICE_MAX) { out.push(cur); cur = { rows: [], gone: [] }; n = 0; }
    cur[what].push(x); n += s;
  };
  for (const r of added) put('rows', r);
  for (const id of gone) put('gone', id);
  if (cur.rows.length || cur.gone.length) out.push(cur);
  return out;
}
