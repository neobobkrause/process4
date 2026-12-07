# Making build management load-bearing (7 Dec 2026)

The owner, 7 Dec 2026, after two audits found fourteen faults in build management: "We need the build management process
to be truly load-bearing. How do we get it there?"

## Why it is not load-bearing now

Measured over the two audits of 7 Dec (`build-management-audit-07dec.md`): every fault falls in one of four causes.

1. **Two sources of truth.** The tool works out slots, blocks, readiness, merge order and round end from GitHub's
   records; the state store works out the same from its event log; commands read a mix. Each place they define a thing
   differently is a fault (audit 2, findings 3, 4, 9; audit 1, finding 3).
2. **Facts reach the store by a lossy mirror.** Each command sends its fact best-effort; a refusal is logged and
   swallowed, a transient error is not kept, keys can collide or drop a repeat, and `reconcile` repairs only some kinds
   (audit 1, finding 6; audit 2, findings 1, 2, 5, 6, 8).
3. **Proven only by reading.** Faults were found by reading code or by replaying a product's log after the harm. No test
   throws whole sequences (block, unblock, notice, re-run, outage, reconcile) at the tool and the store together.
4. **Paths never run.** civicsmith has run only conversions: no notice has reached the store, so the notice paths are
   untried on a real product.

## The way there (proposed)

1. **Fix what is known** — the owner's "Decision: as recommended" of 7 Dec (audit 2, B), under way.
2. **Prove classes, not instances: a simulator.** The tool's own test suite drives the real tool commands and the real
   reducer through many generated sequences, with outages and repeats, and checks the design's rules after every step:
   no job stuck with nothing holding it; no merge before tests that follow the latest notice; no fact lost; the tool's
   and the store's answers agree. civicsmith's real log becomes a fixed regression case. The tool's own tests, not a
   gate on a product.
3. **One source of truth.** On a product with a store, the store decides; the tool's GitHub-side computation is kept
   only for a product without one. Each fact is written to the store as part of its command, exactly once by its key;
   a fact the store refuses is shown, never swallowed. A design change: the owner's marked word.
4. **Measure in use.** PROCESS reads, on its own, a store-against-GitHub comparison for each product it serves, and
   treats any difference as a fault (rule 6's measurement). No new gate, test or stop on the product.

**Done** when civicsmith runs a whole round of ordinary work with notices, every fact agreeing between GitHub and the
store, and no manual correction.
