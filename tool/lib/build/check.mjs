// The check session (the store and notice design of 14 December 2026, process/research/to-the-rule-14dec/
// design-iteration-3.md, "the design": section 3, "Told", the module with no open job; requirement 25 of
// process/build-management-design.md). A light session, with the product installed, that reads one short starting text: it
// asks the tool for a module whose only work is notices, takes in the newest shared code, runs the related tests once (the
// whole module's for a whole-module notice), and sends the result. A pass deletes the rows it covered, at their counts;
// nothing is recorded and nothing is written in GitHub. A fail marks them "check failed"; the module then needs a job. It asks
// again; when the store answers that none waits, the store deletes its session row and the session ends.
//
// One command for each module (`check-next`), which the session runs again until it says none waits: each run is one
// module's tests, within the time a session can run one thing; a run that stops part-way is taken up again by the next (the
// store gives a session the module it already holds). ARCH's side: `check-text` records the session (POST /session, role
// `check`) and prints its starting text; a dead one is archived with `sessions --archive` (requirement 41), and the rows it
// held wait again.
//
// The take-in (`takeIn`) and the related tests (`relatedScope`) are exported for `p4 test` to share (builder 1's
// tool/lib/build/jobs.mjs did not exist when this was written; PROCESS joins the two).
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fetchLine, loadModules, needConfig } from '../config.mjs';
import { relatedList } from '../notice/related.mjs';
import { runModules, testFiles } from '../scope.mjs';
import { usesPath } from '../usesfile.mjs';
import { fail, git } from '../util.mjs';
import { storeFor } from './records.mjs';

const short = (sha) => String(sha).slice(0, 10);
const isWhole = (r) => r.provider === '' && r.item === '' && r.part === '';
const named = (rows) => rows.map(({ provider, item, part, count }) => ({ provider, item, part, count }));
/** How many times the take-in fetches again where the store's rows describe a commit newer than the tip it fetched. */
export const TAKE_IN_TRIES = 3;

/**
 * Takes the newest shared code into the checkout `ctx.root`, as `p4 test` does (the design, "Test" and "Told"): the tranche
 * branch is fetched and compared with the commit the store's rows describe (GET /settings). The same: it is checked out (a
 * check session's checkout holds no work of its own) and returned. The store's rows describe a newer commit than the one
 * fetched: fetched again. The shared code holds merges after the store's commit that it has not recorded: fails, naming them,
 * for ARCH to record with `merge`; run again then. `checkout: false` leaves the checkout as it is (a job's branch merges the
 * tip in its own way).
 * Returns { commit } — the shared commit taken in.
 */
export function takeIn(ctx, { checkout = true } = {}) {
  const cfg = needConfig(ctx.root);
  const st = storeFor(ctx);
  const cwd = ctx.root;
  for (let i = 0; i < TAKE_IN_TRIES; i++) {
    git(['fetch', '-q', 'origin', `refs/heads/${cfg.tranche_branch}`], { cwd });
    const tip = git(['rev-parse', 'FETCH_HEAD'], { cwd });
    const at = st.get('/settings').commit;
    if (!at) fail('the store describes no commit of the shared code yet: it is not filled');
    if (at === tip) {
      if (checkout) {
        if (git(['status', '--porcelain', '--untracked-files=no'], { cwd })) fail('the checkout has changes; a check session changes no code: put it back (git checkout -- .) and run again');
        git(['checkout', '-q', '--detach', tip], { cwd });
      }
      return { commit: tip };
    }
    const known = git(['cat-file', '-e', `${at}^{commit}`], { cwd, allowFail: true }).code === 0;
    if (known && git(['merge-base', '--is-ancestor', at, tip], { cwd, allowFail: true }).code === 0) {
      const merges = git(['rev-list', '--first-parent', '--reverse', '--format=%h %s', `${at}..${tip}`], { cwd }).split('\n').filter((l) => l && !l.startsWith('commit '));
      fail(`the shared code holds ${merges.length} merge(s) the store has not recorded, after ${short(at)}: ${merges.join('; ')}. Tell ARCH, for ARCH to record them (p4 merge records them); then run this again`);
    }
    // the store's rows describe a commit newer than the tip fetched: fetch again
  }
  return fail(`the store's rows describe a commit the shared code fetched ${TAKE_IN_TRIES} times does not hold; run this again in a minute`);
}

/** A module's uses entries as the store holds them (GET /uses, page by page), put back into a uses file's lists. */
export function usesFileOf(ctx, module, line = '') {
  const st = storeFor(ctx);
  const lists = { uses: [], outside: [], orderFaults: [], copies: [] };
  const LIST = { use: 'uses', mock: 'uses', outside: 'outside', 'order-fault': 'orderFaults', copy: 'copies' };
  let after = '';
  for (;;) {
    const page = st.get('/uses', { module, line, after });
    for (const e of page.entries) {
      const r = e.rows[0];
      if (!r || r.data == null || !LIST[r.kind]) continue;
      try { lists[LIST[r.kind]].push(JSON.parse(r.data)); } catch { /* an entry that is not JSON is no use */ }
    }
    if (!page.next) break;
    after = page.next;
  }
  return lists;
}

/**
 * The tests a told module runs for its notice rows (requirements 12, 25; the design, "Told"): the whole module's for a
 * whole-module notice; else the related tests, chosen by today's rule (tool/lib/notice/related.mjs relatedList) from the
 * module's uses as the store holds them (`line`: its current rows, or a job's branch rows) and the rows' changed items, on the
 * code at `commit`. Where the reader cannot make the list, the whole module, the widest step, as `p4 test` does today.
 * Returns the scope as tool/lib/scope.mjs runModules takes it: { scope, why, modules: [{ name, files }] }.
 */
export function relatedScope(ctx, { module, rows, commit, line = '' }) {
  const cfg = needConfig(ctx.root);
  const modules = loadModules(ctx.root, cfg, commit);
  const m = modules.find((x) => x.name === module) || fail(`${module} is not in the module list at ${short(commit)}`);
  const all = git(['ls-tree', '-r', '--name-only', '-z', commit], { cwd: ctx.root }).split('\0').filter(Boolean);
  const whole = (why) => ({ scope: 'whole module', why, modules: [{ name: module, files: testFiles(all, modules, m) }] });
  if (rows.some(isWhole)) return whole('a notice of the whole module');
  const dir = join(mkdtempSync(join(tmpdir(), 'p4-check-')), 'tree');
  git(['worktree', 'add', '-q', '--detach', dir, commit], { cwd: ctx.root });
  try {
    const file = join(dir, usesPath(cfg, module));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(usesFileOf(ctx, module, line), null, 2)}\n`);
    let r;
    try {
      r = relatedList({ dir, gitRoot: ctx.root, base: commit, after: commit, module, uses: rows.map((x) => ({ module: x.provider, ...(x.item ? { item: x.item } : {}) })) });
    } catch (e) {
      return whole(`the reader could not make the related list (${String(e.message).split('\n')[0]}): the whole module, the widest step`);
    }
    if (!r.files.length) return { scope: 'nothing', why: 'its related list is empty', modules: [] };
    return { scope: 'related', why: `${r.files.length} related test file(s), ${r.leftOut.length} left out`, modules: [{ name: module, files: r.files.map((f) => f.file) }] };
  } finally {
    git(['worktree', 'remove', '--force', dir], { cwd: ctx.root, allowFail: true });
    rmSync(join(dir, '..'), { recursive: true, force: true });
    git(['worktree', 'prune'], { cwd: ctx.root, allowFail: true });
  }
}

/**
 * check-next --session <name>: one module's check. Asks the store for a module (POST /check/take); none: the session ends.
 * Takes in the newest shared code; runs the related tests once; sends the result (POST /check/result) naming the rows it
 * covered at their counts. Exit 1 where the take-in cannot be made (a merge not yet recorded: tell ARCH, then run again).
 */
export function checkNextCmd(ctx, a = {}) {
  const session = typeof a.session === 'string' && a.session ? a.session : fail('say --session <your name in the store>, as your starting text gives it');
  const st = storeFor(ctx);
  let t;
  try { t = st.post('/check/take', { session }); } catch (e) {
    if (e?.body?.stop) { ctx.log("the owner's stop stands: no module is given; end this session and tell ARCH"); return 0; }
    throw e;
  }
  if (!t.module) {
    ctx.log(`none waits${t.yields_to ? ` (${t.yields_to}, earlier in the order, waits for a job: the slot goes to it)` : ''}: end this session, and tell ARCH`);
    return 0;
  }
  const rows = named(t.rows);
  ctx.log(`module: ${t.module}${t.already ? ' (held by this session already)' : ''}, ${rows.length} notice row(s)`);
  const { commit } = takeIn(ctx);
  const scope = relatedScope(ctx, { module: t.module, rows, commit });
  ctx.log(`at ${short(commit)}: ${scope.scope}, because ${scope.why}`);
  const results = (ctx.runModules ?? runModules)(ctx.root, scope, {
    ...(ctx.runCheck ? { check: ctx.runCheck } : {}),
    onEnd: (r) => ctx.log(`${r.name}: ${r.ok ? 'passed' : 'FAILED'}${r.check.code !== 0 ? ', check found a disagreement' : ''}; ${r.code === null ? 'no test files' : `${r.passed ?? '?'} passed, ${r.failed ?? '?'} failed`}`),
  });
  const pass = results.every((r) => r.ok);
  const got = st.post('/check/result', { session, module: t.module, pass, rows });
  ctx.log(pass
    ? `passed: ${got.changed} notice row(s) of ${t.module} deleted${got.already ? ' (they were gone already, or told again since)' : ''}`
    : `failed: ${t.module}'s notice row(s) are marked "check failed"; it needs a job, which ARCH hands out`);
  if (!pass) for (const r of results.filter((x) => !x.ok)) ctx.log(`== ${r.name}: the last lines of its output\n${r.check.code !== 0 ? r.check.out : ''}${r.out}`);
  ctx.log('then: run check-next again');
  return 0;
}

const TEXT = new URL('../../../starting_texts/check-session.md', import.meta.url);

/**
 * check-text <n> [--by <ARCH's session>]: ARCH starts check session n. Records it in the store (POST /session, role `check`:
 * it counts within the slots, requirement 8) under the name `check-<n>`, and prints its starting text filled with names and
 * addresses only, as `walk text` fills a walker's.
 */
export function checkTextCmd(ctx, n, a = {}) {
  const k = Number(n);
  if (!Number.isInteger(k) || k < 1) fail('say check-text <n>: the check session\'s number');
  if (!existsSync(TEXT)) fail('starting_texts/check-session.md is not written yet');
  const cfg = needConfig(ctx.root);
  const name = `check-${k}`;
  storeFor(ctx).post('/session', { id: name, role: 'check', ...(typeof a.by === 'string' && a.by ? { by: a.by } : {}) });
  const fill = { '<number>': String(k), '<product>': ctx.slug ?? '', '<name>': name, '<fetch line>': fetchLine(cfg) };
  ctx.log(Object.entries(fill).reduce((t, [x, v]) => t.split(x).join(v), readFileSync(TEXT, 'utf8')));
  return 0;
}

export const commands = {
  'check-next': (ctx, a) => checkNextCmd(ctx, a),
  'check-text': (ctx, a) => checkTextCmd(ctx, a._[0], a),
};
