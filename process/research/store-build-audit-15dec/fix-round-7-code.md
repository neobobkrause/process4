# FIXER H (round 7): the code after audit round 6 — PROCESS #95's rulings on round 6

Read `process/research/store-build-audit-15dec/fix-round-4-common.md` first and follow it, with these changes:
- Your branch: `git checkout -B fix7-h work/store-build-15dec` (the LOCAL branch; no fetch).
- You are the only writer: ALL of `tool/`, `service/`, `shims/`. No texts: list what they must say.
- The owner has answered everything put to him (`process/research/store-build-15dec.md`, its last sections).
  Quote as his only what he typed there.
- Round 6's findings are in `round-6-<part>.json` in this folder. Read those named below with their evidence.
- This round ADDS NO mechanism. Each item removes a fault in what rounds 5 and 6 built.
- No other fixer runs beside you. Run each suite alone. Leave no stray files (no `.wrangler/`).

## To fix

1. **"Finished for the round" lasts the round** (store new 1). He was told: "the module gets no work until the
   next round". The hold must not end when the flaw is set aside or re-placed in the same round: a module is
   finished for the round while ANY flaw row of it, whatever its state, was handed back in the current round.
   And the cell must not outlive its tranche (store new 7, jobs new 7): the steps that end a tranche (its merge
   into main; a drop) clear the cell on the flaw rows they keep, so a later tranche of the same name and round
   number holds no module by an old hand-back. Tests on workerd: aside in the same round still held; after a drop
   and a new tranche of the same name, not held.
2. **The last run of a pull request that is not a job's always has an end, and only one home** (store new 2, 6;
   merge new 4; jobs new 1, 3). (a) `merge` run on such a pull request deletes its run row whatever base it
   merged into, and also where it finds it already merged (by its number; however it was merged). (b) The store
   refuses a run row for a pull request that has a job row. (c) Before the fill, the store refuses to write a run
   row, a flaw and a flaw set aside, as it refuses the round (`filledFirst`); `test` and `ready` of a pull request
   that is not a job's say "the fill comes first". Tests of each on the real path.
3. **The fill never changes the owner's stop** (store new 3; requirement 26: "Only you set and lift it"). Where the
   store already holds a stop, a scheduled stop or a slot number written before the fill, the fill keeps them and
   uses what ARCH's file gives only where the store holds none. Test on workerd: a stop set before the fill
   stands after a fill whose file says not stopped.
4. **Under the stop, a pull request that adds a module is held** (merge new 2, jobs new 5; his "22. as
   recommended": a pull request that changes a module's files). The touched modules are read from the module
   list at the merge base AND at the head, so the files of a module the pull request adds count. Leave a pull
   request that changes only the module list's text or only requirements files as it is (landing): PROCESS is
   asking the owner about those two. Test.
5. **`merge` waits only on a run in progress** (merge new 1; texts new 2; rule 8). Where GitHub answers that the
   required check is EXPECTED (no run has started), `merge` fails at once with the words round 5 gave it (run
   `ready`, or `test`, at the present head first), as before round 6. Only "in progress" is asked again every 30
   seconds, stopping at the first "failing", ten minutes at most. Tests of the three answers.
6. **Words quoted as his that are not** (texts new 3): "up to ten minutes, saying so" is PROCESS's wording of the
   rule, not his words of 11 December (he typed "Decision: update the build texts for tonight's five fixes"). In
   tool/test/build-merge.test.mjs (about :248, :287) and tool/lib/build/merge.mjs (about :351): give the rule
   without quotation marks, or quote the decision entry's rule as the entry's, not as his.
7. **A job's pull request merged by hand into another base** (merge new 3; jobs new 6; requirement 11: "Nothing is
   stranded"). `close` of a job's pull request that GitHub shows merged into a base that is not the tranche's
   branch records the job ended, as it records one closed outside the tool (its row and branch rows go; nothing
   is recorded as a merge; no one is told, and it says so). `merge` run on such a pull request says to run that
   `close`. Correct the test that removed the job row before the hand merge so that it shows the real case.
8. **A repeat `test` asks GitHub for the run where one is owed** (jobs new 4): where the store already holds a
   pass or none at the head and the pull request is ready, a repeat `test`, or `ready` on a ready pull request,
   asks GitHub for a run as after a pass (`askRun`), so a stale failing check does not need a new commit. Nothing
   stored. Test with the whole run's GitHub, which must not judge a head again at the merge where no event came.
9. **Small:** the fifteen more exports nothing imports (removal new 1; list in `round-6-removal.json`): not
   exported, or removed where nothing uses them. The fakes' `mergeable_state`, which nothing reads now (removal
   new 3). The stale comment at tool/test/build-fill.test.mjs:109 (removal new 4). STORE-API.md lines about 35,
   39, 41: a full stop before the "409 { unfilled }" sentence (store's open item); its /fill row says what the
   fill keeps and replaces after item 3.
10. **Do not fix; PROCESS puts them to the owner:** jobs new 2 (`close`, then a reopen on GitHub, loses a fail);
    a pull request that changes only the module list or only requirements files landing under the stop.

## Report
As common.md says; the suites' counts; every text sentence your changes make untrue or needed; the final commit of
`fix7-h` and your worktree's path. At most 50 lines.
