// C3 sizes report (tool/lib/sizes.mjs): measures every governing single text, every role's starting text (bytes and rules),
// and every reading set against the design's limits, flag-only. Built on a synthetic repo with files sized to cross the
// thresholds, so the over/under logic is exercised without depending on the real documents.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureSizes, ruleCount, sizesCmd, MAX_RULES, SET_MAX, SINGLE_TEXT_MAX, STARTING_TEXT_MAX } from '../lib/sizes.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';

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

// The budgets (N1, the discipline gate): each role's start read against its budget, refused under --strict when over.
test('budgets: a role over its budget is refused under --strict; under it passes; a budget with no set is a fault', () => {
  const root = fixture();
  const small = measureSizes(root).sets.find((s) => s.role === 'small').bytes;
  const file = join(root, 'b.json');
  writeFileSync(file, JSON.stringify({ note: 'the owner raises these', small: small - 1 }));
  const { ctx, out } = ctxFor(root, fakeGitHub());
  sizesCmd(ctx, { budgets: file });
  assert.match(out.join('\n'), new RegExp(`OVER small: ${small} of ${small - 1}`));
  assert.ok(measureSizes(root, null, { budgetsFile: file }).findings.some((f) => f.kind === 'over-budget' && f.path === 'small'));
  writeFileSync(file, JSON.stringify({ small, ghost: 10 }));
  const m = measureSizes(root, null, { budgetsFile: file });
  assert.deepEqual(m.budgets, [{ role: 'small', bytes: small, budget: small, over: false }]);
  assert.ok(m.findings.some((f) => f.kind === 'budget-no-set' && f.path === 'ghost'));
  assert.throws(() => measureSizes(root, null, { budgetsFile: true }), /say --budgets <file>/);
});

// The 175,000-byte set maximum is a fallback only for a budget-less role; a budgeted role is governed solely by its budget
// (the owner's "Decision: as recommended", 4 Dec 2026). So a budgeted role over the set maximum reports over-budget alone.
test('the set maximum is a fallback: a budgeted role over it reports over-budget only; a budget-less role over it still reports reading-set-over-max', () => {
  const root = fixture();
  const hugeBytes = measureSizes(root).sets.find((s) => s.role === 'huge').bytes; // 'huge' and 'everything' both exceed SET_MAX
  const file = join(root, 'b.json');
  writeFileSync(file, JSON.stringify({ huge: hugeBytes - 1 })); // 'huge' budgeted (and over its budget); 'everything' left budget-less
  const m = measureSizes(root, null, { budgetsFile: file });
  const over = m.findings.filter((f) => f.kind === 'reading-set-over-max').map((f) => f.path);
  assert.ok(!over.includes('huge'), 'a budgeted role gets no reading-set-over-max');
  assert.ok(over.includes('everything'), 'a budget-less role still gets reading-set-over-max');
  assert.ok(m.findings.some((f) => f.kind === 'over-budget' && f.path === 'huge'));
});

test('budgets: read from process/budgets.json by default, and a strict run exits 1 on the over alone', () => {
  const root = makeRepo({
    'design/01-a.md': '# a\n\n## 1. one\n',
    'starting_texts/role.md': `# role\n\n${rules(3)}`,
    'process/reading-sets.json': JSON.stringify({ sets: { small: { design: ['01'], starting: 'role.md' } } }),
    'process/budgets.json': JSON.stringify({ small: 10 }),
  });
  const { ctx, out } = ctxFor(root, fakeGitHub());
  assert.equal(sizesCmd(ctx, { strict: true }), 1);
  assert.match(out.join('\n'), /over-budget: small: \d+ bytes, over its 10-byte budget/);
  write(root, { 'process/budgets.json': JSON.stringify({ small: 100000 }) });
  assert.equal(sizesCmd(ctxFor(root, fakeGitHub()).ctx, { strict: true }), 0);
});

test('a product: each role reads its own files plus the process set from the copy, against the config\'s budgets', () => {
  const copy = makeRepo({
    'design/01-a.md': pad('# a\n', 1000),
    'starting_texts/arch.md': pad(`# arch\n\n${rules(2)}`, 500),
    'process/reading-sets.json': JSON.stringify({ sets: { arch: { design: ['01'], starting: 'arch.md' } } }),
  });
  const root = makeRepo({ 'process/decisions-index.md': pad('# d\n', 300), 'process/ranking.md': pad('# r\n', 200) });
  const cfg = { process_folder: 'process/', reading: { arch: { files: ['process/decisions-index.md', 'process/ranking.md'] }, watcher: { files: ['process/ranking.md'] } }, budgets: { arch: 1999, watcher: 200 } };
  const m = measureSizes(root, cfg, { toolRoot: copy });
  const arch = m.product.find((x) => x.role === 'arch');
  assert.deepEqual([arch.own_bytes, arch.process_bytes, arch.bytes], [500, 1500, 2000]);
  assert.equal(m.product.find((x) => x.role === 'watcher').process_bytes, null); // the copy has no watcher set
  assert.deepEqual(m.budgets.map((b) => [b.role, b.over]), [['arch', true], ['watcher', false]]);
  assert.throws(() => measureSizes(root, { reading: { arch: { files: ['nope.md'] } } }, { toolRoot: copy }), /names nope\.md/);
});
