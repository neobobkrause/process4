### Subject: A job commits its own work before it pushes (the job-commit gap)

**The rule as it now stands.** `p4 push` pushes the branch's `HEAD`, and the only thing the tool itself commits is the uses
file it writes. A session's own new and changed files are pushed only once it has committed them with `git`; anything left
uncommitted stays in the working tree and is not pushed — and is lost if the container is reclaimed. So a job (and any session
that edits files then pushes) **commits its own work before `p4 push`**: `job.md` now tells a job, before every push, to
`git commit` its new and changed source and test files (never built files, rule 10). As a safety net, `p4 push` prints a
WARNING after the push when the working tree still has uncommitted changes to **tracked** files, naming them; it is a print,
not a gate — the push is not undone and nothing is blocked (rule 2) — and untracked files are left out so built outputs raise
no false alarm. Together: the instruction makes committing the session's duty, the warning catches the slip. Folded:
`starting_texts/job.md`; the warning in `tool/lib/commands.mjs` (`warnUncommitted`, tested in `tool/test/`). Grounds:
`process/research/job-commit-gap-03dec.md`.

**Why.** On 3 December 2026 civicsmith's provenance-routes #2 (PR 1913) showed the gap: a job's edits can be silently left
uncommitted and unpushed, because `p4 push` carries only `HEAD` and the tool commits only the uses file, and `job.md` never
told a job to commit first. PROCESS #55 put the options to the owner (rule 1): **(i)** a `job.md` instruction to commit before
pushing; **(ii)** a `p4 push` warning on uncommitted tracked changes; **(iii)** no change. Auto-committing in `p4 push` was
rejected — it would sweep in built files (rule 10) and cannot reliably tell source from build output. He chose to build the
fix (both parts). Both only add; neither adds a gate or changes what `push` accepts or carries.

**The owner's words.** 3 December 2026, in PROCESS #55's session: "Decision: build the job-commit fix".
