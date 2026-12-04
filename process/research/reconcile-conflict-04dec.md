# The reconcile 409-conflict and the archive-owed link (4 Dec 2026, PROCESS #62)

ARCH #56 (via coordinator #33, the sanctioned process-fault relay) reported `p4 reconcile` on civicsmith
failing **exit 1 with 105 conflicts** — 409s on `import:job.opened:<pr>` / `import:job.merged:<pr>` keys for
~105 PRs in the 1870–1897 range (the busy round), including the PRs that showed as stale blocks on the
owner's panel. ARCH asked PROCESS for a reconcile/import force-correct or a store cleanup. The owner asked
PROCESS to determine whether this (and "merged jobs whose sessions were never archived") are process flaws.

## Root cause — CONFIRMED in code (a real tool flaw)

The job-fact key is shared across the live sends, `state import` and `reconcile` so "the same fact collapses
to one event whoever sends it" (`tool/lib/jobevents.mjs` §12-15, `jobKey`). The worker keys on the key and
**hashes `(kind, body, actor)`** (`service/src/worker.js` ~L101); a second write of the same key with a
different hash is a **409** (worker.js ~L105). But the two senders write **different bodies** for the same key:

- **Live** (`tool/lib/commands.mjs`): job.opened body `{pr, module, kind, session:null, started_by: actingSession()}`
  (L430); job.merged body `{pr, by: actingSession()}` (L686).
- **import/reconcile** (`tool/lib/migrate.mjs`): job.opened body `{pr, module, kind, session: jb?.session||null}`
  (L99/L103) — **no `started_by`**; job.merged body `{pr}` (L104) — **no `by`**.

So for any PR whose facts were first written by the live path (carrying `started_by`/`by`), the import/reconcile
re-send has a different body → 409. That is the 105 conflicts. The "collapse whoever sends it" invariant is
broken for `opened` and `merged` because the keyed fact carries **sender-specific** fields the GitHub-reading
path cannot reproduce.

## Impact — display/reconcile-only, harmless (ARCH's "panel stays stale" is a misattribution)

- The folded **state is correct**: the first-written event binds the key and folds fine; later `job.merged`/
  `job.closed` events set the lifecycle state regardless of the opened-body difference. Live reads (21:15Z, 21:39Z)
  confirm current facts (381 merged, 6 open, only capture 1964 blocked). Development reads GitHub + uses files +
  shared-state records, never this cache (ARCH concurs).
- The panel was stale because it is a static **render** not re-published (coordinator re-render fixes it);
  reconcile is not what refreshes it. So there is nothing to "force-correct" — the data is already right.
- What the 409s actually cost: reconcile exits 1 and cannot re-write facts it does not need to re-write; and the
  whichever-wrote-first rule means `started_by`/`by` attribution can be whichever sender won the key.

## The link to "merged jobs, unarchived sessions"

Confirmed real (doctypes 1955, legistar-reader 1966, lines 1951, roster-reader 1898 merged with live sessions
still shown; + 17 in `merged_not_archived`). Mostly **paused housekeeping**: archiving is an owed act
(`views.mjs` owed) depending on (a) the session feed being current and (b) a live role sweeping its owed list —
both paused under the (now-lifted) halt; the count is small and recent, consistent with a paused sweep, not a
chronic leak. **But** the same `started_by` that breaks reconcile also routes *who owes the archive* (owed:
`starter === session || (isArch && !starter)`). When the body conflict drops `started_by`, or the starter
session has refreshed, no live role clearly owns the archive except null-starter ones (→ ARCH). So the two
issues share one root: sender-specific data (`started_by`) riding inside a fact meant to be identical from
every sender.

## Not a flaw, for the record
- capture 1964 "blocked by acquisition" is NOT stale: the v7 reducer ends a block when its blocker merges
  *after* the block (`service/src/reducer.mjs` L34-43, endBlocksOnMerge); acquisition 1915 merged (Dec 3 22:02)
  *before* capture was blocked (Dec 4 10:28), so the auto-clear correctly does not fire. It will clear when
  acquisition 1989 (now open, the re-work) merges. (The pre-v7 "block stayed after blocker merged" bug — the
  "12 conversions frozen" incident — was already fixed; reducer.mjs L11-13.)

## Options put to the owner (rule 1; Q1 and Q2 share a root, so grouped)
- **A** no change — display-only; civicsmith's drift is historical and a clean re-import on its next version
  move clears it.
- **B (recommended)** make the keyed `opened`/`merged` facts canonical (GitHub-derivable fields only) and carry
  the live-only extras (`started_by`, merged-`by`) as their own keyed events; live and reconcile then always
  agree and collapse, reconcile stops failing, and the archive routing is hardened. Touches commands.mjs,
  migrate.mjs, jobevents.mjs, the reducer (new event cases + REDUCER_VERSION bump → refold), tests, and a
  state-store redeploy. Adds no gate/test/stop; corrects a broken invariant (rule 2 OK).
- **C** ARCH's force-overwrite in reconcile — not recommended; rewrites history to fix a non-problem, riskier.

## The owner's decision
**"Decision: B"** — typed in PROCESS #62's session, 4 December 2026.

So: make the shared keyed job facts canonical and carry the live-only / divergent metadata as their own
events. Chosen schema (implemented via a worker; reviewed, merged and the state store redeployed by PROCESS):
- Shared keyed facts, body-identical from the live and the import/reconcile senders: `job.opened` → `{pr, module}`;
  `job.merged` → `{pr}`; `job.closed` → `{pr}` (unchanged); `job.tests`/`job.blocked`/`job.session`/`module.declared`/
  `record.put` already matched and are untouched.
- New separate events for the metadata that only the live sender knows or that diverged: `job.kind {pr, kind}`,
  `job.starter {pr, started_by}`, `job.mergedby {pr, by}`. The live path sends all three; import sends `job.kind` for
  open PRs only (from the block); import cannot know `started_by`/`by`, so imported jobs route their archive to ARCH
  (the `!starter` fallback) — which also hardens the "merged jobs, unarchived sessions" housekeeping.
- Reducer: new event cases + defensive reads kept on `job.opened`/`job.merged` so existing (old-shape) events still fold;
  `REDUCER_VERSION` bumped (clean deterministic refold on deploy).
It is a tool + state-service change, so it reaches each product only at its next version move; civicsmith's existing
105-conflict drift clears with the fresh import that move brings.

**Severity refinement (ARCH #56, via coordinator #33, ~22:01Z):** not purely display-only. On the service backend
`merge` reads the store's merge-queue verdict (commands.mjs ~653-668), so a drifted store could in principle cause a
*spurious merge wait* (a stall), never a wrong merge (a false wait only stalls; GitHub's required run is separate).
PROCESS's read tempers it: the body-drift is in metadata (started_by/by/kind/session), not in the open/merged *state*,
which live reads showed correct (381 merged, only capture 1964 blocked) — so a real false-wait would require a MISSING
job.merged event (which reconcile adds under a fresh `{pr}` key, no conflict), a distinct finding. ARCH will send any
concrete false-wait instance. Either way fix B removes the drift at the source.

**Built (PROCESS #62, via a worker):** `service/src/reducer.mjs` (REDUCER_VERSION 7→8; new kinds job.kind/job.starter/
job.mergedby; order-independent merged_by; defensive reads kept for old events), `tool/lib/commands.mjs` (open/merge send
the canonical fact + the separate metadata events), `tool/lib/migrate.mjs` (canonical bodies + job.kind for open PRs).
Tests: tool 551/0, service 56/0, incl. a service collapse regression guard (live-shape then import-shape under the shared
key → duplicate, not 409), backward-compat and owed-to-ARCH tests. Deployed by PROCESS as the final step (the store's
reducer must recognise the new kinds before any product on the new tool sends them).
