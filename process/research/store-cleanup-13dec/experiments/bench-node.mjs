// The target tables in local SQLite (node:sqlite) with synthetic data at civicsmith's scale (SCALE=1) or ten times it
// (SCALE=10): sizes by table (dbstat) and the wall time of each operation. Run: node bench-node.mjs [scale] [dbfile]
import { DatabaseSync } from 'node:sqlite';
import { rmSync } from 'node:fs';
import { init, putUses, lineSums, lineIds, usersOf, rowsOf, placesOf, mergeSwapDiff, mergeSwapRekey, appendFact, cutLog, loadState, dropLine } from './ops.mjs';
import { product, moduleUses, changed, encodePlaces, decodePlaces, blobSum, sums, rng } from './gen.mjs';

const scale = Number(process.argv[2] || 1);
const file = process.argv[3] || `/tmp/claude-0/s/370817698961/scratchpad/store-plan/bench-${scale}.db`;
rmSync(file, { force: true });
const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA page_size = 4096');
const stmts = new Map();
const q = (sql, ...params) => { let st = stmts.get(sql); if (!st) { st = db.prepare(sql); stmts.set(sql, st); } return /^\s*(SELECT|WITH|EXPLAIN)/i.test(sql) || /RETURNING/i.test(sql) ? st.all(...params) : (st.run(...params), []); };
const tx = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
const time = (fn) => { const t = process.hrtime.bigint(); const r = fn(); return [Number(process.hrtime.bigint() - t) / 1e6, r]; };
const out = { scale };
init(q);

// ---- seed
const mods = product(scale);
const files = (u) => [...u.files].map(([f, by]) => { const blob = encodePlaces(by); return { file: f, sum: blobSum(blob), blob }; });
let totalRows = 0; let totalPlaces = 0; let totalFiles = 0; let blobBytes = 0; let jsonBytesToday = 0; const sizes = [];
const [seedMs] = time(() => {
  tx(() => { for (const m of mods) q('INSERT INTO module (id, name, ord) VALUES (?, ?, ?)', m.id, m.name, m.id); });
  for (const m of mods) {
    const u = moduleUses(mods, m);
    const fs = files(u);
    tx(() => putUses(q, { module: m.id, line: 0, commit: 'c'.repeat(40), reader: 'r1', rows: u.rows, files: fs, expect: sums(u.rows, fs.map((f) => f.sum)) }));
    totalRows += u.rows.length; totalFiles += fs.length; sizes.push([m.id, u.rows.length]);
    for (const f of fs) blobBytes += f.blob.length;
    for (const by of u.files.values()) for (const ps of by.values()) { totalPlaces += ps.length; for (const p of ps) jsonBytesToday += 60 + p[1].length; }
  }
});
out.seed = { ms: Math.round(seedMs), modules: mods.length, edges: mods.reduce((a, m) => a + m.providers.length, 0), useRows: totalRows, places: totalPlaces, files: totalFiles, placeBlobBytes: blobBytes, placesAsTodayJsonBytes: jsonBytesToday };
out.seed.distinctUserProviderItem = q('SELECT COUNT(*) AS n FROM (SELECT DISTINCT module, provider, item FROM uses WHERE line = 0)')[0].n;

// the state, the facts, keys, notices, interface records, records and work rows
const r = rng(99);
const jobs = 2400 * scale; const nfacts = 30000 * scale; const nkeys = 100000 * scale;
const pad = (n) => 'x'.repeat(n);
tx(() => {
  for (let i = 1; i <= jobs; i++) q('INSERT INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'map:jobs', String(i), i, JSON.stringify({ pr: i, module: `mod-${i % mods.length}`, state: 'merged', opened: '2026-12-01T00:00:00.000Z', tests: [{ commit: pad(40), passed: true }], notes: pad(1500 + Math.floor(r() * 1000)) }));
  for (const m of mods) q('INSERT INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'map:modules', m.name, m.id, JSON.stringify({ name: m.name, order: m.id, uses: m.providers, build_state: 'settled', pad: pad(700) }));
  for (let i = 1; i <= 800 * scale; i++) q('INSERT INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'map:sessions', `session_${i}`, i, JSON.stringify({ role: 'job', created: '2026-12-01T00:00:00.000Z', archived: null, title: pad(120) }));
  for (let i = 1; i <= 1000; i++) q('INSERT INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'list:effects_log', String(i).padStart(12, '0'), i, JSON.stringify({ at: '2026-12-01T00:00:00.000Z', module: 'm', effects: pad(250) }));
  for (let i = 1; i <= 200; i++) q('INSERT INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'map:history.merges', String(i), i, JSON.stringify({ pr: i, told: pad(3000) }));
  q('INSERT INTO state_rows (part, key, ord, v) VALUES (?, ?, ?, ?)', 'core', '', 0, JSON.stringify({ order: [], rows: [], vals: { pad: pad(20000) } }));
});
tx(() => {
  for (let i = 1; i <= nkeys; i++) q('INSERT INTO fact_keys (key, h, seq, at) VALUES (?, ?, ?, ?)', `import:job.tests:${i}:${pad(20)}:run-${i}`, i * 7919, i, 1765584000000 + i);
  for (let i = nkeys - nfacts + 1; i <= nkeys; i++) q('INSERT INTO facts (seq, key, at, kind, actor, body) VALUES (?, ?, ?, ?, ?, ?)', i, `import:job.tests:${i}:${pad(20)}:run-${i}`, '2026-12-13T00:00:00.000Z', 'job.tests', 'session_0123456789abcdef', JSON.stringify({ pr: i % jobs, passed: true, count: 120, cause: 'unknown', commit: pad(40), run: pad(12), after: [1, 2, 3], note: pad(60) }));
  for (let i = 0; i < 11000 * scale; i++) q('INSERT OR IGNORE INTO notices (told, provider, item, pr, why, part, job, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', 1 + Math.floor(r() * mods.length), 1 + Math.floor(r() * mods.length), `Item${i % 500}x${i % 40}`, 2000 + (i % (100 * scale)), 1, 'params[1]: string -> string | null', null, i);
  for (const m of mods) { q('INSERT INTO iface (module, line, digest, means_version, reader, "commit", record) VALUES (?, 0, ?, ?, ?, ?, ?)', m.id, pad(64), pad(16), 'r1', pad(40), pad(40000 + Math.floor(r() * 40000))); }
  for (let i = 0; i < 400 * scale; i++) q('INSERT INTO work (module, id, data, seq) VALUES (?, ?, ?, ?)', 1 + (i % mods.length), `notice:${i}`, pad(600), i);
  for (const k of ['round', 'stop', 'roles', 'wakes', 'standing-notes', 'handover-arch', 'handover-root', 'handover-coordinator']) q('INSERT INTO records (key, data, seq, at, by) VALUES (?, ?, ?, ?, ?)', k, pad(k === 'round' ? 86000 : 8000), 1, '2026-12-13T00:00:00.000Z', 'arch');
});
db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
out.sizes = Object.fromEntries(q("SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name ORDER BY bytes DESC").map((x) => [x.name, x.bytes]));
out.dbBytes = q('SELECT page_count * page_size AS b FROM pragma_page_count(), pragma_page_size()')[0].b;
out.counts = Object.fromEntries(['uses', 'use_places', 'facts', 'fact_keys', 'notices', 'iface', 'state_rows', 'work'].map((t) => [t, q(`SELECT COUNT(*) AS n FROM ${t}`)[0].n]));

// ---- operations
sizes.sort((a, b) => a[1] - b[1]);
const median = sizes[Math.floor(sizes.length / 2)][0]; const largest = sizes[sizes.length - 1][0];
const ops = {};
for (const [label, id] of [['median', median], ['largest', largest]]) {
  const m = mods[id - 1]; const u = moduleUses(mods, m);
  const fsAll = files(u);
  // (a) a job's first push: the current rows copied to its line, 5% changed, by key
  const c = changed(u, 0.05);
  const cfs = [...c.files].map(([f, by]) => { const blob = encodePlaces(by); return { file: f, sum: blobSum(blob), blob }; });
  const up = cfs.filter((f) => c.fup.includes(f.file));
  const exp = sums(c.rows, cfs.map((f) => f.sum));
  const [idsMs, ids] = time(() => lineIds(q, id, 0));
  const [copyMs] = time(() => tx(() => putUses(q, { module: id, line: 9001, base: 'current', rows: c.up, gone: c.gone, files: up, expect: exp })));
  // (b) its next push: 5% again, by key, on its own line (no copy)
  const c2 = changed({ rows: c.rows, files: c.files }, 0.05, 5);
  const c2fs = [...c2.files].map(([f, by]) => { const blob = encodePlaces(by); return { file: f, sum: blobSum(blob), blob }; });
  const up2 = c2fs.filter((f) => c2.fup.includes(f.file));
  const [putMs] = time(() => tx(() => putUses(q, { module: id, line: 9001, rows: c2.up, gone: c2.gone, files: up2, expect: sums(c2.rows, c2fs.map((f) => f.sum)) })));
  // (c) the merge swap, strategy A
  const [swapMs, swap] = time(() => tx(() => mergeSwapDiff(q, id, 9001)));
  // (d) the whole module replaced by key on a line of its own, then swapped by re-keying (strategy B), then put back
  const [wholeMs] = time(() => tx(() => putUses(q, { module: id, line: 9002, rows: u.rows, files: fsAll, expect: sums(u.rows, fsAll.map((f) => f.sum)) })));
  const [rekeyMs, rekey] = time(() => tx(() => mergeSwapRekey(q, id, 9002)));
  // (e) one module's places read and decoded
  const [readMs, pl] = time(() => placesOf(q, id, 0));
  const [decMs, nplaces] = time(() => { let n = 0; for (const f of pl.files) for (const ps of decodePlaces(f.places).values()) n += ps.length; return n; });
  ops[label] = { module: id, rows: u.rows.length, files: fsAll.length, idsRead: { ms: idsMs, rows: ids.rows.length },
    firstPush5pct: { ms: copyMs, upserts: c.up.length, deletes: c.gone.length, files: up.length },
    nextPush5pct: { ms: putMs, upserts: c2.up.length, deletes: c2.gone.length, files: up2.length },
    mergeSwapDiff: { ms: swapMs, ...swap }, wholeReplace: { ms: wholeMs, rows: u.rows.length, files: fsAll.length }, mergeSwapRekey: { ms: rekeyMs, ...rekey },
    readPlaces: { ms: readMs, files: pl.files.length, bytes: pl.bytes, decodeMs: decMs, places: nplaces } };
}
// (f) who uses these items: the most-used provider's roots, 10 and 200
const top = q('SELECT provider, COUNT(*) AS n FROM uses WHERE line = 0 GROUP BY provider ORDER BY n DESC LIMIT 1')[0];
const roots = [...new Set(mods[top.provider - 1].items.map((i) => i.split(/[.#]/)[0]))];
ops.usersOf = {};
for (const n of [10, 200]) {
  const rs = roots.slice(0, n);
  const [ms, rows] = time(() => usersOf(q, top.provider, rs));
  const told = new Set(rows.map((x) => x.module));
  const [ms2, full] = time(() => { let k = 0; for (const t of told) k += rowsOf(q, t, 0, rows.filter((x) => x.module === t).map((x) => x.uid)).length; return k; });
  ops.usersOf[n] = { provider: top.provider, rootsAsked: rs.length, ms, candidates: rows.length, modules: told.size, fullRowsMs: ms2, fullRows: full };
}
ops.plan = q('EXPLAIN QUERY PLAN SELECT u.module, u.item, u.kind, u.uid FROM json_each(?) j CROSS JOIN uses u INDEXED BY uses_item ON u.provider = ? AND u.root = j.value WHERE u.line = 0', '[]', 1).map((x) => x.detail);
// (g) a fact appended (its key checked, a job's state row replaced), 1,000 times
const [factMs] = time(() => { for (let i = 0; i < 1000; i++) tx(() => appendFact(q, { key: `import:job.head:${i}:${pad(40)}`, h: i, at: '2026-12-13T01:00:00.000Z', kind: 'job.head', actor: 'session_x', body: JSON.stringify({ pr: i + 1, head: pad(40) }), state: { part: 'map:jobs', key: String(i + 1), ord: i + 1, v: JSON.stringify({ pr: i + 1, head: pad(40), notes: pad(2000) }) } })); });
ops.appendFact = { msEach: factMs / 1000 };
const [dupMs, dup] = time(() => appendFact(q, { key: `import:job.head:5:${pad(40)}`, h: 5, at: 'x', kind: 'job.head', actor: null, body: '{}' }));
ops.duplicateFact = { ms: dupMs, ...dup };
// (h) the saved state read whole (a cold start)
const [loadMs, st] = time(() => loadState(q));
ops.loadState = { ms: loadMs, ...st };
// (i) the log cut at a saved state: every fact up to it deleted, keys older than a third dropped
const topSeq = q('SELECT MAX(seq) AS m FROM facts')[0].m;
const [cutMs, cut] = time(() => tx(() => { let a = { facts: 0, keys: 0 }; for (;;) { const c = cutLog(q, topSeq, { most: 20000, keysBefore: Math.floor(nkeys / 3) }); a.facts += c.facts; a.keys += c.keys; if (c.done) return a; } }));
ops.cutLog = { ms: cutMs, ...cut };
out.ops = ops;
console.log(JSON.stringify(out, null, 1));
