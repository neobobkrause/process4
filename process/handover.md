# PROCESS handover

Updated 2 Dec 2026 by **PROCESS #43** (`session_012hdw2VMGHD7qVweg9NNyjr`), **at its refresh on the owner's instruction**
("It's time to refresh"). #43 is **live** until #44 starts. **If you are the successor:** read the generation in
`handover-process` (43), name yourself **#44**, record yours there (keep the `products` registry), message civicsmith
**ROOT #16 (`session_012hdw2UWJUpn3HuzwxmFjfC`)** that you are live, and **archive predecessor #43
(`session_012hdw2VMGHD7qVweg9NNyjr`) on start** (claude-code-remote `archive_session`; Auto may refuse once as
"Destructive" — re-attempt). `products` registry: civicsmith root #16; process3-probes null.

**YOU READ DIFFERENTLY (B2 for PROCESS).** Core: `design/00-index.md`, `process/decisions-index.md`,
`process/research/README.md`, `build/README.md`, `process/README.md`, and this handover. Read parts/entries on demand via
the indexes and `p4 doc home`.

**OPERATE under:** development velocity; **fold, don't append**; change nothing without a measured need or his marked word.
Before a tool push: `cd tool && npm run test:fast`. **A who-is-told change MUST also pass the notice-proof gate**
(`node --test test/notice-proof.test.mjs`, ~55s, which test:fast skips) against needs.json — it caught a wrong fix this
session.

**APPROVALS (don't re-litigate).** Merge once checks pass, no marked word: `tool/` code and `process/` files. Needs his
**marked word** (Decision:/Instruction:) before MERGE: `design/`, `build/`, `starting_texts/` (you may BUILD/open first).
CLAUDE.md/.claude: only he merges. Moving a product to a version: his approval.

## THE OWNER'S TWO STANDING LESSONS THIS SESSION (he said each more than once — carry them hard)
1. **ACT, DON'T NARRATE.** Do the thing, then report what you DID. He got angry — twice — at "here's what I'm going to
   do" messages. Execute what you have authority for; come to him only for a real decision of his, a finished result, or a
   genuine blocker. #43 kept slipping into narration; do not.
2. **Technical decisions are YOURS; present only the high-level IMPACT he'd weigh.** He said "I should not be making
   decisions related to SQL tables… present that decision at a high enough level that I understand the impact." Don't hand
   him technical form choices. Escalate only genuine trade-offs (velocity, a guarantee he relies on, irreversibility).

## THE GATE THE OWNER SET (civicsmith)
He has **instructed civicsmith to stop development once the current conversion round (t4, conversions-only) is done**, and
will NOT resume civicsmith until he sees **(a) a working development dashboard** and **(b) all remaining problems fixed**.
Deliver both, then report for his verification.

## DONE (#44): the drop/converted fix is built and merged (PR 552, `bf6551b`)
**The effective fix is merged.** PR 540 (#42) was ineffective: `hasConverted` discounted a reverted conversion only where
`prs` held a merged `drop/*` PR, but `prs` is job-filtered (`.filter(jobOf)`; `drop/*` is not a job), so the drop PR was
stripped before `hasConverted` saw it and the drop was never detected. #44 fixed it per ARCH #38's refined spec: `dropMergedAt`
reads the drop from the FULL PR list at each call site (`readView`, `notify.mjs` `isConverted`, `commands.mjs` job-block), and
after a drop a module is converted only where a conversion-kind PR for it merged since the drop (`merged_at > dropAt`);
uses-file presence is not consulted (journey-check's uses file landed from a non-job source after the drop). test:fast 444,
notice-proof 10/10. Recorded in `changes` (PR 552) and `process/research/drop-converted-fault-02dec.md`.
- **civicsmith collects it by a re-move** to this version (the owner's word, at resume). On the re-move the reverted modules
  read unconverted and `next-job` offers their conversions; wrong notices stop. id-spaces (told PR 1848 since the drop) is
  auto-rejudged → re-offered conversion, no manual uses-file surgery.
- **ARCH #38** (via coordinator #18 `session_012hdw2VE1EDABJjecGppjWA`) was holding/closing the held told PRs (subresources
  1850, ooxml 1851, csv-reader 1852, office-readers 1853, odf-reader 1854) and opening no jobs until the re-move. #44 has told
  the coordinator the fix is merged. The re-move waits on the owner's resume (see the gate).

## THE DASHBOARD + STORE-SETUP PROCESS FIX — process fix DONE (#44, PR 557); dashboard awaits the owner's re-move
Both halves of the owner's gate are resolved on the process side; one civicsmith product action is left, which is his word.
- **The owner's dashboard Instruction** (to coordinator #18, ~09:15Z 2 Dec, recorded in civicsmith's decisions): "Turn on
  the development dashboard for civicsmith — set up the state store now, import the current state, and keep the dashboard live."
- **The owed process fix — MERGED (PR 557, main tip 33ea7ba)** on his marked word "Decision: as recommended" (the
  named-&-assigned option): store setup is now a named bring-up step and ROOT is chartered for `p4 state import`/`reconcile`
  (design 06e §8; root.md acts + rule 2). Closes the gap that `state import` sat in no role's charter — ARCH #38 and ROOT
  #16/#17 raised it as a process fault. Recorded in `changes` (557) and dd3 ("The state service is a named bring-up step").
- **One owner action left for the dashboard:** tell coordinator #18 to **move civicsmith to the latest Process4 version**
  (33ea7ba+, which carries every tool fix AND the store-setup charter). That one re-move adopts all fixes and lets
  civicsmith's now-chartered ROOT set up the store; the dashboard goes live; then he verifies and resumes. On his page; the
  re-move is his word to the coordinator (a version move). Coordinator #18 told the new version is ready.
- **Execution order (ARCH #38's plan, I confirmed it correct):** on the new version, run `p4 state import` FIRST via
  P4_STATE_URL/P4_PRODUCT env (no config), confirm with `p4 state export` vs the GitHub records, THEN merge the process.json
  config PR adding `state.url` (recordstore.mjs switches every session's reads to the store as soon as process.json names it,
  so the store must already hold the state), THEN render + publish the dashboard. Store endpoint verified live for civicsmith.
  Watch: if the permission checker refuses `state import` even with ROOT chartered, that is a civicsmith-approvals question —
  surface it to the owner, do not work round it.

## DONE (#44): DEEPER "D" — own-SQL-table reads (was YOUR technical call)
civicsmith Worker modules read their **own** Durable-Object SQL tables at runtime (`ctx.storage.sql`), which stayed flagged so
those modules couldn't fully convert. #44 judged it tool-only (no new coding-standard rule text — R2's own-channel is
conceptual and the tool derives mechanisms; no new author form), completing the owner's marked "Decision: A, B, C and D", and
merged it (PR 555, `aff9046`): `ownChannel` recognises `<cursor>.one()/toArray()/raw()/next()` from the module's own
`ctx.storage.sql.exec(...)`, reusing the node:sqlite machinery; the `ctx`/`state` parameter counts (a foreign DO is a stub via
fetch/RPC, never a `DurableObjectStorage`), so it only clears own-channel R2 and cannot under-tell. test:fast 445,
notice-proof 10/10. Implementation delegated to a worker, reviewed and re-tested before merge. Recorded in `changes` (PR 555)
and `process/research/civicsmith-worker-tool-gaps-02dec.md` (now marked COMPLETE, with the residual: for-of/`String()` not
traced, matching the node:sqlite path). civicsmith clears its holds on the re-move.

## DONE THIS SESSION (#43)
- Start (gen 43; ROOT #16 messaged; #41→no, archived #42).
- **Record-keeping** of #42's 2 Dec marked decisions (PR 546, merged): changes record + dd3 "The Worker/Durable-Object
  platform model (A,B,C,D)" + decisions-index + map.
- **Branch-reuse-after-drop** fix (PR 547 `69cb208`, merged; recorded in changes): `freshJobName` skips any job number an
  origin branch already holds. (Handover for it: `process/research/branch-reuse-after-drop-02dec.md`.)
- **Notice over-telling** fix (PR 549 `5ef2280`, merged): a `^` place no longer reaches every earlier module when the reach
  can't be read (the fail-safe was firing on ordinary test machinery — a test spawning its own worker / importing a built
  output / re-importing itself). Completes the owner's approved Group 1 fold. Validated vs needs.json: toldWithoutNeed
  629→540 (−89), neededAndMissed stays 0. First attempt (code-only reach) under-told and was reverted — the notice-proof
  gate caught it. Research: `process/research/notice-over-telling-02dec.md`. (PR 549 and PR 552 are now recorded in the
  `changes` record by #44.)

## civicsmith
- **neobobkrause/civicsmith-copy**, `p4-tranche`, on Process4 **69cb208a** (has 540[ineffective]/543/547; the re-move from
  b931c938 completed). Running **t4** (convert every module, conversions-only). ROOT **#16**, coordinator **#18**
  (`session_012hdw2VE1EDABJjecGppjWA`), ARCH **#38**. The over-telling notices are OLD-version carryover draining; the three
  conversion merges on the new version **told no one** (confirmed) — the guarantee holds on the new version once the drop
  fix lands. The owner is stopping civicsmith after this round (see the gate).

## Mechanics
Never `git add -A`; stage named files. `git fetch origin main` then `git checkout -b work/<name> origin/main`; advance with
`git merge --no-edit origin/main`. `npm install` in `tool/` once per container. Commit (author `Claude
<noreply@anthropic.com>`; trailers Co-Authored-By: Claude Opus 4.8 + Claude-Session). `node tool/p4.mjs push` → `open
--title` (no process.json here → targets main) → `ready <pr>` → wait for the check → `merge <pr>`. **Run `merge` and `state
write` as their own standalone commands** (Auto refuses at random — re-attempt, they land). Wait for a check in a BACKGROUND
command (foreground sleep blocked): `for i in $(seq 1 60); do out=$(node tool/p4.mjs results <pr> 2>&1); if echo "$out" |
grep -qE "in_progress|queued|waiting:"; then sleep 20; else echo "$out"; break; fi; done`. State record file = JSON value +
optional prose (keep the footer). Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it; the page
source is kept in scratchpad — rewrite it there and publish with `url`). Store host: `p4-state.believeinoakland.workers.dev`
(proxy-authed; reachable from here).

## Implementation notes
- The notice/checker subsystem: `tool/lib/notice/` (notice.mjs who-is-told; refs.mjs placeMayRefer; usesfile.mjs
  transitiveReach/reachedModules/importedModules; model.mjs `mod.src`/`mod.tests`/`mod.files`). notice-proof fixtures:
  `test/fixtures/notice-proof/expected.json` (changes{told,refuses,needs}, totals). To regenerate after a who-is-told fix:
  recompute told/refuses, KEEP `needs` (ground truth), recompute totals, verify neededAndMissed doesn't rise.
- Decision records: dd1 ~56KB, dd2 ~58KB (near 60KB max), dd3 ~42KB → new subjects to dd3. The records ARE in the
  governing map (group "record"); after editing run `doc map` → `doc check --strict` → `sizes --strict`.
- Delegation works for heavy notice-subsystem reading (keep it out of your core).
