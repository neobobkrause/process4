# Fold experiment — defects register (deferred fixes)

The owner's instruction (30 Nov 2026): keep track of defects the experiment finds, but **make no edit to
the live canon until the experiment is complete.** Whether we adopt the modern mapped design or keep the
current one, these fixes (and any others found) are applied at that decision point. This file is the running
list. Each entry: what is wrong, where, the correct state, and whether it needs the owner or is a clean
record-maintenance fold.

## Record-staleness defects (verified against the live files)

These are decision-record entries whose "rule as it now stands" was left un-folded after a later decision
changed it — the design was updated, the record was not. All three are **record-maintenance folds**, not
owner questions: the owner already decided the superseding rule (the 29 Nov over-conservative-rules fold).
His exact dated words stay; only the derived "rule as it now stands" is brought current.

1. **Merge wait — "and theirs in turn".** `process/design-decisions-2.md` line 60 ("The round…", item 2)
   still reads "…read at the tranche's newest commit and at the job's head, **and theirs in turn**". The
   29 Nov Group-3 fold narrowed the merge wait to **direct providers** ("not theirs in turn"); the design
   (part 2 §8, line 141) is already current. Fix: fold the DD2 entry to "direct providers … not theirs in
   turn." Latest decision: 29 Nov (Group 1–6 adoption).

2. **Package/host version bump — "a real change of version tells".** `design-decisions-2.md` lines 251–252
   ("Who a change tells", item 7) still says "a real change of version tells as point 4 says (decision 1-A)".
   The 29 Nov Group-2 fold **removed** the auto-notify on a package/host version bump (owner: "package/host
   retest removed"). The design slice does not carry the version-tells rule. Fix: fold DD2 item 7 to "a
   package/host version bump auto-notifies no one; the exposure is caught at the using module's next job, the
   walks, and the release-time install and update." Latest decision: 29 Nov.

3. **Failed-run count — "block at the fifth".** `design-decisions-2.md` line 110 ("A job's tests…", item 4)
   still says "the count that brings a fresh session (the third failed run) and a block (the fifth)". The
   29 Nov Group-4 fold set **blocked at the third failed run, no fresh-session retry and no fifth-run
   threshold**; the design (part 4 §10) is already current. Fix: fold DD2 item 4 to match. Latest decision:
   29 Nov.

## Other findings (non-defects, noted for the fold)

- **No-stated-type constant, mild under-spec.** Design 02 §6–§8 does not spell out that a constant with *no*
  stated type has its value as its type (so a change to it is a stated-type change and tells), though the
  record does (`design-decisions-2.md` line 326). Not a contradiction — both passages can be true — but the
  modern clone should state it once, explicitly, in its home. (Source: fold-experiment contradictions.md,
  "Examined and found NOT a contradiction".)

## More to come

Appended as the experiment folds further parts. Nothing here is applied until the adopt-vs-keep decision.
