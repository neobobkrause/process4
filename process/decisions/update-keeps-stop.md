### Subject: The owner's stop: what it holds; an update to the process leaves it as it is

**The rule as it now stands.** An update to the process a product runs on — a version move, or an edit to the owner's
approvals — does not change whether the product's development is running or stopped. The owner's stop is his alone to set and
lift; no update sets, clears or overrides it. An update refreshes the sessions and restarts any open job onto the new version
or approvals, losing no work, but resumes a job to active development only where the owner's stop does not stand; where it
stands, the jobs are brought onto the new version or approvals and stay stopped until he lifts it. Any pause an update takes
to land safely (open jobs push and stop) is the update's own operational step, not the owner's stop. Design part 6 §7 states
the invariant; part 3 §1 (the version move) and part 4 §7 (the approvals edit) carry it; ARCH's starting text (rule 6) names it.

**What the stop holds.** The stop holds everything of the build: handing out, opening a job, a check session, every job's
merge, a tranche's opening, its end and a drop; and the merge of any other pull request that changes a module's files (an
added module's among them), the module list or a module's requirements file, ARCH's own change to the product's code among
them. Only a pull request that touches none of these lands: a version move, a record of his words (PROCESS's
recommendations, which his answers of 15 December, below, accepted; design part 4 §10). The tool refuses so: the store's
plan hands out nothing and gives a check session no module; `open --module`, `check-text`, `walk open`, `round open
--tranche` and `drop` refuse before GitHub is asked; `merge` refuses a job's pull request, a drop's, a tranche's opening and
the tranche's own into main, known by the branch as their recording knows them, and any other whose changes touch a file a
module's `files` or `tests` paths own, the module list (its order file or a module's entry) or a module's requirements
file, by the module list at the point its head left its base and at its head, naming which (`mergeCheck`,
`service/src/store/reads.mjs`; `modulesTouched`, `tool/lib/build/merge.mjs`). `open --title`, the next round's `round
open`, `plan advance`, `push`, `test` and `ready` are not held. This narrows his reference document's requirement 26
("nothing is handed out, opened or merged") to the build, on his word.

**Why.** The design restarted a product's open jobs on every update — a version move (part 3 §1, part 6 §7: "ARCH restarts
any open job from its branch") and an approvals edit (part 4 §7) — unconditionally, so an update resumed development the owner
had halted. The owner reported halting civicsmith repeatedly, with each version update restarting it, and named the fix: "an
update to a new process4 version should not change the development running state of a product." The fix corrects the
unconditional restart to honour the owner's stop; it adds no test, gate, review or stop (rule 2) — it makes an update respect
the stop that already existed.

**The owner's words.** 2 December 2026, in PROCESS #44's session: "Decision: fix both variants of the stopped state flaw",
on the two variants PROCESS had put to him — the version move and the approvals edit, which share the restart mechanism.
Built as pull request 562.

15 December 2026, typed in PROCESS #95's session, unmarked, on point 7 of the nine on building the design of 14 December, what
his stop holds (recommended: everything of the build; a pull request that is not part of the build still lands: a version
move, a record of his words; his whole message in `process/research/store-build-15dec.md`): "7. as recommended".

15 December 2026, typed in PROCESS #95's session, unmarked, on item 22 of his page's list of stated departures, a choice put
to him (under the stop a pull request that is not a job's still landed, ARCH's own change to the product's code among
them, whose recording writes notices; recommended: under the stop, also hold any pull request that changes a module's
files; his whole messages in `process/research/store-build-15dec.md`): "22. as recommended".

15 December 2026, typed in PROCESS #95's session: asked on his page (B) whether under the stop a pull request that changes
only the module list, or only requirements files, is held too (recommended: yes, so that only a version move or a record
of his words lands), he answered, in a message that begins with his instruction on the old store's bucket (his whole
message in `process/research/store-build-15dec.md`): "B: as recommended".
