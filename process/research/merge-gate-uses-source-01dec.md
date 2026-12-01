# The service merge gate reads empty module uses (1 Dec 2026, PROCESS #37)

A finding caught while studying the live `module.declared` emitter (handover "Next units" item 1). **Latent** — no
product is on the service backend yet (civicsmith is halted on the GitHub backend; process3-probes has no ROOT), so nothing
live is wrong today. But it must be fixed before any product's merge gate runs on the store.

## The finding

On the **service backend**, `merge <pr>` and `next-job` decide the wait from the store's `merge-queue`/`next` views
(`commands.mjs` `merge`, `nextJobViaService`). Those views find a job's providers with `usesOf(s, module)` over
`s.modules[module].uses` (`service/src/views.mjs`). That `uses` is populated **only** by `module.declared`, which today is
sent **only** by `state import` and `reconcile` (`tool/lib/migrate.mjs`).

`migrate.mjs` builds it as `view.modules.map((mm) => ({ ..., uses: mm.uses || [] }))` — `mm` is a `loadModules` entry
(`config.mjs`), i.e. the module's `process/modules/<name>.json`. **That entry has no `uses` field in production.** Build
text 2 §3 (`02-the-forms.md`, line ~58): *"An entry that holds `uses` is read without fault; nothing reads that field."*
The authoritative uses live in `process/modules/<name>.uses.json` (its `providers` array), which `migrate.mjs` never reads.

Checked empirically: `loadModules` on a four-field entry (name/files/tests/public) gives `entry.uses === undefined`, so
`import`/`reconcile` send `module.declared` with `uses: []` for every module.

**Consequence:** `usesOf(s, module)` is empty for every module, so `mergeQueue` finds no holders and returns `merges`
(uses_known is true because the module *is* declared). The service merge gate would **merge a job before its open
providers** — a wrong early merge, violating design part 2 §8 ("merges once no job is open among the modules it uses").
The GitHub backend path (`jobWaits` → `earlierUsesAt`, which reads the real `.uses.json`) is correct; only the service
path is wrong. The tests did not catch it: the merge-gate test fakes the queue, and the helper fixtures put `uses` in the
entry (`helpers.mjs`), which production entries do not have — a test/production mismatch that masked the gap.

The handover's note that the live emitter is "an OPTIMISATION, not a safety gap (the merge gate already HOLDS when a module
isn't declared)" rests on `import`/`reconcile` giving real uses; they do not. So the gap is in `import`/`reconcile`, not
(only) in the missing live emitter.

## A second, smaller observation (fail-safe, not a wrong-merge)

`usesOf` closes over uses **transitively**, but design part 2 §8 says the merge wait is to **direct** providers only
("not theirs in turn"; the notice carries the transitive ripple after a merge). With real direct uses populated, the
transitive closure makes the gate **over-hold** (safe, never a wrong early merge; earlier modules merge first, so no
deadlock on the DAG). It is a divergence from the design, in the safe direction.

## Options

- **0. No change.** Rejected: the service merge gate is wrong in the unsafe direction (under-holds → wrong merges) once a
  product moves onto the store. This is a plain correctness gap found by reading, not an attack (rule 6 does not apply).
- **A (recommended). Fix the uses source, fail-safe, and make the wait direct.** (i) `import`/`reconcile` set each
  module's store `uses` to its **direct providers** read from `<name>.uses.json` (`.providers`), and to **unknown** (a
  distinct value, not `[]`) where a module has no uses file yet. (ii) The reducer preserves unknown (`uses: null`) instead
  of coercing to `[]`; `REDUCER_VERSION` bumps (the service refolds on load — the migration path is already tested).
  (iii) `mergeQueue`/`next` treat `uses === null` as `unknown` → the gate HOLDS (fail-safe), and hold on the module's
  **direct** uses (design part 2 §8), not the transitive closure. A module with a uses file is gated on its real
  providers; one without holds. This corrects what is broken and adds no gate (rule 2).
- **B. Live `module.declared` emitter only.** Emitting fresh uses on push/merge would help freshness but does not fix the
  source-field bug, and leaves import/reconcile wrong. Keep it as a later freshness optimisation on top of A.

Built under the owner's standing "Start building" (30 Nov) as a correctness fix to the records store; no governing-doc or
rule change. Not surfaced to the owner as a decision; noted to him in plain words once fixed (a gap found and fixed before
any product used it).
