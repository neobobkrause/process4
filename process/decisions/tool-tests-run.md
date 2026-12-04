### Subject: When the tool's own tests run

**The rule as it now stands.** The tool's tests run only where the tool is changed. Before pushing, PROCESS runs only the
tests of the tool it changed, and none where no tool changed. In the process's repository the required run `tool-tests`
still reports on every pull request, because GitHub requires it; it runs the tests only on a ready pull request that changes
a file of the tool, and passes at once on a draft and on any other pull request. A file of the tool is anything under
`tool/` or `shims/`, the two starting texts the tool fills in (a job's and a walking session's), and the workflow itself
(`.github/workflows/tool-tests.yml`; design part 6, section 5; build text 1, section 6; PROCESS's starting text, its acts
and rule 7).

Why: PROCESS ran the whole suite before pushing a change of texts, the workflow counted every starting text as a file of
the tool, and the suite ran twice on a pull request that changed the tool (as a draft and again when ready).

**The owner's words.** "Decision: github should not be run tool tests on every pull request to the
process4 repository. PROCESS  should never run tool tests before pushing except the tests for a tool
that has been changed." — 22 November 2026.
