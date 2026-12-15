// A working branch, made and pushed (build text 1b, commands 1 and 2), in a product and in Process4's own repository alike:
// `branch` makes it from the newest commit of the branch its pull request goes into and leaves the checkout on a work/ branch it made; a push brings in first the tool's own
// commits on the remote branch that the checkout lacks, goes through the pacer, and warns of what it did not carry.
import { loadConfig } from './config.mjs';
import { roleFor, take } from './pace.mjs';
import { fail, git } from './util.mjs';

/** A working branch a session pushes: a job's, work/ or drop/. */
export const WORKING = /^(job\/[a-z0-9-]+[./]\d+|work\/[A-Za-z0-9._/-]+|drop\/[A-Za-z0-9._-]+)$/;
const BRANCH = /^(job\/[a-z0-9-]+[./]\d+|work\/[A-Za-z0-9._/-]+)$/;
/** The tool's own commits: their author and committer. */
export const BOT = { GIT_AUTHOR_NAME: 'Claude', GIT_AUTHOR_EMAIL: 'noreply@anthropic.com', GIT_COMMITTER_NAME: 'Claude', GIT_COMMITTER_EMAIL: 'noreply@anthropic.com' };

// ---- pacing (pace.mjs, requirement 38) ----

/** The role a command's pacing is held to (pace.mjs): the context's, else P4_ROLE, else from the repository. */
export const roleOf = (ctx) => ctx.role ?? roleFor(ctx.root);
/** Takes a place under pace.mjs's limits for this machine, as the context's clock and file say. */
export const paceFor = (ctx, kind) => take({ kind, role: roleOf(ctx), slug: ctx.slug, file: ctx.paceFile, nowMs: ctx.nowMs, wait: ctx.wait });
/** Each push, `branch`'s included, waits for the role's share of GitHub's six pushes a minute to one repository. */
export const pushPace = (ctx) => paceFor(ctx, 'push');

/**
 * The branch pull requests go into: the one named with --into, else the config's tranche branch, else the repository's
 * default. --into lets a product's first pull request, made before any process.json exists, go into the tranche branch.
 */
export function intoBranch(ctx, cfg, into) {
  if (into !== undefined) {
    if (typeof into !== 'string' || !/^[A-Za-z0-9._/-]+$/.test(into)) fail('say --into <branch>');
    return into;
  }
  if (cfg?.tranche_branch) return cfg.tranche_branch;
  const d = ctx.gh.repo(ctx.slug).default_branch;
  ctx.log(`no process.json in the working tree: into the default branch ${d}; name another with --into <branch>`);
  return d;
}

/** Fails where the checkout holds a change not committed or a file git does not know, before `what` is done. */
export function cleanTree(root, what) {
  if (git(['status', '--porcelain'], { cwd: root })) fail(`the working tree is not clean (git status shows changed or untracked files); commit them or put them aside, then ${what}`);
}

const here = (root) => git(['branch', '--show-current'], { cwd: root }) || 'no branch';

/**
 * Makes the working branch `name` on GitHub from the newest commit of `base`, with one empty commit so that a pull request
 * can open, pushed through the pacer. The checkout is not moved. Answers the start commit.
 */
export function startBranch(ctx, name, base) {
  git(['fetch', '-q', 'origin', `refs/heads/${base}`], { cwd: ctx.root });
  const tip = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  const c = git(['commit-tree', `${tip}^{tree}`, '-p', tip, '-m', `Start ${name}`], { cwd: ctx.root });
  pushPace(ctx);
  git(['push', '-q', 'origin', `${c}:refs/heads/${name}`], { cwd: ctx.root });
  ctx.log(`${name} made from ${base} at ${tip.slice(0, 10)}; its first commit is ${c}`);
  return c;
}

/**
 * Puts the checkout on the branch `name`: a new local branch at `commit`, or the local branch of that name where the
 * checkout has one (a push brings the start commit into it). The working tree's changes are carried, as git carries them;
 * whether git switched (it will not where a change conflicts).
 */
export function switchTo(ctx, name, commit) {
  const local = git(['rev-parse', '-q', '--verify', `refs/heads/${name}`], { cwd: ctx.root, allowFail: true }).code === 0;
  if (git(local ? ['checkout', '-q', name] : ['checkout', '-q', '-b', name, commit], { cwd: ctx.root, allowFail: true }).code !== 0) return false;
  if (local) ctx.log(`${name} is the local branch the checkout had already (the next push brings the first commit in)`);
  return true;
}

/**
 * branch <name> [--into <branch>]: from the newest commit of the branch pull requests go into, with one empty commit so that
 * a pull request can open. A work/ branch is the caller's own work: the checkout is left on it, the working tree's changes
 * carried. A job's branch is another session's: the checkout stays where it is. Its last line says where the checkout is.
 */
export function branch(ctx, name, into) {
  if (!BRANCH.test(name || '')) fail('name the branch job/<module>.<n> or work/<what>');
  const had = git(['ls-remote', '--heads', 'origin', `refs/heads/${name}`], { cwd: ctx.root });
  if (had) { ctx.log(`${name} exists already at ${had.split(/\s/)[0]}`); ctx.log(`the checkout is on ${here(ctx.root)}`); return 0; }
  const base = intoBranch(ctx, loadConfig(ctx.root), into);
  const c = startBranch(ctx, name, base);
  if (name.startsWith('job/') || switchTo(ctx, name, c)) ctx.log(`the checkout is on ${here(ctx.root)}`);
  else ctx.log(`THE CHECKOUT IS STILL ON ${here(ctx.root)}: git would not switch to ${name} with the working tree's changes; commit them or put them aside, then put the checkout on it (its first commit is ${c})`);
  return 0;
}

// ---- the tool's own commits on a branch, and what a push left behind ----

const TOOL_COMMIT = /^(Start (job|work|drop)\/\S+|Merge \S+ into \S+ at a restart \(bring it onto the current version\))$/;

/**
 * The tool's own commits on the remote branch that the checkout lacks — `branch`'s start commit, `open`'s restart merge — are
 * brought into the checkout before a push, so the push is not refused for the tool's own work (civicsmith, 7 Dec 2026). Only
 * the commits on the remote's first-parent line down to `branch`'s start commit are read; any other commit there is someone
 * else's: nothing is brought in, and the push is refused as before, never forced.
 */
function bringToolCommitsIn(ctx, name) {
  const cwd = ctx.root;
  if (git(['fetch', '-q', 'origin', `refs/heads/${name}`], { cwd, allowFail: true }).code !== 0) return;
  const there = git(['rev-parse', 'FETCH_HEAD'], { cwd });
  if (git(['merge-base', '--is-ancestor', there, 'HEAD'], { cwd, allowFail: true }).code === 0) return;
  const subjects = git(['rev-list', '--first-parent', `HEAD..${there}`], { cwd }).split('\n').filter(Boolean)
    .map((c) => git(['log', '-1', '--format=%s', c], { cwd }));
  const startAt = subjects.indexOf(`Start ${name}`);
  const lacked = startAt < 0 ? subjects : subjects.slice(0, startAt + 1);
  if (!lacked.every((m) => TOOL_COMMIT.test(m))) return;
  if (git(['merge', '-q', '--no-edit', there], { cwd, env: { ...process.env, ...BOT }, allowFail: true }).code !== 0) {
    git(['merge', '--abort'], { cwd, allowFail: true });
    fail(`${name} on GitHub has the tool's commit ${there.slice(0, 10)} that this checkout lacks, and it would not merge in here; commit or put aside your changes, merge origin/${name}, and push again`);
  }
  ctx.log(`brought in the tool's commit(s) on ${name} that this checkout lacked (${there.slice(0, 10)})`);
}

/** A print after a push: tracked files with changes the push did not carry. */
function warnUncommitted(ctx) {
  const dirty = git(['status', '--porcelain', '--untracked-files=no'], { cwd: ctx.root }).split('\n').filter(Boolean);
  if (!dirty.length) return;
  ctx.log(`warning: ${dirty.length} tracked file(s) have uncommitted changes that this push did NOT carry (the tool pushes only committed work). If they are your work, commit them with git and push again; never commit built files (rule 10):`);
  for (const line of dirty) ctx.log(`  ${line}`);
}

/**
 * Pushes the checkout's HEAD to the working branch `name`, never forced, through the pacer: the tool's own commits on the
 * remote branch brought in first, and once more where the push is refused as not a fast-forward. Answers the commit pushed.
 */
export function pushHead(ctx, name) {
  bringToolCommitsIn(ctx, name);
  pushPace(ctx);
  const send = () => git(['push', '-q', 'origin', `HEAD:refs/heads/${name}`], { cwd: ctx.root, allowFail: true });
  let r = send();
  if (r.code !== 0 && /non-fast-forward|fetch first|\[rejected\]/.test(r.stderr)) { bringToolCommitsIn(ctx, name); pushPace(ctx); r = send(); }
  if (r.code !== 0) fail(`git push failed: ${r.stderr.trim()}`);
  const head = git(['rev-parse', 'HEAD'], { cwd: ctx.root });
  ctx.log(`pushed ${head} to ${name}`);
  warnUncommitted(ctx);
  return head;
}

/** The checkout's branch, or a failure where it is on none. */
export const currentBranch = (root) => git(['branch', '--show-current'], { cwd: root }) || fail('the checkout is on no branch');
