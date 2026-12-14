// The reference reader under the coding standard (notice/refs.mjs; design part 2, section 7): the reference cases of
// process/research/uses-metadata-25nov/every-reference.md and the holes of study-references.md §2.4, each a reference
// that today's settings hide and that the rules find, as a use or as a place outside the standard; ordinary code that
// keeps the standard raises nothing. Then the path rule (S5), order faults, copies (S13), test names (S12), the uses
// file's form, and push writing it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadTree } from '../lib/notice/model.mjs';
import { loadReader, makeProgram, ts } from '../lib/notice/ts.mjs';
import { check } from '../lib/notice/check.mjs';
import { newTypeErrors } from '../lib/notice/notice.mjs';
import { push } from '../lib/commands.mjs';
import { usesCmd, usesData, usesReading } from '../lib/usescmd.mjs';
import { authoredCopies, copiesPath, isCopiesPath, readUses, sameUses, usesPath, usesText, writeUses } from '../lib/usesfile.mjs';
import { git } from '../lib/util.mjs';
import { caseProduct, places, read, usesOf } from './refs-helpers.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';

// The providers of every case: a (animals), c (Cat), d (Dog), p (rows, amounts, words), q (a module that passes p's on).
const A = `export class Animal {
  constructor() { /** @type {string} */ this.name = 'animal'; }
}
/** @typedef {{ handle(a: Animal): void }} Handler */
/** @typedef {{ pet: Animal }} Box */
/**
 * @template T
 * @typedef {{ put(x: T): void, get(): T }} Holder
 */
export class Base {
  /**
   * @param {Animal} a
   * @returns {void}
   */
  handle(a) { void a; }
}
/**
 * @param {(x: number) => void} cb
 * @returns {void}
 */
export function each(cb) { cb(1); }
`;
const C = `import { Animal } from '../a/index.mjs';
export class Cat extends Animal {
  /** @returns {string} */
  meow() { return 'meow'; }
}
`;
const D = `import { Animal } from '../a/index.mjs';
export class Dog extends Animal {
  /** @returns {string} */
  bark() { return 'woof'; }
}
`;
const P = `/** @typedef {{ id: number, name: string }} Row */
/** @typedef {string & { readonly __kind: 'p.RowText' }} RowText */
/** @typedef {{ a: number, then(resolve: (v: string) => void): void }} Lazy */
/** @returns {Row[]} */
export function make() { return [{ id: 1, name: 'one' }]; }
export class PError extends Error {
  /** @param {string} code */
  constructor(code) { super(code); /** @type {string} */ this.code = code; }
}
/**
 * @param {unknown} x
 * @returns {Row}
 */
export function readRow(x) {
  if (typeof x === 'object' && x !== null && 'id' in x && 'name' in x && typeof x.id === 'number' && typeof x.name === 'string') return { id: x.id, name: x.name };
  throw new PError('not a row');
}
/**
 * @param {Row} r
 * @returns {RowText}
 */
export function encode(r) { return /** @type {RowText} */ (JSON.stringify(r)); }
/**
 * @param {RowText} t
 * @returns {Row}
 */
export function decode(t) { return readRow(JSON.parse(t)); }
export class Amount {
  /** @param {number} n */
  constructor(n) { /** @type {number} */ this.n = n; }
  /** @returns {string} */
  toString() { return String(this.n); }
  /** @returns {string} */
  format() { return 'GBP ' + String(this.n / 100); }
}
export class Gauge {
  /** @returns {number | string} */
  get value() { return Math.random() > 0.5 ? 1 : 'cat'; }
}
/** @type {unknown[]} */
const store = [];
/** @returns {unknown} */
export function take() { return store.pop(); }
/** @returns {Lazy} */
export function lazy() { return { a: 1, then(resolve) { resolve('from-then'); } }; }
/** @returns {string} */
export function dataPath() { return new URL('./data.json', import.meta.url).pathname; }
export const TITLE = 'Price list';
export const LIMIT = 250;
export const OP_PRICE = 'priceof';
export const WORDS = { title: 'Price list', empty: 'Nothing to price yet' };
`;
const Q = `import { make, encode } from '../p/index.mjs';
import { Cat } from '../c/index.mjs';
import { Dog } from '../d/index.mjs';
/** @import { Row, RowText } from '../p/index.mjs' */
/** @returns {Row[]} */
export function rows() { return make(); }
/** @returns {string} */
export function text() { return JSON.stringify(make()); }
/** @returns {RowText} */
export function encoded() { return encode({ id: 2, name: 'two' }); }
/** @returns {Array<Cat | Dog>} */
export function pets() { return [new Cat(), new Dog()]; }
`;
const BASE = { 'src/a/index.mjs': A, 'src/c/index.mjs': C, 'src/d/index.mjs': D, 'src/p/index.mjs': P, 'src/q/index.mjs': Q };
const product = (u, more = {}) => caseProduct({ ...BASE, 'src/u/index.mjs': u, ...more });
const lines = (r, rule) => r.outside.filter((o) => o.rule === rule && o.file === 'src/u/index.mjs').map((o) => o.line);

/** Today's settings (the check's, ts.mjs options()) on the user's files: the checker's complaints there. */
function todayComplaints(root) {
  loadReader();
  const tree = loadTree(root);
  const program = makeProgram(tree.byId.get('u').files);
  return tree.byId.get('u').files.flatMap((f) => program.getSemanticDiagnostics(program.getSourceFile(f)));
}

// ---- the reference cases (the R19 narrowing cases removed when R19 was lifted to guidance) ----

const CASES = [
  // A: values from channels without a kind, and kinds of one's own
  { id: 'A1 a cast of decoded foreign data', rule: 'R2', line: 5, u: `import { text } from '../q/index.mjs';
/** @typedef {{ id: number, name: string }} MyRow */
/** @returns {string} */
export function name() {
  const v = /** @type {MyRow} */ (JSON.parse(text()));
  return v.name;
}
` },
  { id: 'A2 narrowing of decoded foreign data', rule: 'R2', line: 5, u: `import { text } from '../q/index.mjs';
/** @returns {string} */
export function name() {
  const v = JSON.parse(text());
  if (typeof v === 'object' && v !== null && 'name' in v) return String(v.name);
  return '';
}
` },
  { id: 'A3 a message of kind any', rule: 'R1', line: 5, node: true, u: `import { parentPort } from 'node:worker_threads';
/** @type {string[]} */
export const seen = [];
parentPort?.on('message', (data) => {
  seen.push(data.name);
});
` },
  { id: 'A4 an environment value another module owns', rule: 'R12', line: 2, u: `/** @returns {string} */
export function url() { return process.env.PRICE_URL ?? ''; }
` },
  { id: 'A5 a guard written over values of c and d', rule: 'R3', line: 9, found: ['c:Cat'], u: `import { pets } from '../q/index.mjs';
/** @import { Cat } from '../c/index.mjs' */
/** @import { Dog } from '../d/index.mjs' */
/** a guard of its own, claiming c's kind for what d may hand out */
/**
 * @param {Cat | Dog} x
 * @returns {x is Cat}
 */
function isCat(x) { return 'meow' in x; }
/** @returns {string[]} */
export function sounds() { return pets().filter(isCat).map((c) => c.meow()); }
` },
  { id: 'A6 an own copy of a kind handed on', found: ['p:Row'], via: { provider: 'p', item: 'Row', route: { via: 'q', item: 'rows' } }, u: `import { rows } from '../q/index.mjs';
/** @typedef {{ id: number, name: string }} MyRow */
/** @returns {string[]} */
export function names() {
  /** @type {MyRow[]} */
  const mine = rows();
  return mine.map((r) => r.name);
}
` },
  // B: the checker's unsound points
  { id: 'B1 method-parameter bivariance in a kind', rule: 'R5', line: 4, u: `import { Dog } from '../d/index.mjs';
/** @import { Handler } from '../a/index.mjs' */
/** @type {Handler} */
export const h = {
  /** @param {Dog} d @returns {void} */
  handle(d) { d.bark(); },
};
` },
  { id: 'B1b a class override narrowing its parameter', rule: 'R5', line: 5, u: `import { Base } from '../a/index.mjs';
import { Dog } from '../d/index.mjs';
export class MyHandler extends Base {
  /** @param {Dog} d @returns {void} */
  handle(d) { d.bark(); }
}
` },
  { id: 'B2 a writable list of dogs given the kind of a list of animals', rule: 'R6', line: 8, u: `import { Dog } from '../d/index.mjs';
import { Cat } from '../c/index.mjs';
/** @import { Animal } from '../a/index.mjs' */
/** @returns {Dog[]} */
export function mix() {
  const dogs = [new Dog()];
  /** @type {Animal[]} */
  const animals = dogs;
  animals.push(new Cat());
  return dogs;
}
` },
  { id: 'B2b a writable member covariant', rule: 'R6', line: 8, u: `import { Dog } from '../d/index.mjs';
/** @import { Box } from '../a/index.mjs' */
/** @returns {Box} */
export function box() {
  /** @type {{ pet: Dog }} */
  const mine = { pet: new Dog() };
  /** @type {Box} */
  const theirs = mine;
  return theirs;
}
` },
  { id: 'B11 width into an optional member', rule: 'R6', line: 8, u: `import { make } from '../p/index.mjs';
/** @import { Cat } from '../c/index.mjs' */
/** @returns {string} */
export function f() {
  for (const row of make()) {
    /** @type {{}} */
    const w = row;
    const n = /** @type {{ name?: Cat }} */ (w);
    const cat = n.name;
    return cat ? cat.meow() : '';
  }
  return '';
}
` },
  { id: 'B5 an extra optional parameter', rule: 'R7', line: 5, u: `import { each } from '../a/index.mjs';
/** @import { Row } from '../p/index.mjs' */
/** @returns {void} */
export function go() {
  each(/** @param {number} x @param {Row} [r] @returns {void} */ (x, r) => { void x; void r; });
}
` },
  { id: 'B7 new Map() holds any', rule: 'R1', line: 4, u: `import { make } from '../p/index.mjs';
/** @returns {string} */
export function f() {
  const m = new Map();
  for (const r of make()) m.set('k', r);
  const got = m.get('k');
  return got.name;
}
` },
  { id: 'B8 a caught value', rule: 'R2', line: 4, u: `import { readRow } from '../p/index.mjs';
/** @returns {string} */
export function f() {
  try { readRow(1); return ''; } catch (e) { return e.code; }
}
` },
  { id: 'B9 a suppression comment', rule: 'R10', u: `/** @returns {number} */
export function f() {
  // @ts-ignore
  const x = /** @type {number} */ ('a');
  return x;
}
` },
  { id: 'B10 a member the language calls by itself', found: ['p:Amount#toString implicit'], u: `import { Amount } from '../p/index.mjs';
/** @returns {string} */
export function f() { return \`\${new Amount(5)}\`; }
` },
  { id: 'B4 Object.assign onto another module\'s value', rule: 'R8', line: 6, found: ['p:Row read'], u: `import { make } from '../p/index.mjs';
/** @returns {number} */
export function f() {
  let n = 0;
  for (const row of make()) {
    Object.assign(row, { name: 'patched' });
    const copy = Object.assign({}, row);
    n += copy.id;
  }
  return n;
}
` },
  { id: 'B3 an index read (found before and after)', found: ['p:Row read'], u: `import { make } from '../p/index.mjs';
/** @returns {string} */
export function f() { const rows = make(); return rows[5].name; }
` },
  { id: 'C1 a structured copy (found before and after)', found: ['p:Amount#format call'], u: `import { Amount } from '../p/index.mjs';
/** @returns {string} */
export function f() { return structuredClone(new Amount(1)).format(); }
` },
  { id: 'D1 a store of kind unknown, cast to an own kind', rule: 'R2', line: 4, u: `import { take } from '../p/index.mjs';
/** @typedef {{ id: number }} Mine */
/** @returns {number} */
export function f() { const m = /** @type {Mine} */ (take()); return m.id; }
` },
  // the converted forms
  { id: 'A1 converted: the owner\'s reader', none: true, found: ['p:Row', 'p:readRow'], u: `import { text } from '../q/index.mjs';
import { readRow } from '../p/index.mjs';
/** @returns {string} */
export function name() { return readRow(JSON.parse(text())).name; }
` },
  { id: 'A2 converted: a branded text, decoded by its owner', none: true, found: ['p:RowText', 'p:decode'], u: `import { encoded } from '../q/index.mjs';
import { decode } from '../p/index.mjs';
/** @returns {string} */
export function name() { return decode(encoded()).name; }
` },
  // study-references §2.4: the holes R1 to R12 left open
  { id: 'x1 a downcast', rule: 'R16', line: 6, u: `import { Animal } from '../a/index.mjs';
/**
 * @param {Animal} an
 * @returns {string}
 */
export function f(an) { return /** @type {import('../d/index.mjs').Dog} */ (an).bark(); }
` },
  { id: 'w1 then hidden by width', rule: 'R17', line: 5, u: `import { lazy } from '../p/index.mjs';
/** @returns {Promise<number>} */
export async function f() {
  /** @type {{ a: number }} */
  const x = lazy();
  const y = await x;
  return y.a;
}
` },
  { id: 'w3 Object.values re-exposes members a kind hides', rule: 'R17', line: 3, u: `import { make } from '../p/index.mjs';
/** @returns {number} */
export function f() { let n = 0; for (const r of make()) n += Object.values(r).length; return n; }
` },
  { id: 'w6 a receiver of another kind given to call', rule: 'R18', line: 3, u: `import { Amount } from '../p/index.mjs';
/** @returns {string} */
export function f() { return Amount.prototype.format.call({ n: 1 }); }
` },
  { id: 'w14 a generic kind through method syntax', rule: 'R5', line: 7, u: `import { Dog } from '../d/index.mjs';
/** @import { Animal, Holder } from '../a/index.mjs' */
/**
 * @param {Holder<Dog>} dogs
 * @returns {Holder<Animal>}
 */
export function f(dogs) { return dogs; }
` },
  { id: 'h2 a host value given a product kind', rule: 'R15', line: 4, node: true, u: `import fs from 'node:fs';
/** @typedef {{ readFileSync(path: string, enc: string): string }} Reader */
/** @type {Reader} */
export const reader = fs;
` },
];

for (const c of CASES) {
  test(`every reference: ${c.id}`, () => {
    const root = product(c.u);
    // Hidden today: under the check's settings the checker says nothing in the user's code.
    if (!c.node && !c.none && !['B3 an index read (found before and after)'].includes(c.id) && c.rule !== 'R10') assert.deepEqual(todayComplaints(root).map((d) => d.code), [], 'today\'s settings complain');
    const r = read(root, 'u');
    if (c.rule) {
      const at = lines(r, c.rule);
      assert.ok(at.length, `${c.rule} found: ${places(r).join('; ')}`);
      if (c.line) assert.ok(at.includes(c.line), `${c.rule} at line ${c.line}, found at ${at.join(', ')}`);
    }
    if (c.none) assert.deepEqual(places(r), []);
    for (const f of c.found ?? []) assert.ok(usesOf(r).some((u) => u.startsWith(f)), `${f} found among ${usesOf(r).join('; ')}`);
    if (c.via) assert.ok(r.uses.some((u) => u.provider === c.via.provider && u.item === c.via.item && JSON.stringify(u.route) === JSON.stringify(c.via.route)), JSON.stringify(r.uses));
  });
}

test('every reference: B12 an overload signature is a place in the module that writes it', () => {
  const root = caseProduct({ ...BASE, 'src/p/index.mjs': `${P}
/**
 * @overload
 * @param {string} x
 * @returns {string}
 */
/**
 * @param {unknown} x
 * @returns {unknown}
 */
export function pick(x) { return x; }
` });
  const r = read(root, 'p');
  assert.ok(r.outside.some((o) => o.rule === 'R10' && /@overload/.test(o.what)), places(r).join('; '));
  // D1, in p: nothing untyped handed out (R4), on the export that hands out unknown.
  assert.ok(r.outside.some((o) => o.rule === 'R4' && o.item === 'take'), places(r).join('; '));
});

test('every reference: A4 names the module that may own the setting: the earlier boundary modules the facility list names', () => {
  const root = product(CASES.find((c) => c.id.startsWith('A4')).u, { 'process/modules/facilities.json': facilityList([], { boundary: ['p'] }) });
  const r = read(root, 'u');
  assert.deepEqual(r.outside.filter((o) => o.rule === 'R12').map((o) => [o.mayRefer, o.waitsOn]), [[['p'], 'p: an accessor for PRICE_URL']]);
});

// ---- the modules a place may refer to, where the reader knows the kinds (the owner's decision, 7 Dec 2026) ----

test('a place whose kinds the reader knows names the modules that declare them, not a module it cannot name (*)', () => {
  const at = (id) => {
    const c = CASES.find((x) => x.id.startsWith(id));
    const o = read(product(c.u), 'u').outside.find((x) => x.rule === c.rule && x.line === c.line);
    return [...o.mayRefer].sort();
  };
  assert.deepEqual(at('B2 '), ['a', 'd'], 'R6: a list of d\'s Dog given a list of a\'s Animal');
  assert.deepEqual(at('B2b'), ['a', 'd'], 'R6: a member of d\'s Dog given a\'s Box (Dog extends a\'s Animal)');
  assert.deepEqual(at('x1'), ['a', 'd'], 'R16: a\'s Animal cast down to d\'s Dog');
  assert.deepEqual(at('w1'), ['p'], 'R17: p\'s Lazy given an own kind, its then dropped');
  assert.deepEqual(at('w3'), ['p'], 'R17: Object.values of p\'s Row');
  assert.deepEqual(at('h2'), [], 'R15: the host\'s fs given an own kind');
  assert.deepEqual(at('A1 a cast'), [], 'R2: decoded data cast to an own kind');
  assert.deepEqual(at('D1'), [], 'R2: a value of kind unknown cast to an own kind');
  // where a kind cannot be resolved: a module the tool cannot name
  assert.deepEqual(at('A2 narrowing'), ['*'], 'R2: a member read off a value of kind unknown names no kind');
  assert.deepEqual(at('B11'), ['*'], 'R6: from {}, which may hold any object');
});

test('a place names a module it cannot name (*) where a kind cannot be resolved: unknown, an unconstrained generic, a structural kind a caller hands in', () => {
  const root = product(`import { make } from '../p/index.mjs';
/** @import { Row } from '../p/index.mjs' */
/** @import { Dog } from '../d/index.mjs' */
/** @typedef {{ id: number }} Mine */
/** @typedef {{ id: number, extra: string }} MineMore */
/**
 * @template T
 * @param {T} x
 * @returns {number}
 */
export function generic(x) { return /** @type {Mine} */ (x).id; }
/**
 * @param {{ id: number }} x
 * @returns {number}
 */
export function loose(x) { return /** @type {MineMore} */ (x).id; }
/**
 * @param {Mine} x
 * @returns {string}
 */
export function own(x) { return /** @type {MineMore} */ (x).extra; }
/**
 * @param {Row} r
 * @returns {string}
 */
export function theirs(r) { return /** @type {Row & { extra: Dog }} */ (r).extra.bark(); }
/**
 * @param {string} k
 * @returns {unknown}
 */
export function computed(k) { const r = make()[0]; return r[/** @type {keyof Row} */ (k)] ?? /** @type {Record<string, number>} */ (/** @type {unknown} */ (r))[k]; }
/**
 * @param {Row} r
 * @param {string} k
 * @returns {unknown}
 */
export function member(r, k) { return /** @type {{ [k: string]: unknown }} */ (r)[k]; }
`);
  const r = read(root, 'u');
  const may = (rule, line) => r.outside.filter((o) => o.rule === rule && o.line === line).map((o) => [...o.mayRefer].sort());
  assert.deepEqual(may('R16', 11), [['*']], 'a value of a type parameter with no constraint');
  assert.deepEqual(may('R16', 16), [['*']], 'a parameter of a structural kind written in place: a caller may hand in any module\'s value');
  assert.deepEqual(may('R16', 21), [[]], 'own kinds only: refers to no other module');
  assert.deepEqual(may('R16', 26), [['a', 'd', 'p']], 'p\'s Row cast down to a kind that holds d\'s Dog, which extends a\'s Animal');
  assert.deepEqual(may('R17', 37), [['*']], 'p\'s Row given a kind whose members are of kind unknown');
});

test('S3 and R2 by a guard: a computed member of a product kind names its module; a guard\'s kind names its module', () => {
  const root = product(`import { make } from '../p/index.mjs';
import { text } from '../q/index.mjs';
/** @import { Row } from '../p/index.mjs' */
/**
 * @param {string} k
 * @returns {unknown}
 */
export function pick(k) { const r = make()[0]; return Reflect.get(r, k) ?? r[/** @type {any} */ (k)]; }
/**
 * @param {unknown} v
 * @returns {v is Row}
 */
function isRow(v) { return typeof v === 'object' && v !== null; }
/** @returns {number} */
export function id() { const v = JSON.parse(text()); return isRow(v) ? v.id : 0; }
`);
  const r = read(root, 'u');
  const may = (rule) => r.outside.filter((o) => o.rule === rule).map((o) => [o.line, [...o.mayRefer].sort()]);
  assert.deepEqual(may('S3'), [[8, ['p']]], places(r).join('; '));
  assert.deepEqual(may('R2'), [[15, ['p']]], places(r).join('; '));
});

// ---- ordinary code that keeps the standard raises nothing ----

/** A facility list in build text 2c's form: each name in the process, those in `out` reaching out. */
const facilityList = (names, { out = [], boundary = [] } = {}) => ({ versions: { node: '22.12.0', workerd: '2026-11-01' }, boundary,
  facilities: [...new Set([...names, ...out])].map((name) => ({ name, reach: out.includes(name) ? 'out' : 'in' })) });
test('every reference: the controls, ordinary code, raise no place at all once its facilities are on the list', () => {
  // A1b: an own channel decoded to an own kind. K1: spread, destructuring, a generic identity, for...of, a read-only
  // list parameter, a structural parameter, catch with instanceof of the provider's class; a test with written names.
  const root = product(`import { readFileSync } from 'node:fs';
import { make, PError, readRow } from '../p/index.mjs';
/** @typedef {{ id: number }} Own */
/** @returns {number} */
export function own() {
  const v = /** @type {Own} */ (JSON.parse(readFileSync(new URL('./data.json', import.meta.url), 'utf8')));
  return v.id;
}
/**
 * @template T
 * @param {T} x
 * @returns {T}
 */
function id(x) { return x; }
/**
 * @param {ReadonlyArray<{ name: string }>} list
 * @returns {string[]}
 */
function names(list) { return list.map((x) => x.name); }
/** @returns {string} */
export function all() {
  /** @type {string[]} */
  const out = [];
  for (const r of make()) {
    const { name } = r;
    const copy = { ...r };
    out.push(id(name), copy.name);
  }
  try { readRow(1); } catch (e) { if (e instanceof PError) out.push(e.code); }
  return [...names(make()), ...out].join(',');
}
`, { 'src/u/data.json': '{ "id": 3 }\n', 'test/u/u.test.mjs': `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all } from '../../src/u/index.mjs';
test('u > lists every name', () => { assert.equal(all().split(',').length, 3); });
` });
  const first = read(root, 'u');
  assert.deepEqual(places(first), [], 'no place but the facility rule\'s own');
  // the tool classifies the host's facilities: only the file read, which reaches out, outside a boundary module, is a place
  assert.deepEqual(first.outside.map((o) => `${o.rule} ${o.what}`), ['R14 uses node:fs.readFileSync, which reaches out, outside a boundary module']);
  // the product's facility list, beside the module list (build text 2c), names u a boundary module
  write(root, { 'process/modules/facilities.json': { versions: { node: '22.12.0' }, boundary: ['u'], facilities: [] } });
  const r = read(root, 'u');
  assert.deepEqual(r.outside, []);
  assert.deepEqual(r.orderFaults, []);
  assert.deepEqual(r.copies, []);
  assert.deepEqual(r.providers, ['p']);
  // what is used, by name, by type and through the conversions it makes
  for (const f of ['p:make call', 'p:PError', 'p:Row read', 'p:readRow call']) assert.ok(usesOf(r).some((u) => u.startsWith(f)), `${f} among ${usesOf(r).join('; ')}`);
  assert.ok(r.facilities.includes('node:fs.readFileSync') && r.facilities.includes('JSON.parse'), r.facilities.join(', '));
});

// ---- the path rule (S5, S6) ----

test('S5: a cwd-relative path is always a place; an anchored literal join to the own folder is not; a path into another module\'s folder names it', () => {
  const root = product(`import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, basename } from 'node:path';
import { dataPath } from '../p/index.mjs';
/**
 * @param {string} name
 * @param {string} given
 * @returns {string[]}
 */
export function f(name, given) {
  return [
    readFileSync('src/p/data.json', 'utf8'),
    readFileSync(new URL('./own.json', import.meta.url), 'utf8'),
    readFileSync(join(import.meta.dirname, '../p/data.json'), 'utf8'),
    readFileSync(join(import.meta.dirname, 'fixtures', basename(name)), 'utf8'),
    readFileSync(given, 'utf8'),
    readFileSync(dataPath(), 'utf8'),
    spawnSync(process.execPath, [new URL('../q/cli.mjs', import.meta.url).pathname]).stdout,
    spawnSync(process.execPath, [join(import.meta.dirname, 'own-cli.mjs')]).stdout,
  ];
}
`);
  const r = read(root, 'u');
  const s5 = (line) => r.outside.find((o) => o.rule === 'S5' && o.line === line);
  assert.match(s5(12).what, /relative to the working directory/);
  assert.deepEqual(s5(12).mayRefer, ['p']);
  assert.equal(s5(13), undefined, 'an anchored URL to its own folder');
  assert.deepEqual(s5(14).mayRefer, ['p']);
  assert.match(s5(14).what, /into p's folder/);
  assert.equal(s5(15), undefined, 'a run-time name only through basename, under its own folder');
  assert.deepEqual(s5(16).mayRefer, ['*']); // a cwd-relative path the tool cannot name the module for
  assert.equal(s5(17), undefined, 'the result of the owner\'s reader');
  assert.deepEqual(r.outside.filter((o) => o.rule === 'S6').map((o) => [o.line, o.mayRefer]), [[18, ['q']]]);
  assert.ok(usesOf(r).includes('p:dataPath call'));
});

test('S5: a test reading another module\'s fixture is a place, with the tests it sits in', () => {
  const root = product('export const x = 1;\n', { 'test/u/u.test.mjs': `import { test } from 'node:test';
import { readFileSync } from 'node:fs';
function fixture() { return readFileSync(new URL('../../src/p/fixture.json', import.meta.url), 'utf8'); }
test('u > reads a saved row', () => { fixture(); });
` });
  const o = read(root, 'u').outside.find((x) => x.rule === 'S5');
  assert.deepEqual([o.file, o.side, o.line, o.mayRefer, o.tests], ['test/u/u.test.mjs', 'test', 3, ['p'], ['u > reads a saved row']]);
  assert.equal(o.waitsOn, 'p: an exported reader or accessor');
});

// A product's fault (plan-work, 9 Dec): its test world is another module's fixture world with its own parts added
// (Object.assign: a value of kind A & B). Each member from A is still a read of A's provider, as for A alone; B's are its own.
const WORLD = `/** @typedef {{ plans: string[], owner: string, toString(): string }} World */
/** @returns {World} */
export function world() { return { plans: [], owner: 'x', toString: () => 'world' }; }
`;
/** The reads, implicit members and S5 places of p's fixture members in u's test, for the world made as `make`. */
function fixtureReads(make, use) {
  const root = product('export const x = 1;\n', { 'test/p/fixture.mjs': WORLD, 'test/u/u.test.mjs': `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from '../p/fixture.mjs';
test('u > reads the world', () => {
  ${make}
  ${use}
});
` });
  const r = read(root, 'u');
  return {
    uses: usesOf(r).filter((u) => / (read|implicit member)$/.test(u) && !/:world /.test(u)),
    s5: r.outside.filter((o) => o.rule === 'S5' && o.line === 5 + make.split('\n').length).map((o) => o.what).sort(),
  };
}

test('S5: a whole read of a value whose kind is an intersection reads each member of another module\'s part, as of that part alone', () => {
  const alone = 'const w = world();';
  const assigned = 'const w = Object.assign(world(), { own: 1 });';
  const annotated = `/** @type {import('../p/fixture.mjs').World & { own: number }} */
  const w = Object.assign(world(), { own: 1 });`;
  const every = ['p:test/p/fixture.mjs:owner read', 'p:test/p/fixture.mjs:plans read', 'p:test/p/fixture.mjs:toString read'];
  for (const use of ['assert.deepEqual(w, {});', 'JSON.stringify(w);']) {
    assert.deepEqual(fixtureReads(alone, use).uses, every, `${use} of World`);
    for (const make of [assigned, annotated]) {
      const got = fixtureReads(make, use);
      assert.deepEqual(got.uses, every, `${use} of World & { own }: ${make}`);
      assert.deepEqual(got.s5, fixtureReads(alone, use).s5, 'the same places as for World alone');
      assert.ok(got.s5.some((w) => /test\/p\/fixture\.mjs:plans/.test(w)), JSON.stringify(got.s5));
    }
  }
});

test('S5: a member read, and an implicit member, of a value whose kind is an intersection are its parts\' own', () => {
  for (const make of ['const w = world();', 'const w = Object.assign(world(), { own: 1 });', `/** @type {import('../p/fixture.mjs').World & { own: number }} */
  const w = Object.assign(world(), { own: 1 });`]) {
    assert.deepEqual(fixtureReads(make, 'void [w.plans, w.owner];').uses, ['p:test/p/fixture.mjs:owner read', 'p:test/p/fixture.mjs:plans read'], make);
    assert.deepEqual(fixtureReads(make, 'void `${w}`;').uses, ['p:test/p/fixture.mjs:toString implicit member'], make);
  }
});

// civicsmith (10 Dec 2026): a helper for other modules' tests is an interface file (build text 2, section 3), and it lies
// under its module's tests; the model drew interface files from code files alone, so every use of one was an S5 place.
test('S5: a helper for other modules\' tests that its module lists in `public` is in its interface; one it does not list is not', () => {
  const HARNESS = `/** @param {string} x
 * @returns {{ ok: true, value: string }} */
export function ok(x) { return { ok: true, value: x }; }
/** @returns {Promise<string>} */
export async function boot() { return 'up'; }
`;
  const files = { 'test/p/fixture.mjs': WORLD, 'test/p/harness.mjs': HARNESS, 'test/u/u.test.mjs': `import { test } from 'node:test';
import { world } from '../p/fixture.mjs';
import { ok, boot } from '../p/harness.mjs';
/** @import { World } from '../p/fixture.mjs' */
test('u > uses the shared world', async () => {
  /** @type {World} */
  const w = world();
  void w.plans; void ok('a'); void (await boot());
});
` };
  const listed = read(caseProduct(files, { entries: { p: { public: ['src/p/index.mjs', 'test/p/fixture.mjs', 'test/p/harness.mjs'] } } }), 'u');
  assert.deepEqual(places(listed), []);
  assert.deepEqual(usesOf(listed).filter((u) => / (call|read|type named)$/.test(u)), ['p:World read', 'p:World type named', 'p:World.plans read', 'p:boot call', 'p:ok call', 'p:world call']);
  const unlisted = read(caseProduct(files), 'u');
  assert.ok(places(unlisted).length && places(unlisted).every((p) => p.startsWith('S5 test/u/u.test.mjs:')), JSON.stringify(places(unlisted)));
});

test('S5: a file in a temporary folder the test makes itself (mkdtemp) or under the system\'s (tmpdir) is no place (R22)', () => {
  const root = product('export const x = 1;\n', { 'test/u/u.test.mjs': `import { test, beforeEach } from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'u-'));
/** @type {string} */
let each = '';
beforeEach(() => { each = mkdtempSync(join(tmpdir(), 'u-each-')); });
/** @type {string} */
let mixed = mkdtempSync(join(tmpdir(), 'u-mixed-'));
/** @param {string} given @returns {void} */
export function reset(given) { mixed = given; }
test('u > writes and reads back in its own folders', async () => {
  writeFileSync(join(dir, 'a.json'), '{}');
  readFileSync(\`\${each}/b.json\`, 'utf8');
  readFileSync(join(await mkdtemp(join(tmpdir(), 'u-p-')), 'c.json'), 'utf8');
  readFileSync(join(tmpdir(), 'u-fixed.json'), 'utf8');
  readFileSync(join(mixed, 'd.json'), 'utf8');
});
` });
  const s5 = read(root, 'u').outside.filter((o) => o.rule === 'S5').map((o) => [o.line, o.what]);
  // only the variable a caller may set to any path stays a place
  assert.deepEqual(s5, [[19, 'readFileSync of a path that the tool cannot work out']]);
});

// ---- order faults ----

test('a reference to a later module is an order fault, not a use; check refuses it from the uses file', () => {
  const root = caseProduct({ ...BASE, 'src/u/index.mjs': 'export const x = 1;\n', 'src/u1/index.mjs': `import { x } from '../u/index.mjs';
import { make } from '../p/index.mjs';
/** @returns {number} */
export function f() { return x + make().length; }
` });
  const tree = loadTree(root);
  const r = read(root, 'u1');
  assert.deepEqual(r.providers, ['p']);
  assert.deepEqual([...new Set(r.orderFaults.map((o) => `${o.provider}:${o.item}`))], ['u:x']);
  assert.ok(!r.uses.some((u) => u.provider === 'u'));
  writeUses(root, 'u1', usesData(tree, 'u1', 'c'.repeat(40)), { cfg: tree.cfg });
  const c = check(loadTree(root), 'u1');
  assert.ok(c.refusals.some((x) => /^src\/u1\/index\.mjs:\d+$/.test(x.at) && /uses u x \(\w+\), and u is later in the order/.test(x.text)), JSON.stringify(c.refusals));
});

test('a host global is the host\'s: a later module that writes a member of process (process.env.TMPDIR = ...) and calls on its streams makes it no item of its own, and an earlier module\'s reads of process.stdout are no order fault (civicsmith setup-words, 10 Dec 2026)', () => {
  const root = caseProduct({
    'src/a/index.mjs': `/** @returns {void} */
export function main() {
  process.stdout.write('done\\n');
  process.stderr.write('warn\\n');
}
`,
    'src/u/index.mjs': "export { block } from './stdio.mjs';\nprocess.env.TMPDIR = '/tmp/u';\n",
    'src/u/stdio.mjs': `/** @returns {void} */
export function block() { for (const s of [process.stdout, process.stderr]) s._handle?.setBlocking?.(true); }
process.stdout._handle?.setBlocking?.(true);
process.exitCode = 0;
`,
    'test/a/a.test.mjs': `import { test } from 'node:test';
import '../../src/u/index.mjs';
import { main } from '../../src/a/index.mjs';
test('a > runs', () => { main(); });
`,
  }, { order: ['a', 'u'] });
  const tree = loadTree(root);
  const r = read(root, 'a');
  // the test's import of the later module stays an order fault; the code's reads of process are the host's
  assert.deepEqual(r.orderFaults.map((o) => `${o.provider}:${o.item} ${o.file}:${o.line}`), ['u:* test/a/a.test.mjs:2']);
  assert.ok(!r.uses.some((u) => u.provider === 'u'));
  assert.ok(!r.outside.some((o) => /process/.test(o.what) && o.rule !== 'R14'), JSON.stringify(r.outside));
  writeUses(root, 'a', usesData(tree, 'a', 'c'.repeat(40)), { cfg: tree.cfg });
  const c = check(loadTree(root), 'a');
  assert.ok(!c.refusals.some((x) => /^src\/a\//.test(x.at)), JSON.stringify(c.refusals));
  // the writer keeps its places as before: the members it writes and calls on are host facilities
  const u = read(root, 'u');
  assert.ok(!u.uses.length && !u.orderFaults.length);
  assert.ok(u.outside.some((o) => o.file === 'src/u/index.mjs' && o.line === 2 && /process\.env|NodeProcess\.env/.test(o.what)), JSON.stringify(u.outside));
});

// ---- copies (S13) ----

test('S13: marked copies are uses, with drift shown; exact copies are listed; a hand-written data copy is kept', () => {
  const root = product(`import { WORDS } from '../p/index.mjs';
const copyOf_p_TITLE = 'Price list';
/** @copyof p:LIMIT */
const max = 200;
/** @returns {string[]} */
export function f() { return [copyOf_p_TITLE, String(max), WORDS.empty, 'price' + 'of']; }
`, {
    'test/u/u.test.mjs': `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { f } from '../../src/u/index.mjs';
test('u > lists the words', () => { assert.equal(f()[0], 'Price list'); });
test('u > a chance match', () => { assert.equal(f().length, /** @notcopy */ ('Price list').length - 6); });
`,
    'test/u/fixture.json': '{ "heading": "Price list", "op": "priceof" }\n',
    'process/modules/u.uses.json': { module: 'u', copies: [{ provider: 'p', item: 'OP_PRICE', file: 'test/u/fixture.json', pointer: '/op' }] },
  });
  const r = read(root, 'u');
  const m = (pred) => r.marked.filter(pred);
  const c = (pred) => r.candidates.filter(pred);
  assert.deepEqual(m((x) => x.marked === 'copyOf_p_TITLE').map((x) => [x.provider, x.item, x.line]), [['p', 'TITLE', 2]]);
  assert.deepEqual(m((x) => x.marked === '@copyof p:LIMIT').map((x) => x.differs), [{ here: 200, provider: 250 }]);
  assert.deepEqual(c((x) => x.file === 'src/u/index.mjs').map((x) => `${x.provider}:${x.item}@${x.line}`), ['p:OP_PRICE@6']);
  assert.deepEqual(c((x) => x.file === 'test/u/u.test.mjs').map((x) => `${x.provider}:${x.item}@${x.line} ${x.test}`).sort(), ['p:TITLE@4 u > lists the words', 'p:WORDS.title@4 u > lists the words']);
  assert.deepEqual(c((x) => x.file === 'test/u/fixture.json').map((x) => `${x.item}${x.pointer}`).sort(), ['TITLE/heading', 'WORDS.title/heading']);
  // the uses file keeps the hand-written copy in a JSON file as written (build text 2c)
  assert.deepEqual(r.copies, [{ provider: 'p', item: 'OP_PRICE', file: 'test/u/fixture.json', pointer: '/op' }]);
  // a marked copy is read as a use of the item; so is the hand-written one, at its line
  for (const f of ['p:TITLE marked copy', 'p:LIMIT marked copy', 'p:OP_PRICE marked copy']) assert.ok(usesOf(r).includes(f), `${f} among ${usesOf(r).join('; ')}`);
  assert.deepEqual(r.uses.find((u) => u.item === 'OP_PRICE').where, [{ file: 'test/u/fixture.json', side: 'test', line: 1 }]);
});

test('S13 (PR 9): the hand-written copies come from the module\'s copies file, their authored home; with none, from its uses file, as before; the uses file says the same either way', () => {
  const U = "import { LIMIT } from '../p/index.mjs';\n/** @returns {number} */\nexport function f() { return LIMIT; }\n";
  const P = '/** @type {number} */\nexport const LIMIT = 250;\n/** @type {string} */\nexport const OP_PRICE = "priceof";\n';
  const X = { provider: 'p', item: 'OP_PRICE', file: 'test/u/fixture.json', pointer: '/op' };
  const Y = { provider: 'p', item: 'LIMIT', file: 'test/u/fixture.json', pointer: '/max' };
  const root = product(U, { 'src/p/index.mjs': P, 'test/u/fixture.json': '{ "op": "priceof", "max": 250 }\n', 'process/modules/u.uses.json': { module: 'u', copies: [X] } });
  const tree = () => loadTree(root);
  const cfg = tree().cfg;
  // no copies file yet: the uses file's copies, kept as written (nothing is lost before a copies file is made)
  assert.deepEqual(read(root, 'u').copies, [X]);
  assert.deepEqual(authoredCopies(root, 'u', { cfg }), [X]);
  // the uses file as the tool writes it now ...
  writeUses(root, 'u', usesData(tree(), 'u', 'c'.repeat(40)), { cfg });
  const before = readFileSync(join(root, usesPath(cfg, 'u')), 'utf8');
  // ... is byte for byte the same once the same copies move to their authored home
  write(root, { [copiesPath(cfg, 'u')]: [X] });
  assert.equal(usesText(usesData(tree(), 'u', 'c'.repeat(40))), before);
  // the copies file is the source: what it says, not the uses file, is what the uses file carries, and each entry is a use
  write(root, { [copiesPath(cfg, 'u')]: [Y] });
  const r = read(root, 'u');
  assert.deepEqual(r.copies, [Y]);
  assert.ok(usesOf(r).includes('p:LIMIT marked copy'), usesOf(r).join('; '));
  assert.ok(!usesOf(r).includes('p:OP_PRICE marked copy'), usesOf(r).join('; '));
  // an empty list says the module has none; a file that does not read as a list keeps the uses file's
  write(root, { [copiesPath(cfg, 'u')]: [] });
  assert.deepEqual(read(root, 'u').copies, []);
  write(root, { [copiesPath(cfg, 'u')]: '{ not json' });
  assert.deepEqual(read(root, 'u').copies, [X]);
  assert.equal(isCopiesPath(cfg, 'process/modules/u.copies.json'), true);
  assert.equal(isCopiesPath(cfg, 'process/modules/u.uses.json'), false);
});

test('PR 9: a job that changes only its module\'s copies file rewrites its uses file with them; a copies file is not a module-list change', () => {
  const files = {
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'p\nu\n',
    'process/modules/p.json': { name: 'p', files: ['src/p/'], tests: ['test/p/'], public: ['src/p/index.mjs'] },
    'process/modules/u.json': { name: 'u', files: ['src/u/'], tests: ['test/u/'], public: ['src/u/index.mjs'] },
    'src/p/index.mjs': '/** @type {number} */\nexport const LIMIT = 5;\n',
    'src/u/index.mjs': "import { LIMIT } from '../p/index.mjs';\n/** @returns {number} */\nexport function max() { return LIMIT; }\n",
    'test/u/limits.json': '{ "max": 7 }\n',
  };
  const root = makeRepo(files);
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const { ctx } = ctxFor(root, fakeGitHub());
  const pushed = () => { const before = git(['rev-parse', 'HEAD'], { cwd: root }); push(ctx, { _: [] }); return git(['diff', '--name-only', before, 'HEAD'], { cwd: root }).split('\n').filter(Boolean); };
  git(['checkout', '-q', '-b', 'job/u/1', 'origin/tranche'], { cwd: root });
  commit(root, { 'process/modules/u.md': '- **R1** [met] one\n' });
  assert.deepEqual(pushed(), ['process/modules/u.uses.json']);
  assert.deepEqual(readUses(root, 'u', { ref: 'HEAD' }).copies, []);
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  // the job writes the copy into its authored home; push carries it into the uses file
  git(['checkout', '-q', '-b', 'job/u/2', 'origin/tranche'], { cwd: root });
  const c = { provider: 'p', item: 'LIMIT', file: 'test/u/limits.json', pointer: '/max' };
  commit(root, { 'process/modules/u.copies.json': [c] });
  assert.deepEqual(pushed(), ['process/modules/u.uses.json']);
  assert.deepEqual(readUses(root, 'u', { ref: 'HEAD' }).copies, [c]);
  assert.ok(readUses(root, 'u', { ref: 'HEAD' }).uses.some((x) => x.provider === 'p' && x.item === 'LIMIT' && x.type === 'marked copy'));
  // pushed again with nothing new: the same file, not written again
  assert.deepEqual(pushed(), []);
});

// ---- test names (S12) and places ----

test('S12: each place in a test names the full name of each test case that holds it or calls a helper that does', () => {
  const root = product('export const x = 1;\n', { 'test/u/u.test.mjs': `import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { make } from '../../src/p/index.mjs';
function firstName() { for (const r of make()) return r.name; return ''; }
describe('rows', () => {
  test('the first is one', () => { assert.equal(firstName(), 'one'); });
  test('there is one', () => { assert.equal(make().length, 1); });
});
const name = 'computed';
test(name, () => {});
` });
  const r = read(root, 'u');
  const make = r.uses.find((u) => u.provider === 'p' && u.item === 'make' && u.type === 'call');
  assert.deepEqual(make.where, [
    { file: 'test/u/u.test.mjs', side: 'test', line: 4, test: 'rows > the first is one' },
    { file: 'test/u/u.test.mjs', side: 'test', line: 7, test: 'rows > there is one' },
  ]);
  assert.deepEqual(r.outside.filter((o) => o.rule === 'S12').map((o) => [o.line, o.what]), [[10, 'a test whose name is not written out']]);
});

test('a place in a helper shared by many test cases names the first three and counts the rest (a uses file stays small)', () => {
  const cases = ['a', 'b', 'c', 'd', 'e'].map((n) => `  test('${n}', () => { assert.equal(firstName(), 'one'); });`).join('\n');
  const root = product('export const x = 1;\n', { 'test/u/u.test.mjs': `import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { make } from '../../src/p/index.mjs';
function firstName() { for (const r of make()) return r.name; return ''; }
describe('rows', () => {
${cases}
});
` });
  const r = read(root, 'u');
  const make = r.uses.find((u) => u.provider === 'p' && u.item === 'make' && u.type === 'call');
  assert.deepEqual(make.where.map((w) => w.test).sort(), ['and 2 more test cases', 'rows > a', 'rows > b', 'rows > c']);
});

// ---- the other rules of form: loading, namespaces, shared state, code from text, the host's facilities ----

test('S2, S3, S8, S9, R14, R21, R22: each breach is a place with its rule; nothing is refused', () => {
  const root = product(`import * as P from '../p/index.mjs';
/** @param {string} which @param {'TITLE' | 'OP_PRICE'} known @returns {Promise<unknown>} */
export async function f(which, known) {
  void P[known];
  void P[/** @type {'TITLE'} */ (which)];
  const k = Symbol.for('shared');
  void k;
  return import(which);
}
/** @returns {unknown} */
export function g() { return eval('1 + 1'); }
setInterval(() => {}, 1000);
export let counter = 0;
`, { 'test/u/u.test.mjs': `import { test } from 'node:test';
test('u > times itself', () => { console.log(Date.now()); });
` });
  write(root, { 'process/modules/facilities.json': facilityList([]) });
  const r = read(root, 'u');
  const at = (rule) => r.outside.filter((o) => o.rule === rule).map((o) => `${o.file.split('/')[0]}:${o.line}`);
  assert.deepEqual(at('S2'), ['src:8']);
  assert.deepEqual(at('S8').sort(), ['src:13', 'src:6']);
  assert.deepEqual(at('S9'), ['src:11']);
  // A bare top-level timer is no longer an R21 place (its timer part is lifted; the fixture's setInterval at src:12 is clean).
  assert.deepEqual(at('R21'), []);
  assert.deepEqual(at('R22'), ['test:2']);
  // facilities the tool classifies as reaching out (the console, the clock), used outside a boundary module; a timer is `in`
  assert.ok(r.outside.some((o) => o.rule === 'R14' && /uses console\.log, which reaches out, outside a boundary module/.test(o.what) && o.side === 'test'));
  assert.ok(r.outside.some((o) => o.rule === 'R14' && /uses DateConstructor\.now, which reaches out, outside a boundary module/.test(o.what) && o.side === 'test'));
  // a bare intra-process timer reaches nowhere outside the process: no R14 for it
  assert.ok(!r.outside.some((o) => o.rule === 'R14' && /setInterval/.test(o.what)));
  assert.ok(r.facilities.includes('SymbolConstructor.for'));
  // a member of the module object named by a choice of written-out names is a use; the cast one is a downcast (R16)
  assert.ok(usesOf(r).some((u) => u.startsWith('p:TITLE')) && usesOf(r).some((u) => u.startsWith('p:OP_PRICE')), usesOf(r).join('; '));
  // with the module a boundary module, a reach-out facility is its own to use (no R14); checked with a genuine reach-out
  // facility, since timers are now `in`
  const b = caseProduct({ ...BASE, 'src/u/index.mjs': 'export function f() { console.log(\'x\'); }\n', 'process/modules/facilities.json': facilityList([], { boundary: ['u'] }) });
  assert.ok(!read(b, 'u').outside.some((o) => o.rule === 'R14'));
});

// ---- every conversion site of the checker (process/research/uses-metadata-25nov/conversion-sites.md) ----

test('conversion sites: at each, the tool relates the two types itself, member by member', () => {
  // A list of dogs, which the module may keep writing to, given the writable type of a list of animals: R6 at each site
  // where a value passes from one type to another; a method that takes less than its kind promises: R5.
  const u = `import { Dog } from '../d/index.mjs';
import { Cat } from '../c/index.mjs';
import { Base } from '../a/index.mjs';
import { make, PError } from '../p/index.mjs';
/** @import { Animal, Handler } from '../a/index.mjs' */
const dogs = [new Dog()];
const cats = [new Cat()];
/** @type {Dog[] | undefined} */
const maybe = dogs;
/** @type {{ la: Dog[] }} */
const box = { la: dogs };
/** @param {Animal[]} a @returns {void} */
function take(a) { void a; }
/** @param {...Animal[]} a @returns {void} */
function takeAll(...a) { void a; }
/** @param {TemplateStringsArray} s @param {Animal[]} a @returns {void} */
function tag(s, a) { void s; void a; }
/** @this {{ pets: Animal[] }} @returns {number} */
function count() { return this.pets.length; }
/** @param {boolean} flag @returns {Animal[]} */
export function sites(flag) {
  take(dogs); // site: argument
  takeAll(...[dogs]); // site: spread argument
  tag\`\${dogs}\`; // site: tagged template
  const holder = { pets: dogs, count };
  holder.count(); // site: receiver
  /** @type {() => Animal[]} */
  const g = () => dogs; // site: arrow body
  /** @type {Animal[]} */
  let a = [];
  a = dogs; // site: assignment
  /** @type {Animal[] | undefined} */
  let b;
  b ??= dogs; // site: logical assignment
  /** @type {Animal[][]} */
  const ll = [dogs]; // site: list element
  /** @type {Animal[][]} */
  const l2 = [...[dogs]]; // site: list spread
  ll[0] = dogs; // site: element assignment
  /** @type {{ pets: Animal[] }} */
  const o = { pets: dogs }; // site: field
  const pets = dogs;
  /** @type {{ pets: Animal[] }} */
  const o2 = { pets }; // site: shorthand field
  /** @type {Animal[]} */
  let la = [];
  ({ la } = box); // site: assignment taken apart
  const { lb = dogs } = /** @type {{ lb?: Animal[] }} */ ({}); // site: default taken apart
  // a for-of variable: in JavaScript the checker gives it the type iterated, whatever its comment says (run), so no conversion
  for (const /** @type {Animal[]} */ each of [dogs]) void each;
  /** @type {Animal[]} */
  const c = flag ? dogs : cats; // site: conditional
  /** @type {Animal[]} */
  const d = maybe ?? []; // site: logical
  /** @type {{ [k: string]: unknown }} */
  const spread = { ...make()[0] }; // site: object spread
  const s = /** @satisfies {Animal[]} */ (dogs);
  void [g, a, b, l2, o, o2, la, lb, c, d, spread, s];
  return dogs; // site: return
}
/** @param {Animal[]} [a] @returns {void} */
export function withDefault(a = dogs) { void a; } // site: parameter default
/** @returns {Generator<Animal[]>} */
export function* gen() { yield dogs; } // site: yield
export class Pen {
  /** @type {Animal[]} */
  animals = dogs; // site: class field
}
export class Keeper extends Base {
  /** @param {Dog} d @returns {Dog} */
  static keep(d) { return d; } // site: static override
}
/** @implements {Handler} */
export class Barker { // site: implements
  /** @param {Dog} d @returns {void} */
  handle(d) { d.bark(); }
}
/** @returns {void} */
export function fails() {
  try { throw new PError('x'); } catch (e) { if (e instanceof PError) void e.code; } // site: throw and catch
}
`;
  const A2 = A.replace('export class Base {', 'export class Base {\n  /**\n   * @param {Animal} a\n   * @returns {Animal}\n   */\n  static keep(a) { return a; }');
  const root = caseProduct({ ...BASE, 'src/a/index.mjs': A2, 'src/u/index.mjs': u });
  const r = read(root, 'u');
  const lineOf = (site) => u.split('\n').findIndex((l) => l.endsWith(`// site: ${site}`)) + 1;
  const at = (rule, site) => r.outside.some((o) => o.rule === rule && o.file === 'src/u/index.mjs' && o.line === lineOf(site));
  for (const site of ['argument', 'spread argument', 'tagged template', 'receiver', 'arrow body', 'assignment', 'logical assignment', 'list element',
    'list spread', 'element assignment', 'field', 'shorthand field', 'assignment taken apart', 'default taken apart', 'conditional',
    'logical', 'return', 'parameter default', 'yield', 'class field']) assert.ok(at('R6', site), `R6 at the ${site} (line ${lineOf(site)}): ${places(r).join('; ')}`);
  for (const site of ['static override', 'implements']) assert.ok(at('R5', site), `R5 at the ${site}: ${places(r).join('; ')}`);
  assert.ok(at('R17', 'object spread'), `R17 at the object spread: ${places(r).join('; ')}`);
  // satisfies only checks: both types are used, the value keeps its own
  assert.ok(!r.outside.some((o) => o.rule === 'R6' && o.line === u.split('\n').findIndex((l) => l.includes('@satisfies')) + 1));
  // a value of another module's type thrown, and its error class caught
  const types = (item) => r.uses.filter((x) => x.provider === 'p' && x.item === item && x.where.some((w) => w.line === lineOf('throw and catch'))).map((x) => x.type);
  assert.ok(types('PError').includes('throw') && types('PError').includes('catch'), types('PError').join(', '));
});

test('conversion sites: a shorthand member and a method member are judged as `name: value` is, whatever the parameter: optional, required or a union', () => {
  // The literal's expected kind is a union for every optional parameter (`Init | undefined`) and for `A | B`: the member's
  // expected kind is the checker's, never a member looked up by name on that union (which it does not give).
  const files = {
    'node_modules/mf/package.json': { name: 'mf', types: 'index.d.ts' },
    'node_modules/mf/index.d.ts': `export interface Hdrs { authorization: string; extra?: string }
export interface Init { method?: string; headers?: Hdrs; make?: () => Hdrs; }
export interface Other { other: number; }
export declare class Client { optional(url: string, init?: Init): void; required(init: Init): void; either(init: Init | Other): void; }
`,
    'src/a/index.mjs': '/** @typedef {{ authorization: string }} Auth */\n/** @returns {Auth} */\nexport function f() { return { authorization: \'x\' }; }\n',
  };
  const head = `import { Client } from 'mf';
import { f } from '../a/index.mjs';
const c = new Client();
const method = 'POST';
const headers = f();
/** @type {import('mf').Hdrs} */
const stated = { authorization: 'x' };
`;
  const calls = { optional: (lit) => `c.optional('u', ${lit});`, required: (lit) => `c.required(${lit});`, either: (lit) => `c.either(${lit});` };
  const listed = (body) => {
    const r = read(caseProduct({ ...files, 'src/u/index.mjs': `${head}${body}\nexport {};\n` }), 'u');
    return r.outside.filter((o) => o.rule !== 'R14' && o.line === 8).map((o) => `${o.rule} ${o.what.replace(/^(field|method) /, '')} ${JSON.stringify(o.mayRefer)}`).sort();
  };
  for (const [param, call] of Object.entries(calls)) {
    const field = listed(call('{ method, headers: f() }'));
    assert.deepEqual(field, ['R6 headers: optional member extra that Auth may hold under another kind ["a"]'], `${param}: name: value`);
    assert.deepEqual(listed(call('{ method, headers }')), field, `${param}: shorthand`);
    assert.deepEqual(listed(call('{ method, headers: headers }')), field, `${param}: a variable by name`);
    const made = listed(call('{ method, make: () => f() }'));
    assert.ok(made.length === 1 && made.every((x) => x.startsWith('R6 ') && x.endsWith(' ["a"]')), `${param}: a function by name: ${made.join('; ')}`);
    assert.deepEqual(listed(call('{ method, /** @returns {import(\'../a/index.mjs\').Auth} */ make() { return f(); } }')), made, `${param}: method member`);
    // a value whose stated kind is the one expected: nothing is listed
    assert.deepEqual(listed(call('{ method, headers: stated }')), [], `${param}: stated, name: value`);
  }
  // the shorthand of a variable whose stated kind matches
  const r = read(caseProduct({ ...files, 'src/u/index.mjs': `${head.replace('const headers = f();', '/** @type {import(\'mf\').Hdrs} */\nconst headers = { authorization: \'x\' };').replace("/** @type {import('mf').Hdrs} */\nconst stated = { authorization: 'x' };\n", '')}c.optional('u', { method, headers });\nc.required({ method, headers });\nc.either({ method, headers });\nexport {};\n` }), 'u');
  assert.deepEqual(places(r), [], r.outside.map((o) => `${o.rule}:${o.line} ${o.what}`).join('; '));
});

test('conversion sites: a getter or setter member is judged as the property it defines is, whatever the parameter: optional, required or a union', () => {
  // A getter defines a property of its return type, a setter one of its parameter's type (build text 2c, R6): each is judged as
  // `name: value` of that type is, by the same expected kind (the checker's), at the getter's or setter's own place.
  const files = {
    'node_modules/mf/package.json': { name: 'mf', types: 'index.d.ts' },
    'node_modules/mf/index.d.ts': `export interface Hdrs { authorization: string; extra?: string }
export interface Init { method?: string; headers?: Hdrs; }
export interface Other { other: number; }
export declare class Client { optional(url: string, init?: Init): void; required(init: Init): void; either(init: Init | Other): void; }
`,
    'src/a/index.mjs': '/** @typedef {{ authorization: string }} Auth */\n/** @returns {Auth} */\nexport function f() { return { authorization: \'x\' }; }\n',
  };
  const head = `import { Client } from 'mf';
import { f } from '../a/index.mjs';
const c = new Client();
const method = 'POST';
/** @type {import('mf').Hdrs} */
const stated = { authorization: 'x' };
`;
  const calls = { optional: (lit) => `c.optional('u', ${lit});`, required: (lit) => `c.required(${lit});`, either: (lit) => `c.either(${lit});` };
  const listed = (body) => {
    const r = read(caseProduct({ ...files, 'src/u/index.mjs': `${head}${body}\nexport {};\n` }), 'u');
    return r.outside.filter((o) => o.rule !== 'R14' && o.line === 7).map((o) => `${o.rule} ${o.what.replace(/^(field|method) /, '')} ${JSON.stringify(o.mayRefer)}`).sort();
  };
  for (const [param, call] of Object.entries(calls)) {
    const field = listed(call('{ method, headers: f() }'));
    assert.deepEqual(field, ['R6 headers: optional member extra that Auth may hold under another kind ["a"]'], `${param}: name: value`);
    // a getter, its return kind read from the code or stated
    assert.deepEqual(listed(call('{ method, get headers() { return f(); } }')), field, `${param}: getter`);
    assert.deepEqual(listed(call('{ method, /** @returns {import(\'../a/index.mjs\').Auth} */ get headers() { return f(); } }')), field, `${param}: getter, stated`);
    // a setter, its parameter's kind stated
    assert.deepEqual(listed(call('{ method, set headers(/** @type {import(\'../a/index.mjs\').Auth} */ v) { void v; } }')), field, `${param}: setter`);
    // a getter whose kind is the one expected: nothing is listed
    assert.deepEqual(listed(call('{ method, get headers() { return stated; } }')), [], `${param}: getter of the expected kind`);
    assert.deepEqual(listed(call('{ method, set headers(/** @type {import(\'mf\').Hdrs} */ v) { void v; } }')), [], `${param}: setter of the expected kind`);
  }
});

test('conversion sites: a decorator receives the value it decorates', () => {
  const root = caseProduct({ ...BASE, 'src/a/index.mjs': `${A}
/**
 * @param {{ new (): Animal, kind: Animal[] }} target
 * @returns {void}
 */
export function register(target) { void target; }
`, 'src/u/index.mjs': `import { Dog } from '../d/index.mjs';
import { register } from '../a/index.mjs';
@register
export class Kennel extends Dog {
  static kind = [new Dog()];
}
` });
  const r = read(root, 'u');
  assert.ok(r.outside.some((o) => o.rule === 'R6' && o.line === 3 && /a decorated declaration/.test(o.what)), places(r).join('; '));
  assert.ok(usesOf(r).includes('a:register conversion'), usesOf(r).join('; '));
});

test('conversion sites: a choice or a list of object literals, one with a getter, handed to a stated parameter is written out (civicsmith: the pinned reader stopped in typeToString)', () => {
  // Stored, the literals are widened: the one without the getter's member gets it as optional, copied from the getter,
  // which the pinned reader could not write ("Cannot read properties of undefined (reading 'id')").
  const root = caseProduct({ ...BASE, 'src/p/index.mjs': `/** @typedef {{ value: number }} Fact */
/** @typedef {{ read(): Fact, size?: number, count?: number, note?: string }} Reader */
/**
 * @param {Reader} reader
 * @returns {number}
 */
export function factReader(reader) { return reader.read().value; }
/**
 * @param {unknown} value
 * @returns {void}
 */
export function keep(value) { void value; }
`, 'src/u/index.mjs': `import { factReader, keep } from '../p/index.mjs';
/**
 * @param {boolean} cond
 * @returns {number}
 */
export function either(cond) {
  const reader = cond ? { read() { return { value: 1 }; } } : {
    read() { return { value: 2 }; },
    get size() { return 3; },
  };
  return factReader(reader);
}
/** @returns {number} */
export function all() {
  const readers = [{ read() { return { value: 1 }; } }, {
    read() { return { value: 2 }; },
    get count() { return 3; },
  }];
  keep(readers);
  let total = 0;
  for (const each of readers) total += factReader(each);
  return total;
}
` });
  const r = read(root, 'u');
  const what = r.outside.map((o) => `${o.rule} ${o.line} ${o.what}`);
  // each literal is converted to Reader, the one without the getter written with its copy of the getter's member
  for (const [line, member] of [[11, 'size'], [21, 'count']]) {
    for (const m of [`readonly ${member}?: never;`, `readonly ${member}: number;`]) {
      assert.ok(what.includes(`R6 ${line} an argument: optional member note that { read(): { value: number; }; ${m} } may hold under another kind`), what.join('; '));
    }
  }
  // a value handed where any value is taken is written out too (notify: newTypeErrors), here the list
  const tree = loadTree(root);
  assert.deepEqual(newTypeErrors(tree, tree, 'u'), []);
});

test('S7: a call by name through a door written as build text 2b, section 5 now writes it is a use of the operation; R20 holds for the old form', () => {
  const root = caseProduct({ ...BASE,
    'src/p/index.mjs': `${P}
/**
 * @typedef {{
 *   priceof: {req: { n: number }, res: number}
 * }} PricingOps
 * @optable
 */
`,
    'src/q/index.mjs': `/**
 * @typedef {(op: 'priceof', body: { n: number }) => Promise<number>} AllOps
 */
/**
 * @typedef {Object} Door
 * @property {AllOps} call
 * @carriesop call
 */
/** @returns {Door} */
export function door() { return { call: async (op, body) => (op === 'priceof' ? body.n : 0) }; }
/** @typedef {{[K in 'a' | 'b']: number}} OldForm */
`,
    'src/u/index.mjs': `import { door } from '../q/index.mjs';
/** @returns {Promise<number>} */
export function price() { return door().call('priceof', { n: 1 }); }
` });
  assert.ok(usesOf(read(root, 'u')).includes('p:op:priceof operation by name'), usesOf(read(root, 'u')).join('; '));
  // the door's own module: a mapped type, the form 2b no longer uses, is a place outside the standard
  assert.ok(read(root, 'q').outside.some((o) => o.rule === 'R20'));
});

// ---- the module list changes ----

test('push, where the branch changes the module list, rewrites the uses files of the modules it touches and of their users', () => {
  const files = {
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'p\nq\nu\n',
    'process/modules/p.json': { name: 'p', files: ['src/p/'], tests: ['test/p/'], public: ['src/p/index.mjs'] },
    'process/modules/q.json': { name: 'q', files: ['src/q/'], tests: ['test/q/'], public: ['src/q/index.mjs'] },
    'process/modules/u.json': { name: 'u', files: ['src/u/'], tests: ['test/u/'], public: ['src/u/index.mjs'] },
    'src/p/index.mjs': "export { two } from './two.mjs';\n/** @returns {number} */\nexport function one() { return 1; }\n",
    'src/p/two.mjs': '/** @returns {number} */\nexport function two() { return 2; }\n',
    'src/q/index.mjs': 'export const q = 1;\n',
    'src/u/index.mjs': "import { two } from '../p/index.mjs';\n/** @returns {number} */\nexport function four() { return two() * 2; }\n",
  };
  const root = makeRepo(files);
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const { ctx } = ctxFor(root, fakeGitHub());
  // first, every module's uses file, as conversions would write them
  git(['checkout', '-q', '-b', 'work/first'], { cwd: root });
  commit(root, { 'src/p/index.mjs': `${files['src/p/index.mjs']}\n`, 'src/q/index.mjs': `${files['src/q/index.mjs']}\n`, 'src/u/index.mjs': `${files['src/u/index.mjs']}\n` });
  push(ctx, { _: [] });
  assert.deepEqual(readUses(root, 'u', { ref: 'HEAD' }).providers, ['p']);
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  // ARCH moves two.mjs from p to q in the module list, as one change: u's code is not touched
  git(['checkout', '-q', '-b', 'work/move'], { cwd: root });
  commit(root, {
    'process/modules/p.json': { name: 'p', files: ['src/p/index.mjs'], tests: ['test/p/'], public: ['src/p/index.mjs'] },
    'process/modules/q.json': { name: 'q', files: ['src/q/', 'src/p/two.mjs'], tests: ['test/q/'], public: ['src/q/index.mjs', 'src/p/two.mjs'] },
  });
  push(ctx, { _: [] });
  const changed = git(['diff', '--name-only', 'HEAD^', 'HEAD'], { cwd: root }).split('\n').sort();
  // p lost two and u's names it; q's own uses are as they were, so its file is unchanged
  assert.deepEqual(changed, ['process/modules/p.uses.json', 'process/modules/u.uses.json']);
  // u now uses q's two, which the move took there, through p's re-export
  assert.ok(readUses(root, 'u', { ref: 'HEAD' }).uses.some((x) => x.provider === 'q' && x.item === 'two'), JSON.stringify(readUses(root, 'u', { ref: 'HEAD' }).uses));
});

test('a push that changes the facility list, or moves to another Process4 version, rewrites no uses file; a change to a module\'s code rewrites its own', () => {
  const files = {
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'p\nu\n',
    'process/modules/p.json': { name: 'p', files: ['src/p/'], tests: ['test/p/'], public: ['src/p/index.mjs'] },
    'process/modules/u.json': { name: 'u', files: ['src/u/'], tests: ['test/u/'], public: ['src/u/index.mjs'] },
    'src/p/index.mjs': '/** @returns {number} */\nexport function one() { return 1; }\n',
    // u writes to the console, which reaches out: a place outside the standard unless u is a boundary module
    'src/u/index.mjs': "import { one } from '../p/index.mjs';\n/** @returns {void} */\nexport function say() { console.log(one()); }\n",
  };
  const root = makeRepo(files);
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const { ctx } = ctxFor(root, fakeGitHub());
  git(['checkout', '-q', '-b', 'work/first'], { cwd: root });
  commit(root, { 'src/p/index.mjs': `${files['src/p/index.mjs']}\n`, 'src/u/index.mjs': `${files['src/u/index.mjs']}\n` });
  push(ctx, { _: [] });
  assert.ok(readUses(root, 'u', { ref: 'HEAD' }).outside.some((o) => o.rule === 'R14'));
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  const pushed = () => { const before = git(['rev-parse', 'HEAD'], { cwd: root }); push(ctx, { _: [] }); return git(['diff', '--name-only', before, 'HEAD'], { cwd: root }).split('\n').filter(Boolean); };
  // ARCH names u a boundary module: no uses file is rewritten, though u's would now say otherwise
  git(['checkout', '-q', '-b', 'work/facilities'], { cwd: root });
  commit(root, { 'process/modules/facilities.json': { versions: { node: '22.12.0' }, boundary: ['u'], facilities: [] } });
  assert.deepEqual(pushed(), []);
  assert.ok(readUses(root, 'u', { ref: 'HEAD' }).outside.some((o) => o.rule === 'R14'));
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  // A move to another Process4 version: a file another tool wrote is left as it is (its `written.tool` is information)
  git(['checkout', '-q', '-b', 'work/move'], { cwd: root });
  const u = readUses(root, 'u', { ref: 'HEAD' });
  commit(root, { 'process/modules/u.uses.json': { ...u, written: { ...u.written, tool: 'f'.repeat(40) } } });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  commit(root, { 'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] }, process: { repository: 'https://github.com/o/process4', version: '4.1.0', commit: 'b'.repeat(40) } }) });
  assert.deepEqual(pushed(), []);
  assert.equal(readUses(root, 'u', { ref: 'HEAD' }).written.tool, 'f'.repeat(40));
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  // a change to u's own code rewrites u's file, from the code and the facility list as they stand: u is a boundary
  // module now, so its console use is no place
  git(['checkout', '-q', '-b', 'work/u'], { cwd: root });
  commit(root, { 'src/u/index.mjs': `${files['src/u/index.mjs']}// said\n` });
  assert.deepEqual(pushed(), ['process/modules/u.uses.json']);
  assert.ok(!readUses(root, 'u', { ref: 'HEAD' }).outside.some((o) => o.rule === 'R14'));
  assert.notEqual(readUses(root, 'u', { ref: 'HEAD' }).written.tool, 'f'.repeat(40));
  // pushed again with nothing new: the file says the same, so it is not written again
  assert.deepEqual(pushed(), []);
});

test('a told job that changes no code or test of its module leaves a file an earlier tool wrote as it is; one with no uses file yet writes its first', () => {
  const files = {
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'p\nu\n',
    'process/modules/p.json': { name: 'p', files: ['src/p/'], tests: ['test/p/'], public: ['src/p/index.mjs'] },
    'process/modules/u.json': { name: 'u', files: ['src/u/'], tests: ['test/u/'], public: ['src/u/index.mjs'] },
    'src/p/index.mjs': '/** @typedef {{ id: number, name: string }} Row */\n/** @returns {Row} */\nexport function row() { return { id: 1, name: "one" }; }\n',
    'src/u/index.mjs': "import { row } from '../p/index.mjs';\n/** @returns {string} */\nexport function name() { return row().name; }\n",
  };
  const root = makeRepo(files);
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const { ctx } = ctxFor(root, fakeGitHub());
  const pushed = () => { const before = git(['rev-parse', 'HEAD'], { cwd: root }); push(ctx, { _: [] }); return git(['diff', '--name-only', before, 'HEAD'], { cwd: root }).split('\n').filter(Boolean); };
  // a job of u with no uses file yet writes its first, though its code is unchanged
  git(['checkout', '-q', '-b', 'job/u/1', 'origin/tranche'], { cwd: root });
  commit(root, { 'process/modules/u.md': '- **R1** [met] one\n' });
  assert.deepEqual(pushed(), ['process/modules/u.uses.json']);
  // u's file as an earlier tool wrote it: no `value` on its uses, no `packages`, no `takesIn`, another tool's commit
  const now = readUses(root, 'u', { ref: 'HEAD' });
  const older = { ...now, written: { ...now.written, tool: 'f'.repeat(40) }, uses: now.uses.map(({ value, member, ...u }) => u) };
  delete older.packages;
  delete older.takesIn;
  commit(root, { 'process/modules/u.uses.json': older });
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche'], { cwd: root });
  // a told job of u that changes nothing of u's code or tests writes nothing
  git(['checkout', '-q', '-b', 'job/u/2', 'origin/tranche'], { cwd: root });
  commit(root, { 'process/modules/u.md': '- **R1** [met] one, told\n' });
  assert.deepEqual(pushed(), []);
  assert.deepEqual(readUses(root, 'u', { ref: 'HEAD' }), JSON.parse(JSON.stringify(older)));
  // a job that changes u's code rewrites it
  commit(root, { 'src/u/index.mjs': `${files['src/u/index.mjs']}// changed\n` });
  assert.deepEqual(pushed(), ['process/modules/u.uses.json']);
  assert.notEqual(readUses(root, 'u', { ref: 'HEAD' }).written.tool, 'f'.repeat(40));
});

test('a note on a Node facility the tool does not know is printed by `uses` and not kept in the uses file', () => {
  const root = makeRepo({
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'u\n',
    'process/modules/u.json': { name: 'u', files: ['src/u/'], tests: ['test/u/'], public: ['src/u/index.mjs'] },
    // node:dgram: a module the tool's description of Node does not have; statfsSync: a member of node:fs it does not
    // have; fetch: a host facility the classification knows reaches out (a place R14 keeps)
    'src/u/index.mjs': `import dgram from 'node:dgram';
import * as fs from 'node:fs';
/** @returns {unknown} */
export const sock = () => dgram.createSocket('udp4');
/** @returns {unknown} */
export const free = () => fs.statfsSync('/');
/** @returns {void} */
export const reach = () => { void fetch('https://x/'); };
`,
  });
  const tree = loadTree(root);
  const { reading, data } = usesReading(tree, 'u', 'a'.repeat(40));
  const notes = reading.outside.filter((o) => o.unknownHost).map((o) => `${o.rule} ${o.line}`);
  // the values of kind any that only the gaps make (R1) are notes on the host too (the owner's decision H, 27 Nov 2026)
  assert.deepEqual(notes, ['R14 1', 'R1 4', 'R1 6', 'S4 6']);
  // the file keeps every other place, the reach-out facility's among them
  const kept = (list) => list.map((o) => `${o.rule} ${o.line}`);
  assert.deepEqual(kept(data.outside), kept(reading.outside.filter((o) => !o.unknownHost)));
  assert.ok(kept(data.outside).includes('R14 8') && !kept(data.outside).includes('R1 4'), kept(data.outside).join(', '));
  const { ctx, out } = ctxFor(root, fakeGitHub());
  assert.equal(usesCmd(ctx, 'u'), 0);
  const text = out.join('\n');
  assert.match(text, /R14 src\/u\/index\.mjs:1 \(code\) uses node:dgram, which the tool has no description of \[a Node or workerd facility the tool does not know: not kept in the uses file\]/);
  assert.match(text, /S4 src\/u\/index\.mjs:6 \(code\) the checker: Property 'statfsSync' does not exist .*\[a Node or workerd facility the tool does not know: not kept in the uses file\]/);
  assert.match(text, /R14 src\/u\/index\.mjs:8 \(code\) uses fetch, which reaches out, outside a boundary module\n/);
  assert.deepEqual(kept(readUses(root, 'u').outside), kept(data.outside));
});

// ---- the uses file ----

test('the uses file: its form, written and read back, and the same reading written again is the same file', () => {
  const root = product(CASES.find((c) => c.id.startsWith('A6')).u, { 'test/u/u.test.mjs': `import { test } from 'node:test';
import { names } from '../../src/u/index.mjs';
test('u > names', () => { names(); });
` });
  const tree = loadTree(root);
  const d = usesData(tree, 'u', 'a'.repeat(40));
  assert.deepEqual(Object.keys(d), ['module', 'written', 'providers', 'uses', 'outside', 'orderFaults', 'copies', 'packages', 'takesIn']);
  assert.deepEqual(d.written.commit, 'a'.repeat(40));
  // the tool's commit: the commit of the copy it runs from
  assert.equal(d.written.tool, git(['rev-parse', 'HEAD'], { cwd: new URL('..', import.meta.url).pathname }));
  assert.deepEqual(d.providers, ['p', 'q']);
  const rows = d.uses.find((u) => u.provider === 'q' && u.item === 'rows' && u.type === 'call');
  assert.deepEqual(rows, { provider: 'q', item: 'rows', itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [{ file: 'src/u/index.mjs', side: 'code', line: 6, in: 'names' }] });
  assert.ok(d.uses.some((u) => u.provider === 'p' && u.item === 'Row' && u.itemKind === 'type' && u.type === 'receive' && u.route.via === 'q' && u.route.item === 'rows'));
  for (const o of d.outside) assert.deepEqual(Object.keys(o), ['rule', 'file', 'side', 'line', 'mayRefer', 'waitsOn', 'tests']);
  const rel = writeUses(root, 'u', d, { cfg: tree.cfg });
  assert.equal(rel, usesPath(tree.cfg, 'u'));
  assert.equal(rel, 'process/modules/u.uses.json');
  const back = readUses(root, 'u', { cfg: tree.cfg });
  assert.deepEqual(back, JSON.parse(JSON.stringify(d)));
  // each listed thing on a line of its own
  const text = readFileSync(join(root, rel), 'utf8');
  assert.ok(text.split('\n').filter((l) => l.startsWith('    {"provider"')).length >= d.uses.length);
  assert.ok(sameUses(back, { ...usesData(loadTree(root), 'u', 'b'.repeat(40)) }), 'apart from when it was written, the same');
});

test('push writes the uses file of the module it changes, from the code as pushed, and the check reads it', () => {
  const files = {
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'p\nu\n',
    'process/modules/p.json': { name: 'p', files: ['src/p/'], tests: ['test/p/'], public: ['src/p/index.mjs'] },
    'process/modules/u.json': { name: 'u', files: ['src/u/'], tests: ['test/u/'], public: ['src/u/index.mjs'] },
    'src/p/index.mjs': '/** @returns {number} */\nexport function one() { return 1; }\n',
    'src/u/index.mjs': 'export const x = 1;\n',
  };
  const root = makeRepo(files);
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const { ctx, out } = ctxFor(root, fakeGitHub());
  git(['checkout', '-q', '-b', 'job/u.1'], { cwd: root });
  const sha = commit(root, { 'src/u/index.mjs': "import { one } from '../p/index.mjs';\n/** @returns {number} */\nexport function two() { return one() + one(); }\n", 'test/u/u.test.mjs': "import { test } from 'node:test';\nimport { one } from '../../src/p/index.mjs';\ntest('u > one is one', () => { one(); });\n" });
  // uncommitted work in the checkout is not what is pushed: the file is read from the commit
  write(root, { 'src/u/index.mjs': 'export const unpushed = 1;\n' });
  assert.equal(push(ctx, { _: [] }), 0);
  const d = readUses(root, 'u', { ref: 'HEAD' });
  assert.equal(d.written.commit, sha);
  assert.equal(git(['rev-parse', 'HEAD^'], { cwd: root }), sha);
  assert.equal(git(['status', '--porcelain'], { cwd: root }), ' M src/u/index.mjs');
  assert.deepEqual(d.providers, ['p']);
  assert.deepEqual(d.uses.find((u) => u.item === 'one' && u.type === 'call').where, [
    { file: 'src/u/index.mjs', side: 'code', line: 3, in: 'two' },
    { file: 'test/u/u.test.mjs', side: 'test', line: 3, test: 'u > one is one' },
  ]);
  assert.match(out.join('\n'), /wrote process\/modules\/u\.uses\.json: 1 provider\(s\)/);
  // p was not changed by the push: no uses file is written for it.
  assert.equal(readUses(root, 'p', { ref: 'HEAD' }), null);
  // the check reads u's declared uses from it
  git(['checkout', '-q', '--', 'src/u/index.mjs'], { cwd: root });
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  // `uses` reads the checkout, writes the uses file into it, and prints what a conversion's first step lists
  out.length = 0;
  assert.equal(usesCmd(ctx, 'u'), 0);
  assert.match(out.join('\n'), /^Uses of u\nproviders: p\nreferences in standard form \(\d+\):\n {2}p one \(function\): call, direct\n {6}src\/u\/index\.mjs:3 in two\n {6}test\/u\/u\.test\.mjs:3 test "u > one is one"/);
  assert.match(out.join('\n'), /unchanged: process\/modules\/u\.uses\.json, from the code in the checkout/);
  write(root, { 'src/u/index.mjs': 'export const x = 2;\n' });
  out.length = 0;
  usesCmd(ctx, 'u');
  assert.match(out.join('\n'), /written: process\/modules\/u\.uses\.json/);
  assert.deepEqual(readUses(root, 'u').uses.filter((u) => u.where.some((w) => w.side === 'code')), []);
  assert.equal(git(['status', '--porcelain'], { cwd: root }), ' M process/modules/u.uses.json\n M src/u/index.mjs');
  assert.throws(() => usesCmd(ctx, 'nobody'), /no module is named nobody/);
});

test('the reading is attributed by the checker: TypeScript is the pinned version', () => {
  loadReader();
  assert.equal(ts.version, '5.6.3');
});

// ---- the tool's classification of the host's facilities (build text 2c, "Facilities") ----

test('the host\'s facilities: a clock read, Symbol.for, WeakRef and an unreviewed Node module are places; path.join and structuredClone are not', () => {
  const root = product(`import { join } from 'node:path';
import { tmpdir } from 'node:os';
/** @returns {string} */
export function where() { return join('a', 'b'); }
/** @returns {{ n: number }} */
export function copy() { return structuredClone({ n: 1 }); }
/** @returns {number} */
export function when() { return new Date().getTime(); }
/** @returns {symbol} */
export function shared() { return Symbol.for('x'); }
/** @returns {WeakRef<object>} */
export function weak() { return new WeakRef({}); }
/** @returns {string} */
export function temp() { return tmpdir(); }
/** @returns {number} */
export function day() { return new Date('2026-11-25T00:00:00Z').getUTCDate(); }
`);
  const r = read(root, 'u');
  const at = (line) => r.outside.filter((o) => o.file === 'src/u/index.mjs' && o.line === line).map((o) => `${o.rule} ${o.what}`);
  assert.deepEqual(at(4), [], 'path.join stays in the process');
  assert.deepEqual(at(6), [], 'structuredClone stays in the process');
  assert.deepEqual(at(8), ['R14 uses Date(), which reaches out, outside a boundary module'], 'the clock');
  assert.deepEqual(at(10), ['S8 uses SymbolConstructor.for, which no product may use']);
  assert.ok(at(12).some((x) => /^R14 uses WeakRef.*reaches out, outside a boundary module$/.test(x)), at(12).join('; '));
  assert.ok(at(14).some((x) => /^R14 uses node:os\.tmpdir, which reaches out, outside a boundary module$/.test(x)), at(14).join('; '));
  assert.deepEqual(at(16), [], 'a date from its arguments, read in UTC, stays in the process');
  // the test runner, outside the module's tests
  const t = read(product("import { test } from 'node:test';\n/** @returns {void} */\nexport function x() { test('a', () => {}); }\n"), 'u');
  assert.ok(t.outside.some((o) => o.rule === 'R14' && /the test runner's, outside the module's tests/.test(o.what)), JSON.stringify(t.outside));
});

test('facility names: a package\'s as package:Export.member on any machine; the product\'s own members none; the host\'s unnamed kinds by their declaration', () => {
  const PKGS = {
    'node_modules/miniflare/package.json': { name: 'miniflare', types: 'dist/src/index.d.ts' },
    'node_modules/miniflare/dist/src/index.d.ts': 'export declare class Miniflare { constructor(o: object); dispose(): Promise<void>; }\n',
    'node_modules/@a/b/package.json': { name: '@a/b', types: 'index.d.ts' },
    'node_modules/@a/b/index.d.ts': 'export declare namespace ns { function f(): number; }\n',
  };
  const CODE = `import { Miniflare } from 'miniflare';
import { ns } from '@a/b';
import { createHash } from 'node:crypto';
/** @type {Record<'viewer' | 'id', string>} */
const r = { viewer: 'x', id: 'y' };
const { viewer, id } = r;
/** @returns {Promise<void>} */
export function stop() { return new Miniflare({}).dispose(); }
/** @returns {string} */
export function hash() { return createHash('sha256').update(viewer, 'utf8').update(id).digest('hex') + ns.f(); }
/** @returns {object} */
export function trap() { return new Proxy({}, {}); }
`;
  const list = facilityList(['miniflare:Miniflare', 'miniflare:Miniflare.dispose', '@a/b:ns', '@a/b:ns.f']);
  // the same names, whatever folder the product is checked out in
  const [r1, r2] = [1, 2].map(() => read(caseProduct({ ...PKGS, 'src/u/index.mjs': CODE, 'process/modules/facilities.json': list }), 'u'));
  assert.deepEqual(r1.facilities, r2.facilities);
  assert.deepEqual(r1.packages.filter((p) => p.package !== 'node'), [
    { package: '@a/b', facility: '@a/b:ns' }, { package: '@a/b', facility: '@a/b:ns.f' },
    { package: 'miniflare', facility: 'miniflare:Miniflare' }, { package: 'miniflare', facility: 'miniflare:Miniflare.dispose' }]);
  const r14 = r1.outside.filter((o) => o.rule === 'R14').map((o) => `${o.line} ${o.what} | ${o.waitsOn}`);
  // on the list, the package's facilities are no place; the product's own members (a kind Record makes) are no facility
  assert.ok(!r14.some((x) => /miniflare|@a\/b|viewer|\bid\b/.test(x)), r14.join('; '));
  assert.ok(!r1.facilities.some((f) => f === 'viewer' || f === 'id' || /__type/.test(f)), r1.facilities.join(', '));
  // the hash createHash returns: the host's NodeHash, in the process
  assert.ok(r1.packages.some((p) => p.package === 'node' && p.facility === 'NodeHash.update'));
  assert.ok(r1.packages.some((p) => p.package === 'node' && p.facility === 'NodeHash.digest'));
  assert.ok(!r14.some((x) => /createHash/.test(x)), r14.join('; '));
  // Proxy is now a recognised host facility, classified `in` (the owner's decision C, 2 Dec 2026): no place at all
  assert.deepEqual(r14, []);
  // off the list, a package's facility waits on ARCH, by the list's name
  const off = read(caseProduct({ ...PKGS, 'src/u/index.mjs': CODE, 'process/modules/facilities.json': facilityList([]) }), 'u');
  assert.ok(off.outside.some((o) => o.rule === 'R14' && o.what === 'uses miniflare:Miniflare.dispose, a facility of miniflare the facility list does not name' && o.waitsOn === 'ARCH: the facility list'));
});

// ---- what a use does with a value of another module's kind (build text 2c, the uses file's `value`) ----

const KINDS = `/** @typedef {{ id: number, name: string, tags: { label: string }[] }} Row */
/** @typedef {{ get(id: number): Row, size(): number }} Rows */
/** @returns {Row} */
export function one() { return { id: 1, name: 'one', tags: [] }; }
/** @returns {Row[]} */
export function all() { return [one()]; }
/** @returns {Rows} */
export function rows() { return { get: () => one(), size: () => 1 }; }
/**
 * @param {Row} r
 * @returns {string}
 */
export function show(r) { return r.name; }
export class Box {
  constructor() { /** @type {number} */ this.w = 1; }
  /** @returns {number} */
  area() { return this.w; }
}
/** @typedef {Row & { extra: number }} Wide */
/** @returns {Wide} */
export function wide() { return { ...one(), extra: 1 }; }
`;
/** Each use of p's kinds, as "<item> <value>[ <member>] @<function>", once. */
const valueMarks = (r) => [...new Set(r.uses.filter((u) => u.provider === 'p' && u.value).flatMap((u) => u.where.map((w) => `${u.item} ${u.value}${u.member ? ` ${u.member}` : ''} @${w.in ?? w.test}`)))].sort();
const marksIn = (r) => { const m = valueMarks(r); return (fn) => m.filter((x) => x.endsWith(` @${fn}`)).map((x) => x.slice(0, -fn.length - 2)); };

test('the uses file says what each use does with a value of another module\'s kind: a member it reads, the whole value, or neither', () => {
  const root = caseProduct({ ...BASE, 'src/p/index.mjs': KINDS, 'src/u/index.mjs': `import { one, all, rows, show, Box } from '../p/index.mjs';
/** @param {unknown} x @returns {unknown} */
function keep(x) { return x; }
/** @returns {number} */
export function fieldRead() { const r = one(); if (!r) return 0; return r.id; }
/** @returns {string} */
export function taken() { const { name, id: n } = one(); return name + n; }
/** @returns {number} */
export function nullTest() { const r = one(); return r === null || r === undefined ? 0 : r.id; }
/** @returns {string} */
export function list() { return all().map((r) => r.name).join(','); }
/** @returns {number} */
export function handle() { const h = rows(); return h.size(); }
/** @returns {number} */
export function cls() { const b = new Box(); return b.area() + b.w; }
/** @returns {string} */
export function nested() { return one().tags[0]?.label ?? ''; }
/** @returns {import('../p/index.mjs').Row} */
export function handed() { return one(); }
/** @returns {import('../p/index.mjs').Row} */
function inner() { return one(); }
/** @returns {string} */
export function passOn() { return show(inner()); }
/** @returns {object} */
export function spread() { return { ...one() }; }
/** @returns {number} */
export function keys() { return Object.keys(one()).length; }
/** @returns {string} */
export function text() { return JSON.stringify(one()); }
/** @returns {boolean} */
export function same() { return one() === one(); }
/** @returns {string} */
export function forIn() { const r = one(); let k = ''; for (const x in r) k += x; return k; }
/** @returns {number} */
export function rest() { const { id, ...others } = one(); return id + Object.keys(others).length; }
/** @returns {string[]} */
export function listWhole() { return all().map(show); }
/** @returns {unknown} */
export function stored() { const box = { r: one() }; return box; }
/** @returns {unknown} */
export function copied() { return structuredClone(one()); }
/** @returns {unknown} */
export function handleOn() { return keep(rows()); }
/** @returns {boolean} */
export function clsWhole() { const b = new Box(); return b instanceof Box; }
` });
  const r = read(root, 'u');
  const at = marksIn(r);
  // a read of one named member, by name, taken apart or renamed; a test of the value itself uses none of it
  assert.deepEqual(at('fieldRead'), ['Row member id', 'Row none']);
  assert.deepEqual(at('taken'), ['Row member id', 'Row member name', 'Row none']);
  assert.deepEqual(at('nullTest'), ['Row member id', 'Row none']);
  // a list's elements handed to a function written in place: each is judged where it stands in it
  assert.deepEqual(at('list'), ['Row member name', 'Row none']);
  // a handle's method and a class instance's members are members too
  assert.deepEqual(at('handle'), ['Rows member size', 'Rows none']);
  assert.deepEqual(at('cls'), ['Box member area', 'Box member w', 'Box none']);
  // a member of a kind written inside the kind's member is the whole kind's
  assert.ok(at('nested').includes('Row whole'), at('nested').join('; '));
  // handed back from an export of the interface code; from any other function it is the whole value
  assert.deepEqual(at('handed'), ['Row handed back', 'Row none']);
  assert.ok(at('inner').includes('Row whole'), at('inner').join('; '));
  // handed to a function, spread, its members listed, written as text, compared, iterated, its rest taken apart,
  // handed to a function not written in place, stored, copied: the whole value
  for (const fn of ['passOn', 'spread', 'keys', 'text', 'same', 'forIn', 'rest', 'listWhole', 'stored', 'copied']) assert.ok(at(fn).includes('Row whole'), `${fn}: ${at(fn).join('; ')}`);
  assert.ok(at('handleOn').includes('Rows whole'), at('handleOn').join('; '));
  assert.ok(at('clsWhole').includes('Box whole'), at('clsWhole').join('; '));
  // only the uses of kinds, handle kinds and classes say what they do with the value
  assert.ok(r.uses.filter((u) => u.provider === 'p' && !['Row', 'Rows', 'Box'].includes(u.item)).every((u) => u.value === undefined));
  assert.ok(r.uses.some((u) => u.item === 'Rows.size' && u.type === 'call' && u.value === undefined));
});

test('a value of another module\'s kind is judged wherever it goes: under a wider stated kind, to a callback stated wider, through arguments, exported', () => {
  const root = caseProduct({ ...BASE, 'src/p/index.mjs': KINDS, 'src/u/index.mjs': `import { one, all, wide } from '../p/index.mjs';
/** @returns {string} */
export function quoted() { const { 'name': nm } = one(); return nm; }
/** @returns {number} */
export function computed() { const k = 'id'; const { [k]: v } = one(); return v; }
/** @returns {number} */
export function nestedPattern() { let t = ''; ({ tags: [{ label: t }] } = one()); return t.length; }
/** @returns {string} */
export function wideWhole() { return JSON.stringify(wide()); }
/** @returns {number} */
export function wideRead() { return wide().extra; }
/** @returns {string} */
export function wider() { /** @type {object} */ const o = one(); return JSON.stringify(o); }
/** @returns {string[]} */
export function cbWider() { return all().map((/** @type {object} */ o) => JSON.stringify(o)); }
/**
 * @param {...unknown} xs
 * @returns {number}
 */
function count(...xs) { return xs.length; }
/** @returns {number} */
export function counted() { return count(one()); }
/** @returns {number} */
export function listed() { return [one()].length; }
export const kept = one();
` });
  const at = marksIn(read(root, 'u'));
  for (const fn of ['quoted', 'computed', 'nestedPattern', 'wider', 'cbWider', 'counted', 'listed', '(top level)']) assert.ok(at(fn).includes('Row whole'), `${fn}: ${at(fn).join('; ')}`);
  // a kind joined to another with &: its values are its own, the whole value used whole, a member read a member
  assert.ok(at('wideWhole').includes('Wide whole'), at('wideWhole').join('; '));
  assert.deepEqual(at('wideRead').filter((x) => x.startsWith('Wide')), ['Wide member extra', 'Wide none']);
});

// ---- three faults from a product's first conversion (process/research/facility-names-26nov.md) ----

test('the host\'s description holds Buffer and the spawn options Node documents: a file read as bytes and decoded, maxBuffer, are no complaint', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Buffer as B } from 'node:buffer';
/** @param {string} f @returns {string} */
export function read(f) {
  const bytes = readFileSync(f);
  void execFileSync('ls', [], { maxBuffer: 1024, encoding: 'utf8' });
  return bytes.toString('utf8') + Buffer.from('a', 'utf8').toString('hex') + String(B.isBuffer(bytes));
}
` });
  const r = read(root, 'u');
  assert.deepEqual(r.outside.filter((o) => o.rule === 'S4').map((o) => o.what), []);
  // Buffer computes in the process (buffer.html): no place of its own
  assert.deepEqual(r.outside.filter((o) => /Buffer/.test(o.what)).map((o) => o.what), []);
});

test('S12: a RegExp\'s test(...) in a test is no test case; the runner\'s and a test context\'s are', () => {
  const root = caseProduct({ 'test/u/u.test.mjs': `import { test } from 'node:test';
import * as nt from 'node:test';
import assert from 'node:assert/strict';
const WORD = /^w/;
test('words', async (t) => {
  const s = String(Math.max(1, 2));
  assert.ok(!WORD.test(s));
  assert.ok(!/^x/.test(s));
  await t.test('inner', () => { assert.ok(/1|2/.test(s)); });
  await t.test(s, () => {});
});
nt.describe(String(1), () => {});
` });
  const r = read(root, 'u');
  assert.deepEqual(r.outside.filter((o) => o.rule === 'S12').map((o) => o.line), [10, 12]);
});

test('S1: a relative import with a query, a fresh load of a module\'s own file, resolves to that file', () => {
  const root = caseProduct({
    'src/u/index.mjs': '/** @returns {number} */\nexport function one() { return 1; }\n',
    'test/u/u.test.mjs': `import { test } from 'node:test';
import assert from 'node:assert/strict';
test('loads afresh', async () => {
  const again = await import('../../src/u/index.mjs?again');
  const hashed = await import('../../src/u/index.mjs#h');
  assert.equal(again.one() + hashed.one(), 2);
});
`,
  });
  const r = read(root, 'u');
  assert.deepEqual(r.outside.filter((o) => ['S1', 'S4', 'R1'].includes(o.rule)).map((o) => `${o.rule} ${o.line} ${o.what}`), []);
  // an import of a missing file is still a place
  write(root, { 'test/u/u.test.mjs': "import { test } from 'node:test';\ntest('gone', async () => { await import('../../src/u/gone.mjs?again'); });\n" });
  assert.deepEqual(read(root, 'u').outside.filter((o) => o.rule === 'S1').map((o) => o.what), ['an import the tool cannot resolve: ../../src/u/gone.mjs?again']);
});

// ---- two more faults from a product's conversion (process/research/facility-names-26nov.md, b and c) ----

test('R1: a renamed key taken apart (`{ prefix: p }`) is the member\'s kind, not any', () => {
  const root = caseProduct({ 'src/u/index.mjs': `const ID_TABLE = [{ prefix: 'a', n: 1 }, { prefix: 'b', n: 2 }];
/** @returns {string} */
export function prefixes() {
  let s = '';
  for (const { prefix: p, n: count } of ID_TABLE) s += p + String(count);
  const { prefix: first } = ID_TABLE[0] ?? { prefix: '' };
  return s + first;
}
` });
  assert.deepEqual(read(root, 'u').outside.filter((o) => o.rule === 'R1').map((o) => `${o.line} ${o.what}`), []);
});

test('R2: a value of kind unknown narrowed by instanceof is read by its narrowed kind; a module\'s own guard on another\'s data is the place, once, at the guard', () => {
  const root = product(`import { text, rows } from '../q/index.mjs';
class Mine { constructor() { this.name = 'm'; } }
/** @typedef {{ name: string }} Named */
/** @param {unknown} v @returns {v is Named} */
function isNamed(v) { return typeof v === 'object' && v !== null && 'name' in v && typeof v.name === 'string'; }
/** @returns {string} */
export function f() {
  try { rows(); } catch (e) { if (e instanceof Error) return e.message; }
  /** @type {unknown} */
  const m = rows().length ? new Mine() : null;
  if (m instanceof Mine) return m.name;
  const own = JSON.parse('{"name":"x"}');
  if (isNamed(own)) return own.name;
  const theirs = JSON.parse(text());
  if (isNamed(theirs)) return theirs.name;
  return '';
}
`);
  const r2 = read(root, 'u').outside.filter((o) => o.rule === 'R2').map((o) => `${o.line} ${o.what}`);
  assert.deepEqual(r2, ['15 a guard of this module gives a value of kind unknown that is not from this module\'s own channel the kind Named']);
});

// ---- R15 from a product's conversion (process/research/rules-r15-r19-host-26nov.md); R19 lifted to guidance ----

test('R15: a host value is judged by the kind of the target it stands in for: an own alias and the same union spelled out, an argument and a member, read alike', () => {
  // a list (the host's own kind) handed to a union of host kinds is no relabelling, however the union is written or reached
  const lists = caseProduct({ 'src/u/index.mjs': `/** @typedef {string | number | null | string[]} Value */
/** @typedef {{ [k: string]: Value }} Fields */
/** @typedef {{ tags?: Value, list: Value }} Rec */
/** @param {Value} v @returns {number} */
function size(v) { return Array.isArray(v) ? v.length : 0; }
/** @param {string | number | null | string[]} v @returns {number} */
function size2(v) { return Array.isArray(v) ? v.length : 0; }
/** @param {string[]} names @returns {number} */
export function f(names) {
  /** @type {Fields} */
  const fields = {};
  fields.other = names;
  fields['tags'] = names;
  /** @type {Rec} */
  const rec = { list: names };
  rec.tags = names;
  /** @type {Value} */
  const v = names;
  return size(names) + size2(names) + size(v) + Object.keys(fields).length + Object.keys(rec).length;
}
` });
  assert.deepEqual(read(lists, 'u').outside.filter((o) => o.rule === 'R15').map((o) => `${o.line} ${o.what}`), []);
  // a host object given a shape the product writes is a relabelling: by each spelling and each route
  const shapes = caseProduct({ 'src/u/index.mjs': `import fs from 'node:fs';
/** @typedef {{ readFileSync(path: string, enc: string): string }} Reader */
/** @typedef {string | Reader} Source */
/** @typedef {{ [k: string]: Source }} Fields */
/** @typedef {{ src?: Source }} Rec */
/** @param {Source} v @returns {number} */
function one(v) { return typeof v === 'string' ? 1 : 0; }
/** @param {string | Reader} v @returns {number} */
function two(v) { return typeof v === 'string' ? 1 : 0; }
/** @returns {number} */
export function f() {
  /** @type {Fields} */
  const fields = {};
  fields.other = fs;
  /** @type {Rec} */
  const rec = {};
  rec.src = fs;
  /** @type {string | Reader} */
  const w = fs;
  return one(fs) + two(fs) + two(w) + Object.keys(fields).length + Object.keys(rec).length;
}
` });
  assert.deepEqual(read(shapes, 'u').outside.filter((o) => o.rule === 'R15').map((o) => `${o.line} ${o.what.split(':')[0]}`),
    ['14 an assignment', '17 an assignment', '19 a value given a stated type', '20 an argument']);
});

test('R19 is lifted to guidance: narrowing a member, variable or parameter makes no place (the owner\'s Group 1-6 fold)', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {string | undefined} zone @returns {string} */
export function a(zone) {
  if (!zone) return '';
  const inner = () => { let zone = 'x'; zone += '1'; return zone; };
  return zone.toUpperCase() + inner() + String(-zone.length);
}
/** @param {string | undefined} zone @param {Array<string | undefined>} zs @returns {string} */
export function b(zone, zs) {
  if (zone === undefined) return '';
  const s = zone.toUpperCase();
  [zone] = zs;
  return s;
}
/** @param {string | undefined} zone @param {{ zone: string | undefined }} o @returns {string} */
export function c(zone, o) {
  if (zone === undefined) return '';
  const s = zone.toUpperCase();
  ({ zone } = o);
  return s;
}
/** @param {string | undefined} zone @param {Array<string | undefined>} zs @returns {string} */
export function d(zone, zs) {
  if (zone === undefined) return '';
  const s = zone.toUpperCase();
  for (zone of zs) void zone;
  return s;
}
/** @returns {string} */
export function e() {
  let tz = process.argv[2];
  if (tz === undefined) return '';
  return tz.toUpperCase();
}
` });
  assert.deepEqual(read(root, 'u').outside.filter((o) => o.rule === 'R19').map((o) => `${o.line} ${o.what}`), []);
});

test('the host\'s description holds process.versions and node:test\'s mock.property and mock.timers.setTime, as Node 22 documents them; Temporal, which Node 22 lacks, it does not', () => {
  const root = caseProduct({
    'src/u/index.mjs': `import { versions as vs } from 'node:process';
/** @returns {string} */
export function versions() {
  const v = process.versions;
  return v.node + (v.tz ?? '') + (vs.icu ?? '');
}
`,
    'test/u/u.test.mjs': `import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { versions } from '../../src/u/index.mjs';
test('clock', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  t.mock.timers.setTime(10);
  const clock = { now: 1 };
  const p = mock.property(clock, 'now', 2);
  assert.equal(p.now + p.mock.accessCount(), 3);
  p.mock.restore();
  assert.ok(versions().length > 0);
  assert.equal(typeof globalThis.Temporal, 'undefined');
});
`,
  });
  const r = read(root, 'u');
  // described: no checker complaint, no value of kind any, every facility classified
  assert.deepEqual(r.outside.filter((o) => o.line !== 12 || o.file !== 'test/u/u.test.mjs').filter((o) => ['S4', 'R1'].includes(o.rule) || /leaves out|neither/.test(o.what)).map((o) => `${o.rule} ${o.file}:${o.line} ${o.what}`), []);
  // process.versions reads the host's build: out, like process.version, so a place outside a boundary module
  assert.deepEqual(r.outside.filter((o) => o.rule === 'R14').map((o) => `${o.file}:${o.line} ${o.what}`), ['src/u/index.mjs:4 uses NodeProcess.versions, which reaches out, outside a boundary module', 'src/u/index.mjs:5 uses node:process.versions, which reaches out, outside a boundary module']);
  // Temporal is not a global of Node 22: still the checker's complaint
  assert.ok(r.outside.some((o) => o.rule === 'S4' && o.file === 'test/u/u.test.mjs' && o.line === 12), places(r).join('; '));
});

test('a member set by this.x = in more than one place is its own item at each; unlisted, it is named, not left unnamed', () => {
  const cls = 'export class C {\n  constructor() { this.count = 0; this.label = \'\'; }\n  reset() { this.count = 0; }\n}\n';
  // listed: a read of count is a use of C#count alone, not of the method that sets it again
  const listed = usesOf(read(caseProduct({ 'src/p/index.mjs': cls, 'src/u/index.mjs': "import { C } from '../p/index.mjs';\nexport function f() { return new C().count; }\n" }, { order: ['p', 'u'] }), 'u'));
  assert.ok(listed.includes('p:C#count read'), listed.join('; '));
  assert.ok(!listed.some((u) => u.startsWith('p:C#reset')), listed.join('; '));
  // outside the interface files: each member by its own name
  const unlisted = usesOf(read(caseProduct({
    'src/p/impl.mjs': cls,
    'src/p/index.mjs': "import { C } from './impl.mjs';\n/** @returns {C} */\nexport function make() { return new C(); }\n",
    'src/u/index.mjs': "import { make } from '../p/index.mjs';\nexport function f() { const c = make(); return [c.count, c.label]; }\n",
  }, { order: ['p', 'u'] }), 'u'));
  for (const u of ['p:src/p/impl.mjs:count read', 'p:src/p/impl.mjs:label read']) assert.ok(unlisted.includes(u), unlisted.join('; '));
  assert.ok(!unlisted.some((u) => /\(unnamed\)/.test(u)), unlisted.join('; '));
});
