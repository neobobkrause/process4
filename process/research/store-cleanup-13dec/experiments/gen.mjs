// Synthetic uses data at civicsmith's measured shape (process/research/notice-redesign-13dec/02-measurements.md):
// 203 modules, 4,106 module-to-module edges, ~76,000 (user, provider, item), ~154,000 precise use rows, ~1.8 M places,
// test names repeated place by place, ~25 files a module. `scale` multiplies the module count (10: ten times the product).
// Deterministic (a seeded generator), so every run gives the same data.

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// a 53-bit identity and a 32-bit sum from a string (FNV-1a twice)
export function hash53(s) { let h1 = 0x811c9dc5; let h2 = 0x01000193; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 ^ c, 0x5bd1e995); } return (h2 >>> 11) * 4294967296 + (h1 >>> 0); }
export function hash32(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return h >>> 0; }

// ---- the places codec: one blob a file. names table, then groups by use: uid (8 bytes), count, then (line delta, name index).
const enc = new TextEncoder(); const dec = new TextDecoder();
function varint(out, n) { while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); }
export function encodePlaces(byUse) { // byUse: Map(uid -> [[line, name]])
  const names = []; const at = new Map();
  const idx = (s) => { if (s == null) return 0; let i = at.get(s); if (i === undefined) { names.push(s); i = names.length; at.set(s, i); } return i; };
  const body = [];
  const uids = [...byUse.keys()].sort((a, b) => a - b);
  varint(body, uids.length);
  for (const uid of uids) {
    const hi = Math.floor(uid / 4294967296); const lo = uid >>> 0;
    body.push(hi & 255, (hi >>> 8) & 255, (hi >>> 16) & 255, lo & 255, (lo >>> 8) & 255, (lo >>> 16) & 255, (lo >>> 24) & 255);
    const ps = byUse.get(uid).slice().sort((a, b) => a[0] - b[0]);
    varint(body, ps.length);
    let last = 0;
    for (const [line, name] of ps) { varint(body, line - last); last = line; varint(body, idx(name)); }
  }
  const head = [];
  varint(head, names.length);
  const texts = names.map((n) => enc.encode(n));
  for (const t of texts) varint(head, t.length);
  const total = head.length + texts.reduce((a, t) => a + t.length, 0) + body.length;
  const blob = new Uint8Array(total);
  let o = 0; blob.set(head, o); o += head.length;
  for (const t of texts) { blob.set(t, o); o += t.length; }
  blob.set(body, o);
  return blob;
}
export function decodePlaces(blob) {
  let o = 0;
  const rv = () => { let n = 0; let m = 1; for (;;) { const b = blob[o++]; n += (b & 127) * m; if (b < 128) return n; m *= 128; } };
  const nn = rv(); const lens = []; for (let i = 0; i < nn; i++) lens.push(rv());
  const names = [null]; for (const l of lens) { names.push(dec.decode(blob.subarray(o, o + l))); o += l; }
  const out = new Map(); const nu = rv();
  for (let i = 0; i < nu; i++) {
    const hi = blob[o] | (blob[o + 1] << 8) | (blob[o + 2] << 16); const lo = (blob[o + 3] | (blob[o + 4] << 8) | (blob[o + 5] << 16) | (blob[o + 6] << 24)) >>> 0; o += 7;
    const uid = hi * 4294967296 + lo; const k = rv(); const ps = []; let last = 0;
    for (let j = 0; j < k; j++) { last += rv(); ps.push([last, names[rv()]]); }
    out.set(uid, ps);
  }
  return out;
}

const KINDS = ['read', 'pass on', 'conversion', 'receive', 'call', 'store', 'import', 'type named', 're-export', 'write', 'iterate', 'mock', 'namespace member'];
const WORDS = 'the a record holds each reading promoted before every refusal names field which missing dropped stored again written whole order answer keeps never later than module asked page line owner reader checked given held'.split(' ');

/** The product: modules in order, each with its providers. */
export function product(scale = 1, seed = 7) {
  const r = rng(seed);
  const M = 203 * scale;
  const mods = [];
  for (let i = 1; i <= M; i++) {
    const name = `mod-${String(i).padStart(4, '0')}`;
    // items a module offers: ~105, half of them members of another
    const items = [];
    const n = 60 + Math.floor(r() * 90);
    for (let k = 0; k < n; k++) {
      const root = `Item${i}x${k >> 1}`;
      items.push(k % 2 === 0 ? root : `${root}${r() < 0.5 ? '.' : '#'}m${k}`);
    }
    // providers: earlier modules, ~20 on average (4,106 edges over 203), skewed to much-used ones; near in the order for a larger product
    const providers = new Set();
    const want = Math.min(i - 1, Math.floor(-Math.log(1 - r()) * (r() < 0.04 ? 80 : 21)));
    const window = Math.min(i - 1, 203);
    let tries = 0;
    while (providers.size < want && tries++ < want * 8) providers.add(i - 1 - Math.floor(Math.pow(r(), 1.6) * window));
    mods.push({ id: i, name, items, providers: [...providers].filter((p) => p >= 1) });
  }
  return mods;
}

/** One module's uses: rows [[uid, provider, root, item, kind, rest, sum]] and its place files Map(file -> Map(uid -> [[line, name]])). */
export function moduleUses(mods, m, seed = 11) {
  const r = rng(seed * 100003 + m.id);
  const rows = []; const files = new Map();
  const nfiles = 4 + Math.floor(-Math.log(1 - r()) * 20);
  const fileNames = []; const testNames = [];
  for (let f = 0; f < nfiles; f++) {
    const test = r() < 0.83;
    fileNames.push(test ? `bio-plane/test/m/${m.name}/t${f}.test.mjs` : `bio-plane/src/${m.name}/part${f}.mjs`);
    const names = [];
    const k = test ? 8 + Math.floor(r() * 60) : 5 + Math.floor(r() * 30);
    for (let j = 0; j < k; j++) {
      if (!test) { names.push(`fn${f}_${j}`); continue; }
      let s = `R${j}`; const w = 12 + Math.floor(r() * 24);
      for (let x = 0; x < w; x++) s += ` ${WORDS[Math.floor(r() * WORDS.length)]}`;
      names.push(s);
    }
    testNames.push(names);
  }
  for (const pid of m.providers) {
    const p = mods[pid - 1];
    const nitems = Math.max(1, Math.floor(-Math.log(1 - r()) * 25));
    const seen = new Set();
    for (let k = 0; k < nitems; k++) {
      const item = p.items[Math.floor(r() * p.items.length)];
      if (seen.has(item)) continue; seen.add(item);
      const variants = r() < 0.35 ? 1 : 1 + Math.floor(r() * 6);
      for (let v = 0; v < variants; v++) {
        const kind = Math.floor(Math.pow(r(), 2) * KINDS.length);
        const rest = JSON.stringify({ itemKind: 'function', type: KINDS[kind], route: r() < 0.09 ? { via: 'mod-0001', item } : 'direct', standard: true, ...(r() < 0.3 ? { value: 'member', member: `f${v}` } : {}) });
        const uid = hash53(`${m.id}|${pid}|${item}|${rest}|${v}`);
        const root = item.split(/[.#]/)[0];
        rows.push([uid, pid, root, item, kind, rest, hash32(`${uid}|${rest}`)]);
        // places: median ~4, p90 ~30, a long tail
        const np = Math.max(1, Math.floor(Math.exp(1.5 + 2.7 * (r() + r() + r() - 1.5))));
        for (let x = 0; x < np; x++) {
          const f = Math.floor(Math.pow(r(), 1.3) * nfiles);
          let by = files.get(fileNames[f]); if (!by) { by = new Map(); files.set(fileNames[f], by); }
          let ps = by.get(uid); if (!ps) { ps = []; by.set(uid, ps); }
          const names = testNames[f];
          ps.push([1 + Math.floor(r() * 3000), names[Math.floor(r() * names.length)]]);
        }
      }
    }
  }
  return { rows, files };
}

/** A changed copy of a module's uses: about `share` of its rows replaced (some removed, some new, some changed), and the files they stand in. */
export function changed(u, share, seed = 3) {
  const r = rng(seed);
  const rows = []; const gone = []; const up = []; const touched = new Set();
  const fileOf = new Map();
  for (const [f, by] of u.files) for (const uid of by.keys()) { if (!fileOf.has(uid)) fileOf.set(uid, []); fileOf.get(uid).push(f); }
  for (const row of u.rows) {
    const x = r();
    if (x < share / 3) { gone.push(row[0]); for (const f of fileOf.get(row[0]) || []) touched.add(f); continue; }
    if (x < 2 * share / 3) { const n = row.slice(); n[5] = n[5].replace('"standard":true', '"standard":false'); n[6] = hash32(`${n[0]}|${n[5]}`); rows.push(n); up.push(n); continue; }
    if (x < share) { const n = row.slice(); n[0] = hash53(`new${seed}|${row[0]}`); n[6] = hash32(`${n[0]}|${n[5]}`); rows.push(n); up.push(n); rows.push(row); continue; }
    rows.push(row);
  }
  const goneSet = new Set(gone);
  const files = new Map(); const fup = [];
  for (const [f, by] of u.files) {
    if (!touched.has(f) && r() >= share) { files.set(f, by); continue; }
    const nb = new Map();
    for (const [uid, ps] of by) if (!goneSet.has(uid)) nb.set(uid, ps.map(([l, n]) => [l + 3, n])); // lines shifted
    files.set(f, nb); fup.push(f);
  }
  return { rows, files, up, gone, fup };
}

export const sums = (rows, fileSums) => ({ n: rows.length, s: rows.reduce((a, x) => a + x[6], 0), fn: fileSums.length, fs: fileSums.reduce((a, x) => a + x, 0) });
export function blobSum(b) { let h = 0x811c9dc5; for (let i = 0; i < b.length; i += 1) h = Math.imul(h ^ b[i], 0x01000193); return h >>> 0; }
