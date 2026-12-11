# The pacer against GitHub's published limits; notices as GitHub jobs (11 December 2026)

**What happened (civicsmith, 22:20Z).** ARCH #79's four `p4 merge` runs and `p4 notify 2303` each printed "waiting 830-917 s
for the arch share of content writes, 412 (flexed to the live fleet) an hour on this machine". GitHub refused nothing (its
only refusals were two ordinary required-check refusals). In that hour ARCH started about 30 jobs and ran about 17 merges and 5
notify runs. The jobs were mostly the answer to one merge's notices to about 140 modules.

**GitHub's published limits (docs.github.com, read 11 Dec).** Rate-limits page: primary 5,000 requests an hour per user
(read from headers); secondary: 100 concurrent requests, 900 REST points a minute (GET 1, POST/PATCH/PUT/DELETE 5), 90 s CPU
per 60 s, "no more than 80 content-generating requests per minute and no more than 500 content-generating requests per hour"
(web, REST and GraphQL together; "content-generating" is not defined; "some endpoints have lower content creation limits").
Best practices: "wait at least one second between each" mutative request (advice, to avoid secondary limits). Repository
limits page: "Push rate: The recommended maximum limit is 6 pushes per minute per repository"; "Pull request merge rate: 1
merged pull request per minute"; both recommended maximums: exceeding them "increases the risk of degraded repository health"
(slow git, UI latency), nothing is said to be refused. Actions limits: 1,500 trigger events per 10 s per repository; 500 runs
queued per 10 s; nothing a product's pace comes near.

**What the pacer enforces beyond them (tool/lib/pace.mjs at 02accc7).**
1. **A charge of 10 per job opened** (`JOB_CHARGE`) in ARCH's hour, whatever the job writes. Opening makes about 2 real writes;
   the job's own later writes (test record, job record, ready: about 3-5) are also held on its own machine to 10 an hour. 30
   openings took 300 of ARCH's 412 with no writes behind most of it. GitHub names no such charge.
2. **The account's hour cut into fixed per-role slices**, each machine counting only its own writes (flexed to the live fleet
   since 10 Dec, but ARCH still cannot use room the coordinator, ROOT, the watcher or PROCESS leave unused, nor the jobs'
   unused charges). GitHub's limit is one count for the whole account. The account's real total in that hour is not known:
   no machine sees it.
3. Every non-GET call counted as content-generating (edits, merges, re-runs, ready/draft). GitHub does not define the word;
   kept, as the 26 Nov refusal shows the cost of under-counting.
4. Pushes held to a role's share of GitHub's recommended 6 a minute (a product with a store leases them product-wide), and
   merges to one a minute per repository: both GitHub's recommendations, kept by the owner's 27 Nov decision.
5. 95% margin and the one-second gap: the owner's decisions A and G1.

Item 1 and item 2 are what held civicsmith on 11 Dec. Option 2 of 10 Dec (one shared hourly count in the store) was set aside
then as "a store call for every write"; the store already answers a lease for every push (`servicePushLease`), so a count of
each real write product-wide costs one small store call beside each GitHub write.

**The notice side (worker's inventory at 02accc7).** In store form `notify` writes no notice comment; it edits the job block
of each open told job (K edits), and its reads grow with every merged job of each told module (`hasConverted` reads comments
of each; the store's `build_state` holds the answer). Each notice to an open job forces a re-test: a test-record write and
about two Actions runs. A told module with no open job gets a whole GitHub job: branch, pull request, job block, test record,
required run, then merge or close, even where its tests pass and nothing changes. Sets never retired: a notify re-run after the
carrying job merged re-sends a retired set; a hand waiting-work write sends no `notice.cleared`.

**Options.** P1: one product-wide count of real writes in the store against GitHub's 475 an hour and 76 a minute; no charge per
job, no per-role slice (PROCESS, outside any product's store, keeps its own small fixed share). P0: no change. N1: a notice whose
module's related tests pass on the tranche tip is answered and cleared in the store with no GitHub job; only a failing module
gets a job; notify edits no job block in store form (the store holds the job's notices and count); the reads cut. N0: no change.
P1 alone ends the wait seen on 11 Dec; N1 removes the GitHub jobs and Actions runs notices cause. Recommended: P1 and N1.
