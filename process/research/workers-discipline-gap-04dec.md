# The workers-by-default discipline isn't binding (owner observed repeated under-delegation)

PROCESS #63, 4 December 2026. Research recorded before proposing (design part 6 §7; rule 3).
Companion to coordinator-refresh-gap-04dec.md — same class of flaw.

## The measured instance

The owner observed (4 Dec, this session and "again" across sessions) that PROCESS sessions keep doing
research/multi-file reading directly instead of delegating to workers — filling their own context, losing
parallelism, and becoming less responsive. He had to remind #62 (4 Dec) and now #63. He asks whether the
recent workers change is flawed. (#63 itself read design/04b and did deploy-verification reading directly
before being reminded — a live instance.)

## The mechanism, as the governing documents stand (facts, with citations)

1. **The decision** — process/decisions/workers.md: "Decision: W2" (owner, 4 Dec 2026, PROCESS #60). Requires
   PROCESS/ARCH/lanes to "give to background workers **by default** … any research, survey, multi-file reading,
   transcript or log analysis, investigation and triage that **would add much to their own context**" (keeping
   start read, a text they change, decisions, and words to the owner). Its own "Why" measured past misses by
   hand in hindsight (e.g. "civicsmith ARCH #53 started 0 workers in 227 tool uses").
2. **Starting-text wording** — in ALL THREE texts (starting_texts/process.md:22, arch.md:14, lane.md:18) it is a
   **bullet under "Acts you may take"**, phrased as a permission ("Start workers inside yourself, by default
   for…"). It is **not a numbered rule**, and in arch.md it is only the tail of a shared bullet.
3. **Not trigger-bound.** No sign fires at the decision point; there is no "before any multi-file read /
   investigation, delegate unless…". The only self-qualifier is the judgment "by default … that would add much
   to context." The one trigger-shaped place in the canon (design/01:25 weaknesses row) fires only on an
   **over-max/truncated** read — a different situation.
4. **No measurement or backstop.** Nothing in tool/, build/, design/, the register, or design/10 counts or
   catches under-delegation.

## Diagnosis — same class as the refresh gap, but weaker

Both are self-discipline rules with no backstop. But they differ in degree, which matters for the fix:
- **Refresh** (coordinator/arch/lane Rule 9) IS trigger-bound ("at the first natural pause after 50% fill")
  but its trigger depends on a fill-read that is not wired into the rule (only design/07 prose), and has no
  external backstop.
- **Workers** is weaker still: a bare *permission* in "Acts you may take", **not even a numbered rule or a
  trigger** — so a focused session has nothing cueing it at the moment it starts reading directly.

Crucially, **Process4 already has the mechanism to make a discipline bind** and uses it everywhere else:
(a) tool gates (the stop gate, the discipline-gate caps, required `p4 self-test`, the permission checker); and
(b) concrete **sign → action** triggers — the entire §7 "Known weaknesses of AI sessions" table
(design/01-purpose-owner-and-decisions.md:18-34) is built as Weakness | Sign | What the session does, and the
50%-refresh rule follows the same shape. The workers discipline was filed as a §6 working *principle* + a
permission bullet, skipping the very pattern the process relies on for behaviours it actually wants performed.

## Options put to the owner (considered together with the refresh gap; rule 1; "no change" included; rule 2: correct, add no new gate/stop)

The design-native fix for BOTH is the §7 weaknesses table (sign → action), which adds no gate on product work:

- **Workers — add a §7 weakness row** (and reshape the three starting-text bullets to match): Sign = "about to
  read several files, a transcript/log, or run an investigation/drafting that isn't a few lines or a fast,
  safety-critical check"; Action = "give it to a worker, parallel where independent; keep only the start read,
  a text you change, decisions, and words to the owner." Turns the bare permission into a trigger-bound duty.
- **Refresh — wire the fill-read into Rule 9** (name the design/07 method in the rule, or add a §7 row), and
  optionally a backstop (ROOT's hourly net reads fill; and/or the panel shows role fill).
- **No change** on either (weak: both measured and recurring).

Recommendation: one combined change — give workers a §7 sign→action row + align the starting-text bullets,
and wire the fill-read into the refresh rule + add the panel fill readout as a cheap backstop. All within the
existing mechanisms; no new gate or stop. Awaiting the owner's marked decision.
