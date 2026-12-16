### Subject: The records-check gate: GitHub reads recorded test results and re-runs none

**The gate as it now stands.** The process's own `tool-tests` required run re-runs no test suite. Each suite a change needs —
the tool's fast tests, the notice proof (a file in its closure changed) and the state service's tests (`service/` changed) — runs
once, in PROCESS's session, by `p4 self-test`, which writes one SHA-named record comment (`<!-- process4-self-test-record -->`,
build text 5 §5) listing each suite's result. On GitHub's machines `p4 self-test verdict` works out the same suites from the change,
reads the record (with the read-only `pull-requests: read` scope CLAUDE.md allows a records-check gate), and passes only where the
record is for the head commit and every needed suite passed; else it refuses. No test that has passed is ever run again on
the code it passed on, whatever its length: a new commit needs a new record, and `self-test` then runs a suite only where a
file that suite loads has changed since the commit the record says it passed at, and otherwise checks that pass and carries
it. Only a pass is carried: a suite whose last run failed is run again. PROCESS and its workers run a suite by `self-test` alone; a worker writing code
runs only the test of the code it has just changed. This is the
product result-check model (build text 1 §5) applied to the process's own repository (build text 1 §6; design part 6 §5). The
governing-document check and the sizes gate read files and run no test, so they still run there. It adds no gate: it changes how
the existing gate certifies (rule 2); covered by `tool/test/selftest.test.mjs`.

**Why.** Re-running on GitHub repeated the run PROCESS had already made. On 2 December the gate was built for a suite over three
minutes only and left dormant when the notice proof measured ~57 s; on 4 December the owner ruled that GitHub re-run no test that
has passed, whatever its length. The comment-based record needed the workflow to read a pull-request comment — a read-only scope
the standing approvals forbade — so a narrow CLAUDE.md relaxation was made first and the owner merged it (PR 576). Grounds:
`process/research/records-check-gate-02dec.md`.

**The owner's words.** 2 December 2026, in PROCESS #48's session: "Decision: develop a records-check gate for suites over 3
minutes; keep re-running suites at or under 3 minutes"; then "Decision: the Comment-based approach"; then, authorising the build
through completion once he had merged the CLAUDE.md change, "Decision: approve the CLAUDE.md read-only-scope wording in PR 576 as
drafted, and authorize PROCESS to build, merge and bring live the comment-based records-check gate — the SHA-named self-test
record comment, the tool-tests workflow reading it (with pull-requests: read) for the notice-proof while the ≤3-minute suites
keep re-running, and the design/build-text folds, decision record and tests — proceeding through completion without further
approval once I have merged PR 576." The CLAUDE.md wording he approved, 2 December 2026: "I approve the edit" (the
read-only-scope clause of CLAUDE.md, placed unchanged in PR 576, which the owner merged). On the dogfood measurement — the notice
proof at ~57 seconds, under the three-minute threshold — PROCESS put to him that no current suite qualifies, and he chose to land
the gate as ready-but-dormant infrastructure: "Decision: A, as recommended" (2 December 2026). Then, 4 December 2026, in PROCESS #58's session (not
marked): "Again, there's no reason for tests to be rerun on github. Change so that github always checks test results and never
reruns tests that have already passed."; and, in PROCESS #59's session, 4 December 2026: "Decision: GitHub always checks test
results and never reruns tests that have already passed". 15 December 2026, in PROCESS #96's session, when PROCESS had
run whole suites by hand and again by `self-test`, and again at a commit with the same files, unmarked: "I thought that the
rules didn't even allow you to rerun tests unnecessarily." Then: "Put that rule where it can't be lost again. And by the way,
the rule had been updated so that no test is ever rerun, no matter how little time it takes. The second "run" should never be
more than a check that the first run passed. Fix that with no full path and no audit." On a failed run, when PROCESS had built
that a failed suite too is not run again until the code changes, and then recommended carrying a pass alone: "Yes, only a pass
is carried".
