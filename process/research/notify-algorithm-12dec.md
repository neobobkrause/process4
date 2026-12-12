# Is there a more efficient algorithm for notify? (12 Dec 2026)

Research for PROCESS, read-only, on main 7f6e688. Nothing in the repository, the store or GitHub was written. Scripts
and raw answers are in `/tmp/claude-0/s/164300634529/scratchpad/notify-research/` (`rows.py`, `stars.py`, `cleared.py`,
`told.py`, `mk.mjs`, `exp.mjs`).

Each statement below is marked **measured** (I ran it), **read** (in the code, file:line), **inferred**, or **unknown**.

## The short answer

Yes. Most of a run's time goes to work that does not depend on the merge being told:

1. **The narrow read is not being used.** Every measured run fell back to whole sets: about 660 MB over about 200
   requests, 140 s a run. The cause is almost certainly one early exit in `narrowSides`. Fixing it is tool-only.
2. **Nothing is kept between runs.** One module's uses set changes per merge (measured), yet each run reads all of them
   again. A cache on ARCH's machine keyed by set id removes nearly all remaining store reads.
3. **The changed items are worked out twice**, in two processes: 12 to 55 s a run.
4. **The type check is the largest part left** (up to 200 s). Part of it can be skipped with exact equivalence; the
   larger saving (not checking modules with no open job) changes who is told and is the owner's to decide.

Net-change batching over several merges is not sound for open jobs and I do not recommend it. A driver that runs the
owed merges one after another in one process, sharing the caches, gets the saving without changing any notice.

## 1. The algorithm as it is

One run is `notifyRun` → `mergeNotices` (tool/lib/notify.mjs:647, :367), then the writes.

| Phase (the tool's name) | What it does | Where | Cost driver | Depends on this merge? |
|---|---|---|---|---|
| the pull request and its comments | GitHub reads | notify.mjs:376 | 2 requests | yes |
| both sides written out | `git archive` + `tar`, twice, whole product | notify.mjs:39, :406-407 | product size | after(N) is before(N+1); not reused |
| the tranche's pull requests | `GET /build-states` | notify.mjs:416 | 1 request | tranche state |
| the changed items found | a reader process, `factsOnly` | notify.mjs:134, notices.mjs:126 | the changed module's code | yes |
| the rows naming the changed modules | `GET /uses/rows` | usesread.mjs:343-414, :483-599 | bytes of rows | mostly tranche state |
| the uses read | whole sets, `GET /uses/module` paged at 4 MB | usesread.mjs:135, :367 | bytes of sets | tranche state, but for 1 module |
| the reader | a second reader process: changed items again, lookup, type check | notices.mjs:133, notice.mjs:989 | sets parsed; files type-checked | mixed |
| who is told settled, the folders removed | `rm -r` of both sides | notify.mjs:551 | product size | no |
| the reasons sent to the store | one POST per piece, each a spawned node | notify.mjs:705-721, stateservice.mjs:52 | told modules | yes |
| waiting work, the store's events | one record rewrite; `notice.arrived`, `notify.done` | notify.mjs:747, :660 | small | yes |

Recomputed on every run although it depends on the tranche, not the merge:

- **The `*` and `^` rows** (places outside the standard that name no module): **measured** 80.9 MB, 191,819 rows, 195
  modules, 39 requests (`rows.py`; `names=*,^&kinds=outside`). That is 38% of all 509,181 rows in the store. 191,650 of
  them are `^`. Read by every run: usesread.mjs:521 (narrow) and usesstore.mjs:339 (fallback).
- **The whole sets of about 120 to 137 modules**, 466 to 489 MB (the times lines given).
- **Both sides of every user's type check.** The "before" result of a user depends only on its files and what they
  import at the before commit.
- The library and host descriptions parsed and bound; `globalReach` reading every file of each side
  (notice.mjs:425-437); the module lists.

Shared between consecutive runs today: nothing. Each run is a fresh process, fresh temp folders (`tempBase`,
notify.mjs:51), and `whileFilesStay`'s shared parse lives for one process only (ts.mjs:96, :127). The parse cache is
keyed by file path (ts.mjs:104-110), and the two sides are different folders, so an unchanged file is parsed twice
within a run as well.

One thing worth knowing: in store mode a late run reads the users' **current** sets, not their sets as of the merge
(usesread.mjs:353-357, "every other module is its current set both sides"). Notify 2387 was merged 00:52 and run at
19:26. So the lookup is already made against the tip's uses, while the type check reads the code at the merge's two
commits. This is as designed; it matters for sections 2 and 7.

## 3. The reads (the largest safe saving)

### What happens

`storeSides` tries `narrowSides` first (usesread.mjs:383-388) and falls back to whole sets when it returns null.

**Measured**, for notify 2387's changed module `bias` and its 8 telling items (from `GET /told?pr=2387`):

| Question | Requests | Bytes | Rows | Modules |
|---|---|---|---|---|
| rows by the 8 changed items (`under`) | 1 | 115 KB | 107 | 27 |
| rows by item `*` | 1 | 5 KB | 11 | 3 |
| outside and order-fault rows naming `bias` | 1 | 128 KB | 44 | 8 |
| outside rows naming `*` or `^` | 39 | 80.9 MB | 191,819 | 195 |
| fallback: every row naming `bias` | 1 | 3.6 MB | 1,078 | 46 |

So the narrow question by item works and is tiny (250 KB). The run's times line, though, says 72 requests and 189 MB
for "the rows naming the changed modules", then 128 requests and 489 MB for 121 modules' whole sets. That is the
signature of the fallback: the narrow attempt read the 81 MB of `*`/`^` rows, returned null, and `selectUses` read
them again (usesstore.mjs:339), then every selected module whole. All five runs given show the same shape, including
2370, where no item told anyone and a successful narrow read would have read no set whole. **Inferred**: the narrow
path failed in 5 of 5 runs.

### Why it fails (inferred, strongly)

usesread.mjs:515: `if (stars.length) return null;`. `stars` is non-empty when the changed module has a **new plain
name** (`fresh`, any item present after and absent before: notice.mjs:845-851) and **some module imports its module
object** (`import * as x`). **Measured** (`stars.py`): 159 of 203 modules have their module object imported by some
module (`bias` by 3, `events` by 7, `extraction` by 7). An ordinary job that adds one exported name therefore drops
the whole run to whole sets.

The other cause, a set made current while rows were read (`SetChanged`, usesread.mjs:490), cannot explain 5 of 5. It
is made likelier than it need be: the index is read at usesread.mjs:349, then `facts()` runs for 19 to 57 s
(usesread.mjs:384) before any row is compared with it.

**Unknown**: I did not see a run's output. To confirm: a narrow run prints `reading the uses of N module(s) whole …`
(usesread.mjs:588); a fallback prints `reading the uses of N module(s) …` (usesread.mjs:412) with N near 120.

### Why the exit is wider than it needs to be

`resolvesAnew` (notice.mjs:932-966) only follows a `*` import that stands at an `export *` (`starExportAt`,
notice.mjs:908, :954). A plain `import * as x` hands nothing on. Where a module does hand the provider on, the notice
reads only the uses of the fresh plain names through that module (notice.mjs:960-962). Both can be asked narrowly:
`starExportAt` reads the code, which is written out; the uses are `under=<fresh names>` of `names=<handing module>`.

### Change A: narrow read that survives a new name (tool only)

In `narrowSides`, replace `return null` by: keep each star row; test `starExportAt` on the two trees; for each module
that hands on, ask `under` the fresh plain names by that module's name, and follow hop by hop as the code at
usesread.mjs:538-551 already does for `hands`. Also read the index after `facts()`, not before.

- Saving, notify 2387: "the uses read" 75 s → about 0; "rows naming" 66 s → about 30 s (one pass of the 81 MB). The
  reader no longer parses 489 MB: "uses sets parsed" 30 s → about 5 s. About **110 to 135 s a run**.
- Memory: **inferred** the reader's 6 to 9 GB peak is mostly the sets, not the type check: 2373 checked 3 modules and
  still peaked at 6.2 GB; `resolvesAnew` holds every module's parsed set on both sides and copies every use
  (notice.mjs:934-935). **Unknown** until measured.
- Risk to who is told: low. The equivalence to prove is the one test/notify-reads.test.mjs already proves for the
  narrow path (:43 compares narrow against whole on both proof products; :79 is the case to change).

### Change B: a local cache of sets, keyed by set id (tool only)

A set's id is a hash of its module, commit, reader, header and every slice's hash (usesstore.mjs:72, :210, :238), so
an id names one content for ever. **Measured** from `GET /uses` (`past`): of the last 60 merges, 59 replaced exactly
one module's set and one replaced 21. So a second run finds about 120 of 121 sets unchanged: a hit rate above 99%.

Design:

- `~/.cache/p4/<product>/uses/<module>/<set>.jsonl`: the set's rows as the store gives them, plus its header. Written
  to a temp name and renamed. On a read, the row count and the index entry's `digest` are checked; a mismatch is a
  miss.
- A run reads `GET /uses` (149 KB, 0.5 s **measured**), fetches only the sets whose id it lacks (one to three, about
  4 MB each), and answers `storeRowsNaming` locally with the service's own filter (service/src/usesrows.mjs `rowNames`
  is shared code already; the `under` rule is usestable.mjs:590-594). `narrowSides` and `selectUses` run unchanged on
  top of it.
- Invalidation: none needed for content. Files of sets no longer named by `modules`, `branch` or `past` are deleted.
  A reader-version change gives new ids.
- Can a stale cache change who is told? Not by content. The one hazard is which id is current, and that is read from
  the store on every run, as today.
- Saving on top of A: the remaining 30 s of `*`/`^` rows, so reads fall from about 141 s to about 5 s. Also the 36 MB
  of `*`/`^` rows that belong to the 75 **cleared** modules (**measured**, `cleared.py`: 103,045 rows) can be skipped
  locally, since a cleared module's such places tell no one (notice.mjs:1175-1176).
- Without the cache, the same 36 MB could be cut by a store parameter (`cleared=off` on `/uses/rows`); that needs a
  deploy and saves less.

## 5. Duplicated work in one run

- **Changed items, twice (read)**: `readFacts` spawns the reader with `factsOnly` (notify.mjs:134-138); `readNotices`
  spawns it again, and `notice()` calls `changedItems` from scratch (notice.mjs:997). The comment says so
  (notify.mjs:131-132). Measured pairs: 17+12 s, 20+20, 55+55, 41+41. **Change C (tool only)**: one reader process.
  It works out the facts, writes them, and the store read happens before it goes on, either in the same process
  (it calls `storeSides` itself) or with the parent filling the folders while the child waits on a file. The means
  are then kept in the process (`MEANS_SIDE`, means.mjs:955). Same code, same inputs: no risk to who is told. Saves
  **12 to 55 s a run**, about 35 s on average over the five runs.
- **726 reads for 121 modules (read)**: `usesOf` reads and parses the file on every call (notice.mjs:68-74), six times
  a module, and the two sides hold the same file for every module the merge did not replace. Moot after A; otherwise a
  memo by (side, module) with a shared parse for identical files saves most of the 30 s.
- **Both sides written out, 18 s, and removed, about 10 s**: needed in the present design (the reader, `loadTree` and
  the compiler host all read real files). Reading git objects directly would mean a virtual file system under all
  three: large, and risky. **Change F (tool only)**: keep the sides in a cache folder by commit; after(N) is
  before(N+1) for consecutive merges, so one write-out and one removal a run are saved: about **12 s a run**.
- **The reasons sent, 45 s for 128 requests**: each POST is its own spawned node (stateservice.mjs:54), in sequence.
  **Change E**: one child that posts a list with a few at once; each set has its own key and is idempotent. About
  **30 s a run**. Check against the store's write pool first (worker.js:72).

## 4. The type check

**What is checked (read).** For each told user that has a reason whose item changed in its stated types alone
(`typedOf`, notice.mjs:1224): every file of the user, code and tests, on the after side (`errorsIn`, :457) and every
"any" slot in them (`slotsIn`, :521); then the same on the before side wherever the after side has an error or a slot
(:565-590). In practice always: the before time equals the after time in every measured run.

**Program setup (read).** One fresh program for each user for each side (`checkedOf`, notice.mjs:444-455): the user's
files, everything they import, and the side's global-reach files. Parsed files are shared within the run by path
(ts.mjs:96-113); the checker is not shared, so each user's program resolves its imports' types again. Not incremental;
nothing kept between runs. Civicsmith: 1,026 files of 27 modules in 89 s a side, 3.3 s a module.

**What "before" is for (read).** Two things, both needed: taking away errors the user already had (notice.mjs:569-576)
and comparing each any-slot's type with the same place before (:580-587). Dropping the before side would make every
old error and every slot "new", telling many more. Not equivalent.

**Measured on the synthetic product** (tool/test/notify-typecheck-measure.mjs, 200 modules, 4,000 files; `exp.mjs`):

| Mode | 27 users | 58 users | Peak | Same answer |
|---|---|---|---|---|
| narrow (today) | 5.97 s | 11.2 s | 449 / 856 MB | — |
| one program for all checked users, per side | 5.53 s | 10.2 s | 509 / 919 MB | yes, same digest |
| full (before 11 Dec) | 12.6 s | 15.2 s | 1.9 / 2.0 GB | yes |
| after side only (a before-side cache hit on every user) | 3.36 s | 6.75 s | 335 / 467 MB | n/a |
| program made and its files hashed, no check (the cache's key) | 0.85 s | 1.18 s | 222 / 316 MB | n/a |

The synthetic product has shallow imports; civicsmith's per-module cost is about 15 times higher. Treat the ratios as
indicative only.

Options:

- **D1. Skip the files that cannot differ (exact; tool only).** A file of the user whose reachable files (its
  imports, transitively, plus the global-reach files) have the same content on both sides gets the same errors and the
  same slot types on both sides, so it adds nothing to `fresh`: errors cancel by key (the key holds the file,
  notice.mjs:475), slots compare equal (:584). Check only the files that reach a changed file. Function:
  `reachesChange(tree, file)` over the program's resolved imports, with content hashes of both sides. Saving
  **unknown** on civicsmith (it depends on how many of a user's files import the changed module, directly or through
  its own index); zero cost when it finds nothing. Risk: the argument assumes the checker prints a type the same way
  whatever else is in the program. The 11 Dec narrow program rests on the same premise (notice.mjs:399-404).
- **D2. Keep each user's result by content (exact; tool only).** Key: hash of (relative path, text) of every file in
  the user's program, the reader version and the options. Value: its errors and slot digests. The after result of run
  N serves as a before result later whenever nothing the user imports has changed. A hit saves the whole before check
  of that user; a miss costs the hashing (14% of a side on the synthetic product). Up to **85 to 100 s a run** on full
  hits. Hit rate **unknown**: it can be measured by a replay that only makes the programs and hashes them.
- **D3. One program for all checked users per side.** Same answer on the synthetic product, 8% faster. Before 11 Dec
  the full program took 100 s for both sides at 10 GB; the narrow one now takes 174 to 204 s when 27 to 58 modules
  are checked. A program over the checked users only might sit between. **Unknown** on civicsmith; memory is the risk.
- **D4. A persistent incremental program** (builder API, `.tsbuildinfo`, a long-lived language service). The tool
  reads diagnostics and also the checker's type at every any-slot, which `.tsbuildinfo` does not hold, so the slots
  would be recomputed anyway. A long-lived process over the driver's runs (section 6) gets the reuse of parsed files
  and library for free. I would not build D4 on its own.

**What the check buys (measured lines).** 2387: 174 s to leave 19 modules untold, 9.2 s each; 2369: 204 s for 43,
4.7 s each. The sweep's first pass tried 44 modules in 20 minutes, 27 s each. In a steady state a pruned module saves
a 27 s test run, so the check pays. In a backlog it mostly does not: each module has one test run for all its waiting
notices, and with 60 to 85 modules told per merge nearly every later module is waiting on some merge anyway.

## 2. Batching

**Net change over several merges (before = first parent of the first, after = the last): not sound.**

- A notice is keyed by (merged pull request, provider, module) everywhere: the reasons set and its pointer
  (notify.mjs:296, noticestore), the waiting-work entry (:742), `GET /told?pr=`, `notify.done` per merge, and
  `clearNotices` by merge time (:776-786).
- **A change made and undone inside the batch.** For a module with no open job, not telling is harmless: it is tested
  on the tip. For an open job it is wrong: a pass recorded between the two merges ran on the middle code; only the
  notice raises `notice_seq` and makes that pass stale (notify.mjs:294-297).
- **A user that merged inside the batch.** The whole-tests exception reads that merge's own test record against that
  merge's commit (notify.mjs:525-541). A batch has no one commit to hold it to.
- **A conversion inside the batch** tells no one and clears the notices of merges before it, not after
  (notify.mjs:770-786). That needs the per-merge order.
- **Attribution in the type check.** With two providers changed, a new error is laid to every typed reason of the user
  (`loose`, notice.mjs:1236). And an error made by merge 1 and mended by merge 2 tells no one, where two runs tell
  merge 1's.

Batching only over merges of different modules does not escape the last two points. It would be a change of rule.

**The sound form: one driver, per-merge notices, shared state (tool only).** `p4 notify --owed` takes the owed merges
in merge order and, for each, does exactly what `notify <pr>` does, in one long-lived process (or one parent with a
long-lived reader). It shares: the set cache (B); the sides (F); the parsed library and unchanged files; the type-check
results (D2); `GET /build-states`. Every notice, key and event is what the single runs would have written. Its saving
is the sum of B, C, D2, E and F plus process starts.

## 6. Parallel runs

The compute (`mergeNotices`, notify.mjs:367) reads only and could run for several merges at once. The writes must
stay in merge order:

- `toOpenJobsInStore` reads a job's notice count and sends `seq` one higher (notify.mjs:296, :310): two runs at once
  would send the same `seq`.
- A conversion's clear must come after the entries of the merges before it are written (notify.mjs:776-786).
- `noticeHeads` (the no-repeats skip, notify.mjs:670) and the open-job states must be read at write time, not at
  compute time; `settle` (which modules have converted, :441) should be applied then too.
- The store keeps a replaced set until that merge's `notify.done`, so a later merge's compute does not lose an
  earlier one's sides.

Memory decides how many: 6.2 to 9.5 GB a run today. This container has 15 GB and 4 processors (**measured** here;
ARCH's machine **unknown**). So one at a time today. If A brings the peak down as inferred, two or three could run,
and a backlog would go two to three times faster again. Do this after A to C, and only once the peak is measured.

## 7. A different formulation

Since a told module with no open job is now only recorded and later tested once on the tip, its notice has three
readers: the waiting-work entry, the `told` view, and the sweep's pick of related tests (related.mjs reads `item`,
`places`, `whole`, `mock`, `outside`, `orderFault`). So:

- **Coarse for modules with no open job, precise for open jobs (the owner's decision).** Run the lookup for everyone
  (it is cheap once the reads are fixed) but the type check only for told modules with an open job, ten at most. The
  others are told with their lookup reasons, places included, so the sweep's pick still works. `notice()` already has
  the switch (`typeCheck`, notice.mjs:987, :1206); it would take a set of modules instead of a boolean. Saving: most
  of the type check, **100 to 180 s** on runs like 2387 and 2369. Cost: the 19 to 43 pruned modules would be told and
  tested, at about 27 s each in the sweep where they had no other waiting notice. It tells a superset, never fewer.
  It changes this design sentence (part 2, section 7, "What changes"): "A changed stated type tells a user only where
  the user's own uses no longer type-check against it, as the type checker finds at the places its uses set names".
- **Coarser still (tell every user of the changed module, no reasons)**: the sweep would lose its places and fall to
  whole-module tests (as #829 does where reasons are missing). Not worth it: the lookup is not the expensive part.
- **Lazy and exact** (defer the type check to the sweep): the same work, moved; no saving.

Also for the owner, smaller: in 10 of the 17 runs of today that I read, half or more of the modules told by
`notice.arrived` carried no item at all, and in 13 of 17 more than four in ten (`told.py`: 27 of 27 for 2370, 51 of 99
for 2367; none of 68 for 2365): they
hear of any change through places outside the standard. That
is the rule working as written; it is where the volume comes from.

## 8. Ranking

Seconds are per run, from the times lines of 2387 (491 s) and 2369/2367/2370. Backlog: 100 merges at about 4.5 minutes
is about 7.5 hours today.

**Safe, tool only, who-is-told provably the same**

| # | Change | Saves a run | Likelihood | Risk | Work |
|---|---|---|---|---|---|
| A | Narrow read survives a new name; index read after the facts | 110-135 s | high (inferred cause) | low | small |
| C | One reader process: changed items once | 12-55 s | certain | none | small-medium |
| B | Local set cache by set id | 30 s more after A; 140 s without A | certain | low | medium |
| E | Reasons sent several at once | about 30 s | high | low (write pool) | small |
| F | Sides kept by commit | about 12 s | certain | low | small |
| D1 | Skip files that cannot differ | unknown, up to most of 174 s | medium | low | medium |
| D2 | Type-check results kept by content | up to 85-100 s | unknown hit rate | low | medium |
| G | `p4 notify --owed` driver sharing all of the above | process starts, library parse | high | low | medium |

A + B + C + E + F: about 491 s → about 250 s for 2387, of which 174 s is the type check. With D1/D2 at half effect,
about 160 s. Backlog of 100: about 7.5 h → about 3.5 to 4 h, → about 2.5 h with D.

**Needing the store**: a `cleared=off` or `modules=` filter on `/uses/rows` (36 MB a run; unnecessary with B); a
batched `notice.reasons` POST (the same 30 s as E).

**Needing the owner's decision**: the type check only for told modules with an open job (100-180 s a run, superset
told); net-change batching (not recommended).

**Later**: parallel compute with ordered writes, once the peak memory after A is measured.

### Top three, sketched

**A. `narrowSides` (usesread.mjs:483).**
- Replace :515. For each star row: `starExportAt([treeB, treeA], where)` (export it from notice.mjs). None true: go
  on. Some true: `ask([m], { kinds: ['use','mock'], under: plain })` for each handing module `m`, plus rows whose
  route is via `m`; add `m` to the names followed for further `export *`.
- Move `serviceView(cfg, 'uses')` to after `facts()`, or re-read it there.
- Proof: notify-reads.test.mjs :79 becomes "read narrowly, and tells what the whole sets tell"; the comparison at :43
  already runs every recorded change of both proof products through narrow and whole. notice-proof.test.mjs must stay
  green untouched. On civicsmith: `uses verify --merges 20`'s part (b) with one side forced to whole sets
  (`ctx.noticeSets = 'whole'`, usesread.mjs:331) and the other narrow; told modules and reasons must be equal.

**B. The set cache (new `tool/lib/usescache.mjs`; used by `storeUses` and `storeRowsNaming`).**
- `haveSet(module, set)`, `putSet(module, set, head, rows)`, `rowsNaming(names, {kinds, items, under, hands})` over
  the cached current sets, using the service's own `rowNames` and `under` rule so the answer is the store's.
- `storeUses` asks the cache before the store; `narrowSides`' `ask` is answered locally once every current set is
  held. `P4_USES_CACHE=off` turns it off.
- Invalidation: by id only; verify row count and `digest` on read; prune ids the index no longer names.
- Proof: a test that runs each recorded change with the cache cold, warm, and warm with one set replaced, and
  compares the folders written (byte for byte) with the store's answers. Then the same `uses verify` replay, cache on
  against cache off.

**C. One reader process (notices.mjs:126, notify.mjs:119-139, :495-499).**
- The reader takes `fill: true`: after `changedFacts` for every module it writes the facts, then calls a fill step
  (the store read, with the same `storeSides` arguments), then runs `notice()` with the means it already holds. The
  `usesWhole` second read (notify.mjs:498-502) stays as it is.
- Proof: the output file is byte for byte the two-process one on every recorded change (notice-proof replays through
  `notice()`; add a test through `runReader` both ways).

## Built (12 Dec 2026, branch work/notify-faster-12dec, uncommitted)

Confirmed first, on civicsmith (tool 7f6e688): notify 2387 and 2379 printed `reading the uses of 121 module(s) …` and
`… 127 module(s) …` (the fallback, 189 MB + 489 MB); 2382 printed `reading the uses of 1 module(s) whole …` (narrow), yet
its rows cost 71 s and 86 MB, its reader ran twice (36 s + 30 s of changed items), and its reasons took 51 s. So the
inferred cause of section 3 holds.

**A. The narrow read survives a new plain name** (`narrowSides`, tool/lib/usesread.mjs; `starExportAt` moved to
usesfile.mjs so the notice and the read share it). In place of `return null`: the imports of the module object are tried at
their places as `resolvesAnew` tries them; for each module that hands on by `export *` (hop by hop) it reads every use
and mock row naming that module (a route's item is the middle module's, so no question by item is complete), and treats
it as a changed module for places outside the standard, order faults and `*`/`^` places, since the notice then tells of
it so. An import whose parts cannot be put together counts as handing on. The index is read again after the facts.
Left as a fallback to whole sets: a set made current while rows are read; a store without `narrow_rows`. A new `op:`
name still reads every set.
Proof: test/notify-reads.test.mjs (8 tests; the case that asserted the fallback now asserts the narrow read) runs six new
cases on two changes of each proof product, each through whole sets, rows alone and the cache, against the folders'
notice byte for byte: reached through `export *`; not reached; two hops; the handing module replaced by the merge; the
import cut into parts; two changed modules. `node test/notify-reads-proof.mjs both 30` (60 changes, 1,524 comparisons):
0 differences. Four mutations of the new code (handing module not treated as changed; its rows not kept; the replaced
sets' or the cut imports' stars ignored) each produce differences.

**B. A cache on the machine of the places that name no one module** (new tool/lib/usescache.mjs; `anyPlaces` in
usesread.mjs). One file a module, named by module and set id, beside the pacer's file (`<tmp>/p4-uses-cache/<product>/`),
holding the store's own rows; written under a temporary name and renamed; read back only where its SHA-256 matches;
a module's older sets removed on write; 512 MB bound, oldest read first (`P4_USES_CACHE_MB`); `P4_USES_CACHE=off`.
Which set is current still comes from `GET /uses` on every run. Sets lacking: few (40 modules, 40,000 rows at most) are
read whole and the places picked with the service's own `rowNames`; many (a first run) use the question across every
module as before, and a module is kept only if its set stood the same before and after. The merge's own sets, read whole
anyway, fill it for nothing. Not done: skipping cleared modules' rows (no bytes left to save once cached).
Proof: test/usescache.test.mjs (5 tests): cold, warm, warm with a set replaced, and six kinds of spoiled entry all give
the same uses files in both sides and the same notice, byte for byte, as with no cache; a spoiled entry is a miss and is
written again. On civicsmith, read-only: the question across every module (40 requests, 81.1 MB, 191,819 rows) against
the places picked from ten modules' whole sets: the same rows in the same order (`built/anycheck.py` in the scratchpad).

**C. One reader process** (`readerOf` in tool/lib/notify.mjs; notices.mjs `--staged`; new notice/readerhost.mjs). The
process that works out the facts waits on its standard input while notify reads the uses, then writes the notices from
the changed items it holds (`notice()` takes them as `changed`). A worker thread keeps the process, as the command's own
thread cannot yield. `P4_ONE_READER=off` is the old way. A notice read again with every set still starts a new process.
Proof: test/notify-reader.test.mjs (5 tests): the facts and the notices' file byte for byte the same either way on eight
recorded changes, a two-module merge and a store-mode notify (same lines, same store reads); the times block names
`changed items worked out` once, under `the changed items found`.

**D. Not built.** Batching needs no store change, but `sendReasons` sends each piece through `sendPatiently` (a
duplicate answer sends again under another key; an unreachable store is waited on four times; the first failure names
its set). One child posting many would have to carry all of that, and the injected transport the tests use cannot
exercise it. Not cheap and clearly safe; left.

**Measured, synthetic** (test/notify-reads-measure.mjs, 203 modules, 99,936 rows, 49 MB; "before" is main 6ab91a3):

| Case | Before | After |
|---|---|---|
| A new plain name, a module importing the module object | 39 requests, 88.5 MB, 2.1 s | 10 requests, 4.5 MB, 0.2 s |
| Rows naming the changed module, cache warm | 4 requests, 4.3 MB | 2 requests, 1.2 MB |
| The same, one set replaced since | 4 requests, 4.3 MB | 2 requests, 1.2 MB, and 1 set read |
| Changed items worked out (proof product) | twice | once |

**The replay for ARCH.** `uses verify --merges <n>` as it was does not serve: part (b) compares the files with the store,
neither side reads whole sets, part (a) differs for every module of a migrated product, and a clean run writes a record.
Added: `p4 uses verify --reads --merges <n>` (tool/lib/usesverify.mjs `readsVerify`). For each of the last n merges it
works the notices out from whole sets with no cache and two processes (`noticeSets: 'whole'`), and as notify now reads,
and compares told modules and every reason. It posts nothing and writes no record. Clean, it ends:
`no difference: who is told, and every reason, is the same both ways; nothing is written`.

**Still unproven on a real product:** every time saved (no run was made on civicsmith); the reader's peak memory after
A; how often a much-used module hands on by `export *` there (its every use row is then read); `uses verify --reads`
itself; the worker thread on ARCH's machine (tested on Linux, node 22.23 only); the cache when a 45 MB set is replaced.

## Unknown

- Whether `stars` is the cause on civicsmith: one run's output line settles it.
- The reader's peak memory after A. It decides whether runs can go in parallel.
- D1's and D2's effect on civicsmith; both need a replay over real merges (program made and hashed only, no writes).
- What "the rest" (26 to 69 s in the reader) is: not broken down by the tool's timer. Likely the any-change reasons
  over large sets, `globalReach`, and writing the notices; A should shrink it.
- ARCH's machine's memory and processors.
- I did not page the event log (each page is 8 MB; the whole day would be about 700 MB). The set-change count comes
  from `GET /uses` `past`, the told counts from `GET /told`, which shows only notices sent as `notice.arrived`.
