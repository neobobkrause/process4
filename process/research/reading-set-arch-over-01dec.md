# ARCH's reading set over the 175,000-byte maximum (PROCESS #35, 1 Dec 2026)

## The fault (measured)
`p4 sizes` flags: **ARCH's reading set = 178,441 bytes across 23 files, over the 175,000-byte set maximum** (design part 5 §2). A set over the maximum risks a session scanning rather than reading in full — the weakness the limit guards against (part 1 §7, "A long text is scanned or searched, not read"). The C3 sizes GATE is not yet built, so nothing currently *refuses* the over-size change; the report is the measure.

Also near (not over, no action owed now): PROCESS set 171,734 (98%); single texts `design-decisions-2.md` 58,592 (98%) and `design-decisions.md` 56,365 (94%) near the 60,000 single-text max (a separate tidy: new subjects → dd3).

## Why it grew (no single revertible bloat)
starting_texts/00-index.md §2 recorded ARCH at 167,439 bytes (its hand-kept figure, now stale — `p4 sizes` is authoritative). The set crept past the limit through many small, legitimate additions across files since that record:
- design/01 +~1,149 (development-velocity / prototyping-discipline fold, #447/8ee08ad)
- design/02 +~1,346; design/06 +~993; build/02c +~1,055; design/00 +496; and 03/03b/04/04b and others by tens each; the build-plan-of-purposes additions (188e545) touched 00/02/03/03b/04.
The C&D reader-split (#447) had brought ARCH to ~167 KB; organic growth since pushed it over. No one commit is bloat to revert.

## Can it be trimmed away? No — the texts are tight (verified)
A worker read all 23 ARCH files in full hunting the three trimmable categories (history/narration forbidden by §1; restatement of a cross-referenced rule; pure verbosity), honoring all forbidden-to-lose categories (rules, nuances, quoted owner's words, "(part X §Y)" pointers, Unproven:/Open: markers, Length: headers). Findings:
- **High confidence, unambiguously safe: ~174 bytes** — four historical-provenance tags only: in design/02 two "(the owner's Group 1-6 fold)" tags (~50 B), in build/02c the R19 "no longer lists… fold" sentence (~66 B) and the R21 "(…fold lifted the timer part…)" parenthetical (~58 B). Pure history, §1 forbids it; the rules stand without them.
- **Lower confidence, marginal: ~100 bytes** — two overlapping clauses in design/06 §3 (budget), with a real risk of dropping a distinct per-product claim; not worth the risk.
- Deliberately NOT cut: repeated owner quotes (forbidden), the glossary's domain/range/means definitions (point to and clarify the §7 primary site), the three "a conversion's merge tells no one" statements (each a different local claim), build/03↔03b self-contained-file header convention, the known-weaknesses table rows (each operational).

**Verdict: well under the 3,071-byte overage; the governing set is rule-dense throughout.** The overage cannot be absorbed by redundancy. (Two earlier glossary tidies in design/00-index.md — "Build plan and purpose", "Process config" — recover only ~370 B and were reverted to be re-applied with the chosen fix.)

## The options (for the owner at PROCESS — a process change: what a role reads)
1. **Recommended — ARCH reads the coding standard (build/02c, 17,148 B) as a reference it consults when it needs it, not in its always-read set.** Grounds: build/README already calls 02c "a reference"; part 5 §3 allows reading reference material "when a question needs it" (as PROCESS reads the build texts). ARCH decides interfaces from the *concepts* in design/02 §7 (domain/range/means — kept), not the detailed code-form rules S1–R22 (which govern how JOBS write code and how the TOOL finds uses); ARCH's one direct use of 02c is the facility-list format (§10), read when it updates the facility list — exactly reference-when-needed. Effect: ARCH's always-read set drops to ~161 KB — durable margin; no information lost (ARCH reads 02c in full when a question needs it, meeting part 5 §1); it is *removal* of a reading, not a new gate (rule 2 ok); reversible. Zero immediate impact (no product building: civicsmith halted, process3-probes has no ROOT). Implementation: update `process/reading-sets.json`, `starting_texts/00-index.md` §2/§45, design/00-index §45 wording, and `starting_texts/arch.md` (point ARCH to consult 02c), plus remove the ~174 B history tags. One governing-doc PR via the fold workflow.
2. **No change** — accept ARCH's set ~2% over for now (nothing refuses it yet; it re-trips on further growth). Always available.

(Raising the 175,000 maximum is NOT offered — it is a measured limit, and build text 7 §4: "held or shrunk by the writer, never raised to make room.")

## Decision rule applied
Pure trimming confirmed insufficient (~174 B available vs 3,071 B needed). The clean fix changes what a role reads — a process change the owner decides (rules 1/10; part 5 §3; part 6 §7). Therefore surfaced to the owner with options, recommendation 1, non-blocking. Not over-asking: a genuine new measured fault with a real structural choice he has not previously decided.
