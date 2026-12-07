// The discipline gate's comparison (process/research/discipline-gate-04dec.md, refusals 1 to 3): `p4 doc check --base <sha>`
// compares the working tree with the base commit, home by home, over the governed set. A rule stated in a governing text
// was not enough to keep the texts from growing (read-budget-04dec.md: governing changes removed 9% of what they added), so
// the tool measures it: a home present at the base may not be longer at the head (fold, never append); a home absent at
// the base is a new area and allowed (reported, with its bytes, which the budgets count); and text a change adds may not
// repeat an eight-word run found in another home (one home per rule). Reads the checkout and the base through git alone.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { loadConfig, readAt } from './config.mjs';
import {
  ARCHIVE_RE, MAP_FILE, SINGLE_TEXT_MAX, buildMap, findings as structural, governingSet, groupFiles, homesOf, kindOf, mapJson, wordsOf,
} from './govdoc.mjs';
import { fail, git } from './util.mjs';

// The run length the growth study measured restatement by (arch-reading-04dec/b-growth.md).
export const RUN_WORDS = 8;

// The tool writes these lines (a length header; an archive's pointer and description), so neither a home's length nor its
// restatements count them.
const HEADER = /^(Length:\s*\d+\s*lines?\.|Archived entries\b)/;
// Boilerplate every text carries by form, which would otherwise read as a restatement of every other text.
const BOILERPLATE = /^(Length:\s*\d+\s*lines?\.|Archived entries\b|\*\*Status:|Marks:)/;
// The starting texts (the owner's "Decision: B1", 4 Dec 2026): each role reads only its own, so a line two of them share
// is no restatement; never-longer and the budgets still hold them, and each is still judged against every other home.
const STARTING = /^starting_texts\//;
// A line that opens a new run space: a heading, a list item, a table row. A run never spans two of them.
const OPENS = /^\s*(#{1,6} |[-*+] |\d+[.)] |\|)/;

// A file's homes with their lines. Each kind's homes (homesOf), plus, where the first home is not on line 1, a preamble
// home, so the lines above the first section (a title, a status line) are measured too. Keys repeated in one file are
// numbered so each home is compared with its own base.
export function segments(path, text, kind) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const homes = homesOf(path, text, kind).slice().sort((a, b) => a.line - b.line);
  if (!homes.length || homes[0].line > 1) homes.unshift({ subject: '(preamble)', line: 1, key: '(preamble)' });
  const seen = new Map();
  return homes.map((h, i) => {
    const n = (seen.get(h.key) || 0) + 1;
    seen.set(h.key, n);
    const end = i + 1 < homes.length ? homes[i + 1].line - 1 : lines.length;
    return { key: n > 1 ? `${h.key} (${n})` : h.key, subject: h.subject, line: h.line, lines: lines.slice(h.line - 1, end) };
  });
}

// A home's bytes, less its length-header line and the blank lines that close it: the blank line before a new home belongs
// to neither, so adding a home after another does not lengthen it.
export function segBytes(seg) {
  let end = seg.lines.length;
  while (end > 0 && !seg.lines[end - 1].trim()) end--;
  return seg.lines.slice(0, end).reduce((n, l) => (HEADER.test(l) ? n : n + Buffer.byteLength(l, 'utf8') + 1), 0);
}

// A home's eight-word runs, normalised (wordsOf). Fenced blocks and boilerplate lines are left out, and a run never spans a
// blank line, a heading, a list item or a table row, so it stays inside one statement.
export function runsOf(lines, n = RUN_WORDS) {
  const runs = new Set();
  let words = [];
  const flush = () => { for (let i = 0; i + n <= words.length; i++) runs.add(words.slice(i, i + n).join(' ')); words = []; };
  let fence = false;
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) { flush(); fence = !fence; continue; }
    if (fence || !l.trim() || BOILERPLATE.test(l)) { flush(); continue; }
    if (OPENS.test(l)) flush();
    words.push(...wordsOf(l));
  }
  flush();
  return runs;
}

// The governed documents at the head, with their kind. The set is the base's (its process config, else the default): a
// change cannot take a file out of the gate that judges it.
function governed(root, base) {
  const cfg = loadConfig(root, base) ?? loadConfig(root);
  const docs = [];
  const taken = new Set();
  for (const g of governingSet(cfg)) {
    for (const path of groupFiles(root, g)) if (!taken.has(path)) { taken.add(path); docs.push({ path, group: g.group, kind: kindOf(g, path) }); }
  }
  return docs;
}

// The comparison. Returns { base, findings, info }: findings are `longer` and `restated` (each { kind, path, message }), info
// the new and gone homes. The decision record (kind `subject`) is exempt on both sides: its entries keep the owner's dated
// words, which are only ever added, and quote the design by nature; they are read on demand, so they are not budgeted.
export function compareWithBase(root, base) {
  if (typeof base !== 'string' || !base) fail('say --base <commit>');
  const r = git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`], { cwd: root, allowFail: true });
  if (r.code !== 0) fail(`cannot read the base ${base}: no such commit here (fetch it first)`);
  const sha = r.stdout.trim();
  const docs = governed(root, sha).filter((d) => d.kind !== 'subject');
  const head = docs.map((d) => ({ ...d, segs: segments(d.path, readFileSync(join(root, d.path), 'utf8'), d.kind) }));
  // Where each run lives at the head: run -> the homes that hold it.
  const where = new Map();
  for (const d of head) {
    for (const s of d.segs) {
      s.runs = runsOf(s.lines);
      for (const run of s.runs) { const at = where.get(run) || []; at.push({ path: d.path, key: s.key, subject: s.subject }); where.set(run, at); }
    }
  }
  // The base's homes, per document, each with its runs. A home keeps its part-and-section key when a text is split across
  // files, so pairing also by group+key (below) lets a home that moved to another file be matched with its base self: a pure
  // move then charges no new bytes and no restatement — a restatement already at the base is not charged to the change — and
  // growth during the move is still measured.
  const baseDoc = [];
  for (const d of docs) {
    const old = readAt(root, d.path, sha);
    const segs = new Map((old === null ? [] : segments(d.path, old, d.kind)).map((s) => [s.key, { ...s, runs: runsOf(s.lines), group: d.group, path: d.path }]));
    baseDoc.push({ ...d, segs });
  }
  const basePath = new Map(baseDoc.map((d) => [d.path, d.segs]));
  // Pair each head home with its base self, and claim the base home so it pairs only once: same file and key first, then a
  // same-file rename (a key that changed but keeps at least half of a gone home's runs, so a rename cannot pass growth off
  // as a new area), then the same group+key in another file (a move).
  const pairOf = new Map();
  const claimed = new Set();
  for (const d of head) {
    const baseSegs = basePath.get(d.path) || new Map();
    for (const s of d.segs) { const b = baseSegs.get(s.key); if (b && !claimed.has(b)) { pairOf.set(s, b); claimed.add(b); } }
    for (const s of d.segs) {
      if (pairOf.get(s)) continue;
      let best = null;
      let score = 0;
      for (const b of baseSegs.values()) {
        if (claimed.has(b) || !b.runs.size) continue;
        let n = 0;
        for (const run of b.runs) if (s.runs.has(run)) n++;
        if (n / b.runs.size >= 0.5 && n / b.runs.size > score) { best = b; score = n / b.runs.size; }
      }
      if (best) { pairOf.set(s, best); claimed.add(best); }
    }
  }
  const baseByKey = new Map(); // `${group}\0${key}` -> base homes with that key (never a preamble, which is file-scoped)
  for (const d of baseDoc) for (const b of d.segs.values()) {
    if (b.key === '(preamble)') continue;
    const k = `${b.group}\u0000${b.key}`;
    if (!baseByKey.has(k)) baseByKey.set(k, []);
    baseByKey.get(k).push(b);
  }
  for (const d of head) for (const s of d.segs) {
    if (pairOf.get(s) || s.key === '(preamble)') continue;
    const b = (baseByKey.get(`${d.group}\u0000${s.key}`) || []).find((x) => !claimed.has(x) && x.path !== d.path);
    if (b) { pairOf.set(s, b); claimed.add(b); }
  }
  const findings = [];
  const info = [];
  for (const d of head) {
    for (const s of d.segs) {
      const b = pairOf.get(s);
      const bytes = segBytes(s);
      if (!b) { info.push({ kind: 'new', path: d.path, message: `new home "${s.subject}", ${bytes} bytes (a new area; its bytes count against the budgets)` }); continue; }
      const was = b.key !== s.key ? ` (was "${b.subject}")` : b.path !== d.path ? ` (moved from ${b.path})` : '';
      if (bytes > segBytes(b)) {
        findings.push({ kind: 'longer', path: d.path, message: `"${s.subject}"${was} grew from ${segBytes(b)} to ${bytes} bytes (+${bytes - segBytes(b)}); fold the change so the home is no longer than before` });
      }
      // Text the change added to this home: its runs that the home did not hold at the base. A reflowed line, and a pure
      // move, add none.
      const had = b.runs;
      const other = new Map(); // `${path}\0${key}` -> { at, runs }
      for (const run of s.runs) {
        if (had.has(run)) continue;
        for (const at of where.get(run) || []) {
          if (at.path === d.path && at.key === s.key) continue;
          if (STARTING.test(at.path) && STARTING.test(d.path)) continue; // each role reads one starting text: no role reads it twice
          const k = `${at.path}\u0000${at.key}`;
          if (!other.has(k)) other.set(k, { at, runs: [] });
          other.get(k).runs.push(run);
        }
      }
      for (const { at, runs } of other.values()) {
        findings.push({ kind: 'restated', path: d.path, message: `"${s.subject}" adds ${runs.length} ${RUN_WORDS}-word run${runs.length === 1 ? '' : 's'} already in ${at.path} "${at.subject}" (e.g. "${runs[0]}"); say it once, at that home` });
      }
    }
  }
  // A base home no head home paired with is gone.
  for (const d of baseDoc) for (const b of d.segs.values()) if (!claimed.has(b)) info.push({ kind: 'gone', path: d.path, message: `home "${b.subject}" is gone (${segBytes(b)} bytes)` });
  return { base: sha, findings, info };
}

// p4 doc check [--strict] --base <commit>: the structural findings (doc check), then the comparison with the base. The new
// and gone homes are printed as information; a longer home and a restatement are findings, and --strict exits 1 on any.
export function docGateCmd(ctx, a) {
  const fs = structural(ctx.root);
  const { base, findings, info } = compareWithBase(ctx.root, a.base);
  for (const x of info) ctx.log(`${x.kind}: ${x.path}: ${x.message}`);
  const all = [...fs, ...findings];
  for (const x of all) ctx.log(`${x.kind}: ${x.path}: ${x.message}`);
  if (!all.length) {
    ctx.log(`the governing documents are structurally consistent, the map is current, and against ${base.slice(0, 10)} no home grew and no added text restates another home`);
    return 0;
  }
  ctx.log(`${all.length} finding${all.length === 1 ? '' : 's'} against ${base.slice(0, 10)}`);
  return a.strict ? 1 : 0;
}

// Archiving by status (two-level indexes, build text 7, section 4). What leaves a live area index is decided by status, not
// judged: an entry (a top-level bullet or a bold-led paragraph) that carries a bold status word, `**RESOLVED` or
// `**SUPERSEDED`, in capitals, anywhere in it. `doc archive` moves each such entry, whole, from its area index to the end of
// that area's archive (`<area>-archive.md`, then `-archive-2.md` and on, each opened when the last would pass the single-text
// maximum), and leaves in the area index one pointer line to its archives — one per area, never one per entry. Mechanical:
// nothing is judged, rewritten or lost; an entry moves down a level.
export const STATUS_MARK = /\*\*(RESOLVED|SUPERSEDED)\b/;
const ENTRY = /^(- \S|\*\*)/;

const stem = (path) => basename(path).replace(/\.md$/, '');
export const archivePath = (path, n = 1) => path.replace(/\.md$/, n > 1 ? `-archive-${n}.md` : '-archive.md');
export const pointerLine = (path) => `Archived entries: \`${stem(path)}-archive*.md\`, moved there by \`p4 doc archive\` (resolved or superseded; read on demand).`;
const archiveHead = (path) => [`# Archive: \`${basename(path)}\``, '', `Archived entries of \`${basename(path)}\` (resolved or superseded), moved here by \`p4 doc archive\`; read on demand.`, ''];

const trimEnd = (lines) => { const out = lines.slice(); while (out.length && !out[out.length - 1].trim()) out.pop(); return out; };

// An area index split by status: the text that stays (with its pointer line) and the entries that move, each its lines.
// Pure. Where nothing carries the mark, the text is returned unchanged.
export function splitByStatus(path, text) {
  const keep = [];
  const moved = [];
  for (const s of segments(path, text, 'area')) {
    if (ENTRY.test(s.lines[0]) && s.lines.some((l) => STATUS_MARK.test(l))) moved.push(trimEnd(s.lines));
    else keep.push(...s.lines);
  }
  if (!moved.length) return { text, moved };
  const lines = trimEnd(keep);
  if (!lines.some((l) => HEADER.test(l) && l.startsWith('Archived entries'))) {
    // the pointer goes on the line under the title (so the title's home gains no blank line), or at the top
    if (/^# /.test(lines[0] || '')) lines.splice(1, 0, pointerLine(path));
    else lines.unshift(pointerLine(path), '');
  }
  return { text: `${lines.join('\n')}\n`, moved };
}

// Append entries to an area's archives, opening the next archive where the last would pass the single-text maximum.
// Returns the archive paths written. Each entry is added whole; an entry is never split across two archives.
function appendToArchive(root, path, entries) {
  let n = 1;
  while (existsSync(join(root, archivePath(path, n + 1)))) n++;
  const read = (k) => (existsSync(join(root, archivePath(path, k))) ? trimEnd(readFileSync(join(root, archivePath(path, k)), 'utf8').split('\n')) : archiveHead(path).slice(0, -1));
  const written = new Map();
  let lines = read(n);
  for (const e of entries) {
    const next = [...lines, '', ...e];
    if (Buffer.byteLength(`${next.join('\n')}\n`, 'utf8') > SINGLE_TEXT_MAX && lines.length > archiveHead(path).length - 1) {
      written.set(archivePath(path, n), lines);
      n++;
      lines = [...archiveHead(path).slice(0, -1), '', ...e];
    } else lines = next;
  }
  written.set(archivePath(path, n), lines);
  for (const [p, ls] of written) writeFileSync(join(root, p), `${ls.join('\n')}\n`);
  return [...written.keys()];
}

// p4 doc archive: in every area index of the governed set, move each entry marked resolved or superseded to the area's
// archive, then rewrite the map. Reads and writes the checkout alone; the session commits the result by the ordinary flow.
export function docArchiveCmd(ctx) {
  const cfg = loadConfig(ctx.root);
  let total = 0;
  for (const g of governingSet(cfg)) {
    if (g.kind !== 'area') continue;
    for (const path of groupFiles(ctx.root, g)) {
      if (ARCHIVE_RE.test(path)) continue;
      const full = join(ctx.root, path);
      const { text, moved } = splitByStatus(path, readFileSync(full, 'utf8'));
      if (!moved.length) continue;
      writeFileSync(full, text);
      const to = appendToArchive(ctx.root, path, moved);
      total += moved.length;
      ctx.log(`${path}: moved ${moved.length} entr${moved.length === 1 ? 'y' : 'ies'} to ${to.join(', ')}`);
    }
  }
  if (!total) { ctx.log('no area index holds an entry marked resolved or superseded; nothing moved'); return 0; }
  writeFileSync(join(ctx.root, MAP_FILE), mapJson(buildMap(ctx.root, cfg)));
  ctx.log(`rewrote ${MAP_FILE}`);
  return 0;
}
