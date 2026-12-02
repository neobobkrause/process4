# Branch reuse after a drop — a job can land on a stale dropped branch (2 Dec 2026, PROCESS #43)

A tool bug with a safety edge, met in civicsmith's t4 and handed to PROCESS #43 by #42's handover (backlog item 3). A pure
tool-correctness fix for a process fault (PROCESS authority, no marked word; the branch form and the design are unchanged).

## What was measured (as reported by #42 from civicsmith)

- After civicsmith's t3 was dropped, its job branches `job/<module>.<n>` remained on origin (no session deletes a branch;
  the owner's rule and the approvals forbid it). A later job for `test-support` was handed `job/test-support.7`, which
  already existed as a **t3** branch — 465 commits back, holding dropped t3 code. `p4 branch` saw the name existed and
  reused it, so the job started on stale dropped code. Caught before merge (the job was closed; ARCH now diff-checks every
  told-job diff before merge as a stopgap). If it had merged, dropped code would have re-entered the tranche.

## Why it happens

- `nextJobName(view, module)` (`round.mjs`) numbers a job from the module's job **pull requests in the view**:
  `max(count, max(ns), 0) + 1`. After a drop, those pull requests are gone from the view (closed/reverted), so the count
  falls and the next number can land back on a number a **surviving branch** still holds.
- `branch` (`commands.mjs`), when the name already exists on origin, logged "exists already" and returned 0 — it reused
  the branch without checking it was the current job's own branch at the tranche tip. So a collision silently put the job
  on an old branch.

## The fix (built, PROCESS #43)

- **next-job names a fresh branch.** New helper `freshJobName(ctx, view, module)`: take `nextJobName`'s number, then skip
  any number an origin `job/<module>.<n>` branch already holds (`git ls-remote --heads origin refs/heads/job/<module>.*`),
  returning `job/<module>.<floor+1>` when the plain number is taken. Both next-job paths (the state-service path
  `nextJobViaService` and the GitHub path `nextJob`) use it. So the handed-out name never names a surviving branch, and
  `branch` always creates the job fresh from the tranche tip (its create path already does, `commit-tree` on the tranche
  tip). The round record stores the fresh name, so `open`/`branch` stay consistent.
- Tests: `round.test.mjs` (GitHub path) and `nextjob-service.test.mjs` (service path) each push a surviving
  `job/<module>.<n>` to origin and assert next-job skips it. Full fast suite green (443).

## Why not a staleness guard inside `branch`

I considered making `branch` refuse to reuse a branch that does not hold the current tranche tip. It cannot be done by
topology without a false positive: a **behind-but-valid** retry (a job branch correctly made from an earlier tranche tip,
before later merges) and a **stale dropped** branch both fork from commits that are ancestors of the current tip (the drop
is itself merged into the tranche from a descendant of the pre-drop tip), so "is the tip an ancestor of the branch" is
false for both. Only content distinguishes them, which is what `merge`/ARCH's diff-check already guard. The naming fix
removes the collision that is the root cause, so `branch`'s idempotent-reuse path is only ever hit by a genuine same-start
retry; adding a failing guard there would risk stopping a valid retry (rule 2: correct what is broken, add no new stop)
for no measured gain (rule 6). If a future measurement shows a collision slipping past next-job (e.g. a missed ls-remote),
a content-level guard at `merge` is the place to weigh — not a topological one at `branch`.

## Follow-through

civicsmith picks this up by its next re-move to the latest version. **Keep ARCH's diff-check mitigation until then.**
