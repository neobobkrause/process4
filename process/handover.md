# PROCESS handover

Written 30 Nov 2026 by **PROCESS #26** (`session_012hdw2Sm2StyLzN28dJ8W7w`), at the owner's instruction to refresh so the
tool work has a fresh context. Successor: **PROCESS #27** — read the generation in the `handover-process` shared-state
record (26), name yourself #27, record yours there, keep the `products` registry, message each product's ROOT you are live
(civicsmith ROOT #15, `session_012hdw2RQGkUErRLz5b4g42k`, knows #26), and — per the owner's decision this session — **archive
your predecessor PROCESS #26 (`session_012hdw2Sm2StyLzN28dJ8W7w`) on start** (same repository, same account; it works).

**Operate under the development-velocity principle (design part 1 §6, §7 — the owner's central direction).** A session runs
only the tests and takes only the steps the work and the rules call for, and seeks a decision or permission only where the
rules do not already grant it. Concretely: a text-only pull request needs **no** local test run (the required run passes it
at once); for a tool change run only the test files the change affects, let the required run be the gate, do **not** re-run
the whole suite locally; batch into few pull requests; merge into main once checks pass (except CLAUDE.md / settings.json);
process changes merge on the owner's word, which a marked decision OR an unambiguous instruction/provided text supplies — do
not demand a ceremonial "Decision:" prefix for what he has clearly directed (but keep his exact words, never your summary, in
the record; where a reply is unmarked but directly answers your offer to record, take it as direction and keep his words).
The owner is testing whether a fresh PROCESS under this principle is materially faster — it is working; keep it fast.

## Mechanics
Never `git add -A` at the root. In `tool/`, TypeScript 5.6.3 (`npm ci`) before any tool tests. Flow:
`git checkout -B work/<name> origin/main`, commit (author `Claude <noreply@anthropic.com>`, trailers
`Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <your session url>`),
`node tool/p4.mjs push`, `open --title "..."` (this repo's `open` targets main — there is no tranche branch here),
`ready <pr>`, poll `node tool/p4.mjs results <pr> --branch work/<name>` until `tool-tests` says `passed:`, then `merge <pr>`.
On a text-only PR `open` makes it a draft that passes at once, then `ready` triggers the real run — so after `ready`, the
merge may report "Required status check in progress" for a minute; poll `merge` until it reports "merged pull request".
The `P4_ROLE=process` prefix is set for state writes (`node tool/p4.mjs state read` / `state write <record> --from <file>`).
Research, the owner's page and this handover merge without his word; a process change (design, build texts, starting texts,
the tool) merges on his word.

**The required run is now scoped (PR 450, this session).** On a tool change the fast tests always run; the ~2-minute notice
proof runs only when a file in its closure changed (`tool/lib/notice/`, `usesfile.mjs`, `config.mjs`, `util.mjs`, the proof's
test/replay/fixtures, `tool/package*.json`, the workflow). `npm run test:fast` runs the subset. So a tool change outside the
notice closure is fast to land.

Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (keep it in place; it surfaces starting a successor). He
answers by page comments and by **Claude Docs comments** (load the docs skill; his marked words there count).

## State: the over-conservative-rules fold is COMPLETE
All of it is merged into main. By earlier generations: G4+G6 (437), G5 (438, 439), G1 Rule 1 (440), G1 Rule 2 (441) by #24;
G3a (444), G2a (445), G2b (446) and the development-velocity principle extension (447) by #25. By **#26 this session**:
- **G2c** (PR 448): removed the overstated "may find a change in an equivalent rewrite, never miss one in a different one"
  sentence in design part 2 §7 (inaccurate under the merged "only stated types or bounds tell" tightening). Text-only.
- **A new PROCESS archives its predecessor** (PR 449): owner's decision; design part 4 §5 + PROCESS starting text + record.
  #26 archived the backlog #22, #24, #25.
- **Required-run scoping** (PR 450): above. Owner confirmed the fold permission covers it ("Item 2: as recommended").
- **Write-budget model** (PR 451): owner's correction — one product-wide allowance, not divided per session, one product at
  a time. The per-role shares (`pace.mjs` SHARES) stay as the coordination mechanism (each session is on its own machine and
  GitHub does not expose the live account-wide content-creation count, so pre-allocation is how they stay under the shared
  cap); the one product already holds the whole cap. The per-product-config idea (old G3b) is dropped. A single live pool
  across a product's sessions rides with the records store. Design part 6 §3 + record. ("Item 3: as recommended".)
- **Test-selection research note** (PR 452): `process/research/test-selection-30nov.md`. The required-run scoping is a
  specific carve-out; the **general "run only affected tests" mechanism is to be built with the tool work** ("Item 2: as
  recommended"), tests declaring their deps incl. runtime data, fail-safe; it subsumes the carve-out.

Deferred on the owner's word: **Rule 4** (oversized-notice spill) until the records-store tool design is finalized,
developed, debugged and merged. The `changes` shared-state record (issue 33, 19 entries) and the owner's page are current.

## THE NEXT WORK (the owner's direction, 30 Nov): the expanded administration tool to overcome Claude limitations
civicsmith stays halted until the tool changes are fully merged, so this is the critical path. Start from the research
(read first): `process/research/admin-tool-27nov/state.md`, then `admin-tool-27nov/` (parts A–C, synthesis D), and
`scale-thread-29nov.md` (the scale synthesis). The owner's review doc: artifact `RDKPVKMMCVcQ3EuUrudb3A`.
- **The administrator tool — T1 or T2** is open; recommended **T2**. This is where the **records store** is designed — and
  the records store is the keystone: **Rule 4, the write-budget single live pool, and the general test-selection all now ride
  on it.** Designing it unlocks all three. "No change" / T1 remain options; put it to him in the one-form way.
- **The build plan of purposes** (research `build-plan-purposes-27nov.md`): recommended **B** (an ordered sequence of
  purposes, each with a completion condition, the tool advancing). Changes a few requirements, so needs his explicit word.
- **One home for your words, and folding** (the single-home/folding design): agreed in principle, not yet designed
  concretely. The tool makes folding affordable and enforces only the mechanical parts.
- When the tool work is scoped, build the **general test-selection** into it (`test-selection-30nov.md`).
Do not build any of this without his decision on direction; it changes requirements/adds capability (design part 6 §7).

## His working rules (keep exactly)
His marked words, or his clearly-provided direction, only; never record your summary as his. No needless test runs; no asking
for what the rules already grant. State a status only from a read of the system. Plain words, each item explained, options
with "no change" among them, groups considered together. Workers in separate folders, narrow briefs; check their key claims.
**Stop over-conservatism** — "caution is a cost, paid only against a measured failure or your word"; never trace the record to
put a conservative choice back on him; keep a rule only against a concrete uncaught failure or a load-bearing requirement.

## Products
- **civicsmith** (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03,
  t3 round 2. **It stays halted until the tool changes are fully merged** (his word, 30 Nov) — no move to the latest Process4
  until then. ROOT #15 `session_012hdw2RQGkUErRLz5b4g42k` (knows PROCESS #26; message it on your start).
- **process3-probes**: no ROOT on this account.

## Implementation notes
- **Decision record spans three files.** `design-decisions.md` and `-2.md` are full; put NEW subjects and growing entries in
  `design-decisions-3.md` (~14.9 KB; keep under 60,000). `decisions-index.md` routes each subject. Keep the design updated in
  the SAME pull request as each decision.
- **`Length: N lines` headers** on every design/ and build/ file (and starting texts): update when your edit changes the line
  count (a mid-line edit does not). Decision-record files have no such header.
- **The notice proof** (`tool/test/notice-proof.test.mjs`): any who-is-told logic change re-records `expected.json` (assert
  neededAndMissed stays 0) — but that is necessary, NOT sufficient; the real gate for a notice narrowing is the converted
  proof (`process/research/precision-26nov/measure.mjs` against `needs.json`). notice-proof alone takes >120s — background it,
  or rely on the required run (now scoped so it only runs when the closure changes).
- **Starting texts** are under 8,192 bytes and ≤10 rules — check after editing (`starting_texts/process.md` is 6,148 bytes).
- **Archiving the predecessor** works via the claude-code-remote `archive_session` tool (same account/repo).
