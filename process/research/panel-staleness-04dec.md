# The control panel shows stale figures (4 Dec 2026)

The owner (4 Dec, PROCESS #58 session, with a screenshot of civicsmith's control panel): "The control panel's not really
being kept up to date … the slot max says it's 0, though it's actually set to 8. It shows no running job, though I see 6
running. Etc."

## Measured
- **The store is right.** civicsmith's `/dashboard` view at 04:34Z: `slots {number 8, in_use 6, free 2}`, `running true`,
  jobs open 18 (12 blocked). The page showed slots 0/0, 0 working, 12 blocked — the store's state before the owner raised the
  slots to 8 (~03:35Z).
- **The page is a static render** (`tool/lib/panel.mjs`: "the panel is a static render"). It changes only when the
  coordinator runs `p4 dashboard --html` and republishes it. The coordinator's text has it refresh on each wake and on a short
  scheduled wake while work runs (`starting_texts/coordinator.md`). The panel was last rendered by coordinator #27; #28 and #29
  each carried "refresh the panel" as an open handover item and had not done it — three coordinator generations in about an
  hour (refresh, account-era restarts, the version moves), each busy with the moves.
- **The page claims a freshness it does not have.** Its status line reads `rendered <time> · synced Ns ago`, where N counts
  from when the page was *loaded*, not when its data was rendered (panel.mjs ~L905). A two-hour-old render opened now reads
  "synced 3s ago". A readout that misstates its own age is broken (the dashboard-honesty requirements, R4).
- **The anomaly tile counts history.** `anomalies` (service/src/views.mjs ~L74) counts as "merged, not archived" every ended
  job whose session is not recorded as archived — including the ~590 jobs imported from GitHub with no session at all, which
  can never be archived. So the tile reads ~600 permanently and cannot tell the owner about a real lapse. The 12 blocked jobs
  also count as "open, no session" (known side effect, `charter-provider-work-03dec.md`).

## Options (to the owner; rule 1)
- **Stale page.** A: no change (the coordinator's text already requires the refresh; PROCESS reminds it — done 04:36Z).
  B: make staleness visible — the status line shows the render's true age, and the page marks itself out of date when its
  render is older than about 15 minutes while development runs, pointing at its Refresh button (which wakes the coordinator to
  re-render). A correction of a broken readout; adds no gate (rule 2). C: the page reads the store live from the browser —
  needs a store key in the page; no safe custody path (see `configure-half-03dec.md`), not recommended.
- **Anomaly tile.** A: no change. B: count "merged, not archived" only for jobs whose session is recorded and not archived
  (an imported job with no session is history, not a lapse); a correction, adds no gate.

## Added (05:32Z): the roles card names the old cohort, with false conflicts
Coordinator #29 reported, from the owner's panel: the "Standing roles" card shows coordinator #26 ("conflict: 3 claims"),
watcher #41 ("conflict: 2 claims"), ARCH #47, ROOT #20 and PROCESS #56. Measured on the live `/statuses` view (05:33Z): exactly
that, with `live_sessions` 27. The roles record — the single-writer, authoritative one — names ROOT #21, watcher #45, ARCH #51,
coordinator #29 and PROCESS #58. Cause: `statuses()` (service/src/views.mjs ~L225) infers each role from the session-fact log
(unarchived sessions whose titles name a role), and sessions ended at refreshes and the two account switches were never recorded
archived, while the newer ones are not all recorded created. So the card shows stale holders and conflicts that do not exist.
Same root as the anomaly tile's count. (Option A's live fleet reads the same view, but only as "role present", which is safe:
extra presence only lowers the flexed share.)

Option: **Roles** — the card resolves each role from the roles record; the session facts stay for the anomalies (scoped as
above). A correction of a broken readout; adds no gate. Or no change.
