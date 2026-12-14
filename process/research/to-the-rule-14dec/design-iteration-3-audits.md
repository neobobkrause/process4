# The audits of the third design iteration (14 Dec 2026)

PROCESS #92's record. Two independent workers (Opus 5.5, medium) audited each draft of `design-iteration-3.md`,
read-only: one requirement by requirement and against the owner's rules, one by trying to break it with concrete
sequences and against the code. Each sorted its findings into a fault of the design that can be corrected, a real
conflict between two of the owner's requirements, or a matter for the owner.

## First draft (commit 3e16a2e): not ready

Faults corrected in the second draft:
- A check session could take a module with an open job, pass on the shared code without the job's branch, and delete
  the notice that should have held the job's merge.
- "A module that has a whole-module notice gets no other" let a pass on older code delete the notice of a later change.
- A pass deleted every notice "whose merge the run had taken in", including one whose tests it had not picked; a
  repeated "nothing to change" could delete a later notice.
- A branch's rows made current at the merge were not the merged code's where another merge had changed the same
  module, or the branch changed a second module; a late re-run took requirement and module rows back to an old commit.
- "The newest pull request's number" could not tell an ended pull request from one opened outside the tool or one
  whose opening was lost; such a merge was answered "already recorded" and never recorded.
- Run rows nothing deleted (a check session's pass; a module whose job closed); a job made from a failed check
  could answer "nothing to change" and leave the failure standing.
- Interface rows as digests could not tell a widening from a narrowing, and missed a required member added
  (requirement 24); the code compares both sides with the type checker (tool/lib/notice/notice.mjs:167-176, 274-301,
  331-357); interface rows today are one row per module (service/src/iface.mjs:9).
- Told modules placed "ahead of ordinary work" (requirement 9); check sessions ignoring the freeze and the stop.
- The drop restored neither requirement rows, module rows nor the flaws the tranche had fixed, and only the rows of
  modules its merge rows named.
- The fill: old-form uses rows beside new-form interface rows; open jobs carried with no branch rows; requirements
  written while the stop stood.
- Stored things with no reader: the head of the last push, the digest of a requirement's words, the count a run had
  taken in. Conversion reports kept past their reader.

Conflicts inside the document, as the auditors classed them: requirement 10 against 3 and 11 (hand-out when no merge
can come); 46, 45 and 22 against "a round's records when the round ends"; 7 against "a job's failed runs when it
merges or closes"; 2 against 24 and against the decision of 14 December (a module's dependencies change untested and
it still counts as settled).

For the owner: whether a module may count as settled under a no-notice purpose; when a flaw judged unfixable ends;
whether a requirement reworded while marked met is work; whether the tool's reading at the merge (about 46 seconds
or more by civicsmith's figures) is acceptable.

Held under attack: two check sessions asking at once; a dead check session; the same merge request twice; a merge
found already merged while the stop stands.

## Second draft (commit dca7cea): not ready; close

The first auditor: nineteen of its twenty findings closed; nothing stored without a reader or deleter; everything added
admitted. Remaining: the stop did not hold ARCH's own merges; after a version move that changes how code is read, new
rows would be compared with old-form rows; departure 7 did not name conversions and drops; three matters missing from
the list for the owner (his request for a copy of the uses rows overridden; a requirement reworded while marked met;
a told ready job tested in its own session being a choice, not a necessity).

The second auditor: its thirteen findings closed. New sequences that broke the draft:
- A use added on a branch whose `p4 test` took in the shared code just before a provider's merge was recorded: the
  provider's merge saw no such use, the job passed on code without the change, and merged.
- A purpose list with no full round marked after a no-notice purpose: the changes merged without notices were never
  told.
- A notice row replaced at a new count lost "check failed", and its job could then answer "nothing to change".
- A merge whose recording failed, recorded after a later merge that tells no one and touched the same module: its
  change was already in the store's rows, so no part read as changed and its users were never told. A merge made
  outside the tool and never recorded had the same effect.
- Stored interface records cannot tell the same thing written differently (a renamed type parameter) from a change
  (tool/lib/notice/notice.mjs:274-279; means.mjs:1110; iface.mjs:140-152), nor carry a job's "same" record.

Held under attack: a job opened, or a check session's request or result, landing between the tool's read and its
write; a row replaced while a test holds it; the same merge recorded twice; the freeze and check sessions; the drop;
the fill with seven open jobs.

## Third draft (commit 0d97f15): two faults by the first auditor, seven by the second; all correctable

The first auditor: everything earlier closed; nothing stored without a reader or deleter; all eight of the gate
lane's rules met once two faults are corrected: `p4 test`'s take-in-again stalled behind a merge not yet recorded,
and two sentences about a version move were left false.

The second auditor: a push could still land between the tool's read of users and its write; a new purposes list, or
the fill, could begin sending notices with no full round; a merge recorded after the purpose advanced was recorded
under the wrong purpose; the drop as designed did not match the tool's drop (a pull request into the tranche branch
that keeps its module list and requirements, commands.mjs:407-414) and would have re-recorded the dropped tranche; a
tranche merged into main would have been recorded by the next tranche's first merge as one merge changing every
module; the fill set no commit for the rows; `p4 test` could loop. Held: a repeated advance; whole-module notices on
open jobs; frozen modules across a round; a merge found already merged while the stop stands; main taken into the
tranche; one merge commit for each pull request (github.mjs:64).

## Fourth draft (commit 057b257): two faults and one sentence, by the second auditor; corrected

After a drop a requirement the tranche had marked met stayed marked met in the kept requirements file though its
code was gone; a tranche merged into main, compared with main, missed an urgent fix on main that the tranche had
never taken in; the push's rows and the commit it took in had to be one request. Everything else from all four
passes closed.

**Asked whether in four passes it found any real conflict between two of the owner's requirements that no design
could satisfy, the second auditor answered: no.** Each such case has a reading or a stated departure that satisfies
both, with the owner choosing: 8 and 10 against 9's "starts at once"; 19 against his decision on no-notice purposes;
2 against 24; 35 against 11 and 23. The conflicts the design lists are between a requirement and the document's own
model text.

## Fifth draft (commit cbd68b9): the two auditors' findings all closed; a fresh auditor found seven more

Both auditors confirmed every finding of theirs closed. A third worker, given no earlier draft, walked one ordinary
day and the hard cases. Seven faults that would do harm, each correctable in about a line: a told module that also
had a requirement or a flaw had its tests run twice (check session, then job); a check session could pass a module
on a checkout older than the change it was told of; `merge` applied its refusals before recording a merge the store
had not seen, so a job could merge on a pass older than a notice; a version move left open jobs' branch rows in the
old form; a check session that ended normally kept its row and so its slot; the tranche's merge into main, with a
main merge not taken in, was recorded twice over; a told working job was made to test twice. It found no conflict
between two requirements beyond those already listed, and no earlier finding returned but the rows in two forms.

## Sixth draft (commits 7b001e7, 6e5d012): the fresh auditor's seven closed; a second fresh auditor found two more

The first fresh auditor: all seven closed, nothing returned; one new fault in a correction (after a drop, a later fix
on main told to no one) and a check session left holding a module while a merge was unrecorded; corrected.

A second worker with no earlier view walked civicsmith's own path (the fill under a no-notice purpose, the
refactoring round, the advance and the full round, ordinary rounds, a drop). Two faults that would do harm: a drop
after the fill found no merge rows for the tranche's conversions and left unconverted code counted as converted;
check sessions kept the slots, so a module that needed a job waited behind every later module's check. Gaps: the
freeze would have pushed most of a full round's checks into later rounds; the step beginning a full round named no
told jobs; the fill did not say how a job row's work, kind and last run were filled; no act wrote a replacement
session on a dead job's row. And one matter of honesty: the design follows the reference document on who is told
where two recorded decisions say otherwise (the type check of told modules, 7 December; "accepting more tells"),
without having said so. No conflict of class (ii) found.

## Seventh draft (commit 7524ab5): the second fresh auditor's nine closed; two more in the corrections

A frozen module whose check failed counted as "an earlier module waiting for a job" and so stopped every later
check; the fill's conversion merge rows, if given the present round, would have frozen every module. Both corrected
in a line each (the eighth draft). The same auditor then confirmed both closed and nothing else broken, with the
verdict "a working design, ready to show the owner with sections 1 and 12 for his eye".

## What the passes show

Ten passes by four auditors. The count of faults that would do harm fell with each pass of the same auditor, and
each auditor who had seen no earlier draft still found some (seven, then two). Every one was correctable in a line
or two without adding a test, gate or stored row beyond those admitted. No auditor found a conflict between two of
the owner's requirements that no design could satisfy. Each of the four auditors' last word on the text it last read was that
it works once its last findings were corrected, and each of those was. The first three auditors did not read the
corrections made after their last pass; only the fourth read the final text.
