# PROCESS handover

Written 29 Nov 2026 by **PROCESS #24** (`session_012hdw2V9mUhRCbmNw6fc5Nt`), at its refresh point, on its own judgment
(context unreadable in this environment — `get_session` `context_usage` reports 0 — so refresh comes at a natural pause,
per design part 4 §5). Successor: **PROCESS #25** — read the generation in `handover-process` (24), name yourself #25,
record yours there, keep the `products` registry, and message each product's ROOT you are live (civicsmith ROOT #14 knows
#24). Never `git add -A` at the root. In `tool/`, TypeScript 5.6.3 (`npm ci`) before tests. Flow:
`git checkout -B work/<name> origin/main`, commit (author `Claude <noreply@anthropic.com>`, trailers
`Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>` and `Claude-Session: <your session url>`),
`node tool/p4.mjs push`, `open --title "..."` (prints "into main"; this repo's `open` targets main — there is no tranche
branch here), `ready <pr>`, then poll `node tool/p4.mjs results <pr> --branch work/<name>` until the required run
`tool-tests` says `passed:`, then `merge <pr>`. Research, the owner's page and this handover merge without his word;
process changes merge only on his marked word. The required run runs the full tool suite (`npm test`, ~90s with
notice-proof) only when a tool file changes; a text-only pull request passes at once.

Owner's page: https://claude.ai/artifact/3eWSU2EvP27ttdJBZGjDJT (keep it in place; it surfaces starting #25). He answers by
page comments and by **Claude Docs comments** (load the docs skill; his marked words there count); his comments arrive as
webhook notifications — read via the docs connector, reply in-thread with a docs `create`, never ArtifactComments.

## The over-conservative-rules fold — STATE (the owner's marked decision authorises every merge)

The owner's marked decision (29 Nov, recorded in the **`changes`** shared-state record, issue 33, last entry: "Decision:
adopt the Group 1–6 recommendations as written in the rules-to-remove doc …" resolved by "keep the internal walk as-is,
package/host retest removed") adopts the whole fold. **That recorded decision authorises each fold pull request's merge**
(rule 3). The implementation map is `process/research/conservative-rules-implications-29nov.md` (read it first). His exact
dated words and a per-group summary are in **`process/design-decisions-3.md`** (a new third decision-record file — see
"Decision record" below).

**DONE and merged (into main):**
- **G4 + G6** (PR 437): removed "foresee the others" (04 §10); failure-count now escalates to ARCH as a design question at
  the third failed run, no replace-and-try-twice (04 §10, build 1b cmd 15 `failed-runs`, ARCH rule 2); account-switch sweep
  made trial-only (build 6 §5); "three refusals stop the session" folded into the clean-re-attempt path (06 §4 + every
  starting text, 01 §7 rows). Internal walk kept as-is.
- **G5** (PRs 438, 439): R19 lifted to guidance (no place; removed the two R19 emitters + the assigned-binding scan +
  `narrower` in refs.mjs); R13 narrowed to job discipline (02c; the tool never enforced it); R21's timer part lifted —
  setTimeout/setInterval/setImmediate + clears reclassified `in` in facilities-build.mjs, **facilities.json regenerated**
  (`node tool/lib/notice/facilities-build.mjs`), timers removed from refs.mjs STARTS. R20 and @overload stay BANNED (held as
  reader work — his resolved choice). R16/S4, product .d.ts, template-literal/mapped, R22 kept.
- **G1 Rule 1** (PR 440): the 199-module-notice fix. An outside place the tool cannot name the module for now reaches only
  the module's transitive providers, not every earlier module. New sentinel **`PROVIDERS = '^'`** in usesfile.mjs: refs.mjs
  `place()` emits `^` for a generic place and `*` (ANY) only for an unresolved computed import (marked `unresolvedImport`);
  notice.mjs resolves `^` against the user's live import reach (`transitiveReach` in usesfile.mjs, memoized). Backward-
  compatible: old `*` and no-mayRefer still read as every-earlier (safe over-tell). **Verified on the notice proof: 0 new
  misses, over-telling 788→629.** A place with no `mayRefer` still reads `*`.
- **G1 Rule 2** (PR 441): a told job's related tests no longer collapse to whole on a MOCK notice — the mock's recorded
  places pick the mocking tests (the existing place/reaching machinery; `own` includes test files). related.mjs: mock
  excluded from the whole-module filter. Package notices still run whole (removed by G2). Cannot-follow already uses the
  import graph (steps 1–2). The no-uses-file whole branch kept as a DEFENSIVE fallback for a missing/unreadable uses file
  (dead for a told job, but safer than narrowing a corrupt file).

**REMAINING (all authorised by the same recorded decision; do each as its own pull request):**

1. **G1 Rule 4 — notice comment-spill, not collapse to whole.** When a notice is too large for one job-block comment, it
   collapses to `whole` (→ whole-module tests). Narrow: spill the notice across comments (the existing record-spill, build 5
   §1, "a record of 60,000 characters or more is written in as many comments as it needs"); collapse to whole only a single
   reason that alone exceeds a comment. Sources of the `whole` collapse: `tool/lib/noticecomments.mjs:63` (`whole: () => …
   too large for one comment`) and `tool/lib/commands.mjs:398` (`tooMany` — "has N reasons, too many for the job block").
   Build 5 §1/§5 and build 1b (notify/the job block). **Note:** the research says this is INTERIM — a Cloudflare store
   (open scale thread) would move records off 65,536-char comments and moot Rule 4. Low priority; confirm with the owner if
   the store is coming before investing.

2. **G2 — over-detection narrows (three sub-items):**
   - **Package/host version-bump auto-notify REMOVED** (his resolved choice; design 02 §7 point 4, and "What a told module
     does" point 4). Remove the telling on a package version change (uses-file `packages`) and a host version change (facility
     list `versions`). Sources in `tool/lib/notice/notice.mjs` ~820–861 (the package/host told-block: `told.push({user,
     reasons:[{module:'package …', package:…, places:[]}]})`) and the version-change detection (~785). After removal there are
     NO package reasons, so Rule 2's "package → whole" branch becomes dead (fine). Exposure (a silent package break) is caught
     at the using module's next job, the walks, and the release-time install/update. Also drop "a package's or the host's
     version changed" from ARCH rule 2's `notify` parenthetical (starting_texts/arch.md) and build 1b's `notify`/`push`
     descriptions that mention the version-bump notify. Requirement flag (his marked approval covers it).
   - **Mock telling narrowed** to an actual interface change of the mocked member (design 02 §7 point 3; notice.mjs ~689–696,
     the mock told-block currently fires on ANY provider file change). Narrow so a mock is told only when the mocked member's
     interface actually changed, not on any change to the provider's files.
   - **Equivalent-rewrite precision** (the precision-26nov tightening): adopt it in the tool (what-changed/means), keep exact
     stated-type/bound comparison and `--same`, drop the standing licence to over-report in the computed-means parts. Measured
     281→ fewer with 16→1 real misses. Research: `process/research/precision-26nov/`. Re-record the notice-proof expected.json
     after (see the rerecord script note below) and VERIFY neededAndMissed stays 0.

3. **G3 — merge wait + shares:**
   - **Merge wait narrowed to DIRECT providers** — drop "and theirs in turn" (design 02 §8; the merge-hold logic in
     `tool/lib/commands.mjs` merge/`waits for`, and build 1b command around "The modules it uses are the providers its uses
     file names, then theirs in turn"). Keep the direct-provider wait and the no-uses-file direct-import fallback. Requirement
     flag. The notice carries transitive ripples post-merge, so the transitive wait is catch-in-advance that scales with depth.
   - **Per-product shares config** — make the per-role GitHub-write shares a per-product process-config value (build 2d the
     process config; `tool/lib/pace.mjs` the shares). The 30-minute cap figure is freely tunable (it loses no work). Keep the
     mechanisms (they each track a published GitHub limit).

**His-call items (NOT in this decision; raise only when he wants, never as caution):** install+update confirmed before a
public release (03 §6 / 01 §2); the external-walker count starting at one (03b §5).

**After the fold — the open scale thread** (his word owed): the build-plan of purposes; single-home/folding; the
administrator tool (T1/T2, the 28 opportunities). Read, in order: `process/research/scale-thread-29nov.md`,
`admin-tool-27nov/state.md`, `build-plan-purposes-27nov.md`, owner review doc https://claude.ai/artifact/RDKPVKMMCVcQ3EuUrudb3A.
Capability couplings (rules-to-remove doc): Rule 4 ↔ a store; Rule 5 ↔ the build-plan; 3e ↔ the merge-queue.

## Implementation notes I learned (save the successor time)

- **Decision record.** `design-decisions-2.md` was AT the 60,000-byte single-text max, so I opened **`design-decisions-3.md`**
  (same pattern as file-1→file-2; answers the open split item, part 10 §2 item 10 — report it to the owner). The master fold
  entry with his exact words lives there. **Put all NEW decision-record content in file 3**; update specific file-1/file-2
  entries only in place and keep them under 60,000 (I had to trim twice). `decisions-index.md` routes the fold subject to
  file 3. Keep the design updated in the SAME pull request as each decision (part 5 §4).
- **`Length: N lines` headers.** Every design/ and build/ file (and starting texts) declares its line count near the top;
  update it whenever your edit changes the line count (I had to fix design 06, build 06).
- **The notice proof** (`tool/test/notice-proof.test.mjs`, `expected.json`): any change to who-is-told re-records it. I used a
  throwaway script (`/tmp/.../scratchpad/rerecord.mjs`, gone now) that imported `{SERIES, answer, listChanges, readChange}`
  from `test/notice-replay.mjs`, recomputed each change's `{told, refuses}`, **asserted no module in `needs` became missed
  (neededAndMissed must stay 0 — this is the safety check)**, rewrote `expected.json` (`JSON.stringify(data, null, 1)`), and
  recomputed `totals`. Add a `rerecorded` reason per changed entry. notice-proof alone takes >120s — run it backgrounded.
- **Starting texts** are under 8,192 bytes and ≤10 rules — check after editing.
- Tool-test rule: before pushing a tool change, run the tool's tests (I ran the full `npm test`; the required run does too).

## His working rules (keep exactly)
His marked words only ("Decision:"/"Instruction:"); ask once if something sounds decided without the mark; never record your
summary as his. No timing/speed measurements. State a status only from a read of the system. Documents he can review and pick
in, each item explained, plain words. Workers in separate folders, narrow briefs; check their key claims. **Stop over-
conservatism** — "caution is a cost, paid only against a measured failure or your word"; never trace the record to put a
conservative choice back on him. Keep a rule only against a concrete uncaught failure or a load-bearing requirement.

## Products
- civicsmith (`neobobkrause/civicsmith-copy`, `p4-tranche`): HALTED on his word since 06:06Z 27 Nov, Process4 7916c03, t3
  round 2. ROOT #14 `session_012hdw2Qwh67ymDJtvrqyMTm` (knows PROCESS #24); coordinator #16 `session_012hdw2S6GJTs5q2r99QFT6G`.
  Once the fold is done and he approves, civicsmith can move to the new version (the fold directly fixes what halted it).
- process3-probes: no ROOT on this account.

## Lessons
- The fold's scale killers are Rule 1 (notice reach) and Rule 2 (related tests) — both DONE and the measured wins verified.
- Rule 1/Rule 2 proved the notice machinery is subtle: verify every narrowing keeps the notice SOUND (no module that needs
  telling/testing is missed). The notice proof's `needs`/neededAndMissed is the guardrail — use it.
- Check a claim before telling him; his marked words only. Verify workers' figures.
