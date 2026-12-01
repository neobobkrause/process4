// C3, the sizes report (design part 6 §7 "sizes measured against the limits", approved by the owner 30 Nov 2026) — the
// REPORT half (flag-only). It measures every governing single text against the single-text maximum, every role's starting
// text against the starting-text maximum and its rule count, and every reading set (process/reading-sets.json) against the
// set maximum, and flags any over. It refuses nothing; the C3 gate that refuses an over-size change at a text change or a
// PROCESS refresh is a separate unit that builds on measureSizes. Single-text sizes reuse the governing-document map
// (govdoc.mjs). The limits live here, from the design, so there is one source of truth. Reads the checkout alone; no GitHub.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config.mjs';
import { SINGLE_TEXT_MAX, buildMap } from './govdoc.mjs';
import { fail } from './util.mjs';

export { SINGLE_TEXT_MAX };

// The three size limits, Claude Code (design part 5, section 2). SINGLE_TEXT_MAX comes from govdoc so its two users agree.
export const SET_MAX = 175000;
export const STARTING_TEXT_MAX = 8192;
export const MAX_RULES = 10;
export const READING_SETS_FILE = 'process/reading-sets.json';

const bytesOf = (root, path) => Buffer.byteLength(readFileSync(join(root, path), 'utf8'), 'utf8');

// A design or build stem -> its one file (design|build/<stem>-*.md). Exactly one must match, or it is a plain failure: a set
// that names a file the repository does not hold is a fault to fix, not to measure around.
function stemFile(root, dir, stem) {
  const d = join(root, dir);
  if (!existsSync(d)) fail(`${dir} does not exist; cannot resolve the reading-set stem ${stem}`);
  const re = new RegExp(`^${String(stem).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-.*\\.md$`);
  const hits = readdirSync(d).filter((f) => re.test(f));
  if (hits.length !== 1) fail(`the reading-set stem ${dir}${stem}-*.md matched ${hits.length} files; expected exactly one`);
  return `${dir}${hits[0]}`;
}

const allDesign = (root) => readdirSync(join(root, 'design')).filter((f) => f.endsWith('.md')).sort().map((f) => `design/${f}`);

// The files of one reading set, resolved to repository paths, de-duplicated, in a stable order.
function setFiles(root, spec) {
  const files = [];
  if (spec.design === 'all') files.push(...allDesign(root));
  else for (const s of spec.design || []) files.push(stemFile(root, 'design/', s));
  for (const s of spec.build || []) files.push(stemFile(root, 'build/', s));
  for (const p of spec.extra || []) files.push(p);
  if (spec.starting) files.push(`starting_texts/${spec.starting}`);
  return [...new Set(files)];
}

// The numbered rule lines under a starting text's "## Rules" heading (design part 4, section 11 counts these). Null where the
// file has no Rules section, so it is not a role's starting text (the starting-texts index, 00-index.md, has none).
export function ruleCount(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^##\s+Rules\b/i.test(l));
  if (start === -1) return null;
  let n = 0;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    if (/^\d+\.\s/.test(lines[i])) n++;
  }
  return n;
}

// Measure every governing single text, every role's starting text, and every reading set against the limits. Pure: returns
// the figures and the findings. The command prints them; the gate (a later unit) refuses on findings.
export function measureSizes(root, cfg = loadConfig(root)) {
  const map = buildMap(root, cfg);
  const findings = [];
  const single = map.documents.map((d) => {
    const over = d.bytes > SINGLE_TEXT_MAX;
    if (over) findings.push({ kind: 'single-text-over-max', path: d.path, message: `${d.bytes} bytes, over the ${SINGLE_TEXT_MAX}-byte single-text maximum` });
    return { path: d.path, bytes: d.bytes, max: SINGLE_TEXT_MAX, over };
  });
  const starting = [];
  for (const d of map.documents.filter((x) => x.group === 'starting')) {
    const rules = ruleCount(readFileSync(join(root, d.path), 'utf8'));
    if (rules === null) continue; // the index, not a role's starting text; it is covered by the single-text check
    const overBytes = d.bytes > STARTING_TEXT_MAX;
    const overRules = rules > MAX_RULES;
    if (overBytes) findings.push({ kind: 'starting-text-over-max', path: d.path, message: `${d.bytes} bytes, over the ${STARTING_TEXT_MAX}-byte starting-text maximum` });
    if (overRules) findings.push({ kind: 'starting-text-rules', path: d.path, message: `${rules} rules, over the ${MAX_RULES}-rule maximum` });
    starting.push({ path: d.path, bytes: d.bytes, max: STARTING_TEXT_MAX, rules, max_rules: MAX_RULES, over: overBytes || overRules });
  }
  const sets = [];
  const rsPath = join(root, READING_SETS_FILE);
  if (existsSync(rsPath)) {
    const rs = JSON.parse(readFileSync(rsPath, 'utf8'));
    for (const [role, spec] of Object.entries(rs.sets || {})) {
      const files = setFiles(root, spec);
      const bytes = files.reduce((n, p) => n + bytesOf(root, p), 0);
      const over = bytes > SET_MAX;
      if (over) findings.push({ kind: 'reading-set-over-max', path: role, message: `${bytes} bytes across ${files.length} files, over the ${SET_MAX}-byte set maximum` });
      sets.push({ role, bytes, max: SET_MAX, files: files.length, over });
    }
  }
  return { single, starting, sets, findings };
}

// p4 sizes [--strict]: the sizes report. Prints every single text, starting text and reading set with its size against its
// limit, marking each OVER, near (>= 90%) or ok. Flag-only (exit 0); --strict exits 1 on any over, for PROCESS's own use and
// for the gate (a later unit) to build on.
export function sizesCmd(ctx, a) {
  const { single, starting, sets, findings } = measureSizes(ctx.root);
  const pct = (b, m) => Math.round((b / m) * 100);
  const mark = (over, b, m) => (over ? 'OVER' : pct(b, m) >= 90 ? 'near' : 'ok');
  ctx.log(`single texts (max ${SINGLE_TEXT_MAX} bytes):`);
  for (const d of single) ctx.log(`  ${mark(d.over, d.bytes, d.max).padEnd(4)} ${d.path}: ${d.bytes} (${pct(d.bytes, d.max)}%)`);
  ctx.log(`starting texts (max ${STARTING_TEXT_MAX} bytes, ${MAX_RULES} rules):`);
  for (const d of starting) ctx.log(`  ${mark(d.over, d.bytes, d.max).padEnd(4)} ${d.path}: ${d.bytes} (${pct(d.bytes, d.max)}%), ${d.rules} rules`);
  ctx.log(`reading sets (max ${SET_MAX} bytes):`);
  for (const s of sets) ctx.log(`  ${mark(s.over, s.bytes, s.max).padEnd(4)} ${s.role}: ${s.bytes} (${pct(s.bytes, s.max)}%), ${s.files} files`);
  if (findings.length) { ctx.log(`${findings.length} over a limit:`); for (const f of findings) ctx.log(`  ${f.kind}: ${f.path}: ${f.message}`); }
  else ctx.log('every text and reading set is within its limit');
  return a?.strict && findings.length ? 1 : 0;
}
