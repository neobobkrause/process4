# The store and the notice: the second iteration of the design (14 Dec 2026)

PROCESS #92's record. **A design only. No code is changed by it, nothing here is approved, and nothing is ready to
merge.** It carries out the owner's direction of 14 December ("The audit conclusions need to be folded into a new
iteration of the design. The updated design must credibly address the audit's findings together with all other
requirements before the implementation of the system is updated."). The page he reads is his design page
(claude.ai artifact 8e91c402-b064-49c1-be3b-35469cdbbf68); this file holds the same design with the code references.

Read with: his reference document (`process/build-management-design.md`, draft pull request 849, called "the document"
below; requirement numbers are its), and `README.md` beside this file (his words, the second audit).

Four workers (Opus 5.5, medium) read the code for this, read-only, on main e980dfd and on the cleanup branch
`work/to-the-rule-14dec` at 1d58e73. File and line references below are to the cleanup branch unless marked main.

## 1. Where the design reads the document, or departs from it

These are the points where the document does not settle the design by itself. Each is a choice of PROCESS's that the
owner has not seen before; they lead the page.

1. **The tests of a told module run in a session's own install, never on ARCH's machine.** Requirement 25 says the
   tool runs them. Three builds ran them on ARCH's machine (inside the merge; a second command; a detached runner) and
   each failed (section 5, case 3). Here the tool still picks and runs the tests, through `p4 test`, but always inside
   a session: the open job's own, or one "check session" handed the told modules that have no open job.
2. **A ready job that is told is tested in its own session, on ARCH's message.** The document says it is "first tested
   by the tool on its code merged with the newest code, and told only if that fails". The tool does that test in the
   ready job's session. A pass leaves it ready and untouched.
3. **Changed parts are found inside the store's merge step, not kept from the push.** The document's notice is "worked
   out at the push, written in the merge". Here the push writes the branch's interface records, which is the costly
   part; the difference is a comparison of rows inside the one merge step. Preflight shows the same difference when
   asked. Nothing worked out at the push can go stale, because nothing but the records is kept from it.
4. **civicsmith moves by a fresh fill, not by converting its store in place.** The document's requirement 37 gives the
   means ("At bring-up the data store is filled before anyone reads it"). The old store is deleted whole.
5. **Requirement 10 is read as a rule about when work is handed out.** Work is handed out when a round opens, after
   each merge, and when a check session ends; a job that finishes, blocks or closes hands out nothing. Where nothing
   is running at all, the next hand-out is ARCH's.
6. **Three small stored things the document does not name:** the count of merges (one number), the newest job's
   pull request number (one number), and on each module's row whether a pass stands for its current code. Section 2
   justifies each.
7. **Process4's own repository has no store.** Its three records stay on its GitHub issue, and the code for that stays.
   The rest of the code that serves only a product without a store goes.

## 2. The store: every table, its reader and what deletes it

A row is replaced in place. Nothing is kept twice, no list grows, no table keeps a past version.

| Table | One row is | Read by (requirement) | Deleted |
|---|---|---|---|
| modules | a module in the list: its place in the order, converted or not, how many in-scope requirements are unmet, whether a pass stands for its current code | the build plan (2), the order check (1), the freeze (3) | in the merge step of the merge that takes it off the list |
| uses | "module A uses part P of item X of provider B at this file and line", for A's current code or for one job's branch | who is told (23), which tests are related (25), the order check (1), the notice shown to a told job | replaced at a push (only rows that differ); the replaced current rows at the merge; branch rows at merge or close; all of A's when A leaves the list |
| interface | one part of one item a module offers, as a digest, for its current code or one job's branch | the changed parts at the merge (24), preflight | as uses |
| jobs | an open job: module, pull request, session, kind, the work handed to it, head commit of its last push, ready or not, block and its cause, meanings it declared, the count of merges at its last notice | the build plan (2), slots (8), merge order (18, 20), the merge's refusals (19), progress shown (44) | in the merge step of its merge; at its close |
| runs | one test run of an open job, or a check session's failed run of a module: commit, pass or fail, the count of merges it had taken in | the merge's refusals (19), the third failed run (7), the pass or fail written to GitHub (14) | with the job at merge or close; a check session's failed run when the module's notices are deleted |
| notices | "module A has not dealt with the change to part P of item X of provider B", with the merge's count and one line saying what changed | the merge's refusals (19), the build plan (2), related tests (25), the told job | by a recorded pass that took that merge in; by the job's record that nothing need change; when A leaves the list |
| merges | a merge of this round: pull request, module, commit, its count, kind | the freeze (3), the round's account (46), "what happened" (45) | when the round ends |
| flaws | an open walk flaw: module, the text, times handed back | the build plan (2), the design question (7) | when the fix merges |
| conversion reports | what a conversion changed, for ARCH | ARCH, through the tool | when the round ends |
| round, purposes | the tranche, the round's number and scope; the ordered purposes and which is current | the build plan (2, 4), the round's end (3) | replaced; purposes when a new list is set |
| settings | the stop and a scheduled stop; the slot number; the count of merges; the newest job's pull request number | 26, 27, 8, 19, 33 | replaced; never more than one row each |
| records | a shared-state record (roles, lanes, wakes, standing notes, a handover) | ROOT's way back (41), the roles (43) | a lane's handover when the lane ends; the rest replaced |
| sessions | a live session: role, who started it, its module | slots for walks (8), the roles shown (43) | when the session is archived |
| write leases | one GitHub write in the last hour | the allowance (38) | when older than the hour |

**The three things the document does not name, and why each is there.**

- *The count of merges.* Requirement 33 orders facts "by counts, not times". Every "after" the process needs is "after
  that merge": a pass recorded after a notice (19), a provider's merge after a block. One number, raised by each merge,
  answers all of them. It replaces every comparison of clock times found in the code (reducer.mjs:294, 300, 351-355,
  369, 750-761; views.mjs:291-312, 375; round.mjs blockOf) and the per-message `seq`.
- *The newest job's pull request number.* Requirement 33: a message received twice is recognised "from the row it
  would change". A job's row is deleted at its merge, so a repeated message about it would find no row. GitHub numbers
  pull requests upward, so a message about a job with no row and a number not above the newest is known to be about
  an ended job, and changes nothing. One number, replaced in place.
- *"A pass stands" on the module's row.* Requirement 2's settled test needs "a passing test run is recorded at the
  module's current code" after the job that ran it is gone. It is a fact of an act (the run), one cell, set by the
  merge step: true when the merging job's pass covers the merged code, false when a merge changes the module's code
  with no such pass.

**Calculated when read, never stored** (requirement 2 and the document's table): a module's state, the slots in use,
the frozen frontier (the highest place in the order among this round's merge rows), what is owed (a session to
archive, a job to message), the plan, who would be told, the dashboard. Today's stored `build_state`,
`slot_holders`, `frontier`, `archive_owed`, `module.uses`, `round.modules`, `reentry_pending`, `notice_open`,
`own_fail_count`, `signal_at`, `held_at` and the machine that moves them (transition.mjs, about 350 lines; about 600
with its readers) go.

## 3. The path of one change

**Push.** The tool works out, from the branch's code, the uses rows and the interface rows of each module whose files
the branch changes, and rewrites only the rows that differ, under the job's branch. It writes the head commit on the
job's row. Nothing else is kept from the push.

**Test.** The job takes in the newest shared code and runs its tests once in its own session (12, 13). The run is one
row; a pass deletes the job's module's notice rows whose merge the run had taken in. The tool writes pass or fail on
the commit in GitHub, which is all GitHub's required check reads (14).

**Merge.** Everything that can refuse is read from the store before GitHub is asked: a notice row for the module
(19), an open job on a module it directly uses (18), the stop (26), and the head on the job's row differing from the
pull request's head ("push through the tool, then merge"). GitHub is then asked to merge that exact head. Then one
step in the store:

1. the changed parts: the module's branch interface rows against its current ones, where the digest differs or the
   part is gone; additions, a conversion's merge and a drop give none (22, 24); a meaning the job declared or ARCH
   named counts as a change of that item;
2. the told modules: the uses rows that name a changed part, in other modules' current rows and in open jobs' branch
   rows; a place that reads the module's files by path, or starts its program, is told of any change to its files;
3. one notice row for each (a row already there for the same part is replaced, so nothing is told twice);
4. the branch's uses and interface rows become the current ones and the replaced rows are deleted;
5. the module rows the merge touches are brought up to date (unmet requirements, the order, a pass stands);
6. the merge row is written, the count raised, the job's row and its runs deleted.

The command prints which open jobs were told, for ARCH to message. It starts nothing and waits for nothing.

**Told.** An open job, working or ready, is messaged by ARCH and runs `p4 test` in its own session: the tool takes in
the newest code and runs the related tests, found from the job's module's uses rows. A pass deletes the rows; a ready
job stays ready. A fail gives the job the change to make. A job with nothing to change records that, and the rows are
deleted with no test.

A told module with no open job has notice rows, so it is not settled, so it is in the build plan (2). The next
hand-out gives all such modules, in order, to one check session: a session on the newest shared code with its own
install and no branch. It runs each module's related tests once through the tool. A pass deletes that module's rows
and writes nothing in GitHub. A fail is a run row; the module then has ordinary work and is handed out as a told job.
The check session takes one slot and ends when it has tried each module once.

**Round end.** Refused while a job is open. The merge rows and conversion reports are deleted, after the round's
account is given.

## 4. The audit's findings, each answered

| Finding (README beside this file) | Answer in this design |
|---|---|
| 0a no `notices` key after conversion; conversion never ends | No conversion exists. A fresh store is filled (section 7). |
| 0b stale-change check after GitHub merged; "push again" loses the notice | Nothing is kept from the push but the records and the head. The one check (head on the job's row against the pull request's head) is made before GitHub is asked, and GitHub is asked to merge that head only. |
| 0c a merge that is not a job's writes old-form notices nothing reads; a drop tells | Every merge goes through the same store step. A merge with no job (ARCH's own, an urgent fix) is pushed through the tool like any branch, so it has branch rows. A drop gives no changed parts. |
| 0d conversion deletes `notices_owed` | No conversion. The fill is made at a quiet point where none is owed (section 7). |
| 0e the notice is joined at the merge over several requests | One store step (section 3). The tool sends one request. |
| `words`, `scope` lists | Gone. His words live in the decision record in GitHub; a widened scope is the round row's scope, replaced in place. |
| `j.tests` every run | Run rows, deleted with the job; no list on the job. |
| `block_ats`, `blocked_past`, `block_count` | Gone. A block is one cell on the job's row; "after" is by the count of merges. |
| `own_fail_count` | Counted from run rows when read. |
| `notice_seq`, `seq`, `ord`, `plan.advance`, `last_drop` | The count of merges replaces them. A repeated "advance the purpose" names the purpose it leaves, and is recognised from the current purpose. A repeated drop finds no tranche to drop. |
| `done_pr` | Replaced by one number for the product (section 2). |
| stored `build_state`, `slot_holders`, `frontier`, `module.uses`, `round.modules` | Calculated when read (section 2). |
| unread `s.v`, `merge_bound`, `close_bound`, `head_at`, `round.resolved`, `marks`, `typeErrors`, `value`, `uses_*`, `package` rows | Not in the tables of section 2; each goes. |
| `records` never deleted; lane handovers unbounded | A lane's handover is deleted when the lane ends. |
| sessions never archived | A session's row is deleted at its archive; what is owed an archive is calculated when read. |
| modules that leave the list | Every merge's store step brings the module rows up to the list. |
| branch rows of a pull request closed on GitHub without `p4 close` | The job's row stays open, so the module is not settled and the plan shows it; `p4 close` deletes both. Nothing sweeps. |
| `write_reserve` | One cell in settings. |
| lines that name no module still stored | Not recorded (23). |
| the detached `notify --sweep` runner, its lock, "untried" | Gone (section 3, told). |
| the refusal after GitHub merged | All refusals come before (section 3, merge). |
| 409/503 refusals during conversion; old-tool answers | No conversion. |
| a deploy changes stored data | The store's code reads and writes the tables as they are; there is no core rewritten on first message. |
| two conversions | None. |
| conversion risks on 9.2 GB | The old store is deleted whole, by one call. |
| GitHub holds test records, job records, job blocks, conversion reports, walk flaws | Section 6. |
| `next-job` rebuilds from GitHub; `walk.mjs` keeps the round on GitHub | The plan is calculated from the store alone; the tool reads GitHub only for the picked module's requirement text. The walk's round is the store's round row. |
| module state stored | Calculated when read. |
| ordering by times | The count of merges. |
| a slot refilled at close, block and ready | Section 1, point 5. |
| the merge waits on transitive providers | Direct providers only (18), from the uses rows. |
| modules told conservatively | Those branches go (notice.mjs:740-756, 161, 477). A missed use is fixed in the uses rows (23). |
| required check judges a GitHub test record | It reads pass or fail on the commit. |
| code for a product without a store | Goes, but for Process4's own three records (section 1, point 7). About 450 lines were found by name; the audit's 1,100 was not re-counted. |
| leftovers (`fold()`, `usestable.mjs`, stale words, log tests, `live-migration.mjs`, `service/test/pages/`) | Go with the conversion. The 150 recorded changes stay as the notice's module tests; nothing new is added. |

## 5. The three cases the rounds recreated, resolved together

1. **A notice lost around the merge.** The cause each time was a decision made on one side of GitHub's merge from
   something kept on the other. Here nothing is decided after GitHub merges: every refusal is before, and what the
   store does after is one step that needs only the rows it already holds. If the store cannot be reached after GitHub
   merged, the command fails and says so, and ARCH runs it again; the job's row is still open, so the step runs
   whole. Nothing is built for that case (his words: no handling of a store failure mid-act).
2. **A finished job reopened by a repeated message; then late facts ignored unchecked.** A job's row lives from its
   opening to its merge or close and all its effects are applied in that one step. After it, any message about that
   pull request finds no row and a number not above the newest, and changes nothing. No list of finished pull requests
   and no per-module number. A round cannot end with a job open, so no row is deleted while a first message about it
   can still come.
3. **The tool's tests of told modules.** Each build ran them on ARCH's machine, outside any session's install, and each
   left notices that nothing was set to deal with: on neither tree does an unanswered notice make its module work
   until a try has failed (round.mjs:140-154, 179; reducer.mjs:151-158). Here the notice row itself makes the module
   unsettled (2), so requirement 11 covers it with no mark, queue, lock or runner, and tests run only inside a
   session's own install (section 3, told).

## 6. Where GitHub and the store hold the same thing

His rule of 14 December: allowed for an operational reason, with one source of truth, the copy kept consistent, and
cleared when the phase that used it ends.

| Held in both | Source of truth | Why the copy | Kept consistent by | Cleared |
|---|---|---|---|---|
| Pass or fail of a commit | the store's run row | GitHub's required check runs on GitHub's machines | written by the same command that records the run, on that commit; a new commit has none | belongs to the commit; never read back by the tool |
| The module list (order, files, tests) | GitHub's file | the plan is asked for often and must not read GitHub each time | the merge step of any merge that changes the file | with the module's row |
| Unmet in-scope requirements, as a number per module | GitHub's requirements files | as above | the merge step of any merge that changes the file; a change of scope | with the module's row |
| The head commit of a job's last push | GitHub's branch | ties the branch's rows to the commit being merged | written at each push; compared before the merge | with the job's row |
| Ready | the store's job row | GitHub shows a draft or ready pull request to the owner | set by the same command | with the pull request |
| Converted | the store's module row | none after the fill | not copied: GitHub is read once, at the fill | n/a |

Moved to their one home, the store, and no longer written to GitHub: the test record's detail, the job's work and
block, the job's own record, declared meanings, the count of failed runs, the notice count, the job's kind, conversion
reports, walk findings, the walk's round record. The tool no longer reads check runs back
(commands.mjs:834-843, 1071-1090; testrun.mjs:104-131). A store product's GitHub state issue is closed at the fill.

Sizes, from the workers' reading (rough): test record about 300 lines and each product's `module-tests.yml`; job
block, record and meaning about 300 lines over 40 places; conversion report 60; walks 120; `next-job` from the store
300; calculated state 600; counts for times 80.

## 7. Moving civicsmith: a fresh fill

No command converts a store. At a quiet point (no job open, the stop standing), with one new command run by ROOT at
its start, as the bring-up step already assigns:

1. Under the present tool: every notice owed is worked out and none is left untried (or the modules still told are
   listed); the records are written out (main's `state export --to-issue`); hand-written copies held only in the old
   store are written to copies files (`uses migrate --write-copies`).
2. civicsmith moves to the new version, and its settings name a new, empty store.
3. The fill, before anything reads the store: module rows from the module list and requirement files; converted from
   GitHub's merged conversions, read once; every module's uses rows copied from the old store (his point of 14
   December; lines that name no module left behind) and its interface rows read from the code at the tip; a pass stands, from GitHub's last test records,
   read once; the records; the round, purposes, slots and stop, entered again by ARCH and, for the stop, as it stood;
   one "check the whole module" notice for each module still told.
4. The old store is deleted whole by the fill's last step, once the fill has read its own rows back.

Lost, by design: the past history of jobs and sessions, the old log, the list of his words in the store (they are in
the decision record).

Gone with this: `state convert`, `state import`, `state export`, `uses migrate`, `uses verify`, `state empty-log`,
`notice migrate`, `usestable.mjs`, the refusals during a conversion.

## 8. The rules, walked

- *Every element justified by the design and a reader.* Section 2 names both for each table; the three unnamed things
  are argued there.
- *Everything stored is deleted once unreferenced; no log, history or backup; nothing against the store's loss.*
  Section 2's last column. Nothing is kept for a failure.
- *No tests but module tests run once.* None added. A told module's tests are its own related tests, run once, where
  the document already has them. The 150 recorded changes are existing module tests of the tool.
- *No measurement nobody can act on.* None added. The simulator, export, compare and `service/test/pages/` stay
  removed.
- *No handling of an unmeasured failure.* Section 5, case 1.
- *A fix that adds something is not a fix.* Added by this design: one kind of session (the check session), one command
  (the fill), three cells. Each is in section 1, for his eye.
- *Weighed at the product's real size.* civicsmith: 203 modules; a merge tells a median of 7 modules, 21 at the ninth
  decile, 40 at most, by the nearest measure on record (notice-redesign-13dec/02-measurements.md:151-156); a related
  test run takes 40 to 54 seconds.

## 9. Not known

- What a session's start costs in minutes and tokens. It decides whether one check session for a merge's told modules
  is cheap (one start, then about 5 minutes of tests at the median) and rules out a session per told module. A check
  session reads one short starting text and nothing of the design, and fixes nothing.
- How long the fill's reading of all 203 modules takes. No timing is on record.
- How many modules a merge tells on civicsmith under the narrow rule itself; the figure above is the nearest measure.
- Whether the store's delete-everything call removes a 9 GB SQLite store in one call.
- Whether every hand-written copy in civicsmith is already in a copies file, and how many notices it still owes.
- Whether a use reached through a re-export can be recorded against each module on the path at the push, so that one
  lookup finds it; today it is followed hop by hop at the merge (usesstore.mjs `selectUses`).
- The first audit's exact finding that the tool "can't properly run a notified module's tests reliably" is not in the
  repository; section 5, case 3 answers what the code and the notes show.
