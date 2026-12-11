### Subject: The GitHub write budget: one product-wide pool

**The rule as it now stands.** GitHub's change-rate limits are the whole account's, and only one product is in
development at a time, so the account's budget is that product's. Where the product's store is configured, the budget is
**one pool**, run by the tool in the store under ARCH's control: GitHub's 500 content writes an hour and 80 a minute, held
to 95% less PROCESS's own share (447 and 71), as PROCESS writes on the same account outside the store. Each session draws on the pool at the moment it writes, so no session holds an unused allocation and
nothing has to be handed back or reclaimed. ARCH sees the pool (`p4 pool`: used, by whom, what remains) and may hold back a
reserve of the hour for its own writes (merges, starting jobs), so other sessions wait first when the pool runs low. There is
no charge per job opened and no fixed per-role slice of the hour or the minute. The points a minute, the one second between
a machine's writes, GitHub's own rate-limit answers and its recommended pushes and merges a minute per repository are kept
as before (`github-limits.md`). Where the store does not answer, or a product has none, each session keeps to its fixed
per-role share (design part 6 §3; `pace.mjs` `SHARES`). PROCESS, outside any product's store, keeps its own small share.

Why: on 30 November the single pool was deferred to the records store, the per-role shares kept only as coordination. On 11
December civicsmith's merges, job starts and a notify run waited about 15 minutes on ARCH's slice of the hour (412) while
GitHub refused nothing: 300 of the 412 were the charge of 10 for each of 30 jobs opened, a restriction GitHub does not name
(`process/research/pacer-overcaution-11dec.md`). The owner proposed a pool managed by ARCH: an initial allocation to each
session, more on request from ARCH, the unused returned at a session's end, and ARCH asking sessions to return what they hold
when short. PROCESS recommended the same pool run by the tool in the store under ARCH's control, so no session waits for
ARCH to read and answer a request, and ARCH's context holds no bookkeeping; ARCH handing out allocations by message was the
other option.

**The owner's words.** 30 November 2026, PROCESS #26's session: "The github usage budget shouldn't be divided per session.
The usage spans across all sessions of a product, with the understanding that only one product will be under development at
a time." and, on the recommendation to keep the per-role shares as coordination now and build the live pool on the records
store: "Item 3: as recommended".
In conversation, 11 December 2026, PROCESS #86's session: "The github llimits that are legit need to be pooled. That pool
should be actively managed by ARCH. It seems to me that the proper way to handle this is to allocate some minimal number of
github acts to each session. When a session uses up (or is about to use up) this initial allocation it should communicate
with ARCH to say what it needs and how much. Because the pool is centrally managed, ARCH can dole out some addiitonal
allocation to the requesting session. When I session is done, it "returns" the unused allocations that it still holds to
ARCH. If ARCH receives a request that it doesn't have enough to honor, it can poll other sessions requesting that some of
it's unused allocation be returned for use by another session."
Then, on PROCESS's modification (the pool run by the tool in the store under ARCH's control): "Decision: I agree to your
modification of the github pool management design." — 11 December 2026, about 22:40 UTC, typed in PROCESS #86's session.
