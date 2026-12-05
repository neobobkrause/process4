# Build-plan accounting: top-to-bottom review — kickoff and findings (for PROCESS #64)

PROCESS #63, 4 December 2026. The owner's directive (typed in #63's session, operational — not a marked
process decision): *"a pattern of flaws in the build plan accounting algorithm of the process. This accounting
needs to be load-bearing, but is FAR from that… your Job #1 is to do a top-to-bottom review of the build plan
management and execution elements of the process. We fix the process before letting it start up again… Refresh
first, and remember to use workers properly."* He is shutting civicsmith down to prepare an **account switch**;
the fix precedes any restart.

This note is #64's starting point so the diagnosis is not redone. Each item below was established this session,
mostly via workers (file:line cited). **Do not build these piecemeal** — the owner wants them reviewed as one
system and fixed so the accounting is load-bearing. Each fix touching design/ or starting_texts/ needs his marked
word; "no change" per fault is always an option; rule 2 holds (correct/remove what is broken, add no new
gate/test/stop).

## The common thread (ARCH #56 + the owner)
The authoritative records stay correct throughout — GitHub, the roles record, and the store's **lifecycle** facts
(verified). What drifts is the **derived accounting**: the views (statuses/anomalies/owed/ledger/dashboard), the
failure counting, the archive sweep, the session-fact feed, and the "resume from branch" assumption — all degrade
during **halt / version-move / cohort-refresh** windows. The accounting is not load-bearing across those windows.

## Findings catalogue
1. **1b — job-restart-after-version-move bootstrap gap (owner APPROVED fix A).** A pre-move job branch pins the
   old `process.json` commit, so the fetch (`shims/p4-fetch.mjs`, reads process.json from the branch) installs the
   OLD tool and the branch lacks interfaces exposed only on `p4-tranche` (e.g. CaptureStore) → it cannot bootstrap.
   Nothing advances the branch on restart (`p4 test`'s base-merge runs only AFTER bootstrap). Design promises
   "restart onto the new version, losing no work" (06d §7, 03b §1, 04b §7, arch.md rule 6) but the machinery does
   not deliver it; worse, a stale branch running its OLD tool would write OLD-FORMAT facts → cause Decision-B drift.
   **Owner's word: "Decision: Capture / job-restart fix, A"** (4 Dec) = add a branch-advance step to ARCH's restart
   (bring the branch up to the tranche tip before bootstrap) + a tool helper. Committed work survives a restart
   (only uncommitted in-session state is at risk). Confirm the fix also covers the **account-switch** restart, not
   only version-move (check build/06). Home: design 06d/03b/04b + arch.md rule 6 (owner's word) + tool helper.
2. **Q1 — `fails_total` counts the wrong failures (NEEDS OWNER DECISION).** `testrun.mjs:159` adds +1 on any
   `!ok` run (`scope.mjs:144`), with no cause check; the two-failures→design-question rule fires at
   `fails_total >= 3` (`commands.mjs:995`; design 4§10, 2§4). So a conversion blocked by a **provider** or a
   **held pre-existing** failure accrues failures exactly like genuine own-test instability, and is resolved by
   close+reopen (generation pile-up: 1897→1966, 1924→1968) instead of `push --blocked` (`commands.mjs:184,213`)
   or the held-flaw path (design 2§3) — which exist but are not enforced by the counting. Candidate fix: exclude
   provider-caused/held failures from `fails_total` (count only own-test instability). Home: tool
   (`testrun.mjs:159`, `commands.mjs:995`, `scope.mjs:144`) AND the meaning of "a failed correction" (design 4§10,
   2§4; round.md) → **owner's marked word**.
3. **Archive-after-merge not bound (cosmetic impact).** `p4 merge` records facts and stops (`commands.mjs:693`);
   ARCH's flow is merge→slot→notify; archiving a job's session is a separate **owed** act (design 04b §5) with only
   the `merged_not_archived` anomaly + `owed` view as readouts — nothing acts on them. Not stop-gated; the halt
   just left the sweep unrun. No slot/correctness/depth cost. Fix: bind archive to merge or a §7 sign→action
   (design/04b §5 + starting texts → owner's word) and/or a readout (tool).
4. **`merged_not_archived` view mislabel (benign; readout fix).** The bucket is keyed on
   `ended = merged_at || closed_at` (`service/src/views.mjs:70-81`), so CLOSED jobs show under a "merged" label.
   Store lifecycle facts are CORRECT — verified 2026-12-04: PR 1924 held `state=closed, merged_at=null`. Fix:
   rename/split the bucket (tool, PROCESS authority).
5. **Session-fact drift (operational + readout hardening).** statuses/dashboard role view derives from facts fed
   by ARCH's `sessions --from` (arch.md rule 5); the feed lapsed over the halt + rapid cohort refreshes → stale
   role resolutions (coordinator #26 vs real #34, PROCESS to 3 sessions, "open with no session" 10h+). The roles
   record is authoritative + correct. Operational: ARCH re-feeds after its write-rate reset. Hardening (tool,
   PROCESS authority): the dashboard marks session-facts possibly-stale when the feed is behind. Do NOT add a
   "feed during halts" demand (rule 2).
6. **Observability/escalation gap (readout).** A job stuck (open, no session, many hours) isn't surfaced as
   "intervene", and the elapsed figure is inflated by halt/drain time. Surface a stuck signal; exclude halt time.
7. **1a — NOT a fault.** A blocked job is made "ready again" (a state change) but restarting the parked session is
   ARCH's judged act; "waiting for doctypes" is the parked session's stale TRANSCRIPT text, not tool state.
8. **Presentation (symptom 2; readout).** Label a provider-held job "ready — queued behind <providers>", not bare
   "waiting"; exclude halt/drain time from elapsed (entities/1928 showed ~754 min of accumulated halt time).

## Also pending (separate from the accounting review)
- **Build A (approved, WIP).** The workers+refresh+coordinator self-discipline fix: owner's **"Decision: as
  recommended"** + **"Decision: add the coordinator role"** (scope = PROCESS/ARCH/lanes + coordinator, NOT ROOT).
  Substantive edits are committed on branch **`work/self-discipline-fix-04dec`** (tip 76b8d21); recorded words are
  in workers.md/refresh.md. ONLY the net-zero **fold** remains (a worker confirmed §7 folds to ~2563 with no
  restatement; §6 needs −17; coordinator.md needs −124). Do the fold **via a writing worker** (model the
  discipline), then doc update → doc check --strict --base → sizes --strict, open PR, merge. Research merged in
  PR 648 (coordinator-refresh-gap-04dec.md, workers-discipline-gap-04dec.md).

## Review scope for #64 (build-plan MANAGEMENT + EXECUTION)
charter/plan (`plan set/advance`, the charter gate); job lifecycle (open→tests→merge/close→archive); the failure
counting + blocked + design-question rule; the store reducer facts + every derived view (statuses/anomalies/owed/
ledger/merge-queue/dashboard); the session-fact feed; restart/bootstrap across version-move AND account-switch;
the pacer/slots. Make the accounting load-bearing. Use workers throughout (owner's standing instruction).

## Verification (PROCESS #64, 5 Dec 2026 — three workers, read-only, file:line against the live tree)
All eight catalogue items confirmed; three further load-bearing gaps found. One coherent thread: the authoritative
facts (GitHub, roles record, store lifecycle) stay correct; the DERIVED accounting is **not halt-aware and not
staleness-aware**, so it drifts during halt / version-move / cohort-refresh, and two counters miscount.

**Confirmed (exact homes):**
- **F2 / Q1 — CONFIRMED end-to-end.** `fails_total` +1 on any `!ok` with no cause check: `testrun.mjs:159`
  (`ok = results.every(r=>r.ok)` :151), `scope.mjs:144` (per-module ok), `commands.mjs:995` (fires at `>=3`).
  A provider-caused or held pre-existing failure accrues identically to own-test instability. `push --blocked`
  (`commands.mjs:184,213`), `--unblocked` (:221) and the held-flaw path (design 2§3) exist but are NOT wired to the
  count. The design text itself (design/04 §10 line 42; design/02 §4; round.md) carries no cause distinction — so the
  conflation is in the DESIGN meaning, not only the tool → **needs the owner's marked word.**
- **F3 — CONFIRMED (nuance).** `p4 merge` sends `merged`/`mergedby` events and returns (`commands.mjs:693,697`); no
  archive. Only readouts: `owed` (`views.mjs:143-160`, archive act :152) + `merged_not_archived` anomaly. The MERGE is
  stop-gated (`commands.mjs:656`); the ARCHIVE act is what is unbound — the halt just left the owed sweep unrun.
- **F4 — CONFIRMED.** `views.mjs:73` `ended = merged_at || closed_at`; closed jobs (closed_at set, merged_at null:
  `reducer.mjs:139,163`) land in a bucket literally named `merged_not_archived` (:71, push :80), propagated to the panel
  (:456). Store facts correct; pure view-label fault. **PROCESS authority (view).**
- **F5 — CONFIRMED.** `statuses()` (`views.mjs:230`) infers roles from the fed session facts and keeps sessions
  ended at refreshes/switches unarchived (:263-269), so it names stale holders / false conflicts when ARCH's
  `sessions --from` feed lapses; `dashboard()` prefers the authoritative record (:404). No staleness marker exists
  (only a presence check `feeds` :428). A "feed behind" marker would be computed in `dashboard()`. **PROCESS authority.**
- **F6 / F8 — CONFIRMED (nuance).** `open_no_session` exists (`views.mjs:83`) but with no escalation/threshold — a
  10-hour stuck job and an 11-minute spin-up share one bucket. All elapsed is raw wall-clock (`mins` :3), none excludes
  halt. Provider-held jobs carry `holders`/`held_by` in merge-queue/anomalies/brief (:57,:89,:475) but the dashboard
  headline is a bare `waiting` count (:445). **PROCESS authority (view + panel).**
- **F7 (1a) — CONFIRMED NOT a fault** (`round.mjs:303-304,320`): a re-handed blocked job is existing work; restarting
  the parked session is ARCH's judged act; "waiting for doctypes" is stale transcript text, not tool state. No change.
- **F1 / 1b — CONFIRMED.** `shims/p4-fetch.mjs:21-31` installs the branch-pinned `process.commit` tool; the restart
  hand-out (`commands.mjs:830-839`) only re-opens from the existing ref — no branch-advance; base-merge `bringBaseIn`
  (`testrun.mjs:106-128`) runs INSIDE `p4 test`, so it cannot rescue a branch that cannot bootstrap. Promise quoted:
  design 06d §7, 03b §1, 04b §7, arch.md rule 6. **Owner APPROVED fix A.**
  - **ACCOUNT-SWITCH: same code path, DIFFERENT trigger.** A pure switch does NOT move the process version
    (build/06 §2 lists the process config as carrying over; §4 step 5 is the identical restart-from-branch), so 1b does
    not fire on a pure switch — UNLESS it follows an un-bootstrapped version move (the owner's sequence: fix → move
    civicsmith → switch; stale branches from a bad move stay stale at the switch). **CRITICAL:** fix A covers the switch
    ONLY if the branch-advance is homed in the TOOL HELPER + ARCH's GENERIC restart-from-branch, so BOTH the rule-6
    (version-move/approvals) path and the 04b §7 / build/06 §4 full-stop ("one way back", ROOT-driven) path invoke it.
    Homing it only in arch.md rule 6 would miss the account-switch restart.

**New load-bearing gaps (not in #63's catalogue):**
- **G1 — bare `plan advance` silently no-ops after the first (PROCESS authority, tool).** `charter.mjs:121-122`:
  a bare advance has body `{}` → a CONSTANT key → `worker.js:104-105` folds the 2nd+ advance as a duplicate; the
  reducer increment (`reducer.mjs:125-131`, re-derives the charter) runs only ONCE; `charter.mjs:123` prints
  "advanced" regardless. Same bug class as the 4-Dec `record.put` fix (`stateservice.mjs:90-96`, append `randomUUID()`)
  — `plan.advance` never got it. A 3+-purpose plan cannot be walked with bare advance; `--to <n>` dodges it. Fix:
  unique key per advance + surface `r?.duplicate`.
- **G2 — plan/charter gating silently lapses across a store rebuild (readout flag = PROCESS authority; import-carry =
  owner).** Plan+charter are store-only (`views.mjs:423-425`, panel.mjs:150); after a bring-up they are reconstructed
  only from ARCH's hand-typed `plan set --from` (current defaults 0). While absent, `charterAllows` returns true
  (`round.mjs:308`) so the first-n/conversions-only gate stops enforcing, and the panel labels it "expected, not a
  fault" (panel.mjs:153). `planProgress` survives (GitHub-backed converted state, `views.mjs:317`) but the `current`
  index and non-conversion purposes do not. No reconciliation, no lapse flag. Least-disruptive fix: flag "charter gate
  lapsed since rebuild" instead of "expected, not a fault" (readout). Demanding the plan be carried by import touches
  design R2.1 → owner.
- **G3 — walker slot count drifts on stale walker liveness (PROCESS authority, tool).** `round.mjs:270-272`
  `inUse = jobs + walkers`; jobs are GitHub-reconciled but `walkers` is `round.walks[].sessions[].live` — a
  hand-written flag with no liveness reconciliation. Dead-but-`live:true` walkers inflate `inUse`, so `chooseNext`
  returns "no free slot" (`round.mjs:340`; `commands.mjs:818,852`) and new jobs are wrongly held. Gates job
  concurrency; distinct from F5. Fix: reconcile walker `.live` or mark it possibly-stale (mirror F5).
- **Minor / no change:** push-share borrow has a bounded, lease-covered window in the stop transition
  (`pace.mjs:52-56,66,282-297`) — flag for awareness, default no change (rule 2). The pacer's fleet load estimate is
  self-correcting (`pace.mjs:69-84`) — not a gap.

**Classification → plan.**
- *PROCESS authority (build + merge now; rule 2 = correct broken readouts/counters, add no new gate/stop/test):*
  F4, F5, F6, F8, the **stop-threading** fix (thread `rec('stop')` into `/next`,`/owed`,`/brief`; gate `owed`'s merge
  list on the stop — owed currently tells ARCH to merge under a halt, `views.mjs:159`, the single most dangerous
  drift), G1, G2 (readout flag), G3, F3 (readout only). Service changes redeploy p4-state.
- *Owner APPROVED (build now, homed in BOTH restart paths):* 1b fix A.
- *Needs the owner's marked word (present as ONE decision):* Q1 — exclude provider-caused / held failures from
  `fails_total` (the meaning of "a failed correction", design/04 §10, 02 §4, round.md). Options incl. "no change".
  Alongside, offer the two design-vs-readout choices (F3 bind-archive-to-merge; G2 import-carry) where my default is the
  readout and "no change" to the design.
