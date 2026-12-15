# TEXTS (round 7): the texts after audit round 6, the round 7 code and the owner's last answers

Written by PROCESS #95 for the texts worker PROCESS #96 starts. Read `fix-round-4-texts.md` (set-up, your files, the
rules of the work, the report form), `fix-round-5-texts.md` (the true base `origin/main` = 173d8e9; what is quoted
as his) and `fix-round-6-texts.md` in this folder first: all hold. Your branch: `git checkout -B fix7-texts
work/store-build-15dec` (the LOCAL branch; no fetch). Texts only; you may also correct an untrue sentence of
`service/STORE-API.md` or `service/README.md`.

His words are at the end of `process/research/store-build-15dec.md`, exactly as typed. Since round 6 he typed:
"Instruction: PROCESS deletes the Cloudflare bucket p4-state-store after civicsmith's move is confirmed. B: as
recommended" (with his questions on C), and "C: build as you're now recommending". Quote only what he typed;
everything else is PROCESS's description that he accepted.

## A. His last answers (record each at its home in the decision record with his words; bring the design and build texts to it; no home grows)

1. **The bucket**: his instruction now begins his message and is his marked instruction. `store-notice-design.md`
   (about lines 21-24 and 49-50), `store-build-15dec.md` (about :156 and :216), build/05 §12 (about :152),
   `service/README.md` (about :30): say exactly that, with his words of the later message; his earlier line "21.
   Instruction: delete the p4-state-store bucket when the time is right" stays quoted as typed, inside the longer
   message it was part of. His approvals name only the deploy of `p4-state`; his instruction is his word for this
   one act (round-6 removal new 2, texts new 1).
2. **B, the stop**: under the stop a pull request that is not a job's is held where it changes a module's files (an
   added module's among them), the module list, or a module's requirements file; only one that touches none of
   these lands (a version move, a record of his words). `update-keeps-stop.md` (about :11-16: it credited to his
   earlier answers an exemption he was not told of: round-6 texts new 4), design/04 §10, build/01b (merge, open
   --title). Code: tool/lib/build/merge.mjs `modulesTouched`, `refusal`.
3. **C, the kept run of a pull request that is not a job's**: recorded when `test` runs; while it stands a second
   `test` at that commit runs nothing and `ready` refuses on a fail; replaced by a run at a new commit; deleted
   when the pull request merges (whatever the base; also where `merge` finds it merged); where the pull request is
   closed unmerged the row stays, and every kept run is deleted when the tranche ends (its merge into main; a
   drop). `job-tests.md` point 5, build/05 §9 (the row's deleter), build/01b (test, ready, close, merge),
   `store-build-15dec.md` (about :198-199, :213-214).

## B. Round 6's text findings and what round 7's code changed (`round-6-<part>.json`; `git log --stat 96e21bc..HEAD -- tool service shims`)

- "Finished for the round" lasts while ANY flaw row of the module, set aside or not, was handed back in the current
  round; the cell is cleared when the tranche ends or drops. `round.md` point 4 (remove "setting the flaw aside ends
  the hold"), build/05 §9, build/01b.
- `merge` waits only where GitHub says the run is in progress (asked again every 30 seconds, stopping at the first
  "failing", ten minutes at most); "expected" fails at once, saying test or ready at the present head comes first.
  `job-commands.md` point 3 (about :17-22), build/01 and 01b, and nowhere is "up to ten minutes, saying so" given
  as his words (round-6 texts new 2, 3).
- The fill keeps a stop, a scheduled stop and a slot number the store holds before it, and enters ARCH's only
  where none is held; it raises the version of a record it replaces; before the fill the store also refuses a
  kept run, a flaw and a flaw set aside. His page's 26 line and the E38 line in `store-build-15dec.md`,
  `build-plan-redesign.md` point 7, build/05 §12 (round-6 store new 3, 4, 5; texts new 6, 7).
- `close` of a job's pull request merged by hand into another base ends the job (nothing recorded as a merge, no
  one told); `merge` on it says to run that `close`. A repeat `test` at a pass or none, and `ready` on a pull
  request already ready, ask GitHub for a run. `test` and `ready` of a pull request that is not a job's say "the
  fill comes first" before the fill. build/01b.
- `store-build-15dec.md`: the accepted draft line said "as on main" of a failed run putting the pull request back
  to draft, which main never did: say it is this build's (round-6 texts new 5); ":202 Not yet answered." stands
  just before his answer: make the passage true without touching his quoted words (texts new 8); for his 25 the
  run reads the present draft state AND the present head: say the head is PROCESS's part of the same fix (texts
  new 9). The "Fixed on his word" list gains B and C; jobs new 2 is fixed by C.
- build/01 about :62 ("after a fail it leaves it a draft": `test` puts it to draft); `job-commands.md` point 2
  lost "after every notice"; build/01b command 27 leaves out the exception for a notice that arrived after a pass
  (round-6 texts new 10, 11).
- The register's counts: what the fast suite gives when you run it at the end; the notice proof 11; the store's as
  PROCESS #96 gives them.

## Checks and report
As the earlier texts briefs say (doc update; doc check --strict --base origin/main; sizes --strict; the fast suite
once; all pass; report at most 60 lines with the `--help` lines now untrue, the final commit of `fix7-texts` and your
worktree's path).
