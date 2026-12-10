# civicsmith's store: what it holds, what nothing reads, and whether old data ages out (9 Dec 2026)

The owner's request (9 Dec, #78's session): "Perform a thorough check of civicsmith's store to determine what it contains,
what can be deleted because it will no longer be referenced, and determine whether old data ages out as the design says."
PROCESS #79's read-only worker; only GET was sent to `p4-state.believeinoakland.workers.dev/p/civicsmith/…`, 9 Dec
13:35–13:38Z; code at main b957de8. Measured means read from the store; inferred means worked out from the code.

## What it holds (measured)

`/stats` at 13:35Z: 12,483 events, event bodies 814,794,395 B, database 1,987,215,360 B, 3,174 state rows (708 KB),
reducer v19. The whole log was paged (about 70 GETs, 101 s); the bodies summed by kind equal `event_bytes` exactly.

| kind | events | body bytes | share |
|---|---:|---:|---:|
| uses.slice | 8,544 | 791,824,584 | 97.2 % |
| record.put | 967 | 22,471,208 | 2.8 % |
| every other kind | 2,972 | ~0.5 MB | — |

- **The uses data, held twice.** 132 modules, 132 sets, all current: every module has had exactly one set (64 sent by the
  migration of 6 Dec, 68 at their first merge on 7 Dec). The slices carry 1,163,265 rows, the same rows the uses tables
  hold. Inferred make-up of the 2.0 GB: the log ~817 MB; `uses_rows` ~790 MB; `uses_names` and the indexes ~200–320 MB;
  the rest ~1 MB. No GET reports table sizes or free pages.
- record.put: `round` 142 puts (12.3 MB), `waiting-work` 101 (6.8 MB), the handovers 454 (3.3 MB), `wakes` 131.
- Folded state (`/state`, 731 KB): 707 jobs, the effects log at its cap (1,000), the versioning window (2 round windows,
  183 merges of a cap of 200), 203 modules, 195 sessions (187 archived), 103 notices owed; `uses_migrated` null.
- No uses event since 7 Dec 23:58Z; since 8 Dec only 87 small record writes (civicsmith stopped).

## What nothing reads (inferred from the code, sizes measured)

- **b1** the old `snapshot` table: emptied on every load (`service/src/worker.js:108`), read only where no state rows exist.
- **b2** the bodies of superseded `record.put` events other than `round` and `stop`: 804 events, 10,006,050 B. The fold
  reads only their key (`reducer.mjs:854-855`); views read the `records` table.
- **b3** the 64 `uses.projected` events (12.6 KB) and the state map `uses_projected` (13 KB): written, read by no view.
- **b4** superseded, past, branch or dropped uses sets: **none exist**.
- **The one large case, 790 MB:** the rows in the 132 current sets' slices duplicate `uses_rows`. Only a rebuild of the uses
  tables (`usestable.mjs:271-294`, run when their form changes or on an admin rebuild) and `GET /events` (export) read them.
  They are kept by the guarantee "the log rebuilds" (`load-bearing-07dec.md`), and the tables are defined as a function of
  the log (`usestable.mjs:6-8`). Dropping them needs a change of design: the log keeps each slice's key and hash and its
  rows move to the reserved R2 bucket (`wrangler.toml:19-24`, bound and unused), which a rebuild reads.

Must stay: every event's seq, key and hash (replays collapse on them); every non-uses body (a refold reads it); the current
sets' slices (the only source of a rebuild); the uses tables (the `/uses` routes answer from them); the `round` and `stop`
bodies; the `records` table; the state rows.

## Does old data age out as the design says?

| what | the design | built | seen on civicsmith |
|---|---|---|---|
| a module's replaced uses set | retired once its newer set is complete (`build-plan-redesign.md` item 5) | yes, automatically after each event: the slices become ~250 B stubs (an UPDATE), the table rows are deleted (`worker.js:135-141`, `usestable.mjs:101-110, 189-234`) | never triggered: no module has had a second set |
| a merge's replaced sets | kept until its notify is done | yes (`reducer.mjs:1086-1093`) | none held |
| branch and arriving sets | gone at close or merge; at most 4 arriving | yes | none held |
| the old whole-block projections | retired once rows are held | by the migration | done: 23 tombstones, none left |
| the versioning window | "retention is pruned to what a named interface question justifies; everything else ages out" | yes, capped (`history.mjs:11-22`) | within its caps |
| the effects log | a bounded tail | capped at 1,000 | at the cap, aging out |
| the event log | the authoritative log is never pruned (`history.mjs:15`, `reducer.mjs:80`) | no deletion anywhere; no R2 | nothing ages out, as designed |
| space freed by a retirement | not stated | an UPDATE to a stub; no VACUUM | inferred: the database does not shrink; freed pages are reused |

So the design's aging holds where it is stated: the window and the effects log age out, replaced sets are retired; the log
is kept whole on purpose. Its first real test comes at the first merge that replaces a set.

## A fault found on the way (measured)

`GET /events` with `limit=1000` or 800 answers HTTP 500 "Invalid string length" on civicsmith's uses pages, and 400 once
answered Cloudflare error 1101. The tool's whole-log reader (`tool/lib/stateservice.mjs` serviceEvents, ~162-173) always
pages at 1,000 with no fallback: `p4 state export` (the JSON backup, `migrate.mjs:67`) cannot complete on civicsmith today.
The uses way back (`state export --uses`) reads `/uses`, not the log, and is not affected.

## Options put to the owner

- **0 — no change.** Keep everything. Growth is the live sets (retired sets become stubs whose pages are reused) plus about
  25 MB a week of small events.
- **A — delete the small dead data (b1–b3), about 10 MB.** An admin write path on the store for half a percent; not worth it.
- **B — hold the uses rows once.** Move the slices' rows to R2, the log keeping each slice's key and hash; a rebuild reads
  R2. Saves about 790 MB (40 %); changes "the log rebuilds" for the uses data, and adds a second storage to keep healthy.
- **F — fix the export's paging** (a measured fault): page by bytes, halving the page where the store refuses. **Done,
  9 Dec (PROCESS #80, on the owner's "There's always urgency ... Go!"):** `serviceEvents` halves a page the store fails on
  (from seq 6,800: 1,000 failed with error 1101 or "Invalid string length", 500 and 250 answered, 9 MB a page) and doubles
  back after three pages answer; 60 s a page. The store choice (A/B/C) stays his.
PROCESS recommends **0 for the data and F for the fault**: nothing measured is near a limit, and B is a design change
worth making only when the size costs something.
