# FIXER B (round 4): who is told, the merge's reading, the notice proof

Read `/tmp/claude-0/s/851480247573/scratchpad/fix4/common.md` first and follow it. Your branch name: `fix4-b`.

## Your files
`tool/lib/notice/`, `tool/lib/mergeread.mjs`, `tool/lib/build/merge.mjs`, `tranche.mjs`, `fill.mjs`,
`tool/lib/usesfile.mjs`, `tool/lib/github.mjs`, `service/src/store/rows.mjs`, `told.mjs`, `uses.mjs`, the lines of
`service/src/store/reads.mjs` in the /preflight route that build the changed list and call the lookup or `told`
(those lines only), the notice proof, its fixture and its helpers (`tool/test/notice-*.mjs`, `told*.mjs`,
`tool/test/fixtures/notice-proof/`), and the tests of all these (`mergeread*`, `build-merge*`, `build-tranche*`,
`build-fill*`, `what-changed*`). Not `tool/test/whole-run*.mjs` except to correct an expectation your own fix
changes (say which). Everything else is FIXER A's.

## To fix, each by the sentence named (N-numbers are those of round-3-open.txt)
1. The notice proof measures the store's REAL lookup (N27, N14). Either the proof's who-is-told runs through the
   store's own SQL lookup (`service/src/store/uses.mjs` lookup, on workerd through Miniflare, as told.test's
   real-path tests do), or a test holds the test lookup (`tool/test/told-lookup.mjs`) equal to the real one over
   the proof's own rows, every change of the 150. Prefer the first if it keeps the proof under about two minutes;
   say which you did and the time. The proof's words say exactly what it replays: `told()` over the rows, and
   which of the merge step's filters it does and does not apply (service/src/store/merge.mjs:98-107). If the
   totals (235 told / 142 without need / 19 missed) move, report each moved case and why; do not re-record a
   case to hide a difference between the two lookups: a difference is a fault in one of them, to fix or report.
2. `merge --meaning` (E43). Design: "a meaning the job declared or ARCH names is a change of that item"; round 1
   ruling 94: ARCH names a meaning on ITS OWN change at `merge <pr> --meaning`, which has no job row to hold it.
   So: (1) `--meaning` on a job's pull request is refused before anything is merged, saying the job declares its
   own; (2) a meaning for an item of a second module the merge changes is attributed to THAT module; (3) where
   GitHub merged but the recording failed and another command records the merge first, the message says plainly
   that the meaning was not carried and to whom it was not told (no new store, no retry: only true words).
3. `p4 check` and `p4 uses` read no stale `<module>.uses.json` (E44; requirement 36: "GitHub holds none").
   Remove from `tool/lib/usesfile.mjs` the fallback to the copies of a uses file left in the product
   (`authoredCopies`, :91-99) and the read in `declaredUses` (:213-220), so that no caller can read one; remove
   what that leaves dead (the folder reader if nothing else needs it). If `tool/lib/build/code.mjs` (FIXER A's)
   must change, report the exact lines; do not edit it.
4. The preflight (N9; your lines of reads.mjs only). It builds its changed list with the same "asks less" mark the
   merge uses, so a change that only drops a member shows no place outside the standard and no order fault as
   "would be told"; and it sends `files: true` only where the branch's rows show the module's files differ from
   the current ones (if rows cannot show that, do not guess: send it false before a push that changed nothing and
   report what the rows can and cannot tell).
5. "Asks less" with an addition beside it (N10). design/02 section 7 point 3: "unless it only asks less of what it
   took (a kind widened in place, a member dropped)". An item that drops a member from what it takes and
   otherwise only adds (an addition is no change, requirement 24) is "asks less": mergeread.mjs:98 and
   compareItem's words must agree. Test it.
6. Do NOT change a copy of a copy (N11): the design does not say whether a chain counts. Leave it; PROCESS lists
   it for the owner. Do NOT change merge's wait or `endModuleFirst` (N12, N13: with the owner or the texts).
7. Leftovers: `printHappened`'s `round` option, which no caller passes, and its comment (E23;
   tool/lib/build/merge.mjs:91-98); `READING` in tranche.mjs:26, printed and read by nothing (N31; design section
   7 keeps the fill's READING of every module's rows for a version move, not a number: remove the number and its
   print); tool/lib/notice/ts.mjs:4 unused import (N30).
8. FIXER A moves the test-only `service/lib/store-local.mjs` to `service/test/store-local.mjs`. In YOUR test files
   import it from wherever it stands at your head (leave the old path); PROCESS carries the importers when it
   joins the two branches. Just list the files of yours that import it.
