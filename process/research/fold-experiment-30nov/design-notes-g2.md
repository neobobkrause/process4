# Design map/audit NOTES — parts 3, 4, 5 (G2)

Experiment: fold-experiment-30nov. Companion to `design-map-g2.md` and `design-audit-g2.md`.

## Byte sizes (my parts)

| File | Part/sections | Bytes | Lines |
|---|---|---|---|
| `03-tranche-rounds-walks-and-release.md` | 3 §§2–3 | 3,893 | 35 |
| `03b-the-tranche-and-release.md` | 3 §§1, 4–8 | 6,780 | 46 |
| `04-roles-and-sessions.md` | 4 §§4, 8, 10, 11 | 10,900 | 64 |
| `04b-roles-and-refresh.md` | 4 §§1–3, 5, 7, 9 | 10,353 | 78 |
| `04c-root-and-the-watcher.md` | 4 §6 | 2,006 | 16 |
| `05-reading-and-documents.md` | 5 §§1, 2, 6 | 1,935 | 29 |
| `05b-records-of-decisions.md` | 5 §5 | 1,024 | 13 |
| `05c-short-texts-two-documents.md` | 5 §§3, 4 | 1,791 | 18 |
| **Total** | parts 3, 4, 5 | **38,682** | **299** |

Part 3 = 10,673 B; part 4 = 23,259 B (the bulk); part 5 = 4,750 B.

## Counts

- Distinct rules mapped: **121** (31 part 3, 69 part 4, 21 part 5).
- Single-home status: `once` ~98; `rep-in-G2` 14 rows across duplicate clusters D1–D7; `maybe-outside` 13 rows (home in a
  part outside 3/4/5, named for cross-check).
- DUPLICATEs: **1 true** (D1, research-index), **2 restatement/parallel** (D2 naming-a-role within part 4; D3 "one writer"
  across two record families), **4 general+detail / related-facet** clusters (D4 starting-text size; D5 refresh fill-level;
  D6 wake-removal; D7 handover-before-refresh).
- CONTRADICTIONs within my parts: **0**. NEEDS-OWNER items: **0**.
- STALE design passages: **0**.
- Design-vs-record mismatches: **1** (M1 — `design-decisions-2.md` "A job's tests" point 4 lags the 29 Nov Group 4 fold;
  the design is current; the record is stale).

## Redundancy judgment — how much of my parts is truly recoverable

**Low.** Parts 3/4/5 are already well single-homed. Of 38,682 bytes, the genuinely recoverable intra-design duplication is
on the order of **one to three sentences (~300–600 bytes)** — essentially D1 (the research-index rule stated fully in both
04b §3 and 05c §3; one could carry only the lane-first-research clause and point to the other) and the small overlap in D2
(the "sessions name roles" phrase restated in 04 §11, already cross-referenced to 04 §4).

Everything else that looks repeated is **not** recoverable without loss:
- **General rule + role-specific instance** (D6 wake-removal, D7 handover-before-refresh, and the ARCH-duty echoes —
  "ARCH makes the dev deployment / writes the tranche report" appear in both the role definition 04b §1 and the operational
  sections 03 §3 / 03b §5). The instances carry extra, true detail; folding them away would remove behaviour, not words.
- **Distinct facets of one subject** (D4 the starting-text rule as figure / counting method / enforcement nature; D5 the
  refresh fill-level as behaviour in 04b §5 and figure in the part 5 §2 table). Each facet sits in its natural home and is
  cross-referenced.
- **Parallel invariants for different objects** (D3 "one writer" for shared-state records vs decision records; "no history"
  echoes). Each statement is locally needed.
- **Glossary vs body** — part 0 §6 "Words used" defines the roles, slot, tranche, round, walk, etc., that part 4 §1 then
  describes operationally. This is cross-part and intentional (several `maybe-outside` rows: 4.21, 4.32), not recoverable.

The larger redundancy is the **design-vs-record restatement** the A1 group already mapped on the record side: the record
restates design rules in each entry's "rule as it now stands." Within the *design* document itself (my parts), that is by
design and minimal — the design states the rule once and the record keeps the dated words (part 0 §1; part 5 §5; part 5 §4
"kept up to date… in the same step"). So for an apples-to-apples size comparison, parts 3/4/5 have little slack to remove:
they are near their folded floor already. The one concrete trim worth a reviewer's eye is D1.

**Caveat on the `maybe-outside` rows (13):** these are rules whose primary home looks to be part 0/1/2/6/7/8 and that
appear here as references or restatements (e.g. 3.3 version-move → part 6 §7; 3.27 release keys/token → part 1 §2; 4.30
the tool → part 6 §5; 4.53/4.54 PROCESS-find/refresh → part 6 §6-7; 4.32 role definitions → part 0 §6). Whether any is a
true cross-part DUPLICATE can only be settled once the groups covering parts 0, 1, 2, 6, 7, 8 report. I have named each by
rule so that cross-check is a lookup, not a re-read; I did not assert a cross-part duplicate, per the hard rule.

## Effort

- Read in full: my 8 design files (parts 3, 4, 5); `design/00-index.md`; `process/decisions-index.md`; all three decision
  records (`design-decisions.md`, `-2.md`, `-3.md`) in full, to check staleness against every dated decision touching my
  parts (fold of 29 Nov, PROCESS-archive / write-budget / admin-tool / velocity of 30 Nov, depth/job-reading of 27 Nov,
  walks/refresh/lanes of 20–22 Nov).
- Read for format alignment: a peer record-side output (`records-map-dd1.md`).
- Tool calls: ~5 reads + 2 bash (listing, byte/line sizes) + 3 writes. No writes outside the experiment folder; no commits,
  pushes, PRs, or p4-tool runs; no owner words edited.
- Scope honoured: mapped+audited parts 3/4/5 only; cross-checked the index and record targetedly rather than wholesale.
