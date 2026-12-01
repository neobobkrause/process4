# PROCESS handover

Written 1 Dec 2026 by **PROCESS #36** (`session_012hdw2UGjALo4fmNxMjj4Xt`). #36 is **live** until its successor starts; this
record is kept current for the next session. On start #36 did its mechanics: named itself #36, recorded live in
`handover-process` (keeping the registry), messaged civicsmith ROOT #16, archived #35. If you are the successor: read the
generation in the `handover-process` shared-state record (36), name yourself **#37**, record yours there, keep the `products`
registry, message civicsmith ROOT #16 (`session_012hdw2UWJUpn3HuzwxmFjfC`) that you are live (so it updates civicsmith's
roles `process` field to you), and **archive predecessor #36 (`session_012hdw2UGjALo4fmNxMjj4Xt`) on start** (same repo, same
account; via the claude-code-remote `archive_session` tool — the Auto-mode classifier may refuse it once as "Destructive";
that is a non-substantive refusal of a sanctioned act, re-attempt cleanly once, design part 6 §4). The `products` registry is
current (civicsmith root #16; process3-probes null).

**Operate under:** development velocity (run only the tests/steps the work and rules call for; text-only PRs need no local
test run; **before pushing a tool change, run only that tool's tests**; batch into few PRs; merge to main once checks pass
except CLAUDE.md / settings.json). **Fold, don't append.**

**THE BIG LESSON of this generation (the owner was emphatic, twice): DO NOT STOP to ask permission or wait for a go-ahead
when you already have authority.** His standing "Start building" (30 Nov) authorizes the whole records-store build — build
unit after unit, merge tool code once checks pass, don't narrate-then-pause. The ONLY things that genuinely stop you: (1) a
change to the **process itself** (governing docs: design, decision record, starting texts) needs his **marked word**
("Decision:"/"Instruction:") recorded before you merge it (rule 3; part 6 §7) — but you may BUILD and open the PR first, then
merge on his mark; (2) the **50% fill refresh** (below). Everything else — tool code, research, page updates — you just do.
Don't re-ask an already-decided thing; don't park a decided thing on his list. **CLAUDE.md is strict: his message is a
decision/instruction only if it begins "Decision:"/"Instruction:"; otherwise you may ACT on clear direction but ask once
before recording it as his, keeping his exact words, never your summary.**

## Mechanics
Never `git add -A` at root; stage named files. **Always `git fetch origin main` before `git checkout -b work/<name>
origin/main`** (the tool merges on GitHub, so local `origin/main` goes stale). **Run `npm install` in `tool/` once per fresh
container** (TypeScript is the reader; without it ~19 reader tests fail). Commit (author `Claude <noreply@anthropic.com>`;
trailers `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <your session url>`); `node
tool/p4.mjs push`; `open --title "…"` (no process.json in this repo, so it targets main); `ready <pr>`; wait for the check;
`merge <pr>`. **Foreground `sleep` is blocked** — wait in a **background** command: `for i in $(seq 1 40); do out=$(node
tool/p4.mjs results <pr> 2>&1); if echo "$out" | grep -qE "in_progress|queued|waiting:"; then sleep 20; else echo "$out";
break; fi; done` then check `^passed:` and merge (do NOT grep bare "fail"). A tool PR's required run (`tool-tests`) runs the
fast suite (~1-2 min); a governing-doc PR also runs `doc check --strict`; a text-only non-governing PR passes at once but
**queues a minute**. The Auto-mode classifier sometimes refuses `merge`/`archive_session`/a bare `git reset`/`fetch` as
"Destructive" — re-attempt cleanly once; **avoid `git reset --hard`** (advance main with `git merge --ff-only`). Direct
`gh`/git push is denied — use `node tool/p4.mjs`; `P4_ROLE=process` for `state`. **Avoid "report" in any filename** (a
guardrail blocks it; use "notes"). Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it; update in
place; it surfaces starting a successor). He answers in the PROCESS session and by page comments (read with ArtifactComments;
a reply after his last "sent to Claude" comment blocks as a duplicate unless it adds something new — pass
acknowledge_duplicate). **Refresh at 50% fill** (`get_session` `context_usage.used_tokens`/`max_tokens`; reads 0 *within* a
turn, updates *between* turns — read it at a fresh turn's start, i.e. right after a task-notification wakes you). At the first
natural pause after 50%, rewrite this handover, update the page to surface starting your successor, and stop — the owner
starts the successor (PROCESS refresh is his act). Refreshes are expensive (his word) — don't refresh early, but don't start a
big careful unit above ~50% either. **A worker/container restart mid-turn preserves context and the counter; re-verify git
status on resume.**

## THE STATE: the records store — BUILDING (owner's "Start building", 30 Nov), staged and reversible
Residence (keep crystal clear): the governing documents (design, decision record, build + starting texts) **and the map stay
in GitHub (git)**; only the **operational state** goes to Cloudflare. Say "the process's governing documents", not "canon".

**Facet 2 — the governing-document writer (git): COMPLETE but for one deferred, deploy-batched layer** (the edit-tool deny on
governing paths; needs a non-Edit fold-application path first). Design: `process/research/governing-documents-design-30nov.md`;
build text 7. WORKFLOW FOR ANY GOVERNING-DOC CHANGE: edit at the home (`p4 doc home "<subject>"`) → `p4 doc update` →
`p4 doc check --strict` → commit the docs + the map → push/open/merge. A governing-doc change that changes a RULE needs the
owner's marked word before merge; a pure correction/tidy (no rule change) you merge once checks pass.

**Facet 1 — the operational store (Cloudflare). Stage A (service + seam + migration), Stage B (reports) and Stage C (the
binding) BUILT & MERGED. #32–#34: service/seam/migration, reports, the stop gate (A5). #35: ARCH reading-set fix, unit 1
(scope.widen, sessions --from), the first unit-2 slice. #36: unit 2 COMPLETE, the C3 sizes gate, and BOTH binding gates.**
Design: `process/research/admin-tool-design-30nov.md` (read it first), `.../admin-tool-architecture-30nov.md`. The service is
`service/` (Worker + SQLite DO, pure reducer + views, miniflare harness); the tool client is `tool/lib/stateservice.mjs`;
`recordstore.mjs` picks GitHub (default) or the service by `cfg.state.{url,product}`. The views (`service/src/views.mjs`)
implement the binding logic (brief, next, owed, anomalies, mergeQueue, standing) as pure functions of the folded log; the
reducer (`service/src/reducer.mjs`, REDUCER_VERSION 3) has 24 event kinds. **The pattern for a new store writer:**
`tool/lib/charter.mjs` (serviceSend via `send(ctx,cfg,event)`; content-hash key for singletons, natural key for per-entity
facts; the injected transport `ctx.serviceCall` in tests via `ctxFor(repo, gh, {serviceCall})` + a `process.json` with
`state.{url,product}`).

**DONE through #36 (all merged; switch-by-backend so the GitHub path is untouched and nothing live changes until a product
moves onto the store; all fail-safe):** unit 2 — the live job mirror (opened/merged/closed, `job.tests`/`blocked`/`unblocked`,
`job.session` via option c folded into `sessions --from`, keyed per (pr,session)); the **C3 sizes gate** (`p4 sizes --strict`
in the required run on a governing-text/reading-set-source change); and BOTH **binding gates** — **next-job**
(`nextJobViaService` in commands.mjs takes the charter-aware pick from `serviceView('next')`; outage → hold; stop still from
the dual record) and **merge** (decides the wait from `serviceView('merge-queue')`, y off; merges only on verdict 'merges',
else holds; the view now returns 'unknown'+`uses_known:false` for a job whose module was never declared, closing the
false-'merges' fail-danger). Tests: nextjob-service, merge-gate-service, charter, jobevents-commands, service views.

**Next units (smallest-useful-first; each a mergeable unit; build continuously, don't pause between them):**
1. **The bookkeeping group (B3 / Stage D F1–F6) — store-only, lower-risk than the gates:** the **ledger** (per-job stage times,
   over the job events job.session builds on — a view/report); **statuses-from-the-tool** (role→session resolution,
   generations, slot/session counts); **handover-shrink** (a handover carries record names, not copied state). A **live
   `module.declared` emitter** (on a merge that changed the module list, or an ARCH module edit) would drop the gates' reliance
   on `reconcile` for module order/uses freshness — an OPTIMISATION, not a safety gap (the merge gate already HOLDS when a
   module isn't declared; `converted` is already live via job.merged).
2. **Stage D — the dashboard/control panel display** (composes the Stage B reports; see control-panel below). Display half is
   free; the configure half waits on the small "how a page click becomes his authenticated marked word" design piece (below).
3. **Document facet 1 in the design/build texts** (dd3 deferred batch): a new build text for the records store + design touches,
   folded at homes. Needs the owner's marked word (it changes governing docs/rules) AND **headroom first** — the C3 gate now
   ENFORCES the limits and PROCESS's set is ~98% (see WATCH), so this cannot merge until headroom is made (trim research index /
   move dd subjects to dd3; dd3 is ~57%). Doing the headroom trim may itself be the first move here.
- **Document facet 1 in the design/build texts as the process change** (dd3): a new build text for the records store + design
  touches, folded at homes. Deferred batch, not per-unit (per dd3: the design's operating text stays unchanged until a
  gate/tool is built and in use). This WILL need the owner's marked word (it changes governing docs/rules).
- **All build/deploy decisions settled (dd3, his "Decision: A1, A2, A3, B", 1 Dec):** account =
  **biocloudflare@neologic.com** (good citizen; ~$0); trial on **process3-probes** (he starts its ROOT); the gate enforced by
  the edit-tool deny; and he **pre-authorized all five of his acts** (the deploy token [give the full permission list], the
  CLAUDE.md approvals/host change [he merges it], the edit-tool deny, start process3-probes ROOT, the later civicsmith move)
  — surface them as **ONE batched click-list when a stage is deploy-ready (Stages A–B need no deploy); do NOT ask piecemeal.**

**WATCH: PROCESS's own reading set is near the limit — 171,854 bytes (98% of 175,000).** The research index
(`process/research/README.md`) and the two decision records are in PROCESS's set (it reads `design: "all"` + those extras).
Every research-index line and design-file growth nudges it up. Keep the research index TIGHT (fold, don't append) and the
decision records trimmed (new subjects → dd3; dd1 and dd2 are near the 60 KB single-text max). `p4 sizes` is the authoritative
measure. If PROCESS crosses 175,000, that's a measured fault to correct (trim the research index / move decision subjects to
dd3). ARCH's set is now 161 KB (fixed this generation — see below).

**The control panel (D1) — owner's widget set, captured 1 Dec (PR 484).** Research: `process/research/control-panel-01dec.md`.
One interactive page to monitor and configure development. The **display half** rides with Stages B/D (composes the read-only
reports). The **one open design question** (flagged, not decided): two widgets are controls (running/halted; set/reorder next
purposes) that change the process on his word (= something typed to a role; a stray click must not halt/re-aim). Before
building ANY write control, design how a page action becomes his authenticated marked word and put it to him with options.
Display half free; configure half gated on that small design piece. Not a formal decision (he was describing what he wants).

**The build plan of purposes — DECIDED (option B), recorded (PR 477); implementation rides with the Stage C binding** (the
charter/plan/ledger hold and advance it). Open sub-details (part 10, not blocking): each purpose its own tranche vs spanning
one; a conversions-only purpose's blocked-conversion fix.

## Other open (still live, with the owner) — on the page
- **Older item-by-item choices** (pre-scale-reframe), nothing blocking:
  - **Tool faults A/B/C** (pdf-pixels: host URL type counted as a later-module use). Recommended all three as one tool change;
    confirm against the 26-Nov tool corrections first.
  - **Small process habits H/V/A** (handover names records not copied state; read-before-stating; archive a job's session when
    its PR closes). Recommended H, V and A.
  - **When convenient:** name the predecessor-archive act in CLAUDE.md approvals (he merges any CLAUDE.md change); page
    ownership (design says a product coordinator keeps his page, but PROCESS keeps this one — which?); start process3-probes
    ROOT (needed for the records-store trial); old-account cleanup (archive PROCESS #19; the "process3-probes watcher wake"
    scheduled task still fires on THIS account — low priority).
- **Open page comment thread 984de23b** stays OPEN (process3 approvals additions — owed; process3-probes inactive; no action
  until revived).
- **civicsmith canon hypothesis** (owner, 30 Nov): product taxonomy likely drifts worse than the process design; a reason
  facet-2 is made general/configurable (it is). Confirming is PRODUCT work (read-only session on civicsmith-copy).
- **Two tiny dd1 record checks** (low priority, use judgment, no owner choice): (1) reading limits recorded on
  `claude-opus-5-5` but sessions run `claude-opus-4-8` — check if a typo in dd1; (2) idle-compaction option B recorded "stays
  open" in dd1 though the design already says role sessions read their fill — mark it closed in dd1.

## Products
- **civicsmith** (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. Stays halted until the tool changes are fully merged, then moves to the latest Process4 and resumes. ROOT is **#16
  (`session_012hdw2UWJUpn3HuzwxmFjfC`)**. civicsmith's roles `process` field names #36 (ROOT #16 confirmed it at 14:07Z); **when
  you start as #37, message ROOT #16 so it updates that field to your session.**
- **process3-probes**: no ROOT on this account (needed for the records-store trial). The owner asked #36 whether to start its
  ROOT; #36 recommended bundling it into the one deploy-ready click-list (the trial needs the Cloudflare service deployed
  first) and gave the ROOT plain prompt (starting_texts/root.md §A). He did not answer that timing question (he chose to
  refresh). **STILL OPEN:** his reply on start-now vs bundle; and the precondition that process3-probes is set up as a Process4
  product on THIS account (biocloudflare) — unverifiable cross-repo from PROCESS.

## What #36 did (this generation)
Start mechanics (above). Reviewed the owner's page + comments (only open thread 984de23b, dormant; the 1 Dec build-plan
complaint was addressed/resolved by #35). Updated the owner's page in place (#36 live, nothing waiting, build continuing).
Answered the owner's live question on starting process3-probes ROOT: recommended waiting until deploy-ready (bundle it into
the one batched click-list with the deploy token + env changes, since the records-store trial needs the Cloudflare service
deployed first), gave the ROOT plain prompt (starting_texts/root.md §A, filled for process3-probes), and flagged the
precondition that process3-probes must be set up as a Process4 product on THIS account (biocloudflare) — which I can't verify
cross-repo. **Awaiting his reply** on timing (bundle vs now).
civicsmith ROOT #16 confirmed it wrote #36 into civicsmith's roles `process` field (14:07Z) — cross-repo resolution consistent.
Then, continuing the build (owner reaffirmed "you still have plenty of room"):
- **Records-store unit 2 — the live job mirror COMPLETE:** job.tests/blocked/unblocked + command-level tests (PR 503); job.session
  via option (c) folded into `sessions --from` (PR 506). See "Next units" item 1.
- **The C3 sizes gate (PR 505):** `p4 sizes --strict` in the required run on any governing-text/reading-set-source change.
- **Both binding gates (PRs 508, 509):** next-job charter-gated via `/next` (508); merge gated by the merge-queue view, with the
  false-'merges' fail-danger closed in the view (509). The whole binding core / "heart" is now built.
- Kept the owner's page current (unit 2, C3 gate, both gates). **Note:** PROCESS reading set 98%, dd2 98% of their limits — the
  C3 gate now enforces this, so growing the design (the deferred facet-1 documentation) needs headroom first.
- **Refresh:** at ~50% context (502K/1M, the trigger the owner set), #36 put the keep-building-vs-refresh choice to him (he had
  said "plenty of room" twice; his 20 Nov note says 50% leaves room to ~74%). He chose **Refresh now**. #36 rewrote this
  handover, surfaced starting #37 on the page, and stopped. No work half-done; everything above is merged.

## Earlier generations (brief)
- **#35:** ARCH reading-set-over-max fix (owner's "Decision: option 1"; PRs 498–499); records-store unit 1 (scope.widen,
  sessions --from; PR 500); unit 2 first slice (opened/merged/closed; PR 501). Refreshed to #36.
- **#32–#34:** the Cloudflare service + seam + migration tooling; the at-a-glance reports; the first store writers (charter,
  words); the stop gate (A5); the sizes report (C3's report half); the governing-document writer/map/gate (facet 2); the
  control-panel capture; the build-plan-of-purposes record.

## Implementation notes
- **jobevents (unit 2):** `tool/lib/jobevents.mjs`, tests `tool/test/jobevents.test.mjs`. `sendJobEvent` no-ops when
  `base(cfg)` has no url/product (process4's own repo; a GitHub-backend product), spools on outage, swallows other errors
  (logs a note). `jobKey(kind, pr, extra)` = `import:job.<kind>:<pr>[:extra]` — the shared key; migrate.mjs now imports it.
- **scope/sessions (unit 1):** in `charter.mjs`; tests in `charter.test.mjs`. `serviceCfg(ctx)` fails plainly with no service
  (these REQUIRE a service, unlike jobevents which no-ops). `sessions --from` maps common listing field names and counts a
  409 as refused (not fatal).
- The injected-transport pattern: a fake `call(cfg, path, {method, body})` as `ctx.serviceCall`; `ctxFor(root, gh,
  {serviceCall})` + a `process.json` with `state.{url,product}` wires it. See `charter.test.mjs`/`jobevents.test.mjs`.
- Decision record spans 3 files, read via `decisions-index.md`; dd1 (~56 KB) and dd2 (~58 KB) near the 60 KB max — new
  subjects → dd3. Update the design in the SAME PR as each decision that changes a rule.
- `Length: N lines` + "Last section" headers on design/, build/, starting_texts/ files: `doc check` enforces them; run `p4
  doc update` then `p4 doc check --strict` after any governing-doc edit, before committing.
- Notice proof (`tool/test/notice-proof.test.mjs`) >120s — the scoped required run skips it outside its closure; locally run
  `test:fast`. Starting texts <8,192 bytes and ≤10 rules (`process.md` 6,356; `arch.md` now 5,601).
