# The watcher stays the watcher and starts each new ROOT (4 Dec 2026)

Research, not governed. Raised by the owner in PROCESS #60's session, 4 Dec (conversation): "The process we'd agreed on
earlier is that the first ROOT, as it started up, would create WATCHER. That WATCHER session would remain WATCHER, and it
would be the session that creates all subsequent ROOTS. This way there would be not depth increase in the session depth of
ROOT subsequent ROOT generations."

## What the record holds

- 26 Nov (`root-lineage-26nov/`): options 0, A (warn earlier), B (next ROOT from a scheduled task, at the top), C. B failed
  its measurement (no repository, no tools); A built.
- 27 Nov, the owner: "watcher is supposed to refresh ROOT so that ROOT depth never is more than 1". PROCESS #20 answered that
  depth cannot stay at 1 without the owner's start, and offered 0, C, D; he chose D (take over only at fill level or death).
- **Never offered:** a persistent watcher that stays the watcher and starts each ROOT as its own child. An omission.

## The harness's rule (measured 25–26 Nov)

A session started by a session is one level below it; the limit is 8; only the owner's own start (or a scheduled task,
which has no repository) is at the top. So no arrangement keeps depth from ever rising: something must eventually replace
the watcher, and its successor is one level deeper. What can be chosen is what costs a level.

## Today (measured, civicsmith)

ROOT #20 depth 0 (the owner, 3 Dec 23:09Z) → ROOT #21 depth 1 (03:27Z, fill) → ROOT #22 depth 2 (14:14Z, fill); watcher #46,
ARCH, coordinator depth 3; jobs 4. Two takeovers in about eleven hours, each +1. Watcher #46 used 202k tokens in its first
4h20m (its start read is about 85k bytes, budgeted).

## Options

- **0 — No change (D stands).** +1 per ROOT takeover; the owner restarts ROOT about every five takeovers (at today's pace,
  every two or three days).
- **E — The watcher is ROOT's parent, and stays the watcher.** ROOT starts a watcher only at its own first start (or when the
  watcher has died). At ROOT's fill level or death, the watcher starts the new ROOT as its own child, from ROOT's handover,
  and stays the watcher; the new ROOT starts no watcher. Every ROOT is then one level below the watcher: depth constant
  across ROOT generations. Only the watcher's own refresh costs a level: at its fill level it starts its successor (one
  deeper), hands over, and ends. The climb becomes +1 per watcher generation, and a watcher does little (an hourly wake), so
  it fills more slowly than ROOT; trimming its start read (it acts on the roles and wakes records only) would slow it more.
  A ROOT started by a session is the ordinary start every role already makes; the watcher already starts sessions at a
  takeover. Text: ROOT's and the watcher's starting texts, design part 4 §6, the record's "The limit on depth". Unproven:
  the watcher's fill rate over days.
- **F — E, plus the watcher's start read cut to what it acts on** (its starting text, the roles and wakes records, design
  part 4 §6). Removes reading only; budgets fall.
