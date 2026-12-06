# Build-plan management redesign — ordered implementation plan (Phase 2, for PROCESS)

## PROGRESS (PROCESS #66, 6 Dec 2026)

- **PR 1 — cause on the test-run fact: MERGED** (PR 660, `9168ea7`). `job.tests` carries an optional `cause`, default `unknown`; additive, nothing acts on it yet.
- **PR 2 — plan.advance dedupe: MERGED** (PR 661, `d760302`). The advance is keyed by a fresh `randomUUID()` (spool-safe, like `stateservice.mjs` record.put) so successive advances each fold; the reducer already recomputed (comment added).
- **PR 3 — the reducer as a total per-module transition function: MERGED** (PR 662, `6d3dec4`). New `service/src/transition.mjs` (`step`, pure, the full 9-state table cell-for-cell), reducer routes lifecycle/change-signal/structural facts through it, dual-writes the field-bag, `meta_queue` for metadata-before-open, ordering rules (reopen-live-pr no-wipe, contradictory-terminal), REDUCER_VERSION 8→9, a `build-states` view + `/build-states` route. 79 service tests pass.
  - **RULINGS TO CARRY (apply in PR 5, where flags become load-bearing):** (1) **Soften the benign `impossible` cells** — a repeat PASS in `ready-to-merge`, and `providerref.changed`/`iface.changed-by-job`/`test.moved` in `in-progress`/`ready-to-merge`/`blocked-provider` — to no-change/no-flag (consistent with `needs-work`), updating `transition.test.mjs`. They are inert in PR 3 (flags unconsumed) but would surface false anomalies once consumed. (2) Already-converted modules seed to **`needs-work`** (fail-safe, not `settled` until the DONE predicate + round boundary prove it in PR 4) — confirm this is what PR 4's round-boundary resolution expects. (3) `kind` is inferred `conversion` when the module is `needs-conversion` at `job.opened` (v8 metadata split). (4) `done`/`before_frontier` are fed as `false` defaults until PR 4 supplies them. (5) `round.advanced` is implemented+tested in `step` but is not yet a reducer kind (PR 4 emits it). (6) `s.effects_log` grows only on effect/flag/hold events — consider a cap at civicsmith scale in a later PR.
- **PR 4 — orchestration layer + round boundary + derived plan: MERGED (PR 664, `f9ca095`).** REDUCER_VERSION 9→10. The reducer now CONSUMES the merge transition's effects: `freeze-frontier` → `s.frontier` (fed to `step` as `before_frontier`: a signal for a settled module at/before it parks as `reentry_pending`); `free-slot` → `s.slot_holders` (follows the slot-holding states); `archive-session` → `s.archive_owed` keyed `on: merge|close` by the FIRST terminal transition (never `merged_at||closed_at`; no entry for a job with no session — the 4 Dec decision; HELD where the session is named but unknown); `notice->users` → `s.notices_owed` (closed by `notify.done`); `derived-unblock` unchanged (`endBlocks`). `round.advanced` is a reducer kind AND is DERIVED from the round record `round open` writes (`record.put 'round'` with a new tranche/round — no tool change for it); at it every module is routed: `merged-frozen` → `settled` (DONE) / `needs-work` (`reentry_pending`, or DONE unproven + `HOLD(done-unproven)`), `needs-work` → `settled` where DONE holds (new cell; other states pass unflagged), frontier resets. `doneOf` (the adopted Done definition, store-provable part + the round record's per-module `finished`/`has work` verdict as evidence) is fed to `step` at the boundary, `job.closed` and held-flaw `job.unblocked`. New `buildPlan` view + `GET /build-plan` + client `buildPlan` (not-settled in-plan states, module order, filtered by the charter/purpose focus incl. first-n and the "Decision: A" blocked-conversion provider loosening; plus round/frontier/slots/archives/notices owed). Tool: `jobevents.mjs` `sendNotices` (`notice.arrived{module,provider,pr,items[],places[]}` per told user + `notify.done`), called from `notify.mjs` (a conversion merge sends none; the reducer also refuses one naming a conversion pr). Also fixed: a pass recorded AFTER a notice now clears `notice_open` (the A.6 `standing()` edge — PR 3 left a noticed job stuck in `in-progress`). service 91 pass; tool-fast 560 pass.
  - **RULINGS TO CARRY:** (1) **PR 3 ruling (2) confirmed and implemented**: converted modules seed `needs-work`; only a round boundary proves `settled` — via the round record's `finished` verdict, or the store's own proof (newest job merged on a standing pass, no signal since). Imported history has no tests, so untouched converted modules leave the derived plan only once a round record lists them `finished` (round open lists every module with work/an open job/an earlier entry; an unlisted one has no verdict ⇒ stays in plan, fail-safe). PR 6/8 should decide whether "unlisted in a computed round record" may count as `finished`. (2) **Live behaviour change to watch:** notify's mirror means the service-backend merge queue now SEES notices on open jobs (their pass must be re-run, as the GitHub-path gate already requires) and owed's `notify` act now clears (`notify.done`) — the existing gate getting its intended fact, not a new one. (3) The store fan-out is module-level by the tool's notify (which knows the items); the reducer does NOT fan from `iface.changed-by-job` (no item-level uses in the store until PR 9). (4) `halt`/`session_liveness` still gate nothing here (PR 5); `archive_owed` HOLD and `slot_holders` are the readouts PR 5 reconciles against liveness. (5) No reader is switched: every field-bag view is unchanged (PR 6).
- **PR 5 — halt / session liveness / gating fed as load-bearing FED conditions: MERGED (PR 665, `57388ae`).** REDUCER_VERSION 10→11. (d) The `stop` RECORD folds into `s.stop` (one halt source, `--asof` included); merge-queue verdict `held` (+`halt`), owed lists no merge while halted (`held_by_stop`), next/brief/dashboard/build-plan read it; the worker's anomalies bypass is gone. (e) New `session.liveness{session,live}` input; liveness `live|ended|archived|none|absent`; slot occupancy (statuses, next, over_slots, build-plan `slots`) counts reconciled-live only (ended/archived frees, `slots.freed`); absent ⇒ archive HELD + `anomalies.stale_slots`. (f) No charter with modules ⇒ `gating-unknown` (next names nothing, `charter.fed:false`/kind null; build-plan entries `held`; `anomalies.gating_unknown`); tool `round.mjs` `gatingUnknown`/`charterAllows` hold where a store is configured (GitHub backend, no charter passed, unchanged). PR 3 ruling (1) softened (+ notice/signals on `blocked-provider`, signals/tranche-drop on `ready-to-merge`, structural on `held-flaw`, iface on `merged-frozen`); `effects_log` capped at 1000. service 99 pass; tool-fast 564 pass.
  - **RULINGS TO CARRY:** (1) **Live change:** a service-backed product whose store holds no charter now gets NO next-job until ARCH runs `plan set`/`charter set` (incl. `--kind ordinary`) — the spec'd fail-safe, not a new gate. (2) Nothing emits `session.liveness` yet: PR 7+ should feed it (e.g. from `sessions --from`, entries absent/ended); until then ended ≈ archived. (3) The GitHub-path `round.mjs slots()` still trusts `w.live` (PR 8). (4) `halt` is not a `step` condition (spec: the halt gates the recommendation, not the fold). (5) No reader switched (PR 6).
- **PR 6 — views read the single `build_state`; field-bag readers retired: MERGED (PR 666, `c3da7a2`).** REDUCER_VERSION 11→12. `mergeQueue`/`next`/`owed`/`brief`/`dashboard`/`anomalies`/`statuses`/`planProgress`/`buildPlan` read `build_state` (+fields) and the orchestration state via one `jobStatus` (ready = `ready-to-merge` + this job's own pass; blocked = `blocked-provider`; `held-flaw` not ready) and one `occupancy` (`slot_holders` + liveness); `merged_not_archived` = `archive_owed` `on: merge` (finding (b) structural); owed reads `archive_owed`/`notices_owed`/`notice_open`. Job rows kept as per-job history (times, pr/session/kind/starter/merger, block `by`); only `notify_done` dropped. Fold fixes so the switch strands nothing: a block's end lands `ready-to-merge` where the recorded pass stands (`pass_stands`; a same-head re-run dedupes); a drop reverts only a MERGED conversion; a module declared after its job opened seeds from it; the row records the inferred conversion kind; a late `job.kind conversion` withdraws the owed notice. Merge-queue rows gain `build_state`/`tracked` (additive; tool unchanged). service 107 pass; tool-fast 564 pass.
  - **RULINGS TO CARRY:** (1) **PR 4 ruling (1) settled — unlisted stays no-verdict (fail-safe):** `moduleStates` lists every module with work/an open job/an earlier entry, but GitHub's `finished` also fails a newest job closed unmerged without a nothing-to-change record, and a new tranche's record is `modules: []`, indistinguishable from an empty computed one; revisit in PR 8 when verdicts come from the store. (2) **Interim reading:** an open job the machine does not track (module undeclared, or `job-on-settled/frozen-module`, `ordinary-job-before-conversion`, `second-conversion`) is read off its own run history and marked `tracked:false` — the GitHub picker can still hand such jobs out, and holding them would be a new gate; PR 8 retires it, PR 7 should surface it. (3) **Live changes:** closed jobs no longer count as merged-not-archived; owed lists no archive for a job naming no session (the 4 Dec rule) and marks `held` ones; `held-flaw`/provider-cause blocks now hold the merge (inert live: no tool supplies a cause, and a 2nd `job.blocked` per pr 409s on its key); a module's slot counts once. (4) `design-question->ARCH` is still unconsumed (a held-flaw job shows only its `why`) — PR 7. (5) Ledger and the dashboard's round windows still read job end times (history), not `s.round` — PR 10.
- **PR 7 — the tool interface, four bounded decision-questions: MERGED (PR 667, `426753b`).** New `tool/lib/interface.mjs` and ONE command, `ask <next|depends <module>|happened [--since <t>]|ahead> [--max <n>] [--now/--asof]` (service only): plain text, already reasoned, within `--max` bytes (default 8000; lists halved, then line-cut); "cannot say" for an undeclared module, no modules, or a view the service answers 404. Surfaces the halt, gating-unknown, the frontier, `tracked:false` jobs, held-flaw / design-question->ARCH. Two pure views where no source existed — `depends` (providers/users with build states and open jobs, the merge row, what its job holds, the design question's time) and `happened` (job lifecycle + `effects_log`, one entry each, newest first, `since`/`limit`) — with `/depends`, `/happened` routes and client methods; no reducer change (v12 stands). `sessions --from` sends `session.liveness{live:false}` (key `session.liveness:<id>:ended`) for an entry shown ended, so its slot frees. 01b item 33 gains **58** (net −2 bytes). service 110 pass; tool-fast 575 pass.
  - **RULINGS TO CARRY:** (1) **Deploy `p4-state`** before roles rely on `ask depends|happened` (an older service → "cannot say"; next/ahead read existing views). (2) No `brief`/`next-work` consumer rerouted (outputs unchanged; starting texts name them); PR 8's picker should read `ask`'s sources (`/next`, `/build-plan`, `/depends`). (3) `live:true` is not sent (a natural key cannot re-send it after an end): a session resumed after `ended` stays ended until liveness gets a non-colliding key. (4) `happened` reads the capped `effects_log` + job rows — PR 10's window replaces it. (5) No starting text yet tells a role to `ask` (PROCESS's call).
- **PR 8 — one runtime consumer path: the picker follows the store's `build_state`: READY (branch `work/pr8-one-consumer-path-06dec`).** With a state service, `next-job`, `round-done`, `finished`, `round open` and `open`'s kind read `/build-states` + `/build-plan` (`storeAnswer`/`storeView`); `round.mjs` `followStore` lays the store's state over GitHub's facts (which still give the work's content and the round record's `finished` DONE evidence): blocked-provider/held-flaw ⇒ blocked, in-progress/ready-to-merge ⇒ open, merged-frozen or at/before the frontier with work ⇒ `frozen` (no job; round-done carries it), settled with work ⇒ told first (`storeSignals`: `requirement.changed`/`notice.arrived`/`walk.flaw`, key `store.signal:<kind>:<module>:<tranche>:<round>:<hash>`) then re-read; converted = not `needs-conversion`; slots = the store's holders (less a ready-again job) + round-record walkers. Undeclared modules, and a 404 (older service, with a note), use the facts. GitHub backend unchanged; import/reconcile reframed as rebuild (comments, help). 01b item 9 gains the store sentence (file net −1 byte; items 12, 13, 26, 33 tightened). service 110 pass; tool-fast 591 pass.
  - **RULINGS TO CARRY:** (1) **Live change (service backend):** the merge-frontier now holds new work on earlier modules for the round; slot counts are the store's occupancy; settled work is told to the store (no tool emitted those signals before). (2) **PR 6 untracked reading kept:** the picker hands out no job the machine refuses, but pre-PR-8 / hand-opened jobs and undeclared modules (adopted at first push, v12) remain. (3) **PR 4/6 "unlisted = finished" settled: stays no verdict** (a newest job closed unmerged without a record is unlisted yet unfinished); imported converted modules stay needs-work until listed `finished` — inert for the picker. (4) Walkers still read the round record's `w.live` on both paths (the store's occupancy is jobs only). (5) The round-open verdicts stay GitHub's evidence (the store cannot prove requirements met).

Spec: `process/research/build-plan-state-machine-05dec.md` (the full state×event table, the AS-IS maps, the
6 findings, the data-boundary analysis, the 3 rulings, the adopted Done/`settled` definition, the migration
directive) and the merged rule `process/decisions/build-plan-redesign.md`. Folded design text: design part 2
§3–§4, part 3 §1–§3/§5, part 0 §6 (the words). This plan changes NO code; it is the ordered PR program for
workers. **Rule 2 applies to every increment: each corrects or removes broken state handling; none adds a new
gate, test-phase, stop or review.** The reducer/service lives in `service/src/*`; the mechanics live in
`tool/lib/*`; the two meet only through the store.

---

## PART A — AS-IS implementation map (what implements, or mis-implements, each thing today)

### A.1 The two parallel derivations (the root fault)

| Path | Loci | Who reads it |
|---|---|---|
| **Store fold** (event-folding field-bag, NOT a transition table) | `service/src/reducer.mjs:92-190` → views `service/src/views.mjs` | merge gate (service backend), dashboard, brief, owed, ledger, next |
| **GitHub recompute** (nothing folded; recomputed each call) | `tool/lib/round.mjs`, `tool/lib/scope.mjs`, `tool/lib/uses.mjs` | the authoritative work-picker on both backends (`chooseNext`/`workOf`) |

There is **no single `build_state` value** anywhere. "ready", "ended", "settled", "blocked still holds" are
field-combinations computed in views and in `round.mjs`, never stored. The common fix: **one authoritative
`build_state` per module with a TOTAL transition function, read through the tool; GitHub-rebuild becomes disaster
recovery.**

### A.2 The six findings → exact loci → what must change

- **(a) `fails_total` is cause-blind.** `tool/lib/testrun.mjs:159` flat `+1` on any non-pass (`fails_total: (prev||0)+(ok?0:1)`); the test entry the reducer stores carries no cause — `service/src/reducer.mjs:150` folds only `{at,passed,count}`; the live mirror sends no cause — `tool/lib/testrun.mjs:167` `sendJobEvent(ctx,'tests',n,{pr:n,passed:ok,count:...})`; `state import`/`reconcile` emit no cause — `tool/lib/migrate.mjs:108`; the 3rd-failure design-question fires regardless of cause — `tool/lib/commands.mjs:1018-1025` (`failedRunsCmd`, fire at `:1024` on `failed>=3`). **Change:** `job.test-run` carries `cause ∈ {own-instability|provider|held-flaw|unknown}`; only `own-instability` increments the counter; `provider`→`blocked-provider`, `held-flaw`→`held-flaw`, `unknown`→HOLD+flag (no increment).
- **(b) `merged_not_archived` keys on `merged_at||closed_at`.** `service/src/views.mjs:73` `const ended = j.merged_at || j.closed_at` (CLOSED reads as "merged"); re-used at `:79-81` (anomaly) and `:150-152` (owed 'archive'). Merge/close overwrite each other's `state` and leave both `_at` stamps — `service/src/reducer.mjs:153-163` (`job.merged` sets `state:'merged',merged_at`; `job.closed` sets `state:'closed',closed_at`; last writer wins, both fields linger). **Change:** distinct `merged-frozen` vs close-landing `settled`; `archive-session` emitted by the MERGE transition only; `merge`-after-`close` / `close`-after-`merge` → `flag(contradictory-terminal)`, first terminal stands.
- **(c) bare `plan advance` folds as a duplicate and silently no-ops.** `tool/lib/charter.mjs:122` keys the event on `sha256(JSON.stringify(body))` with body `{}` → a constant dedupe key, so 2nd+ advances collapse; the reducer models advance as "fold one event" — `service/src/reducer.mjs:125-133`. **Change:** the plan is DERIVED from `(build_state, current purpose)` = the modules not `settled`; advance recomputes `current := f(current)`, never a content-hash-keyed empty body (give `plan.advance` a non-colliding key or drop its dedup).
- **(d) owed/next/brief ignore the owner's halt.** The stop lives in the `stop` RECORD (`tool/lib/commands.mjs:639-642` `stopGate` reads `records.stop.data`), but there is **no `stop.set` event source** — the kinds exist (`service/src/reducer.mjs:114-115`) yet nothing emits them, so `s.stop` is null in the fold. Only `dashboard`/`anomalies` thread the record stop via `withStop` (`service/src/views.mjs:384-391`); `next` reads `s.stop` (`:112`, null while halted), `owed` lists merges regardless (`:159-160`), `brief` calls `next(s)`/`mergeQueue(s)` with no stop. **Change:** `halt` is an explicit condition fed to EVERY merge recommendation / `plan_eligible` / readout; one source read by owed/next/brief/dashboard alike.
- **(e) walker liveness is unreconciled and inflates the slot count.** `tool/lib/round.mjs:271` trusts the hand-written `w.live` flag; `service/src/views.mjs:246-249` counts `liveWalks` from `s.sessions` (not reconciled against real session liveness) into `inUse = notBlocked.length + liveWalks.length`. **Change:** `session_liveness` is a fed condition; a session end reconciles → `free-slot`; occupancy counts reconciled-live sessions only; absent liveness → HOLD archive + `flag(stale-slot)`.
- **(f) plan/charter gating silently lapses after a rebuild (fails open).** `tool/lib/round.mjs:307-317` `charterAllows` returns `true` on a null/ordinary charter; after a bring-up the store-only charter is null (`service/src/views.mjs:425-428` `feeds` marks `charter:false` but the gate still allows). **Change:** `gating_fed` is a fed condition; charter null AND not fed → `gating-unknown` (flag), fail-safe hold, never "allow all".

### A.3 The 9 TO-BE states / 3 fields / effects → AS-IS derivation locus → change

| # | TO-BE state | AS-IS locus (field-combo, no stored state) | Change |
|---|---|---|---|
| 1 | `needs-conversion` | `round.mjs:81-86` `hasConverted`=false; `views.mjs:129` `next` converted==false | becomes a stored `build_state` from the table §1 |
| 2 | `needs-work` | `round.mjs:132-144` `workOf`.any && converted && no open job; `finished`=false `round.mjs:214-237` | stored; re-entry via change-signals (table §2,§8) |
| 3 | `in-progress` (+`own_fail_count`,`notice_open`) | `round.mjs:183` `openJob` + `moduleStates:256` 'open'; `views.mjs:4` `openJobs`; counter mis-held at `testrun.mjs:159`; `notice_open` = the `standing()` notice edge `views.mjs:8-14` | folds `failing-tests` (ruling 1); counter cause-gated; `notice_open` an explicit field |
| 4 | `blocked-provider` | `round.mjs:187-194` `blockOf`/`:211` `isBlocked`; reducer `:151` `job.blocked`,`:42-51` `endBlocks` | stored; `job.blocked`→state; `derived-unblock` on provider merge (preserve `endBlocks`/`blockOf`) |
| 5 | `held-flaw` | `round.mjs:205-208` `archBlocked` (round-record `state:'blocked'` by ARCH) + fire `commands.mjs:1024` | a real state; entered by 3rd own-fail / flaw-handed-back-twice; `design-question→ARCH` effect |
| 6 | `ready-to-merge` | `views.mjs:8-14` `standing` + `:39-61` `mergeQueue` verdict 'merges' | stored; "provider job still open" a HOLD **within** it (ruling 2) |
| 7 | `merged-frozen` (+`reentry_pending`) | reducer `:153-161` `job.merged` state 'merged'; mislabelled by `views.mjs:73` | stored; emitted by MERGE; frontier invariant; round-boundary resolution |
| 8 | `settled` | `round.mjs:214-237` `finished`=true; **no store field** | stored; the adopted Done predicate; the re-entry origin |
| 9 | `superseded` | **absent** — `module.split` has no handler; module-list change is a mechanical edit | new terminal/absorbing state; `make-successors`+`notice→users` |

| Effect | AS-IS locus | Change |
|---|---|---|
| `freeze-frontier` | **absent** (merge-frontier invariant unimplemented) | emitted by MERGE; freeze this + all earlier for the current plan |
| `free-slot` | implicit: `round.mjs:267-273` `slots` counts open-not-blocked; `views.mjs:249` `inUse` | emitted by MERGE and by close/block; bound to the transition |
| `archive-session` | `views.mjs:152` owed 'archive'; `:73-80` anomaly — keyed on `merged_at||closed_at` (finding b) | emitted by MERGE/close only; HOLD where `session_liveness` absent |
| `notice→users` | `tool/lib/notify.mjs` + notice derivation; owed 'notify' `views.mjs:153`; reducer `notice.arrived` `:176-181` carries `{module}` only | fan `notice.arrived{items[],places[]}` from a NON-conversion merge; a conversion merge sends none |
| `derived-unblock` | reducer `endBlocks:42-51` / `round.mjs:187-194` `blockOf` | preserved, emitted on provider merge |
| round-boundary resolution | **absent** in store (no round concept; dashboard windows by `round.since` `views.mjs:419-422`) | at `round.advanced`, every `merged-frozen` → `settled` (clean) or `needs-work` (`reentry_pending`) |

### A.4 The data boundary today

- Store is a SQLite Durable Object (events/snapshot/records). **R2 declared but UNUSED** — `service/wrangler.toml:21-24` (`P4STATE_R2`, zero references).
- The gate's distilled graph is **already in the store and rebuildable**: `module.declared{providers,order,converted}` `reducer.mjs:97-109`, fed from code via `allDirectUsesAt` `tool/lib/uses.mjs:56`, imported/reconciled `tool/lib/migrate.mjs:128,193`; service merge gate reads it `commands.mjs:692-702`.
- The RICH uses detail (places outside the standard, mocks, `takesIn`, packages, order faults, `copies`) lives **only in GitHub uses files**, read only by `notify`/`related`; the product run reads no uses file (`scope.mjs:1-3`). The hand-authored `copies` is preserved by `usescmd.mjs:53,212-213` — so a uses file is not 100% derived.

### A.5 Self-test gate (how each PR's suites are chosen — `tool/lib/selftest.mjs:31-50`)

- `service/*` change → **`service`** suite only.
- `tool/*` change → **`tool-fast`**. The **`notice-proof`** suite is pulled in (and **makes self-test much slower** — it is excluded from `test:fast`, `tool/package.json`) ONLY when `tool-fast` is needed AND a notice-closure file changes: `tool/lib/notice/`, `tool/lib/usesfile.mjs`, `tool/lib/config.mjs`, `tool/lib/util.mjs`, `tool/package(-lock).json`, the proof fixtures/replay, or the workflow (`selftest.mjs:37`). **`tool/lib/uses.mjs`, `round.mjs`, `scope.mjs`, `charter.mjs`, `testrun.mjs`, `migrate.mjs`, `jobevents.mjs` are NOT in the closure** → tool-fast only. Keep uses-data PRs OUT of `usesfile.mjs`/`notice/` where possible to stay fast.

### A.6 Must-preserve invariants (carry through every PR)

Per-key **idempotency** (content-hash keys for direction facts; natural keys for lifecycle; **commit-keyed `job.test-run`** so reruns at one head fold — `testrun.mjs:167` extra=head, `jobevents.mjs:15`); the **outage spool** (`serviceSend`); **partial `module.declared` merge** (do not clobber `order`/`converted` — `reducer.mjs:97-109`); the **v8 shared-vs-live fact split** with order-independent `merged_by` (`reducer.mjs:14-19,153-161`); `endBlocks`/`blockOf`; the `tranche.dropped` `converted_at` revert (`reducer.mjs:164-175`); the `standing()` notice-reset edge (now the `notice_open` field); and the **fail-safe-unknown bias** (`views.mjs:54-57`; extend it to charter gating, finding f). The advance/transition event must NOT be content-hash-keyed on an empty body (fix c).

---

## PART B — Ordered, independently-mergeable increments (PRs)

Ordering: earliest = foundational + lowest-risk; each merges on its own with a green self-test. REDUCER_VERSION
bumps refold the whole log on next start, so reducer-meaning changes land safely. PRs that change the dual
field-bag keep it working until the PR that switches readers over, so no PR leaves the system half-broken.

### PR 1 — Carry `cause` on the test-run fact (finding (a) plumbing)  ★ recommended first
(i) **Goal:** `job.test-run` (store kind `job.tests`) carries `cause ∈ {own-instability|provider|held-flaw|unknown}`, default `unknown`; nothing yet acts on it.
(ii) **Files/functions:** `service/src/reducer.mjs` — `validate` `job.tests` (accept optional `cause` string), `apply` `job.tests` `:150` (store `cause` on the entry). `tool/lib/testrun.mjs:156-167` — put `cause` in the record and pass it to `sendJobEvent(...,{pr,passed,count,cause})`. `tool/lib/jobevents.mjs:24-35` — pass `cause` through (no signature change needed; it rides `body`). `tool/lib/migrate.mjs:108` — emit `cause` from the test record in `jobFactEvents`.
(iii) **Tests:** `service/test/views.test.mjs`/`service.test.mjs` (reducer stores cause; default unknown) — **`service`** suite. `tool/test/testrun.test.mjs`, `jobevents.test.mjs`, `migrate.test.mjs` — **`tool-fast`**. NOT in notice-proof closure (fast).
(iv) **Delivers/unblocks:** the cause channel end-to-end; prerequisite for PR 3's cause-gated `own_fail_count` and the `in-progress` failure transitions. No behaviour change (default unknown = today's blind behaviour, made explicit).
(v) **Rule 2:** adds a field to an existing fact; corrects the cause-blind drop (`testrun.mjs:159`); no new gate.
(vi) **Risk:** minimal, additive. Interdep: none upstream; PR 3 depends on it. Preserve commit-keyed `job.test-run`.

### PR 2 — Fix bare `plan.advance` dedupe + advance recompute (finding (c))
(i) **Goal:** a 2nd+ advance is never silently deduped; advance recomputes `current := f(current)`.
(ii) **Files/functions:** `tool/lib/charter.mjs:110-126` `planAdvanceCmd` — drop the content-hash key on body `{}`; key the advance naturally (e.g. a monotonic/per-call key) so identical re-sends do not collapse; keep the spool. `service/src/reducer.mjs:125-133` `plan.advance` — keep the clamp but make it a recompute, not a fold-latest-wins.
(iii) **Tests:** `tool/test/charter.test.mjs` (two advances both take) — **`tool-fast`**; `service.test.mjs` (fold of repeated advance) — **`service`**. Fast.
(iv) **Delivers/unblocks:** correct purpose progression; foundation for PR 4's derived-plan (plan = modules not `settled`, not a folded list).
(v) **Rule 2:** corrects a dedupe no-op; no new gate.
(vi) **Risk:** low, isolated. Preserve idempotency for OTHER kinds (only advance changes).

### PR 3 — Reducer core: TOTAL transition function + one `build_state` per module  ★ the heart
(i) **Goal:** one authoritative `build_state` per module (the 9 states) with fields `own_fail_count`/`reentry_pending`/`notice_open`, computed by a total `step(state, buildState, event, conditions) → (buildState', effects, flags)` implementing the full §1–§9 table; impossible `(state,event)` → `flag(impossible)+no change` (replaces the silent `default:` `reducer.mjs:187` and the silent `if(j)…` no-ops `:146-163`); metadata-before-opened → queue by pr; lifecycle-before-opened → flag+queue; `job.opened` on a live pr → `flag(reopen-live-pr)` (no wipe, unlike `:135`); `merge`/`close` ordering → `flag(contradictory-terminal)`, first terminal stands (fixes (b) at the fold). REDUCER_VERSION 8→9.
(ii) **Files/functions:** `service/src/reducer.mjs` — new `step`/transition module; `apply` routes lifecycle + change-signal + structural events through it and writes `m.build_state` + the three fields onto `s.modules[name]`; `initial()` seeds `build_state`. **Keep the existing field-bag (`jobs`, `merged_at`…) dual-written** so current views still pass until PR 6. Expose a new `build-states` view in `service/src/views.mjs`.
(iii) **Tests:** a new `service/test/transition.test.mjs` walking every table cell incl. impossible pairs and ordering rules — **`service`** suite. Not in notice-proof closure.
(iv) **Delivers/unblocks:** the single truth; unblocks PR 4 (effects), PR 5 (conditions), PR 6 (views). Settles (a) counter logic (cause-gated `own_fail_count`, from PR 1), (b) distinct `merged-frozen`/`settled`, ordering flags.
(v) **Rule 2:** replaces a broken field-bag fold with the correct transition; the impossible-pair/flag arms replace silent discards; no new gate.
(vi) **Risk:** highest structurally; mitigated by the REDUCER_VERSION refold + dual field-bag. Preserve: partial `module.declared` merge, v8 split, `endBlocks`, `tranche.dropped` revert, commit-keyed test-run, spool.

### PR 4 — Orchestration effects emitted by the merge transition + derived plan
(i) **Goal:** the MERGE transition emits `freeze-frontier`/`free-slot`/`archive-session`/`notice→users`/`derived-unblock`; a `round.advanced` orchestration step resolves every `merged-frozen` → `settled` or `needs-work` (`reentry_pending`); the build plan is DERIVED = modules not `settled`, filtered by the current purpose/focus.
(ii) **Files/functions:** `service/src/reducer.mjs` — the orchestration layer consuming effects (frontier bookkeeping, slot/session accounting keyed on the merge not on `merged_at||closed_at`); `service/src/views.mjs` — a `plan`/`build-plan` derived view = not-`settled` set. `tool/lib/jobevents.mjs` — `notice.arrived` body carries `items[]`/`places[]` (today `{module}` only, `reducer.mjs:176`).
(iii) **Tests:** `service/test/transition.test.mjs`/`views.test.mjs` (frontier freeze, round-boundary resolution, derived plan, conversion-merge sends no notice) — **`service`**; `tool/test/jobevents.test.mjs` for the richer `notice.arrived` — **`tool-fast`**. Fast.
(iv) **Delivers/unblocks:** the merge-frontier invariant and round/tranche loop over the one truth; unblocks PR 6 (views read derived plan) and PR 8 (GitHub-path alignment).
(v) **Rule 2:** binds archive/slot to the MERGE (fixes (b)); the frontier is derived orchestration, not a new gate.
(vi) **Risk:** medium; depends on PR 3. Preserve `endBlocks`/`blockOf` as `derived-unblock`.

### PR 5 — Make halt / liveness / gating-fed load-bearing FED conditions (findings (d),(e),(f))
(i) **Goal:** one `halt` source read by owed/next/brief/dashboard (not only dashboard via `withStop`); `session_liveness` reconciled → occupancy + archive HOLD; `gating_fed` → `gating-unknown` fail-safe hold on a null/unfed charter.
(ii) **Files/functions:** `service/src/views.mjs` — thread the stop into `next:112`, `owed:159-160`, `brief` (remove the per-view bypass; one `withStop:384-391` feed); reconcile liveness in `statuses:246-249` and the slot count; `anomalies`/charter gating fail-safe (mirror `usesKnown→unknown` `:54-57`). Add a `halt`/`stop.set`/`stop.cleared` and `session.liveness`/`gating.fed` condition-input path (the stop record may stay the source, but the views must read it everywhere). Corrects `round.mjs:307-317` `charterAllows` fail-open on the GitHub-path side where it still runs.
(iii) **Tests:** `service/test/views.test.mjs` (halt hides work in owed/next/brief; dead walker frees slot; null-charter holds) — **`service`**; `tool/test/round.test.mjs` for charter fail-safe — **`tool-fast`**. Fast.
(iv) **Delivers/unblocks:** readouts correct under halt/version-move/cohort-refresh; closes (d)(e)(f).
(v) **Rule 2:** corrects halt-/staleness-blind readouts and a fail-open gate; no new gate (the halt is the owner's existing stop).
(vi) **Risk:** low-medium; depends on PR 3/4. Preserve fail-safe-unknown bias.

### PR 6 — Views read the single `build_state`; retire the field-bag readers
(i) **Goal:** `mergeQueue`/`next`/`owed`/`brief`/`dashboard`/`anomalies` derive from `build_state` instead of recomputing field-combos; drop the dual field-bag reads introduced in PR 3.
(ii) **Files/functions:** `service/src/views.mjs` throughout (`standing`, `mergeQueue:39-61`, `next:108`, `owed:145`, `anomalies:70`, `dashboard:393`); the `merged_not_archived` derivation `:73` now keys on the `merged-frozen` state, not `merged_at||closed_at`.
(iii) **Tests:** `service/test/views.test.mjs` rewritten to assert against `build_state` — **`service`**. Fast.
(iv) **Delivers/unblocks:** one read path for the dashboard half; simplifies and makes (b) structural. Unblocks PR 7 (the tool interface answers from these).
(v) **Rule 2:** removes a redundant derivation; no new gate.
(vi) **Risk:** medium (touches every view); dual-write from PR 3 lets it be a pure reader-switch.

### PR 7 — The clean tool interface: decision-questions → bounded answers (store is only reader/writer)
(i) **Goal:** roles ask the tool bounded decision-questions — what runs next, what depends on what, what has happened, what happens next — answered from the store's single `build_state`; the tool is the only writer as it is the only reader. No role reads GitHub-vs-store directly.
(ii) **Files/functions:** a new `tool/lib/interface.mjs` (or extend `commands.mjs`) exposing the four questions over `serviceView`; `tool/lib/commands.mjs` merge gate `:692-702` already reads the store — keep; route `brief`/`next` consumers through the interface.
(iii) **Tests:** `tool/test/` new interface test + `commands.test.mjs` — **`tool-fast`**. Fast (not in notice closure).
(iv) **Delivers/unblocks:** the abstraction boundary; shrinks what every role reads (reading-model/velocity). Unblocks PR 8/9/10.
(v) **Rule 2:** reshapes reads into bounded answers; no new gate/stop.
(vi) **Risk:** low-medium; depends on PR 6.

### PR 8 — Align the GitHub-path: one runtime consumer path (store); rebuild = disaster recovery
(i) **Goal:** `round.mjs`/`scope.mjs` work-picker consumes the store's `build_state` (via PR 7's interface) instead of recomputing from GitHub on the normal path; `import`/`reconcile`/`allDirectUsesAt` remain, but only as rebuild/disaster-recovery.
(ii) **Files/functions:** `tool/lib/round.mjs` `chooseNext:335`/`workOf:132`/`moduleStates:241`/`charterAllows:307` read store answers; keep `hasConverted`/`blockOf`/`providersBlockingConversion` for rebuild; `tool/lib/migrate.mjs:128,193` reframed as rebuild.
(iii) **Tests:** `tool/test/round.test.mjs`, `nextjob-service.test.mjs`, `merge-gate-service.test.mjs`, `migrate.test.mjs` — **`tool-fast`**. Fast.
(iv) **Delivers/unblocks:** removes the second derivation (the drift root); the store becomes authoritative for the mechanics too.
(v) **Rule 2:** collapses two derivations into one correct one; no new gate.
(vi) **Risk:** medium-high (changes the authoritative picker); gated by PR 7. Preserve `endBlocks`/`blockOf`/`hasConverted` semantics on the rebuild path.

### PR 9 — Uses-data into the store, generated once at merge; `copies` gets an authored home
(i) **Goal:** the rich uses derivation (notify/related inputs) lives in the store as a rebuildable, commit+reader-version-keyed projection generated once when a module's code merges; `copies` moves to a small AUTHORED field/file so the derivation is a clean function of code.
(ii) **Files/functions:** `tool/lib/usescmd.mjs:53,212-213` (`copies` read from an authored home, not the derived artifact); `tool/lib/jobevents.mjs:63-81` `sendModuleUses` extended to carry the rich projection; `tool/lib/usesfile.mjs` and `tool/lib/notice/*` read the store projection; `service/src/reducer.mjs` a `uses.projected` kind. Optionally adopt R2 (`wrangler.toml:21-24`) for bodies, or keep in the DO/SQL.
(iii) **Tests:** `tool/test/usesrun.test.mjs`, `usesfiles.mjs`, `who-is-told.test.mjs`, `related.test.mjs`, `notice-proof.test.mjs` — **`tool-fast` + `notice-proof` (SLOW — touches `usesfile.mjs`/`notice/`)** + **`service`**. Expect the slow self-test here.
(iv) **Delivers/unblocks:** one runtime truth for notify/related; kills git churn on the normal path (gargantuan generation paid once). Unblocks PR 11 (bulk migration needs the home).
(v) **Rule 2:** moves derived data to its stable home + gives `copies` an authored home; no new gate.
(vi) **Risk:** high (notice correctness, slow suite); gated by PR 7/8. Preserve the version-pinning (`sameUses` nulls `written`) and `copies` content exactly.

### PR 10 — The surgical, bounded versioning window
(i) **Goal:** a first-class bounded change-question interface (why a module re-entered, what moved since last round, what a merge told whom) with retention pruned to what a named question justifies.
(ii) **Files/functions:** `service/src/reducer.mjs` / a `history` projection + pruning; `tool/lib/interface.mjs` (PR 7) exposes the change-questions.
(iii) **Tests:** `service/test/` history/pruning — **`service`**; interface — **`tool-fast`**. Fast.
(iv) **Delivers/unblocks:** answers the build process's change-questions without unbounded history.
(v) **Rule 2:** a bounded read window; no new gate.
(vi) **Risk:** low-medium; depends on PR 7.

### PR 11 — Bulk migration of the ~65 already-converted modules' uses-data into the store
(i) **Goal:** move existing uses-file data into the store's uses home via a SINGLE worker or a parallel group — **NOT one Process4 job per module** (owner's 6 Dec directive).
(ii) **Files/functions:** a one-shot/re-runnable bulk command (near `tool/lib/migrate.mjs`), reading each converted module's uses file + authored `copies` and emitting the `uses.projected` projection under natural idempotency keys; parallelised with `setBulk` write-headroom (`migrate.mjs:131`).
(iii) **Tests:** `tool/test/migrate.test.mjs` extended (bulk, idempotent re-run collapses) — **`tool-fast`**. Fast.
(iv) **Delivers/unblocks:** the ~65 modules' data in the store; completes the boundary move.
(v) **Rule 2:** a bulk mechanical data move; not per-module product work, not a gate.
(vi) **Risk:** low mechanically; gated by PR 9 (home must exist). Preserve per-key idempotency so a re-run is clean.

**Total: 11 increments.**

---

## PART C — Start here: PR 1 (Carry `cause` on the test-run fact)

Best first PR: self-contained, additive, covered by the existing fast self-test (`tool-fast` + `service`, NOT the
slow notice-proof closure), and foundational for the whole state machine (finding (a); PR 3's cause-gated
`own_fail_count`). Default `unknown` preserves today's behaviour exactly, so it is safe to merge alone.

Concrete code sketch:
- `service/src/reducer.mjs` `validate` (near `:72`): allow an optional `cause` on `job.tests` — e.g. accept `b.cause == null || ['own-instability','provider','held-flaw','unknown'].includes(b.cause)`.
- `service/src/reducer.mjs` `apply` `job.tests` `:150`: `j.tests.push({ at, passed: b.passed, count: b.count || null, cause: b.cause || 'unknown' })`.
- `tool/lib/testrun.mjs` `:156-167`: add `cause` to the test-record `data` (default `'unknown'` where the session/ARCH has not supplied one) and pass it on the mirror: `sendJobEvent(ctx, 'tests', n, { pr: n, passed: ok, count: data.passed, cause: data.cause }, { extra: head })`. Keep `extra: head` so the commit-keyed fold is preserved.
- `tool/lib/migrate.mjs` `:108`: `body: { pr: pr.number, passed: tr.result === 'pass', count: tr.passed ?? null, cause: tr.cause || 'unknown' }`.
- Tests: `service/test/views.test.mjs` — a `job.tests` with/without `cause` folds (default `unknown`); `tool/test/testrun.test.mjs` — the record carries `cause` and the mirror body includes it; `tool/test/migrate.test.mjs` — `jobFactEvents` emits `cause`.

No reader acts on `cause` yet (PR 3 introduces the cause-gated counter), so nothing downstream changes behaviour —
a clean, low-risk foundation.
