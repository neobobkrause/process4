# Research area: rounds
Archived entries: `research-rounds-archive*.md`, moved there by `p4 doc archive` (resolved or superseded; read on demand).

- **A recorded block vs. a stale block** — `coordinator-flaws-04dec.md` §1: capture "blocked by acquisition"
  with acquisition merged is a *substantive* ARCH block (acquisition's interface lacks the symbols capture needs
  under S5), correctly persisting until ARCH resolves it — **not** a stale/auto-clearing block. **RESOLVED: no flaw.**
- **Build-plan management redesign: the per-module state machine** — `build-plan-state-machine-05dec.md`: the
  AS-IS field-bag reducer + 6 findings, the agreed three-loop orchestration model (round/tranche/development, the
  merge-frontier invariant, the staged/gated walks, the build-plan/purpose/focus terminology split), and the
  first-cut per-module state machine (one authoritative `build_state`, total transition function, all 6 findings
  covered). Supersedes the held accounting patches of `build-plan-accounting-review-04dec.md`. PROCESS's three
  technical rulings recorded; DONE predicate PROPOSED. **OPEN: agreed model + first-cut spec, under owner critique,
  no marked decision yet.**
- **The build-management audit (7 Dec)** — `build-management-audit-07dec.md`: eight faults in the build plan, the slots
  and the store (two found in civicsmith's log); 2, 4-8 fixed; 1 and 3 no change (1 his "A"). A second audit (event
  keys; the tool against the store): nine more, 1-4 able to stop or mis-order a merge, all but one unmeasured. **OPEN.**
- **Making build management load-bearing** — `load-bearing-07dec.md`: eight guarantees; his B. The simulator's
  work list, `simulator-findings-07dec.md`: G2, G5, G8 hold; the rest break. **OPEN: building B.**
- **The build-management design, made load-bearing (9 Dec)** — `build-design-decisions-09dec.md`: his four answers on the
  reference Doc's residue (interface records kept and compared at push; the uses migration's safe shape; X7 dropped; X4
  handed to PROCESS, kept), what the canon resolves, the build order. **OPEN: his marked go to build.**
