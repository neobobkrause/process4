# Fold experiment — contradictions in the tests/notice/interface slice

Three kinds sought: **(A)** within the decision record (a later decision reversing an earlier one on the
same subject); **(B)** within the design slice (two passages that cannot both be true); **(C)** between the
design slice and the decision record. Each is quoted exactly with dates and locations and classified
**RESOLVED-BY-LATEST** (the dates make one current) or **NEEDS-OWNER** (genuinely unresolved).

The owner's exact dated words are quoted verbatim and are **not** edited, paraphrased or "cleaned up."

Record shorthand: **DD2** = `process/design-decisions-2.md`, **DD3** = `process/design-decisions-3.md`;
**SLICE** = `design/02-modules-jobs-tests-and-the-notice.md`.

---

## Contradiction #1 — The merge wait: "and theirs in turn" vs "not theirs in turn" / direct providers
**Kinds A and C.** Classification: **RESOLVED-BY-LATEST.** (The design is current; the DD2 entry is stale.)

**Side 1 — DD2 "The round: slots, merge order, blocked jobs and a flaw handed back", rule as it now stands,
item 2 "Merge order" (DD2 lines 59–60):**
> "A ready job merges once no job is open among the modules it uses: the providers its uses file names,
> read at the tranche's newest commit and at the job's head, **and theirs in turn**; a module with no uses
> file yet waits on the earlier modules it imports."

This wording came with "the update of 24 November 2026" (named in that entry's "why", DD2 line 78).

**Side 2 — DD3 "The over-conservative-rules fold", Group 3 (DD3 line 43):**
> "Narrow the merge wait to direct providers (drop \"and theirs in turn\", design part 2, section 8); keep
> the no-uses-file direct-import fallback."

Adopted by the owner, 29 November 2026 (DD3 lines 76–80): *"Decision: adopt the Group 1–6 recommendations
as written in the rules-to-remove doc…"* and the same-day follow-up *"Refresh now; keep the internal walk
as-is, package/host retest removed."*

**Side 3 — SLICE §8 (line 141)** already reflects Side 2:
> "A job's pull request merges once no job is open among the modules it uses: the **direct providers** its
> uses file names, read at the tranche's newest commit and at the job's head, **not theirs in turn**."

**Resolution.** 29 Nov (Group 3 fold) is the latest dated decision on this subject; it supersedes the 24 Nov
"and theirs in turn." **Current rule: direct providers only ("not theirs in turn"), as the SLICE states.**
**Superseded: the 24 Nov "and theirs in turn."** The defect is that DD2's "rule as it now stands" for the
round was **not folded** when Group 3 changed it, so the record now states a superseded rule as current —
append-not-fold cruft, not a live design conflict.

---

## Contradiction #2 — Package/host version bump: "a real change of version tells" vs auto-notify removed
**Kinds A and C.** Classification: **RESOLVED-BY-LATEST.** (The SLICE is current; the DD2 entry is stale.)

**Side 1 — DD2 "Who a change tells", rule as it now stands, item 7 (DD2 lines 251–252):**
> "**A version first written is not a change of version.** A package or the host that had no version before
> (the facility list's first writing) tells no one; **a real change of version tells as point 4 says**
> (decision 1-A)."

Owner's words behind it: *"Decision: 1-A, 2-B1, 6B"* — 26 November 2026 (DD2 line 317).

**Side 2 — DD3 "The over-conservative-rules fold", Group 2 (DD3 lines 39–41, and line 80):**
> "Remove the auto-notify on a package or host version bump (design part 2, section 7, point 4) — his
> resolved choice; the exposure is caught at the using module's next job, the walks, and the release-time
> install and update."
> … "Group 2's package/host version-bump auto-notify is removed."

Owner, 29 November 2026 (DD3 line 79): *"Refresh now; keep the internal walk as-is, **package/host retest
removed**."*

**SLICE check:** the version-bump-tells rule is **not present** in SLICE §6–§8 (grep for "change of version"
/ "version … tell" finds only line 94, which says the uses file is *not rewritten* on a version change — a
different point). So the design was folded correctly; the stale statement survives only in DD2 item 7.

**Resolution.** 29 Nov (Group 2) supersedes the 26 Nov "1-A." **Current rule: a package/host version bump
auto-notifies no one** (caught at the next job, the walks, and release-time install/update). **Superseded:
"a real change of version tells" (DD2 item 7).** Again the defect is an un-folded DD2 "rule as it now stands."

---

## Contradiction #3 — A conversion's merge: "still tells its users" vs "tells no one"
**Kind A** (within the record's own history). Classification: **RESOLVED-BY-LATEST** (and already documented
as superseded in the record — a correctly-folded reversal, shown here for completeness).

**Side 1 — the owner's page, as carried in DD2 "Who a change tells", why (DD2 lines 274–275):**
> "A conversion that changes an item still tells by point 3, as the owner's page put it (\"A conversion that
> changes what a module offers still tells its users\")."

Associated with *"Decision: 1-A, 2-B1, 6B"* — 26 November 2026, in PROCESS #18's session (DD2 lines 317–318).

**Side 2 — DD2 "Who a change tells", rule as it now stands, item 6 (DD2 lines 246–250), and the owner's
words (DD2 line 339):**
> "**A conversion's merge tells no one.** It changes no behaviour, so no user has anything to re-check…"
> Owner: *"Decision: a conversion's merge tells no one."* — 26 November 2026, in PROCESS #19's session.

**Resolution.** Both dated 26 Nov; PROCESS #19 (Side 2) is later than PROCESS #18 (Side 1), and the record
states the supersession itself ("replacing 2-B1 and its narrowing", DD2 line 250; `conversion-tells-no-one-
26nov.md`). **Current: a conversion's merge tells no one.** **Superseded: "a conversion … still tells its
users."** The SLICE agrees (lines 98, 111, 121). This one was folded correctly — the superseded words
survive only as history in the "why," which is exactly what the design's reversal rule requires.

---

## Contradiction #4 — Failed-run handling: "fresh session at third, block at fifth" vs "blocked at third, no fifth"
**Kind A.** Classification: **RESOLVED-BY-LATEST.** (Home rule is design part 4 §10, outside the slice, but
the stale clause sits inside a slice-behind decision entry, so it is reported here.)

**Side 1 — DD2 "A job's tests, the test record and the required check", rule as it now stands, item 4
(DD2 line 111):**
> "**Failed runs.** The count that brings a fresh session (the **third** failed run) and a block (the
> **fifth**) is read from the record (design part 4, section 10)."

**Side 2 — DD3 "The over-conservative-rules fold", Group 4 (DD3 lines 48–50):**
> "Narrow the failure-count handling: at the **third failed run** (two failed corrections) the module is
> **recorded blocked** and the matter goes to ARCH as a design question, **with no
> replace-the-session-and-try-twice-more step and no fifth-run threshold**…"

Owner, 29 November 2026 (DD3 lines 76–80): the Group 1–6 adoption.

**Resolution.** 29 Nov (Group 4) supersedes. **Current: blocked at the third failed run; no fresh-session
retry and no fifth-run threshold. Superseded: fresh session at third / block at fifth (DD2 item 4).** Again
an un-folded DD2 "rule as it now stands."

---

## Reversals checked and found RESOLVED (and correctly folded out of the slice)

These reversal-prone subjects were examined; each is fully resolved and the **design slice carries only the
current rule** (no live conflict in the slice):

1. **"Accepting more tells no one" → reversed.** Owner: *"Decision: remove the rule that accepting more
   tells no one; any change to what a provider accepts tells its users."* — 25 Nov 2026, 23:07 UTC (DD2
   lines 308–310). SLICE line 90 carries the current rule ("accepting more included"). Resolved; folded.
2. **"Only a change of stated types or bounds tells" → supersedes the earlier count-errors/side-effects
   behaviour.** Owner, 26 Nov 2026 (DD2 lines 320–321). SLICE line 90 quotes it verbatim. Resolved; folded.
3. **The equivalent-rewrite "never miss" sentence.** DD3 Group 2 (DD3 lines 34–35): the design's sentence
   that the tool *"may find a change in an equivalent rewrite, never miss one in a different one"* was
   "removed as inaccurate (30 November 2026)." Grep confirms it is **absent** from SLICE §6–§8. Resolved;
   folded out.
4. **Decision 3B (a user the tool cannot follow, told only where its files name the entry) → retired.**
   DD2 lines 254–255 and 212. Not present in the slice. Resolved; folded.
5. **The required run on GitHub's machines (two parts, 45-min limit) and the second run of a job's tests →
   removed by the 24 Nov update.** SLICE line 51 carries the current rule ("the required run only reads that
   record; it runs no product code"). Resolved; folded.
6. **The staged reading of later modules' code (decision D, 23 Nov; early-provider first fix, 25 Nov) →
   retired by decision C, 25 Nov** (uses files replace it); DD2 "How `notify` reads the product" lines
   361–362. The slice's §7 uses the uses-file model throughout. Resolved; folded.
7. **Whole-module retest for a told job → narrowed to related tests (Group 1).** SLICE lines 50 and 118
   carry the narrowed rule; the whole-module branch survives only as the missing-uses-file fallback.
   Resolved; folded.
8. **Mock telling on any provider change → only on an interface change of the mocked member (Group 2).**
   SLICE line 102 carries the current rule. Resolved; folded.

---

## Examined and found NOT a contradiction

- **"One command of a session" (SLICE lines 51–52) vs "a background command of up to two hours" / "more than
  two hours" (DD2 "A job's tests…" items 2 and 5).** This is a deliberate abstraction: the design states the
  rule in words and leaves the concrete "two hours" to the record/build texts (the cleanup rule, DD2
  "Cleaning up Process4…"). Both can be true. Not a conflict.
- **"Two refusals, and no other is taken" (SLICE line 57) vs the order/declared-uses refusal (SLICE line
  56).** Line 57 opens "Beside the check of declared uses against the order (above)…", so the order check is
  explicitly counted separately; DD2 "What the check refuses" treats it the same way (its own item 3, beside
  the "two refusals, and no other"). Internally reconciled. Not a conflict.
- **A constant's value: "for a constant, its value" is part of its means (SLICE line 85) and "a value within
  its stated type (a constant's among them) … tell no one" (SLICE line 90), while the record says "a constant
  with no stated type tells" (DD2 line 326; `types-and-bounds-only-26nov.md`).** These reconcile: a constant
  *with* a stated type — a value within it tells no one; a constant with *no* stated type — its value is its
  type, so a change is a stated-type change and tells. **Note (not a contradiction, a mild under-spec):** the
  SLICE does not spell out the no-stated-type case in §6–§8; a reader must infer it. Flagged for the fold's
  attention, but both passages can be true, so it is not classified as a contradiction.

---

## NEEDS-OWNER contradictions

**None found.** Every conflict located in this slice is RESOLVED-BY-LATEST: in each case a clearly later
dated decision (chiefly the 29–30 November over-conservative-rules fold, and the 25–26 November notice work)
settles it. The four live defects (#1, #2, #4, and the un-folded halves generally) are **record-maintenance
staleness** — a DD2 "rule as it now stands" left un-folded after a later decision changed it — not
unresolved owner questions. They need a fold of the record, not a decision from the owner.

Reversal-prone subjects checked for a NEEDS-OWNER case and cleared: the merge wait; package/host version
bump; a conversion's telling; the failed-run count; "accepting more"; "only stated types/bounds tell"; the
equivalent-rewrite sentence; decision 3B; the GitHub-machine test run; the staged reading; whole-module vs
related-tests; mock telling. In each, the dates give a clear winner.
