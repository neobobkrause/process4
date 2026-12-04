# Archive: `research-notices.md`

Archived entries of `research-notices.md` (resolved or superseded), moved here by `p4 doc archive`; read on demand.

**Two civicsmith faults (3 Dec)** — `civicsmith-faults-03dec.md`: **(2) host description gaps — FIXED (#56):** `node:util`
(promisify and its pure kin `in`; deprecate/parseArgs `out`) and `NodeTestContext`'s hooks/signal described and classified
(host.d.ts, facilities-build.mjs, facilities.json; host-gaps test; test:fast 489). **(1) a job on an older tool** — an ARCH
miss at a version move (ARCH rule 6 already requires bringing open jobs onto the new version), not a tool fault. **RESOLVED —
"Decision: As recommended" (3 Dec, option 2). BUILT (#56):** `p4` prints a warning when the running copy's commit differs from
process.json's (`versionWarning`, config.mjs; silent on GitHub's machines); dd4.

**The tool attributes a host global to a node_modules .d.ts** — `node-modules-dts-global-03dec.md`: pdf-pixels #8 (civicsmith
PR 1905, via coordinator #23, 3 Dec) — `p4 check pdf-pixels` raises 63 false order faults because the means/uses reader reads
esbuild's `pdf-worker/node_modules/esbuild/lib/main.d.ts` (`declare global { interface URL {} }`) as pdf-worker declaring the
host global `URL`, so every plain `new URL(...)` looks like a use of pdf-worker (later in order). **FIXED (#54):**
`moduleOfFile` (model.mjs) now returns null for any `node_modules/`/`.git/` path, mirroring `walk()`'s exclusion, so a package
`.d.ts` under `<module>/node_modules` is no longer attributed to the module (test:fast 482 + new tool/test/model.test.mjs).
NON-BLOCKING (pdf-pixels was recorded blocked). **RESOLVED.**

**The reader's walks loop on a cyclic directory symlink** — `symlink-walk-cycle-03dec.md`: pdf-reader #8 (civicsmith, 3 Dec) —
`p4 check` overflowed the stack in `model.mjs` `walk` on a worktree whose `node_modules` symlinked back into the checkout; the
container filesystem reports the symlink as a real directory through readdir, so the walk descends into the cycle. **FIXED (#54):**
a real-path cycle guard in `model.mjs` `walk` (enter each real directory once, whatever the filesystem reports the entry kind as)
+ `otherFiles` (refs.mjs) `statSync`→`lstatSync` so it never follows a symlink. Could NOT be reproduced locally (this FS reports
the symlink correctly); guard is correct-by-construction; `tool/test/symlink-walk.test.mjs` + test:fast 484 green. NON-BLOCKING. **RESOLVED.**

**Notice over-telling** (civicsmith court-citations #4, confirmed on 69cb208a, 2 Dec) — `notice-over-telling-02dec.md`:
a `^` (outside-standard) place was told of **every earlier module** whenever `transitiveReach` returned `cannot` — tripped by
ordinary **test** machinery anywhere in the closure (a test spawning the module's own worker by a variable path, importing a
built output/data file, or re-importing itself). This contradicts the owner's approved Group 1 fold ("`^` reaches only
transitive providers, not every earlier module; `*` only for an unresolved computed import"), so a bug (completes the fold),
PROCESS authority. **FIXED** (#43): dropped the `reachCannot` broadening of `^` places — a `^` place reaches only its readable
transitive providers (code **and** tests' clean imports), only a genuine `*` place stays broad. A wrong first try (code-only
reach) under-told reports (its test cleanly uses bookings) and was reverted; the notice-proof gate caught it. Validated vs
needs.json: toldWithoutNeed 629→540 (−89, all `meter`'s over-tells), **neededAndMissed stays 0**, meter still told where
needed (6 cases); fast suite 443 green, notice-proof 10/10. civicsmith collects it on its final re-move. The 2b point-3
breadth question is moot for this cause. **RESOLVED.**

**The over-conservative-rules fold** (COMPLETE, merged) — `conservative-rules-implications-29nov.md`: the researched
implications behind the fold (grounds; supersedes the raw audit `conservative-rules-audit-29nov.md`). **RESOLVED.**

- **2 Dec** — the Worker/Durable-Object platform cluster (`civicsmith-worker-tool-gaps-02dec.md`) is COMPLETE on the owner's
  "Decision: A, B, C and D": A/B/C and node:sqlite-D in PR 543 (#42), and the workerd `ctx.storage.sql` own-table part of D
  (PR 543's backlog item 1) in PR 555 (#44) — all tool-only, no new coding-standard rule text. Civicsmith clears its
  Worker own-storage holds on its re-move. See that file for the residual (for-of/`String()` not traced, matching node:sqlite). **RESOLVED.**
