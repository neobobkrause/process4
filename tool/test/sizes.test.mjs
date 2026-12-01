// C3 sizes report (tool/lib/sizes.mjs): measures every governing single text, every role's starting text (bytes and rules),
// and every reading set against the design's limits, flag-only. Built on a synthetic repo with files sized to cross the
// thresholds, so the over/under logic is exercised without depending on the real documents.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureSizes, ruleCount, sizesCmd, MAX_RULES, SET_MAX, SINGLE_TEXT_MAX, STARTING_TEXT_MAX } from '../lib/sizes.mjs';
import { ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

const rules = (n) => `## Rules\n${Array.from({ length: n }, (_, i) => `${i + 1}. rule ${i + 1}`).join('\n')}\n`;
const pad = (s, n) => s + 'x'.repeat(Math.max(0, n - Buffer.byteLength(s, 'utf8')));

// A repo whose files cross the limits: design/02 over the single-text max; design/03 + design/04 big enough that a set over
// them tops the set max; starting texts that are ok, over bytes, and over rules; the index (no Rules) which must be skipped.
function fixture() {
  return makeRepo({
    'README.md': 'x\n',
    'design/01-a.md': '# a\n\n## 1. one\n',
    'design/02-big.md': pad('# big\n', SINGLE_TEXT_MAX + 1000),
    'design/03-h.md': pad('# h3\n', 90000),
    'design/04-h.md': pad('# h4\n', 90000),
    'build/05-r.md': '# r\n\n## 1. one\n',
    'starting_texts/00-index.md': '# Starting texts: index\n\nNo rules here.\n',
    'starting_texts/role.md': `# role\n\n## What it reads\nfoo\n\n${rules(3)}`,
    'starting_texts/wide.md': pad(`# wide\n\n${rules(2)}\n`, STARTING_TEXT_MAX + 500),
    'starting_texts/many.md': `# many\n\n${rules(MAX_RULES + 1)}`,
    'process/reading-sets.json': JSON.stringify({
      sets: {
        small: { design: ['01'], build: ['05'], starting: 'role.md' },
        huge: { design: ['03', '04'], starting: 'role.md' },
        everything: { design: 'all', starting: 'role.md' },
      },
    }),
  });
}

test('ruleCount counts the numbered rules under "## Rules", and is null without a Rules section', () => {
  assert.equal(ruleCount(`# t\n\n${rules(4)}`), 4);
  assert.equal(ruleCount('# t\n\nno rules section\n'), null);
  assert.equal(ruleCount(`# t\n\n## Rules\n1. a\n2. b\n\n## After\n3. not a rule\n`), 2);
});

test('measureSizes flags an over-size single text, starting text, rule count and reading set', () => {
  const root = fixture();
  const { single, starting, sets, findings } = measureSizes(root);

  const big = single.find((d) => d.path === 'design/02-big.md');
  assert.ok(big.over && big.bytes > SINGLE_TEXT_MAX);
  assert.ok(single.find((d) => d.path === 'design/01-a.md' && !d.over));

  // The index (no Rules) is not measured as a starting text; role/wide/many are.
  assert.ok(!starting.some((d) => d.path === 'starting_texts/00-index.md'));
  assert.ok(starting.find((d) => d.path === 'starting_texts/role.md' && !d.over && d.rules === 3));
  assert.ok(starting.find((d) => d.path === 'starting_texts/wide.md' && d.over && d.bytes > STARTING_TEXT_MAX));
  assert.ok(starting.find((d) => d.path === 'starting_texts/many.md' && d.over && d.rules === MAX_RULES + 1));

  assert.ok(sets.find((s) => s.role === 'small' && !s.over));
  assert.ok(sets.find((s) => s.role === 'huge' && s.over && s.bytes > SET_MAX));
  assert.ok(sets.find((s) => s.role === 'everything' && s.over)); // design: "all" resolves to every design file

  const kinds = findings.map((f) => f.kind);
  for (const k of ['single-text-over-max', 'starting-text-over-max', 'starting-text-rules', 'reading-set-over-max']) assert.ok(kinds.includes(k), k);
});

test('a reading set counts the right files, de-duplicated, including the starting text', () => {
  const root = fixture();
  const { sets } = measureSizes(root);
  // small = design/01 + build/05 + starting_texts/role.md = 3 files
  assert.equal(sets.find((s) => s.role === 'small').files, 3);
  // huge = design/03 + design/04 + role.md = 3 files
  assert.equal(sets.find((s) => s.role === 'huge').files, 3);
});

test('sizes prints the report and, with --strict, exits 1 on an over', () => {
  const root = fixture();
  const { ctx, out } = ctxFor(root, fakeGitHub());
  assert.equal(sizesCmd(ctx, {}), 0); // flag-only by default
  assert.equal(sizesCmd(ctx, { strict: true }), 1); // --strict exits 1 because the fixture has overs
  assert.ok(out.join('\n').includes('single texts'));
  assert.ok(out.join('\n').includes('reading sets'));
  assert.ok(out.join('\n').includes('OVER'));
});

test('sizes with no overs exits 0 under --strict and says all within limit', () => {
  const root = makeRepo({
    'README.md': 'x\n',
    'design/01-a.md': '# a\n\n## 1. one\n',
    'starting_texts/role.md': `# role\n\n${rules(3)}`,
    'process/reading-sets.json': JSON.stringify({ sets: { small: { design: ['01'], starting: 'role.md' } } }),
  });
  const { ctx, out } = ctxFor(root, fakeGitHub());
  assert.equal(sizesCmd(ctx, { strict: true }), 0);
  assert.ok(out.join('\n').includes('within its limit'));
});
