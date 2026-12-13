# Draft change map: drop the wildcard rows; a final round before a general release

Read-only work; nothing in the repository was changed. All paths are under `/home/user/process4`. Line numbers are file lines. Byte counts are UTF-8, measured by script. Nothing below was run against a product: the tool findings are read from code.

## 0. Three findings that shape the draft

1. **On a tranche branch the wildcard rows already tell no one.** A module not yet converted is told nothing (`tool/lib/notice/notice.mjs:1202`). A converted module counts as cleared (`notice.mjs:1061-1062`, decision B of 12 Dec), so its `^`/`*` places are skipped (`notice.mjs:1175-1179`). `notify.mjs:502-523` sets `mayTell` whenever `tranche_branch` is set and is not `main`. So dropping the rows changes storage, reads and text, not who is told. The one exception is a product with no tranche branch (`mayTell` null), where they still tell.
2. **`p4 uses` does not read the stored rows.** `printedUses(reading)` (`tool/lib/usescmd.mjs:251-282`) prints from a fresh reading of the code, so the conversion job still sees every place. Only the conversion report reads the stored set (`tool/lib/commands.mjs:835, 847, 855`).
3. **No command runs every module's tests on the tranche tip today.** The parts exist: `answerer(ctx, tranche).answer(module, reasons)` runs a module's tests in a detached worktree of the tip (`tool/lib/noticeanswer.mjs:108`), a `whole` reason runs the whole module (`noticeanswer.mjs:421`), over `runModules` (`tool/lib/scope.mjs:145`). `p4 test` needs a pull request (`build/01b-the-commands.md:56`).

Start-read documents touched (must not grow): `design/02-`, `design/03b-`, `build/02c-`. Reference-only: `design/02e-`, `build/05c-`, `build/01b-`.

## 1. Change map

### (a) Places that name no module

**design/02-modules-jobs-tests-and-the-notice.md:99** (section 7, point 3). 570 → 505 bytes.
- Old: "…each later module with a place outside the standard that names the provider or, until its conversion has cleared its places, may refer to it; and each earlier module with an order fault naming it…"
- New: "…each later module with a place outside the standard that names the provider; and each earlier module with an order fault naming it…"

**design/02-…:93** (section 7, "The coding standard"). 647 → 672 bytes; section 7 nets −40 with line 99.
- Old: "…is a listed use, direct or through a middle module, or a listed place outside the standard, never refused."
- New: "…is a listed use, direct or through a middle module, or a place outside the standard, never refused, listed where it names a module."

**design/02e-notice-internals.md:27** (section 10, rule 2). 379 → 317 bytes.
- Old: "2. A place outside the standard hears of a change to a module it names. Until its conversion has cleared the module's places, one that names none may refer to the module's transitive providers (an unresolved computed import, to every earlier module); after, it tells no one, and a break through it, or through a global or singleton never imported, is caught by tests already run."
- New: "2. A place outside the standard hears of a change to a module it names. One that names none is counted by rule, not kept, and tells no one; a break through it, or through a global or singleton never imported, is caught by tests: its module's next job's, or every module's before a general release (part 3, section 6)."

**design/02e-…:20**. 461 → 450 bytes.
- Old: "A converted module not kept to the standard (a place outside it, an order fault) is told of every change it might see, save a conversion's: a conversion's merge tells no one (below)."
- New: "A converted module not kept to the standard is told through each place that names a module and each order fault (rule 2), save by a conversion's merge, which tells no one."
- The old sentence is already untrue since decision B.

**design/02e-…:11** ("Who uses what"). 1,894 → 1,942 bytes; section 10 nets −25.
- Old: "…each earlier item used, how, by what route and where, and its places outside the standard."
- New: "…each earlier item used, how, by what route and where, its places outside the standard that name a module, and a count by rule of the rest."

**build/05c-the-means.md:14** (Point 3). 1,780 → 1,721 bytes.
- Old: "an `outside` place whose `mayRefer` names the provider or, before its conversion, is `^` (the user's transitive providers) or `*` (every earlier module; also none written);"
- New: "an `outside` place whose `mayRefer` names the provider (`^`, `*` or none written, in an earlier set, names none);"

**Left as they are:**
- design/02-…:55 and build/01b-…:43 ("A place outside the coding standard that may refer to a later module is "cannot tell""). `check.mjs:672` already drops `*`, and `^` is never a later module; "names a later module" would be an optional tidy.
- design/02-…:107 ("clearing what places outside the standard it can, with workers"). Decision 2-C stands.
- design/02e-…:22 ("tells only point 3's S5 and S6 places"). Still true for places naming the provider.

**Decision record, when he decides:** `process/decisions/who-is-told.md:8-10`, "one naming none, as `^` or `*`, only until its module's conversion has merged, whenever that was (decision 2-C phased per module, 7 December 2026; B, 12 December)", becomes "one naming none tells no one and is not kept; the set counts them by rule", with his words added.

**Already stale, unrelated:** `build/04-the-trial.md:93` ("A place outside the standard is told of every change of the modules it may refer to…").

### (b) The uses set's form (build/02c-the-coding-standard.md; net −121 bytes)

The proposed form: `outside` keeps only places that name a module; a new field `unnamed` counts the rest by rule, e.g. `{ "R1": 12, "S4": 3 }`. On civicsmith that is 1,372 (module, rule) counts in place of 191,819 rows (`process/research/notice-redesign-13dec/02-measurements.md:35, 47`).

**:53**. 299 → 293 bytes.
- Old: "A place that breaks one is listed with its rule, never refused, and told (the design, part 2, section 7, rule 2) until converted."
- New: "A place that breaks one is never refused; one that names a module is listed and told (part 2 §10, rule 2) until converted."
- This also corrects the reference: rule 2 is in section 10.

**:57** (conversion step 1). 426 → 410 bytes.
- Old: "with its rule and the modules it may refer to (every earlier one where the tool cannot tell);"
- New: "with its rule and the modules it names (the set keeps only those naming one);"

**:90**. 789 → 657 bytes.
- Old: "`outside` gives each place outside the standard with its rule, what it is, what it may refer to (`mayRefer`: named modules; `^`, its transitive providers, where the tool cannot name them; `*`, every earlier one, for an unresolved computed import or none), what it waits on, … A place leaves the file in the push that converts it. A conversion's push writes `cleared: true`, kept (part 2 §10)."
- New: "`outside` gives each place outside the standard that names a module with its rule, what it is, the modules (`mayRefer`), what it waits on, … `unnamed` counts the places naming none, by rule (`{ "R1": 12 }`). A place leaves the file in the push that converts it."

**:93**. 875 → 908 bytes.
- Old: "each place by its `mayRefer`."
- New: "a place whose `mayRefer` is `^`, `*` or absent as naming none."

**build/01b-the-commands.md:58** (command 28). 749 → 742 bytes.
- Old: "every place outside the standard, with its rule and the modules it may refer to;"
- New: "every place outside the standard, with its rule and the modules it names;"

**What the two readers then read:**
- **`p4 uses` printout:** unchanged. It still lists every place with its by-rule header (`usescmd.mjs:259-263`), because it prints the reading. Only `mayText` (`usescmd.mjs:248`) prints "no other module" where it printed "every earlier module".
- **Conversion report** (`commands.mjs:847-855`; `build/05b-pull-request-comments.md:41`): `converted` by rule is the base read afresh, minus the head's kept rows plus its `unnamed` counts, so the numbers stay exact. `waits` lists only the kept places; unnamed places all wait on "this module". The text of 05b:41 can stay; adding words there would grow a start-read document by about 50 bytes.

### (c) The rolling pass, untried notices, `settled`, `round-done`

The sentences concerned:
- design/02-…:42: "…a standing own-test pass, no tried notice unanswered, no open flaw…"
- design/02-…:44: "…and no notice waits untried;"
- design/02-…:103: "A module with no open job, or whose job is ready on a passing record and not a told job, has its related tests run by the tool on the tranche's newest commit… A pass answers the notice in the store: no job is made…"
- build/01b-…:32 (`notify --sweep`); `process/decisions/notice-reaches.md` points 7 to 9.

His words ("let the told modules use that information to update themselves, then run only the tests specific to those changes") fit today's rule or the pre-11-December one. **This is question 1.** Under the recommended option A none of these sentences changes. Under option C, 02:42 loses "no tried notice unanswered", 02:44 loses "and no notice waits untried", 02:103's first bullet is rewritten, and 01b:32, `notify --sweep` and notice-reaches points 7 to 9 are retired.

### (d) Release

**design/02-…:48** (section 6, first bullet). 295 → 294 bytes.
- Old: "- The tests of Process4 are module tests, the internal walk and the external walk. Before a release, an install and an update are each confirmed to have succeeded. Nothing more: no further test phases, gates or reviews, and no full regression, on request or otherwise. No other check stops work."
- New: "- The tests of Process4 are module tests, the internal walk and the external walk. Before a release, an install and an update are each confirmed to have succeeded; before a general one, all module tests pass (part 3 §6). Nothing more: no other phase, gate or review. No other check stops work."
- "no full regression, on request or otherwise" must go: the final round is one, on request.

**design/03b-the-tranche-and-release.md:28-36** (section 6, the rule's one home). 1,897 → 1,897 bytes, by merging the three approval bullets and dropping two phrases. Proposed whole section:

```
## 6. Release

- Any tranche that has ended can be released, on the owner's approval, once an install and an update have each been run and confirmed successful. Neither is walked.
- The install and the update run on a development account; "successful" means the installer or updater finishes without error and the site it produced starts; on a failure no release is offered and the fault becomes work in the next tranche.
- A release the owner tells the coordinator is general is offered once all module tests pass on the commit released. ARCH runs them; a failing module gets a job, whose fix keeps its interface, or is ARCH's to decide first (part 2 §8).
- ARCH prepares the release unpublished and the coordinator puts it on his standing page. No session publishes it without his approval, typed in ARCH's own session as a marked decision naming that release; approval relayed through another session is not used. ARCH publishes in that turn (the release ceremony places the new installer where the product's check-for-updates and outside users expect it, using the release token and, to produce the installer, the production signing keys of part 1 §2) and passes his words to the coordinator for the record. **Unproven:** that the checker accepts an approval typed this way.
- A development release is made and published in one act as a pre-release and needs no approval. Running an install or an update on a real site is always the user's or operator's act, never a session's.
- With each release the process writes what changed, what the update does to stored data, and how to go back. These notes, the written procedures of section 8 and each tranche report are kept in the product repository's process folder, named in the process config, and change as the process's named files do (part 2 §9).
- **Unproven:** the whole release path. No release of any kind has been made by sessions.
```

Dropped as said elsewhere: "made only for development" (it is the definition at `design/00b-words-used.md:39`) and "his approval is for public releases" (implied by "needs no approval"). PROCESS should confirm both drops are acceptable.

**Who runs it.** ARCH's session, as background passes of a new run built on the sweep's parts (finding 3). I suggest a flag on `test` (for example `test --every`), because ARCH's acts list already names `test` and `starting_texts/arch.md` then needs no change.

**What a failure becomes.** A job for that module. Two existing homes need no new rule:
- design/02-…:42: a module is settled only with "a standing own-test pass", and "A change-signal making one false returns it to the plan".
- ARCH can place it as a flaw in waiting work (the existing `job-flaw` form in `build/05-the-records-and-following.md`, section 2).

**Keeping the interface.** Already held by text:
- design/02-…:68: "A fix that keeps the interface changes none".
- design/02-…:69: "A change to a used item that the placed work does not name goes to ARCH first (section 8)".
- The push's preflight compares the module's interface record at the head with the tip's and prints the changed items and whom they would tell (`tool/lib/preflight.mjs:131`, printout at 186-200). Its header says it "prints only… nothing is refused (the owner's rule 2: no new gate)". A fix job can read "no item changed" there.

**If a fix cannot keep the interface.** Simplest rule, written into the section above: it goes to ARCH first, as any interface change does; the changed item tells its users as any does; all tests run again on the new commit. **This is question 3.**

**build/01b-the-commands.md:56** (command 27) needs one added sentence, about 230 bytes, with only −7 to offset it from line 58. 01b is a reference text, and is already 29,151 bytes against its own stated 24,000.
- Proposed: "With `--every`, ARCH's: every module's whole tests on the tranche's newest commit, in passes as `notify --sweep` runs, each result recorded for that commit; prints the failing modules, which ARCH places (part 3, section 6)."

**Left contradicted unless reworded:**
- design/02-…:49: "A test runs only when there is a fully informed reason to run it. The tool sets what runs: the whole module for an ordinary job; the related tests for a told job…". The list has no entry for this run.
- design/02-…:50: "Module tests run for the job's own module only, once, before the job marks its pull request ready: in the job's own session…".
- The new line 48 carries the exception. If PROCESS wants line 49 exact, "; every module before a general release" must be bought with a cut in the same section.

### (e) Starting texts

| File | Bytes | Rules | Mentions | Change |
|---|---|---|---|---|
| `starting_texts/arch.md` | 7,584 | 10 | Rule 2 (`notify` each merge); rule 6 ("Publish a release only when he types here a marked decision naming it"); line 9 reads `design/` 03b- before a release; line 12 lists `test` and `release prepare`/`publish` | None, if the run is a flag on `test` |
| `starting_texts/coordinator.md` | 7,185 | 10 | Rule 5 (a prepared release on the standing page); rule 6 ("Only on his word: hold or approve one merge, put a module first, change the slot number, or ask for a full external walk") | None under question 4's option A. Under option B, rule 6 gains about 27 bytes ("…, ask for a full external walk, or call a release general") and needs an equal cut |
| `starting_texts/job.md` | 6,954 | 10 | Rule 4 (interface changes go to ARCH first); rule 6 (told job) | None |
| `00-index.md` 8,855/5; `lane.md` 4,362/8; `process.md` 6,850/10; `root.md` 5,656/9; `walking-session.md` 4,079/10; `watcher.md` 3,041/6 | | | Nothing on this | None |

- No starting text mentions `notify --sweep`, untried notices, `^`/`*` or the cleared mark.
- `00-index.md` is already over 8,192 bytes; it is an index, not a role's text.
- Not caused by this proposal: arch.md rule 4 ("A round is jobs, the internal walk, deployment only when that walk is without flaws, then the external walk") disagrees with `design/03-tranche-rounds-walks-and-release.md:11` ("The walks are the tranche's, run once its rounds drain (section 3), not a step within each round").

## 2. What changes in the tool

**Removed**
- `tool/lib/usescache.mjs`, whole file: a machine cache of the `*`/`^` rows only (its header, lines 1-3).
- `tool/lib/usesread.mjs`: `anyPlaces` (338) and its uses at 476, 577, 654-660; the `cleared` header reads (498-512, 542, 698-713).
- `tool/lib/usesstore.mjs:314-342`: selecting modules by `*`/`^` rows.
- `tool/lib/notice/notice.mjs`: `marked`/`cleared` (1059-1062); `providersPlace`, `anyEarlier`, `unnamed` (1173-1179); `placesOnly` (972, 1200, 1259); the `cleared` carry (85).
- `tool/lib/notify.mjs:536-542`: the `placesOnly` handling.
- `tool/lib/usescmd.mjs`: writing and keeping `cleared` (216-218, 301-303, 367-373).
- `tool/lib/preflight.mjs`: `wild` (77-93) and its line "notify decides whether they hear it" (200).

**Changed**
- `tool/lib/usescmd.mjs:63`: the written form keeps only places naming a module and adds `unnamed`; `counts` (242) and the same-set comparison follow.
- `tool/lib/commands.mjs:847-855` (`conversionReport`): counts add `unnamed`; `waits` lists kept places.
- `tool/lib/usesfile.mjs:102` (`placeMayRefer`): `^`, `*` or absent reads as none; today absent reads as `*`. `PROVIDERS` (93) stays only for reading earlier sets.
- `service/src/usesrows.mjs:116`: an absent `mayRefer` is indexed under `*` today.
- `tool/lib/notice/refs.mjs:523-548` (`place`): unchanged for the printout; the `^`/`*` mapping at 540-548 is no longer written out.
- `tool/lib/notice/check.mjs:672`: the `*` filter becomes dead.
- Tests of all of the above.

**New**
- The every-module run (suggested `test --every`; the command table is `tool/p4.mjs:79` and nearby), on `answerer` plus `runModules`, in passes with a lock as `sweepWaiting` (`noticeanswer.mjs:326`) and `takeSweepLock` (473) do, since 203 modules will not fit one command.
- A record of each module's pass at a commit.
- A failure placed as work.
- `tool/lib/release.mjs` (44 lines) needs nothing unless he wants `release prepare` to refuse without the passes, which would be a new gate.

**Not needed any more**
- Reading `^`/`*` rows at all: 191,819 rows, 80.9 MB over 39 requests a run uncached.
- The `cleared` mark, and decisions "2-C phased per module" and "B" of 12 December as live rules.
- `mayTell`'s second role (who counts as cleared). Its first role stays: no unconverted module is told (`notify.mjs:484-523`, `notice.mjs:990, 1202`).

## 3. Open questions for the owner

**1. A told module with no open job: when is it tested?**
- A. As today: the tool runs the related tests on the newest code; only a failure makes a told job. Nothing changes; the round still waits for the pass.
- B. Every told module gets a told job that reads the notice, updates and runs its related tests. This is closest to his literal words. It returns the GitHub cost of 11 December ("about 140 modules, and each became a whole GitHub job", `notice-reaches.md:251-253`), though with the wildcard tellings gone a merge tells a median of 7 modules, p90 21 (`notice-redesign-13dec/00-design.md:23`).
- C. No test in the round; left to the module's next job and the final round. The sweep, `untried` and the round-done condition all go; breaks surface late, and only before a general release.
- If he does nothing: A.
- Recommendation: A. It is already "only the tests specific to those changes", with a job only where the module must change.

**2. On which commit does the final round run, and when?**
- A. On the commit to be released, whenever that is; any change after a pass means running again. This is the draft. ARCH would run it after the walks are clean; a fix returns to rounds as a walk flaw does.
- B. Once the rounds drain, before the walks. Cheaper, but a later walk-flaw fix is released without the full run.
- C. On main after the tranche ends; failures are the next tranche's work, as an install's fault is. A general release then costs a further tranche.
- If he does nothing: A as drafted.
- Recommendation: A. It is one sentence and the pass is true of what ships. The time for 203 modules' whole tests is unmeasured.

**3. A final-round fix that cannot keep the interface.**
- A. It goes to ARCH first (existing part 2 §8); the change tells its users as any does; all tests run again on the new commit.
- B. Forbidden in a final round: the module is recorded blocked and the release is not general until a later tranche.
- If he does nothing: A, since the existing rules already say it.
- Recommendation: A, with no refusal at the push; the preflight prints the changed items.

**4. How his word "this release is general" is held.**
- A. A marked instruction to the coordinator, recorded and passed to ARCH by coordinator rule 1. No new record, and no starting text or build text changes. ARCH carries it in its handover.
- B. A standing note `general-release`, like `full-external-walk`. It survives refreshes by record, but `build/05-` (start-read) grows by a table row and an example line, and coordinator rule 6 by about 27 bytes; each needs a matching cut.
- If he does nothing: A.
- Recommendation: A, matching "Let's keep it simple for now."

**5. The 191,819 rows already stored, and earlier sets.**
- A. Readers stop asking for them and read `^`/`*`/absent as naming none; the rows leave at each module's next push. All the speed arrives at once; storage shrinks slowly.
- B. A one-time store migration deletes them and writes the counts. This touches sets whose code did not change.
- Either way this needs his words, because it reads earlier sets differently from how their tool meant them (section 4, item 5).
- If he does nothing: the rows stay, and are read, cached and ignored as today.
- Recommendation: A.
- A side point for PROCESS: places written with `mayRefer: []` (for example S12, R22, R21, R4 at `refs.mjs:406, 1877-1884, 2417`) also name no module and tell no one. The draft's wording ("keeps only places that name a module") moves them to the counts too. Say so, or keep them.

## 4. Contradictions and risks against existing rulings

1. **No full regression.** design/02-…:48: "no further test phases, gates or reviews, and no full regression, on request or otherwise." `process/decisions/tranche-ends.md:31`: "Decision: make no changes to the testing policy we've defined and confirmed ad nausium." The final round is a full regression on request. It needs his marked decision replacing these words.
2. **Decision 3-0** (`who-is-told.md:187-190`). On "a finished module that gets no later job, in code no walk exercises, is caught by nothing that runs today… options 0 no change, A a run at a tranche's end, B at every round boundary", he chose "Decision: 3-0". The final round is option A limited to general releases; the record should say it replaces 3-0 that far.
3. **"Adding no test, gate, review or stop"** (`who-is-told.md:65-67`): "a missed use that slips through is caught by tests or other means already run, adding no test, gate, review or stop". The final round adds a run and a stop before a general release. Also `who-is-told.md:121`: "Every reference means every reference, not every reference except a bounch of others". The tool would still find and print every place but record only a count for those naming no module.
4. **No end-of-tranche sweep.** `design/03b-…:21`: "there is no end-of-tranche sweep"; `tranche-ends.md:6-7`: "no end-of-tranche sweep is added". Worded as the release's condition it does not contradict these. If ARCH always runs it before a tranche ends, it becomes one in practice.
5. **Earlier sets read "as their version meant them"** (`who-is-told.md:158-159`): "it is rewritten only when its module's own code or tests change… every version of the tool reads uses files written by earlier versions as their version meant them". Reading old `^`/`*` rows as naming none departs from this, as decision A of 26 November did for R14, and a migration would rewrite sets with no code change.
6. **Places cleared during conversion** (`who-is-told.md:182-183`): "Decision: 2-C, with each module's places cleared during its conversion, using workers." This stays. But once the rows are gone, the only stored trace of what a conversion left uncleared is the `unnamed` counts, so the conversion report must carry them or the clearing duty becomes invisible. On civicsmith 123 holders hold 88,774 such rows, 2 of them unconverted modules with 32% of those (`02-measurements.md:49-52`).
7. **A failing test in the final round may not be that module's fault.** His premise is "chances are it's the implementation that is flawed". Where a provider's accidental change of meaning is the cause, the existing route applies (`test --provider`; the flaw goes to ARCH, which places it against the provider; design/02-…:35, job.md rule 7). The draft keeps that route; the section 6 sentence should not be read as forbidding it.
8. **Unproven and unmeasured.** No release has been made (`design/03b-…:36`). No whole-product test run has been made or timed. One 20-minute pass tried about 45 to 51 modules' related tests (`notice-reaches.md:274-275`). design/02-…:51 allows a module's tests only what "one command of a session can run", so the run must be in passes.
9. **Products with no tranche branch.** There `mayTell` is null and wildcard places do still tell today (`notify.mjs:484`, `notice.mjs:1062`). The proposal ends that; this is the only place who-is-told actually changes.
10. **"General release" is a new term.** `design/00b-words-used.md:39` defines only "Release" and "development release". His "Let's not worry about creating different levels of releases" argues against a glossary entry; the draft uses "a release the owner tells the coordinator is general" and adds no word.
