// The backfill's transform, timed: a module's rows in today's form (one JSON row a use, every place written out) parsed,
// grouped by file and encoded as the target rows and place blobs. The largest synthetic module and the whole product.
import { product, moduleUses, encodePlaces, hash53, hash32 } from './gen.mjs';
const mods = product(1);
const todayRows = (m) => { // today's row texts, from the synthetic module
  const u = moduleUses(mods, m); const where = new Map();
  for (const [f, by] of u.files) for (const [uid, ps] of by) { if (!where.has(uid)) where.set(uid, []); for (const [line, name] of ps) where.get(uid).push({ file: f, side: f.includes('/test/') ? 'test' : 'code', line, test: name }); }
  return u.rows.map((r, i) => JSON.stringify({ k: 'use', i, v: { provider: mods[r[1] - 1].name, item: r[3], ...JSON.parse(r[5]), where: where.get(r[0]) || [] } }));
};
const ids = new Map(mods.map((m) => [m.name, m.id]));
function transform(texts, module) {
  const rows = []; const files = new Map();
  for (const t of texts) {
    const { v } = JSON.parse(t); const { where, provider, item, ...rest } = v;
    const restText = JSON.stringify(rest); const uid = hash53(`${module}|${provider}|${item}|${restText}`);
    rows.push([uid, ids.get(provider), item.split(/[.#]/)[0], item, 0, restText, hash32(`${uid}|${restText}`)]);
    for (const w of where) { let by = files.get(w.file); if (!by) { by = new Map(); files.set(w.file, by); } let ps = by.get(uid); if (!ps) { ps = []; by.set(uid, ps); } ps.push([w.line, w.test ?? w.in ?? null]); }
  }
  let blob = 0; for (const by of files.values()) blob += encodePlaces(by).length;
  return { rows: rows.length, files: files.size, blob };
}
let total = { bytes: 0, ms: 0, rows: 0, blob: 0 }; let worst = null;
for (const m of mods) {
  const texts = todayRows(m); const bytes = texts.reduce((a, t) => a + t.length, 0);
  const t0 = process.hrtime.bigint(); const r = transform(texts, m.id); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  total.bytes += bytes; total.ms += ms; total.rows += r.rows; total.blob += r.blob;
  if (!worst || bytes > worst.bytes) worst = { module: m.id, bytes, ms, ...r };
}
console.log(JSON.stringify({ total, worst, mbPerSecond: total.bytes / 1e6 / (total.ms / 1000) }, null, 1));
