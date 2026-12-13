// The same tables and operations in workerd (Miniflare, as service/test runs the service): rows read and written by each
// operation (the cursor's own counts, what a Durable Object is billed in) and the wall time of each request seen from outside.
// Run: node bench-workerd.mjs [scale]
import { createRequire } from 'node:module';
import { rmSync } from 'node:fs';
const require = createRequire('/home/user/process4/service/package.json');
const { Miniflare } = require('miniflare');
import { product, moduleUses, changed, encodePlaces, blobSum, sums } from './gen.mjs';

const scale = Number(process.argv[2] || 1);
const dir = '/tmp/claude-0/s/370817698961/scratchpad/store-plan';
const persist = `${dir}/mf-${scale}`;
rmSync(persist, { recursive: true, force: true });
const start = () => new Miniflare({ modules: true, scriptPath: `${dir}/wk/worker.js`, modulesRoot: `${dir}/wk`, modulesRules: [{ type: 'ESModule', include: ['**/*.mjs', '**/*.js'] }],
  compatibilityDate: '2025-09-01', durableObjects: { OBJ: { className: 'BenchObject', useSQLite: true } }, durableObjectsPersist: persist, r2Buckets: ['R2'], r2Persist: `${persist}-r2` });
let mf = start(); await mf.ready;
const call = async (path, body) => {
  const t = process.hrtime.bigint();
  const r = await mf.dispatchFetch(`http://x${path}`, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const text = await r.text();
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  if (r.status !== 200) throw new Error(`${path}: ${text.slice(0, 500)}`);
  return { ms: Math.round(ms * 10) / 10, ...JSON.parse(text) };
};
const b64 = (u8) => Buffer.from(u8).toString('base64');
const files = (u) => [...u.files].map(([f, by]) => { const blob = encodePlaces(by); return { file: f, sum: blobSum(blob), blob: b64(blob) }; });
const brief = (r) => ({ ms: r.ms, read: r.read, written: r.written, statements: r.statements, ...(typeof r.result === 'object' ? r.result : { result: r.result }) });
const out = { scale };

out.probe = await call('/probe');
const mods = product(scale);
await call('/modules', { modules: mods.map((m) => ({ id: m.id, name: m.name })) });
const sizes = []; let rowsWritten = 0; let rows = 0; const t0 = Date.now();
for (const m of mods) {
  const u = moduleUses(mods, m); const fs = files(u);
  // a module's rows are sent in parts under the request bound, as a real writer would send them
  const r = await call('/put', { module: m.id, line: 0, commit: 'c'.repeat(40), reader: 'r1', rows: u.rows, files: fs, expect: sums(u.rows, fs.map((f) => f.sum)) });
  rowsWritten += r.written; rows += u.rows.length; sizes.push([m.id, u.rows.length]);
}
out.seed = { ms: Date.now() - t0, modules: mods.length, useRows: rows, rowsWritten };
const jobs = 2400 * scale;
for (let f = 1; f <= jobs; f += 2400) await call('/seed-state', { jobs: 2400, modules: f === 1 ? mods.length : 0, sessions: f === 1 ? 800 * scale : 0, from: f });
const nkeys = 100000 * scale; const nfacts = 30000 * scale;
for (let f = 1; f <= nkeys; f += 20000) await call('/seed-facts', { from: f, n: 20000, factsFrom: nkeys - nfacts + 1 });
out.db = (await call('/probe')).databaseSize;

sizes.sort((a, b) => a[1] - b[1]);
const ops = {};
for (const [label, id] of [['median', sizes[Math.floor(sizes.length / 2)][0]], ['largest', sizes[sizes.length - 1][0]]]) {
  const m = mods[id - 1]; const u = moduleUses(mods, m); const fsAll = files(u);
  const c = changed(u, 0.05);
  const cfs = [...c.files].map(([f, by]) => { const blob = encodePlaces(by); return { file: f, sum: blobSum(blob), blob: b64(blob) }; });
  const up = cfs.filter((f) => c.fup.includes(f.file));
  const o = { module: id, rows: u.rows.length, files: fsAll.length };
  o.idsRead = brief(await call('/ids', { module: id, line: 0 }));
  o.firstPush5pct = { upserts: c.up.length, deletes: c.gone.length, filesSent: up.length, ...brief(await call('/put', { module: id, line: 9001, base: 'current', rows: c.up, gone: c.gone, files: up, expect: sums(c.rows, cfs.map((f) => f.sum)) })) };
  const c2 = changed({ rows: c.rows, files: c.files }, 0.05, 5);
  const c2fs = [...c2.files].map(([f, by]) => { const blob = encodePlaces(by); return { file: f, sum: blobSum(blob), blob: b64(blob) }; });
  const up2 = c2fs.filter((f) => c2.fup.includes(f.file));
  o.nextPush5pct = { upserts: c2.up.length, deletes: c2.gone.length, filesSent: up2.length, ...brief(await call('/put', { module: id, line: 9001, rows: c2.up, gone: c2.gone, files: up2, expect: sums(c2.rows, c2fs.map((f) => f.sum)) })) };
  o.mergeSwapDiff = brief(await call('/swap-diff', { module: id, pr: 9001 }));
  o.wholeReplace = brief(await call('/put', { module: id, line: 9002, rows: u.rows, files: fsAll, expect: sums(u.rows, fsAll.map((f) => f.sum)) }));
  o.mergeSwapRekey = brief(await call('/swap-rekey', { module: id, pr: 9002 }));
  o.readPlaces = brief(await call('/places', { module: id }));
  ops[label] = o;
}
// the most-used provider's roots
const use = new Map(); for (const m of mods) for (const p of m.providers) use.set(p, (use.get(p) || 0) + 1);
const top = [...use].sort((a, b) => b[1] - a[1])[0][0];
const roots = [...new Set(mods[top - 1].items.map((i) => i.split(/[.#]/)[0]))];
// 200 roots: this provider's and its neighbours' put together would be other providers; ask its own (all), then 200 with repeats of unknown names
const many = [...roots, ...Array.from({ length: 200 - roots.length }, (_, i) => `Nothing${i}`)].slice(0, 200);
ops.usersOf = { provider: top, users: use.get(top), rootsOfProvider: roots.length,
  ten: brief(await call('/users', { provider: top, roots: roots.slice(0, 10) })), twoHundred: brief(await call('/users', { provider: top, roots: many })),
  tenWithFullRows: brief(await call('/users-full', { provider: top, roots: roots.slice(0, 10) })), twoHundredWithFullRows: brief(await call('/users-full', { provider: top, roots: many })),
  twoHundredUnpinned: brief(await call('/users-unpinned', { provider: top, roots: many })) };
ops.appendFact = brief(await call('/fact', { key: `import:job.head:777:${'a'.repeat(40)}`, h: 5, at: '2026-12-13T01:00:00.000Z', kind: 'job.head', actor: 'session_x', body: JSON.stringify({ pr: 777, head: 'a'.repeat(40) }), state: { part: 'map:jobs', key: '777', ord: 777, v: JSON.stringify({ pr: 777, notes: 'x'.repeat(2000) }) } }));
ops.duplicateFact = brief(await call('/fact', { key: `import:job.head:777:${'a'.repeat(40)}`, h: 5, at: 'x', kind: 'job.head', actor: null, body: '{}' }));
const many1000 = await call('/facts-many', { n: 1000, prefix: 'bulk' });
ops.appendFact1000InOneRequest = { ms: many1000.ms, read: many1000.read, written: many1000.written, perFactMs: many1000.ms / 1000 };
ops.loadState = brief(await call('/load'));
ops.backupToR2 = await call('/backup', { seq: 1 });
// a cold start: the object stopped and started again on its disk; the first request's wall time includes the saved state's read
await mf.dispose(); mf = start(); await mf.ready;
const cold = await call('/cold');
ops.coldStart = { firstRequestMs: cold.ms, ...cold.cold };
// the log cut at a saved state, in steps of 20,000 facts; keys older than a third of them dropped
const cuts = []; for (;;) { const r = await call('/cut', { upto: nkeys, most: 20000, keysBefore: Math.floor(nkeys / 3) }); cuts.push(brief(r)); if (r.result.done) break; }
ops.cutLog = { steps: cuts.length, ms: cuts.reduce((a, x) => a + x.ms, 0), read: cuts.reduce((a, x) => a + x.read, 0), written: cuts.reduce((a, x) => a + x.written, 0), facts: cuts.reduce((a, x) => a + x.facts, 0), keys: cuts.reduce((a, x) => a + x.keys, 0), worstStepMs: Math.max(...cuts.map((x) => x.ms)) };
out.ops = ops;
out.dbAfter = (await call('/probe')).databaseSize;
console.log(JSON.stringify(out, null, 1));
await mf.dispose();
