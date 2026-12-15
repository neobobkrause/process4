// A lookup over rows held in memory, for the tests of told.mjs's matching without a store (the notice proof and the tests on
// workerd run the store's own lookup): read as the store's SQL lookup reads its `uses` table
// (service/src/store/uses.mjs lookup): rows [{ module, line, key, n, part, provider, item, kind, data }] as rows.mjs useRows
// makes them, each answered with its entry's data, which only the entry's first row (n 0) holds; `lines` the open jobs'
// lines held beside the current rows (by default every line the rows name).
export function memoryLookup(rows, lines = null) {
  const keep = lines ? new Set(['', ...lines]) : null;
  const first = new Map(rows.filter((r) => r.n === 0).map((r) => [`${r.module}\u0000${r.line}\u0000${r.key}`, r.data]));
  const byProvider = new Map();
  for (const r of rows) {
    if (keep && !keep.has(r.line)) continue;
    const row = { ...r, data: r.n === 0 ? r.data : first.get(`${r.module}\u0000${r.line}\u0000${r.key}`) ?? null };
    if (!byProvider.has(r.provider)) byProvider.set(r.provider, []);
    byProvider.get(r.provider).push(row);
  }
  const under = (item) => (r) => r.item === item || r.item.startsWith(`${item}.`) || r.item.startsWith(`${item}#`);
  return {
    naming: (provider, item) => (byProvider.get(provider) ?? []).filter(under(item)),
    content: (provider) => (byProvider.get(provider) ?? []).filter((r) => r.part === 'files'),
    module: (provider) => (byProvider.get(provider) ?? []).filter((r) => r.part === 'module'),
  };
}
