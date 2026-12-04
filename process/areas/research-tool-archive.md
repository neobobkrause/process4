# Archive: `research-tool.md`

Archived entries of `research-tool.md` (resolved or superseded), moved here by `p4 doc archive`; read on demand.

**The version warning moved restarted jobs backward (4 Dec)** — `version-warning-backward-04dec.md`: ARCH #53 (via coordinator
#30): seven jobs restarted on pre-move branches followed the print onto their branch's older c79fe32 (the no-op tool). The print
compared with the working tree's process.json. FIXED: compare with the tranche branch's, never tell a session to move itself; dd4 folded. **RESOLVED.**

**The pacer redesign — flex to actual load (4 Dec)** — `pacer-redesign-04dec.md`: the owner asked to fix the pacer's
divide-by-peak-concurrency (the coordinator's ~6-min push wait). DONE on his "Decision: … fix the github limit enforcement" (A+B):
A flexes the backstopped per-minute limits to the live fleet; B is a push lease in the state service (6 per 63.2 s per repository,
the 95% margin). PR 615, main 33d6282; p4-state deployed. civicsmith takes it with its next move (queued for the end of round 1). **RESOLVED.**

**The job-commit gap** — `job-commit-gap-03dec.md`: provenance-routes #2 / PR 1913 (civicsmith, via coordinator #23, 3 Dec),
#54's queued matter B. PROVEN from the code: `p4 push` pushes `HEAD` only (commands.mjs:194) and `writeUsesFiles` commits
**only the uses files** from the committed tree (usescmd.mjs:163,179-180), so a job's uncommitted working-tree source/test
edits are silently never pushed — work-loss if the container is reclaimed. `job.md` never tells a job to `git commit` first
(rule 5/2). Role-agnostic (also lane/coordinator/arch). Auto-commit is unsafe (would sweep built files, rule 10). Options to
the owner (rule 1): **(i)** a `job.md` instruction to `git commit` edits before `p4 push` (starting-text, his marked word);
**(ii)** a `p4 push` WARNING when tracked working-tree files have uncommitted changes the push won't carry (a print, not a
gate — PROCESS authority, rule 2); **(iii)** no change. RECOMMEND (i)+(ii). **RESOLVED — "Decision: build the job-commit fix"
(3 Dec).** BUILT (#55): (i) job.md commits-before-push instruction; (ii) a p4 push warning on uncommitted tracked changes
(warnUncommitted, commands.mjs); folded job.md + dd4. civicsmith's jobs pick it up on its version move. Non-blocking.

**The over-broad stop gate** (civicsmith, 2 Dec) — `stop-gate-over-broad-02dec.md`: `merge`'s A5 `stopGate` refused EVERY
merge while the owner's stop stood, not only a job's (measured: coordinator #19's `p4 merge 1878`, the record of the owner's
"stop development", refused on 0339eb19). So while stopped the tool could not record the owner's stop, nor land the version-
move/state-config merges — the dashboard cut-over "all while stopped" could not run. Against design part 4 §10 (stop
"interrupts each job") and part 6 §7 (an update's merges land while stopped). **FIXED** (PROCESS #45): `merge` gates only a
JOB PR; a non-job merge (record, config, version move) is administration, not development, and proceeds while stopped.
`open`/`next-job`/`walk` unchanged. test:fast 447, stopgate split job-gated/non-job-ungated. PROCESS authority (corrects a
broken tool). civicsmith moves to the new tip to pick it up (also carries PR 560/562). **RESOLVED.**

**The import/reconcile scale fault** (civicsmith dashboard cut-over, 2 Dec) — `import-scale-02dec.md`: `p4 state import`
(ROOT's one-time store bootstrap) and `reconcile` crawl at scale (civicsmith's first import ran ~26 min without finishing,
stopped twice, idempotent). Not rate-limiting — ~N serial GitHub reads at ROOT's ~22/min share. Two bottlenecks: (1)
`jobFactEvents` read comments for EVERY job PR — **FIXED** (PROCESS #45): read comments only for OPEN job PRs; terminal PRs'
facts come from the PR object (converted-state via `module.declared` and merged/closed counts preserved; test:fast 448). (2)
converted-state (`readView`→`mergedKinds`) reads N(merged) kinds, cold on a fresh ROOT container — inherent, caches after;
**measured not guessed**, with a lever (let the one-time bootstrap use a larger read share while stopped) held in reserve.
Deployment: ROOT runs the fixed import from a fresh clone of the new tip; civicsmith stays pinned to a54a19e (no second move). **RESOLVED.**

**Bulk reads yield to a role's writes** (civicsmith cut-over, 2 Dec) — `pacer-write-yield-02dec.md`: a bulk `state import`/
`reconcile`'s serial reads filled ROOT's per-minute REST-points share and starved ROOT's own writes (handover sat ~6 min; not
a GitHub limit — primary idle). **BUILT** (PROCESS #45, owner's request) and **MERGED** (#49, rebased onto main past PR 566): a
`setBulk` flag in `pace.mjs` makes bulk-op reads reserve `POINTS_WRITE_RESERVE` (5) points so a write always fits; writes and
ordinary reads keep the full share; `importState`/`reconcileState` wrap in setBulk(true)/finally (as thin wrappers over
`doImportState`/`doReconcileState`, so main's writer-key 403 fallback body is untouched). test:fast green. Distinct from the
import read-reduction (PR 566). The separate "bulk uses more idle budget while stopped" lever was considered, not built. **RESOLVED.**
