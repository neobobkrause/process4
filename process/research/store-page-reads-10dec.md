# The store's paged reads of the uses data read far more rows than they returned (10 Dec)

**Seen.** civicsmith, 14:00-14:30Z: the store read 1.6 billion SQL rows and used about 760 s of CPU in about 2,500 requests,
writing 0.4 M rows; no request failed. ARCH's `p4 notify 2223` ran then: 33 minutes reading the uses of 176 modules before
its first write. The slow requests (1.3-2.8 s of CPU a page) were `GET /uses/rows?names=<11 names>` in fourteen pages and
`GET /uses/module?modules=<about 40>` in 4 MB pages. Reads were never metered; only writes are.

**Cause** (`service/src/usestable.mjs`). `/uses/rows`: `SELECT DISTINCT ... WHERE n.name IN (...) AND r.id > ? ORDER BY
r.id LIMIT ?` searched by name and then sorted every row naming those names, on every page. `/uses/module`: a multi-index
OR over the sets and a sort, so every 256-row batch read all rows of all the sets asked for.

**Fix.** Two indexes (`uses_rows_set_id (module, sid, id)`, `uses_names_row (name, row, module, sid, item)`); each name or
set is a keyset stream of ids from the cursor through its index, merged in the object; texts fetched by id with the old
page cut. The tool, the wire contract and every answer are unchanged: a test compares each page's cursor, count and
sha256 with the old statements kept verbatim.

**Measured** (Miniflare, 203 modules, 295,000 current rows): rows read for a whole read, before to after: rows by 11
names 28.8 M to 0.94 M; rows `*,^` 1.17 M to 0.20 M; every module's set in 4 MB pages 106.9 M to 1.01 M. The index build
runs once at the object's start: 625,000 rows read, 124 ms locally.

**Measured live** (Cloudflare, civicsmith's object, 10 Dec): `notify 2221`, 15:36-15:58Z, wholly on the new code:
25 M rows read and 83 s of CPU for all traffic; 2223 (14:00-14:25Z) 1.62 billion and 750 s; 2228 (15:10-15:32Z) 1.19
billion and 633 s. The run's own reading time did not fall (22 min): it is the tool's, not the store's. **Resolved.**
