# FIXER E (round 6): the code after audit round 5

Read `process/research/store-build-audit-15dec/fix-round-4-common.md` first and follow it, with these changes:
- Your branch: `git checkout -B fix6-e work/store-build-15dec` (the LOCAL branch; no fetch).
- You are the only writer: ALL of `tool/`, `service/`, `shims/`. No texts: list what they must say.
- Nothing is "with the owner" but one choice (whether, under the stop, ARCH's own change to the product's code is
  held): leave the stop's code and the panel's halted line as they are for that.
- Round 5's findings are in `process/research/store-build-audit-15dec/round-5-<part>.json`. Read those named below.
- No other fixer runs beside you. Run each suite alone.

## To fix, each by the sentence named

1. **The fill and what was written before it** (store new 1; texts new 2; rule 8: the round-row fault, back for
   records). Records and sessions may be written to an unfilled store (ROOT must record itself before ARCH
   exists). At a product's move the fill carries the old store's records (roles, lanes, wakes, standing notes,
   handovers) and sessions. Design section 2: "A change replaces the row"; the records row: "the rest replaced".
   So in the store's fill (`service/src/store/fill.mjs`) a record or a session the fill carries REPLACES one of
   the same key the store already holds (the record's version cell handled as any replacing write handles it, so
   a later write from an older copy is still refused); one the fill does not carry stays. No fill can fail on
   what was written before it. Test on workerd: write `roles`, `wakes` and a session, then a fill that carries
   the same keys and others: it succeeds, the carried ones stand, the uncarried stay; a second fill is still
   refused. Also `tool/lib/build/fill.mjs` lines 1, 16, 36 (texts new 6): its comment and refusals say what is
   true (a store that holds rows; records and sessions before it are replaced where carried, kept otherwise).
2. **`/merge` on an unfilled store** (store new 2): the store's `/merge` with nothing compared against refuses,
   as the tool's `merge` does, with the same "the fill comes first" answer (`filledFirst`), so nothing but the
   fill sets the commit of an unfilled store. Test on workerd. (A tranche's opening and the first merges after a
   fill must still work: check what sends `compared: null` today before you refuse it.)
3. **A failed test of a pull request that is not a job's leaves a passing check standing** (jobs new 1). On a
   fail, `test` sets a job's pull request back to draft so that GitHub merges nothing (jobtest.mjs:172-181).
   Do the same for every pull request `test` fails on, a job's or not: back to draft in the same command; `ready`
   again after a pass. Nothing stored. Test in the whole run: ARCH's own pull request passes, is ready, fails a
   second run at the same head, and cannot merge. The whole run's GitHub must show this as real GitHub would: it
   judges the check at the events the tool sends (a draft passes at once and merges never; a ready pull request
   is judged when it is marked ready, not again at the merge). If making the fake so shows other faults, report
   them and leave those tests failing.
4. **A job's pull request whose base is not the tranche's branch** (jobs new 3; E12's remainder). A job goes into
   the tranche's branch only. `merge` of a pull request from a `job/` branch whose base is not the tranche's
   branch is refused before GitHub is asked, saying so (its base was changed outside the tool; ARCH sets it
   back, or closes it), with or without a job row, with or without the stop; and a second `merge` never says "its
   merge is recorded" of a merge that was not. Test on the real path, the stop standing: nothing merges.
5. **Process4's own repository, `state read` with no name** (removal new 1): prints only its own records
   (handover-process, lanes, changes, handover-lane-<name>), as the help and build/05 say. Test.
6. **Exports nothing imports** (removal new 2): `filledFirst` and each of the about twenty listed in
   `round-5-removal.json`: not exported where only their own file uses them; removed where nothing uses them.
7. **A test of the declared-use refusal** (merge new 1): tool/lib/notice/check.mjs:660-666, a declared use of a
   later module: a test on the real path of its place and words; if it cannot be reached by any input, remove the
   branch and say so.
8. **Do not fix; PROCESS lists it for the owner:** jobs new 2 (a job that deletes its module's tests clears a
   failed notice with no test run: a deliberate act against its text).

## Report
As common.md says; the suites' counts; every text sentence your changes make untrue or needed; the final commit of
`fix6-e` and your worktree's path. At most 50 lines.
