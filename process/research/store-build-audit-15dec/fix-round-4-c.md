# FIXER C (round 4, second pass): the owner's answers carried into the code

Read `/tmp/claude-0/s/851480247573/scratchpad/fix4/common.md` first and follow it, with these changes to it:
- Your branch name: `fix4-c`. Start from the branch as it now stands, which holds the first pass's fixes:
  `git checkout -B fix4-c work/store-build-15dec` (a local branch; head 51ccb16 or later). Do not fetch.
- You are the only writer now: your files are ALL of `tool/` and `service/` (and `shims/` if needed).
- The list in common.md of points "WITH THE OWNER and not answered" is out of date: he has answered all of them
  (below). Points whose answer is "keep" or "accept" need no code change: the "to be safe" telling SAME_ASK_MAX
  stays; the `held-merge` hold stays; the panel's anomaly tile stays gone.
- No other fixer runs beside you. Run each suite alone.

His answers are recorded, in his words, in `process/research/store-build-15dec.md`, section "His answers to the nine
points". Read it. Carry out exactly these four, nothing more:

## 1. The new store is deployed under the existing name `p4-state` (his answer to point 1)
"yes, deploy the new store under p4-state": no second service. The deploy happens later, inside civicsmith's move,
by PROCESS; a still later deploy drops the old store's data. You deploy nothing.
- `service/wrangler.toml`: `name = "p4-state"`. The migrations list must continue the deployed history: read
  `git show origin/main:service/wrangler.toml` (Worker `p4-state`, binding `P4STATE_PRODUCT`, class
  `P4StateProduct`, one migration `tag = "v1"`, `new_sqlite_classes = ["P4StateProduct"]`). Keep that `v1` entry
  exactly, and add `tag = "v2"`, `new_sqlite_classes = ["P4Store"]`. The binding `P4STORE` to `P4Store` stays.
  No binding to the old class.
- Cloudflare's documentation does not say whether a deploy may stop exporting a class that still has stored
  objects and no `deleted_classes` migration; the `exports` flow's documentation says such a deploy fails. So the
  Worker's code keeps exporting a class named `P4StateProduct`: a stub that extends `DurableObject`, holds no
  routes, reads and writes nothing, with a comment saying exactly why it is there (the old store's objects keep
  their data until the deploy that deletes the class, after civicsmith's move, on the owner's instruction) and
  that it and its `v1` entry go in that later change (a `deleted_classes` migration). Nothing routes to it.
- `tool/lib/build/fill.mjs`: what it says and prints of step 4 becomes true: the tool does not delete the old
  store; its data is dropped by PROCESS's later deploy of `p4-state`, on the owner's instruction, after the move
  is confirmed. `service/README.md` and `service/STORE-API.md`, `service/package.json`: bring the names and words
  to this. Tests that name `p4-store` follow.
- Do not write a `deleted_classes` migration now.

## 2. What the stop holds (his answer to point 7)
"The stop holds everything of the build: handing out, opening a job, a check session, every job's merge, a tranche's
opening, its end and a drop. A pull request that is not part of the build still lands: a version move, a record of
your words." So:
- `merge` refuses under the stop a job's pull request and the tranche's own pull request into main (its end); it
  does NOT refuse a pull request that is neither (a version move, a record pull request, any other change that is
  not a job's). The store's merge check and the tool's refusal agree. Recording unrecorded merges goes on as now.
- `drop` refuses under the stop, before it pushes or opens anything.
- `open --title` (a pull request that is not a job's) stays open to use under the stop. `open --module`,
  `check-text`, `check-next`, `round open --tranche` stay refused, as now. Leave `round open` (the next round) and
  `plan advance` as they are: they hand out, open and merge nothing.
- Tests on the real path for each of the above, both ways (refused; lands).

## 3. A job's own failed run does not mark notice rows "check failed" (his answer to point 8)
"The design as written: no added refusal." Requirement 25 and the design's "Told" tie "a notice whose check failed"
to the check session. Remove from the store's `/run` the writing of "check failed" on the rows a job's failed run
covered, and everything that exists only for it (the refusal of a `none` run or of "nothing to change" that follows
from a job's own mark; tests that assert it: change them to assert the rule). Keep, unchanged: a check session's
fail writes the mark; a whole-module notice and a notice whose check session failed cannot be answered "nothing
to change" or by a `none` run; `ready` writes no "none" over a fail at the same head, and a fail is never run over
at the same head. Show by a test that the path of finding N15 (round-3-open.txt) no longer leaves a row no command
can clear.

## 4. The store ends the `module-first` note itself (his answer to point 9)
"The store ends the note itself, in the same step that records the merge. One step, no second writer." Design
section 2, records row: deleted "a standing note when what ends it happens". In the store's merge step
(`service/src/store/merge.mjs`), in the same transaction, where the merged pull request is the job of a module a
`module-first` standing note names, that note is taken out of the standing-notes record. Remove
`endModuleFirst` (tool/lib/build/records.mjs), its two call sites in tool/lib/build/merge.mjs, its retry, and the
tests of the race it handled; `merge` writes no record. A merge recorded late (by a later command, or one made
outside the tool) ends the note the same way, because the step does it. The record's version cell (`seq`) is with
the owner as a stated departure and stays; if the step's write must raise it so that a coordinator's write from an
older copy is still refused, do that and say so. Test on workerd: the note is gone after the step; a lost second
request cannot leave it (there is none); the plan no longer puts the module first.

## Report
As common.md says, for these four; the suites' counts; every text sentence in `design/`, `build/`,
`starting_texts/`, `process/decisions/` and the `--help` lines that your changes make untrue or newly needed
(file and what must be said); and anything you had to leave, with the question. State the final commit of `fix4-c`
and your worktree's path.
