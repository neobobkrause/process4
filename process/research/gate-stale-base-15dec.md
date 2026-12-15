# The gate's run read main as it stood before the owner's line (15 Dec 2026)

PROCESS #96's record. Measured on pull request 880, whose line reached main in pull request 881 at 20:15Z.

- The required run reads `process/approved-changes.md` from the base in the run's own merge commit (`git show HEAD^1:`,
  `.github/workflows/tool-tests.yml`). That merge commit is GitHub's `refs/pull/<n>/merge`.
- 880 was a draft when the line merged. Marked ready 70 seconds later, and put to draft and ready again 7 minutes later,
  both runs were given the merge commit GitHub made at 19:35Z, whose base is main before the line: "holds no line for
  pull request 880". Twenty minutes and several reads of the pull request later GitHub had not made a new one
  (`merge_commit_sha` unchanged, `base.sha` the old main).
- So "a minute after merging the line, `ready`" (the hand-over's step) does not hold: GitHub does not refresh that merge
  commit on its own for a pull request that was a draft when main moved.

To try: whether a later merge into main (this note's) makes GitHub refresh it for a pull request that is ready by then.
What would remove the fault: the gate's step reading the owner's file from main's newest commit, fetched in the run,
and not from the run's merge commit. That is a change to a workflow, so a process change; it joins the change recorded in
`finishing-a-change-15dec.md`, where `approve --land` must not depend on GitHub's timing.

PROCESS put to him landing the store build with the new change, "plus the fix so the gate reads your line from main as it
is at that moment". His answer, typed in PROCESS #96's session, 15 December 2026, exactly: "Yes, land the store build with
the new change".
