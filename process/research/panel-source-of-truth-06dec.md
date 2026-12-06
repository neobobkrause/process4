# The control panel is never a source of truth; the coordinator answers from the store (6 Dec 2026)

Owner, 6 Dec 2026, in PROCESS #68's session: the coordinator should never ask the panel for
answers (it did, for a running-job count); the panel is never a source of truth; and the panel
should update by reading the store directly (or via the admin tool) without the coordinator
re-rendering it. Investigated by three workers (reports folded here).

## What the architecture already is

- The published panel is a **static render**. `tool/lib/panel.mjs` is a pure renderer: "it binds
  nothing and reads nothing"; its JS "writes nothing real and reads nothing but the DOM" — no
  `fetch`/XHR to the store. Freshness is a client-side age ticker (stale after 15 min while work
  runs) plus a Refresh that asks the coordinator to re-render. Render path: `p4 dashboard --html`
  → `tool/lib/reports.mjs` `dashboardCmd` → `renderPanel`; the **coordinator** publishes/keeps the
  page (design `06c-the-tool.md` §5 line 14).
- The views (`service/src/views.mjs`) are **pure functions of the folded state**; the store is the
  sole source of truth (design `04-roles-and-sessions.md` §4: "the store is the one source of truth
  for the build state, read and written only through the tool"). No governing text calls the panel
  authoritative. So the "panel is never a source of truth" principle is already the design.

## The faults

1. **Coordinator answered from the panel.** `starting_texts/coordinator.md` told it to
   render/publish/refresh the panel and to "Answer the owner in words", but named **no** command for
   answering an ad-hoc factual question and only ever read the owner's *comments* back from the
   panel. That silence let it answer a live-state question from the stale render (or its start
   `brief`) instead of a fresh store read. The store-backed reads exist (`p4 statuses`/`dashboard`/
   `ask`) but were not named for answering. **This is the fix taken (Option 1).**
2. **Freshness depends on the coordinator remembering to re-render** (coordinator gens #27–29 each
   failed to; `panel-staleness-04dec.md`). Not fixed now; see options 2/3 below.

## Live browser-read panel: not feasible today

A browser reading the store directly needs (a) CORS on the state Worker — there is none
(`service/src/worker.js`); (b) a bearer token in the page — tokens are proxy-injected per **session**,
a browser has none, and a page-embedded key is leakable and forgeable by any session that renders
the page; (c) confirmation a claude.ai artifact may `fetch` the Worker at all — unestablished. The
`reader` role exists (GET-only), so it is a **custody + CORS** problem, not a schema one. Rejected
twice before: `panel-staleness-04dec.md:28-29` (Option C), `configure-half-03dec.md:43-48`. The
owner's 4 Dec decision was to show staleness honestly, not read live.

## Options put to the owner (6 Dec)

- **0** no change.
- **1 [chosen, recommended]** correct `coordinator.md`: live-state facts from a fresh store read
  through the tool, never the panel/memory; the panel is a render, never a source of truth. No new
  gate/test/stop (rule 2).
- **2** make re-render+publish a dumb, reliable scheduled republish while work runs, removing the
  coordinator's judgment from freshness (within today's infra).
- **3** build a live browser-read panel (CORS + safe owner read-token custody); coordinator stays
  only as the writer for controls. Real new work; custody unresolved.

Option 1 is independent and done regardless; 2 and 3 are freshness approaches, 3 supersedes 2.

## The owner's words

6 December 2026, in PROCESS #68's session: "Decision: Option 1, as recommended".

## The change

- `starting_texts/coordinator.md`: the "Answer the owner in words" act now reads live-state facts
  from a fresh store read through the tool (`p4 statuses`/`dashboard`/`ask`), never the panel.
  Net-zero reword (7202 → 7186 bytes; the panel bullet tightened to fund it), so the discipline gate
  passes.
- Decision folded into `process/decisions/panel-age.md` (same "panel and the store's truth" subject).
- Freshness (options 2/3) left open for the owner.
