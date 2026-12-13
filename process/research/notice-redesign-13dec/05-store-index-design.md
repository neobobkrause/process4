**The report file was not written.** The Write tool refused `/tmp/claude-0/s/370817698961/scratchpad/redesign/05-store-index-design.md` ("Subagents should return findings as text, not write report files"), and I did not work around the refusal. The full report is below for you to save. The DDL and the statements are on disk as real files, since they are inputs to the experiments:

- `/tmp/claude-0/s/370817698961/scratchpad/redesign/db/schema.sql` (the DDL, 63 lines)
- `/tmp/claude-0/s/370817698961/scratchpad/redesign/db/told.sql` (the two who-is-told statements, 83 lines)
- `/tmp/claude-0/s/370817698961/scratchpad/redesign/db/` also holds `gen.py`, `bench.py`, `cur.py`, `who.py`, `places.py`, `mem.mjs`, `wd/worker.mjs`, `wd/run.mjs`, `wd/lim.mjs`, and the outputs `bench1.out`, `bench10.out`, `workerd1.out`, plus `n1.db` and `cur1.db` (the ten-times databases were deleted; `gen.py n10.db 10` rebuilds them in about a minute).

Nothing in the repository, the live store or GitHub was written.

## Summary (15 lines)

1. Recommendation: keep a relational index, but replace `uses_names` with a table `edge` that holds only each module's current set, integer-keyed and clustered on (provider, item, user), with what `reaches()` needs already in the row.
2. The 192,000 rows naming no module become four counters on the module's row plus a 4,471-row table of direct imports, walked by a recursive query in 0.5 ms.
3. The store works the fan-out out itself, in the transaction that takes the merge's change set, and records it as one event; the tool posts the changed items and gets the told modules back.
4. Measured in the real engine (workerd, the service's own miniflare): an ordinary change set (8 items) reads 7,895 rows in 4 ms.
5. The worst case I could build (205 changed items of a module 164 of 203 modules use; 43,273 uses matched; 10,908 reasons) reads 186,045 rows in 177 ms.
6. Today's shape, for the same heavy question on a synthetic copy, hands the client 88 MB in about 35 requests (220 MB on the fallback).
7. Storage: 444 MB in the present shape against 86 MB in the new one, of which the hot tables are 17 MB. At ten times: 864 MB, hot 160 MB.
8. Writing one module's edges: the largest module (29,757 uses) replaced whole is 92,657 rows written in about 100 ms; a 5% change by key is 4,661 rows in 23 ms.
9. Found only by running workerd: a compound SELECT takes at most 5 terms, so the question is two statements, not one.
10. Also found there: the object keeps no planner statistics. Unpinned, the statement scanned `edge` (9.9 million rows, 1.6 s); every join must be written `CROSS JOIN`.
11. Every matching rule of `notice()` maps to a predicate (table in section 3). What stays in the tool: the changed items, the type check, and two facts to write into the set at push (direct imports; whether a `*` import stands at an `export *`). `passedOn` is 20 lines of code over the result.
12. An in-memory reverse map is the wrong tool: 0.75 s and 318,231 rows read at every cold start, 40 MB of heap now and 340 MB at ten times, against 128 MB.
13. Migration is additive: new tables beside the old, backfill by alarm a module at a time, shadow mode comparing with the tool's `notice()`, a replay over real merges, then the switch; going back is dropping derived tables.
14. Not proven: equality with `notice()` (argued rule by rule, not run); ten times was run in local SQLite only; five smaller rules are described but not built.
15. This makes the lookup milliseconds; the rest of a notify is the tool's changed items (12 to 55 s) and type check (up to 200 s), which this does not shorten.

---

# The store's uses index: who is told, as one indexed question (13 Dec 2026)

Each statement is **measured** (I ran it), **read** (code or Cloudflare's pages), or **inferred**.

## 1. What the present shape costs

- `uses_rows` holds each row's JSON; `uses_names (name, item)` is the reverse index, text-keyed, over every live set (current, branch, past, arriving). Each lookup joins `uses_current` to discard the others (read: usestable.mjs:596-599). Civicsmith held about 2.5 million names on 9 Dec (read: usestable.mjs:292).
- The store answers rows, not who is told. The tool asks 12 items a request, and each request walks every index entry naming the provider again. Then it reads all 191,819 places that name no module (81 MB).
- Real row counts, from the other worker's read of the live store (`measure/raw/ids.json`): 186,188 use rows (16,003 are continuation parts), 275 mocks, 235,658 outside rows, 26,464 package rows. So civicsmith has about 170,000 uses today; I built 318,231 as asked, with the real per-module skew.

Synthetic copy of the present shape, current sets only (`cur.py`; 517,761 rows, 553,040 names, 444 MB):

| Question for the heavy change set | Requests | Rows | Bytes to the client | SQLite time |
|---|---|---|---|---|
| rows by the 205 changed items (`under`) | 18 | 43,273 | 22.7 MB | 866 ms (18 walks of 49,033 entries) |
| places naming no module (`*`, `^`) | 16 | 196,530 | 65.6 MB | 174 ms, then 1.3 s to parse |
| places naming the provider | 1 | 333 | 77 KB | 54 ms |
| the fallback: 192 whole sets | about 55 | 491,371 | 220 MB | 326 ms |

SQLite is not what is slow. Megabytes cross the network so that a client can count them.

## 2. The data model

Principles:
- The hot path reads integers through a clustered key; no JSON, no text compare.
- One row for each fact the notice decides on; places are cold.
- What cannot be resolved is a flag, never a row for each place.
- Only the tip is indexed; other sets stay in the forward store.
- Every table is a function of the log, with its own form version.

The core of the DDL (full text with comments in `schema.sql`):

```sql
CREATE TABLE module (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, ord INTEGER NOT NULL,
  has_set INTEGER NOT NULL DEFAULT 0, cleared INTEGER NOT NULL DEFAULT 0, converted INTEGER NOT NULL DEFAULT 0,
  marks INTEGER NOT NULL DEFAULT 0,       -- some use of its set says what it does with a value
  wild_up INTEGER NOT NULL DEFAULT 0,     -- its `^` places, not S5/S6
  wild_up_c INTEGER NOT NULL DEFAULT 0,   --   and those that are S5/S6
  wild_any INTEGER NOT NULL DEFAULT 0,    -- its `*` places (or no mayRefer), not S5/S6
  wild_any_c INTEGER NOT NULL DEFAULT 0);
CREATE INDEX module_ord ON module (ord);
CREATE TABLE name (id INTEGER PRIMARY KEY, text TEXT NOT NULL UNIQUE);
CREATE TABLE name_anc (anc INTEGER NOT NULL, name INTEGER NOT NULL, depth INTEGER NOT NULL,
  sep TEXT NOT NULL,   -- the character after `anc` in `name` ('.' or '#'; '' at depth 0)
  seg TEXT NOT NULL,   -- the first part of `name` after `anc`
  PRIMARY KEY (anc, name)) WITHOUT ROWID;
CREATE TABLE edge (  -- the tip: one row for each use, mock and marked copy of each module's CURRENT set
  provider INTEGER NOT NULL, name INTEGER NOT NULL, user INTEGER NOT NULL,
  eid INTEGER NOT NULL,          -- the entry's place in the user's set (its `i`)
  kind INTEGER NOT NULL,         -- the use's type, 1..22 as build text 2c lists them; 23 a `copies` entry
  val INTEGER NOT NULL,          -- 0 no `value` written, 1 whole, 2 member, 3 none, 4 handed back
  member TEXT NOT NULL DEFAULT '',
  via INTEGER NOT NULL DEFAULT 0,-- the route's middle module (0: direct)
  flags INTEGER NOT NULL,        -- 1 CALLED type, 2 UNCHECKED type, 4 a `*` import at an `export *`, 8 every place names a file
  np INTEGER NOT NULL,
  PRIMARY KEY (provider, name, user, eid)) WITHOUT ROWID;
CREATE INDEX edge_user ON edge (user);
CREATE INDEX edge_via ON edge (via, name) WHERE via <> 0;
CREATE TABLE place (user INTEGER NOT NULL, eid INTEGER NOT NULL, n INTEGER NOT NULL, file INTEGER NOT NULL,
  line INTEGER NOT NULL, side INTEGER NOT NULL, label TEXT NOT NULL, PRIMARY KEY (user, eid, n)) WITHOUT ROWID;  -- cold
CREATE TABLE near (provider INTEGER NOT NULL, user INTEGER NOT NULL, PRIMARY KEY (provider, user)) WITHOUT ROWID;
CREATE TABLE place_named (provider INTEGER NOT NULL, user INTEGER NOT NULL, content INTEGER NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (provider, user, content)) WITHOUT ROWID;
CREATE TABLE fault (provider INTEGER NOT NULL, user INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (provider, user)) WITHOUT ROWID;
CREATE TABLE alias (orig_provider INTEGER NOT NULL, orig_name INTEGER NOT NULL, owner INTEGER NOT NULL, own_name INTEGER NOT NULL,
  PRIMARY KEY (orig_provider, orig_name, owner, own_name)) WITHOUT ROWID;
CREATE TABLE place_wild (user INTEGER NOT NULL, cls INTEGER NOT NULL, n INTEGER NOT NULL, rule TEXT NOT NULL,
  file INTEGER NOT NULL, line INTEGER NOT NULL, tests TEXT NOT NULL, PRIMARY KEY (user, cls, n)) WITHOUT ROWID;  -- cold
-- a merge's change set and its fan-out
CREATE TABLE chg (pr INTEGER NOT NULL, cid INTEGER NOT NULL, module INTEGER NOT NULL, mord INTEGER NOT NULL, name INTEGER NOT NULL,
  tells INTEGER NOT NULL, membered INTEGER NOT NULL, is_class INTEGER NOT NULL, through INTEGER NOT NULL,
  accepts_more INTEGER NOT NULL, type_only INTEGER NOT NULL, meaning_only INTEGER NOT NULL,
  handle_name INTEGER NOT NULL DEFAULT 0, handle_member TEXT NOT NULL DEFAULT '', resolves_via INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (pr, cid)) WITHOUT ROWID;
CREATE TABLE chg_hit (pr INTEGER NOT NULL, cid INTEGER NOT NULL, member TEXT NOT NULL, PRIMARY KEY (pr, cid, member)) WITHOUT ROWID;
CREATE TABLE chg_mod (pr INTEGER NOT NULL, module INTEGER NOT NULL, mord INTEGER NOT NULL, is_provider INTEGER NOT NULL,
  heard INTEGER NOT NULL, hears_any INTEGER NOT NULL, PRIMARY KEY (pr, module)) WITHOUT ROWID;
CREATE TABLE told (pr INTEGER NOT NULL, user INTEGER NOT NULL, cls INTEGER NOT NULL, provider INTEGER NOT NULL, cid INTEGER NOT NULL,
  hits INTEGER NOT NULL, np INTEGER NOT NULL, bits INTEGER NOT NULL, PRIMARY KEY (pr, user, cls, provider, cid)) WITHOUT ROWID;
```

Notes on the choices:

- **`edge` is its own reverse index.** `WITHOUT ROWID` on `(provider, name, user, eid)` stores the row inside the key's b-tree, so a lookup by provider and item reads neighbouring leaf cells and nothing else. `edge_user` costs one more row per write and lets a module's edges be deleted or listed. It is covering for `(user, provider, name, eid)`, because a secondary index on such a table carries the primary key (measured in the places plan).
- **`name_anc`** turns `matches(changed, used)` into an equality join. Items are at most three parts deep: 82,335 rows for 50,183 names (measured). It also carries `sep` and `seg`, the two things `reaches()` cuts out of the used item's text.
- **Places naming no module.** There are 191,650 `^` rows and 169 `*` rows today. Their effect on who is told depends only on the user, whether it is cleared, whether its files reach the changed module, and whether the rule is S5/S6. So: four counters on `module`, and `near` walked upward from the changed module. The rows themselves go to `place_wild`, read only when someone opens a told module's reasons.
- **`near` must come from the tool.** `transitiveReach` reads the code's imports and paths (usesfile.mjs:341), not the uses set. The set should carry one row per directly reached module.
- **Copies and relabels.** A `copies` entry is an edge of kind 23. An S4 place that lists what it `relabels` is an `alias` row. The writer keeps one only where the own kind's name has no `.` or `#`, since notice.mjs:1138 looks it up by the used item's first part.
- **Mocks** are edges of kind 22. **Order faults** are `fault` rows, one per named module.
- A closure table of `near` was considered and dropped: 14,404 pairs here, 598,823 at ten times and 1.5 s to rebuild (measured), against 0.5 ms (8.7 ms at ten times) to walk from one module when asked.

## 3. Each rule of `notice()` as a predicate

`c` is a changed item (`chg`), `e` a use (`edge`), `u` the user's `module` row, `a` a `name_anc` row. A and B are the two statements.

| Rule (notice.mjs) | In SQL | Where |
|---|---|---|
| told only of earlier modules (`before`, :1053) | `u.ord > c.mord` | A |
| `matches(c.item, u.item)` (:682) | `a.anc = c.name AND e.name = a.name` | A |
| `reaches`, the item itself (:774-778) | `a.depth = 0`: `e.val <> 3 AND (e.val <> 2 OR e.member = '' OR e.member IN chg_hit)` | A |
| `reaches`, a member or field under it (:780-782) | `a.depth > 0`: `NOT (c.is_class AND a.sep <> '#') AND a.seg IN chg_hit` | A |
| told through its kinds only (`c.through && marks && CALLED`, :1133) | `NOT (c.through = 1 AND u.marks = 1 AND e.flags & 1)` | A |
| the handle kind of a changed member (:1134) | `e.name = c.handle_name AND CASE WHEN e.val = 2 THEN e.member = c.handle_member ELSE e.val <> 3 END` | A, class 2 |
| a marked copy (:1135) | `e.kind = 23`, by `matches` alone | A, bit 2 |
| a mock of a changed member (:1103-1110) | `e.kind = 22`, by `matches` alone, the merge's provider only | A, bit 1 |
| through a relabelled kind, only where nothing else hit (:1137-1145) | `alias` joined both ways through `name_anc`, owner earlier than user, `NOT EXISTS` a class 1 or 2 row | A, class 3 |
| a name that resolves anew through a middle module (:1125-1131) | `e.provider = c.module OR e.via = c.module` (index `edge_via`) | A, class 8 |
| a place naming the module (:1166-1184) | `place_named`, `m.heard = 1 OR p.content = 1` | B, class 4 |
| a `^` place (:1175-1177) | user not cleared, user in the upward walk of `near` | B, class 5 |
| a `*` place, or none written (:1176) | user not cleared, `u.ord > m.mord` | B, class 6 |
| a conversion's merge with no changed item (`hearsAny`, :1023) | `m.is_provider = 0 OR m.hears_any = 1` | B |
| `heardOf`: not an item that only accepts more (:1017) | `chg_mod.heard`, set from `chg.accepts_more` | B |
| an order fault naming the module (:1189-1198) | `fault`, `f.user <> m.module AND m.heard = 1`, any order | B, class 7 |
| cleared (`marked \|\| may.has(user)`, :1061-1062) | `u.cleared = 0 AND (:may = 0 OR u.converted = 0)` | B |
| not yet converted: untold (:1202) | `u.converted = 0` moves the module to `untold` | after |
| typed candidates (`typedOf`, :1227-1231) | bit 8: `c.type_only` and every hit has `flags & 10 = 8`, no copy | A |
| the reason's route (:1148) | bit 4: some hit direct | A |

What cannot be SQL, and where it goes:

| Rule | Why | Where it lives |
|---|---|---|
| the changed items, member changes, `through`, `handle`, `fresh` (`changedItems`) | compares two versions of the code's stated types | the tool; posted as the change set |
| the type check (`typeChecks`) | runs TypeScript over the user's files | the tool, only for modules the store marks as typed candidates |
| `starExportAt` (resolvesAnew, :944) | reads the export list at a place | the tool at push: flag 4 on the `*` import's edge; the store follows the chain recursively |
| a module's reach (`reachedModules`) | reads imports and paths | the tool at push: `near` rows |
| a module with no uses file (:1067-1092) | read from its code | covered by `near` with `has_set = 0` (2 of 203 modules); not built here |
| `passedOn` (:796-821) | an ordered fix-point over the told set, last module first | about 20 lines of code over the result, inside the object; bits 16 and 32 feed it |
| a new `op:` name (resolvesAnew, :929-935) | a lookup by item across all providers | SQL, with a partial index on `edge (name) WHERE kind IN (18, 19)`; not built here |
| `firstPlaces`, the words of a reason | presentation | when a reason is read |

Nothing that decides who is told needs the place rows. That is why the design is fast.

## 4. The question

Two statements in one transaction; full text in `told.sql`. `:pr` names the change set; `:may` says whether a merged conversion counts as cleared (decision B). The core of statement A:

```sql
SELECT user, 1 AS cls, provider, cid, SUM(ok) AS hits, SUM(ok * np) AS np,
       MAX(kind = 22) | 2 * MAX(ok AND kind = 23) | 4 * MAX(ok AND via = 0) | 8 * type_only * MIN(NOT ok OR (flags & 10) = 8)
         | 16 * MIN(NOT ok OR val IN (3, 4)) | 32 * MAX(ok AND val = 4) AS bits
FROM (
  SELECT e.user AS user, c.module AS provider, c.cid AS cid, e.np AS np, e.kind AS kind, e.via AS via, e.flags AS flags, e.val AS val, c.type_only AS type_only,
    (e.kind = 23 OR (
      (c.membered = 0 OR CASE WHEN a.depth = 0
          THEN e.val <> 3 AND (e.val <> 2 OR e.member = '' OR EXISTS (SELECT 1 FROM chg_hit h WHERE h.pr = c.pr AND h.cid = c.cid AND h.member = e.member))
          ELSE NOT (c.is_class = 1 AND a.sep <> '#') AND EXISTS (SELECT 1 FROM chg_hit h WHERE h.pr = c.pr AND h.cid = c.cid AND h.member = a.seg) END)
      AND NOT (c.through = 1 AND u.marks = 1 AND (e.flags & 1) = 1))) AS ok
  FROM chg c
  CROSS JOIN name_anc a ON a.anc = c.name
  CROSS JOIN edge e ON e.provider = c.module AND e.name = a.name
  CROSS JOIN module u ON u.id = e.user
  WHERE c.pr = :pr AND c.tells = 1 AND c.resolves_via = 0 AND u.ord > c.mord)
GROUP BY user, cid HAVING SUM(ok) > 0 OR MAX(kind = 22) = 1
```

It is unioned with the handle rule, the two resolves-anew branches and the relabel rule. Statement B, in full:

```sql
INSERT OR REPLACE INTO told (pr, user, cls, provider, cid, hits, np, bits)
WITH RECURSIVE
m AS (SELECT module, mord, is_provider, heard, hears_any FROM chg_mod WHERE pr = :pr),
up (root, x) AS (SELECT module, module FROM m UNION SELECT up.root, n.user FROM up CROSS JOIN near n ON n.provider = up.x)
SELECT :pr, p.user, 4, m.module, 0, SUM(p.n), SUM(p.n), 0
  FROM m CROSS JOIN place_named p ON p.provider = m.module CROSS JOIN module u ON u.id = p.user
  WHERE u.ord > m.mord AND (m.is_provider = 0 OR m.hears_any = 1) AND (m.heard = 1 OR p.content = 1)
  GROUP BY p.user, m.module
UNION ALL
SELECT :pr, u.id, 5, m.module, 0, u.wild_up_c + m.heard * u.wild_up, u.wild_up_c + m.heard * u.wild_up, 0
  FROM m CROSS JOIN up ON up.root = m.module CROSS JOIN module u ON u.id = up.x
  WHERE u.ord > m.mord AND u.cleared = 0 AND (:may = 0 OR u.converted = 0) AND (m.is_provider = 0 OR m.hears_any = 1)
    AND u.wild_up_c + m.heard * u.wild_up > 0
UNION ALL
SELECT :pr, u.id, 6, m.module, 0, u.wild_any_c + m.heard * u.wild_any, u.wild_any_c + m.heard * u.wild_any, 0
  FROM m CROSS JOIN module u ON u.ord > m.mord
  WHERE u.cleared = 0 AND (:may = 0 OR u.converted = 0) AND (m.is_provider = 0 OR m.hears_any = 1) AND u.wild_any_c + m.heard * u.wild_any > 0
UNION ALL
SELECT :pr, f.user, 7, m.module, 0, f.n, f.n, 0
  FROM m CROSS JOIN fault f ON f.provider = m.module WHERE f.user <> m.module AND m.heard = 1;
```

The first six places of each reason are read afterwards, only for what is shown:

```sql
SELECT user, cid, path, line, label FROM (
  SELECT t.user, t.cid, f.path, p.line, p.label, ROW_NUMBER() OVER (PARTITION BY t.user, t.cid ORDER BY f.path, p.line) AS k
  FROM told t CROSS JOIN chg c ON c.pr = t.pr AND c.cid = t.cid CROSS JOIN name_anc a ON a.anc = c.name
  CROSS JOIN edge e ON e.provider = c.module AND e.name = a.name AND e.user = t.user
  CROSS JOIN place p ON p.user = e.user AND p.eid = e.eid CROSS JOIN file f ON f.id = p.file
  WHERE t.pr = ?1 AND t.cls = 1 AND t.user = ?2) WHERE k <= 6;
```

## 5. Measurements

Synthetic data (`gen.py`): 203 modules; 318,231 uses with the real per-module counts scaled; Zipf provider popularity; 964,491 places; 196,530 places naming no module with the real per-module counts; 4,471 direct imports. Ten times: 2,030 modules, 3,197,367 uses, 9.7 million places. Local SQLite 3.53.1 (Python) gave times and plans; workerd (miniflare 4.20260730.0) gave rows read and written. A 4-processor container.

**The plan** (both engines, once pinned): `SEARCH c USING PRIMARY KEY (pr=?)`, `SEARCH a USING PRIMARY KEY (anc=?)`, `SEARCH e USING PRIMARY KEY (provider=? AND name=?)`, `SEARCH u USING INTEGER PRIMARY KEY`, a temp b-tree for the GROUP BY; in B, `SEARCH n USING PRIMARY KEY (provider=?)` in the recursive step. No table is scanned; `module` is read by `module_ord`.

**Who is told, with reasons**

| Case | Uses matched | Reasons, modules | workerd rows read | workerd ms | Local SQLite, median of 7 |
|---|---|---|---|---|---|
| ordinary, 8 items, decision B | 409 | 397, 172 | 7,895 | 4 | 2.2 ms |
| ordinary, no module cleared by its conversion | 409 | 516, 188 | 7,895 | 5 | 2.3 ms |
| heavy, 205 items of the most used module | 43,273 | 10,908, 192 | 186,045 | 177 to 197 | 112 ms |
| the same, read only | 43,273 | 10,908 | 186,045 | 201 | not run |
| ten times, ordinary | 4,817 | 3,681, 1,532 | not run | not run | 27 ms |
| ten times, heavy (a module 1,311 modules use) | 482,733 | 100,606, 1,715 | not run | not run | 1.25 s |

- The heavy case is deliberately beyond civicsmith: its provider is named by 47,338 uses, 15% of all.
- Before the joins were pinned, workerd read 9,886,782 rows in 1.64 s for the heavy set and 386,282 rows for the ordinary one. The code today already pins (usestable.mjs:596); the new statements must too, and a test should assert rows read against a bound.
- Most of the heavy statement is grouping into reasons. The told modules alone (`SELECT DISTINCT e.user`, plain items) take 3.4 ms here and 59 ms at ten times (`who.py`).
- Places: the six shown for every item reason of the heavy set are 44,836 rows, 2.6 MB, 239 ms. For one told module (the one with most): 1,142 rows in 19 ms. A page of places naming no module: 0.7 ms.

**Storage** (dbstat, local)

| | This scale | Ten times |
|---|---|---|
| present shape: rows' JSON | 283.6 MB | not built |
| present shape: `uses_names` and its three indexes | 107.3 MB | not built |
| present shape: the two row indexes | 53.5 MB | not built |
| **present shape, whole** | **444.4 MB** | about 4.4 GB (inferred) |
| `edge` | 8.3 MB | 86.4 MB |
| `edge_user`, `edge_via` | 5.0 MB, 0.6 MB | 52.3 MB, 6.9 MB |
| `name`, its index, `name_anc` | 3.4 MB | 13.9 MB |
| `near`, `place_named`, `alias`, `fault`, `module` | 0.1 MB | 0.9 MB |
| **hot tables** | **17.4 MB** | **160 MB** |
| `place` (cold) | 46.0 MB | 477 MB |
| `place_wild` (cold) | 21.9 MB | 222 MB |
| **new shape, whole** | **85.8 MB** | **864 MB** |

workerd's own `databaseSize` for the hot tables without the names' text: 15.8 MB.

**Writing one module's edges** (workerd, rows as the object bills them)

| | Largest module, 29,757 uses | A middling one, 1,081 uses |
|---|---|---|
| delete all | 29,757 written, 54 ms | 1,081 written, 6 ms |
| insert all | 62,900 written, 47 ms | 2,274 written, 5 ms |
| 5% changed, by key: delete, insert | 1,488 + 3,173 written, 23 ms | 55 + 111 written, 2 ms |
| its places, whole (local SQLite) | 179,966 written, 117 ms | 6,160 written, 4 ms |

Loading the whole hot index into an empty object: 762,016 rows written in 1.4 s (workerd).

## 6. Versions: the tip, branches, and a late notify

**What is read today.** For a merge's notice the tool reads each replaced module's before and after set, and every other module's current set on both sides (read: usesread.mjs:353-357). A late run therefore already answers against the tip.

**Proposed:**

- `edge`, `near`, `place_named`, `fault`, `alias` and the counters follow `uses_current` exactly. They change in the same transaction as the `uses.current` or merge event that re-points it, and nowhere else. Branch, arriving and past sets are never in `edge`; they stay in the forward store. That removes the `uses_current` join from every lookup and stops branch sets multiplying the fan-in.
- One row per module records which set its index rows were made from: `idx_module (module PRIMARY KEY, sid)`. The question checks `idx_module.sid = uses_current.sid`; a module that fails is named `stale` in the answer and the tool reads it the old way. The backfill advances the same row.
- **The replaced module's before set.** When a merge re-points a module, the rows it removes from `edge` are copied to `edge_past (pr, ...)`. Statement A runs over `edge` and again over `edge_past WHERE pr = :pr`, and the rows merge by key. `edge_past` rows go when the fan-out is recorded. 59 of 60 merges replaced one module's set (measured, notify-algorithm-12dec.md), so this is one module's rows.
- **A late notify.** The fan-out event records the store's seq it was worked out at and each told module's set id. It is worked out once; a repeat of the same change set is answered with the recorded fan-out.
- **Exactly as of the merge** (an edge valid from one seq to another) fits this shape: two columns and a partial index on the open rows. I do not recommend it now. It would change who is told relative to today, and the present rule is right for a module tested on the tip. It is the owner's choice.
- **Replay.** `edge` is a function of the log. The fan-out is not safely one, because retired sets are stubs and an old tip cannot be rebuilt. So the fan-out must be data in its event, and a rebuild takes it from there.

## 7. The write path

**At push.** The wire form can stay: `uses.slice` and `uses.set`, sent as a change against the base where one exists. The store derives index rows from the rows' JSON when a set is made current. Two additions to what the tool writes, both additive:

1. a row kind `reach`: `{ module, how }` for each module the files reach directly, and `cannot` in the header;
2. `starExport: true` on a `*` import that stands at an `export *`.

`marks`, `cleared`, the four counters, `fault` and `alias` rows are all derived from rows that already exist.

Applying a set made current: the store already knows which rows a change keeps, removes and adds (`usesPlan`). Index rows follow the same plan: delete the removed rows' edges by key, insert the added ones'. A set sent whole: delete by `edge_user`, insert. A use cut into parts is one edge with `np` summed.

**At merge, one event.** `notice.changes`, key `notice.changes:<pr>`:

```json
{ "pr": 2387, "merged": "<commit>", "provider": "bias", "filesChanged": true, "conversion": false,
  "items": [ { "module": "bias", "item": "Score", "found": "means", "tells": true, "kind": "kind",
      "members": { "removed": [], "changed": ["weight"], "optional": [], "added": ["note"] },
      "through": false, "handle": null, "resolves": null, "acceptsMoreOnly": false, "typeOnly": true,
      "meaningOnly": false, "changes": ["hands back differently"] } ],
  "fresh": ["newName"], "mayTell": true }
```

In the same `transactionSync` the object:

1. checks the key and hash as for any event; a repeat is answered with the recorded fan-out and writes nothing;
2. writes `chg`, `chg_hit`, `chg_mod`, adding the items that resolve anew from `fresh` and the star flags;
3. runs A over `edge` and `edge_past`, then B;
4. applies `passedOn` and sorts told, untold and `placesOnly`;
5. appends its own event `notice.fanout { pr, at_seq, told: [[module, set, [[cls, provider, item, hits, places, bits], ...]], ...], untold, placesOnly, typed: [...] }`, as it appends `uses.current` today, and folds it as `notice.arrived` is folded now;
6. drops `edge_past` for the pull request.

The answer to the POST is the fan-out.

A module whose every reason is a typed candidate is held, not told, until the tool posts `notice.typed { pr, module, kept, errors }`. All others are told at once. That keeps the present rule and takes the type check off everyone else's path. `notify.done` becomes the store's own once nothing is held.

A different change set for the same pull request (a newer tool) is a new key carrying its digest; the newest complete one wins, as with `notice.reasons` sets. An item is about 150 bytes without its texts, so 231 items fit one event; the long texts go as detail events nobody waits for. A fan-out of 10,908 reasons is about 300 KB as arrays; if the object's bound for one event is lower, it is cut into pieces as reasons are today.

**What this retires.** The per-module `notice.reasons` sets with one reason per place (684 MB for one notice on 12 Dec; read: notice.mjs:1010-1012) become class rows with counts. The place list is a read of `place_wild` when asked.

## 8. The Durable Object's limits

Cloudflare's limits, pricing, SQL API and alarms pages, fetched 13 Dec 2026, unless marked.

| Limit | Value | What it means here |
|---|---|---|
| rows read | $0.001 a million; 25 billion a month included | a heavy fan-out is 186,045 rows. The 10 Dec incident read 1.6 billion rows in half an hour (usestable.mjs:456) |
| rows written | $1.00 a million; 50 million a month included; each index row counts; deletes count | whole replacement of the largest module: 92,657 rows. By key at 5%: 4,661. Prefer by key |
| storage | 10 GB an object; $0.20 a GB-month | 86 MB now, 0.9 GB at ten times; the present shape would be about 4.4 GB at ten times |
| string, BLOB or row | 8 MB | no hot row is over 60 bytes |
| statement length; bound values | 100 KB; 100 | the statements are about 2.5 KB and bind two values |
| terms in a compound SELECT | 5 (measured in workerd; not on the limits page) | hence two statements |
| CPU per request | 30 s, configurable to 5 minutes | 0.2 s at worst here, 1.3 s at ten times |
| memory | 128 MB (the pricing page bills on it) | the statements hold nothing in the isolate beyond the told rows |
| alarms | one per object, at least once, 6 retries with backoff | used for the backfill only |
| SQL features (measured in workerd) | `WITH RECURSIVE`, window functions, `?1`, generated columns, triggers, `ANALYZE`, `PRAGMA table_list` work; `sqlite_version()` and `dbstat` are refused | I use no trigger: the tables must be applied by the code that replays the log |
| response size | none documented | the fan-out is tens of KB |

**Should the store push?** Yes. The fan-out belongs in the request that carries the change set. It is 4 to 200 ms of CPU, it is transactional with the event, and it removes the window in which sets change while the tool reads (`SetChanged`, usesread.mjs:490). No alarm and no queue is needed for it; the told modules are state inside the object.

## 9. Is a relational index the right tool?

The alternative: keep rows as they are and hold a reverse map in the object's memory, rebuilt on start.

| | Clustered index (proposed) | In-memory map |
|---|---|---|
| cold start | none | 752 to 868 ms and 318,231 rows read each time the object is evicted (measured, workerd) |
| memory | pages SQLite reads | 39.6 MB here as objects, 340 MB at ten times (measured, node); packed arrays would be smaller but still grow with the product |
| a failed transaction | rolled back with it | the map must be undone by hand |
| a question | 4 ms | under 1 ms |
| correctness | one copy | two, to keep equal |

The map wins only on a question asked thousands of times a minute. This one is asked once per merge. The object's memory has already failed twice on this data (usestable.mjs:183-188, :441). Keep the index on disk.

A graph or search service outside the object would give up the one transaction that makes the fan-out exact.

## 10. Migration without stopping, and proof of equality

1. **Tool first, additive.** Write `reach` rows and `starExport`. Old stores ignore them. A set without them marks its module `near_unknown`, and the store answers class 5 for it as "ask the tool".
2. **Tables beside the present ones**, with their own form number in their own meta row, so the present form and its rebuild are untouched.
3. **Backfill by alarm**, as `usesRebuildStep` does: one module (or 8 MB of rows) per step, then set `idx_module`. From then the module's events write both shapes. About 510,000 rows parsed and 760,000 written in all; parsing about 660 MB of JSON is the larger part, so about 80 steps. Readers are never blocked.
4. **Shadow mode.** `p4 notify` runs as today and also posts the change set with `shadow: true`. The store works the fan-out out, records nothing, returns it. The tool compares the told set, each told module's set of (class, provider, item), and the typed candidates before the type check. A difference is written as a `shadow.diff` event. Coarse reasons are compared after expansion.
5. **Real history.** `p4 uses verify --index --merges <n>`, beside `--reads`: for each of the last n merges, the notice from whole sets against the store's shadow fan-out for the same changed items, both against the tip. It writes nothing.
6. **Mutation proof.** Break each predicate of section 3 in turn in a test build and show the proof products' replays report a difference for each.
7. **Switch.** The store's fan-out becomes the record; the tool's lookup runs as a check on a sample, then leaves the path. Then `/uses/rows` callers move, `uses_names` is dropped, and places are normalized or left as JSON reached by row id.
8. **Going back** before step 7 is deleting the new tables: they are derived.

## 11. Limits of this work

- Synthetic data. Fan-in, item depth and place counts are guesses fitted to the measured totals; the per-module counts and the counts of places naming no module are real. Times are from a 4-processor container, not Cloudflare.
- workerd was run at this scale only, without the place tables. Ten times was run in local SQLite only.
- Not built: the module with no uses file, the new `op:` name, the recursive walk over `export *`, `passedOn`, the merge of `edge_past`.
- I did not run the tool's `notice()` against the statements. Equality is argued rule by rule and must be proved by migration steps 4 to 6 before anything is switched.
- `reaches()` treats a use with `value: 'member'` and no member as reached; the statement does the same with `e.member = ''`. A member literally named `''` could not be told apart.
- The object's bound for one event's body was not read; the fan-out event may need pieces.
- After decision B, places naming no module tell nobody when `mayTell` is given. If that stands, classes 5 and 6 exist only to fill `placesOnly`, and `near` is needed only for that and for modules with no uses file.
