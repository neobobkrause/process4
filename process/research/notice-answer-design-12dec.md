# Answering a notice in the store: design (not built)

Owner's decision, 11 Dec 2026: "Decision: answer a notice in the store, with a GitHub job only where the module's tests fail" (process/decisions/notice-reaches.md point 7; research option N1, process/research/pacer-overcaution-11dec.md:36-47). Read at 3cec953. "(inferred)" marks what the code does not settle.

## In plain words, for the owner

A told module with no open job has its related tests run by `notify` on the tranche's newest code. A pass is recorded in the store as the notice answered: no GitHub job, nothing written on GitHub. A failure gives a told job, as today. An open job is told in the store only; its GitHub job block is no longer edited. Answered notice records are retired, and `notify` makes two GitHub reads instead of reading every job's comments.

## 1. The answer: where, by whom, against what, recorded how

- **Who.** `notify`, in ARCH's existing background command of up to two hours (design part 2 §3 step 8; arch.md rule 2): no new session or role, arch.md unchanged; ARCH already runs `p4 test` for non-job pull requests (testrun.mjs:213). A worker cannot run product tests; a branchless job session would be a new kind of session.
- **When.** After `mergeNotices` (notify.mjs:285), on told users with no open job (`toOpenJobs`' `rest`, notify.mjs:182-256), before `sendReasons` (notify.mjs:499).
- **Against what.** The tranche tip T, fetched once, in a detached worktree as `scopeForPR` makes one (testrun.mjs:68-91). (inferred) Try first that civicsmith's `test_command` runs there with node_modules linked from ARCH's checkout.
- **Scope.** What `p4 test` picks for a told job (scope.mjs:69-81): `relatedList({dir: T-worktree, gitRoot, base: T, after: T, module, uses: t.uses, ctx, usesAt: {branch: tranche, head: T}})` (notice/related.mjs:82). Base equal to after means no changed lines, so only the reasons' places pick tests; a `whole` reason runs the whole module; an empty list passes at once (scope.mjs:77). Run by `runModules` (scope.mjs:143): `check` plus the listed files.
- **Recorded.** A pass sends `notice.answered {pr, provider, module, commit: T, files, passed, count}` under the key `notice.answered:<pr>:<provider>:<module>`. For an answered module, notify sends no `notice.arrived` and writes no waiting-work entry (`done()`, notify.mjs:494, leaves it out). So the machine never moves (settled or frozen stays so), and `next-job`, which reads only waiting work (round.mjs:160-171, 204), never sees it. No reasons set is sent: the reasons are in memory.
- **The reducer** (beside reducer.mjs:916-932) folds it into `s.notice_answered[key] = {commit, at, seq}` and records it as answered in the history (`recordTold` with a flag, history.mjs:121), so `ask told <pr>` shows it. It routes no `step`, and `notice_open` and `build_state` are untouched. `notify.done` still closes `notices_owed`.
- **A failure** (tests fail, no list, cannot run) takes today's path: set to the store, waiting-work pointer entry (notify.mjs:525), `notice.arrived`, and `next-job` hands out a told job carrying the notice.
- **Limits.** Time running short sends the rest to waiting work (today's result, no new stop). A job opened meanwhile gets the notice by §2 (one store read after the run). (inferred)
- **Notices already waiting** (from a plain close, commands.mjs:1197, or the move, §6): each notify run also answers store-form notice entries of modules with no open job, oldest first, as time allows, reading sets by `readReasons` (noticestore.mjs:155). A pass sends `notice.answered`, then removes the entry if still there (`store.update`); if `open` took it meanwhile, a carried set is not retired (`liveCarrier`, noticereasons.mjs:145). (inferred) The module, left in needs-work by its earlier `notice.arrived`, now counts `finished` (round.mjs:254-276), and the round boundary settles it by the round record's verdict after the signal (reducer.mjs:309 doneOf): no reducer change.

## 2. An open job told of a notice: the store only

- **notify.** In store form `toOpenJobs` drops `writeJobBlock`/`getPR`/`undo` (notify.mjs:213-216, 237-241) and sends `notice.carried {job, module, notices:[pointer], seq}`, `seq` one above the larger of the block's `notice_seq` and the store's count. The reducer keeps `j.notice_seq` (max) and `j.notices` while the job is open; a carry to an ended job is not taken, and notify treats the module as having no open job (§1). It still prints `message the job of …`; `notice.arrived` still sets `notice_at`/`notice_open` (reducer.mjs:924-931).
- **One tool helper**, noticestore.mjs `jobView(ctx, pr, block)`: the block with `notice_seq` the larger count and `notices` the union of block's and store's, so testrecord.mjs is unchanged. Callers: `p4 test` (testrun.mjs:236-237), push `--notice-nothing` (commands.mjs:356-357, 387), `ready` (746-747), `results` (847-848), `merge` (954-955), `close --nothing-to-change` (1160), plain-close `noticesBack` (1197-1212, which must put the store's notices back too), `related` (notify.mjs:587-608), `open`'s printout (`printJob`, commands.mjs:507).
- **The run verdict** (testrun.mjs:298, shims/module-tests.yml; read-only token, no store) is unchanged: it judges the notices the block carried at opening. A record's `notice_seq` is now the store's count (at least the block's), so `recordStands` holds; the clamp at testrecord.mjs:41 makes a larger job-record count harmless. Later notices are judged at `merge` (store count) and by the merge queue's `notice_open`: the store as single source of truth (build-plan-redesign.md:61-63). The lost-send worry at commands.mjs:951-953 falls away: the store is the notice's only home, and an unrecorded `notice.carried` fails notify, so it stays owed.

## 3. Cleanup

- **Answered.** A fresh answer stores no set. For a swept entry, `notice.answered` retires its set unless a live job carries it: add `answered` to `reasonsTouched` and `reasonsFollow` (noticereasons.mjs:174-203) next to `cleared`.
- **Carried by a job that ended.** `carriedEnded` already handles a merge or a nothing-to-change close (reducer.mjs:884, 888). Add: the job row's `notices` and `notice_seq` stop counting at the job's end.
- **Orphan (a), a re-run re-sends a retired set** (noticestore.mjs:107-110). Fix: decide who needs a set before sending. One read of the `notice/reasons?pr=n` heads (noticestore.mjs:96; `headOf`, noticereasons.mjs:236), extended with `answered` and the carrier's state, settles each told module: answered, or carried by an open or merged job, is skipped (an open job's carry re-sent only). This replaces the GitHub holder scan (notify.mjs:194-226).
- **Orphan (b), a hand waiting-work write sends no `notice.cleared`.** `state write waiting-work` (commands.mjs:1124-1128), after the write succeeds, sends `sendCleared` per module for the store-form notice entries it removed, as `clearNotices` does (notify.mjs:561).
- **Orphans that already exist.** At the move (§6), a one-off pass retires every set that nothing names (no waiting entry, no live carrier, not answered) by sending `notice.cleared`. This needs a read-only listing of the index across merges in `reasonsQuery` (noticereasons.mjs:260). (inferred)

## 4. notify's reads, cut (store form)

- **Converted:** `/build-states` (`converted`, `build_state`) replaces `allPRs` and each merged job's comments (notify.mjs:332-339, `hasConverted`), as round.mjs:203 does; `mayTell` likewise.
- **One comments read** of the merged pull request (notify.mjs:296 and 358 both read it).
- **Open jobs:** `open_job` added to `buildStates` (views.mjs:122-135); with §3's heads read, `toOpenJobs` reads nothing on GitHub.
- **Merge times** in `clearNotices` (notify.mjs:545 `getPR` per entry) from the store's job rows (inferred).

notify then reads only `getPR(n)` and `comments(n)` on GitHub.

## 5. Texts, each no longer than now

| Home | Change | Fold to keep its length |
|---|---|---|
| design 02 §7 line 103 | open job: "in the store's record of the job"; no open job: "its related tests run on the tranche's newest commit; a pass answers the notice in the store, a failure gives it a told job…" | drop "Where the job changes code for it … its recorded pass stands" (said in §6 line 50 and job.md 22) |
| build 1b cmd 11 | rewrite the "open job" and "no open job" bullets, and add the sweep sentence | the "No repeats" bullet becomes "a notice the store holds as answered or carried is skipped"; shorten the last sentence of "Who is told" |
| 1b cmd 2, 5, 6 | "the block's `notice_seq`" becomes "the job's notice count" | same length |
| 1b cmd 3 | "prints the same and the job block" gains "with the notices the store holds for it" | drop "first writing the block where it has none;" (kept in code) |
| build 5 §2 line 75 | "a notice" becomes "a notice whose related tests failed" | drop "`open --module` copies … out of this record" (said in 1b cmd 3) |
| build 5b §5 lines 22, 26, 53 | `notice_seq`: notices at opening; later ones are counted in the store, and readers take the larger; line 26 last sentence becomes "a set answered, or whose job merged, is not sent again"; line 53: the verdict reads the block, the tool reads the store's count | lines shrink |
| job.md line 22 | "is added to your job block" becomes "is recorded in the store; `p4 open` prints it"; "n the `notice_seq`" becomes "n the count `p4 open` prints" | shorter |

Unchanged (inferred): design §3, §4; 1b cmd 9, 13 (`next-job` reads waiting work, now failures only); arch.md (rule 2's "act on what it prints" covers it). The gate checks with `doc check --strict --base`.

## 6. Moving civicsmith

- After its current round ends (the owner's word). PROCESS first deploys `p4-state` with the event; the store then answers `caps.notice_answered` (a tool facing a store without it keeps today's path). ARCH makes the version move at the round boundary with the owner's prior approval (design 06d line 19).
- Store-form notices waiting at the move are answered by the sweep (§1) in the next notify runs (ARCH may re-run `notify <recent merge>`, rule 2).
- Open told jobs need no migration: their count (larger of block and store) seeds itself.
- One-off: the orphan-set pass (§3), after `notice verify` for any comment-form entry.

## 7. Tests, gates, reviews, stops

None added. The answer runs the related tests a told job would run, elsewhere; a failure gives today's job; `merge`'s notice check changes source, not content; the verdict is unchanged; the time limit hands work to the existing path. Avoid: a store-reading check in the verdict, re-running answered tests at merge, any "verify answers" step.

## 8. Build plan (each PR mergeable alone; PR 2 and PR 3 need PR 1 deployed)

1. **Store.** `notice.answered` (validate, fold, history, retire), `notice.carried` `seq` and job-row notices, `open_job` in `buildStates`, `answered` and carrier state in the heads, an index listing, `caps.notice_answered`. Tests: service `npm test`, incl. compat-civicsmith.test.mjs (a log without the event folds unchanged; version stays 19). No tool change.
2. **Tool, open jobs and reads.** §2, §3 orphans (a) and (b), §4. Texts: 1b cmd 2, 3, 5, 6, 11 (open-job bullet), 5b §5, job.md. Tests: tool `npm run test:fast`; `node --test test/notice-proof.test.mjs` (the converted source and no-repeat logic decide who is told); new cases for `jobView` and the stale-count merge refusal.
3. **Tool, the answer.** §1 and the sweep. Texts: design §7, 1b cmd 11 (no-open-job bullet), 5 §2. Tests: test:fast, notice-proof, and a fixture where one told module passes (answered, no entry, no `notice.arrived`) and one fails (today's entry).
4. (Optional, or in PR 2) the move's orphan pass, a `notice` subcommand beside `migrate`/`verify`. Tests: test:fast.
