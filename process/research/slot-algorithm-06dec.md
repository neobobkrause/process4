# The job-slot algorithm: a finished job frees its slot, with a headroom cap on the pile (6 Dec 2026)

Owner, 6 Dec 2026, PROCESS #68: a job that has finished its work and is only waiting to merge should not
hold a slot the way a running job does; but the pile of finished-but-unmerged PRs must not grow without
bound. Final rule (his "Decision: update the job slot algorithm as discussed"): a finished job frees its
running slot, until the open jobs (running and finished) together reach a headroom multiple of the slot
max — initially 1.5× (he set the extra fraction T = 0.5), rounded up. Worked: at max 5 the combined cap is
⌈1.5×5⌉ = 8.

## What was measured (not an assumption)

A finished (ready-to-merge) job held a slot by design: design 02b §5 defined slots-in-use as "open jobs that
are not recorded blocked", and `SLOT_STATES = {in-progress, ready-to-merge}` in `service/src/views.mjs`,
`reducer.mjs`, `transition.mjs`; only a blocked/held-flaw job freed a slot. The pacer
(`tool/lib/round.mjs` `chooseNext`, `slots`; service `next`) gated new starts on that count. Measured on
civicsmith: capture (running) + content/entities/events (finished, waiting to merge) = 4 slots held, so
finished work withheld capacity. Nothing ever decided a finished job *should* hold a slot — it fell out of
the "open jobs not blocked" wording. Investigation: three workers, 6 Dec (reports folded here).

## The rule as built

Two caps, both must have room for a new job to start:
- **running + live walks < number** (the slot max; a running job = in-progress, an untracked open job
  counts as running fail-safe).
- **running + walks + finished < cap**, cap = ⌈SLOT_CAP_MULT × number⌉, SLOT_CAP_MULT = 1.5 (tunable; the
  record of the owner's decisions is its home). "finished" = ready-to-merge (work done, PR open, unmerged,
  not blocked).

A finished job frees its running slot (work keeps flowing) but still counts against the combined cap, so the
finished-but-unmerged pile stays bounded; at the cap, new starts pause until a merge drains it. The told
(notice-driven) start exception is preserved: a told module earlier than the latest running job may start
above either limit. Trade-off accepted: faster throughput for a bounded larger pile — watch the pile in the
first real round.

## Where it is implemented

- `service/src/views.mjs`: `occupancy` carries each holder's `build_state`; `splitOcc` splits running vs
  finished; `next` gate, `statuses` and `buildPlan` report running/finished/combined/cap/free; `slotsOf`.
- `tool/lib/round.mjs`: `slots()` splits the store holders by `build_state` (GitHub path has none → all
  running, finished 0, the cap never binds — legacy single cap); `chooseNext` applies both caps.
- `tool/lib/interface.mjs`: `ask` readouts show running + finished-unmerged + cap.
- No reducer/transition change → REDUCER_VERSION unchanged (16), no refold. `slot_holders` still tracks
  {in-progress, ready-to-merge}; the running/finished split is derived in the views and the pacer.
- Tests: `service/test/views.test.mjs` (new two-cap case), `transition.test.mjs`, `tool/test/round.test.mjs`,
  `interface.test.mjs` updated to the new shape/wording.

## Reaching civicsmith

It is a tool + service change. The tool reaches civicsmith at a version move (the owner's word to the
coordinator); the service (the store Worker's views) must be deployed at that same time so the display and
the pacer agree. Until both, the new tool reading the old Worker's holders (no build_state) degrades to the
legacy single cap — safe. Do NOT deploy the Worker before the version move (it would desync civicsmith's
live display from its old pacer).

## The owner's words

6 December 2026, in PROCESS #68's session: "Decision: update the job slot algorithm as discussed". The rule
discussed is the two-cap rule above (the combined cap ⌈1.5×number⌉, T = 0.5; the running sub-cap kept — he
confirmed that with 5 running of a max of 5, nothing new starts).
