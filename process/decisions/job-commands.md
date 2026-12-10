### Subject: A job's commands: naming the pull request, and `ready`

**The rule as it now stands.**

1. **Naming the pull request.** `test`, `ready`, `results` and `close` take the pull request number, or the branch named with
   `--branch <b>`, or — when neither is given — default to the current branch's one open pull request (a job has exactly
   one); `merge`, `failed-runs` and `notify` require the number. A job starts on a detached checkout of the tranche branch
   (design part 4, section 2), where the current branch reads `HEAD` and the default cannot resolve the pull request, so
   these accept `--branch` as `open` does; a told job that finds nothing to change names `--branch <its branch>` or the
   number.
2. **`ready`** runs nothing: it marks a pull request ready only where a pass is recorded for its head after every notice, or
   where nothing needs testing (the subject "A job's tests, the test record and the required check"). On a pull request that
   is ready already, merged or closed, it says so plainly and marks nothing; `--branch` finds the branch's newest pull request
   in any state where none is open. The tool marks a pull request ready only by the route sessions can reach, and where
   GitHub refuses it ends with GitHub's own words; there is no fallback through `gh pr ready`, which uses GitHub's GraphQL
   interface and is refused to every session (build text 1b, command 4; `tool/lib/commands.mjs`, `tool/lib/github.mjs`,
   `prOf` in `tool/p4.mjs`).

Why: fix C of round 4 added the current-branch default, which a job's detached checkout could not resolve, so a told job
could not close (researched in `process/research/close-detached-checkout-19nov.md`); a second `ready` after a merge answered
with two misleading errors (option B of two: A no change; B say plainly, drop the fallback; researched in
`process/research/ready-on-ready-pr-25nov.md`).

**The owner's words.** On fix C: "Decision: adopt the round-4 fixes B, A and C in PR #14" — 19 November 2026.
On `ready` where there is nothing to mark: "Decision: Mark-ready: as recommended" — 25 November 2026 (in PROCESS #12's session).

**`ready` starts a required run that never started (10 December 2026; PR 731).** On 7 Dec GitHub never started the required
run on civicsmith's pull request 2085 and no command could; nine pull requests waited for the owner's two clicks. `ready` on a
ready pull request whose head has no required run now puts it to draft and back to ready, which starts it, and `test` does the
same after a pass; neither runs a test (build text 1b, commands 4 and 27). The owner's words, in PROCESS #83's session, 10
December 2026: "Decision: merge pull request 731".
