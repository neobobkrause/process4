# Process4 build management: design against requirements

A reference for the build-management system — what it must guarantee, and how it is designed to do so. Updated 14 December 2026, kept by PROCESS. It carries no status, no options and no history: only the requirements and the design, with the reasoning that shows why each holds.

## What build management is for

Build management takes a product from the code it has today to every module built, tested and working, by handing pieces of work to AI sessions and putting their results together. It must do that fast and cheaply, keep you in control, and keep one record of where everything stands.

In practice it decides five things, over and over:

- Which piece of work is done next, and by how many sessions at once.
- Whether a finished piece of work is good enough to merge.
- In what order finished work merges.
- Which other modules must be told when a merged change affects them.
- What everyone, you included, is told about where things stand.

## Words used

Every term below is used in this document with this meaning and no other.

| Word | What it means |
| --- | --- |
| Module | One part of the product's code, with its own files and tests, built as a unit. |
| Item | One thing a module offers others: a function, a constant, a type. |
| Provider, user | When module A uses an item of module B, B is A's provider and A is B's user. |
| Module list | The file, kept by ARCH in GitHub, that names every module in build order with its files and tests. |
| Conversion | A module's first job: bringing its code under the coding standard. |
| Job | One piece of work on one module, done by one AI session on its own branch. |
| Branch, pull request | A job's working copy of the code in GitHub, and the request to merge it. |
| Test record | One run of a job's tests, recorded once by the tool in the data store: the commit, pass or fail, and the notices the run came after. |
| Required check | GitHub's check that must pass before a pull request can merge. |
| Merge | Putting a finished job's code into the product's shared code. |
| Round | One pass of handing out work, running it and merging it, with one purpose. |
| Build plan | The modules that still have work to do, in build order, worked out afresh from the five inputs of requirement 2 whenever it is needed, and never stored. A module leaves the build plan when it is settled. |
| Purpose, focus | A purpose is a round's aim and the round's ending condition, taken in turn from the ordered list of purposes you set (requirement 4). The focus is the work the round's jobs take on: which kinds of work the build plan may include, and over which modules. |
| Tranche | A set of rounds that ends with a release. |
| Slots | How many jobs, walks and check sessions may run at once. You set the number. |
| The stop | Your switch that halts all handing out and merging. |
| Uses record | One place in a module's code where it uses one item of another module: which item, how it is used, and the file and line. |
| Interface record | One item a module offers, in the data store: what it takes and hands back, its bounds, its description, and the facts the tool works out from its code. |
| Fact of an act | A record, in the data store only, that something was done: work handed to a job, a job blocked, a test run, a merge, a notice sent, a flaw found. It exists nowhere else. |
| Merge record | The fact of a merge: its pull request, its merge commit, the module if a job's, its kind, its count and its round. |
| Calculated when read | Worked out by the tool from records each time it is asked, never stored: a module's state, what needs work next, who would be told of a change, the dashboard. |
| Notice | A record telling a user module that a part of an item it uses changed: which module, which item of which provider, which merge, and one line saying what changed. Worked out and written at the merge, from the merged code, deleted once the module has dealt with it. |
| The store | Each product's own database on Cloudflare, also called the data store. It holds every fact of an act and everything the tool works out from the code; GitHub holds what is written by hand. ARCH owns its product's data store and starts each step that changes its stored data; PROCESS only deploys the store's code, and a deploy changes no stored data. The model below says what goes where. |
| The tool | The program (p4) every session runs to act on the build. It is the only reader and writer of the data store, and the only bridge between the data store and GitHub. |
| ROOT, ARCH, coordinator | The product's standing sessions: ROOT starts and restarts the others; ARCH plans and merges; the coordinator talks to you. |
| PROCESS | The one session that changes Process4 itself. |
| Version move | Moving a product to a newer version of Process4. |
| Walk | A check of the whole product by sessions acting as its users, after the rounds drain. |

## The requirements

### Planning and order

1. Modules form one ordered list; a module may use only modules before it, and its check refuses a use of a later one.
2. The tool works out the build plan afresh whenever the build plan is needed, and never stores the build plan. The build plan is made from five inputs: the current state of every module; the current purpose and its focus (which kinds of work the purpose allows, and over which modules); the module order; the open jobs and what blocks each one; and which modules are frozen until the round ends. A module stays in the build plan until the module is settled. A module is settled when all six of these hold: the module is converted; every in-scope requirement of the module is met; a passing test run is recorded at the module's current code (calculated, not stored: it holds because the module's code changes only by its own job's merge or by a merge that tells it; after a conversion's merge, a drop or a merge under a purpose that sends no notices the module counts as settled untested); no notice to the module is unanswered; no flaw in the module is open; no job on the module is open.
3. A round works in module order; a merged module and those before it are frozen until the next round, so every round ends. A frozen module may still be checked, since a check changes no code.
4. You may set an ordered list of purposes (for example: convert every module, then refactor, then the default). A purpose is a round's aim and the round's ending condition. ARCH judges a round finished when the round's ending condition is judged to have been met; the tool then moves to the next purpose, and to the default purpose when none remains.
5. A convert-only purpose still hands out a provider fix a blocked conversion waits on, and a conversion's fix to its own already-failing test.
6. ARCH opens tranches and rounds without your approval and may narrow the scope.
7. A module's third failed run, or a flaw handed back twice, becomes a design question for ARCH. ARCH may free the module's slot if the flaw cannot be fixed within the scope of that job. A failure that a provider caused is not counted. A module's count of failed runs is kept until its job merges or ARCH settles the design question. A flaw ARCH sets aside as not fixable in this tranche stops being work.

### Handing out work and slots

8. Eight slots unless you say otherwise. Running jobs, walks and check sessions stay within the number; running plus finished-and-waiting stay within 1.5 times it; a blocked job uses no slot.
9. The earliest module in the order gets a free slot first; only your word puts one ahead. A told module earlier than the latest running job starts at once, unless it is frozen until the round ends.
10. Work is handed out after a merge, when a check session ends, and whenever nothing is running; not when a job finishes, blocks or closes.
11. Nothing is stranded: every unsettled module is running, blocked by something that can end, frozen until the round ends, or ready to hand out.

### Tests and the required check

12. A job runs its own tests once, in its own session, before it marks itself ready, and only for a reason: the whole module for an ordinary job, the related tests for a told job, none where no running code changed.
13. Before testing, the job's branch takes in the newest shared code.
14. GitHub's required check only reads the pass or fail the tool wrote from the data store's test run, and never re-runs a test.
15. A pass still stands when only the process version changed. With uses data in the data store, no uses file changes a branch.
16. No other tests, gates or reviews: module tests, two walks, and an install and update before release.

### Merging

17. Only ARCH merges, with the tool; no review and no act of yours.
18. A ready job merges only once no job is open on a module it directly uses; the tool says what it waits for.
19. A job merges only on a pass recorded after every notice that reached it, or the job's record that the notice needs no change.
20. Jobs merge in an order that keeps re-testing to a minimum.
22. A tranche ends clean, merged with its flaws named, or dropped; a drop runs no tests and sends no notice, and its pull request marks unmet each requirement the tranche marked met that main does not.

### Telling users of a change

23. A user is told only when the part of an item it actually uses changed; a place that reads a provider's files by path, or starts its program, hears of any change to those files; a line that names no module is not recorded and tells no one. A missed use is fixed in the uses records, never by telling more modules.
24. Only a change to the interface of something a provider already offers tells anyone: a member removed from what an item accepts, a required member added, a removal, a changed limit, a meaning ARCH names or a job declares. Its implementation (a type error inside it included), an addition (an optional parameter or member, what it accepts widened), a conversion's merge, a package or host version change tell no one.
25. An open job gets a notice at once and its earlier pass no longer counts; a ready job runs its tests again at once, in its own session, on ARCH's message, and stays ready on a pass. A module with no open job whose only work is notices has its related tests, found from its uses records, run once by the tool (a check session) on the newest code: a pass ends the notice and creates nothing in GitHub; only a failure makes a told job. One with other work gets a job that is handed the notice and tests once. Nothing is told twice; a told job with nothing to change records that and runs no test, save for a notice of the whole module or one whose check failed. A notice is deleted once dealt with.

### Your control

26. While your stop stands, nothing is handed out, opened or merged. Only you set and lift it.
27. A scheduled stop at the end of a round or a purpose, set with one click, which wakes the coordinator.
28. A version move or an approvals edit never changes whether development is running or stopped.
29. A version move happens only on your one instruction and loses no work.
30. Only your own typing, or your click on your owner-only page, counts as your word.

### One source of truth: the store

31. Every product has its own data store, and it is the one source of truth for the build's state. GitHub keeps only what is written by hand (code, tests, requirements, the module list, the copies files, the process settings) and the pull requests themselves. Everything else about each module is in the data store, its uses data and its interface included. Every fact enters the data store as it happens. By default, every read and write of the data store goes through the tool.
32. A command whose read or write the data store or GitHub does not complete fails, the same way for both: when one is down, work pauses until it is back; when one refuses, the command says why.
33. One act gives exactly one fact, named by the act and ordered by counts, not times. A message received twice is recognised by the store from the row it would change and applied once.
35. Nothing routinely compares the data store with GitHub, and nothing repairs one from the other: a wrong fact is corrected by an explicit act through the tool, recorded like any other. Recording earlier unrecorded merges at each merge, in order, is recording facts, not comparing.
36. Uses records live in the store, kept current at each push (only the records that differ are rewritten) and read a piece at a time; GitHub holds none.
37. At bring-up the data store is filled before anyone reads it. The data store is not backed up, and nothing is built or kept against its loss: it is as safe as the repository.

### Speed and cost

38. Stay within every published GitHub limit at about 95%, and add no limit GitHub does not publish; one allowance per product, paced to the actual load.
39. Every choice weighs its cost to development speed at the product's real size; the store work must not materially slow civicsmith.
40. Prototypes and measurements stay light and real, and claim only what they cover.

### Recovery

41. After any full stop there is one way back: ROOT rebuilds from the shared state and the repository; a dead job is replaced from its branch.

### What you and the roles see

42. The dashboard shows what governs, as the data store holds it: next job, merges, the stop, the slot number. It is a view of the data store, not a source of truth.
43. The dashboard shows progress, its own age and the roles; it is never a source of truth.
44. You see each open job's progress without speaking to it.
45. Roles get short, already-reasoned answers from the tool, calculated when read and kept nowhere: what runs next, what depends on what, what happened, why a module came back.
46. You get an account after each round and a report at the end of each tranche.

## GitHub and the data store: the model

Five points. Every requirement in this document, every row of the table below and every step of the build follows from them.

&#91;embedded content: one fact, one home · the tool is the only bridge\]

- **One fact, one home.** GitHub holds what is written by hand and versioned: code, tests, requirements, the module list, copies files, process settings. It also holds what GitHub itself must have in order to merge: the pull request, and its pass or fail. The data store holds everything else. Nothing in either is a copy of the other, save the unmet requirements, which the data store keeps as a declared cache of the requirements files.
- **The data store holds two kinds of record.** Facts of acts, which exist nowhere else: work handed to a job, a job blocked, a test run, a merge, a notice sent, a flaw found. And data the tool works out from the code, once for each change: uses records and interface records. Anything that can be calculated from those records is calculated when it is read (a module's state, what needs work next, who is told of a change), never stored as a second fact.
- **Why the line falls there.** GitHub never deletes and keeps every version forever; each file, with its history, is a separate object; nothing in it can be searched or grouped; every write counts against a limited budget. That suits text written by hand, and the merge. The data store's records are structured, can be searched and grouped any number of ways, scale in number, and can be deleted. That suits data that is plentiful, short-lived, or asked about a piece at a time.
- **A store record is kept only while a tool function reads it.** The tool deletes it automatically when that need ends — for example, a module's replaced interface records once that merge's notices are sent. So dead data cannot pile up.
- **The tool is the only bridge between the two.** A push or a merge is when the tool writes its facts to the data store. Because uses and interface records exist from the push onward, the tool shows before the merge which parts of which items a change would alter, and who the merge would tell; at the merge it reads what changed from the merged code. A failure of the data store and a failure of GitHub are handled alike: down, the command fails and work pauses until it is back; refused, the command fails and says why.

**Holding scale.** The data store is a single-writer database kept per product. It holds its data in many small, searchable records rather than one large one, so it stays quick and within its database's limits as a product grows to hundreds of modules; no single record grows without bound. Its tables are the record: a change replaces the row in place, a row is deleted when nothing refers to it any more, and nothing is kept twice, or once no tool function reads it.

&#91;embedded content: the data store · three kinds of record, deleted when their need ends\]

### Where everything goes

| Data | Home | Why there |
| --- | --- | --- |
| **Written by hand, in GitHub** |  |  |
| Code and tests | GitHub | The product itself; every version kept. |
| Requirements: each requirement and whether it is met | GitHub, in the requirements files | Written by hand by ARCH, save the unmet marks the tool writes in a drop's pull request; read beside the code they govern. The data store keeps a row for each unmet in-scope requirement, read from the file at each merge that changes it and at each change of scope. |
| Module list: the build order, each module's files and tests | GitHub | Written by hand by ARCH; changes rarely. A change reaches the data store at the merge that makes it. |
| Copies files | GitHub | Written by hand by a job, beside the test data they describe. |
| Process settings | GitHub | A session reads them when it starts, before it can reach the data store: they hold its address. |
| **What GitHub must have to merge** |  |  |
| Pull requests | GitHub | GitHub does the merging. What the tool does to one (opens, marks ready, merges, closes) is a fact of an act, below. |
| Pass or fail of a pull request's tests | GitHub, written by the tool from the data store's test result | GitHub's required merge check runs on GitHub's machines and must find it there. The tool never reads it back. |
| **Facts of acts, in the data store only** |  |  |
| The work handed to a job | Data store | ARCH's act, through the tool. |
| A job's own record: blocked, unblocked, nothing to change, a change of meaning declared | Data store | The job's acts. |
| Test runs: the commit, pass or fail, and the notices the run came after | Data store | Requirements 7, 15 and 19 read them; GitHub's pass or fail is written from them. A check session's pass is not kept: it deletes the notices it covered. |
| Merges and closes: the pull request, the merge commit, the module if a job's, its kind, its count and its round | Data store | Requirements 3, 22, 33, 45 and 46 read them. A module's new work comes from the requirement records, notices and flaws, without reading GitHub back. |
| Notices: which module was told of which change by which merge | Data store | Requirement 19 reads them. |
| Conversion reports: what a conversion changed, for ARCH | Data store | ARCH reads them after a conversion. |
| Walk flaws | Data store | The walk's act, through the tool. |
| The round and its walks, the charter and purposes, the stop, the slots, the count of merges, and the shared commit the records describe | Data store | Acts of ARCH and of you, through the tool. |
| **Worked out from the code, in the data store only** |  |  |
| Uses records | Data store: the branch's records at each push, only those that differ; the module's current records at its merge | Who to tell, read a piece at a time; never kept in GitHub. |
| Interface records | Data store, the same way | The difference between the module's current interface records and the branch's is what preflight reads; a notice is worked out at the merge, from the changed modules' code before and after. |
| **Calculated when read, never stored** |  |  |
| Each module's state (settled, frozen, blocked, ready), what needs work next, who would be told of a change, the plan's progress, the dashboard | Worked out by the tool from the records above | A stored copy could disagree with what it was calculated from. |
| **Keeping and deleting** |  |  |
| Past records | Data store, while a tool function reads them | Replaced uses and interface records are deleted at the merge that replaces them; a job's branch records when it merges or closes; a module's count of failed runs when its job merges; a notice when the told module has dealt with it; merge and flaw records when the tranche ends. The history of what is written by hand stays in GitHub. |

## How build management runs, step by step

One job's path from hand-out to merge, with the requirement numbers each step serves.

&#91;embedded content: the build cycle · next module to merge to notices, within a purpose\]

- **ARCH opens a tranche and its first round**, and you may set the purposes (requirements 4, 6). Each is an act, recorded in the data store.
- **The tool calculates the next module** from the records: the earliest with work, within the slots, unless your stop stands (2, 8, 9, 26). A module has work when it has an unmet in-scope requirement, a notice reached it, a flaw in it is open, or it is not yet converted. Nothing is read back from GitHub.
- **ARCH hands out the job:** the tool opens the branch and pull request in GitHub, and records the work handed out in the data store (17, 25).
- **The job's session works and pushes.** At each push the tool works out the module's uses records and interface records from the branch's code and rewrites only those that differ; a uses record is deleted when the module stops using the item (36). From the difference from the module's current interface records it shows, as a warning, which parts of which items would change and who the merge would tell; ARCH and the job see this preflight, and nothing is sent.
- **The job runs its tests once**, after taking in the newest shared code: the whole module, the related tests, or none (12, 13). The run is recorded in the data store; the tool writes its pass or fail on the pull request (14).
- **The job marks itself ready.** GitHub's required check reads that pass or fail and runs nothing (14).
- **If the tests fail three times, or a provider blocks the job,** the module goes to ARCH as a design question or waits without a slot (7, 8). Each is a fact of an act.
- **ARCH merges** once no job is open on a module this one directly uses, and only on a pass recorded after every notice it received (17, 18, 19). GitHub merges the code. The tool compares the changed modules' code before and after; in one step with the merge record, the uses and interface records worked out from the merged code become the current records, the branch's records and those they replace are deleted, and one notice is written for each module that uses a changed part (23, 24); a conversion's merge tells no one. Work is handed out (10).
- **Each told module deals with its notice:** a job still working gets it at once; a ready job runs its tests again in its own session on ARCH's message, and stays ready on a pass; a module with no open job whose only work is notices is first tested by the tool (a check session), and told only if that fails; one with other work gets a job that is handed the notice and tests once (25).
- **The round ends** when ARCH judges its ending condition met (3, 4).
- **When the rounds drain, the walks run;** each flaw found is recorded in the data store. Then the release (22).
- **Throughout,** you and the roles see the state through the dashboard and the tool's answers, calculated from the data store's records (42 to 46).

## Telling users of a change: precise where it can be, sound where it cannot

Notification is where a merged change reaches the modules that depend on it. The uses records and the interface records **inform** it, and a job **tracks** its interface changes rigorously: at each push the tool works out the module's interface and compares it, item by item and part by part, against the module's current interface records, as a warning; at the merge it compares the changed modules' code before and after, so it knows exactly which parts of which items changed. From that, and the uses records that say who reads each item, the tool works out who to tell.

&#91;embedded content: notification · the parts used, then three ways it stays sound\]

The process makes every reasonable effort to **neither over- nor under-notify**. A user is told only when the part of an item it actually uses changed, and only by a change to the interface of something a provider already offers (requirements 23, 24): a module that uses the changed part is told, and its tests decide.

Precision is the aim, not a thing the design stakes itself on. Perfect notification is neither reachable nor necessary, and build management stays sound when precision falls short, by three means:

- **A rich enough notice.** The told job is shown why it was told and what actually changed — the provider, the changed items part by part, and its own places that reach them, read from its uses records — so the told job really understands the change, not merely that something changed.
- **The told job's own judgment.** A told job makes every effort to assess whether it really needs to respond. The notice informs; it does not command. A job that finds the change does not affect it records that nothing need change, and runs no test, save for a notice of the whole module or one whose check failed (requirement 25).
- **Graceful recovery for a miss.** A module that should have been told but was not is not lost. Its next job's tests, and the walks, find the stale use later and clean it up. The remedy for a miss is to make the uses records more accurate (requirement 23), never to tell every module to be safe.

## Measuring itself: learning from real-world data

Because the data store holds the facts of what happens — interface changes, notices, jobs' responses, flaws a walk finds — build management can **measure itself from them**, without keeping any second source of truth: each measure is calculated when read from the facts there while they are there.

As every build runs it gathers reasonable measures of four things: **interface changes** (how often, of what kind, how far they reach), **notifications** (who was told, how many, and why), **responses** (whether a told job acted or found it needed no change), and **unexpected conditions** (a miss a walk had to recover, a notice that led to no work, anything that did not go as the design expects). These are real-world evidence of how the design actually behaves — where notification runs too wide or too narrow, which kinds of change dominate, where recovery is doing more work than it should.

The design is improved from that evidence, drawn from real use — **not from tests run against invented cases**.

&#91;embedded content: learning loop · facts in, measures out, design improved\]
