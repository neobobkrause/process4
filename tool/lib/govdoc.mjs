// The governing-document map and its structural check (design part 5; the governing-document writer,
// process/research/governing-documents-design-30nov.md). The process's governing documents — the design, the decision
// record, the build texts and the starting texts — drift and bloat when a change is appended instead of folded at its one
// home. The map is a single, tool-kept index (subject -> its one home) raised from the indexes the documents already carry;
// `p4 doc map` writes it, `p4 doc check` reports where the documents and the map have drifted. This is stage A: read-only.
// It keeps the map current and flags length-header drift, an over-size text, a two-home subject and a stale map; it refuses
// nothing (the refusal is the approved gate, stage C). Nothing here reads product code or touches GitHub.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { loadConfig } from './config.mjs';
import { fail } from './util.mjs';

// The single-text maximum, Claude Code, in bytes (design part 5, section 2). The maximums are held or shrunk by the map's
// enforcement, never raised to make room (governing-documents-design, section 4).
export const SINGLE_TEXT_MAX = 60000;
export const MAP_FILE = 'process/governing-map.json';
// An area index's limit (two-level indexes, build text 7, section 4): one over it is split into two areas. Its archives are
// not held to it; they grow, read on demand, to the single-text maximum, and `doc archive` then opens the next.
export const AREA_INDEX_MAX = 12000;
// An area's archive files, beside it: `<area>-archive.md`, then `<area>-archive-2.md` and on.
export const ARCHIVE_RE = /-archive(-\d+)?\.md$/;

// The governing-document set of the process's own repository (design part 5; part 0, section 1). A product names its own
// set in its process config (`governing`), so the same tool later keeps a product's foundation; where it names none, this
// default applies, and a repository without these folders simply has an empty set (groupFiles returns none).
const DEFAULT_SET = [
  { group: 'design', kind: 'section', dir: 'design/' },
  { group: 'record', kind: 'subject', files: ['process/design-decisions.md', 'process/design-decisions-2.md', 'process/design-decisions-3.md', 'process/design-decisions-4.md'] },
  // The record one file per subject (the owner's S2, 4 Dec 2026): `process/decisions/<subject>.md`, each one `### Subject:`
  // home, behind process/decisions-index.md. The same group as the files above while they remain, so a subject in both is
  // a two-home subject.
  { group: 'record', kind: 'subject', dir: 'process/decisions/' },
  { group: 'build', kind: 'section', dir: 'build/' },
  { group: 'starting', kind: 'file', dir: 'starting_texts/' },
  // The indexes a role reads at start (the discipline gate, process/research/discipline-gate-04dec.md): each entry is a home,
  // so an entry may not grow and a new one is a new area. build/README.md is not here: it is already governed in `build`,
  // whose `## Build text N` sections are its homes, and one file in two groups would be counted twice.
  { group: 'indexes', kind: 'index', files: ['process/research/README.md', 'process/decisions-index.md', 'process/README.md'] },
  // The second level: the area indexes a top index points to, read on demand, and their archives (kind `area`).
  { group: 'areas', kind: 'area', dir: 'process/areas/' },
];

// The configured governing set (process.json `governing`) or the default.
export function governingSet(cfg) {
  return cfg && Array.isArray(cfg.governing) && cfg.governing.length ? cfg.governing : DEFAULT_SET;
}

// A file's kind within its group: in an `area` group, a file named as an archive is kind `archive`.
export const kindOf = (g, path) => (g.kind === 'area' && ARCHIVE_RE.test(path) ? 'archive' : g.kind);

// A group's .md files, sorted: an explicit `files` list (those that exist), or every .md in `dir`.
export function groupFiles(root, g) {
  if (Array.isArray(g.files)) return g.files.filter((f) => existsSync(join(root, f))).sort();
  if (g.dir) {
    const dir = g.dir.replace(/\/?$/, '/');
    if (!existsSync(join(root, dir))) return [];
    return readdirSync(join(root, dir)).filter((f) => f.endsWith('.md')).map((f) => dir + f).sort();
  }
  return [];
}

// wc -l: the count of newline characters (every governing text ends with one), so it matches the `Length: N lines` header.
const lineCount = (text) => (text.match(/\n/g) || []).length;

// The text of the last level-2 (`## `) heading, or null. A governing text's last section (design part 5, section 1).
function lastSection(text) {
  const hs = [...text.matchAll(/^## +(.+?)\s*$/gm)];
  return hs.length ? hs[hs.length - 1][1] : null;
}

// The declared `Length: N lines. Last section: "X".` header, or null where the file carries none (the decision record does).
// Read from the one header line; the last-section value runs to the final quote on the line, so a section title that itself
// holds quotes (`"7. "Without flaws", …"`) is read whole.
function declaredHeader(text) {
  const line = text.split('\n').find((l) => /Length:\s*\d+\s*lines?\./.test(l));
  if (!line) return null;
  return { lines: Number(/Length:\s*(\d+)\s*lines?\./.exec(line)[1]), last: /Last section:\s*"(.*)"\.?\s*$/.exec(line)?.[1] ?? null };
}

// A file's part/text key, for scoping one-home within a design part or a build text: the basename's leading digits
// (`04b-...` -> "04", `02c-...` -> "02"), so the lettered companions of one part share it.
const partKey = (path) => basename(path).match(/^(\d+)/)?.[1] ?? basename(path);

// A text's words for keys and runs: lowercased, every run of other than letters and digits one space.
export const wordsOf = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

// An index's homes (kind `index`): the preamble (the lines before the first entry), each `##` heading, each top-level `- `
// bullet (keyed by its first eight words) and each paragraph that opens with `**` at column 0 (keyed by the bold text). A
// `**` line that only continues a wrapped paragraph is not an entry, nor is anything inside a fenced block. Keys carry the
// path, so two indexes never share a home, and a key repeated within a file is numbered, so each home has one key.
function indexHomes(path, text) {
  const lines = text.split('\n');
  const homes = [];
  const seen = new Map();
  const add = (subject, line, norm) => {
    const k = norm || '(empty)';
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    homes.push({ subject, line, key: `${path}§${n > 1 ? `${k} (${n})` : k}` });
  };
  let fence = false;
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (fence) return;
    const opens = i === 0 || !lines[i - 1].trim() || /^#{1,6} /.test(lines[i - 1]);
    let m;
    if ((m = /^#{2,6} +(.+?)\s*$/.exec(l))) add(m[1], i + 1, wordsOf(m[1]).join(' '));
    else if (/^- \S/.test(l)) add(l.slice(2).trim().split(/\s+/).slice(0, 8).join(' '), i + 1, wordsOf(l.slice(2)).slice(0, 8).join(' '));
    else if (opens && (m = /^\*\*(.+?)\*\*/.exec(l))) add(m[1], i + 1, wordsOf(m[1]).join(' '));
  });
  if (!homes.length || homes[0].line > 1) homes.unshift({ subject: '(preamble)', line: 1, key: `${path}§(preamble)` });
  return homes;
}

// The homes one file offers, by kind: a decision-record subject (`### Subject: X`), a design or build section (`## N. …`,
// keyed by part and number so a part's companions are one space), a starting text (one home, the role), or an index's
// entries (indexHomes), as is an area index's and an archive's.
export function homesOf(path, text, kind) {
  if (kind === 'index' || kind === 'area' || kind === 'archive') return indexHomes(path, text);
  const lines = text.split('\n');
  const homes = [];
  if (kind === 'subject') {
    lines.forEach((l, i) => { const m = /^### Subject:\s*(.+?)\s*$/.exec(l); if (m) homes.push({ subject: m[1], line: i + 1, key: m[1] }); });
  } else if (kind === 'section') {
    const part = partKey(path);
    lines.forEach((l, i) => {
      const m = /^## +(.+?)\s*$/.exec(l);
      if (!m) return;
      const num = /^(\d+)\./.exec(m[1])?.[1];
      homes.push({ subject: m[1], line: i + 1, key: `${part}§${num ?? m[1]}` });
    });
  } else if (kind === 'file') {
    homes.push({ subject: basename(path).replace(/\.md$/, ''), line: 1, key: basename(path) });
  }
  return homes;
}

// The governing map: one entry per document, with its bytes, its declared and actual length header, and its homes.
// Documents are sorted by path and homes by line, so the map is deterministic (the staleness check compares it byte for
// byte). It carries no date or tool version, so a regeneration that changed nothing is byte-identical.
export function buildMap(root, cfg = loadConfig(root)) {
  const documents = [];
  for (const g of governingSet(cfg)) {
    for (const path of groupFiles(root, g)) {
      const text = readFileSync(join(root, path), 'utf8');
      const kind = kindOf(g, path);
      documents.push({
        path,
        group: g.group,
        kind,
        bytes: Buffer.byteLength(text, 'utf8'),
        header: declaredHeader(text),
        lines: lineCount(text),
        last_section: lastSection(text),
        homes: homesOf(path, text, kind),
      });
    }
  }
  documents.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { note: 'The Process4 governing-document map, written by the tool (p4 doc map) from the documents, never by hand.', max_bytes: SINGLE_TEXT_MAX, documents };
}

// The map's one canonical text, for writing and for the staleness comparison.
export const mapJson = (map) => `${JSON.stringify(map, null, 2)}\n`;

// The structural findings: length-header drift, an over-size text, an area index over its limit, and a two-home subject
// (scoped by group, so a design section 1 and a build section 1 are not confused). Each finding is { kind, path, message }.
export function checkMap(map) {
  const findings = [];
  const seen = new Map(); // `${group}\u0000${homeKey}` -> the path that first held it
  for (const d of map.documents) {
    if (d.header) {
      if (d.header.lines !== d.lines) findings.push({ kind: 'length-header', path: d.path, message: `declares Length: ${d.header.lines} lines but has ${d.lines}` });
      if (d.header.last != null && d.last_section != null && d.header.last !== d.last_section) {
        findings.push({ kind: 'length-header', path: d.path, message: `declares Last section: "${d.header.last}" but the last section is "${d.last_section}"` });
      }
    }
    if (d.bytes > map.max_bytes) findings.push({ kind: 'size-over-max', path: d.path, message: `${d.bytes} bytes, over the ${map.max_bytes}-byte single-text maximum` });
    if (d.kind === 'area' && d.bytes > AREA_INDEX_MAX) {
      findings.push({ kind: 'area-over-max', path: d.path, message: `${d.bytes} bytes, over the ${AREA_INDEX_MAX}-byte area-index limit; split it into two areas (after p4 doc archive has moved out what is resolved or superseded)` });
    }
    for (const h of d.homes) {
      const k = `${d.group}\u0000${h.key}`;
      const prev = seen.get(k);
      if (prev && prev !== d.path) findings.push({ kind: 'duplicate-home', path: d.path, message: `${d.kind === 'section' ? `section ${h.key.replace('§', '§')} ("${h.subject}")` : `subject "${h.subject}"`} also appears in ${prev}` });
      else if (!prev) seen.set(k, d.path);
    }
  }
  return findings;
}

// All findings for a repository: the structural ones, plus the map's own state (missing or stale against the documents).
export function findings(root, cfg = loadConfig(root)) {
  const map = buildMap(root, cfg);
  const out = checkMap(map);
  const path = join(root, MAP_FILE);
  // A repository that governs nothing (a product naming no set) needs no map, so its absence is no finding there.
  if (!existsSync(path)) { if (map.documents.length) out.push({ kind: 'map-missing', path: MAP_FILE, message: `no map; run p4 doc map` }); }
  else if (readFileSync(path, 'utf8') !== mapJson(map)) out.push({ kind: 'map-stale', path: MAP_FILE, message: `out of step with the governing documents; run p4 doc map` });
  return out;
}

// The line range of a home's section: from its heading to the line before the next home in the same file, else the file's end.
function sectionRange(doc, home) {
  const next = doc.homes.filter((h) => h.line > home.line).sort((a, b) => a.line - b.line)[0];
  return { start: home.line, end: next ? next.line - 1 : doc.lines };
}

// Find a subject's home in the map: an exact subject match first, else case-insensitive substring matches, each with its
// document. Stage B's "find the home" (governing-documents-design-30nov.md, section 2). Returns { matches, how }.
export function findHome(map, subject) {
  const q = (subject || '').trim();
  const all = map.documents.flatMap((doc) => doc.homes.map((home) => ({ doc, home })));
  const exact = all.filter((x) => x.home.subject === q);
  if (exact.length) return { matches: exact, how: 'exact' };
  const ql = q.toLowerCase();
  return { matches: ql ? all.filter((x) => x.home.subject.toLowerCase().includes(ql)) : [], how: 'substring' };
}

// p4 doc home <subject>: find the subject's one home and serve it — its file, its line range, the section text, and the
// other sections of that file (the neighbourhood) — so the change is folded at its home, not appended. Reads the checkout
// alone. The fold itself stays the session's judgment; this only serves where it goes (stage B).
export function docHomeCmd(ctx, subject) {
  if (!subject) fail('name the subject: p4 doc home "<subject>"');
  const map = buildMap(ctx.root);
  const { matches, how } = findHome(map, subject);
  if (!matches.length) { ctx.log(`no home for "${subject}"; run p4 doc map, or check the subject against the map`); return 1; }
  if (matches.length > 1) {
    ctx.log(`"${subject}" matches ${matches.length} homes (${how}); name one exactly:`);
    for (const m of matches) ctx.log(`  ${m.doc.path}: ${m.home.subject}`);
    return 1;
  }
  const { doc, home } = matches[0];
  const { start, end } = sectionRange(doc, home);
  const lines = readFileSync(join(ctx.root, doc.path), 'utf8').split('\n');
  ctx.log(`home: ${doc.path} (${doc.group}), lines ${start}-${end}`);
  ctx.log(`neighbourhood (this file's sections): ${doc.homes.map((h) => h.subject).join(' | ')}`);
  ctx.log('---');
  ctx.log(lines.slice(start - 1, end).join('\n'));
  return 0;
}

// Rewrite a governing text's `Length: N lines. Last section: "X".` header line to match the text's own content: the line
// count (the `wc -l` the header declares) and the last level-2 heading. Edits within the one header line, so the line count
// it writes is the text's current one (no line is added or removed), which makes it idempotent. A text with no such header
// (the decision record) is returned unchanged; a last-section value is rewritten only where the line carries one and the
// text has a level-2 heading. The greedy middle of the last-section pattern runs to the final quote, so a title that holds
// quotes is rewritten whole (matching declaredHeader).
export function fixHeader(text) {
  const lines = text.split('\n');
  const idx = lines.findIndex((l) => /Length:\s*\d+\s*lines?\./.test(l));
  if (idx === -1) return text;
  const last = lastSection(text);
  let line = lines[idx].replace(/Length:\s*\d+\s*lines?/, `Length: ${lineCount(text)} lines`);
  if (last != null && /Last section:\s*".*"/.test(line)) {
    line = line.replace(/(Last section:\s*")(.*)("\.?)\s*$/, (_m, a, _mid, b) => `${a}${last}${b}`);
  }
  if (line === lines[idx]) return text;
  lines[idx] = line;
  return lines.join('\n');
}

// p4 doc update: the finalise step after a fold (stage B). It rewrites each governing document's length header to match its
// content and regenerates the map, so `doc check` passes — "the tool updates the map and the length headers as a side effect"
// (governing-documents-design-30nov.md, section 2). The fold itself stays the session's judgment; this fixes only the
// mechanical, one-right-answer parts. What it cannot fix — a text grown over its maximum, or a subject folded into two homes
// — it reports for the session to resolve (fold or split); it refuses nothing and adds no gate. Reads and writes the
// checkout alone. The session then commits the changed documents and the map by the ordinary flow (branch, push, open, merge).
export function docUpdateCmd(ctx) {
  const cfg = loadConfig(ctx.root);
  const changed = [];
  for (const g of governingSet(cfg)) {
    for (const path of groupFiles(ctx.root, g)) {
      const full = join(ctx.root, path);
      const text = readFileSync(full, 'utf8');
      const fixed = fixHeader(text);
      if (fixed !== text) { writeFileSync(full, fixed); changed.push(path); }
    }
  }
  const map = buildMap(ctx.root, cfg);
  const mpath = join(ctx.root, MAP_FILE);
  mkdirSync(dirname(mpath), { recursive: true });
  const body = mapJson(map);
  const mapChanged = !existsSync(mpath) || readFileSync(mpath, 'utf8') !== body;
  if (mapChanged) writeFileSync(mpath, body);
  ctx.log(changed.length ? `updated the length header of: ${changed.join(', ')}` : 'every length header already matched');
  ctx.log(mapChanged ? `rewrote ${MAP_FILE}` : `${MAP_FILE} already current`);
  const remaining = findings(ctx.root, cfg);
  if (!remaining.length) { ctx.log('the governing documents are structurally consistent, and the map is current'); return 0; }
  ctx.log(`${remaining.length} finding${remaining.length === 1 ? '' : 's'} the finalise cannot fix (fold or split to resolve):`);
  for (const x of remaining) ctx.log(`  ${x.kind}: ${x.path}: ${x.message}`);
  return 0;
}

// p4 doc map: rewrite the map from the governing documents.
export function docMapCmd(ctx) {
  const map = buildMap(ctx.root);
  const path = join(ctx.root, MAP_FILE);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, mapJson(map));
  ctx.log(`wrote ${MAP_FILE}: ${map.documents.length} governing documents, ${map.documents.reduce((n, d) => n + d.homes.length, 0)} homes`);
  return 0;
}

// p4 doc check: print the structural findings. Stage A flags and refuses nothing (exit 0); --strict exits 1 on any finding,
// for PROCESS's own use and for the gate (stage C) to build on.
export function docCheckCmd(ctx, a) {
  const fs = findings(ctx.root);
  if (!fs.length) { ctx.log('the governing documents are structurally consistent, and the map is current'); return 0; }
  for (const x of fs) ctx.log(`${x.kind}: ${x.path}: ${x.message}`);
  ctx.log(`${fs.length} finding${fs.length === 1 ? '' : 's'}`);
  return a.strict ? 1 : 0;
}
