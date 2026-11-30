# Design AUDIT — parts 3, 4, 5 (G2)

Experiment: fold-experiment-30nov. Files as in `design-map-g2.md`. Three kinds checked:
DUPLICATE (a rule stated in more than one place within my parts), CONTRADICTION (two statements that conflict),
STALE (a design passage that lags the latest dated decision). I do not resolve NEEDS-OWNER items or fix any defect.

---

## 1. DUPLICATES (within parts 3/4/5)

A duplicate is asserted only where two statements truly coincide. Where the two are a general rule plus its
role-specific instance, I label them general+detail (low recoverable redundancy), not a true duplicate.

### D1 — Research read through an index (TRUE DUPLICATE)
- **04b §3** (04b line 46): "The lane keeps an index of its research, one line for each file saying what it holds. Every
  later session of the lane reads that index first, reads a research file, or gives it to a worker, when a question needs
  it, and adds to it."
- **05c §3** (05c line 10): "A role's research is background, not governing text. A lane, and PROCESS, reads in full an
  index of its research, one line for each file, and reads a research file, or gives it to a worker, when a question needs
  it (part 1, section 6)."
- **Verdict:** the lane's research-index rule is stated in full in both sections. 05c §3 generalises it to "a lane, and
  PROCESS"; 04b §3 is lane-only and adds the first-session research + "adds to it." The decision record "What a role reads"
  (`design-decisions.md`) names BOTH part 4 §3 and part 5 §3 as homes, confirming the overlap is real, not coincidence.
  Recoverable: ~1 sentence (04b §3 could carry only the lane-first-research + a pointer to 5.16). Not a contradiction:
  both are consistent and both reflect the current rule (neither still says "reads the research in full first").

### D2 — "Sessions name roles, not session addresses" (RESTATEMENT within part 4)
- **04 §4** (04 line 26): "Sessions name roles, not session addresses, so that a replaced role can be obeyed."
- **04 §11** (04 line 53): "A session resolves a role to its current session address from the roles record, and a lane
  from the lanes record, and messages that address, never one it remembered (section 4, 'sessions name roles, not session
  addresses')."
- **Verdict:** §11 quotes §4 and adds the mechanism (resolve from the roles/lanes record). General-principle (§4) +
  mechanism (§11); §11 already cross-references §4, so the restatement is sign-posted. Low recoverable redundancy.

### D3 — "Each record has one writer" (PARALLEL STATEMENT, two record families)
- **04 §4** (04 lines 13 and 29): shared-state records — "Each record has one writer… So every record has exactly one
  writing session."
- **05b §5** (05b line 9): decision records — "Each record has one writer."
- **Verdict:** the same sentence applied to two different record families (the shared state vs the decision records).
  Arguably intentional (each family states its own invariant), but the wording coincides. Soft duplicate; cutting either
  would lose a locally-useful statement, so recoverable redundancy is near zero.

### D4 — The starting-text size rule, spread over three sections (RELATED FACETS, minor overlap)
- **05 §2** (table, 05 line 23): "A role's starting text | 8,192 bytes, and at most ten rules".
- **04 §11** (04 line 64): "'At most ten rules' counts the numbered rule lines of a starting text… The size limit applies
  to the role's instructions as filled in for a session, with the one mechanical fetch line… left out of the count."
- **05c §3** (05c line 11): "The size of a role's starting text is a rule, not a refusal among the tool's tests."
- **Verdict:** three facets — the figure (05 §2), the counting method (04 §11), and the enforcement nature (05c §3). Only
  the phrase "at most ten rules" overlaps (05 §2 ↔ 04 §11). Distinct facets; low recoverable redundancy.

### D5 — Refresh at the fill level / natural pause on Codex (general+detail)
- **04b §5** (04b line 58): "refreshed on purpose, at the first natural pause… after its fill reaches the stated fill
  level (part 5). Where it cannot read its fill, it is refreshed at a natural pause."
- **05 §2** (table row 4): "The fill level for a refresh | 50 percent | Where a harness shows no fill level, as on Codex,
  the refresh comes only at a natural pause."
- **Verdict:** 04b §5 already points to part 5 for the figure; the "refresh at a natural pause where fill cannot be read"
  clause appears in both. General rule + figure; low recoverable redundancy.

### D6 — Whoever archives a session removes its scheduled wake (general+detail)
- **04b §5** (04b line 64): general — "Whoever archives a session also removes that session's scheduled wake, if it has
  one, so that no wake fires into an archived session."
- **04c §6** (04c line 13): watcher instance — at takeover the watcher "removes the old ROOT's wake and its own watcher
  wake."
- **Verdict:** general rule (§5) + one worked instance (§6). Not a true duplicate.

### D7 — Rewrite the handover before asking to be refreshed (general+detail)
- **04b §5** (04b line 59): general — "Before it asks, the role rewrites its handover record."
- **04b §5** (04b line 62): PROCESS instance — "PROCESS rewrites its handover record and asks the coordinator."
- **04c §6** (04c line 15): ROOT instance — "ROOT rewrites its handover record and asks the watcher to take over."
- **Verdict:** general rule + two role instances. Not a true duplicate.

**Soft-tension note (not a duplicate, not asserted as a contradiction):** 04 §4 line 28 allows a record "one comment, or
more where it outgrows one," while 04 §4 line 31 says "Each record is kept under the single-text maximum, as a rule."
The two refer to different limits (the GitHub comment size vs the single-text maximum of part 5 §2) and "as a rule" admits
the exception line 28 states (and the dd2 subject "A record that outgrows one comment" confirms). Consistent; flagged only
so the fold does not read line 31 as absolute.

## 2. CONTRADICTIONS

**Within my parts (3/4/5): none found.** I checked the pairs most likely to clash and they are consistent:
- tranche branch is "lasting" / main never moves (03b §1) vs the drop and urgent-fix flows (03b §5, §7) — consistent;
- "no walk outside a tranche" (03 §3) vs the opt-in full external walk (03 §3, 03b §5) — consistent (the opt-in walk is
  inside the tranche);
- public release needs approval (03b §6) vs a development release needs none (03b §6) — consistent (public vs dev);
- depth: "at most three levels deep" (04b §2) vs "each takeover adds a level" (04c §6) — consistent (a takeover is the
  named exception);
- "one writer per record" (04 §4) vs the job "writes none" and ARCH's tool rewrites (04 §4) — consistent.

No CONTRADICTION reaches RESOLVED-BY-LATEST or NEEDS-OWNER within my parts. **No NEEDS-OWNER items from G2.**

## 3. STALE (design passage lagging the latest dated decision)

**No design passage in parts 3/4/5 lags its latest dated decision.** The late-November decisions that touch my parts are
already reflected in the design:

- **29 Nov, Group 4 fold** (`design-decisions-3.md`): "at the third failed run (two failed corrections) the module is
  recorded blocked… with no replace-the-session-and-try-twice-more step and no fifth-run threshold," and "Remove 'the fresh
  session first works out why the corrections were made…'." → **04 §10 (04 line 42) already matches**: "After two failed
  corrections (the third failed run…) the module is recorded as blocked… The process does not first replace the session and
  try twice more." No "works out why" sentence remains. CURRENT.
- **27 Nov, decision D** (`design-decisions-2.md`, "The limit on depth, and a fresh ROOT"): ROOT "taken over only at its
  fill level or when it has died, never for a version move." → **04c §6 (04c line 15) already matches**. CURRENT.
- **30 Nov** (`design-decisions-3.md`, "Archiving a superseded PROCESS session"): a new PROCESS archives its predecessor. →
  **04b §5 (04b line 64) already matches**: "a superseded PROCESS session is archived by its successor PROCESS." CURRENT.
- **20 Nov** ("The walks' five matters", `design-decisions-2.md`): 9.1 UX lane maintains the journey list, owner does not
  approve per tranche; 9.2/9.3 AI journeys recorded-not-walked; 9.4 flaw set aside by ARCH. → **03 §3 / 03b §4** reflect
  all three. CURRENT.
- **29/30 Nov**: the Group 4 note keeps install+update-before-public-release and the external-walker count; the admin-tool
  entry states "the design document's operating text is unchanged by this entry." → nothing in my parts should have moved.
  CURRENT.

### M1 — Design-vs-record MISMATCH (RESOLVED-BY-LATEST; the RECORD lags, not the design)
Found while cross-checking 4.13. This is a mismatch between a design passage and the decision record, surfaced from the
design side; it is a RECORD staleness (A1/record-audit territory), not a stale design passage.

- **Design (current):** 04 §10, 04 line 42 — "After two failed corrections (the third failed run on the pull request) the
  module is recorded as blocked with the reason… The process does not first replace the session and try twice more."
- **Record (stale):** `design-decisions-2.md`, subject "A job's tests, the test record and the required check", point 4
  (line 110) — "Failed runs. The count that brings **a fresh session (the third failed run) and a block (the fifth)** is
  read from the record (design part 4, section 10)."
- **Latest decision:** `design-decisions-3.md`, "The over-conservative-rules fold (Groups 1–6)", Group 4 — **29 November
  2026** — removes the fifth-run threshold and the replace-and-try-twice-more step; its own text says the change reaches
  "the subject in `design-decisions-2.md`."
- **Verdict: RESOLVED-BY-LATEST (29 Nov 2026).** The design is correct; `design-decisions-2.md` point 4 was not rewritten
  when the fold landed and still describes the superseded third-run-fresh-session / fifth-run-block model. Flag for the
  record audit; I do not edit the owner's dated words or the record.

---

## What I looked at and did not find
- DUPLICATE: 1 true cross-section duplicate (D1), 2 restatements/parallels (D2, D3), 4 general+detail or
  related-facet clusters (D4–D7). No two passages contradict as duplicates.
- CONTRADICTION: none within my parts; no NEEDS-OWNER.
- STALE: no design passage in my parts lags a dated decision; the only mismatch (M1) is the record lagging the design,
  resolved by the 29 Nov fold.
