# Fold experiment — report (tests / notice / interface slice)

A read-only inventory-and-contradiction pass over the most-iterated part of the Process4 canon:
`design/02-modules-jobs-tests-and-the-notice.md` §6–§8, and the decisions behind it. No canon was changed;
everything written is in this folder. Companion files: `inventory.md`, `contradictions.md`.

## Counts

**Clauses in the slice (§6–§8): 33** (`inventory.md` C1–C33) — 32 rules plus 1 pure status marker (C27, an
"Unproven" flag). By section: §6 ≈ 11 clauses (C1–C11), §7 ≈ 18 clauses (C12–C29), §8 ≈ 4 clauses (C30–C33).

**Distinct decisions behind them: 9 decision-record subjects**, 7 central and 2 tangential —
central: "A job's tests, the test record and the required check", "What the check refuses", "Who a change
tells", "How `notify` reads the product", "How a notice reaches a user", "The tool's reading of a product
under the standard" (all DD2), and "The over-conservative-rules fold (Groups 1–6)" (DD3); tangential: "The
round: slots, merge order…" and "The walks' five matters" (DD2). Within these sit **on the order of 30
distinct dated owner statements** (from the 14 Nov domain/range definition through the 29–30 Nov fold), the
single subject "Who a change tells" alone carrying ~16.

**Contradictions:**
- **RESOLVED-BY-LATEST: 4 notable** (`contradictions.md` #1–#4) — the merge wait ("and theirs in turn" vs
  direct providers), the package/host version bump, a conversion's telling, and the failed-run count. Of
  these, **3 are live record-staleness defects** (#1, #2, #4: the design is current, but a DD2 "rule as it
  now stands" was left un-folded after a later decision changed it) and **1 is already correctly folded** (#3,
  shown for completeness).
- **8 further reversals** checked and confirmed resolved **and** correctly folded out of the slice (listed in
  `contradictions.md`: accepting-more, "only stated types/bounds tell", the equivalent-rewrite "never miss"
  sentence, decision 3B, the GitHub-machine test run, the staged reading, whole-module-vs-related-tests,
  mock telling).
- **NEEDS-OWNER: 0.** Every conflict has a clear later winner by date. The live defects need a fold of the
  record, not a decision from the owner.

## Byte sizes

- **Design slice §6–§8** (`02-…md` lines 47–143): **24,378 bytes** (the whole file is 30,725 bytes, so the
  slice is ~79% of it; §5 and §9 live in `02b-…md`).
- **Decision entries read (the 7 central subjects): 43,087 bytes** — "Who a change tells" 15,386; "The fold"
  7,296; "A job's tests…" 5,095; "The tool's reading…" 4,084; "How a notice reaches a user" 3,915; "What the
  check refuses" 3,670; "How `notify` reads the product" 3,641.

## Redundancy / append-cruft (single-home vs repeated)

The redundancy is concentrated in **§7**, which is ~19 KB of the 24.4 KB slice. Repeated rules:
- "a conversion's merge tells no one" — stated 3× (lines 98, 111, 121).
- told-job "runs only the related/changed tests, nothing where no code runs" — 3× (lines 50, 118, 121; plus
  line 51 for the conversion).
- the domain/range definition — 3× (lines 63, 90, 92).
- the marked-bound-line rule — 4× (lines 78, 85, 90, 131).
- the **"Rules for the tool that finds the change" block (lines 127–134)** is largely a restatement of §7
  prose already stated once above it (rule 1 = line 94 / point 1; rule 2 = lines 94 and 111; rule 3 = lines
  78/85/90) — the clearest single lump of append-cruft in the slice.

**§6 and §8 are almost entirely single-home** (the only notable overlaps: "every requirement tested at the
interface" at lines 55 and 79; "a blocked job holds no one" at §8 line 141 and §3 line 35). **Rough measure:**
~25–35% of §7 restates material stated once elsewhere in the same section; across the whole slice, roughly
**20–25% is redundant/overlapping**, almost all of it in §7. This matches the brief's premise: the canon was
**appended** (new notice decisions tacked into §7 beside old ones) rather than **folded** into one home.

Two staleness defects also sit in the *record* rather than the design (contradictions #1, #2, #4): DD2 "rule
as it now stands" statements that a later decision (the 29 Nov fold) changed but did not rewrite in place.

## My effort (a real-world data point)

- **Files read substantively: 8** — `design/02-…md` (full, 30,725 B), `process/decisions-index.md` (3,367 B),
  `process/design-decisions-2.md` (full, 58,018 B), `process/design-decisions-3.md` (full, 23,640 B),
  `process/research/README.md` (5,440 B), `process/research/types-and-bounds-only-26nov.md` (6,286 B),
  `process/research/conversion-tells-no-one-26nov.md` (1,819 B), and a §9 extract from
  `design/02b-slots-and-other-changes.md` (~1.5 KB partial). **≈ 129 KB read**, not counting grep/sed output.
- **Tool calls: ~18** — ~13 read/search calls (Read, plus Bash greps/seds to measure sizes and locate
  clauses), 1 quote-location grep, 1 folder creation, and file writes.
- The decision record (the 3 DD files) totals **135,473 bytes**; I read all of DD2 and DD3 in full and the
  index of DD1, i.e. the slice's analysis required reading ~82 KB of the 135 KB record plus the 31 KB design
  file. The slice itself (24 KB) is small; the cost is in the **dispersed, appended decision trail** behind
  it — the 9 subjects are scattered across two record files and ~30 dated statements, several superseding
  earlier ones, which is what made locating the 4 contradictions the bulk of the work.
