### Subject: A record that outgrows one comment, and a starting job's block

**The rule as it now stands.** A record of the shared state is one comment, or more where it outgrows one: its longest
list is spread over as many comments as it needs, each under 60,000 characters, the first holding the rest of the record
and how many parts there are; it is read back as one. A record with no list, or one entry too large for a comment alone,
fails plainly. A starting job's block is kept under 60,000 characters at `open`; an `open` that cannot fit opens nothing.
(Its reasons, which were cut to fit, are no longer carried: since 14 December 2026 a notice holds one line of what changed,
and its places are the told module's own uses rows, `notice-reaches.md`.) A job's pull request that opened without its block gets it at the next `open` (design
part 4, section 4; build text 5, sections 1 and 5; build text 1b, commands 3 and 17). It refuses no work for size.

Why: civicsmith's waiting-work record (1,937 entries) passed GitHub's 65,536-character limit, so notices for modules with
no open job were lost, and two jobs' pull requests opened with no block. Options: A no change; B the record in parts and
the block cut (recommended); C only drop old `uses` and group entries. Researched in
`process/research/waiting-work-record-size-25nov.md`.

**The owner's words.** "Decision: 1-A, 2-B1, 6B" — 26 November 2026 (in PROCESS #18's session; 6B is this subject).
