// A module's uses as rows, shared by the tool (which reads them from the code and sends those that changed) and the state
// service (which keeps them: useskeys.mjs). Since piece 4 (the owner's design of 13 Dec 2026) one row is one entry of the
// module's uses file — each reference to a provider's item with its places (`use`, or `mock` where a test replaces the
// member), each place outside the standard that names a module (`outside`), each order fault, copy and package — keyed by
// what the entry is apart from its places (entryKey), so a change of places rewrites that row alone; the file is put together
// again from the rows (fileOf). The older forms below (a set's rows by place, its header, a change formed against a base set)
// are read only by the store's code for sets not yet moved to plain rows (usestable.mjs). Pure: no Node or Worker facility.
/** The lists of a uses file that become rows, and the kind of row each entry becomes. */
export const LISTS = { uses: 'use', outside: 'outside', orderFaults: 'order-fault', copies: 'copy', packages: 'package', takesIn: 'takes-in' };
const LIST_OF = { use: 'uses', mock: 'uses', outside: 'outside', 'order-fault': 'orderFaults', copy: 'copies', package: 'packages', 'takes-in': 'takesIn' };
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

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

// ---- a set sent as a change against its base set (the older form; usestable.mjs forms it) ----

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

// ---- the plain rows (piece 4) ----

const STORED = ['uses', 'outside', 'orderFaults', 'copies', 'packages'];

/** An entry's key: a digest of its kind and of the entry without its places (`where`). */
export const entryKey = (k, v) => digest([JSON.stringify([k, isObj(v) ? { ...v, where: undefined } : v])]);

/**
 * A uses file's rows as the store keeps them: [{ key, k, v }], one for each entry of its lists (no `written`, no `takesIn`,
 * which no reader reads from the store). Two entries alike apart from their places (none are, as the tool writes a file)
 * keep apart by a count after the key.
 */
export function entryRows(data) {
  const out = []; const seen = new Map();
  for (const list of STORED) {
    for (const v of Array.isArray(data?.[list]) ? data[list] : []) {
      const k = list === 'uses' && isObj(v) && v.type === 'mock' ? 'mock' : LISTS[list];
      let key = entryKey(k, v);
      const n = seen.get(key) ?? 0; seen.set(key, n + 1);
      if (n) key = `${key}.${n}`;
      out.push({ key, k, v });
    }
  }
  return out;
}

/** A module's uses file put together from its rows (any order): each list's entries in key order, its providers those its uses name. */
export function fileOf(module, rows) {
  const data = { module, providers: [], uses: [], outside: [], orderFaults: [], copies: [], packages: [] };
  for (const r of [...rows].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))) { const l = LIST_OF[r.k]; if (data[l]) data[l].push(r.v); }
  data.providers = [...new Set(data.uses.map((u) => u?.provider).filter((p) => typeof p === 'string'))].sort();
  return data;
}

/** A text cut into pieces of at most `size` characters, never between the two halves of a surrogate pair. */
export function cutText(text, size) {
  const out = [];
  for (let at = 0; at < text.length;) {
    let end = Math.min(at + size, text.length);
    if (end < text.length && end - at > 1) { const c = text.charCodeAt(end - 1); if (c >= 0xd800 && c <= 0xdbff) end -= 1; }
    out.push(text.slice(at, end)); at = end;
  }
  return out.length ? out : [''];
}
