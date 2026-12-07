### Subject: The round: slots, merge order, blocked jobs and a flaw handed back

**The rule as it now stands.**

1. **Slots.** A running job (in-progress) and a live walking session each use a slot; a finished job waiting to merge
   (ready-to-merge) frees its running slot. New jobs start, earliest in the order first, only while running jobs and walks are
   below the slot number AND the open jobs (running and waiting to merge) and walks together are below the combined cap,
   ⌈1.5 × the number⌉ (so the finished-but-unmerged pile stays bounded; the headroom multiple 1.5 — the owner's extra fraction
   T = 0.5 — is tunable, held by the tool as `SLOT_CAP_MULT` in `tool/lib/round.mjs` and `service/src/views.mjs`). A blocked job
   uses no slot. After a provider's interface change, a module with a notice waiting and no open job, earlier in the order than
   the latest running job's module, starts its told job at once, above the limits; a later one waits its turn. After a merge
   ARCH refills the slot in the same turn (design part 2, sections 3 and 5). On the GitHub backend (no store) a finished job is
   not told from a running one, so every open job counts as running and the combined cap does not bind — the legacy single cap.
2. **Merge order.** A ready job merges once no job is open among the modules it uses: the direct providers its uses file names,
   read at the tranche's newest commit and at the job's head, not theirs in turn; a module with no uses file yet waits on
   the earlier modules it imports. `merge` says which job it waits for and merges nothing; ARCH merges once that job has
   merged. A blocked job holds no one. `merge` also refuses a job whose tests ran before its latest notice (design part 2,
   sections 3 and 8). The reading of uses by following imports (the update of 24 November) is retired by decision C of 25
   November (the subject "Who a change tells").
3. **A blocked job.** A job stopped by another module records that it is blocked and its slot is freed; when that module
   merges, the job is ready again. Where ARCH ends the block by its own decision instead (a change to the module list, the
   order or a boundary, design part 2, section 8) and tells the job to go on, the job pushes with `--unblocked "<why>"`,
   which rewrites its own record to say it goes on; the round then shows it open and its slot used. The job is still the
   record's one writer (design part 2, section 3; part 4, section 11; build text 1b, command 2; build text 5, section 5; the
   job's starting text).
4. **A flaw handed back.** A module carrying a walk flaw, or a flaw another module's job reported, is finished by a merge;
   or, when its job finds that nothing in the module needs changing, by its job recording that in its pull request and
   closing it unmerged, which hands the flaw back to ARCH. ARCH re-places the flaw against another module, or gives it to the
   UX lane where the document is wrong; the module that handed it back is finished for the round, and the re-placed flaw is
   the other module's work. A flaw handed back twice becomes a design question (design part 2, section 4; part 4, section
   10; the tool's `finished` in `tool/lib/round.mjs`; build text 1b, command 12).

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
