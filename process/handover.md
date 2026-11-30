# PROCESS handover

Written 30 Nov 2026 by **PROCESS #25** (`session_012hdw2Sc8R7GqBcUZW1NEtz`), at the owner's instruction to refresh.
Successor: **PROCESS #26** — read the generation in the `handover-process` shared-state record (25), name yourself #26,
record yours there, keep the `products` registry, and message each product's ROOT you are live (civicsmith ROOT #15,
`session_012hdw2RQGkUErRLz5b4g42k`, knows #25).

**Operate under the new principle (design part 1 §6, in force this session — this is the owner's central direction).**
A session runs only the tests and takes only the steps the work and the rules call for, and seeks a decision or permission
only where the rules do not already grant it. Concretely: a text-only pull request needs **no** local test run (the required
run passes it at once); for a tool change run only the test files the change affects, and let the required run be the gate —
do **not** re-run the whole suite locally; batch work into few pull requests; your standing approvals let you merge into main
once checks pass (except CLAUDE.md / settings.json), and process changes merge on the owner's word, which an unambiguous
instruction or his provided text supplies — do not demand a ceremonial "Decision:" prefix for what he has clearly directed.
The owner refreshed #25 to test whether a fresh PROCESS, with this principle in the design, is materially faster. Prove it.

Mechanics. Never `git add -A` at the root. In `tool/`, TypeScript 5.6.3 (`npm ci`) before any tool tests. Flow:
`git checkout -B work/<name> origin/main`, commit (author `Claude <noreply@anthropic.com>`, trailers
`Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <your session url>`),
`node tool/p4.mjs push`, `open --title "..."` (prints "into main"; this repo's `open` targets main — there is no tranche
branch here), `ready <pr>`, then poll `node tool/p4.mjs results <pr> --branch work/<name>` until `tool-tests` says
`passed:`, then `merge <pr>`. The required run `tool-tests` runs the full tool suite only when a tool file changes
(tool/, shims/, job.md/walking-session.md, the workflow); a text-only pull request passes at once. Research, the owner's
page and this handover merge without his word; a process change merges on his word.

Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (keep it in place; it surfaces starting a successor). He
answers by page comments and by **Claude Docs comments** (load the docs skill; his marked words there count).

## The over-conservative-rules fold — STATE (the owner's recorded decision of 29 Nov authorises each merge)

Decision in the `changes` shared-state record (issue 33). Implementation map:
`process/research/conservative-rules-implications-29nov.md`. His dated words + per-group summary:
`process/design-decisions-3.md`.

**DONE and merged into main:**
- **G4+G6** (PR 437), **G5** (PRs 438, 439), **G1 Rule 1** (PR 440), **G1 Rule 2** (PR 441) — by PROCESS #24.
- **G3a** (PR 444): merge wait narrowed to DIRECT providers — dropped "and theirs in turn" (design 02 §8, `uses.mjs`
  `usesOf`, build 1b cmd 6). A transitive ripple is carried by the notice after the provider merges.
- **G2a** (PR 445): package/host version-bump auto-notify REMOVED (his resolved choice). `versionNotices`/`packageVersions`
  deleted from `notice.mjs` + the loop in `notify.mjs`; the uses-file `packages` recording and facility `versions` stay for
  the check/reader. design 02 §7, build 1b/5b/5c, arch.md, who-is-told tests. `notice()` untouched → notice-proof unchanged.
- **G2b** (PR 446): mock telling narrowed to a real interface change of the mocked member (`notice.mjs` gates the mock
  reason on the member being a changed item; point 1 already covers changed-member mocks). notice-proof unchanged.
- **Development-velocity principle** (this handover's PR, text-only): the operational-caution extension above, in design
  part 1 §6, with the real-scale clause reworded; decision entry moved to `design-decisions-3.md` (file 2 was full).

**REMAINING (lower-value; the owner said the new PROCESS finishes the plan):**

1. **G2c — equivalent-rewrite precision: essentially DONE; only a text cleanup remains.** A worker verified against the real
   measurements (`process/research/precision-26nov/measure.mjs`) that the precision tightening was already merged on 26 Nov
   (the "only stated types or bounds tell" decision). The residual computed-means parts that still tell (`instances`,
   `needsThis` in `notice.mjs` `compareItem`) **cannot** be dropped — dropping them adds **15 real misses** on the converted
   proof (e.g. Y02, Z05, V04, U07, T01: a value becoming a class instance / needing `this`, where the stated type is
   unchanged so this is the only signal). Keep them; `--same` is the valve for the over-reports. So remaining G2c = remove
   the now-redundant licence sentence "The tool may find a change in an equivalent rewrite, never miss one in a different
   one." from `design/02-...md` §7 ("What changes", ~line 90), optionally narrow the over-approximation comment in
   `means.mjs` (a tool file → triggers the required run, so weigh it), and record the finding. **No expected.json change.**
   **Do not try for "16→1"** — that is a separate additive proposal (misses.md P1–P4), not this item.
2. **G3b — per-product write-shares** (`pace.mjs` SHARES → a process-config value): tuning only; **no current need** (one
   product runs). The 29-Nov decision called the shares "tunable," not "build now." Recommend defer unless/until two
   products run. Do not build unneeded config plumbing.
3. **Rule 4 — oversized-notice spill** (`noticecomments.mjs`, `commands.mjs` `tooMany`): interim; likely mooted by a hosting
   record store (open scale thread). Recommend defer; confirm with the owner before investing.

**The gate fix the owner wants (stop needless test runs — his repeated direction this session):** scope the required run so
it does not replay the ~2-min notice-proof on tool changes that cannot affect it (run the notice-proof only when the notice
closure changes — `tool/lib/notice/**`, `usesfile.mjs`, the proof fixtures/helpers; always run the fast tests). Workflow is
`.github/workflows/tool-tests.yml`; add a `test:fast` script. Within standing approvals (workflow change, merge once checks
pass), but it is a process change so land it on his word (he directed it this session). **CRITICAL soundness finding from the
worker:** `neededAndMissed==0` on `expected.json` is **necessary but NOT sufficient** to validate a notice narrowing — on the
unconverted fixture every module is also told via outside-standard places, masking misses. The real gate is the **converted
proof** (`precision-26nov/measure.mjs` against `needs.json`). Use it before any further notice narrowing, and have the gate
fix keep that in mind.

## His working rules (keep exactly)
His marked words, or his clearly-provided text/instruction, only; never record your summary as his. No needless test runs; no
asking for what the rules already grant (the new principle). State a status only from a read of the system. Plain words, each
item explained. Workers in separate folders, narrow briefs; check their key claims. **Stop over-conservatism** — "caution is
a cost, paid only against a measured failure or your word"; never trace the record to put a conservative choice back on him.
Keep a rule only against a concrete uncaught failure or a load-bearing requirement.

## Products
- civicsmith (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. ROOT #15 `session_012hdw2RQGkUErRLz5b4g42k` (knows PROCESS #25). Once the fold is done and he approves, civicsmith
  can move to the new version (the fold fixes what halted it).
- process3-probes: no ROOT on this account.

## Implementation notes
- **Decision record spans three files.** `design-decisions-2.md` is full (~58 KB after this move); put NEW subjects and
  growing entries in `design-decisions-3.md`; update file-1/file-2 entries only in place and keep them under 60,000.
  `decisions-index.md` routes each subject to its file. Keep the design updated in the SAME pull request as each decision.
- **`Length: N lines` headers** on every design/ and build/ file (and starting texts): update when your edit changes the
  count. Decision-record files have no such header.
- **The notice proof** (`tool/test/notice-proof.test.mjs`): any who-is-told logic change re-records `expected.json` (keep
  `needs`; assert neededAndMissed stays 0) — but see the worker's finding above: that is not a sufficient gate; the converted
  proof is. notice-proof alone takes >120s — background it.
- **Starting texts** are under 8,192 bytes and ≤10 rules — check after editing.
