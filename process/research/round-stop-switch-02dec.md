# The round boundary and the scheduled round-stop switch (option B, 2 Dec)

The owner's marked word, 2 Dec (PROCESS #48's session), exactly: **"Decision: B now, then a true one-click switch as
part of the configure-half design"**. This grounds the build. Read with `control-panel-01dec.md` (the configure-half) and the
requirements register (R4.4, R5.1).

## What he asked for
> "I should have the ability [to] click a switch in the dashboard to stop development when it gets to the end of a specific
> round." And, on opening a round: "I'm not suggesting that opening a round should require my approval."

So: ARCH opens rounds itself (no owner approval); the owner gets a dashboard switch that schedules **his** stop to take effect
at the end of a round he names.

## Why hand-authoring the round record is the weak spot
Today the round record (`tranche`, `round`, `scope`, `modules`, `walks`) is mostly tool-written already — `modules` by every
`next-job`/`open` (`write(states)`), `walks` by `walk open`. Only the **tranche identity, the round number and the scope** are
hand-authored by ARCH via `state write round`, and there is **no start time**, so "the end of round N" is not a boundary the
tool can act on and the "this round" counts cannot be round-scoped (R4.4). Fixing the boundary at the source also fixes R4.4.

## The design — three blocks

**Block 1 — a tool command to open a round (`round open`), ARCH runs it, no owner approval.** It makes the round a
tool-stamped boundary: it increments `round.round`, stamps `round.since = now` (ISO), recomputes `modules` (moduleStates), and
preserves `tranche` + `scope`. `round open --tranche <name>` opens a new tranche's first round (round 1), scope preserved or
set from `--scope-from <file>`. This ends hand-authoring of the boundary and gives R4.4 an exact round window (the dashboard
already reads `round.since`; shipped #48, PR 573). The GitHub-path and service-path both write the round record, so the command
writes through the record store either way; it is one judged act (ARCH's), gated by nothing new.

**Block 2 — a scheduled round-stop, enforced at the boundary.** A **standing-note** kind (owner's standing choices already
live in `standing-notes` — slot-number, held-merge, module-first): `{ kind: 'stop-after-round', round: N, words, written }`,
written by the coordinator from the owner's marked instruction. Enforcement is at the round boundary, i.e. in `round open`:
when ARCH opens the round after N (advancing past N) and a `stop-after-round` note names M ≤ the round being left, the tool does
**not** open the next round — it writes the `stop` record (the owner's stop, armed with the note's words), ends the note, and
declines, logging "the owner's scheduled stop at the end of round M; development stopped." A defensive check in `next-job`
arms it too if the round is already past M. From then it is an ordinary stop: every gate (`stopGate`) honours it, the dashboard
shows halted, and the resume control lifts it (R5.1). This adds no new gate on product work — it is the owner's own stop,
scheduled to a boundary, authorised by his marked Decision (rule 2's "or they changed with his explicit approval").

**Block 3 — the switch (surface-and-type, B).** The dashboard view surfaces the current round number and any pending
`stop-after-round` note; the panel adds a control: pick a round N (default the current round), click → composes
"Instruction: stop <product> at the end of round N." (and a clear control when one is pending). Consistent with every control
today — one click shows the words, the owner sends them, nothing acts on its own.

**C (deferred) — a true one-click switch.** Same control, but the click writes the note directly (a real authenticated write),
which needs the configure-half authentication design first (how a click is proven to be the owner's marked word). The owner
chose "B now, then … C as part of the configure-half design", so C waits for that design — and once built, the same mechanism
upgrades the halt/resume/slot controls from surface-and-type to real clicks.

## Scope / what stays out
No reducer change (the note and stop are records, not events — no REDUCER_VERSION bump, no refold). The scope of a tranche is
left exactly as ARCH sets it (this does not reconcile the GitHub round-record scope with the service charter/plan — R10.2 is a
separate thread). The round-open command does not gate on the owner's stop beyond the scheduled-stop arming (opening/advancing a
round is administration, like the non-job merges of PROCESS #45's stop-gate fix).

## Folds (governing documents, this feature)
- Design part 3 §2/§1 (a round is opened by the tool with its start stamped; the round boundary) and part 2 §3 (the round
  record carries `since`); part 4 §10 (the owner's stop may be scheduled to a round's end — the `stop-after-round` note).
- Build text 1b (the new `round open` command), build text 5 §2 (the round record gains `since`; the `stop-after-round`
  standing-note kind and what ends it).
- Decision record `design-decisions-3.md`: a new entry with his exact words above + the index line.

## Staging (PROCESS #48)
- **2a** — block 1 (`round open` + `since`) + the decision record + the design/build-text folds for the command + tests.
  Independently valuable (R4.4 exact; ends hand-authoring). Tool-only; no deploy needed (no view change).
- **2b** — blocks 2 + 3 (the `stop-after-round` note + enforcement + the switch) + the dashboard surfacing (views.mjs →
  Worker deploy) + part 4 §10 fold + tests. If context runs low, hand 2b over with this note as the spec.
