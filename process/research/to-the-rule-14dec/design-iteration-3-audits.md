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
