# The development control panel (the dashboard, D1) — the owner's widget set (1 Dec 2026, PROCESS #33)

The owner's message to PROCESS, 1 Dec 2026 (conversation, not a marked decision — captured here as the grounds for the
dashboard's design; he defines what he wants to see and do, the AI decides the technical realisation):

> One element of the new admin tool discussion was the design and use of an interactive development "control panel" that
> the owner can use to monitor and configure product development. Widgets the single page display would include those that
> enable
> - Development running/halted
> - Status: product name; tranche/round identifiers; job slot max/count; count of jobs run/yet to run in current round;
>   round purpose; jobs focus; etc
> - purpose/focus management: current purpose/focus; next purposes

This is the dashboard **D1** of the committed records-store design (`admin-tool-design-30nov.md` §2, §9 Stage D: "the
dashboard (D1), rendered by the coordinator from the store"). The message makes D1's widget set concrete and adds an
**interactive / configure** dimension beyond pure display. It does not change any approved decision; it fleshes out a
component already in the build, to be built at Stage D and refined with him.

## The widgets, mapped to what the store already derives

A single page, rendered by the coordinator from the state service (design part 4 §1: the coordinator renders; the tool
derives; every judgment stays with the AI). Nothing here is a new gate.

| Widget | Source in the store (already built or planned) |
|---|---|
| Development running / halted | the `stop` record / `stop.set`/`stop.lift` events (A5 reads it); "running" = no stop stands |
| Product name | the product (the service is one DO per product; `base(cfg).product`) |
| Tranche / round identifiers | the `round` record (`scope.tranche`, round number) — folded in the service |
| Job slot max / count | the slot number (`slots.set` / process.json) and slots in use (`round.slots`, `mergeQueue`) |
| Jobs run / yet to run this round | `moduleStates` / `roundDone` over the jobs (open, finished, blocked, has-work) |
| Round purpose; jobs focus | the charter (`charter.set`: kind + words) and the build plan's current purpose (A1/A2) |
| Purpose/focus management: current + next purposes | the build plan (A2) held in the store; the tool advances it when ARCH judges a condition met |

Most of these are the **read-only reports** (brief, merge-queue, plan, anomalies — Stage B) gathered onto one page; the
dashboard is their presentation layer, so it rides naturally after Stage B and with Stage D.

## The one real design question: "configure", not just "monitor"

The owner says the panel lets him **configure** development, not only watch it. Two of the widgets are controls, not
displays:

1. **Running / halted.** A toggle here is the owner's stop/lift. Today a stop is the owner's marked word typed to the
   coordinator, which writes the `stop` record (design part 4 §10; part 1 §4 — the permission checker refuses a *relayed*
   standing-note write, so the instruction must be typed in the coordinator's own session). A panel button is a new
   surface for that same act. **Open:** how a click on a hosted page becomes the owner's authenticated instruction without
   going around "the owner decides by words typed to a role". Least-disruptive first reading: the panel **surfaces** the
   state and the exact step (as his standing page already does), and the act itself stays a typed word — i.e. monitor on
   the panel, configure by the existing typed route — until a safe authenticated-write path is designed. Not built blind.
2. **Purpose/focus management (set/reorder next purposes).** The build plan of purposes is the owner's decision (option B,
   1 Dec; a process change = his marked word). The panel can **display** the current and next purposes and make editing
   them easy to express, but changing the plan stays his decision. Same open question as (1): a panel edit must become his
   authenticated marked word, not a session acting on a page's say-so (CLAUDE.md: only his typed "Decision:"/"Instruction:"
   counts; a relayed consent is refused).

So: the **display** half of the panel is pure value and rides with Stages B/D of the approved build, nothing new to decide.
The **configure** half needs a small design piece — how an owner action on the page becomes his authenticated decision —
which I will design and put to him (with options, "no change / typed-route-only" among them) before building any write
control. Flagged, not assumed.

## Where it sits in the build

- Stage B builds the read-only reports the panel composes (`brief`, `merge-queue`, `plan`, `anomalies`, sizes).
- Stage D builds the dashboard page (D1) that gathers them, with the widget set above as its spec.
- The configure-half design question is a separate small piece, surfaced to the owner before any write control is built.
- The build plan of purposes' hold/advance (which feeds "round purpose / current + next purposes") rides with facet 1's
  operational store, as already recorded.
