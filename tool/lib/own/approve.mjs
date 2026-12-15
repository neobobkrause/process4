// The hand-work around the owner's one dialog for a change to Process4 (process/research/finishing-a-change-15dec.md, "The
// change", point 3; design part 6, section 9). `approve <pr>` runs after his yes to the explanation and before the dialog: it
// checks what the gate will check, puts the checkout on a clean branch for his line and prints the line. `approve <pr> --land`
// runs after he allowed the edit: it commits the line, merges it, and merges the change. Neither writes
// process/approved-changes.md: that file changes only by the edit he approves in Claude Code's own dialog.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOT, cleanTree, pushHead, startBranch, switchTo } from '../branch.mjs';
import { auditRecordOf, auditRefusal, isProcessChange, lineFor, parseLine } from '../gate.mjs';
import { baseHere, changedPaths, selfTestRecordOf, selfTestVerdict, short } from '../selftest.mjs';
import { fail, git } from '../util.mjs';
import { merge, open, ready, requiredRuns, runEnds, startRun } from './pulls.mjs';

const FILE = 'process/approved-changes.md';
const YES_NO = ['yes', 'no'];
/**
 * The branch that carries the owner's line approving pull request `n` at the commit `head`: named for both, so that a line
 * branch for an earlier head never stands in the way of a new line.
 */
export const lineBranch = (n, head) => `work/approve-${n}-${short(head)}`;

const ok = (root, args) => git(args, { cwd: root, allowFail: true }).code === 0;
const onBranch = (root) => git(['branch', '--show-current'], { cwd: root }) || null;

/** The default branch and its newest commit on GitHub, fetched. */
function mainTip(ctx) {
  const main = ctx.gh.repo(ctx.slug).default_branch;
  git(['fetch', '-q', 'origin', `refs/heads/${main}`], { cwd: ctx.root });
  return { main, tip: git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root }) };
}

/** The owner's file as a commit holds it; empty where it holds none. */
function fileAt(root, commit) {
  const r = git(['show', `${commit}:${FILE}`], { cwd: root, allowFail: true });
  return r.code === 0 ? r.stdout : '';
}

/** The pull request's head commit in this checkout, fetched by its branch where the clone does not hold it yet. */
function headHere(root, pr) {
  const has = () => ok(root, ['cat-file', '-e', `${pr.head.sha}^{commit}`]);
  if (!has()) git(['fetch', '-q', 'origin', `refs/heads/${pr.head.ref}`], { cwd: root, allowFail: true });
  return has() ? pr.head.sha : fail(`the head commit ${short(pr.head.sha)} of pull request ${pr.number} is not in this checkout; fetch ${pr.head.ref}, then run approve again`);
}

/** The open pull request `n`, or a failure saying what it is. */
function openPR(ctx, n) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (pr.merged_at || pr.state !== 'open') fail(`pull request ${n} is ${pr.merged_at ? 'merged' : pr.state}, not open`);
  return pr;
}

/** The line main's file holds approving pull request `n` at `head`, or null. */
function approvedAt(root, tip, n, head) {
  const l = lineFor(fileAt(root, tip), n);
  return l && l.approved === 'yes' && l.commit === head ? l : null;
}

/** Brings `commit` into the checkout's branch where it lacks it (a fast-forward where it can be), as the tool's own commit. */
function bringIn(ctx, commit, what, name) {
  const cwd = ctx.root;
  if (ok(cwd, ['merge-base', '--is-ancestor', commit, 'HEAD'])) return;
  if (!ok(cwd, ['-c', `user.name=${BOT.GIT_AUTHOR_NAME}`, '-c', `user.email=${BOT.GIT_AUTHOR_EMAIL}`, 'merge', '-q', '--no-edit', '-m', `Merge ${what} into ${name}`, commit])) {
    git(['merge', '--abort'], { cwd, allowFail: true });
    fail(`${what} would not merge into ${name} in this checkout; nothing is printed, and no line is to be added`);
  }
}

/**
 * approve <pr> --full-path <yes|no> --audit <yes|no>: before the owner's dialog. Checks, in order, that the pull request is
 * open and a process change, that its self-test record stands for its head, with --audit yes that its audit record stands
 * for the head with no open departure, that main's file does not approve this head already (then it says so and stops),
 * and that the working tree is clean. Then makes work/approve-<pr>-<first 10 of the head> from main's newest commit (or uses
 * the one an earlier run made, where it holds nothing but main), leaves the checkout on it, and prints the line to add with
 * the edit tool. Where main's file gained another line after the line was pushed, the two do not merge and approve refuses
 * this branch (it holds a change main does not): the way on is a new commit on the change, so a new head, branch and line.
 */
export function approve(ctx, n, a = {}) {
  const cwd = ctx.root;
  const fullPath = a['full-path'];
  const { audit } = a;
  if (!YES_NO.includes(fullPath) || !YES_NO.includes(audit)) fail('say --full-path <yes|no> --audit <yes|no>, as the owner chose them');
  const pr = openPR(ctx, n);
  const head = headHere(cwd, pr);
  const paths = changedPaths(cwd, baseHere(cwd, pr), head);
  if (!isProcessChange(paths)) fail(`pull request ${n} is not a process change (it changes no file of the tool, the state service, the shims, a workflow or a governing text): it needs no line; merge ${n} merges it`);
  const comments = ctx.gh.comments(ctx.slug, n);
  selfTestVerdict(cwd, { head, paths, record: selfTestRecordOf(comments), log: () => {}, summary: null });
  const refused = audit === 'yes' ? auditRefusal(auditRecordOf(comments), head, n) : null;
  if (refused) fail(`${refused}; --audit yes needs the audit record to stand for the head with no open departure`);
  const { main, tip } = mainTip(ctx);
  const had = approvedAt(cwd, tip, n, head);
  if (had) { ctx.log(`${FILE} on ${main} holds the owner's line of ${had.date} approving pull request ${n} at ${short(head)} already: no line is to be added; run approve ${n} --land`); return 0; }
  cleanTree(cwd, `run approve ${n} again`);

  const name = lineBranch(n, head);
  const there = git(['ls-remote', '--heads', 'origin', `refs/heads/${name}`], { cwd }).split(/\s/)[0];
  if (!there) {
    const c = startBranch(ctx, name, main);
    if (!switchTo(ctx, name, c)) fail(`git would not put the checkout on ${name}; no line is to be added`);
  } else {
    git(['fetch', '-q', 'origin', `refs/heads/${name}`], { cwd });
    if (!ok(cwd, ['diff', '--quiet', `${tip}...${there}`])) fail(`${name} exists on GitHub from an earlier run and holds a change ${main} does not hold; it cannot carry a new line`);
    git(ok(cwd, ['rev-parse', '-q', '--verify', `refs/heads/${name}`]) ? ['checkout', '-q', name] : ['checkout', '-q', '-b', name, there], { cwd });
    bringIn(ctx, there, `${name} on GitHub`, name);
    ctx.log(`${name} exists already from an earlier run and holds nothing but ${main}: the checkout is on it`);
  }
  bringIn(ctx, tip, main, name);
  if (onBranch(cwd) !== name) fail(`the checkout is on ${onBranch(cwd) || 'no branch'}, not ${name}; no line is to be added`);
  if (!ok(cwd, ['diff', '--quiet', tip, 'HEAD']) || readFileSync(join(cwd, FILE), 'utf8') !== fileAt(cwd, tip)) {
    fail(`${name} in this checkout does not hold exactly what ${main} holds at ${short(tip)} (${FILE} among it); no line is to be added`);
  }
  const line = `${new Date(ctx.nowMs()).toISOString().slice(0, 10)} | pull request ${n} | approved: yes | full path: ${fullPath} | audit: ${audit} | version: commit ${head}`;
  if (!parseLine(line)) fail(`the line would not be of the file's form: ${line}`);
  ctx.log(`pull request ${n} is ready for the owner's line at ${short(head)}; the checkout is on ${name}, which holds exactly what ${main} holds. The line:`);
  ctx.log(line);
  ctx.log(`Add it as the last line of ${FILE} with the edit tool, which shows the owner the dialog, and then run approve ${n} --land.`);
  return 0;
}

/**
 * The checks of --land before anything is pushed: the checkout is on a line branch of this pull request, and all it holds
 * beyond main is one line added at the end of the owner's file, of the file's form, approving this pull request at the
 * commit the branch is named for, which is its present head. Where the line names an earlier head (the head moved after
 * he allowed the edit), the file alone is committed here, on that head's line branch, so that the tree is clean with no
 * shell edit of his file; nothing is pushed or opened, and it fails saying approve is to be run again.
 */
function oneLine(ctx, n, head, main, tip) {
  const cwd = ctx.root;
  const name = onBranch(cwd);
  if (!new RegExp(`^work/approve-${n}-[0-9a-f]{10}$`).test(name || '')) fail(`the checkout is on ${name || 'no branch'}, not ${lineBranch(n, head)}: run approve ${n} --full-path <yes|no> --audit <yes|no> first, and add the line it prints`);
  const other = git(['status', '--porcelain'], { cwd }).split('\n').filter((l) => l && l.slice(3) !== FILE);
  if (other.length) fail(`the working tree holds changes other than the line in ${FILE} (${other.map((l) => l.slice(3)).join(', ')}); nothing is committed`);
  const from = git(['merge-base', tip, 'HEAD'], { cwd });
  const names = git(['diff', '--name-only', from], { cwd }).split('\n').filter(Boolean);
  if (!names.length) fail(`${name} holds no line yet: add the line approve ${n} printed as the last line of ${FILE} with the edit tool`);
  if (names.some((p) => p !== FILE)) fail(`${name} differs from ${main} in more than the one line: ${names.filter((p) => p !== FILE).join(', ')}`);
  const lines = (text) => text.replace(/\n$/, '').split('\n');
  const was = lines(fileAt(cwd, from));
  const now = lines(readFileSync(join(cwd, FILE), 'utf8'));
  if (now.length <= was.length || was.some((l, i) => l !== now[i])) fail(`${FILE} on ${name} differs from ${main}'s by more than one line added at its end`);
  if (now.length !== was.length + 1) fail(`${FILE} on ${name} has ${now.length - was.length} lines added to ${main}'s, not exactly one`);
  const added = now[now.length - 1];
  const l = parseLine(added) || fail(`the added line is not of the file's form: "${added}"`);
  if (l.pr !== n) fail(`the added line names pull request ${l.pr}, not ${n}`);
  if (l.approved !== 'yes') fail('the added line says approved: no; nothing is landed on it');
  if (name !== lineBranch(n, l.commit)) fail(`the checkout is on ${name}, not ${lineBranch(n, l.commit)}, the branch of the line it holds (which approves ${short(l.commit)}); nothing is committed`);
  if (l.commit !== head) {
    if (git(['status', '--porcelain'], { cwd })) git(['commit', '-q', '-m', `A line for pull request ${n} at ${short(l.commit)}, whose head has moved; not landed`, '--', FILE], { cwd });
    fail(`the added line names another commit: it approves ${short(l.commit)}, and the head of pull request ${n} is now ${short(head)} (the head moved). The line is committed on ${name} in this checkout only, not pushed and not landed; run approve ${n} --full-path <yes|no> --audit <yes|no> again for a new line, which the owner allows in a new dialog`);
  }
  return name;
}

/** The line's own pull request: committed, pushed, opened into main, marked ready and merged once its required run passed. */
function landLine(ctx, n, head, main, tip) {
  const cwd = ctx.root;
  const name = oneLine(ctx, n, head, main, tip);
  if (git(['status', '--porcelain'], { cwd })) {
    git(['commit', '-q', '-m', `The owner's line approving pull request ${n} at ${short(head)}`, '--', FILE], { cwd });
    ctx.log(`committed ${FILE} alone on ${name}: ${git(['rev-parse', 'HEAD'], { cwd })}`);
  }
  if (git(['ls-remote', '--heads', 'origin', `refs/heads/${name}`], { cwd }).split(/\s/)[0] !== git(['rev-parse', 'HEAD'], { cwd })) pushHead(ctx, name);
  open(ctx, { branch: name, title: `The owner's line approving pull request ${n}`, 'into-main': true });
  const lp = ctx.gh.prForBranch(ctx.slug, name) || fail(`no open pull request of ${name}`);
  ready(ctx, lp.number);
  passed(ctx, lp.number, lp.head.sha, lp.created_at, n);
  merge(ctx, lp.number);
}

/** Waits, as `merge` waits, for the required run on `head` begun after `since` to end, and fails where it did not pass. */
function passed(ctx, number, head, since, n) {
  const run = runEnds(ctx, head, since) || fail(`no required run on ${short(head)} of pull request ${number} has ended; run approve ${n} --land again, which goes on from here`);
  if (run.conclusion !== 'success') fail(`the required run on ${short(head)} of pull request ${number} ended ${run.conclusion}: results ${number} prints why; nothing more is merged (${run.html_url})`);
}

/** Leaves the checkout on main's newest commit, or says where it is. */
function home(ctx) {
  const cwd = ctx.root;
  const { main, tip } = mainTip(ctx);
  const where = () => `the checkout is on ${onBranch(cwd) || 'no branch'} at ${short(git(['rev-parse', 'HEAD'], { cwd }))}`;
  if (git(['status', '--porcelain'], { cwd })) { ctx.log(`${where()}, left there: its working tree is not clean; ${main}'s newest commit is ${short(tip)}`); return; }
  const local = ok(cwd, ['rev-parse', '-q', '--verify', `refs/heads/${main}`]);
  if (ok(cwd, local ? ['checkout', '-q', main] : ['checkout', '-q', '-b', main, tip])) {
    if (ok(cwd, ['merge', '-q', '--ff-only', tip])) ctx.log(`the checkout is on ${main} at its newest commit ${short(tip)}`);
    else ctx.log(`${where()}, which could not be moved to ${main}'s newest commit ${short(tip)}`);
  } else if (ok(cwd, ['checkout', '-q', '--detach', tip])) ctx.log(`the checkout is at ${main}'s newest commit ${short(tip)}, on no branch (${main} could not be checked out here)`);
  else ctx.log(`${where()}; ${main}'s newest commit is ${short(tip)}`);
}

/**
 * approve <pr> --land: after the owner allowed the edit. Where main does not hold the line yet: checks the checkout holds
 * exactly the one line (oneLine), commits that file alone, pushes, opens the line's pull request into main, marks it ready,
 * waits for its required run and merges it. Then starts the change's required run anew, so that it is judged against main
 * with the line (a run begun before the line merged read main without it), waits for it to pass, merges the change, and
 * leaves the checkout on main. Each step is found done or done: run again after a failure, it goes on from where it stands.
 */
export function land(ctx, n) {
  const cwd = ctx.root;
  const was = ctx.gh.getPR(ctx.slug, n) || fail(`there is no pull request ${n}`);
  if (was.merged_at) { ctx.log(`pull request ${n} is merged already${was.merge_commit_sha ? ` (${was.merge_commit_sha})` : ''}: it is done; nothing is left to land`); return 0; }
  const pr = openPR(ctx, n);
  const head = pr.head.sha;
  let { main, tip } = mainTip(ctx);
  if (approvedAt(cwd, tip, n, head)) ctx.log(`${FILE} on ${main} holds the owner's line approving pull request ${n} at ${short(head)} already: going on from there`);
  else {
    landLine(ctx, n, head, main, tip);
    ({ main, tip } = mainTip(ctx));
    if (!approvedAt(cwd, tip, n, head)) fail(`the line's pull request is merged, and ${FILE} on ${main} does not hold the line approving pull request ${n} at ${short(head)}; pull request ${n} is not merged`);
  }
  // The gate's step reads main's file as main holds it when the run reads it (.github/workflows/tool-tests.yml), so only a
  // run begun after the line reached main counts: the time of the commit on main's own line that last changed the file,
  // which GitHub made at that merge.
  const since = git(['log', '--first-parent', '-1', '--format=%cI', tip, '--', FILE], { cwd });
  if (pr.draft !== false || !requiredRuns(ctx, head).some((r) => Date.parse(r.created_at) >= Date.parse(since))) startRun(ctx, n);
  passed(ctx, n, head, since, n);
  merge(ctx, n);
  home(ctx);
  return 0;
}
