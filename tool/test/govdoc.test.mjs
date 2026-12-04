// The governing-document map and its structural check (tool/lib/govdoc.mjs; governing-documents-design-30nov.md, stage A).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { buildMap, checkMap, findings, mapJson, governingSet, findHome, docMapCmd, docCheckCmd, docHomeCmd, docUpdateCmd, fixHeader, MAP_FILE, SINGLE_TEXT_MAX, AREA_INDEX_MAX } from '../lib/govdoc.mjs';

function dir(files) {
  const root = mkdtempSync(join(tmpdir(), 'p4-doc-'));
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), text);
  }
  return root;
}
const ctxFor = (root) => { const out = []; return { out, ctx: { root, log: (x) => out.push(String(x)) } }; };
const kinds = (fs) => fs.map((f) => f.kind).sort();

// A design file whose header matches its body: six newlines, last section "2. Two".
const CLEAN_DESIGN = '# A\n\nLength: 6 lines. Last section: "2. Two".\n\n## 1. One\n## 2. Two\n';
const cfg1 = { governing: [{ group: 'design', kind: 'section', dir: 'design/' }] };

test('governingSet: the config set, else the default', () => {
  assert.equal(governingSet({ governing: [{ group: 'x', kind: 'file', dir: 'x/' }] })[0].group, 'x');
  assert.equal(governingSet(null)[0].group, 'design'); // the Process4 default
  assert.equal(governingSet({})[0].group, 'design');
});

test('buildMap: scans homes and measures each document, sorted and deterministic', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': CLEAN_DESIGN });
  const map = buildMap(root);
  assert.equal(map.max_bytes, SINGLE_TEXT_MAX);
  assert.equal(map.documents.length, 1);
  const d = map.documents[0];
  assert.equal(d.path, 'design/01-a.md');
  assert.equal(d.lines, 6);
  assert.equal(d.last_section, '2. Two');
  assert.deepEqual(d.homes.map((h) => h.subject), ['1. One', '2. Two']);
  // deterministic: a regeneration is byte-identical
  assert.equal(mapJson(buildMap(root)), mapJson(map));
});

test('checkMap: a clean set has no findings', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': CLEAN_DESIGN });
  assert.deepEqual(checkMap(buildMap(root)), []);
});

test('checkMap: length-header drift in the line count and the last section', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': '# A\n\nLength: 99 lines. Last section: "9. Nine".\n\n## 1. One\n## 2. Two\n' });
  const fs = checkMap(buildMap(root));
  assert.deepEqual(kinds(fs), ['length-header', 'length-header']);
  assert.match(fs.find((f) => /99 lines/.test(f.message)).message, /but has 6/);
  assert.match(fs.find((f) => /9\. Nine/.test(f.message)).message, /last section is "2\. Two"/);
});

test('checkMap: a file with no header is not checked for length', () => {
  const root = dir({ 'process.json': JSON.stringify({ governing: [{ group: 'record', kind: 'subject', files: ['r.md'] }] }), 'r.md': '# R\n\n## Entries\n\n### Subject: One\nbody\n' });
  assert.deepEqual(checkMap(buildMap(root)), []);
});

test('checkMap no longer flags an over-size single text (p4 sizes single-text-over-max covers it)', () => {
  const big = `# A\n\nLength: 3 lines. Last section: "1. One".\n\n## 1. One\n${'x'.repeat(SINGLE_TEXT_MAX + 10)}\n`;
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': big });
  const fs = checkMap(buildMap(root));
  assert.ok(!fs.some((f) => f.kind === 'size-over-max'));
});

test('checkMap: a decision-record subject with two homes', () => {
  const rc = { governing: [{ group: 'record', kind: 'subject', files: ['a.md', 'b.md'] }] };
  const root = dir({ 'process.json': JSON.stringify(rc), 'a.md': '### Subject: Shared\nx\n', 'b.md': '### Subject: Shared\ny\n' });
  const fs = checkMap(buildMap(root));
  assert.deepEqual(kinds(fs), ['duplicate-home']);
  assert.match(fs[0].message, /subject "Shared" also appears in a\.md/);
});

test('checkMap: a section number in two files of one part is a two-home, but across parts or groups is not', () => {
  const root = dir({
    'process.json': JSON.stringify({ governing: [{ group: 'design', kind: 'section', dir: 'design/' }, { group: 'build', kind: 'section', dir: 'build/' }] }),
    'design/04-a.md': '## 5. Five\n', 'design/04b-b.md': '## 5. Five again\n', // same part 04 -> duplicate
    'design/01-c.md': '## 5. Fine\n', // part 01, same group: no clash with part 04
    'build/04-d.md': '## 5. Build five\n', // build group part 04: no clash with design part 04
  });
  const fs = checkMap(buildMap(root));
  assert.deepEqual(kinds(fs), ['duplicate-home']);
  assert.match(fs[0].message, /section 04§5/);
});

test('findings + docMapCmd: map-missing, then current, then stale after an edit', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': CLEAN_DESIGN });
  assert.ok(findings(root).some((f) => f.kind === 'map-missing'));
  const { ctx, out } = ctxFor(root);
  assert.equal(docMapCmd(ctx), 0);
  assert.ok(existsSync(join(root, MAP_FILE)));
  assert.match(out[0], /1 governing documents, 2 homes/);
  assert.deepEqual(findings(root), []); // current
  // edit the document -> the committed map is now stale
  writeFileSync(join(root, 'design/01-a.md'), '# A\n\nLength: 7 lines. Last section: "3. Three".\n\n## 1. One\n## 2. Two\n## 3. Three\n');
  assert.ok(findings(root).some((f) => f.kind === 'map-stale'));
});

test('docCheckCmd: flags with exit 0, --strict exits 1, clean says so', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': '# A\n\nLength: 1 lines. Last section: "x".\n\n## 1. One\n' });
  let { ctx, out } = ctxFor(root);
  assert.equal(docCheckCmd(ctx, {}), 0); // flag-only
  assert.ok(out.some((l) => /length-header/.test(l)));
  ({ ctx, out } = ctxFor(root));
  assert.equal(docCheckCmd(ctx, { strict: true }), 1);
  // a clean, mapped set
  const clean = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': CLEAN_DESIGN });
  docMapCmd(ctxFor(clean).ctx);
  ({ ctx, out } = ctxFor(clean));
  assert.equal(docCheckCmd(ctx, { strict: true }), 0);
  assert.match(out[0], /structurally consistent/);
});

test('length-header: a last-section title that itself holds quotes is read whole', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': '# A\n\nLength: 6 lines. Last section: "7. "Deep" quote".\n\n## 1. One\n## 7. "Deep" quote\n' });
  assert.deepEqual(checkMap(buildMap(root)), []);
});

const HOME_DESIGN = '# A\n\nLength: 8 lines. Last section: "3. Three".\n\n## 1. One\nbody one\n## 2. Two\nbody two\n## 3. Three\nbody three\n';

test('findHome: exact match preferred, else substring, else none', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': HOME_DESIGN });
  const map = buildMap(root);
  assert.equal(findHome(map, '2. Two').how, 'exact');
  assert.equal(findHome(map, '2. Two').matches.length, 1);
  assert.equal(findHome(map, 'two').how, 'substring'); // case-insensitive substring
  assert.equal(findHome(map, 'two').matches[0].home.subject, '2. Two');
  assert.equal(findHome(map, 'nothing here').matches.length, 0);
});

test('doc home: a unique home prints its file, range, section text and neighbourhood', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': HOME_DESIGN });
  const { ctx, out } = ctxFor(root);
  assert.equal(docHomeCmd(ctx, '2. Two'), 0);
  const text = out.join('\n');
  assert.match(text, /home: design\/01-a\.md \(design\), lines 7-8/);
  assert.match(text, /neighbourhood \(this file's sections\): 1\. One \| 2\. Two \| 3\. Three/);
  assert.match(text, /## 2\. Two\nbody two/);
  assert.doesNotMatch(text, /body three/); // only its own section
});

test('doc home: no match and ambiguous match both exit 1', () => {
  const root = dir({ 'process.json': JSON.stringify({ governing: [{ group: 'design', kind: 'section', dir: 'design/' }, { group: 'build', kind: 'section', dir: 'build/' }] }), 'design/01-a.md': '## 1. Shared heading\nx\n', 'build/01-b.md': '## 1. Shared heading\ny\n' });
  let { ctx, out } = ctxFor(root);
  assert.equal(docHomeCmd(ctx, 'no such subject'), 1);
  assert.match(out.join('\n'), /no home for/);
  ({ ctx, out } = ctxFor(root));
  assert.equal(docHomeCmd(ctx, '1. Shared heading'), 1); // two homes, one per group
  assert.match(out.join('\n'), /matches 2 homes/);
});

test('fixHeader: rewrites the line count and the last section, idempotent, header-less text untouched', () => {
  // drifted header -> fixed to match (6 newlines, last section "2. Two")
  const drifted = '# A\n\nLength: 99 lines. Last section: "9. Nine".\n\n## 1. One\n## 2. Two\n';
  const fixed = fixHeader(drifted);
  assert.match(fixed, /Length: 6 lines\. Last section: "2\. Two"\./);
  assert.equal(fixHeader(fixed), fixed); // idempotent
  assert.equal(fixHeader(CLEAN_DESIGN), CLEAN_DESIGN); // already correct -> unchanged
  // a text with no header (the decision record) is returned unchanged
  assert.equal(fixHeader('# R\n\n### Subject: One\nbody\n'), '# R\n\n### Subject: One\nbody\n');
  // a last-section title that holds quotes is rewritten whole
  const q = '# A\n\nLength: 1 lines. Last section: "old".\n\n## 7. "Deep" quote\n';
  assert.match(fixHeader(q), /Last section: "7\. "Deep" quote"\./);
});

test('doc update: fixes headers, regenerates the map, then doc check passes; idempotent', () => {
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': '# A\n\nLength: 99 lines. Last section: "9. Nine".\n\n## 1. One\n## 2. Two\n' });
  const { ctx, out } = ctxFor(root);
  assert.equal(docUpdateCmd(ctx), 0);
  assert.match(out.join('\n'), /updated the length header of: design\/01-a\.md/);
  assert.match(out.join('\n'), new RegExp(`rewrote ${MAP_FILE.replace('/', '\\/')}`));
  assert.match(out.join('\n'), /structurally consistent/);
  // the file now carries the right header, and the whole set checks clean
  assert.match(readFileSync(join(root, 'design/01-a.md'), 'utf8'), /Length: 6 lines\. Last section: "2\. Two"\./);
  assert.equal(docCheckCmd(ctxFor(root).ctx, { strict: true }), 0);
  // second run changes nothing
  const { ctx: c2, out: o2 } = ctxFor(root);
  assert.equal(docUpdateCmd(c2), 0);
  assert.match(o2.join('\n'), /every length header already matched/);
  assert.match(o2.join('\n'), new RegExp(`${MAP_FILE.replace('/', '\\/')} already current`));
});

test('doc update: fixes headers and no longer reports an over-size single text (p4 sizes covers it)', () => {
  const big = `# A\n\nLength: 99 lines. Last section: "x".\n\n## 1. One\n${'x'.repeat(SINGLE_TEXT_MAX + 10)}\n`;
  const root = dir({ 'process.json': JSON.stringify(cfg1), 'design/01-a.md': big });
  const { ctx, out } = ctxFor(root);
  assert.equal(docUpdateCmd(ctx), 0);
  const text = out.join('\n');
  assert.doesNotMatch(text, /size-over-max/);
  // the header was still fixed (the line count now matches)
  assert.doesNotMatch(text, /length-header/);
});

test('the file kind: one home per starting text, no length requirement', () => {
  const root = dir({ 'process.json': JSON.stringify({ governing: [{ group: 'starting', kind: 'file', dir: 's/' }] }), 's/arch.md': 'anything\n', 's/root.md': 'anything\n' });
  const map = buildMap(root);
  assert.deepEqual(map.documents.map((d) => d.homes[0].subject).sort(), ['arch', 'root']);
  assert.deepEqual(checkMap(map), []);
});

// A heading inside a fenced block is an example, no home: a section's or a subject's lines run on past it.
test('a fenced heading is no home, in a section or a subject file', () => {
  const sec = ['## 8. Records', '', 'The form:', '', '```', '## Slots', '### Subject: Slots', '```', '', '## 9. Next', ''].join('\n');
  const sub = ['### Subject: Money', '', '```', '### Subject: Example', '```', ''].join('\n');
  const root = dir({ 'process.json': JSON.stringify({ governing: [
    { group: 'build', kind: 'section', files: ['build/02-forms.md'] },
    { group: 'record', kind: 'subject', files: ['process/decisions/money.md'] },
  ] }), 'build/02-forms.md': sec, 'process/decisions/money.md': sub });
  const map = buildMap(root);
  const homes = Object.fromEntries(map.documents.map((d) => [d.path, d.homes.map((h) => [h.line, h.subject])]));
  assert.deepEqual(homes['build/02-forms.md'], [[1, '8. Records'], [10, '9. Next']]);
  assert.deepEqual(homes['process/decisions/money.md'], [[1, 'Money']]);
});

// The index kind (the discipline gate): each entry of an index a role reads at start is a home.
const INDEX = [
  '# The index', '', 'Read it in full.', '',
  '## Live threads', '',
  '**A thread (4 Dec)** — `a.md`: first line,',
  '**not an entry** because it continues the paragraph.', '',
  '**Another thread** — `b.md`.', '',
  '```', '**inside a fence** is no entry', '- nor is this', '```', '',
  '- **3 Dec** — one two three four five six seven eight nine',
  '- **3 Dec** — one two three four five six seven eight ten',
  '- a plain bullet', '',
].join('\n');

test('the index kind: preamble, headings, top-level bullets and bold-led paragraphs, keyed by path', () => {
  const root = dir({ 'process.json': JSON.stringify({ governing: [{ group: 'indexes', kind: 'index', files: ['p/README.md'] }] }), 'p/README.md': INDEX });
  const [d] = buildMap(root).documents;
  assert.deepEqual(d.homes.map((h) => [h.line, h.key]), [
    [1, 'p/README.md§(preamble)'],
    [5, 'p/README.md§live threads'],
    [7, 'p/README.md§a thread 4 dec'],
    [10, 'p/README.md§another thread'],
    [17, 'p/README.md§3 dec one two three four five six'],
    [18, 'p/README.md§3 dec one two three four five six (2)'], // the same first eight words: numbered, one key each
    [19, 'p/README.md§a plain bullet'],
  ]);
  assert.equal(d.homes[2].subject, 'A thread (4 Dec)');
  assert.deepEqual(checkMap(buildMap(root)), []); // no length header is asked of an index
});

// A wrapped line that begins with `#` (a session number, `#54's …`) is not a heading, so a `**` line after it continues
// the paragraph and opens no entry; else `doc archive` would split one entry in two.
test('the index kind: a wrapped line beginning with # is no heading', () => {
  const text = '# T\n\n**An entry** — x, by\n#54\'s word.\n**bold** inside it **RESOLVED.**\n\n## 2. A heading\n**Opens** an entry.\n';
  const root = dir({ 'process.json': JSON.stringify({ governing: [{ group: 'indexes', kind: 'index', files: ['p/README.md'] }] }), 'p/README.md': text });
  assert.deepEqual(buildMap(root).documents[0].homes.map((h) => h.line), [1, 3, 7, 8]);
});

test('the default set governs the indexes; a repository that governs nothing needs no map', () => {
  const g = governingSet(null).find((x) => x.group === 'indexes');
  assert.equal(g.kind, 'index');
  assert.deepEqual(g.files, ['process/research/README.md', 'process/decisions-index.md', 'process/README.md']);
  assert.deepEqual(findings(dir({ 'README.md': 'x\n' })), []);
});

// The second level (two-level indexes): an area group's files are area indexes, its `-archive` files archives; both have
// an index's homes. An area index over its limit is split; an archive is held only to the single-text maximum.
test('the area kind: area indexes and their archives, an index\'s homes, and the split rule', () => {
  const areas = { governing: [{ group: 'areas', kind: 'area', dir: 'p/areas/' }] };
  const big = `# Gate\n\n${'- an entry of the area, long enough to count.\n'.repeat(Math.ceil(AREA_INDEX_MAX / 44))}`;
  const root = dir({ 'process.json': JSON.stringify(areas), 'p/areas/gate.md': '# Gate\n\n- one\n', 'p/areas/gate-archive.md': `# Archive\n\n${'- old **RESOLVED**\n'.repeat(Math.ceil(AREA_INDEX_MAX / 18))}`, 'p/areas/gate-archive-2.md': '# A2\n' });
  const map = buildMap(root);
  assert.deepEqual(map.documents.map((d) => [d.path, d.kind]), [['p/areas/gate-archive-2.md', 'archive'], ['p/areas/gate-archive.md', 'archive'], ['p/areas/gate.md', 'area']]);
  assert.deepEqual(map.documents[2].homes.map((h) => h.key), ['p/areas/gate.md§(preamble)', 'p/areas/gate.md§one']);
  assert.deepEqual(checkMap(map), []); // an archive past the area limit is no finding
  writeFileSync(join(root, 'p/areas/gate.md'), big);
  const fs = checkMap(buildMap(root));
  assert.deepEqual(fs.map((f) => f.kind), ['area-over-max']);
  assert.match(fs[0].message, /over the 12000-byte area-index limit; split it into two areas/);
  assert.equal(governingSet(null).find((g) => g.group === 'areas').dir, 'process/areas/');
});

// S2: the record one file per subject, in process/decisions/; a subject held in two of its files is a two-home subject.
test('the default set governs process/decisions/ as the record, one subject per file', () => {
  const rec = governingSet(null).filter((g) => g.group === 'record');
  assert.deepEqual(rec.map((g) => [g.kind, g.dir]), [['subject', 'process/decisions/']]);
  const root = dir({ 'process/decisions/shared.md': '### Subject: Shared\nx\n', 'process/decisions/shared-2.md': '### Subject: Shared\ny\n', 'process/decisions/other.md': '### Subject: Other\nz\n' });
  const map = buildMap(root);
  assert.deepEqual(map.documents.map((d) => [d.path, d.group, d.kind]), [['process/decisions/other.md', 'record', 'subject'], ['process/decisions/shared-2.md', 'record', 'subject'], ['process/decisions/shared.md', 'record', 'subject']]);
  const fs = checkMap(map);
  assert.deepEqual(kinds(fs), ['duplicate-home']);
  assert.match(fs[0].message, /subject "Shared" also appears in process\/decisions\/shared-2\.md/);
});
