# Fold experiment — clause trace for the folded clone (§6–§8)

For each inventory clause C1–C33: the home (heading) in `clone-part2-notice.md` where it now lives, and, if
it was a duplicate or had scattered statements, which repetitions/other clauses merged into that home. Then a
mechanical-check section. The clone preserves meaning exactly; this file proves nothing was lost, added, or
double-stated.

Record shorthand: **SLICE** = the original `design/02-modules-jobs-tests-and-the-notice.md` §6–§8. Line
numbers are the SLICE's.

---

## §6 — clauses C1–C11

| Clause | Home in clone | Duplicates/scattered statements merged in |
|---|---|---|
| **C1** The fixed test set | 6.1 | — (single-home in slice; carried verbatim) |
| **C2** When a test runs; scope the tool sets | 6.2 | The general rule "nothing where no running code changed" (slice lines 50, 51, 117, 121) is stated **once here**; the detailed told-job test *selection* stays in its own home (7.13, slice line 118) as general-rule-plus-detail, not a duplicate. |
| **C3** Tests run once; required run only reads the record | 6.3 | "one command of a session" (slice line 52 restatement) stated once here; the C3-specific "Unproven" flag kept (distinct from C27). |
| **C4** Non-job PR tested by ARCH's session, each module whole | 6.4 | — (single-home) |
| **C5** Test quality duty ("complete yet fast and efficient") | 6.5 | — (single-home). Owner phrase reproduced verbatim. |
| **C6** Structured comments and the tool can inform tests | 6.6 | — (single-home) |
| **C7** Every requirement tested at the interface | 6.7 | Stated once here; the slice's second mention (line 79) is **not** a duplicate — it is part of C14's "provider's own tests catch accidental meaning changes," which *refers back* to C7; C14 (7.3) keeps that distinct point and cross-refs 6.7. |
| **C8** Declared-uses-against-order check ("I think it has to check tests too") | 6.8 | "declared uses = the uses file" defined once in 7.7 and referenced here (slice re-defined it at line 94); the order-fault→blocked→ARCH path is stated once here (recurs at slice line 130 rule 2, kept distinct as the tool's *resolution mechanism* in 7.7). Owner quote verbatim. |
| **C9** Two further refusals, and no other | 6.9 | host-gap "cannot tell" stated here once (slice repeated it at line 94 inside C18; 7.7 states the uses-file "tells no one" fact, 6.9 states the refusal "cannot tell" — distinct facets, both kept). "properly identified and communicated" reproduced (echoes C5). |
| **C10** Tests and walk steps are product work | 6.10 | — (single-home) |
| **C11** Built files never committed | 6.11 | — (single-home) |

## §7 — clauses C12–C29

| Clause | Home in clone | Duplicates/scattered statements merged in |
|---|---|---|
| **C12** Notice not a test; domain/range/means/change-of-meaning | 7.1 | The owner's **domain/range definition** is stated **once here** (slice stated/echoed it 3× — lines 63, 90, 92). 7.5 and 7.6 now *use* the terms without redefining them. Owner quote verbatim (typos "it's" preserved). |
| **C13** Who knows an interface changes (table) | 7.2 | Table carried whole; the ARCH-names / job-declares split recurs in slice at 77–78, 90, 113 but each of those is a distinct downstream rule (C14, C16, C23) and is kept in its own home with the split referenced, not re-tabled. |
| **C14** How that knowledge reaches the tool | 7.3 | Carried whole; "provider's own tests at interface" points to 6.7 (not re-stated); the tool's add-named/declared–subtract-recorded mechanism stated once here and referenced from 7.5 and 7.12. |
| **C15** Items and their means | 7.4 | Carried whole; the "telling subset" (slice line 90) lives in C16 (7.5), the closure referenced again from C20 lives in 7.9 — both kept in their own homes. |
| **C16** What changes (what tells) | 7.5 | Carried whole with owner quote verbatim. Does **not** re-state the domain/range definition (now only in 7.1) or re-enumerate the means (now only in 7.4); it references them. Carries the current rules: "accepting more included" and a started program's start-args/streams tell (no superseded rule reintroduced). |
| **C17** Not a change | 7.6 | Carried whole; "insides only" also referenced by C23 (7.12) which keeps its own distinct `--same` content; describing-at-conversion also referenced by C25 (7.14). |
| **C18** The uses file | 7.7 | Carried whole. **Merged in: C28 rule 2** (place-outside-the-standard resolution — transitive providers, unresolved computed import; the only home of the DD3 Group-1 Rule-1 detail). "declared uses = uses file" defined here (dup from slice line 56 removed). |
| **C19** The coding standard | 7.8 | Carried whole. **Merged in: C28 rules 3, 4, 5, 6** (marked-bound-line + owner quote; comment-names-the-kind; call-by-name through the operations table; same-moment/same-version determinism) as the standard's mechanisms — these carry content found nowhere else in the slice. |
| **C20** Who is told (points 1–3) | 7.9 | Carried whole. **Merged in: C28 rule 1** ("users are found by reading their uses files" — a verbatim duplicate of this home's opening lookup; slice line 94 "a lookup with no user's code read"). "a conversion's merge sends none" stated here by reference to 7.14. Mock-telling current rule (Group 1-6 fold) carried. Owner quote verbatim. |
| **C21** When a change reaches a use, and exceptions | 7.10 | — (detailed reach rules appear once in the slice; carried whole, current narrowed preconditions intact) |
| **C22** Not telling the others is safe | 7.11 | Carried whole; "a conversion's merge tells no one" appears here by reference to its single home (7.14), not restated as a free-standing rule. |
| **C23** The insides only, and the `--same` record | 7.12 | Carried whole; overlaps with C17 (7.6, "insides only") and C16 (7.5, named/declared) resolved by reference — this home keeps the unique `--same`-record valve content and the "wrong record caught as accidental meaning change" rule. |
| **C24** What a told module / told job does | 7.13 | Carried whole. The told-job **scope** restates C2 (slice line 50) — the general scope rule lives in 6.2, the *detailed whole-test-file selection mechanism* (piece definition, import-chain reach) lives here; general-plus-detail, not duplication. The rerun rule (slice line 51) referenced to 6.3. |
| **C25** The conversion | 7.14 | Carried whole — **the single home of "a conversion's merge tells no one"** (slice stated it 3×: lines 98, 111, 121; 7.9 and 7.11 now reference it). "runs tests only where running code changed" kept here as the conversion's defining property (the general no-code-changed rule is in 6.2). "told of nothing before conversion merges" stated once (slice lines 98, 111). |
| **C26** When the module list changes | 7.15 | Carried whole; the module-list uses-file rewrite (overlap with slice line 94) lives in 7.7; this home keeps the moved/split/renamed and bare-name-change (mechanical edit) rules. |
| **C27** Unproven (status marker) | 7.16 | Carried verbatim as a status flag (distinct from the C3-specific "Unproven" in 6.3). |
| **C28** Rules for the tool that finds the change | **split across 7.7, 7.8, 7.9** | This is the slice's "largest redundant lump," but closer reading shows only **rule 1** is a true duplicate. Homes: **rule 1 → 7.9** (verbatim dup of the who-is-told lookup, folded away); **rule 2 → 7.7** (unique transitive-provider detail); **rules 3, 4, 5, 6 → 7.8** (unique coding-standard mechanisms; rule 3 carries a unique owner quote). See the flag below — dropping this whole block as "restatement" would have lost rules 3–6. |
| **C29** Which language reader the tool uses | 7.17 | — (single-home) |

## §8 — clauses C30–C33

| Clause | Home in clone | Duplicates/scattered statements merged in |
|---|---|---|
| **C30** ARCH decides the interface | 8.1 | — (single-home) |
| **C31** The merge wait | 8.2 | Carried with the **current** rule only — "direct providers … not theirs in turn" (contradiction #1 resolved; the superseded "and theirs in turn" is a record defect in DD2, **not** in the slice, so nothing to fold here). "A blocked job holds no one" kept once (it also appears at §3 line 35, outside the slice — not touched). |
| **C32** No multi-module merge but the mechanical edit | 8.3 | — (single-home) |
| **C33** Unachievable boundary is an architecture bug | 8.4 | — (single-home) |

---

## Clauses that could not be placed

**None.** All 33 (C1–C33) have a home. C28 is the only clause split across more than one home, and that split
is deliberate (one home per genuinely-distinct rule inside the slice's six-rule block); it is fully accounted
for above.

## Possible-but-uncertain merges — FLAGGED, not merged

Per the hard rule ("if unsure two statements mean the same thing, keep both and flag"), these were **not**
merged:

1. **C28 "Rules for the tool" vs the prose above it.** Stage 1 (`report.md`) called the whole six-rule block
   (slice lines 127–134) "largely a restatement … the clearest single lump of append-cruft." On a close
   read, only **rule 1** ("users found by reading uses files") is a true verbatim duplicate. **Rule 2**
   (transitive providers / unresolved computed import) is the sole home of the DD3 Group-1 Rule-1 detail;
   **rule 3** carries a unique owner quote ("If those words are changing…"); **rules 4, 5, 6**
   (comment-names-the-kind; call-by-name via the operations table; same-moment/same-version determinism)
   appear **nowhere else in the slice.** So 5 of the 6 were preserved (distributed to 7.7 and 7.8), and only
   rule 1 folded. **This is the single place where trusting stage 1's redundancy label would have dropped
   real rules** — exactly the failure mode the experiment tests for.
2. **C2 told-job scope (6.2) vs C24 told-job selection (7.13).** Both concern "the related tests for a told
   job." Kept as **two homes**: 6.2 states the scope *rule*; 7.13 states the *selection mechanism* (which
   whole test files, piece definition, import-chain reach). They are different granularity, not the same
   statement — not merged, cross-referenced instead.
3. **C7 (6.7) vs the line-79 mention (in C14 / 7.3).** "Every requirement tested at the interface" vs "the
   provider's own tests … catch a change of meaning made by accident." Kept separate: C7 is the rule; the
   line-79 point is C14's distinct accidental-catch role. Referenced, not merged.
4. **Marked-bound-line, across 7.4 / 7.3 / 7.5 / 7.8.** The slice mentions bound lines 4× (lines 78, 85, 90,
   131). These are **four distinct facets**, each kept: 7.4 lists "marked bound lines" as part of an item's
   *means*; 7.3 says the job *rewords* a bound no type can express on that line; 7.5 says *differing* bound
   lines make a changed item; 7.8 (from C28 rule 3) states the *mechanism and consequence* with the owner
   quote. Not merged — merging would have conflated an enumeration item, an action, a change-test, and a
   mechanism rule.
5. **No-stated-type constant (deliberately NOT added).** `defects-register.md` suggests the clone "state
   once, explicitly" that a constant with no stated type has its value as its type. The SLICE does **not**
   state this (a reader must infer it from lines 85 and 90). Adding it would be **inventing a rule beyond the
   slice**, which the fold's hard rules forbid. The clone therefore carries only what the slice says (7.4,
   7.5) and does **not** add the elaboration. Flagged here as a conscious preservation decision, not an
   omission.

## Mechanical check

- **All 33 present exactly once:** Yes. C1–C33 each have a home (table above). The only clause in more than
  one home is **C28**, intentionally split into its six constituent rules, each stated once (rule 1→7.9, rule
  2→7.7, rules 3–6→7.8); no constituent rule is stated twice. No other clause is double-stated. Verified by
  tagging every heading `[C#]` and confirming each of C1–C33 appears.
- **No rule dropped:** Verified clause-by-clause against `inventory.md`. Every rule statement, condition and
  exception in the slice is carried. The genuinely-collapsed duplicates (domain/range definition 3→1;
  "a conversion's merge tells no one" 3→1; "nothing where no running code changed" consolidated; "declared
  uses = uses file" 2→1; "told of nothing before conversion merges" 2→1; C28 rule 1) were **repetitions of a
  rule already carried**, never the only statement of a rule.
- **No new rule invented:** Verified. Nothing is added beyond the slice's content; the no-stated-type-constant
  elaboration that would have been new is explicitly **withheld** (flag 5 above). The only non-rule additions
  are the preamble, the section/subsection headings, and the `[C#]` trace tags, all marked as navigation.
- **Owner's verbatim words reproduced exactly:** Yes — six quoted passages, each reproduced unchanged
  (including the "it's" typos in the domain/range definition): the domain/range definition (7.1); "complete
  yet fast and efficient" (6.5); "I think it has to check tests too" (6.8); "only a change of an item's stated
  types or bounds tells…" (7.5); "ideally only the users of the entry that changed" (7.9); "If those words are
  changing…" (7.8). Verified by grep (the last matches across a line-wrap).
- **Cross-references resolve:** Yes. References to other parts (part 3 §5, part 4 §10, part 5, part 10), to
  build texts (2b, 2c, 5), and to section 9 (in `02b-…md`) are carried unchanged. Internal references kept at
  the section level ("(section 6/7/8)") as the slice had them, so they resolve to the clone's §6/§7/§8;
  subsection pointers (e.g. "7.9 point 1", "7.14") were added only where the slice already pointed within the
  same section, and each names an existing heading in the clone.
- **Superseded rules not reintroduced:** Verified. The merge wait carries "direct providers … not theirs in
  turn" (not the stale "and theirs in turn"); no package/host version-bump auto-notify appears; no
  fresh-session/fifth-run failure handling appears (none of these three stale rules was in the slice to begin
  with — they are DD2 record defects).

**Could not verify:** nothing. Every check above was confirmable against `inventory.md`, `contradictions.md`,
`defects-register.md` and the clone text.
