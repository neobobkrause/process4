// Taking in the newest shared code, and the related tests of a module's notice rows, shared by `p4 test` (jobtest.mjs) and
// the check session (check.mjs) (the design of 14 December 2026, process/research/to-the-rule-14dec/design-iteration-3.md,
// section 3, "Test" and "Told"; requirements 12, 13, 25, 32 of process/build-management-design.md).
//
// Each caller keeps its own difference. A job merges the shared tip into its branch and pushes it, and its push sends its rows
// with the shared commit it took in, which the store compares with the commit its rows describe (POST /push). A check session
// has no branch: it reads the commit the store's rows describe (GET /settings) and checks the tip out detached.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadModules, needConfig } from '../config.mjs';
import { relatedList } from '../notice/related.mjs';
import { testFiles } from '../scope.mjs';
import { usesPath } from '../usesfile.mjs';
import { fail, git } from '../util.mjs';
import { has, holds, isWholeRow, short, tipOf } from './jobcommon.mjs';

/**
 * Takes the newest commit of the shared branch `base` in, until the store's rows describe it (design "Test"): `into(tip)` takes
 * the tip in; `compare(tip)` answers null where the store takes that commit as the one its rows describe, else the commit they
 * describe. Where the shared code holds merges after that commit, it stops and names them, for ARCH to record with `merge`;
 * where the store's rows describe a newer commit, it takes in again. Answers the tip taken in.
 */
export function takeIn(ctx, { base, into, compare }) {
  let seen = null;
  for (;;) {
    const tip = tipOf(ctx, base);
    into(tip);
    const s = compare(tip);
    if (s == null) return tip;
    if (has(ctx, s) && s !== tip && holds(ctx, s, tip)) {
      const list = git(['rev-list', '--first-parent', '--reverse', `${s}..${tip}`], { cwd: ctx.root }).split('\n').filter(Boolean)
        .map((c) => `${short(c)} (${git(['log', '-1', '--format=%s', c], { cwd: ctx.root })})`);
      fail(`${base} holds ${list.length} merge(s) the store has not recorded, after ${short(s)}: ${list.join('; ')}. ARCH records them with merge; then run this again`);
    }
    // the store's rows describe a newer commit than the one fetched: take in again
    const now = `${tip}\u0000${s}`;
    if (now === seen) fail(`the store's rows describe ${short(s)}, which ${base} at ${short(tip)} neither holds nor follows; tell ARCH`);
    seen = now;
    ctx.log(`the store's rows describe ${short(s)}, newer than ${short(tip)}: taking in again`);
  }
}

/**
 * A module's uses entries on a line as the store holds them (GET /uses, page by page), put back into a uses set's lists;
 * `entries`: how many entries the store holds there (none: the module's uses are missing).
 */
export function usesFileOf(st, module, line = '') {
  const lists = { module, uses: [], outside: [], orderFaults: [], copies: [] };
  let entries = 0;
  const LIST = { use: 'uses', mock: 'uses', outside: 'outside', 'order-fault': 'orderFaults', copy: 'copies' };
  let after = '';
  for (;;) {
    const page = st.get('/uses', { module, line, after });
    for (const e of page.entries) {
      entries += 1;
      const r = e.rows[0];
      if (!r || r.data == null || !LIST[r.kind]) continue;
      try { lists[LIST[r.kind]].push(JSON.parse(r.data)); } catch { /* an entry that is not JSON names nothing */ }
    }
    if (!page.next) return Object.defineProperty(lists, 'entries', { value: entries });
    after = page.next;
  }
}

/** The places an entry of the uses set names, as "<file>:<line>". */
function placesOf(v) {
  const w = Array.isArray(v?.where) ? v.where : [];
  const out = w.map((x) => (typeof x === 'string' ? x : x?.file ? `${x.file}:${x.line ?? 1}` : null)).filter(Boolean);
  if (typeof v?.file === 'string') out.push(`${v.file}:${v.line ?? 1}`);
  return out;
}

/** The whole module's tests at `commit`. */
export function wholeOf(ctx, commit, module, why) {
  const cfg = needConfig(ctx.root, commit);
  const modules = loadModules(ctx.root, cfg, commit);
  const m = modules.find((x) => x.name === module) || fail(`the module list at ${short(commit)} does not name ${module}`);
  const all = git(['ls-tree', '-r', '--name-only', '-z', commit], { cwd: ctx.root }).split('\0').filter(Boolean);
  return { scope: 'whole module', why, modules: [{ name: module, files: testFiles(all, modules, m) }] };
}

/**
 * The tests a module runs for its notice rows (requirements 12, 25; design part 2, section 7, "Which tests relate"): the whole
 * module's for a whole-module notice; else the related tests (notice/related.mjs relatedList) of the code at `at`, the reasons
 * being the rows (each the provider's item; a row of a provider's files: the places outside the standard that name it), and
 * the module's uses being its rows on `line` in the store (its current rows, or its job's branch rows), written out as its
 * uses set. `base`: the commit from which a line counts as changed (a job's: the shared tip it took in, so the lines it
 * changed reach their tests too; a check session's: `at` itself). Where the reader cannot follow a call, its import graph
 * reaches the tests (design/02 l.49): never the whole module. Where the store holds no uses rows of the module on that line,
 * no related list can be made, and the whole module's tests run (process/decisions/job-tests.md point 3, on main: "the
 * whole-module run is kept only as a defensive fallback where the module's uses file is missing or unreadable"); and where the
 * related list is empty while a row whose check failed waits, which no run of none may answer (requirement 25). Answers the
 * scope as scope.mjs runModules takes it: { scope, why, modules: [{ name, files }] }.
 */
export function relatedScope(ctx, st, { module, rows, line = '', at, base = at }) {
  if (rows.some(isWholeRow)) return wholeOf(ctx, at, module, 'a notice of the whole module waits');
  const uses = usesFileOf(st, module, line);
  if (!uses.entries) return wholeOf(ctx, at, module, `the store holds no uses rows of ${module}, so no related list can be made: the whole module's tests (job-tests.md point 3)`);
  const named = (p, item) => (v) => v?.provider === p && typeof v.item === 'string' && (v.item === item || v.item.startsWith(`${item}.`) || v.item.startsWith(`${item}#`));
  const all = [...uses.uses, ...uses.copies, ...uses.orderFaults.filter((v) => typeof v === 'object')];
  const reasons = rows.map((r) => (r.item === '' && r.part === 'files'
    ? { module: r.provider, outside: true, places: uses.outside.filter((o) => (o.mayRefer ?? []).includes(r.provider)).flatMap(placesOf) }
    : { module: r.provider, item: r.item, places: all.filter(named(r.provider, r.item)).flatMap(placesOf) }));
  const cfg = needConfig(ctx.root, at);
  const top = mkdtempSync(join(tmpdir(), 'p4-related-'));
  const dir = join(top, 'tree');
  git(['worktree', 'add', '-q', '--detach', dir, at], { cwd: ctx.root });
  try {
    const file = join(dir, usesPath(cfg, module));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(uses, null, 2)}\n`);
    // where the reader cannot follow a call, the related tests are reached by the import graph (the reader's own steps,
    // notice/related.mjs), never the whole module (design/02 l.49); a reader that fails fails the command
    const r = relatedList({ dir, gitRoot: ctx.root, base, after: at, module, uses: reasons });
    if (!r.files.length) {
      // a notice whose check failed is not answered without a test (requirement 25), so a run of none is never sent for it:
      // where its related list is empty, the whole module's tests run, as for a whole-module notice (job-tests.md point 3)
      if (rows.some((x) => x.failed)) return wholeOf(ctx, at, module, `a notice whose check failed waits and its related list is empty: the whole module's tests (requirement 25; job-tests.md point 3)`);
      return { scope: 'nothing', why: `the related list of ${rows.length} notice row(s) is empty`, modules: [] };
    }
    return { scope: 'related', why: `${r.files.length} related test file(s) for ${rows.length} notice row(s), ${r.leftOut.length} left out`, modules: [{ name: module, files: r.files.map((f) => f.file), related: r.files, left_out: r.leftOut }] };
  } finally {
    git(['worktree', 'remove', '--force', dir], { cwd: ctx.root, allowFail: true });
    rmSync(top, { recursive: true, force: true });
    git(['worktree', 'prune'], { cwd: ctx.root, allowFail: true });
  }
}
