# Research area: the tool
Archived entries: `research-tool-archive*.md`, moved there by `p4 doc archive` (resolved or superseded; read on demand).

- **A store read over 1 MB failed (ENOBUFS), and export does not fit civicsmith's log** — measured 7 Dec at civicsmith's
  restart: spawnSync's 1 MB default broke `state export`; fixed (maxBuffer). The 525 MB event log still cannot be exported
  whole (a 1,000-event page is a 500; the dump passes V8's string limit). No act needs it: no change.
