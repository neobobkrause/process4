### Subject: GitHub's limits

**The rule as it now stands.** Sessions stay within GitHub's published limits with a margin and obey its rate-limit
answers (design part 6, section 3). The limits are the whole account's and cannot be read, so the tool counts its own on
each machine: every content write at least one second after the last; content writes per minute (76) and per hour (475) as one
pool in the product's store under ARCH's control, where it has one (`write-budget.md`), else each role's fixed share (ARCH's
hour holding 10 for each job it opens), of points per minute (854) and of pushes per minute to one repository (5.7); a write beyond a share waits; no write that changes nothing; a machine
GitHub has refused writes nothing until the wait ends; `branch` paced as pushes are; `next-job` keeps what is final of
merged pull requests instead of re-reading them (build text 1, section 3; decision K1–K5 of 27 November 2026). Every
limit GitHub publishes is honoured (the primary requests an hour, read from its answers; points a minute; content a
minute and an hour; pushes a minute and merges a minute per repository; its one-second advice between writes), and no
restriction GitHub does not name as a limit is added (the owner's decision of 27 November 2026). The shares together
come to about 95 percent of each limit (his decision A on the margin), kept in one table in the tool. On a refused write
it waits as long as GitHub says (its retry-after, or until its reset), otherwise a minute doubling each time, and after
the fourth try fails, naming the time after which to run it again. No queue of later writes is kept.

Why: on 26 November three `notify` runs at once on civicsmith each wrote hundreds of large comments with no spacing;
GitHub blocked the sessions' account from creating content for about half an hour, for every repository, and the tool's
retry, which never saw GitHub's wait time, hit it again every minute. GitHub allows 80 content-creating requests a minute
and 500 an hour and warns that writing on while limited may ban an integration. process3 had counted those limits and
later retired the counting; its notices were files written in one push. Options: 0 no change; G1 pace writes; G2 correct
the retry; G3 bring back process3's account-wide counting (not recommended). Researched in
`process/research/github-limits-26nov.md`.

**The owner's words.** In conversation first: "Does process4 still have the same safeguards that process3 had to ensure
that it doesn't exceed github limits? If not, then we need to explore adding that tooling back into the process." — 26
November 2026, in PROCESS #20's session. Then: "Decision: A, G1, G2, H, J, N" — 27 November 2026, 00:22 UTC, typed as a
comment on his page "Process4 Waiting for Bob", sent to PROCESS #20.
Then, on the limits across the whole account (his words in conversation: "We also need to research the github limit
honoring support and look to add that support to process4. Until we do, we run a real risk of my github account being
suspended for exceeding published limits. (That happened last month before process3 had those limits.)"; researched in
`process/research/github-limits-account-27nov.md`: 500 an hour could be passed at civicsmith's pace, pushes near
process3's before its suspension; options 0, K1 cut writes, K2 shares a minute by role, K3 the hour held by ARCH, K4 a
pause on refusal, K5 pushes and next-job's reads, G3 a shared ledger, not recommended): "Decision: K1–K5" — 27 November
2026, about 01:52 UTC, typed in PROCESS #20's session.
Then, while K1–K5 was being built (PROCESS #20 had set out each published limit and how it would be honoured: the
primary 5,000 an hour and the 900 points a minute added, pushes and merges counted per repository as GitHub states them,
the one-second advice kept, nothing added for concurrency or CPU time): "The process3 support added a bunch of
unnecessary and unpublished limits that github slowed down development velocity significantly. Decision: support all
published limits, and add no restriction GitHub doesn’t name as a limit" — 27 November 2026, about 02:00 UTC, typed in
PROCESS #20's session.
On the margin (PROCESS #20 asked: A keep a small margin, about 95 percent, recommended, since each machine counts only its
own writes and ARCH's hourly count rests on an estimate of each job's writes; B GitHub's full numbers; C keep 83
percent): "Decision: A" — 27 November 2026, about 02:03 UTC, typed in PROCESS #20's session.
