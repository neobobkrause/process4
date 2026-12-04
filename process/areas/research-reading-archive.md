# Archive: `research-reading.md`

Archived entries of `research-reading.md` (resolved or superseded), moved here by `p4 doc archive`; read on demand.

**ARCH's reading load and why it grows (4 Dec)** — `arch-reading-04dec/` (README first; a-anatomy, b-growth, c-effect): the owner's
deep dive. A start costs ARCH 34–48% of its handover budget (process texts ~57K tokens, product record + full state ~55–63K,
unbounded); 53% of its process texts are routine, 18% event-only, 29% others'/tool; +3,650 B/day, crosses 175,000 ~7 Dec;
reading is not the slowness; half the refreshes are version moves; the fill gauge lags (#53 auto-compacted). RESOLVED —
"Decision: O1, O2, O3 and O4" (4 Dec); dd4 entry. O1–O3 in PR 622, O4 (the restatement/history cleanup) beside it. **RESOLVED.**

**ARCH reading set over the max** — `reading-set-arch-over-01dec.md`: the C3 sizes report caught ARCH's always-read set at
178,441 B, over the 175,000 max (organic design growth, no single revertible bloat). A full worker scan found the texts tight
(~174 B safely trimmable vs 3,071 needed), so the fix is structural — read build/02c (the coding standard, "a reference") when
needed, not always. **APPLIED** (`reading-sets.json` arch note); arch now 161,055 (92%). The reference precedent feeds the next
thread. **RESOLVED.**

**The handoff set vs. read-as-needed, given the admin tool** — `reading-handoff-admin-tool-01dec.md`: the owner asked (1 Dec)
whether the admin tool's impact on what is read in full at start vs. referred as needed was fully considered. Part decided
(record behind the tool, query-served; the governing text a role *follows* not sliced — "doesn't smell right"; ARCH's 02c as a
reference). The gap: the store/dashboard removing live state from the initial handoff and the handover records, and **PROCESS's
own read-in-full set at 99%** (reads all of design/) vs. the coming design fold. **Options ready, surfaced to the owner
1 Dec:** A no change; **B (recommended)** whole-file reference-reading on demand via the map (bounded always-read core +
reference set; new canon lands in the reference set; the sizes gate measures the core — the ongoing scale-control means;
not the slicing he set aside), **B2** PROCESS also moves to core+reference; C discipline-only. His marked word (changes
design part 5). The admin-tool fold should be written the chosen way. Also specifies **preparing any canon for
the change** (one home per subject, whole-file units under the max, the map, length headers, a per-role
core/reference split, "know when to pull" pointers, the folding gate) — process4's is most ready; a product's
is a one-time fold/split pass that fits onboarding. Non-blocking. **RESOLVED:** B2, `decisions/reading-model.md`.

- **30 Nov** — required-run scoping as a one-slow-test carve-out (`test-selection-30nov.md`, above). The fold/map experiment
  (`fold-experiment-30nov/`, `experiment-conclusion-30nov.md` first) — A1+A2 COMPLETE: the design is at its folded floor
  (~1–2 KB recoverable of 143 KB); the real redundancy/staleness lives in the decision record's and glossary's restatement
  engines; A3 skipped, the current design kept authoritative, the defect fixes applied (PR 466, by #29). Its conclusion §3
  feeds the records-store governing-document facet (the admin-tool live thread, above). **RESOLVED.**
