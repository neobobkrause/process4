// The records-check gate for every suite of the process's own repository (the owner's "Decision: GitHub always checks test
// results and never reruns tests that have already passed", 4 Dec 2026, which reverses his 2 Dec rule of re-running suites at
// or under three minutes). It applies the product result-check model — a pull request's tests "run once, in the session … and
// GitHub's required run only reads the result" (build text 1 §5) — to the process's OWN `tool-tests` gate, for all three of
// its suites: the tool's fast suite, the notice proof, and the state service's suite.
//
// The record is a pull-request comment (owner's "Decision: the Comment-based approach", 2 Dec 2026), which the workflow reads
// with the read-only `pull-requests: read` scope allowed for a records-check gate (CLAUDE.md): `self-test` runs each suite the
// change needs once in the session and writes the comment, naming the head commit it certifies and each suite's result; the
// `tool-tests` workflow reads it and runs `self-test verdict`, which runs no test and passes where the record is for the head
// commit and every suite the change needs passed. Which suites a change needs lives here alone (suitesFor), read by both sides
// from the same diff, so the session and the gate cannot disagree. Any new commit changes the head, so the record no longer
// matches and `self-test` is run again: it runs a suite only where a file the suite loads has changed since the commit the
// record says it ran at, and carries the others' results as checked (the owner, 15 Dec 2026: "no test is ever rerun, no matter
// how little time it takes. The second \"run\" should never be more than a check that the first run passed.").
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { block, parseBlock } from './github.mjs';
import { fail, git } from './util.mjs';

export const SELFTEST_MARK = 'process4-self-test-record';
export const short = (s) => String(s).slice(0, 10);
export const utc = (ms) => new Date(ms).toISOString().replace(/:\d\d(\.\d+)?Z$/, 'Z');
export const SHA = /^[0-9a-f]{40}$/;
const GATE = 'tool-tests';
const NPM_CI = ['npm', ['ci', '--no-audit', '--no-fund']];

// Each suite, in the order run: every file it loads, whose change needs it, and the commands that run it, in its folder. The
// patterns are the workflow's of 2 Dec. The fast suite installs the tool's one pinned package first, so the lockfile is what
// passed, and the service's (miniflare), as its tests run the store: none is skipped for a package missing, and a change to the
// service's package files asks for the fast suite too.
// The tool's fast suite loads: tool/ and shims/; the store, which its tests run on workerd (service/src, and
// service/lib/sync-call.mjs, the tool's store client's child); the service's test helpers its tests import
// (service/test/store-local.mjs, which starts the store, and small-product.mjs); the starting texts its tests and commands read
// (tool/test/pace.test.mjs reads each role's: arch, check-session, coordinator, job, lane, process, root, walking-session,
// watcher); and the workflow.
// The notice proof's closure, read from its imports: tool/lib/notice/; the files it reaches outside it (the reading of a merge,
// mergeread.mjs, with usesfile.mjs, config.mjs and util.mjs, and pace.mjs, which util.mjs imports); the store, whose own
// merge step the proof runs on workerd (all of service/src/, started by service/test/store-local.mjs, with the service's
// package files, which pin workerd); the proof's own test, replay, uses data (usesfiles.mjs) and fixtures; the tool's
// package files (the pinned type reader); and the workflow.
export const SUITES = {
  'tool-fast': {
    when: /^(tool\/|shims\/|service\/(src|lib)\/|service\/test\/(store-local|small-product)\.mjs$|service\/package(-lock)?\.json$|starting_texts\/(arch|check-session|coordinator|job|lane|process|root|walking-session|watcher)\.md$|\.github\/workflows\/tool-tests\.yml$)/,
    dir: 'tool', steps: [NPM_CI, ['npm', ['ci', '--no-audit', '--no-fund', '--prefix', '../service']], ['npm', ['run', 'test:fast']]],
  },
  'notice-proof': {
    when: /^(tool\/lib\/notice\/|tool\/lib\/usesfile\.mjs$|tool\/lib\/mergeread\.mjs$|service\/src\/|service\/test\/store-local\.mjs$|service\/package(-lock)?\.json$|tool\/lib\/config\.mjs$|tool\/lib\/util\.mjs$|tool\/lib\/pace\.mjs$|tool\/package(-lock)?\.json$|tool\/test\/notice-proof\.test\.mjs$|tool\/test\/notice-replay\.mjs$|tool\/test\/usesfiles\.mjs$|tool\/test\/fixtures\/notice-proof\/|\.github\/workflows\/tool-tests\.yml$)/,
    dir: 'tool', steps: [['node', ['--test', 'test/notice-proof.test.mjs']]],
  },
  service: {
    when: /^(service\/|\.github\/workflows\/tool-tests\.yml$)/,
    dir: 'service', steps: [NPM_CI, ['npm', ['test']]],
  },
};

/** The suites a change needs, in run order, from its changed paths. The notice proof only where the fast suite is needed too. */
export function suitesFor(paths) {
  const hit = (s) => (paths || []).some((p) => SUITES[s].when.test(p));
  return Object.keys(SUITES).filter((s) => hit(s) && (s !== 'notice-proof' || hit('tool-fast')));
}

/**
 * The paths the pull request changes: from where its head left the base (the merge base) to its head, so that commits added to
 * the base since do not count, and the session and the gate, given the same base and head, read the same list. With no rename
 * detection, so a file moved out of a folder counts under its old name too, and NUL-separated, so no path is quoted.
 */
export function changedPaths(root, base, head) {
  const paths = git(['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', '-z', `${base}...${head}`], { cwd: root }).split('\0');
  if (paths[paths.length - 1] === '') paths.pop();
  return paths;
}

/** The self-test record among a pull request's comments (the first marked), with its comment id, or null. */
export function selfTestRecordOf(comments) {
  for (const c of comments || []) { const b = parseBlock(c.body, SELFTEST_MARK); if (b) return { ...b.data, id: c.id }; }
  return null;
}

// Run one suite once in the session, timing it. Injected in tests. Returns { passed, runtime_s, output }.
function runSuite(suite, root) {
  const t0 = Date.now();
  let output = '';
  let passed = true;
  for (const [cmd, args] of SUITES[suite].steps) {
    const r = spawnSync(cmd, args, { cwd: join(root, SUITES[suite].dir), encoding: 'utf8', timeout: 20 * 60 * 1000, maxBuffer: 256 * 1024 * 1024 });
    output += `${r.stdout || ''}${r.stderr || ''}${r.error ? `${r.error.message}\n` : ''}`;
    if (r.status !== 0) { passed = false; break; }
  }
  return { passed, runtime_s: Math.round((Date.now() - t0) / 1000), output };
}

/**
 * The run of `suite` the record holds, where it was on the code as it is at `head`: the commit it ran at (`at`, else the
 * record's own) is in this checkout and no file the suite loads (its `when`) differs between that commit and `head`. Else null.
 */
function ranOnThisCode(cwd, had, suite, head) {
  const s = (had?.suites || []).find((x) => x && x.suite === suite);
  const at = s && (SHA.test(s.at || '') ? s.at : had.commit);
  if (!s || !SHA.test(at || '') || typeof s.passed !== 'boolean') return null;
  if (git(['cat-file', '-e', `${at}^{commit}`], { cwd, allowFail: true }).code !== 0) return null;
  const d = git(['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', '-z', at, head], { cwd, allowFail: true });
  if (d.code !== 0) return null;
  return d.stdout.split('\0').some((p) => p && SUITES[suite].when.test(p)) ? null : { passed: s.passed, runtime_s: s.runtime_s, at };
}

// The pull request's base commit in this checkout, fetched by its branch where the clone does not hold it yet.
export function baseHere(cwd, pr) {
  const has = () => git(['cat-file', '-e', `${pr.base.sha}^{commit}`], { cwd, allowFail: true }).code === 0;
  if (!has()) git(['fetch', '--quiet', 'origin', pr.base.ref], { cwd, allowFail: true });
  return has() ? pr.base.sha : fail(`the base commit ${short(pr.base.sha)} of pull request ${pr.number} is not in this checkout; fetch ${pr.base.ref}, then run self-test`);
}

/**
 * `self-test [<pr>]`: run each suite the pull request needs once in the session and write the SHA-named record comment the gate
 * reads instead of re-running them. PROCESS runs it on a pushed, committed checkout at the pull request's head, before marking
 * ready. Exit 1 (and a record that says which failed, so the gate refuses) on a failure. Where the change needs no suite, it
 * says so and writes nothing: the gate needs no record then.
 */
export function selfTest(ctx, n, { run = runSuite } = {}) {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ctx.root });
  const pr = (n ? ctx.gh.getPR(ctx.slug, n) : ctx.gh.prForBranch(ctx.slug, branch)) || fail('name the pull request, or open one for this branch first');
  const cwd = ctx.root;
  if (git(['status', '--porcelain'], { cwd })) fail('the checkout has changes not committed; commit first, push, then run self-test');
  const here = git(['rev-parse', 'HEAD'], { cwd });
  if (here !== pr.head.sha) fail(`the checkout is at ${short(here)}, but pull request ${pr.number}'s head is ${short(pr.head.sha)}; push first, then run self-test`);
  const needed = suitesFor(changedPaths(cwd, baseHere(cwd, pr), pr.head.sha));
  if (!needed.length) {
    ctx.log(`pull request ${pr.number} changes no file any suite covers: no suite is needed, and the gate needs no record`);
    return 0;
  }
  const had = selfTestRecordOf(ctx.gh.comments(ctx.slug, pr.number));
  const suites = [];
  const failed = [];
  for (const suite of needed) {
    // no test is ever run again on code it has run on: where the record holds this suite's run at a commit from which no
    // file the suite loads has changed, that run stands for the head too, and it is checked, not run
    const was = ranOnThisCode(cwd, had, suite, pr.head.sha);
    if (was) {
      suites.push({ suite, passed: was.passed, runtime_s: was.runtime_s, at: was.at });
      ctx.log(was.passed ? `${suite} passed at ${short(was.at)} on the code as it is now: checked, not run again`
        : `${suite} FAILED at ${short(was.at)} on the code as it is now: it is not run again on code that has not changed; change the code, then run self-test`);
      if (!was.passed) failed.push({ suite, output: '' });
      continue;
    }
    ctx.log(`running ${suite} once to certify ${short(pr.head.sha)} (the gate reads the record and does not re-run it) …`);
    const { passed, runtime_s, output } = run(suite, cwd);
    suites.push({ suite, passed, runtime_s });
    ctx.log(`${suite} ${passed ? 'passed' : 'FAILED'} in ${runtime_s}s`);
    if (!passed) failed.push({ suite, output });
  }
  const data = { commit: pr.head.sha, suites, node: process.version, written: utc(ctx.nowMs()) };
  const body = block(SELFTEST_MARK, data, 'Written by p4 self-test in the session that ran each suite once. The required run reads it and re-runs no test.');
  if (had) ctx.gh.editComment(ctx.slug, had.id, body); else ctx.gh.addComment(ctx.slug, pr.number, body);
  if (failed.length) {
    for (const f of failed) {
      ctx.log(`${f.suite} FAILED; the record says so, so the gate will refuse.${f.output ? ' The last lines:' : ''}`);
      if (f.output) ctx.log(f.output.trimEnd().split('\n').slice(-40).join('\n'));
    }
    return 1;
  }
  ctx.log(`${needed.join(', ')} passed on ${process.version}; wrote the self-test record on pull request ${pr.number} for ${short(pr.head.sha)}`);
  if (pr.draft) ctx.log('mark the pull request ready; the gate reads the record and re-runs no test');
  else askGateRerun(ctx, pr.head.sha);
  return 0;
}

// On a ready pull request, a gate run that started before the record was written read none and failed: ask GitHub to run the
// newest `tool-tests` run on the head again, so it reads the record. A run that passed is left; a refusal (a run still going)
// is said and passed over.
function askGateRerun(ctx, head) {
  const runs = (ctx.gh.runsForHead(ctx.slug, head) || []).filter((r) => r.name === GATE)
    .sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)) || (y.id - x.id));
  const r = runs[0];
  if (!r) { ctx.log(`no ${GATE} run on ${short(head)} yet; the next one reads the record`); return; }
  if (r.status === 'completed' && r.conclusion === 'success') { ctx.log(`the newest ${GATE} run on ${short(head)} has passed already: ${r.html_url}`); return; }
  if (ctx.gh.rerunRun(ctx.slug, r.id)) ctx.log(`asked GitHub to run ${GATE} again on ${short(head)}, to read the record: ${r.html_url}`);
  else ctx.log(`GitHub refused to run ${GATE} again on ${short(head)} (${r.status}${r.conclusion ? `, ${r.conclusion}` : ''}); ask again when it ends: ${r.html_url}`);
}

/**
 * `self-test verdict --base <sha> --head <sha> --record <file>`: on GitHub's machines, the records-check for every suite. It runs
 * no test: it works out the suites the change needs from the checkout (suitesFor, from base to head), reads the record (the
 * workflow writes the record comment's body to the file), and passes where none is needed, or where the record is for the head
 * commit and lists every needed suite as passed. Otherwise it fails, saying why (`run p4 self-test`). Writes the step summary.
 * `paths` is injected in tests in place of the checkout's diff.
 */
export function selfTestVerdict(root, { base, head, record, paths, log = console.log, summary = process.env.GITHUB_STEP_SUMMARY } = {}) {
  if (!SHA.test(head || '')) fail('say --head <the head commit>');
  if (!paths && !SHA.test(base || '')) fail('say --base <the base commit>');
  const needed = suitesFor(paths || changedPaths(root, base, head));
  const lines = ['## self-test (records-check: no test re-runs here)', ''];
  const again = 'run p4 self-test at the head, then mark ready';
  const entry = (s) => (Array.isArray(record?.suites) ? record.suites.find((e) => e?.suite === s) : null);
  let why = null;
  if (!needed.length) lines.push(`Passed: the change touches no file any suite covers; no suite is needed for ${short(head)}.`);
  else if (!record) why = `no self-test record for ${short(head)}, which needs ${needed.join(', ')}; ${again}`;
  else if (record.commit !== head) why = `the self-test record is for ${short(record.commit)}, not the head ${short(head)}; ${again}`;
  else {
    const missing = needed.filter((s) => !entry(s));
    const failed = needed.filter((s) => entry(s) && entry(s).passed !== true);
    if (missing.length) why = `the self-test record for ${short(head)} does not list ${missing.join(', ')}, which the change needs; ${again}`;
    else if (failed.length) why = `the self-test record says ${failed.join(', ')} did not pass for ${short(head)}; fix it, then ${again}`;
    else {
      lines.push(`Passed: every suite the change needs was run once in the session and certified for ${short(head)} (on ${record.node}, written ${record.written}); none is re-run here.`, '');
      for (const s of needed) lines.push(`- ${s}: passed in ${entry(s).runtime_s}s`);
    }
  }
  if (why) lines.push(`Failed: ${why}.`);
  if (summary) appendFileSync(summary, `${lines.join('\n')}\n`);
  log(lines.join('\n'));
  return why ? fail(why) : 0;
}
