// C3, the sizes report (design part 6 §7 "sizes measured against the limits", approved by the owner 30 Nov 2026) — the
// REPORT half (flag-only). It measures every governing single text against the single-text maximum, every role's starting
// text against the starting-text maximum and its rule count, and every reading set (process/reading-sets.json) against the
// set maximum, and flags any over. It refuses nothing; the C3 gate that refuses an over-size change at a text change or a
// PROCESS refresh is a separate unit that builds on measureSizes. Single-text sizes reuse the governing-document map
// (govdoc.mjs). The limits live here, from the design, so there is one source of truth. Reads the checkout alone; no GitHub.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { SINGLE_TEXT_MAX, buildMap } from './govdoc.mjs';
import { fail } from './util.mjs';

export { SINGLE_TEXT_MAX };

// The three size limits, Claude Code (design part 5, section 2). SINGLE_TEXT_MAX comes from govdoc so its two users agree.
export const SET_MAX = 175000;
export const STARTING_TEXT_MAX = 8192;
export const MAX_RULES = 10;
export const READING_SETS_FILE = 'process/reading-sets.json';
// The budgets (N1, the discipline gate): role -> bytes, the most a role's start read may hold. Read from this file in the
// process folder where present, else from the process config's `budgets`; only the owner raises one.
export const BUDGETS_FILE = 'budgets.json';

// The checkout this tool runs from. In a product that is the process copy, whose reading sets hold the process texts each
// role reads at start; a product's own files are added to them (the config's `reading`).
const TOOL_ROOT = fileURLToPath(new URL('../../', import.meta.url));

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

// The budgets: an explicit file (--budgets), else the process folder's budgets.json, else the config's `budgets`. Keys that
// are not a number of bytes (a `note`) are left out. Null where none is named.
function loadBudgets(root, cfg, file) {
  let raw = null;
  if (file !== undefined) {
    if (typeof file !== 'string' || !existsSync(file)) fail('say --budgets <file>');
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } else {
    const p = join(root, `${(cfg?.process_folder || 'process/').replace(/\/?$/, '/')}${BUDGETS_FILE}`);
    raw = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : cfg?.budgets ?? null;
  }
  if (!raw) return null;
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => Number.isFinite(v)));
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
export function measureSizes(root, cfg = loadConfig(root), { budgetsFile, toolRoot = TOOL_ROOT } = {}) {
  const map = buildMap(root, cfg);
  const findings = [];
  // The budgets decide the ceiling: a budgeted role is governed solely by its budget (over-budget), so the 175,000-byte
  // set maximum (reading-set-over-max) is a fallback only for a role with no budget (the owner's "Decision: as recommended",
  // 4 Dec 2026). Loaded here, before the set and product loops, so each suppresses the fallback for a budgeted role.
  const named = loadBudgets(root, cfg, budgetsFile);
  const budgeted = (role) => !!named && Object.prototype.hasOwnProperty.call(named, role);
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
      if (over && !budgeted(role)) findings.push({ kind: 'reading-set-over-max', path: role, message: `${bytes} bytes across ${files.length} files, over the ${SET_MAX}-byte set maximum` });
      sets.push({ role, bytes, max: SET_MAX, files: files.length, over });
    }
  }
  // A product's roles (the config's `reading`): each role's own files, plus the process set it reads, from the copy the tool
  // runs from where that copy holds the role's set. The sum is the role's whole start read, held to the set maximum.
  const product = [];
  if (cfg?.reading && typeof cfg.reading === 'object') {
    const cp = join(toolRoot, READING_SETS_FILE);
    const procSets = toolRoot !== root && existsSync(cp) ? JSON.parse(readFileSync(cp, 'utf8')).sets || {} : {};
    for (const [role, spec] of Object.entries(cfg.reading)) {
      const own = [...new Set(spec?.files || [])];
      for (const p of own) if (!existsSync(join(root, p))) fail(`the reading of ${role} names ${p}, which this repository does not hold`);
      const ownBytes = own.reduce((n, p) => n + bytesOf(root, p), 0);
      const pf = procSets[role] ? setFiles(toolRoot, procSets[role]) : null;
      const procBytes = pf ? pf.reduce((n, p) => n + bytesOf(toolRoot, p), 0) : null;
      const bytes = ownBytes + (procBytes ?? 0);
      const over = bytes > SET_MAX;
      if (over && !budgeted(role)) findings.push({ kind: 'reading-set-over-max', path: role, message: `${bytes} bytes (${ownBytes} product, ${procBytes ?? 0} process), over the ${SET_MAX}-byte set maximum` });
      product.push({ role, bytes, max: SET_MAX, own_bytes: ownBytes, own_files: own.length, process_bytes: procBytes, process_files: pf?.length ?? 0, over });
    }
  }
  // The budgets: a role's whole start read (its product total where the config names one, else its process set) against its
  // budget. A budget naming no measured role is a fault to fix, not a budget met.
  const budgets = [];
  if (named) {
    const size = new Map([...sets.map((x) => [x.role, x.bytes]), ...product.map((x) => [x.role, x.bytes])]);
    for (const [role, budget] of Object.entries(named)) {
      if (!size.has(role)) { findings.push({ kind: 'budget-no-set', path: role, message: `has a budget of ${budget} bytes but no reading set` }); continue; }
      const bytes = size.get(role);
      const over = bytes > budget;
      if (over) findings.push({ kind: 'over-budget', path: role, message: `${bytes} bytes, over its ${budget}-byte budget by ${bytes - budget}; fold in the same core, or move text to a reference read on demand` });
      budgets.push({ role, bytes, budget, over });
    }
  }
  return { single, starting, sets, product, budgets, findings };
}

// p4 sizes [--strict]: the sizes report. Prints every single text, starting text and reading set with its size against its
// limit, marking each OVER, near (>= 90%) or ok. Flag-only (exit 0); --strict exits 1 on any over, for PROCESS's own use and
// for the gate (a later unit) to build on.
export function sizesCmd(ctx, a) {
  const { single, starting, sets, product, budgets, findings } = measureSizes(ctx.root, loadConfig(ctx.root), { budgetsFile: a?.budgets });
  const pct = (b, m) => Math.round((b / m) * 100);
  const mark = (over, b, m) => (over ? 'OVER' : pct(b, m) >= 90 ? 'near' : 'ok');
  ctx.log(`single texts (max ${SINGLE_TEXT_MAX} bytes):`);
  for (const d of single) ctx.log(`  ${mark(d.over, d.bytes, d.max).padEnd(4)} ${d.path}: ${d.bytes} (${pct(d.bytes, d.max)}%)`);
  ctx.log(`starting texts (max ${STARTING_TEXT_MAX} bytes, ${MAX_RULES} rules):`);
  for (const d of starting) ctx.log(`  ${mark(d.over, d.bytes, d.max).padEnd(4)} ${d.path}: ${d.bytes} (${pct(d.bytes, d.max)}%), ${d.rules} rules`);
  ctx.log(`reading sets (max ${SET_MAX} bytes):`);
  for (const s of sets) ctx.log(`  ${mark(s.over, s.bytes, s.max).padEnd(4)} ${s.role}: ${s.bytes} (${pct(s.bytes, s.max)}%), ${s.files} files`);
  if (product.length) {
    ctx.log(`product reading (the role's product files plus its process set, max ${SET_MAX} bytes):`);
    for (const s of product) {
      const proc = s.process_bytes === null ? 'no process set in the copy (product files only)' : `${s.process_bytes} process in ${s.process_files} files`;
      ctx.log(`  ${mark(s.over, s.bytes, s.max).padEnd(4)} ${s.role}: ${s.bytes} (${pct(s.bytes, s.max)}%) = ${s.own_bytes} product in ${s.own_files} files + ${proc}`);
    }
  }
  if (budgets.length) {
    ctx.log('budgets:');
    for (const b of budgets) ctx.log(`  ${mark(b.over, b.bytes, b.budget).padEnd(4)} ${b.role}: ${b.bytes} of ${b.budget} (${pct(b.bytes, b.budget)}%)`);
  }
  if (findings.length) { ctx.log(`${findings.length} over a limit:`); for (const f of findings) ctx.log(`  ${f.kind}: ${f.path}: ${f.message}`); }
  else ctx.log('every text and reading set is within its limit');
  return a?.strict && findings.length ? 1 : 0;
}
