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

## The first fix was ineffective (PR 540, #42) — why
PR 540 kept "a merged conversion PR exists" and, **where a merged `drop/*` PR was among `prs`**, required the module's uses
file to still be present. But all three call sites pass a **job-filtered** list to `hasConverted` (`round.mjs` `.filter(jobOf)`;
`notify.mjs`/`commands.mjs` the `JOB.test`/base filters), and a `drop/*` branch is **not** a job (`JOB = /^job\/…/`), so the
drop PR was stripped before `hasConverted` ever saw it. The `prs.some(startsWith('drop/'))` test was therefore always false:
the drop was never detected, every pre-drop conversion still counted as converted, and the fault stood. ARCH #38 found this
via coordinator #18. (PR 540's own tests passed because they fed the drop PR straight into `hasConverted`, the one place
production never does.)

## The real fix (tool correctness; matches design part 3 §5; adds no gate — rule 2) — IMPLEMENTED (PR 552, #44, `bf6551b`)
Detect the drop from the **FULL** pull-request list into the tranche, not the job-filtered one, and judge converted-ness by
**when** a conversion merged relative to the drop — uses-file presence is not consulted at all:
- `round.mjs`: new `dropMergedAt(allPrs)` = the merge time of the latest merged `drop/*` PR in the full list, or null.
  `hasConverted(prs, blockOf, module, dropAt)` = a merged conversion-kind PR for the module exists, and (no drop → true;
  after a drop → a conversion-kind PR for it merged since the drop, `merged_at > dropAt`). The `hasUses` parameter is gone.
- `readView` (round.mjs), `notify.mjs` (`isConverted`) and `commands.mjs` (job-block `converted`) each compute `dropAt` from
  the full list before job-filtering, and pass it in.
- **Why not uses-file presence** (ARCH #38's catch): a uses file can be written after a drop by a **non-conversion** source —
  journey-check's uses file landed via a non-job bulk PR after the drop, no conversion since, and main has none; the uses-file
  rule would have wrongly kept it converted. "A conversion merged since the drop" is the correct, self-correcting signal.
- **No drop (every existing case):** `dropAt` is null → a merged conversion stands, exactly as before. So all existing tests
  pass unchanged and the who-is-told fixtures are unaffected (notice-proof 10/10).
- Tool tests (round.test.mjs): `hasConverted` across the drop cases (conversion since → converted; only a told/ordinary job
  since → not; nothing since → not; never-converted → false), and `dropMergedAt` reading the drop from a list that still
  holds job PRs (the regression PR 540 missed). test:fast 444 green.

## Remediation path (the owner's one action)
The fix is merged to main (`bf6551b`); civicsmith pins an earlier version, so it picks the fix up only by **moving to the
latest version again** (ARCH: bump `process.json`, the usual move). On that re-move the reverted modules read unconverted
(no conversion merged since the drop) and `next-job` offers their conversions; wrong notices stop. Modules in flight are
unaffected. The re-move is a product action on the owner's word (his one instruction in the coordinator's session), and it
also carries the other #43/#44 tool fixes.

## Edge considered
A module converted in a **prior** tranche whose conversion merged to main (before any drop) is unaffected by a later drop:
its conversion's `merged_at` predates the drop, but so does no later drop touch main's conversion — in a product whose main
holds prior conversions it would read not-converted after a drop and be re-offered a cheap no-op conversion, which is
self-correcting and far better than silently skipping. civicsmith's main holds no prior-tranche conversions, so this does not
arise for it.
