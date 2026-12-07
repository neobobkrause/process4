# The build-management audit: six faults in the build plan and the slots (7 Dec 2026)

The owner, 7 Dec 2026, on the slot-refill flaw: it "looks BASIC... how many others?". PROCESS #69 had two workers audit
the build-plan redesign and the slot algorithm (`build-plan-state-machine-05dec.md`, `slot-algorithm-06dec.md`), and
verified each finding against the code. PROCESS #70 records them here before proposing (rule 3) and fixes them in turn.

## The six findings

1. **A freed slot is refilled only after a merge** (a class). A running slot frees on a finish (ready to merge), a block,
   a close with nothing to change, and a walk's end; but the design refills only after a merge (part 2 §3 step 8; the
   decision record `round.md`, point 1). In a merge jam each of the others strands a freed slot. `round.mjs` `slots()`
   frees rightly; nothing hands out the next job. **Fix:** ARCH refills a slot freed by any of those events, limits
   allowing. A change to design part 2 §3 and §5 and to `round.md`: it needs the owner's marked word.
2. **A failing module that never escalates.** The live test path always sends `cause: 'unknown'` (`testrun.mjs`); the
   reducer's `failRun` (`transition.mjs`) escalates only `own-instability` (third strike → held-flaw → ARCH). An unknown
   cause stays in progress with no count, so a module that cannot pass holds its slot for ever. Design part 4 §10 counts
   failed runs whatever their cause. **Fix:** count every failed run whose cause is not the provider's.
3. **The panel and the pacer disagree on a ready-again job.** `round.mjs` `slots()` leaves out `ready_again`; the
   service's `views.mjs` `occupancy()` counts it: a one-slot disagreement. **Fix:** the view leaves it out too.
4. **A round that never reports done.** `round.mjs` `roundDone` counts a frozen module with work as clearable, so the
   round never ends. **Fix:** a frozen or unworkable blocker is not clearable.
5. **Merge effects dropped on a terminal module.** `job.merged` on a settled, frozen or held-flaw module falls to the
   transition table's default (impossible), dropping its freeze-frontier, archive-session and notice effects. **Fix:**
   handle `job.merged` on those states.
6. **A second block never reaches the store** (an active civicsmith blocker). The key of a job's block was
   `import:job.blocked:<pr>`, with nothing to tell one block from the next. civicsmith's capture (PR 1964) was blocked by
   acquisition on 4 Dec, unblocked on 6 Dec and blocked again on 7 Dec; the service refused the second block (409, the same
   key for a different body), and `reconcile` re-sends the same key. Measured in civicsmith's log: one `job.blocked` (seq
   1881), one `job.unblocked` (seq 4130), no second block. So the store shows capture unblocked, and the conversions-only
   exception does not hand out the acquisition and provenance corrections it waits on.
   **Fixed** (`work/block-key-07dec`): a block is keyed by its instance, the time its job-record comment was written,
   which the live send and `state import`/`reconcile` both read; an unblock by the block it ends. The reducer (v17) takes a
   `job.blocked` while the job is still blocked as that block re-asserted or widened (its `by` unioned), not a second
   block, so a reconcile of a block already in the store is harmless; and "blocked twice" is the design's: by the same
   other module as an ended block (part 4 §10), not any second block. A service fix: the Worker is redeployed after the
   merge, and civicsmith's next `reconcile` lands capture's block.

Benign, not faults: a lifecycle fact before `job.opened` (import skips it); untracked → running (a fail-safe); the
`pre_opened` queue unbounded (minor).
