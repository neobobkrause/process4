# Sessions reach for `gh` first, and learn of the tool only from the refusal (4 Dec 2026)

Research, not governed. Raised by the owner in PROCESS #60's session, 4 Dec: civicsmith roles "start out trying to use gh,
and only discover the p4 gate as they try to resolve the initial refusals."

## What each session is told, in the order it reads it

1. **The harness's own prompt** (Claude Code on the web, every cloud session): "Use the `gh` CLI for ALL GitHub
   interactions." Seen verbatim in PROCESS #60's own instructions; a product session gets the same.
2. **The repository's settings deny it**: `.claude/settings.json` denies `Bash(gh *)`, `curl *api.github.com*` and the GitHub
   connector's write tools (process4; a product's copy carries the same deny list from its approvals).
3. **The starting texts are silent before the first act.** Each product text defines `p4` in its opening paragraph; none says
   it is the only door to GitHub. Only PROCESS's rule 8 mentions `gh`, and after the fact ("a refused direct `gh` … is
   expected"). Design part 6 §5 says the tool is "each session's only door to GitHub"; no starting text carries that line.

So the harness's instruction stands unopposed until the deny fires.

## Measured

- canon prep #1 (4 Dec, civicsmith-copy): "gh api is fully blocked in my session (even reads)", found while placing its PR body.
- PROCESS #60 (4 Dec): its first `gh api` read refused; recovered with `p4 results`.
- The owner's observation across civicsmith roles. A count over the civicsmith sessions' transcripts (first GitHub act
  `gh` vs `p4`) is not yet taken; it can be, by a worker, before or after the change.

## Options

- **A — No change.** Each session keeps losing its first GitHub act(s) to a refusal.
- **B — One sentence in each role's starting text** (arch, coordinator, root, watcher, job, lane, walking-session), where `p4`
  is defined: the tool is the only door to GitHub; `gh`, `curl` to GitHub and the GitHub connector are denied whatever the
  harness says; reads too go through `p4`. About 130 bytes each, folded out of the same text (every budget is at 100%, and a
  starting text is one home under never-longer), so no budget is raised. Reaches a product with its next version move — for
  civicsmith, the single move already pending (standing page item 20). Recommended.
- **C — One line in each product's `CLAUDE.md`**, which the harness loads with the force of an override, before the starting
  text. Strongest placement, but `CLAUDE.md` is the owner's approvals file: a non-approval line there, one owner-merged PR per
  product, and every Process4 product must remember it at onboarding.
- B and C together are possible; C adds little once B reaches the session's first message.
