#!/usr/bin/env node
// The Process4 tool: one program, a fresh process for each command, run from the read-only copy.
// Usage: node <copy>/tool/p4.mjs <command> [arguments]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { constants as osConstants, totalmem } from 'node:os';
import { getHeapStatistics } from 'node:v8';
import { fileURLToPath } from 'node:url';
import * as c from './lib/commands.mjs';
import { github } from './lib/github.mjs';
import { checkCmd, listingCmd, notifyCmd, notifySweepCmd, relatedCmd } from './lib/notify.mjs';
import { noticeExport, noticeMigrate, noticeOrphans, noticeVerify } from './lib/noticemigrate.mjs';
import { usesCmd, toolVersion } from './lib/usescmd.mjs';
import { loadConfig, trancheConfig, versionWarning } from './lib/config.mjs';
import { docMapCmd, docCheckCmd, docHomeCmd, docUpdateCmd } from './lib/govdoc.mjs';
import { sizesCmd } from './lib/sizes.mjs';
import { docArchiveCmd, docGateCmd } from './lib/docgate.mjs';
import { roleFor, setLiveProbe, setPushLeaseProbe, setStopProbe, setWriteLeaseProbe, useRole } from './lib/pace.mjs';
import { servicePushLease, serviceView, serviceWriteLease } from './lib/stateservice.mjs';
import { recordStore } from './lib/recordstore.mjs';
import { walkOpen, walkClose, walkWrite, walkRead, walkText, walkAreas } from './lib/walk.mjs';
import { releasePrepare, releasePublish } from './lib/release.mjs';
import { emptyLog, exportState, importState, usesMigrate } from './lib/migrate.mjs';
import { usesVerify } from './lib/usesverify.mjs';
import { refuseUnmigrated } from './lib/unmigrated.mjs';
import { compareCmd } from './lib/compare.mjs';
import { briefCmd, planCmd as nextWorkCmd, owedCmd, anomaliesCmd, mergeQueueCmd, ledgerCmd, statusesCmd, dashboardCmd, poolCmd, poolReserveCmd } from './lib/reports.mjs';
import { actingSession } from './lib/jobevents.mjs';
import { askCmd } from './lib/interface.mjs';
import { charterCmd, charterSetCmd, wordsCmd, scopeWidenCmd, sessionsCmd, planCmd, planSetCmd, planAdvanceCmd } from './lib/charter.mjs';
import { parseBlock } from './lib/github.mjs';
import { JOB_MARK, RECORD_MARK } from './lib/round.mjs';
import { TEST_MARK } from './lib/testrecord.mjs';
import { testArgs, testCmd, verdict } from './lib/testrun.mjs';
import { selfTest, selfTestVerdict, SELFTEST_MARK } from './lib/selftest.mjs';
import { AUDIT_MARK, auditRecord, gateVerdict } from './lib/gate.mjs';
import { Fail, fail, git, parseArgs, repoRoot, repoSlug, sleep } from './lib/util.mjs';

const pr = (a) => {
  const n = Number(a._[0]);
  return Number.isInteger(n) && n > 0 ? n : fail('name the pull request by its number');
};

// For ready/results/close: the pull request number if given, else the one open pull request
// of the branch named with --branch, else of the current branch (a job has exactly one). A job
// starts on a detached checkout of the tranche branch (design part 4, section 2), so it names
// --branch <its branch>; `open` takes --branch the same way (fault o).
const prOf = (ctx, a) => {
  if (a._[0] != null) return pr(a);
  const branch = (typeof a.branch === 'string' && a.branch) || git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ctx.root });
  if (branch === 'HEAD') fail('the checkout is detached; name the pull request by its number, or its branch with --branch <b>');
  const found = ctx.gh.prForBranch(ctx.slug, branch) || ctx.gh.lastPRForBranch?.(ctx.slug, branch);
  return found?.number || fail(`no pull request for the branch ${branch}; name it by its number`);
};

// A block as the required run's workflow wrote it to a file: the comment's body, or its JSON alone. None when
// the file is absent or empty, or holds no block. The job block (JOB_MARK), the job's record (RECORD_MARK) and the test
// record (TEST_MARK).
function readBlockFile(file, mark) {
  if (typeof file !== 'string' || !existsSync(file)) return null;
  const text = readFileSync(file, 'utf8').trim();
  if (!text) return null;
  const b = parseBlock(text, mark);
  if (b) return b.data;
  try { return JSON.parse(text); } catch { return null; }
}

const commands = {
  branch: (ctx, a) => c.branch(ctx, a._[0], a.into),
  push: (ctx, a) => c.push(ctx, a),
  open: (ctx, a) => c.open(ctx, a),
  test: (ctx, a) => {
    const { rest, provider } = testArgs(a);
    return testCmd(ctx, prOf(ctx, { ...a, _: rest }), { provider });
  },
  ready: (ctx, a) => c.ready(ctx, prOf(ctx, a)),
  results: (ctx, a) => c.results(ctx, prOf(ctx, a)),
  merge: (ctx, a) => c.merge(ctx, pr(a)),
  drop: (ctx, a) => c.drop(ctx, a),
  'release prepare': (ctx, a) => releasePrepare(ctx, a._[0], a),
  'release publish': (ctx, a) => releasePublish(ctx, a._[0], a),
  close: (ctx, a) => c.close(ctx, prOf(ctx, a), a),
  'next-job': (ctx) => c.nextJob(ctx),
  finished: (ctx, a) => c.finishedCmd(ctx, a._[0]),
  'latest-version': (ctx) => c.latestVersion(ctx),
  'round-done': (ctx) => c.roundDoneCmd(ctx),
  'round open': (ctx, a) => c.roundOpenCmd(ctx, a),
  'failed-runs': (ctx, a) => c.failedRunsCmd(ctx, pr(a)),
  'state read': (ctx, a) => c.stateRead(ctx, a._, a),
  'state write': (ctx, a) => c.stateWrite(ctx, a._[0], a),
  'state export': (ctx, a) => exportState(ctx, a),
  'state import': (ctx, a) => importState(ctx, a),
  'state empty-log': (ctx) => emptyLog(ctx),
  compare: (ctx, a) => compareCmd(ctx, a),
  'uses migrate': (ctx, a) => usesMigrate(ctx, a),
  'uses verify': (ctx, a) => usesVerify(ctx, a),
  brief: (ctx, a) => briefCmd(ctx, a),
  'next-work': (ctx, a) => nextWorkCmd(ctx, a),
  owed: (ctx, a) => owedCmd(ctx, a),
  anomalies: (ctx, a) => anomaliesCmd(ctx, a),
  'merge-queue': (ctx, a) => mergeQueueCmd(ctx, a),
  ledger: (ctx, a) => ledgerCmd(ctx, a),
  statuses: (ctx, a) => statusesCmd(ctx, a),
  pool: (ctx, a) => poolCmd(ctx, a),
  'pool reserve': (ctx, a) => poolReserveCmd(ctx, a),
  dashboard: (ctx, a) => dashboardCmd(ctx, a),
  ask: (ctx, a) => askCmd(ctx, a),
  charter: (ctx) => charterCmd(ctx),
  'charter set': (ctx, a) => charterSetCmd(ctx, a),
  plan: (ctx) => planCmd(ctx),
  'plan set': (ctx, a) => planSetCmd(ctx, a),
  'plan advance': (ctx, a) => planAdvanceCmd(ctx, a),
  words: (ctx, a) => wordsCmd(ctx, a),
  'scope widen': (ctx, a) => scopeWidenCmd(ctx, a),
  sessions: (ctx, a) => sessionsCmd(ctx, a),
  listing: (ctx, a) => listingCmd(ctx, a._[0], a),
  notify: (ctx, a) => {
    if (a.sweep === undefined) return notifyCmd(ctx, pr(a));
    return a.sweep === true && !a._.length ? notifySweepCmd(ctx) : fail('say notify <pr>, or notify --sweep alone: the pass names no pull request');
  },
  check: (ctx, a) => checkCmd(ctx, a._[0], a),
  uses: (ctx, a) => usesCmd(ctx, a._[0], a),
  related: (ctx, a) => relatedCmd(ctx, pr(a), a),
  'notice migrate': (ctx, a) => noticeMigrate(ctx, a),
  'notice verify': (ctx, a) => noticeVerify(ctx, a),
  'notice export': (ctx, a) => noticeExport(ctx, pr(a)),
  'notice orphans': (ctx, a) => noticeOrphans(ctx, a),
  'walk open': (ctx, a) => walkOpen(ctx, a._[0]),
  'walk close': (ctx, a) => walkClose(ctx, a._[0]),
  'walk write': (ctx, a) => walkWrite(ctx, a._[0], a),
  'walk read': (ctx, a) => walkRead(ctx, a._[0], a._[1]),
  'walk text': (ctx, a) => walkText(ctx, a._[0]),
  'walk areas': (ctx) => walkAreas(ctx),
  'doc map': (ctx) => docMapCmd(ctx),
  'doc check': (ctx, a) => (a.base !== undefined ? docGateCmd(ctx, a) : docCheckCmd(ctx, a)),
  'doc home': (ctx, a) => docHomeCmd(ctx, a._[0]),
  'doc update': (ctx) => docUpdateCmd(ctx),
  'doc archive': (ctx) => docArchiveCmd(ctx),
  sizes: (ctx, a) => sizesCmd(ctx, a),
  // The records-check gate (build text 1, section 6; "Decision: GitHub always checks test results and never reruns tests that
  // have already passed", 4 Dec 2026): self-test runs each suite the change needs once in the session and writes the SHA-named
  // record comment; self-test verdict, on GitHub's machines, reads it and runs no test.
  'self-test': (ctx, a) => selfTest(ctx, a._[0]),
  'self-test verdict': (ctx, a) => {
    if (typeof a.base !== 'string' || !/^[0-9a-f]{40}$/.test(a.base)) fail('say --base <the base commit>');
    if (typeof a.head !== 'string' || !/^[0-9a-f]{40}$/.test(a.head)) fail('say --head <the head commit>');
    return selfTestVerdict(ctx.root, { base: a.base, head: a.head, record: readBlockFile(a.record, SELFTEST_MARK), log: ctx.log });
  },
  // The gate for changes to Process4 (process/lanes/gate/design.md, sections 5 and 6): the required run judges a process
  // change against the owner's line in main's process/approved-changes.md and the audit record; PROCESS writes the record.
  'gate verdict': (ctx, a) => {
    if (typeof a.base !== 'string' || !/^[0-9a-f]{40}$/.test(a.base)) fail('say --base <the base commit>');
    if (typeof a.head !== 'string' || !/^[0-9a-f]{40}$/.test(a.head)) fail('say --head <the head commit>');
    const approvals = typeof a.approvals === 'string' && existsSync(a.approvals) ? readFileSync(a.approvals, 'utf8') : '';
    return gateVerdict(ctx.root, { base: a.base, head: a.head, pr: Number(a.pr), approvals, record: readBlockFile(a.record, AUDIT_MARK), log: ctx.log });
  },
  'audit record': (ctx, a) => {
    if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file>');
    let data;
    try { data = JSON.parse(readFileSync(a.from, 'utf8')); } catch (e) { fail(`${a.from} is not JSON: ${e.message}`); }
    return auditRecord(ctx, pr(a), data);
  },
  // The required run's one job, on GitHub's machines only (build text 1, section 5): runs no test, reads the test record.
  'run verdict': (ctx, a) => {
    if (typeof a.head !== 'string' || !/^[0-9a-f]{40}$/.test(a.head)) fail('say --head <the head commit>');
    return verdict(ctx.root, {
      base: a.base, baseRef: a['base-ref'], branch: a.branch, draft: a.draft === 'true' || a.draft === true, head: a.head,
      jobBlock: readBlockFile(a['job-block'], JOB_MARK), jobRecord: readBlockFile(a['job-record'], RECORD_MARK),
      record: readBlockFile(a['test-record'], TEST_MARK), log: ctx.log,
    });
  },
};

// What each command does, printed by --help (or -h) and nothing else: a help flag never acts.
export const HELP = {
  branch: 'branch <name> [--into <branch>]: makes job/<module>.<n> or work/<what> from the newest commit of the tranche branch (process.json), else of --into or the default branch, and pushes it (paced as push is).',
  push: 'push [--blocked <module>[,<module>] "<why>" | --unblocked "<why>"] [--meaning <item> "<was; is now>"]... [--same <item> "<why its domain and range are the same>"]... [--notice-nothing "<why>" [--notice <n>]]: first rewrites, from the code at the current commit, the uses file of each module whose code or tests the branch changes against its base (a job\'s: its own module) and, where the branch changes the module list, of each module it touches and each user whose uses file names one, and where it changes the facility list, of every module, and commits any that changed; then pushes the current working branch (job/, work/ or drop/) to the same-named branch, never forced; with --blocked (repeated, or names joined by commas), writes the job\'s record on its pull request; with --unblocked, rewrites that record to say the job goes on, where ARCH ended the block by its own decision; with --meaning (repeated, each with its line), declares in the pull request\'s meaning comment a change of meaning under the same means, which makes the item a changed item when the pull request merges; with --same (repeated, each with its line), records in that comment that an item the tool finds changed keeps its domain and range, so that item tells no one when the pull request merges (every other changed, named or declared item still tells); with --notice-nothing, records in the job\'s record alone (never in the job block, which is ARCH\'s) that the notices that reached the open job need no change (notice_needs_no_change, with the job block\'s notice_seq read at that moment, or the n named by --notice, the last notice the job read, never above the block\'s), so its recorded pass stands for those notices and none that comes later. A record any flag writes keeps notice_needs_no_change. A told job that finds nothing to change in its code but whose own item changes with the provider\'s (a value computed from the changed item, or its bound handed back) declares it with --meaning, then runs close --nothing-to-change. Where the uses data is held in the store alone (store mode), no uses file is written or committed: the uses data that differs is sent to the store as the branch\'s set.',
  open: 'open --module <name> [--correction "<what>"] | --title "<t>" [--into-main | --into <branch>] [--branch <b>]: opens a draft pull request (from a detached checkout, name the branch with --branch); for a job writes the job block, with the items ARCH named as changing meaning (the module\'s `meaning` entries in waiting work), and prints its starting instructions. With one open already, prints it and its job block; with --correction "<what>" on a conversion\'s open job, ARCH first names in its job block the correction of a test of the module\'s own that already fails on the tranche branch (part 2, section 3).',
  test: 'test [<pr>] [--branch <b>] [--provider <module> "<why>"]: runs the pull request\'s tests in this checkout, which must be clean and at the pull request\'s head commit: the scope decided on the merge of the head into the base\'s newest commit, then each module\'s check and its test files. Prints each module as it starts and ends. Writes the test record on the pull request, rewritten in place, naming the modules run; after a pass on a pull request that is not a draft asks GitHub to run the required run again (a draft\'s run comes from ready); exit 1 on a fail, with the last lines of the failing output. With --provider, where the job traces the failure to that module\'s change, a fail is recorded as the provider\'s, with the why, and not counted among the failed runs.',
  ready: 'ready [<pr>] [--branch <b>]: marks the pull request ready (named by number, by --branch, or the current branch\'s one open pull request), which asks for the required run; only where its test record stands for the head commit, or for an earlier commit from which the head differs only in the module\'s uses file, after every notice the job\'s record does not say needs no change; or where nothing needs one (scope nothing: no changed file under a module, or only comments and layout changed; every notice that reached the job one the job\'s record says needs no change; and, for a told job, its record that it found nothing to change). Otherwise marks nothing and says why: run test. On a conversion job, once marked, writes the conversion\'s report on the pull request: places outside the standard gone, by rule; copies; places still outside, with what each waits on; the time from opening; the cost, unmeasured where it cannot be read.',
  results: 'results [<pr>] [--branch <b>]: prints whether the test record stands for the head commit (or for an earlier commit from which the head differs only in the module\'s uses file) and what it holds, then the required run\'s state on the head commit (pull request named by number, by --branch, or the current branch), and for a failure the last lines of its output.',
  merge: 'merge <pr>: merges with a merge commit at the head commit, unless the owner holds it; for a job, refuses (exit 1) when a notice reached it after its tests ran that it has not recorded as needing no change (push --notice-nothing), read again after every wait right before GitHub is asked (once merged, a notice its tests did not answer goes back to waiting work, as close puts one back), and merges nothing while a direct provider it uses (a provider its uses file names, or without one a module it imports, earlier in the order) has an open job not blocked, printing waits for <module> (pull request <n>). With a state service, a merge into the tranche branch that gives a module a requirement not yet met within the tranche\'s scope tells the store requirement.changed; run on a merged pull request, it records the merge\'s facts.',
  drop: 'drop --tranche <name>: for ARCH, makes drop/<name> from the tranche branch\'s newest commit, puts each module\'s code and test files, and its uses file, back to main\'s version (deleting those main lacks), keeps requirements files, the module list, process.json, the decision records and the lanes\' folders as they are, pushes it, and opens a draft pull request into the tranche branch; prints its number and the files restored and deleted. ARCH marks it ready and merges it with ready and merge.',
  'release prepare': 'release prepare <version> --notes <file> [--file <built file>]...: makes an unpublished release at main\'s newest commit with the notes and files; with --development, a published pre-release with its tag.',
  'release publish': 'release publish <version> --approval "<the owner\'s words>": publishes the prepared release of that version; prints the owner\'s words back, unjudged.',
  close: 'close [<pr>] [--branch <b>] [--nothing-to-change "<why>"]: closes the pull request unmerged (named by number, by --branch, or the current branch); with the flag, first writes the job\'s record (nothing_to_change, and, where notices reached the open job, notice_needs_no_change at the job block\'s notice_seq; the job block is never written), rewrites the job\'s uses file from the code in this checkout at the job\'s branch and pushes it where it changed; then, where the pull request declares an item of the job\'s module changed (push --meaning: an item of its own that changes with the provider\'s) or the uses file differs from its base\'s, marks the pull request ready with no test (scope nothing; ARCH merges it as any, and notify on that merge tells the declared items\' users) instead of closing it. A job starts on a detached checkout, so it names --branch <its branch> or the number.',
  'next-job': 'next-job: chooses the next job for a free slot (counting only the requirements, and conversions, the tranche\'s scope in the round record names, where ARCH has written one; a module none of whose conversions has merged has its conversion as its only work, kind conversion), rewrites the round record, and prints its module, branch, work and kind; or none ready, or no free slot. With no free slot, a module with a notice waiting and no open job, earlier in the order than the latest running job, starts at once, and it says why. With a state service each module\'s state and the slots in use are the store\'s build state: one it holds frozen or settled gets no job (a settled one with work is named held: each act that gives work tells the store as it happens, so the store was not told of that work).',
  finished: 'finished <module>: prints finished or not finished, with the ground, worked out from GitHub (with a state service, the store\'s build state over it).',
  'latest-version': 'latest-version: prints the newest commit of the process repository\'s main (what a move to the latest version adopts), and whether it differs from the pinned one; reads only.',
  'round-done': 'round-done: prints done or not done, and each module of the round finished, open or blocked with its reason.',
  'round open': 'round open [--tranche <name>]: ARCH opens a round, stamping its start (`since`) and number so the end of a round is a boundary the tool can act on and the dashboard scopes "this round" to; no owner approval. With --tranche opens a new tranche\'s first round; otherwise advances the round within the current tranche by one, carrying the module states and the tranche\'s scope forward. With a state service, a new tranche\'s round (every requirement work until ARCH writes its scope) first tells the store requirement.changed for the requirements the old scope left out.',
  'failed-runs': 'failed-runs <pr>: prints the count of failed test runs on the pull request, from its test record (none written counts 0; a run recorded as a provider\'s is not counted); at the third, the line for ARCH.',
  'state read': 'state read [<record> ...] [--repository <owner/name>]: prints the records named of the shared state, or all. ARCH reads its own at start (its handover, roles, stop, standing-notes, lanes, waiting-work) in one line.',
  'state write': 'state write <record> --from <file> [--create [--process]]: rewrites one record in place; --create makes the issue and its empty records once. A handover (handover-<role>) over 8,000 bytes, its JSON and words together, is refused, naming its size. With a state service, before the record is written: waiting-work tells the store walk.flaw for each flaw it newly holds and requirement.changed for each change of meaning (a notice is notify\'s), and round tells it requirement.changed for the requirements a wider scope takes in.',
  'state export': "state export --to-issue | --uses [--out <dir>] [--main <dir>]: reads the current product's state service (process.json state.url/state.product, or the environment). With --to-issue, writes each of the service's records into this repository's GitHub shared-state issue (making the issue and any missing records, rewritten in place) so the GitHub backend can resume. With --uses (the way back from the uses data in the store only, first of its three steps): writes every module's current set as its uses file, put together again exactly, into the checkout's modules folder (or --out <dir>), and with --main <dir> main's sets into <dir>; then commit the files by the ordinary flow, then run uses migrate --unmark. Reads the service; never writes to it.",
  'state import': 'state import: ROOT runs this once (re-runnable) to populate the product\'s state service from the current GitHub state: the shared-state records, the module list with each module\'s converted state, and every job pull request\'s facts (opened, tests, blocked, merged or closed). Each event carries a natural idempotency key, so an unchanged re-run collapses to duplicates; events are sent in ascending time order (the module list first, the records last) with the import key.',
  'state empty-log': "state empty-log: ARCH runs this once on its product's store after the store's code moved to the store without a log: the store deletes its old log's messages in bounded steps and drops it, by itself, copying nothing out of it (the notices' reasons and interface records only it held read as gone: the whole module's tests run, a record is worked out again). Run again to see where it stands. First it releases what the older store kept that nothing needs (ended jobs and archived sessions owed nothing, the uses sets a conversion's merge replaced, sets orphaned). It prints where the log stands: kept, emptying (at most how many messages are left) or none. The views answer as before; the ledger then lists the jobs still held.",
  compare: "compare [--repository <owner/name>] [--branch <b>] [--grace <minutes>] [--max <n>] [--json]: the store against GitHub, read-only, for PROCESS (no gate, test or stop). Derives from GitHub the facts the product's store should hold for each job pull request into the tranche branch (opened and its module, merged or closed; for an open one its kind, head, ready mark, newest run and block) and each module (declared, its order, converted), compares them with the store's folded state, and prints the counts compared and each difference once: its kind, pull request or module, GitHub's value and the store's, and what explains it (a fact under --grace minutes old, default 30, whose command may be owed a re-run; one older than the store's log; a store with no ready marks or heads; a job opened before it took them; a module split), a difference a lost merge carries told with it. --json prints it all as one object. From a checkout that is not the product's (Process4's), name the product with --repository and its store with P4_STATE_URL and P4_PRODUCT; process.json and the module list are then read from GitHub. Writes nothing to the store or GitHub (merged pull requests' kinds go to this machine's merged-kinds cache, as next-job's do). Exit 0 whatever it finds.",
  'uses migrate': 'uses migrate [--write-copies] [--dry-run] [--modules <a,b>] | --mark | --unmark: ROOT or ARCH runs this once (re-runnable) on the service backend, development stopped, to move the converted modules\' uses data into the store, in one run: at the tranche branch\'s tip (main where there is none) it sends each module\'s uses file as its uses set (rows in bounded slices and a header, however large, under natural keys, as a merge sends it), skipping a module the store already holds whole at the same uses file, so a re-run collapses to duplicates (a held set is read back and compared with the file first: one the store holds damaged is sent again whole, under a new id); a send that times out is waited on and sent again (four times, 75 s of waits; a part the store took collapses), and each module\'s set is confirmed whole in the store before the next is sent; with --modules, the modules named alone; and every module\'s uses file at main as its set on the branch main (whole, its blob kept; uses.none for a module main has no file of), skipping one held already; with --write-copies (the checkout at the tip), writes <module>.copies.json from the hand-written copies of each module whose uses file holds some and that has none yet, so its uses file stays byte for byte the same (the role commits it by the ordinary flow). --dry-run sends and writes nothing. Prints a bounded summary; exit 1 on any failure. Then uses verify; then a pull request deletes the uses files; then --mark sends uses.migrated {tip, main, modules} (tip: HEAD), only where the store records a passed uses verify, HEAD differs from the verified tip only by deleted uses files and holds none, the store\'s current and main sets are those checked, and main is the main checked; else it refuses, naming what differs. The way back: state export --uses writes the sets back as files; commit them; then --unmark sends uses.unmigrated {tip} (tip: HEAD), and the tool reads the files again.',
  'uses verify': 'uses verify [--merges <n>] [--modules <a,b>]: the migration\'s two-way check, after uses migrate and before any uses file is deleted; reads git, GitHub and the store. (a) Every module\'s uses file put together again from the store (its current set, and its set on main) is compared byte for byte with git\'s file at the tranche tip and at main; a module with a file on one side and none on the other is a difference. (b) Over the last <n> merged pull requests into the tranche branch (default 5), each merge\'s notices are worked out reading the files and reading the store (nothing posted), and the told modules and what each is told compared; then each told module\'s related tests and its check at the tip, both ways. Prints each difference; exit 1 on any. On a clean check writes the store record uses-verify ({tip, main, sets, mainSets, merges, passed, at}), which uses migrate --mark reads. With --modules, part (a) for the modules named alone (part (b) only with --merges), and nothing is recorded: only a check of every module lets uses migrate --mark record the migration. uses verify --reads [--merges <n>]: on a product in store mode, notify\'s two ways of reading the uses compared over the last <n> merges (default 5): each merge\'s notices worked out from the whole sets, as before 12 Dec 2026, and from the rows alone (this machine\'s cache, one reading process), nothing posted, and the told modules and every reason compared; it writes nothing (no record, no event), prints each difference, and exits 1 on any.',
  brief: 'brief [--role <r>] [--session <s>] [--y] [--max <n>] [--now <t>]: a role\'s brief from the state service, as one bounded block of text already rendered by the view (its lists cut to fit --max bytes, default 8000). --y applies rule Y; Reads the service only; needs state.url/state.product (process.json or the environment).',
  'next-work': 'next-work [--now <t>]: the next work the charter allows, from the state service — the module order, the conversions, the open jobs, the waiting work and the slots (the /next view); "cannot say" where the order or a module\'s conversion is not recorded. Reads the service only.',
  owed: 'owed --session <s> [--y] [--now <t>]: what a session still owes from the state service — archives of the sessions it started whose jobs ended, notify after its merges, merges no longer waiting (ARCH), a test run after a notice (a job). Reads the service only.',
  anomalies: 'anomalies [--y] [--grace <n>] [--now <t>]: what the state service shows is off — merged-not-archived, ready-but-waiting, open-with-no-session, over-slots, work outside the charter — each only after `grace` minutes (default 10). --y applies rule Y. Reads the service only.',
  'merge-queue': 'merge-queue [--y] [--now <t>]: from the state service, the open jobs ready to merge, each with what (if anything) holds it, and the ones not ready with why. --y applies rule Y (a provider opened after a ready job\'s tests passed does not hold it), which can leave a verdict "unknown". Reads the service only.',
  ledger: 'ledger [--now <t>]: the job ledger from the state service — each job\'s stage times (opening to first test, to ready, ready to end, and the total), its test-run and pass/fail counts, and any current block, with medians across the jobs. A pure read; binds nothing. Reads the service only.',
  statuses: 'statuses [--now <t>]: the statuses the tool derives from the session facts it holds (C4) — each standing role resolved to its live session with its generation (a conflict flagged where more than one claims a role), and the slot and session counts (slots in use: open jobs not blocked plus live walking sessions). A pure read; binds nothing and takes no act on any session, reading only the store, never a session\'s memory. Reads the service only.',
  pool: 'pool [--json]: the product\'s write pool as the state service counts it — GitHub\'s 500 content writes an hour and 80 a minute at 95%, less PROCESS\'s own share (447 and 71), used and left in the sliding hour and minute, ARCH\'s reserve, and the hour\'s writes by role and by session. A pure read. Needs the service backend.',
  'pool reserve': 'pool reserve <count>: ARCH only — holds back <count> of the hour\'s content writes (at most half) for ARCH\'s own writes (merges, opening jobs), so the other roles wait first as the pool nears its limit; 0 lifts it. Kept beside the leases in the store, not as an event. Needs the service backend.',
  dashboard: 'dashboard [--y] [--now <t>] [--html]: the control panel\'s display half (D1) as one object composed from the store\'s views — running or halted, the tranche and round, the focus (charter), the slots, the job counts and the next work, the roles, the anomaly counts and the owner\'s latest words. The coordinator renders it to the owner\'s page; this prints it as JSON, or with --html the rendered control-panel page (the owner-approved design, live from the views). The next job is next-job\'s own pick, worked out as next-job works it out (the records, the tranche branch and the pull requests), telling the store nothing. A pure read; binds nothing. The tranche/round come from the store\'s current round record.',
  ask: 'ask <next | depends <module> | happened [--since <t>] | ahead | why <module> | moved [--round <n>] | told <pr>> [--max <n>] [--now <t>]: the tool interface (the build-plan redesign, decision item 5) — a decision- or change-question answered from the store\'s build state as one bounded block of plain text, already reasoned (cut to fit --max bytes, default 8000). next: what runs next — the next start, the merges in order with what holds each, what is not ready and why, the design questions with ARCH, the open jobs the machine does not track, the slots. depends <module>: its build state and job, its providers and users with theirs, the merge its job waits on and the merges it holds. happened: the merges, closes, blocks, runs and the transitions recorded with an effect, flag or hold, newest first. ahead: the derived plan in module order with its holds (the halt, the merge-frontier, the focus) and what the round owes. From the store\'s bounded versioning window: why <module>: the signal(s) that re-entered it into the plan (or parked it), when and from what. moved: every module\'s build-state moves since the current round began (--round <n>: the previous round, while the window keeps it). told <pr>: the users merge <pr> told, the items and places, and whether each answered. Says "cannot say" where the store lacks what the question needs. A pure read; binds nothing. Reads the service only, but for next\'s next start, which is next-job\'s own pick (the records, the tranche branch and the pull requests, as next-job reads them).',
  charter: 'charter: prints the tranche charter the state service holds (its kind, count and the owner\'s words), or that none is recorded. Reads the service only.',
  'charter set': 'charter set --kind <first-n|conversions-only|ordinary> --words "<the owner\'s words>" [--n <count>]: records the tranche charter (A1) in the state service, the words kept exactly; first-n needs --n. The write goes through the outage spool; an identical re-send collapses to a duplicate. Needs the service backend.',
  plan: 'plan: prints the build plan of purposes the state service holds — the ordered purposes, the current one (with its index) marked, the ones ahead and the ones past — or that none is recorded. The current purpose drives the charter, so gating is unchanged. Reads the service only.',
  'plan set': 'plan set --from <file>: records the build plan of purposes (A2; design part 2 §3, option B) in the state service. The file is a JSON array of purposes, or { "purposes": [...], "current"? }; each purpose needs a name and a gating kind (first-n|conversions-only|ordinary), with an optional focus, condition and n. The current purpose drives the charter. The write goes through the outage spool; an identical re-send collapses. Needs the service backend.',
  'plan advance': 'plan advance [--to <n>]: advances the build plan\'s current purpose (to the next, or to --to <n>) in the state service, which re-derives the charter from the new current purpose, or sets the default purpose once the plan is exhausted. The write goes through the outage spool. Needs the service backend.',
  words: 'words "<text>" [--where <x>]: records the owner\'s words exactly (A4) in the state service, which marks them marked (Decision:/Instruction:) or conversation. It does not replace the decision record (the authoritative committed capture); it lets the brief show his latest words. The write goes through the outage spool; an identical re-send collapses. Needs the service backend.',
  'scope widen': 'scope widen --what "<what the scope now covers>" [--modules a,b] [--words "<the owner\'s words>"]: records in the state service ARCH\'s widening of the tranche\'s scope beyond the charter. The choice to widen stays ARCH\'s judgment; this only makes the drift visible — the anomalies view raises scope_vs_charter for each widening logged after the charter was set. The write goes through the outage spool; an identical re-send collapses. Needs the service backend.',
  sessions: 'sessions --from <file>: records the session facts from a listing the role passes in (a JSON array, or { "sessions": [...] }, each entry with a session id, from the harness\'s own listing or hand-written): session.created for each, session.archived where the entry shows it archived, and session.liveness (ended) where it shows it ended, not archived (its slot freed), under natural keys so an unchanged re-run collapses. These feed the open_no_session and merged_not_archived anomalies and the owed-archive query (design part 2 §2). It takes no act on any session. The writes go through the outage spool. Needs the service backend.',
  listing: 'listing <module> [--at <commit>]: writes the product at that commit (default HEAD) into a folder outside the working tree and prints the module\'s listing: each item\'s means, its stated kinds and bounds, a message kind\'s channel (@message), and what the tool works out from its code; writes nothing to GitHub.',
  notify: 'notify <pr> | notify --sweep: for a merged pull request, prints the notice for each module whose files the merge changed, or whose item\'s meaning ARCH named or the job declared, in module order: its changed items (only a change of an item\'s stated types or bounds: what it accepts or hands back, accepting more included, its bound lines, a new type error, and a program it starts: its start arguments and output; its errors, other channels, settings, arguments written into and a constant\'s value within its type tell no one; describing, a part read as any value (none stated, or unknown) now stated, with the code unchanged or at the module\'s conversion, is none, and at a conversion every other change tells; an item the pull request records with push --same tells no one, nor does what takes it in only; a new item tells no one unless it changes what a name already used resolves to: a name another module answers in the tables of operations, or a name reached through a module that hands the provider on by export *), and the modules told, found in their uses files: users of a changed item, places outside the standard, tests that mock the provider, order faults (of a module with no uses file, read from its imports), and modules with no uses file that import it, directly or through a module that re-exports it, name a path into it or that the tool cannot follow; and, where the merge changes a package\'s version or the host\'s (the facility list\'s versions), a notice from that package to each module whose uses file names it. A module whose files the pull request changed and whose tests its test record ran whole on the merged result (a pass of scope whole module naming it in modules, at a commit from which the merge commit differs in uses files at most) is not told. Where the product\'s store takes a notice\'s reasons, sends each told user\'s whole reasons to the store first, then names them in its open job\'s block (printing that ARCH messages the job), or with no open job in the waiting-work record; with no such store, writes the reasons into the block, or into notice comments on the merged pull request, which the waiting-work record names. Where the store counts an open job\'s notices, notify <pr> runs no test for a told module with no open job: its waiting-work entry is marked untried, no job is handed out for it, round-done is not done while it waits, and the run\'s last line says to run notify --sweep. notify --sweep (no pull request; one pass at a time on a machine, held by a lock file beside the pacer\'s; a notify <pr> may run beside it) tries each module that has waiting notices and no open job once, the untried first, oldest first: its related tests for all its waiting notices run on the tranche\'s newest commit (in a worktree, the checkout\'s node_modules folders linked in), within one time limit for the pass (P4_ANSWER_BUDGET_MS, 20 minutes by default). A pass answers the notices in the store and takes their entries out; a failure, or tests that cannot run, marks them failed and gives the module work, so next-job hands out its told job, and no later pass tries them again. It prints how many modules it tried, answered and failed, and how many still wait (run it again).',
  check: 'check <module> [--files <list>]: prints each use of a module not before this one in the order (from its uses file; without one, its imports), each disagreement of a structured comment with its code, and of the code with a provider\'s stated interface, with file and line; exit 1 if any.',
  uses: 'uses <module>: reads the module\'s code and tests in the checkout under the coding standard (build text 2c), writes its uses file into the checkout (its uses, mocks among them; places outside the standard; order faults; copies; each package and host facility used; and what each of its items takes in of its providers\' errors and channels), and prints every reference in standard form, every place outside the standard with its rule and what it may refer to, the order faults, the copies, the candidate restated facts, what a conversion needs from a provider first, the packages and host facilities used, and what its items take in; writes nothing to GitHub. Where the uses data is held in the store alone (store mode: the store records uses.migrated), it writes no file and sends nothing, and says whether the data differs from the set the store holds for the checkout\'s branch.',
  related: 'related <pr>: lists a told job\'s related test files (those holding a place its uses file names for the changed items, or reaching one, and those reaching a line the job changed or changed by it, a line whose change is comments or layout only not counting as changed), each with the rule that put it there, and the files left out, from the merged result of the pull request into its base; runs nothing. With --reasons, prints instead every reason the job was told, whole, one on a line.',
  'notice migrate': 'notice migrate [--modules <a,b>]: ARCH runs this once (re-runnable) while no notify and no open runs. Each waiting notice whose reasons are in notice comments on GitHub has them sent to the store as they stand there, read back and compared; then the waiting-work record is rewritten once, each such entry naming its set in the store. Open jobs\' blocks and the notice comments are left as they are.',
  'notice verify': 'notice verify [--modules <a,b>]: the two-way check of notice migrate. Every waiting notice that names its reasons in the store has a whole set there with its digest, the same as its notice comments hold where they hold any; a waiting notice whose reasons are on GitHub only is a difference. Prints each difference; exit 1 on any. With --modules, those alone, which is not the clean check.',
  'notice export': 'notice export <pr>: the way back. Writes the reasons of that merge\'s waiting notices from the store back as notice comments on the merged pull request, checking each set against the digest its entry names first, rewrites the waiting-work record so those entries name the comments again, and has the store retire the sets written back. It covers waiting entries only: an open job\'s block that names a set in the store is not changed (its notice reads as the whole module\'s tests if the store form is withdrawn).',
  'notice orphans': 'notice orphans [--clear]: ARCH runs this once, at the move to answering notices in the store, while no notify and no open runs. Lists each reasons set the store holds that nothing names (no waiting-work entry, no open job carrying it, not answered); with --clear, tells the store they are cleared, and it retires them.',
  'walk open': 'walk open <internal|external>: opens the walk issue, titled with the tranche, round and kind, and writes its number into the round record.',
  'walk close': 'walk close <issue>: closes the walk issue once ARCH has placed every entry.',
  'walk write': 'walk write <issue> --session <n> --from <file>: writes walking session n\'s one comment on the walk issue, rewritten in place.',
  'walk read': 'walk read <issue> [<flaw>]: prints the walk issue\'s comments, or one flaw.',
  'walk text': 'walk text <session>: prints a walking session\'s starting instructions, filled with names and addresses only.',
  'walk areas': 'walk areas: lists the round\'s candidate internal and external areas from changed modules\' step headers and requirement endings (for a changed module that names none, its users\', read from their uses files), for ARCH to choose from.',
  'doc map': 'doc map: rewrites process/governing-map.json, the tool-kept map of the governing documents (design, decision record, build texts, starting texts; the set the process config names, else the default), from the documents: each document\'s bytes, its declared and actual length header, and its homes (a decision-record subject, a design or build section, a starting text). Writes nothing to GitHub.',
  'doc check': 'doc check [--strict]: prints the structural findings in the governing documents — a length header that disagrees with the file, a text over the single-text maximum, an area index over the 12,000-byte area-index limit (split it into two areas), a subject with two homes, and a map that is missing or out of step with the documents. With --base <commit> (the discipline gate) it also compares the working tree with that commit, home by home: a home that grew (longer), and added text repeating an eight-word run of another home (restated), are findings; a new home is reported with its bytes. The decision record is exempt from both. Flags only (exit 0); --strict exits 1 on any finding. Reads the checkout and the base through git alone.',
  'doc home': 'doc home "<subject>": finds the subject\'s one home in the map and prints its file, its line range, the section text, and the other sections of that file (the neighbourhood), so a change is folded at its home rather than appended. An exact subject match, else case-insensitive substring matches listed to choose from. Reads the checkout alone; the fold itself stays the session\'s judgment (stage B).',
  sizes: 'sizes [--strict] [--budgets <file>]: the C3 sizes report (flag-only). Prints every governing single text against the 60,000-byte single-text maximum, every role\'s starting text against the 8,192-byte / 10-rule maximum, and every reading set (process/reading-sets.json; in a product, the config\'s `reading` files plus the process set from the copy) against the 175,000-byte set maximum, marking each OVER, near (>= 90%) or ok; and each role against its budget (--budgets <file>, else the process folder\'s budgets.json, else the config\'s `budgets`; role -> bytes). Reads the checkout alone; --strict exits 1 on any over.',
  'doc update': 'doc update: the finalise step after a fold (stage B). Rewrites each governing document\'s length header to match its content and regenerates the map, so doc check passes; then reports any finding it cannot fix mechanically — a text over the maximum, or a subject folded into two homes — for the session to resolve by folding or splitting. Refuses nothing and adds no gate. Reads and writes the checkout alone; the session then commits the documents and the map by the ordinary flow (branch, push, open, merge).',
  'doc archive': 'doc archive: archiving by status (two-level indexes). In every area index of the governed set (kind `area`; by default process/areas/*.md), moves each entry — a top-level bullet or a bold-led paragraph — that carries `**RESOLVED` or `**SUPERSEDED` to the end of that area\'s archive (<area>-archive.md, then -archive-2.md and on, each opened when the last would pass the single-text maximum), leaves one pointer line to the archives in the area index, and rewrites the map. Judges nothing and rewrites no entry. Reads and writes the checkout alone.',
  'self-test': 'self-test [<pr>]: the records-check gate of the process\'s own repository (build text 1, section 6; GitHub re-runs no test that has passed). Works out the suites the pull request needs from its changed files (tool-fast: the tool, shims, the job and walking-session starting texts, or the workflow; notice-proof: also a file in the notice proof\'s closure; service: the state service or the workflow), runs each once in this session (committed, pushed, at the pull request\'s head), and writes the SHA-named self-test record comment, rewritten in place, naming the head commit and each suite\'s result and runtime; the required run reads it instead of re-running them. Where no suite is needed, says so and writes nothing. Exit 1 on a failure, with the last lines of its output and a record that says so.',
  'self-test verdict': 'self-test verdict --base <sha> --head <sha> --record <file>: on GitHub\'s machines only, the records-check — runs no test; works out the suites the change needs from the checkout (from where the head left the base to the head), reads the self-test record (the workflow writes the record comment to the file), and passes where no suite is needed, or where the record is for the head commit and lists every needed suite as passed; fails otherwise, saying why (run p4 self-test at the head). Writes the step summary, with each suite certified and its runtime.',
  'gate verdict': 'gate verdict --base <sha> --head <sha> --pr <n> --approvals <file> --record <file>: on GitHub\'s machines only, from the base\'s tool, the gate for changes to Process4 — passes a pull request that changes no file of the tool, the state service, the shims, a workflow or a governing text; otherwise refuses unless the file of approved changes as it stands on main (--approvals) holds a well-formed line for the pull request with approved: yes, the version the line names is the one at the head (the note\'s blob, or the head commit), and, where the line says audit: yes, the audit record (--record) is for the head commit with no open departure. Says why it refuses.',
  'audit record': 'audit record <pr> --from <file>: writes the audit record on the pull request, rewritten in place: the commit audited and every departure found, the earlier rounds\' among them, each open or closed (the file: {"commit": "<sha>", "departures": [{"text": "…", "open": true|false}]}). The required run reads it where the owner\'s line calls for the audit.',
  'run verdict': 'run verdict --base <sha> --base-ref <b> --branch <b> --draft <true|false> --head <sha> [--job-block <file>] [--job-record <file>] [--test-record <file>]: on GitHub\'s machines only, the required run: runs no test; reads the job block (ARCH\'s), the job\'s record (the job\'s) and the test record; passes where no test record is needed (scope nothing, every notice that reached the job one its record says needs no change, and for a told job its record of nothing to change; a draft passes at once), or where the test record stands for the head commit after every notice the job\'s record does not answer; fails otherwise, saying why.',
};

// GitHub is reached only for commands that need it; `run`, `listing` and `check` read the checkout alone.
const LOCAL = new Set(['listing', 'check', 'uses', 'uses migrate', 'doc map', 'doc check', 'doc home', 'doc update', 'doc archive', 'sizes', 'self-test verdict', 'gate verdict']);
export function context(name, overrides = {}) {
  const root = overrides.root || repoRoot();
  const ctx = {
    root,
    slug: name.startsWith('run ') || LOCAL.has(name) ? null : repoSlug(root),
    gh: github,
    log: console.log,
    wait: sleep,
    nowMs: () => Date.now(),
    // the role this machine's pacing is held to (pace.mjs): P4_ROLE, as the session's starting text sets it
    role: roleFor(root),
    ...overrides,
  };
  useRole(ctx.role);
  // In a product, a request that would wait asks once whether development is stopped, to borrow the idle jobs' shares
  // (pace.mjs, STOPPED_SHARES): the stop record, read through the product's record store.
  if (ctx.slug && existsSync(`${root}/process.json`)) {
    setStopProbe(() => !!recordStore(ctx).readRecords().records?.stop?.data?.stopped);
    // And, where the state service holds a live roster, flexes the backstopped limits (a minute and an hour) to it (pace.mjs
    // flexedShare): the /statuses view as a role -> live-count map, read only when a request would otherwise wait, fail-safe to
    // the static shares (liveNow swallows a throw, and liveFleet returns null for an empty/garbled answer). The view does not
    // show lanes, so the live lanes are counted from the product's `lanes` record, one more read of the records (the read the
    // stop probe makes); where that read fails or holds no such record, the lanes stay taken at their peak.
    const cfg = loadConfig(ctx.root);
    if (cfg?.state?.url || process.env.P4_STATE_URL) {
      setLiveProbe(() => {
        const st = serviceView(cfg, 'statuses', {}, { call: ctx.serviceCall });
        let lanes;
        try { lanes = recordStore(ctx).readRecords().records?.lanes?.data; } catch { lanes = undefined; }
        return liveFleet(st, lanes);
      });
      // And hands out GitHub's six pushes a minute to the repository across the product's machines (pace.mjs, the push
      // lease): each push asks the service's one object, race-free. Any failure falls back to the role's static share.
      setPushLeaseProbe(({ slug, role }) => servicePushLease(cfg, slug, role, { call: ctx.serviceCall }));
      // And counts every content write of the product's machines against GitHub's 500 an hour and 80 a minute (pace.mjs, the
      // write lease): each write asks the service's one object, in place of the role's minute and hour shares and ARCH's charge
      // for each job it opens. Any failure falls back to those shares.
      setWriteLeaseProbe(({ role }) => serviceWriteLease(cfg, role, { call: ctx.serviceCall, session: actingSession() }));
    }
  }
  return ctx;
}

// The live fleet pace.mjs flexes by: role -> live count from the state service's /statuses view (walking sessions are its
// live walk sessions), and the lanes from the `lanes` record's data where it is given whole ({ lanes: [...] }: its entries
// with live true). PROCESS, and the lanes where the record is not given or is garbled, are left out, so pace.mjs takes them
// at their peak (an unseen role is assumed present, never absent — conservative). Null for an empty or garbled answer,
// which keeps the static shares.
export function liveFleet(st, lanes) {
  if (!st || typeof st !== 'object' || (!st.roles && !st.counts)) return null;
  const r = st.roles || {};
  const c = st.counts || {};
  const m = { arch: r.arch ? 1 : 0, coordinator: r.coordinator ? 1 : 0, root: r.root ? 1 : 0, watcher: r.watcher ? 1 : 0, job: c.open_jobs, walker: c.walk_sessions };
  for (const k of Object.keys(m)) if (!Number.isFinite(m[k])) delete m[k];
  if (lanes && typeof lanes === 'object' && Array.isArray(lanes.lanes) && lanes.lanes.every((l) => l && typeof l === 'object')) m.lane = lanes.lanes.filter((l) => l.live === true).length;
  return m;
}

export function main(argv, overrides) {
  const a = parseArgs(argv.filter((x) => x !== '-h'));
  // The role, given in the command as --as <role> (the owner's "Decision: as recommended", 4 Dec 2026): a leading
  // P4_ROLE=<role> assignment keeps any allow rule from matching the line (the harness strips only known-safe variables), so
  // the role travels as an argument. P4_ROLE is still read where --as is not given, for sessions started before.
  if (typeof a.as === 'string') { process.env.P4_ROLE = a.as; delete a.as; }
  const two = a._.slice(0, 2).join(' ');
  const name = commands[two] ? two : a._[0];
  const log = overrides?.log || console.log;
  if (argv.includes('--help') || argv.includes('-h') || (a._.length === 1 && a._[0] === 'help')) {
    if (HELP[name]) log(HELP[name]);
    else for (const k of Object.keys(commands)) log(HELP[k] || k);
    return 0;
  }
  if (!commands[name]) {
    console.log(`commands: ${Object.keys(commands).join(', ')}`);
    return name ? 1 : 0;
  }
  a._ = a._.slice(name.split(' ').length);
  try {
    const ctx = context(name, overrides);
    // an un-migrated product runs only the migration's commands and the reads of its state (unmigrated.mjs, decision 5)
    refuseUnmigrated(ctx, name, a);
    // a print, never a stop: a config the command itself cannot read is that command's own failure to report
    if (!overrides?.root) {
      try {
        const cfg = loadConfig(ctx.root);
        const w = versionWarning(trancheConfig(ctx.root, cfg), toolVersion(), process.env, `the tranche branch (${cfg?.tranche_branch})`);
        if (w) ctx.log(w);
      } catch { /* none */ }
    }
    const code = commands[name](ctx, a) ?? 0;
    if (code === 0) ctx.log('ok');
    return code;
  } catch (e) {
    if (e instanceof Fail) { console.log(`p4 ${name}: ${e.message}`); return 1; }
    throw e;
  }
}

// The commands that read a product's code may read the whole product twice, which on a large product needs more
// memory than node gives by default (build text 1b, command 11, "Limits"). They run with most of the machine's memory: the
// node flag that allows it, or null where the default already allows that much or the run already carries it.
const READS_CODE = new Set(['listing', 'notify', 'check', 'uses', 'push', 'state import']);
export function heapFlag(name, { total = totalmem(), limit = getHeapStatistics().heap_size_limit, env = process.env } = {}) {
  if (!READS_CODE.has(name) || env.P4_HEAP) return null;
  const mb = Math.floor((total / 1048576) * 0.75);
  return limit / 1048576 >= mb ? null : `--max-old-space-size=${mb}`;
}

// The commands a run cut short may simply be run again: `uses` reads the checkout and writes one file whole from it; `push`
// rewrites each uses file against the head commit, sends a commit GitHub already holds as nothing new, and records in the
// store under keys a re-run repeats (decision 6).
const RERUN_SAFE = new Set(['uses', 'push']);

/**
 * Runs the command again in a process with the heap `flag`, and gives its exit code. A process ended by a signal has no
 * exit code and may have printed nothing (the kernel's kill for a memory limit is SIGKILL: no handler runs, nothing is
 * flushed): that is said plainly on stderr, with the signal, and the code is 128 + the signal's number, as a shell gives.
 */
export function relaunch(flag, name, args, { spawn = spawnSync, say = (l) => process.stderr.write(`${l}\n`), env = process.env } = {}) {
  const r = spawn(process.execPath, [flag, ...args], { stdio: 'inherit', env: { ...env, P4_HEAP: '1' } });
  if (typeof r.status === 'number') return r.status;
  if (r.signal) {
    const why = r.signal === 'SIGKILL'
      ? 'most likely the machine\'s memory limit (the kernel ends a process this way when the machine runs out, as when another p4 command that reads code runs at the same time)'
      : 'not the tool\'s own exit';
    const again = RERUN_SAFE.has(name)
      ? 'running it again is safe: it does again only what it had not finished; run it when no other p4 command is running'
      : 'what it had done before then stands, and what it had not is not done; run it again when no other p4 command is running';
    say(`p4 ${name}: the run was ended by the signal ${r.signal} before it finished, and may have printed nothing: ${why}; ${again}`);
    return 128 + (osConstants.signals[r.signal] ?? 0) || 1;
  }
  say(`p4 ${name}: the run could not be started${r.error ? ` (${r.error.message})` : ''}`);
  return 1;
}

// Resolve symlinks on BOTH sides before comparing. The fetch line invokes the tool through a symlink
// (/root/process4/current -> the real copy), and Node realpaths import.meta.url but keeps argv[1]'s symlink
// spelling, so a raw href comparison is false under the symlink and main() would silently never run (exit 0,
// no output). realpathSync on both makes the symlinked and the direct invocations compare equal; an import
// (argv[1] is the test runner, not this file) still compares unequal, so importing p4.mjs never runs main().
let invokedDirectly = false;
try { invokedDirectly = !!process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); } catch { invokedDirectly = false; }
if (invokedDirectly) {
  // Resolve a two-word command name (e.g. "state import") the way main() does, so the heap flag applies to it too.
  const words = process.argv.slice(2).filter((x, i, all) => !x.startsWith('-') && all[i - 1] !== '--as');
  const name = commands[words.slice(0, 2).join(' ')] ? words.slice(0, 2).join(' ') : words[0];
  const flag = heapFlag(name);
  if (flag) {
    process.exitCode = relaunch(flag, name, [process.argv[1], ...process.argv.slice(2)]);
  } else {
    process.exitCode = main(process.argv.slice(2));
  }
}
