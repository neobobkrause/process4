# Workers by default in PROCESS, ARCH and lanes (4 Dec 2026)

Research, not governed. Asked by the owner in PROCESS #60's session, 4 Dec (conversation): "the use of workers should be the
default behavior for roles like PROCESS, ARCH, and lanes" — context-heavy research, planning, design and implementation in a
worker whose result returns to the spawning session, and workers in parallel for velocity; with Claude Code specifics, web
best practice, and resource sharing in one container. Gathered by three parallel workers (Claude Code docs; the web; this
repository and real sessions). M = measured; D = documented; S = a source's claim.

## What the texts say now

- Workers are permitted to every long-lived role and a job ("Start workers inside yourself"; design 04b §2) and described in
  design part 1 §6: "the standing way a long-lived role keeps heavy reading out of its own context: a narrow brief, a short
  answer in a set shape … No worker is briefed to review another session's work." Required only for a lane's first research
  (04b, lane rule 2). PROCESS's text: "give a heavy reading to a worker". Nothing makes them the default.
- Tension: design part 5 §1, "A session acts only on what it has read in full or measured"; a worker's answer is neither
  unless the texts say what it counts as. The start read and "read a build text or a design part in full before you change
  it" stay with the role.
- Design 07 §1 says "A worker cannot start workers"; the Claude Code docs now give a nesting depth of 3 (D). To re-measure.

## Measured (M)

| Session | Workers | Context | Note |
|---|---|---|---|
| civicsmith ARCH #53 | 0 of 227 tool uses | 50% at 61 min; 950k at 3h14m, auto-compacted to 100k | start read ~246k incl. ~86k harness |
| ARCH #54 | 0 sampled | 64% at end (past the fill level) | |
| PROCESS #60 | 4 (+3 research) | 80k → ~440k in 2h37m | the 4 workers peaked 99k–202k each; their reports added ~4.4k chars to PROCESS |

ARCH's growth is not mostly reading: Bash output ~246k, reads ~158k, its own messages to jobs ~115k, notifications ~95k,
inbound ~78k, session starts and archives ~134k. A default that delegates only reading cuts less than it seems; investigation,
job-report triage and drafting job prompts are delegable too. No lane was found among recent sessions (not measured).

## Claude Code (D, code.claude.com sub-agents, best-practices, costs, permission-modes, worktrees, prompt-caching)

- A worker has its own context window, loads CLAUDE.md and the permission rules, inherits tools incl. MCP; only its final
  report returns. Background by default; at least 20 concurrent; resumable by SendMessage. Its requests count against the same
  usage limits; its first request does not reuse the parent's cache; 5-minute cache TTL by default.
- Auto mode: the delegated task is checked at spawn and each worker action judged as the parent's; deny rules always apply.
- `isolation: worktree` gives a separate checkout, from the default branch unless `worktree.baseRef: "head"`; without it
  workers share one checkout. Model: named per call, else frontmatter, else the parent's — but a built-in type may carry its
  own (PROCESS #60's docs worker ran on Haiku, M).
- Docs: a fresh worker "first has to gather context your conversation already had, so it can end up slower"; it gives
  "parallelism or a fresh pair of eyes …, but not a smarter answer"; keep in one session work with "frequent back-and-forth"
  or "multiple phases [that] share significant context".

## The web (S)

- Anthropic, multi-agent research system: +90.2% on a research eval; up to 90% less time with 3–5 parallel workers; ~15× the
  tokens of a chat; worth it only where the task's value pays for it; poor fit where agents must share context; "most coding
  tasks involve fewer truly parallelizable tasks than research". Briefs need objective, output format, tools/sources, bounds.
- Context rot (Anthropic context engineering; Chroma): recall falls as context fills; workers return a condensed 1–2k-token
  summary; pass references (files) not contents.
- Cognition (2025 "Don't build multi-agents"; 2026 revision): conflicting implicit decisions break parallel writers; what works
  is many contributors of intelligence with **single-threaded writes**. LangChain: reads parallelise, writes do not.
- Verification: ask for evidence (commands, output, file:line); a reviewer with no shared context finds more; don't brief your
  own hypothesis (anchoring).

## One container (M, tool/lib)

Shared: one checkout and current branch (`push` pushes HEAD of the current branch; two workers switching branch collide —
not guarded); the pacer file `/tmp/p4-writes.json` under a lock, so parallel pushes serialise but split the role's share, and a
worker that omits `--as` is judged as `job` (pace.mjs); `/root/process4/current` and a first `p4-fetch` (no lock: a race if two
fetch at once); the outage spool (no lock); 4 CPUs, 15 GB, the disk allowance. A worktree needs its own `npm ci` in tool/.
A command a worker starts ends with it (so `p4 test` stays with the job).

## Options

- **0 — No change.** Workers stay permitted and rare; ARCH keeps reaching its fill level in about an hour.
- **W1 — Workers by default for reading and investigation.** PROCESS, ARCH and lanes give to parallel background workers any
  research, survey, multi-file reading, transcript or log analysis, and triage that would add much to their own context; they
  keep the start read, the reading of a text they change, decisions, and messages to the owner. A brief carries the objective,
  the context the worker cannot see, bounds, the model and effort, and a capped answer with its evidence (file:line, command
  and output) or a file path for anything long. Design part 1 §6 says a worker's answer with its grounds counts as measured
  for acting (part 5 §1). Text only: part 1 §6, part 5 §1, three starting texts.
- **W2 — W1, plus writing workers.** A worker may also draft or implement — a fold, a mechanical edit, a tool change — in its
  own worktree from the current head, one writer per file set, `--as <role>` on every `p4` command, never `p4-fetch`; the role
  reads the diff before it is merged, and merges. Measured once: PROCESS #60's F (PR 640, 69 tool uses, gates green).
- Not proposed (rule 2 forbids a new review): a fresh-context reviewer worker; part 1 §6 bars it today.

Costs either way: more tokens against the same usage limits (the account showed "allowed_warning" today); parallel workers
limited by 4 CPUs and the concurrency cap. To measure after a change: ARCH's time to 50% (61 min now) and tokens per round.
