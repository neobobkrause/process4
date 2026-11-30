# Fold experiment — defects register (deferred fixes)

The owner's instruction (30 Nov 2026): keep track of defects the experiment finds, but **make no edit to
the live canon until the experiment is complete.** Whether we adopt the modern mapped design or keep the
current one, these fixes (and any others found) are applied at that decision point. This file is the running
list. Each entry: what is wrong, where, the correct state, and whether it needs the owner or is a clean
record-maintenance fold.

## Record-staleness defects (verified against the live files)

These are decision-record entries whose "rule as it now stands" was left un-folded after a later decision
changed it — the design was updated, the record was not. All three are **record-maintenance folds**, not
owner questions: the owner already decided the superseding rule (the 29 Nov over-conservative-rules fold).
His exact dated words stay; only the derived "rule as it now stands" is brought current.

1. **Merge wait — "and theirs in turn".** `process/design-decisions-2.md` line 60 ("The round…", item 2)
   still reads "…read at the tranche's newest commit and at the job's head, **and theirs in turn**". The
   29 Nov Group-3 fold narrowed the merge wait to **direct providers** ("not theirs in turn"); the design
   (part 2 §8, line 141) is already current. Fix: fold the DD2 entry to "direct providers … not theirs in
   turn." Latest decision: 29 Nov (Group 1–6 adoption).

2. **Package/host version bump — "a real change of version tells".** `design-decisions-2.md` lines 251–252
   ("Who a change tells", item 7) still says "a real change of version tells as point 4 says (decision 1-A)".
   The 29 Nov Group-2 fold **removed** the auto-notify on a package/host version bump (owner: "package/host
   retest removed"). The design slice does not carry the version-tells rule. Fix: fold DD2 item 7 to "a
   package/host version bump auto-notifies no one; the exposure is caught at the using module's next job, the
   walks, and the release-time install and update." Latest decision: 29 Nov.

3. **Failed-run count — "block at the fifth".** `design-decisions-2.md` line 110 ("A job's tests…", item 4)
   still says "the count that brings a fresh session (the third failed run) and a block (the fifth)". The
   29 Nov Group-4 fold set **blocked at the third failed run, no fresh-session retry and no fifth-run
   threshold**; the design (part 4 §10) is already current. Fix: fold DD2 item 4 to match. Latest decision:
   29 Nov.

## Other findings (non-defects, noted for the fold)

- **No-stated-type constant, mild under-spec.** Design 02 §6–§8 does not spell out that a constant with *no*
  stated type has its value as its type (so a change to it is a stated-type change and tells), though the
  record does (`design-decisions-2.md` line 326). Not a contradiction — both passages can be true — but the
  modern clone should state it once, explicitly, in its home. (Source: fold-experiment contradictions.md,
  "Examined and found NOT a contradiction".)

## A1 — decision-record audit (30 Nov)

**Summary.** The whole decision record was mapped and audited (41 subjects: dd1 20, dd2 16, dd3 5).
**Single-home holds** — each subject has one entry, no cross-file duplication (only minor consistent
overlaps, below). The record is *not* bloated by restated duplicates of itself. The disease is
**staleness**: entries whose "rule as it now stands" were left un-folded after a later decision changed the
design. **0 needs-owner contradictions** — every conflict has a clear later-dated winner. Almost all
staleness traces to the 29–30 Nov over-conservative-rules fold updating the design but not the record (and
sometimes not the build texts).

**Key design insight.** The record *deliberately restates* each design rule ("the rule as it now stands",
design part 5 §5), and that restatement is the main staleness source — a second copy of the rule that drifts
from the design home. Rigorous single-home *across artifacts* would have the record keep the owner's exact
words + reasons + a *reference* to the design home, not restate the rule — removing this staleness class
entirely. (A process-design question for the records-store/map work.)

**New record-maintenance folds (apply at the decision point; these are clean, not owner questions):**
- dd2 #4: "A job's tests" point 3 — "where the tool cannot follow a told module's code … that module's whole
  tests run" is stale (Group-1 Rule 2: now the import graph; the no-uses-file branch is defensive-only).
- dd3 #1 (also the one real contradiction, RESOLVED-BY-LATEST): Group-3 wording (dd3 L42) "the per-role
  shares a per-product process-config value" was superseded by the 30 Nov write-budget decision (G3b dropped,
  one product at a time) but left un-folded in the same file.
- dd1 #1: preamble (dd1 L9) says the record is "kept in two files" — three files now exist.
- dd1 #2: heading "Claude accounts, the environment's settings, and an account switch" (dd1 L437) lacks
  "(idle compaction off among them)" that the index carries; the body already absorbed idle compaction.
- dd3 #2: Group-2's citation "design part 2, section 7, point 4" (dd3) is orphaned — point 4 now reads a
  different rule. Minor citation fix (pre-removal numbering unconfirmed).

**Tied to deferred Rule 4 (NOT a free cleanup — rides with the records store):**
- dd2 #5/#6: two entries still say an oversized notice "runs the whole module's tests" (Group-1 Rule 4: now
  spills across comments). Rule 4 is deferred to the records store, and build text 05b §5 still has the old
  wording — so this reconciles with the records-store work, not at the fold.

**Declared-pending (NOT cleanup — awaits the admin-tool build):**
- dd3 #3: the admin-tool entry says the A5/C3 gates are "in the committed design," but design 06c §5 still
  says the tool "refuses no work for size." The entry itself states the operating text is intentionally not
  updated until the tool is built. Reconciles when the tool is built.

**Surface to the owner (uncertain / may be your call):**
- dd1 #3: entry 15 says idle-compaction option B "stays open with him," but design 10 §1 lists only one open
  item. Is option B still open, or closed?
- dd1 model name: entry 11 names the measurement model "claude-opus-5-5" (this session runs claude-opus-4-8);
  the design names no model, so it cannot be checked against the design — confirm the intended model.

**Minor single-home tidies (consistent; low priority):** dd1's "find live PROCESS in the product's roles
record; cross-repo read refused" rule appears in entries 6 and 7 (consistent). A few further overlaps were
flagged across dd2/dd3, none asserted as true duplicates.

## A2 — design-side map + audit (30 Nov)

Whole design mapped+audited in three groups (g1 parts 0–2; g2 parts 3–5; g3 parts 6–10). **The design is at
its folded floor** — total recoverable intra-design redundancy is ~1–2 KB out of 143 KB (g2 ~300–600 B; g3
~one sentence; g1 ~1–3% of 33 KB, concentrated below). 0 intra-design contradictions. The staleness lives in
the *record*, not the design (the design leads; the record lags) — consistent with A1.

**Defects / fixes for the decision point:**
- **Glossary restatement engine (design 00 §6).** 9 of ~41 glossary entries RESTATE an operative rule/figure
  verbatim whose home is a part — Slot ("Eight by default…" ↔ 02b §5, verbatim), Module ("may use only
  modules before it" ↔ 02 §1), "the AI decides everything technical…" (↔ 01b §1), the Interface/domain/range/
  Conversion block (↔ §7), Architecture-bug, Standing page, Mechanical edit, Deploy token, Worker. Same cure
  as the record: the glossary should *define the term and point to the home*, not restate the rule — removing
  this redundancy and its drift risk. (The rest of the glossary is legitimate pure definitions/pointers.)
- **D1 (g2): one true intra-design duplicate** — the "research through an index" rule stated in full in both
  design 04b §3 and 05c §3. Fold to one home + a pointer.
- **Dangling cross-ref (g3): design 06 §3 says the live write-pool is "deferred to the records store (part
  10)," but "records store" appears nowhere else in design/ and part 10 has no such item.** Fix the pointer
  when the records store is designed.
- **Minor: per-file "Length: N lines" headers are off by ~1** in several design files (mechanical fix).

**RESOLVED (the one owner question the experiment surfaced):**
- **Two products at once vs one at a time.** Design 02b §5 provides a per-product slot *share* for two products
  at once ("Unproven: two products have never run at once"); the 30 Nov write-budget decision is "one product
  at a time" and dropped the per-product *write*-share. **Owner's decision (30 Nov, direction): KEEP the
  two-product slot provision as latent capability.** No change to 02b §5. (Not a defect.)

**The authoritative design.** Owner's decision (30 Nov, direction): keep the current design as authoritative
(not replace it with a generated clone). Therefore the stale-entry fixes above are GO — applied to the live
canon at this decision point, no longer deferred. (PROCESS #29's first task.)

See `experiment-conclusion-30nov.md` for the overall conclusion, the apples-to-apples size answer, and the
records-store design considerations.

## Still to come (only on the owner's word)

A3 (generate the whole updated design for an apples-to-apples size number) — now likely confirmatory, since
A1+A2 measured the recoverable redundancy directly. Nothing here is applied to the live canon until the
adopt-vs-keep decision.
