# The test-record check missed a moved or oddly named file: the fix, as put to the owner (15 Dec 2026)

PROCESS #93. This is the note his approval line names. It is the whole of what he is asked to approve.

## What is wrong

The repository's required check has two parts that look at which files a pull request changes: the gate (new on 15
December) and the older test-record check, which decides which test suites a change needs and refuses the merge unless
a record shows they passed. The older check listed the changed files in a way that misreported two cases:

- a file moved out of `tool/` (or `service/`, or `shims/`) into another folder was reported only under its new name,
  so the check asked for no tests;
- a new file whose name holds a non-English letter or a quote mark was reported wrapped in quotes, so the check did
  not see it as being under `tool/`, and asked for no tests.

So a change to the tool could merge without the tool's tests having run. Found by the first audit of the gate's build,
which closed the same fault in the gate's own listing (`process/research/gate-build-14dec.md`, section 6). Nothing has
been measured of it happening; it was reproduced by the auditor in a throwaway repository.

## The fix

- `tool/lib/selftest.mjs`, `changedPaths`: the list is taken with no rename detection and with paths separated
  exactly, so a moved file counts under its old name too and no path is quoted. One function body.
- `tool/lib/gate.mjs`: the gate's own copy of that listing (`gatePaths`) is removed and the gate uses `changedPaths`,
  so the listing exists once.
- `tool/test/selftest.test.mjs`: one test, of a file moved out of `tool/` and of an oddly named file, each still
  needing the tool's tests.

Besides these and this note, the pull request holds only the note's entry in `process/areas/research-gates.md` and the
governing map's record of that file. No text of the design, the build texts or the starting texts changes.

## What follows from it

A pull request that moves a file out of a suite's files, or adds an oddly named one there, will now need the suites
those files need, like any other change to them. That holds for each suite: the tool's and the shims' files (the fast
suite), the state service's files (its suite), and, inside the tool's folder, the files the notice proof covers (a
file moved out of those, even to another place in the tool's folder, now also needs the notice proof, about a minute
more). No other pull request is treated differently.

## The options

- The fix above (recommended).
- No change: such a pull request still needs his approval line, since the gate lists files correctly; only the
  requirement that tests ran is skipped.

## The eight rules, one by one

1. Justified: design part 6, section 7 needs it ("verifies each change against relevant requirements on the real
   paths"), and build text 1, section 6 (the suites a change needs come from its changed paths); `suitesFor` and
   `gateVerdict` read `changedPaths`.
2. Nothing is stored; one copy of the listing is removed, so nothing is kept twice.
3. No test, gate, review or stop is added to a product's development. One test of the tool is added, for the code
   changed, run once by `p4 self-test`.
4. Nothing is measured.
5. No failure is handled.
6. Size: one git command with three more options, once for each run.
7. It adds nothing; it corrects what is broken. It is put to him here.
8. The gate's audits found this fault twice in the gate's own listing (renames and non-English names, then quote
   marks); the listing now used by both is the one that closed both.

## The line proposed

Full path: no (no design; a correction). Audit: yes, so that the gate's audit step is tried on its first use. The
version is this note.
