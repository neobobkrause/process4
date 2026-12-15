// p4 test on a product's store (the design of 14 December 2026, section 3, "Test"; requirements 7, 12, 13, 14, 25, 32, 33 of
// process/build-management-design.md). In the session that owns the work, once: it takes in the newest shared code and
// pushes; the push sends the branch's rows with the shared commit it took in, and the store compares that commit with the one
// its rows describe (POST /push) and, taking it, answers the module's notice rows as they stand in that same step; where the store's rows describe a newer commit it takes
// in again, and where the shared code holds a merge the store has not recorded it stops and says which, for ARCH to record
// with `merge`. Then it runs the tests once: the whole module, or the related tests found from the job's branch uses rows and
// those notice rows, or none where no running code changed. It records the run on the job's row, naming the notice rows it
// covered at their counts (POST /run; a pass deletes them where their counts are unchanged), and writes the verdict comment
// for that commit (verdict.mjs). `--provider` records a failed run as the provider's (POST /run/provider). A pull request
// that is not a job's is tested the same way by ARCH's session; in a product the store keeps its last run (POST /pr-run, his
// "10. as recommended" of 15 December 2026: "we don't rerun tests that might have already passed"): a run at the same commit
// is a repeat, and nothing runs.
import { loadConfig } from '../config.mjs';
import { runModules } from '../scope.mjs';
import { storeFor } from '../store.mjs';
import { ORDER, fail, git } from '../util.mjs';
import { askRun, writeVerdict } from './verdict.mjs';
import {
  covers, describedCommit, filledAt, holds, isWholeRow, jobRow, moduleOfBranch, noticeLine, onMerged, ownScope, pushPace, pushRows, rowKey, short,
} from './jobcommon.mjs';
import { relatedScope, takeIn, wholeOf } from './takein.mjs';

const tail = (text, n = 40) => text.trimEnd().split('\n').slice(-n).join('\n');

/** test's words: `--provider <module> "<why>"` takes the word given after its module as its why. */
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

/**
 * The newest shared code taken in (takein.mjs takeIn), in a job's own way: the base's newest commit merged into the checkout
 * with a plain merge commit and pushed (today's bringBaseIn); for a job, its rows then sent with the shared commit taken in
 * (POST /push), which the store compares with the commit its rows describe (design "Test"). Answers the head the tests run at
 * and the shared tip taken in.
 */
function takeInAndPush(ctx, pr, { st, module }) {
  if (pr.base.ref === 'main' || /^drop\//.test(pr.head.ref)) return { head: pr.head.sha, tip: null, notices: null };
  const cwd = ctx.root;
  const branch = pr.head.ref;
  const into = (tip) => {
    if (holds(ctx, tip, 'HEAD')) return;
    const who = git(['config', 'user.email'], { cwd, allowFail: true }).stdout?.trim() ? [] : ['-c', 'user.name=Claude', '-c', 'user.email=noreply@anthropic.com'];
    const m = git([...who, 'merge', '-q', '--no-ff', '--no-edit', '-m', `Merge ${pr.base.ref} into ${branch} before its tests (p4 test)`, tip], { cwd, allowFail: true });
    if (m.code !== 0) {
      git(['merge', '--abort'], { cwd, allowFail: true });
      fail(`${branch} does not merge cleanly into ${pr.base.ref}; merge ${pr.base.ref} into the branch first, resolve, push, then run test`);
    }
    pushPace(ctx);
    git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], { cwd });
    ctx.log(`${branch} lacked ${pr.base.ref}'s newest commit ${short(tip)}: merged it in and pushed ${short(git(['rev-parse', 'HEAD'], { cwd }))}; the tests run there`);
  };
  let notices = null;
  const compare = (tip) => {
    if (!st) return null;
    const head = git(['rev-parse', 'HEAD'], { cwd });
    try {
      const out = pushRows(ctx, st, { pr: pr.number, module, head, commit: tip });
      ctx.log(out.written ? `sent ${module}'s rows that differ at ${short(head)} (${out.written} written), with the shared commit ${short(tip)}` : `${module}'s rows at ${short(head)} are in the store already, with the shared commit ${short(tip)}`);
      notices = out.notices ?? null;
      return null;
    } catch (e) {
      const s = describedCommit(e);
      if (!s) throw e;
      return s;
    }
  };
  const tip = takeIn(ctx, { base: pr.base.ref, into, compare });
  return { head: git(['rev-parse', 'HEAD'], { cwd }), tip, notices };
}

/**
 * What runs (requirement 12; design part 2, section 6): a whole-module notice runs the whole module; a told job (its only
 * work notices) runs the related tests of its notice rows; any other job runs its whole module where its own change changes
 * running code, else the related tests of the notice rows that wait, else none. A pull request that is not a job's runs each
 * module it touches whole, or none (scope.mjs decideScope).
 */
function scopeFor(ctx, st, pr, { job, module, head, tip, rows }) {
  const own = ownScope(ctx, { baseRef: pr.base.ref, branch: pr.head.ref, head });
  if (!job) return own;
  const related = () => relatedScope(ctx, st, { module, rows, line: String(pr.number), at: head, base: tip ?? head });
  if (rows.some(isWholeRow)) return wholeOf(ctx, head, module, 'a notice of the whole module waits');
  if (job.kind === 'told') return related();
  if (own.scope !== 'nothing') return { ...own, why: `${job.kind} job of ${module}: ${own.why}` };
  if (rows.length) return related();
  return own;
}

/**
 * After a failed run (design "Told": "a fail gives it the change to make"; for a job the store has set it not ready in the
 * same step): a pull request marked ready, a job's or not, goes back to draft, so GitHub merges nothing on a check that
 * passed before the fail; `ready` marks it again after a pass. Nothing is stored.
 */
function toDraft(ctx, n, job) {
  const now = ctx.gh.getPR(ctx.slug, n);
  if (!now || now.state !== 'open' || now.draft !== false) return;
  ctx.gh.convertToDraft(ctx.slug, n);
  ctx.log(`pull request ${n} is put back to draft${job ? ': the store holds the job not ready' : ''}; after a pass, p4 ready marks it ready again`);
}

/**
 * What `--provider` recorded (POST /run/provider's answer): the fail taken off the module's count, and, where the count stays
 * at three or more, that the design question of its third failed run still holds the job blocked (requirement 7).
 */
function providerSaid(ctx, out, { module, provider, head = null }) {
  ctx.log(`the fail${head ? ` at ${short(head)}` : ''} is recorded as ${provider.module}'s change (${provider.why}), and not counted; ${module} has ${out.fails} failed run(s) counted`);
  if (out.question) ctx.log(`${module}'s count is still three or more: the store holds this job blocked by its module's third failed run, a design question for ARCH; it ends with question settle, with the merge of ${module}'s job, or where a run recorded as a provider's takes the count under three`);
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
  // a product's store; Process4's own repository (no process.json) has none
  const st = module || loadConfig(ctx.root) ? storeFor(ctx) : null;
  const job = module ? (jobRow(st, n) || fail(`the store holds no open job of pull request ${n}: the job has ended`)) : null;
  if (provider && !job) fail('--provider is for a job\'s run');
  // a pull request that is not a job's, in a product: its run is kept in the store, which keeps none before the fill
  if (!job && st) filledAt(st);
  // the module's notice rows as the store answered them in the same step that took the push with the shared commit taken in:
  // every row written up to that commit, at its count; the run covers these (design "Test")
  const { head, tip, notices } = takeInAndPush(ctx, pr, { st: job ? st : null, module });
  const rows = job ? (notices ?? job.notices) : [];
  // a repeat (design section 4: "the job's last run holds that commit"): its last run is at this commit, and is a fail (never
  // run again over) or covered every notice row this run would cover. A notice that reached the module after a pass at the same
  // head (a pull request into main takes nothing in) makes a new run: "its earlier pass no longer counts" (requirement 25)
  const repeat = job?.run?.commit === head && (job.run.result === 'fail' || job.run.result === 'provider' || rows.every((r) => covers(job.run, r)));
  // a pull request that is not a job's: its last run at this commit is a repeat; nothing runs and its verdict is not rewritten.
  // After a pass or none, GitHub is asked for a run as after a pass (a ready pull request), so a failing check left at this
  // head does not need a new commit
  const held = !job && st ? st.get('/pr-run', { pr: String(n) }).run : null;
  if (held?.commit === head) {
    ctx.log(`the store holds a run of pull request ${n} at ${short(head)} already: ${held.result}; nothing is run again and its verdict is not rewritten (commit a change to run anew)`);
    if (held.result === 'fail') return 1;
    askRun(ctx, n);
    return 0;
  }
  if (repeat) {
    const r = job.run.result;
    const passed = r === 'pass' || r === 'none';
    ctx.log(`the store holds a run at ${short(head)} already: ${r === 'provider' ? 'a fail traced to a provider' : r}; nothing is run again (commit a change to run anew)`);
    if (provider && r === 'fail') providerSaid(ctx, st.post('/run/provider', { pr: String(n), commit: head }), { module, provider, head });
    writeVerdict(ctx, n, { commit: head, result: passed ? r : 'fail' });
    if (passed) askRun(ctx, n); else toDraft(ctx, n, job);
    return passed ? 0 : 1;
  }
  for (const r of rows) ctx.log(`waiting: ${noticeLine(r)}`);
  const scope = scopeFor(ctx, st, pr, { job, module, head, tip, rows });
  ctx.log(`pull request ${n}: ${pr.head.ref} at ${short(head)}; scope: ${scope.scope}, because ${scope.why}`);
  const results = runner(cwd, scope, {
    onStart: (m) => ctx.log(`${m.name}: started, check then ${m.files.length} test file(s)`),
    onEnd: (r) => ctx.log(`${r.name}: ${r.ok ? 'passed' : 'FAILED'}${r.check.code !== 0 ? ', check found a disagreement' : ''}; ${r.code === null ? 'no test files' : `${r.passed ?? '?'} passed, ${r.failed ?? '?'} failed (exit ${r.code})`}`),
  });
  const ok = results.every((r) => r.ok);
  const result = scope.scope === 'nothing' ? 'none' : ok ? 'pass' : 'fail';
  if (job) {
    const out = st.post('/run', { pr: String(n), commit: head, pass: ok, rows: rows.map(rowKey), ...(result === 'none' ? { none: true } : {}) });
    ctx.log(`run recorded in the store: ${result} at ${short(head)}${ok ? `, covering ${rows.length} notice row(s)${out.deleted != null ? ` (${out.deleted} deleted)` : ''}` : ''}`);
    if (!ok && provider) providerSaid(ctx, st.post('/run/provider', { pr: String(n), commit: head }), { module, provider });
    // design/04 l.41: at the module's third failed run its job is blocked as a design question, its slot freed
    if (!ok && !provider && out.question) ctx.log(`${module} has failed ${out.fails} runs: the store records this job blocked by its module's third failed run, its slot freed; ARCH takes it as a design question; that block ends with question settle, with the merge of ${module}'s job, or where a run recorded as a provider's takes the count under three (a block on a provider, or its end, does not end it)`);
  }
  if (ok && provider) ctx.log('the tests passed, so --provider marks nothing');
  // a pull request that is not a job's: its run recorded in the store first (design section 5: the same command writes both)
  if (!job && st) { st.post('/pr-run', { pr: String(n), commit: head, result }); ctx.log(`run recorded in the store: ${result} at ${short(head)}`); }
  writeVerdict(ctx, n, { commit: head, result });
  if (!ok) {
    // "a fail gives it the change to make": the store holds a job not ready, and the pull request, a job's or not, goes back
    // to draft, so a check that passed at this head before cannot merge it
    toDraft(ctx, n, job);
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

/**
 * related <pr>: lists the job's related test files for its notice rows (requirement 25; the job's text, rule 6), as `p4 test`
 * chooses them, on the merged result of its head into its base's newest commit, each with the rule that put it there, and the
 * files left out; runs nothing.
 */
export function relatedCmd(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const module = moduleOfBranch(pr.head.ref) || fail(`pull request ${n} is not a job's (its branch is ${pr.head.ref})`);
  const st = storeFor(ctx);
  const job = jobRow(st, n) || fail(`the store holds no open job of pull request ${n}: the job has ended`);
  for (const r of job.notices) ctx.log(`waiting: ${noticeLine(r)}`);
  if (!job.notices.length) { ctx.log(`no notice waits for ${module}: there is no related list`); return 0; }
  // the job's branch rows where it has pushed, else its module's current rows, as the store's readers take them
  const own = st.get('/rows', { module, line: String(n) });
  const line = own.uses.length || own.interface.length ? String(n) : '';
  const scope = onMerged(ctx, { baseRef: pr.base.ref, branch: pr.head.ref, head: pr.head.sha }, (_, { base, merged }) => relatedScope(ctx, st, { module, rows: job.notices, line, at: merged, base }));
  ctx.log(`related tests of ${module} for pull request ${n}: ${scope.scope}, because ${scope.why}`);
  const m = scope.modules[0];
  for (const f of m?.related ?? (m?.files ?? []).map((file) => ({ file, reasons: [] }))) ctx.log(`  ${f.file}${f.reasons.length ? `: ${f.reasons.join('; ')}` : ''}`);
  if (m?.left_out) ctx.log(`  left out: ${m.left_out.join(', ') || 'none'}`);
  return 0;
}
