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
 * order fault: its provider, its module and its mayRefer; a place outside the standard: its mayRefer as written (`^` and
 * `*` as they stand; none written reads as `*`, as every reader reads it) and the provider of the kind it relabels.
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
      for (const m of Array.isArray(v.mayRefer) ? v.mayRefer : ['*']) add(String(m));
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
