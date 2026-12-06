# Build-plan management redesign: the per-module state machine and the orchestration model (5 Dec 2026, PROCESS #64)

## Purpose & status

This note consolidates the build-plan management redesign into PROCESS's working record, so the diagnosis and
the agreed model are not left in scratch files. It folds three strands:

1. the **AS-IS map** of how a job/module "build state" is represented and transitioned today (the event-folding
   reducer and the parallel GitHub-path derivation);
2. the **first-cut TO-BE** per-module state machine (one authoritative build state per module, a total transition
   function, every review finding covered); and
3. the **settled orchestration model** agreed in PROCESS's design conversation with the owner on 5 Dec 2026 —
   three nested loops over the per-module build state as the one persistent truth.

It supersedes the piecemeal accounting patches of `build-plan-accounting-review-04dec.md` (F3-F8, G1-G3), which
are **held**: the owner's directive in PROCESS #63 was to review the build-plan management as one system and make
the accounting load-bearing, not to patch readouts and counters one at a time. This redesign is the one-system
answer.

**Status: agreed conceptual model + a first-cut spec, UNDER the owner's critique.** Not yet folded into the
design; **no marked owner decision is recorded.** It fits **rule 2** — it corrects broken state handling (the
derived accounting that is not halt-/staleness-aware and miscounts), it does not add a new gate, test or stop.
The model in section 3 is recorded as the agreed conceptual model; the state machine in section 4 is a first cut
for critique, not design text; the DONE predicate (section 6, open point) stays PROPOSED pending his marked word.

---

## The AS-IS and why it isn't load-bearing

Source: `state-machine-asis.md` (scratch). The authoritative facts stay correct — GitHub, the roles record, and
the store's lifecycle facts. What drifts is the **derived accounting**, which is neither halt-aware nor
staleness-aware and miscounts in two places.

Two parallel derivations of "build state" coexist, and neither is a transition table:

| Derivation | What it is | Who uses it |
|---|---|---|
| **Store path** | events folded into field-bag records (`service/src/reducer.mjs:92-190`), read by views | merge gate, `next`, dashboard, brief, owed, ledger |
| **GitHub path** | nothing folded; state recomputed afresh from GitHub PRs + shared-state records each call (`tool/lib/round.mjs`, `scope.mjs`) | the authoritative work-picker on both backends (R10.1) |

The store is an **event-folding reducer, not a transition table**: state is a *bag of fields* per record, each
event mutates its own fields latest-wins, and the current state / conditions are consulted only incidentally.
There is **no single `build-state` value** — "ready to merge", "ended", "converted and standing", "blocked still
holds" are all field-combinations computed in views, nowhere stored. Terminal states are **not absorbing**;
ordering is **not commutative**; out-of-order facts are **silently discarded**; no handler ever flags an
impossible `(state, event)` pair.

### The six findings (AS-IS gap map)

| # | Finding | AS-IS locus (file:line) |
|---|---|---|
| (a) | **`fails_total` is cause-blind** — flat +1 on any non-pass, no look at *why* (own regression vs provider vs held flaw); the 3rd-failure design-question fires regardless of cause | `testrun.mjs:159`; reducer stores only `{passed}` `reducer.mjs:150`; fires `commands.mjs:995` |
| (b) | **`merged_not_archived` keys on `merged_at \|\| closed_at`** so CLOSED jobs read as "merged"; `state` has no distinct terminal handling, and merge/close overwrite each other's `state` leaving both `_at` stamps | `views.mjs:73,79-81`; `reducer.mjs:153-163` |
| (c) | **bare `plan advance` folds as a duplicate and silently no-ops** — body `{}` gives a constant dedupe key, so 2nd+ advances collapse; advance is modelled as "fold one event", not `current := f(current)` | `charter.mjs:122`; `reducer.mjs:125` |
| (d) | **owed / next / brief ignore the owner's halt** — the stop lives in the `stop` *record* with no `stop.set` event source, so `s.stop` is null in the fold while halted; `owed` even lists merges under a halt | `views.mjs:159,379-383` |
| (e) | **walker liveness is unreconciled and inflates the slot count** — `walkers` trusts the hand-written `.live` flag, never reconciled against real session liveness; a dead walker keeps a slot | `round.mjs:271`; `views.mjs:246-249` |
| (f) | **plan/charter gating silently lapses after a rebuild** — charter/plan are store-only, not carried by import; after a bring-up `charter=null`, and the gate treats null as "allow everything" (fails open, not flagged) | `round.mjs:308`; `views.mjs:425-428` |

The common root: there is no one authoritative build state with a total transition function, so conditions
(halt, failure cause, liveness, gating-fed) are weighed incidentally or not at all, and the accounting drifts
across halt / version-move / cohort-refresh windows.

---

## The agreed model (5 Dec 2026)

Recorded as the **agreed conceptual model**, not as design text. Three nested loops run over **one persistent
truth: the per-module build state.** The build plan is DERIVED from that truth, not stored as a separate list.

### The three loops

| Loop | What persists / drives it | How it turns |
|---|---|---|
| **ROUND** | the build **plan** — DERIVED fresh at round open from (the round's purpose/focus + each module's current state); it is **the set of modules not `settled`** | jobs drain the plan in **module order** behind the merge-frontier invariant. A round has **one purpose** (its aim + an end condition judged met at the round's end) and a **focus** (the work to be done per job). |
| **TRANCHE** | a sequence of rounds, then the walks | **special-purpose rounds lead** (civicsmith's current tranche has two; most tranches have none), then **default-purpose rounds** run until the next round's plan is empty. Then the **walks run, staged and gated** (below). The tranche's purpose is **to deploy a properly functioning workflow.** |
| **DEVELOPMENT** | the **requirements** | ARCH, with the owner, the design lanes and the architectural principles, **evolves requirements**, which change module states and raise the conditions to open the next tranche; the workflow evolves release to release to meet the then-current high-level and functional requirements. |

### The merge-frontier invariant (inside ROUND)

Once a module **merges**, it **and all earlier modules are frozen for the CURRENT plan** — not added, not
removed. A change aimed at an earlier (frozen) module **marks that module's state for the NEXT round's plan; it
does not reopen the current one.** This is the invariant that makes "drain the plan in module order" terminate.

### The staged, gated walks (inside TRANCHE)

The walks move **up from per-round to the tranche**, and run only after the default-purpose rounds drain:

1. the **internal walk** runs;
2. if it changes any module state → **back into rounds** until the plan empties again → the internal walk
   **re-runs**;
3. only once the internal walk is **clean** does the **external walk** run (on a **development deployment**);
4. a change from the external walk likewise sends it **back into rounds**, after which a **clean internal walk
   must again precede** the external walk;
5. only once the external walk is clean is the **RELEASE deployment** begun.

### Terminology evolution to pin

| Term | Today | TO-BE |
|---|---|---|
| **build plan** | an ordered list of purposes (`build-plan-purposes-27nov.md`) | the **per-round DERIVED work-set** = the modules not `settled` |
| **purpose** | conflated with focus (today's design: "a purpose is the focus") | the **round aim + its end condition** — split apart from focus |
| **focus** | — | the **per-job work** — split apart from purpose |
| **walks** | per-round (part 0 §6 / part 3) | moved **up to the tranche** (staged/gated, above) |

---

## The first-cut per-module state machine

Source: `state-machine-tobe.md` (scratch). **First cut, not design text, not committed** — for critique, then
prose. Core shape (settled with owner, taken as given): each module holds **one persistent authoritative
`build_state`**; the plan is derived from it; state changes only via a **TOTAL** function
`f(state, event, conditions) -> (state', effects)`. No latest-event-wins; no silent fall-through; an impossible
`(state, event)` is **flagged, never silently applied**; where a required condition input is absent the machine
**HOLDS/flags** rather than transitioning on partial information.

> PROCESS's technical rulings (next section) amend this first cut: `failing-tests` folds into `in-progress`,
> and the frontier/slot/session effects are orchestration, not states. The 10 states are recorded here as the
> first cut for faithfulness; the rulings are recorded separately.

### States (10, first cut)

| State | Meaning | In plan? |
|---|---|---|
| `needs-conversion` | not converted and conversion is in tranche scope; its first job is the conversion | yes (conversion) |
| `needs-work` | converted, a change-signal stands (unmet req, unanswered notice, placed flaw, evolved test), no open job | yes |
| `in-progress` | an open draft-PR job is writing it; no verdict yet, or last run not a standing pass | yes (holds slot) |
| `failing-tests` | open job, newest OWN-test run failed from own instability, below the design-question threshold | yes (holds slot) |
| `blocked-provider` | open job blocked on a provider's interface/correction; slot freed; ready when the provider merges | yes* (frees slot) |
| `held-flaw` | a design question with ARCH (3rd own fail, flaw handed back twice, or an order fault); slot freed | no (ARCH-held) |
| `ready-to-merge` | open job, a pass recorded after every notice it answered, no open provider job | yes |
| `merged-frozen` | this module's job merged in the current round; frozen for the CURRENT plan (merge-frontier) | no (frozen) |
| `settled` | correct w.r.t. current requirements, provider interfaces and tests (DONE predicate); the re-entry origin | **no (out of plan)** |
| `superseded` | split into 2+ successors; terminal; successors carry the work | no (terminal) |

Plus one **field, not a state**: `reentry_pending` on `merged-frozen`/`settled`, set by a change-signal aimed at
a frozen/earlier module; it carries the re-entry to the NEXT round without reopening the current plan.

### Events

| Group | Events | Note |
|---|---|---|
| Job-lifecycle | `job.opened{module,pr,kind,session,started_by}`, `job.test-run{pr,passed,count,cause}`, `job.blocked{pr,by[],why}`, `job.unblocked{pr}`, `job.merged{pr,by}`, `job.closed{pr,nothing_to_change?}`, `tranche.dropped{tranche,at}` | **`cause` on `job.test-run` is NEW** (own-instability \| provider \| held-flaw); today drops it (`testrun.mjs:156-159`). `kind` rides its own `job.kind` event, read as a **condition** the merge must have. |
| Change-signals (re-entry) | `requirement.changed{module,req,met:false}`, `notice.arrived{module,provider,items[],places[]}`, `test.evolved{module}`, `walk.flaw{module,flaw,link}` | `notice.arrived` today is `{module}` only (`reducer.mjs:176`). |
| Structural (mutate OTHER modules) | `module.split{into[],move}`, `test.moved{from,to}`, `iface.changed-by-job{module,items[]}`, `providerref.changed{module,uses[]}`, `module.declared{name,order,uses}` | |
| Condition-inputs (HOLD where absent) | `halt.set`/`halt.cleared`, `session.liveness`, `failure.cause`, `gating.fed` | each fixes one of (d)/(e)/(a)/(f). |

### Conditions (explicit inputs to `f`)

| Condition | Absent ⇒ | Fixes |
|---|---|---|
| `halt` (owner's stop in force) | treat fed=unknown → **HOLD merges, flag**; never read as "running" | (d) |
| `provider_state(p)` for each named provider | **HOLD at `ready-to-merge`**, do not merge (fail-safe) | — |
| `session_liveness(job.session)` | **HOLD archive, flag** stale slot; do not trust `.live` | (e) |
| `failure_cause` (own \| provider \| held-flaw) | `unknown` → do **not** increment the design-question counter; stay put; flag | (a) |
| `gating_fed` + scope/charter (`plan_eligible`) | charter null AND not fed → `gating-unknown` (flag), **NOT "allow all"** | (f) |

### The totality principle

Every transition whose correctness needs a condition that is **absent** emits `hold(reason)` + `flag(missing-input)`
and does **not** change `build_state`. This single mechanism closes the AS-IS "transition on partial information"
holes. Any `(state, event)` not in the table is **impossible → flag + no change** — the default arm that replaces
today's silent `default:` (`reducer.mjs:187`). Metadata facts (`job.kind`/`starter`/`session`) arriving before
`job.opened` **queue** by pr; lifecycle facts arriving first **flag** + queue; `job.opened` for an existing live
pr **flags** (does not wipe, unlike today `reducer.mjs:135`). The full `(state × event)` transition table is
written out below ("The full (state × event) transition table", PROCESS #65).

### Cascades (effects onto other modules / orchestration)

| Trigger | Cascade |
|---|---|
| `job.merged` (non-conversion), via `iface.changed-by-job` | `notice.arrived` to each user module naming a changed item → `settled`→`needs-work`, `in-progress` marks notice, `merged-frozen` sets `reentry_pending`. A **conversion merge sends NO notice.** |
| `job.merged` | `frontier-advance` (freeze this + all earlier for the current plan), `free-slot`, `archive-session` — keyed on the MERGE transition, never on "merged∥closed" (fixes b) |
| provider `job.merged` named in a block's `by` | derived `job.unblocked` for each dependent whose every `by` has merged (`endBlocks`) → `blocked-provider`→`in-progress` |
| `tranche.dropped{at}` | every module whose conversion merged at/before `at` → revert to `needs-conversion`; requirements met-via-drop → `requirement.changed met:false` |
| `module.split{into}` | current → `superseded`; create successors in order; `notice.arrived` to users of any moved item |
| `test.moved{from,to}` where `to` is frozen/`settled` | mark `to.reentry_pending` → `needs-work` NEXT round only (frontier invariant) |
| 3rd own-instability fail / flaw handed back twice | → `held-flaw`, `free-slot`, `design-question`→ARCH |

### The PROPOSED done predicate

A module is `settled` (OUT of the default-purpose plan) **iff ALL** hold — **PROPOSED, owner to accept/adjust**:

1. **converted** under the coding standard and still standing after any drop (`hasConverted`, `round.mjs:81`);
2. **every requirement met** within current scope (`notYetMet`, `round.mjs:137`);
3. **own module tests pass** at the tranche branch's newest commit — a recorded standing pass (`standing`, `views.mjs:8`);
4. **no unanswered notice** after the last standing pass;
5. **no open flaw** (walk flaw or job-reported) placed and unresolved;
6. **no open job**, and **not `reentry_pending`**.

Re-entry (leaving `settled`) is exactly: any of (2)-(5) becomes false via a change-signal.

### Finding coverage

| Finding | TO-BE handler |
|---|---|
| (a) fails_total cause-blind | `job.test-run` carries `failure_cause`; only `own-instability` increments the design-question counter; `provider`→`blocked-provider`, `held-flaw`→`held-flaw`, `unknown`→HOLD+flag |
| (b) merged_not_archived mislabel | distinct `merged-frozen` vs close-landing `settled`; archive emitted by the MERGE transition only; close-on-merged & merge-on-closed flagged |
| (c) bare-plan-advance no-op | `plan_eligible` is DERIVED from `(build_state, current purpose)`; advance = recompute `current:=f(current)`, never a folded/deduped event |
| (d) halt-blind readouts | `halt` is an explicit condition to every merge/`plan_eligible`/readout; `halt.set`/`halt.cleared` feed it; one source read by all |
| (e) walker-liveness slot drift | `session_liveness` condition; session end → reconcile → free-slot; slot occupancy from reconciled-live sessions |
| (f) gating-lapse-on-rebuild | `gating_fed` condition; absent → `gating-unknown` (fail-safe hold), never "allow all" |

---

## PROCESS's technical rulings

Three rulings resolve the first cut's open points (ii), (i) and (iv). The owner's word is reserved only for the
DONE predicate.

1. **Fold `failing-tests` into `in-progress` + an own-cause failure counter — no separate state.** (Resolves
   open point (ii).) The distinction the first cut drew is carried by a counter on the `in-progress` state, not
   by a tenth state. A failed own-instability run increments the counter and stays `in-progress`; the 3rd fires
   the design-question → `held-flaw`. This keeps the machine's state set minimal while still cause-gating the
   counter (finding (a)).
2. **Keep `ready-to-merge` an explicit state.** (Resolves open point (i).) It is a real resting point — a job
   whose pass stands but which may be held (a provider job still open, or a halt in force). The "passed but a
   provider job still open" case is a **HOLD within `ready-to-merge`**, not a separate state; the hold is not an
   error.
3. **`frontier-advance` / `free-slot` / `session-archive` are ORCHESTRATION effects emitted by the merge
   transition — not part of the per-module machine.** (Resolves open point (iv).) The per-module machine emits
   the merge; the round/tranche orchestration consumes `frontier-advance` and resolves `merged-frozen` to
   `settled` (clean) or `needs-work` (if `reentry_pending`) at the round boundary. Slot-freeing and
   session-archiving are likewise orchestration effects keyed on the merge, which is what fixes finding (b)
   (archive bound to the MERGE, never to "merged∥closed").

The **DONE/removal predicate stays PROPOSED** pending the owner's word (section 6).

---

## The full (state × event) transition table (PROCESS #65, 6 Dec 2026)

This realises **Next step 3**: the total transition table the first cut (section 4) only sketched. It is written
against the two AS-IS maps PROCESS #65 took — the store/reducer path (`service/src/reducer.mjs`,
`service/src/views.mjs`) and the GitHub/round path (`tool/lib/round.mjs`, `scope.mjs`, `config.mjs`,
`commands.mjs`) — so every cell names the AS-IS locus it replaces. It is **spec for critique and for the eventual
implementation, not design text**; the terminology and the DONE predicate still wait on the owner's marked word
(Open points 1-2). It changes no rule: it corrects broken state handling (rule 2), adds no gate.

Per PROCESS's rulings (previous section): the machine has **9 states** (`failing-tests` is folded into
`in-progress` behind an `own_fail_count`, ruling 1); `ready-to-merge` is kept, with "provider job still open" a
HOLD *within* it, not a state (ruling 2); and `frontier-advance` / `free-slot` / `session-archive` are
**orchestration effects emitted by a transition, never states** (ruling 3).

### State set and per-module fields

| # | State | In the plan? | Holds a slot? |
|---|---|---|---|
| 1 | `needs-conversion` | yes (its conversion) | no |
| 2 | `needs-work` | yes | no |
| 3 | `in-progress` | yes | **yes** |
| 4 | `blocked-provider` | yes (frees slot) | no |
| 5 | `held-flaw` | no (ARCH-held) | no |
| 6 | `ready-to-merge` | yes | **yes** |
| 7 | `merged-frozen` | no (frozen this round) | no |
| 8 | `settled` | **no (out of plan)** | no |
| 9 | `superseded` | no (terminal/absorbing) | no |

Fields carried alongside `build_state` (not states): **`own_fail_count`** (int, on `in-progress`; only
own-instability failures increment it); **`reentry_pending`** (bool, on `merged-frozen`/`settled`; a change-signal
aimed at a frozen or earlier module sets it, carrying the re-entry to the NEXT round without reopening the current
plan); **`notice_open`** (bool, set by a notice reaching an open job, cleared by a standing pass recorded after it
— the AS-IS `standing()` edge, `views.mjs:8-14`, kept explicit).

### Legend

Effects (emitted, consumed by the round/tranche orchestration — see the orchestration contract below):
`freeze-frontier` (freeze this module and all earlier for the CURRENT plan), `free-slot`, `archive-session`,
`notice→users` (fan out `notice.arrived` to user modules naming a changed item), `derived-unblock`,
`design-question→ARCH`, `revert-conversion`, `make-successors`. `HOLD(reason)` = no `build_state` change, a hold
reason emitted for the readout; `flag(x)` = an anomaly raised, no change. The default for any `(state, event)`
**not** written below is `flag(impossible) + no change` — this replaces today's silent `default:`
(`reducer.mjs:187`) and the silent `if (j) …` no-ops (`reducer.mjs:146-163`).

---

### 1. `needs-conversion`

| Event | Guard | → | Effects |
|---|---|---|---|
| `job.opened` | `kind = conversion` | `in-progress` | `own_fail_count:=0` |
| `job.opened` | `kind ≠ conversion` | — | `flag(ordinary-job-before-conversion)` |
| `notice.arrived`, `requirement.changed`, `test.evolved` | — | `needs-conversion` | none (a module is told of nothing before its conversion merges — design p2 §7) |
| `walk.flaw` | — | `needs-conversion` | record the flaw as pending (surfaces once converted) |
| `tranche.dropped` | — | `needs-conversion` | none (already unconverted) |
| `module.split` | — | `superseded` | `make-successors`, `notice→users` of moved items |
| any lifecycle (`job.test-run`/`merged`/`closed`/`blocked`/`unblocked`) | — | — | `flag(lifecycle-before-opened) + queue by pr` |

### 2. `needs-work` (converted; a change-signal stands; no open job)

| Event | Guard | → | Effects |
|---|---|---|---|
| `job.opened` | `kind ∈ {ordinary, told}` | `in-progress` | `own_fail_count:=0` |
| `job.opened` | `kind = conversion` | — | `flag(second-conversion)` |
| `requirement.changed{met:false}`, `notice.arrived`, `test.evolved`, `walk.flaw` | — | `needs-work` | accumulate the signal (still in plan) |
| `tranche.dropped{at}` | this module's conversion `merged_at ≤ at` | `needs-conversion` | `revert-conversion`; each requirement met-via-drop ⇒ `requirement.changed{met:false}` |
| `module.split` | — | `superseded` | `make-successors`, `notice→users` |
| `providerref.changed`, `iface.changed-by-job`, `test.moved(to here)`, `module.declared` | — | `needs-work` | record (no state change; already in plan) |
| any lifecycle | — | — | `flag(lifecycle-before-opened) + queue by pr` |

### 3. `in-progress` (open draft-PR job; `own_fail_count`; holds a slot)

| Event | Guard | → | Effects |
|---|---|---|---|
| `job.test-run{passed:true}` | `!notice_open` (pass recorded after every answered notice) | `ready-to-merge` | clear run history's staleness |
| `job.test-run{passed:true}` | `notice_open` | `in-progress` | the pass does not stand; `HOLD(notice-unanswered)` |
| `job.test-run{passed:false}` | `cause = own-instability`, `own_fail_count+1 < 3` | `in-progress` | `own_fail_count += 1` |
| `job.test-run{passed:false}` | `cause = own-instability`, `own_fail_count+1 = 3` | `held-flaw` | `own_fail_count += 1`, `free-slot`, `design-question→ARCH` |
| `job.test-run{passed:false}` | `cause = provider` | `blocked-provider` | `free-slot` (do **not** touch `own_fail_count`) |
| `job.test-run{passed:false}` | `cause = held-flaw` | `held-flaw` | `free-slot`, `design-question→ARCH` |
| `job.test-run{passed:false}` | `cause` absent/unknown | `in-progress` | `HOLD(cause-unknown)` + `flag(missing-cause)`; **counter not incremented** |
| `job.blocked{by[]}` | — | `blocked-provider` | `free-slot` |
| `notice.arrived` | — | `in-progress` | `notice_open:=true` (invalidates any prior pass) |
| `requirement.changed`, `test.evolved`, `walk.flaw` | — | `in-progress` | accumulate |
| `job.merged` | `kind = conversion` | `merged-frozen` | `freeze-frontier`, `free-slot`, `archive-session`; set module `converted`; **no** `notice→users` |
| `job.merged` | `kind ≠ conversion` | `merged-frozen` | `freeze-frontier`, `free-slot`, `archive-session`, `notice→users` (via `iface.changed-by-job`) |
| `job.closed{nothing_to_change:true}` | module has other open work | `needs-work` | `free-slot`, `archive-session` |
| `job.closed{nothing_to_change:true}` | DONE predicate holds | `settled` | `free-slot`, `archive-session` |
| `job.closed{nothing_to_change:false}` (plain close) | — | `needs-work` | `free-slot`, `archive-session` |
| `job.opened` | pr already live | — | `flag(reopen-live-pr)` (do **not** wipe — unlike `reducer.mjs:135`) |
| `tranche.dropped{at}` | this conversion `merged_at ≤ at` | `needs-conversion` | `revert-conversion`, `flag(open-job-on-dropped-module)` |
| `module.split` | — | `superseded` | `make-successors`, `free-slot`, `notice→users` |

### 4. `blocked-provider` (open job blocked on a provider; slot freed)

| Event | Guard | → | Effects |
|---|---|---|---|
| `job.unblocked` | — | `in-progress` | (re-takes a slot) |
| `job.merged` (of a module named in this block's `by`) | every `by` module has merged a job since the block's `at` | `in-progress` | `derived-unblock` (the AS-IS `blockOf` end-rule, `round.mjs:187-194`; store `endBlocks`, `reducer.mjs:42-51`) |
| `job.merged` (of a named `by`) | some `by` not yet merged | `blocked-provider` | none |
| `job.blocked` (additional) | — | `blocked-provider` | union the `by` sets |
| `job.test-run` | — | `blocked-provider` | record history, no state change (the block dominates) |
| blocked twice, or flaw handed back twice | — | `held-flaw` | `design-question→ARCH` |
| `job.merged` (this job, after ARCH unblocks+merges) | — | `merged-frozen` | `freeze-frontier`, `archive-session`, `notice→users` (conversion: none) |
| `job.closed` | — | `needs-work` / `settled` (DONE) | `archive-session` |
| `tranche.dropped{at}` | conversion reverted | `needs-conversion` | `revert-conversion` |
| `module.split` | — | `superseded` | `make-successors`, `notice→users` |

### 5. `held-flaw` (a design question with ARCH; out of plan; slot freed)

| Event | Guard | → | Effects |
|---|---|---|---|
| `job.opened` (ARCH restarts the work) | — | `in-progress` | `own_fail_count:=0` |
| `job.unblocked` / ARCH ends it with work remaining | — | `needs-work` | — |
| `job.unblocked` / ARCH ends it, no work remains | DONE predicate holds | `settled` | — |
| `walk.flaw`, `requirement.changed`, `notice.arrived`, `test.evolved` | — | `held-flaw` | accumulate (stays with ARCH) |
| `module.split` | — | `superseded` | `make-successors`, `notice→users` |
| `tranche.dropped{at}` | conversion reverted | `needs-conversion` | `revert-conversion` |

### 6. `ready-to-merge` (open job; a pass stands after every answered notice; holds a slot)

| Event | Guard | → | Effects |
|---|---|---|---|
| `job.merged` | — | `merged-frozen` | `freeze-frontier`, `free-slot`, `archive-session`, `notice→users` (conversion: none) |
| provider `job.opened` / `providerref.changed` naming an open provider | — | `ready-to-merge` | `HOLD(provider-job-open)` (ruling 2: a hold, not an error, not a state) |
| `notice.arrived` | — | `in-progress` | `notice_open:=true`; the pass no longer stands |
| `job.test-run{passed:false}` | — | `in-progress` | per-cause as in state 3 (re-opens the work) |
| `job.blocked{by[]}` | — | `blocked-provider` | `free-slot` |
| `job.closed{nothing_to_change}` | — | `needs-work` / `settled` (DONE) | `free-slot`, `archive-session` |
| `module.split` | — | `superseded` | `make-successors`, `free-slot`, `notice→users` |

Note on the halt: `halt.set` does **not** change `ready-to-merge`. The halt gates the orchestration's *recommendation*
to merge (fixes finding (d)); the per-module state and a `job.merged` *fact* fold regardless.

### 7. `merged-frozen` (this module's job merged this round; frozen for the CURRENT plan)

| Event | Guard | → | Effects |
|---|---|---|---|
| `notice.arrived`, `requirement.changed{met:false}`, `test.evolved`, `walk.flaw` | — | `merged-frozen` | `reentry_pending:=true` (carries to NEXT round; does **not** reopen the current plan) |
| round boundary (orchestration `round.advanced`) | `reentry_pending` | `needs-work` | clear `reentry_pending` |
| round boundary (orchestration `round.advanced`) | `!reentry_pending` and DONE predicate holds | `settled` | — |
| `test.moved{to: this}` | — | `merged-frozen` | `reentry_pending:=true` |
| `module.split` | — | `superseded` | `make-successors`, `notice→users` |
| `tranche.dropped{at}` | this conversion `merged_at ≤ at` | `needs-conversion` | `revert-conversion` |
| `job.opened` | — | — | `flag(job-on-frozen-module)` (park as `reentry_pending`, do not open in the current plan) |

### 8. `settled` (DONE predicate holds; out of plan; the re-entry origin)

| Event | Guard | → | Effects |
|---|---|---|---|
| `requirement.changed{met:false}`, `notice.arrived`, `test.evolved`, `walk.flaw` | module `order ≥` current merge-frontier (not an earlier/frozen module) | `needs-work` | re-entry into the current plan |
| `requirement.changed{met:false}`, `notice.arrived`, `test.evolved`, `walk.flaw` | module `order <` current frontier (an earlier, frozen module) | `settled` | `reentry_pending:=true` (→ `needs-work` NEXT round) |
| `test.moved{to: this}` | `order <` frontier | `settled` | `reentry_pending:=true` |
| round boundary | `reentry_pending` | `needs-work` | clear `reentry_pending` |
| `module.split` | — | `superseded` | `make-successors`, `notice→users` |
| `tranche.dropped{at}` | this conversion `merged_at ≤ at` | `needs-conversion` | `revert-conversion` |
| `job.opened` | — | — | `flag(job-on-settled-module)` (re-enter via a change-signal first) |

Re-entry (leaving `settled`) is exactly: any of DONE clauses (2)-(5) becomes false via a change-signal — the only
edges out of `settled` to in-plan states.

### 9. `superseded` (terminal, absorbing)

| Event | Guard | → | Effects |
|---|---|---|---|
| any | — | `superseded` | none (the successors carry the work; `module.split` again ⇒ `flag(already-superseded)`) |

---

### Condition-absent HOLDs (the totality principle)

Every transition whose correctness needs a condition that is **absent** emits `HOLD(reason) + flag(missing-input)`
and does **not** change `build_state`. One mechanism closes every AS-IS "transition on partial information" hole:

| Condition | Absent ⇒ | Closes |
|---|---|---|
| `halt` (owner's stop in force) | never read as "running"; **HOLD** every merge *recommendation*, `flag`. One source read by owed/next/brief/dashboard alike (AS-IS: only `dashboard` threads it via `withStop`, `views.mjs:378-391`; `owed`/`next`/`brief` bypass it — `views.mjs:159,112,467`). | (d) |
| `provider_state(p)` for each named provider | **HOLD at `ready-to-merge`**, do not recommend the merge (fail-safe, like the AS-IS `usesKnown→unknown`, `views.mjs:54-57`). | — |
| `session_liveness(job.session)` | **HOLD `archive-session`**, `flag(stale-slot)`; do **not** trust a hand-written `.live` (AS-IS inflates the slot count, `views.mjs:231,246-249`; the reconciled count lives only on the GitHub path, `round.mjs:271`). | (e) |
| `failure_cause` (own \| provider \| held-flaw) | `unknown` ⇒ do **not** increment `own_fail_count`; stay `in-progress`; `flag`. (AS-IS drops the cause: `testrun.mjs:159` is a flat `+1`; `reducer.mjs:150` folds only `{passed}`.) | (a) |
| `gating_fed` + scope/charter (`plan_eligible`) | charter null **and** not fed ⇒ `gating-unknown` (flag), **NOT "allow all"** (AS-IS fails open: `round.mjs:307-317` `charterAllows` returns true on a null charter). | (f) |

### Metadata and ordering rules (no silent discard)

- **Metadata facts** (`job.kind`, `job.starter`, `job.session`, `job.mergedby`) arriving **before** `job.opened` for
  their pr: **queue by pr**, apply on `job.opened`. (AS-IS silently no-ops them — `reducer.mjs:146-149`.)
- **Lifecycle facts** (`job.test-run`/`blocked`/`merged`/`closed`) arriving before `job.opened`: `flag` **and**
  queue by pr; do not fold blind.
- **`job.opened` for an already-live pr**: `flag(reopen-live-pr)`; do **not** wipe the row (AS-IS overwrites,
  `reducer.mjs:135`).
- **`job.merged` after `job.closed`, or `job.closed` after `job.merged`** for one pr: `flag(contradictory-terminal)`;
  the first terminal stands. (AS-IS lets the last writer win across distinct fields — `reducer.mjs:153-163` — which
  is finding (b): `merged_at||closed_at` then reads a closed job as "merged".)

### The orchestration contract (effects consumed above the per-module machine)

The per-module machine only emits; the round/tranche orchestration (the DEFAULT loop the owner may redirect in real
time) consumes. Keyed on the **MERGE transition**, never on "merged∥closed" (this is what fixes finding (b)):

- `freeze-frontier` — freeze the merged module and all earlier modules for the CURRENT plan.
- `free-slot`, `archive-session` — bound to the merge (and to `close`, which also frees a slot and owes an archive);
  `archive-session` HOLDs where `session_liveness` is absent.
- `notice→users` — on a **non-conversion** merge, fan `notice.arrived` out to each user module naming a changed item
  (the AS-IS `notify` reach, `notice.mjs`); a **conversion** merge sends none.
- `derived-unblock` — on a provider merge, unblock each dependent whose every `by` has merged (AS-IS `blockOf`
  end-rule / `endBlocks`).
- **round-boundary resolution** — at `round.advanced`, resolve every `merged-frozen`: `reentry_pending ⇒ needs-work`
  (next round), else `settled`.
- The **build plan is DERIVED** at round open as the set of modules **not `settled`** (filtered by the round's
  purpose/focus) — never a stored list; `plan advance` recomputes `current := f(current)`, never a folded/deduped
  event (fixes finding (c): the AS-IS content-hash key on an empty body, `charter.mjs:122`).

### How the table closes the six findings

| Finding | Closed by |
|---|---|
| (a) `fails_total` cause-blind | `job.test-run` carries `failure_cause`; only `own-instability` increments `own_fail_count`; `provider`→`blocked-provider`, `held-flaw`→`held-flaw`, `unknown`→HOLD+flag (state 3). |
| (b) `merged_not_archived` mislabel | distinct `merged-frozen` vs close-landing `settled`; `archive-session` emitted by the MERGE transition only; `merge`-after-`close` and `close`-after-`merge` flagged (ordering rules). |
| (c) bare `plan advance` no-op | the plan is derived from `(build_state, purpose)`; advance recomputes, never a content-hash-keyed empty-body event (orchestration contract). |
| (d) halt-blind readouts | `halt` an explicit condition on every merge recommendation / `plan_eligible` / readout; one source read by all (condition table). |
| (e) walker-liveness slot drift | `session_liveness` condition; a session end reconciles and frees the slot; occupancy from reconciled-live sessions (condition table). |
| (f) gating-lapse-on-rebuild | `gating_fed` condition; absent ⇒ `gating-unknown` fail-safe hold, never "allow all" (condition table). |

### What this preserves from the AS-IS (must survive the rewrite)

Carried intact from the #65 AS-IS maps: per-key **idempotency** (content-hash keys for direction facts; natural
keys for lifecycle; the **commit-keyed** `job.test-run` so reruns at one head fold) — **but** the advance/transition
event must not be content-hash-keyed on an empty body (fix (c)); the **outage spool** (deferred, replayed,
out-of-order delivery); **partial `module.declared`** merge semantics (do not clobber `order`/`converted`); the v8
**shared-vs-live** fact split with order-independent `merged_by`; the `endBlocks`/`blockOf` end-rule; the
`tranche.dropped` `converted_at` revert; the `standing()` notice-reset edge (now the explicit `notice_open` field);
and the **fail-safe-unknown** bias (extended from the merge gate to charter gating, closing (f)).

---

## The data boundary: GitHub vs the Cloudflare store (PROCESS #65, 6 Dec 2026)

The owner's requirement (6 Dec): **one single source of truth, readily accessible by BOTH the dashboard and the
build mechanics** — and the principle that **transient data does not belong in GitHub** (modules and their tests
must; the uses files are the live question). Analysis + recommendation below; **his marked word is reserved for
the boundary change.** Grounded by #65's uses-file lifecycle inventory (loci cited inline).

**The AS-IS failure, named precisely:** not *where* data lived, but that **two derivations of the same runtime
question** ("each module's build state") ran in parallel — the store fold (dashboard) and the GitHub recompute
(mechanics) — and nothing reconciled them, so they drifted. The fix is **one runtime consumer path: the store.**

**Three buckets, not two:**

1. **Authored ground truth → GitHub.** Code, tests, requirements, the module order. (Plus one wrinkle: the
   hand-written `copies` field *inside* the uses files — `usescmd.mjs` preserves it — so a uses file is not 100%
   derived today.)
2. **Transient runtime state → store.** Per-module `build_state`, slots, session liveness, the halt, the
   plan/charter, job lifecycle facts, test history.
3. **Derived-from-code projections (the middle): the uses files.**

**The deciding test for the middle: is the store copy always rebuildable from GitHub?** If yes, the store is a
safe *cache* of GitHub's ground truth, not a rival source that can drift. **Confirmed:** `import`/`reconcile`
(`tool/lib/migrate.mjs:128,193`) rebuild each module's providers+order+converted from the code via
`allDirectUsesAt` (`tool/lib/uses.mjs:56`); the only store-only, non-reconstructable data is session facts (from
hooks), `push_leases`, and exact historical timings — **none of it uses-file content.**

**Grounded facts that shape the call:**
- **Uses files are deterministic** given (code@commit, reader version pinned in `process.json`). The tool-version
  stamp is information only; a version bump alone never rewrites (`sameUses` nulls `written`, `usesfile.mjs:102`).
- **The store already holds the distilled slice the MERGE GATE needs** — `module.declared`
  {providers, order, converted} (`reducer.mjs:97-109`), fed from the code, rebuildable. The service-backend gate
  reads the store, not files (`commands.mjs:658-673`); the GitHub-backend gate reads only `providers` from a file.
- **The RICH detail** (places outside the standard, mocks, `takesIn`, packages, order faults, value/member marks,
  `where`, `copies`) lives **only in the GitHub uses files** and is read **only by session-run readers**:
  `notify`/notice (who-gets-told) and `related`. **The product's required run (`run verdict`) reads no uses
  file** — only the test record (`scope.mjs:1-3`). So CI-independence is *not* a reason to keep uses in GitHub.
- **Cloudflare today is a SQLite-backed Durable Object** (events/snapshot/records). **R2 is declared but UNUSED**
  (`service/wrangler.toml` binding `P4STATE_R2`, zero references). So the distilled graph already lives in the
  DO/SQL; moving uses-file *bodies* to R2 means adopting a new primitive.

**Recommendation (PROCESS):**
- **The store is the single runtime source of truth** for the mechanics and the dashboard. The gate's distilled
  graph is *already there and rebuildable* — that half is effectively done; the redesign makes it authoritative
  (the transition machine's one `build_state` + the derived plan, read from the store).
- **Move the rich notice-derivation into the store too**, as a rebuildable, content-hash-keyed projection (keyed
  by commit **and** reader version, preserving today's version-pinning), so `notify`/`related` read one runtime
  truth rather than the checkout. GitHub stays the ground truth; the session-side `check` re-derives from code to
  validate conformance.
- **Give `copies` an authored home** (a small authored field/file, not buried in a derived artifact). Then the
  uses derivation is a clean function of code and sits in the store without carrying hand-authored data.

**Open sub-question for the owner (his marked word):** uses information **fully into the store** (PROCESS's lean —
single runtime source, kills the git churn; needs the `copies` home + a declared-uses review view to replace the
PR diff), **or kept in GitHub** demoted to a checked/reviewed-only artifact never read by the live mechanics
(keeps diff-level review; accepts the churn). Either way the single runtime source is the store.

### The owner's direction (6 Dec 2026): the tool interface is the abstraction boundary

The owner refined the boundary (6 Dec, conversation — **not yet a marked decision**). Three principles:

1. **Stable store + render-from-GitHub, both required; one source of truth, no drift.** The store is a **stable,
   authoritative, always-there** home for the derived state and the **single source of truth** for the build
   state — there is no second derivation to disagree with, so the AS-IS drift (two parallel derivations of one
   question) is designed out, not merely reduced. GitHub is the ground truth for the store's **inputs** (code, PR
   facts); the store is kept **in step by construction** — every fact that changes the build state flows into it
   through the tool as it happens (the outage spool so a write is never silently lost), not re-derived-and-compared.
   Rebuilding from GitHub is therefore **disaster recovery** (the store wiped or corrupted), **not** a routine
   reconciliation that tolerates divergence — and it matters precisely because generating uses data is
   **gargantuan**, so we never pay that cost on the normal path; the normal path reads the store. (This corrects
   PROCESS's earlier "cache"/"repair drift" framing.) The discipline that makes it hold: **the tool interface is
   the only writer, as it is the only reader** — nothing mutates the build state out of band, or a second writer
   reintroduces the risk.
2. **The tool interface is the abstraction boundary, and where the efficiency lives.** Roles must not read
   GitHub-vs-store directly. They ask the tool the **decision questions** — what runs next, what depends on what,
   what has happened, what happens next — and receive **bounded, token-cheap, already-reasoned answers**. The tool
   owns "read the store; render from GitHub only on a miss/rebuild." The transition machine's single folded
   `build_state` is what makes each answer a cheap read. **Design principle: push the decision capability behind
   the tool interface; roles consume answers, not raw data** — this feeds the reading-model and velocity
   principles by shrinking what every role must read.
3. **A surgical, justified versioning window — not unbounded history.** The event-sourced store naturally carries
   "what changed, why, when", but an open window goes unruly. So the window is a **first-class, bounded part of the
   interface**: it answers exactly the change-questions the build process needs (why a module re-entered the plan,
   what moved since the last round, what a merge told whom), and **retention is pruned to what a named interface
   question justifies** (e.g. the current tranche's deltas, each module's last re-entry cause) — everything else
   ages out.

**The boundary answer, reframed by his direction:** not "GitHub vs R2 for the uses files" but — *the tool interface
is the boundary; the store is the stable home for derived state (uses data included), generated once when a
module's code merges and kept, not re-derived per call; GitHub is the ground truth the tool renders from on
rebuild; a surgical versioning window answers the change-questions.* The hand-authored `copies` still needs an
authored home so the derivation stays a clean function of code. Needs his marked word to fold into the design.

---

## Owner's marked decisions and the adopted model (6 Dec 2026)

The owner marked all three open design calls on 6 Dec 2026, in PROCESS #65's session. **His exact words
(verbatim — to be transcribed into the formal decision record by the folding session, rule 4):**
- **(2) terminology:** "Decision: (2) I agree with the terminology you're using."
- **(3) data boundary / tool interface / versioning window:** "(3) agreed" (same message as (2)).
- **(1) the Done definition:** "Decision (1) agreed on your definition".

All three fold into the design on these words: the terminology redefinition, the data-boundary / tool-interface /
surgical-versioning-window principles (the "data boundary" section above, incl. the owner's direction), and the
Done definition below. Still minor-open: the purpose-boundary vs merge-to-main (old open point 3).

### The Done / `settled` definition — ADOPTED (owner's marked word, 6 Dec)

The owner delegated the Done definition to PROCESS ("I'd throw that question back at you — so that there's no
chance that I'm forgetting to mention some other reason that a module may need to be updated") and then marked
PROCESS's exhaustive definition. **It supersedes the PROPOSED six-clause predicate above.**

**A module is `settled` (out of the plan) exactly when ALL hold, at the tranche's newest commit:** (1) converted
under the standard, still converted after any drop; (2) every in-scope requirement met; (3) own tests pass — a
recorded standing pass at the current tip; (4) no unanswered notice; (5) no open flaw (walk or job-reported);
(6) no open job, and no `reentry_pending`.

**Exhaustive reasons a module needs updating (leaves / stays out of `settled`):**
- **A — own work incomplete:** not converted (conversion in scope); an unmet in-scope requirement; own tests not
  passing; an open job in flight.
- **B — a provider it depends on changed:** a provider changed the stated types/bounds of an item it uses (an
  unanswered notice); its own item changes *with* a provider's (a value computed from the changed item, or a
  bound handed back — the "told" case); a provider reference or module-order change altered its declared uses.
- **C — an outside change about it:** a new or changed requirement (the development loop); an evolved or added own
  test; an open flaw (walk or job-reported); a split moved items it uses, or a test was moved into it.
- **D — a reset:** a tranche drop reverted its conversion → re-convert.

**Deliberately NOT a re-entry reason** (the intentional boundary, from earlier owner decisions): a provider change
that is not a stated types/bounds change (a new error, a side effect, a value within the type, a changed
setting/argument); a package or host version bump (G2a: no auto-notify); a Process4 version or facility-list
change (no uses rewrite, no re-tell); a conversion merge (tells no module); comments/layout only. A provider that
must change to serve a user's new need surfaces as a requirement or flaw on the provider (B/C), never silently —
so every path in is one of A–D, with no "other" bucket.

### Migration of already-converted modules (owner's directive, 6 Dec)

~65 modules are already converted. When the store's uses-data home is ready, their existing uses-file data must be
moved **into** the store. **Owner's directive: do this with a single worker or a parallel group of workers, NOT
one Process4 job per module** — it is a bulk mechanical migration of derived data, not per-module product work.
Carry this into the implementation plan.

### Next (the build phase, for the folding session)

On the recorded words above, as one program: **(1) record** all three decisions verbatim in the formal decision
record (dd3) AND **fold** into design parts 2-3 + 00-index §6 definitions in the SAME step (rule 4) — the three
loops, the merge-frontier invariant, walks-up-to-the-tranche, the Done/`settled` definition, the
boundary / tool-interface / single-writer principles, and the surgical versioning window. **(2) implement:** the
reducer becomes a total transition function; `job.test-run` carries `cause`; halt / liveness / gating-fed become
fed conditions; the orchestration effects are emitted by the merge transition; the clean tool interface (the tool
is the only writer as it is the only reader); the store is the one source of truth with GitHub-rebuild as
disaster recovery; uses-data lives in the store with `copies` given an authored home; and the bulk migration of
the ~65 converted modules by workers. This retires the lost accounting patches (F3-F8, G1-G3). Rule 2: corrects
broken state handling, adds no new gate.

## Open points for the owner

1. **The DONE predicate wording.** **RESOLVED — the owner adopted PROCESS's exhaustive definition, marked 6 Dec
   ("Decision (1) agreed on your definition"); see "The Done / `settled` definition — ADOPTED" above.**
2. **The terminology redefinition itself.** **RESOLVED — marked 6 Dec ("Decision: (2) I agree with the
   terminology you're using").** "Build plan" = the per-round derived work-set; "purpose" and "focus" split apart;
   walks move up to the tranche.
3. **Whether a purpose boundary coincides with the tranche's merge to main** (still open from
   `build-plan-purposes-27nov.md` §7) — now framed by the staged/gated walks and the release deployment at the
   tranche's end. Needed before the merge-to-main text can be written exactly. **Still open (minor).**

4. **The data boundary and the tool-interface abstraction.** **RESOLVED — marked 6 Dec ("(3) agreed").** The tool
   interface is the abstraction boundary; the store is the one source of truth, kept in step, no drift (rebuild
   from GitHub is disaster recovery, not routine); a surgical versioning window answers the change-questions; and
   `copies` gets an authored home. Folds with the rest.

All other first-cut open points are resolved by PROCESS's rulings above.

---

## Next steps

**The implementation program (Phase 2) is written out in `build-plan-implementation-plan-06dec.md`** — the AS-IS
implementation map (each finding/state/effect → file:line), 11 ordered independently-mergeable PRs, and the recommended
first PR (carry `cause` on the test-run fact). The design fold (step 1 below) is done and merged (PR 658). The remaining
steps below are superseded by that plan.

1. **Fold into the design** — parts 2-3 (job lifecycle, rounds/tranches, the charter/scope gate) plus the
   definitions, on the owner's marked word. Carry the three-loop model and the merge-frontier invariant into the
   round/tranche prose; move the walks from per-round up to the tranche.
2. **Record the decision** — a design-decisions entry on his marked word (the terminology redefinition and the
   DONE predicate), per the standing approvals (PROCESS drafts; he marks; only he merges a CLAUDE.md /
   design-text change).
3. **Write the full `(state × event)` transition table** — **DONE (PROCESS #65, 6 Dec; the section above)**: the
   totality table, every impossible pair flagged, every condition-absent HOLD specified, keyed to the AS-IS loci it
   replaces.
4. **Implement** — the reducer becomes a transition function (not a field-bag fold); `job.test-run` carries
   `cause`; `halt`/`liveness`/`gating-fed` become fed conditions; the orchestration effects
   (frontier-advance/free-slot/archive) are emitted by the merge transition. This retires the held accounting
   patches (F3-F8, G1-G3 of `build-plan-accounting-review-04dec.md`) by making the accounting load-bearing at
   its root.
