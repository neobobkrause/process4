// The refusal of an un-migrated product (the owner's decision 5, 9 Dec 2026: "the system should not run on an un-migrated
// system"; process/research/uses-store-only-09dec.md). This tool reads a product's uses data from its store alone once the
// store records `uses.migrated`; a product whose store takes the uses data there (`caps.store_only`) but has not recorded its
// migration is between the two homes, so every command is refused there but those below. Where the store cannot say, the
// tree decides (usesread.mjs unmigratedReason). The GitHub backend (no state service) is never refused.
import { testArgs } from './testrun.mjs';
import { unmigratedReason } from './usesread.mjs';
import { Fail, git } from './util.mjs';

// The commands that still run on an un-migrated product, and why each may:
// - the migration's own: `uses migrate` (every flag: the two lines, --write-copies, --mark, --unmark) and `uses verify`;
// - the reads and moves of the state, which are how a product is moved or recovered: state read, write, export (with
//   --uses, the way back), import, reconcile, compare;
// - the reports and reads of the store's views and the owner's records, which read no uses data: latest-version, brief,
//   next-work, owed, anomalies, merge-queue, ledger, statuses, dashboard, ask, charter and plan (their reads, not their
//   setting), sessions, words, walk read, failed-runs (results, a step of a pull request's way to its merge, is held to the
//   work/ branch rule below);
// - the documents' commands and Process4's own, which read no product's uses data: doc *, self-test, sizes;
// - the verdicts on GitHub's machines (run verdict, self-test verdict): they only work out a pull request's required check
//   from its records, and refusing them would block every pull request, the migration's own among them.
// help and --help never reach here (a help flag never acts: p4.mjs).
export const RUN_UNMIGRATED = new Set([
  'uses migrate', 'uses verify',
  'state read', 'state write', 'state export', 'state import', 'reconcile', 'compare',
  'latest-version', 'brief', 'next-work', 'owed', 'anomalies', 'merge-queue', 'ledger', 'statuses', 'dashboard', 'ask',
  'charter', 'plan', 'sessions', 'words', 'walk read', 'failed-runs',
  'doc map', 'doc check', 'doc home', 'doc update', 'doc archive', 'self-test', 'sizes',
  'run verdict', 'self-test verdict',
]);

// The commands that carry a pull request from its branch to its merge, which run on an un-migrated product where the branch
// they act on is a work/ branch: the migration's own pull requests are ARCH's (its copies files, then its deletion of the uses
// files), on work/ branches, and must be made, pushed, opened, tested and merged before the migration can be recorded. A
// job/ or drop/ branch (and any other) is development, which waits for the migration: refused with the same reason.
export const ON_WORK_BRANCH = new Set(['branch', 'push', 'open', 'ready', 'test', 'results', 'merge']);
const WORK = /^work\//;

// The branch a command of ON_WORK_BRANCH acts on: the one it makes (branch), the checkout's (push), the one it opens (open),
// or the head branch of its pull request (named by number, by --branch, or the checkout's branch). Null where it cannot be
// told (a detached checkout, `open --module`, which opens a job's branch): refused.
function branchActedOn(ctx, name, a) {
  const current = () => { const r = git(['branch', '--show-current'], { cwd: ctx.root, allowFail: true }); return r.code === 0 ? r.stdout.trim() || null : null; };
  const headOf = (x) => { const n = Number(x); return Number.isInteger(n) && n > 0 ? ctx.gh.getPR(ctx.slug, n)?.head?.ref ?? null : null; };
  if (name === 'branch') return typeof a._[0] === 'string' ? a._[0] : null;
  if (name === 'push') return current();
  if (name === 'open') return typeof a.branch === 'string' ? a.branch : typeof a.module === 'string' ? null : current();
  if (name === 'merge') return headOf(a._[0]);
  const rest = name === 'test' ? testArgs(a).rest : a._;
  if (rest[0] != null) return headOf(rest[0]);
  return typeof a.branch === 'string' ? a.branch : current();
}

/** Refuses the command `name` (its arguments `a`) on an un-migrated product: a Fail with the one-line reason. */
export function refuseUnmigrated(ctx, name, a = { _: [] }) {
  if (RUN_UNMIGRATED.has(name)) return;
  const why = unmigratedReason(ctx);
  if (!why) return;
  if (ON_WORK_BRANCH.has(name) && WORK.test(branchActedOn(ctx, name, a) || '')) return;
  throw new Fail(`refused: ${why}`);
}
