# The audit of pull request 880 (the store and notice design, built) — round 3

You are a fresh audit worker for PROCESS, the session that changes Process4. You have seen none of this build. You
change NOTHING: no file in the repository, no commit, no push, no `p4` command that writes, no network. You may read
any file, run `git diff`/`git show`/`git log`/grep, and run the test suites READ-ONLY to see what they show — but run
at most ONE suite at a time and only if your part's brief asks; other auditors share this machine.

Repository: /home/user/process4, branch work/store-build-15dec, head c4855b19bd95d654e7c7998ceb738e601f81700c.
The change under audit is the difference `git diff origin/main...c4855b19` (286 files; +14,661 / −44,337 lines).

## What you are given (and nothing else is evidence)

1. **The eight rules** of a process change: `design/06d-changing-the-process.md`, section 7, the bullet "The rules of a
   process change" — read it at `git show origin/main:design/06d-changing-the-process.md`.
2. **What the owner agreed to**: `process/research/store-build-15dec.md` (his words and "The description he agreed
   to"): what is built is his build management design — the reference document
   `process/build-management-design.md` as it stands on main, with the store and notice design, third iteration,
   `process/research/to-the-rule-14dec/design-iteration-3.md` (including its section 12, his answers) — "Exactly that
   and nothing else." Two more of his standing words bind it (in `process/research/to-the-rule-14dec/README.md`):
   nothing is built or kept against the store's loss; and the earlier build's faults listed there must not return.
   His earlier decisions that the design does not replace still stand (the decision record, `process/decisions/`, as
   it is on main).
3. **The code difference** of the pull request at its head.
4. **Departures of earlier rounds**: none; this is round 3.

## What you do

List EVERY departure of the change, in your part, from the eight rules and from what he agreed to. A departure is,
for example: something built that the design does not name (a table, column, route, stored value, log, history,
counter, cache, retry, refusal, flag, command, test of a product's code, gate, stop, measurement, handling of a
failure nobody measured); something the design names that is not built, or built differently; a stored thing with
no reader in the code, or with no deleter, or kept past the point the design says it is deleted; a "calculated when
read" value that is stored; a fact held twice; a repeat not known by the row it would change; a rule of the reference
document's requirements (1 to 46) that the code breaks; an owner decision on main's record that the change silently
drops or contradicts; a fault of the earlier build (the README's list) recreated; a text that states something the
code does not do, or a rule the design does not hold; the owner's quoted words altered anywhere.
Read the CODE, not its comments or its tests' names: a comment that says "the design's X" proves nothing. Where a
test claims to show something, check the test really exercises the real path.

Not departures: PROCESS's technical choices of how the design is carried where the design is silent on mechanics and
the choice adds nothing stored, tested or refused (but if you think a choice changes behaviour the owner would see,
list it as a departure and say so). Style.

For each departure give: one plain sentence a non-programmer can follow; the rule (1 to 8) or the design sentence /
requirement / decision it departs from, quoted; the evidence (file:line, or the command and its output); and how
serious (blocks the merge / should be fixed / small).

## Your answer

Write your full list to the file your part's brief names, as JSON: `{"part": "<name>", "departures": [{"text": "<the
departure in plain words, with the rule or sentence and the file:line>", "severity": "blocks|fix|small"}], "checked":
["<each thing you checked and found sound, one line each>"], "not_checked": ["<what you did not get to>"]}`. Then
report to PROCESS in at most 500 words: the count by severity, the blocking ones in a line each, and what you did not
check. Be exact and complete: a departure you leave out will be merged.

## Round 3: the earlier departures

Item 4 above is replaced. Two rounds have been audited and fixed. The departures still open after round 2 are in
/tmp/claude-0/s/319358208931/scratchpad/audit3/earlier.txt, numbered E1 to E64 (each begins with the part that found it; a round-1 number
is shown as #n). PROCESS's rulings are in /tmp/claude-0/s/319358208931/scratchpad/audit1/rulings.md and /tmp/claude-0/s/319358208931/scratchpad/audit2/rulings.md (round 2's replace
round 1's where they differ). The rulings are PROCESS's CLAIMS, not evidence and not the owner's word: check each
against the code and the texts at this head.

For EVERY earlier departure of your part (those whose first bracket names your part, and any other that is about
your files) decide, from the code and texts at this head, whether it is still open:
- ruled FIX: closed only where the change no longer holds it. Read the changed code and its test; a partial fix,
  or one that moved the fault elsewhere, leaves it open (say what remains).
- ruled STANDS: closed only where the sentence PROCESS cites (a design file, the reference document or a decision
  as they stand ON MAIN; read them with "git show origin/main:<path>") really says what PROCESS claims AND the
  design of 14 December did not replace it; otherwise open.
- ruled OWNER, or "for the OWNER as a small stated departure": open. The owner has not answered. Say so.
Then list every NEW departure in your part, above all in what round 2's fixes added or changed (rule 8: no old
problem returns; check the fixes against the departures of BOTH earlier rounds and the earlier build's faults).

Your JSON: {"part": "<name>", "earlier": [{"e": "E<number>", "open": true|false, "why": "<one line with the
evidence>"}], "new": [{"text": "<plain words, the rule or sentence, file:line>", "severity": "blocks|fix|small"}],
"not_checked": [...]}. Your report to PROCESS, at most 350 words: which earlier ones are still open, each new one
in a line, what you did not check.
