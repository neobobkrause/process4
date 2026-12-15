# The line comes last: the sequence of a process change, as described to the owner (15 Dec 2026)

PROCESS #93. This is the plain-words description he agreed to ("Yes, that description is right") and the note this
change's line names. His choices: "Decision: not full path, but audit".

## His words (typed in PROCESS #93's session, unmarked, exactly)

"We clearly need another change to the sequencing of steps and approvals when the process changes. The sequence should
be...

* clearly describe the change
* once I informally agree to the change description, I've given the opportunity to choose whether the full process is
used and/or whether an audit is run.
* based on the initial informal agreement of the change and the weight of the process that will be used, that process
is run through as many iterations as needed until I like what has passed all chosen phases of the process
* only then is the line added to the process change file and run through the gate
* the change that makes it through the gate is the fully refined change that all are happy with."

## The sequence, for every change to Process4

1. PROCESS describes the change clearly, in plain words.
2. He agrees informally to the description, or corrects it.
3. He chooses the weight: whether the full path is used (a design shown to him before building) and whether an audit
   runs.
4. The work runs through the phases he chose, as many rounds as needed: the design if chosen, then the build and its
   tests, then the audit if chosen. PROCESS shows him the result of each round, until he likes what has passed.
5. Only then is his line added to `process/approved-changes.md`, in the dialog.
6. The gate judges that final change, and that is what merges.

## What changes in what exists

- The line always comes last. The sentence that with the audit his line comes before the build is replaced (design part
  6, section 7; rule 3 of PROCESS's starting text).
- The line always names the exact final commit. The "note" form of the version is no longer a form of a line: nothing
  can change after his line without a new line.
- The audit, where he chose one, runs before the line. The gate still refuses the change unless an audit record stands
  for that exact commit with no open departure.
- The fields "full path" and "audit" stay, recording what he chose.

## Every file this pull request changes

`design/06d-changing-the-process.md` (one sentence, section 7); `starting_texts/process.md` (rule 3);
`tool/lib/gate.mjs` and `tool/test/gate.test.mjs` (the line's form and its check); `tool/p4.mjs` (a help text, only
if it states the form); `process/audit-brief.md` (only where it speaks of the note's version); this note, its entry in
`process/areas/research-gates.md`, and `process/governing-map.json`. Neither governed text grows; what is tightened to
make room is listed to him with the result.

## What is not in this pull request

- The opening section of `process/approved-changes.md`, which defines the form of a line, must say the new form. That
  file is changed only by an edit he approves in the dialog, in a pull request of its own, after this one merges.
- The decision record's entry, which PROCESS writes.

## What does not change

The dialog; the eight rules; the required run judging from main's copy of the tool.

## Two consequences

- A fix needed after his line is in needs a new line and another dialog.
- The line already in the file for pull request 872 is in the "note" form. It stays as a record of that approval; the
  tool no longer reads that form, which harms nothing, since 872 is merged. The file's opening section says so.

## This change's own line

The gate that judges this pull request is the one on main today, which with the audit still reads only the "note"
form. So this change's own line, added last as the new sequence says, names this note; every later line names a commit.

## The eight rules, one by one

1. Justified: his words above need each part; PROCESS reads the two texts; `gate verdict` reads the line.
2. Nothing new is stored. One form of the version is removed.
3. No test, gate, review or stop is added to a product's development; the tool's tests of the line are changed with
   the code, none added beyond what the changed code needs.
4. Nothing is measured.
5. No failure is handled.
6. Size: no cost at run time; the check does less.
7. It adds nothing to the gate but his sequence, at his word; it removes the "note" form.
8. Earlier problems of the gate's texts (phrases dropped that carried a rule; two texts disagreeing; a clause promised
   and not written) are re-checked by the audit he chose.
