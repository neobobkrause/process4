### Subject: Onboarding and setting up a product

**The rule as it now stands.**

1. **The onboarding lane.** For each product that joins Process4, PROCESS starts one onboarding lane in the process's
   repository. The lane talks directly to PROCESS. It plans the product's move and writes the product's conversion plan. It
   keeps the product's own "waiting for Bob" page, updated with where the onboarding stands and with each act it needs from
   the owner, each fully detailed as steps (each page by its full address, each button by its exact label, what he should
   see after each click, and the whole list of permissions for each token he makes). It writes the brief for the session
   that sets the product up. It starts with GitHub: the steps he needs to make the GitHub token, and to set up the
   product's repository. The lane ends when the product's ROOT has started; its folder and research stay (design part 6,
   section 8; part 1, sections 3 and 5).
2. **How the product is read, and who changes settings.** The lane does not read or act on the product's repository,
   accounts or services itself: the owner starts a read-only session on the product's repository with the lane's brief, and
   its report reaches the lane, by message where that repository's approvals allow it and through the owner otherwise.
   Every change that onboarding needs to a setting of GitHub or of the hosting account is the owner's own click, from the
   lane's page; no session is given the means to change those settings.
3. **Tokens, made once.** A token the owner makes for a product is made once, when the product joins Process4, with every
   permission that will be needed across all stages of that product's development under Process4, for its whole life. The
   onboarding lane works out the whole list first and gives it on his page, so that no later stage asks him to make another
   token. Where the product's development uses more than one service, there is one such token for each. No GitHub token is
   made where sessions act through the harness's own connection to GitHub; on Claude Code they do, through Claude's GitHub
   connection as the sessions' second account. A token renewed before it expires carries the same permissions (part 1,
   section 3; part 7, section 4, acts 5 and 6; part 9, section 1).
4. **Setting the product up.** At the owner's act 8 (design part 7, section 4), the plain session he starts on the
   product's repository drafts the product's approvals before the product has a coordinator (part 6, section 2), writes the
   product's first Process4 files — `process.json`, the module list, the required-run workflow and the copy of the
   forbidden commands — by pull request into main, and then makes the tranche branch from main's newest commit, also where
   main already holds an earlier history. At act 10 the branch rule's required check `module-tests` replaces any check an
   earlier process required. The owner seeds a product's ROOT in PROCESS's registry once (build text 5, section 4). Build
   text 2's requirements-file size follows the design's single-text maximum.

Unproven: an onboarding lane carried through to a product's ROOT starting; publishing a release through the connection;
acts 1 to 10 for a real product (the trial carried them out, act 10 before act 9).

Why: setup steps the civicsmith lane found wrong or missing (its points 1, 2, 3, 5, 6 and 9 of nine); a lane per product
to plan the move. The three onboarding questions: (1) an onboarding lane, recommended yes; (2) how it reads the product, (a)
a read-only session he starts or (b) read-only tokens for the lane; (3) who changes settings, (a) he does by clicks or (b) a
session holding an admin token; on the GitHub token, three options (A no token, keep the connection; B a fine-grained token
he makes; C a classic token made as the sessions' account). The token rule answered question 4 on his page, which asked
about two seed values; what became of those is under "Publishing a release, and where secret values are kept". Researched in
`process/research/civicsmith-lane-points-20nov.md`, `process/research/product-onboarding-22nov.md` and
`process/lanes/civicsmith/research/github-token-permissions.md`.

**The owner's words.** On the setup fixes: "Decision: B" — 20 November 2026 (a comment on his standing page, on the
item "Waiting for you: fixes the civicsmith lane found in the setup steps").
On onboarding: "1. Decision: yes" — 22 November 2026. "2. Decision: A" — 22 November 2026.
"3. Decision: A" — 22 November 2026. "Decision: The product-specific lane talks directly to PROCESS
and keeps the product's "waiting for Bob" page updated with status and fully detailed steps; and
starts with the steps I need to create GitHub token and set up the product-specific repo. But a
Github token needn't be created if sessions act through Claude's GitHub connection." — 22 November
2026.
On a product's token: "4. Decision: The token created for the product being onboarded should be the
token with all the permissions that will be needed across all stages of process4 driven development
across that product's entire lifecycle. Anything short of those privileges will require me to
unnecessarily create yet another token." — 22 November 2026.
