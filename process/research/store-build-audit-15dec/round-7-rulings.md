# Round 6's findings: PROCESS's rulings, as carried out before round 7

For round 7's auditors. PROCESS's CLAIMS, not evidence. Round 6's answers are `round-6-<part>.json` (each `earlier`
entry with `open: true`, and each `new`). The briefs carried out: `fix-round-7-code.md` (fixer H, the code, joined at
73bd11b) and `fix-round-7-texts.md` (the texts). The earlier rulings files stay in force for what earlier rounds closed.

## The owner's words since round 6 (exactly, at the end of `../store-build-15dec.md`)

"Instruction: PROCESS deletes the Cloudflare bucket p4-state-store after civicsmith's move is confirmed. B: as
recommended", with his questions on C; then "C: build as you're now recommending"; then his words on how the audits are
run. B: under his stop a pull request that changes only the module list, or only requirements files, is held too. C:
the kept run of a pull request that is not a job's stays at a close and is deleted at its merge and when the tranche
ends.

## Claimed fixed in the code (each with a test on the real path; `git log --stat 96e21bc..73bd11b -- tool service shims`)

1. store new 1, 7; jobs new 7: "finished for the round" lasts while any flaw row of the module, set aside or not, was
   handed back in the current round; the steps that end a tranche (its merge into main; a drop) clear the cell.
2. store new 2, 6; merge new 4; jobs new 1, 3: the kept run is deleted by `merge` whatever the base, and where `merge`
   finds the pull request merged already; the store refuses a kept run for a pull request that has a job row; before the
   fill the store refuses a kept run, a flaw and a flaw set aside.
3. store new 3: the fill keeps a stop, a scheduled stop and a slot number the store holds before it.
4. merge new 2; jobs new 5; his B: under the stop a pull request is held where it changes a module's files (a module it
   adds among them, read at the merge base and at the head), the module list, or a requirements file.
5. merge new 1; texts new 2: `merge` waits only where GitHub says the run is in progress; "expected" fails at once.
6. texts new 3: "up to ten minutes, saying so" is no longer quoted as his in code or test names.
7. merge new 3; jobs new 6: `close` of a job's pull request merged by hand into another base ends the job, recording no
   merge and telling no one; `merge` on it says to run that `close`.
8. jobs new 4: a repeat `test` at a pass or none on a ready pull request, and `ready` on a ready one, ask GitHub for a run.
9. jobs new 2: closed by his C (the kept run stays at a close; deleted at the merge and at the tranche's end).
10. removal new 1, 3, 4; round 5 store new 3: unused exports, the fakes' `mergeable_state`, a stale comment, STORE-API's
    run-together sentences.

## Claimed fixed in the texts

removal new 2 and texts new 1 (his instruction on the bucket now begins his message); texts new 4 to 11 and store new
4, 5 (each sentence named in `fix-round-7-texts.md`, section B).

## How PROCESS rules a finding of this round

A finding counts against the merge only where it (a) loses work, (b) tells the wrong modules, (c) lets untested code
merge, or (d) weakens a control of the owner's. Anything else is fixed in passing or stated once in the final plan.

## Round 7's answers and what PROCESS #96 did with them (15 December 2026)

Two auditors of the code changed since 96e21bc (`round-7-store.json`, `round-7-tool.json`); the texts read by PROCESS
itself against the code. Every round 6 finding is closed, save the one stated below.

- Store, new (the owner's control): a scheduled stop he cancels before the fill was put back by the fill's file. FIXED
  in the same pass (11cf8d9): the cancel is kept until the fill, which then enters none; tested on workerd.
- Tool, jobs new 7's remainder (small, none of the four): `round open --tranche` run again on a tranche that is open
  sets its round back to 1 and empties its walks. NOT changed: the store's round row does not tell an open tranche from
  an ended one of the same name, and telling them apart would add a stored fact. Stated once in the final plan.
- No further round. Suites at the final head: fast 607, notice proof 11, store 111.
