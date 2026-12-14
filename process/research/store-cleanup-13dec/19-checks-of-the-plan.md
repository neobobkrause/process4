# Checks of the plan's first draft (14 Dec 2026)

Three workers read report 18's first draft (commit 8669377) and reported only defects. Each finding below was folded into
report 18 unless said. Nothing was run against any store.

## 1. Against report 16 (173 rows checked, 30 failing, 17 findings)

1. An 8 KB limit on a fact was a new size refusal (today 256 KB). **Dropped**: a fact is a line with no body; no limit added.
2. The refusals the plan adds were not all listed (no next-job after a restore, import into a store awaiting a restore, a
   missing head, the deploy script). **Listed** in conflict 7.
3. A drop deleting a gigabyte of reasons in one transaction contradicted the bounded steps. **Marks, then steps.**
4. The round record at 122 KB was not brought under the single-text maximum. **A bounded form for a role's read.**
5. "Under half throughout" was false against the plan's own figures; old tables kept three days with no reader.
   **Dropped at the lift**; the 4 GB fault is expected once in stage A.
6. The starting texts would have lost the migration commands of his 10 Dec decision; `refill` and the switch had no
   command or role. **Named**; a restore needs a ROOT started after the move that brings the command.
7. "PROCESS writes nothing" contradicted a lever held by PROCESS; the recovery point and the proofs had no actor.
   **The lever is ARCH's command**; each act has a command and a role; PROCESS's reads are put to him (conflict 16).
8. "No route changes" was false: `--asof` goes. **Refused with the reason**, listed in conflict 7.
9. Open jobs' pointers to reasons sets after the move. **In B's proof.**
10. The simulator not extended to the switch of mode. **Added.**
11. The watcher's served routes were taken from texts, not code, and missed the write pool. **Taken from the old tool's
    code before the build.**
12. The second import was tested after the wrong event. **After the fact lines are cut.**
13. Stage A's safety rested on civicsmith being paused. **Stated safe while running.**
14, 15. Bounds of the thirty-merge comparison; cost of the saved states. **Added.**
16. Trials on process3-probes' store had no actor. **A trial object that belongs to no product** (conflict 16).
17. The stage table miscounted commands. **Corrected.**

## 2. Against reports 17 and 15 (197 items checked, 18 entries failing)

1. Missing uses data outside a restore (a branch line not yet back, a new module). **The decided fallbacks, with a test.**
2. As finding 6 above; `uses verify` and an `export --uses` round trip were not in C's proof. **Added.**
3. Who runs each read of civicsmith's store. **ARCH by tool command; PROCESS's three reads named.**
4. Synthetic timings against "no synthetic-load figures". **Local runs claim completion and equality only; times come
   from the steps on civicsmith.**
5. No check between the last backfill and the lift. **Added.**
6. A restore's GitHub writes. **Printed against the pool before it starts.**
7. Conflict 7 lacked his 3 Dec "a print, not a gate". **Added.**
8. As finding 1 above.
9. Data changes at the deploy outside the numbered migrations. **Every change to stored data is a migration a civicsmith
   role starts.**
10. The facts table had no working reader. **Removed**: a fact is one line read by the duplicate check; requirement 34's
    replay is nil because the saved state is whole and frequent.
11. The ended-job row lacked the run counts `ledger` and `ask happened` print. **The row is kept whole.**
12. "Restoring" is no answer the tool knows. **The existing unavailable status**, tested with the older tool.
13. "Fourteen days" was attributed to him. **Marked as the plan's figure.**
14. Handover generations after a restore. **In the restore's print.**
15. Removals outside the list of what he would notice. **Listed** (section 4, item 7).
16. The `reports`, `migrate` and `compare` tests. **Named.**
17. Other objects on the Worker. **Listed before stage A** (section 10, item 6).
18. As finding 17 above.

## 3. Against the code (the adversarial review)

**Confirmed:** after the strip nothing in normal operation reads the stripped bodies, and the event table can be dropped
while today's uses tables stay in service [R service/src/usestable.mjs:84-95, 180-243; worker.js:266-274]. Nothing in A or
B changes a route the watcher's older tool calls.

**Blocks, all folded:**
1. Serving the round's module part from the store's own rows would lose ARCH's hand-written block and `restarted`, and make
   the fold's outside evidence circular [R tool/lib/round.mjs:248-262; service/src/reducer.mjs:357-363, 1030-1040].
   **Each entry is kept word for word as a row**; conflict 17 changed with it.
2. A restore on today's uses tables reads a missing set as "uses nothing", so notify would tell no one, silently
   [R tool/lib/usesread.mjs:187]. **The uses read routes alone are unavailable until every module has rows; the maps are
   emptied on restore; the refill is built and timed in B, not C.**
3. Stubbing bulk at insert from the deploy could destroy rows during a rebuild and made "redeploy" a false way back.
   **Stubbing starts with M1, only for an event the tables applied; deploy only with no rebuild in progress; the form
   numbers untouched in A.**

**Must fix, all folded:** the conditions that make the served waiting-work document safe; uses events keep their
duplicate lines until C; the restore's stop, counter, order and next-job hold; the merge as two acts (14 §6.5); jobs 2204
and 2213 free nothing by a plain close (14 §2.3); `compare` going vacuous after a cut; four routes an older tool still
calls; the `round` and `stop` bodies stubbed too.

**Notes, folded:** bounded release of a conversion's set, and on a late kind; `session.archived` keeps its first time; the
pool empty for an hour after a restore; ready jobs listed for a re-read; `cleared` set from the converted state; places
over the row limit in parts.
