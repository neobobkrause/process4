# FIXER G (round 6): four fixes the owner chose on 15 December

Read `process/research/store-build-audit-15dec/fix-round-4-common.md` first and follow it, with these changes:
- Your branch: `git checkout -B fix6-g work/store-build-15dec` (the LOCAL branch; no fetch).
- You are the only writer: ALL of `tool/`, `service/`, `shims/`. No texts: list what they must say.
- Nothing is "with the owner". His words are in `process/research/store-build-15dec.md` (the last sections): he
  typed "1. as recommended", "10. as recommended", "17. as recommended", "25. as recommended" and "build 1, 10, 17
  and 25 as described". The four descriptions below are PROCESS's, which he accepted: quote as his only what he
  typed.
- These four ADD to the design by his word; add exactly what is described and nothing beside it.
- No other fixer runs beside you. Run each suite alone. Leave no stray files (no `.wrangler/`).

## 1. A module that hands a flaw back is finished for the round (his page's 1; audit N23)
process/decisions/round.md point 4: "the module that handed it back is finished for the round". The flaw's row
already keeps the times it was handed back. Add ONE cell to that row: the round (the round row's number, with its
tranche if the number alone could repeat within the store's life: read how rounds are numbered) in which it was
last handed back, written by the same act that raises the count. The plan, `open --module` and `/job/open` give
the module no job work while it holds an open flaw handed back in the current round; when the next round opens it
is offered again (a flaw handed back twice is ARCH's design question and stays out, as now). The cell goes with
the flaw's row. A module's other work does not override it ("finished for the round"). What `ask` / the views
print of such a module says why it waits. Tests on workerd and through the tool: hand back, not offered in the
same round, offered after `round open`.

## 2. The last run of a pull request that is not a job's (his page's 10; audit N20 and round-4 jobs new 5)
"No, we don't rerun tests that might have already passed." The store keeps, for a pull request that is not a
job's, its last run: the pull request, the commit, pass, fail or none. Nothing else. Written by the same command
that writes the verdict (`test`, and `ready` where it writes "none"); read by `test` (a run at the same commit is
a repeat: nothing runs, the verdict is not rewritten, the command says what the store holds) and by `ready` (it
never writes "none" over a fail at the same head, and marks ready only on a pass or none at the head, as for a
job); deleted in the step that records that pull request's merge, and by `close`, which finds it closed (design
section 3: "A pull request closed outside the tool is recorded by `close`"). Keep it as plain rows with a reader
and a deleter; no history. A job's runs stay on its job row, unchanged. Tests: a second `test` at the same commit
after a pass and after a fail runs nothing; `ready` after a fail refuses; the row is gone after the merge and
after a close.

## 3. `merge` does not wait ten minutes on a check that failed (his page's 17; audit N12)
Where GitHub answers that the required check is expected or in progress, `merge` waits and asks GitHub to merge
again every 30 seconds; at the first answer that the check is failing it stops at once with the words it has for
that; where GitHub merges, it goes on; ten minutes stays as the outer limit (his decision of 11 December,
process/decisions/job-commands.md: "up to ten minutes, saying so"). No check run is read. The asks go through the
pacer as the first one does. Tests with the fake GitHub: in progress then failing stops at the next ask; in
progress then passing merges; never ending stops at ten minutes (use the test clock the existing wait tests use).

## 4. The required run reads the pull request's present state (his page's 25; round-4 jobs new 6)
`shims/module-tests.yml` passes "draft" to `run verdict` from the event that started the run. Make the run ask
GitHub for the pull request as it is NOW (its draft flag and its head) with the workflow's read-only token, and
judge that: a draft passes at once; otherwise the verdict comment must be pass or none for the present head. The
workflow's `permissions` gain only `pull-requests: read` if reading the pull request needs it (the comments are
read already: use the same means); no write permission, no new trigger, the job's name `module-tests` unchanged.
`run verdict` takes what the workflow read. The whole run's GitHub (tool/test/whole-run-world.mjs) judges the
same way, so that a late "converted to draft" event cannot pass a ready pull request. Tests: the order of the two
events no longer changes the result. Do not touch `.github/workflows/` of this repository.

## Report
As common.md says, for these four; the suites' counts; every text sentence made untrue or needed (the design's
tables of what the store keeps among them: design part and build/05 section 9); the final commit of `fix6-g` and
your worktree's path. At most 50 lines.
