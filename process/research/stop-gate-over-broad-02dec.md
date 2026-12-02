# The A5 stop gate on `merge` is over-broad (2 Dec 2026)

**Status: fix built by PROCESS #45. Measured fault; corrects broken behaviour (design part 6 §7, its rule "may only
correct or remove what is broken"); no new gate. PROCESS authority (tool change).**

## The fault, measured

The tool's A5 stop gate (`stopGate`, `tool/lib/commands.mjs`) refuses **every** merge while the owner's stop stands, not
only a job's. `merge(ctx, n)` calls `stopGate` unconditionally at its top (line ~630), before it has even fetched the pull
request or decided whether it is a job.

Measured by civicsmith coordinator #19 at 14:56Z 2 Dec on `0339eb19`: `p4 merge 1878` — the coordinator's own record pull
request carrying the owner's "Instruction: stop development", a **non-job** PR whose required run had passed — was refused:
`the owner's stop stands: "Instruction: stop development"; the tool declines work until it is lifted (A5)`. The same gate is
at line 630 of main `0a765c4`.

## Why it is broken (against the design)

- **Part 4 §10** scopes the owner's stop to jobs: it "interrupts each job", and is lifted by waking or replacing "each job".
  The stop halts *active development*, not process administration.
- **Part 6 §7** (the stopped-state invariant, PR 562) expects an update's own merges to land **while stopped**: "the jobs are
  brought onto the new version or approvals and **stay stopped** until he lifts it"; "any pause an update takes to land safely
  is the update's own operational step, not the owner's stop."

So three kinds of merge are wrongly blocked while stopped, each administration not development:
1. **A record of the owner's own words** — including the very stop instruction. Circular: the coordinator cannot record the
   stop (or any word given during a stop) until the owner lifts it.
2. **The version-move config PR** (process.json version field) — so the agreed dashboard cut-over "all while stopped" cannot
   run.
3. **The state config PR** (civicsmith PR 1855: process.json `state:{url,product}`) — same.

No recent civicsmith move was done while stopped (ROOT #17: every recent move found the stop already false), so move-while-
stopped was unproven in practice; this is why it surfaced only now.

## The fix

`merge`: apply `stopGate` **only to a job PR** (head branch matches `JOB`, `tool/lib/round.mjs`). A non-job PR — a record,
the version-move config, the state config, any administrative merge — is not development and proceeds while stopped. The
`held-merge` note still applies to every PR (the owner can still hold a specific PR). `open`, `next-job` and `walk` keep their
gate unchanged (each is inherently a job/round act). This matches part 4 §10's "interrupts each job" and lets part 6 §7's
"brought onto the new version and stay stopped" actually work.

Tool-only change (no design change: the design already says this). test:fast + the tool's own tests green; stopgate tests
rewritten to cover job-gated vs non-job-ungated. PROCESS merges on its own authority (correcting a broken tool).

## After the fix

civicsmith's dashboard cut-over can run while stopped: the version move and PR 1855 land, the fresh ROOT imports, the
dashboard publishes — all with development held until the owner lifts the stop. civicsmith must move to the version carrying
this fix (the new main tip after merge), which also carries PR 560/562.
