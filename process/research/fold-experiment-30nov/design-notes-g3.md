# Notes — counts, sizes, redundancy judgment, effort — design parts 6–10 (group G3)

## Files audited (bytes / lines, measured)

| File | Part · sections | Bytes | Lines |
|---|---|---|---|
| `06-rules-permissions-and-changing-the-process.md` | 6 · §§1,3,4,6 | 4,054 | 30 |
| `06b-the-approvals.md` | 6 · §2 | 3,355 | 19 |
| `06c-the-tool.md` | 6 · §5 | 3,040 | 15 |
| `06d-changing-the-process.md` | 6 · §7 | 4,272 | 24 |
| `06e-process4-develops-itself.md` | 6 · §8 | 2,150 | 15 |
| `07-harness-claude-code.md` | 7 · §§1,2 | 5,148 | 49 |
| `07b-unproven-acts-settings.md` | 7 · §§3,4,5 | 7,630 | 45 |
| `08-harness-codex.md` | 8 · §§1–3 | 4,469 | 52 |
| `09-hosting-cloudflare.md` | 9 · §§1–3 | 2,075 | 28 |
| `10-open-and-unproven.md` | 10 · §§1–6 | 10,553 | 102 |
| **Total (group G3)** | | **46,746** | **379** |

Each individual file is well under the 60,000-byte single-text maximum (part 5 §2). Part 10 (10,553 B) is the
largest and is the gather-point.

## Subject / rule counts

- **Distinct rules/subjects mapped: 54** (see `design-map-g3.md`): part 6 = 31 (6.1a–6.8g), part 7 = 5, part 8 = 3,
  part 9 = 3, part 10 = 7 gather-groups (several covering 14–16 sub-items each).
- **Carrier rows** (part 7 §1 + part 8 §1 tables): ≈23 + ≈26 term rows — each a one-directional mapping of a
  neutral term, counted as two carrier homes (7.1, 8.1), not as separate rules.

## Defect counts (parts 6–10)

- **STALE: 1 substantive-but-pending + 1 minor** — S1 (`06c` §5 L10 vs the 30 Nov A5/C3 gate approval; the **known
  pending reconciliation**, owner already decided, design update declared-pending), and S2 (`06` §3 "records store
  (part 10)" dangling cross-ref; minor/flagged). No other stale passage: ten in-group passages re-checked against the
  latest dated decision, all current (listed in the audit).
- **CONTRADICTION: 0** within parts 6–10 (NEEDS-OWNER: 0; RESOLVED-BY-LATEST: 0). The `06c` §5 ↔ A5/C3 clash is
  design-vs-record and already owner-decided, so filed as S1 (pending), not as a contradiction. Four other candidate
  clashes checked and cleared (audit).
- **DUPLICATE: 0** true intra-group duplicates. One near-verbatim **within-part-10** repeat flagged ("nothing physical
  stops a session changing the process", `10` §3 + `10` §6, both gather sections) — judged intended (two lenses),
  noted for a possible future tightening.

**Distinct underlying issues in this group: 2** — S1 (the real one, already owner-decided and pending) and S2 (a
one-word cross-ref fix). Neither is a NEEDS-OWNER item for this audit.

## Redundancy judgment — how much of parts 6–10 is truly recoverable

**Recoverable redundancy in this group: effectively none.** This is the sharp contrast with the decision record (A1),
where restating design rules was the staleness engine. The repetition across parts 6–10 is almost entirely the
design's **deliberate, controlled structure**, not free duplication:

1. **Parts 7/8/9 are carriers by design** (`00-index` §1, §4): parts 1–6 state each rule in harness/host-neutral
   terms, and part 7 maps every term onto Claude Code, part 8 onto Codex, part 9 onto Cloudflare. Each carrier row
   *names* the neutral term and adds exactly the harness/host fact (the file, the API field, the account, the
   measured limit). This is a **one-directional lookup table**, not duplicated prose — removing a carrier row loses
   the mapping. Roughly the whole of part 7 §1 (≈23 rows), part 8 §1 (≈26 rows) and part 9 §1 (6 rows) is carrier
   content that *looks* like repetition of part 6/1–5 terms but is the intended mapping. **Not recoverable.**

2. **Part 10 is a gather by design** and says so (L5). Its §§1–4 restate items homed in parts 1–9, each with a
   back-pointer and a distinct lens (open / unproven / trial / risk). These are **intentional cross-references**, the
   case the brief flagged to watch for — and on inspection they are cross-references, not true duplicates. The single
   borderline item (the "nothing physical" sentence appearing in both `10` §3 and `10` §6) is the only place a future
   edit could save a line, and even there the two framings differ. **Near-zero recoverable.**

3. **Within parts 6a–6e**, the apparent repeats are **general-rule-plus-detail / distinct facets**: "held by text"
   (`06` §1) is the general limit, instantiated once each in `06c` §5 and `06d` §7; the forbidden-commands list is
   split cleanly into contents (`06` §3), custody/placement (`06b` §2), and carrier (`07`/`08`). No facet restates
   another's rule verbatim.

**So the design's staleness exposure is structurally different from the record's.** The record went stale because it
RESTATED design rules that then moved (A1's finding). The design's cross-part repetition is a **controlled mapping**
(neutral → carrier → gather) with single back-pointers, which localises drift: when a neutral rule changes, the
carrier rows and part-10 gather lines are the known, enumerable places to update, not scattered free copies. The only
live drift found is **one declared-pending reconciliation** (S1, `06c` §5 ↔ A5/C3) that the owner has already decided
and that the record itself marks as pending — i.e. the design is behaving as intended, waiting on the admin-tool
build, not silently stale. The one maintenance nit is the **dangling "records store (part 10)" pointer** (S2).

**Implication for the apples-to-apples size comparison:** parts 6–10 carry little fat that a fold could remove. The
carrier tables and the gather are load-bearing structure; shrinking them means changing the neutral/carrier/gather
architecture, not deleting duplicate rules. The recoverable bytes here are ~1 sentence (the S2 pointer and the one
`10` §3/§6 overlap) — in contrast to the record, where whole restated passages were recoverable.

## Method / effort

- **Read in full:** all ten in-group files (`06`, `06b`, `06c`, `06d`, `06e`, `07`, `07b`, `08`, `09`, `10`);
  `design/00-index.md`; `decisions-index.md`; `design-decisions-3.md` (full).
- **Read targetedly in the records:** dd1 "PROCESS: who starts it…", "A refused act…", "When a role is refreshed…",
  "Writing a lane's entry…", "Codex…", "The reading values…", "Onboarding and setting up a product", "Claude
  accounts, the environment's settings, and an account switch", "Publishing a release…", "Moving a product to a
  Process4 version"; dd2 "What the check refuses", "What PROCESS reads in full", "The limit on depth, and a fresh
  ROOT", "GitHub's limits"; all three records' `### Subject:` header listings.
- **Cross-check greps over `design/`:** "records store" (1 hit → S2), "only door" (2 hits → cross-check #1),
  "held by text" (4 hits → carrier mapping), "nothing physical" (3 files → the `10` §3/§6 flag). Byte/line sizes by
  `wc`.
- **Templates:** followed the format of the A1 record files (`records-map-dd3.md`, `records-audit-dd3.md`,
  `records-notes-dd3.md`).
- **Discipline:** every owner quote and design/record quote copied unedited; no NEEDS-OWNER item resolved; no defect
  fixed; no file touched outside `process/research/fold-experiment-30nov/`.
- **Effort:** ~1.0 PROCESS-worker-session — one bounded research pass: ~16 tool calls (10 in-group reads batched into
  2 turns, 1 index read, 1 full dd3 read, 4 targeted record reads, 2 grep/size passes) plus the three output files.
