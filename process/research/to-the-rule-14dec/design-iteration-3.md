# The store and the notice: the third iteration of the design (14 Dec 2026)

PROCESS #92's record. **A design only; no code is changed by it.** It replaces `design-iteration-2.md`, answers the
twelve findings of `design-iteration-2-audit.md` and the findings of two audits of its own first draft
(`design-iteration-3-audits.md`), and carries the owner's decision of 14 December
(`process/decisions/no-notice-rounds.md`). "The document" is his reference document
(`process/build-management-design.md`, draft pull request 849); requirement numbers are its.

The one idea the earlier iterations lacked: **what a merge changed is read from the merged code itself, at the
merge.** Everything worked out earlier (at a push) is used only to warn and to tell open jobs; nothing worked out
earlier is ever made the record.

## 1. Where this design departs from the document

Each is a place where the document, taken literally, cannot be built as written or contradicts itself; section 9
gives the reason, and says which are conflicts inside the document.

1. **The store keeps a row for each unmet requirement that is in scope** (module and number). The document says the
   store "holds nothing of" requirements.
2. **Work is also handed out when nothing is running, and when a check session ends.** Requirement 10 says a slot is
   refilled after a merge only.
3. **Merge rows and flaw rows are kept until the tranche ends**, not the round.
4. **The tool compares the changed modules' code, before and after, at the merge**, taking about a minute at
   civicsmith's size, not seconds. The document has the notice "worked out at the push".
5. **A module's count of failed runs is kept until its job merges**, not until the job closes.
6. **Two cells are stored that the document does not name:** the count of merges, and the shared commit the store's
   rows describe.
7. **"A passing test run is recorded at the module's current code" is not stored;** it holds by how code can change,
   and does not hold for a module whose files a conversion's merge or a merge under a no-notice purpose changed, or
   after a drop (requirements 22 and 24, and his decision, say those tell no one).
8. **A ready job that is told is tested in its own session, on ARCH's message,** not by the tool first.
9. **A check's pass is not kept as a row.** The document counts a test run as a fact of an act; here the pass is the
   deletion of the notice rows it covered, in the same step.
10. **Two decisions recorded earlier are replaced by his later words.** Who is told follows requirement 24 and his
    comment of 14 December on the design page: only a change to the interface of something already offered tells; an
    addition tells no one; a type error inside an item's code tells no one; and the tool no longer type-checks a told
    module to spare it. The record still holds the type check (7 December) and "accepting more tells"
    (`process/decisions/who-is-told.md`). Nothing is asked of him on the rule; the record is to be brought to it.

## 2. What the store keeps

A change replaces the row. Every table names its reader and its deleter. Nothing else is stored.

| Table | One row is | Read for (requirement) | Deleted |
|---|---|---|---|
| modules | a module in the list: its place in the order; converted or not; how many of its own runs have failed since its last pass | the plan (2), the freeze (3), the design question (7) | by the merge step of the merge that takes it off the list |
| uses | "module A uses this part of item X of provider B, at this file and line", for A's current code, or for A's open job's branch | who is told (23); related tests (25); direct providers (18) | current rows: replaced by the merge step of a merge that changes A; branch rows: replaced at each push, deleted at the job's merge or close; all of A's when A leaves the list |
| interface | what a module offers, item by item and part by part, for its current code, or for its open job's branch | preflight: what a merge of a branch would change, shown to the job and ARCH before it merges (the document's push step) | as uses |
| jobs | an open job: module, pull request, session, kind, the work handed out, ready or not, block and its cause, meanings and "same" items declared, its last run (commit, pass or fail, the notice rows it covered) | the plan (2), slots (8), merge order (18, 20), the merge (19), progress shown (44) | by its merge step; at its close |
| notices | "module A has not dealt with this": the change to a part of item X of provider B, or "the whole module"; with the merge count, one line saying what changed, the check session that holds it if one does, and whether a check of it failed | the merge (19); the plan (2); related tests (25) | by a pass that covered that row at that count; by the job's record, naming the row, that nothing need change (not where a check failed); when A leaves the list |
| requirements | an unmet requirement in scope: module and number | the plan (2) | by the merge step, when the merged file marks it met or no longer has it; when the scope leaves it out; when the module leaves the list |
| flaws | a flaw in a module, found by a walk or reported by a job: the words; times handed back; open, fixed (by which merge), or set aside by ARCH | the plan (2); the design question (7); the tranche's report (22) | one fixed or set aside: when the tranche ends merged; any: when the module leaves the list |
| merges | a merge of this tranche: pull request, merge commit, module if a job's, kind, its count, its round | a repeated merge (33); the freeze (3); the round's account and the tranche's report (46); "what happened" (45); a drop (22) | when the tranche ends, after its report |
| conversion reports | what a conversion changed, for ARCH | ARCH, through the tool | when ARCH has taken it |
| round | the tranche, the round's number and scope, the walks open and whether each is without flaws | the plan (2, 3, 6); slots (8) | replaced |
| purposes | the ordered purposes, each with its kind, its focus, whether it sends notices; which is current | the plan (2, 4, 5); the merge step | replaced when a new list is set |
| settings | the stop and a scheduled stop; the slot number; ARCH's reserve of GitHub writes; the count of merges; the shared commit the rows describe | 26, 27, 8, 38, 19 and 33, the merge | replaced; one row each |
| records | a shared-state record: roles, lanes, wakes, standing notes, a handover | the way back (41); the roles shown (43) | a lane's handover when the lane ends; a standing note when what ends it happens; the rest replaced |
| sessions | a live session: its role, who started it | slots for walks and check sessions (8); the roles shown (43); a dead session (41) | when the session is archived; a check session's when the store answers it that no module waits |
| write leases | one GitHub write in the last hour | the allowance (38) | by the next request for a lease, once older than the hour |

**Calculated when read, never stored:** a module's state; the slots in use; the frozen frontier (the highest place in
the order among the jobs merged this round); the order in which ready jobs merge; what is owed; the plan; who would
be told; the dashboard.

**A module is settled** when it is converted and has no requirement row, no notice row, no open flaw row and no open
job. Of requirement 2's six conditions that leaves "a passing test run is recorded at the module's current code". It
is not stored. It holds because a module's files change only by its own job's merge, which needs a pass (19), or by
another merge, which writes the module a whole-module notice (section 3). It does not hold where that other merge
tells no one: a conversion's, a drop, or one under a purpose that sends no notices. The full round that follows the
no-notice purposes gives every module a whole-module notice.

**The count of merges** is requirement 33's count: a notice row carries it so that a later change to the same part
is a different row from the one a test already covered. One cell, raised by each merge, for the life of the store.

**The shared commit the rows describe** is the merge commit last recorded. The merge step needs it to record the
shared code's merges in the order they happened, each compared with the one before (section 3). One cell, replaced
by each merge.

**The module's count of failed runs** is requirement 7's "third failed run", which outlives the job that failed. A
job's failed run raises it; a run the job then records as a provider's fault is taken off; the module's job's merge,
or ARCH settling the design question, sets it to none.

**The requirement rows are a cache** under his rule of 14 December. Source of truth: the requirements files in
GitHub. Why a copy: the plan must know which modules have requirement work, and requirement 2 needs "every in-scope
requirement … is met", without reading 203 files each time. Kept consistent: a requirements file changes on the
shared code only by a merge, and every merge's step replaces the rows of each module whose file the merge changed, as
the file stands at that merge commit; a change of scope replaces all rows from the shared code as it then stands. Cleared: a row goes when its requirement
is met. A requirement is work while its file marks it unmet; one reworded while marked met is not work until ARCH
marks it unmet.

## 3. The path of one change

**Hand-out.** The tool calculates the plan from the store alone: the earliest module with work, within the slots,
unless the stop stands (2, 8, 9, 26). ARCH opens the job: GitHub gets the branch and pull request, the store the
job's row with the work handed out (the module's requirement rows by number, its open flaws, its notice rows; the job
reads a requirement's words in its own checkout). Work is handed out after a merge, when a check session ends, and
whenever nothing is running; a round's opening is the first such moment. No job is opened on a module a check
session holds. A dead job is replaced from its branch (41): the new session is written on the job's row.

**Push.** Through the tool. For the job's own module it works out, from the branch's code, the uses rows and the
interface rows, and replaces that job's branch rows where they differ. They are used for two things only: preflight
(the tool shows the job and ARCH what a merge of this branch would change and whom it would tell; a warning, which
may name a change that is only a different way of writing the same thing), and telling this job when a provider it
uses changes. `p4 check` refuses a use of a later module (1), as today.

**Test.** `p4 test` reads the module's notice rows, then takes in the newest shared code and pushes; the push sends
its rows and the shared commit it took in as one request, and the store compares that commit with the one its rows
describe in the same step. Where the store's rows describe a newer commit, the command takes in again, so every
merge after its push sees this branch's rows. Where the shared code holds a merge the store has not recorded, the
command stops and says which, for ARCH to record with `merge` (32). It then runs the
tests once in the job's own session: the whole module, or the related tests found from the job's branch uses rows and
those notice rows (12, 13). It records the run on the job's row, naming the notice rows it covered with their counts.
A pass deletes exactly those rows, where their counts are unchanged. The tool gives GitHub pass or fail for that
commit (14). A push that changes only the process version carries the pass to the new commit (15).

**Merge.** The command reads the pull request from GitHub: its head, and whether it is already merged.
- *Not yet merged.* It first records any merge of the shared code the store has not recorded (below), so that the
  refusals read a store that is up to date. It then refuses, from the store, where the stop stands (26), for any pull request; and for a job's,
  where a notice row waits for its module (19), or a job is open on a module this one directly uses, by its branch
  uses rows (18). These are the document's own refusals; the tool adds none. It asks GitHub to merge that head;
  GitHub's required check passes only where the pass is on the head (14).
- *Merged (now, or found already merged, by anyone).* The tool fetches the shared code and records, oldest first,
  every merge on the shared branch after the commit the store's rows describe, this one last. For each: the modules
  it changed are those whose files differ between that merge commit and the commit the store's rows describe (the
  merge recorded before it), and those whose entry in the module list changed. The tool compares those modules' code before and after, as it does today, to get the
  changed parts (24: a part removed, narrowed or with a required member added is a change; an addition, a widening,
  the same thing written differently, or a type error inside an item's code is not; a meaning the job declared or ARCH names is a change of that item; an
  item the job declared the same is not); works out their uses rows and interface rows at that merge commit; reads,
  at that commit, the requirements file of each
  module whose file changed, and the module list if changed. It sends this in one request for each merge.

The store's one step, for each request:
1. the commit the rows describe is already that merge commit or a later one: answered "already recorded";
2. the told modules are found here, inside the step, so that no push can land between the finding and the writing:
   the uses rows naming a changed item, in other modules' current rows and in open jobs' branch rows, whose use
   reaches a changed part, and the places that read the module's files by path or start its program, which hear
   of any change to its files (23). One notice row for each told module and part, at the new count, replacing a row for
   the same part and keeping its "check failed". A module whose own files the merge changed, where it is not that module's job's merge, gets a
   whole-module notice. A whole-module notice replaces the module's other notice rows, keeping "check failed" if any had it, and a module that has one gets
   no part rows: when it is told again its whole-module row is replaced at the new count. A conversion's merge, a
   drop, and a merge recorded while the current purpose sends no notices write no notice rows (22, 24, his decision);
3. the changed modules' uses and interface rows are replaced by those sent; a job's branch rows are deleted;
4. the module rows and the requirement rows of the modules named are brought to what was sent; each flaw the job
   was handed is marked fixed by this merge;
5. the merge row is written, the count raised and the commit the rows describe set; for a job, its row is deleted
   and its module's count of failed runs set to none.
The answer names the open jobs told, and the open jobs whose module's requirements changed, for ARCH to message.
Nothing is started.

So the store's rows always describe one commit of the shared code, and move forward one merge at a time. A merge
whose recording failed, or one made outside the tool, is recorded in its place by the next `merge`, before that one.
A pull request closed outside the tool is recorded by `close`, which finds it closed.

**Told.**
- *The module has an open job, working or ready.* ARCH messages it. A working job takes the rows in at its one
  `p4 test`, when its work is done (12); a ready job runs `p4 test` now (above). A pass leaves a ready
  job ready; a fail gives it the change to make. A job with nothing to change records that, naming the rows; they are
  deleted with no test. A whole-module notice, and a notice whose check failed, cannot be answered that way.
- *The module has no open job.* Its notice rows put it in the plan at its place in the order; a told module earlier
  than the latest running job starts at once, unless frozen (9), as today. Where it has other work too (it is unconverted, or
  has a requirement row or an open flaw that the current purpose allows), it gets a job, which is handed the notice rows with the rest and tests once. Where notices
  are its only work, it is given to a check session: a light session, with the product installed, that reads one
  short starting text; ARCH starts one at a hand-out where such a module waits and a slot is free. It asks the tool
  for a module to check. The store, in one step and not while the stop stands, gives it the earliest told module
  whose only work is notices, that has no open job and is held by no check session, and writes the session on that
  module's notice rows; where an earlier module waits for a job it can be given now (not frozen, the stop not standing) it answers "none", so the session ends and its slot
  goes to that module (9). A frozen module is checked too: a check changes no code, so it cannot reopen a round; the
  job a failed check makes waits, as the freeze requires (3). The session then takes in the newest shared code, as `p4 test` does (again
  where the store's rows describe a newer commit; where a merge is not yet recorded it says which, for ARCH to
  record, and then takes in again), and runs the related
  tests once (the whole module's for a whole-module notice). A pass deletes the rows it covered, at their counts;
  nothing is recorded and nothing is written in GitHub. A fail marks those rows "check failed"; the module then
  needs a job, which is handed those rows as its work. The session asks again; when the store answers that none
  waits it deletes the session's row, and the session ends.
- A check session that dies is archived by ARCH like any dead session (41); archiving takes its name off the rows it
  held, and they wait again. A row replaced at a new count while a session held it waits again too.

**A full round** begins whenever the current purpose becomes one that sends notices after one that sent none,
however it became current (an advance, a new list, the fill): that step writes one whole-module notice for every
converted module. A module with a requirement or an open flaw gets a job that takes the notice with it; the others
are checked. Nothing marks it and nothing can leave it out. Advancing the purpose, or setting a new list, first
records any merge of the shared code not yet recorded, so each merge is recorded under the purpose it was made in. Merges in it tell as above. The step's answer names the open jobs it told, for ARCH to message, as a merge's does. The purposes before it (conversion, fixes, refactoring) send no notices.

**Round end.** ARCH judges it (4). Nothing is deleted. **Tranche end, merged.** After the report, the tranche's
merge into main is recorded alone, as one merge, compared with the commit the rows describe, which is the tranche's
tip; whatever main held that the tranche had not taken in (an urgent fix) is read through it and told; where main
held nothing more, nothing differs and no one is told. The commit the rows describe becomes main's merge commit; the
merge rows and the flaw rows fixed or set aside are deleted. **A tranche opens** from main: its starting commit is
recorded the same way against the commit the rows describe; after a merged tranche nothing differs unless main has moved; whatever differs is read and told as for any merge
(after a drop the rows already describe main's code as it was, so only main's later changes differ). **A drop**
(22), after the report, is the merge of the drop's pull request into the tranche branch, as today; it is recorded
like any merge, from its own commit, so the rows of every module it changes are worked out again and the
requirement rows and module rows read again there. The drop's pull request, as the tool makes it, marks unmet every
requirement the tranche had marked met that main does not hold as met (one the tranche itself added among them), so
the files stay true of the code and the rows follow them. It writes no notice and runs no test. Its step also marks
unconverted each module a merge row of the tranche converted, marks open again each flaw the tranche fixed, closes
the tranche's jobs, and deletes its notices and merge rows, its own among them.

**A version move that changes how the tool reads code** reads every module's uses and interface rows again from the
shared code, and each open job's branch rows from its head, with the fill's reading (section 6), so the store's rows are never in two forms.

## 4. Every message, and how a repeat is known

A repeat is the same command sending again before it returns. It is known by the row it would change (33):
open a job (its row exists; or a merge row holds that pull request); push (rows equal); a run (the job's last run
holds that commit); ready, block, unblock, a declared meaning (the cell holds it); nothing to change (the rows it
names are gone); merge (the merge commit, step 1); close (no row); a check session's request (it holds a module with
no result yet: the same module is given); a check's result (the rows it names, at their counts); a flaw (module and
words); purposes set (equal list); advance the purpose (it names the purpose it leaves, which is no longer current);
stop, slots, scope, records (equal value); archive a session (no row). A message about a job that has no row and is
not an opening is refused, saying the job has ended.

## 5. Where GitHub and the store hold the same thing

| Held in both | Source of truth | Why the copy | Kept consistent by | Cleared |
|---|---|---|---|---|
| What each module uses and offers | the code in GitHub | "who uses this" answered without reading code | the merge step, from the code at each merge commit; a job's branch rows at each push | when the use or item goes; the module leaves |
| The module list | GitHub's file | the plan must not read GitHub each time | the merge step of a merge that changes it | when the module leaves the list |
| Unmet in-scope requirements | GitHub's requirements files | section 2 | the merge step, from the tip; a change of scope | when the requirement is met |
| Pass or fail of a commit | the store's record of the run | GitHub's required check runs on GitHub | the same command writes both, for that commit | belongs to the commit; never read back |
| Ready | the store's row | the owner sees draft or ready on GitHub | the same command | with the pull request |

In the store alone, no longer written to GitHub: the detail of a run, a job's work and block, its own record, declared
meanings, conversion reports, walk findings, the walk's copy of the round. The tool reads no check run back.
Process4's own repository has no store; its three records stay on its GitHub issue and that code stays.

## 6. Moving civicsmith: the fill

Once. Before the stop: ARCH writes, as a requirement in the module's file, each change he has placed on a module as a
"meaning" entry. Then, with the stop standing and no session of civicsmith working, in one session of ARCH:

1. *With the present tool:* the records, the flaws in the waiting-work record, and every module's uses data are read
   out of the old store.
2. *civicsmith moves to the new version*, its settings naming a new, empty store.
3. *The fill*, before anything reads the new store: the module rows from the module list; converted, with a merge
   row for each conversion the open tranche merged (a drop reads them), each carrying the round it merged in, so
   none counts toward the present round's freeze or account, and the open job pull requests with their
   kind, the work handed out and their last run, read from GitHub this once (37); every module's uses rows loaded
   from step 1's files and its interface rows worked out from the code at the tip, and each open job's branch rows
   from its head; requirement rows from the
   files at the tip; flaw rows and the other records from step 1; the round, purposes, slots and stop entered by
   ARCH; the commit the rows describe set to the tip read. No notice is carried: the full round's whole-module notices
   cover every module (his decision), and the fill begins one if the purpose it enters sends notices.
4. *The old store is deleted whole* as the fill's last step.

The uses rows are copied from the old store, as he said (14 December: "wouldn't it be more efficient to copy
uses/interfaces data from the store than it would be to re-parse it from source files?"): the old tool writes them
out in step 1, and the fill loads them, leaving out the lines that name no module. The interface rows are read from
the code, because the old store does not hold them part by part. The loader of the old form is used this once and
deleted from the tool afterwards.

Lost: the old store's history of ended jobs and sessions, its notices, each module's count of failed runs, which
flaws the open tranche has fixed, and its list of the owner's words (those are in the decision record).

## 7. Added by this design, and removed

**Added:** the check session (a kind of session and its short starting text); the fill (its reading of every
module's rows stays, for a version move that changes the reading; its reads of the old store and of GitHub are used
once, then deleted from the tool); the count of merges; the shared commit the rows describe; the module's count of
failed runs; the requirement rows; "sends no notices" on a purpose; the whole-module notice; on a notice row, the check session that holds it
and "check failed"; a flaw's state; hand-out when nothing is running and when a check session ends; ARCH messaging a told ready job; the tool, in the drop's pull
request it already makes, marking unmet the requirements the tranche had marked met; the drop's step undoing the
tranche's conversions and fixed flaws; a tranche's opening and its merge into main recorded as a merge is. No test, gate,
review, stop, measurement, log, history or backup, and nothing for a failure.

**Removed** from what runs today: the log's remains; every stored state the document says is calculated, and the
machine that moves it; the sweep runner, its lock and "untried"; `notify` and its separate working-out (the merge
does it); the type check of told modules; telling "to be safe"; waiting on indirect providers; times as order; the test record, job block,
job record, meaning comment and conversion report on GitHub; the reads of check runs; `next-job`'s rebuilding from
pull requests; the waiting-work record; `state convert`, `state import`, `state export`, `uses migrate`, `uses
verify`, `state empty-log`, `notice migrate`; the old set code; the code for a product without a store, but for
Process4's own three records.

## 8. The findings of the audits, each answered

*Of the second iteration (design-iteration-2-audit.md):* 1 requirement rows, from the tip, at every merge and
scope change (sections 2, 3); 2 the purposes and the full round are here; 3 the fill carries flaws and open jobs and
keeps no copy; 4 the check session's modules are on the notice rows, one step gives a module to one session, a dead
one's rows wait again; 5 merge rows live to the tranche's end; 6 a merge is known by its merge commit, whoever opened
or merged it; 7 current rows are worked out from the code at each merge commit, in order; 8 "a pass stands" is not stored; 9 the
module's count; 10 no refusal beyond the document's; 11 and 12 stated as departures or caches with their phase.

*Of this iteration's first draft (design-iteration-3-audits.md):* a check session never takes a module with an open
job, a frozen one, or any while the stop stands; a whole-module notice told again is replaced at the new count, so a
pass on older code does not delete it; a pass and "nothing to change" delete only the rows they name, at their counts;
rows are never taken from a branch into the record; merges are recorded in the order they happened, each from its own commit; no "newest number": a
merge is known by its commit, so a pull request opened outside the tool is recorded like any other; no runs table,
so no run row is left behind; a job made from a failed check cannot answer "nothing to change"; the drop reads
everything again from main and reopens the flaws the tranche fixed; requirements are written before the stop; an
open job carried through the fill has its branch rows; a closed pull request is recorded by `close`; told modules
keep their place in the order.

*Of its second draft:* the stop holds every merge and opening; a version move that changes the reading reads all
rows again; conversions and drops are named in departure 7; `p4 test` takes in again until its branch holds the
commit the store's rows describe, so a use added on a branch cannot slip between a provider's merge and its own
test; the full round follows the no-notice purposes by itself, with no mark to forget; a replaced row keeps "check
failed"; merges are recorded oldest first, so one recorded late or made outside the tool cannot be skipped or hide
another's change; the code of both sides is compared, as today, so the same thing written differently tells no one.

*Of its third draft:* the told modules are found inside the store's step; a full round begins however the purpose
changes; merges are recorded before the purpose changes; a drop and a tranche's merge into main are recorded as
merges from their own commits; the fill sets the commit the rows describe; `p4 test` stops, saying
so, where a merge is not yet recorded.

*Of its fifth draft, by an auditor who had seen no earlier one:* a told module with other work gets a job that takes
the notice, so its tests run once, and no job opens on a module being checked; a check session takes in the newest
shared code for each module it is given; `merge` records what is unrecorded before it refuses or merges; a version
move re-reads open jobs' branch rows; a check session's row goes when it ends; the tranche's merge into main is
recorded alone, and a tranche's opening the same way; a working job tests once, at the end of its work.

*Of its sixth draft, by a second auditor who had seen no earlier one, walking civicsmith's own path:* the fill
writes the open tranche's conversion merge rows, so a drop after it undoes them; a check session yields to an earlier
module that waits for a job, and the slot it leaves is handed out; frozen modules are checked; the step that begins
a full round names the open jobs it told; the fill reads the open jobs' kind, work and last run; a dead job's
replacement is written on its row; the drop deletes its own merge row; the two recorded decisions the document
departs from are named.

*Of its seventh draft:* a check session yields only to an earlier module that can be given a job now; the fill's
conversion merge rows carry their own rounds.

*Of its fourth draft:* the drop's pull request marks unmet what the tranche had marked met and main does not; every merge, the tranche's merge into main
among them, is compared with the commit the rows describe, so a change on main the tranche never took in is read and
told; a push's rows and the commit it took in are one request.

## 9. Why each departure of section 1 is needed

1. *A conflict inside the document.* Requirement 2 needs "every in-scope requirement of the module is met" from the
   records, and the document's step says nothing is read back from GitHub; with nothing of requirements in the store,
   neither can hold.
2. *A conflict inside the document.* Requirement 3 says every round ends, and 4 that it ends when ARCH judges its
   condition met; with every open job closed or blocked no merge can come, so "after a merge" alone (10) hands out
   nothing and the condition can never be met. A check session merges nothing, so the slot it leaves would wait for
   some other merge while requirement 9 gives it to the earliest module with work.
3. *A conflict inside the document.* Requirement 46's tranche report, 45's "what happened" and 22's flaws named read
   rows that "a round's records [deleted] when the round ends" would have removed.
4. What a push works out is true of the shared code as it stood then; by the merge the shared code has usually moved
   (other jobs merged first). Both earlier builds that kept the push's answer lost or repeated notices. And telling a
   narrowing from a widening, or from the same thing written differently, needs the code of both sides and the type
   checker (tool/lib/notice/notice.mjs:165-176, 331-357); stored rows alone tell too many. The cost is the
   tool's comparison of the changed modules at each merge: on civicsmith today, 46 seconds for the changed items and
   13 for writing the code out, against 302 for the whole of today's run.
5. *A conflict inside the document.* Requirement 7 counts a module's failed runs; "a job's … failed runs [deleted]
   when it merges or closes" would restart the count at a close.
6. Requirement 33 asks for counts. The commit the rows describe is what lets a merge whose recording failed, or
   one made outside the tool, be recorded in its place, with nothing compared and nothing repaired (35).
7. Storing it would be a second fact that could disagree with what it is calculated from; and his decision of 14
   December suspends it during no-notice purposes in any case.
8. A choice, not a necessity. A check session could test a ready job's branch merged with the newest code, as the
   document says; it would then need the branch's head held and compared so that a pass is not applied to a branch
   that has moved. Testing in the job's own session needs nothing more than `p4 test`. Section 12 puts it to him.

9. Keeping the pass as a row would be a row with no reader: nothing asks whether a module with no notice was once
   checked.
10. The document and the decision record disagree; his words of 14 December are the later.

## 10. Requirements this design leaves as they are today

1 (`p4 check`), 5 (the purpose's kind allows a provider's fix and a conversion's own failing test), 6, 8 and 9
(slots and the order, as today, with check sessions counted as running), 12, 13, 15-17, 20 (ready jobs merge earliest
in the order first), 26-30, 32, 38-44. Walks, the install and update before a
release and the account switch are not changed; a version move changes only as section 3 says. The document's measures are calculated from the
rows while they are there; nothing is kept for them.

## 11. Weighed at civicsmith's size (203 modules)

A merge tells a median of 7 modules, 21 at the ninth decile, 40 at most, by the nearest measure on record; a module's
related tests take 40 to 54 seconds. So a merge's told modules are 5 to 35 minutes of tests, spread over the check
sessions the slots allow. A full round is at most 203 whole-module runs (fewer, since a module with other work is tested by its job): not
timed; at one to three minutes each, three to ten hours of tests, shared among the slots with the round's jobs. A merge adds the tool's comparison of the changed modules, about a
minute (section 9, point 4), and its working-out of those modules' uses and interface rows, which is not timed. A change of scope reads 203 requirements files in the tool's own checkout. Not known: what a check
session's start costs; how long the fill's reading of all modules takes; whether one call deletes a 9 GB store.

## 12. For the owner to rule

- Whether a module may count as settled though its files, or a provider it uses, changed untested by a conversion's
  merge, a drop or a merge under a no-notice purpose (requirements 22 and 24 and his decision of 14 December imply
  yes; the full round ends it for the no-notice purposes).
- Whether a flaw ARCH sets aside as not fixable in this tranche stops being work (here: yes; requirement 22 names
  it in the tranche's report).
- Whether about a minute of the tool's work inside each merge is acceptable (section 9, point 4).
- Whether a ready job that is told is tested in its own session on ARCH's message (here), or by a check session on
  its branch first, as the document says (section 9, point 8).
- Whether a requirement reworded while still marked met is work. Here it is not, until ARCH marks it unmet; the
  document's step says a module "has work when a merge record names a change to its requirements".
- Whether recording, at each merge, the earlier merges of the shared code not yet recorded is within requirement 35
  ("nothing routinely compares the data store with GitHub"). Here it is read as recording facts in order, not
  comparing.
- Whether the tool may write those "unmet" marks into the requirements files in a drop's pull request (the document
  has requirements written by hand by ARCH); otherwise ARCH writes them there himself.
- Whether the module rows, which live as long as the module is in the list, count as a cache "cleared when the phase
  … finishes".
- Whether check sessions count within the slots; requirement 8 names jobs and walks (here: yes).
- Whether a frozen module may be checked (here: yes, since a check changes no code; without it most of a full round's
  checks would wait for later rounds, because one late merge freezes every module before it).

Of these, two ask him to accept something other than his document's own text: the ready job tested in its own
session, and the requirement reworded while marked met. If he does not wish to revisit either, the document stands
and the design follows it.

**His answers (14 December 2026, typed in PROCESS #92's session, unmarked, exactly),** given in the order of his
design page's list: (1) a minute of the tool's work inside each merge; (2) a told ready job tested in its own
session; (3) a module counted settled though untested after a conversion's merge, a drop or a no-notice round; (4) a
frozen module may be checked; (5) check sessions count within the slots; (6) a flaw set aside stops being work; (7)
a requirement reworded while marked met; (8) the tool marking requirements unmet in a drop; (9) recording earlier
unrecorded merges at each merge.

"1. agreed 2. agreed 3. agreed 4. agreed 5. agreed 6. agreed 7. even a reworded requirement can remain met - as long
is really is still met 8. Explain 9. agreed"

So the design stands on 1 to 7 and 9 (on 7: a reworded requirement stays met while it really is still met; it is
work only when ARCH marks it unmet). Point 8 was explained to him (the drop keeps the
tranche's requirements files, so the "met" marks of work the drop removed would be untrue; the tool writes them back
to unmet in the pull request it already makes), and he answered, unmarked, exactly: "8. agreed". The module rows as a
cache was not on his page's list.

## 13. The eight rules of the gate lane, walked

1. *Everything justified.* Section 2 gives each table's reader by requirement; section 7 lists what is added.
2. *Nothing stored without an end.* Section 2's last column. Two cells and one count live as long as the store or
   the module (sections 1 and 2 say why). No log, history or backup; nothing against the store's loss.
3. *No extra tests or stops.* A told module's tests are requirement 25's, run once. The merge's refusals are 18, 19
   and 26. No gate, review or stop is added.
4. *No useless measurements.* None is added.
5. *No handling of unmeasured failures.* Nothing is added for a failure. The commit the rows describe is needed for
   merges made outside the tool and for `p4 test`'s take-in; it also means a merge whose recording failed is
   recorded by the next `merge`'s ordinary step.
6. *Real size.* Section 11.
7. *Fixes come to the owner.* Section 7's additions and sections 1 and 12 are for him.
8. *No old problem returns.* Each audit of each draft re-checked the findings of every earlier one
   (`design-iteration-2-audit.md`, `design-iteration-3-audits.md`), and the second audit's three recreated cases.
