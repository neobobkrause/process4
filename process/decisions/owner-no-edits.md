### Subject: The owner never edits a file or types a command

**The rule as it now stands.** Every act of the owner's is clicks on pages named by their full address, or words he types
into a session or into a field of a form. No act asks him to edit a file or type a command, and his standing page gives
each act's steps that way (design part 1, section 3). In particular:

1. **His approvals.** On his request PROCESS (for the process's repository) or the coordinator (for a product; before a
   product has one, the session that sets it up) drafts the whole text and shows it to him in plain words, or he types it
   himself. The session places the text he approved, unchanged, in a pull request that changes only that file, and never
   merges it; he reads the changed file on the pull request's page and lands it by clicking Merge. A draft has no effect
   until he lands it. No session changes his approvals on its own, and no session merges a change to them. Where one of
   his two files differs between two branches, he chooses which of his own committed versions stands, and GitHub's own
   buttons carry it out (part 6, section 2).
2. **The forbidden commands** are a technical list, the same for every repository. PROCESS keeps it as
   `shims/claude-settings.json` in the process's repository, first made as a byte-for-byte copy of the process
   repository's own `.claude/settings.json` as the owner committed it, and changes it only as a process change on his
   marked decision. A session copies it, unchanged, into a repository by a pull request he lands with a click (part 6,
   section 2).
3. **The environment's permissions-management settings.** A session reads the environment and tells him whether it carries
   them; where they are missing, it proposes the change through the harness's approval prompt, and he approves it with a
   click. He never pastes a script (part 7, sections 4 and 5; build text 6, section 3).
4. **The tool** is built, only PROCESS changes it, and the owner merges none of its pull requests (part 4, section 11; build
   texts 1 and 4).
5. **The support procedures** for promoting a release, rolling one back, and handling a reported problem are each written
   for him as clicks (part 3, section 8).

Kept as they stand: a held merge, made only when he asks for one; and his choice for a tranche that does not come clean,
between merging it into main with its flaws named and dropping it (part 3, section 5). His click on Merge for a change to
his own approvals is the one guard that keeps a session from changing them; that click lands on the tranche branch, not
main. Unproven: that the permission checker lets a session place his typed words in his approvals file; and, in a
repository whose approvals forbid a session to change that file (the process's repository among them), the route works
only once his approvals allow it.

Why: the trial's tranche could not merge into main because its approvals file differed between the two branches, and the
only route to settle that was the owner editing a file. Option B, with sub-choice (ii) for the forbidden commands, of three
(A no change; B choose, don't type; C sessions resolve, write and merge); on who drafts his approvals, option B of two.
Researched in `process/research/owner-acts-without-files-20nov.md`.

**The owner's words.** "Decision: as recommended" — 20 November 2026. On who drafts the
approvals' wording (A: he writes every word; B: PROCESS or the coordinator drafts, he decides and
lands it by his click): "Decision: option B" — 20 November 2026.
