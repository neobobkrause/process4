# Archive: `research-store.md`

Archived entries of `research-store.md` (resolved or superseded), moved here by `p4 doc archive`; read on demand.

**The control panel shows stale figures (4 Dec)** — `panel-staleness-04dec.md`: the owner's screenshot (slots 0/0, 0 working)
while the store read 8 slots, 6 in use. The page is a static render the coordinator re-publishes; #27's render was never refreshed
by #28/#29. Its "synced Ns ago" counts from page load, not the render (false freshness); the anomaly tile counts ~590 imported
jobs with no session as "merged, not archived". Coordinator reminded; options (stale-age marking; anomaly scope) with the owner. **RESOLVED:** `decisions/panel-age.md`.

**The store kept a job blocked after its blocker merged (4 Dec)** — `store-block-ends-04dec.md`: ARCH #53 (via coordinator #30):
12 civicsmith conversions refused merge "blocked by" though their blockers had merged. The reducer ended a block only on
job.unblocked; the design/GitHub path end it when each blocker merges after the block. FIXED (tool fault, PROCESS authority):
`endBlocks` on job.merged, REDUCER_VERSION 7 (refold ends the 12 at once); server-side, no version move. **RESOLVED.**

**The coordinator-panel/store fault** (civicsmith, 2 Dec) — `coordinator-panel-store-fault-02dec.md`: the coordinator's
control-panel act (PR 528) ran `p4 dashboard --html` unconditionally, which exits 1 for a product with no state service
(the store is optional per product). Fix built: keep the panel only where `process.json` names `state`, else keep the page
by hand (rule 5). `starting_texts/` → needs the owner's marked word to merge. Also records: the halt is a per-product `stop`
record and the version move does not clear it (the owner's 2 Dec question) — resume came from the instruction's "resume". **RESOLVED.**
