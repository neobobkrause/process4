# The service `next()` vs. the GitHub selector: the dead branches (R10.1) and the two scope systems (R10.2) are one root (3 Dec 2026, PROCESS #49)

**Status: mapped (evidence below, by file:line); options for the owner. Opened by the owner's two decisions (3 Dec, standing
page): "remove the [dead] branches" if they are not used in tracking (R10.1), and "consolidate" the two scope representations
(R10.2). The mapping shows both are symptoms of one root and surfaces a latent functional gap, so PROCESS brings the clean
design options to the owner before changing anything (rule 1).**

## The root
The service backend has its own work-selection view, `next()` in `service/src/views.mjs`, that reimplements selection from an
**incomplete source set** (the charter/purpose + each module's converted-ness + an event-folded `s.waiting` list). The GitHub
path has the proven selector `chooseNext`/`workOf` in `tool/lib/round.mjs`, which reads the **authoritative records** — the
`waiting-work` record, the round record's `scope`, and each module's **unmet requirements**. The two have drifted; the service
one is a partial copy that reads different, and fewer, sources. R10.1 and R10.2 are two faces of this.

## The evidence (map, 3 Dec)
- **Waiting work has one authoritative home: the `waiting-work` record.** Written by `commands.mjs` openJob (~:419) and
  `notify.mjs` (:331,:346); read by `readView` (round.mjs:171) → `workOf` (round.mjs:132-144) → `chooseNext`
  (round.mjs:289-306). It IS carried into the store by import (`record.put`, migrate.mjs:137-139) — but **no service view reads
  it**: the reducer stores only `{seq, at}` metadata (reducer.mjs:147), and the worker passes only `round`/`stop`/
  `standing-notes` records to the views (worker.js:131-132). On the service backend the `waiting-work` record is dead weight.
- **The event-folded `s.waiting`/`s.offered`/`s.refusals` have no producer.** None of `work.waiting`, `work.offered`,
  `work.taken`, `notice.arrived`, `notify.done`, `merge.refused` is emitted by any production code (only the admin-tool-27nov
  prototype and test fixtures emit them). So the lists are permanently empty. `s.refusals` has no reader at all (write-only).
  `s.waiting`/`s.offered` are read only by `next()` (views.mjs:102-103,123).
- **CRUX — the service path drives conversion rounds only.** In `next()` a converted module yields work only through `s.waiting`
  (views.mjs:123-124); unconverted → `conversion` (views.mjs:122). With `s.waiting` always empty, every converted module yields
  nothing → `next:null` (views.mjs:128), and `nextJobViaService` then hands out nothing (commands.mjs:810, no GitHub fallback by
  design, commands.mjs:789). The service `next()` also has **no notion of unmet requirements** — the GitHub `workOf` does
  (`notYetMet`, round.mjs:134). So a refactor/default round (converted modules; work = flaws + unmet requirements) cannot be
  driven on the service backend. **This would stall civicsmith's second (refactor) round after its bring-up** — correcting the
  "refactor supported" claim in #48's handover.
- **Two scope representations.** The round record's `scope` ({tranche, holds}, round.mjs:52-61) is authoritative on the GitHub
  path (scopeOf→workOf→chooseNext). The service charter/plan is authoritative for the service `next()` selection. `nextJobViaService`
  writes `{...view.round, modules}` (commands.mjs:809), **preserving a stale `scope` it never derives from the purpose**. Leak:
  even on the service path the job BLOCK's work lines are built by `workOf` reading the round-record scope (commands.mjs:814;
  openJob:396), while the module was SELECTED by the charter — two sources for one decision. The merge gate on BOTH backends
  ignores scope entirely (provider-dependency only: commands.mjs:602-624; views.mjs:39-61) — so scope matters only at next-job.
- **Test surface if removed:** `service/test/views.test.mjs:105` folds `work.waiting` and asserts `next()`'s held/mine/told/
  ordinary branches; :53,:132 fold `notice.arrived`. `work.offered`/`work.taken`/`notify.done`/`merge.refused` are fed by no
  production test. `nextjob-service.test.mjs` mocks the `/next` response, so it never exercises the real `s.waiting` dependency.

## The clean options (for the owner — the two decisions considered together, rule 1)
The owner's test is right: no half-state — the branches are the real mechanism, or they are gone. Framed by the real function
(driving a refactor round), the clean endpoints are:

- **Option R — Remove, accept conversion-only.** Delete `s.waiting`/`s.offered`/`s.refusals`, their six never-emitted kinds, and
  the `next()` branches that read them. The service path then openly drives **conversion rounds only**; a product on the service
  backend would need another route for refactor/default rounds. Smallest change; clean code; but leaves a real functional gap
  (civicsmith's refactor round) and does not resolve R10.2 on its own.
- **Option C — Consolidate selection onto the proven records-reading selector (recommended).** Have the service `next-job` reuse
  the GitHub `chooseNext`/`workOf` — which already reads the one authoritative set (the `waiting-work` record, the round-record
  scope, unmet requirements), all of which the store already carries (readView works over store records, commands.mjs:807) —
  with the charter/purpose applied as the gate on top. Drop the unfed event-parallel (`s.waiting`/`s.offered`/`s.refusals` + the
  six kinds) AND make the round-record scope the single scope representation (the charter gates the purpose; the record holds the
  scope). This removes the dead branches (R10.1), consolidates scope (R10.2), and makes refactor rounds work on the service
  backend — one source of truth (the records), one selector. Larger, real change; keeps the store for what it is uniquely good
  at (the live dashboard, the merge-queue gate, the ledger).
- **Option S — Consolidate onto the store.** Fold the `waiting-work` record into `s.waiting` on `record.put`, teach the service
  `next()` about unmet requirements, and derive the round scope from the purpose. Keeps the store as the single source but
  reimplements in the service view everything `chooseNext` already does — more divergence risk than Option C for the same end.

**Recommendation: Option C.** It leans on the already-proven, already-tested selector reading the one authoritative
representation, rather than growing a second one. It is a real design change (how the service path selects work), so PROCESS puts
it to the owner for direction before building. "No change" leaves the dead branches and the conversion-only limitation in place.
