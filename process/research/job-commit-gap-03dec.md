# The job-commit gap: `p4 push` silently leaves a job's own edits uncommitted

Source: provenance-routes #2 / PR 1913 (civicsmith, via coordinator #23, 3 Dec), carried in #54's handover as
queued matter B. Recorded by PROCESS #55, 3 Dec 2026.

## The fault, proven from the code

`p4 push` pushes whatever is in `HEAD`; it does **not** commit the job's own working-tree edits.

- `push` (`tool/lib/commands.mjs:172`) calls `writeUsesFiles` then `git(['push','-q','origin','HEAD:refs/heads/<name>'])`
  (line 194). It pushes the commit at `HEAD`, nothing more.
- `writeUsesFiles` (`tool/lib/usescmd.mjs:139`) computes the uses file **from the committed `HEAD` tree**
  (`writeOut(root, head, tmp)`, line 163 — working-tree edits are not seen), and commits **only the uses files** with a
  pathspec-limited commit (`git add -- <uses files>`; `git commit … -- <uses files>`, lines 179–180). It never adds or
  commits the job's own source/test edits.

So if a job writes its module's files and tests in the working tree but does not `git commit` them, then on `p4 push`:
1. the uses file is derived from the **unedited** committed tree (stale, or the conversion's first file from unedited code);
2. only that uses file is committed and pushed;
3. the job's actual edits stay in the working tree, **unpushed** — lost if the container is later reclaimed, and the
   pull request shows none of the real work. The failure is silent: `push` prints the pushed SHA and exits 0.

This is the hazard reported on provenance-routes #2 / PR 1913.

## Why `job.md` does not catch it

`starting_texts/job.md` rule 5 — "To complete: `push`, then run `p4 test --branch <branch>`…" — and rule 2's
conversion steps never tell the job to `git commit` its own changes first. Rule 10 forbids committing **built** files,
which is correct, but nothing instructs committing **source/test** edits. A job that edits in the working tree and runs
`p4 push` straight away loses its work with no signal.

## Who else is exposed

The same silent drop applies to any role that edits files then `p4 push` without committing:
- `job.md` — module source/tests. **Primary case** (where it bit; conversions edit tracked files heavily).
- `lane.md`, `coordinator.md` — designs/research and the decision record (text pushed on work/ branches).
- `arch.md` — `push` (`--meaning` among it).
- `process.md` — PROCESS already commits (its mechanics say so), but its starting text does not say so explicitly.

A tool-side warning (option (ii)) protects all of them at once; the starting-text instruction (option (i)) makes the
duty explicit for the role that most edits code.

## Why not auto-commit in `p4 push`

Making `p4 push` commit the working tree would be the most robust, but it would sweep in **built files**, which rule 10
forbids and which the tool must never commit. Distinguishing a job's source edits from built outputs generically is not
reliable. So the tool keeps committing only the uses files; the fix is a **warning**, not auto-commit.

## Options to the owner (rule 1; "no change" included)

Considered as a group (rule 1), because (i) and (ii) interact — the instruction tells the job to commit, the warning
catches the case where it forgot:

- **(i) `job.md` instruction** — add to job.md (the role that most edits code) a line: before `p4 push`, `git commit`
  your own new and changed source and test files (never built files, per rule 10). A **starting-text change**, so it
  needs the owner's marked word; PROCESS drafts the exact line, he approves here, PROCESS opens and merges the PR
  (starting_texts merge on his marked word).
- **(ii) `p4 push` warning** — when the working tree has uncommitted changes to **tracked** files that the push will not
  carry, `push` prints a visible WARNING naming them ("these tracked files have uncommitted changes and were NOT included
  in this push; commit them with git and push again if they are your work"). A **print, not a gate** — the push still
  proceeds — so it adds no test/gate/review/stop (rule 2); it corrects a broken behaviour (silent work-loss), which is
  PROCESS authority (a tool correction). Scoped to tracked modifications to avoid false positives from untracked built
  outputs. Role-agnostic: protects job, lane, coordinator, arch and process alike.
- **(iii) no change** — accept the risk; rely on jobs committing by habit.

**Recommended: (i) + (ii) together.** The warning is the safety net; the instruction makes the duty explicit. Both
loosen/correct only; neither adds a gate (rule 2). Least-disruptive: no change to what `push` accepts or pushes, only an
added print and one starting-text line.

## Build plan once the owner's marked word lands

- (ii): add the uncommitted-tracked-changes check to `push` (and reuse it in any other code-pushing command path if
  cheap); finalize the exact porcelain scope (tracked modified/deleted; untracked handled by the (i) instruction) to
  avoid built-file noise; add a tool test (`tool/test/…`); `npm run test:fast`; PROCESS authority to merge as a tool
  correction.
- (i): draft the exact job.md line (and consider the one-line echo in lane/coordinator/arch/process starting texts);
  fold under the governing-doc discipline (`doc update` → `doc check --strict` → `sizes --strict`); keep job.md under
  8,192 bytes / ten rules (it is currently 26 lines — the line joins rule 5 or rule 2, not a new rule); record his exact
  dated words in the decision record and add the decisions-index line; merge on his marked word.

Status: RESOLVED — the owner's "Decision: build the job-commit fix" (3 Dec 2026). BUILT (#55): (i) `job.md` now tells a job to
`git commit` its new and changed source/tests before every `p4 push`; (ii) `p4 push` prints a warning (`warnUncommitted`,
commands.mjs) when tracked changes were left uncommitted — a print, not a gate. Folded `starting_texts/job.md` + the decision
record (dd4). Both reach civicsmith's jobs on its next version move. Non-blocking (a work-loss hazard, not a stall).
