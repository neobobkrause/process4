// p4 listing prints line by line, each part cut at LISTING_LINE_MAX (civicsmith's `actions`, 9 Dec: the joined listing
// passed the language's longest string, "Invalid string length").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LISTING_LINE_MAX, listingLines, listingText } from '../lib/build/code.mjs';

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
