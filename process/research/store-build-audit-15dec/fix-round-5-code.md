# FIXER D (round 5): the code after audit round 4

Read `process/research/store-build-audit-15dec/fix-round-4-common.md` first and follow it, with these changes:
- Your branch: `git checkout -B fix5-d work/store-build-15dec` (the LOCAL branch, head 2a309d7 or later; no fetch).
- You are the only writer: your files are ALL of `tool/`, `service/` and `shims/`. No texts (`design/`, `build/`,
  `starting_texts/`, `process/`): list what they must say.
- Nothing is "with the owner" now: he answered the nine points (`process/research/store-build-15dec.md`, "His
  answers to the nine points"). Leave as they are the stated departures listed at the end of that file.
- Round 4's findings are in `process/research/store-build-audit-15dec/round-4-<part>.json` (`new`, and `earlier`
  with `open: true`). Read the ones named below with their evidence.
- No other fixer runs beside you. Run each suite alone.

## To fix, each by the sentence named

1. **Words quoted as the owner's that he did not type** (texts new 1). He typed "7. as recommended", "8. as
   recommended", "9. as recommended", "decision: 4. as recommended" and "yes, deploy the new store under p4-state".
   Everything else is PROCESS's recommendation. In every comment, test name and message of `tool/` and `service/`
   (service/src/store/merge.mjs:75-76; writes.mjs:123-124; tool/test/build-merge.test.mjs:95, :301;
   service/test/store-rulings-3.test.mjs:125; store-rulings-2.test.mjs:32; tool/test/whole-run.test.mjs:1389;
   reads.mjs mergeCheck's comment; grep for "owner's answer" and "as recommended" to find the rest): quote only
   what he typed, and give the rule as PROCESS's recommendation that he accepted, e.g. `his answer to point 9
   ("9. as recommended": PROCESS's recommendation, that the store ends the note in the step that records the
   merge)`. Also tool/lib/build/tranche.mjs:25: requirement 26's words are "While your stop stands, nothing is
   handed out, opened or merged"; quote them exactly or not at all.
2. **A job's pull request whose job has ended merges** (jobs new 1). Design section 4: "A message about a job that
   has no row and is not an opening is refused, saying the job has ended." `merge` of a pull request from a job's
   branch (`job/...`) into the shared branch, not yet merged, with no job row in the store, is refused before
   GitHub is asked, saying the job has ended (ARCH opens it again with `open`, which records it). A pull request
   found already merged is still recorded. Test on the real path: close, reopen on GitHub, merge refused, with
   and without the stop.
3. **`open --module` with `--into-main` or `--into`** (jobs new 2). A job is into the tranche's branch; the help
   names `--into-main` and `--into` only with `--title`. `open --module` refuses them, before anything is opened.
   Correct the test that uses the combination (build-jobs.test.mjs:570) to what it was showing by another route, or
   remove it if it showed only this, and say which.
4. **A told job that cannot finish** (N41, N15's remainder; jobs new 3). Requirement 25: a notice of the whole
   module or one whose check failed is not answered without a test; process/decisions/job-tests.md point 3:
   where no list can be made the whole module's tests run. So in `test` (and in a check session's `check-next` if
   the same can happen there): where a notice row the run must cover is marked "check failed" and the related
   list for it is empty, the whole module's tests run, as for a whole-module notice. No `none` run is then sent
   for such a row. Show by a test on the real path that the row is cleared by that pass and that no sequence
   leaves a row no command can clear.
5. **`merge --meaning` run again** (merge new 1, 2, 3; E43's remainder). Where the pull request's merge is already
   recorded the command cannot know whether an earlier run carried the meaning (the store keeps no meaning of a
   merge that is not a job's). It then says only what is true: the merge is recorded already; a meaning given now
   is not carried by this run; if an earlier run of this command recorded the merge with the meaning, it was told
   then. Exit 0 where nothing else failed (a repeat is applied once: requirement 33). Remove the "modules not
   told" list and the read behind it if nothing else uses it (GET /users: check its other readers before
   removing the route). And where two modules the merge changes both offer an item of the name given, the command
   fails before merging and asks for `<module>:<item>`; `--meaning <module>:<item> "<was; is now>"` names one
   module's item (requirement 23: never by telling more modules). Tests of each.
6. **A `module-first` note for a module that leaves the list** (store new 3). Design section 2: a standing note is
   deleted "when what ends it happens"; everything of a module goes "when the module leaves the list". The merge
   step that takes a module off the list takes its `module-first` notes out, with the same function. Test on
   workerd.
7. **The required check in the whole run** (jobs new 7). The whole run's GitHub (tool/test/whole-run-world.mjs)
   merges whatever the verdict. Make it refuse, as GitHub with the required run does: a draft pull request, and a
   head whose verdict comment, judged by the real `run verdict` code (tool/lib/build/verdict.mjs), is not pass or
   none. Then show in the whole run that a head whose run failed cannot merge (requirement 14). If a test of the
   whole run then fails, that is a finding: report it, do not loosen the fake.
8. **Small, all to fix:** the panel's halted line names everything the stop holds, as the code holds it
   (panel.mjs:171, 759; jobs new 8). `kindOfHead` not exported if nothing imports it (merge new 7). Comments left
   untrue: tool/lib/notice/model.mjs:4; usesfile.mjs:79, :97, :214 and notice/check.mjs:661 (a refusal that
   points at `<module>.uses.json`, which is neither read nor written: say what the job must do now);
   service/STORE-API.md:60 ("round.mjs chooseNext"); service/src/store/rows.mjs:44 ("notice.mjs CALLED");
   service/wrangler.toml:2-3 ("The tests do not read this file"); STORE-API.md's /run row, "Repeat" column, says
   what the code does (store new 2: a run at the same commit is a repeat where the last run there was a fail, or
   covered every row named); tool/lib/build/jobtest.mjs:119, :168 messages on what ends the design question
   (`question settle`, the module's job's merge, or a provider's fault taking the count under three).
9. **Do not fix; PROCESS lists them for the owner:** jobs new 4 (fail, "nothing to change", a commit with no
   running code, then "none"); jobs new 5 (`ready` on a pull request that is not a job's); jobs new 6 (a draft
   passes at once; the order of GitHub's two events); merge new 4 (ARCH's own change merging under the stop);
   merge new 6 (hand-written copies kept only in an old uses file); the R2 bucket; E3's remainder.

## A question to answer from the code, with evidence (change nothing for it)
At a NEW product's bring-up the store exists and is unfilled. For each of these, run against a new, empty store on
workerd, say exactly what happens (answer, refusal and its words, or an empty answer): `state read` (roles, lanes,
stop, standing-notes, a handover); `state write roles`; `brief`; `sessions --from`; `fill` after a record was
written by `state write`; `fill` twice. Does `fill` refuse a store that already holds a record but no rows? Which
commands refuse "until the fill has set the commit"? Give the commands and their output. The texts of ROOT and ARCH
will be written from your answer.

## Report
As common.md says; the suites' counts; every text sentence your changes make untrue or needed; the answer to the
question; the final commit of `fix5-d` and your worktree's path.
