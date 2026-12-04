### Subject: The limit on depth, and a fresh ROOT

**The rule as it now stands.** The watcher is ROOT's parent and stays the watcher (option F of 4 December 2026). ROOT
starts a watcher only at its own first start or a restart, or when the watcher has died. At ROOT's planned refresh (its
fill level) or when ROOT has missed two wakes, the watcher starts a new ROOT as its own child, then archives the old
ROOT if it still exists and removes its wake; it never renames itself ROOT or writes the roles record. The new ROOT,
started from ROOT's handover record and the shared state, writes itself into the roles record as ROOT and makes its own
wake; it archives no session and starts no watcher, ARCH or coordinator (a succession, not a restart). At its own fill
level the watcher rewrites its handover record, starts its successor, its own child, with the watcher's starting text,
and tells ROOT, which records the new watcher and archives the old one, removing its wake; the successor makes its own
wake. So every ROOT is one level below the watcher that started it, and only a watcher's refresh costs a level of depth.
A session at the harness's limit (eight on Claude Code) can start no session and make no scheduled wake. ROOT reads its
depth at its start. Three levels above the limit it puts a fresh ROOT on the owner's standing page; two levels above it
asks for no planned succession, but at its refresh point rewrites its handover record and the coordinator surfaces the
fresh ROOT's start as blocking. A ROOT that has died is still succeeded. The owner starts the fresh ROOT at a pause. The
watcher reads at its start only what it acts on: its starting text, design part 4, section 6, its handover, roles and
wakes records (with the `brief` where a store is configured) and the product files `reading` names for it (design part
4, section 6; part 7, section 1; ROOT's rules 1, 2, 5, 6 and 8; the watcher's starting text;
`process/reading-sets.json`). It adds no test, gate, review or stop. Neither ROOT nor the watcher is refreshed for a
version move: at a move ROOT fetches the new copy, refreshes ARCH and the coordinator from it, and goes on; a successor
reads the new version's texts (decision D of 27 November 2026; design part 4, section 6; part 6, section 7; ROOT's rule
5).

Why: process3-probes ROOT went down to depth 7 and its watcher to 8, which could make no wake, so ROOT could not be
refreshed and the product stopped (25 Nov). The owner asked for the next ROOT to start at the top (option B: a one-time
scheduled task makes it). Measured on 26 Nov: such a session has no parent but starts with no repository (so no approvals or
forbidden commands load) and without the tools to start or message sessions, so B could not be built and A stood, as his
choice provided. Options: 0 no change; A ask one takeover earlier and make none that breaks; B the next ROOT started by a
scheduled task; C fewer takeovers on a version move. Researched in `process/research/root-lineage-26nov/` and
`process/research/depth-limit-watcher-25nov.md`.
On 4 December the owner recalled the arrangement agreed earlier: the watcher stays the watcher and starts every later
ROOT, so that ROOT generations add no depth (under D, civicsmith's ROOT went from depth 0 to 2 in two fill-level
takeovers in about eleven hours). Options: 0 no change (D stands, +1 per takeover); E the watcher is ROOT's parent and
stays the watcher, so only a watcher's refresh costs a level; F, E with the watcher's start read cut to what it acts on.
E and F were never offered on 27 November, an omission. Researched in `process/research/watcher-parent-04dec.md`.

**The owner's words.** "Decision: B, as recommended" — 26 November 2026, typed as a comment on his page "Process4 Waiting
for Bob" on option B, sent to PROCESS #18; the recommendation was "B, measured first; if the measurement fails, A". The
measurement failed; A was built.
Raised again by the owner on 27 November (conversation): "An issue that was raised yesterday but never addressed is that
watcher is supposed to refresh ROOT so that ROOT depth never is more than 1. But the way the process is actually working
is that the watcher is converting to being ROOT then it spawns the new watcher. So each refresh results in a higher
depth." PROCESS #20 explained that only his own start makes a top-level ROOT, and that takeovers for version moves make
the depth climb (civicsmith ROOT #12 replaced about twenty minutes after he started it); options 0, C (take over on a
move only when ROOT's own texts changed), D (take over only at the fill level or on death; recommended), in
`process/research/root-lineage-26nov/README.md`. His words: "(What makes it climb fast is how often ROOT is replaced)
Decision: D, as recommended" — 27 November 2026, about 00:28 UTC, typed in PROCESS #20's session.
On the watcher staying the watcher and starting each ROOT (option F), 4 December 2026, in PROCESS #60's session: "Decision: F".
