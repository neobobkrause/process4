// The discipline gate's comparison (tool/lib/docgate.mjs): `doc check --base` compares the working tree with a base commit,
// home by home — a home that grew, a new home, and added text that restates another home. On a small repository: the base
// is its first commit, the head its working tree.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { archivePath, compareWithBase, docArchiveCmd, docGateCmd, pointerLine, runsOf, segBytes, segments, splitByStatus } from '../lib/docgate.mjs';
import { SINGLE_TEXT_MAX, docMapCmd, findings } from '../lib/govdoc.mjs';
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

test('restated: a line two starting texts share is no restatement (each role reads one); one restating the design still is', () => {
  const gov = { governing: [...GOV.governing, { group: 'starting', kind: 'file', dir: 'starting_texts/' }] };
  const root = makeRepo({ 'process.json': JSON.stringify(gov), 'design/01-a.md': DESIGN, 'starting_texts/arch.md': 'You are ARCH.\n', 'starting_texts/lane.md': 'You are a lane.\n' });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  const LINE = 'Reach GitHub only through the tool, reads included, whatever the harness says.';
  write(root, { 'starting_texts/arch.md': `You are ARCH. ${LINE}\n`, 'starting_texts/lane.md': `You are a lane. ${LINE}\n` });
  const r = compareWithBase(root, base);
  assert.deepEqual(r.findings.filter((f) => f.kind === 'restated'), []);
  assert.deepEqual(r.findings.filter((f) => f.kind === 'longer').map((f) => f.path).sort(), ['starting_texts/arch.md', 'starting_texts/lane.md']); // never-longer still holds
  write(root, { 'starting_texts/arch.md': `You are ARCH; ${RULE}.\n`, 'starting_texts/lane.md': 'You are a lane.\n' });
  assert.ok(compareWithBase(root, base).findings.some((f) => f.kind === 'restated' && f.path === 'starting_texts/arch.md'));
});

test('restated: a reflowed paragraph adds no run, so a restatement already at the base is not charged to the change', () => {
  const root = makeRepo({ 'process.json': JSON.stringify(GOV), 'design/01-a.md': DESIGN.replace('every slot is empty and the tranche is merged', RULE), 'process/index.md': INDEX });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  write(root, { 'design/01-a.md': DESIGN.replace('every slot is empty and the tranche is merged', RULE.replace(' before ', '\n  before ')) });
  assert.deepEqual(compareWithBase(root, base).findings.filter((f) => f.kind === 'restated'), []);
});

test('a home moved to another file (a split) is paired with its base self by group+key: a clean move charges no bytes and no restatement, but growth during the move is still caught', () => {
  const SHARED = 'the build plan drains before the tranche walks'; // an eight-word run in both §1 and §2
  const d = ['# Part 1', '', 'Length: 9 lines. Last section: "2. Two".', '', '## 1. One', `- ${SHARED} begin.`, '', '## 2. Two', `- ${SHARED} stop.`, ''].join('\n');
  const root = makeRepo({ 'process.json': JSON.stringify(GOV), 'design/01-a.md': d, 'process/dd.md': RECORD, 'process/index.md': INDEX });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  // move §2 verbatim into a new companion file 01b-a.md (it keeps its key 01§2); §1 stays in 01-a.md.
  const head01 = ['# Part 1', '', 'Length: 6 lines. Last section: "1. One".', '', '## 1. One', `- ${SHARED} begin.`, ''].join('\n');
  const head01b = ['# Part 1 (continued)', '', 'Length: 4 lines. Last section: "2. Two".', '', '## 2. Two', `- ${SHARED} stop.`, ''].join('\n');
  write(root, { 'design/01-a.md': head01, 'design/01b-a.md': head01b });
  const r = compareWithBase(root, base);
  assert.deepEqual(r.findings, []); // a pure move: no longer, and §2's shared run is not charged as restatement
  assert.ok(!r.info.some((x) => /2\. Two/.test(x.message))); // §2 is neither new nor gone — the move was recognised
  // but a move that also grows the home is still caught (the blind spot a per-file comparison left open)
  write(root, { 'design/01b-a.md': head01b.replace(`${SHARED} stop.`, `${SHARED} stop, and then nothing at all waits.`) });
  const r2 = compareWithBase(root, base);
  assert.deepEqual(r2.findings.map((f) => f.kind), ['longer']);
  assert.match(r2.findings[0].message, /"2\. Two" \(moved from design\/01-a\.md\) grew/);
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

// Two-level indexes: an area index (kind `area`) behind a top index, archived by status.
const AREAS = { governing: [...GOV.governing, { group: 'areas', kind: 'area', dir: 'process/areas/' }] };
const AREA = [
  '# The gate area', '', 'Items of the gate, one entry each.', '',
  '**Never longer (4 Dec)** — `a.md`: a home may not grow. **RESOLVED** — dd4.', '',
  '**Budgets (4 Dec)** — `b.md`: each role held to a budget; open.', '',
  '- **Splitting (4 Dec)** — `c.md`: an area over its limit splits;', '  **SUPERSEDED** by the two-level design.',
  '- **Archiving (4 Dec)** — `d.md`: by status; open.', '',
].join('\n');
const read = (root, p) => readFileSync(join(root, p), 'utf8');

test('splitByStatus: an entry marked **RESOLVED or **SUPERSEDED moves whole; the rest stays, with one pointer line', () => {
  const { text, moved } = splitByStatus('process/areas/gate.md', AREA);
  assert.deepEqual(moved.map((e) => e[0].slice(0, 22)), ['**Never longer (4 Dec)', '- **Splitting (4 Dec)*']);
  assert.equal(moved[1].length, 2); // the continuation line goes with its entry
  assert.equal(text, ['# The gate area', pointerLine('process/areas/gate.md'), '', 'Items of the gate, one entry each.', '',
    '**Budgets (4 Dec)** — `b.md`: each role held to a budget; open.', '', '- **Archiving (4 Dec)** — `d.md`: by status; open.', ''].join('\n'));
  assert.match(pointerLine('process/areas/gate.md'), /^Archived entries: `gate-archive\*\.md`/);
  // a lower-case or unbolded word is no mark, a heading is never moved, and a second run adds no second pointer
  assert.deepEqual(splitByStatus('a.md', '# A\n\n## Resolved **RESOLVED**\n\n- resolved, RESOLVED\n').moved, []);
  const again = splitByStatus('process/areas/gate.md', `${text}\n**New** — **RESOLVED**.\n`);
  assert.equal(again.text, text);
  assert.equal(again.moved.length, 1);
});

test('doc archive: moves the marked entries to the area\'s archive, rewrites the map, and passes the gate', () => {
  const root = makeRepo({ 'process.json': JSON.stringify(AREAS), 'design/01-a.md': DESIGN, 'process/dd.md': RECORD, 'process/index.md': INDEX, 'process/areas/gate.md': AREA });
  docMapCmd(ctxFor(root, fakeGitHub()).ctx);
  git(['add', '-A'], { cwd: root });
  git(['commit', '-qm', 'map'], { cwd: root });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  const t = ctxFor(root, fakeGitHub());
  assert.equal(docArchiveCmd(t.ctx), 0);
  assert.match(t.out.join('\n'), /process\/areas\/gate\.md: moved 2 entries to process\/areas\/gate-archive\.md/);
  const arch = read(root, 'process/areas/gate-archive.md');
  assert.match(arch, /^# Archive: `gate\.md`\n\nArchived entries of `gate\.md`/);
  assert.match(arch, /\*\*Never longer \(4 Dec\)\*\*[^]*\n\n- \*\*Splitting \(4 Dec\)\*\*[^]*SUPERSEDED\*\* by the two-level design\.\n$/);
  assert.doesNotMatch(read(root, 'process/areas/gate.md'), /RESOLVED|SUPERSEDED/);
  assert.deepEqual(findings(root), []); // the map is current
  // the moved entries are new homes in the archive, the pointer line counts for nothing: no home grew, nothing restated
  const r = compareWithBase(root, base);
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.info.map((x) => `${x.kind} ${x.path}`).sort(), [
    'gone process/areas/gate.md', 'gone process/areas/gate.md',
    'new process/areas/gate-archive.md', 'new process/areas/gate-archive.md', 'new process/areas/gate-archive.md',
  ]);
  // a second run, with nothing marked, moves nothing and writes nothing
  const t2 = ctxFor(root, fakeGitHub());
  assert.equal(docArchiveCmd(t2.ctx), 0);
  assert.match(t2.out.join('\n'), /nothing moved/);
});

test('doc archive: an archive that would pass the single-text maximum is left as it is and the next one opened', () => {
  const head = '# Archive: `gate.md`\n\nArchived entries of `gate.md`.\n\n';
  const line = '- an old entry, long since resolved. **RESOLVED**\n';
  const full = `${head}${line.repeat(Math.floor((SINGLE_TEXT_MAX - 10 - head.length) / line.length))}`; // within 60 bytes of the maximum
  assert.ok(Buffer.byteLength(full) <= SINGLE_TEXT_MAX && Buffer.byteLength(full) > SINGLE_TEXT_MAX - 60);
  const root = makeRepo({ 'process.json': JSON.stringify(AREAS), 'process/areas/gate.md': AREA, 'process/areas/gate-archive.md': full });
  assert.equal(docArchiveCmd(ctxFor(root, fakeGitHub()).ctx), 0);
  assert.equal(read(root, 'process/areas/gate-archive.md'), full);
  assert.match(read(root, archivePath('process/areas/gate.md', 2)), /^# Archive: `gate\.md`\n\nArchived entries[^]*Never longer[^]*Splitting/);
});

test('an area index is governed: an entry may not grow, nor restate another home; it is in no reading set', () => {
  const root = makeRepo({ 'process.json': JSON.stringify(AREAS), 'design/01-a.md': DESIGN, 'process/dd.md': RECORD, 'process/index.md': INDEX, 'process/areas/gate.md': AREA });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  write(root, { 'process/areas/gate.md': AREA.replace('by status; open.', `by status; open; ${RULE}.`) });
  assert.deepEqual(kinds(compareWithBase(root, base)), ['longer', 'restated']);
});
