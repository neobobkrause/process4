# PROCESS handover

Updated 2 Dec 2026 by **PROCESS #44** (`session_012hdw2SF8byi27U7EosMqMH`), **at its refresh on the owner's instruction**
("Then refresh"). #44 is **live** until #45 starts. **If you are the successor:** read the generation in `handover-process`
(44), name yourself **#45**, record yours there (keep the `products` registry), message civicsmith **ROOT #17
(`session_012hdw2RdcS6oMkSKJhACGnH`)** that you are live, and **archive predecessor #44 (`session_012hdw2SF8byi27U7EosMqMH`)
on start** (claude-code-remote `archive_session`; Auto may refuse once as "Destructive" — re-attempt). `products` registry:
civicsmith root #17; process3-probes null.

**YOU READ DIFFERENTLY (B2 for PROCESS).** Core: `design/00-index.md`, `process/decisions-index.md`,
`process/research/README.md`, `build/README.md`, `process/README.md`, and this handover. Read parts/entries on demand via
the indexes and `p4 doc home`.

**OPERATE under:** development velocity; **fold, don't append**; change nothing without a measured need or his marked word.
The owner's two standing lessons (carry them hard): **(1) ACT, DON'T NARRATE** — do the thing, then report what you DID;
come to him only for a real decision of his, a finished result, or a genuine blocker. **(2) Technical decisions are YOURS;
present only the high-level IMPACT he'd weigh** — never hand him SQL/ordering/mechanics; escalate only genuine trade-offs.
Before a tool push: `cd tool && npm run test:fast`. **A who-is-told change MUST also pass the notice-proof gate**
(`node --test test/notice-proof.test.mjs`, ~55s, which test:fast skips).

**APPROVALS (don't re-litigate).** Merge once checks pass, no marked word: `tool/` code and `process/` files (the decision
record included — PROCESS is its writer). Needs his **marked word** (Decision:/Instruction:) before MERGE: `design/`,
`build/`, `starting_texts/` (you may BUILD/open first). CLAUDE.md/.claude: only he merges. Moving a product to a version:
his approval. He gives marked words both in your session and as comments on his standing page (both count).

## THE OWNER'S GATE (civicsmith) — where it stands
He stops civicsmith until he sees **(a) a working development dashboard** and **(b) all remaining problems fixed**.
**(b) is DONE** — every known tool/notice fault is fixed and merged (see DONE below). **(a) is pending** — the dashboard
needs the store cut-over, which is now unblocked by the stopped-state fix.

## DASHBOARD — the remaining step (his dashboard Instruction already stands)
The owner typed to civicsmith coordinator #18 (~09:15Z 2 Dec, recorded in civicsmith's decisions): "Turn on the development
dashboard for civicsmith — set up the state store now, import the current state, and keep the dashboard live." The dashboard
reads the **state store**. To turn it on, civicsmith must set the store up — which needs a version move (to a version with the
store-setup charter and the import-before-read fix) **and** a quiet product (the store backend switch must not happen while
jobs are mid-write). Both are now in place:
- **Store setup is chartered** (PR 557) and the import runs **before** ROOT reads the shared state (PR 560), so no session
  reads an empty store. The fresh ROOT runs `p4 state import` on its start where the store is configured and empty.
- **A version move no longer restarts a stopped product** (PR 562, the stopped-state fix) — so civicsmith can move to the
  latest version **while stopped** and stay stopped for the cut-over.
- **The clean cut-over (all while civicsmith is stopped):** civicsmith moves to the latest Process4 version (now carries every
  fix); the owner starts the **fresh ROOT already on his page** (ROOT #17 is near the depth limit; also, a *running* ROOT is
  not refreshed for a move, so only a fresh ROOT gains the import act); that fresh ROOT imports the store before reading;
  ARCH (owns process.json, build text 2d §7; its draft PR 1855 adds `state:{url,product}`) merges the config after the
  import is confirmed (`p4 state export` read-back); the coordinator renders `p4 dashboard --html` and publishes. Store host
  `p4-state.believeinoakland.workers.dev` (proxy-authed, reachable from here; verified live for civicsmith, HTTP 200).
- **Route:** the version move is the owner's word to civicsmith's coordinator; the setup is civicsmith's execution. PROCESS
  does not drive civicsmith's product actions — surface the step to the owner and coordinate the version/sequence with
  civicsmith's roles. Watch: if the permission checker refuses `state import` for the fresh ROOT, that is a
  civicsmith-approvals question — surface to the owner, don't work round it.

## civicsmith — live state (2 Dec, ~14:00Z)
- **neobobkrause/civicsmith-copy**, on Process4 **0339eb19** (every tool fix; NOT yet the stopped-state fix PR 562 or the
  conversion-report fix PR 561). Roles: **ROOT #17** (`session_012hdw2RdcS6oMkSKJhACGnH`), **coordinator #19**
  (`session_012hdw2QoBNjjDWBvnUeXPzk`), **ARCH #39** (`session_012hdw2S3MRoWppeRN3ocRNK`). (Coordinator/ARCH refreshed from
  #18/#38 during this session; ROOT still #17. Address the current ones; ROOT #17 relays to the others.)
- It **re-moved onto the drop fix and the fix is working** — it re-offered the previously-reverted conversions (jobs
  1859-1862). **It is NOT stopped** (coordinator #19, 14:30Z: stop record `stopped: false`, four+ conversion jobs running in
  t4 round 1). The owner's instruction is to **halt once this conversions-only round is done, and not start the round after
  it** — a conditional halt, not yet in effect. (The owner told #44 "I've told civicsmith to stop development"; that is this
  conditional halt, which triggers when the round finishes.)
- **The dashboard cut-over happens when the round finishes and civicsmith halts** (its stop record true), not now. A move to
  the latest version now would land at the round boundary or restart open jobs; the clean cut-over is: round done → civicsmith
  halts → move to the latest version (stays stopped, PR 562) → fresh ROOT imports before reading → ARCH merges PR 1855 (the
  config it holds) → coordinator renders the dashboard. The latest version (1b47c1d) carries every fix (stopped-state +
  conversion-report included). Surface the single move/cut-over step to the owner when the round is done.

## BACKLOG for #45 (does not block work; research + likely the owner's decision)
- **Own-channel gap: a format a module reads by its own requirements.** civicsmith ARCH #39 (2 Dec): where a module's
  requirements make it the reader/owner of a format its callers hand it (record-grammar's bundle files and front matter;
  signatures' allowed-keys list and release notice), `p4 uses` does not see the handed-in data as the module's own channel —
  it lists each guard or cast as an R2/R16 place "waiting on the owner of the data: its reader", though the module IS that
  owner. The places cannot be converted without changing results for malformed input, so they stay listed indefinitely and
  each may over-tell. Found at record-grammar #7 (PR 1860, R2×3 R16×5) and signatures #5 (PR 1869, R2×3). ARCH's
  civicsmith-side decision (PR 1871) keeps them listed until the tool recognises a handed-in format as the module's own. This
  is a who-is-told / coding-standard own-channel gap, kin to the A/B/C/D Worker-platform cluster and the own `ctx.storage.sql`
  piece — research it and put it to the owner (likely a tool recognition, possibly a coding-standard form, which would be a
  build-text 2c change needing his marked word). Raised via coordinator #19; does NOT stop work.

## DONE THIS SESSION (#44)
- Start (gen 44; ROOT #16→#17 messaged; archived #43). Registry updated to ROOT #17 on its refresh.
- **Drop/converted fix EFFECTIVE** (PR 552, `bf6551b`): PR 540 was ineffective (the `drop/*` PR was job-filtered out before
  `hasConverted` saw it). `dropMergedAt` reads the drop from the full PR list; after a drop a module is converted only where a
  conversion-kind PR merged since the drop. test:fast + notice-proof green. Research: `drop-converted-fault-02dec.md`.
- **Deeper-D own `ctx.storage.sql`** (PR 555, `aff9046`): completes the owner's "A, B, C and D" for the Worker platform,
  tool-only (no new coding-standard form), delegated to a worker, reviewed + re-tested before merge. Research:
  `civicsmith-worker-tool-gaps-02dec.md`.
- **Store-setup = a named bring-up step, ROOT chartered** (PR 557, his "Decision: as recommended"), with the **import before
  the shared-state read** correctness follow-up (PR 560). dd3 "The state service is a named bring-up step".
- **Stopped-state invariant** (PR 562, his "Decision: fix both variants of the stopped state flaw"): an update (version move
  or approvals edit) does not change a product's running/stopped state; it resumes jobs only where the owner's stop does not
  stand, and never sets/clears/overrides the stop. design 06d §7 (home), 03b §1, 04b §7; arch.md rule 6; dd3.
- **Conversion-report fits one comment** (PR 561, `fa319d8`): `fitReport` bounds the report's `waits`/`copies` under
  NOTICE_LIMIT (civicsmith jurisdictions #7 hit HTTP 422). PROCESS authority.
- Record-keeping: all of the above in the `changes` record and the decision record/index; research README current (the
  Worker platform cluster moved to Resolved). `.gitignore` for agent worktrees (PR 554). Owner's page + phone kept current.

## Mechanics
Never `git add -A`; stage named files. `git fetch origin main` then `git checkout -b work/<name> origin/main`; advance with
`git merge --no-edit origin/main`. `npm install` in `tool/` once per container. Commit (author `Claude
<noreply@anthropic.com>`; trailers Co-Authored-By: Claude Opus 4.8 + Claude-Session). `node tool/p4.mjs push` → `open
--title` (no process.json here → targets main) → `ready <pr>` → wait for the check → `merge <pr>`. **Run `merge`, `state
write`, and chained commit+push+open as their own standalone commands** (Auto refuses compound/at random — re-attempt, they
land). Wait for a check in a BACKGROUND command (foreground sleep blocked): `for i in $(seq 1 60); do out=$(node tool/p4.mjs
results <pr> 2>&1); if echo "$out" | grep -qE "in_progress|queued|waiting:"; then sleep 20; else echo "$out"; break; fi;
done`. A governing-doc change (design/, process/design-decisions*, build/, starting_texts/, or the map): after editing run
`doc update` (headers + map) → `doc check --strict` → `sizes --strict`; the required run also runs `doc check` and refuses on
any finding. Starting texts ≤ 8192 bytes / ≤ 10 rules (arch.md is AT 10 rules — fold, don't add one). State record file =
JSON value + optional prose (keep the footer); capture the current record with a node snippet importing
`tool/lib/state.mjs` `readRecords(github, "neobobkrause/process4")`. Owner's page:
https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it; rewrite the source in scratchpad and publish with `url`;
read it with the Artifact tool, comments with ArtifactComments). Cross-session messages: `mcp__claude-code-remote__send_message`.

## Implementation notes
- Decision records: dd1 ~56KB, dd2 ~58KB (near 60KB max), dd3 ~46KB → new subjects to dd3. Records ARE in the governing map
  (group "record"); after editing run `doc map`/`doc update` → `doc check --strict` → `sizes --strict`.
- The notice/checker subsystem: `tool/lib/notice/` (notice.mjs who-is-told; refs.mjs ownChannel/placeMayRefer; usesfile.mjs
  transitiveReach; model.mjs). notice-proof fixtures: `test/fixtures/notice-proof/expected.json` (keep `needs` as ground
  truth). Delegation works for heavy notice-subsystem reading — keep it out of your core.
- The stop (A5): `stopGate` (commands.mjs) guards next-job/open/merge/walk; the stop record is per-product shared state, never
  cleared by the tool. The stopped-state fix is in the DESIGN/charter (ARCH's job-restart on a move/edit), not a tool gate.
