# Report: "Process4 build management: design against requirements" (PDF, 18 pages) against the built store

Read-only. All 18 pages read. Repository at commit 95e09eb. PDF quotations are transcribed from the page images, with page numbers; repository quotations are from the files named.

One finding matters before the detail: **the document does not say what the owner now says in one respect.** It does say the store is a database whose records are deleted when no function reads them, with nothing stored twice. But it also keeps a log: requirement 34 (p7) and "Holding scale" (p9) describe "the data store's log" of facts, replayed from "its last saved state" and "cut only at a saved state". So the document supports the owner's rule for bulk and worked-out data, but not "no log at all". See section 7.

---

## 1. Summary, section by section

**What it is, when, by whom (p1).** Title: "Process4 build management: design against requirements". Its own description: "A reference for the build-management system — what it must guarantee, and how it is designed to do so. Updated 9 December 2026, kept by PROCESS. It carries no status, no options and no history: only the requirements and the design, with the reasoning that shows why each holds." It is an export of the owner's claude.ai Doc of that name, which the repository calls "The owner's reference Doc … (claude.ai, revision 286 at 9 Dec)" (`process/research/build-design-decisions-09dec.md:9`). It is written by PROCESS, addressed to the owner ("you").

**What build management is for (p1).** It "takes a product from the code it has today to every module built, tested and working, by handing pieces of work to AI sessions and putting their results together. It must do that fast and cheaply, keep you in control, and keep one record of where everything stands." It decides five things: which work is next and by how many sessions; whether finished work is good enough to merge; merge order; which modules are told of a change; what everyone is told.

**Words used (table, p1–4).** 29 terms: Module; Item; Provider, user; Module list; Conversion; Job; Branch, pull request; Test record; Required check; Merge; Round; Build plan; Purpose, focus; Tranche; Slots; The stop; Uses record; Interface record; Fact of an act; Merge record; Calculated when read; Notice; The store; The tool; ROOT, ARCH, coordinator; PROCESS; Version move; Walk. Those bearing on store and GitHub are quoted in full below.

**The requirements (p4–8), 46 numbered, in nine groups.**
- Planning and order (1–7): one ordered module list; the build plan worked out afresh and never stored; the six-part "settled" test; frozen modules so every round ends; ordered purposes; ARCH opens tranches and rounds; a third failed run or a flaw handed back twice becomes a design question.
- Handing out work and slots (8–11): eight slots; earliest module first; a slot refilled after a merge; nothing stranded.
- Tests and the required check (12–16): tests once in the job's session; the branch takes in the newest shared code first; GitHub's check only reads the pass or fail; a pass stands across a process-version change; no other tests or gates.
- Merging (17–22): only ARCH merges; waits for open jobs on modules used; a pass after every notice; least re-testing; merging goes on during a notice; how a tranche ends.
- Telling users of a change (23–25): tell only when the used part changed; only stated types or limits tell; an open job gets the notice at once, nothing told twice.
- Your control (26–30): the stop; scheduled stop; version moves; only his typing or his click counts.
- One source of truth: the store (31–37): quoted in full below.
- Speed and cost (38–40): 95% of GitHub's published limits; cost weighed at real size; light, real prototypes.
- Recovery (41) and What you and the roles see (42–46): the dashboard is a view, never a source of truth; short answers from the tool; an account after each round.

**GitHub and the data store: the model (p8–9).** "Five points" under a diagram titled "Each fact has one home; everything else is calculated when read". The diagram has three boxes: "GitHub — written by hand" (code, tests, requirements, module list, copies, settings, pull request and its pass/fail "for the merge check"); "The tool (p4) — the only bridge"; "The data store — everything else" (facts of acts: work handed out, blocked, test run, merge, notice, flaw; worked out from code: uses records, interface records). Beneath: "Calculated when read — never stored twice: module state · what needs work · who is told · the dashboard". The five points and "Holding scale" are quoted below.

**Second diagram (p10).** "The store keeps a record only while a function still reads it", three rows, quoted below. Caption: "the data store · three kinds of record, deleted when their need ends".

**Where everything goes (table, p10–13).** Columns Data / Home / Why there. Every row is reproduced in section 1b.

**How build management runs, step by step (p13–15).** A flow diagram and bullets for one job's path: ARCH opens tranche and round; the tool calculates the next module; ARCH hands out the job; the session works and pushes; the job tests once; marks itself ready; failure paths; ARCH merges; notices sent; records deleted; round ends; walks run; throughout, state seen through the dashboard.

**Telling users of a change (p15–17).** How a notice is worked out from interface and uses records; the type-check gate; three means of staying sound when precision falls short (a rich notice, the told job's judgment, recovery by the walks).

**Measuring itself (p17–18).** Build management measures itself from the store's facts; four measures; improvement "not from tests run against invented cases".

### 1a. Verbatim sentences on the store, GitHub, what goes where, retention, history, deletion, size, rebuilding, source of truth, branches, failure

Words table:
- p2, Module list: "The file, kept by ARCH in GitHub, that names every module in build order with its files and tests."
- p2, Branch, pull request: "A job's working copy of the code in GitHub, and the request to merge it."
- p2, Test record: "One run of a job's tests, recorded once by the tool in the data store: the commit, pass or fail, and the notices the run came after. The tool writes only its pass or fail on the pull request, for GitHub's required check."
- p2, Required check: "GitHub's check that must pass before a pull request can merge. It reads the pass or fail the tool wrote on the pull request, and runs no tests itself."
- p2, Build plan: "The tool works the build plan out afresh whenever it is needed, and never stores it."
- p3, Uses record: "One place in a module's code where it uses one item of another module: which item, how it is used, and the file and line."
- p3, Interface record: "One item a module offers, in the data store: what it takes and hands back, its bounds, its description, and the facts the tool works out from its code."
- p3, Fact of an act: "A record, in the data store only, that something was done: work handed to a job, a job blocked, a test run, a merge, a notice sent, a flaw found. It exists nowhere else."
- p3, Merge record: "The fact of a merge: which job, which commit, and which modules' code, tests, requirements and module-list entries it changed. It is how the data store learns that a module has new work, without reading GitHub back."
- p3, Calculated when read: "Worked out by the tool from records each time it is asked, never stored: a module's state, what needs work next, who would be told of a change, the dashboard."
- p4, Notice: "A message telling a user module that an item it uses has changed, naming the places in its code. The tool works it out from the interface records and the uses records; that it was sent, and to whom, is a fact in the data store."
- p4, The store: "Each product's own database on Cloudflare, also called the data store. It holds every fact of an act and everything the tool works out from the code; GitHub holds what is written by hand. The model below says what goes where."
- p4, The tool: "The program (p4) every session runs to act on the build. It is the only reader and writer of the data store, and the only bridge between the data store and GitHub."

Requirements:
- p4, req 2: "The tool works out the build plan afresh whenever the build plan is needed, and never stores the build plan."
- p5, req 14: "GitHub's required check only reads the pass or fail the tool wrote from the data store's test run, and never re-runs a test."
- p6, req 15: "A pass still stands when only the process version changed. With uses data in the data store, no uses file changes a branch."
- p7, req 31: "Every product has its own data store, and it is the one source of truth for the build's state. GitHub keeps only what is written by hand (code, tests, requirements, the module list, the copies files, the process settings) and the pull requests themselves. Everything else about each module is in the data store, its uses data and its interface included. Every fact enters the data store as it happens. By default, every read and write of the data store goes through the tool."
- p7, req 32: "A command whose read or write the data store or GitHub does not complete fails, the same way for both: when one is down, work pauses until it is back; when one refuses, the command says why."
- p7, req 33: "One act gives exactly one fact, named by the act and ordered by counts, not times."
- p7, req 34: "Replaying the data store's log from its last saved state rebuilds the same state; the log is cut only at a saved state."
- p7, req 35: "Nothing routinely compares the data store with GitHub, and nothing repairs one from the other: a wrong fact is corrected by an explicit act through the tool, recorded like any other."
- p7, req 36: "Uses records live in the store, generated once and read a piece at a time; GitHub holds none."
- p7, req 37: "At bring-up the data store is filled before anyone reads it. If the data store is lost, what the tool works out from the code is rebuilt from GitHub; the facts of acts, which exist nowhere else, are restored from the data store's own backup."
- p7, req 38: "Stay within every published GitHub limit at about 95%, and add no limit GitHub does not publish; one allowance per product, paced to the actual load."
- p7, req 39: "Every choice weighs its cost to development speed at the product's real size; the store work must not materially slow civicsmith."
- p7, req 41: "After any full stop there is one way back: ROOT rebuilds from the shared state and the repository; a dead job is replaced from its branch."
- p8, req 42: "The dashboard shows what governs, as the data store holds it: next job, merges, the stop, the slot number. It is a view of the data store, not a source of truth."
- p8, req 43: "The dashboard shows progress, its own age and the roles; it is never a source of truth."

The model:
- p8, intro: "Five points. Every requirement in this document, every row of the table below and every step of the build follows from them."
- p8, caption: "one fact, one home · the tool is the only bridge"
- p8, point 1: "**One fact, one home.** GitHub holds what is written by hand and versioned: code, tests, requirements, the module list, copies files, process settings. It also holds what GitHub itself must have in order to merge: the pull request, and its pass or fail. The data store holds everything else. Nothing in either is a copy of the other."
- p8–9, point 2: "**The data store holds two kinds of record.** Facts of acts, which exist nowhere else: work handed to a job, a job blocked, a test run, a merge, a notice sent, a flaw found. And data the tool works out from the code, once for each change: uses records and interface records. Anything that can be calculated from those records is calculated when it is read (a module's state, what needs work next, who is told of a change), never stored as a second fact."
- p9, point 3: "**Why the line falls there.** GitHub never deletes and keeps every version forever; each file, with its history, is a separate object; nothing in it can be searched or grouped; every write counts against a limited budget. That suits text written by hand, and the merge. The data store's records are structured, can be searched and grouped any number of ways, scale in number, and can be deleted. That suits data that is plentiful, short-lived, or asked about a piece at a time."
- p9, point 4: "**A store record is kept only while a tool function reads it.** The tool deletes it automatically when that need ends — for example, a module's replaced interface records once that merge's notices are sent. So dead data cannot pile up."
- p9, point 5: "**The tool is the only bridge between the two.** A push or a merge is when the tool writes its facts to the data store. Because uses and interface records exist from the push onward, the tool can work out what a change will do before it merges: who would be told, and where. A failure of the data store and a failure of GitHub are handled alike: down, the command fails and work pauses until it is back; refused, the command fails and says why."
- p9, Holding scale: "**Holding scale.** The data store is a single-writer database kept per product. It holds its data in many small, searchable records rather than one large one, so it stays quick and within its database's limits as a product grows to hundreds of modules; no single record grows without bound. Its log of facts is cut only at a saved state, so a replay still rebuilds the state exactly (requirement 34)."

Diagram, p10 (title "The store keeps a record only while a function still reads it"):
- "Facts of acts — one fact per act, the log · cut only at a saved state" → "A notice kept until the told module passes; a round's records until the round ends"
- "Worked-out records — uses & interface, per push and per merge" → "Replaced uses/interface deleted once that merge's notices are sent"
- "Calculated when read — module state, who-is-told, the dashboard (nothing stored)" → "Never stored, so never deleted"
- Footer: "Many small records, no single one unbounded — so it scales to hundreds of modules (req 34, 39)"
- Caption: "the data store · three kinds of record, deleted when their need ends"

Step by step (p14–15):
- p14: "Each is an act, recorded in the data store."
- p14: "A module has work when a merge record names a change to its requirements or its module-list entry, a notice reached it, a flaw in it is open, or it is not yet converted. Nothing is read back from GitHub."
- p14: "**ARCH hands out the job:** the tool opens the branch and pull request in GitHub, and records the work handed out in the data store (17, 25)."
- p14: "At each push the tool works out the module's uses records and interface records from the branch's code and writes them for the branch (36). From them it calculates who the change would tell, and where; ARCH and the job see this preflight, and nothing is sent."
- p14: "The run is recorded in the data store; the tool writes its pass or fail on the pull request (14)."
- p15: "GitHub's required check reads that pass or fail and runs nothing (14)."
- p15: "Each is a fact of an act."
- p15: "GitHub merges the code; the tool writes the merge record, naming what the merge changed. The branch's uses and interface records become the module's current records; the freed slot is refilled (10)."
- p15: "**Records no function needs any more are deleted:** the replaced interface and uses records once that merge's notices are sent."
- p15: "**When the rounds drain, the walks run;** each flaw found is recorded in the data store."
- p15: "**Throughout,** you and the roles see the state through the dashboard and the tool's answers, calculated from the data store's records (42 to 46)."

Measuring itself (p17–18):
- p17: "Because the data store already records what happens — every interface change, every notice sent, every job's response, every flaw a walk finds — build management can **measure itself from that record**, without keeping any second source of truth: each measure is calculated when read from the facts already there."
- p17: "These accumulate as real-world evidence of how the design actually behaves".
- p18 diagram: "Every act is a fact in the data store".

### 1b. The "Where everything goes" table, every row (p10–13)

| Data | Home | Why there |
|---|---|---|
| **Written by hand, in GitHub** | | |
| Code and tests | GitHub | "The product itself; every version kept." |
| Requirements: each requirement and whether it is met | GitHub, in the requirements files | "Written by hand by ARCH, read beside the code they govern. The data store holds nothing of them; the merge record names the modules whose requirements a merge changed." |
| Module list: the build order, each module's files and tests | GitHub | "Written by hand by ARCH; changes rarely. A change reaches the data store through the merge record." |
| Copies files | GitHub | "Written by hand by a job, beside the test data they describe." |
| Process settings | GitHub | "A session reads them when it starts, before it can reach the data store: they hold its address." |
| **What GitHub must have to merge** | | |
| Pull requests | GitHub | "GitHub does the merging. What the tool does to one (opens, marks ready, merges, closes) is a fact of an act, below." |
| Pass or fail of a pull request's tests | GitHub, written by the tool from the data store's test result | "GitHub's required merge check runs on GitHub's machines and must find it there. The tool never reads it back." |
| **Facts of acts, in the data store only** | | |
| The work handed to a job | Data store | "ARCH's act, through the tool." |
| A job's own record: blocked, unblocked, nothing to change, a change of meaning declared | Data store | "The job's acts." |
| Test runs: the commit, pass or fail, and the notices the run came after | Data store | "Requirements 7, 15 and 19 read them; GitHub's pass or fail is written from them." |
| Merges and closes: which job, which commit, and which modules' code, tests, requirements and module-list entries the merge changed | Data store | "What gives a module new work, without reading GitHub back." |
| Notices: which module was told of which change, and where in its code | Data store | "Requirement 19 reads them." |
| Conversion reports: what a conversion changed, for ARCH | Data store | "ARCH reads them after a conversion." |
| Walk flaws | Data store | "The walk's act, through the tool." |
| The round and its walks, the charter and purposes, the stop, the slots | Data store | "Acts of ARCH and of you, through the tool." |
| **Worked out from the code, in the data store only** | | |
| Uses records | "Data store: a branch's set at each push, the module's current set at its merge" | "Who to tell, read a piece at a time; generated once, never kept in GitHub." |
| Interface records | "Data store, the same way" | "A change is the difference between an item's old and new interface records; this is what a notice is worked out from, and what preflight reads." |
| **Calculated when read, never stored** | | |
| Each module's state (settled, frozen, blocked, ready), what needs work next, who would be told of a change, the plan's progress, the dashboard | "Worked out by the tool from the records above" | "A stored copy could disagree with what it was calculated from." |
| **Keeping and deleting** | | |
| Past records | "Data store, while a tool function reads them" | "Replaced uses and interface records until that merge's notices are sent; a job's branch records and failed runs until it merges or closes; a notice until the told module passes after it; a round's records when the round ends. The tool deletes each when its need ends; the log is cut only at a saved state, so replaying it still rebuilds the state (requirement 34). The history of what is written by hand stays in GitHub." |

---

## 2. Distilled list

| | Is for | Is not for |
|---|---|---|
| **THE STORE** | The one source of truth for the build's state (p7 req 31). | A copy of anything in GitHub: "Nothing in either is a copy of the other" (p8). |
| | Facts of acts that exist nowhere else: work handed out, blocked, test run, merge, notice sent, flaw found (p3, p8, p11–12). | Anything calculable from its records: module state, what needs work next, who is told, plan progress, the dashboard. "never stored as a second fact" (p9); "Never stored, so never deleted" (p10); "A stored copy could disagree with what it was calculated from" (p12). |
| | Data worked out from the code "once for each change": uses and interface records (p8–9), a branch's set at each push, the module's current set at its merge (p12). | The build plan: "never stores it" (p2, p4). |
| | "data that is plentiful, short-lived, or asked about a piece at a time" (p9). | Requirements: "The data store holds nothing of them" (p10). |
| | Records that are "structured, can be searched and grouped any number of ways, scale in number, and can be deleted" (p9). | Records no function reads: "kept only while a tool function reads it… So dead data cannot pile up" (p9); "The tool deletes each when its need ends" (p13). |
| | "many small, searchable records rather than one large one… within its database's limits" (p9). | A record that grows without bound: "no single record grows without bound" (p9). |
| | A log of facts, "cut only at a saved state", replayable from the last saved state (p7 req 34, p9, p10, p13). | An uncut log: the log is cut at a saved state (p7, p9, p13). |
| | Its own backup, from which facts of acts are restored (p7 req 37). | Routine comparison with or repair from GitHub (p7 req 35). |
| | Being read and written only by the tool (p4, p7). | Kept history: only "The history of what is written by hand stays in GitHub" (p13). |
| | Feeding measures "calculated when read from the facts already there" (p17). | A source of truth for the dashboard to become; the dashboard is "a view of the data store" (p8). |
| **GITHUB** | "what is written by hand and versioned": code, tests, requirements, module list, copies files, process settings (p8, p10–11). | Uses records: "GitHub holds none" (p7 req 36); "never kept in GitHub" (p12). |
| | What it must have to merge: the pull request and its pass or fail (p8, p11). | Facts of acts: "in the data store only… exists nowhere else" (p3). |
| | Keeping every version: "every version kept" (p10); "never deletes and keeps every version forever" (p9). | Plentiful, short-lived or searched data: "nothing in it can be searched or grouped; every write counts against a limited budget" (p9). |
| | The history of hand-written text (p13). | Running tests: the required check "runs no tests itself" (p2). |
| | Branches: a job's working copy of the code (p2); a dead job is replaced from its branch (p7 req 41). | Being read back to learn state: "Nothing is read back from GitHub" (p14); "The tool never reads it back" (p11). |
| | Rebuilding what the tool works out from the code if the store is lost (p7 req 37). | Restoring facts of acts (p7 req 37: those come from the store's own backup). |
| | Staying within 95% of each published limit (p7 req 38). | Repairing the store routinely (p7 req 35). |

---

## 3. What it says on particular subjects

- **Event log.** The words "event log" and "append-only" do not appear. It speaks of "the data store's log" (p7 req 34), "Its log of facts" (p9), "Facts of acts — one fact per act, the log · cut only at a saved state" (p10), "the log is cut only at a saved state" (p13). The log is of facts of acts only. Uses and interface records are a separate kind ("Worked-out records"), deleted when replaced, and the diagram on p10 does not put them in the log.
- **Replay.** "Replaying the data store's log from its last saved state rebuilds the same state" (p7); "so a replay still rebuilds the state exactly (requirement 34)" (p9); "so replaying it still rebuilds the state (requirement 34)" (p13). Replay is from the last saved state, not from the first event.
- **Snapshots.** Called "saved state" (p7, p9, p10, p13). Never defined: not where it is kept, how often it is made, or who cuts the log.
- **Retention windows.** No time window. Retention is by need: "kept only while a tool function reads it" (p9), with four named ends (p13): replaced uses and interface records "until that merge's notices are sent"; "a job's branch records and failed runs until it merges or closes"; "a notice until the told module passes after it"; "a round's records when the round ends".
- **R2.** Not mentioned. The only backup wording is "the data store's own backup" (p7 req 37), undefined.
- **Ageing out.** Not in those words; "The tool deletes it automatically when that need ends" (p9).
- **Keeping history.** "The history of what is written by hand stays in GitHub." (p13). No sentence says the store keeps history. Against that, p17 says measures "accumulate as real-world evidence" from "the facts already there", which implies facts being kept. See section 7.
- **Uses data.** p3, p6 req 15, p7 req 31 and 36, p12 row, p14, p15, all quoted above. Also p6 req 23: "a missed use is fixed in the uses records, never by telling more modules." Nothing on wildcard rows.
- **Notices.** p4 definition; p12 row; kept "until the told module passes after it" (p13) / "A notice kept until the told module passes" (p10). p6 req 19: "A job merges only on a pass recorded after every notice that reached it, or the job's record that the notice needs no change." p6 req 25: "nothing is told twice". p17: "A job that finds the change does not affect it records that nothing need change, and runs no test (requirement 25)."
- **Requirements.** GitHub, "in the requirements files"; "The data store holds nothing of them; the merge record names the modules whose requirements a merge changed." (p10).
- **Records.** "The data store holds two kinds of record" (p8) and "three kinds of record, deleted when their need ends" (p10 caption, the third being calculated and never stored).
- **Dashboard / control panel.** "Calculated when read… never stored" (p3, p12); "It is a view of the data store, not a source of truth." (p8 req 42); "it is never a source of truth." (p8 req 43). "Control panel" is not used.

---

## 4. The document in the repository

- **No copy of the Doc is in the repository.** A search for its title and its distinctive phrases ("Where everything goes", "One fact, one home", "kept only while a tool function reads") finds only `/home/user/process4/process/research/build-design-decisions-09dec.md`, which describes it and does not hold it. The Doc lives on claude.ai.
- **The PDF is consistent with the Doc after its 9 December cleanup.** It has 46 requirements and five diagrams, as line 10 of that note says. It has no "Rules that trace to no requirement" table (X1–X7), which #77 "removed … when it cleaned the Doc (revision 286)" (line 80–81). It has no round-boundary store check, which the owner dropped. Requirement 9 carries "unless it is frozen until the round ends" and requirement 2 "every in-scope requirement", the two wordings the note says were "laid as suggestions in his Doc for his accept" (line 54). So the PDF is revision 286 or later. I cannot tell from the repository whether it was edited after 9 December.
- **What is recorded as his marked decision** (`/home/user/process4/process/decisions/build-plan-redesign.md`, "The owner's words"):
  - On the table: "On the build-management design (7), 9 December 2026, in PROCESS #77's session: "1. Decided: the where everything goes table looks correct" (on the Doc's table of where each fact lives)." The note gives the time as 01:39Z and reads it as accepting "the Doc's table of each fact's one home (store or GitHub), and with it the model."
  - On keeping records only while needed, the same day: "1. The design says that the system should kep all records until they're no longer needed. So, Decided: A" (his spelling). This is the nearest thing to the owner's own statement of the retention rule, though given as the reason for keeping interface records.
  - Then "2. Decided: A / 3. Decided, as recommended / 4. That is a technical question I'm not suited to answer", "Yes, the system should not run on an un-migrated system.", and "Decision: do 4, 5, 6, 7, 9,".
  - Note the marks: these say "Decided:", not "Decision:". CLAUDE.md counts only "Decision:" or "Instruction:". The record treats them as decisions; PROCESS may want to confirm.
- **Earlier decisions that cut the other way**, same file:
  - Item 5, on his "(3) agreed" of 6 December: "**A surgical, bounded versioning window** is a first-class part of the interface… retention is pruned to what a named interface question justifies; everything else ages out." Also "**Derived state lives in the store, generated once when a module's code merges and kept**".
  - Item 6, on his "Decision: B; pause in an outage; keep the trimmed copy…" of 7 December: the store holds eight guarantees, one being "the log rebuilds".
  - `/home/user/process4/process/decisions/admin-tool.md` lines 10–12: PROCESS's wording of the rule is "a Worker with one SQLite Durable Object per product for the live event log and folded views (kept lean), and an **R2 bucket for transient, cleanable state** (events past a retention window once folded into a durable snapshot, exports, large blobs) aged out by lifecycle rules so the store stays minimal". **The owner's own quoted words there do not mention an event log.** His words on the store (30 November, unmarked conversation): "while github's design doesn't readily lend itself to deletes, R2 does. The admin tool's use of R2 will include transient state that can, after a point, be cleaned out to keep the store's size fairly minimal." His marked decision was only "Decision: Use Cloudflare as the admin tool store using the in-between capable design".
- **The governing design never says "event log".** A search of `design/`, `build/` and `starting_texts/` for "event log", "append-only", "replay", "refold", "snapshot" and "retention" finds nothing about the store. The log architecture exists only in the code, in PROCESS's wording of decision records, and in research. `/home/user/process4/process/research/store-check-09dec.md` already told the owner on 9 December that "the uses rows held twice (log and tables, ~790 MB each)" and "the log is never pruned, by design", at 2.0 GB; that entry is marked "OPEN: with the owner".

---

## 5. Where the built store departs from the document

All paths under `/home/user/process4/service/`.

1. **An append-only log is the record; tables are derived.** `src/worker.js:2`: "The object keeps an append-only event log, stamps each event with its own clock, and answers the derived views from the folded state." `src/reducer.mjs:1`: "The state a product's object derives from its event log." Against p9: "The data store's records are structured, can be searched and grouped any number of ways, scale in number, and can be deleted."
2. **The log is never cut.** `src/history.mjs:15`: "The authoritative event log is NEVER pruned". `src/reducer.mjs:80`: "the event log is never pruned, so the refold rebuilds the same window." No `DELETE FROM events` exists anywhere in `service/src`. Against p7 req 34: "the log is cut only at a saved state."
3. **Replay is from the first event.** `src/usestable.mjs:7–8`: "so a replay from the first event (`usesTableReset`, then the events in order) rebuilds them exactly." `src/worker.js:202–206` refolds from seq 0 on a reducer version change; `:643–650` (`/admin/rebuild`) does the same; `:321–325` and `:529` fold the whole log afresh for every `?asof` read. Against p7 req 34: "Replaying the data store's log from its last saved state".
4. **Bulk worked-out data is written into the log.** Uses rows travel as `uses.slice` events (`src/usestable.mjs:6–7`, "They are a function of the log"); interface records as `iface.record` events (`src/iface.mjs:7–8`: "the record itself stays in its event's body"); a notice's full reasons as `notice.reasons` events (`src/noticereasons.mjs:8`: "the text stays in its event's body"). `src/worker.js:97–101` (FOLD_BODY) exists only to strip these bodies before a refold. Against p10, where worked-out records are a separate kind from "the log", and p9: "data the tool works out from the code, once for each change".
5. **The uses data is held twice.** `src/usestable.mjs:1–2`: "The product's object keeps, beside its event log, every row of each module's current uses set". Rows are in `events.body` and again in `uses_rows` (`:45`), with names again in `uses_names`. Against p8: "Nothing in either is a copy of the other" and p9: "never stored as a second fact".
6. **Dead data becomes a stub, not a deletion.** `src/usestable.mjs:12–14`: a set no longer kept "has its events retired to small stubs… so the log holds the live sets and grows with the code". `src/iface.mjs:9–10`, `:56` (`UPDATE events SET body`); `src/noticereasons.mjs:23`: "its stubs kept in the log"; `src/worker.js:481–482`: "each block's body becomes a tombstone, its key and stored hash kept (a replay still collapses)", `:495`. Every event row, key and hash stays forever. Against p9: "The tool deletes it automatically when that need ends… So dead data cannot pile up."
7. **Calculated state is stored.** `src/staterows.mjs:1`: "The folded state kept as many small rows" (jobs, modules, sessions, the uses index, history), with each module's `build_state` in it (`src/reducer.mjs:21`). Against p3: "never stored: a module's state, what needs work next, who would be told of a change, the dashboard" and p12: "A stored copy could disagree with what it was calculated from." Note that decision item 5 says "Derived state lives in the store… and kept", so the record and the Doc disagree here.
8. **A history window is kept.** `src/history.mjs:1–14`: a projection answering why / moved / told, keeping "the merges of the current tranche… at most MERGES_CAP". The Doc has no such window (though p8 req 45 asks for answers on "what happened, why a module came back"). It follows decision item 5.
9. **Shared-state records are written twice and whole.** `src/worker.js:19`: "A shared-state record (record.put) is written whole, as one event, each time it changes"; `:378` then also writes the `records` table. The waiting-work record was 269,024 characters on 10 December (`:20`), so each change adds a full copy to the log. Against p9: "no single record grows without bound" and "never stored as a second fact".
10. **Requirement text enters the store.** `src/reducer.mjs:594` takes `requirement.changed: {module, req?, met?}`; `src/history.mjs` (the `causeOf` function, about line 41) keeps `req` text. Against p10: "The data store holds nothing of them; the merge record names the modules whose requirements a merge changed."
11. **No backup and no saved-state cut.** `wrangler.toml:25–29`: the R2 bucket is bound and "the ported worker does not use it yet". Against p7 req 37: "the facts of acts… are restored from the data store's own backup."
12. **Size.** Nothing in the worker bounds the database's size; `db_bytes` is only reported (`src/worker.js:639`). Against p9: "stays quick and within its database's limits as a product grows to hundreds of modules".

Where the built store agrees: a module's replaced set is retired when the newer one is complete, and branch and merge-side sets are kept "until its notify is done" (`src/usestable.mjs:19–20`), matching p13's rule in intent. `src/iface.mjs:7` already calls an interface record "a cache the tool can always work out again, never a build fact". The lease tables (`src/worker.js:146–154`) are plain tables, pruned by age and outside the log: the pattern the owner wants.

---

## 6. Where the rule would live, and drafts

**The one home: `/home/user/process4/design/06c-the-tool.md`, section 5, the bullet "The operational store" (line 12, 746 bytes).** The governing map gives it key `06§5`. Reasons:
- It is the only place in the design that defines the store. `design/04-roles-and-sessions.md` line 28 defers to it ("the tool's operational store (part 6, section 5)").
- 06c is in no role's start-read set (`process/reading-sets.json`), so a fold there costs no start-read budget. The discipline gate still refuses a home that grows, so the draft is no longer than the line it replaces.
- Design 04 §4 line 13 already states the principle for the shared state: "The shared state is a small fixed set of records, each rewritten in place." The new rule extends that to the whole store without touching 04.

Current text, line 12 (746 bytes with its newline):
> `  - **The operational store.** A product may keep its shared state (part 4, section 4) in a small store in its hosting account — a worker with one durable object per product — instead of as comments on a GitHub issue, named in its process config. The records are the same; the tool reads and writes them there; a product uses the store only when its config names it and it runs a store-aware version, so nothing changes for a product until then. It lifts GitHub's comment-size ceiling, the silent lost-write race and the content-write budget, serves the cross-repository reads the roles need, and holds the reports, the live job mirror, the binding gates, the purposes (part 2, section 3), the panel's data and, once migrated, the uses sets.`

Draft replacement (690 bytes with its newline, 56 under):
> `  - **The operational store.** A product whose process config names it, on a store-aware version, keeps its shared state (part 4, section 4) in a small database in its hosting account, one for each product, not in comments on a GitHub issue; nothing changes for a product until then. It holds facts of acts, the purposes, the panel's data, a notice's reasons and what the tool works out from the code (uses and interface records). Its tables are the record: a change replaces rows in place; nothing is kept twice, as a log of changes, or once no tool function reads it; what the code gives is rebuilt from the code. History that matters lives in GitHub. It stays far inside its size limit.`

What the draft cuts to pay for the rule:
- "a worker with one durable object per product" (implementation, not a rule).
- "The records are the same; the tool reads and writes them there" (design 04 line 28 already says "read and written only by the tool").
- The sentence of benefits, "It lifts GitHub's comment-size ceiling, the silent lost-write race and the content-write budget, serves the cross-repository reads the roles need" (a reason, not something a session acts on).
- "the reports, the live job mirror, the binding gates" from the list of holdings. The 56 spare bytes would take "the live job mirror, the binding gates" back if PROCESS wants them.

Two cautions on the draft:
- "nothing is kept… as a log of changes" goes further than the Doc, which keeps a log of facts cut at a saved state. That is the owner's position as you gave it to me, not the Doc's. He should choose the wording.
- Changing `design/` needs his marked decision at PROCESS (CLAUDE.md).

Places that would then disagree and need folding in the same change:
- `process/decisions/build-plan-redesign.md` item 5 ("Derived state lives in the store… and kept"; the versioning window) and item 6 ("the log rebuilds").
- `process/decisions/admin-tool.md` lines 10–12 ("live event log and folded views").
- `build/05-the-records-and-following.md` §1 is about the GitHub issue; only its line 17 mentions the store ("The store refuses a copy older than its record"). No change needed there.
- `design/06-rules-permissions-and-changing-the-process.md` and `design/05-reading-and-documents.md` say nothing on the store; neither is the home.

**PROCESS's starting text: yes, a line belongs there.** A PROCESS session's start read is only the indexes, so it never reads 06c unless a question sends it there; that is how a session could choose an architecture unprompted. `starting_texts/process.md` is 6,850 bytes with 10 rules. Fold into rule 10 (the "Never" rule, line 33, now 189 bytes):

Current:
> `10. Never: change the process without the owner's choice; build or decide anything of a product; change the owner's approvals on your own or merge a change to them; start a second PROCESS.`

Draft (362 bytes; the file becomes 7,023 bytes, under 8,192; still 10 rules):
> `10. Never: change the process without the owner's choice; choose how a store keeps data (it is a database, its tables the record, design part 6, section 5: never a log, a second copy or a kept history) without his marked decision; build or decide anything of a product; change the owner's approvals on your own or merge a change to them; start a second PROCESS.`

This adds 173 bytes to PROCESS's start read. The files in that set total about 27.6 KB against a budget of 42,500, so it fits; I did not run `p4 sizes`. The starting text also needs his marked decision to change.

---

## 7. Contradictions with the owner's recent position, and ambiguities

1. **The log (the main one).** He wants the store used as a database, not as git. The Doc keeps "the data store's log" with replay from a saved state (p7 req 34; p9; p10; p13), and his 7 December "Decision: B" includes "the log rebuilds". A reading that reconciles them: the log holds only facts of acts (small), is cut at each saved state, and never holds uses, interface or notice-reason data. The built store does none of that cutting. Whether he wants even that small log is his to say.
2. **"Every fact" against "only while read".** p4: "It holds every fact of an act"; p7: "Every fact enters the data store as it happens"; p18: "Every act is a fact in the data store". Against p9: "A store record is kept only while a tool function reads it." Entering is not keeping, but the Doc never says so.
3. **Measuring itself against deleting.** p17 has facts that "accumulate as real-world evidence" covering "every notice sent, every job's response". p13 deletes "a notice until the told module passes after it" and "a round's records when the round ends". Both cannot hold unless measures are taken before deletion or kept as small counts. This contradicts his "notices deleted when handled" if the measures need the old notices.
4. **Notices.** His position (the table holds interface changes not yet handled, deleted when handled) matches p13. But "handled" in the Doc is only "the told module passes after it"; p6 req 19 and p17 also allow "the job's record that the notice needs no change". The retention sentence omits that second ending.
5. **Uses table.** His position (each module's current references) matches "the module's current set at its merge" (p12). The Doc also keeps "a branch's set at each push" (p12) and the replaced set "until that merge's notices are sent" (p13). So it holds more than the current set, for a time. He should confirm branch and replaced sets are allowed.
6. **Wildcard uses rows.** The Doc is silent. The built store writes them: `src/usesrows.mjs:95–96` and `:116` (a place with no `mayRefer` "reads as `*`"). Nothing in the Doc supports keeping or deleting them.
7. **Requirements.** No contradiction: "The data store holds nothing of them" (p10). The built store departs (section 5, item 10). One ambiguity: "each requirement and whether it is met" is in GitHub, yet "settled" (p5 req 2) needs "every in-scope requirement of the module is met" and p14 says "Nothing is read back from GitHub". The Doc does not say how the tool learns "met" without reading GitHub or storing it.
8. **"Calculated when read, never stored" against stored state.** The Doc says module state is never stored (p3, p12). Decision item 5 says derived state lives in the store and is kept, and 06c says the store holds "the panel's data". The Doc and the record disagree.
9. **"Saved state" and "backup" are undefined.** Not where, how often, or how large. A backup is a second copy, which sits oddly with "nothing is kept twice".
10. **"A round's records when the round ends"** (p13) reads oddly beside the other three, which say "until". The diagram (p10) says "a round's records until the round ends". Which records count as "a round's" is not listed; merges and test runs are needed after a round ends (a standing pass, p5 req 2).
11. **Size.** The Doc gives no figure and no margin: only "within its database's limits" (p9). His "far inside its size limit" is new, and with civicsmith at 9.27 GB of 10 GB a number or fraction would make the rule checkable.
12. **Rebuilding.** p7 req 37 rebuilds worked-out data "from GitHub" only "If the data store is lost". His "what can be rebuilt from the code is rebuilt from the code" is broader: it would also cover a change of table form, which today replays the log (`src/usestable.mjs:15–17`). The Doc does not address that case.
13. **The decision marks.** His acceptance of the table is recorded as "Decided:", not "Decision:" (section 4).
