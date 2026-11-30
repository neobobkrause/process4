# Defect audit — `process/design-decisions-3.md`

Every defect found in this file only, quoted exactly with dates/locations, classified STALE / CONTRADICTION /
DUPLICATE. Owner's exact dated words are quoted verbatim and never edited. Where a kind has none, that is stated
with what was checked. NEEDS-OWNER items are presented with both sides; none is resolved here.

Line numbers are as in `design-decisions-3.md`. Design line numbers are as in the cited `design/` file.

---

## CONTRADICTION

### C1 — The GitHub per-role shares: fold Group 3 (29 Nov) vs the GitHub write budget entry (30 Nov) — RESOLVED-BY-LATEST

A reversal left un-folded *inside this file*: the later subject (#4) drops a sub-item the earlier subject (#1)
still states as adopted.

**Side A — "The over-conservative-rules fold (Groups 1–6)", Group 3 (L42–44), 29 November 2026:**
> "**Group 3 (GitHub throughput).** Keep the throughput margins as mechanisms that each track a published GitHub
> limit; make the per-role shares a per-product process-config value and the 30-minute cap freely tunable."

carried by the owner's words at L76–80:
> "Decision: adopt the Group 1–6 recommendations as written in the rules-to-remove doc…" — 29 November 2026; and
> "Refresh now; keep the internal walk as-is, package/host retest removed." — 29 November 2026.

**Side B — "The GitHub write budget: one product-wide allowance" (L146–147, L149–152), 30 November 2026:**
> "The earlier G3b proposal — per-product write-share config — is dropped: with one product at a time there is
> nothing to split."
> "Why (30 November 2026): asked whether to build G3b (per-product write-share config, an item of the
> over-conservative-rules fold), the owner corrected the model."

carried by the owner's words at L154–157:
> "The github usage budget shouldn't be divided per session. The usage spans across all sessions of a product, with
> the understanding that only one product will be under development at a time." and "Item 3: as recommended" — 30
> November 2026, PROCESS #26's session.

**Classification: RESOLVED-BY-LATEST.** The 30 November decision is the later dated decision and expressly names
and drops the Group 3 / G3b sub-item. The current design agrees with the later decision: `design/06-…md` §3 (L17)
says the budget is "not a division of the product's budget per session" and the shares are "only how its sessions …
stay under the shared cap together," with no per-product config field. **The defect is that Group 3's wording in the
fold entry (L43, "make the per-role shares a per-product process-config value") was not folded** — it still presents
a superseded rule as adopted. (The companion sub-item "the 30-minute cap freely tunable" is not reflected in dd2
"GitHub's limits" or in design 06 §3 either; flagged, not separately classified.)

---

## STALE

### S1 — Fold Group 3's per-product-config wording diverges from the current design and the latest decision

Same text as C1, viewed as staleness. **Entry wording** (L43): "make the per-role shares a per-product
process-config value and the 30-minute cap freely tunable." **Design wording** (`design/06-rules-permissions-and-changing-the-process.md`
§3, L17): "the per-role shares are only how its sessions — each on its own machine, with no way to read the live
account-wide count — stay under the shared cap together, not a division of the product's budget per session … The
budget is not divided per product (one product at a time)." **Governing decision:** the owner, 30 November 2026,
"The github usage budget shouldn't be divided per session… only one product will be under development at a time"
(this file, L154–155). Group 3's statement is stale against both. (Counted once; same root as C1.)

### S2 — Group 2 location citation "design part 2, section 7, point 4" no longer points to the auto-notify rule (minor; flagged)

**Entry wording** (L38–39): "Remove the auto-notify on a package or host version bump (design part 2, section 7,
point 4) — his resolved choice." **Current design:** in `design/02-modules-jobs-tests-and-the-notice.md` §7, the
"Rules for the tool" list point 4 (L132) now reads "Code that checks or builds what crosses a module's interface
says, in a comment, which kind it checks or builds" — not an auto-notify-on-version-bump rule; and the removal the
decision called for *is* reflected elsewhere in §7 ("never because the Process4 version or the facility list
changed", L94). So the *decision* is honoured, but the *citation* "point 4" is now orphaned/mis-pointing.
**Uncertainty flagged:** I cannot confirm what "section 7, point 4" enumerated before the removal; this is reported
as a stale citation, not a substantive divergence.

### S3 — Admin-tool A5/C3 gates stated as "in the committed design" while design 06c §5 still says the tool holds no such checks (flagged; entry itself declares the gap)

**Entry wording** ("The administrator tool…", L182–185): "The two genuine gates the design carries — the tool
declining work while a stop stands (A5), and sizes measured against the limits (C3) — each cross the no-new-checks
rule (design part 6, section 7); the owner **approved both on 30 November**, so both are in the committed design."
carried by the owner's words (L221): "Decision: A5, yes; C3, yes" — 30 November 2026.

**Current design** (`design/06c-the-tool.md` §5, L10): "It refuses no work for size, and holds none of the checks
that could stop work."

**Why this is flagged rather than filed as a clean STALE defect:** the same entry explicitly says the design text
is *deliberately* not yet updated — L193–195: "The design and build texts are updated when that concrete tool is
built… the admin tool is not yet operating, so the design document's operating text is unchanged by this entry (its
only present reference, the deferred live write-pool in part 6, section 3, stays accurate…)." So the divergence is a
*declared, pending* design update, and 06c §5 describes "the tool" (the GitHub door), a different program from the
administrator tool. **Presented for the owner/PROCESS:** when the admin tool is built, design 06c §5 L10 ("holds
none of the checks that could stop work") will need reconciling with the approved A5/C3 gates, or the gates placed
on the admin tool rather than on "the tool." Not resolved here.

---

## DUPLICATE

**None found within this file.** Checked:
- All five `### Subject:` headings are distinct and appear once each (L11, L82, L118, L135, L159).
- No subject here repeats a subject homed in `design-decisions.md` or `design-decisions-2.md` (index + grep: no
  matches for any of the five titles in the other two files).
- Overlapping *topics* were checked and are **not** duplicates of the same rule:
  - Subject #1 Group 3 and subject #4 both discuss GitHub per-role shares, but they do **not** coincide — one says
    "make the per-role shares a per-product process-config value," the other drops exactly that. That is the C1/S1
    contradiction, not a duplicate.
  - Subject #4 and subject #5 both reference the deferred live write-pool / records store (part 6 §3; part 10); each
    cross-references it rather than restating the rule.
  - Subject #1 (L74) names "the administrator tool" as a capability "still under discussion" on 29 Nov; subject #5
    then decides it on 30 Nov. Dated context, not a duplicate rule.

---

## Checked and clean (no defect)

- **Development velocity** (L82–116): "rule as it now stands" matches design 01 §6 (L16) and the §7 known-weakness
  row (L28) — not stale. Two dated "Why" blocks (26 Nov, 30 Nov) and both owner quotes are internally consistent.
- **Archiving a superseded PROCESS session** (L118–133): matches design 04b §5 (L62, L64). The entry's note that the
  standing approvals "do not yet name it explicitly (they name archiving PROCESS's own lanes)" is accurate against
  CLAUDE.md's approvals ("archive its own lanes") and is flagged by the entry as the owner's call — an accurate open
  flag, not a defect in the entry.
- **Fold Groups 1, 2 (notice reach/over-detection), 3 (merge wait), 4 (let-fail)** are reflected in the current
  design: 02 §6 (L50), 02 §7 (L90 "only a change of an item's stated types or bounds tells…"; L102; L130); 02 §8
  (L141 "not theirs in turn"); 04 §10 (L42, the two-failed-corrections rule with no replace-and-retry step). The
  blanket sentence Group 2 says it removed ("may find a change in an equivalent rewrite, never miss one in a
  different one") is not present in design 02 §7 — removal confirmed.
