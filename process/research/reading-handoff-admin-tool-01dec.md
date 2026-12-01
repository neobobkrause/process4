# The admin tool's impact on the initial handoff set vs. read-as-needed (1 Dec 2026)

The owner's question (PROCESS #41's session, 1 Dec 2026): "Has proper and full consideration been
given to the new admin tool's impact on what must be included in the initial handoff document set and
what can be referred as available as needed?"

## What HAS been decided (the admin tool's reading-model impact, as far as it went)
- **The record/knowledge base goes behind the tool, query-served in bounded slices** (lookup / search /
  neighbours), never read whole; read-in-full governing text stays small, the query-served base can grow
  (`scale-thread-29nov.md`). This is the records store / governing-document-writer direction the owner
  approved (design-decisions-3: the records store entries).
- **The owner rejected slicing the governing text a role *follows*** ("doesn't smell right"); that
  harder, locality-dependent move was set aside (`scale-thread-29nov.md`). So the design document and
  starting texts stay read-in-full.
- **Research and build texts are already index-served** (design part 5 §3): read through an index, opened
  as needed.
- **ARCH already reads build/02c (the coding standard) as an on-demand reference, not always**
  (`reading-sets.json` arch note; `reading-set-arch-over-01dec.md`). Precedent: a *whole* reference file
  can leave the always-read set without slicing a text mid-stream. This is why arch is now 161,055 (92%),
  not over.

## The GAP the question points at (not worked through)
The reading *model* was reconsidered for the admin tool, but the handoff *set itself* has not been
re-inventoried against what the tool now serves. Two concrete pieces:

1. **The store and the dashboard now hold/show live operational state and status.** Things a fresh
   session reads at start (parts of the shared state) and prose a handover carries (status, liveness,
   where work stands) can in principle become "query the store / read the panel as needed." No deliberate
   pass has moved what the store/dashboard now cover out of the initial handoff set or the handover
   records. (Relates to the parked "Small process habits" H: a handover names the record, carries no
   copied state.)
2. **PROCESS's own read-in-full set is at the ceiling.** It is 172,886 (99% of 175,000) and reads *all*
   of design/ (145,722 B) plus build/README.md and three indexes. The next planned step — folding the
   admin tool into the design document — pushes it over. The ARCH precedent shows the fix need not be
   slicing: a whole design file could be read as a reference, not always. But PROCESS is the one role that
   *authors and folds* the whole design, so moving design files out of its always-read set is more
   delicate than for a role that only follows the design (it must still catch cross-references and fold
   coherently). This tension is the heart of the options.

## Figures (1 Dec 2026, `p4 sizes`)
- Reading sets near the 175,000 max: **process 172,886 (99%)**, arch 161,055 (92%). Others <80%.
- design/ total 145,722 B. Largest: 02 (31,397), 00-index (12,374), 10 (11,166), 04 (10,928),
  04b (10,215). Candidates PROCESS arguably need not always read in full (to weigh, not yet proposed):
  08-harness-codex (4,469) when not on Codex; 09-hosting-cloudflare (2,075); parts of 07/07b harness
  tables. Each would have to be read as a reference when a question touches it.

## Study plan (to turn into options for the owner; rule 1, "no change" included; rule 3, research first)
- Inventory each role's initial read-in-full set and classify each file: (a) must-read-in-full (the text
  it follows/authors), (b) movable to on-demand reference (whole file, ARCH-02c style), (c) now covered by
  the store/dashboard so droppable from the handoff.
- Decide separately for PROCESS, given it authors the whole design.
- Re-examine the handover records: what the store/dashboard now make redundant.
- Pair with the already-pending design fold (which was waiting on reading-set headroom) and habit H.

## State
Open; raised by the owner 1 Dec. No change proposed yet. Non-blocking (civicsmith restart is the active
front). Grounds: `scale-thread-29nov.md`, `reading-set-arch-over-01dec.md`, `reading-sets.json`.
