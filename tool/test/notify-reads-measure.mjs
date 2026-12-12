// A measurement, not a test (run: node test/notify-reads-measure.mjs [rows] [modules] [changed items]): notify's two reads
// of the uses in store mode (usesread.mjs storeSides) on a synthetic product, before and after the rows alone were read:
// the questions, the bytes answered and the time, each for the rows naming the changed module (GET /uses/rows) and for the
// sets read (GET /uses/module). The store is the service's own table code over node:sqlite in this process (usesservice.mjs),
// filled as the paged reads' test at scale fills a Durable Object (service/test/pages/worker.js): 203 modules, their sizes
// and providers skewed as a product's are (the earliest modules much used), each row a use, mock, place outside the standard,
// order fault, copy or package. The changed module is the most used one; `changed items` of its 30 items changed. A synthetic
// measure: not civicsmith, and not the Worker (its time to answer is this process's SQLite's, the network's is none).
// With P4_OLD_TOOL (a checkout from before, its tool/ and service/), `before` is that tool's own read; else this tool's
// `ctx.noticeSets === 'whole'`, the same read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { loadTree } from '../lib/notice/model.mjs';
import { storeSides } from '../lib/usesread.mjs';
import { branchSet } from '../lib/usesstore.mjs';
import { memoryStore } from './usesservice.mjs';

const ROWS = Number(process.argv[2]) || 100000;
const MODULES = Number(process.argv[3]) || 203;
const CHANGED = Number(process.argv[4]) || 2;
const OLD = process.env.P4_OLD_TOOL || null;
const oldSides = OLD ? (await import(pathToFileURL(path.join(OLD, 'tool/lib/usesread.mjs')).href)).storeSides : null;
const name = (i) => `mod-${String(i).padStart(3, '0')}`;

let seed = 12345;
const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x80000000; };
// a provider earlier than the module (the earliest much used)
const providerOf = (m) => name(Math.floor(m * rnd() ** 3));
const fill = (n) => { const out = []; for (let b = 0; b < n; b += 40) out.push({ file: `src/part-${Math.floor(rnd() * 900)}/file.mjs`, line: Math.floor(rnd() * 4000) + 1 }); return out; };
const item = () => `item${Math.floor(rnd() * 30)}`;
function entry(m) {
  const u = rnd();
  const size = rnd() < 0.01 ? 8000 + rnd() * 7000 : 60 + rnd() * 300;
  const p = providerOf(m);
  if (u < 0.80) return ['uses', { provider: p, item: item(), itemKind: 'function', type: 'call', route: rnd() < 0.15 ? { via: providerOf(m), item: item() } : 'direct', standard: true, value: 'whole', where: fill(size) }];
  if (u < 0.85) return ['uses', { provider: p, item: item(), itemKind: 'function', type: 'mock', route: 'direct', standard: true, where: fill(size) }];
  if (u < 0.93) return ['outside', { rule: 'R14', file: 'src/x.mjs', line: 1, ...(rnd() < 0.3 ? {} : { mayRefer: [rnd() < 0.4 ? '^' : rnd() < 0.5 ? '*' : p] }), where: fill(size) }];
  if (u < 0.95) return ['orderFaults', { provider: p, item: 'x', module: p, file: 'src/f.mjs', line: 1 }];
  if (u < 0.98) return ['copies', { provider: p, item: item(), file: 'data/x.json', pointer: '/a' }];
  return ['packages', { package: `pkg${Math.floor(rnd() * 50)}`, where: fill(size) }];
}

// the product: each module a folder of one file importing its three most used providers, and its uses data
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-reads-measure-'));
const w = (p, text) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), text); };
w('process.json', JSON.stringify({ process_folder: 'process/', test_command: 'node --test', language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] }, state: { url: 'https://svc.example', product: 'measure' } }));
w('process/modules/order.txt', `${Array.from({ length: MODULES }, (_, i) => name(i)).join('\n')}\n`);
const sizes = Array.from({ length: MODULES }, () => 150 + 12000 * rnd() ** 8);
const scale = ROWS / sizes.reduce((a, b) => a + b, 0);
const files = {};
for (let m = 0; m < MODULES; m++) {
  const id = name(m);
  w(`process/modules/${id}.json`, JSON.stringify({ name: id, files: [`src/${id}/`], tests: [`test/${id}/`], public: [`src/${id}/index.mjs`] }));
  const imports = m ? [...new Set([providerOf(m), providerOf(m), providerOf(m)])] : [];
  w(`src/${id}/index.mjs`, `${imports.map((p) => `import * as ${p.replace('-', '_')} from '../${p}/index.mjs';`).join('\n')}\nexport const x = 1;\n`);
  const data = { module: id, providers: [], uses: [], outside: [], orderFaults: [], copies: [], packages: [] };
  if (m) for (let k = Math.max(1, Math.round(sizes[m] * scale)); k > 0; k--) { const [list, x] = entry(m); data[list].push(x); }
  // every third module imports the changed module's module object (as 159 of civicsmith's 203 modules have theirs imported by
  // some module), at a line that is no `export *`: with a new plain name of the changed module, the read of before 12 Dec 2026
  // fell back to whole sets
  if (m % 3 === 1) data.uses.push({ provider: name(0), item: '*', itemKind: 'module', type: 'import', route: 'direct', standard: true, where: [{ file: `src/${id}/index.mjs`, line: 1 }] });
  data.providers = [...new Set(data.uses.map((u) => u.provider))];
  files[id] = data;
}
fs.cpSync(root, `${root}-after`, { recursive: true });

const t0 = performance.now();
const svc = memoryStore({ product: 'measure' });
let rows = 0; let bytes = 0;
for (const [m, data] of Object.entries(files)) {
  const set = branchSet(m, { branch: null, commit: 'a'.repeat(40), data, store: true });
  rows += set.rows; bytes += set.bytes;
  for (const e of set.events) svc.call(null, '/p/measure/events', { method: 'POST', body: e });
}
const loaded = Math.round(performance.now() - t0);

const changed = 'mod-000';
const items = Array.from({ length: CHANGED }, (_, i) => `item${i * 7}`);
let fresh = [];
const facts = () => [{ module: changed, telling: items, handles: [], through: false, fresh }];
function measure(what, sides, ctxMore = {}) {
  const tally = { rows: { asks: 0, bytes: 0, ms: 0 }, module: { asks: 0, bytes: 0, ms: 0 }, other: { asks: 0, bytes: 0, ms: 0 } };
  const call = (cfg, p, o = {}) => {
    const t = performance.now();
    const a = svc.call(cfg, p, o);
    const k = /\/uses\/rows\?/.test(p) ? 'rows' : /\/uses\/module\?/.test(p) ? 'module' : 'other';
    tally[k].asks += 1; tally[k].bytes += JSON.stringify(a).length; tally[k].ms += performance.now() - t;
    return a;
  };
  const ctx = { root, serviceCall: call, log: () => {}, ...ctxMore };
  const both = [{ dir: root, tree: loadTree(root), at: { pr: 9, side: 'before' } }, { dir: `${root}-after`, tree: loadTree(`${root}-after`), at: { pr: 9, side: 'after' } }];
  const t = performance.now();
  const got = sides(ctx, both, [changed], { facts });
  const ms = Math.round(performance.now() - t);
  const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
  const line = (k) => `${tally[k].asks} questions, ${mb(tally[k].bytes)}, ${(tally[k].ms / 1000).toFixed(1)} s in the store`;
  console.log(`${what}: ${(ms / 1000).toFixed(1)} s in all; the rows naming the changed module: ${line('rows')}; the sets read: ${line('module')}; modules written ${got.store.length}${got.narrow ? ` (${got.narrow.rows.length} of their rows alone, ${got.narrow.whole.length} whole)` : ''}`);
}

console.log(`a synthetic product: ${MODULES} modules, ${rows} rows in their current sets (${(bytes / 1048576).toFixed(0)} MB sent), loaded in ${(loaded / 1000).toFixed(0)} s; ${changed} changed in ${CHANGED} of its 30 items`);
measure(OLD ? 'before (the tool at its old commit)' : 'before (each side\'s set read whole)', oldSides ?? storeSides, OLD ? {} : { noticeSets: 'whole' });
measure('after (the rows alone)', storeSides);
// a new plain name of the changed module beside its changed items (process/research/notify-algorithm-12dec.md, change A)
fresh = ['brandNewName'];
if (OLD) measure('a new plain name, before (the tool at its old commit)', oldSides);
measure('a new plain name, after (the rows alone)', storeSides);
fresh = [];
// this machine's cache of the places that name no one module (change B): cold, then warm, then warm with one set replaced
const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-reads-measure-cache-'));
measure('with the cache, cold', storeSides, { usesCacheDir: cache });
measure('with the cache, warm', storeSides, { usesCacheDir: cache });
{
  const m = name(MODULES - 1);
  const data = { ...files[m], outside: [...files[m].outside, { rule: 'R1', file: 'src/new.mjs', line: 2, mayRefer: ['*'] }] };
  for (const e of branchSet(m, { branch: null, commit: 'c'.repeat(40), data, store: true }).events) svc.call(null, '/p/measure/events', { method: 'POST', body: e });
}
measure('with the cache, warm, one module\'s set replaced since', storeSides, { usesCacheDir: cache });
fs.rmSync(cache, { recursive: true, force: true });
svc.o.noNarrow = true;
measure('this tool, a store from before the narrow question', storeSides);
fs.rmSync(root, { recursive: true, force: true });
fs.rmSync(`${root}-after`, { recursive: true, force: true });
