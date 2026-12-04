### Subject: Workers by default in PROCESS, ARCH and lanes

**The rule as it now stands.** PROCESS, ARCH, a lane and the coordinator give to background workers by default, in parallel
where the strands are independent, any research, survey, multi-file reading, transcript or log analysis, investigation and
triage that would add much to their own context; for ARCH, also drafting job prompts and triaging job reports. The sign that
fires this is a row in the part 1 §7 weaknesses table, so the default binds as a sign→action trigger, not a bare permission. Each keeps for itself its start
read, the reading of a text it changes, every decision and every word to the owner. A brief carries the objective, the context
the worker cannot see, the bounds, the model and effort, and a capped answer with its evidence (file:line, or a command and its
output) or a file path for anything long; such an answer counts as measured for acting (design part 5 §1). A writing worker
(W2) may draft or implement — a fold, a mechanical edit, a tool change — in its own worktree moved to the role's head, one
writer per set of files, running every `p4` command `--as <role>` and never the fetch line or `p4-fetch`; the role reads the
diff before it is merged, and merges. Unchanged: no worker is briefed to review another session's work; a worker holds no
role; a job runs `p4 test` itself, never in a worker; walking sessions and the watcher start no workers. Homes: design part 1
§6 (the rule) and its §7 weaknesses-table row (the sign→action trigger), part 5 §1 (the pointer), part 7 §1 (what carries a
worker on Claude Code), and one line in each of the PROCESS, ARCH, lane and coordinator starting texts.

**Why.** civicsmith ARCH #53 started 0 workers in 227 tool uses, reached 50% of its context at 61 minutes and 950k tokens at
3h14m before it was auto-compacted to 100k; ARCH #54 started none and ended at 64%. PROCESS #60's four workers each ran
99k–202k tokens of work and added about 4.4k characters of report to PROCESS. Against that, a worker costs tokens (a
multi-agent run ~15× a chat's) drawn on the same shared usage limits, and starts without the parent's cache. Options put:
0 (no change), W1 (workers by default for reading and investigation), W2 (W1 plus writing workers in their own worktrees).
Research: `process/research/workers-04dec.md`. Measured here, by a worker: a worker has no tool to start a worker, so part 7's
"A worker cannot start workers" stands. Not measured to fail, and left: a concurrent first `p4-fetch` and the outage spool
are unguarded against two writers, and `worktree.baseRef` is unset, so a worktree starts from the default branch.

**The owner's words.** 4 December 2026, in PROCESS #60's session: "Decision: W2".

On 4 December 2026, in PROCESS #63's session, after civicsmith's coordinator ran to 76 percent of its context unrefreshed and
this discipline was found to be a bare permission bullet with no firing sign: "Decision: as recommended" — making the default a
sign→action row in the part 1 §7 weaknesses table — and "Decision: add the coordinator role" — extending the discipline to the
coordinator (ROOT was not named and is left out). The same "as recommended" also sharpened the refresh weakness's sign; the
subject "When a role is refreshed, and its wake" records that.
