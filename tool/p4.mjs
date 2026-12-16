#!/usr/bin/env node
// The Process4 tool: one program, a fresh process for each command, run from the read-only copy.
// Usage: node <copy>/tool/p4.mjs <command> [arguments]
//
// Two sets of commands. A product (a repository with process.json) runs the commands of tool/lib/build/, which read and write
// its store (the store and notice design of 14 December 2026, process/research/to-the-rule-14dec/design-iteration-3.md); every
// product has a store, and a store command run where none is configured fails plainly saying so. Process4's own repository
// (no process.json, no store) runs the commands of tool/lib/own/ and the ones both share: its three records on its GitHub
// issue, its records-check gate, and its pull requests (design section 5).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { constants as osConstants, totalmem } from 'node:os';
import { join } from 'node:path';
import { getHeapStatistics } from 'node:v8';
import { fileURLToPath } from 'node:url';
import { github, parseBlock } from './lib/github.mjs';
import { CONFIG_FILE, loadConfig, trancheConfig, versionWarning } from './lib/config.mjs';
import { docMapCmd, docCheckCmd, docHomeCmd, docUpdateCmd } from './lib/govdoc.mjs';
import { sizesCmd } from './lib/sizes.mjs';
import { docArchiveCmd, docGateCmd } from './lib/docgate.mjs';
import { roleFor, setLiveProbe, setPushLeaseProbe, setStopProbe, setWriteLeaseProbe, useRole } from './lib/pace.mjs';
import { store } from './lib/store.mjs';
import { branch } from './lib/branch.mjs';
import { latestVersion, releasePrepare, releasePublish } from './lib/release.mjs';
import { selfTest, selfTestVerdict, SELFTEST_MARK } from './lib/selftest.mjs';
import { AUDIT_MARK, auditRecord, gateVerdict } from './lib/gate.mjs';
import { walkOpen, walkClose, walkWrite, walkRead, walkText, walkAreas } from './lib/walk.mjs';
import * as own from './lib/own/pulls.mjs';
import * as ownRecords from './lib/own/records.mjs';
import { approve, land } from './lib/own/approve.mjs';
import { commands as jobCommands } from './lib/build/jobs.mjs';
import { commands as verdictCommands } from './lib/build/verdict.mjs';
import { commands as mergeCommands } from './lib/build/merge.mjs';
import { commands as trancheCommands } from './lib/build/tranche.mjs';
import { commands as fillCommands } from './lib/build/fill.mjs';
import { commands as controlCommands, pushLease, statuses, stopped, writeLease } from './lib/build/controls.mjs';
import { commands as handoutCommands } from './lib/build/handout.mjs';
import { commands as checkCommands } from './lib/build/check.mjs';
import { commands as viewCommands } from './lib/build/views.mjs';
import { commands as recordCommands } from './lib/build/records.mjs';
import { commands as codeCommands } from './lib/build/code.mjs';
import { Fail, fail, git, parseArgs, repoRoot, repoSlug, sleep } from './lib/util.mjs';

const pr = (a) => {
  const n = Number(a._[0]);
  return Number.isInteger(n) && n > 0 ? n : fail('name the pull request by its number');
};

// For ready/results/close in Process4's own repository: the pull request number if given, else the one open pull request of
// the branch named with --branch, else of the current branch.
const prOf = (ctx, a) => {
  if (a._[0] != null) return pr(a);
  const b = (typeof a.branch === 'string' && a.branch) || git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ctx.root });
  if (b === 'HEAD') fail('the checkout is detached; name the pull request by its number, or its branch with --branch <b>');
  const found = ctx.gh.prForBranch(ctx.slug, b) || ctx.gh.lastPRForBranch?.(ctx.slug, b);
  return found?.number || fail(`no pull request for the branch ${b}; name it by its number`);
};

// A block as the required run's workflow wrote it to a file: the comment's body, or its JSON alone. None when the file is
// absent or empty, or holds no block.
function readBlockFile(file, mark) {
  if (typeof file !== 'string' || !existsSync(file)) return null;
  const text = readFileSync(file, 'utf8').trim();
  if (!text) return null;
  const b = parseBlock(text, mark);
  if (b) return b.data;
  try { return JSON.parse(text); } catch { return null; }
}

// The commands of both: a working branch, the governing documents and the sizes, releases, the version a move adopts.
const SHARED = {
  branch: (ctx, a) => branch(ctx, a._[0], a.into),
  'latest-version': (ctx) => latestVersion(ctx),
  'release prepare': (ctx, a) => releasePrepare(ctx, a._[0], a),
  'release publish': (ctx, a) => releasePublish(ctx, a._[0], a),
  'doc map': (ctx) => docMapCmd(ctx),
  'doc check': (ctx, a) => (a.base !== undefined ? docGateCmd(ctx, a) : docCheckCmd(ctx, a)),
  'doc home': (ctx, a) => docHomeCmd(ctx, a._[0]),
  'doc update': (ctx) => docUpdateCmd(ctx),
  'doc archive': (ctx) => docArchiveCmd(ctx),
  sizes: (ctx, a) => sizesCmd(ctx, a),
};

/** A product's commands (tool/lib/build/), on its store. */
export const PRODUCT = {
  ...SHARED,
  ...jobCommands, ...verdictCommands, ...mergeCommands, ...trancheCommands, ...fillCommands, ...controlCommands,
  ...handoutCommands, ...checkCommands, ...viewCommands, ...recordCommands, ...codeCommands,
  'walk open': (ctx, a) => walkOpen(ctx, a._[0]),
  'walk close': (ctx, a) => walkClose(ctx, a._[0]),
  'walk write': (ctx, a) => walkWrite(ctx, a._[0], a),
  'walk read': (ctx, a) => walkRead(ctx, a._[0], a._[1]),
  'walk text': (ctx, a) => walkText(ctx, a._[0]),
  'walk areas': (ctx) => walkAreas(ctx),
};

/** Process4's own repository's commands (tool/lib/own/), with no store. */
export const OWN = {
  ...SHARED,
  push: (ctx) => own.push(ctx),
  open: (ctx, a) => own.open(ctx, a),
  ready: (ctx, a) => own.ready(ctx, prOf(ctx, a)),
  results: (ctx, a) => own.results(ctx, prOf(ctx, a)),
  merge: (ctx, a) => own.merge(ctx, pr(a)),
  close: (ctx, a) => own.close(ctx, prOf(ctx, a)),
  'state read': (ctx, a) => ownRecords.stateRead(ctx, a._, a),
  'state write': (ctx, a) => ownRecords.stateWrite(ctx, a._[0], a),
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
    const approvals = typeof a.approvals === 'string' && existsSync(a.approvals) ? readFileSync(a.approvals, 'utf8') : '';
    return gateVerdict(ctx.root, { base: a.base, head: a.head, pr: Number(a.pr), approvals, record: readBlockFile(a.record, AUDIT_MARK), log: ctx.log });
  },
  'audit record': (ctx, a) => {
    if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file>');
    let data;
    try { data = JSON.parse(readFileSync(a.from, 'utf8')); } catch (e) { fail(`${a.from} is not JSON: ${e.message}`); }
    return auditRecord(ctx, pr(a), data);
  },
  // The hand-work around the owner's one dialog (process/research/finishing-a-change-15dec.md): approve checks the change and
  // prints his line on a clean branch; --land, after he allowed the edit, merges the line and then the change.
  approve: (ctx, a) => {
    if (a.land === undefined) return approve(ctx, pr(a), a);
    return land(ctx, pr(typeof a.land === 'string' && a._[0] == null ? { _: [a.land] } : a));
  },
};

// What each command does, printed by --help (or -h) and nothing else: a help flag never acts. A name both sets hold, with a
// different act in each, has a line for each.
const SHARED_HELP = {
  branch: 'branch <name> [--into <branch>]: makes job/<module>.<n> or work/<what> from the newest commit of the tranche branch (process.json), else of --into or the default branch, and pushes it (paced as push is); it leaves the checkout on a work/ branch it made, the working tree\'s changes carried, and where it is for a job\'s branch or one that exists already; its last line says which branch the checkout is on, in capitals where git would not switch.',
  'latest-version': "latest-version: prints the newest commit of the process repository's main (what a move to the latest version adopts), and whether it differs from the one process.json pins; reads only.",
  'release prepare': "release prepare <version> --notes <file> [--file <built file>]...: makes an unpublished release at main's newest commit with the notes and files; with --development, a published pre-release with its tag.",
  'release publish': 'release publish <version> --approval "<the owner\'s words>": publishes the prepared release of that version; prints the owner\'s words back, unjudged.',
  'doc map': 'doc map: rewrites process/governing-map.json, the tool-kept map of the governing documents, from the documents: each document\'s bytes, its declared and actual length header, and its homes. Writes nothing to GitHub.',
  'doc check': 'doc check [--strict] [--base <commit>]: prints the structural findings in the governing documents (a length header that disagrees with the file, a text over the single-text maximum, an area index over its limit, a subject with two homes, a map out of step); with --base, also a home that grew and added text repeating an eight-word run of another home. --strict exits 1 on any finding.',
  'doc home': 'doc home "<subject>": prints the subject\'s one home in the map, its file, line range and section text, and the other sections of that file.',
  'doc update': 'doc update: rewrites each governing document\'s length header to match its content and regenerates the map; reports what it cannot fix mechanically.',
  'doc archive': 'doc archive: in every area index, moves each entry marked **RESOLVED or **SUPERSEDED to the end of that area\'s archive, leaves one pointer line, and rewrites the map.',
  sizes: 'sizes [--strict] [--budgets <file>]: every governing single text against the 60,000-byte maximum, every role\'s starting text against 8,192 bytes and 10 rules, every reading set against 175,000 bytes, and each role against its budget; --strict exits 1 on any over.',
};
export const PRODUCT_HELP = {
  ...SHARED_HELP,
  open: 'open --module <name> [--session <id>] [--correction "<words>"] [--branch <b>] | --title "<t>" [--into-main | --into <branch>] [--branch <b>]: ARCH opens the job\'s draft pull request and records the job in the store with the work it hands out (refused while the owner\'s stop stands, or where the module has an open job or a check session holds it, is frozen until the round ends, has no work the purpose and scope allow, is finished for the round (a flaw of it, whatever its state now, was handed back in this round), or has only notices no check has failed, which are a check session\'s; the owner\'s module-first note puts a module first in the plan and passes none of these), then prints the work, the module\'s notice rows and the job\'s starting text. A job\'s pull request goes into the tranche\'s branch: --into-main and --into go with --title only, and are refused with --module. With the pull request open already: records what the store lacks of the opening, brings a version move onto the branch (carrying its pass), and with --session writes the new session on the job\'s row (a dead job replaced). --correction, for a conversion only: ARCH names in its work the correction of a test of its own module that already fails (added once to an open conversion\'s work).',
  push: 'push [--blocked <module>[,<module>] "<why>" | --unblocked "<why>"] [--meaning <item> "<was; is now>"]... [--same <item> "<why>"]... [--notice-nothing "<why>" [--notice <n>]]: pushes the current working branch (job/, work/ or drop/), never forced, through the pacer. For a job\'s open pull request: sends its module\'s uses and interface rows that differ from the branch\'s rows in the store (worked out from its code; not compared with the shared commit), carries a pass across a change of the process version alone, and prints the preflight (a warning: what a merge would change and whom it would tell). The flags are the job\'s facts on its row: a block (it ends when each module named has merged), its end (of a block on a provider: never of its module\'s third failed run, which it says still holds), a declared change of meaning or an item the same, and notice rows needing no change (those up to merge count n, or all; not a whole-module row nor one whose check failed, a check session\'s).',
  test: 'test [<pr>] [--branch <b>] [--provider <module> "<why>"]: in a clean checkout at the pull request\'s head, takes the newest shared code in and sends the job\'s rows with the commit taken in, again until the store\'s rows describe it (stopping where a merge is not yet recorded, for ARCH); runs the tests once (the whole module for a whole-module notice, a change of its own running code, or a notice row marked "check failed" whose related list is empty, else the related tests of its notice rows, or none); records the run in the store naming the notice rows it covered (a pass deletes them) and writes the verdict comment for the head; a fail marks no notice row (only a check session\'s does), sets the job not ready and puts the pull request, a job\'s or not, back to draft (at the module\'s third, the job is blocked by it, a design question, its slot freed, until question settle, its job\'s merge, or a fail taken off as a provider\'s brings the count under three). With --provider a fail is recorded as that provider\'s, not counted, and it says whether the count still holds the job blocked. A run at the same head is not run again, unless a notice reached the module after a pass there that did not cover it. For a pull request that is not a job\'s the store keeps its last run (the commit and the result), from the fill on (before it, test says the fill comes first): one at the same commit runs nothing and says what the store holds, and after a pass or none asks GitHub for a run where the pull request is ready. Exit 1 on a fail.',
  ready: 'ready [<pr>] [--branch <b>]: marks the pull request ready. A job\'s: only where the store\'s last run is a pass at the head that covered every notice row waiting for its module, or no run is needed (no running code under a module changed and no notice waits: "none" is recorded on the job\'s row and written as the verdict first); never where the store\'s run at the head is a fail; the store records it ready; a conversion\'s report goes to the store for ARCH. Another pull request, by the store\'s last run of it: never on a fail at the head; on a pass or none there; else where no tests are needed (the tranche\'s own pull request into main among them) "none" is recorded and written as the verdict first, and otherwise it says to run test; before the fill it says the fill comes first. On a pull request already ready, GitHub is asked for a run.',
  results: 'results [<pr>] [--branch <b>]: what the store holds of the job: its last run (at the head or not, the notice rows it covered), the module\'s failed runs, ready, block, the notice rows waiting. No check run is read.',
  close: 'close [<pr>] [--branch <b>] [--nothing-to-change "<why>"]: closes the pull request unmerged and records it (one closed on GitHub is recorded the same way, and so is a job\'s merged on GitHub into a base that is not the tranche\'s branch: its job ends, no merge is recorded and no one is told; for one that is not a job\'s, the store\'s last run of it stays, so a reopen finds a fail still there, until the tranche ends); with the flag, first records that its notice rows need no change, and where the job declared an item of its own changed, marks it ready instead.',
  related: 'related <pr>: lists the job\'s related test files for its notice rows, as test chooses them, on the merged result of its head into its base, each with the rule that put it there, and those left out; runs nothing.',
  'failed-runs': 'failed-runs <pr>: the module\'s count of failed runs, kept until its job merges or ARCH settles the design question (a run traced to a provider not counted, and taken off where the job records it so); at three or more the job is blocked by its module\'s third failed run, its slot freed, whichever job of the module failed, and the line for ARCH says so.',
  'run verdict': 'run verdict --head <sha> --verdict <file> [--draft <true|false>]: on GitHub\'s machines only, the required run module-tests: runs no test; passes where the verdict comment (written to the file) is for the head with pass or none; a draft passes at once.',
  merge: 'merge <pr> [--meaning [<module>:]<item> "<was; is now>"]...: records first every merge of the shared branch the store has not recorded; refuses where the owner\'s stop stands (a job\'s pull request, a drop\'s, a tranche\'s opening or the tranche\'s into main, and any other whose changes touch a module\'s files, the module list or a requirements file, naming which, the module list read at the merge base and at the head; another, a version move or a record of the owner\'s words, still merges), a notice waits for the job\'s module, or a job, not blocked, is open on a module it directly uses (then it waits), or the pull request is a job\'s whose job has ended (ARCH opens it again with open --module), or a job\'s whose base is not the tranche\'s branch (changed outside the tool: ARCH sets it back, or closes it), and holds, merging nothing, a pull request the owner\'s held-merge note names; merges at the head commit (where GitHub says the required run is in progress, it asks again every 30 seconds, ten minutes at most, and stops at the first answer that the required check is failing; where GitHub says the required check is failing or expected, no run having started, it stops at once, saying that test or ready at the present head comes first); then records the merge from its own code, oldest first after any not yet recorded, printing the open jobs told; the store\'s step that records a job\'s merge ends the owner\'s module-first note for its module. Run on a merged pull request, it records what is not yet recorded; on a job\'s merged into another base by hand, its job row open, it says to run close. The store\'s last run of a pull request that is not a job\'s is deleted at its merge, whatever its base and however it was merged; every one is deleted when the tranche ends (its merge into main, or a drop). The tranche\'s pull request into main is recorded alone after the report. --meaning (repeatable): ARCH names a change of meaning of an item on its own pull request, which has no job row to hold it; the merge sends it as what ARCH names, a change of the item of the one module the merge changes that offers it (where two do, it fails before merging and asks for <module>:<item>). Run again once the merge is recorded, it says the merge is recorded and that a meaning named now is not carried, and exits 0.',
  drop: 'drop --tranche <name>: for ARCH, makes drop/<name> from the tranche branch\'s newest commit with each module\'s code and tests back to main\'s, the requirements the tranche marked met that main does not marked not yet met again, pushes it and opens a draft pull request into the tranche branch with the verdict "none"; refused while the owner\'s stop stands, before anything is pushed. Its merge (merge) prints the tranche\'s report and undoes the tranche in the store.',
  'rows reread': 'rows reread: on a version move that changes how the tool reads code, every module\'s uses and interface rows read again from the commit the store\'s rows describe, and each open job\'s from its head; nothing else changes.',
  fill: 'fill --from <file> [--uses <dir> --records <file>]: ARCH fills a store that holds no rows yet, once (a record written before it is replaced where the fill carries one of its key, kept otherwise; sessions written before it stay; a second fill is refused), one module at a time and a few rows a request, a fill that stopped going on from the modules it wrote: the modules from the module list at the tranche tip, their interface rows from the code, their uses rows from the old store\'s export (--uses) or, with none, from the code; requirement rows from the files; with --uses and --records, the open jobs, the open tranche\'s conversions, the flaws and records of the old store; the round and purposes from ARCH\'s file, and the slots, the stop and a scheduled stop from it only where the store holds none (one set before the fill is kept). Sets the commit the rows describe last.',
  plan: 'plan: the ordered purposes the store holds, each with its name, kind, focus, condition and whether it sends notices, the current one marked.',
  'plan set': 'plan set --from <file>: records the purposes (a JSON array, or { "purposes": [...] }: each a name, a kind, an optional n, modules, work and condition, and notices "none" for one that sends none); the first is current. Records first any merge not yet recorded; prints the open jobs a full round told.',
  'plan advance': 'plan advance: ARCH judges the current purpose\'s condition met: records first any merge not yet recorded, then the next purpose becomes current (after the last, the default); under the owner\'s scheduled stop at the end of the purpose (the one its note names, or the current one), sets his stop instead. Prints the open jobs a full round told.',
  'scope widen': 'scope widen --modules <module>[,<module> R<n>]...: the tranche\'s scope takes in what is named; the requirement rows are read again from the tranche tip.',
  'round open': 'round open [--tranche <name>]: ARCH opens the next round of the tranche (under the owner\'s scheduled stop at the end of the round, sets his stop instead); with --tranche, a new tranche\'s first round from main (refused while the stop stands): the scope ends, and where main holds more, a pull request of main into the tranche branch is opened, its merge recorded as the tranche\'s opening.',
  flaw: 'flaw --module <m> --words "<words>": records a flaw a walk found or a job reported against a module.',
  'flaw aside': 'flaw aside <id>: ARCH sets a flaw aside as not fixable in this tranche; it stops being work.',
  'question settle': 'question settle <module>: ARCH settles the module\'s design question; its count of failed runs is none, so the block of its third failed run on its open job ends (a block on a provider stays).',
  'report take': 'report take [<module>]: prints a conversion\'s report, then deletes from the store the report it printed (a lost answer loses none); with none named, lists those waiting.',
  sessions: 'sessions [--from <file> | --archive <id>]: with --from, records a session listing: archived or ended sessions archived (a check session\'s notice rows wait again), live ones with a role recorded, a live job session written on its job; with --archive, archives that session; with neither, prints the statuses.',
  slots: 'slots: the slots in use (the number is the owner\'s: the coordinator writes it from his word as a slot-number standing note).',
  pool: 'pool [--json]: the product\'s write pool as the store counts it: the hour and the minute, used and left, the hour\'s writes by role, and ARCH\'s reserve.',
  'pool reserve': 'pool reserve <count>: ARCH only: holds back <count> of the hour\'s content writes for its own; 0 lifts it.',
  'next-job': 'next-job: from the store\'s plan, the module to open a job for now (a told module earlier than the latest running job first, above the slots), with its work and kind; or a check session to start; or none, and why.',
  'next-work': 'next-work: the plan as the store calculates it, whole.',
  owed: 'owed: what ARCH owes: the open jobs told (to message), the ready jobs that may merge, design questions, conversion reports.',
  'merge-queue': 'merge-queue: the ready jobs, earliest in the order first, each with what it waits for.',
  brief: 'brief [--max <n>]: a role\'s brief from the store, as one bounded block of text.',
  'check-next': 'check-next --session <name>: a check session\'s one command: asks the store for a module whose only work is notices, takes in the newest shared code, runs its related tests once (the whole module\'s for a whole-module notice) and sends the result: a pass deletes the rows covered, a fail marks them "check failed". Says when none waits, and the session ends.',
  'check-text': 'check-text <n> [--by <session>]: refused while the owner\'s stop stands; ARCH records check session n in the store (role check, named check-<n>) and prints its starting text, filled with names and addresses only.',
  dashboard: 'dashboard [--html]: what governs and the progress, from the store; with --html, the control panel page.',
  statuses: 'statuses: the roles, the slots and the session counts, from the store.',
  ask: 'ask <next | depends <module> | happened [--round <n>] | ahead | why <module> | moved [--round <n>] | told <pr>> [--max <n>]: a short, already reasoned answer from the store; happened --round <n> is the account of that round.',
  'state read': 'state read [<record> ...]: prints the product\'s records from its store (the stop, the round and the scheduled stop shown as records); each record\'s version is kept on this machine.',
  'state write': 'state write <record> --from <file>: rewrites one record in the store, refused where it changed since this machine read it; the stop, the round (and its scope) and the scheduled stop and slot number in standing-notes go to their cells; a standing note that has ended is left out; a lane the lanes record no longer names has ended, and its handover is deleted.',
  listing: 'listing <module> [--at <commit>]: prints the module\'s listing at that commit (default HEAD): each item\'s means, its stated kinds and bounds; writes nothing.',
  uses: 'uses <module>: reads the module\'s code and tests in the checkout, as push reads them, and prints what a conversion\'s first step lists: every reference in standard form, by provider and item; every place outside the standard, with its rule and the modules it may refer to; every order fault; the copies; every literal exactly equal to a value an earlier module offers; and what a conversion needs from a provider first. Writes nothing.',
  check: 'check <module> [--files <list>]: prints each use of a module not before this one in the order (its uses read from its code), each disagreement of a structured comment with its code and of the code with a provider\'s stated interface; exit 1 if any.',
  'walk open': 'walk open <internal|external>: opens the walk issue, titled with the tranche, round and kind, and writes its number into the walk\'s record in the store\'s round; refused while the owner\'s stop stands.',
  'walk close': 'walk close <issue>: closes the walk issue once ARCH has placed every entry.',
  'walk write': 'walk write <issue> --session <n> --from <file>: writes walking session n\'s one comment on the walk issue, rewritten in place.',
  'walk read': 'walk read <issue> [<flaw>]: prints the walk issue\'s comments, or one flaw.',
  'walk text': 'walk text <session>: prints a walking session\'s starting instructions, filled with names and addresses only, from the walk\'s record in the store\'s round.',
  'walk areas': 'walk areas: lists the round\'s candidate internal and external areas from the step headers and requirement endings of the modules the round merged or a notice waits for (for one that names none, its users\'), for ARCH to choose from.',
};
export const OWN_HELP = {
  ...SHARED_HELP,
  push: 'push: pushes the current working branch (work/), never forced, through the pacer, bringing in first the tool\'s own commits it lacks; warns of tracked changes it did not carry.',
  open: 'open --title "<t>" [--into-main | --into <branch>] [--branch <b>]: opens a draft pull request of the branch into the default branch (or the one named); with one open already, prints it.',
  ready: 'ready [<pr>] [--branch <b>]: marks the pull request ready, which starts tool-tests; ready already with no run on its head, puts it to draft and marks it ready again.',
  results: 'results [<pr>] [--branch <b>]: the tool-tests run\'s state on the head commit, and for a failure the last lines of its output.',
  merge: 'merge <pr>: merges with a merge commit at the head commit, after GitHub\'s one merge a minute; where tool-tests is in progress, waits for it to end (up to ten minutes) and asks once more.',
  close: 'close [<pr>] [--branch <b>]: closes the pull request unmerged.',
  'state read': 'state read [<record> ...] [--repository <owner/name>]: prints the records named of the shared state on the GitHub issue, or all: handover-process, lanes, changes and the lanes\' handovers (handover-lane-<name>); a product\'s record name is refused.',
  'state write': 'state write <record> --from <file> [--create]: rewrites one record in place on the GitHub issue (handover-process, lanes, changes or a lane\'s handover-lane-<name>; a product\'s record name is refused); --create makes the issue and its records (handover-process, lanes, changes) once. A handover over 8,000 bytes is refused.',
  'self-test': 'self-test [<pr>]: the records-check gate of the process\'s own repository: works out the suites the pull request needs from its changed files, runs each once in this session at the pull request\'s head, never again on code it has passed on (a suite\'s pass is checked and carried where none of its files changed since the commit the record names for it; a failed one is run again), and writes the SHA-named self-test record comment that tool-tests reads instead of re-running them. Exit 1 on a failure.',
  'self-test verdict': 'self-test verdict --base <sha> --head <sha> --record <file>: on GitHub\'s machines only: runs no test; passes where no suite is needed, or where the record is for the head and lists every needed suite as passed.',
  'gate verdict': 'gate verdict --base <sha> --head <sha> --pr <n> --approvals <file> --record <file>: on GitHub\'s machines only, from the base\'s tool: passes a pull request that changes no file of Process4, or one main\'s approved-changes.md approves at its head (with its audit record where the line calls for one); otherwise says why it refuses.',
  'audit record': 'audit record <pr> --from <file>: writes the audit record on the pull request, rewritten in place: the commit audited and every departure found, each open or closed.',
  approve: 'approve <pr> --full-path <yes|no> --audit <yes|no>: before the owner\'s dialog: checks that the pull request is open and a process change, that its self-test record stands for its head, with --audit yes that its audit record stands for the head with no open departure, and that the working tree is clean (where main\'s process/approved-changes.md approves this head already it says so and stops); then makes work/approve-<pr>-<first 10 of the head> from main\'s newest commit (or uses the one an earlier run made, where it holds nothing but main), leaves the checkout on it and prints the line to add as the file\'s last line with the edit tool. It never writes that file.\n'
    + '  approve <pr> --land: after the owner allowed the edit: checks that the checkout is on the line\'s branch and holds, beyond main, exactly one line added at the end of process/approved-changes.md approving this pull request at its present head (where the line names an earlier head, the head having moved, it commits that file on the branch in the checkout only, lands nothing and says approve is to be run again for a new line); then commits that file alone, pushes, opens the line\'s pull request into main, marks it ready, waits for tool-tests and merges it; then starts tool-tests anew on <pr> (so it is judged against main with the line), waits for it to pass, merges <pr> and leaves the checkout on main\'s newest commit. Run again after a failure, it goes on from where it stands.',
};

/** Whether the repository at `root` is a product (has process.json); Process4's own repository has none. */
const isProduct = (root) => existsSync(join(root, CONFIG_FILE));

// GitHub is reached only for commands that need it; these read the checkout alone.
const LOCAL = new Set(['listing', 'check', 'uses', 'doc map', 'doc check', 'doc home', 'doc update', 'doc archive', 'sizes', 'self-test verdict', 'gate verdict']);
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
  // In a product with a store, the pacer (pace.mjs) asks the store, only when a request would otherwise wait: whether the
  // owner's stop stands (to borrow the idle jobs' shares), the live fleet (to flex the backstopped limits: GET /statuses, the
  // lanes from the `lanes` record), a push lease (six pushes a minute per repository) and a write lease (the product's
  // content writes). Each answers within two seconds or throws, and pace.mjs then holds to the role's static share.
  const cfg = ctx.slug && isProduct(root) ? loadConfig(root) : null;
  if (cfg && (cfg.state?.url || process.env.P4_STATE_URL) && (cfg.state?.product || process.env.P4_PRODUCT)) {
    setStopProbe(() => stopped(cfg));
    setLiveProbe(() => {
      let lanes;
      try { lanes = store(cfg).get('/records', { key: 'lanes' })?.data?.data; } catch { lanes = undefined; }
      return liveFleet(statuses(cfg), lanes);
    });
    setPushLeaseProbe(({ slug, role }) => pushLease(cfg, slug, role));
    setWriteLeaseProbe(({ role }) => writeLease(cfg, role));
  }
  return ctx;
}

// The live fleet pace.mjs flexes by: role -> live count from the store's /statuses (walking sessions are its live walk
// sessions, check sessions its live check sessions), and the lanes from the `lanes` record's data where it is given whole
// ({ lanes: [...] }: its entries with live true). PROCESS, and the lanes where the record is not given or is garbled, are left
// out, so pace.mjs takes them at their peak. Null for an empty or garbled answer, which keeps the static shares.
export function liveFleet(st, lanes) {
  if (!st || typeof st !== 'object' || (!st.roles && !st.counts)) return null;
  const r = st.roles || {};
  const c = st.counts || {};
  const m = { arch: r.arch ? 1 : 0, coordinator: r.coordinator ? 1 : 0, root: r.root ? 1 : 0, watcher: r.watcher ? 1 : 0, job: c.open_jobs, walker: c.walk_sessions, check: c.check_sessions };
  for (const k of Object.keys(m)) if (!Number.isFinite(m[k])) delete m[k];
  if (lanes && typeof lanes === 'object' && Array.isArray(lanes.lanes) && lanes.lanes.every((l) => l && typeof l === 'object')) m.lane = lanes.lanes.filter((l) => l.live === true).length;
  return m;
}

/** The commands' name of argv: two words where a two-word command of either set is named, else one. */
const nameOf = (words) => (PRODUCT[words.slice(0, 2).join(' ')] || OWN[words.slice(0, 2).join(' ')] ? words.slice(0, 2).join(' ') : words[0]);

function printHelp(log, name) {
  if (name && (PRODUCT_HELP[name] || OWN_HELP[name])) {
    if (PRODUCT_HELP[name] === OWN_HELP[name]) { log(PRODUCT_HELP[name]); return; }
    if (PRODUCT_HELP[name]) log(`${OWN_HELP[name] ? 'in a product: ' : ''}${PRODUCT_HELP[name]}`);
    if (OWN_HELP[name]) log(`${PRODUCT_HELP[name] ? "in Process4's own repository: " : ''}${OWN_HELP[name]}`);
    return;
  }
  log('In a product (a repository with process.json, on its store):');
  for (const k of Object.keys(PRODUCT)) log(`  ${PRODUCT_HELP[k]}`);
  log("In Process4's own repository (no process.json, no store):");
  for (const k of Object.keys(OWN)) log(`  ${OWN_HELP[k]}`);
}

export function main(argv, overrides) {
  const a = parseArgs(argv.filter((x) => x !== '-h'));
  // The role, given in the command as --as <role> (the owner's "Decision: as recommended", 4 Dec 2026).
  if (typeof a.as === 'string') { process.env.P4_ROLE = a.as; delete a.as; }
  const name = nameOf(a._);
  const log = overrides?.log || console.log;
  if (argv.includes('--help') || argv.includes('-h') || (a._.length === 1 && a._[0] === 'help')) { printHelp(log, name); return 0; }
  if (!PRODUCT[name] && !OWN[name]) {
    log(`commands: ${[...new Set([...Object.keys(PRODUCT), ...Object.keys(OWN)])].join(', ')}`);
    return name ? 1 : 0;
  }
  a._ = a._.slice(name.split(' ').length);
  try {
    const root = overrides?.root || repoRoot();
    const product = isProduct(root);
    const table = product ? PRODUCT : OWN;
    if (!table[name]) {
      fail(product ? `${name} is a command of Process4's own repository, not of a product`
        : `no store is configured: this repository has no ${CONFIG_FILE}, and ${name} is a product's command, on its store`);
    }
    const ctx = context(name, { ...overrides, root });
    // a print, never a stop: a config the command itself cannot read is that command's own failure to report
    if (product && !overrides?.root) {
      try {
        const cfg = loadConfig(ctx.root);
        const w = versionWarning(trancheConfig(ctx.root, cfg), toolVersion(), process.env, `the tranche branch (${cfg?.tranche_branch})`);
        if (w) ctx.log(w);
      } catch { /* none */ }
    }
    const code = table[name](ctx, a) ?? 0;
    if (code === 0) ctx.log('ok');
    return code;
  } catch (e) {
    if (e instanceof Fail) { console.log(`p4 ${name}: ${e.message}`); return 1; }
    throw e;
  }
}

/** The commit of the copy of the tool that runs (its own git checkout), or null where it is not one. */
function toolVersion() {
  const r = git(['rev-parse', 'HEAD'], { cwd: fileURLToPath(new URL('.', import.meta.url)), allowFail: true });
  return r.code === 0 ? r.stdout.trim() : null;
}

// The commands that read a product's code (they load the language reader) may read the whole product twice, which on a large
// product needs more memory than node gives by default (build text 1b, command 11, "Limits"; process/decisions/notify-reads.md).
// They run with most of the machine's memory: the node flag that allows it, or null where the default already allows that
// much or the run already carries it.
export const READS_CODE = new Set(['merge', 'fill', 'rows reread', 'test', 'push', 'check-next', 'check', 'listing', 'ready', 'related', 'plan set', 'plan advance', 'close', 'uses']);
export function heapFlag(name, { total = totalmem(), limit = getHeapStatistics().heap_size_limit, env = process.env } = {}) {
  if (!READS_CODE.has(name) || env.P4_HEAP) return null;
  const mb = Math.floor((total / 1048576) * 0.75);
  return limit / 1048576 >= mb ? null : `--max-old-space-size=${mb}`;
}

// The commands a run cut short may simply be run again: a `push` sends a commit GitHub already holds as nothing new, and rows
// the store holds as equal.
const RERUN_SAFE = new Set(['push']);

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
  const words = process.argv.slice(2).filter((x, i, all) => !x.startsWith('-') && all[i - 1] !== '--as');
  const name = nameOf(words);
  const flag = heapFlag(name);
  if (flag) {
    process.exitCode = relaunch(flag, name, [process.argv[1], ...process.argv.slice(2)]);
  } else {
    process.exitCode = main(process.argv.slice(2));
  }
}
