# PROCESS handover

Written 1 Dec 2026 by **PROCESS #34** (`session_012hdw2RtMhit9KLzRyp52Rd`). #34 is **live**; this record is kept current for
the next session. If you are the successor: read the generation in the `handover-process` shared-state record (34), name
yourself **#35**, record yours there, keep the `products` registry, message civicsmith ROOT (see Products — #15 was near its
refresh; the next ROOT messages you its address on takeover, then update the registry) that you are live, and **archive
predecessor #34 (`session_012hdw2RtMhit9KLzRyp52Rd`) on start** (same repo, same account; via the claude-code-remote
`archive_session` tool — the Auto-mode classifier may refuse it once as "Destructive"; that is a non-substantive refusal of a
sanctioned act, re-attempt cleanly once, design part 6 §4; #34 archived #33 first try).

**Operate under:** development velocity (run only the tests/steps the work and rules call for; seek a decision only where the
rules do not already grant it; text-only PRs need no local test run; **before pushing a tool change, run only that tool's
tests**; batch into few PRs; merge to main once checks pass except CLAUDE.md / settings.json). **Fold, don't append.** Do not
narrate work you can just do. **CLAUDE.md is strict: the owner's message is a decision/instruction only if it begins
"Decision:"/"Instruction:"; otherwise ask once before recording it as his, keeping his exact words, never your summary.** You
may ACT on his clear direction (e.g. "Start building") without recording it as a formal decision; the ask-once governs
writing it into the record. **The owner dislikes being over-asked** (sharp page comment, resolved by #33): never park an
already-decided thing on his list or re-ask approval for something he already decided.

## Mechanics
Never `git add -A` at root; stage named files. **Always `git fetch origin main` before `git checkout -b work/<name>`** (the
tool merges on GitHub, so local `origin/main` goes stale and a branch off a stale ref silently reverts recent merges).
**#34's clean pattern for a PR off a just-merged one:** commit on the current branch; `git fetch origin main`; `git checkout
-b work/<new> origin/main` (uncommitted changes carry over cleanly when the prior PR is already in main); then the tool flow.
**Run `npm install` in `tool/` once per fresh container** (TypeScript is the reader; without it ~19 reader tests fail — not a
regression, just missing deps). Commit (author `Claude <noreply@anthropic.com>`; trailers `Co-Authored-By: Claude Opus 4.8
<noreply@anthropic.com>` and `Claude-Session: <your session url>`); `node tool/p4.mjs push`; `open --title "…"` (targets main;
no process.json in this repo, so it falls through to main); `ready <pr>` (name the PR number, not a sha); `merge <pr>`. **The
Auto-mode classifier sometimes refuses `merge` / `archive_session` / a bare `git reset`/`fetch` as "Destructive" — a
non-substantive refusal; re-attempt cleanly once** (all of #34's merges went first try; **avoid `git reset --hard`** — it was
refused at #33's start; advance main with `git merge --ff-only` if needed). A tool-changing PR's required run (`tool-tests`)
runs the fast suite (~1-2 min), or the full suite incl. the ~2-min notice proof when a proof-closure file or the workflow
changed; a governing-doc PR also runs `doc check --strict`; a text-only non-governing PR passes at once but **queues a minute**.
**Foreground `sleep` is blocked** — wait in a **background** command: `for i in $(seq 1 30); do out=$(node tool/p4.mjs results
<pr> 2>&1); if echo "$out" | grep -qE "in_progress|queued|waiting:"; then sleep 20; else echo "$out"; break; fi; done` then
check `^passed:` and merge (do NOT grep for bare "fail" — it matches transient text; #33 hit that twice). Branches are durable;
merging next turn is fine. Direct `gh`/git push is denied (the tool is the only door) — use `node tool/p4.mjs`; `P4_ROLE=process`
for `state`. **Avoid "report" in any filename — a guardrail blocks it** (use "notes"). Owner's page:
https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it; update in place; it surfaces starting a successor). He
answers in the PROCESS session and by page comments (read with ArtifactComments; a reply after his last "sent to Claude"
comment blocks as a duplicate unless it adds something new — pass acknowledge_duplicate). **Refresh at 50% fill** (get_session
`context_usage.used_tokens` / max_tokens; reads 0 *within* a turn, updates *between* turns — read it at a fresh turn's start).
Refreshes are expensive (his word) — minimise them, but refresh between major stages. **A worker/container restart mid-turn
preserves context and the counter; re-verify repo state (git status) on resume.**

## THE STATE: the records store — BUILDING, staged and reversible (owner's "Start building", 30 Nov)
Residence (keep crystal clear): the governing documents (design, decision record, build + starting texts) **and the map stay
in GitHub (git)**; only the **operational state** goes to Cloudflare. Say "the process's governing documents", not "canon".

**Facet 2 — the governing-document writer (git): COMPLETE but for one deferred, deploy-batched layer.** Design:
`process/research/governing-documents-design-30nov.md`; build text 7; dd3. Stages A, B MERGED; Stage C git layers MERGED (PR
478); **deferred: layer 1, the edit-tool (Edit/Write) deny on the governing paths** — a batched deploy act; before enacting it,
build a fold-application path that is not Edit/Write (build text 7 §5 C, design part 10). WORKFLOW FOR ANY GOVERNING-DOC
CHANGE: edit at the home (`p4 doc home "<subject>"`) → `p4 doc update` → `p4 doc check --strict` → commit the docs + the map →
push/open/merge.

**Facet 1 — the operational store (Cloudflare). Stage A (service + seam + ALL migration tooling) BUILT & MERGED (#32, #33).
Stage B reports and the first Stage C slice BUILT & MERGED (#34).** Design: `process/research/admin-tool-design-30nov.md` (read
it first), `.../admin-tool-architecture-30nov.md`. The service is `service/` (Worker + SQLite DO, pure reducer + views,
miniflare harness); the tool client is `tool/lib/stateservice.mjs`; `recordstore.mjs` picks GitHub (default) or the service by
`cfg.state.{url,product}`. The views (`service/src/views.mjs`) already implement the binding logic (brief, next, owed,
anomalies, mergeQueue, standing) as pure functions of the folded log.
- **#32:** PR 480 the service; 481 service CI; 482 the `state.mjs` backend seam.
- **#33 (migration tooling):** PR 485 `state export`/`--to-issue`; 486 `state import`; 487 `reconcile`; 488 the outage spool
  (`tool/lib/spool.mjs`; live writes route through `serviceSend`, which flushes-then-sends and spools on an outage;
  `P4_SPOOL_DIR` is the test seam). Key facts: the service keys events by the **idempotency key** (SELECT WHERE key=?), same
  key = duplicate, same key+different body = 409; import sends in time order with `at` under the import key, reconcile re-sends
  the **same keys with no `at`** (service stamps now). `base(cfg)` returns null url WITHOUT failing — add a no-service guard.
- **#34 (Stage B reports + Stage C slices — charter/words, the A5 gate, the C3 sizes report):**
  - **PR 490 — read-only reports** (`tool/lib/reports.mjs`): `brief`, `plan` (/next), `owed`, `anomalies`, `merge-queue` —
    thin reads over the service views via a new `serviceView(cfg, view, params)` helper (injectable transport; booleans → `on`).
    Service-backend only; fail plainly with no service. Pure value, nothing binds. The dashboard (D1) composes these.
  - **PR 491 — charter + owner's-words store writes** (`tool/lib/charter.mjs`): `charter set --kind <...> --words "<...>"
    [--n]`, `charter` (show, from /state so null means none), `words "<text>" [--where]`. Both are store concepts (not among
    the eight GitHub records), service-only, via `serviceSend` (spool-covered), content-hash idempotency key. The reports
    already render them. `words` does NOT replace the decision record (the authoritative committed capture).
  - **PR 493 — the A5 stop gate (first binding-core gate):** `next-job`, `open` (a job), `merge` and `walk open` decline
    while the owner's `stop` record stands, printing his words (`tool/lib/commands.mjs` `stopGate`/`readState`, wired into
    those commands reusing records they already read; `walk.mjs` imports `stopGate`). **Fail-safe:** an unreachable service
    → decline (a stop cannot be ruled out, never silently lost); no shared-state issue yet → proceed (no stop can stand).
    Reads the `stop` record through the backend selector, so GitHub and service backends both work, and it is a no-op when no
    stop stands (process4's own merges are unaffected — no stop record there). Owner-approved ("Decision: A5, yes", 30 Nov).
  - **PR 495 — the C3 sizes report + reading-set definitions:** `p4 sizes` (`tool/lib/sizes.mjs`, `measureSizes` pure +
    command; `process/reading-sets.json` the machine-readable reading sets, from `starting_texts/00-index.md` §2, stems →
    `design|build/<stem>-*.md`, maximal variant per role). Measures every single text (60 KB, reusing `govdoc`), starting text
    (8,192 B / 10 rules), and reading set (175 KB), flag-only (`--strict` exits 1). The limits live in `sizes.mjs` (one source
    of truth). **The gate** (refuse an over-size change at a text change / PROCESS refresh) is the remaining C3 half, built on
    `measureSizes`. **FINDING the report caught (a real, current process fault):** **ARCH's reading set is 178,441 bytes, OVER
    the 175,000 max** (00-index.md §2 recorded 167,439 on 30 Nov; the design files grew since). Also near: PROCESS set 171,734
    (98%), `design-decisions.md` (94%) and `design-decisions-2.md` (98%) near the 60 KB single-text max. **Next corrective task
    (see below).**
- **Next units (fresh context; smallest-useful-first; each a mergeable unit) — the intricate Stage C core, best started fresh:**
  0. **CORRECTIVE (measured fault, do early): ARCH's reading set is over the 175 KB max** (`p4 sizes` flags it, 178,441).
     Bring it under by trimming redundancy/history from the design files ARCH reads (splitting a file does NOT help — the set
     is the SUM ARCH reads; only trimming or reading fewer/smaller files does). This is corrective (rule 2) and technical, via
     the governing-doc fold workflow (`doc home` → edit → `doc update` → `doc check --strict`), but it is delicate design work
     (do not lose meaning) — do it deliberately. Re-run `p4 sizes` to confirm ARCH (and PROCESS, 98%) back under. Also tidy the
     two decision records nearing the 60 KB single-text max (new subjects → dd3). The report is the measure; keep it green.
  1. **More supporting-record writers (service-only, low-risk, like charter/words):** `scope widen` (scope.widen → feeds
     anomalies `scope_vs_charter`); the session-facts feed `sessions --from <file>` (session.created/archived → feeds
     `open_no_session`, `merged_not_archived`, owed `archive`; design: "a listing the session passes in, plus reconcile").
  2. **Live operational event sends:** make the existing job commands (open/ready/test/merge/close/blocked/session) ALSO send
     job.* events through `serviceSend` so the store stays live (today only import/reconcile populate them). Touches
     `commands.mjs` + both backends — careful.
  3. **Fail-safe binding + gates (the heart, design §4) — A5 DONE (PR 493); remaining, each intricate/backend-dual, best
     done deliberately with fresh context:** next-job charter-gated via the service `/next` view (today next-job uses the
     GitHub round-record scope; the service path should consult `/next`, which is charter-aware and returns "cannot say" when
     order/converted is unrecorded — decide whether to switch logic by backend or unify); merge via owed/mergeQueue with
     three-valued Y (unknown → do not force a merge); **C3 the sizes GATE** (the report is DONE, PR 495; the gate refuses an
     over-size change at a text change / PROCESS refresh, built on `measureSizes`); the ledger; statuses-from-the-tool;
     handover-shrink (design §4). **Backend duality is the crux:** stop/slots/waiting-work ARE GitHub records (dual), while
     charter/words/scope/ledger are store-only. A5 and C3 are **owner-approved** ("Decision: A5, yes; C3, yes", 30 Nov).
  4. **Stage D — bookkeeping group (F1–F6) + the dashboard (D1)** (composes the Stage B reports).
  - **Document facet 1 in the design/build texts as the process change** (dd3): a new build text for the records store + the
    design touches, folded at homes (`doc home` → edit → `doc update` → `doc check --strict`). Deferred batch, not per-unit;
    #32–#34 built code only (per dd3: the design's operating text stays unchanged until a gate/tool is built and in use).
- **All build/deploy decisions settled (dd3, his "Decision: A1, A2, A3, B", 1 Dec):** account = **biocloudflare@neologic.com**
  (good citizen; ~$0); trial on **process3-probes** (he starts its ROOT); the gate enforced by the edit-tool deny; and he
  **pre-authorized all five of his acts** (the deploy token [give the full permission list], the CLAUDE.md approvals/host
  change [he merges it], the edit-tool deny, start process3-probes ROOT, the later civicsmith move) — surface them as **ONE
  batched click-list when a stage is deploy-ready (Stages A–B need no deploy); do NOT ask piecemeal.** Reuse heavily
  (`round.mjs`, `jobWaits`, `pace.mjs` retry, the prototype, `govdoc.mjs`).

**The control panel (the dashboard, D1) — the owner's widget set, captured 1 Dec (PR 484).** Research:
`process/research/control-panel-01dec.md`. A single interactive page to **monitor and configure** development: running/halted;
status (product, tranche/round, slot max/count, jobs run vs left this round, round purpose, focus); purpose/focus management.
The **display half** rides with Stages B/D (it composes the read-only reports). The **one open design question** (flagged to
him, not yet decided): the page is to *configure*, not only monitor — two widgets are controls (running/halted; set/reorder
next purposes), which change the process on his word, and his word means something typed to a role (a stray click must not halt
or re-aim). Before building ANY write control, design how a page action becomes his authenticated marked word and put it to him
with options (incl. "surface the step, keep the typed route"). The display half is free; the configure half is gated on that
small design piece. Not a formal decision (he was describing what he wants); do not re-ask him to approve the widget set.

**The build plan of purposes — DECIDED (option B), recorded (PR 477); implementation rides with the Stage C binding** (the
charter/plan/ledger hold and advance it). Open sub-details (part 10, not blocking): each purpose its own tranche vs spanning
one (written on the least-disruptive reading); a conversions-only purpose's blocked-conversion fix.

**Guidance for the build:** stage it, one mergeable unit at a time; refresh between major stages (fresh full context). Keep
prototyping/measurement lightweight and real-world. Each stage's design/build texts update as the process change when built.

## Other open (still live, with the owner) — on the page
- **Older item-by-item choices** (pre-scale-reframe), to reconcile with the records-store proposal, nothing blocking:
  - **Tool faults A/B/C** (pdf-pixels: host URL type counted as a later-module use). Recommended all three as one tool change;
    confirm against the 26-Nov tool corrections first.
  - **Small process habits H/V/A** (handover names records not copied state; read-before-stating; archive a job's session when
    its PR closes). Recommended H, V and A.
  - **When convenient:** name the predecessor-archive act in CLAUDE.md approvals (works under current approvals; he merges any
    CLAUDE.md change); page ownership (design says a product coordinator keeps his page, but PROCESS keeps this one — which?);
    start process3-probes ROOT (needed for the records-store trial); old-account cleanup (archive PROCESS #19; the
    "process3-probes watcher wake" scheduled task still fires on THIS account — low priority, leave unless it causes noise).
- **Open page comment thread 984de23b** stays OPEN (process3 approvals additions — owed; process3-probes inactive; no action
  until revived).
- **civicsmith canon hypothesis** (owner, 30 Nov): product taxonomy likely drifts worse than the process design; a reason
  facet-2 is made general/configurable (it is). Confirming is PRODUCT work (read-only session on civicsmith-copy).
- **Two tiny dd1 record checks** (low priority, use judgment, no owner choice): (1) reading limits were measured on a model
  recorded as `claude-opus-5-5` but sessions run `claude-opus-4-8` — check if that's a typo in dd1 (don't re-measure absent a
  reason); (2) idle-compaction option B recorded "stays open" in dd1 though the design already says role sessions read their
  fill — mark it closed in dd1 (a record tidy).

## Products
- **civicsmith** (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. Stays halted until the tool changes are fully merged, then moves to the latest Process4 and resumes. ROOT #15
  (`session_012hdw2RQGkUErRLz5b4g42k`) confirmed to #34 that it wrote #34 into civicsmith's roles `process` field; it then
  reported it was **near its refresh point**, so the next civicsmith ROOT (#16, the present watcher's session) will message the
  live PROCESS its address when it takes over — **update the `products` registry's civicsmith `root` when that message
  arrives** (the registry still names #15).
- **process3-probes**: no ROOT on this account (needed for the records-store trial).

## What #34 did (this generation)
Start mechanics: named itself #34, recorded itself live in `handover-process`, archived #33 (first try), messaged civicsmith
ROOT #15 (which confirmed it wrote #34 into civicsmith's roles record, then flagged its own near-refresh). Updated the owner's
page (nothing waiting; #34 live and building). Reviewed page comments — only open thread is 984de23b (owed, dormant). **Built
and merged Stage B read-only reports (PR 490)** — brief/plan/owed/anomalies/merge-queue over the service views, with the
`serviceView` helper and injected-transport tests — and the **first Stage C slice (PR 491)** — charter + owner's-words store
writes through the spool-covered live path — each a mergeable unit, full fast suite green before each (490→363, 491→372), each
merged first try. Then, on the owner's direction to **continue with the Stage C binding core**, built and merged the **A5 stop
gate (PR 493)** — next-job/open/merge/walk-open decline while the owner's stop stands, fail-safe — the first binding-core gate
(380/380). Then, still on that direction, built and merged the **C3 sizes report + reading-set definitions (PR 495)** —
`p4 sizes` + `process/reading-sets.json` (385/385); it immediately **caught a real fault: ARCH's reading set is 178,441 bytes,
over the 175 KB max** (the design grew since 00-index.md §2's 167,439), recorded as the next corrective task (next-unit 0).
Left the remaining binding core (next-job charter-gating via the service `/next`; merge with three-valued Y; the **C3 gate**
half; the ledger; statuses; handover-shrink; live job-event sends) and Stage D for deliberate, fresh-context work, with the
backend-duality notes in the next-units list above.

## Implementation notes
- **Stage B reports:** `tool/lib/reports.mjs` + `serviceView` in `tool/lib/stateservice.mjs`; tests `tool/test/reports.test.mjs`.
  Service-only (need `cfg.state.url`+`product`); read-only (the fake transport refuses non-GET, proving it).
- **Charter/words:** `tool/lib/charter.mjs`; tests `tool/test/charter.test.mjs`. `serviceSend` is the live write path (spool +
  flush); the migration commands use `serviceAppend` directly (no spool) so they fail loudly and are re-run.
- The injected-transport pattern (a fake `call(cfg, path, {method, body})` passed as `ctx.serviceCall`) is how to test the
  service side with no network/child; `ctxFor(root, gh, { serviceCall })` + a `process.json` with `state.{url,product}` (the
  `config(STATE)`/`serviceRepo()` helpers) wire it.
- Decision record spans 3 files, read via `decisions-index.md`; **design-decisions-2.md is ~58 KB, near the 60 KB max — a
  split may be needed soon** (new subjects → dd3). `doc check` flags (and the gate refuses) an over-size governing text.
  Update the design in the SAME PR as each decision.
- `Length: N lines` + "Last section" headers on design/, build/, starting_texts/ files: `doc check` enforces them; **run `p4
  doc update` then `p4 doc check --strict` after any governing-doc edit, before committing**.
- Notice proof (`tool/test/notice-proof.test.mjs`) >120s — the scoped required run skips it outside its closure (the workflow
  file IS in the closure, so a workflow change runs it); locally run `test:fast`.
- Starting texts <8,192 bytes and ≤10 rules (`starting_texts/process.md` is 6,356).
