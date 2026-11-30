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

// The single-text maximum, Claude Code, in bytes (design part 5, section 2). The maximums are held or shrunk by the map's
// enforcement, never raised to make room (governing-documents-design, section 4).
export const SINGLE_TEXT_MAX = 60000;
export const MAP_FILE = 'process/governing-map.json';

// The governing-document set of the process's own repository (design part 5; part 0, section 1). A product names its own
// set in its process config (`governing`), so the same tool later keeps a product's foundation; where it names none, this
// default applies, and a repository without these folders simply has an empty set (groupFiles returns none).
const DEFAULT_SET = [
  { group: 'design', kind: 'section', dir: 'design/' },
  { group: 'record', kind: 'subject', files: ['process/design-decisions.md', 'process/design-decisions-2.md', 'process/design-decisions-3.md'] },
  { group: 'build', kind: 'section', dir: 'build/' },
  { group: 'starting', kind: 'file', dir: 'starting_texts/' },
];

// The configured governing set (process.json `governing`) or the default.
export function governingSet(cfg) {
  return cfg && Array.isArray(cfg.governing) && cfg.governing.length ? cfg.governing : DEFAULT_SET;
}

// A group's .md files, sorted: an explicit `files` list (those that exist), or every .md in `dir`.
function groupFiles(root, g) {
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

// The homes one file offers, by kind: a decision-record subject (`### Subject: X`), a design or build section (`## N. …`,
// keyed by part and number so a part's companions are one space), or a starting text (one home, the role).
function homesOf(path, text, kind) {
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
      documents.push({
        path,
        group: g.group,
        kind: g.kind,
        bytes: Buffer.byteLength(text, 'utf8'),
        header: declaredHeader(text),
        lines: lineCount(text),
        last_section: lastSection(text),
        homes: homesOf(path, text, g.kind),
      });
    }
  }
  documents.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { note: 'The Process4 governing-document map, written by the tool (p4 doc map) from the documents, never by hand.', max_bytes: SINGLE_TEXT_MAX, documents };
}

// The map's one canonical text, for writing and for the staleness comparison.
export const mapJson = (map) => `${JSON.stringify(map, null, 2)}\n`;

// The structural findings: length-header drift, an over-size text, and a two-home subject (scoped by group, so a design
// section 1 and a build section 1 are not confused). Each finding is { kind, path, message }. It refuses nothing.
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
  if (!existsSync(path)) out.push({ kind: 'map-missing', path: MAP_FILE, message: `no map; run p4 doc map` });
  else if (readFileSync(path, 'utf8') !== mapJson(map)) out.push({ kind: 'map-stale', path: MAP_FILE, message: `out of step with the governing documents; run p4 doc map` });
  return out;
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
