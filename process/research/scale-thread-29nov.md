# The scale thread: where the thinking stands (29 Nov 2026, PROCESS #22)

Read this after `admin-tool-27nov/state.md`. It carries the synthesis PROCESS #22 reached with the owner, so a successor
continues the *thinking*, not just the outputs. **Frame: all of this is brainstorming at the owner's instruction — nothing
here is committed, nothing is folded into design/ or build/.** The research files named below are grounds, not decisions.

## The core problem (the owner's own framing)
civicsmith development went very well until the product **silently exceeded Claude Code's ~1M-token capacity**. It halted
(t3, 06:06Z 27 Nov) and has not restarted after 2+ months of building Process4 to support civicsmith-scale. Scale is THE
issue. There is no larger context window to buy (1M is the ceiling; no enterprise/unannounced tier found — and a bigger
window only moves the wall, it doesn't remove it).

## The invariant (the diagnostic lens)
**No quantity a session must hold may grow with the size of the product.** A fixed context window vs an unbounded product
means any per-session quantity that scales with the product will blow the window at some size. Test every mechanism by it.
It diagnoses every civicsmith failure: notify to ~199 modules, reading sets over 175KB, round/waiting-work records over
limits, handover bloat — all violations.

## The split (what the tool can and cannot fix)
- **Class A — externalise and slice (tool-solvable):** data grows with N but each session needs only a bounded piece, and a
  reverse index makes fetching it O(piece), not O(N). Covers MOST of civicsmith's halt: the records, handovers, startup
  reading, the notice *computation* (provider→users index / `takesIn`), walks, jobs. The tool = external memory + indexes +
  bounded slices.
- **Class B — genuinely global ripple (NOT tool-solvable; needs locality):** operations whose *semantics* touch O(N). No
  slice saves them; a slice that omits part is just wrong. The fix is **locality** — bounded blast radius — a property of
  the architecture/rule-space, established, not wished for.
- **The trap:** Class B masquerading as A. Slicing is safe only where locality is real; for coherence/folding a missed
  slice is a *correctness* bug, not just slowness.

## Locality is the crux — and most of civicsmith's ripple is ARTIFICIAL
The owner's key point (and he is right): most global ripple is **manufactured by conservative "cannot tell → the broadest
set" rules**, not required by the product. The chief offender is "a place outside the standard may refer to **every earlier
module**." Remove/narrow these and notification drops to the *actual* dependency set. Genuine ripple (a foundational
low-order module with many real dependents; a mechanical edit; conversion-types) is a small legitimate residue — bound it
(stabilise foundational interfaces early, reverse-index the lookup, batch the writes), and **let a genuine miss surface as a
test failure and diagnose it then** — do NOT pre-empt it.

## The conservatism (owner's standing correction — do not repeat the pattern)
Over-conservatism is Claude's bias; the owner has been "screaming to stop piling on tests / stop acting in the overly
conservative direction" for months. Do not trace-the-record-to-blame-him; that deflection is itself the pattern he named.
His principle governs: **"caution is a cost, paid only against a measured failure or your word."** The over-notification is
a *measured* failure; the thing conservatism guards is *unmeasured* — so cut it.

## Decision-recording / folding (the second thread)
- **One home for his words** (a decision log, chosen by scope = the role he addressed: PROCESS→process log, coordinator→that
  product's log). **One governing statement per rule** (the design section / the requirement). Everything else references,
  never re-states. Today his words land in ≥2 records and each rule in ≥4 places → drift, bloat, contradiction.
- **Folding is an irreducible reasoning act** (find the one home; read the neighbourhood; integrate not append; trim
  redundancy; catch contradictions and escalate; re-read; sometimes iterate). It can't be automated — only a reasoner judges
  meaning. The problem has been that folding wasn't *followed*, because at scale it became *unaffordable* (reading the
  neighbourhood grows with the record). Fix: make it affordable — the tool serves the home + neighbours; the tool does the
  mechanical parts (home exists, structural dup, size). Enforcement without affordability just halts.
- **The record goes behind the tool, queried in bounded slices** (lookup / search / neighbours), never read whole. Governing
  texts (read in full) stay small; the knowledge base (query-served) can grow. The owner rejected slicing the *governing
  text a role follows* ("doesn't smell right") — that harder move is locality-dependent and set aside.
- **"Report to the tool, not the owner":** size/measurement is for the tool to enforce mechanically (refuse/flag over-limit),
  never a report the owner babysits. Silence is the enemy because it defeats *mechanical* enforcement.
- The "subject registry" was my term for elevating an existing index to the authoritative subject→home map; it does not
  exist today; its enforcement is *structural* (1:1, home-exists, size), never semantic.

## The build-plan-of-purposes model (first thread; grounds in build-plan-purposes-27nov.md)
A round carries one **purpose** = the focus-set its jobs take on, across one or more rounds, until a **completion condition
ARCH judges** (the condition also states rigorously whether ending the purpose closes the tranche — purpose and tranche are
orthogonal layers). An ordered **build plan** of purposes; default when exhausted; ARCH and jobs read only the current focus.
The tool tracks per-module properties (unmet requirements, flaws, changed providers, special reason). A conversions-only
round isn't notice-free — it's free of *attending* to anything but conversion; surfaced work carries to a later round.

## What is open, awaiting the owner's word
1. **Remove the over-conservative rules** — `conservative-rules-audit-29nov.md` is the candidate list (6 groups; Group 1
   "cannot tell → broadest set" is the scale killer). He will **draft the removal decision**; present/support it.
2. **The build-plan model** — brainstorming; not committed. Reflected in the admin-tool review doc A1/A2/B1.
3. **The decision-folding / single-home design** — agreed in principle; not yet designed concretely or decided.
4. **The administrator tool overall** — T1/T2 and the 28 opportunities (owner's review doc, `admin-tool-27nov/state.md`) —
   his picks still open.

## Next step
Continue the design conversation with the owner from here. When he decides, fold each decision carefully (single-home,
no contradiction) into design/build as a real change on his marked word. Keep the whole thing subtractive where possible —
the biggest scale win is *removing* conservatism, not adding machinery.
