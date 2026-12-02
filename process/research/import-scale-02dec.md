# `p4 state import`/`reconcile` scale fault (2 Dec 2026)

**Status: read-reduction fix built by PROCESS #45 on work/import-read-reduction (PR 566, open, waiting on CI). The write-time
403 found at the live import is fixed by PROCESS #46, stacked on the same branch (see "The write-time 403" below). A second,
smaller cold-cache cost is understood and measured-not-guessed; a follow-up lever is identified if needed. Corrects broken
behaviour (impractically slow at scale; could not write at all on a writer key); adds no gate. PROCESS authority (tool).**

## The fault
On a product with a large tranche-branch PR history (civicsmith: well over a hundred job PRs across its tranches),
`p4 state import` (ROOT's one-time store bootstrap) and `reconcile` are impractically slow — the first civicsmith import ran
~26 min without finishing and starved ROOT's other REST work; ROOT stopped it twice (idempotent, nothing lost). GitHub
rate-limiting is NOT the cause (no 403/429); the cause is the sheer number of **paced** GitHub reads at ROOT's ~22 REST
points/min share.

## Two bottlenecks (both ~N reads, serial, paced)
1. **`jobFactEvents` (migrate.mjs)** — read one `gh.comments` per **every** job PR (merged, closed and open) to build the
   job events. N(all job PRs). **This is the dominant one** (it reads closed+merged+open).
2. **converted-state (`readView` → `moduleList`/`view.converted` → `hasConverted` → `mergedKinds`, round.mjs)** — reads each
   **merged** PR's job-block kind to decide module converted-state. N(merged). Cached per-PR in `tmpdir()/p4-merged-kinds.json`
   — but **cold on a fresh ROOT container** (the owner-started ROOT #18 for the cut-over), and the stopped imports died in
   bottleneck 1 before reaching this step, so the cache stayed cold. On the GitHub backend only `next-job` (stop-gated) and
   the import's `moduleList` trigger it, so nothing warmed it.

## The fix applied (bottleneck 1)
`jobFactEvents` now reads comments **only for OPEN job PRs** (their live job block / test record / blocked record — the
round's handful of open jobs). A **terminal (merged/closed)** PR emits `job.opened` (default kind `ordinary`, session null —
the same default the open path uses with no block) and `job.merged`/`job.closed` **straight from the PR object**, no
comments-read. Both `importState` and `reconcileState` share `jobFactEvents`, so both benefit. Idempotency keys and body
shapes unchanged for every emitted event; store-write path untouched (single-event `serviceAppend`, no bulk endpoint).
Dropped for terminal PRs: `job.tests`/`job.blocked` and the real opened-kind — historical per-PR detail not shown on the
dashboard. **Converted-state and merged/closed counts are preserved**: converted rides on the `module.declared` event
(`view.converted`, independent of terminal `job.opened` kind; the service reducer's path-A `module.declared` is authoritative
and `job.merged` only ever sets converted true); every terminal PR still emits opened+merged/closed so counts are identical.
test:fast 448/448; new unit test asserts comments are read only for open PRs. (Worker-built, PROCESS-reviewed + re-tested.)

## Remaining cost (bottleneck 2) and the lever
converted-state (N(merged) reads) is **not** removed — it is inherent (the merged conversion kind can't be taken from the
uses file: PR 540 forbids it) and caches after the first run. So the first import on a cold cache still pays ~N(merged) reads
(≈ half the former total). **Measure, don't guess** (development-velocity): ROOT runs the fixed import once (no contention now
— its restart writes are done, development stopped) and reports the elapsed time. If that one-time cost is still too slow, the
clean lever is to let the **one-time bootstrap use a larger read share while development is stopped** (no other role competes
for the budget then) — a separate, careful change, not done speculatively. Not batching via GraphQL: the harness allows REST
`gh api` only.

## The write-time 403 (the blocker found at the live import) and its fix (PROCESS #46)
Once the read-reduction let the import reach its write phase, it failed on the very first event: the store answered **403
"only an import key may give an event its time; the object stamps it"** (`service/src/worker.js`: `if (input.at && role !==
'import')`). `importState` stamps each event with its own historical `at` (so the fold order is time order), but the
proxy-injected bearer on this environment is an ordinary **writer** key, not an import key, so the store refuses any
caller-set time — **0 events were written**. (The import-key path is for an env that holds P4_STATE_IMPORT_KEY; this one does
not.)

**Fix (owner approved the approach):** `importState`'s send loop falls back gracefully. On that specific 403 it resends the
event **without `at`** (the service stamps now) and continues without `at` for the rest; a different error, or a 403 after the
fallback, still stops the import as before. The events are still **sent in time order** (the batch is sorted before the loop),
so the service's own sequence — and so the fold — is preserved. `reconcile` and the live write path already omit `at` for the
same reason, so only `import` needed it. An env with a real import key is unchanged (it keeps the stamped path).

**Impact:** pre-existing jobs' recorded *timings* become approximate (the `ledger` view only); the fail-safe views already
tolerate an uncertain time (reads as unknown, never a wrong forced merge — build text 5 §8). Current-state views, counts and
converted-state are **unaffected** (converted rides on `module.declared`; counts come from event presence, not from `at`).
test:fast 449/449 (new unit test: a writer-key service refuses the time, the import succeeds, every event lands with no `at`,
fold order kept). Worker-built on work/import-read-reduction (stacked on d5348c0), PROCESS-reviewed + re-tested.

## Deployment (no second version move)
civicsmith stays pinned to a54a19e. While CI is backed up (no PR 566 merge to main yet), ROOT runs the FIXED import from a
fresh clone of the **work/import-read-reduction branch tip** X (`node $HOME/process4/X/tool/p4.mjs state import`,
P4_STATE_URL/P4_PRODUCT in env) — the tool is a plain clone, no Actions needed. Once PR 566 merges, a real move to that main
commit can follow later so reconcile is fast too. Stop stays in force throughout; ARCH holds PR 1855 until ROOT confirms the
store is current.
