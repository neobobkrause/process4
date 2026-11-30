# Finalizing the admin-tool architecture: store, hooks, and the T1/in-between/T2 choice (30 Nov 2026, PROCESS #27)

Written as PROCESS #27 took up the tool work. Grounds: the owner's direction below; `admin-tool-27nov/` parts D
(synthesis), L (recommendation), M (full set), plus three workers' build-readiness checks (architecture + the prototype,
which was run: 20/20 tests pass; the store/Cloudflare/hooks state; the evidence base). Nothing here is decided; the choice
is the owner's.

## The owner's direction (30 Nov, conversation, unmarked — his exact words)
- "First off, I think we resolved that the store would be Cloudflare."
- "the use of hooks need to be very carefully considered. 'Stop hooks held sessions against a stop' is only one
  manifestation of problems related to hooks that were experienced in earlier process versions. The implications and
  consequences of the use of hooks need to be fully considered before being committed for use by the admin tool."
- "In real life, active development of a workflow at the scale of civicsmith involves an almost continuous series of
  architectural and design decisions driven by an evolving canon of requirements. As unmet requirements, flaws, and
  contradictions between requirements and existing code are identified, clarifying questions are raised, new requirements
  are identified and existing requirements refined, new flaws identified, and interfaces sometimes changed. The
  requirements of the admin tool include providing an efficient and reliable supporting role in this activity."
- "Our most immediate focus now is to find and choose the tool architecture and design able to overcome the Claude
  shortcomings that we've identified."
- "I seem to recall that T2 is more capable, but that there were also real questions about its functional reliability and
  efficiency relative to T1. Now we need to finalize the choice (or something in between T1 and T2) to identify a
  load-bearing design."

## Status from the record (checked, not recalled)
- **Store was left OPEN, not resolved.** Synthesis §4: "No option is chosen here." L: Cloudflare (E1) is "not load-bearing
  for the recommended [minimal] set, whose writes fit GitHub"; it "becomes needed if B1's ledger, D1 and D3 grow" (the
  prototype's whole-state snapshot reached 1.17 MB, which no 65,536-char GitHub comment can hold). So Cloudflare is the store
  the **capable** design needs, and it also solves cross-repository reads (a structural win). → ask the owner once whether to
  record Cloudflare as his store decision.
- **His T1/T2 recollection is accurate as of 27 Nov,** and two of his moves now retire much of it (below).
- **Hooks:** proven only in nested headless runs; unproven in Process4's real cloud sessions; process3 recorded measured
  harm (Stop hooks "held sessions against your stop"; hooks "vanished after a resume"). His direction: exclude from the
  committed design until their implications are fully considered.

## The Claude shortcomings the choice must overcome (from t3 study, status study, the weakness table)
1. Acting/reporting from memory instead of a read of the system (ARCH's drift; unchecked claims).
2. Intent/direction lost across refreshes and handovers ("conversions only" never bound; autopilot "with little regard for
   goals and directions").
3. Context-capacity limits → unreadable state (89,773-byte round record; 43 KB handovers) → scanning, not reading.
4. Not noticing what did not happen (case-checker waited ~6 h; 99 owed notices lived only in a handover).
5. Judgment drift (ARCH chose next work, widened scope ~4×) — only partly tool-addressable; the tool surfaces a mismatch,
   the judgment stays with AI.

## How the three architectures map to overcoming them
- **T1 (read-only reports over GitHub/records).** Overcomes 1, 3, 4 well — by *reading and reporting* (brief, "what didn't
  happen", merge queue, sizes). Does NOT overcome 2 (it only *displays* intent; a session can ignore it — held by text) and
  does not prevent 5. Highest reliability (reads only, fails safe: a wrong report is caught by reading the system, rule V).
  Biggest efficiency win is here (the brief shrinks the 89 KB/43 KB reads). Failure-driven: its core answers recorded,
  repeated, costly failures.
- **Full T2 (reports + binding control + the F-group + dashboard, on a store).** Adds the part that overcomes 2 and dents 5:
  a charter that *binds* the work handed out to intent, a stop *obeyed* by commands, Y ending merge starvation, the
  dashboard he wants. More capable — but binding adds functional-reliability surface (a wrong binding *actively misdirects*,
  unlike a wrong report; more code to keep right; store + checker-on-new-host) and per-operation write overhead.
- **In between (the load-bearing target).** T1's reports PLUS the few *failure-driven* binding functions (A1 charter, B5
  merge-queue-with-Y, B6 owed notices) PLUS the F-group bookkeeping and the dashboard the owner wants — on Cloudflare, **no
  hooks**, binding designed **fail-safe**, and the genuine gates (A5 stop-obeyed, C3 sizes) only on his explicit word.

## What his two moves change in the reliability/efficiency picture
- **Cloudflare store (his call)** removes T2's GitHub-side reliability/efficiency concerns: the 65,536-char comment limit,
  the silent lost-write race, and the account write-budget pressure. The prototype already proved the store *mechanics*
  (append-log + fold, idempotency, 200 concurrent writers no loss, single-writer atomicity, version refold, ~90 KB record,
  bounded brief) — on Miniflare. Still unproven: the real Cloudflare deploy and the permission checker on the new host
  (needs a trial; process3-probes has no ROOT on this account yet).
- **Excluding hooks (his direction)** removes the single biggest reliability hazard. "Called at defined points" is then held
  by text (sessions call the tool at the lifecycle points their starting texts name) — which is how the whole process
  already works; B4 "what didn't happen" is the backstop that catches a missed call.
- **What remains as T2's genuine reliability question:** the inherent "a binding function that is wrong actively misdirects"
  class. Mitigation: keep binding functions few and failure-driven; design them **fail-safe** (when the tool cannot be
  sure, it does not block/redirect — e.g. Y is three-valued and does not force on "unknown"); backstop with B4 + rule V.

## The continuous-churn requirement (his 3rd point)
The tool must efficiently and reliably support the ongoing flow of architectural/design decisions over an evolving canon of
requirements. Mapped: the charter + build plan (A1/A2) hold direction across the churn; the brief (C1) gives current state
without rereading bloated records; the notice ledger (B6/B9) and flaw placement/holds (B7/B12) carry the churn's work items
without whole-record hand-rewrites that silently drop entries; "what didn't happen" (B4) catches stalls. Judgment stays with
AI (where a flaw belongs, interface decisions, clarifying questions, plain words to the owner) — the tool supports, does not
decide (design part 4 §1; M "what stays with AI").

## Recommendation
Finalize on the **in-between capable design**: reports + the failure-driven binding functions + the F-group + the dashboard,
on **Cloudflare**, **no hooks** (held by text as today), binding **fail-safe**, gates only on his explicit word. It overcomes
all five shortcomings (2 and part of 5 only reached by binding), while his Cloudflare + no-hooks moves and the prototype
retire most of T2's reliability/efficiency questions; the residual (real Cloudflare deploy, checker-on-new-host) is proved by
a staged trial, not asserted.

## To ask him
1. Record Cloudflare as his store decision? (the record had it open.)
2. Confirm the architecture direction (the in-between capable design, no hooks)?

## Next, on his word
- Produce the concrete load-bearing design doc: exactly which functions are in/out under Cloudflare + no-hooks; the fail-safe
  binding design; the records + store schema; what a Cloudflare + process3-probes trial must prove before it is load-bearing.
- Tee up a dedicated study of hooks' implications and consequences, as its own research, before any hooks use is committed.
