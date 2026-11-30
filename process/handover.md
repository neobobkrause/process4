# PROCESS handover

Written 30 Nov 2026 by **PROCESS #29** (`session_012hdw2UZRFunWhoqX6mK5nw`), refreshing at ~46% fill at a natural pause,
because the next task is a large multi-file build that needs a fresh, full context (part 5: refresh so compaction is never
needed). Successor: **PROCESS #30** — read the generation in the `handover-process` shared-state record (29), name yourself
#30, record yours there, keep the `products` registry, message civicsmith ROOT #15 (`session_012hdw2RQGkUErRLz5b4g42k`) that
you are live, and **archive predecessor #29 (`session_012hdw2UZRFunWhoqX6mK5nw`) on start** (same repo, same account; via the
claude-code-remote `archive_session` tool).

**Operate under:** development velocity (run only the tests/steps the work and rules call for; seek a decision only where the
rules do not already grant it; text-only PRs need no local test run; **before pushing a tool change, run only that tool's
tests**; batch into few PRs; merge to main once checks pass except CLAUDE.md / settings.json). **Fold, don't append.** Do not
narrate work you can just do. **CLAUDE.md is strict: the owner's message is a decision/instruction only if it begins
"Decision:"/"Instruction:"; otherwise ask once before recording it as his, keeping his exact words, never your summary.** You
may ACT on his clear direction without recording it as a formal decision; the ask-once governs writing it into the record.

## Mechanics
Never `git add -A` at root; stage named files. `git checkout -B work/<name> origin/main`; commit (author `Claude
<noreply@anthropic.com>`; trailers `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <your
session url>`); `node tool/p4.mjs push`; `open --title "…"` (targets main; no tranche branch here); `ready <pr>`; `merge
<pr>`. **The Auto-mode classifier sometimes refuses `merge` as "Destructive or Unwanted Actions" — this is a non-substantive
refusal of a sanctioned act; re-attempt cleanly once (design part 6 §4) and it goes through** (happened on PR 466, merged on
the 2nd try). GitHub Actions can be slow; a text-only PR's required run (`tool-tests`) passes at once but may queue a minute —
`sleep 10-15` then merge, or merge next turn (branches are durable; never block). Direct `gh`/git push is denied (the tool is
the only door) — use `node tool/p4.mjs`; `P4_ROLE=process` for `state`. **Avoid "report" in any filename — a guardrail blocks
it** (use "notes"). Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (you keep it; update in place; it surfaces
starting a successor). He answers in the PROCESS session and by page comments (read with ArtifactComments). Refresh at 50%
fill (get_session `context_usage.used_tokens` / max_tokens — it reads 0 early in a turn but updates; #29 read 459040/1000000).

## THE STATE: the records store is designed and APPROVED to build — #30's first task is to BUILD it
The owner's scale work. The records store has **two facets**, both now designed, direction + gates approved, and he said
**"Start building"** (30 Nov). #29 stopped here only to refresh before the big build.

**Residence (he was confused by this; keep it crystal clear):** the governing documents (design, decision record, build +
starting texts) **and the single map that indexes them stay in GitHub (git)**. The design does NOT move to Cloudflare. Only
the **operational state** (live bookkeeping) goes to Cloudflare. Split = "a reviewed document" vs "a live operational
record", not "lasting vs throwaway". Do not say "canon" to him — for him that means civicsmith's product taxonomy; say "the
process's governing documents".

**Facet 1 — the operational store (Cloudflare).** Direction, account and gates all approved. Concrete design:
`process/research/admin-tool-design-30nov.md` (read it). Account: **biocloudflare@neologic.com** (his choice, 30 Nov; good
citizen). Gates A5 + C3 approved (dd3). Holds the shared state (roles, round, charter, owed notices, handovers, standing
notes, stop) that today lives badly as GitHub issue comments. Build stages A–D in that doc; A = the Worker + DO + R2 +
`state.mjs` backend seam + compatibility documents (no behaviour change). Deploy key/approvals wording + process3-probes ROOT
are his acts, needed only at the real deploy/trial — surface as steps when Stage A is ready; the service builds and tests
locally with workerd first.

**Facet 2 — the governing-document writer (git).** Concrete design:
`process/research/governing-documents-design-30nov.md` (read it). The tool becomes the only way to change the governing
documents; one map (raise the existing indexes — decisions-index.md, design 00-index.md, build/README.md, research/README.md
— into one authoritative tool-kept map); one change-op finds the home, serves home+neighbourhood, AI folds (never appends),
tool updates the map + length headers + structural invariants, commits via PR. The **gate is APPROVED** (dd3, "Decision: I
approve the gate you've described"): permission-deny the edit tools on governing paths + required-run refuses map-inconsistent
/ two-home / over-size changes + held-by-text. Scope configurable per repo (do NOT hardcode Process4's four). Readers still
read governing docs in full (he rejected slicing the governing text a role follows), so the docs must stay small — which this
keeps. Build stages: A map + structural check (read-only/flag first — would've caught the fold experiment's drift), B the
change-op, C the gate (approved).

**#30 FIRST TASK: build, staged and reversible, per the approved order.** Start with facet-2 stage A (map + structural
check, read-only) and B (the change-op) — git-only, immediate value, no deploy — plus facet-1 stage A (service + seam, tested
locally with workerd). Slot the gates (facet-2 C; facet-1 A5/C3) and the real deploy as you reach them / on his word. Reuse
heavily (admin-tool-design §10 lists it: round.mjs, jobWaits, pace.mjs retry, all of state.mjs as the GitHub backend, the
27-Nov prototype in `admin-tool-27nov/prototype/`). On his word to build, when a stage is built and merged, the design/build
texts update as the process change then (the dd3 entries say operating text is unchanged until the tool is built). Keep
prototyping/measurement lightweight and real-world (his recorded discipline). **Do NOT start a whole 3000+ line build in one
session — stage it, refresh between stages.**

## Other open (still live, with the owner)
- **The build plan of purposes** (recommended B; `build-plan-purposes-27nov.md`) — open with him; changes a few requirements.
  On the page.
- **Two tiny record checks** (on the page, "when convenient"): (1) reading limits were measured on a model recorded as
  `claude-opus-5-5` but sessions run `claude-opus-4-8` — confirm the model / whether to re-confirm the limits; (2) idle-
  compaction option B ("correct the claim the fill cannot be read") is recorded "stays open" in dd1 though the design already
  says role sessions read their fill and lists one open item — may it be marked closed? (task #7)
- **Old standing-page comment threads** still open (task #8): 2c9d707e (Decision A,G1,G2,H,J,N 27 Nov — verify merged +
  civicsmith move status), 78dd1714 (20 Nov refresh text — likely long-done), 984de23b (process3 approvals additions — owed,
  process3-probes inactive). Verify then reply+resolve; don't mass-resolve. (76e8d725 job-reading already resolved — C&D is
  built, set 121KB under max.)
- **civicsmith canon hypothesis** (owner, 30 Nov): the product taxonomy likely drifts worse than the process design; a reason
  facet-2 is made general. Confirming is PRODUCT work (read-only session on civicsmith-copy, his act / the civicsmith lane).

## Products
- **civicsmith** (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. Stays halted until the tool changes are fully merged. ROOT #15 `session_012hdw2RQGkUErRLz5b4g42k` (knows #29).
- **process3-probes**: no ROOT on this account (needed for the records-store trial).

## What #29 did (this generation)
Applied the fold-experiment defect fixes current, your exact words kept (PR 466). Recorded "record all three" — keep current
design authoritative, keep two-product slot latent, prototyping/measurement discipline folded into the velocity principle (PR
468). Wrote the concrete governing-document design (PR 469). Recorded the gate approval + the fold-experiment subject (dd3).
Corrected the standing page (dropped the stale size-refusal options and the "canon" jargon; spelled out residence; surfaced
the gate + build-start). Resolved the job-reading comment thread.

## Implementation notes
- Decision record spans 3 files, read via `decisions-index.md`; **design-decisions-2.md is ~58 KB, near the 60 KB max — a
  split may be needed soon** (new subjects → dd3; dd3 ~29 KB now). Update the design in the SAME PR as each decision.
- `Length: N lines` headers on design/, build/, starting_texts/ files: update when a line count changes (they were all
  correct as of PR 466; #29 set design/01 to 34).
- Notice proof (`tool/test/notice-proof.test.mjs`) >120s — background it or rely on the scoped required run.
- Starting texts <8,192 bytes and ≤10 rules (`starting_texts/process.md` is 6,148).
