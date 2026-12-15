### Subject: A job's commands: naming the pull request, and `ready`

**The rule as it now stands.**

1. **Naming the pull request.** `test`, `ready`, `results` and `close` take the pull request number, or the branch named with
   `--branch <b>`, or — when neither is given — default to the current branch's one open pull request (a job has exactly
   one); `merge` and `failed-runs` require the number. A job starts on a detached checkout of the tranche branch
   (design part 4, section 2), where the current branch reads `HEAD` and the default cannot resolve the pull request, so
   these accept `--branch` as `open` does; a told job that finds nothing to change names `--branch <its branch>` or the
   number.
2. **`ready`** runs nothing: it marks a pull request ready only where the job's last run in the store is a pass at its head
   after every notice, or where nothing needs a run (the subject "A job's tests, the test record and the required check"). On
   a pull request merged or closed it says so plainly and marks nothing; on one ready already it asks GitHub for a run, as
   after a pass (below, 10 December); `--branch` finds the branch's newest pull request
   in any state where none is open. The tool marks a pull request ready only by the route sessions can reach, and where
   GitHub refuses it ends with GitHub's own words; there is no fallback through `gh pr ready`, which uses GitHub's GraphQL
   interface and is refused to every session (build text 1b, command 4).
3. **`merge` while the required run is in progress.** Where GitHub refuses as the head's required check's run is in
   progress, `merge` asks GitHub to merge again every 30 seconds, through the pacer as the first ask, and reads no check run;
   it goes on where GitHub merges, stops at once at the first answer that the check is failing, saying so, and stops after
   ten minutes at most, saying so; the run still has to pass. Where GitHub answers that the check is expected (no run has
   started), it is not waited on: `merge` stops at once, saying that `test` or `ready` at the present head comes first
   (`tool/lib/build/merge.mjs`; his answer of 15 December, below, to PROCESS's description, replacing a wait that read the
   pull request's own state, which GitHub gives as held after a failed run too, so that a failed run was waited on for the
   whole ten minutes).

Why: fix C of round 4 added the current-branch default, which a job's detached checkout could not resolve, so a told job
could not close (researched in `process/research/close-detached-checkout-19nov.md`); a second `ready` after a merge answered
with two misleading errors (option B of two: A no change; B say plainly, drop the fallback; researched in
`process/research/ready-on-ready-pr-25nov.md`).

**The owner's words.** On fix C: "Decision: adopt the round-4 fixes B, A and C in PR #14" — 19 November 2026.
On `ready` where there is nothing to mark: "Decision: Mark-ready: as recommended" — 25 November 2026 (in PROCESS #12's session).

**`ready` starts a required run that never started (10 December 2026; PR 731).** On 7 Dec GitHub never started the required
run on civicsmith's pull request 2085 and no command could; nine pull requests waited for the owner's two clicks. `ready` on a
ready pull request whose head has no required run now puts it to draft and back to ready, which starts it, and `test` does the
same after a pass; neither runs a test (build text 1b, commands 4 and 27). The owner's words, in PROCESS #83's session, 10
December 2026: "Decision: merge pull request 731".

**The build texts follow the fixes of 10 and 11 December (11 December 2026).** Put to the owner on his page: the build texts
change only on his word, and the fixes of Process4 pull requests 798, 799 and 801 stayed inside them, so five lines were loose
and one fault could not be fixed without a sentence: (1) a job closed unmerged by a plain `close` lost its notices, which did
not go back to waiting work, and `notify`'s no-repeats rule counted the closed job as holding them; (2) the store refuses a
write made from an out-of-date copy, which the text on a failed write did not say; (3) a merge refused while its required run
is in progress left the session to try again; (4) while a product is stopped the hourly shares stay inside 95 percent, so the
hour lends nothing; (5) `ready` refuses a job ARCH holds, beside one held after three failed runs. Built: a plain `close`
first puts the notices its job block names back in waiting work, in the form `notify` writes them, and `notify`'s no-repeats
rule counts a job closed unmerged only where its record says nothing to change; `merge`, where GitHub refuses as the head's
newest required run is in progress, waits for it to end (up to ten minutes, saying so) and asks once more, the run still
having to pass; and the five sentences (build text 1, section 3; build text 1b, commands 4, 5, 6 and 11; build text 5,
section 1). The owner's words, in PROCESS #85's session, 11 December 2026, about 16:44Z: "Decision: update the build texts
for tonight's five fixes".

15 December 2026, typed in PROCESS #95's session, unmarked, on item 17 of his page's list of stated departures (`merge`
waited the full ten minutes on a required run that had failed): first "17. How do we get the merge command to NOT wait 10
minutes?"; PROCESS described the fix (point 3 above: ask GitHub again every 30 seconds and stop at the first "failing") and
asked whether to build it; his answer: "17. as recommended", and "build 1, 10, 17 and 25 as described, and I accept the
remaining items on the list" (his whole messages in `process/research/store-build-15dec.md`).
