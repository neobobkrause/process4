// What a product's commands share, on its store (the design of 14 December 2026,
// process/research/to-the-rule-14dec/design-iteration-3.md, section 3 "Hand-out", "Push", "Test", "Merge";
// service/STORE-API.md). A product's commands read and write the store only, save the pull requests themselves and the one
// verdict comment (verdict.mjs). Nothing of a job is written to GitHub here: no job block, job record, meaning comment or
// test record.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchLine } from '../config.mjs';
import { readBranch } from '../mergeread.mjs';
import { JOB, decideScope } from '../scope.mjs';
import { roleFor, take } from '../pace.mjs';
import { Fail, fail, git } from '../util.mjs';
import { digest } from '../../../service/src/store/rows.mjs';
import { entryDigest } from '../../../service/src/store/uses.mjs';

export { JOB };
/** A working branch a session pushes: a job's, work/ or drop/. */
export const WORKING = /^(job\/[a-z0-9-]+[./]\d+|work\/[A-Za-z0-9._/-]+|drop\/[A-Za-z0-9._-]+)$/;
export const short = (sha) => String(sha ?? '').slice(0, 10);
export const moduleOfBranch = (ref) => String(ref ?? '').match(JOB)?.[1] ?? null;

/** A read of the store that a job has ended answers as null, not as a failure. */
export function jobRow(st, pr) {
  try { return st.get('/job', { pr: String(pr) }); } catch (e) { if (e instanceof Fail && e.status === 404) return null; throw e; }
}

// ---- pacing (pace.mjs, requirement 38), as today's commands take it ----

export const roleOf = (ctx) => ctx.role ?? roleFor(ctx.root);
export const paceFor = (ctx, kind) => take({ kind, role: roleOf(ctx), slug: ctx.slug, file: ctx.paceFile, nowMs: ctx.nowMs, wait: ctx.wait });
export const pushPace = (ctx) => paceFor(ctx, 'push');

// ---- the pull request a command names ----

/**
 * The pull request: the number given, else the open (or last) pull request of --branch, else of the current branch, as
 * tool/p4.mjs's `prOf` finds it today for ready, results, test and close.
 */
export function prNamed(ctx, a) {
  if (a._?.[0] != null) {
    const n = Number(a._[0]);
    return Number.isInteger(n) && n > 0 ? n : fail('name the pull request by its number');
  }
  const branch = (typeof a.branch === 'string' && a.branch) || git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ctx.root });
  if (branch === 'HEAD') fail('the checkout is detached; name the pull request by its number, or its branch with --branch <b>');
  const found = ctx.gh.prForBranch(ctx.slug, branch) || ctx.gh.lastPRForBranch?.(ctx.slug, branch);
  return found?.number || fail(`no pull request for the branch ${branch}; name it by its number`);
}

// ---- the shared code ----

/** The newest commit of a branch on origin. */
export function tipOf(ctx, branch) {
  git(['fetch', '-q', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { cwd: ctx.root });
  return git(['rev-parse', `refs/remotes/origin/${branch}`], { cwd: ctx.root });
}
export const has = (ctx, sha) => /^[0-9a-f]{40}$/.test(sha || '') && git(['cat-file', '-e', `${sha}^{commit}`], { cwd: ctx.root, allowFail: true }).code === 0;
export const holds = (ctx, older, newer) => git(['merge-base', '--is-ancestor', older, newer], { cwd: ctx.root, allowFail: true }).code === 0;

// ---- the tranche's scope (build text 5, section 2): { tranche, holds: ["<module>", "<module> R<n>", ...] } ----

/**
 * The entries a scope holds, where it is written for this tranche (`tranche` falsy: any); null where no scope applies, which
 * holds every requirement.
 */
export const scopeHolds = (scope, tranche) => (scope && Array.isArray(scope.holds) && (!tranche || scope.tranche === tranche)
  ? new Set(scope.holds.map((x) => String(x).trim().replace(/\s+/g, ' '))) : null);
/** Whether requirement `number` (config.mjs notYetMet's form, R<n>) of `module` is within the scope's entries. */
export const inScope = (holds, module, number) => !holds || holds.has(module) || holds.has(`${module} ${number}`);

/** Whether process.json differs between two commits only in the process version it names (requirement 15; testrun.mjs). */
export function versionOnly(root, from, to) {
  if (!/^[0-9a-f]{40}$/.test(from || '') || !/^[0-9a-f]{40}$/.test(to || '') || from === to) return false;
  const d = git(['diff', '--name-only', '--no-renames', from, to], { cwd: root, allowFail: true });
  if (d.code !== 0) return false;
  const files = d.stdout.split('\n').filter(Boolean);
  if (files.length !== 1 || files[0] !== 'process.json') return false;
  const at = (c) => { const r = git(['show', `${c}:process.json`], { cwd: root, allowFail: true }); try { return r.code === 0 ? JSON.parse(r.stdout) : null; } catch { return null; } };
  const a = at(from); const b = at(to);
  if (!a || !b) return false;
  const { process: _a, ...ra } = a;
  const { process: _b, ...rb } = b;
  return JSON.stringify(ra) === JSON.stringify(rb);
}

// ---- a module's rows on a line, as changes against the store's (requirement 36: only the rows that differ are sent) ----

/** Every page of GET /rows for a module's line: { uses: Map key -> digest, iface: Map item\0part -> digest }. */
export function heldRows(st, module, line = '') {
  const uses = new Map(); const iface = new Map();
  let after = '';
  for (;;) {
    const r = st.get('/rows', { module, line, after });
    for (const [k, d] of r.uses ?? []) uses.set(k, d);
    for (const [item, part, d] of r.interface ?? []) iface.set(`${item}\u0000${part}`, d);
    if (!r.next) break;
    after = r.next;
  }
  return { uses, iface };
}

/**
 * The changes that bring a module's rows on a line (its current rows, line '', or an open job's branch rows, line = its pull
 * request) to `rows` ({ uses, interface }, rows.mjs form): each uses entry and interface row that differs from the line's own
 * (GET /rows with the line: on a job's line the store holds the branch's rows whole), and, to delete, each the line holds
 * that `rows` no longer has. Answers { uses: { put, del }, interface: { put, del }, count } (count: the entries and rows sent).
 */
export function rowChanges(st, module, line, rows) {
  const held = heldRows(st, module, line);
  const byKey = new Map();
  for (const r of rows.uses ?? []) { if (!byKey.has(r.key)) byKey.set(r.key, []); byKey.get(r.key).push(r); }
  const uses = { put: [], del: [] };
  for (const [key, list] of byKey) {
    const sorted = [...list].sort((a, b) => a.n - b.n);
    if (held.uses.get(key) !== entryDigest(sorted)) uses.put.push(...sorted);
  }
  for (const key of held.uses.keys()) if (!byKey.has(key)) uses.del.push(key);
  const iface = { put: [], del: [] };
  const want = new Set();
  for (const r of rows.interface ?? []) {
    const k = `${r.item}\u0000${r.part}`;
    want.add(k);
    const d = r.data == null ? null : digest([r.data]);
    if (!held.iface.has(k) || held.iface.get(k) !== d) iface.put.push(r);
  }
  for (const k of held.iface.keys()) if (!want.has(k)) { const [item, part] = k.split('\u0000'); iface.del.push({ item, part }); }
  const keysPut = new Set(uses.put.map((r) => r.key)).size;
  return { uses, interface: iface, count: keysPut + uses.del.length + iface.put.length + iface.del.length };
}

/**
 * The push of a job's rows (POST /push): its module's uses and interface rows read from the code at `head` (mergeread.mjs
 * readBranch), those that differ from the branch's rows the store holds. `commit`, given only by the push inside `p4 test`, is
 * the shared commit the branch took in, which the store compares with the commit its rows describe (a refusal is thrown as
 * the store gave it: 409 { commit }); a push mid-work sends none and is not compared. Answers the store's answer.
 */
export function pushRows(ctx, st, { pr, module, head, commit = null, rows = null }) {
  const read = rows ?? readBranch({ repoDir: ctx.root, head, module });
  const ch = rowChanges(st, module, String(pr), read);
  const answer = st.post('/push', { pr: String(pr), ...(commit ? { commit } : {}), uses: ch.uses, interface: ch.interface });
  return { ...answer, sent: ch.count };
}

/** The 409 of a push whose commit is not the one the store's rows describe: that commit, or null for any other failure. */
export const describedCommit = (e) => (e instanceof Fail && e.status === 409 && typeof e.body?.commit === 'string' ? e.body.commit : null);

// ---- the scope of a pull request's tests (scope.mjs decideScope, on GitHub's merge of the head into its base) ----

/**
 * Runs `fn(dir, { base, merged })` on the merged result of `head` into the base branch's newest commit, checked out in a
 * worktree removed after (today's testrun.mjs scopeForPR). A pull request into main has no merged result: `fn` gets null.
 */
export function onMerged(ctx, { baseRef, branch, head }, fn) {
  if (baseRef === 'main') return fn(null, { base: null, merged: null });
  const cwd = ctx.root;
  const baseTip = tipOf(ctx, baseRef);
  if (!has(ctx, head)) git(['fetch', '-q', 'origin', `refs/heads/${branch}`], { cwd });
  if (/^drop\//.test(branch)) git(['fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main'], { cwd, allowFail: true });
  const m = git(['merge-tree', '--write-tree', baseTip, head], { cwd, allowFail: true });
  if (m.code !== 0) fail(`${branch} does not merge cleanly into ${baseRef}; merge ${baseRef} into the branch first`);
  const merged = git(['commit-tree', m.stdout.split('\n')[0].trim(), '-p', baseTip, '-p', head, '-m', `merged result of ${branch}`], { cwd });
  const top = mkdtempSync(join(tmpdir(), 'p4-merged-'));
  const dir = join(top, 'tree');
  git(['worktree', 'add', '-q', '--detach', dir, merged], { cwd });
  try {
    return fn(dir, { base: baseTip, merged });
  } finally {
    git(['worktree', 'remove', '--force', dir], { cwd, allowFail: true });
    rmSync(top, { recursive: true, force: true });
    git(['worktree', 'prune'], { cwd, allowFail: true });
  }
}

/**
 * Today's scope of a pull request's own change, as the required run decided it (scope.mjs decideScope): 'nothing' (into
 * main, no changed file under a module, comments or layout alone, a drop whose files are all main's, the trial's
 * mechanical-edit setting), else 'whole module' of each module touched (a job's: its own). The related tests of notices are
 * chosen by the caller (takein.mjs).
 */
export function ownScope(ctx, { baseRef, branch, head }) {
  return onMerged(ctx, { baseRef, branch, head }, (dir, { base }) => {
    if (!dir) return { scope: 'nothing', why: 'the pull request is into the main branch', modules: [] };
    return { ...decideScope(dir, { base, baseRef, branch, draft: false }), base };
  });
}

// ---- the job's text (today's commands.mjs jobText) ----

const TEXTS = new URL('../../../starting_texts/', import.meta.url);
/** The job's starting instructions: the job text filled in with names and addresses only. */
export function jobText(ctx, cfg, { module, branch, url }) {
  const text = readFileSync(new URL('job.md', TEXTS), 'utf8');
  const fill = { '<module>': module, '<product>': ctx.slug, '<branch>': branch, '<pull request>': url, '<fetch line>': fetchLine(cfg) };
  return Object.entries(fill).reduce((t, [k, v]) => t.split(k).join(v), text);
}

/** A notice row as a line: "notice <provider> <item> <part> at merge <count>: <what>", the whole module's plainly. */
export function noticeLine(r) {
  const whole = r.provider === '' && r.item === '' && r.part === '';
  const what = `${whole ? 'the whole module' : `${r.provider} ${r.item || '(its files)'}${r.part ? ` ${r.part}` : ''}`}`;
  return `notice of ${what}, at merge ${r.count}${r.what ? `: ${r.what}` : ''}${r.failed ? ' (its check failed)' : ''}${r.holder ? ` (held by check session ${r.holder})` : ''}`;
}
export const isWholeRow = (r) => r.provider === '' && r.item === '' && r.part === '';
export const rowKey = ({ provider, item, part, count }) => ({ provider, item, part, count });

// ---- the tool's own commits on a branch, and what a push left behind (today's commands.mjs) ----

const TOOL_COMMIT = /^(Start (job|work|drop)\/\S+|Merge \S+ into \S+ at a restart \(bring it onto the current version\))$/;
const BOT = { GIT_AUTHOR_NAME: 'Claude', GIT_AUTHOR_EMAIL: 'noreply@anthropic.com', GIT_COMMITTER_NAME: 'Claude', GIT_COMMITTER_EMAIL: 'noreply@anthropic.com' };

/** The tool's own commits on the remote branch that the checkout lacks are brought in before a push (commands.mjs). */
export function bringToolCommitsIn(ctx, name) {
  const cwd = ctx.root;
  if (git(['fetch', '-q', 'origin', `refs/heads/${name}`], { cwd, allowFail: true }).code !== 0) return;
  const there = git(['rev-parse', 'FETCH_HEAD'], { cwd });
  if (holds(ctx, there, 'HEAD')) return;
  const subjects = git(['rev-list', '--first-parent', `HEAD..${there}`], { cwd }).split('\n').filter(Boolean)
    .map((c) => git(['log', '-1', '--format=%s', c], { cwd }));
  const startAt = subjects.indexOf(`Start ${name}`);
  const lacked = startAt < 0 ? subjects : subjects.slice(0, startAt + 1);
  if (!lacked.every((m) => TOOL_COMMIT.test(m))) return;
  if (git(['merge', '-q', '--no-edit', there], { cwd, env: { ...process.env, ...BOT }, allowFail: true }).code !== 0) {
    git(['merge', '--abort'], { cwd, allowFail: true });
    fail(`${name} on GitHub has the tool's commit ${short(there)} that this checkout lacks, and it would not merge in here; commit or put aside your changes, merge origin/${name}, and push again`);
  }
  ctx.log(`brought in the tool's commit(s) on ${name} that this checkout lacked (${short(there)})`);
}

/** A print after a push: tracked files with changes the push did not carry (commands.mjs warnUncommitted). */
export function warnUncommitted(ctx) {
  const dirty = git(['status', '--porcelain', '--untracked-files=no'], { cwd: ctx.root }).split('\n').filter(Boolean);
  if (!dirty.length) return;
  ctx.log(`warning: ${dirty.length} tracked file(s) have uncommitted changes that this push did NOT carry (the tool pushes only committed work). If they are your work, commit them with git and push again; never commit built files (rule 10):`);
  for (const line of dirty) ctx.log(`  ${line}`);
}

/**
 * At a restart (a version move), a job's branch takes in its base's newest commit where the base names another process
 * version, by a plain merge commit made without the session's checkout and pushed (commands.mjs advanceOntoBase). Answers
 * the commit made, or null where nothing was made.
 */
export function advanceOntoBase(ctx, pr) {
  const branch = pr.head?.ref || '';
  const baseRef = pr.base?.ref;
  if (!JOB.test(branch) || !baseRef || baseRef === 'main') return null;
  if (git(['fetch', '-q', 'origin', `refs/heads/${baseRef}`], { cwd: ctx.root, allowFail: true }).code !== 0) return null;
  const baseTip = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  if (git(['fetch', '-q', 'origin', `refs/heads/${branch}`], { cwd: ctx.root, allowFail: true }).code !== 0) return null;
  const head = git(['rev-parse', 'FETCH_HEAD'], { cwd: ctx.root });
  if (holds(ctx, baseTip, head)) return null;
  const versionAt = (c) => { const r = git(['show', `${c}:process.json`], { cwd: ctx.root, allowFail: true }); try { return r.code === 0 ? JSON.stringify(JSON.parse(r.stdout).process ?? null) : null; } catch { return null; } };
  const atBase = versionAt(baseTip);
  if (atBase !== null && atBase === versionAt(head)) return null;
  const mt = git(['merge-tree', '--write-tree', head, baseTip], { cwd: ctx.root, allowFail: true });
  if (mt.code !== 0) {
    ctx.log(`${branch} does not merge cleanly with ${baseRef} (the branch is left as it is). The job's session does this first, before anything in its text: merge ${baseRef} into ${branch} by hand, resolve the conflicts in its own module's files (one in any other file it reports to ARCH and stops), push, then start again from its fetch line.`);
    return null;
  }
  const tree = mt.stdout.split('\n')[0].trim();
  const made = git(['commit-tree', tree, '-p', head, '-p', baseTip, '-m', `Merge ${baseRef} into ${branch} at a restart (bring it onto the current version)`], { cwd: ctx.root, env: BOT });
  pushPace(ctx);
  git(['push', '-q', 'origin', `${made}:refs/heads/${branch}`], { cwd: ctx.root });
  ctx.log(`${branch} lacked ${baseRef}'s newest commit ${short(baseTip)}: merged it in and pushed ${short(made)} so the restart runs on the current version`);
  return made;
}
