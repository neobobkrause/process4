# Process fault: a dropped tranche does not un-convert its modules in the tool's eyes (2 Dec 2026, PROCESS #42)

## The fault (civicsmith, passed ARCH #35 → coordinator #16 → PROCESS, unchanged)
After civicsmith dropped tranche t3 (on the latest Process4, b931c938; t4 "convert every module" open), the tool still
counts every module whose conversion pull request merged in t3 as converted, though the drop put that module's code and
tests back to main's and deleted its uses file (setup-words: code now equals main's, no uses file, yet `next-job` skips its
conversion and goes straight to doctypes). So ~33 modules the conversions-only purpose needs converted get no conversion
job, and their users are told of their changes as if they were converted. Design part 3 §5: "every module goes back
together to the main branch's code." The other ~170 modules' conversions proceed. "Stops part of the work, not all"
(design part 6 §6) → waits for the owner at PROCESS.

## Diagnosis (measured in the tool at b931c938 = current main)
`view.converted(module)` = `hasConverted(prs, blockOf, module)` (`tool/lib/round.mjs:73`): true iff a **merged** job PR of
kind `conversion` exists for the module. This is pure GitHub history. A drop is a *new* merge that reverts code and deletes
the module's uses file (`drop` in `commands.mjs:252`, restores/deletes uses files via `isUsesPath`), but it does **not**
un-merge the original conversion PRs — so `hasConverted` still returns true. `workOf` (`round.mjs:109`) then does not
return a conversion job, so `next-job` skips the module. Three call sites read this history-only signal:
- `round.mjs:145` `readView.converted` → `next-job`, `workOf`, `round-done` (the skipped-jobs harm).
- `commands.mjs:378` (the per-module `converted` when writing a job block).
- `notify.mjs:239` `isConverted` (the wrong-notices harm — "told as if converted").

The drop already does the right thing to the **tree** (uses file gone, code = main's); only the tool's converted-detection
ignores the tree. The store/reconcile path (`migrate.mjs:24`) uses the same `view.converted`, so it has the same root; the
live bite is the GitHub path because civicsmith is not on the store.

## The fix (tool correctness; matches design part 3 §5; adds no gate — rule 2) — IMPLEMENTED
`hasConverted` keeps "a merged conversion PR exists," and **where a drop has merged into the tranche** it additionally
requires the module's uses file to still be present on the tranche tip. The conversion writes the uses file; every later
job rewrites it; a drop deletes it (back to main's, which for a pre-standard module is none). Gating the uses-file check on
a merged `drop/*` PR means:
- **No drop (every existing case):** behaviour is exactly as before — the merged conversion stands, the uses file is unread.
  So all existing tests pass unchanged and no fake needs a uses file.
- **After a drop:** a module is converted only if its uses file is present — gone → reverted → re-offered (the ~33); present
  → converted on main or re-converted since (handles a module converted in a **prior** tranche that merged to main, which a
  drop does not touch — a merged-timestamp rule would have wrongly voided it).
It only ever *removes* converted-ness vs. today, and only after a drop. No new gate/test/stop (rule 2).
- `usesfile.mjs`: `hasUsesAt(root, cfg, module, ref) = readAt(...usesPath...) !== null` (reuses the null-on-missing
  primitive `readUses` relies on).
- `round.mjs`: `hasConverted(prs, blockOf, module, hasUses?)` — if a merged `drop/*` PR is among `prs` and `hasUses` is
  given, converted = `hasUses(module)`; else the merged conversion stands. `readView` passes
  `(m) => hasUsesAt(ctx.root, cfg, m, 'FETCH_HEAD')`.
- `commands.mjs` (job-block `converted`) and `notify.mjs` (`isConverted`): pass the same predicate (notify at the merge
  commit `after`).
- Tool test (round.test.mjs): no drop → converted; drop + uses file gone → not converted; drop + uses file present →
  converted; never-converted → false. Full fast suite green (433).

## Remediation path (the owner's one action)
The fix lands as a new main commit; civicsmith pins b931c938, so it picks the fix up only by **moving to the latest version
again** (ARCH: bump `process.json`, the usual move). On that re-move, the ~33 dropped modules read unconverted (their uses
files are gone) and `next-job` offers their conversions; wrong notices stop. The ~170 in flight are unaffected. The
re-move is a product action on the owner's word (the move decision: his one instruction in the coordinator's session).

## Edge considered
A converted module that legitimately had no uses file would read not-converted and be re-offered a (cheap, ~no-op)
conversion. Conversion writes a uses file from the module's code even for an empty-providers module, so this is the drop
case in practice; the test covers it, and re-offering a no-op conversion is self-correcting, far better than silently
skipping 33 modules.
