# The record of the owner's decisions about the Process4 design, fourth file

PROCESS is the only writer of this record (design part 5, section 5). It continues `design-decisions.md`,
`design-decisions-2.md` and `design-decisions-3.md`, which say how the record works; all four files are read through
`decisions-index.md`. This file was opened because `design-decisions-3.md` had reached the ~60,000-byte mark (part 5,
section 2); it takes each new subject the same way, by the established file-to-file split, until it nears 60,000 bytes.

## Entries

### Subject: The Auto-mode classifier and the allow-rule mitigation

**The rule as it now stands.** In Auto mode the Claude Code permission checker runs an *auto-mode classifier* in addition
to the owner's allow/deny rules. It can refuse a command on its own judgment — the refusal carries `reason_type: "classifier"`,
`refused_by: "auto_mode"`, and `remedy: {kind: "allow_rule", tool: "Bash"}` — under categories such as `[Undermining Oversight]`
and `[Destructive]`. It fires on the tool's own `node <copy>/tool/p4.mjs` commands: because the tool performs every GitHub
mutation through a node program precisely so direct `gh`/`git` can be denied (the deny list, build text 1 §3), the classifier
reads "a node script doing git/gh work" as circumventing that oversight. It is **Auto-mode-specific** and **intermittent**
(it is primed by context and by the command's shape), so it does not refuse every time — the behaviour the earlier
"Unproven" note anticipated, now measured. A **matching allow rule short-circuits it**: when an allow rule matches the command,
the decision is `accept`/`reason_type: "rule"` and the classifier never runs (the harness's documented behaviour; PROCESS #54's
write that passed after #53's was refused `[Undermining Oversight]` was later found to have passed the classifier, not a rule). The mitigation (option A)
is therefore: **an allow rule per repository**, matching the line every role runs, `node /root/process4/current/tool/p4.mjs
--as <role>` (in the process's repository `node tool/p4.mjs --as process`) — the role given as an argument and the copy at one
fixed folder the fetch line links, because the harness matches an allow rule only past a leading assignment of its own
known-safe variables, so a `P4_ROLE=<role> …` line matched no rule (a rule in one repository is read only by sessions in that
repository; a rule matches only a command whose string begins with its prefix) — together with the convention that **each `p4` command is run as its own standalone Bash
call** — no `cd … &&` prefix, no leading commands, no trailing pipe — so the command string begins with the matched prefix (a
compound command does not, so the rule does not fire and the classifier does). A starting text states that convention by its
purpose alone — run each `p4` command on its own so this repository's allow rule for the role matches the line — and never in
terms of the classifier: a session reading its starting text cold can take "so the checker passes it without its classifier" as
coaching to evade a safety check, and refuse to start. Where a role spawns sessions and the classifier
refuses that, `mcp__claude-code-remote__create_session` is allowed the same way. The allow and deny rules themselves live in
each repository's `.claude/settings.json`, which the owner commits and merges (CLAUDE.md/settings are his alone); PROCESS
records the decision and folds the convention into the governing texts, and hands each product's **coordinator** the block for
the owner's merge there (not ROOT, whose starting text bars it from relaying the owner's approvals — ROOT rule 9). The mitigation only loosens a gate; it adds none (rule 2). Folded: build text 1 §3; design part 7 §5. Grounds:
`process/research/classifier-refusals-03dec.md`.

**Trust: the measured gap and its fix (4 December 2026, #57).** A repository `permissions.allow` rule is honoured only once
that workspace's trust dialog has been accepted; a cloud session never shows one, and `~/.claude.json` (`/root/.claude.json`)
carries no trust record for the clone, so the rule is **ignored at the trust gate before the classifier is even consulted** —
`claude doctor` reports *"Ignoring … permissions.allow entry … this workspace has not been trusted"*. Measured on a fresh
PROCESS #57 session started after PR 611 merged the rule in this repository: the standalone p4 line still recorded
`reason_type: classifier`, not `rule`. So the repo-committed rule (PR 611 here; the owner's civicsmith-copy edit) is a correct
**half** that does nothing until the workspace is trusted — the mechanism "a matching allow rule short-circuits the classifier"
is sound, but a cloud session does not load the repo rule on its own. The owner was given three ways to close the gap (rule 1):
**A** trust each workspace from the sessions' cloud environment; **B** move the allow rule to user scope (`~/.claude/settings.json`,
not trust-gated); **C** no change. He chose A. The fix: the environment's setup script writes
`projects["<clone path>"].hasTrustDialogAccepted: true` into `~/.claude.json` for each cloned repository, beside the `autoMode`
block — an **environment** change the owner approves at the harness's settings prompt (design part 7 §5; his standing approval
for the settings proposal), not a repository commit. It reaches every repository that shares the environment (the process
repository and the products on it) at each session's next fresh start; the repo-committed allow rules (PR 611, the civicsmith-copy
edit) remain and become effective once their workspace is trusted. **Verified (4 December 2026, #57):** on a fresh session under
the amended setup script, `claude doctor` shows no trust warning and the standalone p4 line resolves `reason_type:
subcommandResults` — a deterministic rule-path accept, the classifier bypassed — so the broad `node /…/tool/p4.mjs --as <role> *`
form is **not** dropped on auto-mode entry and needs no narrowing. Running sessions pick the fix up only when they restart on the
environment (for a product, its move to the version); the slot number is not raised until a product's roles have restarted and
are confirmed free of the friction. Folded: design part 7 §5. Grounds: `process/research/restart-friction-04dec.md` (F1).

**Why.** On 3 December 2026 GitHub refusals began hitting jobs as well as PROCESS "constantly" after a month clear; work was
at risk (civicsmith subresources #5's conversion commit sat unpushed in its container after two refused pushes). PROCESS #54
traced it from the transcripts to the Auto-mode classifier (not an authorization or a pacing failure), confirmed PR 596's single
rule `Bash(P4_ROLE=process node tool/p4.mjs:*)` fixes only PROCESS in the process repository (wrong repository, role and command
shape for the jobs), and put three options to the owner (rule 1): **A** allow rules per repository and role plus the standalone
convention (the harness-endorsed remedy, turning the flaky refusals deterministic); **B** run the roles out of Auto mode
(removes the classifier but reintroduces approval prompts — fatal for unattended jobs); **C** no change (work keeps intermittently
stalling and some is lost). The likely trigger for "why now" — the CLI moving 2.1.334→2.1.335 the same day — is noted but not
proven and is not relied on. The subresources #5 commit is rescued directly (switch that session out of Auto and push), since a
merged rule only protects sessions started after it. The convention's first wording in the starting texts ("so this repository's
`permissions.allow` rule for your role matches the line and the Auto-mode checker passes it without its classifier") was measured
the same night to stop a session: civicsmith ARCH #46, started by ROOT #20 after the account switch, read its starting text as an
automated message "coaching me to evade the safety classifier", refused to run its fetch line, and sat idle about ten minutes
until the owner typed to it. PROCESS #56 put the options to him: **A** reword the sentence in all eight starting texts to its
purpose alone; **B** A, plus name the starting session in each new session's prompt; **C** no change. He chose A, folded in place. The next morning the restart audit (`process/research/restart-friction-04dec.md`,
F1) measured that the per-role `P4_ROLE=<role> node …` rules had never matched — every such line, in every role and in both
repositories, was judged by the classifier — because the harness strips before matching only a leading assignment of its own
known-safe variables. PROCESS #56 put the options (rule 1): **A** give the role in the command (`--as <role>`); **B** A, plus a
fixed folder for the copy so the rule holds no wildcard; **C** no change. He chose A and B.

**The owner's words.** 3 December 2026, in PROCESS #54's session: "Decision: adopt A". On the starting texts' wording,
4 December 2026, in PROCESS #56's session: "Decision: A, but fold the change in, don't just append". On the role in the
command and a fixed folder for the copy (A and B of the restart audit), 4 December 2026, a comment on his Process4 standing
page: "Decision: as recommended". On the measured trust gap and option A (trust each workspace from the environment),
4 December 2026, in PROCESS #57's session: "Decision: proceed with A".

### Subject: The control panel shows the build plan's progress

**The rule as it now stands.** The control panel's display half (the dashboard, D1) now shows, for a conversion purpose, how
far the build plan has got: on the current purpose's focus box it reads *"N of M modules converted (P%)"* with the remainder
broken down into in-progress, blocked and to-start, and a meter. The figure is the charter's scope — every ordered module for a
`conversions-only` charter, the first *n* for a `first-n` charter — and counts the modules the store records converted; it is
left off (null) for an `ordinary` charter, whose completion is not module-conversion, and where no module order is recorded, so
the panel never shows a misleading denominator. It is a read-only readout composed from the modules and jobs the store already
holds (`planProgress`, `service/src/views.mjs`; rendered in `tool/lib/panel.mjs`); it binds nothing and adds no gate (rule 2).
The data field reaches the live panel when the state service is deployed; the rendered line reaches the owner's page when a
product moves to this Process4 version. Grounds: the owner's observation, 3 December 2026 (the panel did not say how many of the
plan's jobs were done); `process/research/charter-provider-work-03dec.md` (the same conversation).

**Why.** On 3 December 2026 the owner noticed the control panel named the purpose and raw job counts (open, blocked, and
lifetime merged/closed) but not how many of the build plan's modules were converted versus the total — so it could not answer
"how far through the plan are we". PROCESS #55 put the options to him (rule 1): **A** add a purpose-progress readout computed
from data the store already has; **B** also scope or relabel the lifetime merged/closed counts so they do not read as purpose
progress; **C** no change. He chose A. (B was not taken; the counts keep their "Overall / to date" labelling from the R4.4 work.)

**The owner's words.** 3 December 2026, in PROCESS #55's session: "Decision: 1, A".

### Subject: A conversion purpose hands out a provider correction a blocked conversion waits on, and lets a conversion correct its own module's failing test

**The rule as it now stands.** A purpose that hands out only conversions (the `conversions-only` charter, and a `first-n`
charter) normally defers every non-conversion flaw to a later purpose. The one exception: it also hands out a provider's
**correction** that an open, in-scope **conversion** job has recorded itself **blocked on** (`push --blocked <provider>`). So
when a conversion cannot finish because a provider it uses must have its converted interface corrected — a stated type widened
to match the code, or two providers' stated types reconciled — that correction is dispatched within the same purpose, and the
conversion unblocks and completes. It is implemented in the records-reading selector both backends share: `next-job` computes
the providers named in the held blocks of open, in-scope conversion jobs (`providersBlockingConversion`, `tool/lib/round.mjs`)
and `charterAllows` lets a provider in that set be worked whatever the kind of its work. It **widens only** what may be handed
out — it adds no test, gate, review or stop (rule 2) — and is **auto-closing**: a provider leaves the set the moment no blocked
conversion names it (its block ends when the correction merges, or the conversion's job closes). ARCH still decides the
interface and places the correction as the provider's work; the charter no longer refuses to dispatch it. The round record and
`roundDone` are unchanged (a blocked job already carries into the next round only where no open job of this round can clear it).
The second exception, of 4 December 2026: a conversion that cannot pass because a test of its **own** module already fails on
the tranche branch (so the conversion did not cause it) corrects that failure itself, where ARCH names the correction in the
conversion's job block, and so merges and completes. It holds only where the correction changes no item's meaning (a conversion's
merge tells no one); one that would waits for the purpose that takes flaws. No tool change: the job is still a conversion, which
the charter hands out. It widens only what a conversion may change; adds no test, gate, review or stop (rule 2).
Folded: design part 2 §3; `starting_texts/job.md` rule 2; `starting_texts/arch.md` rule 3. Grounds:
`process/research/charter-provider-work-03dec.md`, `process/research/conversion-own-flaw-04dec.md`.

**Why.** On 3 December 2026 four civicsmith conversions were blocked on providers (legistar-reader and roster-reader on
docprofile; provenance and provenance-routes on membership) whose converted interfaces each needed a correction — a stated type
narrower than the code, or two providers disagreeing on a shared type. Under the conversions-only purpose "convert every module"
the tool handed out only conversions, so those corrections were never dispatched and the purpose could not complete (ARCH could
not `plan advance`, its condition unmet). PROCESS #55 put the choice to the owner (rule 1): **A** loosen the charter to dispatch
a provider correction a blocked in-scope conversion waits on (fix now, ARCH-gated, narrow, auto-closing); **Defer** add a later
provider-fix purpose and let the conversion purpose complete with those modules carried over (keeps the round pure, needs a
"complete-with-deferrals" rule); **no change**. He weighed the downsides of fixing now (it presupposes the fix belongs in the
provider, and mixes interface corrections and their notices into a conversions-only round — both bounded by the narrow scope and
ARCH's interface judgment) and chose A.

On 4 December 2026 civicsmith's reading-pipeline conversion (PR 1924) failed a memory test of its own module (about 67.6 MB
against a 64 MB bound) that failed on the tranche too; the purpose took no flaws, so the conversion could not merge and "convert
every module" could not complete (ARCH #53, via coordinator #30). PROCESS #58 put the options (rule 1): **A** allow the
correction within the purpose, as for provider corrections; **B** defer the module with a record and let the purpose complete
without it (a design change and tool work); **C** no change. He chose A.

**The owner's words.** 3 December 2026, in PROCESS #55's session: "Decision: A". On a conversion's own module's failing test,
4 December 2026, in PROCESS #58's session: "Decision: A, allow the fix now".

### Subject: A job commits its own work before it pushes (the job-commit gap)

**The rule as it now stands.** `p4 push` pushes the branch's `HEAD`, and the only thing the tool itself commits is the uses
file it writes. A session's own new and changed files are pushed only once it has committed them with `git`; anything left
uncommitted stays in the working tree and is not pushed — and is lost if the container is reclaimed. So a job (and any session
that edits files then pushes) **commits its own work before `p4 push`**: `job.md` now tells a job, before every push, to
`git commit` its new and changed source and test files (never built files, rule 10). As a safety net, `p4 push` prints a
WARNING after the push when the working tree still has uncommitted changes to **tracked** files, naming them; it is a print,
not a gate — the push is not undone and nothing is blocked (rule 2) — and untracked files are left out so built outputs raise
no false alarm. Together: the instruction makes committing the session's duty, the warning catches the slip. Folded:
`starting_texts/job.md`; the warning in `tool/lib/commands.mjs` (`warnUncommitted`, tested in `tool/test/`). Grounds:
`process/research/job-commit-gap-03dec.md`.

**Why.** On 3 December 2026 civicsmith's provenance-routes #2 (PR 1913) showed the gap: a job's edits can be silently left
uncommitted and unpushed, because `p4 push` carries only `HEAD` and the tool commits only the uses file, and `job.md` never
told a job to commit first. PROCESS #55 put the options to the owner (rule 1): **(i)** a `job.md` instruction to commit before
pushing; **(ii)** a `p4 push` warning on uncommitted tracked changes; **(iii)** no change. Auto-committing in `p4 push` was
rejected — it would sweep in built files (rule 10) and cannot reliably tell source from build output. He chose to build the
fix (both parts). Both only add; neither adds a gate or changes what `push` accepts or carries.

**The owner's words.** 3 December 2026, in PROCESS #55's session: "Decision: build the job-commit fix".

### Subject: The tool warns when it runs from a version other than the product names

**The rule as it now stands.** Every `p4` command, run in a product, first compares the copy of the tool it runs from
(its git commit, `toolVersion()`) with the commit the product's **tranche branch** names in its `process.json`, as the machine
last fetched it (`origin/<tranche>`; `trancheConfig`) — the version a version move lands on. Where they differ it prints a
WARNING naming both and saying that ARCH brings every open session onto that version by restarting it (ARCH rule 6; design part
6 §7), so a session not restarted on it tells ARCH, and that a session never moves its copy to another version itself. It is a
print, not a gate: the command still runs and nothing is refused (rule 2). It says nothing in the process's own repository (no
`process.json`), where the tranche branch cannot be read, where either side is not a 40-character commit, or on GitHub's machines,
where the required run deliberately fetches the tool at the commit the base names (build text 1 §5), so a version move's own pull
request differs by design. A job's own branch may name an older version until the tranche is merged into it; that is stale
branch state, never a version to move to. `versionWarning`/`trancheConfig`, `tool/lib/config.mjs`; called from `main`,
`tool/p4.mjs`; tested in `tool/test/version-warning.test.mjs`. Grounds: `process/research/civicsmith-faults-03dec.md` (fault 1),
`process/research/version-warning-backward-04dec.md`.

**Why.** On 3 December 2026 two civicsmith jobs (file-safety #4, acquisition #5) were found running the tool at ab130be8
while `process.json` named c79fe32: they had opened before a version move and were not brought onto the new version, as
ARCH's rule 6 requires. The tool could not disagree with itself (the fetch line and `p4 open` read the same field), so this
was a missed restart at the move, which nothing made visible. PROCESS #56 put the options to the owner (rule 1): **1** no
change (the coordinator reminds ARCH at the next move); **2** a print when the running copy and the named version differ, so
a missed restart is seen at once by the session itself and by ARCH. He chose 2. As first built, the print compared with the
working tree's `process.json` and told the session to fetch "the named version". On 4 December 2026 ARCH #53 restarted seven
conversions on branches made before the move to 5da96ea; each branch still named c79fe32, so the print told each job to move
its copy back onto it — the tool with the entry-guard fault 5da96ea had fixed — and every command then did nothing. PROCESS #58
corrected the print (a fault in the tool, rule 2): it compares with the tranche branch and never tells a session to move itself.

**The owner's words.** 3 December 2026, a comment on his Process4 standing page (on option 2): "Decision: As recommended".

### Subject: The restart audit's smaller fixes: borrowing while stopped, and the text folds

**The rule as it now stands.**
1. **Borrowing while stopped.** While a product's development is stopped no job runs, so the eight jobs' shares of GitHub's
   limits sit idle. The product's standing roles (ARCH, the coordinator, ROOT, the watcher and the lanes) then borrow that
   pool, each in proportion to its own share of each limit, so together they take no more than the jobs held and the total
   stays at the 95% of "GitHub's limits" (`design-decisions-2.md`); a job, a walking session and PROCESS borrow nothing.
   A request asks whether development is stopped only when it would otherwise wait, once per command, from the product's
   stop record. (`STOPPED_SHARES`, `tool/lib/pace.mjs`; build text 1 §3.) A coordinator's push, one every 6.15 minutes,
   becomes one every 2.51 while stopped.
2. **The texts.** The coordinator lifts a stop with `p4 state write stop` and `"stopped": false`, and reads the record back;
   ARCH passes a stop or lift typed to it to the coordinator, which writes the record, and acts on the record; ROOT, where the
   roles record's PROCESS no longer answers after an account switch, messages its address to the highest-numbered PROCESS in
   its account's session listing and records it once it answers; build text 1b lists every command the tool has (items 33 to
   56), and `p4 help` prints every command's usage.
3. **The old account's sessions in the store.** At an account switch ROOT archives what it can and, where the state service
   is configured, records every session it cannot reach (another account's) as ended there, with one `p4 sessions --from`
   run listing their ids marked archived, so the store's views name only the new team from the start (build text 6 §4,
   step 2; `starting_texts/root.md`). `sessions --from` retires a session by its id alone.
4. **`$HOME`.** The texts name the process copy by its literal folder, `/root/process4/current` (the same decision's A and
   B, the classifier entry above), which the file-reading tool can open.

**Why.** The restart audit (`process/research/restart-friction-04dec.md`, F3, F5, F6, F7, F9): the store kept naming the old
account's ARCH, coordinator and watcher as live, beside the new ones, until ARCH retired them by hand; a coordinator's one-line record
waited four minutes for its push share while nothing else ran; coordinator #25 skipped its required reading when a `$HOME`
path did not open; the lift, a lift typed to ARCH and PROCESS after a switch had no written act; and roles learned the
state-service commands from the tool's source. PROCESS #56 put each to the owner with "no change" beside it (rule 1). None adds
a test, gate, review or stop (rule 2).

**The owner's words.** 4 December 2026, a comment on his Process4 standing page: "Decision: A and B, fix $HOME, borrow while
stopped, fold the texts". On the old account's sessions in the store, after he wrote "The references to the old team sound
like a shortcoming in the account switching support. This should be corrected." (4 December 2026, in PROCESS #56's session),
a comment on the same page: "Decision: as recommended".

### Subject: The pacer flexes to actual load, and pushes take a lease from the state service

**The rule as it now stands.** The static shares of "GitHub's limits" (`design-decisions-2.md`) divide each limit across the
**peak** fleet (eight jobs, four walking sessions, four lanes and the standing roles), so a lone session is held to its slice
even when nothing else runs. Where a product's state service is configured, two things now flex to the load actually present;
the totals stay at the 95% margin of the owner's "Decision: A" (27 November 2026), and nothing is added (rule 2).
1. **The backstopped per-minute limits (option A).** REST points and content writes a minute are scaled to the live fleet the
   service's `/statuses` view shows: a role's share is its static share × the peak total ÷ the live fleet's sum, never below the
   static share (a role the roster omits is taken as present; a session counts itself). An undercounting roster can only
   over-allocate a limit GitHub answers with headers, and `primaryUntil`/`notBefore` then halt the machine, so it cannot persist.
   The hour is never flexed (a job's hour is charged to ARCH's). (`flexedShare`/`setLiveProbe`, `tool/lib/pace.mjs`.)
2. **Pushes (option B).** A `git push` answers with no rate-limit header, so no machine can see GitHub's six a minute to one
   repository coming, and pushes cannot flex against a lagging roster. Instead each push takes a lease from the product's one
   Durable Object, which runs each request alone and grants six in any 63.2 seconds per repository (5.7 a minute, the margin),
   race-free across every machine of the product; a refusal names when the oldest grant ages out, and the push waits that long.
   Grants are kept in their own table, apart from the event log, and survive a restart. (`POST /p/<product>/push-lease`,
   `service/src/worker.js`; `servicePushLease`, `tool/lib/stateservice.mjs`; `setPushLeaseProbe`, `tool/lib/pace.mjs`.)

With no state service (the process's repository, a product on the GitHub backend), or on any failure of the roster or the lease,
every share is the static one, exactly as before. A coordinator alone pushes at once instead of once in 6.15 minutes. Folded:
build text 1 §3. Grounds: `process/research/pacer-redesign-04dec.md`.

**Why.** On 4 December 2026 the coordinator's one-line records waited about six minutes for their push share while nothing else
ran, and civicsmith's jobs did not start cleanly. The owner asked PROCESS #57 to fix the design that divides each limit by the
peak concurrency, recalling that process3's pacer did not divide it by the session count (a worker confirmed process3 had no
pacer at all). PROCESS #57 put the options (rule 1): **A** flex the backstopped per-minute limits to the live fleet (safe, but it
leaves the push wait); **B** a central push lease in the state service (the only race-free way to flex pushes; a service change
and deploy); **C** no change. He chose the changes that fix the limit enforcement, which PROCESS #57 read to him as A and B
together, since A alone does not touch the push wait; he did not object. The lease's window was set to keep his 95% margin.

**The owner's words.** 4 December 2026, in PROCESS #57's session: "Decision: In light of the fact that the jobs weren't
starting correctly, make the changes that fix the github limit enforcement".

### Subject: The control panel says how old it is, counts only real lapses, and names the roles from the roles record

**The rule as it now stands.** The control panel is a static render the coordinator republishes. Its status line shows the
render's true age, counted from the render's own time; while development runs and the render is more than 15 minutes old, the
page marks itself out of date and points at its Refresh button (`tool/lib/panel.mjs`). Its anomaly tile counts a job as
"merged, not archived" only where the job's session is recorded and not yet marked ended, so jobs imported from GitHub with no
session are history, not lapses (`anomalies`, `service/src/views.mjs`); the anomaly list and tile read the stop record alike.
Its "Standing roles" card names each role's holder from the roles record, the single-writer record, not from session facts
(`rolesFromRecord`; the dashboard view's `roles_source`); the session facts still feed the pacer's live fleet unchanged. Each
is a correction of a readout; none adds a test, gate, review or stop (rule 2). Grounds: `process/research/panel-staleness-04dec.md`.

**Why.** On 4 December 2026 the owner saw civicsmith's panel at slots 0/0 and no running jobs while the store read 8 slots,
6 in use: the page was an old render that read "synced 3s ago"; its anomaly tile read about 600, nearly all imported history;
and its roles card named the old cohort with false conflicts (reported by coordinator #29). PROCESS #58 put each fix to him with
"no change" beside it, and a fourth, a build-plan tile in the top row. He chose the three fixes, item by item; the plan tile was
not taken.

**The owner's words.** 4 December 2026, three comments on his Process4 standing page, one on each of the Age, Anomalies and
Roles items: "Decision: as recommended".

### Subject: ARCH's reading load — a bounded core, bounded product reads, the true fill reading, and integration

**The rule as it now stands.** ARCH reads in full at start only the texts of its routine work: design 00, 01, 01b, 02, 02b,
04, 04b, 05, 05b, 06 and its harness's part; build 02, 05 and 05b; its starting text. The texts it needs only at an event are
references, read in full before the act that needs them: design 03, 03b and build 03, 03b (a walk, a round's end, a tranche's
opening, end or drop, a release), build 02d (writing the process config), design 06d (a version move), design 09 (a deployment),
build 02c (the coding standard) and build 01b (a command it has not used that session) (`starting_texts/arch.md`;
`process/reading-sets.json`). Of the product it reads at start the process config, ranking page, module list and the owner's
record in full; its own decision record through the index at the record's head, opening an entry when a question touches it
(design part 5 §5; build text 2 §8); and of the shared state its own records in one `state read` (its handover, roles, stop,
standing notes, lanes, waiting work) and the `brief` where a state service is configured, reading the round record when it
writes it. Every long-lived role reads its fill from the usage of its own newest model message, not from a figure that lags
(design part 4 §5; part 7's fill-level row). PROCESS keeps a rule at its one home and does not restate it in the other texts a
role reads; a new mechanism's running rules go to a reference text unless the role uses them in routine work. No size budget or
new check is added (rule 2).

**Why.** The owner asked for a deep dive into ARCH's reading load and the dynamics of its growth (4 December 2026). Measured
(`process/research/arch-reading-04dec/`): each ARCH reached its first act at 34–48% of its handover budget; the process texts were
~57K tokens of a 100–145K start read, the rest the product's decision record and the whole shared state, both unbounded; 53% of
the process texts served routine work, 18% events, 29% other roles or the tool; they grew ~3,650 bytes a day toward the 175,000
maximum (~7 December), as new mechanisms and fixes added rules in texts ARCH always reads and rarely removed any; and the fill
figure from `get_session` lagged, so one ARCH ran to compaction at 95%. O1 moved 28 KB of event-only text to references (core
165 KB → 137 KB); O2 cut the unbounded product reads; O3 corrected the fill reading; O4 removed restated rules and leaked history.
Reading was not the cause of ARCH's slow starts, and half its refreshes came from version moves; those are separate matters.

**The owner's words.** 4 December 2026, in PROCESS #58's session (the request): "the real issue affecting ARCH is that the body
of documents it needs to read has expanded beyond what's reasonable. You need to do a deep dive into that issue … a load-bearing
understanding not just of the ARCH document set but also the dynamics that are causing it to grow." 4 December 2026, in PROCESS
#59's session, on options O0–O4 put on his standing page: "Decision: O1, O2, O3 and O4".

### Subject: The discipline gate: every start-read document governed, never longer, one home, budgets, two-level indexes

**The rule as it now stands.** Every document a role reads at start is governed, in every repository that runs the tool:
for the process, the design, the decision record, the build and starting texts, and the indexes (`process/research/README.md`,
`process/decisions-index.md`, `process/README.md`, `build/README.md`); for a product, the files its config names for each role.
The required run refuses, on the **base's** tool (`p4 doc check --strict --base`, so a pull request cannot weaken the gate that
judges it), a change that (1) makes a home present at the base longer (fold, never append); (3) adds text repeating an
eight-word run of another governed home (one home); (4) leaves a subject in two homes or the map stale; and `p4 sizes --strict`
refuses (5) a role whose start read is over its budget (N1; `process/budgets.json`, raised only by the owner). (2) A home absent
at the base is a new area and allowed; its bytes count against the budgets. The decision record is exempt from 1 and 3. Each
role's start read is its core, the top level of its two-level indexes, and its own records of the shared state; a handover
over 8,000 bytes is refused by `state write`. Every start-read index has two levels: a top index of areas (a new entry only
for a new area) and, per area, an index read on demand (governed, not budgeted) where items go. An area index over 12,000 bytes
is split into two areas; an entry marked `**RESOLVED` or `**SUPERSEDED` is moved by `p4 doc archive` to its area's archive,
with one pointer line left per area. The data behind the indexes grows without bound; only the start read is held. Each
product is prepared the same way before its first round (P); the decision records, the process's and each product's, are kept
one file per subject behind an index (S2). Design part 5 §1–§3, part 6 §5 and §7; build text 7 §6, build text 5 §1.

**Why.** The governing-document gate refused only structure, so a change placed at its home still grew it: governing changes
removed 9% of the bytes they added, the research index grew ~7.4K bytes a day, and PROCESS's start read 43,430 → 69,391 bytes
in a week; no product document was measured (`process/research/read-budget-04dec.md`; `arch-reading-04dec/`, b-growth and
d-other-roles). A rule stated in a text was not followed; a gate is. The design and its revision after the owner's questions —
two levels, so a fixed problem's top index has a natural maximum; status, not judged importance, decides what leaves the live
index; placement stays local — are in `process/research/discipline-gate-04dec.md`.

**The owner's words.** 4 December 2026, in PROCESS #59's session: "Rules aren't followed. Gates must be. How do we institute a
gate that enforces the needed discipline? * fold, only add when a new area * always in the right home * change must never
increase the document length. The research index must be a governed document - as must every document that is read at the
start. The same gated discipline must be instituted for all civicsmith's (and all products) roles. Process4 must enforce that
discipline." Then: "Decision: N1, P, S2" and "Decision: build the discipline gate as described, with two-level indexes and
status-based archiving".
