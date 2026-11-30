# Notes — design audit, group 1 (parts 0, 1; part 2 §1–5, §9)

Built 30 Nov 2026.

## Counts

- **Rule-subjects inventoried (excluding the glossary, term by term):** ~74
  - Part 0 §1–5 (structural/meta): 12
  - Part 1 `01-` §6 (principles): 8; §7 (weakness table): 1 table / 10 rows
  - Part 1 `01b-` §1–5: ~25
  - Part 2 `02-` §1–4: ~19 (incl. the 8-step job lifecycle as one)
  - Part 2 `02b-` §5, §9: 9
- **Glossary entries (00 §6):** ~41 terms. Of these, **9 RESTATE an operative rule/figure/
  quote/definitional apparatus** whose home is a part (defects); the rest are pure definitions
  or def-plus-pointer (legitimate single-home).
- **Part 2 §6–8:** NOT recounted here — 33 clauses (C1–C33), folded earlier
  (`clone-part2-notice.md`).

- **DUPLICATE:** 10 asserted (DUP-1…DUP-10) — 9 glossary-restates-a-part + 1 intra-section
  (02 §3). Plus 4 weaker overlaps flagged-not-asserted, and ~8 cross-group candidates named.
- **CONTRADICTION:** 0 asserted (intra-design); 0 RESOLVED-BY-LATEST; 1 design-vs-record
  tension carried as MISMATCH-1 (NEEDS-OWNER lean).
- **STALE:** 0 asserted against the 29–30 Nov fold (the fold touched none of my sections; the
  velocity principle matches the 30 Nov text verbatim). 1 MISMATCH flagged (two-products vs
  "one product at a time", 30 Nov).

## Byte sizes of my parts

| File | Bytes | Note |
|---|---|---|
| `00-index.md` (§1–6) | 12,248 | ~half is the §6 glossary |
| `01-purpose-owner-and-decisions.md` (§6–7) | 4,659 | |
| `01b-purpose-and-the-owner.md` (§1–5) | 7,544 | |
| `02-…notice.md` §1–4 (lines 1–46) | 6,347 | my inventory portion |
| `02-…notice.md` §6–8 (lines 47–144) | 24,378 | folded earlier — excluded from my inventory |
| `02b-slots-and-other-changes.md` (§5, §9) | 2,616 | |
| **My inventoried total (excl. 02 §6–8)** | **33,414** | |
| (Whole 02- file counted instead) | (57,792 total) | for reference |

## Redundancy judgment — how much is truly recoverable by folding

**Low, and concentrated almost entirely in the 00 §6 glossary.** My parts are, with that one
exception, disciplined single-home text held together by explicit cross-references, not
restatement. This is the opposite of the decision-record disease the sibling stage found.

- **Truly redundant (recoverable by folding):** the ~9 glossary entries that carry an
  operative rule/figure/quote verbatim (DUP-1…DUP-9) — *Slot* "Eight by default…", *Module*
  "a module may use only modules before it", *The owner* "the AI decides everything
  technical…", the *Interface…Conversion* block duplicating §7, *Architecture bug*, *Standing
  page*, *Mechanical edit*, *Deploy token*, *Worker*. Folding these to pure pointers
  ("Slot: room for one job to run; its default and counting are in part 2 §5") would remove the
  restatement without losing a rule. **Estimated recoverable: a few hundred bytes to ~1 KB** —
  roughly **1–3% of the group's ~33 KB**, and under ~1% of the whole design. Small in bytes,
  but it is the clearest *kind-of* redundancy (a rule stated twice), so worth folding on
  principle even though the payoff is modest. One further intra-section fold (DUP-10, the 02 §3
  job-files step vs bullet) is tiny.

- **General-rule-plus-detail / distinct facets (NOT foldable):**
  - The **§7 weakness table** vs the **§6 principles** and their home rules — an *intended*
    dual layer (DD3's Development-velocity entry says so explicitly: "a working principle in
    design part 1, section 6, and a known weakness in section 7"). Each weakness row is a
    sign+response operationalization that points to its home; collapsing it would lose the
    "what the session does when the sign appears" content.
  - Owner **quotes placed at the operative rule** (e.g. the domain/range quote at §7, "a job
    writes its own tests" at 02 §3, the plain-words quote at 01b §5) with a plain-language
    pointer elsewhere — the quote has one home; the pointer is not a duplicate.
  - The **glossary's pure definitions and def-plus-pointer entries** (~32 of 41) — a
    words-used section is a legitimate design element; every role reads the design in full, and
    a central definition aids that. Removing it wholesale would hurt, not help.
  - **Cross-references** ("(section 6)", "(part 3, section 5)") that look like repeats are the
    design *avoiding* repetition — e.g. part 3 §5 points to 02 §2 for the dropped-tranche rule;
    §6 points to §9 for the required run; 01b §2 and part 3 §6 share the signing-keys rule by
    reference, not by restatement.

**Bottom line for the apples-to-apples size comparison:** parts 0/1/2 §1–5,§9 are already close
to single-home. An updated design would shrink this group only marginally (the glossary
rule-restatements), unlike the decision record where restatement drove the bulk and the
staleness. The one substantive thing for the owner is not a size issue but MISMATCH-1
(two-products vs one-product-at-a-time).

## Effort

- **~14 tool calls:** full reads of my five files (00, 01, 01b, 02, 02b); the two folded §6–8
  artifacts (clone + trace); `decisions-index.md`; the DD3 fold entry (the governing 29–30 Nov
  decision) and the Development-velocity / GitHub-write-budget entries; one sibling record-stage
  set (map/audit/notes DD2) for format; ~4 targeted greps (fold design-locations, verbatim
  duplicate confirmation, the marked-words / edit-a-file / records rules, the two-product
  phrase) and one byte-split.
- **Cross-checks were targeted, not wholesale:** I read part 3 in full (it is the nearest
  neighbour and the home of several glossary-pointed rules) and grepped parts 4/5/6 for named
  candidates rather than reading them; §6–8 reused the folded artifacts.
- **Confidence:** high on the 10 duplicates (9 verbatim/near-verbatim, confirmed by grep) and
  on "no fold-driven STALE in my sections" (the fold's own change-list excludes them). Medium
  on MISMATCH-1's weight; I deliberately did not assert it as a hard supersession.
- **Model/reasoning effort:** moderate — ~175k tokens of budget consumed; one neighbour part
  read in full, the rest grep-targeted.
