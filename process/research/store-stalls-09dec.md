# Why civicsmith's store stalls and resets (9 Dec 2026)

The owner's question (9 Dec, PROCESS #80): what the runtime experience with the store teaches; why it resets; what our usage
does to cause it; what to change. Measured read-only from Cloudflare's analytics for the `p4-state` Durable Object
(`durableObjectsPeriodicGroups`, `durableObjectsInvocationsAdaptiveGroups`), the store's event log and `/stats`, and its code.

## What the store is
One Durable Object per product: a single-threaded worker with its own SQLite, at most 128 MB of memory. One request runs at a
time; every other waits behind it. A request that runs out of memory resets the object, and every request then in flight fails.

## What happened today (all times UTC)
- **152 out-of-memory resets** (`exceededMemoryErrors`), **0 CPU-limit errors**. Clusters: 13:35–13:44 (16; PROCESS #79's
  store check), 16:32–16:41 (92; PROCESS #80's own timing reads of whole uses sets and of 1,000-event pages), 16:58–17:43 (16;
  the migration's re-sends, read-backs and checks), 17:52–18:11 (28; ARCH's full check and reconcile, then PROCESS #80's
  history scan at 18:10–18:11). Attributed by time, not by request (no logs then). None since 18:11.
  Each came from one request building a very large answer: a module's whole uses set (to 45 MB) or a page of 1,000 large
  events ("Invalid string length", error 1101).
- **Two long stalls, both the filings job's push:** 18:44 (32.5 s CPU, 675,570 rows written in the minute; one request ran
  35.4 s and ended "internalError"; 16 more failed at 18:45) and 18:53 (30.8 s CPU, 677,503 rows written). In each minute
  the log shows filings' `uses.set` followed by the object's own `uses.current` (18:44:59, 18:53:48); nothing else heavy.

## Causes, in our usage
1. **A job's uses change is copied whole, in one request.** `usestable.mjs` usesSwitch: on a branch, a change set's kept rows
   are copied from the base (a new row and its names for each), so every push of a job on a large module rewrites the whole
   module's rows and name index (filings: ~676 k row writes) while every other request waits. The design kept the base live
   (it may be the current set), and did not bound the work.
2. **Whole answers built in memory.** Store-mode readers (`usesread.mjs` storeUses) ask for each module's set whole; the
   object answers one set per question however large (ratification 40.6 MB). An event page is bounded by count, not bytes.
3. **The uses data is large.** 1,283,335 current rows across 138 modules, about 785 MB; a module's set is a row per use with
   every place it is used. Size multiplies 1 and 2.
4. **Bulk reads on a live store.** Most of today's resets were checks and measurements (PROCESS's among them) reading whole
   sets or long pages while the product's work ran.

## What to change (PROCESS's technical calls; tool and service corrections)
- **No request does unbounded work.** Making a change set current moves or copies rows in bounded steps off the request path
  (the object's alarm, as the tables' rebuild already does), readers of that branch reading its base meanwhile; or, where the
  base is the branch's own earlier set (no longer live), moves rows instead of copying them.
- **No answer larger than a bound.** A whole set is answered in byte-bounded pages the tool puts together; event pages bounded
  by bytes on the store's side as well as the tool's (756).
- **No bulk diagnostic reads against a live product's store**; PROCESS measures from the analytics and logs (on since 18:52)
  and, where a read is needed, pages it.
- **Watch the counters**: out-of-memory and long requests per minute, read from the analytics after each change.

## Also reported (19:00Z, non-stopping): an open job's block cannot take a correction
ARCH #71 via coordinator #49: design part 2 §3 and the job text have ARCH name, in a conversion's job block, the correction of
its own module's test that already fails on the tranche branch; only `open` writes the block (and `notify` its notices), and
the failure is found once the job runs. ARCH named following's correction (civicsmith PR 2140) by message and in its decision
record (PR 2144). To fix after the store fixes: a way for ARCH to add the correction to the open block (tool only).

## The fixes (pull request 761) and what the logs show since
- **Logs (on from 18:52):** 18:54:19, filings' push `POST /events` 30 s; 8 requests queued behind it failed. 18:58:44,
  PROCESS's own `GET /stats` held the object 9 s (it totals the 904 MB log): PROCESS no longer calls it. 19:11:18, a
  `POST /events` of 27.7 s CPU hit the 30 s wall limit ("exceededWallTime") with filings' branch set being read; 20 failed.
  ARCH then held filings' pushes until fix B is deployed.
- **B:** a branch's change set whose base is no longer live (its own earlier set) moves the base's rows (two statements)
  instead of copying each (a row and its names per kept row). Left: a job's first push, built on the live current set, still
  copies in one request; bounding it needs readers to read base plus change meanwhile (a later change).
- **A:** the tool reads every set in pages of at most 4 MB (`paged=on`) and puts it together itself; the store builds no
  whole set over 8 MB for a caller that pages, and still answers an older tool whole until every product is moved; an event
  page is cut at 8 MB for a reader that asks (`bytes=on`), which reads on to an empty page; an older reader is answered as
  before. So the store can be deployed before any product moves, and B takes effect for every version at the deploy.

## The names scan (PROCESS #81, 9 Dec ~19:30)
- **What happened:** 19:27:03 a civicsmith `POST /events` ran ~39 s and the object was killed for CPU (`exceededCpu`); the
  10 requests queued behind it failed at 19:27:42 (PROCESS's own `GET /uses` among them). No out-of-memory error.
- **Cause (B's move path, and any change on the main line):** a change set's removed rows were deleted one at a time, each
  with `DELETE FROM uses_names WHERE row = ?`. `uses_names` is indexed by (name, item) and (module, sid), not by `row`, so each
  delete read the whole table: every module's names, about 2.5 M rows on civicsmith. A conversion removes hundreds to thousands
  of rows; the rolled-back request then repeats on every re-push.
- **Measured** (node:sqlite, the store's code, 2.5 M other names): 20 k-row set, 50 rows removed: 616 ms with no other names,
  5,015 ms with them. 84 k-row set (filings' size), 300 removed: **35.8 s** (the kill). Fixed: the removed rows and their
  names go in one statement each, the names found by the base set's (module, sid) index: 50 removed 477 ms; 84 k rows with
  3,000 removed **1.8 s**. Covered on workerd's SQL (a branch's later change removing rows, service.test.mjs).
- **Not the whole cause.** At 19:43:36, after the deploy (19:40), filings' push (40 slices of change on its 84 k-row branch
  set) was killed again. The analytics show each kill read **~330–345 M SQL rows** (19:26, 19:29, 19:31, 19:33, 19:43): a
  scan repeated until the CPU ran out, not JS work. Not reproduced locally (node:sqlite and workerd, synthetic sets: 1.7 s).
  The Worker's clock stands still while code runs, so time cannot name the phase; rows read can. Built: every write is
  metered by statement (the cursor's rowsRead); past 40 M rows it is stopped and rolled back in seconds, its costliest
  statements logged, so only that push fails and nothing queued behind it; a write over 2 M is logged and goes on. The
  names delete also reads the set's names by its index and deletes by rowid (no plan can make it a scan).
- **Outcome (20:12).** From the 19:56 deploy on, six pushes went through (plan-work 19:59, filings 20:00:16 in 6.9 s / 5.2 s
  CPU, escalation, action-plans, link-sweep, following), none stopped by the guard, none killed; the 20:00 minute read 1.8 M
  rows in all. The only statement changed between filings' kill at 19:43 and its success at 20:00 is the names delete: so
  762's `row IN (SELECT value FROM json_each(?))`, a single pass on node:sqlite and local workerd, was run by the live store
  as a search per removed row (inferred, not seen: the plan is not readable there). Lesson: on the live store, write deletes
  and updates that key on the rowid or a whole index, whatever a local plan shows; the meter is the check.
- **Big saves still failed on the job's side (owner, 20:3x).** filings 19:57-20:00 and 20:10-20:14: the store recorded each
  (its final step 6.9 s at 20:00:16, 5.7 s at 20:14:20) after civicsmith's tool (c977775: 3 s, no retry, no read-back
  after the last part) had given up; the 20:19 re-run took ~2.5 min end to end. Fixed store-side, no move: a change set of
  20,000 rows or more is formed by the object's alarm right after its last part, its writer answered at once; readers read
  the module's previous set for those seconds. Then filings' 83 k rows: 74% takes-in, which no reader reads (stopping them
  is the next tool change).
- **Left:** a job's first push of a module with a current set still copies its kept rows a row at a time (a 20 k-row set:
  1.5 s; no scan); and a change shifts the place of every later row, so B's move rewrites their data a row at a time. Both
  grow with the module, not with the store; watch the logs for requests over 5 s and bound them if any appears.
