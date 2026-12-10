# Research area: the tool
Archived entries: `research-tool-archive*.md`, moved there by `p4 doc archive` (resolved or superseded; read on demand).

- **Listing crashed on kinds reached by many paths ("Invalid string length")** — civicsmith 7-8 Dec: actions (PR 2103),
  conformance (2095), consequences (2098) at canon.mjs:107 after `ready`. Cause, reproduced on a made-up product (14 levels
  of 3 kinds, each naming the next level's): `canonObject` walked each kind once per path (12 levels: 69 s) and the union
  key `JSON.stringify` passed V8's string limit. Fixed on the owner's "Decision: A" (8 Dec): a kind's form kept per depth;
  forms compared, ordered and searched part by part; a named kind over 64 KB written by its name. 12 levels: 0.24 s; the
  notice-proof product's means byte-identical; notice-proof 10/10, fast suite pass. Again 9 Dec (monitoring, link-sweep;
  canon.mjs:486 `render`, from `describe`): an UNNAMED kind over 64 KB was still written out along every path. Since 10 Dec
  it is written one level deep, its parts as large by size and fingerprint (a display text only; forms compare unchanged).

- **A store read over 1 MB failed (ENOBUFS), and export does not fit civicsmith's log** — measured 7 Dec at civicsmith's
  restart: spawnSync's 1 MB default broke `state export`; fixed (maxBuffer). The 525 MB event log still cannot be exported
  whole (a 1,000-event page is a 500; the dump passes V8's string limit). No act needs it: no change.

- **A push refused for the tool's own commit** — measured 7 Dec on civicsmith (a job at a restart; the coordinator):
  `branch`'s start commit and `open`'s restart merge land on the remote only, so the first push is non-fast-forward.
  Fixed: `push` merges in those two, never another's commit.

- **A uses file over GitHub's 100 MB limit** — civicsmith case-authoring, 7 Dec: 138 MB, each of 8,114 places listing
  every test case reaching a shared helper; the push refused (GH001). Fixed: three names per place, then a count.
