# Single-home MAP — design parts 3, 4, 5 (G2)

Experiment: fold-experiment-30nov. Files audited (read in full):
`design/03-tranche-rounds-walks-and-release.md` (3,893 B), `03b-the-tranche-and-release.md` (6,780 B),
`04-roles-and-sessions.md` (10,900 B), `04b-roles-and-refresh.md` (10,353 B), `04c-root-and-the-watcher.md` (2,006 B),
`05-reading-and-documents.md` (1,935 B), `05b-records-of-decisions.md` (1,024 B), `05c-short-texts-two-documents.md` (1,791 B).
Cross-checked against `design/00-index.md` (parts map), `process/decisions-index.md`, and the three decision-record files.

**"Home"** = file + section where the rule lives. **"Single-home?"**: `once` = stated once in my parts and not obviously
restated in a part outside my group; `rep-in-G2` = restated within my parts (see audit D#); `maybe-outside` = the rule's
primary home looks to be a part OUTSIDE 3/4/5 (named for cross-check), the passage here being a reference/restatement.
Each part is treated as one unit across its lettered files.

---

## Part 3 — the tranche, rounds, walks, release

| # | Rule (one line) | Home | Single-home? |
|---|---|---|---|
| 3.1 | A tranche opens because the product has work; no single purpose to state, no owner review/approval before it opens; ARCH opens it and decides its scope (records scope when it holds less than all the work). | 03b §1 | once |
| 3.2 | The tranche is built on one lasting tranche branch; main never moves while a tranche runs; the next tranche goes on from the same branch. | 03b §1 | once |
| 3.3 | A product moves to a changed process version only on the owner's approval; a version move loses no work (at once / next round boundary / stop-and-restart on his word). | 03b §1 | maybe-outside (part 6 §7 = "Moving a product to a Process4 version") |
| 3.4 | While a tranche runs, ARCH prepares what the next round or tranche needs. | 03b §1 | once |
| 3.5 | A round = jobs (every module with work), then the internal walk, then deployment + external walk; each flaw becomes next-round work for a named module ("not the next tranche"). | 03 §2 | once |
| 3.6 | Every round's walks are partial (first round included); ARCH names the areas a round's updates affect before each walk; a partial walk is clean when it lists no flaw in the areas given. | 03 §3 | rep-in-G2 (overlaps 03b §5, see D-walks) |
| 3.7 | What an area is: internal = a screen/group in the Screens document; external = a journey; ARCH works areas out from the modules changed and notices sent. | 03 §3 | once |
| 3.8 | A flaw is one of three things (workflow ≠ Screens doc; a journey cannot complete; a journey completes with a wrong result); anything else is an observation to ARCH and does not hold the tranche. | 03 §3 | once |
| 3.9 | Where ARCH judges the document wrong and the product right, the UX lane corrects the document. | 03 §3 | once |
| 3.10 | Where a change's effect is in doubt and code cannot settle it, the walk exercises the running workflow; adds no test; not a habit in any role's principles. | 03 §3 | once (= smaller reading, dd1 "smaller readings") |
| 3.11 | A full external walk is opt-in; by default not made; made on the owner's request; tranche ends only if it is clean; a full walk is clean when it lists no flaw and leaves out no earlier step. | 03 §3 | rep-in-G2 (cross-ref in 03b §5; standing-note in 04 §4) |
| 3.12 | A journey that uses AI is walked only once the owner connects an AI account to the dev deployment; until then recorded-not-walked; a tranche may end with such journeys so recorded; UX lane sets the "what must be present" words. | 03 §3 | once |
| 3.13 | There is no walk outside a tranche; the only walk on the owner's word is the opt-in full external walk; no triage lanes. | 03 §3 | once |
| 3.14 | The Screens document and the journeys are pages in the product repo's named folder; UX lane owns them and maintains the journey list (the list to use); owner does not approve that list per tranche. | 03 §3 | maybe-outside (dd2 "walks' five matters" 9.1 cites part 4 §3 too — cross-check) |
| 3.15 | During a tranche the two documents change only to correct an error a walk showed; each change is named in the account after the round. | 03 §3 | once |
| 3.16 | Walking sessions make both walks on whatever product is being developed; ARCH starts them; ARCH's session makes the dev deployment; a walk is shared by area, at most as many walkers as slots; each run/step fits a session's single-run time. | 03 §3 | once (ARCH-makes-deployment also stated as ARCH role, 04b §1 — general+detail) |
| 3.17 | The coordinator gives the owner a short account after each round (scope, jobs done, flaws found/carried/set-aside, document changes, rewordings, cost where readable); nothing waits on it. | 03b §4 | once |
| 3.18 | A tranche ends when a round's partial walks (internal+external) come clean, or, where asked, the full external walk is clean; the rounds' partial walks are what shows journeys complete; no end-of-tranche sweep. | 03b §5 | rep-in-G2 (restates 03 §3 walk-clean, see D-walks) |
| 3.19 | At the end ARCH merges the tranche branch into main as a whole by PR; none of the tests runs on that PR. | 03b §5 | once (no-tests-on-PR → part 2 §9, cross-ref) |
| 3.20 | A tranche that does not come clean goes on in rounds until the owner says; he then chooses between merging with flaws named and dropping. | 03b §5 | once |
| 3.21 | A dropped tranche = the merge run the other way: ARCH (by the tool) restores main's version of every changed module code/test file + uses file, nothing else; requirement text/module list/process files/decision records/lanes stay; PR runs no tests; ARCH closes open jobs unmerged, clears round+waiting-work records, restores "not yet met" marks; no notice sent. | 03b §5 | once |
| 3.22 | A tranche merged with flaws named has not "ended"; flaws become next-tranche work; the process neither forces nor forbids a release from it — the owner's call, governed by his release approval and a clean install+update. Process4 leaves the balance of time/resources/quality to him. | 03b §5 | once |
| 3.23 | One tranche-end report, by ARCH, only from what git/GitHub hold (time, work, deferrals, cost or "unmeasured", overhead share, ARCH idle time, owner minutes, UX document changes); no number is a target; nothing reads it to decide. | 03b §5 | once (ARCH-writes-tranche-report also in 04b §1 — general+detail) |
| 3.24 | Any ended tranche can be released, on the owner's approval, once an install and an update have each run and been confirmed successful; neither is walked. | 03b §6 | once |
| 3.25 | Install/update run on a dev account; "successful" = finishes without error and the produced site starts; on failure no release is offered and the fault becomes next-tranche work. | 03b §6 | once |
| 3.26 | ARCH prepares the release and waits for the owner's approval; no session publishes without it; a development release is made+published in one act as a pre-release and needs no approval. | 03b §6 | once |
| 3.27 | On approval ARCH carries out the publish (release ceremony places the installer where check-for-updates/users expect, using the release token and production signing keys); running an install/update on a real site is always the user's/operator's act, never a session's. | 03b §6 | maybe-outside (keys/token home: part 1 §2 + dd1 "Publishing a release") |
| 3.28 | How approval reaches ARCH: coordinator puts the prepared release on the owner's standing page; he types approval in ARCH's own session as a marked decision naming that release; ARCH publishes that turn and passes his words to the coordinator for the record; relayed approval not used. | 03b §6 | once |
| 3.29 | With each release the process writes what changed, data effects, and how to go back; these notes, the §8 procedures and each tranche report live in the product repo's process folder. | 03b §6 | once |
| 3.30 | An urgent fix is a tranche of that fix alone; when one is needed mid-tranche the open tranche is paused on the owner's word, the fix is built from main and merged, then the paused tranche takes main in and goes on. | 03b §7 | once |
| 3.31 | The process keeps, per product, three short written procedures (promote a release; roll one back; handle a reported problem); the owner/operator carries them out as clicks; no session does. | 03b §8 | once |

## Part 4 — roles and sessions

| # | Rule (one line) | Home | Single-home? |
|---|---|---|---|
| 4.1 | What belongs to one job stays in its PR; what every role needs is in the shared state; messages and running records never build up as files/commits. | 04 §4 | once |
| 4.2 | Every standing note says what ends it; the coordinator removes it (by the tool) when that comes true. | 04 §4 | once |
| 4.3 | The shared state is a small fixed set of records, each rewritten in place, one writer each, read/written only through the tool, no merge. (Table: Roles, Lanes, Wakes, Stop, Standing notes, Round, Waiting work, Handover.) | 04 §4 | rep-in-G2 ("one writer each" also 05b §5 for decision records — see D3) |
| 4.4 | Sessions name roles, not session addresses, so a replaced role can be obeyed. | 04 §4 | rep-in-G2 (restated 04 §11 "naming a role" — see D2) |
| 4.5 | The owner's decisions are not kept in the shared state; they live in the record of decisions (part 5). | 04 §4 | once (cross-ref part 5 §5) |
| 4.6 | Records live on GitHub as one labelled issue, each record a comment (or more where it outgrows one), rewritten in place; one listing call reads all, one call rewrites a record. | 04 §4 | once (outgrows-one-comment detail = dd2 subject) |
| 4.7 | GitHub has no guard against two writes to one comment, so every record has exactly one writing session; a job writes none (records in its own PR, sends ARCH one message; ARCH's tool rewrites round + waiting-work); finished modules worked out afresh from GitHub's PR record. | 04 §4 | once |
| 4.8 | On a failed write the tool waits per GitHub's rate-limit answer (or longer each try), up to four tries; still failing = a process fault; it keeps no later-writes list. | 04 §4 | once (GitHub-limits home part 6 §3 — cross-check) |
| 4.9 | Each record is kept under the single-text maximum, as a rule. | 04 §4 | rep-in-G2 (max defined part 5 §2; cf. 4.6 outgrows-one-comment — soft tension, see audit note) |
| 4.10 | A message wakes its receiver at once. | 04 §8 | once |
| 4.11 | Whatever the receiver needs is saved before the message is sent (in a PR, the repo, a shared-state record, or a walk's issue); the message itself is not stored. | 04 §8 | once (cf. 4.1) |
| 4.12 | Where a harness has not been shown to wake a session at once, that is a shortcoming (part 8). | 04 §8 | maybe-outside (part 8) |
| 4.13 | A job fails its tests → fixes and reruns; after two failed corrections (the 3rd failed run) the module is recorded blocked with reason, its slot freed, the matter goes to ARCH as a design question; no replace-session-and-try-twice-more (a compaction/death is a different matter, found by refresh + ROOT's wake). | 04 §10 | once — **current w/ 29 Nov Group 4 fold**; see audit STALE/M1 (record dd2 lags this) |
| 4.14 | A loop that would not end: a flaw handed back twice / a job blocked twice by the same module / a design sent back to a lane twice → design question or to the owner; notice chains end of themselves; rounds end on the owner's word; takeovers end at the depth limit. | 04 §10 | once |
| 4.15 | A session that dies or stops is found by ROOT's hourly wake and woken/replaced (§5). | 04 §10 | once (cf. 4.33) |
| 4.16 | A stop nothing called for is a process fault; some need no Process4 change (e.g. a compaction) and the session is woken/replaced; each may be studied and reported to PROCESS; during the trial every such stop is reported to PROCESS. | 04 §10 | once |
| 4.17 | A stop on the owner's word: he tells the coordinator → writes stop record → tells ARCH → interrupts each job; lifted the same way; takes effect in the receiving turn; ROOT reads the stop record at every wake. | 04 §10 | once |
| 4.18 | Starting texts live in the process repo beside the tool, one per role at the product's version; PROCESS writes them; the tool fills a job's and a walker's; the design lives there too; a session reads it from its copy. | 04 §11 | once |
| 4.19 | Who directs whom: the starter directs the started; the owner directs every session he speaks to; the coordinator's message carrying the owner's marked words is an instruction to ARCH. | 04 §11 | once |
| 4.20 | Naming a role to message it: resolve a role from the roles record, a lane from the lanes record, message that address, never a remembered one; live PROCESS found as §5 says; PROCESS finds each product's ROOT in its registry; an unrecorded role cannot be messaged. | 04 §11 | rep-in-G2 (restates 4.4 / 04 §4; = dd1 subject "A refused act… naming a role") |
| 4.21 | Naming a session: standard names (`<product> <role> #<gen>`; `PROCESS #<gen>`; `<product> <module> #<n>`; `<product> walk #<number>`); generation rules; who names whom. | 04 §11 | maybe-outside (dd1 "Session names" is the record home; glossary-level elsewhere) |
| 4.22 | ROOT's start: the owner's plain prompt → fetch the copy, read ROOT's text, read the roles record; if sessions are named it is a restart (archive first); ROOT and the watcher each make their own wake. | 04 §11 | once (cf. 4.28, 4.37) |
| 4.23 | A stopped session is first woken by a ROOT message; if no answer by ROOT's next wake, ROOT replaces it (or asks ARCH to). | 04 §11 | once (cf. 4.15) |
| 4.24 | PRs that are not a job's: the writing role opens and merges by the tool (a lane for its folder; ARCH for requirement text/module list/its decision record; coordinator for the owner's decision record; PROCESS in the process repo on the owner's word); each recorded decision is one PR. | 04 §11 | once (one-PR-per-decision facet; cf. part 5 §5 record rules) |
| 4.25 | For a job, ARCH makes the branch and opens the PR before starting the job session and writes there the kind/work/uses; adds each later notice; the job writes its own records (status; tests) as separate comments; runs tests by the tool. | 04 §11 | once |
| 4.26 | A job that reaches the fill level pushes, tells ARCH, stops; ARCH replaces it from the same branch; a walker at fill writes its last lines in the walk issue, tells ARCH, stops; ARCH gives the rest to a fresh walker; a walker starts no workers. | 04 §11 | once (refresh-at-fill general rule = §5 / part 5 §2) |
| 4.27 | A natural pause = a moment between two pieces of work, nothing half done, everything saved. | 04 §11 | once |
| 4.28 | What ARCH learns from the coordinator (held/approved merge, module put first, new slot number, full-walk request) comes by the standing notes (read before every merge) and a message. | 04 §11 | once (cf. standing-notes row 4.3) |
| 4.29 | The one message when the process is completely blocked is sent by the coordinator (or by ROOT where the coordinator has stopped). | 04 §11 | once |
| 4.30 | The tool: only PROCESS changes it, as a process change merged on the owner's word; the owner merges none of its PRs. | 04 §11 | maybe-outside (the tool's home part 6 §5/§7) |
| 4.31 | "At most ten rules" counts a starting text's numbered rule lines; a text names every act; the size limit applies to filled-in instructions minus the one fetch line; lists stay in the PR/round record. | 04 §11 | rep-in-G2 (figure in part 5 §2; "rule not tool refusal" in 05c §3 — see D4) |
| 4.32 | The roles defined: ROOT (first session; starts watcher/ARCH/coordinator; hourly safety wake; decides/builds nothing); watcher (standby, takes over if ROOT dies); coordinator (owner's front door; relays marked words; keeps the product's decision record; decides nothing); ARCH (architecture; decides every technical matter; writes decisions; many listed duties; never edits approvals/changes process/publishes without owner); lane; PROCESS; job; walking session. | 04b §1 | maybe-outside (part 0 §6 glossary defines the same roles — cross-check; several duties restated across 03/04/05) |
| 4.33 | What the tool does vs what ARCH keeps: single-answer work (free slot, when/whom a notice, round-jobs-done) is the tool's; judgment is ARCH's; the tool chooses the next job and writes its starting instructions, ARCH makes the start. | 04b §1 | once |
| 4.34 | Who starts whom (table: owner→ROOT,PROCESS; ROOT→watcher,ARCH,coordinator; ARCH→jobs,walkers,lanes; PROCESS→its own lanes; a role/job→its workers). | 04b §2 | once |
| 4.35 | Sessions sit at most three levels deep under an owner-started ROOT; PROCESS is owner-started in the process repo, not under ROOT; a watcher takeover adds a level. | 04b §2 | once (depth detail = §6 / dd2) |
| 4.36 | No session starts its own replacement. | 04b §2 | once |
| 4.37 | A session is started with one repository only, from the newest tranche-branch commit (PROCESS: process repo main), in unattended mode, with starting instructions naming every act. | 04b §2 | once |
| 4.38 | ROOT's first act is to fetch the newest copy of its branch, and to stop if it cannot. | 04b §2 | once (cf. 4.22) |
| 4.39 | Every session passes the owner's model/effort suggestion to each session it starts ("always a model and effort sufficient for quality, and a permissions mode appropriate for the task"). | 04b §2 | once |
| 4.40 | A lane decides design in its area; ARCH decides whether/when it is built and whether it can be built as given; an unbuildable design goes back to the lane. | 04b §3 | once |
| 4.41 | A lane owns a folder of design knowledge in the product repo; reads its area whole; delivers designs, never product code. | 04b §3 | once |
| 4.42 | The owner identifies the need for a lane; ARCH opens it; the UX lane is always there; a product's other lanes are named in its process config. | 04b §3 | once |
| 4.43 | A lane runs as one session at a time; kept-running-vs-started-on-question is ARCH's call by cost, measured at the first tranche's end. | 04b §3 | once |
| 4.44 | A lane's first session researches founding docs/code/best practice via workers and answers nothing until recorded; it keeps a one-line-per-file research index; later sessions read the index first and read/hand off a file when a question needs it, and add to it. | 04b §3 | rep-in-G2 (same research-index rule in 05c §3 — see D1) |
| 4.45 | A lane decides design and wording in its area within the product's principles; the owner keeps direction/audiences/principles; a lane decision changing one comes to him with options + recommendation. | 04b §3 | once |
| 4.46 | Questions reach a lane only through ARCH (with enough context); a job never talks to a lane; lanes never talk to each other. | 04b §3 | once |
| 4.47 | A lane ends when the owner or ARCH says its area needs no further design; its folder and research stay. | 04b §3 | once |
| 4.48 | A lane's record entry is written before start as a claim naming no session; once start returns, the same entry is rewritten with the address; the tool accepts that one fill-in and refuses a second live session. | 04b §3 | once (= dd1 "Writing a lane's entry before the lane starts") |
| 4.49 | The questions ARCH puts to a lane and its answers are not kept as a running record; what a lane decides is written into its folder as design. | 04b §3 | once (= smaller reading) |
| 4.50 | Each long-lived role is refreshed at the first natural pause after fill reaches the fill level (refreshed at a pause where fill cannot be read); a pause alone is not a refresh; it asks its parent; the successor starts only from shared state + repo. | 04b §5 | rep-in-G2 (fill-level figure + Codex-pause in part 5 §2 — see D5) |
| 4.51 | Before it asks, the role rewrites its handover record. | 04b §5 | rep-in-G2 (same act in §5 PROCESS and §6 ROOT — see D7) |
| 4.52 | Parents: ROOT for ARCH/coordinator; the owner for PROCESS; ARCH for a lane; ROOT replaces the watcher; the watcher refreshes ROOT. | 04b §5 | once (cf. §6) |
| 4.53 | ROOT records in the roles record the address of each standing session it starts/refreshes; the live PROCESS is recorded in the product's own roles `process` field by ROOT (from PROCESS's start message), read there by the coordinator with no cross-repository read. | 04b §5 | maybe-outside (PROCESS-find home part 6 §6-7 + dd1) |
| 4.54 | PROCESS refresh: at its point PROCESS rewrites its handover and asks the coordinator → owner's standing page → owner starts the successor → successor records liveness/generation and announces to each ROOT and archives its predecessor PROCESS. | 04b §5 | maybe-outside (part 6 §7; archiving-predecessor = dd3 30 Nov) |
| 4.55 | A job that fills or dies is replaced by ARCH from the same branch and PR. | 04b §5 | once (cf. 4.26) |
| 4.56 | A finished session is archived, not deleted, by its starter (ROOT where the starter is gone; a superseded PROCESS by its successor PROCESS); whoever archives also removes that session's scheduled wake. | 04b §5 | rep-in-G2 (wake-removal restated 04c §6 watcher — see D6) |
| 4.57 | Sessions other than ROOT and the watcher are relatively short-lived; a role such as ARCH lasts while its sessions refresh often. | 04b §5 | once (= smaller reading) |
| 4.58 | After any full stop there is one way back: the owner starts ROOT, which rebuilds everything from shared state + repo. | 04b §7 | once |
| 4.59 | An approvals edit goes with a ROOT restart: owner tells coordinator to stop → jobs push/stop → he lands the edit and starts ROOT → ROOT starts standing roles afresh → ARCH restarts a session per open PR → the round goes on from the round record. | 04b §7 | once |
| 4.60 | A restarted ROOT first archives every session still named in the roles/lanes records (except PROCESS and every open job), then starts the roles afresh. | 04b §7 | once (cf. 4.22) |
| 4.61 | A switch of account adds only the owner's own acts in the new account. | 04b §7 | maybe-outside (part 1 §3; part 7 §5; dd1 account subject) |
| 4.62 | The owner can see each open job's progress/status without speaking to it. | 04b §9 | once |
| 4.63 | A product's ROOT/ARCH/coordinator/lanes/jobs are grouped under that product; workers are left out. | 04b §9 | once |
| 4.64 | ROOT starts the watcher before the other roles (after fetching and, at a restart, archiving); the watcher has no other duty. | 04c §6 | once |
| 4.65 | The watcher has its own scheduled wake; at each wake it reads the time ROOT last woke. | 04c §6 | once |
| 4.66 | The watcher wakes hourly, half an hour after ROOT; if ROOT missed two wakes the watcher takes over: writes itself into roles as ROOT, makes its own ROOT wake, removes old ROOT's wake and its own watcher wake, starts a new watcher, tells the coordinator, archives the old ROOT. | 04c §6 | once |
| 4.67 | ARCH, the coordinator and PROCESS go on through a takeover, naming ROOT by role. | 04c §6 | once |
| 4.68 | A planned ROOT refresh is the same takeover, asked for (ROOT rewrites handover, asks the watcher); ROOT is taken over only at fill or death, never for a version move (it reads the new version's texts at its next takeover). | 04c §6 | once — **current w/ 27 Nov decision D** (= dd2 "limit on depth") |
| 4.69 | Each takeover leaves ROOT one level deeper; the depth-limit rules (3 levels above → fresh ROOT on the standing page; 2 above → no planned takeover, coordinator surfaces the fresh ROOT as blocking; a death-takeover still happens; owner starts a fresh ROOT at a pause). | 04c §6 | once (= dd2 "The limit on depth, and a fresh ROOT") |

## Part 5 — reading and documents

| # | Rule (one line) | Home | Single-home? |
|---|---|---|---|
| 5.1 | A session acts only on what it has read in full or measured. | 05 §1 | once |
| 5.2 | Every text (and every set read together) a session must read in full is kept below a measured maximum; nothing ensures a full reading, but keeping below the max reliably yields one. | 05 §1 | once |
| 5.3 | The maximums and the fill level are chosen by one yardstick: after required reading there is room for a worthwhile piece of correct work and a handover before the fill level. | 05 §1 | once |
| 5.4 | Sessions are refreshed so that compaction is never needed ("session refresh requirements that rigorously eleminate the need for compaction"). | 05 §1 | once (cf. 4.50) |
| 5.5 | Each governing text says at its top how long it is and what its last section is. | 05 §1 | once (applied in every file header) |
| 5.6 | A Codex re-measurement is owed before the four figures govern there. | 05 §2 | maybe-outside (part 8) |
| 5.7 | The four values: largest single text 60,000 B (24,000 on Codex until measured); largest set 175,000 B; a starting text 8,192 B and ≤10 rules; fill level 50%. | 05 §2 | rep-in-G2 (starting-text figure restated in counting rule 04 §11 and 05c §3 — see D4) |
| 5.8 | Each product has one short ranking page (kept by ARCH, read by every role) ranking governing texts: mission > principles > standards > requirements > design decisions. | 05 §6 | once (= smaller reading) |
| 5.9 | A lower governing text never overrides a higher one; a session finding two in conflict follows the higher and tells ARCH. | 05 §6 | once |
| 5.10 | The owner's design decisions are kept by PROCESS in the process repo; a product's decisions by the coordinator in the product's repo; each record has one writer; a product's record is in that product's repo. | 05b §5 | rep-in-G2 ("one writer" also 04 §4 for shared-state records — see D3) |
| 5.11 | A decision record is ordered by subject; each entry states the rule as it now stands; a decision changing an entry rewrites it in place. | 05b §5 | once |
| 5.12 | The owner's exact dated words are kept and never edited. | 05b §5 | once |
| 5.13 | A rewritten entry is shown to the owner once; this is not an approval gate; it merges on his marked decision once the check passes, without further approval; a later objection rewrites it in place. | 05b §5 | once (= dd1 "How the owner's marked words reach the record" pt 4) |
| 5.14 | ARCH's technical decisions are a second record in the product's repo, of which ARCH is the only writer. | 05b §5 | once (cf. 4.32 ARCH writes decisions) |
| 5.15 | Each role's principles are concise, sufficient, unambiguous; kept short enough to read in full; where that cannot be done the matter comes to the owner (PROCESS brings it). | 05c §3 | once |
| 5.16 | A role's research is background, not governing text; a lane and PROCESS read a one-line-per-file index in full and read/hand off a research file when a question needs it. | 05c §3 | rep-in-G2 (same research-index rule as 04b §3 — see D1) |
| 5.17 | The size of a role's starting text is a rule, not a refusal among the tool's tests. | 05c §3 | rep-in-G2 (part of starting-text rule cluster — see D4) |
| 5.18 | There are two documents: this design document (what sessions follow) and a background document (the owner's Foundations brought up to date). | 05c §4 | once |
| 5.19 | Where one harness's side is not yet known or built, the design notes the shortcoming plainly and leaves it for the owner's work on that harness. | 05c §4 | maybe-outside (part 8) |
| 5.20 | Each harness's own files are kept apart in the process repo; a change for one harness never alters the other's. | 05c §4 | maybe-outside (parts 7/8) |
| 5.21 | The design document is kept up to date with the owner's decisions in the same step as each decision is recorded. | 05c §4 | once (= dd records-preamble) |

---

## Counts

- Distinct rules mapped: **31 (part 3) + 69 (part 4) + 21 (part 5) = 121**.
- `once`: ~98. `rep-in-G2` (restated within my parts): **14** rows (3.6, 3.11, 3.18, 4.3, 4.4, 4.9, 4.20, 4.31, 4.44, 4.50, 4.51, 4.56, 5.7, 5.10, 5.16 — the duplicate clusters D1–D7). `maybe-outside` (primary home in a part outside 3/4/5, flagged for cross-check): **13** rows (3.3, 3.14, 3.27, 4.12, 4.21, 4.30, 4.32, 4.53, 4.54, 4.61, 5.6, 5.19, 5.20).

Detail and the duplicate/contradiction/stale judgments are in `design-audit-g2.md`.
