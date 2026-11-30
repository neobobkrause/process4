# Design audit — parts 6, 7, 8, 9, 10 (group G3)

Defects found in the ten files of parts 6–10, classified **DUPLICATE** (a rule stated as a rule in more than one
place, where the two truly coincide), **CONTRADICTION** (RESOLVED-BY-LATEST, with dates / NEEDS-OWNER, both sides),
**STALE** (a design passage lags the latest dated decision). Design-vs-record uses the three records and
`decisions-index.md`. Owner's exact dated words are quoted verbatim and never edited. **No NEEDS-OWNER item is
resolved and no defect is fixed here.** Where a kind has none, that is stated with what was checked.

Design line numbers are as in the cited `design/` file; record line numbers as in the cited `design-decisions*.md`.

---

## STALE

### S1 — `06c` §5 ("the tool… refuses no work for size, and holds none of the checks that could stop work") lags the 30 Nov A5/C3 gate approval — KNOWN PENDING RECONCILIATION

This is the pending reconciliation named in the task brief. Presented, not resolved.

**Design wording** (`design/06c-the-tool.md` §5, L10):
> "It refuses no work for size, and holds none of the checks that could stop work."

**Governing decision** (`design-decisions-3.md`, "The administrator tool — its store and its architecture",
L183–185), carried by the owner's words (L221):
> "The two genuine gates the design carries — the tool declining work while a stop stands (A5), and sizes measured
> against the limits (C3) — each cross the no-new-checks rule (design part 6, section 7); the owner **approved both
> on 30 November**, so both are in the committed design."
> owner, 30 November 2026: "Decision: A5, yes; C3, yes"

A5 ("the tool declining work while a stop stands") and C3 ("sizes measured against the limits") each **directly
negate** one clause of `06c` §5 L10 ("holds none of the checks that could stop work" ↔ A5; "refuses no work for
size" ↔ C3). The owner approved both.

**Why this is filed STALE-but-pending, not a clean error or a NEEDS-OWNER:** the same dd3 entry declares the design
text is *deliberately* not yet updated (L192–195):
> "The design and build texts are updated when that concrete tool is built… the admin tool is not yet operating, so
> the design document's operating text is unchanged by this entry (its only present reference, the deferred live
> write-pool in part 6, section 3, stays accurate…)."

and `06c` §5 describes **"the tool"** (the GitHub door), which is a *different program* from the administrator tool
the gates were approved for. So the divergence is a **declared, pending** design update, already decided by the
owner. **For the owner/PROCESS to resolve when the admin tool is built:** whether A5/C3 land on the admin tool (not
on "the tool" of `06c` §5), and/or whether `06c` §5 L10 is re-worded, and how that squares with the `06d` §7
"no new gate" rule (the owner's 30 Nov approval is the sanctioned exception). Matches `records-audit-dd3.md` S3.
**Not resolved here.**

### S2 — `06` §3 cross-reference "deferred to the records store (part 10)" points at a part-10 item that does not exist (minor; flagged)

**Design wording** (`design/06-rules-permissions-and-changing-the-process.md` §3, L17):
> "Turning the fixed shares into a single live pool across a product's sessions, so a busy session may use an idle
> one's share, needs a shared fast store for the live count and is deferred to the records store (part 10)."

**Checked:** "records store" / "record store" appears **only** at `06` §3 L17 in the whole `design/` tree (grep: no
other match). Part 10's §2 (open design work, items 1–14) and §3 (unproven) contain **no** item naming the records
store or the deferred live write-pool. So the "(part 10)" cross-reference has no target: the thing it says is
"deferred to… (part 10)" is not actually gathered in part 10.

**Why minor and flagged, not asserted as substantive:** the *rule* (budget one product-wide allowance; live pool
deferred) is current and correct (matches dd3 "GitHub write budget" 30 Nov and dd2 "GitHub's limits"). Only the
pointer is imprecise — the deferral target is really the records/scale store that the admin-tool decision later named
Cloudflare (dd3, 30 Nov), which post-dates this design text. The dd3 admin-tool entry itself says this part-6 §3
reference "stays accurate — the pool is still deferred, this names only its store" (L194–195), i.e. the record treats
§3 as current. So: current rule, dangling intra-design cross-ref. **Flagged for a pointer fix (or a part-10 item),
not filed as a stale rule.**

### STALE — none other found in parts 6–10.

Checked each in-group design passage against the latest dated decision on its subject:
- `06` §3c GitHub budget ↔ dd3 "GitHub write budget" (30 Nov) + dd2 "GitHub's limits" (27 Nov): design says "not a
  division… per session… not divided per product… deferred to the records store." **Current** (agrees with the later
  decision; the dropped G3b per-product-config does not appear in the design — the un-folded G3b wording is a defect
  of the *record*, filed in `records-audit-dd3.md` C1/S1, not of the design).
- `06` §4 working rules ↔ dd "A refused act…" pt 2 + dd3 Group 6 (three-refusals folded out): design `06` §4 L23
  carries no three-refusals rule. **Current.**
- `06d` §7c version-move means ↔ dd "Moving a product to a Process4 version" + dd2 "limit on depth / fresh ROOT"
  (decision D, 27 Nov: ROOT fetches and refreshes, is not taken over for a move). **Current.**
- `06d` §7d PROCESS owner-start ↔ dd "PROCESS: who starts it and how others find it" (19–20 Nov). **Current.**
- `06d` §7e PROCESS reads ↔ dd2 "What PROCESS reads in full" (25 Nov). **Current.**
- `06e` §8 onboarding ↔ dd "Onboarding and setting up a product" (22 Nov). **Current.**
- `07` §1 fill-level/idle-compaction/depth rows ↔ dd "Claude accounts…" (idle compaction off) + dd2 "limit on
  depth" + dd "reading values" (50% fill). **Current.**
- `07b` §5 permissions-mgmt settings ↔ dd "Claude accounts, the environment's settings, and an account switch."
  **Current.**
- `09` §2 production signing keys / secrets in environment ↔ dd "Publishing a release, and where secret values are
  kept" (22 Nov: keys stay). **Current** (design `09` §2 keeps the "nothing physical keeps a key from another
  session" limit, consistent with the 22 Nov decision).
- Part 8 ↔ dd "Codex — Claude Code first, Codex later." **Current.**

---

## CONTRADICTION

**None found within parts 6–10** (neither NEEDS-OWNER nor RESOLVED-BY-LATEST internal to this group).

Checked the pairs most likely to clash:
- **`06c` §5 L10 ("holds none of the checks that could stop work") vs the A5/C3 gates:** not an internal design
  contradiction — `06c` §5 is internally consistent (the design currently carries no tool gate); the clash is
  design-vs-record and *already owner-decided with a declared-pending update*, so it is filed as **S1 (STALE,
  pending)**, not as a NEEDS-OWNER contradiction.
- **`06d` §7b "a change must not add a new test, gate, review or stop" vs A5/C3 (new gates):** not a contradiction —
  `06d` §7 L17 provides the mechanism ("Any change… is explained to the owner, who decides"), and the owner
  explicitly approved A5/C3 as the sanctioned exception (dd3 L184–185). Consistency to be *recorded in the design
  text* when the admin tool lands (noted under S1), not a live contradiction.
- **`06` §3c "deferred to the records store" vs dd3 admin-tool "Cloudflare store":** not a contradiction — dd3 says
  §3 "stays accurate"; the pool is still deferred, Cloudflare only names the eventual store. (Cross-ref imprecision
  filed as S2.)
- **`07` §1 "A session that holds more than one repository loads no deny list" vs the forbidden-commands rule:** not
  a contradiction — it is a measured carrier caveat; role sessions hold one repository (`07b` §3), so the deny list
  loads.
- **`07b` §4 act order (9 then 10) vs dd "Onboarding" note "the trial carried them out, act 10 before act 9":** not a
  contradiction — the design states the canonical order; the record notes the trial's observed order. No conflicting
  rule.

---

## DUPLICATE

**No true duplicate rule found within parts 6–10.** The apparent repeats are the design's intended structure, checked
one by one:

1. **The neutral rule → harness/host carrier mapping.** Rules homed in part 6 are restated by part 7 (Claude Code),
   part 8 (Codex) and part 9 (Cloudflare) **by design** (`00-index` §1, §4: parts 1–6 are harness-neutral, part 7/8/9
   carry each term). Examples checked and judged intended one-directional mappings, **not** duplicates:
   - approvals "loaded only at start" — `06b` §2 (rule) vs `07` tbl L14 (CLAUDE.md carrier);
   - forbidden commands — `06` §3 / `06b` §2 (contents + custody) vs `07` tbl L15 / `08` tbl (carriers);
   - "no session edits its copy of the process — held by text" — `06c` §5 vs `07` tbl L40 (carrier);
   - secret values / deploy token — (part 1 home) vs `07` tbl L20 / `09` §1 (carriers).
   Each carrier row adds the harness/host fact (the file, the API field, the account); removing it would break the
   neutral/carrier split. **Recoverable redundancy: none.**

2. **Part 10 gather-restatements.** Part 10 §§1–4 restate items marked elsewhere, which the part declares (L5). All
   checked in-group restatements carry a correct back-pointer and add the gather/trial/risk lens. **Intended, not
   duplicates.** One borderline case is flagged below.

**Borderline — one near-verbatim repeat *within part 10* (flagged, judged intended):**
- "Nothing physical stops a session building a product from changing the process's files, or from moving to a changed
  process" appears at **`06d` §7 L24** (home, Unproven), **`10` §3 L58** ("…and that nothing physical stops a
  product's session from changing the process (part 6, section 7)") *and* **`10` §6 L102** ("Most rules in this design
  are held by text alone. Nothing physical stops a session building a product from changing the process's files, or
  from moving to a changed process."). The two part-10 occurrences are in different gather sections (§3 Unproven vs §6
  Risks-with-no-trial). **Judgment:** intended — §3 gathers it as an unproven item, §6 as a synthesised risk — but it
  is the one place where part 10 states the *same sentence* twice, so a future tightening could drop one. **Not
  asserted as a defect.** (Note: `09` §2's "nothing physical keeps the *token's/key's value* from another session" is
  a *different* rule — secrets, not process files — and is correctly single-homed.)

3. **Checked and cleanly distinct (not duplicates):**
   - `06` §3a (what the forbidden list contains) vs `06b` §2c (how PROCESS keeps/places the list) — different facets.
   - `06` §1 "held by text" (general limit) vs `06c` §5 / `06d` §7 (specific instances) — general-rule-plus-instance.
   - `06` §6 fault path vs `10` §4 item 10 (the fault travelling, as a trial step) — rule vs trial exercise.
   - `07` §1 table vs `08` §1 table — different harnesses, parallel by design.

---

## Items carried to the map's cross-check list (OUTSIDE group G3 — not defects of this group)

- "The tool is each session's only door to GitHub" — `06` §3 (home) **and `00-index` §6 glossary**; confirm the
  glossary line is an intended stub (see `design-map-g3.md` cross-check #1).
- The 60,000-byte maximum and reading figures — cited `07` §2, homed **part 5 §2** (#4).
- Secret-values home — carriers `07`/`09`, home **part 1 §2–3** (#3).
These are for the part-0/1/5 auditors; flagged, not classified here.
