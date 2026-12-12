// Tests once, in the job (design part 2, section 6; build text 1, section 5; build text 5, section 5). `p4 test` runs a pull
// request's tests in the session that owns the work and writes the test record; `ready` marks ready only where the
// record stands, or where nothing needs one; GitHub's required run (`run verdict`) runs no test and only reads the
// record. The scope is decided as the required run decided it before: on GitHub's merge of the pull request's head
// into its base's newest commit.
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, requiredCheck } from './config.mjs';
import { isUsesPath, usesPath } from './usesfile.mjs';
import { block } from './github.mjs';
import { JOB, jobBlockOf, jobRecordOf } from './round.mjs';
import { pushPace } from './commands.mjs';
import { writeUsesFiles } from './usescmd.mjs';
import { storeMode } from './usesread.mjs';
import { DROP, decideScope, runModules } from './scope.mjs';
import { TEST_MARK, noticeSeq, recordNeed, recordStands, testRecordOf } from './testrecord.mjs';
import { sendBranchUses, sendHead, sendJobEvent, testsBody, testsInstance } from './jobevents.mjs';
import { jobView, withReasons } from './noticestore.mjs';
import { ORDER, fail, git } from './util.mjs';

const short = (sha) => String(sha).slice(0, 10);
const utc = (ms) => new Date(ms).toISOString().replace(/:\d\d(\.\d+)?Z$/, 'Z');

/**
 * Whether two commits differ only in a module's uses file (design part 2, section 6: a test record stands for a later
 * head that differs from its commit only there): the job's module, named by its branch; for a pull request that is not
 * a job's, only in uses files. False where either commit cannot be read here.
 */
export function usesOnly(root, branch) {
  const module = branch?.match(JOB)?.[1] ?? null;
  return (from, to) => {
    if (!/^[0-9a-f]{40}$/.test(from || '') || !/^[0-9a-f]{40}$/.test(to || '')) return false;
    const d = git(['diff', '--name-only', '--no-renames', from, to], { cwd: root, allowFail: true });
    if (d.code !== 0) return false;
    const files = d.stdout.split('\n').filter(Boolean);
    const cfg = loadConfig(root, to) ?? loadConfig(root);
    if (!cfg || !files.length) return false;
    return files.every((f) => (module ? f === usesPath(cfg, module) : isUsesPath(cfg, f)) || (f === 'process.json' && versionOnly(root, from, to)));
  };
}

// Whether process.json differs between two commits only in the process version it names (`process`): a version move
// changes no module's code or tests, so a pass recorded before it stands (the owner's "Decision: A, and trial B", 7 Dec
// 2026). Any other change to the process config, or one that cannot be read, is a difference.
function versionOnly(root, from, to) {
  const at = (c) => { const r = git(['show', `${c}:process.json`], { cwd: root, allowFail: true }); try { return r.code === 0 ? JSON.parse(r.stdout) : null; } catch { return null; } };
  const a = at(from), b = at(to);
  if (!a || !b) return false;
  const { process: _a, ...ra } = a;
  const { process: _b, ...rb } = b;
  return JSON.stringify(ra) === JSON.stringify(rb);
}

/**
 * A pull request's job block (ARCH's), the job's record (the job's) and its test record, from one read of its comments; the
 * block with the notices the store counts for the job, where it counts them (noticestore.mjs jobView), unless `view` is false.
 */
export function recordsOf(ctx, n, { view = true } = {}) {
  const comments = ctx.gh.comments(ctx.slug, n);
  const block = jobBlockOf(comments)?.data || null;
  return { jobBlock: view ? jobView(ctx, n, block) : block, jobRecord: jobRecordOf(comments)?.data || null, record: testRecordOf(comments) };
}

/**
 * The scope of a pull request, as the required run decides it: GitHub's merge of its head into its base's newest
 * commit, made with git merge-tree and checked out into a temporary worktree that is removed after. Draft-ness does
 * not count. A pull request into main runs nothing without any merge (the process repository's own case).
 * `related: false` judges a told job as needing its record, as the verdict does.
 */
export function scopeForPR(ctx, pr, { jobBlock = null, related = true } = {}) {
  const baseRef = pr.base.ref;
  const branch = pr.head.ref;
  if (baseRef === 'main') return { scope: 'nothing', why: 'the pull request is into the main branch', config_from: 'not read', modules: [] };
  const cwd = ctx.root;
  git(['fetch', '-q', 'origin', `refs/heads/${baseRef}`], { cwd });
  const baseTip = git(['rev-parse', 'FETCH_HEAD'], { cwd });
  const head = pr.head.sha;
  if (git(['cat-file', '-e', `${head}^{commit}`], { cwd, allowFail: true }).code !== 0) git(['fetch', '-q', 'origin', `refs/heads/${branch}`], { cwd });
  // A drop's pull request is judged against main as GitHub's run holds it (origin/main).
  if (DROP.test(branch)) git(['fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main'], { cwd, allowFail: true });
  const m = git(['merge-tree', '--write-tree', baseTip, head], { cwd, allowFail: true });
  if (m.code !== 0) fail(`${branch} does not merge cleanly into ${baseRef}; merge ${baseRef} into the branch first`);
  const merged = git(['commit-tree', m.stdout.split('\n')[0].trim(), '-p', baseTip, '-p', head, '-m', `merged result of pull request ${pr.number}`], { cwd });
  const dir = join(mkdtempSync(join(tmpdir(), 'p4-merged-')), 'tree');
  git(['worktree', 'add', '-q', '--detach', dir, merged], { cwd });
  try {
    return { ...decideScope(dir, { base: baseTip, baseRef, branch, draft: false, jobBlock, related, ctx }), base: baseTip, merged };
  } finally {
    git(['worktree', 'remove', '--force', dir], { cwd, allowFail: true });
    rmSync(join(dir, '..'), { recursive: true, force: true });
    git(['worktree', 'prune'], { cwd, allowFail: true });
  }
}

// The test record, written once on the pull request and rewritten in place.
function writeTestRecord(ctx, n, data, words) {
  const body = block(TEST_MARK, data, words);
  const had = testRecordOf(ctx.gh.comments(ctx.slug, n));
  if (had) ctx.gh.editComment(ctx.slug, had.id, body); else ctx.gh.addComment(ctx.slug, n, body);
}

// The required check's runs on a head, newest first.
export function requiredRuns(ctx, head) {
  const required = requiredCheck(ctx.root);
  return (ctx.gh.runsForHead(ctx.slug, head) || []).filter((r) => r.name === required)
    .sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)) || (y.id - x.id));
}

// A ready pull request whose head has no run of the required check at all has nothing to re-run, and GitHub merges it only
// on one ("Required status check ... is expected"): it is put to draft and marked ready again, so that the ready_for_review
// event starts the run, which reads the test record and runs no test. The store's facts are untouched (its ready mark is
// sticky, at the same head). Used by `ready` on a ready pull request and by `test` after a pass (askRerun).
export function startRequiredRun(ctx, n, head) {
  const required = requiredCheck(ctx.root);
  ctx.gh.convertToDraft(ctx.slug, n);
  ctx.gh.markReady(ctx.slug, n);
  ctx.log(`no ${required} run on ${short(head)}: put pull request ${n} to draft and marked it ready again, so GitHub starts ${required}, which reads the test record and runs no test`);
}

// After a pass on a pull request that is not a draft, the newest required run on the head is run again, so that a run
// which started before the record was written reads it; where there is none, one is started (startRequiredRun). A run that
// has passed already is left; a refusal (a run still going) is said and passed over.
function askRerun(ctx, n, head) {
  const required = requiredCheck(ctx.root);
  const r = requiredRuns(ctx, head)[0];
  if (!r) { startRequiredRun(ctx, n, head); return; }
  if (r.status === 'completed' && r.conclusion === 'success') { ctx.log(`the newest ${required} run on ${short(head)} has passed already: ${r.html_url}`); return; }
  if (ctx.gh.rerunRun(ctx.slug, r.id)) ctx.log(`asked GitHub to run ${required} again on ${short(head)}: ${r.html_url}`);
  else ctx.log(`GitHub refused to run ${required} again on ${short(head)} (${r.status}${r.conclusion ? `, ${r.conclusion}` : ''}); run results, and ask again when it ends: ${r.html_url}`);
}

const tail = (text, n = 40) => text.trimEnd().split('\n').slice(-n).join('\n');

/**
 * Before the tests run, the branch takes in its base's newest commit (design part 2, section 3): where the
 * base holds commits the head lacks, the base is merged into the checkout with a plain merge commit, never a rebase,
 * and pushed, so the tests run on code that holds what the base already holds. Where the two do not merge cleanly,
 * nothing is changed and nothing runs. A pull request into main, and a drop's, are left as they are. Returns the head.
 */
export function bringBaseIn(ctx, pr) {
  const cwd = ctx.root;
  const baseRef = pr.base.ref;
  const branch = pr.head.ref;
  if (baseRef === 'main' || DROP.test(branch)) return pr.head.sha;
  git(['fetch', '-q', 'origin', `refs/heads/${baseRef}`], { cwd });
  const baseTip = git(['rev-parse', 'FETCH_HEAD'], { cwd });
  if (git(['merge-base', '--is-ancestor', baseTip, 'HEAD'], { cwd, allowFail: true }).code === 0) return pr.head.sha;
  const who = git(['config', 'user.email'], { cwd, allowFail: true }).stdout?.trim()
    ? [] : ['-c', 'user.name=Claude', '-c', 'user.email=noreply@anthropic.com'];
  const m = git([...who, 'merge', '-q', '--no-ff', '--no-edit', '-m', `Merge ${baseRef} into ${branch} before its tests (p4 test)`, baseTip], { cwd, allowFail: true });
  if (m.code !== 0) {
    git(['merge', '--abort'], { cwd, allowFail: true });
    fail(`${branch} does not merge cleanly into ${baseRef}; merge ${baseRef} into the branch first, resolve, push, then run test`);
  }
  // pushed as push pushes it, uses file and all (build text 1b, command 27)
  writeUsesFiles(ctx, branch, { job: branch.match(JOB)?.[1] ?? null, base: baseTip });
  pushPace(ctx);
  git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], { cwd });
  const head = git(['rev-parse', 'HEAD'], { cwd });
  ctx.log(`${branch} lacked ${baseRef}'s newest commit ${short(baseTip)}: merged it in and pushed ${short(head)}; the tests run there`);
  return head;
}

/**
 * The uses data out of GitHub, part 3: the branch's uses sets at the head the tests run on (one run per head), where the store
 * takes a branch's sets (jobevents.mjs sendBranchUses; a no-op elsewhere): the job's own module, and each module whose uses
 * file the branch changes against its base (as `push` and the base merged in above wrote them). Sent before the tests run, so
 * a store that does not record them fails the command before the run (decision 6); a re-run sends nothing it holds already.
 */
function sendTestedUses(ctx, pr, head, baseTip) {
  // in store mode push, and the base merged in above, sent the branch's sets as they computed them; no uses file is ever in
  // the diff (moot)
  if (storeMode(ctx)) return;
  const branch = pr.head.ref;
  const cfg = loadConfig(ctx.root, head) ?? loadConfig(ctx.root);
  if (!cfg) return;
  const own = branch.match(JOB)?.[1];
  const d = baseTip ? git(['diff', '--name-only', '--no-renames', `${baseTip}...${head}`], { cwd: ctx.root, allowFail: true }) : null;
  const changed = (d?.code === 0 ? d.stdout.split('\n') : []).filter((f) => isUsesPath(cfg, f)).map((f) => f.slice(f.lastIndexOf('/') + 1, -'.uses.json'.length));
  const modules = [...new Set([...(own ? [own] : []), ...changed])].filter((m) => /^[a-z0-9-]+$/.test(m));
  sendBranchUses(ctx, { branch, head, modules }, { did: head !== pr.head.sha ? `pushed ${short(head)} to ${branch}` : null });
}

/**
 * test's words: `--provider <module> "<why>"` (the owner's decision of 7 Dec 2026, item 4) takes the word given after its
 * module as its why; the rest name the pull request. Returns { rest, provider: { module, why } | null }.
 */
export function testArgs(a) {
  if (a.provider === undefined) return { rest: a._, provider: null };
  const say = 'say --provider <module> "<why>", once';
  if (typeof a.provider !== 'string' || !/^[a-z0-9-]+$/.test(a.provider)) fail(a.provider === true || Array.isArray(a.provider) ? say : `${a.provider} is not a module's name`);
  const order = a[ORDER];
  let at = -1;
  if (order) {
    let skip = order.filter((k) => k === '_').length - a._.length; // the command's own words, no longer among a._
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
 * test [<pr>] [--provider <module> "<why>"]: the pull request's tests, in this session's checkout at the pull request's
 * head commit, brought up to its base's newest commit first, then the test record. Exit 1 on a fail, after the record is
 * written. With `provider`, a fail is recorded as that module's (cause `provider`, with the module and why) and is not
 * counted in `fails_total` (design part 4, section 10); a pass is recorded as any pass.
 */
export function testCmd(ctx, n, { runner = runModules, provider = null } = {}) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (provider && provider.module === pr.head?.ref?.match(JOB)?.[1]) fail(`${provider.module} is this job's own module; --provider names the module whose change failed its tests`);
  const cwd = ctx.root;
  if (git(['status', '--porcelain'], { cwd })) fail('the checkout has changes not committed; commit first, push, then run test');
  const here = git(['rev-parse', 'HEAD'], { cwd });
  if (here !== pr.head.sha) fail(`the checkout is at ${short(here)}, but pull request ${n}'s head is ${short(pr.head.sha)}; push first (or check out the head), then run test`);
  // A re-run (decision 6): a job's last run is sent to the store first, under its own key. Where the store takes it (it
  // lacked it: the run that wrote it could not record it) and it is the head's, that was the re-run: nothing runs. A
  // duplicate goes on to run the tests. With the store not answering, this fails before anything is pushed or written.
  const last = JOB.test(pr.head?.ref || '') ? testRecordOf(ctx.gh.comments(ctx.slug, n))?.data : null;
  if (last?.commit && last.result) {
    const r = sendJobEvent(ctx, 'tests', n, testsBody(n, last), { extra: testsInstance(last) });
    if (r.sent && !r.duplicate && last.commit === pr.head.sha) {
      sendHead(ctx, n, last.commit); // the head the run was at, which the first run may not have recorded (part 2)
      ctx.log(`the test record on pull request ${n} (${last.result} at ${short(last.commit)}, written ${last.written}) was not in the store; it is recorded now, and nothing was run (run test again to run the tests anew)`);
      if (last.result !== 'pass') return 1;
      if (ctx.gh.getPR(ctx.slug, n)?.draft !== true) askRerun(ctx, n, last.commit);
      return 0;
    }
  }
  const head = bringBaseIn(ctx, pr);
  const at = { ...pr, head: { ...pr.head, sha: head } };
  const { jobBlock } = recordsOf(ctx, n);
  const seq = noticeSeq(jobBlock);
  // a told job's reasons the block names in the store are put in (noticestore.mjs), so the related tests are chosen from them
  const scope = scopeForPR(ctx, at, { jobBlock: jobBlock?.kind === 'told' ? withReasons(ctx, jobBlock) : jobBlock });
  ctx.log(`pull request ${n}: ${pr.head.ref} at ${short(head)}${scope.base ? `, merged into ${pr.base.ref} at ${short(scope.base)}` : ` into ${pr.base.ref}`}`);
  ctx.log(`scope: ${scope.scope}, because ${scope.why}`);
  sendTestedUses(ctx, pr, head, scope.base);
  const results = runner(cwd, scope, {
    onStart: (m) => ctx.log(`${m.name}: started, check then ${m.files.length} test file(s)`),
    onEnd: (r) => ctx.log(`${r.name}: ${r.ok ? 'passed' : 'FAILED'}${r.check.code !== 0 ? ', check found a disagreement' : ''}; ${r.code === null ? 'no test files' : `${r.passed ?? '?'} passed, ${r.failed ?? '?'} failed (exit ${r.code})`}`),
  });
  const ok = results.every((r) => r.ok);
  const sum = (k) => results.reduce((t, r) => t + (Number(r[k]) || 0), 0);
  // In a failed module, a check's disagreement counts as one failure, and a test command that failed with no count as one.
  const failed = results.filter((r) => !r.ok).reduce((t, r) => t + Math.max(1, (Number(r.failed) || 0) + (r.check.code !== 0 ? 1 : 0)), 0);
  const prev = last ?? testRecordOf(ctx.gh.comments(ctx.slug, n))?.data;
  const theirs = !ok && provider; // a fail the job traces to a provider's change: the provider's, not counted
  const data = {
    commit: head, notice_seq: seq, scope: scope.scope, why: scope.why,
    modules: scope.modules.map((m) => m.name), files: scope.modules.flatMap((m) => m.files), passed: sum('passed'), failed,
    result: ok ? 'pass' : 'fail', fails_total: (Number(prev?.fails_total) || 0) + (ok || theirs ? 0 : 1),
    cause: theirs ? 'provider' : 'unknown', ...(theirs ? { provider: { module: provider.module, why: provider.why } } : {}), written: utc(ctx.nowMs()),
    // the run's own id (the store decides, part 3): its fact's key names this run, not its minute (jobevents.mjs testsInstance)
    run: randomUUID().replace(/-/g, '').slice(0, 16),
  };
  writeTestRecord(ctx, n, data, `Written by p4 test in the session that ran the tests. GitHub's required run reads it and runs none.`);
  ctx.log(`test record written on pull request ${n}: ${data.result} at ${short(head)}, ${data.passed} passed, ${data.failed} failed${theirs ? `, recorded as ${provider.module}'s change and not counted` : ''}, ${data.fails_total} failed run(s) in all`);
  if (provider && ok) ctx.log(`the tests passed, so --provider marks nothing`);
  // The job's test run in the store where one is configured (a no-op otherwise; not recorded, the command fails: decision 6).
  // Only a job's pull request is a job; a pull request ARCH tests that is not a job's is no job, so it sends nothing. The
  // key's extra names the run by its id (jobevents.mjs testsInstance), matching `state import`, so every run is its own.
  // The head the run was at goes first (the store decides, part 2: a pass stands only at the job's current head), the
  // base merged in above included.
  if (JOB.test(pr.head?.ref || '')) {
    const did = `wrote the test record (${data.result}) on pull request ${n}`;
    sendHead(ctx, n, head, { did });
    sendJobEvent(ctx, 'tests', n, testsBody(n, data), { extra: testsInstance(data), did });
  }
  if (!ok) {
    for (const r of results.filter((x) => !x.ok)) {
      ctx.log(`== ${r.name} failed; the last lines of its output:`);
      if (r.check.code !== 0) ctx.log(tail(r.check.out));
      if (r.code !== null && r.code !== 0) ctx.log(tail(r.out));
    }
    return 1;
  }
  // A draft cannot merge, and leaves draft only by `ready`, whose ready_for_review event starts a required run that reads
  // the record when it runs (shims/module-tests.yml): no run is asked for again (the owner's decision K1). Read after the
  // record is written, so a pull request marked ready meanwhile is asked for as before.
  if (ctx.gh.getPR(ctx.slug, n)?.draft === true) ctx.log(`pull request ${n} is a draft: ready asks for the required run, which reads this record`);
  else askRerun(ctx, n, head);
  return 0;
}

/**
 * run verdict: on GitHub's machines, the required run's one job. It runs no test: it passes where the pull request
 * needs no test record (recordNeed), or where the record stands for the head; it fails otherwise. A draft cannot
 * merge, so it is judged without its notices: a draft whose scope is nothing passes at once (build text 1, section 5,
 * step 2). It reads the three comments of a job's pull request, each with its one writer: the job block (ARCH's), the
 * job's record (the job's: which notices need no change, and a told job's `nothing_to_change`) and the test record
 * (build text 1, section 5; build text 5, section 5). Writes the step summary.
 */
export function verdict(root, { base, baseRef, branch, draft, head, jobBlock, jobRecord = null, record, log = console.log, summary = process.env.GITHUB_STEP_SUMMARY }) {
  const s = decideScope(root, { base, baseRef, branch, draft, jobBlock, related: false });
  const lines = [`## module-tests`, '', `Scope: **${s.scope}**, because ${s.why}. Config read from ${s.config_from}.`, ''];
  let ok;
  let why;
  if (!recordNeed(s, draft ? null : jobBlock, draft ? null : jobRecord).needed) { ok = true; why = 'nothing needs a test record: passed at once'; }
  else {
    const st = recordStands(record, head, jobBlock, { usesOnly: usesOnly(root, branch), jobRecord });
    ok = st.ok;
    why = st.ok || record ? st.why : `no pass recorded for ${head}; run p4 test`;
    if (record) lines.push(`Test record: ${record.result} at ${short(record.commit)}, ${record.passed} passed, ${record.failed} failed, scope ${record.scope}, written ${record.written}.`, '');
  }
  lines.push(`${ok ? 'Passed' : 'Failed'}: ${why}.`);
  if (summary) appendFileSync(summary, lines.join('\n') + '\n');
  log(lines.join('\n'));
  return ok ? 0 : fail(why);
}
