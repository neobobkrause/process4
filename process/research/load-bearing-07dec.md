# Making build management load-bearing (7 Dec 2026)

The owner, 7 Dec 2026, after two audits found seventeen faults in build management: "We need the build management process
to be truly load-bearing. How do we get it there?" — and: "a big question that deserves a fully considered answer". A
worker analysed the design, the redesign of 6 Dec, the code and civicsmith's log; PROCESS #70 checked its claims.

## What load-bearing must guarantee

1. **Nothing stranded.** Every module not settled is in exactly one of: holding a slot with a live session; blocked by
   something that can still end it; frozen until the round boundary; ready to hand out (design part 2 §3-4).
2. **The notice gate.** A merge only on a pass recorded after every notice that reached the job (part 2 §3, §6, §8).
3. **Each fact once.** Each act yields exactly one fact the decider reads: none lost, two acts never one, none twice.
4. **Slots by the owner's rules.** Within the number and the cap; filled where the design refills them (after a merge, at
   `next-job`) — the owner's "Decision: slot refill: A" stands.
5. **The owner's stop.** While it stands, no job is handed out, opened or merged; a store that cannot be read counts as
   stopped (part 6 §7).
6. **What is shown is what governs.** The panel, `ask`, `next-job` and `merge` read one derivation.
7. **Rounds end** exactly when part 2 §4 says.
8. **The log rebuilds.** A refold gives the same state; on the facts both hold, GitHub and the store agree.

## Why it is not there

The owner's redesign of 6 Dec (`process/decisions/build-plan-redesign.md`, decision 5; design part 4 §4) made the store
the one source of truth, "kept in step by construction". The code has not reached it:

- **Writes go the wrong way.** Each command acts on GitHub, then copies its fact to the store best-effort and swallows a
  failure (`jobevents.mjs` still calls GitHub the source of truth). The store is a copy.
- **Three derivations, not one.** The tool decides from GitHub, the store from its log, and `round.mjs` `followStore`
  lays one over the other. `merge` reads the store; `ready`, ready-again, a block's `by` and the work read GitHub.
- **Keys name the content, not the act**, so two acts collapse and a correction is refused (409).
- **Order is by time of arrival.** The store stamps each fact as it arrives and compares times; a fact sent late (spool,
  reconcile) lands out of order. civicsmith's 336 imported merges all carry one stamp.
- **The outage spool lives in one session's container**, flushed only by that container's next send; an archived job's
  spool may never arrive (inferred, not observed).
- **Reconcile adds; it does not rebuild**, and cannot correct a fact the store holds differently.
- **Proven only by reading.** The tool's tests of the store path use canned answers; nothing drives the real tool and the
  real reducer through whole sequences. civicsmith has run no notice, no session liveness, no merging-session fact.

## Options

- **A. No change** beyond the decided fixes. Each new kind of sequence can surface a new fault.
- **B. Finish what the redesign approved, proven first (recommended).**
  1. *A simulator* in the tool's own test suite (not a product gate): a small product, a fake GitHub and the real reducer
     and views, driven by generated sequences — jobs, tests, blocks, notices, merges, stops, outages, repeats, reconcile,
     archived sessions — checking the eight guarantees after every step. Run on today's code first; its failures are the
     work list. About 3-4 pull requests; PROCESS's to build.
  2. *The store decides on a store product*: next job, ready-again, blocks, slots, `ready` and round end read the store
     only; a fact carries counts (`notice_seq`) not arrival times; a key names the act (an id the command makes and writes
     beside its GitHub record, so import reproduces it); signals sent where they happen; `reconcile` becomes a read-only
     check plus explicit corrections. About 8-12 pull requests; tool and service are PROCESS's, build-text edits need the
     owner's word.
  3. *Write order* (the owner's call): a command records its fact in the store first and fails if it cannot, in place of
     the outage spool — in a store outage work pauses rather than goes on unrecorded. A change to decision 5's spool clause.
  4. *Measure in use*: a read-only store-against-GitHub comparison PROCESS reads; no gate, test or stop on the product.
- **C. GitHub decides, the store a cache rebuilt from it.** Not recommended: the records the store now holds (stop,
  round, waiting work, charter, plan) would go back to issue comments — the race, size ceiling and read cost the store was
  built to remove — and decision 5 rejected re-deriving and comparing.

**Done** when the simulator holds every guarantee over about ten thousand generated steps under every mix of faults;
civicsmith's log refolds cleanly; and two round boundaries on civicsmith pass with no unexplained difference between the
store and GitHub, across at least twenty merges and a block, with no manual correction. civicsmith runs conversions only,
so its notice paths may not run for a long time: the simulator (and process3-probes) cover them.

**Asks of the owner beyond B itself:** the write order (3); and whether a trimmed copy of civicsmith's log (job, module,
charter, plan and stop facts only) may be kept in Process4's repository as a fixed test case, or be run only from
PROCESS's own backup.
