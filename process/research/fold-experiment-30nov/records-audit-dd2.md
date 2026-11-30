# Defect audit — `process/design-decisions-2.md`

Built 30 Nov 2026. Every defect quoted verbatim with its DD2 location, the current
design wording (with location), and the governing latest decision. Owner's exact
dated words are never edited. Classified STALE / CONTRADICTION / DUPLICATE.

The dominant source of staleness is the **over-conservative-rules fold (Groups 1–6)**,
the owner's decision of **29 November 2026**, recorded in `design-decisions-3.md`
("The over-conservative-rules fold (Groups 1–6)"). That fold updated the design
(parts 2 and 4) but left several DD2 entries un-folded. Note: the **build texts**
(build 01 §5, build 05b §5) also still carry the old collapse wording, so some fold
items are only partially propagated — corroboration, not something to fix here.

---

## STALE (6)

### STALE-1 — "The round", point 2 (merge order): "and theirs in turn"

**DD2 (lines 59–60), verbatim:**
> "A ready job merges once no job is open among the modules it uses: the providers its uses file names, read at the tranche's newest commit and at the job's head, **and theirs in turn**; a module with no uses file yet waits on the earlier modules it imports."

**Current design — part 2, section 8 (`02-modules-jobs-tests-and-the-notice.md`, line 141):**
> "A job's pull request merges once no job is open among the modules it uses: the **direct** providers its uses file names, read at the tranche's newest commit and at the job's head, **not theirs in turn**. A blocked job holds no one. A module with no uses file yet waits on the earlier modules it imports. A transitive ripple needs no wait: the notice carries it to this module after the provider merges (section 7)."

**Governing latest decision — Group 3 of the fold (`design-decisions-3.md`, 29 Nov 2026):**
> "Narrow the merge wait to direct providers (drop \"and theirs in turn\", design part 2, section 8); keep the no-uses-file direct-import fallback."

DD2's rule still waits on providers "and theirs in turn"; the current rule waits only
on **direct** providers. STALE. (Stage-1 pre-identified; verified.)

---

### STALE-2 — "Who a change tells", point 7: "a real change of version tells"

**DD2 (lines 251–252), verbatim:**
> "**A version first written is not a change of version.** A package or the host that had no version before (the facility list's first writing) tells no one; **a real change of version tells as point 4 says** (decision 1-A)."

**Current design — part 2, section 7 ("What changes", `02-…notice.md`, line 90):**
> "In the owner's words: \"only a change of an item's stated types or bounds tells; new errors, other values within the range, side effects and test prerequisites do not.\""

The design's "What changes" list no longer carries any package/host version-bump
auto-notify (the former part-2 §7 point 4 is gone); nothing in the current design
makes a version change tell.

**Governing latest decision — Group 2 of the fold (`design-decisions-3.md`, 29 Nov 2026):**
> "Remove the auto-notify on a package or host version bump (design part 2, section 7, point 4) — his resolved choice; the exposure is caught at the using module's next job, the walks, and the release-time install and update."

and the owner's resolving words (same subject, 29 Nov 2026):
> "Refresh now; keep the internal walk as-is, package/host retest removed."

DD2 still says a real version change tells; it now tells no one. STALE. (Stage-1
pre-identified; verified.)

---

### STALE-3 — "A job's tests", point 4 (failed runs): "a fresh session (the third failed run) and a block (the fifth)"

**DD2 (lines 110–111), verbatim:**
> "**Failed runs.** The count that brings **a fresh session (the third failed run) and a block (the fifth)** is read from the record (design part 4, section 10)."

**Current design — part 4, section 10 (`04-roles-and-sessions.md`, line 42):**
> "After two failed corrections (the third failed run on the pull request) the module is recorded as blocked with the reason, its slot is freed, and the matter goes to ARCH as a design question. The process does not first replace the session and try twice more…"

**Governing latest decision — Group 4 of the fold (`design-decisions-3.md`, 29 Nov 2026):**
> "Narrow the failure-count handling: at the third failed run (two failed corrections) the module is recorded blocked and the matter goes to ARCH as a design question, with **no replace-the-session-and-try-twice-more step and no fifth-run threshold**…"

Two divergences: (i) the "fresh session" step is removed entirely; (ii) the block is
now at the **third** failed run, not the fifth. STALE. (Stage-1 pre-identified;
verified.)

---

### STALE-4 — "A job's tests", point 3 (the scope): "where the tool cannot follow a told module's code inside it … that module's whole tests run"

**DD2 (lines 106–109), verbatim:**
> "the related tests are those holding the places its uses file names for the changed items, or reaching them, chosen a whole test file at a time; and **where the tool cannot follow a told module's code inside it, or the module has no uses file yet, that module's whole tests run** (design part 2, section 7). Unproven: that the tool can trace a use to the tests that reach it."

**Current design — part 2, section 6 (`02-…notice.md`, line 50):**
> "A mock's notice runs the tests that mock the changed member, chosen by the places it names, not the whole module; **a change the tool cannot follow a call into reaches its related tests by the import graph (section 7) — neither runs the whole module** (the owner's Group 1-6 fold). … the whole module where a told module's uses file is **missing or unreadable**."

and part 2, section 7 ("What a told module does", line 118):
> "a test file with an import the reader cannot resolve is related."

**Governing latest decision — Group 1, Rule 2 of the fold (`design-decisions-3.md`, 29 Nov 2026):**
> "a told job's related tests chosen by recorded places and the import graph, not the whole module: … and a change the tool cannot follow a call into reaches its tests by the import graph; **the no-uses-file whole-module branch, dead for a told job, is kept only as a defensive fallback for a missing or unreadable uses file**."

(grounds, `conservative-rules-implications-29nov.md`, lines 52–56: "cannot-follow-code
falls back to import-graph reachability … not the whole module. This is the
whole-module-retest cause.")

DD2 still says "cannot follow the code inside it → whole tests" (now: import graph)
and presents "no uses file yet → whole tests" as a live path (now: a dead/defensive
branch, reached only for a *missing or unreadable* uses file — a told module has a
merged conversion, so it has a uses file). STALE. (New — not in the stage-1 list.)

---

### STALE-5 — "How a notice reaches a user", point 2: oversized notice "become one reason that runs the whole module's tests"

**DD2 (lines 393–395), verbatim:**
> "The notice keeps the block under 60,000 characters: its reasons lose their before and after where needed, and where that is not enough **they become one reason that runs the whole module's tests**."

**Governing latest decision — Group 1, Rule 4 of the fold (`design-decisions-3.md`, 29 Nov 2026):**
> "Narrow Rule 4 (**an oversized notice spills across comments rather than collapsing to the whole module**)."

grounds (`conservative-rules-implications-29nov.md`, lines 59–62):
> "**Rule 4 — a notice too large for the job block collapses to `whole` → whole-module tests. NARROW (really remove the collapse).** … Reuse the existing comment-spill … collapse only a single reason that alone exceeds a comment (astronomically unlikely). No places lost…"

DD2 still collapses an oversized notice to whole-module tests; the current rule spills
it across comments. STALE. (New.) **Uncertainty:** the current *design* does not spell
out oversized-notice handling in either wording (it was always a build-text detail),
and build 05b §5 still carries the old collapse wording — so this item is folded in the
decision but only partially propagated downstream. Classified STALE against the latest
dated decision (the fold), which is authoritative over the entry.

---

### STALE-6 — "A record that outgrows one comment, and a starting job's block": "the largest notices each become one reason that runs the whole module's tests"

**DD2 (lines 521–523), verbatim:**
> "A starting job's block is kept under 60,000 characters at `open` as at `notify`: reasons first lose their before and after, **then the largest notices each become one reason that runs the whole module's tests**; an `open` that still cannot fit opens nothing."

**Governing latest decision — Group 1, Rule 4 of the fold** (same as STALE-5):
> "an oversized notice spills across comments rather than collapsing to the whole module."

Same collapse-to-whole-module mechanism as STALE-5, at `open`. STALE. (New.) Same
uncertainty note as STALE-5 (build 05b §5 un-propagated).

---

## CONTRADICTION

No **NEEDS-OWNER** contradiction found in DD2. I looked for (a) un-folded reversals
left with both sides live inside DD2 and (b) DD2 entries conflicting with another
entry or the design without a dated tie-breaker. The fold-driven divergences above are
classified STALE (the entry diverges from the current design / latest dated decision),
not as live two-sided contradictions, because in each the later decision clearly
governs by date.

One **RESOLVED-BY-LATEST** observation (cross-file; **not** a DD2 defect — DD2's own
wording already matches the latest decision, recorded here for completeness):

- **Per-role GitHub write shares — location.** Group 3 of the fold (29 Nov 2026,
  `design-decisions-3.md`) said: "make the per-role shares a per-product process-config
  value". The **later** decision "The GitHub write budget: one product-wide allowance"
  (30 Nov 2026, `design-decisions-3.md`) reverses that item: "The earlier G3b proposal
  — per-product write-share config — is dropped: with one product at a time there is
  nothing to split," keeping the shares in the tool ("`pace.mjs` `SHARES`"). DD2 subject
  16 "GitHub's limits" says the shares are "kept in one table in the tool" (line 585) —
  this **matches the latest (30 Nov) decision**, so DD2 is current. RESOLVED-BY-LATEST
  (30 Nov governs). No change owed in DD2 for this.

## DUPLICATE

No hard duplicate (two statements that truly coincide as the same rule in the same
sense) asserted. Two overlaps flagged for the owner's eye, both short of a clean
duplicate (see `records-map-dd2.md` "Overlaps to watch"):

1. **Oversized-notice / 60,000-char collapse** stated in DD2 subject 9 (point 2) and
   subject 14 — the collapse mechanism coincides, but the two frame different moments
   (`notify` vs `open`), with subject 14 reading as the home and saying "at `open` as at
   `notify`". Borderline duplicate; both are STALE (STALE-5, STALE-6). Flagged, not
   asserted.
2. **~95% per-role write shares** stated in DD2 subject 16 ("GitHub's limits") and in
   "The GitHub write budget" (`design-decisions-3.md`). Distinct primary subjects that
   overlap on one fact. Cross-file; low confidence. Flagged, not asserted.

## What I checked and found clean

- Subjects 1, 2, 5, 10, 11, 12, 13 are not touched by the fold; spot-checked against
  the design (e.g. subject 1 "the design names no branch form" — confirmed, no branch
  form in design part 6 or build texts beyond `job/<module>.<n>`), no staleness found.
- Subject 8 "How `notify` reads the product" and subject 6 "What the check refuses":
  the Group 1 (Rule 1 narrowing) and the mock-telling narrowing are reflected or at
  least not contradicted; neither entry asserts a now-wrong rule.
- Subject 15 "The tool's reading of a product under the standard" already carries the
  fold ("R19 is lifted to guidance (the fold)") and cites `design-decisions-3.md`.
  **Minor gap (not STALE):** Group 5 also narrowed R13 and lifted R21 for an
  intra-module top-level timer; neither subject 15 nor subject 6 states R13/R21 in its
  rule-as-it-stands, but neither asserts them as *still refused* either, so there is no
  false statement — an omission, flagged with low confidence, not a defect.
