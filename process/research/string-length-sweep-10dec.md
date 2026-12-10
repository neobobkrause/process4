# The sweep for "Invalid string length" and memory blow-ups (10 Dec 2026, PROCESS #82)

The owner (10 Dec ~00:20Z, after the third listing crash): research the whole tool for other places such a fault can
occur and fix them before a job reports one. Three read-only audits by workers (the notice reader; the rest of the tool;
the store service), then three fix workers. Every fix corrects only; none adds a test, gate or stop for a product.

## Found and fixed

- **The reader's text (PR 775, 795113d here):** `render` wrote an unnamed kind along every path (monitoring, link-sweep);
  then a kind of many parts each under 64 KB (600 x 50 KB: 13.7 MB a text; 20 items passed the string limit). Now an
  oversized kind is written one level deep and to a budget, the rest by size and fingerprint; notice lines are cut as the
  listing's are; a reason's before/after over the notice limit is dropped before it is written.
- **The reader's time and memory (795113d):** TypeScript's own identity check on an unnamed kind on many paths ran out of
  memory (8 GB at 13 levels): not asked above 1 MB of form, answered "differs" (tells). `known`/`byName` and interface
  records built forms never kept, so comparisons walked them per path (minutes to hours at civicsmith's depth): settled
  (`settle`). Slot texts (up to 1.4 MB each, all kept) kept as 240 characters and a hash.
- **A false "accepts more" (795113d):** `known` paired union members by position though sides sort them differently;
  a stated type made more exact was told as a change. Paired by identity, then description, then position.
- **Commands holding every module's uses at once (PR 777):** `walk areas`, `notify` reading every file, push/test/merge
  when the module list changes, `state export --uses`, `uses verify`: each now holds one batch of 40 at most. An
  over-full git or store answer fails naming its size, never read as "no file" or "unreachable". Test output kept as a tail.
- **The store (PR 776, deployed 00:35Z):** an events page always cut at 8 MB; a whole uses set over 8 MB never built as
  one answer; a request over the cap refused before it is read; the retirement reads only what it needs, in SQL.

## Checked, no change

- Who is told: the precision measurement (`precision-26nov/measure.mjs`) before and after 795113d is identical row for
  row (108 needed, 247 told, 155 without need, 16 missed); the notice proof 11/11.
- The store's change-set formation holds a whole base set (4-5x its size): over 128 MB only above ~25 MB a set; since the
  takes-in records are no longer stored the largest is far below it. No change (rule 6) until one grows.
- `state export` of the whole log still passes the string limit (known; no act needs it). `allPRs` reads all pull
  requests into a 256 MB buffer: about 5x headroom at 2,200 pull requests; fails plainly, not silently, if passed.
