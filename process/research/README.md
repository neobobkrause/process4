# PROCESS research: the index

PROCESS records research here before it proposes a change (design part 6 §7; its rule 3). Research is background,
not governing text (design part 5 §3): PROCESS reads this index in full and opens a file when a question needs it.
One short line per live thread; resolved one-offs are folded into a dated batch line, their outcomes in the decision
record (`process/decisions-index.md`) and their files still in `process/research/`. Keep it tight — **fold, do not
append**: a new note joins a live thread's line or a dated batch, it does not add a line of its own unless it opens a
new live thread.

## Live threads (open, or still referenced)

**A job's fetch line refused by the auto-mode classifier (4 Dec)** — `fetch-line-refusals-04dec.md`: three civicsmith jobs
(12:02–12:11Z) stopped at the fetch line, `[Undermining Oversight]`; the compound, assignment-led line matches no allow rule, so
every session's first act is classifier-judged. Options A (one `node process/p4-fetch.mjs` line + one allow rule, recommended),
B (four lines, four rules), C (no change) with the owner.

**ARCH's reading load and why it grows (4 Dec)** — `arch-reading-04dec/` (README first; a-anatomy, b-growth, c-effect): the owner's
deep dive. A start costs ARCH 34–48% of its handover budget (process texts ~57K tokens, product record + full state ~55–63K,
unbounded); 53% of its process texts are routine, 18% event-only, 29% others'/tool; +3,650 B/day, crosses 175,000 ~7 Dec;
reading is not the slowness; half the refreshes are version moves; the fill gauge lags (#53 auto-compacted). RESOLVED —
"Decision: O1, O2, O3 and O4" (4 Dec); dd4 entry. O1–O3 in PR 622, O4 (the restatement/history cleanup) beside it.

**A conversion blocked by its own module's pre-existing failing test (4 Dec)** — `conversion-own-flaw-04dec.md`: ARCH #53 (via
coordinator #30): reading-pipeline's conversion fails a pre-existing memory test the conversions-only purpose won't take; the
purpose cannot complete, and the closed job can be re-handed out. Options A (fix within the purpose, like 3 Dec's Decision A),
B (defer with a record), C (no change) with the owner.

**The control panel shows stale figures (4 Dec)** — `panel-staleness-04dec.md`: the owner's screenshot (slots 0/0, 0 working)
while the store read 8 slots, 6 in use. The page is a static render the coordinator re-publishes; #27's render was never refreshed
by #28/#29. Its "synced Ns ago" counts from page load, not the render (false freshness); the anomaly tile counts ~590 imported
jobs with no session as "merged, not archived". Coordinator reminded; options (stale-age marking; anomaly scope) with the owner.

**The version warning moved restarted jobs backward (4 Dec)** — `version-warning-backward-04dec.md`: ARCH #53 (via coordinator
#30): seven jobs restarted on pre-move branches followed the print onto their branch's older c79fe32 (the no-op tool). The print
compared with the working tree's process.json. FIXED: compare with the tranche branch's, never tell a session to move itself; dd4 folded.

**The store kept a job blocked after its blocker merged (4 Dec)** — `store-block-ends-04dec.md`: ARCH #53 (via coordinator #30):
12 civicsmith conversions refused merge "blocked by" though their blockers had merged. The reducer ended a block only on
job.unblocked; the design/GitHub path end it when each blocker merges after the block. FIXED (tool fault, PROCESS authority):
`endBlocks` on job.merged, REDUCER_VERSION 7 (refold ends the 12 at once); server-side, no version move.

**The pacer redesign — flex to actual load (4 Dec)** — `pacer-redesign-04dec.md`: the owner asked to fix the pacer's
divide-by-peak-concurrency (the coordinator's ~6-min push wait). DONE on his "Decision: … fix the github limit enforcement" (A+B):
A flexes the backstopped per-minute limits to the live fleet; B is a push lease in the state service (6 per 63.2 s per repository,
the 95% margin). PR 615, main 33d6282; p4-state deployed. civicsmith takes it with its next move (queued for the end of round 1).

**civicsmith's restart friction (4 Dec)** — `restart-friction-04dec.md`: the owner asked PROCESS to work through the roles'
transcripts. F1: the `P4_ROLE=… node …p4.mjs` allow rules NEVER match (the harness strips only known-safe env assignments
before an allow rule; every p4 line runs on the classifier) — options A `--role` in the command, B A + a fixed copy path,
C no change. F2: a service record could not return to an earlier value (A→B→A folded into a duplicate; civicsmith's lift
"wrote" but stayed stopped) — FIXED (#56, PROCESS authority). F3 `$HOME` makes a role's reading fail silently; F5 tool
output/help (PROCESS); F6 pacing while stopped; F7 unclear texts/stale records; F8 harness. Options with the owner.

**The account switch of 3 Dec (PROCESS #56)** — `account-switch-03dec.md`: measured on the first real switch — the
environment's settings carry over by its setup script (no change needed); a new-account session can NOT see or archive an
old-account one ("not found"; build text 6 §7 item 2); the state service's key does NOT carry over (the store answers 401 from
the new environment; civicsmith's bring-up needs it). Store key: **B taken** (keys rotated, writer key saved, verified). The slow
post-switch version move: restarted ARCH #46 refused its own starting text, reading the classifier clause as coaching to evade a
safety check — **RESOLVED, "Decision: A, but fold the change in" (4 Dec):** the clause cut from all eight starting texts, folded
into dd4's classifier entry. Findings FOLDED into build text 6 §2/§3/§4/§7, design 7b §3 and dd1's accounts entry on his "Decision: add them to the account switch notes" (3 Dec).

**Two civicsmith faults (3 Dec)** — `civicsmith-faults-03dec.md`: **(2) host description gaps — FIXED (#56):** `node:util`
(promisify and its pure kin `in`; deprecate/parseArgs `out`) and `NodeTestContext`'s hooks/signal described and classified
(host.d.ts, facilities-build.mjs, facilities.json; host-gaps test; test:fast 489). **(1) a job on an older tool** — an ARCH
miss at a version move (ARCH rule 6 already requires bringing open jobs onto the new version), not a tool fault. **RESOLVED —
"Decision: As recommended" (3 Dec, option 2). BUILT (#56):** `p4` prints a warning when the running copy's commit differs from
process.json's (`versionWarning`, config.mjs; silent on GitHub's machines); dd4.

**The Auto-mode classifier refusals** — `classifier-refusals-03dec.md`: the owner (3 Dec) — GitHub refusals now hit JOBS
(subresources #5), "constantly" after a month clear; work at risk; find the root cause, don't guess. PROVEN from transcripts:
it is the **Claude Code auto-mode classifier** (`reason_type: classifier`, `refused_by: auto_mode`, `remedy: allow_rule`),
Auto-mode-only, reading process4's node-indirection (`node tool/p4.mjs` routing GitHub so direct gh/git can be denied) as
`[Undermining Oversight]`; a matching allow rule short-circuits it (my `state write` passed where #53's identical write was
refused). PR 596 fixes PROCESS-here only (wrong repo/role/command-shape for jobs). subresources #5's c558fc13 (half a
conversion) is only in its container — rescue = switch that session Auto→Accept-edits and push. Options to the owner (rule 1):
**A (recommended)** allow rules per product repo, per role, matching the real invocation + standalone-p4 convention +
create_session allow; **B** roles out of Auto (reintroduces prompts); **C** no change (work keeps stalling). Likely-not-proven:
the CLI 2.1.334→2.1.335 bump as the "why now". Surfaced in chat + on the standing page; awaiting his marked word on A and his
hand on the rescue.

**The conversions-only charter vs. provider work a conversion waits on** — `charter-provider-work-03dec.md`: ARCH #43 (via
coordinator #23, 3 Dec) — under a conversions-only charter `charterAllows` (tool/lib/round.mjs:282) hands out only conversion
(and told/notice) kind, so a provider CORRECTION a blocked conversion waits on (docprofile→legistar-reader) is never dispatched;
the purpose's completion needs that conversion, `scope widen` is the wrong axis, and ARCH can't `plan advance` (condition unmet) —
a deadlock for that chain, non-blocking to other work. Intentional on both sides (design part 2 §3; R10.1/R10.2), so a design
question, not a snap fix. Preliminary options: 1 no change (ARCH advances the purpose early); 2 narrow charterAllows loosening for
a waited-on provider job (needs a reliable "waits-on" read; owner's word); 3 a build-plan provider-fix phase. OWNER INPUT (3 Dec,
#55): he weighed deferring the blocked jobs to a later round, keeping their work and freeing their slots. VERIFIED: blocked jobs
already DON'T hold slots (holdsSlot, views.mjs:5; live 6 in use of 8, 4 blocked excluded) and their work is preserved on the PR
branch (contingent on matter B); side effect: they read as open_no_session. CRUX is purpose-completion, not slots/work: "convert
every module" can't complete with 4 unconverted, so ARCH can't plan-advance. Two strategies put to him: **A** fix now (loosen
charterAllows); **Defer** add a later provider-fix purpose + a complete-with-deferrals rule. **RESOLVED — "Decision: A"
(3 Dec).** BUILT (#55): providersBlockingConversion + loosened charterAllows (round.mjs) so next-job dispatches a provider
correction a blocked in-scope conversion waits on; widens only, auto-closing; folded design part 2 §3 + dd4. civicsmith picks
it up on its version move.

**The job-commit gap** — `job-commit-gap-03dec.md`: provenance-routes #2 / PR 1913 (civicsmith, via coordinator #23, 3 Dec),
#54's queued matter B. PROVEN from the code: `p4 push` pushes `HEAD` only (commands.mjs:194) and `writeUsesFiles` commits
**only the uses files** from the committed tree (usescmd.mjs:163,179-180), so a job's uncommitted working-tree source/test
edits are silently never pushed — work-loss if the container is reclaimed. `job.md` never tells a job to `git commit` first
(rule 5/2). Role-agnostic (also lane/coordinator/arch). Auto-commit is unsafe (would sweep built files, rule 10). Options to
the owner (rule 1): **(i)** a `job.md` instruction to `git commit` edits before `p4 push` (starting-text, his marked word);
**(ii)** a `p4 push` WARNING when tracked working-tree files have uncommitted changes the push won't carry (a print, not a
gate — PROCESS authority, rule 2); **(iii)** no change. RECOMMEND (i)+(ii). **RESOLVED — "Decision: build the job-commit fix"
(3 Dec).** BUILT (#55): (i) job.md commits-before-push instruction; (ii) a p4 push warning on uncommitted tracked changes
(warnUncommitted, commands.mjs); folded job.md + dd4. civicsmith's jobs pick it up on its version move. Non-blocking.

**The tool attributes a host global to a node_modules .d.ts** — `node-modules-dts-global-03dec.md`: pdf-pixels #8 (civicsmith
PR 1905, via coordinator #23, 3 Dec) — `p4 check pdf-pixels` raises 63 false order faults because the means/uses reader reads
esbuild's `pdf-worker/node_modules/esbuild/lib/main.d.ts` (`declare global { interface URL {} }`) as pdf-worker declaring the
host global `URL`, so every plain `new URL(...)` looks like a use of pdf-worker (later in order). **FIXED (#54):**
`moduleOfFile` (model.mjs) now returns null for any `node_modules/`/`.git/` path, mirroring `walk()`'s exclusion, so a package
`.d.ts` under `<module>/node_modules` is no longer attributed to the module (test:fast 482 + new tool/test/model.test.mjs).
NON-BLOCKING (pdf-pixels was recorded blocked).

**The reader's walks loop on a cyclic directory symlink** — `symlink-walk-cycle-03dec.md`: pdf-reader #8 (civicsmith, 3 Dec) —
`p4 check` overflowed the stack in `model.mjs` `walk` on a worktree whose `node_modules` symlinked back into the checkout; the
container filesystem reports the symlink as a real directory through readdir, so the walk descends into the cycle. **FIXED (#54):**
a real-path cycle guard in `model.mjs` `walk` (enter each real directory once, whatever the filesystem reports the entry kind as)
+ `otherFiles` (refs.mjs) `statSync`→`lstatSync` so it never follows a symlink. Could NOT be reproduced locally (this FS reports
the symlink correctly); guard is correct-by-construction; `tool/test/symlink-walk.test.mjs` + test:fast 484 green. NON-BLOCKING.

**The control panel's configure-half (the one-click switch)** — `configure-half-03dec.md`: the owner's "get going on the one-click
control panel" (3 Dec), building on his "Decision: B now, then a true one-click switch as part of the configure-half design"
(2 Dec). The crux: the permission checker refuses a relayed standing-note write, so a click must become his OWN authenticated
marked word, not a page's say-so. Options to him (rule 1): **A** no change (surface-and-type, already built); **B (recommended)**
authenticate by his claude.ai identity on his owner-only panel — a click delivers his instruction through the panel's authenticated
owner→session channel (the artifact comment/wake already proven), and the coordinator writes it; no new secret, no forgeable
page→store write; binary controls (halt/lift/round-stop/slot) first, free-text purpose edits later; **C** an owner-held store key
(literal direct write) — no safe custody path here (the proxy injects session keys, not the browser's), so not recommended.
He ruled **"Decision: B, authenticate"** (3 Dec). **#51 BUILT the client side:** the channel is the `user` (`isOwner`) + `comments`
(`create`, acting as the viewer under consent — claude.ai attributes the comment to the owner, unforgeable) capabilities; each
binary control gained a null-safe "Send as my instruction" button layered on surface-and-type (`tool/lib/panel.mjs`), tested by a
self-skipping Playwright harness (R5.5, `panel-oneclick.test.mjs`). Also fixed a bug the browser test caught — the `#editModal`
overlay (author `display:` beat UA `[hidden]`) was intercepting every click; `[hidden]{display:none!important}`. **#51/#52
ACTIVATED** the coordinator side (declare `{user,comments}`, watch, act on an owner-authored control comment, never a relay;
`starting_texts/coordinator.md`). **#53 INSTANT-WAKE** (his "Decision: build the instant-wake (sendToClaude) fix", 3 Dec): a
`create` page comment does NOT wake, so while development is stopped a control — above all Lift the stop — sat unseen until the next
poll (measured on civicsmith #23); the one-click now sends via `sendToClaude` (post + wake), `create` the no-wake fallback, and the
coordinator keeps the panel watched so the wake lands. UNPROVEN until live: that the `sendToClaude` wake lands on the running
coordinator, and the checker accepts the woken write (like part 3 §6).

**The records-check gate** — `records-check-gate-02dec.md`: **NOW EVERY SUITE (4 Dec)** on the owner's "Decision: GitHub always checks test results and never reruns tests that have already passed": `p4 self-test` runs each needed suite once and records it; `tool-tests` re-runs none (dd3 entry rewritten). History: the owner's "Decision: develop a
records-check gate for suites over 3 minutes; keep re-running suites at or under 3 minutes" (2 Dec). Extend the proven product
result-check model (tests run once in the session; the required check reads a SHA-bound record via `run verdict`, build text 1
§5) to the process's **own** `tool-tests` gate: a suite over 3 minutes (today, the ~2-min notice-proof plus overhead) is
certified by a tool-written SHA-bound self-test record the gate reads; suites at or under 3 minutes keep re-running on the clean
machine (cheap, dependency-sensitive). The note has the design, the trust posture (SHA binding, tool authorship) and the folds. **BUILT (#48) as ready-but-dormant
infrastructure** (the owner's "Decision: A, as recommended"), comment-based: `p4 self-test` runs a suite once and writes the
SHA-named record comment (`<!-- process4-self-test-record -->`); `p4 self-test verdict`, on GitHub's machines, reads it (with
`pull-requests: read`, allowed by the narrow CLAUDE.md relaxation the owner merged, PR 576) and passes where the record is for the
head and says it passed. **Dormant today:** the dogfood measured the notice proof — the only candidate — at ~57s, under the
3-minute line, so by the owner's rule every suite re-runs on the clean machine; the gate activates (the workflow's `RECORDS_CHECK`
+ `p4 self-test`) when a suite grows past three minutes. Folded into build text 1 §6, 5 §5, design part 6 §5, the decision record;
tested in `tool/test/selftest.test.mjs`.

**The round boundary and the scheduled round-stop switch** — `round-stop-switch-02dec.md`: the owner's "Decision: B now, then a
true one-click switch as part of the configure-half design" (2 Dec). **B built** (#48): `round open` makes the round a
tool-stamped boundary (`since` + number, no owner approval; R4.4 exact), and the owner can schedule his stop to a round's end
via a `stop-after-round` standing note, armed at the boundary by `round open`/`next-job`, set from a surface-and-type panel
switch (design part 4 §10, build text 5 §3). **C — a true one-click switch — is deferred** to the configure-half design
(`control-panel-01dec.md`: how a panel click becomes the owner's authenticated marked word), which also upgrades the
halt/resume/slot controls.

**The verification discipline (option B)** — Process4 applies its own rigor to itself (the owner's "Decision: enact option B",
2 Dec). The living register is `process/requirements-register.md` (per area, what the process must guarantee + status); the
catch-up audit that opened it is `verification-discipline-02dec.md` (evidence by file:line). #47 landed R4.1 (dashboard honest
under a stop) and R6.2/R9.1 (ARCH owns the build-plan/session-feed commands); #48 landed the dashboard-honesty wave (R4.3/R4.4/
R4.5/R5.1/R5.3), the round boundary + scheduled round-stop, and the records-check gate (dormant). #49 closed **R7.1 on the service
path** — a drop pull request's merge now mirrors `tranche.dropped` and the reducer reverts converted-state to only conversions
merged since the drop (mirrors the GitHub hasConverted rule), so the live store is no longer wrong after a drop until a reconcile.
REMAINING (in the register, severity-ranked): R2.4/R4.3 import anomaly boundary; R7.2 completion signal (ARCH judges by design);
R8.4 retest-order (measure at the refactor round); R10.1/R10.2 dead branches + scope reconciliation (likely owner design
questions, not removal); R5.5 configure-half client-JS tests; the R2.1/R6.3/R11.1 encoding tests; R1.3 records refold; the fuller
R3.1 cut-over fold into a build text.

**The administrator tool / records store** — civicsmith's critical path; the keystone (Rule 4, the write-budget live
pool and general test-selection all ride on it):
- `trial-launch-01dec.md`: the launch path for the records-store trial on process3-probes (pure build A–D done) — the
  owner's acts (token permissions, approvals merge, env host, process3-probes-on-biocloudflare, ROOT start) with
  PROCESS's deploy/wire between; token scope and start-vs-bundle decided; the open items. Surfaced on the owner's page.
- `admin-tool-design-30nov.md`: the concrete load-bearing design (function set; the Cloudflare store — one-writer DO,
  idempotency, derived owed acts, the `state.mjs` seam; fail-safe binding; build stages A–D; open items). Grounded in
  `admin-tool-27nov/h-architecture.md` and the prototype (`admin-tool-27nov/prototype/`, 20/20 tests).
- `admin-tool-27nov/`: the whole-design study (parts A–C, synthesis D; 18 items; options 0/T1/T2). Read `state.md` first.
- `admin-tool-architecture-30nov.md`: the architecture finalisation (the five Claude shortcomings; T1 / in-between /
  full-T2 mapping; in-between capable design recommended).
- `cloudflare-account-check-30nov.md`: the account read (`Biocloudflare@…`, paid; ≥8 SQLite DOs, 9 R2 buckets;
  good-citizen footprint; the injected token has broad READ but its Workers/R2 **EDIT (deploy) scope is UNVERIFIED** — the
  "read-scoped" wording was inferred from a subscriptions/D1 auth error, which deploy-capable tokens also lack, so it does
  NOT prove edit is absent). Facts as of 30 Nov; re-read before relying.
- `control-panel-01dec.md`: the owner's widget set for the development **control panel** (the dashboard D1): running/halted,
  status (product, tranche/round, slots, jobs run/left, round purpose, focus), purpose/focus management. The display half rides
  with Stages B/D; the "configure" half (how a page action becomes his authenticated marked word) is a small design piece to
  put to him before any write control is built.
- `governing-documents-design-30nov.md`: the **second facet** — the tool as the only way to change the governing documents
  (design, decision record, build/starting texts; configurable per repo), map-based (elevates the existing indexes),
  fold-not-append, **git-resident, not Cloudflare**. The gate (stage C) crosses rule 2 and needs the owner's word, like
  A5/C3. Grounds: experiment-conclusion §3, scale-thread. Owner confirmed the direction 30 Nov.
- `merge-gate-uses-source-01dec.md`: a latent service-merge-gate gap — `import`/`reconcile` set module `uses` from the
  entry's ignored field (empty), so the gate found no providers (wrong early merges). Fixed (#37): import/reconcile read real
  direct providers from the tree, reconcile refreshes the list, and a push live-refreshes a module's head uses. Part B
  (head-freshness emit) verify at the trial; transitive-vs-direct over-hold noted (safe).

**The drop/converted fault** (civicsmith t3 drop, 2 Dec) — `drop-converted-fault-02dec.md`: after a tranche drop the tool
still counted dropped-tranche conversions as converted (code reverted, uses file deleted), so `next-job` skipped reverted
modules and notices went out as if converted (design part 3 §5). **FIXED** (#44, PR 552, `bf6551b`): PR 540's uses-file fix
was **ineffective** — the `drop/*` PR was job-filtered out of the pull-request list before `hasConverted` saw it, so the drop
was never detected. The real fix reads the drop from the FULL list (`dropMergedAt`) and, after a drop, counts a module
converted only where a conversion-kind PR merged since the drop (`merged_at > dropAt`); uses-file presence is not consulted
(ARCH #38's catch: a uses file can land after a drop from a non-conversion source — journey-check's did). test:fast 444,
notice-proof 10/10. civicsmith picks it up by **re-moving to the fixed version** (owner's word).

**The over-broad stop gate** (civicsmith, 2 Dec) — `stop-gate-over-broad-02dec.md`: `merge`'s A5 `stopGate` refused EVERY
merge while the owner's stop stood, not only a job's (measured: coordinator #19's `p4 merge 1878`, the record of the owner's
"stop development", refused on 0339eb19). So while stopped the tool could not record the owner's stop, nor land the version-
move/state-config merges — the dashboard cut-over "all while stopped" could not run. Against design part 4 §10 (stop
"interrupts each job") and part 6 §7 (an update's merges land while stopped). **FIXED** (PROCESS #45): `merge` gates only a
JOB PR; a non-job merge (record, config, version move) is administration, not development, and proceeds while stopped.
`open`/`next-job`/`walk` unchanged. test:fast 447, stopgate split job-gated/non-job-ungated. PROCESS authority (corrects a
broken tool). civicsmith moves to the new tip to pick it up (also carries PR 560/562).

**The import/reconcile scale fault** (civicsmith dashboard cut-over, 2 Dec) — `import-scale-02dec.md`: `p4 state import`
(ROOT's one-time store bootstrap) and `reconcile` crawl at scale (civicsmith's first import ran ~26 min without finishing,
stopped twice, idempotent). Not rate-limiting — ~N serial GitHub reads at ROOT's ~22/min share. Two bottlenecks: (1)
`jobFactEvents` read comments for EVERY job PR — **FIXED** (PROCESS #45): read comments only for OPEN job PRs; terminal PRs'
facts come from the PR object (converted-state via `module.declared` and merged/closed counts preserved; test:fast 448). (2)
converted-state (`readView`→`mergedKinds`) reads N(merged) kinds, cold on a fresh ROOT container — inherent, caches after;
**measured not guessed**, with a lever (let the one-time bootstrap use a larger read share while stopped) held in reserve.
Deployment: ROOT runs the fixed import from a fresh clone of the new tip; civicsmith stays pinned to a54a19e (no second move).

**The coordinator-panel/store fault** (civicsmith, 2 Dec) — `coordinator-panel-store-fault-02dec.md`: the coordinator's
control-panel act (PR 528) ran `p4 dashboard --html` unconditionally, which exits 1 for a product with no state service
(the store is optional per product). Fix built: keep the panel only where `process.json` names `state`, else keep the page
by hand (rule 5). `starting_texts/` → needs the owner's marked word to merge. Also records: the halt is a per-product `stop`
record and the version move does not clear it (the owner's 2 Dec question) — resume came from the instruction's "resume".

**Branch reuse after a drop** (civicsmith t4, 2 Dec) — `branch-reuse-after-drop-02dec.md`: after a drop, surviving
`job/<module>.<n>` branches made next-job (numbering from the view's now-gone pull requests) hand out a used number, and
`branch` silently reused the stale branch (job/test-support.7, 465 commits back, dropped code). **FIXED** (PROCESS #43): a
`freshJobName` helper skips any number an origin branch already holds, so a job always starts fresh from the tranche tip
(both next-job paths; 443 tests green). Chose the naming fix over a `branch` topological staleness guard (behind-but-valid
retry and stale-dropped branch are topologically indistinguishable; `merge`/ARCH diff-check is the content backstop). Keep
ARCH's diff-check until civicsmith re-moves. PROCESS authority; mine to merge.

**Notice over-telling** (civicsmith court-citations #4, confirmed on 69cb208a, 2 Dec) — `notice-over-telling-02dec.md`:
a `^` (outside-standard) place was told of **every earlier module** whenever `transitiveReach` returned `cannot` — tripped by
ordinary **test** machinery anywhere in the closure (a test spawning the module's own worker by a variable path, importing a
built output/data file, or re-importing itself). This contradicts the owner's approved Group 1 fold ("`^` reaches only
transitive providers, not every earlier module; `*` only for an unresolved computed import"), so a bug (completes the fold),
PROCESS authority. **FIXED** (#43): dropped the `reachCannot` broadening of `^` places — a `^` place reaches only its readable
transitive providers (code **and** tests' clean imports), only a genuine `*` place stays broad. A wrong first try (code-only
reach) under-told reports (its test cleanly uses bookings) and was reverted; the notice-proof gate caught it. Validated vs
needs.json: toldWithoutNeed 629→540 (−89, all `meter`'s over-tells), **neededAndMissed stays 0**, meter still told where
needed (6 cases); fast suite 443 green, notice-proof 10/10. civicsmith collects it on its final re-move. The 2b point-3
breadth question is moot for this cause.

**Scale** — `scale-thread-29nov.md`: the scale synthesis (the scale invariant; Class A externalise-and-slice vs Class B
genuine-global-ripple; decision-folding and single-home). Read first for scale work.

**The build plan of purposes** — `build-plan-purposes-27nov.md`: an ordered sequence of purposes, each with a
completion condition, the tool advancing (option B recommended). Open with the owner.

**General test-selection** — `test-selection-30nov.md`: build "run only affected tests" (tests declare their deps incl.
runtime data, fail-safe) with the tool work; subsumes the PR-450 required-run carve-out.

**ARCH reading set over the max** — `reading-set-arch-over-01dec.md`: the C3 sizes report caught ARCH's always-read set at
178,441 B, over the 175,000 max (organic design growth, no single revertible bloat). A full worker scan found the texts tight
(~174 B safely trimmable vs 3,071 needed), so the fix is structural — read build/02c (the coding standard, "a reference") when
needed, not always. **APPLIED** (`reading-sets.json` arch note); arch now 161,055 (92%). The reference precedent feeds the next
thread.

**The handoff set vs. read-as-needed, given the admin tool** — `reading-handoff-admin-tool-01dec.md`: the owner asked (1 Dec)
whether the admin tool's impact on what is read in full at start vs. referred as needed was fully considered. Part decided
(record behind the tool, query-served; the governing text a role *follows* not sliced — "doesn't smell right"; ARCH's 02c as a
reference). The gap: the store/dashboard removing live state from the initial handoff and the handover records, and **PROCESS's
own read-in-full set at 99%** (reads all of design/) vs. the coming design fold. **Options ready, surfaced to the owner
1 Dec:** A no change; **B (recommended)** whole-file reference-reading on demand via the map (bounded always-read core +
reference set; new canon lands in the reference set; the sizes gate measures the core — the ongoing scale-control means;
not the slicing he set aside), **B2** PROCESS also moves to core+reference; C discipline-only. His marked word (changes
design part 5). The admin-tool fold should be written the chosen way. Also specifies **preparing any canon for
the change** (one home per subject, whole-file units under the max, the map, length headers, a per-role
core/reference split, "know when to pull" pointers, the folding gate) — process4's is most ready; a product's
is a one-time fold/split pass that fits onboarding. Non-blocking.

**The over-conservative-rules fold** (COMPLETE, merged) — `conservative-rules-implications-29nov.md`: the researched
implications behind the fold (grounds; supersedes the raw audit `conservative-rules-audit-29nov.md`).

**The notice-narrowing gate** — `precision-26nov/`: who-is-told measured; the real gate for any notice narrowing is
`measure.mjs` against `needs.json` (the notice-proof alone is necessary, not sufficient). `uses-metadata-25nov/`: the
coding standard's design and proofs ("Decision: C, the full standard, with the first pass of 8").

**Bulk reads yield to a role's writes** (civicsmith cut-over, 2 Dec) — `pacer-write-yield-02dec.md`: a bulk `state import`/
`reconcile`'s serial reads filled ROOT's per-minute REST-points share and starved ROOT's own writes (handover sat ~6 min; not
a GitHub limit — primary idle). **BUILT** (PROCESS #45, owner's request) and **MERGED** (#49, rebased onto main past PR 566): a
`setBulk` flag in `pace.mjs` makes bulk-op reads reserve `POINTS_WRITE_RESERVE` (5) points so a write always fits; writes and
ordinary reads keep the full share; `importState`/`reconcileState` wrap in setBulk(true)/finally (as thin wrappers over
`doImportState`/`doReconcileState`, so main's writer-key 403 fallback body is untouched). test:fast green. Distinct from the
import read-reduction (PR 566). The separate "bulk uses more idle budget while stopped" lever was considered, not built.

## Resolved (folded; outcomes in the decision record, files kept in `process/research/`)

- **3 Dec** — the service `next()` vs. the GitHub selector (`service-next-and-scope-03dec.md`): the owner's "Decision: Reuse the
  proven picker over the store records" (3 Dec). SHIPPED #50 (PR 584, worker v6): the service next-job reuses the proven
  chooseNext/workOf over the stored records with the charter as an orthogonal kind-filter; the dead event parallel (work.*,
  merge.refused; waiting/offered/refusals) is removed (R10.1) and the round-record scope is the one scope axis (R10.2); refactor/
  default rounds now work on the service backend. Outcome in the decision record (the tranche-opens entry, dd1) and the register
  (R10.1/R10.2 MET).
- **3 Dec** — onboarding clean store bring-up/import (`onboarding-store-import-02dec.md`): the import-key choice (exact vs.
  approximate historical times) and the fresh-store-vs-retrofit distinction, folded into design part 6 §8 on the owner's
  "Decision: C" (3 Dec, his standing page) — the decision-relevant parts now; the per-product deploy mechanics stay in
  research/the build text until the records-store trial proves them (option B, after the trial). Outcome in the decision record
  (the state-service bring-up entry, dd3). The staged `work/onboarding-*` branches are superseded by the fold on current main.
- **2 Dec** — the Worker/Durable-Object platform cluster (`civicsmith-worker-tool-gaps-02dec.md`) is COMPLETE on the owner's
  "Decision: A, B, C and D": A/B/C and node:sqlite-D in PR 543 (#42), and the workerd `ctx.storage.sql` own-table part of D
  (PR 543's backlog item 1) in PR 555 (#44) — all tool-only, no new coding-standard rule text. Civicsmith clears its
  Worker own-storage holds on its re-move. See that file for the residual (for-of/`String()` not traced, matching node:sqlite).
- **30 Nov** — required-run scoping as a one-slow-test carve-out (`test-selection-30nov.md`, above). The fold/map experiment
  (`fold-experiment-30nov/`, `experiment-conclusion-30nov.md` first) — A1+A2 COMPLETE: the design is at its folded floor
  (~1–2 KB recoverable of 143 KB); the real redundancy/staleness lives in the decision record's and glossary's restatement
  engines; A3 skipped, the current design kept authoritative, the defect fixes applied (PR 466, by #29). Its conclusion §3
  feeds the records-store governing-document facet (the admin-tool live thread, above).
- **27 Nov** — status-from-the-system; sizes/handovers/goals; t3 turned conversions→fixes (X/Y); reading-sets over the
  maximum; symbol/member names (office-readers #15); GitHub limits across the account ("Decision: K1–K5"); job-reading
  trim ("Decision: C & D"); trial of who-is-told on process3-probes.
- **26 Nov** — who-is-told made load-bearing and narrowed: "only a change of stated types or bounds tells"; "a
  conversion's merge tells no one"; several tool-reading corrections; GitHub-limit safeguards (G1/G2); uses-file
  versioning; facility-name fault; no-code module (civicsmith `documents`); first-pass figures; ROOT lineage/depth
  ("Decision: D").
- **25 Nov** — the tidy study; idle-compaction off ("Instruction"); the uses-metadata/coding-standard design; many
  notice/who-is-told iterations (same-name entries, narrowing decisions 2 & 3, test-on-stale-branch,
  merges-held-for-notify, ready-on-ready-PR, not-followed-told-everything); waiting-work/record sizing; depth-limit
  watcher.
- **24 Nov** — the update plan ("Decision: the update plan as laid out"); dropped-tranche route ("Decision: C");
  move-with-new-workflow ("Decision: B"); probes update trial; refactor-plan check.
- **23 Nov** — the 23 Nov change group → folded into the 24 Nov update plan; held-requirements scope ("Decision: D");
  notify memory/size fixes; job-branch-name collision; the no-repository-secrets rule dropped; several not-yet-owner
  options (long modules, module uses, draft-run-passes, notice-reason size, class-member bound).
- **22 Nov** — check on real code ("Decision: 3B"); the onboarding lane; lanes-record-before-start; fetch-copy
  read-only drop; reading-set index; refresh-at-every-pause → the fill level decides; tests referring to later modules.
- **20–21 Nov** — the Process4-repo approvals draft (as landed) and the civicsmith-copy approvals draft; civicsmith
  lane points; coordinator-cannot-read-process-liveness ("Decision: C"); design-history separation; owner-acts-without-
  files; session-naming standard; tranche-unrelated-to-main ("Decision: C"); first-approvals-in-existing-product.
- **19 Nov** — the trial's faults and fixes (round-4; cross-repo messaging re-attempt; PROCESS refresh → the owner
  starts PROCESS; move-to-latest-version; verification sweep; detached-checkout and gh-in-command fixes).
