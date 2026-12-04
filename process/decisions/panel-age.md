### Subject: The control panel says how old it is, counts only real lapses, and names the roles from the roles record

**The rule as it now stands.** The control panel is a static render the coordinator republishes. Its status line shows the
render's true age, counted from the render's own time; while development runs and the render is more than 15 minutes old, the
page marks itself out of date and points at its Refresh button (`tool/lib/panel.mjs`). Its anomaly tile counts a job as
"merged, not archived" only where the job's session is recorded and not yet marked ended, so jobs imported from GitHub with no
session are history, not lapses (`anomalies`, `service/src/views.mjs`); the anomaly list and tile read the stop record alike.
Its "Standing roles" card names each role's holder from the roles record, the single-writer record, not from session facts
(`rolesFromRecord`; the dashboard view's `roles_source`); the session facts still feed the pacer's live fleet unchanged. Each
is a correction of a readout; none adds a test, gate, review or stop (rule 2). Grounds: `process/research/panel-staleness-04dec.md`.

**Why.** On 4 December 2026 the owner saw civicsmith's panel at slots 0/0 and no running jobs while the store read 8 slots,
6 in use: the page was an old render that read "synced 3s ago"; its anomaly tile read about 600, nearly all imported history;
and its roles card named the old cohort with false conflicts (reported by coordinator #29). PROCESS #58 put each fix to him with
"no change" beside it, and a fourth, a build-plan tile in the top row. He chose the three fixes, item by item; the plan tile was
not taken.

**The owner's words.** 4 December 2026, three comments on his Process4 standing page, one on each of the Age, Anomalies and
Roles items: "Decision: as recommended".
