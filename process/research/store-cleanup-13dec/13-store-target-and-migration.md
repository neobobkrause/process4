# Store redesign: target design and migration plan (13 Dec 2026)

**Marks:** [M] measured here on synthetic data; [R file:line] read; [I] inferred; [U] unknown. Nothing in the repository was edited and no request went to the live store.

## Summary

- **Size.** The target tables hold civicsmith in about 0.13 GB and ten times civicsmith in about 1.4 GB [M]. That is against 9.2 GB today, and well under the 5 GB ceiling.
- **Speed.** Every store operation measured took under 100 ms for the largest module at civicsmith's scale, and under 170 ms at ten times, in local workerd [M]. The one exception is the saved state written to R2: 0.2 s, and 1.6 s at ten times.
- **Room first.** One small store-only change frees about 4 GB while the current tool keeps working, with no stop. It strips the uses rows from log events that were already applied; nothing reads them in normal operation.
- **One short stop.** Only the cut-over to the new tables needs a development stop, of about 30 to 60 minutes [I].
- **Three things I could not establish:**
  - the live per-kind byte split of the log;
  - whether Cloudflare's 10 GB limit counts `databaseSize` or the file;
  - what a `DROP TABLE` of several GB costs in production.

  The plan does not depend on any of them, but step C1 should start with a census.

Two caveats on the measurements. The synthetic product is slightly larger than civicsmith (211,559 use rows against about 186,000; 2.17 M places against 1.8 M; 4,108 edges against 4,106; 80,401 distinct user-provider-item against about 76,000). Written in today's row form it comes to 496 MB, against the 501 MB measured live for use rows, so the shape is close. The largest synthetic module has 6,978 precise rows; civicsmith's largest (plane) is about 10,000 [I].

## A. Target schema

### A1. The facts log

```sql
CREATE TABLE facts (seq INTEGER PRIMARY KEY, key TEXT NOT NULL, at TEXT NOT NULL,
  kind TEXT NOT NULL, actor TEXT, body TEXT NOT NULL);      -- body at most 8 KB (record.put and module.declared: 256 KB)
CREATE TABLE fact_keys (key TEXT PRIMARY KEY, h INTEGER NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE meta (k TEXT PRIMARY KEY, v) WITHOUT ROWID;    -- seq, cut, saved, shipped, schema, mode, migration cursors
```

**Which kinds are facts** (the list is `KINDS`, [R reducer.mjs:177-218]):
- Stay as facts: module.declared, charter.set, stop.set/lift, scope.widen, slots.set, owner.words, plan.set/advance, every job.* kind, tranche.dropped, notice.arrived, notify.done, the change signals, round.advanced, session.*, hook.post_tool_use, record.put, notice.carried/cleared/answered.
- Trimmed: notice.arrived carries `{module, provider, pr, n}` (its items become `notices` rows); notice.answered carries a count, not up to 5,000 file names.
- Folded into the merge or close fact (one act, one fact, requirement 33): uses.merged, uses.closed, uses.none, uses.copy.
- Not facts, written to tables with no log row: uses.set, uses.slice, uses.current, uses.projected, iface.record, notice.reasons. A put by key is idempotent by itself.

**Row sizes [M]:** 342 B a fact including overhead; 81 B a key (152 B if an index on `seq` is added; I recommend none, and pruning by a key cursor instead).

**What the saved state is, and the cut.**
- The tables are the record. Each write is one `transactionSync` that inserts the fact and replaces the rows it changes, as today [R worker.js:375-381]. So the tables always equal the fold of every fact.
- A saved state is those tables at one seq, written to R2 in parts of 8 MB of text, gzipped, with a manifest written last, under `blockConcurrencyWhile`.
- The log is cut only after the manifest is written: `DELETE FROM facts WHERE seq <= S`, in steps of 20,000.
- Requirement 34 then holds literally: saved state S plus the facts after S rebuild the tables. One miniflare restore test would prove it.
- Cadence: at each `round.advanced`, and when more than 5,000 facts or 24 hours have passed.

**Duplicates after a cut.** `fact_keys` outlives the cut. Keep each key 90 days, pruned at each cut by reading keys and deleting each by its own key. For a key older than that, the fold must ignore a second merged or closed fact for an ended job [I]; this needs a test.

**Backup (requirement 37).**
- Each saved state goes to R2 as above. Between them, the alarm ships the new facts as `facts/<from>-<to>.ndjson` at most every 5 minutes.
- A restore is the last manifest plus the tails. Facts lost in the final minutes are re-sent by `reconcile` from GitHub [R migrate.mjs:261-330].
- Measured: civicsmith's state, 19 MB of text, became 0.40 MB of gzip in 175 ms. Ten times: 185 MB became 5.0 MB in 21 parts in 1.6 s, with requests held meanwhile [M].
- A single-object snapshot fails at ten times ("Blob size 181755290 exceeds limit 134217728") [M], so parts are required.
- Cost: under 10,000 R2 writes a month and under 0.2 GB, inside R2's free allowances [I, public prices from memory].
- The R2 binding is declared but unused [R wrangler.toml:19-24]. Whether the bucket exists is [U].
- The point-in-time recovery functions (`getCurrentBookmark`, `onNextSessionRestoreBookmark`) exist in the runtime [M]. I propose them as the roll-back for migration steps; their production behaviour is [U].

### A2. Uses

```sql
CREATE TABLE module (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, ord INTEGER NOT NULL,
  cleared INTEGER NOT NULL DEFAULT 0);   -- the conversion's mark: an act, today in the set header [R usescmd.mjs:372]
CREATE TABLE lines (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, pr INTEGER);   -- 0 = current; one per open job's branch
CREATE TABLE uses_head (module INTEGER NOT NULL, line INTEGER NOT NULL, "commit" TEXT NOT NULL, reader TEXT NOT NULL,
  n INTEGER NOT NULL, s INTEGER NOT NULL, fn INTEGER NOT NULL, fs INTEGER NOT NULL,   -- counts and sums of sums: the check
  head TEXT NOT NULL,                    -- the small header, with the wildcard counts (wild_up, wild_up_c, wild_any, wild_any_c)
  seq INTEGER NOT NULL, PRIMARY KEY (module, line)) WITHOUT ROWID;
CREATE TABLE uses (module INTEGER NOT NULL, line INTEGER NOT NULL,
  uid INTEGER NOT NULL,                  -- 53-bit hash of (kind, provider, item, type, route, value, member), made by the tool
  provider INTEGER NOT NULL, root TEXT NOT NULL,   -- root: the item up to its first '.' or '#'
  item TEXT NOT NULL, kind INTEGER NOT NULL,
  rest TEXT NOT NULL,                    -- itemKind, route, standard, value, member as JSON; no places
  sum INTEGER NOT NULL, PRIMARY KEY (module, line, uid)) WITHOUT ROWID;
CREATE INDEX uses_item ON uses (provider, root, item, module, kind) WHERE line = 0;    -- (provider, item) -> users
CREATE TABLE use_places (id INTEGER PRIMARY KEY, module INTEGER NOT NULL, line INTEGER NOT NULL, file TEXT NOT NULL,
  sum INTEGER NOT NULL, places BLOB NOT NULL);
CREATE UNIQUE INDEX use_places_key ON use_places (module, line, file);
```

- **No set ids, chains or before and after sets.** A line's rows are replaced by key.
- **Wildcard rows** (`^` and `*`) are not stored; the head keeps four counts a module. Named-outside, package, mock, copy and order-fault entries are `uses` rows with their own `kind`.
- **Places are one blob a file**, not one row a use. A line shift then rewrites one file's blob and no use row. Each test name is stored once in its own file's blob; today test names are 59.8% of the bytes [R 02-measurements.md §6]. No dictionary needs collecting.
  - Encoding (`gen.mjs` encodePlaces/decodePlaces): a names table, then for each use its uid (7 bytes), a count, and (line delta, name index) as varints.
  - Measured: 2.17 M places take 33.5 MB (15.4 B a place) against 409 MB in today's JSON, a factor of 12 [M].
  - The store treats the blob as opaque; the tool decodes it. Split a file over 256 KB into parts.
- **Member matching** is by `root` equality, so the store returns candidates and the telling rules stay in the tool, as the review required.
- **No `main` line.** After a dropped tranche the tool refills the changed modules from the code (see D).
- **What the store offers the merge:** `mergeSwapDiff` reads both lines' (uid, sum), writes only the rows that differ to line 0, deletes the job's line, and returns the removed and changed uids for the length of the call.

### A3. Interface records

```sql
CREATE TABLE iface (module INTEGER NOT NULL, line INTEGER NOT NULL,   -- 0 current; a job's line; -pr = "before", until that merge's notify is done
  digest TEXT NOT NULL, means_version TEXT NOT NULL, reader TEXT NOT NULL, "commit" TEXT NOT NULL, record TEXT NOT NULL,
  PRIMARY KEY (module, line)) WITHOUT ROWID;
```

Records over 200 KB are not stored (the review's rule). Today they live in event bodies [R iface.mjs:66-76].

### A4. Notices

```sql
CREATE TABLE notices (told INTEGER NOT NULL, provider INTEGER NOT NULL, item TEXT NOT NULL, pr INTEGER NOT NULL,
  why INTEGER NOT NULL,                  -- bits: use, mock, named place, handle, relabel, resolves anew, type-only
  part TEXT NOT NULL DEFAULT '',         -- what changed, part by part, at most 500 characters
  job INTEGER, seq INTEGER NOT NULL, PRIMARY KEY (told, provider, item, pr)) WITHOUT ROWID;
CREATE INDEX notices_pr ON notices (pr, told);
CREATE INDEX notices_job ON notices (job) WHERE job IS NOT NULL;
```

Rows are deleted in the transaction of the fact that handles them: the carrying job's merge, a nothing-to-change close, notice.answered or notice.cleared. There is no reasons text. Lines are read from the told module's `uses` and `use_places` when the notice is opened.

### A5. Records

```sql
CREATE TABLE records (key TEXT PRIMARY KEY, data TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT NOT NULL, by TEXT) WITHOUT ROWID;
CREATE TABLE work (module INTEGER NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, seq INTEGER NOT NULL,
  PRIMARY KEY (module, id)) WITHOUT ROWID;   -- the waiting work, one row an entry
```

A waiting-work write becomes one row of about 1 KB instead of the whole 419 KB record. Its notice entries move into `notices`. The `round` record (about 86 KB a write [R store-check-09dec.md]) stays whole for now, because the fold reads its module list [R reducer.mjs:1027-1041]; split it later.

### A6. Folded state and views

`state_rows` stays as built [R staterows.mjs]. These maps go: uses_index, uses_pending, uses_branch, uses_past, uses_stale, uses_projected, iface, notice_reasons, notice_carried. Every view stays calculated when read from the in-memory state [R worker.js:557-574].

### Expected sizes

| Table | Rows, civicsmith | Bytes, civicsmith | Bytes, ten times |
|---|---|---|---|
| uses (precise, 211,559 synthetic) | about 186,000 real | 32.9 MB [M] | 382 MB [M] |
| uses_item index | same | 10.1 MB [M] | 124 MB [M] |
| named-outside, package and mock rows | about 70,600 | about 10 MB [I] | about 100 MB [I] |
| use_places (blobs 33.5 MB) | 4,535 files | 36.9 MB [M] | 391 MB [M] |
| iface (60 KB a module assumed [U]) | 203 | 12.4 MB | 125 MB |
| facts, uncut worst case | 30,000 | 10.3 MB [M] | 112 MB [M] |
| fact_keys | 100,000 | 8.1 MB [M] | 85 MB [M] |
| state_rows (6.4 MB of JSON; live is 11.6 MB [R 02-measurements.md]) | 4,604 | 9.9 MB [M] | 88 MB [M] |
| notices and indexes | 11,000 | 1.1 MB [M] | 11 MB [M] |
| records, work, heads | under 1,000 | 0.5 MB [M] | 3 MB [M] |
| **Total** | | **130 MB (node file); 116 MB (workerd `databaseSize`) [M]** | **1.40 GB; 1.25 GB [M]** |

The totals include the `fact_keys` seq index I advise dropping (7 MB, 73 MB), and exclude the [I] row. Open jobs' lines (13 today) add about 5 MB [I].

## B. Write and read paths

Times are the request seen from outside local workerd; rows are the cursor's own `rowsRead` and `rowsWritten`. "Median" is a 556-row module, "largest" a 6,978-row module. Add the network and the tool's child process for each call.

| Operation | What is sent and done in one transaction | Rows read / written | Time [M] |
|---|---|---|---|
| Push: read what the line holds | `GET /uses/ids` gives [uid, sum] and [file, sum] | 564 / 0; largest 6,987 / 0 | 6 ms; 8 ms |
| Push: a job's first, 5% changed | `POST /uses/put`: current copied to the line, changed rows and files by key, sums checked | 1,721 / 614; largest 21,303 / 7,352 | 7.5 ms; 39 ms |
| Push: later, 5% changed | same, no copy | 597 / 49; largest 7,358 / 379 | 6 ms; 39 ms |
| Whole module replaced by key | same | 1,120 / 569; largest 13,965 / 6,993 | 11 ms; 73 ms |
| Push: the rest | lease (unchanged), `PUT /iface` (1 row), fact job.head | 2 / 5 | 2.5 ms |
| Open | job.opened facts; notices of the module; told rows; places (6 to 7 blobs, 57 to 413 KB); carry | under 1,000 / tens | 2 to 5 ms each |
| Test, ready | one fact each | 2 / 5 | 2.5 ms |
| Told lookup, 10 items | `usersOf`: `json_each(?) CROSS JOIN uses INDEXED BY uses_item`, covering | 477 / 0 (457 candidates, 47 modules) | 2.8 ms |
| Told lookup, 200 items | same, one bound list | 2,724 / 0 (2,471 candidates) | 4.1 ms |
| Told lookup with full rows | plus each told module's rows by uid | 1,391; 7,666 | 4.7 ms; 11 ms |
| Merge | `POST /merge`: fact, `mergeSwapDiff`, iface swap, notices in, the job's notices out | 1,814 / 662; largest 22,568 / 8,143 | 5.7 ms; 28.5 ms |
| Merge by re-keying (not recommended) | delete current, `UPDATE line` | 3,356 / 1,684; largest 41,922 / 20,963 | 6.3 ms; 84 ms |
| Next-job, dashboard, brief, merge-queue | in-memory state plus up to 4 record rows | under 10 | not measured; no SQL on the state |
| State write, handover | one record replaced and one fact, with `base` as today [R worker.js:363-367] | 2 / 6 | about 3 ms |
| Round-done | record, round.advanced fact, then save and cut on the alarm | see below | |
| Append a fact; a duplicate | key check, insert, key, state row | 2 / 5; 1 / 0 | 2.5 ms; 2.1 ms |
| 1,000 facts in one request | | 2,000 / 5,000 | 45 ms |
| Cold start (load the saved state) | read `state_rows` | 4,604 rows, 6.3 MB | 23 ms; ten times (56 MB) 208 ms |
| Cut the log | 30,000 facts and 33,332 keys, 2 steps | 156,669 / 63,334 | 201 ms; worst step 143 ms |
| Leases, sessions | unchanged | about 10 | not measured |

- **Ten times scale:** the largest module there (11,828 rows) took 96 ms for a first push, 50 ms later, 72 ms for the merge swap, 131 ms whole, and 165 ms for the re-key swap [M].
- **Joins are pinned.** The unpinned lookup gave the same plan locally (2,724 rows) [M], but the object's statistics are not something to rely on, and an earlier unpinned join scanned 9.9 million rows [R notice-redesign README]. `ANALYZE` runs in local workerd [M]; production is [U].
- **Deletes and updates go by primary key or rowid, one statement a row.** An `IN (subquery)` delete of keys read about 100,000 rows more than needed until I rewrote it [M]. This is the 9 Dec lesson again [R store-stalls-09dec.md:81-86].
- **Limits confirmed in workerd [M]:** a compound SELECT takes 5 terms (6 fails); 100 bound values (101 fails); `PRAGMA page_count` and `freelist_count` are refused; `dbstat` is absent; `VACUUM` is refused. Lists therefore travel as one `json_each(?)` value.
- **At ten times the jobs, the folded state does not fit.** 56 MB of JSON will not sit safely in a 128 MB isolate [I]. Ended tranches' jobs must leave the state (PR 12).

## C. Migrating the live 9.2 GB object

**The invariant.** Exactly one set of tables is the record, named by `meta.mode`. Every step is one transaction of at most about 16 MB or a few thousand rows, with its cursor in `meta`. Nothing is written until about 4 GB has been freed. A step killed midway rolls back with its cursor unmoved, and the alarm runs it again.

| Step | What it does | Frees / writes | How long | Product meanwhile | Check | Way back |
|---|---|---|---|---|---|---|
| C0 | Store-only: refuse `/admin/rebuild` and the automatic uses rebuild [R worker.js:209-214]; add a bounded census of events by kind | nothing | minutes | works | census totals | redeploy |
| C1 | Strip the bulk from applied events, by seq: uses.slice loses `$.rows` and `$.gone`; superseded record.put other than round and stop keep `{key}` | about 4 GB plus the record versions [U]; peak never rises | about 250 steps of 16 MB [I] | works; current tool unaffected | `db_bytes` falls; uses tables untouched | none (only replay and export are lost) |
| C2 | Create the new tables; backfill each module from its current `uses_rows` into a staging line, then swap; also branch sets | writes about 0.1 GB; peak about 5.3 GB | about 62 steps of 8 MB, a few minutes [I] | works on the old tables | per-module edge and place digests, old against new, in the store; tool read-both on a sample; refill dry run on 5 modules | drop the new tables |
| C3 | Release the tool that speaks both forms; products move by version move | nothing | none | works | | |
| C4 | Cut-over, under the owner's stop: bookmark; re-run backfill for modules whose set changed; verify; fill `notices`; set mode 2; smoke test; lift | small | **30 to 60 minutes stopped [I]** | stopped | told set of the last merge equal under both | mode 1 while stopped; after the lift, refill from code or the bookmark |
| C5 | After 2 to 3 clean days: drop the old uses tables and indexes one at a time; save the first state to R2; copy keys; delete events in steps; drop `events`; remove the dead state maps in place | about 2.6 GB of tables, then the rest of the log including 2.6 GB of reasons text; final about 0.15 to 0.3 GB | minutes | works | size; a restore test from R2 | none; old data is gone |

Notes on the steps:

- **Why C1 is safe.** The strip is exactly what the fold already reads (`FOLD_BODY`, [R worker.js:97-101]), so a refold gives the same state. Only the uses rebuild, `usesRetire` and the export read those bodies [R usestable.mjs:350-432, worker.js:509-520]. Seq, key and hash stay, so the current tool's re-sends still collapse.
- **C1 measured.** 362 MB of bodies stripped in 22 steps, 15 to 56 ms each, about one row written per event; `databaseSize` fell from 482 MB to 128 MB while the file stayed 482 MB. New rows then reused the freed pages (size up 90 MB, file unchanged) [M].
- **C2 measured.** The transform of the whole product from today's row form (496 MB) took 3.05 s of CPU at 162 MB/s, and gave 33.3 MB of blobs [M node]. The largest module (15.6 MB) took 105 ms.
- **C4 notices source.** I would fill `notices` from the stored notice.arrived bodies of unanswered notices [I; R reducer.mjs:951-982]. Whether those bodies hold every changed item name needs checking before the build.
- **C5 drops measured.** `DROP TABLE` of a 600,000-row, three-index table (120 MB) took 54 ms and billed 0 rows. Deleting it in steps of 50,000 took 176 to 600 ms a step and billed 600,000 rows [M]. Deleting 2,000 event rows took 19 to 34 ms [M]. If a production drop is ever rolled back for CPU, fall back to the stepped delete (about $3.50 billed [I]).
- **Not required:** the 140 "past" sets in the tables (379,670 rows [R 02-measurements.md §1]) go by themselves if ARCH runs or clears the owed notifies.

**How the tool and store versions line up.**

| | Store today | Store with new tables, mode 1 | Store in mode 2 |
|---|---|---|---|
| Current tool | works | works (old paths intact) | uses and reasons writes refused, with the reason (requirement 32) |
| New tool (reads `caps` from `GET /uses`, as it does today [R views.mjs:323]) | works, old paths | works, old paths | works, new paths |

So mode 2 is set only under the stop, once every session of the product is on the new tool. The old store code is removed only when no product is on the current tool.

## D. What is given up

- **Rebuild by replay of uses** ([R usestable.mjs:398-432]). Replaced by a refill from the code.
  - No such command exists today. `p4 uses migrate` reads uses files at the tip [R migrate.mjs:337-354], and in store mode there are none [R usescmd.mjs:10-12]. `p4 uses <module>` reads one module from code and prints it.
  - The path to build on is `sendMergedUses`, which already reads modules from code at a commit and sends them as current [R usescmd.mjs:335-381]. Proposed: `p4 uses refill [--modules a,b | --all] [--dry-run]`.
  - Cost for 203 modules at 15 to 20 s each: 51 to 68 minutes with one reader, about 13 to 17 minutes with the four readers `readersFor` allows [I; R usescmd.mjs:79]. The store side was 6.9 s and 432,391 rows written (about $0.43) [M].
- **`?asof` reads** ([R worker.js:321-325, 529]). Gone. The bounded window still answers why, moved and told [R history.mjs:1-22]; older history is in GitHub.
- **Whole-log export** (`state export`, [R migrate.mjs:53]). Replaced by the R2 saved state and tails, and an export that reads the tables.
- **Form-version rebuilds** (a refold on `REDUCER_VERSION`, [R worker.js:194-207]; the uses form rebuild). Replaced by numbered in-place migrations in `meta.schema`, each a bounded alarm job.
- **Interface records and reasons text in the log.** Records move to rows; reasons are worked out at open.

## E. Risks, tests and order of work

**Risks.**
- **The size limit's meaning is unknown** (`databaseSize` against file). C1 only frees, so it is safe either way. Watch `db_bytes` after each phase.
- **A production plan may differ from the local one.** Keep the write meter [R worker.js:86-94] on every new write, pin every join, and key every delete.
- **A late duplicate after its key is pruned.** Needs the fold guard and a test.
- **Backfill fidelity** for mocks, routes, cut entries (19,923 rows are parts today) and named-outside rows. Covered by the digest check, the read-both, and the refill dry run.
- **The notice step redesign must land first** for the `notices` table to replace the reasons text (its stages 1 and 2). Until then the 2.6 GB of reasons stays, which is why C1 targets uses bodies.
- **The folded state grows with jobs.** Needs ageing before about three times today's job count [I].
- **Largest real modules exceed my synthetic largest**; parts of a put are needed for a module over about 1 MB of rows.

**Tests to keep:** service.test.mjs (keys, idempotency, concurrent writers, records, restart), staterows, transition, views, marks, latenotice, standingpass, archblock, hook, recordcas-compat, compat-civicsmith.
**Tests retired with their code:** usesbranch, usescompat, usesform, usesnarrow, usespages, noticereasons, iface, history's `asof` cases.
**New tests, all on workerd:**
- strip: the fold is equal before and after; re-sends still collapse; a killed step restarts;
- put by key: sums refused when wrong; parts; rows-read bounds asserted;
- the merge swap: equal to a whole replace; the reverse index exact;
- `usersOf` against a plain-JS oracle;
- backfill: digests equal on fixtures taken from the current row form;
- mode switch: the current tool's kinds refused with the reason;
- cut and restore: saved state plus tail equals the tables;
- key pruning.

**Order of work**, each pull request leaving the system working (lines are code plus tests, rough):

1. Store: strip in steps, rebuild refused, census. 250 + 200. Deploy first.
2. Store: places codec, new tables, operations and dormant endpoints behind `mode`. 600 + 500.
3. Store: backfill, digest check, `/admin/switch`. 350 + 300.
4. Tool: uses writer and reader over the new paths, chosen by caps. 700 + 500.
5. Tool: `p4 uses refill` and a check. 250 + 200.
6. Tool and store: the merge and close transactions. 300 + 300.
7. Store: `iface` rows. 150 + 150.
8. Tool and store: the `notices` table, no reasons text. 600 + 500.
9. Tool and store: waiting work as rows. 300 + 250.
10. Store: facts, keys, the cut, R2 saved state and tails; tool: `p4 state restore`. 500 + 400.
11. Store: old tables and events dropped, state migrated in place, dead code removed. +300, about −2,500.
12. Store: ended tranches' jobs leave the state. 200 + 200.

Pull requests 1 to 3 change the store only and can be deployed before any product moves.

## Files

Everything is in `/tmp/claude-0/s/370817698961/scratchpad/store-plan/`:
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/ops.mjs` — the DDL and every operation
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/gen.mjs` — the synthetic data and the places codec
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/bench-node.mjs` — local SQLite run
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/bench-workerd.mjs` — workerd run
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/wk/worker.js` — the bench object
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/mig-workerd.mjs` — the migration steps
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/backfill-node.mjs` — the backfill transform
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/pitr.mjs` — the bookmark probe
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/out-node-1.json`
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/out-node-10.json`
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/out-workerd-1.json`
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/out-workerd-10.json`
- `/tmp/claude-0/s/370817698961/scratchpad/store-plan/out-mig.json`

One thing to know: the repository checkout moved to `work/store-use-rule-13dec` while I worked, so `process/research/notice-redesign-13dec/` is not in the working tree. I read it from commit 95e09eb.
