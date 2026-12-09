// The refusal of an un-migrated product (the owner's decision 5, 9 Dec 2026: "the system should not run on an un-migrated
// system"; process/research/uses-store-only-09dec.md). This tool reads a product's uses data from its store alone once the
// store records `uses.migrated`; a product whose store takes the uses data there (`caps.store_only`) but has not recorded its
// migration is between the two homes, so every command is refused there but those below. Where the store cannot say, the
// tree decides (usesread.mjs unmigratedReason). The GitHub backend (no state service) is never refused.
import { unmigratedReason } from './usesread.mjs';
import { Fail } from './util.mjs';

// The commands that still run on an un-migrated product, and why each may:
// - the migration's own: `uses migrate` (every flag: the two lines, --write-copies, --mark, --unmark) and `uses verify`;
// - the reads and moves of the state, which are how a product is moved or recovered: state read, write, export (with
//   --uses, the way back), import, reconcile, compare;
// - the reports and reads of the store's views and the owner's records, which read no uses data: latest-version, brief,
//   next-work, owed, anomalies, merge-queue, ledger, statuses, dashboard, ask, charter and plan (their reads, not their
//   setting), sessions, words, walk read, failed-runs, results;
// - the documents' commands and Process4's own, which read no product's uses data: doc *, self-test, sizes.
// help and --help never reach here (a help flag never acts: p4.mjs).
export const RUN_UNMIGRATED = new Set([
  'uses migrate', 'uses verify',
  'state read', 'state write', 'state export', 'state import', 'reconcile', 'compare',
  'latest-version', 'brief', 'next-work', 'owed', 'anomalies', 'merge-queue', 'ledger', 'statuses', 'dashboard', 'ask',
  'charter', 'plan', 'sessions', 'words', 'walk read', 'failed-runs', 'results',
  'doc map', 'doc check', 'doc home', 'doc update', 'doc archive', 'self-test', 'sizes',
]);

/** Refuses the command `name` on an un-migrated product (a Fail with the one-line reason); returns where it may run. */
export function refuseUnmigrated(ctx, name) {
  if (RUN_UNMIGRATED.has(name)) return;
  const why = unmigratedReason(ctx);
  if (why) throw new Fail(`refused: ${why}`);
}
