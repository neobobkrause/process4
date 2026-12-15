// R23 (build text 2c): a data table's kind does not change with its entries. A word list whose kind is worked out from its
// entries is a place; the same list with an open kind is not, and one more word then changes no item, so no one is told.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { changedItems } from '../lib/notice/notice.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { caseProduct, read } from './refs-helpers.mjs';
import { config, write } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';

const WORDS = ['apple', 'pear', 'plum', 'fig', 'lime', 'kiwi', 'date', 'peach', 'grape'];
const quoted = (ws) => ws.map((w) => `'${w}'`).join(', ');
const textOf = (ws) => `{ ${ws.map((w) => `${w}: 'the word ${w}'`).join(', ')} }`;
const r23 = (r) => r.outside.filter((o) => o.rule === 'R23').map((o) => o.item).sort();

test('R23: a word list whose kind lists its entries is a place, naming no other module', () => {
  const root = caseProduct({
    'src/p/index.mjs': [
      `/** @returns {{ ${WORDS.map((w) => `${w}: string`).join('; ')} }} */`,
      `export function texts() { return ${textOf(WORDS)}; }`,
      `export const LIST = /** @type {const} */ ([${quoted(WORDS)}]);`,
      `export const TEXTS = ${textOf(WORDS)};`,
      `/** @returns {Array<${WORDS.map((w) => `'${w}'`).join(' | ')}>} */`,
      `export function words() { return [${quoted(WORDS)}]; }`,
      '',
    ].join('\n'),
  });
  const r = read(root, 'p');
  assert.deepEqual(r23(r), ['LIST', 'TEXTS', 'texts', 'words']);
  for (const o of r.outside.filter((x) => x.rule === 'R23')) assert.deepEqual(o.mayRefer, []);
});

test('R23: the same word list with an open kind is no place', () => {
  const root = caseProduct({
    'src/p/index.mjs': [
      '/** @returns {Record<string, string>} */',
      `export function texts() { return ${textOf(WORDS)}; }`,
      '/** @type {readonly string[]} */',
      `export const LIST = Object.freeze([${quoted(WORDS)}]);`,
      '/** @type {Map<string, string>} */',
      `export const TEXTS = new Map(Object.entries(${textOf(WORDS)}));`,
      '/** @returns {Promise<string[]>} */',
      `export async function words() { return [${quoted(WORDS)}]; }`,
      '',
    ].join('\n'),
  });
  assert.deepEqual(r23(read(root, 'p')), []);
});

test('R23: a set of fixed values of any size is listed, unless its export is marked `@closed`', () => {
  const root = caseProduct({
    'src/p/index.mjs': [
      "export const KINDS = Object.freeze(/** @type {const} */ (['hall', 'studio', 'kitchen']));",
      '/** The currencies the product handles: a set its users handle case by case. @closed */',
      "export const CURRENCIES = Object.freeze(/** @type {const} */ (['EUR', 'USD', 'GBP']));",
      "export const FEW = { one: 'the word one', two: 'the word two' };",
      '',
    ].join('\n'),
  });
  assert.deepEqual(r23(read(root, 'p')), ['FEW', 'KINDS']);
});

test('R23: one value, a pair of different things, a record of mixed members, booleans and a list of a named kind are no table', () => {
  const root = caseProduct({
    'src/p/index.mjs': [
      "/** @typedef {'in' | 'out'} Reach */",
      '/** @returns {Reach} */',
      "export function reach() { return 'in'; }",
      '/** @returns {Reach[]} */',
      "export function reaches() { return ['in', 'out']; }",
      '/** @returns {boolean[]} */',
      'export function flags() { return [true, false]; }',
      '/** @returns {[number, string]} */',
      "export function pair() { return [1, 'a']; }",
      '/** @returns {{ a: number, b: string, c: boolean }} */',
      "export function row() { return { a: 1, b: 'b', c: true }; }",
      '',
    ].join('\n'),
  });
  assert.deepEqual(r23(read(root, 'p')), []);
});

const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
const product = (words, open) => withUsesFiles({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
  'process/modules/order.txt': 'words\nu\n',
  'process/modules/words.json': entry('words'),
  'process/modules/u.json': entry('u'),
  'src/words/index.mjs': `${open ? '/** @returns {Record<string, string>} */' : '/** @returns {typeof TEXTS} */'}\nexport function texts() { return TEXTS; }\nconst TEXTS = ${textOf(words)};\n`,
  'src/u/index.mjs': "import { texts } from '../words/index.mjs';\n/** @param {string} w @returns {string} */\nexport function say(w) { return texts()[w] ?? w; }\n",
});
const told = (open) => {
  const b = mkdtempSync(join(tmpdir(), 'p4-r23-')), a = mkdtempSync(join(tmpdir(), 'p4-r23-'));
  write(b, product(WORDS, open));
  write(a, product([...WORDS, 'melon'], open));
  return changedItems(loadTree(b), loadTree(a), 'words').changed.filter((c) => c.tells).map((c) => c.item);
};

test('R23, requirement 24: one more word changes no item, so no one is told: in a table of open kind nothing changes, and in one whose kind lists the words the word is an addition', () => {
  assert.deepEqual(told(true), []);
  assert.deepEqual(told(false), []);
});
