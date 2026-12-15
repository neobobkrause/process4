# One change, as put to the owner (15 Dec 2026): the test-record check's listing of changed files, and the order of the gate's actions

PROCESS #93. This is the note his approval line names. It is the whole of what he is asked to approve. It has two
parts, joined at his word ("It seems that the fix you've already made should be combined with the change to the order
of gate actions as one approved process change."). His choices, typed in PROCESS #93's session: "Decision: yes, no,
yes" (approve it: yes; the full path: no; the audit: yes).

# Part 1: the listing of changed files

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

This part changes no text of the design, the build texts or the starting texts.

## What follows from it

A pull request that moves a file out of a suite's files, or adds an oddly named one there, will now need the suites
those files need, like any other change to them. That holds for each suite: the tool's and the shims' files (the fast
suite), the state service's files (its suite), and, inside the tool's folder, the files the notice proof covers (a
file moved out of those, even to another place in the tool's folder, now also needs the notice proof, about a minute
more). No other pull request is treated differently.

# Part 2: the order of the gate's actions

## What is wrong

On this very change PROCESS started an audit, and wrote a line with the path already filled in, before the owner had
approved the change or chosen how it is handled. His words: "I must have the opportunity to select the process and
approve it before anything else. Otherwise you could expend a lot of effort on something I haven't even agreed to."
The texts say that his line decides whether a change takes the full path and is audited; they do not say that he is
asked before any work is done.

## The change, text only

One sentence in the design, at part 6, section 7, beside the sentence on his line, and one clause in PROCESS's starting
text, in the rule on his line, saying:

- Before anything of a change to Process4 is built or audited, PROCESS puts the change to him in plain words and he
  chooses three things: whether to make it, whether the full path is taken, and whether the audit runs.
- Nothing is built or audited before he has chosen.
- His line follows from his choices: with the audit, it is put to him before the build and names the plain-words
  note; without it, once the code is built, since it must name the exact commit.

Neither text grows: other wording that carries no rule is tightened to make room, and what was tightened is listed to
him. The tool, the check and the form of a line do not change.

## What follows from it

For every later change to Process4 he is asked the three choices first. A change he does not approve costs him one
reading and PROCESS nothing built.

## What it cannot undo

Part 1's code was written before he chose, at his earlier word ("Yes, prepare the fix and bring me its approval
line"), and its first audit round ran without his say. This change is the first approved under the new order, not the
first made under it.

# Both parts

## Every file the pull request changes

`tool/lib/selftest.mjs`, `tool/lib/gate.mjs`, `tool/test/selftest.test.mjs` (part 1);
`design/06d-changing-the-process.md`, `starting_texts/process.md` (part 2); this note, its entry in
`process/areas/research-gates.md`, and `process/governing-map.json` (the map of the governed texts, rewritten by the
tool). Nothing else.

## The options

- Both parts (recommended; his choice).
- No change: a pull request with a moved or oddly named file still needs his approval line, since the gate lists
  files correctly, and only the requirement that tests ran is skipped; and the order of the gate's actions stays as
  PROCESS's practice, written only in its handover.

## The eight rules, one by one

1. Justified. Part 2: his words above need it; PROCESS reads it at its start and before each process change. Part 1:
   design part 6, section 7 needs it ("verifies each change against relevant requirements on the real
   paths"), and build text 1, section 6 (the suites a change needs come from its changed paths); `suitesFor` and
   `gateVerdict` read `changedPaths`.
2. Nothing is stored; one copy of the listing is removed, so nothing is kept twice.
3. No test, gate, review or stop is added to a product's development. One test of the tool is added, for the code
   changed, run once by `p4 self-test`. Part 2 adds no test.
4. Nothing is measured.
5. No failure is handled.
6. Size: one git command with three more options, once for each run.
7. Part 1 adds nothing; it corrects what is broken. Part 2 adds a rule on PROCESS, at his word, to how Process4 is
   changed, and nothing to a product's development. Both are put to him here.
8. The gate's audits found this fault twice in the gate's own listing (renames and non-English names, then quote
   marks); the listing now used by both is the one that closed both.

## The line

From his choices: approved yes; full path no; audit yes. The version is this note.
