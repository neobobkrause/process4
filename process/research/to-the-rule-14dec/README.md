# The notification build against the owner's rules: what was built, what the audits found (14 Dec 2026)

PROCESS #91's record. **Nothing here is ready to merge.** Read this before touching the branches.

## What happened

PROCESS #91 had workers build the owner's notification design in four pieces. Piece 1 (the store keeps no log) was
merged and deployed (pull request 846, main 65aecc0). Pieces 2 to 4 are draft pull requests 845, 847, 848; the texts 844;
his reference document 849 (`process/build-management-design.md`). PROCESS told him all four were ready. He asked for
confirmation that every requirement was met and nothing forbidden added. An audit said no. PROCESS had itself ordered
several of the forbidden additions (as fixes to defects a second reader found) and had reported others as progress.
A cleanup followed on branch `work/to-the-rule-14dec` (from the piece 4 branch; pushed at 1d58e73). A second audit of
that branch, below, found it still does not meet his rules and would break civicsmith's store.

## The owner's words of 14 December, typed in PROCESS #91's session, unmarked, exactly

On nine points PROCESS had named: "1. are you certain that notices held on the job's row will support a notification
process that happens in seconds instead of minutes, and that the jobs/notices information is being properly cleaned up
and purged as required when no longer referenced? 2. I don't believe that it's necessary to handle a contingency
condition when a store fails in the middle of a merge. But are the constructs you've built to handle this case cleaned
up once the merge completes? 3. It sounds like these small facts kept so a repeated message is recognized without a log
aren't being properly cleaned up. Again, anything that is in the database must be cleaned up once it's not longer
referenced. Justify the need for the life cycle of this list of finished pull. 4. A foundational principle of the
process is that no tests are added except module tests running once. But it sounds like you've added a separate,
unnecessary test pass. Justify it's existence or get rid of it. The audit also indicates that the tool can't properly
run a notified module's tests reliably. Does this portion of the notification system need to be redesigned to be
load-bearing? 5. Explain the need for and life cycle of the 3 tables, justify the value of the second and third that are
worked out from the first, and explain whether and how these tables are properly cleaned up. The audit results indicate
that these second and third tables aren't even used. 6. Explain that you're referring to as the old set code. You say
that it will stay until civicsmith's tool converts. How large is this data, and confirm that the step for deleting this
data is already in the cicivsmith tool conversion process. 7. Add a step in the tool conversion process that
automatically deletes the aged-out data and exports. 8. Justify the "recent history" in the store: it's justified use by
the tool by elements of the process, it's management that keeps it minimally sized. If it can't be justified, then get
ride of it. 9. The need for Every module's tests before a general release is at my discression. It should not be in the
process. The audit also found Several counters, fields and one route that nothing reads. These need to be justified and
cut if a proper justification/use can't be found. It's already be established that the tool's test simulator produces
data at significant cost that has no real value. It must be cut if unjustified."

"With regard to Facts that exist only in the store: you need to understand that the chances that the store is lost are
no greater than the chance that a repo will get lost. Stop investing in contingencies for the store being lost."

His words on the approval gate are in `process/lanes/gate/README.md`; that discussion is in the gate lane.

## The second audit (branch work/to-the-rule-14dec at 1d58e73), worst first

**Would break a live store (reproduced or read in the code):**
- 0a. An object written by main has no `notices` key in its state (`service/src/staterows.mjs:82` restores only the old
  keys; nothing adds it). `oldNotices` (`service/src/worker.js:278`) then throws on the first old notice, the alarm
  reloads and retries every 50 ms for ever, and the conversion never ends. With no old notices the conversion ends, but
  the first POST /merge carrying notices throws (`service/src/reducer.mjs:340-342`) and no merge with notices can be
  recorded. No test covers either case.
- 0b. The merge checks whether the push's stored changed items are missing or stale only AFTER GitHub has merged
  (`tool/lib/commands.mjs:990`, then `1008-1012`), and its remedy ("push again, then merge again") stores an empty
  change and loses the notice. It hits every job open at the conversion (the old interface table is dropped) and any job
  whose compared modules moved since its push. Nothing ties the stored changed items to the head being merged.
- 0c. A merge that is not a job's (ARCH's own pull request, a drop) on a product with a store writes its notices in the
  old GitHub form (`commands.mjs:1017-1022`, `notify.mjs:586, 644-659`) where nothing reads them
  (`round.mjs:179`). A drop's merge sends notices at all, against requirement 22.
- 0d. The conversion deletes `notices_owed` (the merges whose notice main had not yet worked out) without writing their
  notices (`staterows.mjs:37-38`, `worker.js:360`).
- 0e. The notice is still joined at the merge: the push stores only the changed items; the merge looks the users up over
  several store requests and writes the module lists out (`notify.mjs:299-326, 421, 521-543`).

**Against "no log, nothing twice, everything deleted":** `words` and `scope` (lists of up to 50), `j.tests` (every
run), `block_ats`, `blocked_past`, `block_count`, `own_fail_count`, `notice_seq`, `done_pr`, `last_drop`,
`plan.advance`, `seq`, `ord`; stored `build_state`, `slot_holders`, `frontier`, `module.uses` (beside the uses rows),
`round.modules` in the round record (his document: calculated when read, never stored); unread: `s.v`,
`merge_bound`, `close_bound`, `head_at`, `round.resolved`, `marks.seq/at`, interface records' `typeErrors` and
`value`, the `uses_*` maps in rows form, `package` rows; never deleted: `records` rows (handover-lane-* unbounded),
sessions never archived (and the jobs that wait on them), modules that leave the list other than by a job's merge,
branch rows of pull requests closed on GitHub without `p4 close`, `write_reserve`. Lines that name no module are still
stored (R14 places with `mayRefer []`, `usescmd.mjs:65`).

**Added and not justified:** the detached `notify --sweep` runner (in substance a separate pass over a queue, with a
lock; a row is stranded if no merge or next-job follows; `doneOf` ignores notice rows, so a module with an untried
notice can be settled); the refusal after GitHub merged; the 409/503 refusals of pushes and merge records for the whole
conversion; the old-tool answers from a converted store; `s.scope`/words caps; `writeLists`.

**A deploy still changes stored data:** the first message after a deploy rewrites the state's core without the left
keys (`staterows.mjs:82, 208-215`). Two conversions still exist (`state convert`, `uses migrate`).

**Conversion risks on a 9.2 GB store (suspected):** the per-module deletes have no row bound; the final drops share a
transaction with the notice conversion; every failed step reloads the whole state; open jobs' branch sets are deleted
with no guard that no job is open.

**The system as it was before this work also departs from his document** (not added by PROCESS #91, found by auditing
against the whole document): GitHub still holds test records, job records, job blocks with work and notices,
conversion reports and walk flaws (requirement 31, "one fact, one home"); `next-job` rebuilds state from GitHub facts
each time and `walk.mjs` keeps the round record on GitHub (requirement 35); module state is stored, not calculated
(requirement 2); ordering by times, not counts (requirement 33); a slot refilled at close, block and ready (10); the
merge waits on transitive providers, not direct ones (18); modules told conservatively where a use cannot be followed
(23); the required check judges a GitHub test record (14). About 1,100 lines of tool code serve only a product without
a store (he said on 10 Dec there are none).

**Leftovers:** `fold()` and replay comments in the reducer; `usestable.mjs` (~570 lines, main's set form, needed only
until civicsmith converts); stale wording ("sweep", "--asof", "reconcile", "Local prototype only"); tests that fold a
log; `tool/test/trial/live-migration.mjs` imports removed functions; `service/test/pages/` is a measuring harness; the
notice-proof fixture (6.3 MB, 150 recorded changes) is a proof harness.

## What was done right on that branch (kept if the work continues)

Uses as one table of plain rows keyed by module, line, key, with provider and item columns and one index; a push writes
only the rows that differ; interface records in one table; one POST /merge transaction for the merge record, rows made
current and notice rows; the changed items worked out at the push (150 recorded changes tell the same: 235 told, 142
without need, 19 missed, against main's 417 / 320 / 15); histories, the unwritten-notice flag, the simulator, export,
compare, the R2 binding and many unread fields removed; `ask happened` / `ask why` calculated at read.

## Real figures from civicsmith on main 65aecc0 (its ARCH, 14 Dec)

One notice run: 302 s (type check 92 s, rows naming the changed modules 77 s, changed items 46 s, both sides written
out 13 s). ARCH's test pass: 699 s for 13 told modules, 12 passed. `uses verify --reads` over 20 merges: no difference.
The store: 9.19 GB of 10; its old log (99,160 messages) is still there, unread; ARCH will not run
`p4 state empty-log` without the owner's "Instruction: ARCH empties the civicsmith store's old log", because its
starting text does not name the command.

## The owner's direction after the second audit (14 Dec, about 17:30 UTC, typed in PROCESS #91's session, unmarked, exactly)

"The objective of github and the store not holding duplicate information is a design objective that needs to be balanced
with operational considerations like efficiency, velocity, cacheing, and maintaining a single source of truth. There may
be points in development when some information is held in both the repo and the store for operational reasons - so long
as the correct single source of truth is maintained (even if the tool or other element of the process queries a
temporarily cached value for valid operational reasons, so long as the value is kept appropriately consistent, and the
lifecycle of the cached value includes clearing the cache when the phase of development that was using it finishes."

"Are you certain that the 3 rounds of "fix, then audit" aren't just fixing some problems by recreating others that had
previously been fixed?"

"The audit conclusions need to be folded into a new iteration of the design. The updated design must credibly address
the audit's findings together with all other requirements before the implementation of the system is updated."

"It's also time to refresh"

**What follows for the next PROCESS.** No implementation is changed until a new iteration of the design exists that
addresses the audits' findings together with every other requirement. The audit's list under "the system as it was
before this work also departs from his document" is to be read with his first paragraph above: information held in both
GitHub and the store is not in itself a fault where one of them is the single source of truth, the other is a cache
kept consistent for a stated operational reason, and the cache is cleared when the phase that used it ends. The new
design says, for each such case, which is the source, why the copy exists, how it is kept consistent and when it is
cleared.

**PROCESS #91's answer to his question, for the record: no, not certain, and in at least three cases the rounds did
exactly that.** (1) A second reader found a notice could be lost when the store failed after GitHub merged; #91 had a
flag added; the cleanup removed the flag at his word; the second audit then found a notice lost after GitHub merged by
a different path (the stale-change check runs after the merge). (2) A reader found a finished job reopened by a
repeated message; #91 had a growing list added; the cleanup replaced it with one number and then deleted finished rows
at the round's end; late facts for those jobs are now simply ignored, which nobody has checked against the first
defect. (3) The merge running tests for up to twenty minutes was "fixed" by a second command, then by a detached
runner; each form left a way for a notice to wait with nothing set to deal with it. The rounds never had one design in
which these cases were resolved together; each round answered the last reader's list.
