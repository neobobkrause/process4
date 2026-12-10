// `standsIn` (lib/notice/canon.mjs) against the type checker itself. It picks the word of a change to what an item accepts:
// `accepts more` where the old kind stands in for the new, else `cannot stand in` (build text 2b: "wider, as the type
// checker reads the old and new in one program"). So of every two kinds of a table, each way round, the checker is asked,
// under the standard's settings, whether a value of the one is taken where the other is asked for; `standsIn` may say no
// where the checker says yes (it keeps to what it is sure of), and never yes where the checker says no. The widenings it
// is to see are named one by one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { standsIn } from '../lib/notice/canon.mjs';
import { meansSideOf, moduleMeans } from '../lib/notice/means.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { makeStandardProgram } from '../lib/notice/ts.mjs';
import { config, write } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';

// The kinds, as a product's comments write them. Named is a kind written by name, Cls and Plain are classes.
const PRELUDE = `/**
 * @typedef {Object} Named
 * @property {string} a
 */
export class Cls {
  constructor() { /** @type {string} */ this.a = 'x'; }
  /** @returns {string} */
  m() { return this.a; }
}
export class Plain {
  constructor() { /** @type {string} */ this.a = 'x'; }
}
`;
const KINDS = [
  // plain values and their unions
  'string', 'number', 'boolean', 'unknown', 'any', 'undefined', 'null', 'void',
  `'a'`, `'b'`, `'a'|'b'`, `'a'|'b'|'c'`, '1', '1|2', 'true', 'string|number', 'string|undefined', `'ab'`, `'ba'`,
  // texts of a stated shape
  '`a${string}`', '`${string}b`', '`a${string}b`', '`${number}px`', '`${string}`',
  // lists and fixed lists
  'string[]', `Array<'a'|'b'>`, `Array<'a'|'b'|'c'>`, `ReadonlyArray<'a'|'b'>`, `ReadonlyArray<'a'|'b'|'c'>`, 'unknown[]',
  '[string, string]', `['a', 'b']`, 'readonly [string, string]', '[string, string?]', '[string, ...string[]]', '[string, number]', '[]', '[string]',
  '(string|number)[]', 'readonly string[]',
  // objects
  '{a: string}', '{a?: string}', '{a: string, b: number}', '{a: string, b?: number}', '{readonly a: string}', `{a: 'a'}`, `{a: 'a'|'b'}`,
  'Named', 'Cls', 'Plain', '{}', 'object', '{z: string}', '{z: string, [k: string]: string}', '{z?: string}', '{z: number}',
  'Record<string, string>', 'Record<string, unknown>', 'Record<string, any>', 'Record<string, string|number>', '{a: string, [k: string]: string}',
  '{[k: number]: string}', '{[k: number]: any}', `Record<string, 'a'>`,
  // the language's own kinds
  `Promise<'a'>`, `Promise<'a'|'b'>`, `PromiseLike<'a'|'b'>`, 'Promise<string>', 'Promise<unknown>',
  `Map<string, 'a'>`, `Map<string, 'a'|'b'>`, `Map<'a', string>`, `Map<'a'|'b', string>`, `ReadonlyMap<string, 'a'>`, `ReadonlyMap<string, 'a'|'b'>`,
  `Set<'a'>`, `Set<'a'|'b'>`, `ReadonlySet<'a'>`, `ReadonlySet<'a'|'b'>`, `WeakMap<object, 'a'>`, `WeakMap<object, 'a'|'b'>`,
  'Date', 'Uint8Array', `Iterable<'a'>`, `Iterable<'a'|'b'>`,
  // functions handed in
  `(v: 'a'|'b') => void`, `(v: 'a') => void`, '(v: string) => void', '() => void', `() => 'a'`, `() => 'a'|'b'`, '() => string', '() => boolean', '() => true',
  '(v?: string) => void', '(v: string, w: number) => void', '(v: string, w?: number) => void', '(...v: string[]) => void', '(v: string|undefined) => void',
  '<T>(v: T) => T', '(v: unknown) => unknown', '() => Promise<string>', `() => Promise<'a'>`, `(cb: (v: 'a') => void) => void`, `(cb: (v: 'a'|'b') => void) => void`,
  '{(v: string): void; (v: number): void}',
  // objects holding functions
  `{n: number, cb: () => 'a'}`, `{n: number, cb: () => 'a'|'b'}`, `{n: number, cb: (v: 'a'|'b') => void}`, `{n: number, cb: (v: 'a') => void}`,
  `{n: number, cb(v: 'a'|'b'): void}`, `{n: number, cb?: () => 'a'}`,
];

// The widenings `standsIn` is to see (old -> new): each is one the checker takes, and was worded `cannot stand in`.
const SEEN = [
  ['[string, string]', 'string[]'], [`['a', 'b']`, 'string[]'], ['[string, ...string[]]', 'string[]'], ['readonly [string, string]', 'readonly string[]'],
  ['`a${string}`', 'string'], ['`a${string}b`', 'string'], [`'ab'`, '`a${string}`'], [`'ab'`, '`a${string}b`'],
  ['{z: string}', 'Record<string, string>'], ['Named', 'Record<string, string>'], ['{z: string}', '{z: string, [k: string]: string}'], [`{a: 'a'}`, 'Record<string, string>'],
  ['{a: string}', 'Record<string, any>'], ['{a: string, b: number}', 'Record<string, any>'], ['Cls', 'Record<string, any>'],
  [`Promise<'a'>`, `Promise<'a'|'b'>`], [`Promise<'a'>`, 'Promise<string>'], [`Promise<'a'>`, `PromiseLike<'a'|'b'>`],
  [`Map<string, 'a'>`, `Map<string, 'a'|'b'>`], [`Map<'a', string>`, `Map<'a'|'b', string>`], [`Map<string, 'a'>`, `ReadonlyMap<string, 'a'|'b'>`],
  [`ReadonlyMap<string, 'a'>`, `ReadonlyMap<string, 'a'|'b'>`], [`Set<'a'>`, `Set<'a'|'b'>`], [`Set<'a'>`, `ReadonlySet<'a'|'b'>`], [`ReadonlySet<'a'>`, `ReadonlySet<'a'|'b'>`],
  [`ReadonlyArray<'a'|'b'>`, `ReadonlyArray<'a'|'b'|'c'>`], [`Array<'a'|'b'>`, `Array<'a'|'b'|'c'>`],
  [`(v: 'a'|'b') => void`, `(v: 'a') => void`], ['(v: string) => void', `(v: 'a') => void`], ['() => void', '(v: string) => void'],
  [`() => 'a'`, `() => 'a'|'b'`], [`() => 'a'`, '() => string'], [`() => 'a'`, '() => void'], ['(v?: string) => void', '(v: string) => void'],
  [`() => Promise<'a'>`, '() => Promise<string>'], [`(cb: (v: 'a') => void) => void`, `(cb: (v: 'a'|'b') => void) => void`],
  [`{n: number, cb: () => 'a'}`, `{n: number, cb: () => 'a'|'b'}`], [`{n: number, cb: (v: 'a'|'b') => void}`, `{n: number, cb: (v: 'a') => void}`],
  // a member no longer asked for (a value that holds more is taken), with one made read-only or optional
  ['{a: string, b: number}', '{a: string}'], ['{a: string, b: number}', '{readonly a: string}'], ['{a: string, b: number}', '{a?: string}'], ['{a: string, b: number}', '{}'],
];
// Not widenings: the checker refuses each, and so must `standsIn`.
const REFUSED = [
  ['string[]', '[string, string]'], ['readonly [string, string]', 'string[]'], ['readonly [string, string]', '[string, string]'], ['string', '`a${string}`'],
  [`'ba'`, '`a${string}`'], [`'ba'`, '`${string}b`'], ['Plain', 'Record<string, string>'], ['Plain', '{a: string, [k: string]: string}'], ['Cls', 'Record<string, string>'], ['{z: number}', 'Record<string, string>'],
  [`Promise<'a'|'b'>`, `Promise<'a'>`], [`ReadonlyMap<string, 'a'|'b'>`, `Map<string, 'a'|'b'>`], [`(v: 'a') => void`, `(v: 'a'|'b') => void`],
  [`() => 'a'|'b'`, `() => 'a'`], ['(v: string, w: number) => void', '(v: string) => void'], ['(v: string) => void', '(v?: string) => void'],
  [`(cb: (v: 'a'|'b') => void) => void`, `(cb: (v: 'a') => void) => void`], [`{n: number, cb: () => 'a'|'b'}`, `{n: number, cb: () => 'a'}`],
  // every member asked for may be missing, and the old kind has none of them
  ['{z: string}', '{a?: string}'], ['{a: string, b: number}', '{z?: string}'],
];

const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], uses: [] });

/** Each kind's form, as the tool writes what a function accepting it accepts. */
function formsOf(dir) {
  write(dir, withUsesFiles({
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': 'prov\n',
    'process/modules/prov.json': entry('prov'),
    'src/prov/index.mjs': PRELUDE + KINDS.map((k, i) => `/** @param {${k}} x @returns {void} */\nexport function f${i}(x) { void x; }\n`).join(''),
  }));
  const tree = loadTree(dir);
  moduleMeans(tree, 'prov');
  const items = meansSideOf(tree, 'prov').items;
  return KINDS.map((k, i) => {
    const form = items[`f${i}`]?.accepts?.items?.[0]?.t;
    assert.ok(form, `no form read for ${k}`);
    return form;
  });
}

/** Whether the checker takes a value of kind i where kind j is asked for, of every two kinds: (i, j) => boolean. */
function checkerTakes(dir) {
  const file = join(dir, 'asked.mjs');
  let text = PRELUDE;
  const at = [];
  for (let i = 0; i < KINDS.length; i++) {
    for (let j = 0; j < KINDS.length; j++) {
      if (i === j) continue;
      const body = `/** @param {${KINDS[i]}} o @returns {${KINDS[j]}} */\nexport function q${i}_${j}(o) { return o; }\n`;
      at.push({ i, j, start: text.length, end: text.length + body.length });
      text += body;
    }
  }
  writeFileSync(file, text);
  const program = makeStandardProgram([file]);
  const sf = program.getSourceFile(file);
  assert.deepEqual(program.getSyntacticDiagnostics(sf).map((d) => d.messageText), [], 'the questions parse');
  const refused = new Set();
  const starts = program.getSemanticDiagnostics(sf).map((d) => d.start).filter((s) => s !== undefined).sort((a, b) => a - b);
  let k = 0;
  for (const q of at) {
    while (k < starts.length && starts[k] < q.start) k++;
    if (k < starts.length && starts[k] < q.end) refused.add(`${q.i}|${q.j}`);
  }
  return (i, j) => !refused.has(`${i}|${j}`);
}

test('standsIn never says a kind stands in where the type checker refuses it, of every two kinds of the table, each way; and sees each widening named', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p4-stands-in-'));
  try {
    const forms = formsOf(dir);
    const takes = checkerTakes(dir);
    const at = (k) => { const i = KINDS.indexOf(k); assert.ok(i >= 0, `${k} is not in the table`); return i; };
    const unsound = [];
    let pairs = 0, both = 0, onlyChecker = 0;
    for (let i = 0; i < KINDS.length; i++) {
      for (let j = 0; j < KINDS.length; j++) {
        if (i === j) continue;
        pairs++;
        const says = standsIn(forms[i], forms[j]);
        const checker = takes(i, j);
        if (says && !checker) unsound.push(`${KINDS[i]} -> ${KINDS[j]}`);
        if (says && checker) both++;
        if (!says && checker) onlyChecker++;
      }
    }
    assert.deepEqual(unsound, [], 'standsIn says these stand in; the type checker refuses them');
    assert.ok(pairs > 10000 && both > 500, `${pairs} pairs, ${both} standing in by both`);
    for (const [a, b] of SEEN) {
      assert.equal(takes(at(a), at(b)), true, `the checker takes ${a} as ${b}`);
      assert.equal(standsIn(forms[at(a)], forms[at(b)]), true, `${a} stands in for ${b}`);
    }
    for (const [a, b] of REFUSED) {
      assert.equal(takes(at(a), at(b)), false, `the checker refuses ${a} as ${b}`);
      assert.equal(standsIn(forms[at(a)], forms[at(b)]), false, `${a} does not stand in for ${b}`);
    }
    if (process.env.P4_STANDS_IN_TABLE) console.log(`stands-in table: ${KINDS.length} kinds, ${pairs} pairs; standing in by both ${both}; by the checker alone ${onlyChecker}; by standsIn alone ${unsound.length}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
