// The records-check gate for a suite over three minutes (the owner's "Decision: develop a records-check gate for suites over 3
// minutes; keep re-running suites at or under 3 minutes", and "Decision: the Comment-based approach", 2 Dec 2026). It extends
// the product result-check model — a pull request's tests "run once, in the session … and GitHub's required run only reads the
// result" (build text 1 §5) — to the process's OWN `tool-tests` gate, for its one suite that pushes the run past three minutes:
// the notice proof (a ~2-minute replay; with `npm ci` and the fast suite on top, the run crosses three minutes). The fast
// suites stay re-run on the clean machine (cheap and dependency-sensitive); only the notice proof is certified by a record.
//
// Like the product test record, the record is a pull-request comment (owner's choice of the comment-based approach, which the
// workflow reads with the read-only `pull-requests: read` scope allowed for a records-check gate, CLAUDE.md): `self-test` runs
// the proof once in the session and writes the comment, naming the head commit it certifies; the `tool-tests` workflow reads it
// and runs `self-test verdict`, which runs no proof and passes where the record is for this suite, says it passed, and is for
// the head commit. Any new commit changes the head, so the record no longer matches and the proof must be run again — fail-safe.
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { block, parseBlock } from './github.mjs';
import { fail, git } from './util.mjs';

export const SELFTEST_MARK = 'process4-self-test-record';
export const SELFTEST_SUITE = 'notice-proof';
const short = (s) => String(s).slice(0, 10);
const utc = (ms) => new Date(ms).toISOString().replace(/:\d\d(\.\d+)?Z$/, 'Z');

/** The self-test record among a pull request's comments (the first marked), with its comment id, or null. */
export function selfTestRecordOf(comments) {
  for (const c of comments || []) { const b = parseBlock(c.body, SELFTEST_MARK); if (b) return { ...b.data, id: c.id }; }
  return null;
}

// Run the notice proof once in the session, timing it. Injected in tests. Returns { passed, runtime_s, output }.
function runProof(root) {
  const t0 = Date.now();
  const r = spawnSync('node', ['--test', 'test/notice-proof.test.mjs'], { cwd: join(root, 'tool'), encoding: 'utf8', timeout: 20 * 60 * 1000 });
  return { passed: r.status === 0, runtime_s: Math.round((Date.now() - t0) / 1000), output: `${r.stdout || ''}${r.stderr || ''}` };
}

/**
 * `self-test [<pr>]`: run the notice proof once in the session and write the SHA-named record comment the gate reads instead of
 * re-running the proof. PROCESS runs it on a pushed, committed checkout at the pull request's head, before marking ready. Exit 1
 * (and a record that says it failed, so the gate refuses) on a failure.
 */
export function selfTest(ctx, n, { run = runProof } = {}) {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ctx.root });
  const pr = (n ? ctx.gh.getPR(ctx.slug, n) : ctx.gh.prForBranch(ctx.slug, branch)) || fail('name the pull request, or open one for this branch first');
  const cwd = ctx.root;
  if (git(['status', '--porcelain'], { cwd })) fail('the checkout has changes not committed; commit first, push, then run self-test');
  const here = git(['rev-parse', 'HEAD'], { cwd });
  if (here !== pr.head.sha) fail(`the checkout is at ${short(here)}, but pull request ${pr.number}'s head is ${short(pr.head.sha)}; push first, then run self-test`);
  ctx.log(`running the ${SELFTEST_SUITE} once to certify ${short(pr.head.sha)} (the gate reads the record instead of re-running it) …`);
  const { passed, runtime_s, output } = run(cwd);
  const data = { suite: SELFTEST_SUITE, commit: pr.head.sha, passed, runtime_s, node: process.version, written: utc(ctx.nowMs()) };
  const body = block(SELFTEST_MARK, data, `Written by p4 self-test in the session that ran the ${SELFTEST_SUITE}. The required run reads it and runs the proof none.`);
  const had = selfTestRecordOf(ctx.gh.comments(ctx.slug, pr.number));
  if (had) ctx.gh.editComment(ctx.slug, had.id, body); else ctx.gh.addComment(ctx.slug, pr.number, body);
  if (!passed) {
    ctx.log(`the ${SELFTEST_SUITE} FAILED in ${runtime_s}s; the record says so, so the gate will refuse. The last lines:`);
    ctx.log(output.trimEnd().split('\n').slice(-40).join('\n'));
    return 1;
  }
  ctx.log(`the ${SELFTEST_SUITE} passed in ${runtime_s}s on ${process.version}; wrote the self-test record on pull request ${pr.number} for ${short(pr.head.sha)}`);
  ctx.log('mark the pull request ready; the gate reads the record and does not re-run the proof');
  return 0;
}

/**
 * `self-test verdict --head <sha> --record <file>`: on GitHub's machines, the records-check for the notice proof. It runs no
 * proof: it reads the record (the workflow writes the record comment's body to the file) and passes where the record is for this
 * suite, says it passed, and is for the head commit. Otherwise it fails, saying why (`run p4 self-test`). Writes the step summary.
 */
export function selfTestVerdict(root, { head, record, log = console.log, summary = process.env.GITHUB_STEP_SUMMARY } = {}) {
  if (!/^[0-9a-f]{40}$/.test(head || '')) fail('say --head <the head commit>');
  const lines = [`## self-test (${SELFTEST_SUITE})`, ''];
  let ok; let why;
  if (!record) { ok = false; why = `no self-test record for ${short(head)}; run p4 self-test (it runs the ${SELFTEST_SUITE} once and writes the record), then mark ready`; }
  else if (record.suite !== SELFTEST_SUITE) { ok = false; why = `the self-test record is for suite ${record.suite}, not ${SELFTEST_SUITE}`; }
  else if (!record.passed) { ok = false; why = `the self-test record says the ${SELFTEST_SUITE} did not pass; run p4 self-test again`; }
  else if (record.commit !== head) { ok = false; why = `the self-test record is for ${short(record.commit)}, not the head ${short(head)}; run p4 self-test at the head`; }
  else { ok = true; why = `the ${SELFTEST_SUITE} was certified for ${short(head)} — run once in the session (${record.runtime_s}s on ${record.node}, written ${record.written}); the gate reads the record and does not re-run it`; }
  lines.push(`${ok ? 'Passed' : 'Failed'}: ${why}.`);
  if (summary) appendFileSync(summary, `${lines.join('\n')}\n`);
  log(lines.join('\n'));
  return ok ? 0 : fail(why);
}
