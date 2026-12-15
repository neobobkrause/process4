# The store's routes (step 1 of the store build, 15 Dec 2026)

`src/store-worker.js`, Durable Object `P4Store`, one SQLite object per product. Design: `process/research/to-the-rule-14dec/design-iteration-3.md` ("the design"; § = its sections; R = requirement of `process/build-management-design.md`).

Every route is `/p/<product>/<route>` with `Authorization: Bearer <key>`; the key's sha-256 is looked up in the secret `KEYS` (JSON hash → `reader` | `writer`); a reader may only GET. Bodies are JSON, at most 16 MB. A write is one `transactionSync`: refused (4xx, `{ error, ...fields }`) it writes nothing. A repeat changes nothing and answers with `already: <why>` (§4, R33). A message about a job with no row (not an opening) is refused 404 with `ended: true` (§4).

A job's branch rows (uses and interface) are held whole. Before its first push it has none (a job "has pushed" once any uses or interface row is on its line), and the readers then do this: who is told (the merge step) reads every module's current rows and every open job's branch rows, so a job that has not pushed is told by its module's current rows; direct providers (R18: /merge-check, /merge-order) read the branch rows once pushed, else the current rows; /preflight answers no changes; /rows and /uses with the line answer nothing.

Row forms are `src/store/rows.mjs`'s: a uses row `{ key, n, part, provider, item, kind, data }` (`useRows`), an interface row `{ item, part, data }` (`ifaceRows`). A notice row is named `{ provider, item, part, count }`; `''` for all three is the whole-module notice. `changed` is told.mjs's list `[{ module, files, items: [{ item, parts: [{ part, text }] }] }]`.

## Writes (POST)

| Route | Body | Answer | Repeat | Design |
|---|---|---|---|---|
| `/merge` | `{ commit, compared, pr?, kind?, changed, rows: [{ module, uses: { put, del: [key] }, interface: { put, del: [{ item, part }] } }], modules: { put: [{ name, place, converted }], gone: [name] }, requirements: [{ module, numbers }] }` | `{ recorded, count, kind, told: [{ pr, module }], requirements_changed: [{ pr, module }], unblocked: [{ pr, module }] }` | commit is the rows' commit or a merge row's: `{ already: 'recorded', commit }` | §3 "The store's one step" 1-5. `kind` is the open job's (by `pr`), else `other`, `drop`, `tranche` or `opening`. 409 `{ commit }` where `compared` ≠ the rows' commit. No notices for a conversion's merge, a drop, or under a purpose that sends none. A module not yet converted gets no notice row of any kind, its conversion job's branch rows included (decision A of 27 Nov 2026, who-is-told.md point 6). `rows` are changes against the module's current rows (GET /rows). `drop`: also §3 "A drop". `tranche`: also deletes merge rows and fixed/aside flaws (§3 "Tranche end"). `drop` answers also `closed: [{ pr, module }]`, the jobs its step closed. A job's merge takes its module off each open job's block cause; a block whose cause is then empty ends (`unblocked`; design/02 l.35). |
| `/job/open` | `{ pr, module, kind, session?, correction? }` | `{ opened, module, work: { requirements, flaws: [id], notices, corrections? } }` | `{ already: 'open' }`, or `'merged'` if a merge row holds the pr | §3 Hand-out. 409 while the stop stands (R26), the module has an open job, or a check session holds it. Work = the module's rows the purpose allows; `correction` (ARCH's words, a conversion's own failing test; conversion-purpose.md) only for kind `conversion`, else 400. |
| `/job/correction` | `{ pr, correction }` | `{ pr, corrections }` | its work holds those words | conversion-purpose.md: added to an open conversion's work; 400 for another job. |
| `/job/session` | `{ pr, session }` | `{ pr, session }` | cell holds it | §3 Hand-out: a dead job replaced (R41). |
| `/push` | `{ pr, commit?, uses: { put, del: [key] }, interface: { put, del: [{ item, part }] } }` | `{ pr, written, notices? }` (with `commit`, taken: the module's notice rows as they stand in the same step, which the test's run covers) | `written: 0, already: 'equal'` | §3 Push, Test. `commit` given (the push inside `p4 test`, the shared commit taken in): 409 `{ commit }` where it ≠ the rows' commit, nothing written. Absent (a push mid-work): not compared. Uses and interface are the branch's own rows, held whole: `put`/`del` are changes against the branch's stored rows (GET /rows with `line`); the first push sends all the module's rows. |
| `/run` | `{ pr, commit, pass, rows: [notice row] }` | `{ result, deleted? }` | job's last run holds `commit` | §3 Test. Pass: deletes the named rows where counts are unchanged. Fail: module's failed count +1 (R7). |
| `/run/provider` | `{ pr, commit }` | `{ result: 'provider' }` | already so | §2 modules: a fail recorded as a provider's fault is taken off (R7). 409 unless the last run is that fail. |
| `/ready` | `{ pr, ready }` | `{ pr, ready }` | cell holds it | §4 |
| `/block` | `{ pr, block: words, cause: module or [module]? }` | `{ pr, block, cause: [module] }` | cells hold it | §2 jobs; the cause is the modules still to merge (/merge takes each off); R5 reads it |
| `/unblock` | `{ pr }` | `{ unblocked }` | no block | §4 |
| `/declare` | `{ pr, meanings: { item: words }, same: [item] }` | `{ declared }` | cell holds them | §3 Merge (the tool reads them at the merge) |
| `/nothing` | `{ pr, rows: [notice row] }` | `{ deleted }` | rows gone: `already: 'gone'` | §3 Told, R25. 409 for a whole-module row or one whose check failed. |
| `/close` | `{ pr }` | `{ closed, module }` | no row | §2 jobs/uses: row and branch rows deleted; each open flaw the job was handed: `handed` +1 (design/02 l.43: closing unmerged hands it back). A drop's closing of jobs does not. |
| `/check/take` | `{ session }` | `{ module, rows }` or `{ module: null, none: true, yields_to? }` | holds a module: same module, `already: 'given'` | §3 Told. 409 while the stop stands. Earliest module whose only work is notices, no open job, held by none (frozen ones too); "none" where an earlier module can be given a job now. On none the session's row is deleted. |
| `/check/result` | `{ session, module, pass, rows }` | `{ changed }` | rows gone / already marked | §3 Told. Pass deletes the rows at their counts; fail marks them `failed`. The session's hold ends. |
| `/flaw` | `{ module, words }` | `{ id }` | module and words | §2 flaws |
| `/flaw/aside` | `{ id }` | `{ id, state: 'aside' }` | aside | R7 |
| `/question/settle` | `{ module }` | `{ fails: 0 }` | count none | §2 modules, R7 |
| `/purposes` | `{ purposes: [{ name, kind, focus?, condition?, notices }] }` (condition: the ending condition in words, R4) | `{ current, full_round?, told? }` | equal list | §2 purposes, §3 A full round. First becomes current. `focus`: `{ work?: [conversion, requirement, flaw, notice], n?, modules? }`. |
| `/purposes/advance` | `{ leaves: place }` | `{ left, current, full_round?, told? }` | that purpose not current: `already: 'left'` | §3 A full round; past the last, the default purpose (all work, sends notices) |
| `/stop` | `{ stopped, words }` | `{ stop }` | equal | R26 |
| `/stop/scheduled` | `{ at: 'round' \| 'purpose' \| null, words }` | `{ scheduled }` | equal | R27 |
| `/slots` | `{ number }` | `{ number }` | equal | R8 |
| `/round` | `{ tranche, number, walks: [walk] }`, a walk `{ kind, clean, issue?, full?, outcome?, areas?, sessions?: [{ number, session, live, copy }] }`, one for each kind | the round | equal | §2 round: the walks open (their records as the walk commands keep them, §10) and whether each is without flaws (`clean`) |
| `/round/walk` | `{ walk }` | `{ walk }` | the round holds it | one walk's record replaced in place (or added), the others left; 409 with no round |
| `/scope` | `{ scope, requirements: [{ module, number }] }` | `{ scope, requirements }` | equal | §2 requirements: every requirement row replaced |
| `/records` | `{ key, data, base? }` | `{ key, seq }` | equal data: `{ already: 'equal', seq }` | §2 records; 409 `{ conflict, seq }` where `base` ≠ the record's seq |
| `/records/delete` | `{ key }` | `{ deleted }` | no row | §2 records (a handover, a standing note) |
| `/session` | `{ id, role, by? }` | `{ id, role, by }` | equal | §2 sessions (`walk`, `check` count in the slots) |
| `/session/archive` | `{ id }` | `{ archived, freed }` | no row | §3 Told: its notice rows wait again |
| `/report` | `{ module, text }` | `{ module }` | equal | §2 conversion reports |
| `/report/take` | `{ module }` | `{ module, text }` (deleted) | none: `text: null, already: 'taken'` | §2 conversion reports |
| `/write-lease` | `{ role }` | `{ go: true, hour, minute }` or `{ go: false, retryAt, waitMs }` | — | R38 |
| `/push-lease` | `{ slug: 'owner/repo', role }` | `{ go: true, at, granted, cap: 6, windowMs: 63200 }` or `{ go: false, retryAt, waitMs, cap, windowMs }` | — | R38 (left as today, §10; the owner's decision of 4 Dec, process/decisions/pacer.md): six in any 63.2 s per repository. A row of the write-leases table with its slug; deleted by the next push lease once older than 63.2 s. Not counted as a content write. |
| `/write-pool/reserve` | `{ role: 'arch', count }` | `{ reserve }` | equal | R38 |
| `/fill/rows` | `{ module, line?, uses: { put }, interface: { put } }` | `{ written }` | equal rows write nothing | §6 step 3. Current rows before a job's line. 409 once filled. |
| `/rows` | `{ module, line?, uses: { put, del: [key] }, interface: { put, del: [{ item, part }] } }` | `{ module, line, written }` | equal rows write nothing: `written: 0, already: 'equal'` | §3 "A version move that changes how the tool reads code": a module's current rows (`line` '') or an open job's branch rows (`line` = its pr) read again, as changes against GET /rows. Changes no commit, count, notice or other row. 404 for a module not in the list or a line that is not its open job's. |
| `/fill` | `{ commit, modules, merges?, merges_count?, jobs?, requirements?, flaws?, records?, sessions?, round?, purposes? (as /purposes), current?, stop?, scheduled?, slots? }` | `{ filled, modules, merges, full_round?, told? }` | — | §6 step 3; 409 for a store not empty. Sets the rows' commit last. Begins the full round if the purpose entered sends notices. |

## Reads (GET), calculated from the rows, storing nothing

| Route | Query | Answer | Design |
|---|---|---|---|
| `/module` | `name` | `{ name, place, state, converted, fails, question, frozen, requirements, flaws, notices, held, job, work_for }` | R2 (a module's state) |
| `/modules` | — | `{ modules: [as /module] }` | R2 |
| `/plan` | — | `{ stopped, purpose, round, frontier, slots, hand_out: [module], at_once: [module], check: [module], waiting: [...] }` | R2, 3, 5, 8, 9, 26; §3 Hand-out, Told. `at_once` (R9's second sentence, as today's round.mjs chooseNext): told modules with a job's work, no open job, not frozen or held, earlier than the latest running (open, not blocked) job, not already in `hand_out`; they start above the slot number and the 1.5 cap. `/job/open` checks no slot, so it takes them. |
| `/slots` | — | `{ number, running, jobs_working, jobs_ready, jobs_blocked, walks, checks, in_use, free }` | R8 |
| `/merge-check` | `pr` | `{ stop, notices, providers: [{ pr, module }], may }` | §3 Merge: the refusals (26, 19, 18) |
| `/merge-order` | — | `{ ready: [{ pr, module, place, notices, waits, stop, may }] }` earliest first | R18, R20 |
| `/job` | `pr` | the job's row and its module's notice rows | §3 Test, R44 |
| `/preflight` | `pr` | `{ changes: [{ item, part, was, now }], told: [told.mjs rows], told_jobs }` | §3 Push (a warning; new items left out; modules not yet converted left out, as at the merge) |
| `/owed` | — | `{ message, merge, questions, reports }` | §2 "what is owed" |
| `/happened` | `module?` | `{ merges, flaws }`; with `module`: `{ state, merges, why: { converted, requirements, flaws, notices (each with its merge) } }` | R45, R22, R46 |
| `/settings` | — | `{ stop, scheduled, slots, reserve, merges, commit, round, purposes: [{ place, name, kind, focus, condition, notices, current }], current }` | §2 settings, round, purposes |
| `/statuses` | — | `{ roles, slots, counts: { open_jobs, walk_sessions, check_sessions, ... } }` | what `tool/p4.mjs` liveFleet reads |
| `/dashboard` | — | `{ running, stop, scheduled, tranche, round, purpose, purposes, frontier, slots, jobs, next, check, modules, roles }` | R42-44 |
| `/users` | `module` | `{ module, users: [{ module, items }] }` from current rows | R45 "what depends on what" |
| `/rows` | `module, line?, after?` | `{ uses: [[key, digest]], interface: [[item, part, digest]], next }` | what a push or merge compares with: the rows held on that line only (a job's own branch rows; none before its first push). Digest: `rows.mjs digest`; uses: `uses.mjs entryDigest`. |
| `/uses` | `module, line?, after?` | `{ entries: [{ key, rows }], next }`: the line's own rows (none before a job's first push) | §3 Test: related tests from the branch rows |
| `/records` | `key?`, `versions=on?` | key → data; one `{ key, data, seq }`; or `{ records: key → { data, seq } }` | §2 records |
| `/reports` | — | `{ modules }` | §2 conversion reports |
| `/write-pool` | — | `{ hour, minute, reserve, by_role }` (content writes only) | R38 |
