### Subject: Session names

**The rule as it now stands.** Every Process4 session carries a standard name, so the owner can see each one and its
lineage. PROCESS is named `PROCESS #<generation>`; a session that holds a role, `<product> <role> #<generation>` (e.g.
`civicsmith ARCH #3`, `civicsmith ux lane #2`). The generation counts that role's sessions on that product — one for the
first, one more at each refresh, replacement or takeover — and for a long-lived role it is kept in that role's handover
record (its `generation` field, build text 5, sections 2 and 4), so it continues across a full stop and never resets. A
job, which holds no role, is named `<product> <module> #<n>`, `<n>` its job number (the `n` of its branch
`job/<module>.<n>`), so each open job is told apart by its module; the number stays the same when a filled or dead job's
session is replaced from the same branch, and rises only when a fresh job opens for the module. A walking session is
`<product> walk #<number>`, its walking-session number. A session that keeps a handover record names itself on start from
the generation there; ARCH names a job and a walking session when it starts them; the owner-started ROOT and PROCESS name
themselves (design part 4, section 11; part 7, section 1; the starting texts). The name is set with the harness's
set-session-title, seen to work in Auto mode: PROCESS #1, #4 and #5 named themselves, and the trial's ROOT, watcher, ARCH
and coordinator sessions carry their standard names. On Codex it is not known (part 8, section 1).

Why: a naming requirement the owner added. Option B for the convention, option (a) for the job's name; recording that a
session names itself was option A of two (A record it; B no change). Researched in
`process/research/session-naming-standardization-20nov.md`.

**The owner's words.** "how a job is named decision: as recommended" — 20 November 2026 (the job
name is `<product> <module> #N`, option (a)). "Options for the whole change:decision: s
recommended" — 20 November 2026 (adopt the convention, option B).
On recording that a session can name itself: "Decision: as recommended" — 20 November 2026 (a comment on his standing
page, on the item "Record that a role session can name itself").
