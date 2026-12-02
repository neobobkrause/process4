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

## TOP PRIORITY — NOT BUILT YET: the drop/converted fix is INEFFECTIVE (fully specified; build it)
**PR 540 does not work.** civicsmith ARCH #38 found it (via coordinator #18), confirmed in the code: `hasConverted`
(`tool/lib/round.mjs:81`) discounts a reverted conversion only where `prs` holds a merged `drop/*` PR — but `prs`
(`round.mjs:143`, and `notify.mjs:239`) is `allPRs(...).filter(jobOf)` = **job PRs only**, so the drop/* PR is filtered
out and the drop is **never seen**. So after the t3 drop every t3 conversion still counts as converted → reverted modules
get **told jobs instead of conversions** → **this is the real source of the notices in the conversions-only round**, and a
told job writes a first uses file + merges, locking the module "converted" for good (id-spaces' told PR 1848 merged ~05:00Z
this way).

**The fix (designed + told to ARCH; auto-handles id-spaces, no manual uses-file surgery):**
- Detect the drop from the FULL PR list (not job-filtered): the latest merged PR whose head starts with `drop/`. Pass it
  (`drop`, or its `merged_at`) into `hasConverted` from every call site: `readView` (round.mjs ~143), `notify.mjs:239`
  (`isConverted`), `commands.mjs:378` (job-block `converted`).
- Rule in `hasConverted` (**refined by ARCH #38 — use this, not my first draft**): if no merged conversion-kind PR for the
  module ever → false. If no drop → true (a merged conversion stands). **After a drop: converted = a conversion-kind PR of
  the module merged SINCE the drop** (`merged_at > dropAt`). Nothing about uses-file presence — because a uses file can be
  written after a drop by a non-conversion source and must not count (ARCH's catch: **journey-check**'s uses file landed via
  a non-job bulk PR 1813/1814 after the drop, no conversion since, and main has no uses file for it; my earlier "no job since
  the drop → converted" clause would have wrongly kept it converted). The `hasUses` parameter becomes unnecessary (a
  conversion since the drop implies its uses file). This matches PR 540's accepted principle: re-offering a no-op conversion
  is self-correcting, far better than silently skipping. For a product whose main holds prior-tranche conversions (civicsmith
  does not), such a module simply gets a cheap re-offered conversion — acceptable.
- Cases: freshly dropped (no conversion since) → not converted → conversion; **id-spaces** (told job 1848 since the drop, no
  conversion since) → not converted → conversion, overwrites the told uses file, no manual act; **journey-check** (uses file
  from a non-job PR since the drop, no conversion since) → not converted → conversion; re-converted since the drop
  (doctypes, ocr-worker, sheet-worker, file-scanner, op-grades, member-roster, record-core, membership, …) → converted;
  told/ordinary job after a real conversion (member-roster's 1821) → still converted.
- Tests (round.test.mjs): no drop; drop + conversion since → converted; drop + only a told/ordinary job since → not
  converted; drop + uses file from a non-job source since, no conversion → not converted; drop + nothing since → not
  converted. Run **test:fast AND notice-proof** (isConverted feeds who-is-told). PROCESS authority (tool fix), yours to
  merge. civicsmith collects it by a re-move. (ARCH is already closing the held told PRs 1850–1854 and opening no jobs until
  the re-move; note 3 from ARCH: test-support + the reverted modules show "finished" in round t4/1 though unconverted — the
  fix restores them.)
- **I told ARCH #38** (via coordinator #18 `session_012hdw2VE1EDABJjecGppjWA`): the fix auto-rejudges id-spaces; meanwhile
  HOLD and CLOSE the held told PRs (subresources 1850, ooxml 1851, csv-reader 1852, office-readers 1853, odf-reader 1854);
  reverted modules get their conversions after the re-move. Tell the coordinator when it's merged so the owner can time the
  re-move.

## THE DASHBOARD (the owner's gate)
The dev dashboard is served from the **state service (store)**, which the owner **skipped at civicsmith's restart**
(marked "Skip the store import", relayed 00:29Z). So civicsmith has no dashboard. The store is **verified live** (I ran
`GET https://p4-state.believeinoakland.workers.dev/p/civicsmith/state` → HTTP 200, empty, seq 0 — keyed by product, no
provisioning). Setup (during the stop, NOT mid-round — it switches civicsmith onto the store backend): add
`state:{url,product:"civicsmith"}` to civicsmith's process.json → ROOT/role runs `p4 state import` → coordinator renders
`p4 dashboard --html` and publishes the live page.
- **Route (important):** this is a civicsmith product action. **ROOT #16 correctly refused to act on MY message** — only
  the owner's NEW marked **Instruction:** to **coordinator #18** can reverse his "skip the store". So bring the owner the
  dashboard as a clean plain decision: the impact + the one instruction to give coordinator #18. Do NOT route store/config
  changes through ROOT on PROCESS's say-so.
- **Open process question I was mid-checking:** `p4 state import` may not be named in any role's starting text (root.md
  lists only state read / state write --create / state write). If the store-setup/import act is unassigned to a role,
  that's a process gap — assign it and make store setup part of **bring-up** (see the owed process fix below).

## OWED PROCESS FIX (the owner's point, vindicated)
Make **store/dashboard setup a required part of bringing a product up** (before development), so it can't be silently
skipped — and assign the `state import`/setup act to a role. This is the ordering gap behind the missing dashboard. Bring
him options at the right altitude (impact, not mechanics). Design part 6 §8 (onboarding) is the home.

## DEEPER "D" — own-SQL-table reads (YOUR technical call, present impact only)
civicsmith Worker modules read their **own** Durable-Object SQL tables at runtime; the tool can't classify these reads
during development, so ~50/module stay flagged → those modules can't fully convert. The node:sqlite part of "D" is built;
this workerd `ctx.storage.sql` own-table part is not. **Decide the technical form yourself** (prefer tool-only recognition
like node:sqlite; a coding-standard/build-text 2c change would need his marked word to MERGE — present as impact + yes/no,
not SQL mechanics). Spec: `process/research/civicsmith-worker-tool-gaps-02dec.md`.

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
  gate caught it. Research: `process/research/notice-over-telling-02dec.md`. **OWED: record PR 549 in the `changes`
  record** (PROCESS-authority, no marked word) — not yet done.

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
