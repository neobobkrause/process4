### Subject: The checks inventory — a duplicate size check, a fallback set maximum, a kept re-check, a stale sentence

**The rule as it now stands.** The 60,000-byte single-text maximum (design part 5 §2) is checked **once**, by `p4 sizes`
(`single-text-over-max`); `p4 doc check` no longer repeats it (the `size-over-max` finding is removed from `checkMap`; the
map still records `max_bytes`). The CI workflow runs both `p4 doc check --strict --base` and `p4 sizes --strict` on a
governing-text change, so a single text over the maximum is still refused on every ready pull request — by `sizes` alone.
A role's **budget** (`process/budgets.json`, which only the owner merges) is the operative ceiling on its start read; the
175,000-byte reading-set maximum (`reading-set-over-max`) is a **fallback** that fires only for a role with **no** budget,
so a budgeted role over 175,000 bytes reports `over-budget` alone, never both. The convenience re-check that `p4 ready`
runs before a job is marked ready is **kept unchanged**. Build text 1 §6's description of the required run now reads
`p4 doc check --strict --base`, matching the workflow. Folded: `tool/lib/govdoc.mjs` (the `size-over-max` push removed) and
`tool/lib/sizes.mjs` (`measureSizes` loads the budgets before the set and product loops and suppresses the fallback for a
budgeted role); build text 7 §4 (the doc-check finding list), build text 1 §6, design part 5 §2.

**Why.** PROCESS #61's checks inventory (the Process4 "checks inventory" page, slug `1c4cb672-884e-48ea-a2b7-c75f092e31f1`)
found that when a governing text changes the single-text size limit was reported **twice** — once by `doc check`
(`size-over-max`) and once by `sizes` (`single-text-over-max`) — and that the 175,000-byte reading-set maximum was shadowed
by the per-role budgets (every live role carries a budget below it), so a role over budget was flagged by both gates. These
redundancies only ever double-reported in the rare over-size case; neither was a bug, only untidiness (told the owner).
Removing a duplicate check and a shadowed ceiling, and correcting a stale sentence, takes away nothing the requirements rest
on and adds no test, gate, review or stop (design rule 2): the single-text maximum and the per-role budgets both still hold,
each enforced once. The pre-ready re-check was examined and kept — it catches a stale test record cheaply before a job is
offered for merge.

**The owner's words.** On the Process4 "checks inventory" page (his owner-only page; each comment there is his typed
decision), 4 December 2026 — on "One size limit is checked twice in the same run": "Decision: remove the duplicate size
check"; on "A fallback ceiling now shadowed by the per-role budgets": "Decision: as recommended"; on "A convenience
re-check before a job is marked ready": "Decision: as recommended" (keep it, no change); on "One stale sentence in a build
text": "Decision: just fox it."
