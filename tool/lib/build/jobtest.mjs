// p4 test on a product's store (the design of 14 December 2026, section 3, "Test"; requirements 7, 12, 13, 14, 25, 32, 33 of
// process/build-management-design.md). In the session that owns the work, once: it reads the module's notice rows; takes in
// the newest shared code and pushes; the push sends the branch's rows with the shared commit it took in, and the store
// compares that commit with the one its rows describe (POST /push); where the store's rows describe a newer commit it takes
// in again, and where the shared code holds a merge the store has not recorded it stops and says which, for ARCH to record
// with `merge`. Then it runs the tests once: the whole module, or the related tests found from the job's branch uses rows and
// those notice rows, or none where no running code changed. It records the run on the job's row, naming the notice rows it
// covered at their counts (POST /run; a pass deletes them where their counts are unchanged), and writes the verdict comment
// for that commit (verdict.mjs). `--provider` records a failed run as the provider's (POST /run/provider). A pull request
// that is not a job's is tested the same way by ARCH's session, and has only its verdict written.
import { needConfig, loadModules } from '../config.mjs';
import { relatedList } from '../notice/related.mjs';
import { runModules, testFiles } from '../scope.mjs';
import { writeUses } from '../usesfile.mjs';
import { ORDER, fail, git } from '../util.mjs';
import { askRun, writeVerdict } from './verdict.mjs';
import {
  describedCommit, has, holds, isWholeRow, jobRow, moduleOfBranch, noticeLine, onMerged, ownScope, pushPace, pushRows, rowKey,
  short, storeFor, tipOf,
} from './jobcommon.mjs';

const tail = (text, n = 40) => text.trimEnd().split('\n').slice(-n).join('\n');

/** test's words: `--provider <module> "<why>"` takes the word given after its module as its why (today's testrun.mjs). */
export function testArgs(a) {
  if (a.provider === undefined) return { rest: a._, provider: null };
  const say = 'say --provider <module> "<why>", once';
  if (typeof a.provider !== 'string' || !/^[a-z0-9-]+$/.test(a.provider)) fail(a.provider === true || Array.isArray(a.provider) ? say : `${a.provider} is not a module's name`);
  const order = a[ORDER];
  let at = -1;
  if (order) {
    let skip = order.filter((k) => k === '_').length - a._.length;
    let word = 0;
    for (let i = 0; i < order.length; i++) {
      if (order[i] !== '_') continue;
      if (skip > 0) { skip--; continue; }
      if (order[i - 1] === 'provider') { at = word; break; }
      word++;
    }
  } else at = a._.findIndex((w) => !/^\d+$/.test(String(w)));
  const why = at < 0 ? '' : String(a._[at] ?? '').trim();
  if (!why) fail(say);
  return { rest: a._.filter((_, i) => i !== at), provider: { module: a.provider, why } };
}

/** Merges the base's newest commit `tip` into the checkout with a plain merge commit and pushes it (today's bringBaseIn). */
function takeIn(ctx, pr, tip) {
  const cwd = ctx.root;
  const branch = pr.head.ref;
  if (holds(ctx, tip, 'HEAD')) return false;
  const who = git(['config', 'user.email'], { cwd, allowFail: true }).stdout?.trim() ? [] : ['-c', 'user.name=Claude', '-c', 'user.email=noreply@anthropic.com'];
  const m = git([...who, 'merge', '-q', '--no-ff', '--no-edit', '-m', `Merge ${pr.base.ref} into ${branch} before its tests (p4 test)`, tip], { cwd, allowFail: true });
  if (m.code !== 0) {
    git(['merge', '--abort'], { cwd, allowFail: true });
    fail(`${branch} does not merge cleanly into ${pr.base.ref}; merge ${pr.base.ref} into the branch first, resolve, push, then run test`);
  }
  pushPace(ctx);
  git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], { cwd });
  ctx.log(`${branch} lacked ${pr.base.ref}'s newest commit ${short(tip)}: merged it in and pushed ${short(git(['rev-parse', 'HEAD'], { cwd }))}; the tests run there`);
  return true;
}

/**
 * The newest shared code taken in, and, for a job, its rows sent with the shared commit taken in, until the store takes them
 * (design "Test"). Answers the head the tests run at.
 */
function takeInAndPush(ctx, pr, { st, module }) {
  if (pr.base.ref === 'main' || /^drop\//.test(pr.head.ref)) return pr.head.sha;
  let seen = null;
  for (;;) {
    const tip = tipOf(ctx, pr.base.ref);
    takeIn(ctx, pr, tip);
    const head = git(['rev-parse', 'HEAD'], { cwd: ctx.root });
    if (!st) return head;
    try {
      const out = pushRows(ctx, st, { pr: pr.number, module, head, commit: tip });
      ctx.log(out.written ? `sent ${module}'s rows that differ at ${short(head)} (${out.written} written), with the shared commit ${short(tip)}` : `${module}'s rows at ${short(head)} are in the store already, with the shared commit ${short(tip)}`);
      return head;
    } catch (e) {
      const s = describedCommit(e);
      if (!s) throw e;
      if (has(ctx, s) && s !== tip && holds(ctx, s, tip)) {
        const list = git(['rev-list', '--first-parent', '--reverse', `${s}..${tip}`], { cwd: ctx.root }).split('\n').filter(Boolean)
          .map((c) => `${short(c)} (${git(['log', '-1', '--format=%s', c], { cwd: ctx.root })})`);
        fail(`${pr.base.ref} holds ${list.length} merge(s) the store has not recorded, after ${short(s)}: ${list.join('; ')}. ARCH records them with merge; then run p4 test again`);
      }
      // the store's rows describe a newer commit than this branch took in: take in again
      const now = `${tip}\u0000${s}`;
      if (now === seen) fail(`the store's rows describe ${short(s)}, which ${pr.base.ref} at ${short(tip)} neither holds nor follows; tell ARCH`);
      seen = now;
      ctx.log(`the store's rows describe ${short(s)}, newer than ${short(tip)}: taking in again`);
    }
  }
}

/** Every page of GET /uses for the job's branch: its module's uses as the branch sees them, as a uses set's lists. */
function branchUses(st, module, pr) {
  const out = { module, uses: [], outside: [], orderFaults: [], copies: [] };
  const list = { use: 'uses', mock: 'uses', outside: 'outside', 'order-fault': 'orderFaults', copy: 'copies' };
  let after = '';
  for (;;) {
    const r = st.get('/uses', { module, line: String(pr), after });
    for (const e of r.entries) {
      const k = list[e.rows[0]?.kind];
      if (!k) continue;
      try { out[k].push(JSON.parse(e.rows[0].data)); } catch { /* a row whose data does not read names nothing */ }
    }
    if (!r.next) return out;
    after = r.next;
  }
}

/** The places an entry of the uses set names, as "<file>:<line>". */
function placesOf(v) {
  const w = Array.isArray(v?.where) ? v.where : [];
  const out = w.map((x) => (typeof x === 'string' ? x : x?.file ? `${x.file}:${x.line ?? 1}` : null)).filter(Boolean);
  if (typeof v?.file === 'string') out.push(`${v.file}:${v.line ?? 1}`);
  return out;
}

/**
 * The related tests for the notice rows (design part 2, section 7, "Which tests relate"; notice/related.mjs): the reasons are
 * the rows, each the provider's item (a row of a provider's files: the places outside the standard that name it), and the
 * told module's uses are its branch's rows in the store, written out as its uses set in the merged result read here.
 */
function relatedScope(ctx, st, pr, { module, head, rows }) {
  const uses = branchUses(st, module, pr.number);
  const named = (p, item) => (v) => v?.provider === p && typeof v.item === 'string' && (v.item === item || v.item.startsWith(`${item}.`) || v.item.startsWith(`${item}#`));
  const all = [...uses.uses, ...uses.copies, ...uses.orderFaults.filter((v) => typeof v === 'object')];
  const reasons = rows.map((r) => (r.item === '' && r.part === 'files'
    ? { module: r.provider, outside: true, places: uses.outside.filter((o) => (o.mayRefer ?? []).includes(r.provider)).flatMap(placesOf) }
    : { module: r.provider, item: r.item, places: all.filter(named(r.provider, r.item)).flatMap(placesOf) }));
  return onMerged(ctx, { baseRef: pr.base.ref, branch: pr.head.ref, head }, (dir, { base, merged }) => {
    const cfg = needConfig(dir);
    writeUses(dir, module, uses, { cfg });
    let r;
    try {
      r = relatedList({ dir, gitRoot: ctx.root, base, after: merged, module, uses: reasons });
    } catch (e) {
      return wholeOf(ctx, head, module, `the reader could not make the related list (${e.message}): the whole module`);
    }
    if (!r.files.length) return { scope: 'nothing', why: `the related list of ${rows.length} notice row(s) is empty`, modules: [] };
    return { scope: 'related', why: `${r.files.length} related test file(s) for ${rows.length} notice row(s), ${r.leftOut.length} left out`, modules: [{ name: module, files: r.files.map((f) => f.file), related: r.files, left_out: r.leftOut }] };
  });
}

/** The whole module's tests at `head`. */
function wholeOf(ctx, head, module, why) {
  const cfg = needConfig(ctx.root, head);
  const modules = loadModules(ctx.root, cfg, head);
  const m = modules.find((x) => x.name === module) || fail(`the module list at ${short(head)} does not name ${module}`);
  const all = git(['ls-tree', '-r', '--name-only', head], { cwd: ctx.root }).split('\n').filter(Boolean);
  return { scope: 'whole module', why, modules: [{ name: module, files: testFiles(all, modules, m) }] };
}

/**
 * What runs (requirement 12; design part 2, section 6): a whole-module notice runs the whole module; a told job (its only
 * work notices) runs the related tests of its notice rows; any other job runs its whole module where its own change changes
 * running code, else the related tests of the notice rows that wait, else none. A pull request that is not a job's runs each
 * module it touches whole, or none (scope.mjs decideScope).
 */
function scopeFor(ctx, st, pr, { job, module, head, rows }) {
  const own = ownScope(ctx, { baseRef: pr.base.ref, branch: pr.head.ref, head });
  if (!job) return own;
  if (rows.some(isWholeRow)) return wholeOf(ctx, head, module, 'a notice of the whole module waits');
  if (job.kind === 'told') return relatedScope(ctx, st, pr, { module, head, rows });
  if (own.scope !== 'nothing') return { ...own, why: `${job.kind} job of ${module}: ${own.why}` };
  if (rows.length) return relatedScope(ctx, st, pr, { module, head, rows });
  return own;
}

/**
 * test [<pr>] [--branch <b>] [--provider <module> "<why>"]: the pull request's tests, once, in this session's checkout at the
 * pull request's head (design "Test", above). Exit 1 on a fail, after the run and the verdict are recorded.
 */
export function testCmd(ctx, n, { runner = runModules, provider = null } = {}) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const module = moduleOfBranch(pr.head.ref);
  if (provider && provider.module === module) fail(`${provider.module} is this job's own module; --provider names the module whose change failed its tests`);
  const cwd = ctx.root;
  if (git(['status', '--porcelain'], { cwd })) fail('the checkout has changes not committed; commit first, push, then run test');
  const here = git(['rev-parse', 'HEAD'], { cwd });
  if (here !== pr.head.sha) fail(`the checkout is at ${short(here)}, but pull request ${n}'s head is ${short(pr.head.sha)}; push first (or check out the head), then run test`);
  const cfg = needConfig(ctx.root);
  const st = module && cfg.state ? storeFor(ctx) : null;
  const job = st ? (jobRow(st, n) || fail(`the store holds no open job of pull request ${n}: the job has ended`)) : null;
  if (provider && !job) fail('--provider is for a job\'s run');
  // the module's notice rows, read first: the run covers these, at these counts
  const rows = job ? job.notices : [];
  const head = takeInAndPush(ctx, pr, { st: job ? st : null, module });
  if (job?.run?.commit === head) {
    // a repeat (design section 4): the job's last run holds this commit
    const r = job.run.result;
    ctx.log(`the store holds a run at ${short(head)} already: ${r === 'provider' ? 'a fail traced to a provider' : r}; nothing is run again (commit a change to run anew)`);
    if (provider && r === 'fail') { st.post('/run/provider', { pr: String(n), commit: head }); ctx.log(`the fail at ${short(head)} is recorded as ${provider.module}'s change (${provider.why}), and not counted`); }
    writeVerdict(ctx, n, { commit: head, result: r === 'pass' ? 'pass' : 'fail' });
    if (r === 'pass') askRun(ctx, n);
    return r === 'pass' ? 0 : 1;
  }
  for (const r of rows) ctx.log(`waiting: ${noticeLine(r)}`);
  const scope = scopeFor(ctx, st, pr, { job, module, head, rows });
  ctx.log(`pull request ${n}: ${pr.head.ref} at ${short(head)}; scope: ${scope.scope}, because ${scope.why}`);
  const results = runner(cwd, scope, {
    onStart: (m) => ctx.log(`${m.name}: started, check then ${m.files.length} test file(s)`),
    onEnd: (r) => ctx.log(`${r.name}: ${r.ok ? 'passed' : 'FAILED'}${r.check.code !== 0 ? ', check found a disagreement' : ''}; ${r.code === null ? 'no test files' : `${r.passed ?? '?'} passed, ${r.failed ?? '?'} failed (exit ${r.code})`}`),
  });
  const ok = results.every((r) => r.ok);
  const result = scope.scope === 'nothing' ? 'none' : ok ? 'pass' : 'fail';
  if (job) {
    const out = st.post('/run', { pr: String(n), commit: head, pass: ok, rows: rows.map(rowKey) });
    ctx.log(`run recorded in the store: ${ok ? 'pass' : 'fail'} at ${short(head)}${ok ? `, covering ${rows.length} notice row(s)${out.deleted != null ? ` (${out.deleted} deleted)` : ''}` : ''}`);
    if (!ok && provider) { st.post('/run/provider', { pr: String(n), commit: head }); ctx.log(`the fail is recorded as ${provider.module}'s change (${provider.why}), and not counted`); }
  }
  if (ok && provider) ctx.log('the tests passed, so --provider marks nothing');
  writeVerdict(ctx, n, { commit: head, result });
  if (!ok) {
    for (const r of results.filter((x) => !x.ok)) {
      ctx.log(`== ${r.name} failed; the last lines of its output:`);
      if (r.check.code !== 0) ctx.log(tail(r.check.out));
      if (r.code !== null && r.code !== 0) ctx.log(tail(r.out));
    }
    return 1;
  }
  askRun(ctx, n);
  return 0;
}
