// Pass or fail on GitHub (the design of 14 December 2026, section 5, "Pass or fail of a commit"; requirement 14;
// process/research/store-build-layout-15dec.md, section 3): one comment on the pull request, rewritten in place, marked
// `<!-- process4-verdict -->`, holding { commit, result: 'pass' | 'fail' | 'none' } ('none': no tests needed). The tool writes
// it in the same command that records the run in the store; the product's required run `module-tests` reads it and nothing
// else (`run verdict`). The tool reads no check run and never reads the comment's result back: it finds the comment only to
// rewrite it in place. Every write goes through ctx.gh, paced as any GitHub write (util.mjs makeGh, pace.mjs).
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { block, parseBlock } from '../github.mjs';
import { fail } from '../util.mjs';

export const VERDICT_MARK = 'process4-verdict';
export const RESULTS = ['pass', 'fail', 'none'];
const SHA = /^[0-9a-f]{40}$/;
const short = (sha) => String(sha ?? '').slice(0, 10);

const WORDS = {
  pass: 'The tests the tool chose passed at this commit, in the session that owns the work.',
  fail: 'The tests the tool chose failed at this commit.',
  none: 'No tests are needed at this commit: no running code under a module changed, and no notice waits.',
};

/** The verdict comment's body. */
export const verdictBody = (commit, result) => block(VERDICT_MARK, { commit, result }, `${WORDS[result]} Written by the Process4 tool; GitHub's required run reads it and runs no test.`);

/**
 * Writes the pull request's one verdict comment for `commit`: rewritten in place where the pull request holds one (found by
 * its mark), else added.
 */
export function writeVerdict(ctx, pr, { commit, result }) {
  if (!SHA.test(commit || '')) fail(`a verdict names a commit: ${commit}`);
  if (!RESULTS.includes(result)) fail(`a verdict is pass, fail or none: ${result}`);
  const body = verdictBody(commit, result);
  const had = (ctx.gh.comments(ctx.slug, pr) || []).find((c) => typeof c.body === 'string' && c.body.split('\n')[0].trim() === `<!-- ${VERDICT_MARK} -->`);
  if (had) ctx.gh.editComment(ctx.slug, had.id, body); else ctx.gh.addComment(ctx.slug, pr, body);
  ctx.log(`verdict on pull request ${pr}: ${result} at ${short(commit)}`);
}

/**
 * GitHub's required run reads the comment only when it runs; a comment starts no run. Where the pull request is not a draft,
 * it is put to draft and marked ready again, so that GitHub's ready_for_review event starts a run that reads the verdict
 * (today's testrun.mjs startRequiredRun; no run is read back). A draft's run comes from `ready`.
 */
export function askRun(ctx, pr) {
  const now = ctx.gh.getPR(ctx.slug, pr);
  if (!now || now.draft !== false || now.state !== 'open') return;
  ctx.gh.convertToDraft(ctx.slug, pr);
  ctx.gh.markReady(ctx.slug, pr);
  ctx.log(`put pull request ${pr} to draft and marked it ready again, so GitHub runs module-tests, which reads the verdict and runs no test`);
}

/** The verdict as the required run's workflow wrote it to a file: the comment's body, or its JSON alone; null where none. */
export function readVerdictFile(file) {
  if (typeof file !== 'string' || !existsSync(file)) return null;
  const text = readFileSync(file, 'utf8').trim();
  if (!text) return null;
  const b = parseBlock(text, VERDICT_MARK);
  if (b) return b.data;
  try { return JSON.parse(text); } catch { return null; }
}

/**
 * run verdict: on GitHub's machines, the required run's one judgement. It runs no test and reads nothing but the verdict
 * comment: it passes where the comment's commit is the head and its result is pass or none. A draft cannot merge and
 * passes at once, as today. Writes the step summary.
 */
export function verdict({ head, verdictFile, draft = false, log = console.log, summary = process.env.GITHUB_STEP_SUMMARY }) {
  if (!SHA.test(head || '')) fail('say --head <the head commit>');
  const v = readVerdictFile(verdictFile);
  let ok; let why;
  if (draft) { ok = true; why = 'the pull request is a draft, which cannot merge: passed at once'; }
  else if (!v) { ok = false; why = `no verdict on the pull request; run p4 test (or p4 ready, where no tests are needed) at ${short(head)}`; }
  else if (v.commit !== head) { ok = false; why = `the verdict is for ${short(v.commit)}, not the head ${short(head)}; run p4 test at the head`; }
  else if (v.result === 'pass' || v.result === 'none') { ok = true; why = v.result === 'pass' ? `the tests passed at ${short(head)}` : `no tests are needed at ${short(head)}`; }
  else { ok = false; why = `the verdict at ${short(head)} is ${v.result}; fix and run p4 test`; }
  const lines = ['## module-tests', '', `${ok ? 'Passed' : 'Failed'}: ${why}.`];
  if (summary) appendFileSync(summary, `${lines.join('\n')}\n`);
  log(lines.join('\n'));
  return ok ? 0 : fail(why);
}

/** `run verdict --head <sha> --verdict <file> [--draft <true|false>]`, in tool/p4.mjs's table's form. */
export const commands = {
  'run verdict': (ctx, a) => verdict({ head: a.head, verdictFile: a.verdict, draft: a.draft === 'true' || a.draft === true, log: ctx.log }),
};
