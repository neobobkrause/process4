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
pr **flags** (does not wipe, unlike today `reducer.mjs:135`). The full `(state × event)` transition table is a
next step (section 7).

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

## Open points for the owner

1. **The DONE predicate wording (section 6).** The six-clause predicate is PROCESS's proposal; the exact wording
   of "settled / correct w.r.t. current requirements, provider interfaces and tests" is genuinely his, because it
   defines when a module leaves the plan — and, with the terminology split, what "the build plan" now denotes.
   Options include adjusting any clause or "no change to today's derivation".
2. **The terminology redefinition itself.** "Build plan" moves from an ordered list of purposes (his 27 Nov
   model) to the per-round derived work-set; "purpose" and "focus" split apart. This changes design text he has
   been shaping, so the redefinition needs his marked word before it is folded.
3. **Whether a purpose boundary coincides with the tranche's merge to main** (still open from
   `build-plan-purposes-27nov.md` §7) — now framed by the staged/gated walks and the release deployment at the
   tranche's end. Needed before the merge-to-main text can be written exactly.

All other first-cut open points are resolved by PROCESS's rulings above.

---

## Next steps

1. **Fold into the design** — parts 2-3 (job lifecycle, rounds/tranches, the charter/scope gate) plus the
   definitions, on the owner's marked word. Carry the three-loop model and the merge-frontier invariant into the
   round/tranche prose; move the walks from per-round up to the tranche.
2. **Record the decision** — a design-decisions entry on his marked word (the terminology redefinition and the
   DONE predicate), per the standing approvals (PROCESS drafts; he marks; only he merges a CLAUDE.md /
   design-text change).
3. **Write the full `(state × event)` transition table** — the totality table the first cut only sketches, with
   every impossible pair flagged and every condition-absent HOLD specified.
4. **Implement** — the reducer becomes a transition function (not a field-bag fold); `job.test-run` carries
   `cause`; `halt`/`liveness`/`gating-fed` become fed conditions; the orchestration effects
   (frontier-advance/free-slot/archive) are emitted by the merge transition. This retires the held accounting
   patches (F3-F8, G1-G3 of `build-plan-accounting-review-04dec.md`) by making the accounting load-bearing at
   its root.
