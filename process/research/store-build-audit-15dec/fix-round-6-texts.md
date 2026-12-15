# TEXTS (round 6): the texts after audit round 5, the round 6 code and the owner's answers on the list

Read `fix-round-4-texts.md` (set-up, your files, the rules of the work, the report form) and `fix-round-5-texts.md`
(the true base `origin/main` = 173d8e9; what is quoted as his) in this folder first: both hold. Your branch:
`git checkout -B fix6-texts work/store-build-15dec` (the LOCAL branch; no fetch). Texts only. You may also edit
`service/STORE-API.md` and `service/README.md` where a sentence of theirs is untrue (say which).

His words of 15 December on the list are in `process/research/store-build-15dec.md`, its last sections, exactly as
he typed them. Quote only what he typed ("22. as recommended", "1. as recommended", "10. as recommended", "17. as
recommended", "25. as recommended", "build 1, 10, 17 and 25 as described, and I accept the remaining items on the
list", "21. Instruction: delete the p4-state-store bucket when the time is right", and his questions); each fix is
PROCESS's description that he accepted.

## A. Record his answers in the decision record and bring the design to each (rule: the design is brought up to date in the same step as a decision is recorded; no home grows against origin/main)

1. **A module that hands a flaw back** (his page's 1): `round.md` point 4 is now built: the flaw's row keeps the
   round (tranche and number) in which it was last handed back; while a module holds an open flaw handed back in
   the current round nothing offers it work, whatever other work it has; the next round offers it again; setting
   the flaw aside ends the hold. Code: service/src/store/state.mjs, writes.mjs `/close`. Homes: round.md, design/02
   §4 if it must say more than it does, build/05 §9 (the flaws row), build/01b (open, close, ask).
2. **The last run of a pull request that is not a job's** (his page's 10; his words "No, we don't rerun tests that
   might have already passed."): the store keeps it (the pull request, the commit, pass, fail or none), written by
   the command that writes the verdict (`test`; `ready`, `round open --tranche` and `drop` where they write
   "none"), read by `test` (the same commit is a repeat: nothing runs) and `ready` (never "none" over a fail; ready
   only on a pass or none at the head), deleted by the step that records its merge and by `close`. Homes:
   job-tests.md (point 5), build/05 §9 (a new row of the table) and §5's "held in both" sentence if it states
   that nothing is read back, build/01b (test, ready, close), arch.md within its size, design/02 or 06c where the
   design lists what the store keeps (find with `doc home`).
3. **`merge`'s wait** (his page's 17): job-commands.md point 3 (his 11 December words untouched; the rule as it
   now stands: asks again every 30 seconds, stops at the first answer that the check is failing, ten minutes at
   most), build/01b command 6, `merge --help` is the code's (report if untrue).
4. **The required run reads the pull request's present state** (his page's 25): build/01 §5 (the required run),
   build/02d or wherever the workflow's permissions are stated (`pull-requests: read` added), records-check.md if
   it is the home. The discipline-gate step skips on the present draft state too.
5. **Under the stop, a pull request that changes a module's files is held** (his page's 22):
   update-keeps-stop.md (about lines 12-13 and 35-36), design/04 about line 46, build/01b about lines 15 and 18.
   A requirements file and the module list are not a module's files: a pull request of those alone still lands.
6. **The bucket** (his page's 21; a marked instruction): record it in the decision record at the home of the
   store's deploy (`store-notice-design.md`), with his words exactly: PROCESS deletes the R2 bucket
   `p4-state-store` when the time is right, which is after civicsmith's move is confirmed; where it fails PROCESS
   tells him and gives him the steps. build/05 §12 says the same in a clause (and its sentence "That deploy drops
   the old R2 binding" must name the move's deploy: round-5 texts new 5).
7. **The store's shared records before the fill** (his page's 26, accepted): state-bring-up.md records that he
   accepted it (his words: "I accept the remaining items on the list"); design/06e, state-bring-up.md and build/05
   §12 name the watcher with the coordinator as started only after ARCH's word (root.md already does; round-5
   texts new 3).

## B. Round 5's and round 6's other text findings

- design/04 §4: the bullet that says the coordinator removes every standing note agrees with the next one (the
  store's merge step ends a `module-first` note): round-5 texts new 4.
- The fill: records written before it are REPLACED where the fill carries one of the same key and kept otherwise;
  sessions written before it stay (the fill carries no sessions); the store's `/merge` also refuses before the
  fill. build/05 §12, build-plan-redesign.md point 7, STORE-API.md's /fill and /merge rows if untrue.
- A job's pull request goes into the tranche's branch only: `merge` refuses one whose base is another branch
  (build/01b command 6). Process4's own `state read` with no name prints only its own records (build/05 §4).
  A failed `test` sets any pull request back to draft, a job's or not (build/01b, job-tests.md).
- The declared-use refusal that named `<module>.uses.json` is gone (unreachable); remove any text of it.
- The register's counts: PROCESS gives them when the suites have run on the joined branch; write "fast 600,
  notice proof 11, store 105" only if `cd tool && npm run test:fast` and the service's count agree when you run
  the fast suite at the end; otherwise write what you measured for the fast suite and leave the store's as the
  self-test record's.

## C. `process/research/store-build-15dec.md` (his words untouched)

Rewrite the list "Small stated departures" as two lists that are true now:
- **Fixed on his word of 15 December** (no longer departures): N23 (his 1), N20 with round-4 jobs new 5 (his 10),
  N12 (his 17), the order of the two events (his 25), ARCH's own change under the stop (his 22), N34 (his 11,
  after his question).
- **Accepted by him on 15 December** ("I accept the remaining items on the list"): every other line, each as it
  was put to him on his page, completed where round 5 found a line incomplete: E8 also covers a kind renamed with
  its shape unchanged (P13: 4 of the proof's 17); the draft line says that after a failed run the latest
  module-tests on that head is the draft's pass and GitHub's refusal to merge a draft is what holds it; add the
  two lines round 5 added (the store's shared records read and written before the fill, his page's 26; a job
  that deletes its module's tests clears a failed notice with no test run, his page's 27). The R2 bucket line
  becomes his instruction (A6). E53 (the workflow file's comment) stays accepted, with PROCESS's recommendation of
  a separate small pull request after the merge.
"What is now open with him": nothing.

## Checks and report
As the earlier texts briefs say (doc update; doc check --strict --base origin/main; sizes --strict; the fast suite
once; all pass). Report as they say, at most 60 lines, with the final commit of `fix6-texts` and your worktree's
path.
