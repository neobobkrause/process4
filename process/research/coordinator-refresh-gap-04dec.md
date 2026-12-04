# The coordinator-refresh gap (civicsmith coordinator #33 reached 76% fill unrefreshed)

PROCESS #63, 4 December 2026. Research recorded before proposing (design part 6 §7; rule 3).

## The measured instance

The owner raised this (~22:30Z, 4 Dec) with a screenshot of civicsmith **coordinator #33**
(`session_018Bhceg238WrLLxZAeyJXuJ`) showing **Context 76%** — well past the 50% refresh threshold —
still running, not refreshed. His question to PROCESS: "Why wasn't the coordinator refreshed?"

Evidence from the coordinator's own transcript (`list_events`, result events):
- It was in a tight **drain-monitoring loop**: repeated panel re-renders, waiting on ARCH status for
  ai-accounts (1990)/events (1965), waiting for the first merge. Accumulated cost ~$67–73.
- At 22:31Z, after the owner **nudged it directly** (event origin `human`), it replied:
  *"Done — you were right to call it. I've run the proper coordinator refresh"* (gen 33→34, handover
  saved, **asked ROOT to start #34**, archive self), and **admitted: *"I'd let this run well past
  where I should have handed off."*** So the rule was known; it simply never fired on its own.

The immediate instance is **already resolved**: the owner's nudge triggered the proper refresh; ROOT is
starting coordinator #34 from the handover. The drain is progressing (ai-accounts + acquisition merged).

## The mechanism, as the governing documents stand (facts, with citations)

1. **Threshold = 50% fill** (design/05-reading-and-documents.md:25; process/decisions/refresh.md:3). 76% is well past.
2. **The rule is present and correct** in the coordinator's starting text — starting_texts/coordinator.md:31,
   Rule 9: refresh "At the first natural pause after your context reaches 50 percent … rewrite your handover
   record, then ask ROOT for a refresh." Fallback for "where you cannot read it" included.
3. **No concrete fill-read is wired into the rule.** The only concrete method anywhere is design prose —
   design/07-harness-claude-code.md:23: read fill as `list_events` on your own session summing
   `input_tokens` + `cache_read_input_tokens` + `cache_creation_input_tokens` over the context window
   (explicitly **not** `get_session`'s `context_usage`, which lags and can read 0). It is not a `p4`
   command and not restated in the starting text's rule. So a role must both remember to measure and know how.
4. **No external watchdog reads fill.** ROOT's hourly safety-net wake catches only **stopped / non-answering**
   sessions (design/04b:9; starting_texts/root.md:31-32) — it never reads fill. The control panel surfaces
   render **age**, anomalies and role-holders, **not** any role's fill (process/decisions/panel-age.md:3-9).
5. **Unexercised.** The starting texts incl. Rule 9 are marked unproven (design/10-open-and-unproven.md:24);
   refresh-at-fill is a trial assumption that "breaks if it fails" (build/04-the-trial.md:71), never rehearsed;
   no requirement in the register guarantees fill-detection or on-time refresh.

## Diagnosis

A **measured process gap**, not a wording defect. Refresh of a live role is **single-point** — it depends
entirely on the role self-noticing its fill cross 50% at a natural pause. The failure is **systematic for
monitoring-loop roles** (a coordinator babysitting a drain, the watcher): they have many "natural pauses"
but stay busy, so "standing by" gets rationalised as not-a-handoff-moment and the fill is never measured.
There is **no backstop**: only the owner noticing caught it. Compaction (lost context) is the real risk past
~95% fill, so an unrefreshed monitoring-loop role is a live hazard, not cosmetic.

## Options put to the owner (rule 1; "no change" always included; rule 2: correct what is broken, add no new gate/stop)

- **A — No change.** Treat as a one-off execution lapse; the role self-corrected. (Weak: measured + systematic;
  relied on the owner as the catch.)
- **B — Wire the measurement into the rule (root cause).** Edit Rule 9 in each long-lived role's starting text
  so a natural pause *requires* reading fill by the design-07 method before choosing to continue — correcting an
  incomplete instruction (names a threshold, never makes the role measure). Editing an existing rule, not adding one.
- **C — A fill backstop in an existing watchdog.** Extend ROOT's existing hourly net (which already exists to
  replace sessions that should hand off) to also flag/replace a running role past the threshold. Most robust
  (independent check); closest to "new mechanism" — needs care against rule 2.
- **D — Surface role fill on the control panel** (readout only; panel-age.md precedent: "a correction of a
  readout; none adds a test, gate, review or stop"). Makes the human catch reliable; still human-dependent.

Recommendation leaning **B (+ D as a cheap readout backstop)**: B removes the root cause with no new gate;
D makes a missed self-refresh visible without adding process friction. Awaiting the owner's marked decision.
