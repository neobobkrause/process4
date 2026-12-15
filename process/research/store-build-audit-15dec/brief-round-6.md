# The audit of pull request 880 (the store and notice design, built) — round 6

You are a fresh audit worker for PROCESS, the session that changes Process4. You have seen none of this build. You
change NOTHING: no file in the repository, no commit, no push, no `p4` command that writes, no network. You may read
any file, run `git diff`/`git show`/`git log`/grep, and run a test suite READ-ONLY to see what it shows, but only if
you must, at most ONE at a time; other auditors share this machine. Write only the one JSON file your part names.

Repository: /home/user/process4, branch work/store-build-15dec, at the head commit PROCESS gives you (HEAD below).
The change under audit is the difference `git diff origin/main...HEAD`.

## What you are given (and nothing else is evidence)

1. **The eight rules** of a process change: `design/06d-changing-the-process.md`, section 7, the bullet "The rules of
   a process change"; read it at `git show origin/main:design/06d-changing-the-process.md`.
2. **What the owner agreed to**: `process/research/store-build-15dec.md`: his words, the description PROCESS gave
   him, and "His answers to the nine points" (15 December), which correct that description. What is built is his
   build management design: the reference document `process/build-management-design.md` as it stands on main, with
   the store and notice design, third iteration, `process/research/to-the-rule-14dec/design-iteration-3.md`
   (its section 12, his answers, included): "Exactly that and nothing else", save where his answers of 15 December
   say otherwise. Two more of his standing words bind it (`process/research/to-the-rule-14dec/README.md`): nothing
   is built or kept against the store's loss; and the earlier build's faults listed there must not return. His
   earlier decisions that the design and his answers do not replace still stand (`process/decisions/` as on main).
3. **The code difference** of the pull request at HEAD.
4. **The departures of earlier rounds**: round 5's answers, `process/research/store-build-audit-15dec/round-5-<part>.json`
   (every `earlier` entry with `open: true`, and every `new`), and PROCESS's rulings on them, `round-6-rulings.md` in
   the same folder, with `round-4-rulings.md` and `round-5-rulings.md` for what those rounds closed. The rulings are PROCESS's CLAIMS, not evidence
   and not the owner's word: check each against the code and the texts. `origin/main` is 173d8e9, the true base.

## What you do

A. For EVERY departure round 5 left open or found new in your part's file (and any in another part's file that is
about your files),
decide from the code and texts at HEAD whether it is still open:
- claimed FIXED: closed only where the change no longer holds it. Read the changed code and its test; a partial
  fix, or one that moved the fault elsewhere, leaves it open (say what remains).
- claimed ANSWERED BY THE OWNER or STANDING: read his words in `store-build-15dec.md`, or the sentence PROCESS
  cites. Closed only where the code and texts do exactly that, no more and no less; otherwise open.
- ACCEPTED BY HIM (the list "Accepted by him on 15 December" in `store-build-15dec.md`): not a departure, and not
  open. Check only that the line states what the code does truly and completely; where it understates the code,
  that is a NEW departure of the texts.
- FIXED ON HIS WORD (the list of that name): closed only where the code does exactly what PROCESS described to him
  (the descriptions are in `store-build-15dec.md` and `fix-round-6-owner.md`), no more and no less.

B. List every NEW departure in your part, above all in what round 6's fixes added or changed (`git log --stat
addb067..HEAD`; round 5's were `231f50c..addb067`; rule 8: no old problem returns: check the fixes against the departures of ALL earlier rounds,
`round-1-departures.txt`, `round-2-open.txt`, `round-3-open.txt` and `round-4-<part>.json` in the same folder, and the earlier build's faults). A departure is,
for example: something built that the design does not name (a table, column, route, stored value, log, history,
counter, cache, retry, refusal, flag, command, test of a product's code, gate, stop, measurement, handling of a
failure nobody measured); something the design names that is not built, or built differently; a stored thing with
no reader in the code, or no deleter, or kept past the point the design says it is deleted; a "calculated when
read" value that is stored; a fact held twice; a repeat not known by the row it would change; a requirement (1 to
46) the code breaks; an owner decision on main's record that the change silently drops or contradicts; a text that
states something the code does not do, or a rule the design does not hold; the owner's quoted words altered
anywhere. Read the CODE, not its comments or its tests' names. Where a test claims to show something, check that
it exercises the real path.

Not departures: PROCESS's technical choices of how the design is carried where the design is silent on mechanics
and the choice adds nothing stored, tested or refused (if you think a choice changes behaviour the owner would
see, list it and say so). Style. Anything on the list he accepted.

For each new departure: one plain sentence a non-programmer can follow; the rule (1 to 8) or the design sentence,
requirement or decision it departs from, quoted; the evidence (file:line, or the command and its output); and how
serious (blocks the merge / should be fixed / small). Say "blocks" only where a merge would lose work, tell the
wrong modules, let untested code merge, or break something the owner controls.

## The parts

- **store**: `service/` (the Worker, the tables, every route, the merge step, the reads, the fill's routes, leases,
  STORE-API.md, README.md, wrangler.toml) and its tests.
- **merge**: what a merge changed and who is told: `tool/lib/notice/`, `tool/lib/mergeread.mjs`,
  `tool/lib/build/merge.mjs`, `tranche.mjs`, `fill.mjs`, `tool/lib/usesfile.mjs`, `service/src/store/told.mjs`,
  `rows.mjs`, `uses.mjs`, the notice proof and their tests.
- **jobs**: a job's commands and the required check: the rest of `tool/lib/build/` (jobs, jobtest, takein, check,
  controls, records, views, code, verdict), `tool/lib/scope.mjs`, `store.mjs`, `walk.mjs`, `pace.mjs`, `panel.mjs`,
  `shims/`, and their tests; the whole run `tool/test/whole-run.test.mjs`.
- **removal**: what the change removes and what stays for Process4's own repository: `tool/p4.mjs`,
  `tool/lib/own/`, `tool/lib/selftest.mjs`, `state.mjs`, `github.mjs`, dead files, exports, imports and comments
  anywhere, tests deleted or weakened against main, the suites' triggers.
- **texts**: `design/`, `build/`, `starting_texts/`, `process/decisions/`, `process/requirements-register.md`,
  `process/research/store-build-15dec.md`, the `--help` lines: each sentence the change touched, against the code.

## Your answer

Write your full answer to `/tmp/claude-0/s/851480247573/scratchpad/audit6/<part>.json`:
`{"part": "<name>", "earlier": [{"e": "<E or N number, or round 5's part and new number>", "open": true|false, "why": "<one line with the evidence>"}],
"new": [{"text": "<plain words, the rule or sentence, file:line>", "severity": "blocks|fix|small"}],
"checked": ["<each thing you checked and found sound, one line>"], "not_checked": ["..."]}`.
Then report to PROCESS in at most 350 words: which earlier ones are still open and why, each new one in a line,
what you did not check. Be exact and complete: a departure you leave out will be merged.
