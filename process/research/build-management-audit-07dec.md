# The build-management audit: six faults in the build plan and the slots (7 Dec 2026)

The owner, 7 Dec 2026, on the slot-refill flaw: it "looks BASIC... how many others?". PROCESS #69 had two workers audit
the build-plan redesign and the slot algorithm (`build-plan-state-machine-05dec.md`, `slot-algorithm-06dec.md`), and
verified each finding against the code. PROCESS #70 records them here before proposing (rule 3) and fixes them in turn.

## The six findings

1. **A freed slot is refilled only after a merge** (a class). A running slot frees on a finish (ready to merge), a block,
   a close with nothing to change, and a walk's end; but the design refills only after a merge (part 2 §3 step 8; the
   decision record `round.md`, point 1). In a merge jam each of the others strands a freed slot. `round.mjs` `slots()`
   frees rightly; nothing hands out the next job. **Fix:** ARCH refills a slot freed by any of those events, limits
   allowing. A change to design part 2 §3 and §5 and to `round.md`: it needs the owner's marked word. **The owner chose A,
   no change** ("Decision: slot refill: A", 7 Dec 2026; recorded in `round.md`).
2. **A failing module that never escalates.** The live test path always sends `cause: 'unknown'` (`testrun.mjs`); the
   reducer's `failRun` (`transition.mjs`) escalates only `own-instability` (third strike → held-flaw → ARCH). An unknown
   cause stays in progress with no count, so a module that cannot pass holds its slot for ever. Design part 4 §10 counts
   failed runs whatever their cause, and nothing in the tool ever classifies a cause as `own-instability`. **Fixed:** an
   unknown cause counts as the job's own; provider and held-flaw causes still route out. On civicsmith's log no module
   reaches its third strike from this (the most is two).
3. **The panel and the pacer disagree on a ready-again job.** `round.mjs` `slots()` leaves out `ready_again`; the
   service's `views.mjs` `occupancy()` counts it: a one-slot disagreement. **No change for now** (rule 6): not measured,
   a display difference only, and the store does not know of a restart (it lives in the round record), so the fix is not
   a one-liner.
4. **A round that never reports done.** `round.mjs` `roundDone` counts a frozen module with work as clearable, so the
   round never ends. **Fixed:** a blocker whose work is frozen or settled is not clearable; the block is carried.
5. **Merge effects dropped on a terminal module.** `job.merged` on a settled, frozen or held-flaw module falls to the
   transition table's default (impossible), dropping its freeze-frontier, archive-session and notice effects. **Measured:** 100 merges and closes on a frozen module in civicsmith's log (seq
   307 on). **Fixed:** on a frozen or settled module such a job keeps its owed archive and, for a non-conversion merge, its
   notice to users, the state standing; on a held-flaw module ARCH's merge or close lands as from blocked-provider. A late
   unblock after a provider merge is a benign no-op. The refold of civicsmith's whole log then has no impossible step.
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

**civicsmith's version move** (so capture's re-block lands): put to the owner as A (no change) or B (move now, then
reconcile); he chose B ("Decision: move civicsmith: B", 7 Dec 2026), the instruction his to give civicsmith's coordinator.

## Two more, found by folding civicsmith's log (PROCESS #70)

Folding civicsmith's 4,218 events with the reducer showed capture at `needs-conversion` with its job open. Two faults:

7. **A reconcile hid open jobs.** A full `module.declared` saying a module is not converted reset any module not at
   `needs-conversion` back to it, including one whose conversion job is open (in progress, blocked, ready to merge). Its
   job then vanished from the machine: no slot, its tests, blocks and unblocks folded as "before opened". **Measured:**
   capture, content, entities and events (PRs 1964, 1962, 1928, 1965), the merge chain the coordinator reports stuck.
8. **A closed conversion counted as done.** A job closed unmerged landed its module in `needs-work`, even where the
   module was not converted, so the next conversion job was refused as a "second conversion" (capture's 1917 → 1964,
   content's 1926 → 1962, 4 Dec).

**Fixed** (reducer v17): a declaration does not reset a module whose job is open or whose design question is with ARCH;
a job closed unmerged on an unconverted module lands it in `needs-conversion`. After the refold all nine of civicsmith's
open jobs are tracked and hold slots (before: four hidden).

Benign, not faults: a lifecycle fact before `job.opened` (import skips it); untracked → running (a fail-safe); the
`pre_opened` queue unbounded (minor).

## The second audit: event keys, and the tool against the store (7 Dec, PROCESS #70)

At the owner's word ("Do the extra checks"), a worker audited every event key and every quantity both the tool and the
store compute; PROCESS #70 spot-checked the worst in the code. civicsmith's log cannot show most of these: a refused or
dropped send leaves no trace, and its conversions-only round sends no notice. So all but the last are **unmeasured**; the
first four can stop or mis-order a merge once ordinary (non-conversion) work runs.

1. **A job answered without a test run never passes the store's merge gate.** The store reaches ready-to-merge only by a
   passing `job.tests`; a job ready with no test needed (scope nothing), `close --nothing-to-change` with a declared
   meaning, and `push --notice-nothing` send none, so `merge` on the store refuses for ever (commands.mjs 512-518,
   808-821, 240-272).
2. **A re-run at the same head is lost.** `job.tests` is keyed by pull request and head; `p4 test` keeps the head when the
   base is already in it (testrun.mjs 113). A pass re-run after a notice is a dropped duplicate (the notice never clears,
   so the merge is held); a flaky fail-then-pass is refused (409), and `reconcile` re-sends the same key.
3. **The notice gate fails open (a wrong merge).** The design says `merge` refuses a job whose tests ran before its latest
   notice (part 2 §3, §8; `round.md` point 2). `merge` never checks it (commands.mjs 685-726, confirmed); nothing re-runs
   the required check on a notice. On the GitHub backend nothing holds; on the store only `notice_open`, lost if the
   notice's send is lost.
4. **Blocks end differently on the two paths.** A re-block replaces `by` in the tool but is unioned in the store; a block
   stamped late (spooled, or by reconcile) is never ended by an earlier merge; a lost unblock is never repaired; a notice
   answer rewrites the job record, which re-arms a block a merge had ended (and on the store, now, sends it to held-flaw).
5. A value that returns to an earlier one (a provider dropped and re-added; a charter A→B→A) is a dropped duplicate.
6. One refused event at the head of the outage spool stalls every later one, the stop and round records among them.
7. **Measured:** `reconcile` meets up to 683 old-form events (bodies from before the 4 Dec canonical form) and exits 1 on
   every run, so a real conflict is buried. No fact is lost.
8. A transient service error (5xx) is not spooled, so its fact is lost where reconcile does not re-send it.
9. Display only: a nothing-to-change close is not told to the store; a resumed session never reads live again; the
   store's `next` never says "no free slot"; walks counted from different sources.

**The owner chose B** ("Decision: as recommended", 7 Dec 2026, a comment on his standing page on option B): fix 1-4, 6
and 8 now. Fixed (reducer v18): (1) `ready` with no test run needed and a notice answered as needing no change tell the
store as a pass; (2) a test fact is keyed by its run and names it (`ran_at`), the store matching a run it holds under the
older key; (3) `merge` checks the job's tests against its notices on both backends — the audit overstated it: the GitHub
backend already checked (`jobWaits`), only the store path skipped it; (4) a block carries its own time (`blocked.at`, build
text 5b §5), kept through a record's rewrite; the store takes the block's time from its key, ends a block that arrives after
its provider merged, and replaces a block ARCH writes again (as the tool does, not a union); reconcile repairs a lost
unblock; (6) a refused spooled event is set aside and the flush goes on; (8) a 5xx or 429 spools. 5, 7 and 9: no change.
Found at the deploy: the object passed no event's key into the fold, so the block's own time never took effect live
(capture's 02:51 block showed 04:06); fixed (worker.js), with a test through the object, and refolded (reducer v19).
**Measured, reported by civicsmith's coordinator #40:** the `statuses` view named the standing roles' old holders (coordinator
#39, ARCH #61, ROOT #24) with false conflicts, though the roles record held their successors; the dashboard read the record,
`statuses` inferred from session facts. Fixed: `statuses` reads the roles record too (the pacer's presence count unchanged).

Sound: the shared job facts' keys and bodies agree between live and import; the notice, uses-set, record and session keys;
on the store path the tool follows the store's build state.
