### Subject: Moving a product to a Process4 version

**The rule as it now stands.**

1. **The owner's one instruction.** The owner, in the coordinator's session, instructs it to move a product to the latest
   Process4 version, or to a named version; that one instruction is his prior approval, needs no commit id, and asks
   nothing further of him. The coordinator records his words and tells ARCH.
2. **ARCH's steps.** ARCH resolves the latest with the tool's `latest-version` (the newest commit of the process
   repository's main, which holds only merged, tested changes), sets the product's process config to that commit by pull
   request, and merges it. Where the new version's shims (the required-run workflow `shims/module-tests.yml`, the fetch
   script `shims/p4-fetch.mjs`) differ from the product's copies, ARCH replaces them by a second pull request, merged after the first: the required run judges each
   pull request with the tool at the version its base names, so the new workflow cannot pass on the pull request that
   moves the version. Then the sessions refresh onto it, losing no work (design part 6, section 7; part 3, section 1; part
   4, section 1; the coordinator's and ARCH's starting texts, ARCH's rule 6; build text 1b, command 25).
3. **Each session's copy of the process.** Each session fetches its own copy of the process at the commit the product's
   process config names, into a folder outside the product's working files, and installs the tool's one dependency there.
   No session edits its copy; that is held by text, as most rules are, since cloud sessions run with full rights and the
   fetch line removes no write permission. Nothing in the copy is ever committed (design part 6, sections 1 and 5; part 7,
   section 1; `tool/lib/config.mjs`; `starting_texts/root.md` part A).

Why: the move asked steps of the owner (option C of three: latest by default, a named version when he gives one); a move
made as one pull request carrying both the version and the new workflow failed its required run (option B of two: A no
change; B write the order down; `process/research/move-with-new-workflow-24nov.md`); and the fetch line's read-only step was
measured to stop nothing (option 1B of three: 1A no change; 1B drop the step and say what holds the rule; 1C a stronger
system lock; `process/research/fault-fetch-copy-not-read-only-22nov.md`).

**The owner's words.** On the move: "Decision: C" — 19 November 2026.
On a session's copy: "Decision: 1B, as recommended" — 22 November 2026 (a comment on his standing page,
on option 1B).
On the order of the two pull requests: "Decision: B, as recommended" — 24 November 2026 (a comment on his standing page, on option B).
