# Audit: over-conservative rules in Process4 (29 Nov 2026, PROCESS #22)

At the owner's instruction (29 Nov, this session): "study the rule set, look for that [the 'every earlier module' rule]
and all other overly conservative rules, and present them to me so that I can draft a real decision to get rid of them."

Five workers read the whole rule set in parallel — design parts 0–3 and 4–10, the build texts (tool/forms/coding
standard, and walks/records/means), and the starting texts — with one lens, the owner's principle: **"caution is a cost,
paid only against a measured failure or your word."** Flag any check, gate, refusal, broad notification, retest, or extra
work justified by a *hypothetical* rather than a measured failure or his word; and anything that *catches* a condition
pre-emptively that could instead surface as a natural test failure and be diagnosed. The accepted trade (his, this
session): let the rare genuine miss surface as a test failure and diagnose it then; minimize the bite (stabilize
foundational interfaces, reverse-index, batch), don't pre-empt it.

Design-level quotes are verified against the text (I read the design in full at start). Build-text command/section
specifics are from the audit, to confirm when drafting the change. Not flagged: the owner's guardrails (approvals,
forbidden commands, GitHub settings, secrets, branch protections), the two refusals he approved (part 2 §6), the notice
*core* he decided (retest users on a real domain/range change), one-writer-per-record (measured lost-write),
refresh-at-fill and watchdog wakes (measured compaction/death), loop bounds, and the partial-walk/no-regression design
(which encodes his anti-caution principle).

## Group 1 — "cannot tell → the broadest set" (THE scale killer; cost grows with product size)

This family is what halted civicsmith (the 199-module notice, whole-module retests). Every instance converts *uncertainty*
into *global reach*. Fix (one principle covering all): act on the **actual** dependents only; where the tool can't tell,
resolve it or confine the uncertainty to the specific unresolved place — never default to everyone/whole/all.

- "a place outside the standard … may refer to **every earlier** [module]" — design 2 §7 (tool rule 2); build 1b
  cmds 18/28 (`mayRefer *`); build 5c §6. **[the one he named]**
- a told job's `related` tests collapse to the **whole module** when the tool can't follow / no uses file / a mock or
  package — design 2 §6; build 1 §5 step 5, cmd 24.
- test selection: an unresolved import makes the **whole test file** related — design 2 §7; build 5c §7.
- a notice too large for the job block collapses to `whole` → **whole-module tests** — build 5b §5.
- "no scope, or one naming another tranche, counts **every requirement**" — build 5 §2.
- means closure: "where the language does not decide which piece is meant, **every candidate** is in" — design 2 §7;
  build 5c §6.
- a deep module naming no walk area → walk **all its transitive users** ("can pull in most of the product") — build 3b §2.

## Group 2 — deliberate over-detection / notify-when-nothing-changed (beyond his own "only stated types or bounds tell")

Fix: detect and notify only an actual domain/range change; drop the "to be safe, over-detect" asymmetry.

- "The tool may find a change in an **equivalent rewrite**, never miss one in a different one" — design 2 §7 (deliberate
  false positives; cascades downstream).
- notify on **any** provider code/test change for outside-standard places & mocks, "**whether or not an item changed**" —
  design 2 §7 point 3; build 2b §6; build 5c §6.
- retest on a **package/host version bump** — design 2 §7 point 4 (contradicts his "test prerequisites … do not" tell).
- a **late notice voids the pass** → full retest before merge, even if it touches nothing this module uses — build 1b
  cmd 6; build 5b §5.

## Group 3 — GitHub-throughput caution below the real limit (cost grows with job count)

Fix: obey GitHub's **measured** rate-limit responses with backoff (already done); drop the pre-emptive margins that
throttle below the ceiling.

- a forced **1-minute gap between merges** — build 1 §3.
- static **per-role ~95% shares**; a role waits though the global budget has room — build 1 §3; design 6 §3.
- a secondary-limit refusal **freezes all writes on the machine** — build 1 §3.
- 1-second write spacing; a request that would wait >30 min **fails** — build 1 §3.
- merge waits on the **full transitive closure** of providers' open jobs; no-uses-file → wait on **all** imports — build
  1b cmd 6 (the *direct*-provider wait is his decision, part 2 §8; the transitive + no-file extension is the over-reach).

## Group 4 — "catch it in advance" instead of let-fail-and-diagnose

Fix: drop the anticipatory step; diagnose when a test actually fails.

- a replacement session "first works out **why the corrections were made, so as to foresee the others**" — design 4 §10
  **[the clearest catch-in-advance]**.
- **replace the session** on a failure count (assumes the session, not the code, is at fault) — design 4 §10.
- **manual re-walk** of "what no step covers," per area, every round — walking-session.md rule 2.
- the **internal walk** re-confirming build-matches-Screens as a second layer over job tests — design 3 §2; arch.md;
  walking-session.md **[his call — the external walk is the less-reducible one]**.
- account-switch **one-for-one verification sweep** guarding a risk the text itself argues away — build 6 §5.
- **redeploy fresh** (remove + deploy + seed) every round — build 3b §5.

## Group 5 — coding-standard bans on safe constructs the analyzer can't yet read (per-job friction)

Fix: allow the construct; if the tool can't analyze it, that's the tool's gap, not a ban — safety surfaces at its use/test.

- R13: a value someone "**could** confuse" must have its own named type — build 2c (textbook "could").
- R20: bans conditional/mapped/indexed-access/template-literal types and `infer` — build 2c.
- R19: narrowing only on a `const` or never-assigned param — build 2c.
- R10: bans `@overload` and product `.d.ts` — build 2c.
- R16 / S4: pre-emptive cast and caught-error guards — build 2c.
- R21: no top-level timer/listener/server/worker — build 2c.
- R22: no assertion on real elapsed time — build 2c.

## Group 6 — process-internal gates/notifications (lower cost)

- lane "**answers no question until** its research is recorded" — design 4b §3; lane.md rule 2.
- PROCESS "**record research before you propose**" — process.md rule 3 (partly redundant with the no-change default, rule 6).
- "**every** unexplained stop reported to PROCESS during trial" — design 4 §10 (self-dated to end after trial).
- **three refusals stop a session; replace on a refusal** — design 6 §4 (the design *itself*, 6e §8, flags the
  permission-checker working rules as first to re-examine).
- **settle the design before building on it** — arch.md rule 1.
- lower still: lane double-live refusal, wake-cleanup-on-archive, ROOT fetch-or-stop, the locked state issue.

## His-call (flagged, not clearly conservatism)

- **install + update confirmed before a public release** — design 3 §6 / 1 §2 (a release can't be let-fail; his domain).
- **external-walker count starts at 1** — build 3b §5 (cites "the owner's caution"; a velocity cap he may want higher).

## The one honest caveat

Removing the Group 1–2 fallbacks carries the residual risk he already accepted: a genuine hidden dependency in an
unconverted/unanalyzable place could be missed until a test fails. Caught downstream by the provider's own interface
tests, the user's next job, and the walks. Certain huge cost now vs. bounded rare cost caught later — his principle takes
the trade. Several Group-1 items bite mainly *unconverted* modules; the fix is "don't tell-everyone even then."
