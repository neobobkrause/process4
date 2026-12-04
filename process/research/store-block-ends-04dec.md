# The store kept a job blocked after its blocker merged (4 Dec 2026)

Reported by civicsmith ARCH #53, relayed unchanged by coordinator #30 (08:51Z): `p4 merge` refused 12 restarted conversions
"blocked by <module> (the store decides the wait on this backend; fail-safe)" although each blocker's `job.merged` was in the
store (docprofile 1946 / doctypes 1955; membership 1947; acquisition 1950).

**Cause (read from the code).** The design and the GitHub path end a block by itself: "A job's blocked record holds until a job
of the blocking module merges after it was written" (build text 5 §5; `blockOf`, tool/lib/round.mjs:187 — every named module
merged after the record). The store's reducer (service/src/reducer.mjs) cleared `j.blocked` only on `job.unblocked`, which is
sent only when ARCH ends a block by decision (`push --unblocked`). So on the store backend a block never ended on its blocker's
merge; the merge-queue view (the merge gate) listed the job "blocked by", and every view built on `j.blocked` (slots, plan
progress, statuses) agreed. A divergence between the two backends, so a tool fault — corrected under PROCESS's authority
(rule 2: it removes a wrong refusal, adds nothing).

**Fix.** On `job.merged`, `endBlocks` strikes the merged module from each open job's block recorded before the merge, and a
block with nothing left ends — the GitHub rule exactly, including a block on several modules. `REDUCER_VERSION` 6 → 7, so the
object refolds its whole log on its next start and the 12 blocks whose blockers already merged end at once. Test: views.test
"a block ends when each module it names merges after it was recorded" (single, several, and a merge before the block, which
does not end it); service suite 48/48. Server-side only: civicsmith needs no version move.

**Not fixed here (noted).** `reconcile` cannot correct a changed fact (append-only `import:job.*` keys answer 409) and timed out
on the full-history burst; neither caused this freeze. To weigh separately if it bites again.
