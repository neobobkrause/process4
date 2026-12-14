# The store cleanup plan (PROCESS #90, 14 Dec 2026)

**Status: proposed. Nothing here is built, deployed or in force.** Checked by three workers against reports 15, 16, 17
and the store's code; their findings and what became of each are report 19. Written from reports 12 to 17 of this folder, each read
in full, with report 09 (the owner's words of 13 Dec) and the code where a claim decided the order. Marks: **[M]** measured,
**[R]** read in code or text, **[I]** inferred, **[U]** unknown. A report is cited as `16:120` (report 16, line 120).

The owner's direction (13 Dec, unmarked): "I need a plan that meets requirements - not some of the requirements… aware of
all requirements across process4's totality." And: "the data store is a database. It must be managed correctly… if properly
managed it won't need to be rebuild. So follow the distinctions made in the build management design between github and the
database. This work needs to be load-bearing."

**What this plan claims, and what it does not.** It answers every requirement that reports 15, 16 and 17 list (sections 6
to 8 below, row by row). Eighteen of those requirements contradict another of the owner's own (section 9); no plan can meet
both sides, so the plan takes the recommended side of each and names what changes if he chooses the other. It does not
claim more than was read: report 17, section 5, lists what no worker read (his earlier words kept in process3, most
research notes, the code line by line, civicsmith's own records). Every figure marked [I] or [U] is measured before the
step that depends on it (section 10).

---

## 1. The plan in one page

**The fault.** The store appends every event, bulk included, to a log it never cuts, and treats its tables as a copy of
the log. civicsmith's store is 9.21 GB of 10 [M, 14 Dec 00:24Z]; about 0.13 GB of that is data a function needs in its
present form [M on a synthetic copy, 13:7].

**The end state.** The tables are the only record. Each kind of row has one key, named readers, and is deleted in the same
transaction as the fact that ends its need (section 2). The log holds small facts since the last saved state and is cut
there. A saved state goes to the store's own bucket; a restore is a named command. Nothing in normal operation rebuilds,
replays or refills anything.

**Three stages, in this order, because of risk.**

| Stage | What | Tool sees a change? | Stop needed? | Version moves | Size after (civicsmith) |
|---|---|---|---|---|---|
| A. Room and guard | The store stops treating the log as the record; bulk leaves the log, in small steps; the two leaks close | two new commands; `--asof` is answered with a refusal that says why; no other route a tool calls changes | none of its own | 1 (it also carries the reader crash fix of PR 835) | 4 to 5.5 GB [I, weak until the census]; about 3 to 4 GB once two stale jobs' notices are handled |
| B. The database proper | Every remaining log reader gets a table; idempotency by row; facts log with a counter; saved state, restore, cut; the event table is dropped | `state restore` added; `export`, `reconcile`, `import`, `compare`, `state read` and the walks changed as section 4 says; every route a tool calls unchanged | none | 1 | about 3 to 4 GB, falling as notices are handled |
| C. Uses by key | The uses rows in a compact form updated by key, one line each for current, main, each open job; replaces sets and chains | yes: a tool that speaks both forms | one, at a round's end, by his scheduled stop, 30 to 60 minutes [I] | 1 | about 0.3 to 1.5 GB |

- Reports 13 and 14 put the uses rebuild in the middle and the cut last. I checked the code: the only readers of event
  bodies are the uses rebuild, the uses retire, the interface record and reasons text read by sequence, the record's "by"
  join, the refold, `?asof`, the export and the duplicate check [R service/src: usestable.mjs:356-417, iface.mjs:51-72,
  noticereasons.mjs:281-432, worker.js:224, 323, 355, 512]. None depends on the uses tables' form. So the rule's clauses
  hold at the end of B, with no switch-over, and the one risky step (C) comes last, on a store that is already small,
  guarded and backed up.
- C is still part of the plan. Without it civicsmith's uses tables stay about 2.6 GB [I, 09:121], so a product twice its
  size would break "under half"; and C is the "load-bearing means of updating only that portion of a modules usage records
  that are affected by a change" he asked for (09:32).

**Outside this plan, each on its own decision of his:** wildcard rows (his layered-testing card), notices without their
reasons text (the notice redesign), measures, and enforcing the standard on new code. The plan is built so that none of
them has to be decided first, and none is decided by it.

---

## 2. The end state: every kind of data

One row per kind. "Deleted when" is the fact whose transaction deletes it. A kind with no reader is not kept.

| Data | Key | Deleted when | Readers |
|---|---|---|---|
| Module: order, providers, converted and when, cleared, build state, fail count, hand-back and blocked-by counts, job count, latest re-entry cause, standing pass (commit, time, pull request) | module | the module leaves the module list | every view; settled; `next-job`; `ask why` |
| Open job: head, ready, runs (each with the notice count it came after), block, session, starter | pull request | at merge or close it becomes an ended-job row | merge gate, `next-job`, dashboard, `owed`, `brief` |
| Ended job: its row whole as today (module, kind, state, every time, runs with pass and fail counts, first-test and ready times, nothing-to-change, session, started by, merged by) and notify done | pull request | never (conflict 18; about 0.5 KB each, 0.5 MB for civicsmith's 1,004 [M 12:88]) | `ledger`, the dashboard's "to date" counts, `ask happened`, late notices, the merge queue's "free since", `reconcile`, `compare`, the opening guard |
| Notice: merge, provider, told module, changed items, state (waiting, untried, failed at a commit, carried by job n), count | (merge, provider, told module) | the told job passes after it and merges; a nothing-to-change close; the sweep answers it; ARCH clears it. A plain close, or a merge that did not answer it, puts it back to waiting (17 item 2) | merge gate, `ready`, `next-job`, `round-done`, `related`, the sweep, `ask told`, `walk areas` |
| Notice reasons text, as it is today | (notice, piece) | with its notice, in bounded steps | `open`, `related`, `test`, the sweep |
| Uses rows | (module, line, row): lines are current, main, each open job's branch, and a merge's replaced rows | replaced by key at a push or merge; a branch line at merge or close; replaced rows when that merge's notify is done (a conversion's: at the merge, since it tells no one) | `notify`, `check`, `related`, `push`, `test`, `uses`, `drop` |
| Interface record | (module, line), the same lines | as uses rows | push preflight, `notify` |
| Shared-state records, rewritten in place, with sequence, time and writer | key | never (the fixed set of design part 4 §4) | every role |
| Round: tranche, round, scope, walks, since, the modules told since the last clean walk; and each module's entry, kept word for word as the tool and ARCH wrote it (the store reads these as evidence from outside, so they are not a copy of its own state) | one row, and one row a module | replaced in place | `next-job`, `round-done`, dashboard, `walk areas` |
| Waiting work: ARCH's flaws and changes of meaning | (module, entry) | when ARCH's write removes it | ARCH, `next-job`, `open` |
| Plan, charter, stop, frontier, marks, scope log since the charter | name | replaced in place | views |
| The owner's words (14 entries) | sequence | unchanged until he says (conflict 13) | the coordinator's brief, the panel |
| Sessions | session | never (conflict 18; 0.17 KB each) | `statuses`, `owed`, `anomalies`, `sessions --from` |
| The bounded window: latest re-entry per module; moves of this round and the last; who each of the last 200 merges of the tranche told, with items, without place text | fixed bounds | by the bound | `ask why`, `ask moved`, `ask told`, the round's account |
| The last 1,000 transitions with an effect | fixed bound | by the bound | `ask happened`, `ask depends` |
| Leases and ARCH's reserve | id | when the window passes | pacing |
| Fact lines: sequence, key, kind, time, actor; no body (who did what, when) | sequence | at the saved state taken at a round's opening, keeping the current round's | the duplicate check. The lines of the uses kinds are kept until stage C, because today's uses events are not safe to repeat [R service/src/reducer.mjs:1094-1255] |
| One counter; the form number; migration cursors | — | never | ordering (a sequence never restarts); migrations |

**Gone outright**, each because nothing reads it [R 12:156-164]: the `snapshot` table; `uses_projected` and its 64 events;
every stub; the bodies of `record.put`, `module.declared`, `uses.slice` and `uses.set`; `charter_log`; `notice_answered`
entries whose notice is deleted; the `received` column; `?asof`; `POST /admin/rebuild`; the kinds no tool sends and no rule
calls for (`stop.set`, `stop.lift`, `slots.set`, `round.advanced`, `uses.projected`: the stop and slot number come from
records [R 15:183], and a round's boundary is `round open`). **Kept**, though no tool sends them yet: the five change
signals the re-entry list of 6 Dec names (`test.evolved`, `module.split`, `test.moved`, `providerref.changed`,
`iface.changed-by-job`) [R 15:60].

**The process's own repository is untouched.** It has no process config, so its three records stay on its GitHub issue and
its self-test records stay pull-request comments [R 15:133-141]. The GitHub backend of the records, its tests, and the
"record in parts" rule stay. process3-probes holds an empty store on the same Worker (0 events [M, 14 Dec]); each deploy
changes it too. Trials use an object of the Worker that belongs to no product (section 10).

---

## 3. Each part of the rule, the mechanism that holds it, and its test

The rule is design part 6 §5 as decided on 13 Dec [R store-use.md:3-8]. "Load-bearing" here means: the mechanism is in the
code path that every write takes, and a test in the gated suite fails when it is broken.

| The rule says | Mechanism | Test (gated suite unless said) |
|---|---|---|
| "Its tables are the record: a change replaces rows in place" | No code path builds a table from the log: the refold on a version change, the uses rebuild, `?asof` and `/admin/rebuild` are removed, not switched off. A change to a table's form is a numbered migration in the form number, run in bounded steps with its cursor, each proven before deploy on a copy of civicsmith's tables (conflict 1) | A test that fails if any loader or route other than restore and the duplicate check reads the facts table. The migration harness: civicsmith's trimmed tables in, the migration run and killed at each step, every view equal before and after |
| "Nothing is kept twice" | Bulk never enters a log body (stubbed at insert in A; after B a fact is a line with no body). The round record's module entries become rows, one a module, written once (17 item 26; conflict 17) | The simulator asserts after each step that no fact line carries a body and that the round read back equals the round written |
| "…and nothing is kept once no tool function reads it" | Section 2: each delete is in the transaction of the fact that ends the need. `GET /stats` reports, per table, rows, bytes and the count of rows past their end, which must be zero | The simulator (about ten thousand generated steps, every mix of faults, as the 7 Dec definition of done [R 17:86]) asserts zero rows past their end after each step. The two leaks found (conversion merges' replaced sets [R 12:11]; the orphan sets at worker.js:254-274) each get a test that fails on today's code |
| "Its log holds only facts of acts and is cut at each saved state" | Stage B: a fact is one line with no body; the lines are cut in steps once the round-opening saved state's manifest is written. Row-level idempotency (B3) makes a re-send older than the cut harmless. Sequence numbers come from a counter, so a cut never restarts them (14:172-175). Because the saved state is whole and frequent, nothing is replayed: requirement 34's replay is nil | Cut and restore: saved state loaded into an empty object equals the tables; sequence continues; the simulator re-sends every kind after a cut, and runs a second import, and the tables do not change |
| "Data the tool works out from the code… is worked out again from the code if it is lost; the store keeps no spare copy" | The saved state holds facts and records only. `p4 state restore` refills uses and interface rows from the code and has `notify` work out the reasons of unhandled notices again from git. This path runs only after a loss; nothing in normal operation calls it. Until every module has its rows again the store answers the uses read routes alone with its existing unavailable status, so no command reads a missing set as "uses nothing" [R tool/lib/usesread.mjs:187]; the restore's own refill, reconcile and notify are served. Tested with the pinned older tool | Restore on a test product: told sets, related tests and `check` equal before the loss and after |
| "History that matters lives in GitHub" | The store keeps only the bounded window the `ask` questions read (conflict 5). Past records, job histories and words live in pull requests and the decision records | The window's bounds asserted by the simulator |
| "It stays under half its size limit" | The size, per table, on `/stats` and the dashboard; at 4 GB the store reports a process fault to PROCESS through the coordinator, once (conflict 11). The store's existing size refusals stay as they are (17 correction 2); none is added. The fault is expected once in stage A, before the strip, and his page says so | A test that the fault is raised once at the mark and that no write is refused by it |
| "PROCESS changes how a store keeps data only on his marked decision" | PROCESS's starting text, rule 10 (merged, PR 836). Each migration that changes a product's stored data is listed on his page before its deploy, and starts only on a civicsmith role's command (conflict 16) | — |

---

## 4. What every decided function does after the plan

Every function of the administrator tool the owner decided stays (the 30 Nov design's list, 15:29): `brief`, `anomalies`,
`merge-queue` with rule Y, `owed`, `ledger`, `statuses`, `dashboard` and the control panel, `charter`, `plan`, `words`,
`scope widen`, `sessions`, `pool`, the seven `ask` questions, `reconcile`, `state import`, `compare`, `state export`, the
uses and notice migration commands, the walks. "No role's starting text names it" is withdrawn as a ground for removing
anything (15:210).

What he would notice, each put to him before it is built:

1. **`--asof` goes.** It refolds the whole log on every call [R 12:170]; the rule keeps no log to refold. A tool that
   sends it is told so.
2. **`ask told` keeps the modules, items and answers of a merge, without the place text**, once that merge's notices are
   handled. While a notice is unhandled its places are read from its reasons. The tool cuts the answer to 8,000 bytes
   today; the place text is 7.7 MB of the state [M 12:10].
3. **`state export` reads the tables**, not the log: the records and the current facts, no past versions.
   `--to-issue` and `--uses` (the two ways back) stay; `uses verify` and an `export --uses` round trip are in stage C's
   proof. The uses and notice migration commands stay, and stay named in ARCH's text (his decision of 10 Dec).
4. **`reconcile`, `state import` and `compare` look at open pull requests and at the ended-job rows**, not at every past
   pull request's every fact (conflict 3). ROOT's bring-up step is unchanged in name and place.
5. **A tool command reads `round` and `waiting-work` as the documents it always did**; the store composes them from rows.
   A role's `state read` of them, from the new tool, prints a bounded form: the round's tranche, number, scope, walks and a count of modules
   by state; the waiting work as below. ARCH's
   start read gets its flaws and meanings whole, and the notices as a count by module with the list on demand, which brings
   that read under the single-text maximum as design part 4 §4 already requires (16:113; 17 item 1). Build text 5 §2
   changes with it.
6. **A drop and an urgent fix are unchanged**, because the main line is kept (conflict 15).
7. **Removed, his call (15 list 5c):** `POST /admin/rebuild`, the `snapshot` table, `charter_log`, the `received` column,
   and the five never-sent kinds of section 2. No tool calls or sends any of them.

Fixed on the way, a fault of today's: the walk commands read and write the GitHub issue on a store product
[R tool/lib/walk.mjs:8-145; 15:92]. They go through the same record store as every other command, before a walk runs on a
store product.

---

## 5. The stages

For each: what is built, who acts, what the product does meanwhile, the proof before, and the way back.

### Stage A. Room and guard

**Built (store, one pull request; nothing a tool sends changes):**
1. The migration mechanism: a form number, numbered migrations, bounded steps (one transaction of at most 16 MB or a few
   thousand rows, under 300 ms), the cursor in an existing table, the alarm re-armed while a cursor is below its end and by
   any request (14:60-63). The object sets an alarm only while a migration or a deferred step is pending, so it still
   hibernates when idle (17 item 38).
2. The folded state is the record from here: the refold, the automatic uses rebuild, `?asof` and `/admin/rebuild` are
   removed. Where the uses tables stand behind the log's top, a catch-up applies the missing events; it never empties a
   table (14:32-37).
3. New bulk never enters a log body: `uses.slice` rows and every `record.put` body are stubbed at insert (14:84-86), but
   only from the moment M1 is started, and only for an event the tables applied in the same transaction. With the refold
   and `?asof` gone nothing reads a record's body from the log; the fold reads the event in hand
   [R service/src/worker.js:377].
4. Every change to data a product's store already holds is a numbered migration, armed by the deploy and started by a
   civicsmith role (conflict 16); that includes the catch-up of item 2, the orphan sets of item 5, the place text of
   item 7 and the dropped `snapshot` table. The four large ones:
   - M1 strips the rows from applied `uses.slice` bodies, with exactly the expression the fold already reads, only up to
     the tables' cursor and never during a rebuild (14:28-30, 49-52);
   - M2 strips every `record.put` body (the round's versions alone were about 0.5 GB, 14:81);
   - M3 releases the replaced sets of the 66 conversion merges (165,503 rows [M 12:11]); the fold then releases a
     conversion's replaced set at its merge, or when its kind arrives after the merge, in bounded steps;
   - M4 replaces the one-transaction reasons retire with bounded SQL steps, so ending a job that carries a gigabyte of
     reasons cannot fail for CPU (14:88-92).
5. The orphan-set leak closed [R service/src/worker.js:254-274].
6. `/stats` gives bytes by table and by kind from a bounded census (`octet_length`, in ranges), and stops serialising the
   whole state; the size joins the dashboard. One delete-only lever for a store at its limit, run by ARCH's `p4 store migrate --free` (14:54-58).
7. The place text leaves `history.merges`; a cold start then reads under 3 MB (14:160).
8. The deploy script refuses to deploy a build whose form number is below the store's, so the Worker is never rolled back
   below this stage (14:44-47).

**Built (tool, one small pull request):** `p4 store migrate`, which starts the migrations the deployed Worker holds pending
and prints each one's name and progress; and `p4 store size`, which prints `/stats`. ARCH's and ROOT's starting texts name
them in place of words of equal length (section 8).

**Who acts.** PROCESS deploys, and writes civicsmith's data in no way. By his one instruction to civicsmith's coordinator, civicsmith moves to the latest version
(the same move brings the reader crash fix; ARCH then re-runs notify 2442). ARCH runs `p4 store migrate`. ARCH runs
`notify` for each of the 104 merges owed since 2 to 4 Dec: under his decisions of 27 Nov and 12 Dec a module is told of
nothing from before its conversion merged, so most tell no one; one that `notify` cannot work out it names as owed, and
ARCH clears it, as the record already provides (17 item 21). Jobs 2204 and 2213, whose sessions are archived, hold 1.3 GB
of reasons. Closing or replacing them frees nothing: the sets stay or are carried again
[R service/src/noticereasons.mjs:250-263]. Only their merge, a nothing-to-change close, the sweep answering their
notices, or ARCH clearing them does; which, is ARCH's by its own rules, and the 3 to 4 GB figure depends on it.

**The product meanwhile.** civicsmith is paused on the owner now and A needs no stop of its own. Each step is under 300 ms
and leases are answered between steps. The pinned tool keeps working against the new Worker before and after the move
(13:199-206): no route a tool calls changes, except that a request carrying `asof` is refused with the reason (conflict
7). `store migrate` prints each step's time on civicsmith itself, and a migration waits when a step passes one second;
those are the real figures, and the local ones of section 10 claim only that a step completes and leaves the state equal.

**If he lifts the pause during A.** Every migration is safe with development running: each step is its own transaction
between ordinary requests, M1 and M2 touch only bodies already applied, and M3 only merges that tell no one. ARCH's 104
owed notifies join its ordinary notify queue. Nothing in A needs civicsmith held.

**Proof before the deploy.** Section 10, items 1 to 6.

**Before the deploy** the store must show no rebuild in progress and its uses tables at the log's top. The stage leaves the
three form and version numbers of today's code untouched, so the previous Worker can still start.

**Way back.** Before M1 starts: redeploy the previous Worker. After: none is needed and none exists; what is lost is the
replay of the log and the whole-log export, which the rule gives up. The platform's recovery point is taken before M1 if
item 5 of section 10 shows it works.

### Stage B. The database proper

All inside the store, behind unchanged routes, except where a command is named.

1. **B1. Tables for the last bulk in the log.** Interface records as rows. Reasons text as rows, moved as it is, deleted
   with its notice in steps. A writer column on `records`. The fold reads `round` and `stop` from the records table.
2. **B2. Notices as rows, and the two large records as served documents.** The notices table of section 2, filled from the
   waiting-work entries and the open jobs' carried sets; its state column holds the sweep's untried and failed-at-commit
   (15:84). The round record keeps the names of modules told since the last clean walk (conflict 14). The store keeps
   each entry of `round` and `waiting-work` as a row, byte for byte and in order, and still serves and accepts the whole
   document, so a tool on any version reads and writes what it always did. Three conditions make that safe: the
   document's version rises on every change the store makes to a notice, so a stale whole write is refused; the store
   moves a notice only on the facts that say so (`notice.carried`, `notice.cleared`, `notice.answered`), never on what a
   whole write leaves out; and the bounded form of section 4 is given only to a request that asks for it. A tool of the
   new version reads and writes by entry and asks only for the records it needs, so no single record it handles grows
   without bound; the whole-document path stays for older tools until no product runs one.
3. **B3. Idempotency by the row, not by a remembered key** (12:285-300; 14:177-181): an opening for an ended pull request
   is ignored; a late job fact for an ended job is ignored; `plan.set` equal to the stored plan changes nothing;
   `session.created` never overwrites a row; a block is counted by its own time; equal `owner.words`, `charter.set`,
   `scope.widen` are not appended twice; `notice.arrived` for a merge whose notify is done is ignored unless it is the
   re-send of item 5; a uses put is an upsert once stage C's tables serve it; `session.archived` keeps its first time. `sessions --from` still retires a session by its id alone (16:102).
4. **B4. The facts log, the saved state, the cut.**
   - Fact lines with the counter; no body. Today's size limits on what a tool may send stay as they are; none is added or
     lowered.
   - A saved state is the fact tables and records at one sequence, written to the bucket `p4-state-store` in gzipped parts
     with the manifest last (civicsmith: 0.4 MB, 175 ms [M 13:51]). Taken at `round open`, and at most every fifteen
     minutes while facts have arrived since the last one; never while idle. A lifecycle rule on the bucket deletes saved
     states older than fourteen days (the figure is this plan's; his words of 30 Nov are "after a point", 15:51). Cost: at
     most 96 bucket writes a day of under 1 MB each, inside the bucket's free allowance [I, public prices; checked
     before B4].
   - The cut deletes fact lines older than the current round, in steps. Then the event table is dropped.
   - `p4 uses refill [--modules a,b | --all] [--dry-run]` is built here, on today's uses tables, from the path a merge
     already uses to read modules from code at a commit [R 13:212]; it sets a module's cleared mark from its converted
     state, and reads the hand-written copies file. It is timed on civicsmith by its dry run before B4 is deployed.
   - `p4 state restore` (ROOT, on the owner's instruction to the coordinator): loads the newest saved state into the
     object, with the uses, interface and reasons maps emptied (the migrated mark kept) and the counter moved well past
     its saved value, so no record version recurs; refills uses and interface rows for the tip and main from the code; open jobs' branch lines return at each
     job's next push; `reconcile` re-sends the facts GitHub holds for pull requests open or ended since the saved state; then `notify`
     works out again the reasons of unhandled notices (in that order, so a pass that predates a notice cannot answer
     it). It lists each ready job, whose branch line will not return by a push, for ARCH to have re-read. Before it starts it prints the GitHub writes it will cost
     (one push for each open job, the notify runs for unhandled merges) against the hour's pool. It ends by printing,
     for the coordinator to put to him, the stop record, the charter, the plan, the roles, lanes, wakes and each
     handover's generation as restored, and what window of facts was lost. Until a branch line returns, and for a new
     module with no set yet, each reader takes the decided fallback for missing uses data (whole-module tests, wait on
     the earlier modules it imports, tell), as on a product with files (17 item 7); a test says so. It never
     writes the stop record; a saved state is taken at every write of the stop record, so a stop is never restored as
     lifted. Until ROOT confirms the roles and ARCH the plan, the store refuses a write of the round record and a job's
     opening, which is how no job is handed out. The pool starts empty for one hour (16 G7, G8; 17
     items 14, 15). `state import` refuses a store that holds a saved state or awaits a restore (16:124).
5. **B5. The required re-send.** ARCH's `notify` of a merge again (design part 4 §10; his "Decision: A" of 7 Dec,
   17 item 5) works both sides out from git at the merge commit and its parent when the replaced rows are gone, so it can
   reach a module that was never told. The notify-done mark stops only an unasked repeat.
6. **B6. The walks through the record store** (section 4).

**Who acts.** PROCESS deploys; one version move brings `state restore`, the re-send and the walk fix; ARCH runs
`p4 store migrate` for each numbered migration. The watcher stays on its old tool, as decided; nothing it calls changes
(it reads and writes records and reads the brief [R 16:147; 17:129]).

**The product meanwhile.** Runs. No stop. Each migration step is bounded as in A.

**Proof.** The simulator and the trimmed copy of civicsmith's log, extended to the cut, the restore, the ended-job rows
and, in C, the switch of mode with an old tool's request in each mode (15:64-65; 16 G21); the `reports`, `migrate` and
`compare` tests updated; every open job's pointer to its reasons set resolves before and after B1 (16 G22). A restore of the trial object on real Cloudflare. A second `state import` after a cut changes
nothing (16:91). The definition of done matches the 7 Dec one in strength: the simulator holds every guarantee; and two
round boundaries on civicsmith pass with `compare` showing no unexplained difference, across at least twenty merges and a
block, with no manual correction. `compare` excuses a pull request older than the store's first fact, so that time is
kept as a stored value and does not move at a cut [R tool/lib/compare.mjs:76-114].

**Routes an older tool still calls**, each answered so that tool is not misled: a request with `asof` is refused with
the reason; `POST /uses/retire` answers that nothing is left to retire; `GET /events` answers with no events and says the
log is cut; a re-sent opening is compared with the job's row, not with a stored body.

**Way back.** Each migration has its recovery point. After the event table is dropped there is no return to the log; that
is the rule.

### Stage C. Uses by key

1. **Tables** (13 §A2, corrected by 14 §3): one row per use under (module, line, row), the row's identity being today's text
   row id, not a short hash; places as one JSON value per file with a form number; lines for current, main, each open
   job's branch, and a merge's replaced rows kept until its notify is done; the head of a branch line records the current
   head it was copied from, and a merge whose base has moved is refused the swap and re-reads, as today (14:125-128); the branch line is deleted by
   the swap, not by the merge fact, and `p4 merge` run again on a merged pull request completes the store's side
   (14:230-231); a file's places over the row limit are stored in numbered parts; a
   missing head reads as "missing", never as "uses nothing", and the reader takes the decided fallback of B4. The schema is neutral on wildcard rows and on the third class
   of outside rows that name no module (17 item 11): the tool sends what the rules in force say, and they are stored.
   Takes-in records are not stored (his decision of 9 Dec); a test says so. No new size cap: a part of a put, not a
   refusal, carries a large module, and an interface record of any size is stored as today.
2. **Backfill** from the existing tables into the new, per module, with digests of rows and places compared in the store.
3. **A tool that speaks both forms**, choosing by what the store says it offers, and sending a protocol header.
4. **Proof before the stop**, all read-only, on civicsmith, run by ARCH through one tool command (`p4 uses verify
   --forms`), each part's bound printed before it runs: the told (module, item) sets of thirty recent merges, the
   largest among them, equal under both forms; digests for all 203 modules and every open branch line; `refill --all
   --dry-run` compared with the backfill by who is told, not row by row (conflict 15); `related` on each open told job,
   `check`, `uses`, `uses verify`, an `export --uses` round trip, `walk areas`, the merge queue's holders and the
   conversion report equal under both; every ready job's
   pass still stands (16 G19); the time of a `notify` run on the new tables, on real item names (17 item 9; 14:146-148).
   On a test product: a mechanical edit over many modules in one merge, a module renamed and split (16 G6).
5. **The switch**, at a round's end, by his scheduled stop (requirement 27): ARCH confirms each job's session archived
   before "stopped" is said (17:87); no owed notify, no set arriving; the recovery point; the last backfill; digests and told sets compared
   again, and the switch offered only if they are equal (his 9 Dec precedent: stopped until the two-way check passes);
   the switch of mode, by ARCH's `p4 store migrate`. In the new mode a request without the header is refused with the reason, except the routes the watcher's older tool
   calls for its acts, taken from that tool's code before the build (records, the brief, statuses, leases and the write
   pool at least) (conflict 7; 17 correction 1). The coordinator reads
   him the dashboard checklist of the register (running or stopped, slots, plan, focus, roles); he lifts.
6. **At the lift** the old uses tables have no reader and no way back leads to them, so they are dropped then, one at a
   time, by the same migration. For the hours of the proof both forms exist: about 2.6 GB old and 0.3 to 1.5 GB new, beside
   whatever reasons remain (16 G24).

**Way back.** Before the lift: the old mode. After it: none; a restore from the saved state. He is told so before he lifts.

### What each stage asks of him

| | Decisions | Instructions to civicsmith's coordinator | His stop |
|---|---|---|---|
| Now | the conflicts of section 9 (one reply can take every recommendation); the folds of section 8 | — | — |
| A | — | move to the latest version; ARCH to run the migrations and the owed notifies and to end the two stale jobs | none of its own |
| B | — | move to the latest version | none |
| C | — | move to the latest version; the scheduled stop at a round's end; the lift | one, 30 to 60 minutes [I], stated again from the proof before he schedules it |

Each version move restarts every open job's session unless the 7 Dec trial of refreshing in place has been run (17 item 6);
a move at a round's end, with no job open, restarts none. Three moves, each timed there or while he holds civicsmith paused.

---

## 6. Requirements: the owner's Doc of 9 Dec (all 46, and its model points)

Rows report 16 marks met and that the plan leaves as they are: 1, 3, 5, 6, 8 to 10, 13, 14, 16, 17, 20, 21, 24, 30, 36,
38, 41 to 44. The rest:

| Req | How the plan meets it | Where |
|---|---|---|
| 2 settled | The standing pass is a field on the module row, written at the merge; ended-job rows stay. No row the six conditions read is deleted | B3 |
| 4 purposes | `plan.set` idempotent by content | B3 |
| 7 third fail, twice handed back | A block counted by its own time; hand-back and blocked-by counts on the module row | B3 |
| 11 nothing stranded | The 104 owed notices are run by ARCH; one that cannot be worked out is named and cleared by ARCH. No owed notice remains before C | A |
| 12 related tests | Reasons text kept as it is (conflict 9) | B1 |
| 15 a pass stands across a move | Checked for every ready job at each version move and at the switch; test records and branch lines are never rewritten by a migration | A, B, C proofs |
| 18 merge waits, says for what | The merge queue reads providers from the uses heads; holders compared under both forms before the switch | C |
| 19, 25 notices; nothing told twice | Notices are rows restored with the facts; the notify-done mark is on the ended-job row for good; the re-send is the one named exception | B2, B3, B5 |
| 22 a drop runs no tests and sends no notice | The main line is kept; a drop puts main's rows back by key | C (and unchanged before it) |
| 23 told only when the used part changed | Told sets of thirty merges equal under both forms | C proof |
| 26 only he sets and lifts the stop | No step of the plan writes the stop record. Every stop and lift is his instruction to the coordinator | all |
| 27 scheduled stop | Used to time the one stop | C |
| 28 a move never changes running or stopped | Stated and tested: no migration, mode switch or restore writes the stop record | A to C |
| 29 a move on his one instruction, losing no work | Three moves, counted above | — |
| 31 every read and write through the tool | `p4 store migrate`, `p4 store size`, `p4 state restore`; no act by hand on a route | A, B |
| 32 a refusal says why | The header refusal names the version to move to; the watcher's routes are served | C |
| 33 one act, one fact, ordered by counts | The counter; uses facts fold into their merge or close fact, with the import and reconcile keys following | B4, C |
| 34 replay from the last saved state; cut only there | The cut follows the manifest. Notices are in the saved state, so none is lost by a restore (14:188-191) | B4 |
| 35 nothing routinely compares or repairs | Conflict 3: `reconcile` only as a named recovery step and on ROOT's bring-up; `compare` read-only for PROCESS | B |
| 37 filled before read; facts from the store's own backup | The saved state and `state restore`; "restoring" is refused as a store that cannot be read | B4 |
| 39 must not materially slow civicsmith | A and B need no stop, paused or running; steps under 300 ms; C's one stop at a round's end. The both-forms tool does the same work as today's on whichever form the store offers. Three moves, each at a round's end with no job open, restart no job. Each interval in which the object may not answer is bounded by the step size and stated before the step (17 item 45) | all |
| 40 prototypes claim only what they cover | Section 10 names each figure's gap | — |
| 45 short answers | All seven `ask` answers stay; the two visible changes are section 4, items 1 and 2 | B |
| 46 round account, tranche report | The previous round's window stays; the tranche report may read the store's counts (conflict 12) | — |
| "no single record grows without bound" | Round and waiting work are rows behind a served document | B2 |
| "The tool never reads it back" | Conflict 3 | — |
| "Measuring itself" | Conflict 2 | — |

## 7. Requirements: the register, the design, the decisions and the texts

**The register.** R1.1, R1.3, R6.3 and R10.1 promise a refold; they are rewritten in the same change as "each change to
stored data is a numbered migration proven on a copy of civicsmith's tables" and "charter and plan are rows; a restore
keeps them" (conflict 1). R1.2 is met by B3 and reworded. R2.1 and R2.2: a second import after the fact lines are cut changes nothing
(B proof); the 409's words become "run reconcile, at bring-up or in a restore". R2.3: the two keys and past times are kept as they are and named in the import test. R3.1 no split-brain: one
mode names the record; the watcher is served in both. R4.4 "to date" counts: ended-job rows stay. Checklist step 4: read
to him before the lift (C). R8.4: conflict 2.

**Design rules beyond the Doc (16 §1C).**

| Rule | How |
|---|---|
| Part 6 §5 "refuses no work for size" | No size limit is added or lowered; the existing ones stay (17 correction 2) |
| Part 6 §5 "listing its places outside the coding standard" | Wildcard rows stay stored (conflict 6) |
| Part 6 §5 "under half" | Section 3 |
| Part 4 §4 records under the single-text maximum | B2: a role's read of `round` or `waiting-work` is the bounded form (section 4, item 5) |
| Part 4 §4 "The owner's decisions are not kept here" | Conflict 13 |
| Part 4 §10 ARCH re-sends its notice | B5 |
| Part 2 §10 rule 6, interface record sides | The row carries means version and reader; after a tool version both sides are read afresh, as now |
| Part 2b §9 mechanical edit; part 2 §7 module-list change | Proved on a test product before the switch; module rows are keyed by name, a rename is a delete and an insert in the merge's transaction |
| Part 3 §3 walk areas | Conflict 14; B2 and B6 |
| Part 3b §5 a drop clears round and waiting work | The drop's transaction marks the tranche's notices, reasons, replaced rows and branch lines as ended; they are deleted in bounded steps, tested at 1 GB of reasons |
| Part 3b §7 urgent fix from main | The main line |
| Part 4c §6 ROOT and the watcher not refreshed | The watcher's routes never change (17 correction 1) |
| Part 6e §8 import on a fresh ROOT's start | Import refuses a store awaiting a restore |
| Part 6 §3 the pool | Steps stay under the two-second lease wait; after a restore the last hour's grants are lost, so the pool starts empty for one hour, said in the restore's print |

**Decisions and texts (16 §1D; 17 §1).** By item of report 17:

- 1 (ARCH's six records in one read): B2. 2 (a notice returns to waiting): section 2. 3 (stale write refused): the counter.
  4 (push commits before uses): kept, with a test. 5 (the re-send): B5. 6 (a move restarts jobs): moves timed at a round's
  end. 7 (missing uses data over-tests rather than stops): during a restore the store is unavailable, the existing
  stopped state; outside it a missing line or head takes the decided fallbacks (B4). No new stop is added.
- 8 (lanes), 12 (cleared from the conversion's merge), 13 (copies file read by a refill), 22, 24, 25: met, each with one
  line in the tests. 9 (`notify` reads no user's code; its time): C proof. 10, 11 (outside rows of every class): stored.
- 14, 15 (a restore rolls back roles, generations, charter, plan): B4's ending. 16, 17 (counts that span jobs): module row.
  18 (a branch line compared with its base): a read offered by the store in C. 19 (what outlives a round and a tranche):
  plan, waiting notices and flaws are deleted by no boundary; only keys, the window and a dropped tranche's rows are.
- 20 (the picker over record-shaped data): served documents. 21 (ARCH clears a notice): kept; the words "append-only" are
  folded out. 23: the text stays. 26, 27, 28, 30: conflict 17, 13, 3.
- 29, 31, 32: met. 33 (metrics on request): `/stats`. 34 (the where-everything-goes table): the rows this plan changes are
  reasons text (unchanged home, now a table), record versions (no longer kept), ended jobs (unchanged), `words` (conflict
  13). 35 (his 9 Dec check, repeatable): `p4 store size` prints rows past their end. 36: informs B2. 37 (way back to the
  GitHub backend): `state export --to-issue` and `--uses` stay. 38 (good citizen): its own bucket, an alarm only while work
  is pending.

Report 15's section 6, items 1 to 14: 1 section 4; 2 this text is the one text; 3 B2; 4 B3; 5 conflict 3; 6 B2; 7 section
4 and conflicts; 8 the conversion report still reads the stored rows, compared under both forms in C; 9 B proof; 10
section 3, row 1; 11 B4; 12 section 8; 13 section 2; 14 B6.

## 8. Rules about making the change

| Rule (16 §3; 17 §1C) | How it is followed |
|---|---|
| No new test, gate, review or stop; caution only against a measured failure | Each refusal the plan touches is listed to him (conflict 7). Nothing is added to the required run. The proofs are one-time measurements, not gates |
| "No change" among the options; changes considered together | Section 9; and his page shows this plan beside the layered-testing and notice cards, with their interactions |
| Verification discipline; the register in the same step | Each stage's pull request rewrites its register rows and adds a test per requirement it touches |
| Prototypes as real as possible | Section 10 |
| He rejected a bulk replay that kept failing (9 Dec) | No bulk replay is in normal operation. The one bulk read (`refill --all --dry-run`) is timed on five modules first and its bound stated before it runs |
| Version moves | Three, each his one instruction; two pull requests where the shims differ |
| An update never sets or lifts his stop | Tested (requirement 28) |
| Approvals | PROCESS deploys the Worker and nothing else. Each write to civicsmith's store is a civicsmith role's tool command. Reads of civicsmith's store by PROCESS are `compare`, `/stats` and, for the copy a migration is proven on, a `state export` of its fact tables: he allowed `compare` on 7 Dec and one read on 9 Dec, and the rest is put to him under conflict 16. Every other read in the proofs is ARCH's, by tool command. The recovery point is taken inside the Worker by the migration ARCH starts. Trials on real Cloudflare use an object of the Worker that belongs to no product (`p4-trial`), also under conflict 16; process3-probes' store is written only by a session of that product. The bucket `p4-state-store` is declared in the Worker's config and is created with it; whether the injected token can create it and its lifecycle rule is checked first, and if not he is asked once (17 item 43). Whether civicsmith's own approvals cover ARCH's and ROOT's new commands is asked of its coordinator before stage A's move |
| A starting text names every act; no start-read text grows; ten rules; no eight-word repeat | `arch.md` gains `store migrate`, `store size` and `uses verify --forms`; `root.md` gains `state restore`; each fitted by folding its acts list so neither text grows, and the migration commands his 10 Dec decision names stay. Where that cannot be done it is brought to him. ROOT is not refreshed at a move, so a restore is run by a ROOT started after the move that brought the command; if the live ROOT predates it, he is asked to start a fresh one. Build texts 1b (commands 11, 26, 33, 38 to 40, 59 to 61), 2c, 5 §2, 5b, 5c and design part 6 §5 are folded at their homes, none longer; `p4 doc update`; the base's tool checks them |
| The design carries no history | Stages, dates and step names stay in this folder and the decision record |
| Decision entries rewritten in place, shown to him once | `store-use`, `admin-tool`, `build-plan-redesign`, `notice-reaches`, `uses-records`, `state-bring-up` |
| Self-test | Every pull request touching `service/` or the tool carries its record; the gated suite gains the tests of section 3; the proofs of section 10 are measurements outside it |
| No act asks him to edit a file or type a command | Every act of his is typed words to a session or a click on the harness prompt |
| The trial: most doubtful first; a store on process3-probes | Section 10; the store's trial uses an object that belongs to no product, in place of process3-probes' store, which only its own sessions may write (conflict 16). Marked "Unproven" in design part 10 until shown: the saved state, the restore, the refill at scale, the switch |
| An account switch in mid-migration | Safe: the cursor, the form number and the mode live in the object; the new account's sessions need the store's key before any step resumes, as build text 6 already says |
| Research recorded before proposing | Reports 12 to 17 and this plan are in this folder; the area index names them |
| Put to him in plain words | His page |

## 9. Where two of his own requirements disagree, and the side this plan takes

Each is on his page with both texts quoted. "If he does nothing" is the first option unless said. One reply, "Decision: as
recommended", takes every recommended side; any number can be excepted.

| # | The two sides | The plan takes | If he takes the other |
|---|---|---|---|
| 1 | "the log refolds to the same state" (7 Dec; register R1.1, R1.3, R6.3) against the log is cut (13 Dec) | Migrations proven on a copy of civicsmith's tables; register reworded | The log stays whole; the plan stops after A's guards |
| 2 | "Measuring itself" (Doc; the refactor-round measure) against "kept only while a function reads it" | Small counts made at the act, kept for the tranche, read by one report; built only when he asks for the report | No measures; or handled notices kept to the tranche's end (megabytes) |
| 3 | "Nothing… repairs one from the other", "never reads it back" (Doc) against `reconcile`, `import` and the mirror (30 Nov, 2 and 7 Dec; ROOT's text) | `reconcile` and `import` limited to open pull requests and ended-job rows, run at bring-up and inside a restore only | Removed after a restore has been shown; or kept as they are |
| 4 | A backup (Doc req 37) against "nothing is kept twice" | One saved state of facts and records in the store's own bucket, at each round's opening and at most every fifteen minutes of activity, kept fourteen days; up to fifteen minutes of store-only facts can be lost | The platform's recovery point alone (unproven); or none |
| 5 | The bounded versioning window (6 Dec) against "history that matters lives in GitHub" | The window stays, bounded, because `ask why`, `moved`, `told` read it | Three `ask` answers go |
| 6 | "Every reference means every reference" (25 Nov), the listed places, against "Wildcard rows are deleted… right?" (13 Dec, unmarked) | Rows stay stored; decided on his layered-testing card, not here | Deleted for converted modules; the readers that rebuild the whole set move to the code first |
| 7 | "No new test, gate, review or stop", and his 3 Dec decision that a version mismatch is "a print, not a gate… nothing is refused", against the refusals the plan touches: an old tool refused after the switch; a request for a past state (`asof`) refused; `notify` not repeating a done merge; a stale branch refused the swap (exists today); a store being restored read as stopped (exists today), with no `next-job` until ROOT confirms the roles and ARCH the plan; `state import` refusing a store that awaits a restore; the deploy script refusing an older build | Each is a correction of a wrong result or exists today; the first has his 9 Dec precedent ("the system should not run on an un-migrated system") | An old tool is served from the old tables and its `notify` tells a wrong set (14:212) |
| 8 | "must not materially slow civicsmith" against a stop | No stop in A or B; one in C at a round's end | — |
| 9 | Reasons kept in the store (10 Dec), worked out (Doc), "no spare copy" (13 Dec) | Kept as a table with real deletes | Items only, places worked out when read: his notice-redesign decision, after the related tests are shown equal |
| 10 | "ARCH re-sends its notice" (7 Dec) against replaced rows deleted once notices are sent (Doc) | The re-send works both sides out from git | Replaced rows kept until every told module has passed |
| 11 | "under half its size limit" against "refuses no work for size" | A figure and one process fault at 4 GB; no refusal | A refusal, reported as a process fault, as the store's two existing size refusals are |
| 12 | The tranche report "only from what git and GitHub already hold" against notices answered only in the store (11 Dec) | The report may read the store's counts | The report counts jobs only and says so |
| 13 | "The owner's decisions are not kept here" and their home in GitHub against `p4 words` (30 Nov design; the panel) | Unchanged: 14 entries, read by the brief and the panel | Dropped, or capped at the last three |
| 14 (17 A) | Walk areas need modules "a notice was sent to, whether or not they then changed" against a notice deleted when handled | The round record keeps the names told since the last clean walk | The rule becomes "modules changed, and notices still waiting" |
| 15 (17 B) | A set "rewritten only when its module's own code or tests change" (26 Nov) against "worked out again from the code if it is lost" (13 Dec) | The main line is kept, so only a loss refills; after a loss the sets are as the current tool reads them, and he is told | A copy of the uses rows in the saved state (a spare copy) |
| 16 (17 C) | PROCESS may deploy the Worker, against acts on a product's services "only from a session started in that product's repository" | A migration that changes a product's data is armed by the deploy and started by that product's ARCH with one command; the delete-only lever, for a store at its limit, is also ARCH's command. PROCESS reads a product's store only by `compare`, `/stats` and the export a migration is proven on, and runs trials on an object of the Worker that belongs to no product | He confirms a listed migration is within the deploy approval; or a line in the approvals |
| 17 (17 items 26, 27) | "Nothing is kept twice" against the round record's module states, and the failed-run count held on GitHub and in the store | Both stay. The round's module entries are what the tool and ARCH saw (a restart, ARCH's block), which the store weighs against its own state, so they are a second source, not a second copy [R service/src/reducer.mjs:357-363, 1030-1040]; they become one row a module. The failed-run count stays in both, because the required run reads GitHub's and the build state the store's, and neither may call the other | The round's entries are dropped and the store trusts its own state alone; ARCH's hand-written block needs another home first |
| 18 (12 conflict 1) | The Doc deletes "a round's records when the round ends", against settled, the ledger, the "to date" counts and `reconcile`, which read ended jobs | One small row per ended job and per session, kept | Rows deleted at a tranche's end with counts and medians kept; the ledger then covers the current tranche in detail |

His unmarked positions of 13 Dec that are not store matters stay out until he marks them: the standard enforced on new
code (a new refusal); conversions have run their course.

## 10. What is measured first, in this order (the most doubtful first)

Nothing below touches civicsmith's store except item 7, which only reads. Local runs and runs on the trial object are
PROCESS's; they use made-up data, so each claims only that the step completes and leaves the state equal. No timing is
taken from them: the real times are those `store migrate` prints on civicsmith, step by step (17 item 46).

1. Fold equality before and after the real strip expression, on the service's own tests and civicsmith's trimmed copy.
   Never run (14:52).
2. The strip on a local object filled to its limit, with writes arriving; and whether the platform counts freed pages
   against the 10 GB limit [U 12:473]. Local, then the trial object on real Cloudflare.
3. The reasons retire as bounded steps over 4,700 bodies of 240 KB (the size of job 2204's) (14:92).
4. `octet_length` in workerd, and the census on a copy (14:67).
5. The platform's recovery point: take one, restore it, on the trial object (14:203).
6. Whether the injected token can create the bucket and its lifecycle rule; whether the bucket exists; which objects
   the Worker holds besides civicsmith's and process3-probes' (15:142).
7. On civicsmith, read-only, by ARCH's `p4 store size` after stage A's deploy: bytes by kind and by table. This replaces
   the three estimates the first stage rests on: uses bodies "about 4 GB" (41 of 88 sampled events), record versions, the
   uses tables "inferred as the remainder" (14:79-82).
8. Before B4: a saved state and a restore of a store the size of civicsmith's fact tables, on the trial object. The refill's and the
   notify re-runs' real times come from ARCH's dry run on civicsmith.
9. Before C: the length of civicsmith's real item names and the told lookup's time with them (14:146-148); the refill's
   time per module with today's readers (the 15 to 20 s figure predates the speed fix of 26 Nov, 17:89).

Not known and asked, not measured: whether his word that the uses migration "went well" was given; whether the 7 Dec
definition of done was reached; whether the trial of refreshing a job in place was run (17:252).

## 11. If nothing is done

The store is 9.21 GB of 10 and holds while civicsmith is paused. A new round adds about 88 MB an hour (his page); at the
limit every write fails, and only deletes work. Stage A is the smallest change that ends that, and it needs none of the
other decisions.
