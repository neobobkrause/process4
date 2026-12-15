// p4 listing prints line by line, each part cut at LISTING_LINE_MAX (civicsmith's `actions`, 9 Dec: the joined listing
// passed the language's longest string, "Invalid string length").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LISTING_LINE_MAX, listingLines, listingText, usesCmd } from '../lib/build/code.mjs';
import { caseProduct } from './refs-helpers.mjs';

const listing = (accepts) => ({ module: 'big', hasInterfaceComments: true, entries: { f: { kind: 'function', where: 'src/big/f.mjs:1', accepts, handsBack: 'number' } } });

test('a short listing prints whole, as before', () => {
  const l = listing('(a: string)');
  assert.deepEqual(listingLines(l), ['Listing of big', '  function f   [src/big/f.mjs:1]', '      accepts: (a: string)', '      hands back: number']);
  assert.equal(listingText(l), listingLines(l).join('\n'));
});

test('a part past the cap is cut and says its length', () => {
  const huge = 'x'.repeat(LISTING_LINE_MAX * 3);
  const lines = listingLines(listing(huge));
  const a = lines.find((x) => x.startsWith('      accepts: '));
  assert.ok(a.length < LISTING_LINE_MAX + 100, 'cut near the cap');
  assert.match(a, new RegExp(`cut: ${huge.length + '      accepts: '.length} characters in all`));
  assert.equal(lines.at(-1), '      hands back: number', 'the parts after it still print');
});

test('many large parts never make one string past the limit', () => {
  const entries = {};
  for (let i = 0; i < 200; i++) entries[`f${i}`] = { kind: 'function', where: 'w', accepts: 'y'.repeat(LISTING_LINE_MAX * 2) };
  const lines = listingLines({ module: 'big', hasInterfaceComments: true, entries });
  assert.ok(lines.every((x) => x.length < LISTING_LINE_MAX + 100));
});

test('build text 1b command 28, build text 2c ("The conversion", step 1): uses <module> prints, from the code in the checkout, its references in standard form and each place outside the standard with its rule and the modules it may refer to; it writes nothing', () => {
  const root = caseProduct({
    'src/p/index.mjs': '/** @param {string} s @returns {number} */\nexport function size(s) { return s.length; }\n',
    'src/p/words.txt': 'a\n',
    'src/u/index.mjs': "import { readFileSync } from 'node:fs';\nimport { size } from '../p/index.mjs';\n/** @returns {number} */\nexport function n() { return size(readFileSync(new URL('../p/words.txt', import.meta.url), 'utf8')); }\n",
  });
  const out = [];
  assert.equal(usesCmd({ root, log: (l) => out.push(String(l)) }, 'u'), 0);
  const text = out.join('\n');
  assert.match(text, /^Uses of u\nproviders: p/);
  assert.match(text, /references in standard form \(2\):\n  p size \(function\): call, direct\n      src\/u\/index\.mjs:4 in n/);
  assert.match(text, /places outside the standard \(2: R14 1, S5 1\):[\s\S]*  S5 src\/u\/index\.mjs:4 [^\n]*\n      may refer to p;/);
  assert.match(text, /nothing written/);
  assert.throws(() => usesCmd({ root, log: () => {} }, 'nobody'), /no module is named nobody/);
});
