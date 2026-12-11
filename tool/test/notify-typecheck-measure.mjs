// A measurement, not a test (run: node test/notify-typecheck-measure.mjs [modules] [files a module] [users] [full|narrow]):
// the reader's type check of notify (notice.mjs newTypeErrors, the step "N module(s) not told of N changed type(s) their
// uses still type-check against") on a synthetic product, its time and the process's peak memory. The product: `modules`
// modules, each a folder of `files a module` files (three in four code, one in four tests) with JSDoc kinds, functions that
// take and hand back a kind of an earlier module, and template strings and `+` (the values standing where any value is
// taken that the check reads); each module imports from three earlier ones, the earliest much used. The change: module 0's
// kind `Item` gains a field and one field's kind widens. The users checked are the first `users` modules after module 0
// that import it (each module's code and tests, both sides), as notify checks them, inside one run of whileFilesStay.
// `full` checks with one program over every file of each side (the tool before 11 Dec 2026), `narrow` with the tool's
// program now. Prints one JSON line: time, peak memory (resourceUsage maxRSS), files read, and the errors and slots found,
// with a digest of them, so that two modes' answers can be compared. A synthetic measure: not civicsmith.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { loadTree } from '../lib/notice/model.mjs';
import { newTypeErrors, typeCheckProgram } from '../lib/notice/notice.mjs';
import { whileFilesStay } from '../lib/notice/ts.mjs';

const MODULES = Number(process.argv[2]) || 200;
const FILES = Number(process.argv[3]) || 20;
const USERS = Number(process.argv[4]) || 75;
const MODE = process.argv[5] || 'narrow';
const name = (i) => `mod-${String(i).padStart(3, '0')}`;
const v = (i) => `m${i}`;

let seed = 4242;
const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x80000000; };
const providerOf = (m) => Math.floor(m * rnd() ** 3);

/** One code file of module m: its kinds, and functions over its providers' kinds. */
function codeFile(m, f, providers, after) {
  const L = [];
  for (const p of providers) L.push(`import * as ${v(p)} from '../../${name(p)}/src/f0.mjs';`);
  if (f > 0) L.push(`import * as own from './f0.mjs';`);
  const field = m === 0 && f === 0 && after ? 'string | number' : 'string';
  L.push('', '/**', ` * @typedef {object} Item`, ` * @property {${field}} id`, ' * @property {number} count',
    ' * @property {string[]} tags', ' * @property {{ at: number, by: string }} stamp', ...(m === 0 && f === 0 && after ? [' * @property {boolean} [fresh]'] : []), ' */', '');
  for (let k = 0; k < 6; k++) {
    const p = providers[k % Math.max(1, providers.length)];
    const kind = providers.length ? `${v(p)}.Item` : 'Item';
    L.push('/**', ` * @param {${kind}} it`, ' * @param {number} n', ' * @returns {Item}', ' */',
      `export function make${f}_${k}(it, n) {`,
      `  const label = \`\${it.id}:\${it.count + n}\`;`,
      `  const tags = it.tags.map((t) => t + '-' + n);`,
      `  return { id: label, count: it.count * n, tags, stamp: { at: it.stamp.at + n, by: String(it.stamp.by) } };`,
      '}', '');
    L.push('/**', ` * @param {Item[]} xs`, ' * @returns {Map<string, Item>}', ' */',
      `export function index${f}_${k}(xs) {`,
      '  const out = new Map();',
      '  for (const x of xs) out.set(`${x.id}`, x);',
      '  return out;',
      '}', '');
    if (f > 0) L.push(`export const again${f}_${k} = (/** @type {Item} */ x) => own.make0_${k}(x, ${k});`, '');
  }
  if (providers.length) {
    L.push('/**', ` * @param {${v(providers[0])}.Item} a`, ' */', `export function use${f}(a) {`,
      `  const b = ${v(providers[0])}.make0_0(a, 2);`, '  console.log(`seen ${b.id} ${a.stamp.by}`);', '  return JSON.stringify(b) + a.id;', '}', '');
  }
  return L.join('\n');
}
function testFile(m, f, providers) {
  return [`import * as own from '../../src/${name(m)}/f0.mjs';`,
    ...providers.map((p) => `import * as ${v(p)} from '../../src/${name(p)}/f0.mjs';`), '',
    `const it = { id: 'a', count: 1, tags: ['x'], stamp: { at: 1, by: 'me' } };`,
    `const got = own.make0_0(it, ${f});`, 'console.log(`got ${got.id} ${got.count}`);',
    ...providers.map((p) => `console.log(${v(p)}.make0_1(it, 1).id + 'x');`), ''].join('\n');
}

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-typecheck-measure-'));
const sides = { before: path.join(base, 'before'), after: path.join(base, 'after') };
const providersOf = [];
for (let m = 0; m < MODULES; m++) providersOf.push(m ? [...new Set([0, providerOf(m), providerOf(m)].filter((p) => m === 1 || rnd() < 0.5 || p !== 0))].slice(0, 3) : []);
for (const [side, root] of Object.entries(sides)) {
  const w = (p, text) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), text); };
  w('process.json', JSON.stringify({ process_folder: 'process/', test_command: 'node --test', language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }));
  w('process/modules/order.txt', `${Array.from({ length: MODULES }, (_, i) => name(i)).join('\n')}\n`);
  for (let m = 0; m < MODULES; m++) {
    const id = name(m);
    w(`process/modules/${id}.json`, JSON.stringify({ name: id, files: [`src/${id}/`], tests: [`test/${id}/`], public: [`src/${id}/f0.mjs`] }));
    const code = Math.max(1, Math.round(FILES * 0.75));
    for (let f = 0; f < code; f++) w(`src/${id}/f${f}.mjs`, codeFile(m, f, providersOf[m], side === 'after'));
    for (let f = 0; f < FILES - code; f++) w(`test/${id}/t${f}.test.mjs`, testFile(m, f, providersOf[m]));
  }
}
const users = [];
for (let m = 1; m < MODULES && users.length < USERS; m++) if (providersOf[m].includes(0)) users.push(name(m));

typeCheckProgram(MODE);
const t0 = performance.now();
const found = whileFilesStay(() => {
  const B = loadTree(sides.before), A = loadTree(sides.after);
  return users.map((u) => ({ user: u, fresh: newTypeErrors(B, A, u) }));
});
const ms = Math.round(performance.now() - t0);
const text = JSON.stringify(found);
const files = MODULES * FILES;
console.log(JSON.stringify({
  mode: MODE, modules: MODULES, files, users: users.length,
  userFiles: users.length * FILES, ms, peakMB: Math.round(process.resourceUsage().maxRSS / 1024),
  found: found.reduce((a, x) => a + x.fresh.length, 0), digest: createHash('sha256').update(text).digest('hex').slice(0, 16),
}));
fs.rmSync(base, { recursive: true, force: true });
