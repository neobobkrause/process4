# The store and the notice: the third iteration of the design (14 Dec 2026)

PROCESS #92's record. **A design only; no code is changed by it.** It replaces `design-iteration-2.md`, answers the
twelve findings of `design-iteration-2-audit.md` together, and carries the owner's decision of 14 December
(`process/decisions/no-notice-rounds.md`). "The document" is his reference document
(`process/build-management-design.md`, draft pull request 849); requirement numbers are its.

## 1. Where this design departs from the document

Each is a place where the document, taken literally, cannot be built as written or contradicts itself. Section 9
says why for each.

1. **The store keeps a copy of each unmet requirement that is in scope** (module, number, a digest of its words).
   The document says the store "holds nothing of" requirements.
2. **Work is also handed out when nothing is running.** Requirement 10 says a slot is refilled after a merge only.
3. **Merge rows and conversion reports are kept until the tranche ends**, not the round.
4. **What changed is found in the store's merge step from rows, not kept from the push.**
5. **A told module's tests run only in a session:** its open job, or a check session.
6. **A module's failed runs are kept until its job merges**, not until the job closes.
7. **Two single numbers are stored** that the document does not name: the count of merges and the newest pull
   request's number. (He said of them, unmarked: "I don't have a problem with the 3 unnamed things you're suggesting";
   the third, "a pass stands", is no longer needed: section 2.)

## 2. What the store keeps

A change replaces the row. Every table names its reader and its deleter. Nothing else is stored.

| Table | One row is | Read for (requirement) | Deleted |
|---|---|---|---|
| modules | a module in the list: its place in the order; converted or not | the plan (2), the order (1), the freeze (3) | by the merge step of the merge that takes it off the list |
| uses | "module A uses part P of item X of provider B, at this file and line", for A's current code or for one open pull request's branch | who is told (23); related tests (25); direct providers (18) | rows that differ are replaced at a push; the replaced current rows at the merge; branch rows at merge or close; A's rows when A leaves the list |
| interface | one part of one item a module offers, as a digest, for its current code or for one open pull request's branch | what changed (24); preflight | as uses |
| pull requests | an open pull request the tool opened: a job's (module, session, kind, the work handed out, ready or not, block and its cause, meanings declared, head of its last push) or ARCH's own (no module, no session) | the plan (2), slots (8), merge order (18, 20), the merge (19), progress shown (44) | by its merge step; at its close |
| runs | one test run of a module: by a job or by a check session; commit; pass or fail; whose fault (the module's own, or a provider's); the count of merges it had taken in | the merge (19); the third failed run (7); the pass or fail given to GitHub (14); whether a told module needs a job (25) | a module's runs when its job merges, or when ARCH settles its design question |
| notices | "module A has not dealt with this": either the change to part P of item X of provider B, or "the whole module" (a full round; its files changed by a merge not its own job's); with the merge count, one line saying what changed, and the check session that holds it, if one does | the merge (19); the plan (2); related tests (25) | by a recorded pass that had taken that merge in; by the job's record that nothing need change; when A leaves the list |
| requirements | an unmet requirement in scope: module, number, digest of its words | the plan (2) | by the merge step when the merged file marks it met, drops it or rewords it (a new row); when the scope leaves it out; when the module leaves the list |
| flaws | an open flaw in a module, found by a walk or reported by a job: the words, times handed back | the plan (2); the design question (7); the tranche's report (22) | by the merge step of the job whose work it was |
| merges | a merge of this tranche: pull request, module, commit, its count, its round, kind | the freeze (3); the round's account and the tranche's report (46); "what happened" (45); undoing a drop (22) | when the tranche ends, after its report |
| conversion reports | what a conversion changed, for ARCH | ARCH (through the tool) | when the tranche ends |
| round | the tranche, the round's number and scope, the walks open and whether each is without flaws | the plan (2, 3, 6); slots (8) | replaced |
| purposes | the ordered purposes, each with its kind, its focus, whether it sends notices, whether it is a full round; which is current | the plan (2, 4, 5); the merge step | replaced when a new list is set |
| settings | the stop and a scheduled stop; the slot number; ARCH's reserve of GitHub writes; the count of merges; the newest pull request's number | 26, 27, 8, 38, 19, 33 | replaced; one row each |
| records | a shared-state record: roles, lanes, wakes, standing notes, a handover | the way back (41); the roles shown (43) | a lane's handover when the lane ends; a standing note when what ends it happens; the rest replaced |
| sessions | a live session: its role, who started it | slots for walks and check sessions (8); the roles shown (43); a dead session (41) | when the session is archived |
| write leases | one GitHub write in the last hour | the allowance (38) | by the next request for a lease, once older than the hour |

**Calculated when read, never stored:** a module's state (settled, frozen, blocked, ready, being checked); the slots
in use; the frozen frontier (the highest place in the order among this round's merge rows); the order in which ready
jobs merge; what is owed (a session to archive, a job to message); the plan; who would be told; the dashboard; how many
runs of a module failed.

**A module is settled** when it is converted and has no requirement row, no notice row, no flaw row and no open pull
request. That is requirement 2's six conditions: "a passing test run is recorded at the module's current code" holds
by construction, because a module's code changes only by its own job's merge, which needs a pass (19), or by another
merge, which writes it a whole-module notice (section 3). So no "a pass stands" is stored.

**The two numbers.** *The count of merges* is requirement 33's count: every "after" the process needs is "after that
merge" (a pass after a notice; a provider's merge after a block). *The newest pull request's number*: a pull request's
row is deleted at its merge or close, and a message received twice about it must still be recognised (33); GitHub
numbers pull requests upward, so a message about a number not above the newest, with no row, is about an ended one and
changes nothing. Each is one cell, replaced, for the life of the store.

**The requirement rows are a cache** under his rule of 14 December. Source of truth: the requirements files in
GitHub. Why a copy: the plan must say which modules have requirement work without reading 203 files, and requirement 2
needs "every in-scope requirement … is met" from the records. Kept consistent: only a merge changes a requirements
file on the shared code, and every merge's step replaces the rows of each module whose file the merge commit changed,
worked out by the tool from the merged commit itself; a change of scope replaces all of them from the tip. Cleared: a
row goes when its requirement is met.

## 3. The path of one change

**Hand-out.** The tool calculates the plan from the store alone and picks the earliest module with work within the
slots, unless the stop stands (2, 8, 9, 26). ARCH opens the job: GitHub gets the branch and pull request, the store
the pull request's row with the work handed out, which the tool reads for that one module from its requirements
file, its flaw rows and its notice rows. Work is handed out after a merge, and whenever nothing is running (a round's
opening is the first such moment).

**Push.** Through the tool. It works out the uses rows and interface rows of each module whose files the branch
changes, from the branch's code, and rewrites only the rows that differ, under that pull request. It writes the head.
ARCH's own pull requests are pushed the same way.

**Test.** `p4 test` takes in the newest shared code, pushes, runs the tests once in the job's own session, and
records one run row (12, 13). A pass deletes the module's notice rows whose merge the run had taken in. The tool gives
GitHub pass or fail for that commit (14). A push that changes only the process version carries the pass to the new
commit (15).

**Merge.** The command reads the pull request from GitHub: its head, and whether it is already merged.
- *Not yet merged.* It refuses, from the store, where: the stop stands (26); a notice row waits for the job's module
  (19); a job is open on a module this one directly uses (18). The head is not compared by the tool: GitHub's own
  required check passes only where the pass is on the head (14), and `p4 test` pushes the commit it tests, so the
  branch rows are that commit's. It then asks GitHub to merge that head.
- *Merged (now, or found already merged).* It fetches the merge commit and reads from it, against its first parent:
  the modules whose code or tests changed, the requirements files changed (and from each the unmet, in-scope
  requirements), the module list if changed. It sends these with the pull request's number in one request.

The store's one step, for that request:
1. no row for that pull request and its number not above the newest: answered "already recorded", nothing changes;
2. the changed parts: the pull request's branch interface rows against the current ones, where a digest differs or a
   part is gone; an addition gives none (24); a meaning the job declared or ARCH named at the merge counts as a change
   of that item; a conversion's merge, a drop, and any merge under a purpose that sends no notices give none (22, 24,
   the decision of 14 December);
3. the told modules: the uses rows naming a changed part, in other modules' current rows and in open pull requests'
   branch rows; a place that reads the module's files by path or starts its program is told of any change to its
   files; a module whose own files the merge changed, where it is not that module's job's merge, gets a whole-module
   notice; a module that already has a whole-module notice gets no other (nothing is told twice);
4. one notice row for each, replacing a row for the same part;
5. the branch's uses and interface rows become current; the replaced rows are deleted;
6. the module rows, the requirement rows and the flaw rows are brought to what the request carries;
7. the merge row is written and the count raised; the pull request's row is deleted; for a job, its module's runs.
The answer names the open jobs told, for ARCH to message. Nothing is started.

A pull request merged outside the tool is recorded by running `merge` on it: it is found merged, and where it has no
branch rows the tool works them out from the merged code for the modules it changed, there, before the request.

**Told.**
- *The module has an open job, working or ready.* ARCH messages it. It runs `p4 test`: the newest code taken in, the
  related tests (found from its uses rows and the notice rows), one run. A pass deletes the rows and a ready job stays
  ready. A fail gives it the change to make. A job with nothing to change records that; the rows are deleted, no test.
- *The module has no open job.* Its notice rows put it in the plan, ahead of ordinary work (9). A free slot is given
  to a check session: a light session on the newest shared code, with the product installed, that reads one short
  starting text. It asks the tool for a module to check; the store gives it the earliest told module no check
  session holds and writes the session on that module's notice rows; it runs the related tests once (the whole
  module's for a whole-module notice) and records the run. A pass deletes the rows; nothing is written in GitHub. A
  fail leaves the rows and a failed run: the module then needs a job, and gets one at the next hand-out. The session
  asks again until none waits, then ends. Several check sessions may run, one for each free slot.
- A check session that dies is archived by ARCH like any dead session (41); archiving takes its name off the rows
  it held, and they wait again.

**A full round** (the purpose says so). Opening it writes one whole-module notice for every converted module. Check
sessions try them all; only failures and modules with unmet requirements get jobs. A merge in it tells as section 3
says, so a module still waiting to be checked is not told again, and modules already checked or merged are told and
dealt with as the freeze allows (3). The purposes before it (conversion, fixes, refactoring) send no notices.

**Round end.** ARCH judges it (4). Nothing is deleted. **Tranche end.** After the report: the merge rows and
conversion reports are deleted. **A drop** (22): the tool works out again, from main's code, the uses and interface
rows of each module the tranche's merge rows name, marks unconverted each module the tranche converted, closes the
tranche's pull request rows and deletes its notices, runs and merge rows. No test runs and no notice is sent.

## 4. Every message, and how a repeat is known

By the row it would change (33): open a pull request (its number: a row exists, or the number is not above the
newest); push (rows already equal); a run (the pull request or module, and the commit); ready, block, unblock, nothing
to change, a declared meaning (the cell already holds it); merge (step 1 above); close (no row); a check session's
request for a module (it already holds one with no run since: the same module is given); a flaw (module and words);
purposes set (equal list); advance the purpose (it names the purpose it leaves; that one is no longer current); stop,
slots, scope, records (equal value); archive a session (no row).

## 5. The twelve findings, each answered

1. *Unmet requirements.* Rows, not a number: a rewording is a new digest, so a new row; the rows are worked out from
   the merged commit, so a requirement added on the shared code while a job was open is still a row after that job's
   merge and the module still has work; a merge made outside the tool is recorded by `merge` and brings its rows; a
   change of scope replaces all rows from the tip. An open job whose module's requirements a merge changes is named in
   the merge's answer for ARCH to message. A change ARCH wants of a module is a requirement he writes in its file;
   there is no separate "meaning" work.
2. *The no-notice purposes and the full round* are in sections 2 and 3.
3. *The fill* (section 7) carries flaws, open jobs and requirement rows, loses nothing a requirement needs, keeps no
   copy on GitHub, and reads nothing back.
4. *The check session.* The modules it holds are on the notice rows; a second hand-out cannot take the same module
   (the store gives each module to one session, in one step); a dead one is archived and its rows wait again. A
   failed run is a fact of an act, and unlike the "untried" mark every notice row is work from the moment it is written.
5. *The tranche report.* Merge rows live to the tranche's end.
6. *A merge that is not a job's* has its own pull request row and is known by the same number.
7. *Current rows and the merged commit.* A module's own files change outside its job only by another merge, which
   writes it a whole-module notice; its open job must then test again (19), `p4 test` takes the newest code in and
   pushes, and the rows are that commit's. A provider's change that reaches the module's interface reaches it through
   a use, so it is told the same way.
8. *"A pass stands"* is gone (section 2).
9. *Requirement 7.* Runs are kept by module until its job merges; each says whose fault the failure was.
10. *Refusals.* Round end refuses nothing. The tool compares no head. The merge's refusals are the document's own
    (18, 19, 26).
11. *Requirement 10.* Section 1, point 2: a departure, stated as one.
12. *Caches.* The module rows live while the module is in the list, which is the phase that uses them; a requirement
    row goes when its requirement is met.

**The three recreated cases.** (1) A merge found already merged goes straight to the store's step whatever now waits
for its module or whether the stop stands, so a failure after GitHub's merge is ended by running the command again;
nothing is kept for it. A notice written to that module meanwhile stays on the module and is dealt with as for a module
with no open job. (2) Every pull request the tool opens has a row and a number; after its merge or close nothing about
it changes anything. A push after the merge finds no row and fails, saying the pull request has ended. (3) Every
notice row is work at once; a check session's modules are recorded; a dead session's rows wait again; a dead ready job
is replaced from its branch (41) and its replacement is told from the rows.

## 6. Where GitHub and the store hold the same thing

| Held in both | Source of truth | Why the copy | Kept consistent by | Cleared |
|---|---|---|---|---|
| What each module uses and offers | the code in GitHub | "who uses this" answered without reading code | every push through the tool; the merge step | when the use or item goes; the module leaves |
| The module list | GitHub's file | the plan must not read GitHub each time | the merge step of a merge that changes it | when the module leaves the list |
| Unmet in-scope requirements | GitHub's requirements files | section 2 | the merge step, from the merged commit; a change of scope | when the requirement is met |
| Pass or fail of a commit | the store's run | GitHub's required check runs on GitHub | the same command writes both, for that commit | belongs to the commit; never read back |
| The head of a pull request's last push | GitHub's branch | names the commit the branch rows were worked out from | each push | with the pull request's row |
| Ready | the store's row | the owner sees draft or ready on GitHub | the same command | with the pull request |

One known limit: when a new version of the tool reads code differently, a module's rows stay as the old version read
them until its next push.

In the store alone, no longer written to GitHub: the detail of a run, a job's work and block, its own record, declared
meanings, conversion reports, walk findings, the walk's copy of the round. The tool reads no check run back.
Process4's own repository has no store; its three records stay on its GitHub issue and that code stays.

## 7. Moving civicsmith: the fill

Once, at a point where no session of civicsmith is working (the stop standing). The old store is read by the old
tool; the new store is written by the new tool; ARCH runs both in one session.

1. *With the present tool:* each module's uses data is written out of the old store to files on ARCH's machine (the
   command exists; ARCH ran it for all 203 modules on 14 December); the records are read out the same way. A change
   ARCH has placed on a module as a "meaning" entry is written by ARCH as a requirement in that module's file.
2. *civicsmith moves to the new version*, its settings naming a new, empty store.
3. *The fill*, one command, before anything reads the new store: the module rows from the module list; converted, and
   the open job pull requests with their state, read from GitHub this once (37); uses rows loaded from the files,
   lines that name no module left out; interface rows read from the code at the tip; requirement rows from the files
   at the tip; flaw rows from the old waiting-work record; the other records; the round, purposes, slots and stop
   entered by ARCH. No notice is carried: the full round's whole-module notices cover every module (the decision of 14
   December). An open job's branch rows are written by its first push after ARCH restarts it from its branch (41).
4. *The old store is deleted whole* as the fill's last step. The files of step 1 are deleted with it.

Lost: the old store's history of ended jobs and sessions, and its list of the owner's words (those are in the decision
record). The fill's loader of old uses files and its reads of the old forms are used this once and are deleted from
the tool in the change that follows civicsmith's move.

## 8. Added by this design, and removed

**Added:** the check session (a kind of session and its short starting text); the fill (one command, used once); the
two numbers; the requirement rows; "sends no notices" and "full round" on a purpose; the whole-module notice; the
check session's name on a notice row; whose fault on a run; ARCH's own pull requests as rows; hand-out when nothing
is running. No test, gate, review, stop, measurement, log, history or backup, and nothing for a failure.

**Removed** from what runs today: the log's remains; every stored state the document says is calculated, and the
machine that moves it; the sweep runner, its lock and "untried"; the working-out of who is told inside `notify`, and
`notify` itself (the merge does it); the type check of told modules; telling "to be safe"; waiting on indirect
providers; times as order; the test record, job block, job record, meaning comment and conversion report on GitHub;
the reads of check runs; `next-job`'s rebuilding from pull requests; the waiting-work record; `state convert`, `state
import`, `state export`, `uses migrate`, `uses verify`, `state empty-log`, `notice migrate`; the old set code; the code
for a product without a store, but for Process4's own three records.

## 9. Why each departure of section 1 is needed

1. Requirement 2 needs "every in-scope requirement of the module is met" from the records, and the document's step
   says nothing is read back from GitHub; with nothing of requirements in the store, neither can hold. A merge record
   that only names "the modules whose requirements a merge changed" cannot say when the work is finished.
2. Requirements 11 and 25 need a told module whose check failed, and every module when no job is open, to get work;
   with no job open no merge can come, so "after a merge" alone strands them.
3. Requirement 46's report at the end of a tranche, and 45's "what happened", read the merges; deleting them at each
   round's end leaves nothing to read.
4. What a push works out is true of the shared code as it stood then; by the merge the shared code may have moved.
   The second audit found a notice lost exactly so (its 0b).
5. Three builds ran these tests on ARCH's machine, outside any install, and each stranded notices.
6. Requirement 7 counts a module's failed runs; a job that closes after two would otherwise start the count again.
7. Requirement 33's own words ask for counts and for a repeat known from the row; the row is gone after the merge.

## 10. Requirements this design leaves as they are today

5 (the purpose's kind allows a provider's fix and a conversion's own failing test: the plan's calculation), 6, 12-17,
20 (ready jobs merge earliest in the order first: a merge can tell only later modules), 22 (the report names the open
flaw rows), 26-30, 32, 38-44. Walks, the install and update before a release, the account switch and the version move
are not changed.

## 11. Weighed at civicsmith's size (203 modules)

A merge tells a median of 7 modules, 21 at the ninth decile, 40 at most, by the nearest measure on record; a module's
related tests take 40 to 54 seconds. So a merge's told modules are 5 to 35 minutes of tests, spread over the check
sessions that free slots allow. A full round is 203 whole-module runs: not timed; at one to three minutes each, three
to ten hours of tests, an hour or so across eight slots. The merge's store step is a comparison of one module's
interface rows and an indexed lookup (4 thousandths of a second measured for the lookup). Not known: what a check
session's start costs; how long the fill's reading of interface rows takes; whether one call deletes a 9 GB store.
