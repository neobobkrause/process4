# PROCESS's rulings on audit round 2 (64 open: 32 earlier, 32 new; `open.txt` beside this file)

Same form as round 1's rulings (`../audit1/rulings.md`, still in force where not changed here). The full findings
with their evidence are in this folder's `store.json`, `merge.json`, `jobs.json`, `removal.json`, `texts.json`
("earlier" by number with "why"; "new" in full). FIXER A and FIXER B own the same files as in round 1 (see
`../audit1/rulings.md`), except: `service/src/store/merge.mjs` and `reads.mjs` lines that call the lookup or `told`
may be edited by B at those call sites only.

## The required check (earlier 34, still blocking; new: "the refusal added for rows a failed run covered")

- 34 — FIX (A, store and tool), by the design's own mechanism, not by an added refusal. Requirement 25: "a told job
  with nothing to change records that and runs no test, save for a notice of the whole module or one whose check
  failed." A job's own failed run IS a check of its notice rows that failed: the store's `/run` with a fail marks the
  rows that run covered "check failed" (the same mark a check session's fail writes). The mark stays with the
  module's row across a close and reopen, and a row told again keeps it (design section 3: "replacing a row for the
  same part and keeping its 'check failed'"); a pass that covers the row deletes it. REMOVE round 1's separate
  refusal by counts ("rows the job's failed run covered"). `ready` still writes no "none" over a fail at the same
  head. Test the two paths round 2 found: close and reopen; the same part told again at a higher count.
- 35 — FIX (A). process/decisions/job-tests.md on main frees only the tranche's own pull request into main: "no
  tests needed" for a pull request into main ONLY where its head is the tranche's branch (read the decision on main
  and carry exactly its cases); any other pull request into main that changes running code needs a run.
- 46's follow-on (new, store): a "none" run deletes no whole-module row and no check-failed row: the store refuses
  those in a `none` run as `/nothing` does — FIX (A).
- 48 — STANDS. A draft pull request cannot merge and its required run passes at once, on main today
  (build text 1 section 5); the store's "ready" is the source and GitHub's draft its mirror (design section 5).
- 47 — OWNER's information (carried from main; needs a deliberate attack).

## The stop (earlier 41; new question)

- 41 — OWNER. Main's tool holds a JOB's opening and merge under the stop and lets an administrative merge land (a
  record of his words, the stop itself among them; a version move's config; design part 4 section 10 and part 6
  section 7 on main; process/decisions/update-keeps-stop.md). The design of 14 December says the stop refuses "for
  any pull request" and "the stop holds every merge and opening". They cannot both hold. No change until he answers.

## The store

- 2 — FIX (A): the two remaining caps (a module name over 100 characters; a slot number over 1000) go; STORE-API
  says what the code does.
- 11 — for the OWNER as a small stated departure (the store cannot tell an older merge from an unknown one once
  the merge rows are deleted; the tool starts again from the commit the store names, so it is applied once).
- new "a merge waits on a BLOCKED job of a module it uses" — FIX (A): "A blocked job holds no one"
  (process/decisions/round.md point 2; design/02 line 116).
- new "the combined cap rounds down" — FIX (A): the ceiling of 1.5 times the number (round.md point 1).
- new "an ended module-first note comes back after a tranche end or a drop" — FIX (A): the note is ended at the
  merge that ends it, by the `merge` command writing the standing notes in the same command (as the build text's
  "what ends each kind of standing note" has the tool remove a note whose ending has come true); no merge count is
  stamped into the note; the plan reads only notes in force.
- 75 and new "the third-failed-run block can be ended by the job" — FIX (A): the third failed run's block is its
  own state on the job's row (the design question), distinct from a block on a provider: `push --unblocked`,
  `push --blocked` and a provider's merge neither end nor overwrite it; a third fail while the job is blocked on a
  provider still records it; only `question settle` ends it. What `test` and `failed-runs` print must be true.
- new "a flaw number can be reused" — FIX (A) without a counter kept for the store's life: show by a test that no
  row can still name a deleted flaw's number when a new flaw takes it, or name a flaw by what identifies it
  (design section 4: a flaw's repeat is known by "module and words").
- new "the records table keeps a version and refuses a write from an older copy" — for the OWNER as a small stated
  departure (carried from main: how two sessions writing one record are kept from losing a write).
- new (jobs) "`pool` no longer shows by whom" — FIX (A): process/decisions/write-budget.md on main holds "used, by
  whom, what remains": a write lease keeps its role again and `pool` prints it (round 1's ruling 7 was wrong to
  remove it; no AUTOINCREMENT still).
- 53 — FIX (A): `open --module` (the store's `/job/open`) refuses a module frozen until the round ends and one with
  no work the current purpose and scope allow (requirements 2, 3, 9), unless the owner's `module-first` note names
  it.
- new (jobs) "a told module with no uses rows runs no test and its rows are deleted as a pass" — FIX (A):
  process/decisions/job-tests.md point 3 on main: where no list can be made the whole module's tests run.
- new (jobs, texts) "the panel's progress counts all modules for a first-n purpose" — FIX (A):
  process/decisions/panel-plan.md, "the first n".
- 43 — OWNER (the anomaly tile). 44 — OWNER to confirm (walks stay as they are, as his 14 December page said).
- 4, 5, 55, 54, 77, 74 — OWNER (the service's name; deleting the old store). 89 — OWNER, small (the platform's
  per-request logs are kept, as on main).

## Who is told, merging, the fill (FIXER B)

- 20, 56 — OWNER (his hold on a named merge). 19 — OWNER. 21 — OWNER.
- 23 — FIX (B): preflight does not show a pure addition (a part or item the current rows do not hold) as a change
  that would tell; what remains a warning — a widening or the same thing written differently, which rows cannot
  tell apart — is what the design allows ("a warning, which may name a change that is only a different way of
  writing the same thing"); the proof's list of expected over-reports shrinks to those.
- 29 — FIX (B): the decision of 11 December on main says merge "waits for it to end (up to ten minutes, saying so)
  and asks once more". Wait by reading the PULL REQUEST's own state from GitHub (it is read already: its head,
  whether merged; its mergeable state) every 30 seconds, and ask GitHub to merge once more when the run is no
  longer in progress, or fail after ten minutes. No check run is read.
- new "a place outside the standard and an order fault are told of a change that only asks less" — FIX (B):
  design/02 section 7 point 3: "unless it only asks less of what it took (… a member dropped)".
- new "a reader of a copy is told of any change to the original" — FIX (B): only where the part of the copy it uses
  changed (requirement 23).
- new "a constant with no stated type tells when only its value changes" — for the OWNER as a small stated
  departure (main did the same).
- new "`merge --meaning`" — FIX (B): it fails, before merging, where the item it names is not an item of a module
  the merge changes, and where the pull request's merge is already recorded; nothing is lost silently.
- new "the merge's reading still looks for uses files in the product" — FIX (B): removed (requirement 36).
- new "a declared meaning is cut to its first line" — FIX (B): not cut.

## Removal, Process4's own repository, the tests

- new "the tests of Process4's own-repository commands were deleted" — FIX (A): restore them against
  `tool/lib/own/pulls.mjs`, `own/records.mjs`, `branch.mjs` (port from `git show
  origin/main:tool/test/commands.test.mjs` every test of behaviour the process repository keeps: push bringing in
  the tool's commits, `ready`'s draft-and-back, `results` skipping a cancelled run, `merge`'s wait and its retry on
  "base branch was modified", the handover cap, the second live lane session refused, …).
- new "the notice-proof suite is not asked for by every change to code it runs" — FIX (A): `selftest.mjs`.
- new "own/pulls.mjs refuses a job's flags in Process4's own repository" — FIX (A): no special refusal.
- 64, 69 and new "panel.mjs speaks of the charter" — FIX (A, B): the stale names, comments and unused imports.
- 70 — STANDS for requirement 17 (the texts hold who merges; the tool checks no role, on main either); TEXTS: the
  register says requirements 30, 39 and 40 cannot be tested here.
- new "main's workflow comment will be untrue" — for the OWNER as a small stated departure (the workflow file is
  not changed by this pull request).

## Texts (after the code)

76 (build/05c section 7, false against the code); 86 (find where the design says how any session's checkout gets
the product installed — design part 7 — and point the check session's text or its home to it; if nothing says it
for any session, say so in the report: it then stands as it does for a job); the new ones of `texts.json`: the
decision entries not brought to the build (standard-reading, no-notice-rounds, conservative-fold, tranche-opens'
3 December paragraph, cleanup choice 6, pacer's "GitHub backend", conversion-purpose's "charter"); build/05
section 9 on branch rows (held whole); the register's R5.1 and R10.1 citing his dated words again; the sentence in
store-build-15dec.md (its first bullet is PROCESS's answer to his question, not his words); job-commands.md's
"Why" paragraph restored to what his 11 December decision approved, and its rule to "asks once more";
build-plan-redesign.md's "read-only comparison PROCESS runs on demand" (list for the OWNER: the design removes what
it compared). And every text the code fixes above change.
