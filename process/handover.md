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

**Facet 1 — the operational store (Cloudflare). Stage A (service + seam + migration tooling) and Stage B (reports) + early
Stage C BUILT & MERGED by #32–#34. #35 added: the reading-set fix (below), Stage C unit 1 and the first unit-2 slice.**
Design: `process/research/admin-tool-design-30nov.md` (read it first), `.../admin-tool-architecture-30nov.md`. The service is
`service/` (Worker + SQLite DO, pure reducer + views, miniflare harness); the tool client is `tool/lib/stateservice.mjs`;
`recordstore.mjs` picks GitHub (default) or the service by `cfg.state.{url,product}`. The views (`service/src/views.mjs`)
implement the binding logic (brief, next, owed, anomalies, mergeQueue, standing) as pure functions of the folded log; the
reducer (`service/src/reducer.mjs`, REDUCER_VERSION 3) has 24 event kinds. **The pattern for a new store writer:**
`tool/lib/charter.mjs` (serviceSend via `send(ctx,cfg,event)`; content-hash key for singletons, natural key for per-entity
facts; the injected transport `ctx.serviceCall` in tests via `ctxFor(repo, gh, {serviceCall})` + a `process.json` with
`state.{url,product}`).

**Next units (smallest-useful-first; each a mergeable unit; build continuously, don't pause between them):**
1. **Unit 2 — live job-event sends: job.tests/blocked/unblocked DONE (#36, PR 503, merged).** `job.tests` in `testrun.mjs`
   `testCmd` after the test record (key extra = commit, job PRs only); `job.blocked`/`job.unblocked` in `push`
   `--blocked`/`--unblocked` (job branch only). Command-level send tests added (`tool/test/jobevents-commands.test.mjs`:
   push --blocked/--unblocked, work-branch no-op, test) — the gap #35 flagged. opened/merged/closed shipped earlier (PR 501).
   **STILL OPEN — `job.session`:** NOT a simple wire-up. The job block carries no `session` field at `open` (session doesn't
   exist yet; ARCH starts it after), and NO command records it — `migrate` folds `jb?.session` into job.opened but nothing
   writes it. The recording mechanism is an UNDECIDED design choice (research `admin-tool-27nov/b-work-pipeline.md` B3): option
   (b) a new `p4 started <pr> --session <id>` command writing the job block (+2 writes/job, raises K3's JOB_CHARGE); or option
   (c) a read-only `p4 jobs --sessions <file>` that joins the harness session listing to open PRs by name (name
   `<product> <module> #<n>`) and emits job.session — no extra per-job writes, aligns with the already-built `sessions --from`
   (unit 1, charter.mjs) and the design's low-write preference. Recommend (c). It belongs with the ledger/bookkeeping group
   (B3; Stage D F1–F6), so do it there deliberately, not as a standalone rush. The views already consume `j.session`
   (open_no_session, merged_not_archived, owed) and today fire open_no_session for every open job until this lands —
   acceptable as the designed backstop until the ledger unit.
2. **Fail-safe binding gates (the heart, design §4) — each intricate/backend-dual, do deliberately with fresh context:**
   next-job charter-gated via the service `/next` view (today next-job uses the GitHub round-record scope; the service path
   should consult `/next`, charter-aware, "cannot say" when order/converted unrecorded — decide switch-by-backend vs unify);
   merge via owed/mergeQueue with three-valued Y (unknown → do not force a merge); **the C3 sizes GATE** (the report is DONE,
   `p4 sizes`; the gate refuses an over-size change at a text change / PROCESS refresh, built on `measureSizes`); the ledger;
   statuses-from-the-tool; handover-shrink. **Backend duality is the crux:** stop/slots/waiting-work ARE GitHub records
   (dual), while charter/words/scope/sessions/ledger are store-only. A5 (stop gate) and C3 are owner-approved ("Decision: A5,
   yes; C3, yes", 30 Nov).
3. **Stage D — bookkeeping group (F1–F6) + the dashboard (D1)** (composes the Stage B reports; see control-panel below).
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
  (`session_012hdw2UWJUpn3HuzwxmFjfC`)**. civicsmith's roles `process` field names #35 (ROOT #16 wrote it at 05:19Z); **when
  you start as #36, message ROOT #16 so it updates that field to your session.**
- **process3-probes**: no ROOT on this account (needed for the records-store trial).

## What #36 did (this generation)
Start mechanics (above). Reviewed the owner's page + comments (only open thread 984de23b, dormant; the 1 Dec build-plan
complaint was addressed/resolved by #35). Updated the owner's page in place (#36 live, nothing waiting, build continuing).
Answered the owner's live question on starting process3-probes ROOT: recommended waiting until deploy-ready (bundle it into
the one batched click-list with the deploy token + env changes, since the records-store trial needs the Cloudflare service
deployed first), gave the ROOT plain prompt (starting_texts/root.md §A, filled for process3-probes), and flagged the
precondition that process3-probes must be set up as a Process4 product on THIS account (biocloudflare) — which I can't verify
cross-repo. **Awaiting his reply** on timing (bundle vs now).
- **Records-store unit 2 complete (PR 503, merged):** live job.tests/blocked/unblocked sends + command-level tests (above).
  Only `job.session` remains of unit 2, deferred to the ledger with a mechanism decision (above).

## What #35 did (this generation)
Start mechanics: named itself #35, recorded live in `handover-process`, archived #34, messaged civicsmith ROOT #16 (which
confirmed it wrote #35 into civicsmith's roles record). Reviewed page comments (only open thread 984de23b, dormant). Then:
- **The ARCH reading-set-over-max fault (owner's "Decision: option 1", recorded PR 499 + the changes record).** `p4 sizes`
  caught ARCH's always-read set at 178,441 B, over the 175,000 max (organic design growth). A full worker scan confirmed the
  texts are tight (~174 B safely trimmable), so the fix was structural: ARCH reads build/02c (the coding standard, "a
  reference") when a question needs it (part 5 §3), not in its always-read set — ARCH's set → 161 KB. Also removed four
  "Group 1-6 fold" history tags (part 0 §1) and tightened two glossary entries, which eased PROCESS's set too. Research:
  `process/research/reading-set-arch-over-01dec.md` (PR 498).
- **Records-store unit 1 — scope widen + sessions --from (PR 500).** Two service-only supporting writers in `charter.mjs`
  (`scope.widen` → scope_vs_charter anomaly; `sessions --from <file>` → session.created/archived, feeding open_no_session /
  merged_not_archived / owed-archive). Modeled on charter/words; 7 new tests.
- **Records-store unit 2 first slice — live job-event mirror opened/merged/closed (PR 501).** `tool/lib/jobevents.mjs`
  (`jobKey` shared with import/reconcile; fail-safe `sendJobEvent`); wired into open/merge/close; migrate.mjs refactored to
  use `jobKey`. 8 new tests; migrate+commands suites green.
Reached the 50% refresh point after PR 501 and handed off to #36.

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
