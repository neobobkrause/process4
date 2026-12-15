// The pull-request commands of Process4's own repository, which has no process.json and no store (the store and notice design
// of 14 December 2026, section 5: "Process4's own repository has no store; its three records stay on its GitHub issue and
// that code stays"; process/research/store-build-layout-15dec.md, section 3). PROCESS's work branches go into the default
// branch; the required check is `tool-tests`, which reads the self-test record (selftest.mjs) and runs no test of its own.
import { intoBranch, currentBranch, pushHead, WORKING } from '../branch.mjs';
import { requiredCheck } from '../config.mjs';
import { Fail, fail } from '../util.mjs';

const CANCELLED = ['cancelled', 'skipped'];
const short = (sha) => String(sha ?? '').slice(0, 10);

/** The required check's runs on a head commit, newest first (GitHub's record of workflow runs). */
export function requiredRuns(ctx, head) {
  const required = requiredCheck(ctx.root);
  return (ctx.gh.runsForHead(ctx.slug, head) || []).filter((r) => r.name === required)
    .sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)) || (y.id - x.id));
}

/** push: the current working branch pushed, never forced, through the pacer. */
export function push(ctx) {
  const name = currentBranch(ctx.root);
  if (!WORKING.test(name) || name === 'main') fail(`${name} is not a working branch; push only job/, work/ and drop/ branches`);
  pushHead(ctx, name);
  return 0;
}

/** open --title "<t>" [--into-main | --into <branch>] [--branch <b>]: a draft pull request of the branch, or the open one printed. */
export function open(ctx, a = {}) {
  const name = typeof a.branch === 'string' ? a.branch : currentBranch(ctx.root);
  const had = ctx.gh.prForBranch(ctx.slug, name);
  if (had) { ctx.log(`pull request ${had.number}: ${had.html_url}`); return 0; }
  if (typeof a.title !== 'string') fail('say --title "<title>"');
  const base = a['into-main'] ? 'main' : intoBranch(ctx, null, a.into);
  const pr = ctx.gh.createPR(ctx.slug, { head: name, base, title: a.title, body: `Opened by the Process4 tool from ${name}.`, draft: true });
  ctx.log(`pull request ${pr.number}: ${pr.html_url}`);
  return 0;
}

/**
 * ready <pr>: marks the pull request ready, which starts its required run (it reads the self-test record). Ready already: where
 * its head has no run of the required check, it is put to draft and marked ready again, so GitHub starts one.
 */
export function ready(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (pr.merged_at) { ctx.log(`pull request ${n} is merged; there is nothing to mark ready`); return 0; }
  if (pr.state === 'closed') { ctx.log(`pull request ${n} is closed; there is nothing to mark ready`); return 0; }
  const required = requiredCheck(ctx.root);
  if (pr.draft === false) {
    const run = requiredRuns(ctx, pr.head.sha)[0];
    if (run) { ctx.log(`pull request ${n} is ready already; nothing marked (${required} on ${short(pr.head.sha)} is ${run.status}${run.conclusion ? `, ${run.conclusion}` : ''}: ${run.html_url})`); return 0; }
    ctx.gh.convertToDraft(ctx.slug, n);
    ctx.gh.markReady(ctx.slug, n);
    ctx.log(`no ${required} run on ${short(pr.head.sha)}: put pull request ${n} to draft and marked it ready again, so GitHub starts ${required}`);
    return 0;
  }
  ctx.gh.markReady(ctx.slug, n);
  const now = ctx.gh.getPR(ctx.slug, n);
  if (now.draft) fail(`pull request ${n} is still a draft`);
  ctx.log(`pull request ${n} is ${now.state} and ready; the required run ${required} has been asked for`);
  return 0;
}

/** results <pr>: the required run's state on the head commit, and for a failure the last lines of its output. */
export function results(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  const required = requiredCheck(ctx.root);
  const head = short(pr.head.sha);
  const runs = ctx.gh.checkRuns(ctx.slug, pr.head.sha, required).sort((x, y) => String(y.started_at).localeCompare(String(x.started_at)));
  // A run cancelled by a newer one is not the result; where every run so far was cancelled, the newer one has not made its check yet.
  const r = runs.find((x) => !CANCELLED.includes(x.conclusion));
  if (!r && runs.length) { ctx.log(`waiting: ${required} on ${head} has no run that was not cancelled yet (newest: ${runs[0].html_url})`); return 0; }
  if (!r || r.status !== 'completed') { ctx.log(`waiting: ${required} on ${head} ${r ? `is ${r.status}: ${r.html_url}` : 'has not started'}`); return 0; }
  if (r.conclusion === 'success') { ctx.log(`passed: ${required} on ${head}: ${r.html_url}`); return 0; }
  ctx.log(`failed (${r.conclusion}): ${required} on ${head}: ${r.html_url}`);
  const out = ctx.gh.jobLog(ctx.slug, r.id);
  if (out) ctx.log(out.trimEnd().split('\n').slice(-40).join('\n'));
  return 0;
}

/**
 * Puts a ready pull request to draft and marks it ready again (a draft is only marked ready), so that GitHub's
 * ready_for_review event starts a new required run, which judges it against its base as the base stands now.
 */
export function startRun(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (pr.draft === false) ctx.gh.convertToDraft(ctx.slug, n);
  ctx.gh.markReady(ctx.slug, n);
  ctx.log(`${pr.draft === false ? `put pull request ${n} to draft and marked it ready again` : `marked pull request ${n} ready`}, so GitHub starts ${requiredCheck(ctx.root)} on ${short(pr.head.sha)}`);
}

const MERGE_RUN_WAIT = 600000;
const MERGE_RUN_POLL = 30000;
/**
 * Waits for the newest required run on `head` to end, up to ten minutes; the run where it ended, else false. With `since`
 * (a time), only a run GitHub began at or after it counts, and one not there yet is waited for too.
 */
export function runEnds(ctx, head, since) {
  const after = since === undefined ? null : Date.parse(since);
  const name = `the newest ${requiredCheck(ctx.root)} run on ${short(head)}`;
  const then = after === null ? 'asking GitHub once more' : 'merging';
  const until = ctx.nowMs() + MERGE_RUN_WAIT;
  for (let said = false; ; said = true) {
    const run = requiredRuns(ctx, head).filter((r) => after === null || Date.parse(r.created_at) >= after)[0];
    if (!run && after === null) return false;
    if (run?.status === 'completed') { ctx.log(`${name} has ended (${run.conclusion}); ${then}`); return run; }
    if (!said) ctx.log(run ? `${name} is in progress: waiting for it to end (up to ten minutes), then ${then}` : `no ${requiredCheck(ctx.root)} run on ${short(head)} begun since ${since} yet: waiting for GitHub to start it and for it to end (up to ten minutes), then ${then}`);
    const left = until - ctx.nowMs();
    if (left <= 0) { ctx.log(`${name} has not ended in ten minutes`); return false; }
    ctx.wait(Math.min(MERGE_RUN_POLL, left));
  }
}

/**
 * merge <pr>: one merge commit at the head commit, guarded by its id, after GitHub's one merged pull request a minute; where
 * GitHub refuses because the required run is in progress, waits for it to end (up to ten minutes) and asks once more; where
 * the base branch was modified by another merge in the same moment, asks once more.
 */
export function merge(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (pr.merged_at) { ctx.log(`pull request ${n} is merged already${pr.merge_commit_sha ? ` (${pr.merge_commit_sha})` : ''}; nothing merged`); return 0; }
  const last = ctx.gh.closedPRs(ctx.slug).map((p) => p.merged_at).filter(Boolean).sort().pop();
  const since = last ? ctx.nowMs() - Date.parse(last) : Infinity;
  if (since < 60000) { ctx.log(`waiting ${Math.ceil((60000 - since) / 1000)} s since the last merge into ${ctx.slug}`); ctx.wait(60000 - since); }
  const required = requiredCheck(ctx.root);
  const expected = (words) => (/status check .* is expected/i.test(words) && !requiredRuns(ctx, pr.head.sha).length
    ? `${words}; no ${required} run exists on ${short(pr.head.sha)}: run ready ${n}, which starts it`
    : /status check .* is in progress/i.test(words) ? `${words}; the newest ${required} run on ${short(pr.head.sha)} has not ended: run merge ${n} again once results ${n} says passed` : words);
  let r;
  let refused = null;
  const ask = () => {
    try { r = ctx.gh.mergePR(ctx.slug, n, pr.head.sha, `Merge pull request #${n} from ${pr.head.ref}`); refused = r?.merged ? null : { words: r?.message || 'no answer' }; }
    catch (e) { if (!(e instanceof Fail)) throw e; refused = { words: e.message, thrown: true }; }
  };
  ask();
  if (refused && /status check .* is in progress/i.test(refused.words) && runEnds(ctx, pr.head.sha)) ask();
  if (refused && /base branch was modified/i.test(refused.words)) { ctx.log('GitHub says the base branch was modified by another merge: asking once more'); ctx.wait(5000); ask(); }
  if (refused) fail(refused.thrown ? expected(refused.words) : `GitHub did not merge pull request ${n}: ${expected(refused.words)}`);
  ctx.log(`merged pull request ${n} into ${pr.base.ref}: ${r.sha}`);
  return 0;
}

/** close <pr>: closes the pull request unmerged. */
export function close(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (pr.state !== 'open') fail(`pull request ${n} is ${pr.merged_at ? 'merged' : pr.state} already`);
  ctx.gh.closePR(ctx.slug, n);
  ctx.log(`closed pull request ${n} unmerged`);
  return 0;
}
