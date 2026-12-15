### Subject: The control panel says how old it is, counts only real lapses, and names the roles from the roles record

**The rule as it now stands.** The control panel is a static render the coordinator republishes. Its status line shows the
render's true age, counted from the render's own time; while development runs and the render is more than 15 minutes old, the
page marks itself out of date and points at its Refresh button (`tool/lib/panel.mjs`). The anomaly tile, whose count of
lapses he decided on 4 December, is not shown: the store holds no ended jobs or sessions to count, and he accepted it gone
(his answer of 15 December, below). Its "Standing roles" card names each role's holder from the roles record, the
single-writer record, not from session facts (the store's dashboard view, `service/src/store/reads.mjs`); the session facts still feed the pacer's live fleet unchanged. The panel is a render of the store, **never a source of
truth**: the coordinator — and every role — answers a question about live state (jobs, slots, roles, build progress, what is
blocked) from a fresh reading of the store through the tool (`p4 statuses`/`dashboard`/`ask`), never from the rendered panel,
which may be stale; `starting_texts/coordinator.md`'s "Answer the owner in words" act carries this, and the design already
makes the store the one source of truth (part 4 §4, part 6 §5). Each
is a correction of a readout or of how one is read; none adds a test, gate, review or stop (rule 2). Grounds: `process/research/panel-staleness-04dec.md`, `process/research/panel-source-of-truth-06dec.md`.

**Why.** On 4 December 2026 the owner saw civicsmith's panel at slots 0/0 and no running jobs while the store read 8 slots,
6 in use: the page was an old render that read "synced 3s ago"; its anomaly tile read about 600, nearly all imported history;
and its roles card named the old cohort with false conflicts (reported by coordinator #29). PROCESS #58 put each fix to him with
"no change" beside it, and a fourth, a build-plan tile in the top row. He chose the three fixes, item by item; the plan tile was
not taken.

On 6 December 2026 the owner found the coordinator answering "how many jobs are running?" from the stale rendered panel
rather than the store, and held that the panel is never a source of truth. PROCESS #68 put the options (rule 1): 0 no change;
1 correct the coordinator's starting text so live-state facts come from a fresh store read through the tool, never the panel
[recommended]; 2 make the panel's re-render-and-publish a reliable scheduled republish, removing the coordinator's judgment
from freshness; 3 build a live browser-read panel (new infra — blocked today: the store Worker has no CORS and no safe way to
hold a read key in the browser; already weighed and set aside on 4 Dec for showing staleness honestly). He chose 1. The fix
is a net-zero reword of `coordinator.md`; freshness (2/3) stays open.

**The owner's words.** 4 December 2026, three comments on his Process4 standing page, one on each of the Age, Anomalies and
Roles items: "Decision: as recommended".

6 December 2026, in PROCESS #68's session, on the options above: "Decision: Option 1, as recommended".

15 December 2026, typed in PROCESS #95's session, unmarked, on point 5 of the nine on building the design of 14 December,
the panel's "something is off" tile gone from the built dashboard (recommended: accept it gone; his whole message in
`process/research/store-build-15dec.md`): "5. as recommended".
