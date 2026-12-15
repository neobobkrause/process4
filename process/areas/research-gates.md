# Research area: gates

**The records-check gate** — `records-check-gate-02dec.md`: **NOW EVERY SUITE (4 Dec)** on the owner's "Decision: GitHub always checks test results and never reruns tests that have already passed": `p4 self-test` runs each needed suite once and records it; `tool-tests` re-runs none (dd3 entry rewritten). History: the owner's "Decision: develop a
records-check gate for suites over 3 minutes; keep re-running suites at or under 3 minutes" (2 Dec). Extend the proven product
result-check model (tests run once in the session; the required check reads a SHA-bound record via `run verdict`, build text 1
§5) to the process's **own** `tool-tests` gate: a suite over 3 minutes (today, the ~2-min notice-proof plus overhead) is
certified by a tool-written SHA-bound self-test record the gate reads; suites at or under 3 minutes keep re-running on the clean
machine (cheap, dependency-sensitive). The note has the design, the trust posture (SHA binding, tool authorship) and the folds. **BUILT (#48) as ready-but-dormant
infrastructure** (the owner's "Decision: A, as recommended"), comment-based: `p4 self-test` runs a suite once and writes the
SHA-named record comment (`<!-- process4-self-test-record -->`); `p4 self-test verdict`, on GitHub's machines, reads it (with
`pull-requests: read`, allowed by the narrow CLAUDE.md relaxation the owner merged, PR 576) and passes where the record is for the
head and says it passed. **Dormant today:** the dogfood measured the notice proof — the only candidate — at ~57s, under the
3-minute line, so by the owner's rule every suite re-runs on the clean machine; the gate activates (the workflow's `RECORDS_CHECK`
+ `p4 self-test`) when a suite grows past three minutes. Folded into build text 1 §6, 5 §5, design part 6 §5, the decision record;
tested in `tool/test/selftest.test.mjs`.

**The verification discipline (option B)** — Process4 applies its own rigor to itself (his "Decision: enact option B" of
2 Dec). The living register is `process/requirements-register.md` (per area, what the process must guarantee + status); the
catch-up audit that opened it is `verification-discipline-02dec.md` (evidence by file:line). #47 landed R4.1 (dashboard honest
under a stop) and R6.2/R9.1 (ARCH owns the build-plan/session-feed commands); #48 landed the dashboard-honesty wave (R4.3/R4.4/
R4.5/R5.1/R5.3), the round boundary + scheduled round-stop, and the records-check gate (dormant). #49 closed **R7.1 on the service
path** — a drop pull request's merge now mirrors `tranche.dropped` and the reducer reverts converted-state to only conversions
merged since the drop (mirrors the GitHub hasConverted rule), so the live store is no longer wrong after a drop until a reconcile.
REMAINING (in the register, severity-ranked): R2.4/R4.3 import anomaly boundary; R7.2 completion signal (ARCH judges by design);
R8.4 retest-order (measure at the refactor round); R10.1/R10.2 dead branches + scope reconciliation (likely owner design
questions, not removal); R5.5 configure-half client-JS tests; the R2.1/R6.3/R11.1 encoding tests; R1.3 records refold; the fuller
R3.1 cut-over fold into a build text.

**General test-selection** — `test-selection-30nov.md`: build "run only affected tests" (tests declare their deps incl.
runtime data, fail-safe) with the tool work; subsumes the PR-450 required-run carve-out.

**The gate for changes to Process4 (build)** — `gate-build-14dec.md`: PROCESS #93's notes while building the gate lane's
design: the file's name, what Claude Code documents about the ask dialog, the drafts of his two files.

**The test-record check's listing of changed files** — `selftest-paths-15dec.md`: a moved or oddly named file asked for no
tests; the fix, as put to the owner; the gate's first use.

**The line comes last** — `gate-line-last-15dec.md`: the sequence of a process change as he set it on 15 December; the
line names the final commit.
