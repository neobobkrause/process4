# Fold experiment — notes on the §6–§8 clone

## Byte size: before vs after

| | Bytes |
|---|---|
| **Before** — SLICE `02-…md` §6–§8 (lines 47–143), as given | **24,378** |
| **After** — `clone-part2-notice.md` (total file, with preamble + headings + `[C#]` tags) | **27,223** |
| After — rule prose only (clone minus preamble and all `#`/`##`/`###` heading lines) | ~24,206 |

**The folded clone is ~2.8 KB larger than the slice, not smaller.** This is the headline cost finding, and it
is honest: a *faithful, conservative* single-home fold of this slice does **not** shrink in bytes. Two forces
cancel:

- **Dedup removed only a few hundred bytes of true repetition** (see list below) — far less than stage 1's
  gross "20–25% redundant" estimate.
- **The single-home map added scaffolding**: a ~1.1 KB preamble, ~40 descriptive subsection headings, and 33
  `[C#]` trace tags.

The real product of the fold is **navigability (one rule, one home)**, not byte reduction. The "20–25%"
figure measured *overlapping surface text*; the *recoverable* redundancy, once you keep every rule's meaning,
conditions and exceptions, is much smaller — most "overlap" is a general rule plus a specific detail, and both
must stay.

## What I merged / deduplicated (true repetitions collapsed to one home)

1. **Owner's domain/range definition** — stated/echoed 3× in the slice (lines 63, 90, 92) → **once in 7.1**;
   7.5 and 7.6 now use the terms without redefining them.
2. **"A conversion's merge tells no one"** — 3× (lines 98, 111, 121) → **once in 7.14**; 7.9 and 7.11
   reference it.
3. **"Nothing where no running code changed"** — scattered (lines 50, 51, 117, 121) → **once in 6.2** as the
   general rule; the conversion (7.14) keeps "runs tests only where running code changed" as its defining
   property.
4. **"Declared uses = the uses file"** — defined twice (lines 56, 94) → **once in 7.7**; 6.8 references it.
5. **"Told of nothing before its conversion merges"** — twice (lines 98, 111) → **once in 7.9**.
6. **C28 rule 1** ("users are found by reading their uses files") — a verbatim duplicate of the who-is-told
   lookup → **folded into 7.9**, the rule dropped from the six-rule block.

That is the complete list of genuine dedup. Everything else the inventory flagged as "repeats/overlaps" turned
out to be **general-rule-plus-detail or distinct facets**, kept in separate homes and cross-referenced (see
the trace's "possible-but-uncertain merges — flagged, not merged").

## Where single-home strained / what was hard to place

1. **The "Rules for the tool" block (C28) was the hard case, and the opposite of what stage 1 flagged.**
   `report.md` called the six-rule block (lines 127–134) "the clearest single lump of append-cruft … largely
   a restatement." On close reading, **only 1 of the 6 rules is a true duplicate.** Rule 2 is the sole home
   of the transitive-provider / unresolved-computed-import detail (DD3 Group-1 Rule-1); rule 3 carries a
   unique owner quote; rules 4, 5 and 6 (comment-names-the-kind; call-by-name through the operations table;
   same-moment/same-version determinism) appear **nowhere else in the slice.** I distributed the five unique
   rules to their natural homes (rule 2 → 7.7 uses-file, rules 3–6 → 7.8 coding-standard) and folded only rule
   1. **This is the experiment's most important single data point: a stage-1 "redundant lump" label, taken at
   face value, would have dropped four live rules and an owner quote** — precisely the wrong-merge failure the
   brief is testing for. Trusting the inventory's own clause list (which preserved the detail) over the
   report's summary label is what saved it.

2. **Distributing C28 means one clause lives in three homes.** Single-home is clean *per rule* but not *per
   slice-clause* here: the slice bundled six distinct tool rules under one heading. The fold had to break the
   bundle to give each rule its true home. Documented fully in the trace so the mapping stays auditable.

3. **Marked-bound-lines (4 mentions) resisted merging.** The four mentions are four different facets (a means
   component; an action the job takes; a change-test; a mechanism with its owner quote). Merging would have
   conflated them, so all four stay — a case where apparent redundancy is real distinctness.

4. **The no-stated-type-constant under-spec.** `defects-register.md` suggests the clone add an explicit
   statement. I did **not**: the slice does not state it, so adding it would be inventing a rule, which the
   fold forbids. Flagged as a conscious preservation call, not an omission. (If the modern-mapped design is
   adopted, this is a one-line clarification the owner can approve — but it is a *change*, not a fold.)

## My effort (a real-world cost data point)

- **Files read: 6** — `inventory.md` (24,426 B), `contradictions.md` (12,178 B),
  `design/02-modules-jobs-tests-and-the-notice.md` (full, 30,725 B), `report.md` (5,549 B),
  `defects-register.md` (3,190 B), plus measurement/verification of the slice. **≈ 76 KB read.**
- **Files written: 3** — `clone-part2-notice.md` (27,223 B), `trace-part2-notice.md` (~11 KB),
  `clone-notes.md` (this file).
- **Tool calls: ~10** — 3 batched Read calls, 3 Bash verification calls (byte sizes, quote-presence greps,
  clause-tag counts, line-wrap confirmation), 3 Write calls, 1 directory listing.
- **Shape of the cost.** The *fold itself* was fast once the inputs existed. The expensive, judgment-heavy
  work was **not** the rewriting but **deciding what may be merged** — and the single most valuable decision
  (not collapsing the C28 block) came from distrusting a stage-1 summary label and re-reading the primary
  text. For a product repo of many such slices, the lesson is that a fold cannot be driven mechanically off a
  redundancy score; each flagged overlap needs a primary-source check, and that check is the real cost.
