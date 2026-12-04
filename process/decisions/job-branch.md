### Subject: The form of a job's branch

**The rule as it now stands.** A job's branch is `job/<module>.<n>`, `<n>` its job number: one flat name under `job/`. The
tool still reads the earlier form `job/<module>/<n>` as a job's branch, so earlier jobs and their numbers count, and the
trial's history carries on. The name still begins `job/`, so a product receives the change by moving to the latest version
(design part 6, section 7). The old branches stay as history. The design names no branch form (build texts 1, 1b, 2 and 5;
`tool/lib/round.mjs`).

Why: GitHub cannot hold `job/<module>/<n>` beside a branch `job/<module>` kept from a product's earlier process ("directory
file conflict"), so most of civicsmith's modules could have no job branch. Option B of three (A no change, the owner deletes
the old branches; B a branch form that cannot meet them; C skip such modules). Researched in
`process/research/job-branch-name-collides-23nov.md`.

**The owner's words.** "Decision: Change the job branch's form as recommended (B)" — 23 November 2026.
