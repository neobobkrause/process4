# Notes — counts, size, effort — `design-decisions-3.md`

## File
- File audited: `process/design-decisions-3.md`
- Byte size: **23,640 bytes** (238 lines). Well under the 60,000-byte single-text maximum the file's own header
  cites (part 5, section 2); this is the newest and still-growing record file.

## Subject count
- **5 subjects**, each a single home entry:
  1. The over-conservative-rules fold (Groups 1–6) — L11–80
  2. Development velocity — L82–116
  3. Archiving a superseded PROCESS session — L118–133
  4. The GitHub write budget: one product-wide allowance — L135–157
  5. The administrator tool — its store and its architecture — L159–239

## Defect counts (this file)
- **STALE: 3** (S1 fold Group 3 per-product-config wording vs design 06 §3 + 30 Nov decision; S2 orphaned
  citation "part 2 §7 point 4" — minor/flagged; S3 admin-tool A5/C3 gates vs design 06c §5 L10 — flagged,
  entry declares the gap). Note: S1 shares its root with C1 (same text, two lenses); if counted as one issue,
  the distinct stale-only items are S2 and S3.
- **CONTRADICTION: 1** (C1 — RESOLVED-BY-LATEST: fold Group 3's G3b sub-item dropped by the 30 Nov GitHub write
  budget entry; un-folded in the fold entry). **NEEDS-OWNER contradictions: 0.**
- **DUPLICATE: 0** (within this file; and no cross-file subject duplication for the 5 subjects).

- Distinct underlying issues: **3** (C1/S1 = one issue; S2; S3), one of which (C1/S1) is a genuine un-folded
  in-file supersession and the other two are a minor stale citation and a declared-pending design update.

## Cross-file items noted (not defects of this file; for the dd2/build-text auditors)
- Fold Group 5's R-ban lifts (R19/R13/R21) point to dd2 "What the check refuses," but those R-rules live in build
  text 2c; the dd2 subject pointer is imprecise.
- Fold Group 3's "per-product process-config value" is absent from dd2 "GitHub's limits" (consistent with the later
  30 Nov rule, not with Group 3).
- Index title (L47) vs file heading (L159) for subject #5 differ slightly ("(Cloudflare)…(the in-between capable
  design)" vs none).

## Method / effort
- Read in full: `design-decisions-3.md` (target); `decisions-index.md`; `design/00-index.md`.
- Read targetedly in the design: `06c-the-tool.md`, `06-….md` (§3, §7), `06d-…md` (§7), `02-…md` (§6–8),
  `02b-…md` (§9), `04-…md` (§10), `04b-…md` (§5, §7), `01-…md` (§6, §7), `06b-the-approvals.md`.
- Cross-checked other records targetedly: dd2 "What the check refuses" (L157–197) and "GitHub's limits" (L574–),
  plus `### Subject:` header listing of dd2; grep of dd2 and dd.md for all five subject titles (no matches →
  no cross-file duplication).
- Verbatim discipline: every owner quote and entry quote copied unedited; no NEEDS-OWNER item resolved; no defect
  fixed.
- Effort: **~1.0 PROCESS-worker-session** (one bounded research pass: ~14 tool calls — 1 target read, 2 index
  reads, 7 design reads, ~4 cross-check greps/reads — plus the three output files). No writes outside
  `process/research/fold-experiment-30nov/`.
