# Round 5's open departures: PROCESS #95's rulings, as carried out before round 6

For round 6's auditors. PROCESS's CLAIMS, not evidence. Round 5's answers are `round-5-<part>.json` (each `earlier`
entry with `open: true`, and each `new`). The fixers' briefs: `fix-round-6-code.md`, `fix-round-6-owner.md`,
`fix-round-6-texts.md`. The earlier rulings files stay in force for what earlier rounds closed.

## The owner has answered the list (15 December; his words, exactly, at the end of `../store-build-15dec.md`)

He typed "22. as recommended"; then "1. as recommended", "10. as recommended", "17. as recommended", "21. Instruction:
delete the p4-state-store bucket when the time is right", "25. as recommended", "build 1, 10, 17 and 25 as described,
and I accept the remaining items on the list". So `../store-build-15dec.md` now holds two lists:

- **Fixed on his word** (check each fix and its test on the real path; each ADDS to the design by his word, and
  must add exactly what PROCESS described to him and nothing beside it): N23 (the flaw's row keeps the round it was
  last handed back in; its module gets no work until the next round); N20 with round-4 jobs new 5 (the store keeps
  the last run of a pull request that is not a job's; a second `test` at the same commit runs nothing; deleted at
  its merge or close); N12 (`merge` asks GitHub again every 30 seconds, stops at the first "failing", ten minutes
  at most); round-4 jobs new 6 (the required run, and its discipline-gate step, read the pull request's present
  draft state and head); round-4 merge new 4 (under the stop a pull request that changes a module's files is
  held); N34.
- **Accepted by him**: every other line. An accepted line is NOT a departure (the description he agreed to is
  corrected by it): do not list it as open. Say only, in `checked` or as a new departure, whether the line states
  what the code does truly and completely; a line that understates the code is a new departure of the texts.

## Fixed after round 5 (check the fix and its test on the real path)

- store new 1, texts new 2 and 6: a record the fill carries replaces one of the same key written before it; one
  not carried stays; the fill carries no sessions (the unused input is removed); sessions written before stay.
- store new 2: the store's `/merge` refuses before the fill.
- jobs new 1: a failed `test` sets any pull request back to draft; the whole run's GitHub judges at the events.
- jobs new 3 and E12's remainder: `merge` refuses a pull request from a `job/` branch whose base is not the
  tranche's branch.
- removal new 1, 2: Process4's own `state read` with no name; exports nothing imports.
- merge new 1: the unreachable declared-use refusal is removed.
- texts new 1 (the store read before the fill): his page's 26, accepted by him; the texts say what is and is not
  read before the fill, and the watcher and the coordinator start after ARCH's word.
- texts new 3, 4, 5; merge new 2 (E8's line), new 3 (N12, now fixed); jobs new 4 (the panel's halted line).
- jobs new 2 (a job that deletes its module's tests): his page's 27, accepted.

## Standing, with the reason

- His line "21. Instruction: ..." is inside a longer message. His rule (CLAUDE.md) counts a message as an
  instruction where it begins with the mark. PROCESS acts on nothing of it in this pull request: the bucket's
  deletion is after civicsmith's move, and PROCESS asks him once, then, whether to record it as his instruction.
  The texts record his words exactly and say so.
- His answers on the list were otherwise unmarked: the sequence of a process change takes informal words for its
  rounds (design part 6, section 9; `process/decisions/process-gate.md`); his line in
  `process/approved-changes.md` comes last.
