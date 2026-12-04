# Archive: `research-rounds.md`

Archived entries of `research-rounds.md` (resolved or superseded), moved here by `p4 doc archive`; read on demand.

**A conversion blocked by its own module's pre-existing failing test (4 Dec)** — `conversion-own-flaw-04dec.md`: ARCH #53 (via
coordinator #30): reading-pipeline's conversion fails a pre-existing memory test the conversions-only purpose won't take; the
purpose cannot complete, and the closed job can be re-handed out. Options A (fix within the purpose, like 3 Dec's Decision A),
B (defer with a record), C (no change) with the owner. **RESOLVED:** `decisions/conversion-purpose.md`.

**The conversions-only charter vs. provider work a conversion waits on** — `charter-provider-work-03dec.md`: ARCH #43 (via
coordinator #23, 3 Dec) — under a conversions-only charter `charterAllows` (tool/lib/round.mjs:282) hands out only conversion
(and told/notice) kind, so a provider CORRECTION that a blocked conversion waits on (docprofile→legistar-reader) is never dispatched;
the purpose's completion needs that conversion, `scope widen` is the wrong axis, and ARCH can't `plan advance` (condition unmet) —
a deadlock for that chain, non-blocking to other work. Intentional on both sides (design part 2 §3; R10.1/R10.2), so a design
question, not a snap fix. Preliminary options: 1 no change (ARCH advances the purpose early); 2 narrow charterAllows loosening for
a waited-on provider job (needs a reliable "waits-on" read; owner's word); 3 a build-plan provider-fix phase. OWNER INPUT (3 Dec,
#55): he weighed deferring the blocked jobs to a later round, keeping their work and freeing their slots. VERIFIED: blocked jobs
already DON'T hold slots (holdsSlot, views.mjs:5; live 6 in use of 8, 4 blocked excluded) and their work is preserved on the PR
branch (contingent on matter B); side effect: they read as open_no_session. CRUX is purpose-completion, not slots/work: "convert
every module" can't complete with 4 unconverted, so ARCH can't plan-advance. Two strategies put to him: **A** fix now (loosen
charterAllows); **Defer** add a later provider-fix purpose + a complete-with-deferrals rule. **RESOLVED — "Decision: A"
(3 Dec).** BUILT (#55): providersBlockingConversion + loosened charterAllows (round.mjs) so next-job dispatches a provider
correction a blocked in-scope conversion waits on; widens only, auto-closing; folded design part 2 §3 + dd4. civicsmith picks
it up on its version move.

**The drop/converted fault** (civicsmith t3 drop, 2 Dec) — `drop-converted-fault-02dec.md`: after a tranche drop the tool
still counted dropped-tranche conversions as converted (code reverted, uses file deleted), so `next-job` skipped reverted
modules and notices went out as if converted (design part 3 §5). **FIXED** (#44, PR 552, `bf6551b`): PR 540's uses-file fix
was **ineffective** — the `drop/*` PR was job-filtered out of the pull-request list before `hasConverted` saw it, so the drop
was never detected. The real fix reads the drop from the FULL list (`dropMergedAt`) and, after a drop, counts a module
converted only where a conversion-kind PR merged since the drop (`merged_at > dropAt`); uses-file presence is not consulted
(ARCH #38's catch: a uses file can land after a drop from a non-conversion source — journey-check's did). test:fast 444,
notice-proof 10/10. civicsmith picks it up by **re-moving to the fixed version** (owner's word). **RESOLVED.**

**Branch reuse after a drop** (civicsmith t4, 2 Dec) — `branch-reuse-after-drop-02dec.md`: after a drop, surviving
`job/<module>.<n>` branches made next-job (numbering from the view's now-gone pull requests) hand out a used number, and
`branch` silently reused the stale branch (job/test-support.7, 465 commits back, dropped code). **FIXED** (PROCESS #43): a
`freshJobName` helper skips any number an origin branch already holds, so a job always starts fresh from the tranche tip
(both next-job paths; 443 tests green). Chose the naming fix over a `branch` topological staleness guard (behind-but-valid
retry and stale-dropped branch are topologically indistinguishable; `merge`/ARCH diff-check is the content backstop). Keep
ARCH's diff-check until civicsmith re-moves. PROCESS authority; mine to merge. **RESOLVED.**

**The build plan of purposes** — `build-plan-purposes-27nov.md`: an ordered sequence of purposes, each with a
completion condition, the tool advancing (option B recommended). Open with the owner. **RESOLVED:** `decisions/tranche-opens.md`.

- **3 Dec** — the service `next()` vs. the GitHub selector (`service-next-and-scope-03dec.md`): the owner's "Decision: Reuse the
  proven picker over the store records" (3 Dec). SHIPPED #50 (PR 584, worker v6): the service next-job reuses the proven
  chooseNext/workOf over the stored records with the charter as an orthogonal kind-filter; the dead event parallel (work.*,
  merge.refused; waiting/offered/refusals) is removed (R10.1) and the round-record scope is the one scope axis (R10.2); refactor/
  default rounds now work on the service backend. Outcome in the decision record (the tranche-opens entry, dd1) and the register
  (R10.1/R10.2 MET). **RESOLVED.**

- **3 Dec** — onboarding clean store bring-up/import (`onboarding-store-import-02dec.md`): the import-key choice (exact vs.
  approximate historical times) and the fresh-store-vs-retrofit distinction, folded into design part 6 §8 on the owner's
  "Decision: C" (3 Dec, his standing page) — the decision-relevant parts now; the per-product deploy mechanics stay in
  research/the build text until the records-store trial proves them (option B, after the trial). Outcome in the decision record
  (the state-service bring-up entry, dd3). The staged `work/onboarding-*` branches are superseded by the fold on current main. **RESOLVED.**
