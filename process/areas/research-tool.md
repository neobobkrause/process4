# Research area: the tool
Archived entries: `research-tool-archive*.md`, moved there by `p4 doc archive` (resolved or superseded; read on demand).

- **A store read over 1 MB failed (ENOBUFS), and export does not fit civicsmith's log** — measured 7 Dec at civicsmith's
  restart: spawnSync's 1 MB default broke `state export`; fixed (maxBuffer). The 525 MB event log still cannot be exported
  whole (a 1,000-event page is a 500; the dump passes V8's string limit). No act needs it: no change.

- **A push refused for the tool's own commit** — measured 7 Dec on civicsmith (a job at a restart; the coordinator):
  `branch`'s start commit and `open`'s restart merge land on the remote only, so the first push is non-fast-forward.
  Fixed: `push` merges in those two, never another's commit.

- **A uses file over GitHub's 100 MB limit** — civicsmith case-authoring, 7 Dec: 138 MB, each of 8,114 places listing
  every test case reaching a shared helper; the push refused (GH001). Fixed: three names per place, then a count.
