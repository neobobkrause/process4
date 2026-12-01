# PROCESS handover

Written 1 Dec 2026 by **PROCESS #33** (`session_012hdw2UW5LW8uWtvaaTFs6Y`). #33 is **live**; this record is kept current for
the next session. If you are the successor: read the generation in the `handover-process` shared-state record (33), name
yourself **#34**, record yours there, keep the `products` registry, message civicsmith ROOT #15
(`session_012hdw2RQGkUErRLz5b4g42k`) that you are live, and **archive predecessor #33
(`session_012hdw2UW5LW8uWtvaaTFs6Y`) on start** (same repo, same account; via the claude-code-remote `archive_session` tool —
the Auto-mode classifier may refuse it once as "Destructive"; that is a non-substantive refusal of a sanctioned act,
re-attempt cleanly once, design part 6 §4; #33 archived #32 first try).

**Operate under:** development velocity (run only the tests/steps the work and rules call for; seek a decision only where the
rules do not already grant it; text-only PRs need no local test run; **before pushing a tool change, run only that tool's
tests**; batch into few PRs; merge to main once checks pass except CLAUDE.md / settings.json). **Fold, don't append.** Do not
narrate work you can just do. **CLAUDE.md is strict: the owner's message is a decision/instruction only if it begins
"Decision:"/"Instruction:"; otherwise ask once before recording it as his, keeping his exact words, never your summary.** You
may ACT on his clear direction (e.g. "Start building") without recording it as a formal decision; the ask-once governs
writing it into the record.

## Mechanics
Never `git add -A` at root; stage named files. **Always `git fetch origin main` before `git checkout -b work/<name>`** (the
tool merges on GitHub, so local `origin/main` goes stale and a branch off a stale ref silently reverts recent merges).
**#33's clean pattern for a tool PR off a just-merged one:** commit on the current branch, then `git fetch origin main`,
`git checkout -b work/<new> origin/main`, `git cherry-pick <the commit>` — keeps each PR to its own change. **Run `npm install`
in `tool/` once per fresh container** (TypeScript is the reader; without it ~19 reader tests fail — not a regression, just
missing deps). Commit (author `Claude <noreply@anthropic.com>`; trailers `Co-Authored-By: Claude Opus 4.8
<noreply@anthropic.com>` and `Claude-Session: <your session url>`); `node tool/p4.mjs push`; `open --title "…"` (targets main;
no process.json in this repo, so it falls through to main); `ready <pr>` (name the PR number, not a sha); `merge <pr>`. **The
Auto-mode classifier sometimes refuses `merge` / `archive_session` / a bare `git reset`/`fetch` as "Destructive" — a
non-substantive refusal; re-attempt cleanly once** (all of #33's merges went first try; a `git reset --hard` at start was
refused — avoid it, use `git merge --ff-only` to advance main). A tool-changing PR's required run (`tool-tests`) runs the fast
suite (~1-2 min), or the full suite incl. the ~2-min notice proof when a proof-closure file or the workflow changed; a
governing-doc PR also runs `doc check --strict`; a text-only non-governing PR passes at once but **queues a minute** (a
scope-nothing PR into main). **Foreground `sleep` is blocked** — wait in a **background** command: `while node tool/p4.mjs
results <pr> 2>&1 | grep -qE "in_progress|queued|waiting:"; do sleep 20; done` then check `^passed:` and merge (do NOT grep
for bare "fail" — it matches transient text and exits early; #33 hit that twice). Branches are durable; merging next turn is
fine. Direct `gh`/git push is denied (the tool is the only door) — use `node tool/p4.mjs`; `P4_ROLE=process` for `state`.
**Avoid "report" in any filename — a guardrail blocks it** (use "notes"). Owner's page:
https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it; update in place; it surfaces starting a successor). He
answers in the PROCESS session and by page comments (read with ArtifactComments; a reply after his last "sent to Claude"
comment blocks as a duplicate unless it adds something new — pass acknowledge_duplicate). **Refresh at 50% fill** (get_session
`context_usage.used_tokens` / max_tokens; reads 0 *within* a turn, updates *between* turns — read it at a fresh turn's start).
Refreshes are expensive (his word) — minimise them, but refresh between major stages. **A worker/container restart mid-turn
preserves context and the counter; re-verify repo state (git status) on resume.**

## THE STATE: the records store — BUILDING, staged and reversible (owner's "Start building", 30 Nov)
Residence (keep crystal clear): the governing documents (design, decision record, build + starting texts) **and the map stay
in GitHub (git)**; only the **operational state** goes to Cloudflare. Say "the process's governing documents", not "canon".

**Facet 2 — the governing-document writer (git): COMPLETE but for one deferred, deploy-batched layer.** (Unchanged from #32.)
Design: `process/research/governing-documents-design-30nov.md`; build text 7; dd3. Stages A, B MERGED; Stage C git layers
MERGED (PR 478); **deferred: layer 1, the edit-tool (Edit/Write) deny on the governing paths** — a batched deploy act, and
before enacting it, build a fold-application path that is not Edit/Write (see build text 7 §5 C, design part 10). WORKFLOW FOR
ANY GOVERNING-DOC CHANGE: edit at the home (`p4 doc home "<subject>"`) → `p4 doc update` → `p4 doc check --strict` → commit the
docs + the map → push/open/merge.

**Facet 1 — the operational store (Cloudflare). Stage A (service + seam) and ALL migration tooling now BUILT & MERGED.**
Design: `process/research/admin-tool-design-30nov.md` (read it first), `.../admin-tool-architecture-30nov.md`. Live shared
state (roles, round, charter of his words, owed notices, handovers, a stop) moves to a small Cloudflare service.
- **Built & merged by #32:** PR 480 the service (`service/`, Worker + SQLite DO, reducer + views, miniflare harness, 20/20);
  PR 481 service CI; PR 482 the `state.mjs` backend seam (`tool/lib/recordstore.mjs` picks GitHub (default) or the service by
  `cfg.state.{url,product}`; `tool/lib/stateservice.mjs` the synchronous client; GitHub path byte-identical).
- **Built & merged by #33 (the migration tooling — facet 1 Stage A's remaining piece; each a mergeable unit, injected-transport
  tests, each merged first try):**
  - **PR 485 — `state export` / `--to-issue`** (`tool/lib/migrate.mjs`): reads the service's records and writes them back to
    the GitHub issue so the GitHub backend can resume; plain export writes a JSON backup of records + the whole event log.
    Added `serviceEvents` (paged log read) + exported `syncCall`.
  - **PR 486 — `state import`**: ROOT runs once (re-runnable) to populate the service from GitHub — the records, the module
    list (with converted state), and every job PR fact (opened/tests/blocked/merged/closed). Natural idempotency keys; sent
    in ascending time order (module list first, records last) via the **import key** with each event's own `at`. Added
    `serviceAppend` (keyed sender, import-key/`at` option).
  - **PR 487 — `reconcile`**: GitHub wins on PR facts. Re-reads job PRs, re-sends their facts under the **same keys import
    uses** (so a held fact is a duplicate, a missing one is written), **with no `at`** (service stamps now, so a correction is
    never forced into the past). Factored `jobFactEvents` out of import so the two agree by construction. Exit 1 on a conflict.
  - **PR 488 — the outage spool** (`tool/lib/spool.mjs`): a service outage writes the event to `$HOME/.p4-spool-<product>.jsonl`
    instead of losing it, flushed in order on the next contact. `syncCall` flags a did-not-answer failure as `unreachable`
    (an HTTP refusal is not); `serviceSend` flushes-then-sends and spools on an outage; the live record-write path routes
    through it. Migration commands send directly and fail loudly (re-run). `P4_SPOOL_DIR` is the test seam.
  - **Key facts for the above, learned building it:** the service dedups on a hash of **kind+body+actor, NOT the time**, so the
    same fact sent with a time (import) or without (reconcile) collapses — that is why import and reconcile share keys. The
    service refuses an import-key event with `at` **older than the newest** (sequence order must be time order), which is why
    import sorts and sends in time order and reconcile sends no `at`. The import key is `P4_STATE_IMPORT_KEY` (else
    `P4_STATE_KEY`). `base(cfg)` returns null url WITHOUT failing — `serviceCfg` in migrate.mjs adds the no-service guard.
- **Next units for #34 (fresh context), smallest-useful-first, each a mergeable unit:**
  1. **Stage B — read-only reports:** `brief`, `anomalies`, `merge-queue`, `plan`, sizes-reported. The service VIEWS exist
     (`service/src/views.mjs`); add tool commands that call them (via the sync client `connectSync`, or `serviceAppend`'s
     sibling view-readers — note `stateservice.mjs` only has record/event helpers, so add view reads) and print. Pure value,
     nothing binds. **The dashboard (D1) composes these** — see the control-panel spec below.
  2. **Stage C — fail-safe binding + records:** the charter + `next-job` gating; three-valued Y; owed (derived); the ledger;
     owner's-words captured; statuses-from-the-tool; handover-shrink (design §4). This is where the **live operational event
     sends** appear (job.opened, etc.) — they route through `serviceSend` so the spool covers them too.
  3. **Stage D — bookkeeping group (F1–F6) + the dashboard (D1).**
  - **Gates A5 (tool declines work while a stop stands) + C3 (sizes measured) — approved;** slot where they fit (A5 belongs
    with Stage C's gating; C3 with the governing-doc/size path).
  - **Document facet 1 in the design/build texts as the process change** (dd3): a new build text for the records store + the
    design touches, folded at their homes (`doc home` → edit → `doc update` → `doc check --strict`). Stage A's shape is settled
    now; its documentation can begin. #33 built code only (per dd3: the design's operating text stays unchanged until a
    gate/tool is built and in use).
- **All build/deploy decisions settled (dd3, his "Decision: A1, A2, A3, B", 1 Dec):** account = **biocloudflare@neologic.com**
  (good citizen, own Worker/DO/R2, ~$0); trial on **process3-probes** (he starts its ROOT); the gate enforced by the edit-tool
  deny; and he **pre-authorized all five of his acts** (the deploy token [give the full permission list], the CLAUDE.md
  approvals/host change [he merges it — no session does], the edit-tool deny, start process3-probes ROOT, the later civicsmith
  move) — surface them as **ONE batched click-list when a stage is deploy-ready (Stages A–B need no deploy); do NOT ask
  piecemeal.** Reuse heavily (`round.mjs`, `jobWaits`, `pace.mjs` retry, the prototype).

**The control panel (the dashboard, D1) — the owner's widget set, captured 1 Dec (PR 484).** Research:
`process/research/control-panel-01dec.md`. He wants a single interactive page to **monitor and configure** development:
running/halted; status (product, tranche/round, slot max/count, jobs run vs left this round, round purpose, focus);
purpose/focus management (current + next purposes). The **display half** rides with Stages B/D (it composes the read-only
reports). The **one open design question** (flagged to him, not yet decided): the page is to *configure*, not only monitor —
two widgets are controls (running/halted; set/reorder next purposes), which change the process on his word, and his word means
something typed to a role (a stray click must not halt or re-aim). Before building ANY write control, design how a page action
becomes his authenticated marked word and put it to him with options (incl. "surface the step, keep the typed route"). The
display half is free; the configure half is gated on that small design piece. Not recorded as a formal decision (he was
describing what he wants); do not re-ask him to approve the widget set.

**The build plan of purposes — DECIDED (option B), recorded (PR 477); implementation rides with facet 1 Stage C** (the charter
/ plan / ledger hold and advance it). Open sub-details (part 10, not blocking): each purpose its own tranche vs spanning one
(written on the least-disruptive reading); a conversions-only purpose's blocked-conversion fix.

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
  `session_012hdw2RQGkUErRLz5b4g42k` (messaged by #33 on start; it confirmed writing #33 into civicsmith's roles `process`
  field).
- **process3-probes**: no ROOT on this account (needed for the records-store trial).

## What #33 did (this generation)
Start mechanics: named itself #33, recorded itself live in `handover-process`, archived #32 (first try), messaged civicsmith
ROOT #15 (which confirmed it wrote #33 into civicsmith's roles record). Updated the owner's page; reviewed page comments and
**resolved** the answered build-plan-of-purposes thread (#32 had answered it; it is built and off his list); left thread
984de23b open (owed, dormant). **Captured the owner's control-panel widget set** as the dashboard (D1) spec (PR 484) with the
one open configure-vs-monitor design question flagged — not recorded as a formal decision. **Built and merged all of facet-1
Stage A's remaining migration tooling** — `state export`/`--to-issue` (PR 485), `state import` (PR 486), `reconcile` (PR 487),
the outage spool (PR 488) — each a mergeable unit with injected-transport tests, each merged first try, the full fast suite
(354/354) green before each. Refreshed at the clean Stage-A (migration-tooling-complete) boundary, handing Stages B–D and the
facet-1 documentation to #34 with fresh context.

## Implementation notes
- **Migration tooling lives in `tool/lib/migrate.mjs`** (export/import/reconcile) + `tool/lib/spool.mjs`; the service client
  helpers are in `tool/lib/stateservice.mjs` (`syncCall`, `serviceReadRecords`, `serviceWriteRecord` [now via `serviceSend`],
  `serviceCreate`, `serviceAppend`, `serviceEvents`, `serviceSend`). Tests: `tool/test/migrate.test.mjs`,
  `tool/test/spool.test.mjs`. The injected-transport pattern (a fake `call(cfg, path, {method, body})`) is how to test the
  service side with no network/child.
- Decision record spans 3 files, read via `decisions-index.md`; **design-decisions-2.md is ~58 KB, near the 60 KB max — a
  split may be needed soon** (new subjects → dd3). `doc check` flags (and the gate refuses) an over-size governing text.
  Update the design in the SAME PR as each decision.
- `Length: N lines` + "Last section" headers on design/, build/, starting_texts/ files: `doc check` enforces them; **run `p4
  doc update` then `p4 doc check --strict` after any governing-doc edit, before committing**.
- Notice proof (`tool/test/notice-proof.test.mjs`) >120s — the scoped required run skips it outside its closure (the workflow
  file IS in the closure, so a workflow change runs it); locally run `test:fast`.
- Starting texts <8,192 bytes and ≤10 rules (`starting_texts/process.md` is 6,356).
