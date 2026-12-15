### Subject: The round: slots, merge order, blocked jobs and a flaw handed back

**The rule as it now stands.**

1. **Slots.** A running job, a live walking session and a check session each use a slot; a finished job waiting to merge
   (ready) frees its running slot. New jobs start, earliest in the order first, only while those running are below the slot
   number AND the open jobs (running and waiting to merge), walks and check sessions together are below the combined cap,
   ⌈1.5 × the number⌉ (so the finished-but-unmerged pile stays bounded; the headroom multiple 1.5 is the owner's extra
   fraction T = 0.5; the store's plan holds it, and `next-job` names it where it is what binds). A blocked job uses no slot.
   A module with a notice waiting and no open job, earlier in the order than the latest running job's module, starts at
   once, above the limits, unless frozen; a later one waits its turn. Work is handed out after a merge, when a check session
   ends and whenever nothing is running (design part 2, sections 3 and 5; the design of 14 December, departure 2). The
   owner's `module-first` note puts its module first in the plan and does nothing more: it passes no freeze and makes no
   work. The store's step that records that module's job's merge takes the note out of the standing notes; `merge` writes
   no record (PROCESS's recommendation, which his answer of 15 December, below, accepted). The step of a merge that takes
   the module off the list takes it out too, as it does everything of that module (PROCESS's ruling after audit round 4).
2. **Merge order.** A ready job merges once no job is open among the modules it uses: the direct providers its branch's
   uses rows name, not theirs in turn. `merge` says which job it waits for and merges nothing; ARCH merges once that job has
   merged. A blocked job holds no one. `merge` also refuses a job while a notice row waits for its module (design part 2,
   sections 3 and 8). These are his reference document's own refusals, with one hold beside them, kept on his word of 15
   December (below): his `held-merge` note holds the pull request it names until he approves or lifts it.
3. **A blocked job.** A job stopped by another module records that it is blocked and its slot is freed; when that module
   merges, the job is ready again. Where ARCH ends the block by its own decision instead (a change to the module list, the
   order or a boundary, design part 2, section 8) and tells the job to go on, the job pushes with `--unblocked "<why>"`,
   which ends the block on its own row in the store; the round then shows it open and its slot used. (design part 2, section 3; part 4, section 11; build text 1b, command 2; the job's starting text).
4. **A flaw handed back.** A module carrying a walk flaw, or a flaw another module's job reported, is finished by a merge;
   or, when its job finds that nothing in the module needs changing, by its job recording that in its pull request and
   closing it unmerged, which hands the flaw back to ARCH. ARCH re-places the flaw against another module, or gives it to the
   UX lane where the document is wrong; the module that handed it back is finished for the round, and the re-placed flaw is
   the other module's work. As built (his answer of 15 December, below, to PROCESS's description): the flaw's row keeps the
   round, its tranche and number, in which it was last handed back, written by the `close` that counts it; while any flaw
   row of a module, open, set aside or fixed, was handed back in the current round, nothing offers it work, whatever other
   work it has (the plan leaves it out, `open --module` and the store's opening refuse it, and `ask` says why it waits); the
   next round offers it again. The steps that end a tranche (its merge into main, a drop) clear that round on the flaw rows
   they keep (`service/src/store/state.mjs`, `merge.mjs`, `writes.mjs` close). A flaw handed back twice
   becomes a design question (design part 2, section 4; part 4, section 10).

Why: the merge wait and the slot rule came with the update of 24 November 2026, the wait added on his explicit word (the
subject "A job's tests, the test record and the required check"); the tool read blocks ARCH had ended as blocked and their
slots as free, and ARCH filled slots by hand (option B of two: A no change; B `push --unblocked`; researched in
`process/research/blocked-record-not-cleared-23nov.md`); and the verification sweep found that a module whose job handed a
walk flaw back reached neither "finished" nor a next job, so `round-done` would hang once walks run. On 6 December 2026 the owner found finished jobs waiting to merge still held
slots (civicsmith: capture running plus content/entities/events waiting = 4 slots), withholding capacity though nothing had
decided a finished job should hold a slot; the fix frees a finished job's running slot while a headroom cap (⌈1.5 × the
number⌉) bounds the unmerged pile. Grounds: `process/research/slot-algorithm-06dec.md`. On 7 December 2026 the
build-management audit found that a slot freed otherwise than by a merge (a job finished, blocked or closed, a walk's end) waits
for the next merge to be refilled; put to the owner as A (no change) or B (refill in the turn any slot frees), he chose A: the
refill stays after a merge. Grounds: `process/research/build-management-audit-07dec.md`, finding 1.

**The owner's words.** On the round-done gap: "open item 12: decided - close the gap" — 20 November 2026.
On a block ARCH ended: "Decision: B" — 23 November 2026 (a comment on his page, on option B).
On the slot algorithm: "Decision: update the job slot algorithm as discussed" — 6 December 2026, in PROCESS #68's session.
The rule discussed is the two-cap rule above: running + walks below the number, and running + walks + finished below
⌈1.5 × the number⌉ (the owner's extra fraction T = 0.5); the running sub-cap is kept — he confirmed that with the running
jobs at the number, nothing new starts.
On the refill after a slot frees otherwise than by a merge: "Decision: slot refill: A" — 7 December 2026, in PROCESS #70's
session.

15 December 2026, typed in PROCESS #95's session, answering the nine points on building the design of 14 December (his whole
message in `process/research/store-build-15dec.md`). On point 9, who ends his "this module first" note (recommended: the
store, in the step that records the merge), unmarked: "9. as recommended". On point 4, his hold on one named merge, first
"4. explain clearly"; then, once PROCESS had explained that the stop halts everything, that the hold is on one pull request
at his asking, and that the design's list of a merge's refusals does not name it (keep it, recommended, or remove it):
"decision: 4. as recommended".

15 December 2026, typed in PROCESS #95's session, unmarked, on item 1 of his page's list of stated departures, "the module
that handed a flaw back is finished for the round" not built (no row said in which round a flaw was handed back): first "1.
What is the correct way for this situation to be handled?"; PROCESS described the fix above (the flaw's row keeps the round
in which it was last handed back) and asked whether to build it; his answer: "1. as recommended", and "build 1, 10, 17 and
25 as described, and I accept the remaining items on the list" (his whole messages in `process/research/store-build-15dec.md`).
