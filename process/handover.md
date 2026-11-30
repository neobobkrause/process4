# PROCESS handover

Written 30 Nov 2026 by **PROCESS #27** (`session_012hdw2TRjrX6DQerinRsuvE`), refreshing at the owner's offer with the folding
study ahead. Successor: **PROCESS #28** — read the generation in the `handover-process` record (27), name yourself #28, record
yours there, keep the `products` registry, message civicsmith ROOT #15 (`session_012hdw2RQGkUErRLz5b4g42k`) that you are live,
and **archive predecessor #27 (`session_012hdw2TRjrX6DQerinRsuvE`) on start** (same repo, same account; it works).

**Operate under development velocity AND the prototyping/measurement discipline.** Velocity: run only the tests/steps the work
and rules call for; seek a decision only where the rules do not already grant it; text-only PRs need no local test run; batch
into few PRs; merge to main once checks pass (except CLAUDE.md / settings.json). Process changes (design, build texts, starting
texts, the tool) merge on the owner's word; **CLAUDE.md says ask once before recording an unmarked message as his decision;
keep his exact words, never your summary.** Prototyping/measurement: lightweight relative to the task, as real-world as
possible, or state and account for the gap — a non-real-world figure proves nothing. **Fold, don't append (see the study
below). Do not narrate work you can just do.**

## Mechanics
Never `git add -A` at root. In `tool/`, TS 5.6.3 (`npm ci`) before tool tests. Flow: `git checkout -B work/<name> origin/main`
(check `git branch --show-current` after — it aborts silently if working-tree edits block it), commit (author `Claude
<noreply@anthropic.com>`; trailers `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <url>`),
`node tool/p4.mjs push`, `open --title "..."` (targets main; no tranche branch here), `ready <pr>`, poll `merge <pr>` until
"merged pull request" (text-only PRs pass at once as a draft; after `ready` the real run takes ~1–2 min — a background
poll-loop works). `P4_ROLE=process` for state (`state read` / `state write <record> --from <file>`). Research, the owner's page
and this handover merge without his word. Required run scoped (PR 450): the ~2-min notice proof runs only when its closure
changed (`tool/lib/notice/`, `usesfile.mjs`, `config.mjs`, `util.mjs`, proof fixtures, `tool/package*.json`, the workflow);
`npm run test:fast` is the subset.

Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (keep in place; it surfaces starting a successor). He answers
by page comments, Claude Docs comments (load the docs skill), and directly in the PROCESS session.

## THE HEADLINE NEXT WORK: the folding study (the owner's direction, 30 Nov)
The owner caught a systemic gap: the principles say **fold, don't append** (design part 1 §6; part 5 §3), yet for over a month
practice has been to **append** — new decision-record entries, new design bullets/rows, a new research-index line per note —
because appending is the low-effort default and nothing prompts or enforces folding at write time. #27 itself defaulted to
appending even the prototyping principle, and only folded when the owner pushed. **His proposal (recommended: do it): a
concerted study of how many already-made additions can be combined/folded with no downside.** Scope: audit the governing texts
— `design/`, `build/`, the three `design-decisions*.md`, `process/research/README.md`, `starting_texts/` — for the same rule
stated in several places, redundant/resolved entries, and sections that can merge; rank by byte saving + clarity; output a
fold plan; execute in batched PRs (folding is removal/consolidation — allowed by rule 2, adds no gate). **This directly fixes a
live breach:** PROCESS's read-in-full set is **184,256 bytes, 9,256 OVER the 175,000 maximum** (design 143,220;
`research/README.md` ~17,942 and growing; handover ~7–9k). The study overlaps the owner's open "one home for your words /
folding" item and is the retroactive half of it; the forward half (making folding affordable/enforced) rides with the admin
tool. Workers can do the audit (keeps PROCESS's context clean); synthesise to a fold plan, then execute.

**The research index (`process/research/README.md`), for the owner's question:** it is PROCESS's map of its research — one line
per note with its outcome, grouped by date. Contribution: a PROCESS session reads it in full at start to know what research
exists and to find the grounds behind past decisions, then opens a single note only when a question needs it (research is
background, not read in full). So it buys navigability/memory — but it grows one line per note forever and is read every
start, so it is a top prune/fold target in the study (condense resolved one-offs; it need not narrate every note eternally).

## The administrator tool (decided; civicsmith's critical path)
The over-conservative-rules fold is COMPLETE and merged. Decided by the owner (30 Nov, in `design-decisions-3.md`):
- **Store = Cloudflare; architecture = in-between capable design** (PR 456): read-only reports + fail-safe binding (charter,
  merge-queue-with-Y, owed-notices) + bookkeeping group + dashboard. **A5 + C3 gates approved** (PR 458).
- **R2 for transient/cleanable state** (lifecycle-aged; keeps the store lean). **Hooks = optional hint layer, never
  load-bearing** (not out — a separate hooks-implications study designs each use, benefit-with-protection, before any use).
- **Cloudflare token CONFIRMED deploy + R2 capable** (reversible probes; PR 458 cf-note) — **no grant bump.** Account
  (`Biocloudflare@…`, paid) already runs many SQLite DOs + 9 R2 buckets; be a good citizen (own Worker/DO/R2, minimal).
- Concrete design: **`process/research/admin-tool-design-30nov.md`** (grounded in `admin-tool-27nov/h-architecture.md` + the
  working prototype `admin-tool-27nov/prototype/`, 20/20 tests). Account check: `cloudflare-account-check-30nov.md`.
- Settings for uninterrupted checker use (at deploy): add the Worker host to the autoMode allow + a network secret + a
  `permissions.allow` for the tool command + `NODE_USE_ENV_PROXY=1`; the classifier is probabilistic, so the real guarantee is
  settings + the GitHub-backend fallback (degrade/retry, never halt). `api.cloudflare.com` writes are already sanctioned
  (`CCR_AUTO_MODE_ALLOW`).

**Build:** Stage A = service + `state.mjs` backend seam, workerd-tested; then B (reports), C (fail-safe binding + records), D
(bookkeeping + dashboard) — design doc §9. Owner's acts at deploy: the Worker host's autoMode entry + network secret (his
click); process3-probes' ROOT (no ROOT on this account) for the trial. Confirm he wants the build to proceed; likely AFTER the
folding study clears headroom.

## PENDING (not done by #27)
1. **The prototyping/measurement discipline is DIRECTED but NOT yet recorded or in the design.** #27 drafted a standalone §6
   bullet + §7 row and stashed it — **that append-style draft is discarded.** #28: record it in the record AND **fold** it into
   design part 1 (a tight clause in the existing velocity principle + its weakness row), in ONE PR (rule 4), as an instance of
   the folding study. His exact words to preserve: *"all prototyping and measurements have a cost - sometimes those costs are
   very significant. Those that don't reflect real world conditions and results aren't [sic] not just a waste, they can be
   dangerous. So any prototyping and measurements you engage in must be very lightweight relative to the tasks they contribute
   to, and they must be as real world as possible, or at least the differences between them and real world conditions must be
   understood and accounted for."* (30 Nov, conversation.)
2. The folding study itself (headline above) — on his go.
3. Still open with the owner: the **build plan of purposes** (recommended B); the admin-tool **build** go-ahead.

## His working rules (keep)
His marked words or clear direction only; never your summary as his. No needless test runs; no asking for what the rules
grant; no narrating instead of doing. State a status only from a read of the system. Plain words, each item explained, options
with "no change", groups considered together. Workers in separate folders, narrow briefs, check their key claims. Stop
over-conservatism; never trace the record to put a conservative choice back on him.

## Products
- **civicsmith** (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. Stays halted until the tool changes are fully merged. ROOT #15 `session_012hdw2RQGkUErRLz5b4g42k`.
- **process3-probes**: no ROOT on this account — needed (his act) for the admin-tool trial.

## Implementation notes
- Decision record spans three files; new subjects/growth in `design-decisions-3.md` (<60,000); `decisions-index.md` routes
  each; update the design in the SAME PR as each decision (rule 4).
- `Length: N lines` headers on design/ and build/ files and starting texts: update when a line count changes.
- Starting texts <8,192 bytes and ≤10 rules (`starting_texts/process.md` is 6,148).
- Archiving the predecessor works via the claude-code-remote `archive_session` tool (same account/repo).
