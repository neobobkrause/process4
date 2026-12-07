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
- **The build-management audit (7 Dec)** — `build-management-audit-07dec.md`: six faults in the build plan and the slots,
  verified against the code (refill only after a merge; an unknown-cause failure never escalates; panel vs pacer on a
  ready-again job; a round never done; merge effects dropped on a terminal module; a re-block refused by the store), and
  two more from folding civicsmith's log (a reconcile hid open jobs; a closed conversion counted as done). 2, 4-8 fixed;
  3 no change; 1 needs the owner's marked word. **OPEN.**
