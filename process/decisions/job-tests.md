### Subject: A job's tests, the test record and the required check

**The rule as it now stands.**

1. **The required check** is `module-tests` on a product and `tool-tests` on the process's repository; the tool chooses it
   per repository (`requiredCheck`). On a product, `module-tests` only reads the pass or fail the tool wrote on the pull
   request, and the pull request as it is when the run reads it (its draft flag and head, with the read-only token's
   `pull-requests: read`, not as the event that started the run gave them, so the order in which two close events' runs end
   changes nothing; its discipline gate skips a draft so read), in seconds, and runs no product code; it passes a draft, or
   a pass or none for the present head; the tool never reads it back (the design of 14 December, section 5; his answer of
   15 December, below, to PROCESS's description, which named the draft flag; reading the head too is PROCESS's part of the
   same fix). Where no module's code or tests changed, and on the tranche's own pull request into main, the tool writes
   that nothing needs a run (design part 2, sections 6 and 9).
2. **A job's tests run once, in the job.** The job runs `p4 test` in its own session, as one background command of up to two
   hours, and waits for it within its turn. `p4 test` first reads the module's notice rows, then brings the branch up to the
   tranche's newest commit with a plain merge commit (never a rebase) and pushes it, sending its rows and the commit it took
   in as one request; where the store's rows describe a newer commit it takes in again, and where the shared code holds a
   merge the store has not recorded it stops and names it, for ARCH to record with `merge`. Where the two do not merge
   cleanly, it changes nothing and runs nothing. It then runs `check` and the tests in scope once, records the run on the
   job's row in the store, naming the notice rows it covered with their counts, and writes pass or fail on GitHub for that
   commit. A pass deletes those rows where their counts are unchanged. A fail marks no notice row: only a check session's
   fail writes "check failed" (PROCESS's recommendation, the design as written, which his answer of 15 December, below,
   accepted); `ready` never writes "none" over a fail at the same head. A fail puts the pull request, a job's or not, back to
   draft in the same command, so a check that passed at that head earlier cannot merge it.
   What the tool does not hold: a job whose run failed and which then answers its notices "nothing to change" acts against
   its starting text, and nothing refuses it: where it then adds a commit that changes no running code, `ready` writes
   "none", the check passes and the module merges with those tests failing, for a later job's tests or a walk to find. A push that changes only the process version carries
   the pass to the new commit (design part 2, sections 3 and 6; the design of 14 December, section 3).
3. **The scope.** The tool decides it: the whole module for an ordinary job whose change changes running code, and for a
   whole-module notice; the related tests, found from the job's branch uses rows and its notice rows, for a told job;
   nothing where no running code changed, as for a conversion that only states types in comments or marks data files (the
   owner's words under "Who a change tells"). For a told job, its own edits count among "the changed parts"; the related
   tests are chosen a whole test file at a time, and where the tool cannot follow a told module's code inside it, its
   related tests are reached by the import graph, not that module's whole tests; where no list can be made at all (a told module with no uses rows), its
   whole tests run (design part 2, sections 6 and 7; the owner's Group 1 fold), as they do where a notice whose check
   failed waits and its related list is empty, which no run of `none` may answer (PROCESS's ruling after audit round 4). Unproven: that
   the tool can trace a use to the tests that reach it.
4. **Failed runs.** The module's count of failed runs is kept until its job merges or ARCH settles the design question. At
   the third failed run (two failed corrections) the job is recorded blocked, its slot freed, and the matter goes to ARCH
   as a design question, which ends when `question settle` sets the count to none, when a run taken off as a provider's
   brings it under three, or at the module's job's merge; there is no
   replace-the-session-and-try-twice-more step and no fifth-run threshold (design part 4, section 10; the owner's Group 4
   fold). A session fault — compaction or death — stays handled by refresh-at-fill and ROOT's wake. A run the job traces to
   a provider's change is a legitimate failure: it is recorded as that provider's and is not counted; where the module was
   not told, the uses gap goes to PROCESS as a process fault (the owner's decision of 7 December 2026, item 4 of four).
5. **A pull request that is not a job's** and changes module code or tests is tested the same way by ARCH's session, each
   touched module whole. The store keeps its last run, and nothing else of it: the pull request, the commit, pass, fail or
   none, recorded by the command that writes its verdict (`test`; `ready`, `round open --tranche` and `drop` where they write
   none), from the fill on (before it `test` and `ready` say the fill comes first), never for a job's pull request; replaced
   by a run at a new commit; read by `test`, for which a run at the same commit is a repeat that runs nothing and rewrites
   no verdict (after a pass or none it asks GitHub for a run), and by `ready`, which refuses on a fail at the head and marks
   ready only on a pass or none there; deleted when the pull request merges, whatever its base, also where `merge` finds it
   merged; kept where it is closed unmerged, so a reopen finds the fail; every one deleted when the tranche ends (its merge
   into main, a drop) (his answers of 15 December, below, to PROCESS's descriptions). A test file the module list gives to another module, unchanged, is not run for the move. A module
   whose tests take more than two hours is ARCH's to split (design part 2, section 6).

Removed by the update of 24 November 2026: the run on GitHub's machines in two parts, its 45-minute limit, the second run
of a job's tests, and the rule that product code under test holds no access token. Unproven: all of the update, until the
trial on the trial product. A later step he named, not part of it: bringing declared uses in line with real uses.

Why: His requirements of 23 Nov, in his words: "running a test only as much as is minimally necessary to confirm that the
test passes"; "a test should not be running multiple times"; "a job marks itself ready once it's already passed its
tests"; "There's no reason for a job not to get the [notice] immediately"; and that the round wait for the earliest
running job a job depends on. The required run's 45-minute limit had cancelled tests that passed. A test at a head that
lacked the tranche's newest merges failed falsely and counted toward the failed runs (option B of three: A no change; B the
tool brings the tranche in first; C test a temporary merged copy). The required check's name was fix A of round 4.
Researched in `process/research/update-plan-24nov.md` and `update-build-spec-24nov.md`, with the files they name, and
`process/research/test-on-stale-branch-25nov.md`.

**The owner's words.** On the required check's name (fix A): "Decision: adopt the round-4 fixes B, A and C in PR #14" — 19 November 2026.
On a told job's tests, the three readings: "Decision: as recommended" — 20 November 2026.
On the update: "Decision: the update plan as laid out" — 24 November 2026 (in PROCESS #10's session, on the plan
`process/research/update-plan-24nov.md` with its item 6 moved to a later step: "Agreed, move change 6 to the later step.
With that, please lay out the process4 change plan for one final read through before approving it."). On the second line
of item 1: "Tests are code. They don't even reference the environment's secret values. So your concerns about that are a
non-issue." — 24 November 2026 (conversation).
On bringing the branch up to the tranche (option B): "Decision: B, as recommended" — 25 November 2026 (in PROCESS #12's session). PROCESS first recorded
those words for the entry "Merging goes on while a notice is worked out" and asked whether they also answered this item;
his answer, the same day: "Yes, B covered the stale-branch item too" — 25 November 2026.
On failures caused by a provider (item 4 of four put to him in PROCESS #73's session, measured on civicsmith: all 60
failed runs counted against the job that ran them; every one of 19 blocks named a provider; options 0 no change, A
record such a failure as the provider's): "Decision: A" — 7 December 2026. Researched in
`process/research/uses-and-notices-07dec.md`.
On a version move's re-tests (a move merges the new process version into each open job's branch, so a passed record
no longer stood though no module code changed; options 0 no change, A a version-only change keeps the record, B trial
refreshing an open job in place of replacing it): "Decision: A, and trial B" — 7 December 2026. A: a record stands for a
head that differs from its commit only in the module's uses file or the process version `process.json` names.

**The provider's placeholder in the job's starting text (10 December 2026).** `job.md` wrote `test --provider <module>`, and the
tool fills every `<module>` of that text with the job's own module, so each job read its own name where the provider's
belongs (civicsmith's admission job, 10 Dec: it did not use the flag, and the provider's failure was counted against it).
The placeholder is now `<provider>`, which the tool leaves for the job. The owner's words, in PROCESS #83's session, 10
December 2026: "Decision: write the provider's placeholder as <provider> in the job's starting text".

15 December 2026, typed in PROCESS #95's session, unmarked, on point 8 of the nine on building the design of 14 December, a
job whose tests failed and which then answers its notice "nothing to change" (recommended: the design as written, no added
refusal; his whole message in `process/research/store-build-15dec.md`): "8. as recommended".

15 December 2026, typed in PROCESS #95's session, unmarked, on two items of his page's list of stated departures: on item
10, ARCH's test of a pull request that is not a job's could be run again at the same commit and its verdict rewritten, first
"10. What is the justification for ARCH rerunning tests?", then "10. No, we don't rerun tests that might have already
passed. How do we *properly* track these tests?"; on item 25, the order of the two events the tool sends GitHub to have the
check read again was not measured, "25. is there a reasonable means to properly handle this race condition?". PROCESS
described a fix for each (10: the store keeps the last run of a pull request that is not a job's, deleted at its merge or
close; 25: the required run reads the pull request's present draft state from GitHub when it runs) and asked whether to
build them; his answer: "10. as recommended", "25. as recommended", and "build 1, 10, 17 and 25 as described, and I accept
the remaining items on the list" (his whole messages in `process/research/store-build-15dec.md`).

15 December 2026, typed in PROCESS #95's session, unmarked: PROCESS asked (his page, C) whether to accept that the kept run
is forgotten where the pull request is closed and reopened by hand (recommended: accept), or to keep the row at a close and
delete it when the tranche ends; he asked why, beginning "C: Explain why a failed test run is forgotten by closing and
reopening." (his whole message in `process/research/store-build-15dec.md`). PROCESS explained, and recommended the lifecycle
of point 5 (recorded at `test`, replaced at a new commit, deleted at the merge, kept through a close unmerged, deleted when
the tranche ends); his answer: "C: build as you're now recommending".
