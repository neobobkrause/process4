// The migration's steps in workerd on an old-shaped log: what databaseSize says after bodies are stubbed (UPDATE), rows
// deleted, a table emptied in steps and dropped; rows read and written and wall time of each bounded step.
import { createRequire } from 'node:module';
import { rmSync } from 'node:fs';
const require = createRequire('/home/user/process4/service/package.json');
const { Miniflare } = require('miniflare');
const dir = '/tmp/claude-0/s/370817698961/scratchpad/store-plan';
const persist = `${dir}/mf-mig`;
rmSync(persist, { recursive: true, force: true });
const mf = new Miniflare({ modules: true, scriptPath: `${dir}/wk/worker.js`, modulesRoot: `${dir}/wk`, modulesRules: [{ type: 'ESModule', include: ['**/*.mjs', '**/*.js'] }],
  compatibilityDate: '2025-09-01', durableObjects: { OBJ: { className: 'BenchObject', useSQLite: true } }, durableObjectsPersist: persist, r2Buckets: ['R2'] });
await mf.ready;
const call = async (path, body) => {
  const t = process.hrtime.bigint();
  const r = await mf.dispatchFetch(`http://x${path}`, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const text = await r.text();
  if (r.status !== 200) throw new Error(`${path}: ${text.slice(0, 500)}`);
  return { ms: Math.round(Number(process.hrtime.bigint() - t) / 1e5) / 10, ...JSON.parse(text) };
};
const out = {};
const p0 = await call('/probe');
out.limits = { compound5: Array.isArray(p0.compound5), compound6: p0.compound6, bound100: Array.isArray(p0.bound100) ? 'ok' : p0.bound100, bound101: p0.bound101, page_count: p0.page_count, dbstat: p0.dbstat, vacuum: p0.vacuum, analyze: p0.analyze, stat1: p0.stat1 };
const EVENTS = Number(process.argv[2] || 4000); const BYTES = 100000; const NAMES = Number(process.argv[3] || 600000);
let r;
for (let i = 0; i < EVENTS; i += 200) r = await call('/mig/seed', { events: 200, bytes: BYTES, names: 0, tag: `t${i}` });
for (let i = 0; i < NAMES; i += 100000) r = await call('/mig/seed', { events: 0, bytes: 0, names: 100000, tag: `n${i}` });
out.seeded = { ...r.result, db: r.db };
// (1) stub the bulk bodies, 16 MB a step
const stub = []; for (;;) { const s = await call('/mig/stub-step', { rows: 400, bytes: 16 << 20 }); if (!s.result.more) break; stub.push({ ms: s.ms, read: s.read, written: s.written, stubbed: s.result.stubbed, bytes: s.result.bytes, db: s.db }); }
out.stub = { steps: stub.length, first: stub[0], last: stub[stub.length - 1], ms: stub.reduce((a, x) => a + x.ms, 0), written: stub.reduce((a, x) => a + x.written, 0), read: stub.reduce((a, x) => a + x.read, 0), worstMs: Math.max(...stub.map((x) => x.ms)) };
out.afterStub = (await call('/probe')).databaseSize;
// (2) can new rows be written into the freed pages without the size growing? write 100 MB of new rows
const before = (await call('/probe')).databaseSize;
for (let i = 0; i < 1000; i += 200) r = await call('/mig/seed', { events: 200, bytes: BYTES, names: 0, tag: `again${i}` });
out.reuse = { before, afterWriting100MB: r.db };
// (3) delete the stubbed rows themselves by seq, 2,000 a step
const del = []; for (;;) { const s = await call('/mig/delete-step', { rows: 2000 }); if (!s.result.deleted) break; del.push({ ms: s.ms, read: s.read, written: s.written, deleted: s.result.deleted, db: s.db }); }
out.deleteRows = { steps: del.length, first: del[0], last: del[del.length - 1], ms: del.reduce((a, x) => a + x.ms, 0), worstMs: Math.max(...del.map((x) => x.ms)) };
// (4) the names table (three indexes) emptied from its end by rowid, 50,000 rows a step; then dropped empty
const nm = []; for (;;) { const s = await call('/mig/names-step', { rows: 50000 }); if (s.result.done) break; nm.push({ ms: s.ms, read: s.read, written: s.written, deleted: s.result.deleted, db: s.db }); }
out.names = { steps: nm.length, first: nm[0], last: nm[nm.length - 1], ms: nm.reduce((a, x) => a + x.ms, 0), worstMs: Math.max(...nm.map((x) => x.ms)), written: nm.reduce((a, x) => a + x.written, 0) };
const d = await call('/mig/drop', { table: 'uses_names' });
out.dropEmpty = { ms: d.ms, read: d.read, written: d.written, db: d.db };
// (5) a table dropped full, in one statement: the names again, then DROP
for (let i = 0; i < NAMES; i += 100000) r = await call('/mig/seed', { events: 0, bytes: 0, names: 100000, tag: `m${i}` });
const full = r.db;
const d2 = await call('/mig/drop', { table: 'uses_names' });
out.dropFull = { rows: NAMES, dbBefore: full, ms: d2.ms, read: d2.read, written: d2.written, db: d2.db };
console.log(JSON.stringify(out, null, 1));
await mf.dispose();
