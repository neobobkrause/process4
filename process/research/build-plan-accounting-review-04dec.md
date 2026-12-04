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
