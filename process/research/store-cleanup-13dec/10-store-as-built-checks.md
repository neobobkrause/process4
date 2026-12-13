# Process4 store: how it is used, what was decided, and what "database, not git" would change

Read-only. Repository at `95e09eb` (main). Live store: 6 GETs, about 1 MB in all (`/stats`, `/uses`, `/told` twice, `/ledger`, `/notice/reasons?all=on`), 13 Dec about 05:10Z. No write, no GitHub.
Marks: **read** (file:line), **measured** (live store today, or a dated research file named), **inferred**, **unknown**. Paths are under `/home/user/process4/`.

Headline findings:
- The store is an append-only log with tables derived from it; the design text asks for records "each rewritten in place". (read)
- Neither the design nor an owner decision calls for the log. It came from PROCESS's worker prototype of 27 Nov and PROCESS's own rulings. (read)
- Live today: 9.27 GB database, 98,941 events. 2.61 GB of that is notice-reasons text that lives only in log bodies. (measured)
- 820 uses sets are kept whole in the log for 203 modules; 513 of them have no rows in any table and exist only so the log can rebuild. (measured)
- The orphan-leak hypothesis holds by reading; whether orphans exist on civicsmith is unknown.

---

## 1. The store's architecture

### The log
- Table `events (seq AUTOINCREMENT, key UNIQUE, at, received, kind, actor, body TEXT, hash)`. (read `service/src/worker.js:141-142`)
- Every POST `/events` inserts one row with the whole body, then folds it, in one transaction. (read `worker.js:375-381`)
- One body is at most 256 KB; a `record.put` at most 600 KB. (read `worker.js:18-23`)
- The file's own header says "append-only event log … derived views from the folded state". (read `worker.js:1-3`)
- It is not strictly append-only: bodies are later overwritten in place with small stubs (`UPDATE events SET body`). The row, key and hash always stay. (read `usestable.mjs:367`, `iface.mjs:56`, `noticereasons.mjs:286`, `worker.js:495`)
- Nothing ever deletes an event. "The authoritative event log is NEVER pruned". (read `service/src/history.mjs:15`)

### What is derived from it
- **Folded state**: `reducer.mjs` `apply`, version 19 (read `reducer.mjs:171`). It is held in memory and in table `state_rows (part, key, ord, v)`, one small row per job, module, session and so on, written only where an event changed it. (read `staterows.mjs:1-26, 31-34`)
- The old one-row `snapshot` table is emptied on every load. (read `worker.js:144, 208`)
- **Uses tables**: `uses_rows`, `uses_names`, `uses_heads`, `uses_current`, `uses_gone`, `uses_meta` (read `usestable.mjs:43-59`). The file states "They are a function of the log … a replay from the first event rebuilds them exactly". (read `usestable.mjs:6-8`)
- **`records` table** `(key, data, seq, at)`: upserted in place at each `record.put`. (read `worker.js:145, 378`)
- **Leases** (`push_leases`, `write_leases`, `write_reserve`): tables only, never in the log; "a lease is pacing, not a fact of development". (read `worker.js:146-154`)

### What is folded on load, and from where
- Normal start: the state is read from `state_rows`; only events after the saved seq are folded. `/stats` today says `loaded: snapshot`. (read `worker.js:194-199`; measured)
- Whole-log refold from event 1 happens when the reducer version or state form changed, or on `POST /admin/rebuild`. (read `worker.js:201-206, 643-653`)
- The refold strips the bulk in SQL first (`FOLD_BODY`: rows, heads, interface record, reasons text), so the fold never reads bulk. (read `worker.js:95-101`)
- Uses tables are rebuilt from event 1 only when `USES_FORM_VERSION` changes, their cursor disagrees with the log's top, or on admin rebuild; in 8 MB steps across requests and alarms. (read `worker.js:209-214, 287-301`; `usestable.mjs:398-432`)
- `?asof=<time>` on any view folds the whole log afresh per request. (read `worker.js:321-325, 529`) Whether that still completes at 9 GB: unknown.

### Per kind of data

| Data | Where stored | Old versions | What retires them | What reads the log body after it is applied |
|---|---|---|---|---|
| Uses sets and rows (`uses.slice`, `uses.set`) | Both: log body and `uses_rows`/`uses_names`/`uses_heads` (read `usestable.mjs:84-95`) | Tables keep only "live" sets. The log keeps live sets plus every set each was formed from (read `reducer.mjs:1277-1294`) | `usesFollow` then `usesRetire` stubs the events of sets no longer kept (read `usestable.mjs:324-372`) | Uses-table rebuild (`usestable.mjs:417`); `GET /events` export; `usesRetire` |
| Old whole-block `uses.projected` | Log only | Tombstoned by `POST /uses/retire` (read `worker.js:488-500`) | manual | nothing |
| Interface records (`iface.record`) | **Log body only**; the fold keeps an index of seqs (read `iface.mjs:7-12`) | Newest 2 per module (`IFACE_KEEP`, `iface.mjs:15`) | `ifaceRetire` stubs the body (`iface.mjs:47-60`) | `GET /iface` reads the record from `events` by seq (`iface.mjs:72`) |
| Notice reasons (`notice.reasons`) | **Log body only**; the fold keeps an index of seqs (read `noticereasons.mjs:8-17`) | A replaced set, or one whose job merged or closed with nothing to change, or cleared or answered | `reasonsFollow`/`reasonsRetire` (`noticereasons.mjs:258-293`) | `GET /notice/reasons` reads `text` from `events` (`noticereasons.mjs:432`) |
| `record.put` (round, waiting-work, handovers, stop, wakes, roles) | Both: whole body in the log every write, and `records` replaced in place | **Every old version stays in the log forever** | nothing | A refold reads only the `round` and `stop` bodies (read `reducer.mjs:1016-1043`); every reader reads the `records` table (`worker.js:547, 624-628`) |
| Job, merge, test, session, notice events | Log (small) and state rows replaced in place | Log keeps all | nothing | Refold, `--asof`, export |
| The owner's words (`owner.words`) | Log body, and folded into `s.words` (read `reducer.mjs:715`) | all kept | nothing | Refold |

Measured on 9 Dec (`process/research/store-check-09dec.md:14-41`):
- `uses.slice` was 97.2% of log bytes, and those rows duplicated `uses_rows` ("held twice").
- 804 superseded `record.put` bodies (10 MB) were read by nothing.
- Today's split of the log by kind is unknown; summing it reads every body and held the object 7-9 s when it was 0.9 GB. (read `worker.js:632-633`)

### Measured today
- `/stats`: 98,941 events; database 9,266,835,456 bytes; folded state 12.5 MB in 9,483 rows.
- Notice reasons: 1,237 sets in the index, 1,236 still held whole. 2.61 GB of text in 11,958 event bodies, 2.36 million reasons, in no table.
  - 1.13 GB is carried by open job 2204 (plane); 0.51 GB by open job 2213 (journey-check).
  - 0.66 GB is in 776 sets with no carrier.
  - 4 sets whose carrier already merged are still held (0.9 MB).
- Uses (`/uses`): 203 current sets, 158 of them formed from a change.
  - Chain lengths 0 to 8: 45, 52, 40, 21, 17, 8, 11, 5, 4 modules.
  - 820 distinct sets are kept whole in the log. 307 are live in tables: 203 current, 91 before/after sets of merges, 13 branch sets.
  - **513 sets are bodies in the log with no rows in any table**, kept only as bases of a chain.
- The rest of the 9.27 GB (tables, indexes, free pages; stubs free no file space, there is no VACUUM): unknown.

### What would break if bulk bodies were never written to the log
1. The uses-table rebuild from the log. (`usestable.mjs:398-432`; triggers `worker.js:209-214, 532, 643-653`) A form change would need an in-place table migration, or a re-send from the code.
2. `GET /iface` and `GET /notice/reasons`, which read from `events`. They need tables. (`iface.mjs:67-76`; `noticereasons.mjs:393-438`)
3. `p4 state export`, the whole-log JSON backup. (`tool/lib/migrate.mjs:67`) It would no longer carry bulk; `state export --uses` already reads the tables. (read `store-check-09dec.md:63-66`)
4. The guarantee "The log rebuilds" (`process/research/load-bearing-07dec.md:19`), for these data only.
5. Tests that assert rebuild and retire behaviour. Lines mentioning rebuild or retire: `service/test/service.test.mjs` 55, `noticereasons.test.mjs` 33, `usesbranch.test.mjs` 16, `usescompat` 10, `usesform` 10; `tool/test/noticestore.test.mjs` 30, `usesservice.mjs` 22, `usesmigrate` 13, `usesstore` 13. (measured by grep)

Not broken:
- The fold, refold and `--asof`: they already strip bulk. (read `worker.js:95-101`)
- Duplicate collapse: it uses the stored key and hash, never the body, except `sameOpening` for `job.opened`. (read `worker.js:349-357`)
- Uses rows of sets still arriving: they are already written to the tables as each slice lands. (read `usestable.mjs:84-95`)

### Size of the change "bulk in tables only, replaced in place; the log keeps small facts" (inferred)
The mechanism already exists: a stub that keeps seq, key and hash. The change is "write the stub at insert time instead of later".
- `worker.js` `append` (line 376): insert a stub for `uses.slice`, `uses.set`, `iface.record`, `notice.reasons`, and `record.put` other than `round` and `stop`. About 20 lines. `FOLD_BODY` becomes unnecessary.
- `usestable.mjs`: `usesRetire`, `usesRetireAll`, `retirePlan`, `retireCandidates`, and the retire half of `usesFollow` go (about 110 lines). `usesRebuildStart/Step` and its callers in `worker.js` go or become a table migration (about 80 lines).
- `reducer.mjs`: `keptUsesSets` and the `chain` fields in `usesCurrent`, `usesPastPush`, `usesMerged`, `usesCopy` are no longer needed (about 15 places).
- `iface.mjs`: a table for the record; `ifaceRetire` becomes a DELETE (about 30 lines).
- `noticereasons.mjs`: a table for the parts; `reasonsRetire` becomes a DELETE; the `seqs`/`old` bookkeeping simplifies (about 60 lines).
- Tool: `USES_DELTA_DEPTH` and its two checks (`tool/lib/usesstore.mjs:48, 97, 226`); the `state export` wording.
- A one-off migration of the live object: move held reasons and interface records into tables and stub the existing bodies, in bounded steps.
- Roughly 300 to 400 lines changed or removed in `service/src`, about 30 in the tool, about 10 test files reworked.

---

## 2. Was this discussed or decided before?

### The design text asks for records rewritten in place
- "The shared state is a small fixed set of records, each rewritten in place. Each record has one writer." (read `design/04-roles-and-sessions.md:13`)
- "A product may instead keep the shared state in the tool's operational store … There it is the one source of truth for the build state, read and written only by the tool". (read `design/04-roles-and-sessions.md:28`)
- "The operational store. … a worker with one durable object per product … The records are the same; the tool reads and writes them there". (read `design/06c-the-tool.md:12`)
- `design/09-hosting-cloudflare.md` is about the product's hosting only and says nothing of the store. (read, whole file)
- "append-only", "event log", "event-sourced" appear nowhere in `design/` or `build/`. (measured by grep)

### Who chose the log
- A worker for PROCESS #21, 27 Nov: "holding an append-only event log and views derived from it". (read `process/research/admin-tool-27nov/h-architecture.md:11-12, 47-48`)
- The same worker's report says it departed from the design: "State shape: a log plus a fold, not records. The design's records are rewritten in place (build text 5 §1); here the truth is the event log and every view is derived." (read `admin-tool-27nov/i-prototype.md:69-71`)
- PROCESS's concrete design of 30 Nov carried it on, with R2 for "events past a retention window once folded into a durable snapshot … so the DO stays small". (read `process/research/admin-tool-design-30nov.md:67-78`)
- The owner's marked words chose Cloudflare and the scope, not a log: "Decision: Use Cloudflare as the admin tool store using the in-between capable design" (30 Nov 2026). (read `process/decisions/admin-tool.md:60-62`)
- His unmarked words the same day point the other way: "while github's design doesn't readily lend itself to deletes, R2 does. The admin tool's use of R2 will include transient state that can, after a point, be cleaned out to keep the store's size fairly minimal." (read `admin-tool.md:70-71`)
- The decision record's own summary says "live event log and folded views (kept lean)" plus an R2 bucket aged out. (read `admin-tool.md:10-12`) R2 is bound and unused. (read `service/wrangler.toml:26-31`)
- "The event log is never pruned" is a PROCESS ruling in its implementation plan, not his word. (read `process/research/build-plan-implementation-plan-06dec.md:22`)
- "The log rebuilds" is guarantee 8 of PROCESS's analysis (`load-bearing-07dec.md:19`). His decision took the package: "Decision: B; pause in an outage; keep the trimmed copy All of this, but only if this won't materially slow down civicsmith development going on at the same time." (7 Dec; read `process/decisions/build-plan-redesign.md:137-139`)

### His decisions on the store in the week before 13 Dec
(read `process/decisions/build-plan-redesign.md:128-161` unless said)
- 6 Dec, data boundary: "(3) agreed". The recorded rule: the store is "the stable, authoritative single source of truth"; "Rebuilding the store from GitHub is disaster recovery"; "retention is pruned to what a named interface question justifies; everything else ages out". (lines 62-83)
- 6 Dec, uses data: "Decision: C, without limits on per-module of space (not needed because it's read a piece at a time)". The option C he was shown, written by PROCESS, said the rows are kept "in its own SQL table … replaced per module when its projection changes, and rebuildable from the events (refold-safe, like everything else)". (read `process/research/uses-store-targeted-06dec.md:42-51`)
- 6 Dec, after the log grew 7.3 MB to 184 MB and the database 8.8 MB to 475 MB: "Decision: The fix I'd make (three corrections, no new gates or stops): approved". The three are stubs for replaced sets, a form version for the tables, and sending changes. (read `uses-store-targeted-06dec.md:57-77`) These are the patches that keep the log affordable.
- 9 Dec: "1. Decided: the where everything goes table looks correct"; "1. The design says that the system should kep all records until they're no longer needed. So, Decided: A".
- 9 Dec: "Decision: stop storing takes-in records". (read `process/decisions/uses-records.md:22-25`)
- 10 Dec: "Decision: keep a notice's reasons in the store, not in GitHub comments; bring it in when proven". (read `process/decisions/notice-reaches.md:83`)
- 11 Dec: a notice answered in the store; the write budget as one pool in the store.

### The 9 Dec store check
- It found the uses rows "held twice" (790 MB) and put options: 0 no change; A delete 10 MB of dead data; B "hold the uses rows once" by moving slice rows to R2. PROCESS recommended 0. (read `process/research/store-check-09dec.md:68-80`)
- No option offered "tables are the record; no bulk in the log". (read)
- No owner answer on 0/A/B is recorded in `process/decisions/`. (measured by grep) "The store choice (A/B/C) stays his." (read `store-check-09dec.md:79`)

### Conclusion
- No decision record or research file frames "database versus log" as a choice put to the owner. (measured by grep over `process/decisions` and `process/research`)
- No design text and no marked decision calls for an append-only log. The design says rewritten in place; his spoken direction was to clean out and stay minimal.
- The log came from PROCESS's worker and was carried by PROCESS's rulings. He approved packages and patches that contained it, not the log itself.

---

## 3. Uses on push

### Is the whole module re-read at every push?
Yes, for a job's own module, from the first push where any of its files differ from the merge base. (read `tool/lib/usescmd.mjs:124-131`)
- The comparison is base to head, not last push to this push, so every later push re-reads the module even if that push touched none of its files. (inferred: `writeUsesFiles` has no digest test)

Each such push does this:
1. Writes the head and base commits out to a temp folder and loads both trees. (read `usescmd.mjs:190-192`)
2. Reads the module's current set from the store, whole, for its copies. (read `usescmd.mjs:199`)
3. Reads the module from code: a full type-checked reading, plus `moduleMeans` for takes-in, which is then not stored. (read `usescmd.mjs:53-70, 200`)
4. Reads the branch's held set from the store, whole, in pages, to compare. (read `usescmd.mjs:211-219`)
5. Where it differs, reads the held set's row identities again and sends a change or the whole set. (read `tool/lib/jobevents.mjs:387-401`; `usesstore.mjs:178-193`)

So the held set is read from the store up to three times per push.

### Cost (measured in research)
- 26 Nov: "each rewrite is a full type-check, about 15-20 s" a module on civicsmith. After the sharing fix only a synthetic product was timed: 167 ms to 28 ms a module. "Unknown: how much of civicsmith's 15-20 s a module is checking that cannot be shared." (read `process/research/uses-rewrite-slow-26nov.md:5-8, 48-58`)
- 7 Dec: "Not measured: the time a push spends re-reading". (read `process/research/uses-and-notices-07dec.md:56`)
- 9 Dec, store side: filings' push wrote about 676,000 rows in one request and ran 30 to 39 s, twice killing the object. After fixes, 6.9 s (5.2 s CPU). (read `process/research/store-stalls-09dec.md:17-27, 80-88`)
- "Every push rebuilds a module's whole set in the store; today's store failures grew with that size." (read `process/decisions/uses-records.md:10`)
- Today's time per push on civicsmith: unknown.

### Change or whole
A change is sent unless one of these holds (branch push: `usesstore.mjs:223-243`; main line: `95-116`):
- no complete held set for the branch or current line;
- the reader version differs;
- the held set's chain is already 8 long (`USES_DELTA_DEPTH`, line 48);
- a set of the module is ready but not formed;
- the change does not reproduce the rows;
- the change is not smaller than the whole.

On the store, a change is formed only where base plus change is at most 100,000 rows and the digest matches; otherwise it stays pending and the base stands. (read `usestable.mjs:131, 196, 233-243`)

### Is the chain ever collapsed?
- Only by the tool sending the set whole after 8 changes; a whole set carries no chain. (read `usesstore.mjs:97`; `reducer.mjs:1146`)
- The store never collapses it: each formed set's chain is the previous chain plus its base. (read `reducer.mjs:1172, 1177`)
- The chain has one purpose: `keptUsesSets` keeps those sets' events whole so a replay of the log can form the set again. (read `reducer.mjs:1286-1294`; `usestable.mjs:255-257`)
- No reader reads a chain set's rows; the tables hold none. (measured: 513 such sets today)

### Could a set simply replace the module's rows, with no chain?
Yes. (inferred)
- The table side already does it: where the base is no longer live, `usesSwitch` deletes the removed rows, re-points the rest to the new set id and rewrites moved rows in place. (read `usestable.mjs:290-306`)
- Three lines must stay distinct:
  1. The current set at the tranche tip.
  2. Each open branch's set. `related`, the test scope, `uses`, the preflight and the conversion report read it, and the merge makes it current without re-reading. (read `tool/lib/usesread.mjs:3-6`; `usescmd.mjs:325-333`)
  3. A merge's before set, and its after set if a later merge replaced it, until that merge's `notify.done`. Notify compares the two sides and may run after later merges. (read `reducer.mjs:1202-1211, 1265-1271`; `tool/lib/notify.mjs:580`)
- Rows keyed by (module, line) with line = current, branch name or merge number would cover all three. This would remove content-hashed set ids, chains, `keptUsesSets`, `USES_DELTA_DEPTH` and the whole re-send every 8 changes.

Side finding (measured, `/uses`): 88 past entries from 68 merges are held, some since 9 Dec, because their `notify.done` never came.
- `/told?pr=2444` answers "the store knows no pull request 2444"; that entry spans many modules.
- They are bounded at 4 a module (`USES_PAST_CAP`, read `reducer.mjs:1080`).
- They keep 91 non-current sets' rows in the tables and 255 chain sets whole in the log.

---

## 4. The orphan leak candidate (`worker.js:237-274`)

The hypothesis holds by reading. (inferred from code; not observed on the live store)

- `take` computes `before[m]`, the sets kept before the event, then folds. (read `worker.js:238-244`)
- If the module has a ready change set of 20,000 rows or more, it skips `usesFollow` for that event: `continue`. (read `worker.js:254, 260-263`) Retirement happens only inside `usesFollow`. (read `usestable.mjs:335-337`)
- `followDeferred`, on the alarm, calls `usesFollow` with `before = keptUsesSets(this.state, m)` computed after those events. (read `worker.js:266-271`)
- So any set that left "kept" during a skipped event is in neither list and is never stubbed.
- `followDeferred` visits only modules that still have a ready pending set. If that set has gone (its branch merged or closed, or the cap of 4 pushed it out), the module is never followed at all. (read `worker.js:269`; `reducer.mjs:1139-1140, 1259-1262`)

Concrete path:
1. A large change set becomes ready but cannot be formed: over 100,000 rows, a digest mismatch, or its base is no longer current. It stays pending (`usestable.mjs:196, 235-240`), so `bigReady` stays true for every later event of that module.
2. The tool, seeing a ready-but-pending set, sends the next set whole. (read `usesstore.mjs:97, 226`)
3. The whole set completes and replaces the current one. The old current set and its chain of up to 8 leave "kept". The retire is skipped.
4. Their whole bodies stay in the log, referenced by nothing.

The same happens for a job that pushes a large change and merges before the alarm runs. (inferred)

- The only cleaner is `POST /uses/retire` (`usesRetireAll`), which scans a module's keys in the log. (read `usestable.mjs:375-382`; `worker.js:488-500`)
- Also: an alarm whose `followDeferred` throws reloads and logs but is not rescheduled until the module's next event. (read `worker.js:304, 316`)
- Whether orphans exist on civicsmith, and how many bytes: unknown. Checking needs the keys of every `uses.set` event compared with the 820 kept sets, a log scan beyond this budget.
- This whole class exists only because bulk sits in the log and must be stubbed afterwards.

---

## 5. Can `uses_current` be wrong?

### Against the fold: no, by construction
- `uses_current` is rewritten from `s.uses_index` for each touched module after every uses event, in the event's transaction. (read `usestable.mjs:97-98, 111-113`)

### Against the code at the tranche tip: nothing checks it
What keeps it right:
- A whole set of the main line becomes current when its last part arrives, "the latest to complete". (read `reducer.mjs:1124-1125, 1146-1150`)
- `uses.current` is written only by the object, after it formed the change and matched row count and digest. (read `usestable.mjs:233-243`; `worker.js:344`)
- `uses.merged`, sent by `p4 merge`, makes each branch set current, or flags the module stale where its base was replaced meanwhile. (read `reducer.mjs:1218-1242`)
- The tool then re-reads at the merge commit every stale module, and every module the merge changed that had no branch set, and sends those as current. (read `usescmd.mjs:343-378`)

Ways it can be wrong (inferred):
- A merge made outside `p4 merge` sends no `uses.merged`.
- A branch set is the reading at the job's head, not at the merge commit. A provider's change on the tranche in between is caught only by the stale test or by `p4 test` merging the base in first.
- Two whole sets racing: the later to complete wins.

One drift measured in research: the index's row counts say 509,181 against 448,585 rows actually held, stale since the takes-in drop. (measured `process/research/notice-redesign-13dec/02-measurements.md:22`)

### `p4 uses verify`
- It is the migration's check. Part (a) puts every module's set together from the store and compares it byte for byte with git's uses file at the tranche tip and at main. (read `tool/lib/usesverify.mjs:1-13, 62-81`)
- Part (b) works out the last N merges' notices both ways, then `related` and `check` for the told modules. (read `usesverify.mjs:226-271`)
- On a migrated product git holds no uses file, so every module reports "the store holds a set …, git no uses file there". Part (a) cannot serve as a standing check. (inferred from `usesverify.mjs:72`)
- `--reads` compares two ways of reading the store, not the store against code. (read `usesverify.mjs:168-208`)
- Cost: it reads every set whole (about 590 MB of rows on civicsmith, measured `02-measurements.md:26`) on two lines, plus N notify runs twice. No timing is recorded. (unknown)
- The only code-against-store comparison after migration is per module: `p4 uses <module>` prints "the same as / differs from the set the store holds" (read `usescmd.mjs:300-304`), and each push compares the modules it touches.

---

## 6. The coding standard

### What the rules require (read `build/02c-the-coding-standard.md:29-51`)
- **R1**: "No expression's type is or contains `any`." Every value must have a known type. The tool lists one place per expression. (read `tool/lib/notice/refs.mjs:1791`)
- **R6**: when a value is handed to a place expecting another type, each writable member must be exactly the same type unless the receiving type says `readonly`; and no member may be widened into an optional one. (read `refs.mjs:1496-1526`)
- **S4**: every exported item states its types in JSDoc; the type checker runs strict over code and tests; another module's type is never relabelled as one's own; a caught error is read only after `instanceof`. In practice most S4 places are the strict checker's own complaints (read `refs.mjs:1719`); the rest are an export with no stated type (`refs.mjs:2412`) or a relabel (`refs.mjs:1450`).
- **R14**: every use of a Node, workerd, language or package facility is on the product's facility list; a facility that reaches outside is used only in a boundary module.
- **S5**: no path into another module's folder; use that module's accessor or an import.
- **S6**: another module's program is started only through its exported start function.

### The counts on civicsmith (measured `02-measurements.md:36-43`, seq 95,174)
- 191,819 places name no module: R1 105,430 (55%), R6 38,558 (20%), S4 34,325 (18%), S5 1,281, S6 331, R14 169.
- 70.9% are in tests.
- 54% sit in modules already counted as cleared.

### Mechanical, or cannot be written otherwise? (inferred, from the rule texts, the `waitsOn` words in the measured rows, and the conversion table at 02c:59-69)
- **R1**: always writable otherwise (state the type, or take `unknown` and narrow). Choosing the right type is judgment, so a conversion can do it but not blindly. Rows wait on "this module".
- **R6**: largely mechanical (mark the receiving type `readonly`, or copy the value). Rows wait on "this module".
- **S4**: checker complaints wait on "this module: code the checker accepts under the standard's settings". Fixable in the module with guards and narrowing; many fixes, none impossible. A relabel waits on the provider's kind.
- **R14**: often not in the job's power. It waits on "ARCH: the facility list", or needs a boundary module.
- **S5, S6**: need the provider's accessor or start function first ("Provider first" in the table).
- The measured samples also show R2 rows that wait on "the owner of the data: its reader", outside the module's power.

### Where the texts say "never refused"
- "every way a change to an earlier module can change what a later module's code or tests do is a listed use … or a listed place outside the standard, never refused." (read `design/02-modules-jobs-tests-and-the-notice.md:93`)
- "A place that breaks one is listed with its rule, never refused, and told … until converted." (read `build/02c-the-coding-standard.md:53`)
- "the owner approved two refusals, and no other is taken." (read `design/02-…md:56`)
- "A place outside the coding standard that may refer to a later module is 'cannot tell', not refused." (read `design/02-…md:55`)
- "It refuses no work for size, and holds none of the checks that could stop work." (read `design/06c-the-tool.md:9`)
- "A change must not add a new test, gate, review or stop." (read `design/06d-changing-the-process.md:14`)

### What `p4 check` refuses today (read `tool/lib/notice/check.mjs:1-8, 615, 657-669`)
1. A use of a module that is not earlier in the order.
2. A structured comment that disagrees with the module's own code.
3. The module's code where it disagrees with a provider's stated interface.

"The proof's 23 refusals of rules of form … are not taken. Where the reader cannot tell, the check says so and never refuses." A place outside the standard is at most "cannot tell". (read `check.mjs:674`)

### Where "enforced on new and changed code" could be held (inferred)
- **At `push`, in `writeUsesFiles`.** It already holds the module's fresh reading and the set it replaces, each with `outside` (rule, file, line). (read `usescmd.mjs:211-221`) Two cautions:
  - `old` is the branch's last set where one exists, so the baseline must be the current (merged) set, one more read.
  - The push preflight today "prints only … nothing is refused (the owner's rule 2: no new gate)". (read `tool/lib/preflight.mjs:4-5`)
- **In `check`**, which runs inside `p4 test`. Its record is what the required run reads, so a refusal there needs no new gate machinery. It already reads the module's uses set. (read `check.mjs:653-674`)
- **Telling new from old:**
  - By count per rule not rising against the merged set. `conversionReport` already computes exactly this difference, base against head by rule. (read `tool/lib/commands.mjs:849-852`)
  - Or by changed lines: `git diff` against each place's file and line. "refuse only changed lines" was put to him once as option 3C for the check, on 22 Nov; he chose 3B. (read `process/decisions/check-refuses.md:31-33`)
- **Caveats:**
  - A provider's change can raise a user's S4 or R1 count with no change of the user's own.
  - A new tool version or new rule (R23 arrived 11 Dec) raises counts unless the base is re-read by the same tool, as `conversionReport` does, at the cost of a second module reading.
  - Places that wait on a provider or on ARCH cannot be cleared by the job; a rule would have to exempt them by `waitsOn`.

### Rulings it would replace or amend
- `process/decisions/check-refuses.md:5`: "Two refusals, and no other." His words: "Decision: 3B, as recommended" (22 Nov 2026).
- `process/decisions/who-is-told.md:8-10, 182-186`: places are listed and told, not refused: "Decision: 2-C, with each module's places cleared during its conversion, using workers." and "Decision: 2-C phased per module." (7 Dec 2026)
- `who-is-told.md:197-201`: "Decision: B" (12 Dec 2026, about 23:16 UTC), "a module counts as cleared once its conversion has merged, whenever that was". Under it the 54% of unnamed places in cleared modules tell no one and nothing makes them go.
- `who-is-told.md:172-175`: "Missed uses are fixed by making uses data load-bearingly accurate (the coding standard, rigorous upkeep), not by telling extra modules". This one supports enforcement; it would not be replaced.
- `process/decisions/standard-reading.md:63-66`: R23 as built "tells no one and refuses nothing".
- `process/decisions/conversion-purpose.md:11-12, 19`: the two exceptions "add no test, gate, review or stop (rule 2)". Not replaced, but a conversion would have to end with counts no higher, so the "what waits on a provider" route there becomes the exemption path.
- The design sentences quoted above (02 §6, §7; 02c; 06c; 06d).

---

## 7. Does anything read the conversion report's counts or `waits`?

No. (measured by grep)
- `CONVERSION_MARK` (`process4-conversion`) appears only in `tool/lib/commands.mjs:794-864`.
- `ready` writes it; the only read is "does a comment with this mark exist", to rewrite it in place. (read `commands.mjs:794, 861`)
- `converted` and `waits` are read by no code in `tool/lib/panel.mjs`, `service/src/views.mjs` (dashboard) or anywhere else in `service/`. There is no `tool/lib/dashboard*` file.
- The text says it is "for the owner's review". (read `build/05b-pull-request-comments.md:41`) A reader is a person on the pull request only.
- `waits` is the first thing cut when the comment is too long. (read `commands.mjs:801-822`)

---

## One-page plain summary

**What the store keeps twice or forever, and why.** The store writes every fact, bulk included, into one log, and then also into tables.
- **Uses rows** are in the log and in `uses_rows`. The log copy exists so the tables can be rebuilt by replaying the log. Because changes are sent as differences, the log must also keep every set a current set was built from: today 820 sets for 203 modules, 513 of them read by nothing.
- **Notice reasons and interface records** live only in log bodies: 2.61 GB of reasons today, most of it for two open jobs and for 776 waiting notices with no job.
- **Every version of every record** (round, waiting work, handovers) stays in the log forever, though readers use only the `records` table.
- **Old bodies** are shrunk to stubs by follow-up code after the fact. That code is the source of the 9 Dec stalls and of the leak in section 4.
- The database is 9.27 GB against a 10 GB limit for one object.

**Where it came from.** The log was PROCESS's worker's choice on 27 Nov and was kept by PROCESS's rulings ("never pruned", "the log rebuilds"). The design says records "rewritten in place"; the owner's own words asked for a store "cleaned out to keep the store's size fairly minimal". He was never shown "tables as the record" as an option.

**What a "database, not git" store would change, concretely.**
- Bulk goes straight into tables and is replaced in place: uses rows keyed by module and line (current, branch, a merge's before side); reasons and interface records in their own tables, deleted when no longer needed; records only in `records`.
- The log keeps one small line per fact (key, hash, who, when, counts), which is all the fold, duplicate collapse and `--asof` use.
- Removed: retire-to-stub code, the chain, the whole re-send every 8 changes, the rebuild-from-log, and the orphan class.
- Given up: rebuilding uses tables by replay (recovery becomes re-reading the code, which the 6 Dec decision already calls disaster recovery); a whole-log export that contains bulk; and "the log rebuilds" for bulk data.
- Size: about 300 to 400 lines in the service, about 30 in the tool, about 10 test files, plus a one-off bounded migration of the live object.

**For the owner to decide.**
1. Whether "the log rebuilds" (guarantee 8, inside his 7 Dec "Decision: B") is given up for bulk data, with the code as the recovery source.
2. Whether old versions of records and reasons need keeping at all once replaced, and whether "as of a past time" answers matter to him.
3. Whether the coding standard is to be enforced on new and changed code. That adds a refusal, against "two refusals, and no other" and "never refused", and needs his word on the exemption for places that wait on a provider or ARCH.
4. What happens to the 88 merge sides and 776 carrier-less reason sets now held: clear them, or keep until answered.

**Plain engineering, no ruling needed.**
- The table shapes, the migration steps and the chain removal.
- Fixing the deferred-retire leak, or removing it with the change.
- Releasing merge sides whose notify never comes.
- Not re-reading a module at a push that changed none of its files.
- Reading the held set once per push instead of three times.
- Correcting the stale row counts in the index.
- A real check of the current sets against the code at the tip, since `uses verify` cannot do it on a migrated product.

Unknowns worth one measurement each: today's log bytes by kind; whether orphan sets exist; push time on civicsmith; whether `--asof` still completes.
