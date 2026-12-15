# The line comes last: the sequence of a process change, as described to the owner (15 Dec 2026)

PROCESS #93. The plain-words description of this change, and the note this change's own line names. In round 1 he agreed
to the description ("Yes, that description is right") and chose its weight ("Decision: not full path, but audit"). After
the first audit he set the sequence more fully; the description below is rewritten to say it.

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

Then, after the first audit (15 December 2026):

"When I think that a change to the process is needed I could be wrong. So what I'm looking for is an informal
brainstorming process that helps me understand. But the weight of that process, from start to finish, needs to be
appropriately flexible and informal - as should be the process I use for choosing the weight. My choice of the weight
shouldn't need to be a decision because at that point we're just brainstorming. However the option of a heavier process
should also be available to me. And THAT'S why at some point it gets to the point where the sequence I'm laying out gets
started. Again, that sequence should be...

* you clearly describe the change as you understand it at that point
* once I informally agree to the change description, I've given the opportunity to choose whether the full process is
used and/or whether an audit is run.
* based on the initial informal agreement of the change and the weight of the process that will be used, that process
is run through as many iterations as needed until I like what has passed all chosen phases of the process
* only then is the line added to the process change file and run through the gate
* the change that makes it through the gate is the fully refined change that all are happy with."

"Like now. I think we understand each other. But just to make sure, you clearly describe the change as you understand it
at that point. And that's how the process starts.

As I've indicating the process I think is appropriate for this change is not the full path, but yes to the audit. Once
the audit passes, you once again clearly describe your plan, when I agree, that's when you add a proposed line to the
process change file. If I agree (and at that point I will probably agree) you make the change."

Then, on what the change keeps: "The gate remains the only way for a process change to be made, every change has been
developed using a process that I choose, and the change is exactly what I've agreed to and usually been audited. All
the flexibility and safeguards are preserved."

On the second round's result, with section 9 shown to him in full and the sentence that the informal steps are
conversation in PROCESS's session proposed, and after he had been told in the same message that his approvals forbid
what the sequence does and shown the draft wording for them: "Yes, section 9 reads right".

On the third round's result, when PROCESS had written into section 9 that, until his approvals name the sequence, a
change to the design, the build texts or the starting texts needs his marked word before those files are touched: "The
work that that is done during step 4 is just experimenting with proposed changes. It's not real work, nor are the
porposed changes actual changes."

On the final plan, where PROCESS had said that correcting the opening section of the file of approved changes waits
for a clause in his approvals, and that a literal reading of them could refuse a draft: "I'm not sure what this small
point is all about. A pull can be discarded as easily as it can be merged. So opening a pull and adding a proposed line
- that can only really be added with my approval is not making a change without my approval."

## The change, as it now stands

Before anything formal, a possible change begins as an informal conversation. He may be wrong that it is needed; nothing
said there is a decision, and it can be dropped. How heavy to make it is something he says informally, needing no
"Decision:" mark.

The sequence, once a change is worth pursuing:

1. PROCESS clearly describes the change as it understands it at that point. That is how the process starts.
2. He agrees informally, or corrects it.
3. He says the weight: the full path, an audit, both or neither.
4. The work runs through what he chose, in as many rounds as needed; PROCESS shows him each round's result, until he
   likes what has passed.
5. PROCESS clearly describes the final plan once more.
6. When he agrees, PROCESS adds the proposed line to `process/approved-changes.md`, and the dialog shows it to him.
7. If he allows it, the gate judges that final change and PROCESS merges it.

The one decision is the line; everything before it is conversation.

With it:

- The line names the exact final commit. The "note" form of the version is gone (already built in the tool): nothing can
  change after his line without a new line.
- Rule 7 of the eight rules changes from "his line decides whether it takes the full path and is audited" to "he chooses
  whether it takes the full path and is audited".
- A departure the audit finds is closed only by removing it. Where it is something he wants, the description is
  corrected, and it is then no departure.
- The first audit's four wording faults are corrected: "informally" had been lost (he agrees informally to the
  description; it is not a decision); the two texts disagreed; "PROCESS shows him the result of each round" was not
  stated; this note's list of files understated what changed.

The sequence is stated once, in a new section of the design (part 6, section 9); the other texts point to it.

## Every file this pull request changes

- `design/06d-changing-the-process.md`: a new section, "9. The sequence of a process change" (the informal start, the
  seven steps, the one decision, the line naming the final commit, that everything before the line is conversation in PROCESS's session with no
  entry on his standing page, that the work of step 4 is experiment with proposed changes on a branch and changes nothing of
  Process4, how a departure is closed). In section 7, two sentences change: rule 7's "his line decides whether" becomes
  "he chooses whether"; the sentence on when his line comes is replaced by a pointer, "It comes last, in the sequence of
  section 9." Section 7 shrinks. The length header is rewritten by the tool.
- `design/00-index.md`: in section 4's table, the row for `06d` lists sections 7 and 9, its subject "Changes; their
  sequence" in place of "How the process is changed", so the row does not grow.
- `design/06-…`, `06b-`, `06c-`, `06e-`: the line at each top naming part 6's other sections now names 9 in `06d-`. These
  lines are written by hand, not by the tool. To keep each top from growing and from repeating another's eight-word run:
  in `06-` "Part 6's other sections" becomes "Its other sections" and the title loses its comma before "and changing the
  process"; in `06b-` "Part 6's other sections" becomes "Its other sections"; in `06c-` the title "Part 6 (continued):
  the tool" becomes "Part 6: the tool"; in `06e-` "1, 3, 4 and 6" becomes "1, 3, 4, 6". In `06b-`, section 2, the list of forbidden commands is changed "only as a
  process change on his line (section 9)", where it said "on the owner's marked decision".
- `starting_texts/process.md`: rule 3 points to the sequence instead of repeating it, keeping what PROCESS must do (record
  research first; nothing built or audited until he has agreed informally and said the weight; his line last, only by
  his approval in the dialog, his decision; merge only where the required run finds the line), and says that talk needs no
  page entry; the reading instruction names section 9 with section 7. To make room, "finds that line" becomes
  "finds the line" and "the governing-document map (`p4 doc home`)" becomes "`p4 doc home`". The file does not grow (6,843
  to 6,840 bytes; ten rules).
- `process/audit-brief.md`: its first sentence says the audit runs where he chose it, before his line; the worker is
  given the description he agreed to informally, as last corrected; a departure is closed only where the change no longer
  holds it, and one he wants is met by correcting the description.
- `tool/lib/gate.mjs` and `tool/test/gate.test.mjs`: the line has one form of the version, the commit; the "note" form and
  its check are removed. `tool/p4.mjs`: the help text of `gate verdict` says so.
- This note, its entry in `process/areas/research-gates.md`, and `process/governing-map.json` (rewritten by the tool).

No governed home grows; the new section is a new home, which the discipline gate reports as new.

## What is not in this pull request

- The opening section of `process/approved-changes.md`, which defines the form of a line, must say the new form. That
  file's opening is corrected after this one merges, by an edit he allows in the dialog, in a pull request of its own:
  by his words above, an edit that can only be added with his approval is not a change made without it.
- The decision record's entry, which PROCESS writes.
- His approvals (`CLAUDE.md`), which only he merges. They forbid changing the design, the build texts or the starting
  texts "except to carry out a change I chose by my marked decision at PROCESS". By his words above, the work of step 4
  is experiment with proposed changes and not a change to those files; they are changed when the change merges, on his
  line, which his approvals name as his decision on it.

## What does not change

The dialog; the eight rules, save rule 7's words above; the required run judging from main's copy of the tool; the tool's
check of a line, as built in round 1.

## Two consequences

- A fix needed after his line is in needs a new line and another dialog.
- The line already in the file for pull request 872 is in the "note" form. It stays as a record of that approval; the
  tool no longer reads that form, which harms nothing, since 872 is merged. The file's opening section, corrected after this one merges, will say so.

## This change's own line

The gate that judges this pull request is the one on main today, which with the audit still reads only the "note"
form. So this change's own line, added last as the new sequence says, names this note; every later line names a commit.

## The eight rules, one by one

1. Justified: his words above need each part; PROCESS reads the design's section 9 and the texts that point to it;
   `gate verdict` reads the line.
2. Nothing new is stored. One form of the version is removed.
3. No test, gate, review or stop is added to a product's development; the tool's tests of the line are changed with
   the code, none added beyond what the changed code needs.
4. Nothing is measured.
5. No failure is handled.
6. Size: no cost at run time; the check does less. The design gains one section (1,659 bytes); every other governed home
   is no longer than before.
7. It adds nothing to the gate but his sequence, at his word; it removes the "note" form; rule 7 now says he chooses the
   weight.
8. Earlier problems of the gate's texts (phrases dropped that carried a rule; two texts disagreeing; a clause promised
   and not written; a list of files that understated the change) are re-checked by the audit he chose.
