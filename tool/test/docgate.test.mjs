// The discipline gate's comparison (tool/lib/docgate.mjs): `doc check --base` compares the working tree with a base commit,
// home by home — a home that grew, a new home, and added text that restates another home. On a small repository: the base
// is its first commit, the head its working tree.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareWithBase, docGateCmd, runsOf, segBytes, segments } from '../lib/docgate.mjs';
import { docMapCmd } from '../lib/govdoc.mjs';
import { git } from '../lib/util.mjs';
import { ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';

const GOV = { governing: [
  { group: 'design', kind: 'section', dir: 'design/' },
  { group: 'record', kind: 'subject', files: ['process/dd.md'] },
  { group: 'indexes', kind: 'index', files: ['process/index.md'] },
] };
const RULE = 'a job pushes its branch before it marks the pull request ready';
const DESIGN = [
  '# Part 1', '', 'Length: 9 lines. Last section: "2. Two".', '',
  '## 1. One', `- ${RULE}, always.`, '',
  '## 2. Two', '- the round ends when every slot is empty and the tranche is merged.', '',
].join('\n');
const RECORD = '# Record\n\n### Subject: Pushing\n\n"Decision: as recommended." 4 Dec.\n';
const INDEX = '# Index\n\n**Pushing** — `p.md`: the push rule.\n\n**Rounds** — `r.md`: rounds.\n';

function repo() {
  const root = makeRepo({ 'process.json': JSON.stringify(GOV), 'design/01-a.md': DESIGN, 'process/dd.md': RECORD, 'process/index.md': INDEX });
  return { root, base: git(['rev-parse', 'HEAD'], { cwd: root }) };
}
const kinds = (r) => r.findings.map((f) => f.kind).sort();

test('segments: each home with its lines, a preamble above the first, and bytes less the length header', () => {
  const segs = segments('design/01-a.md', DESIGN, 'section');
  assert.deepEqual(segs.map((s) => s.key), ['(preamble)', '01§1', '01§2']);
  assert.equal(segBytes(segs[0]), Buffer.byteLength('# Part 1\n\n', 'utf8')); // nor the Length line, nor the blank lines that close it
  assert.equal(segs[2].lines.length, 2); // to the file's end
});

test('runsOf: eight-word runs, normalised, never across a list item, a fence or a boilerplate line', () => {
  const runs = runsOf(['- One, two three four five six seven EIGHT!', '- nine ten']);
  assert.deepEqual([...runs], ['one two three four five six seven eight']);
  assert.equal(runsOf(['```', 'a b c d e f g h', '```']).size, 0);
  assert.equal(runsOf(['**Status: proposed. a b c d e f g h**']).size, 0);
  assert.equal(runsOf(['Marks: a b c d e f g h']).size, 0);
  assert.equal(runsOf(['a b c d', 'e f g h']).size, 1); // a wrapped paragraph is one statement
});

test('an unchanged tree finds nothing; a header-only change is not growth', () => {
  const { root, base } = repo();
  assert.deepEqual(compareWithBase(root, base), { base, findings: [], info: [] });
  write(root, { 'design/01-a.md': DESIGN.replace('Length: 9 lines', 'Length: 999 lines') });
  assert.deepEqual(compareWithBase(root, base).findings, []);
});

test('longer: a home present at the base that grew is refused; a shorter one is not', () => {
  const { root, base } = repo();
  write(root, { 'design/01-a.md': DESIGN.replace('every slot is empty', 'every slot is empty and nothing waits') });
  const r = compareWithBase(root, base);
  assert.deepEqual(kinds(r), ['longer']);
  assert.match(r.findings[0].message, /"2\. Two" grew from \d+ to \d+ bytes \(\+\d+\); fold/);
  write(root, { 'design/01-a.md': DESIGN.replace(' and the tranche is merged', '') });
  assert.deepEqual(compareWithBase(root, base).findings, []);
});

test('new: a home absent at the base is a new area, reported with its bytes', () => {
  const { root, base } = repo();
  write(root, { 'design/01-a.md': `${DESIGN}## 3. Three\n- a wholly new area.\n`, 'process/index.md': `${INDEX}\n**Slots** — \`s.md\`.\n` });
  const r = compareWithBase(root, base);
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.info.map((x) => x.message.replace(/, \d+ bytes.*/, '')), ['new home "3. Three"', 'new home "Slots"']);
  assert.match(r.info[0].message, /, 33 bytes/);
});

test('a renamed home is still its old home where it keeps half its runs, so a rename cannot pass growth off as new', () => {
  const { root, base } = repo();
  write(root, { 'process/index.md': INDEX.replace('**Pushing** — `p.md`: the push rule.', '**Pushing a branch** — `p.md`: the push rule, before ready.').replace('`r.md`: rounds.', '`r.md`: rounds and slots and merge order and the end.') });
  // too short to share a run, the renamed entry is new and the old one gone; the grown entry under its own key is longer
  let r = compareWithBase(root, base);
  assert.deepEqual(kinds(r), ['longer']);
  assert.deepEqual(r.info.map((x) => x.kind).sort(), ['gone', 'new']);
  write(root, { 'design/01-a.md': DESIGN.replace('## 1. One', '## 7. Renamed').replace(`${RULE}, always.`, `${RULE}, always, and again.`) });
  r = compareWithBase(root, base);
  const longer = r.findings.find((f) => f.path === 'design/01-a.md');
  assert.match(longer.message, /"7\. Renamed" \(was "1\. One"\) grew/);
});

test('restated: added text repeating an eight-word run of another home is refused, naming that home', () => {
  const { root, base } = repo();
  write(root, { 'design/01-a.md': DESIGN.replace('the tranche is merged.', `the tranche is merged; ${RULE}.`) });
  const r = compareWithBase(root, base);
  assert.ok(r.findings.some((f) => f.kind === 'restated' && /"2\. Two" adds \d+ 8-word runs? already in design\/01-a\.md "1\. One"/.test(f.message)));
  // into an index, too: an index entry may not restate the design
  write(root, { 'design/01-a.md': DESIGN, 'process/index.md': INDEX.replace('the push rule.', `${RULE}.`) });
  const r2 = compareWithBase(root, base);
  assert.ok(r2.findings.some((f) => f.kind === 'restated' && f.path === 'process/index.md' && /already in design\/01-a\.md "1\. One"/.test(f.message)));
});

test('restated: a reflowed paragraph adds no run, so a restatement already at the base is not charged to the change', () => {
  const root = makeRepo({ 'process.json': JSON.stringify(GOV), 'design/01-a.md': DESIGN.replace('every slot is empty and the tranche is merged', RULE), 'process/index.md': INDEX });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  write(root, { 'design/01-a.md': DESIGN.replace('every slot is empty and the tranche is merged', RULE.replace(' before ', '\n  before ')) });
  assert.deepEqual(compareWithBase(root, base).findings.filter((f) => f.kind === 'restated'), []);
});

test('the decision record is exempt both ways: its entries may grow and may quote the design', () => {
  const { root, base } = repo();
  write(root, { 'process/dd.md': `${RECORD}\nThe owner: "${RULE}", 4 Dec; and more words besides.\n` });
  assert.deepEqual(compareWithBase(root, base), { base, findings: [], info: [] });
});

test('the governed set is the base\'s: a head config that drops a file does not take it out of the gate', () => {
  const { root, base } = repo();
  write(root, { 'process.json': JSON.stringify({ governing: [GOV.governing[1]] }), 'design/01-a.md': DESIGN.replace('is empty', 'is empty, at last') });
  assert.deepEqual(kinds(compareWithBase(root, base)), ['longer']);
});

test('doc check --base: prints the findings and refuses under --strict; a clean tree passes; a bad base fails plainly', () => {
  const { root, base } = repo();
  docMapCmd(ctxFor(root, fakeGitHub()).ctx);
  let t = ctxFor(root, fakeGitHub());
  assert.equal(docGateCmd(t.ctx, { strict: true, base }), 0);
  assert.match(t.out.join('\n'), /no home grew and no added text restates another home/);
  write(root, { 'design/01-a.md': DESIGN.replace('is empty', 'is empty, at last') });
  docMapCmd(ctxFor(root, fakeGitHub()).ctx);
  t = ctxFor(root, fakeGitHub());
  assert.equal(docGateCmd(t.ctx, { strict: true, base }), 1);
  assert.equal(docGateCmd(ctxFor(root, fakeGitHub()).ctx, { base }), 0); // flag-only without --strict
  assert.match(t.out.join('\n'), /longer: design\/01-a\.md: "2\. Two" grew/);
  assert.throws(() => docGateCmd(t.ctx, { strict: true, base: 'nope' }), /cannot read the base nope/);
  assert.throws(() => docGateCmd(t.ctx, { strict: true, base: true }), /say --base <commit>/);
});
