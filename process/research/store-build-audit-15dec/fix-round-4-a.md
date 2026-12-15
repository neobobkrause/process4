# FIXER A (round 4): the store and the tool's commands

Read `/tmp/claude-0/s/851480247573/scratchpad/fix4/common.md` first and follow it. Your branch name: `fix4-a`.

## Your files
All of `service/` EXCEPT `service/src/store/rows.mjs`, `told.mjs`, `uses.mjs`, and EXCEPT the lines of
`service/src/store/reads.mjs` that build the preflight's changed list and call the lookup or `told` (the /preflight
route's body: FIXER B edits those). `tool/lib/build/` EXCEPT `merge.mjs`, `tranche.mjs`, `fill.mjs`. Also
`tool/lib/store.mjs`, `walk.mjs`, `pace.mjs`, `panel.mjs`, `selftest.mjs`, `tool/p4.mjs`, `tool/lib/own/`, `shims/`,
and the tests of all these. Not `tool/test/whole-run*.mjs`, the notice proof or its fixture, `tool/test/notice-*.mjs`,
`told*.mjs`, `mergeread*`, `build-merge*`, `build-tranche*`, `build-fill*` (FIXER B's), except to correct an
expectation your own fix changes (say which).

## To fix, each by the sentence named (N-numbers are those of round-3-open.txt)
1. The design question lives with the MODULE (N2, N24, N50; messages N22). Design section 2: the modules row holds
   "how many of its own runs have failed since its last pass", read for "the design question (7)"; the jobs row
   names "block and its cause" and no question cell. Requirement 7: "A module's third failed run ... becomes a
   design question for ARCH"; "kept until its job merges or ARCH settles the design question". design/04 line 41:
   "At the module's third failed run the module is recorded as blocked ..., its slot is freed". So: derive the
   question everywhere from the module's count (three or more); drop the jobs row's `question` column and every
   write of it; a job of a module whose count is three or more is blocked by the question and uses no slot,
   whether it is the job that failed or one opened after a close; the plan does not hand such a module out;
   `question settle` (count to none) and a provider's run taken off that brings the count under three end it.
   What `push --unblocked`, `test`, `test --provider` and `failed-runs` print must be true of the store (N22).
   Test close-and-reopen.
2. A flaw handed back twice is not placed again, and a module that handed a flaw back is finished for the round
   (N1, N23). design/02 section 4: "A flaw handed back twice is not placed again; ARCH decides it as a design
   question"; process/decisions/round.md point 4: "the module that handed it back is finished for the round".
   Read both in full first. Use only what the design's flaws row stores ("times handed back"; its state) and the
   merges/round rows; if "finished for the round" cannot be known from rows the design names, STOP and report
   what is missing rather than add a cell.
3. `module-first` puts a module first in the plan and nothing more (N3, N17; E17's kindNow fallback).
   Requirement 9: "only your word puts one ahead"; requirement 3: "frozen until the next round, so every round
   ends". `open --module` and `/job/open` refuse a frozen module and one with no work the purpose and scope allow,
   noted or not; remove the kindNow fallback for a module outside the plan; correct the test that asserts the
   opposite (store-rulings-2.test.mjs:188-190).
4. `open --module` / `/job/open` open no job on a module whose only work is notices on which no check has failed
   (N4, N18). Requirement 25: "only a failure makes a told job"; design "Told": "Where notices are its only work,
   it is given to a check session".
5. Notice rows are work under every purpose that sends notices; the purpose's focus does not hide them (N5).
   Design "Told": "Its notice rows put it in the plan at its place in the order"; only the OTHER work is qualified
   by "that the current purpose allows".
6. A whole-module notice told again takes the new merge's line (N6). Design section 3 step 2: "its whole-module
   row is replaced at the new count"; section 2: a notice row has "one line saying what changed". (The row
   function is in `service/src/store/merge.mjs`, yours.)
7. `STORE-API.md` says what the Worker refuses: a product's name over 64 characters, a key outside 16 to 200 (N8).
   Text only; the refusals are carried from main and stay.
8. `ready` (N19): a pass or "none" at the head does not make a job ready where a notice row reached its module
   after that run and the run did not cover it. Requirement 25: "An open job gets a notice at once and its earlier
   pass no longer counts". `ready` then says to run `p4 test`. And a re-test at the same head after such a notice
   (the `--into-main` case, which takes nothing in) is not taken as a repeat: design section 4 knows a repeated
   run by "the job's last run holds that commit", and the jobs row holds "the notice rows it covered"; a run that
   would cover rows the last run did not is a new run.
9. N21: the "tranche's own pull request into main" shortcut reads the tranche branch from the BASE's process.json,
   as `decideScope` does (tool/lib/scope.mjs:33, 41), never from the pull request's own head
   (process/decisions/job-tests.md point 1).
10. Do NOT fix N20 (ARCH's test of a pull request that is not a job's run again at the same head): nothing the
    design stores knows that run, and the tool reads no verdict back. Leave it; PROCESS lists it for the owner.
11. Leftovers. E21: the stale names (service/test/store-routes.test.mjs:193 "stateservice.mjs";
    tool/test/pace.test.mjs:570 "a GitHub-backend product"). N30: tool/test/build-records.test.mjs:8 unused
    import. N29: tool/test/p4.test.mjs asserts again that each command's `--help` prints exactly its help line,
    as main did (`git show origin/main:tool/test/p4.test.mjs`); if that cannot hold, report why. N28: tests of
    the own-repository behaviours main's code had and nothing covers (merge of a pull request already merged;
    `close` of a MERGED one; `open` without `--title`; `results` while the run is in progress; ready/results/close
    on a merged or closed pull request found by `--branch`; `state read --repository`; the dispatch through
    tool/p4.mjs of `self-test`, `self-test verdict` with its `--base`/`--head` checks, `gate verdict`,
    `audit record`). N25, N26, N32: `tool/lib/selftest.mjs`: every suite is asked for by every file it loads: the
    tool's fast suite by the service test helpers its tests import; the notice proof by `tool/lib/pace.mjs` (and
    whatever else its closure really loads: work the closure out by reading the imports, and make the comment true);
    a change to a starting text `tool/test/pace.test.mjs` reads asks for the tool's fast suite. Move the test-only
    `service/lib/store-local.mjs` to `service/test/` and bring its importers in YOUR files; list for FIXER B the
    importers in its files (PROCESS will carry them). N34 stays (as on main; design section 5: "that code stays").
