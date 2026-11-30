# Single-home map — design parts 6, 7, 8, 9, 10 (group G3)

Map of every distinct rule/subject in the ten files of parts 6–10, with its home and its single-home status.
Files: `06-rules-permissions-and-changing-the-process.md`, `06b-the-approvals.md`, `06c-the-tool.md`,
`06d-changing-the-process.md`, `06e-process4-develops-itself.md` (part 6); `07-harness-claude-code.md`,
`07b-unproven-acts-settings.md` (part 7); `08-harness-codex.md` (part 8); `09-hosting-cloudflare.md` (part 9);
`10-open-and-unproven.md` (part 10).

Cross-checked against `design/00-index.md`, the three decision records and `decisions-index.md`.

**Design-structure note (governs the whole map).** Parts 1–6 are harness- and host-neutral; **part 7 carries each
neutral term onto Claude Code, part 8 onto Codex, part 9 onto Cloudflare** (00-index §1, §4). So where a part-7/8/9
row names a term from part 6 and says what carries it, that is the design's **intended one-directional mapping**, not
a free duplicate: the neutral rule is homed in parts 1–6, the carrier row is homed in 7/8/9. **Part 10 is a declared
gather-point** (10 L5: "Most items are also marked where they belong in parts 1 to 9. This part gathers them").
Items it restates are flagged "gather-restatement (intended)" and the home is named. Genuine defects are called out
and carried into `design-audit-g3.md`.

Section numbers follow each part (a part split across lettered files shares its section numbers).

---

## Part 6 — rules, the tool, changing the process

| # | Rule / subject (one line) | Home (file · §) | Single-home status |
|---|---|---|---|
| 6.1a | Three things hold a rule whatever a session intends: owner's standing approvals (judged by the permission checker), the forbidden-commands list, GitHub's own rules (= owner's settings) | `06` §1 | Stated once here. Restated as a Codex gap at `08` §2 ("The three things that hold a rule", carrier). Cross-group: glossary-level mention in part 1 / part 4 — **cross-check** "three enforced holders". |
| 6.1b | Every other rule is held by text (instructions + this document); a known limit | `06` §1 | Home here. General form of 6c.5f and 10.6; restated `07` tbl L40, `10` §6 L102 — see 6.1c / 10.6a. |
| 6.1c | The tool guards against mistakes, not against a session that sets out to defeat it; a known limit | `06` §1 | Home here. Related to `06c` §5 ("PROCESS answers a finding needing a deliberate attack with 'no change'") — distinct facet. |
| 6.3a | Forbidden-commands list takes away, from every session: every direct push, every GitHub command, ordinary merge commands, history overwrite, branch delete, web-UI file writes — so **the tool is each session's only door to GitHub**; one exception, the first fetch of the process+tool is not made by the tool | `06` §3 | Content of the list homed here. **"The tool is each session's only door to GitHub" is also in `00-index` §6 glossary (OUTSIDE group) — cross-check flag.** List also carried at `07` tbl L15 (deny list in settings.json), `08` tbl ("Not known"); and kept/placed rules at `06b` §2 — distinct facets (contents vs carrier vs custody). |
| 6.3b | Sessions act as a second GitHub account that can push/merge but not change settings; no branch deleted or overwritten; tranche branch takes a change only by PR with its required run passing | `06` §3 | Home for the account/branch rule. Carried/elaborated by `07b` §4 acts 2–5, 10 (owner's setup). Cross-group: tranche-branch/required-run also in parts 2–3 — **cross-check**. |
| 6.3c | GitHub's published limits kept with a margin; per-role shares ≈95% of each limit (account-wide); **budget is one product-wide allowance, not divided per session or per product**; the live single pool needs a shared fast store, deferred to the records store (part 10) | `06` §3 | Home for the design statement. Matches the latest decision (dd3 "GitHub write budget", 30 Nov) and dd2 "GitHub's limits". **Minor cross-ref defect:** "(part 10)" — part 10 has no records-store / live-write-pool item to point at (see audit X2). |
| 6.4 | Working rules from the permission checker: one judged act per command; a refused act never reworded or handed on; a non-substantive refusal is re-attempted cleanly and bounded; a genuinely unsanctioned act and a relayed consent are never retried | `06` §4 | Home here. Same rule stated in dd "A refused act…" pt 2 (record, not design). Three-refusals-stop folded out (dd3 Group 6) — design already clean. Trial exercise of it at `10` §4 item 10 (gather). |
| 6.6 | A process fault: no product session fixes/works-round it; path session→ARCH→coordinator→PROCESS (else surfaced on the standing page); description written once, passed unchanged; a fault that stops work waits at PROCESS, other work goes on | `06` §6 | Home here. Cross-group: fault concept also in part 1 §6 (architecture bug vs implementation error) and part 4 — **cross-check** "process-fault path". Restated in trial `10` §4 item 10 (gather). |
| 6.2a | Standing approvals: what they are; drafted by PROCESS/coordinator (or the setup session) and shown to him, or typed by him; placed unchanged in a PR that changes only that file; he merges by clicking Merge; a draft has no effect until landed; no session changes/merges his approvals on its own | `06b` §2 | Home here. Glossary stub at `00-index` §6 ("Standing approvals"). Open-item restatement `10` §1 item 1 (gather). |
| 6.2b | A session loads the approvals only at start; an edit goes with a restart of ROOT; no session compares loaded vs newest | `06b` §2 | Home for the rule. Carrier at `07` tbl L14 (CLAUDE.md "read once when a session starts"); the un-proven converse at `07b` §3 ("approvals reaching a session after start"). Intended rule+carrier layering. |
| 6.2c | The forbidden-commands list is one technical list for every repo; PROCESS keeps it; changed only as a process change on the owner's marked decision; copied unchanged into a repo by a PR he lands | `06b` §2 | Home for custody/placement. Complements 6.3a (contents) and `07`/`08` carrier rows. |
| 6.2d | Where the two files live and how they are first landed / later edited (main then tranche branch; branch-divergence resolved by the owner's own committed version, GitHub buttons; no session resolves it) | `06b` §2 | Home here. Carried by `07b` §4 acts 7–8. |
| 6.2e | **Unproven:** the checker lets a session place his approved text in his approvals file; and the route works in a repo whose approvals forbid a session to change that file only once approvals allow | `06b` §2 | Home. Gather-restatement at `10` §3 ("The owner's approvals placed by a session"). |
| 6.2f | **Open (the owner):** the wording of his Process4 approvals and his word on the forbidden commands | `06b` §2 | Home. Gather-restatement at `10` §1 item 1 (the one open-with-owner item), near-verbatim — intended. |
| 6.5a | The tool is the process's small program; it does only the enumerated acts (branch, push, PR lifecycle, merge, release, next-job, means+notices, uses files, round/finish decisions, test record, shared-state read/write, walk issue, dropped-tranche restore, in-test check+two refusals, read required-run record) | `06c` §5 | Home. Glossary stub `00-index` §6. Individual acts have decision homes across dd/dd2 and build text 01b. |
| 6.5b | The tool **refuses no work for size and holds none of the checks that could stop work** | `06c` §5 | Home. **DESIGN-vs-RECORD mismatch:** the owner approved gates A5 (tool declines work while a stop stands) and C3 (sizes measured against limits) on 30 Nov (dd3 "administrator tool"). Known pending reconciliation — see audit S1. |
| 6.5c | The tool has its own tests; they test no product; run only where the tool is changed (PROCESS before push; required run in the process repo only on a tool-changing PR, else passes at once); include recorded changes exercising the notice | `06c` §5 | Home. Matches dd2 "When the tool's own tests run". |
| 6.5d | The AI builds the tool, before anything is in force | `06c` §5 | Home. |
| 6.5e | A product names one fixed process version in its config; a tranche runs on that one version; each session fetches its own copy outside working files; **no session edits its copy — held by text** | `06c` §5 | Home for the rule. Carrier at `07` tbl L40 (same "held by text"); and dd "Moving a product to a Process4 version" pt 3. Intended rule+carrier. |
| 6.5f | PROCESS answers a finding against the tool that needs a deliberate attack with "no change" unless the owner says otherwise | `06c` §5 | Home. Instance of 6.1c + dd "caution is a cost". |
| 6.5g | **Unproven:** the tool is built but has not run in a process in force; whether its merges pass the checker at a real rate is unmeasured | `06c` §5 | Home. Gather-restatement `10` §3 ("The tool…"). |
| 6.7a | Owner's words on how the process is changed (verbatim block) | `06d` §7 | Home (design carries the quotation; dd keeps his dated words too). |
| 6.7b | A change must not add a new test, gate, review or stop; may only correct or remove what is broken; "no change" is always an option; any change is explained to the owner; no product session changes the process or adopts a changed one | `06d` §7 | Home. Cross-group: the velocity/caution principle is part 1 §6–7 and dd "Development velocity" — **cross-check**. Note the A5/C3 gates (6.5b) are owner-approved exceptions to "no new gate". |
| 6.7c | The means of a version move: owner's one instruction to the coordinator → ARCH resolves `latest-version`, config PR, then workflow PR → sessions refresh onto it losing no work; coordinator tells the owner when all are on it | `06d` §7 | Home in design. Matches dd "Moving a product to a Process4 version" and dd2 "limit on depth / fresh ROOT" (ROOT fetches, is not taken over for a move). |
| 6.7d | Owner starts/refreshes PROCESS; PROCESS works in the process repo with him; coordinator can talk to it and surfaces its start/refresh on the standing page; coordinator finds PROCESS via the roles record `process` field | `06d` §7 | Home in design. Matches dd "PROCESS: who starts it and how others find it". Gather-restatement `10` §3 ("Cross-repository acts… PROCESS is started and refreshed by the owner"). **Unproven with two products** flagged in-line. |
| 6.7e | PROCESS runs one session at a time, keeps its own folder, records research before proposing; reads in full the design + its handover, and reads research/decisions/build-texts through their indexes | `06d` §7 | Home in design. Matches dd2 "What PROCESS reads in full". |
| 6.7f | PROCESS writes the owner's approving words into the record, exactly as typed, with the date; nothing else counts as approval | `06d` §7 | Home in design. Mirrors CLAUDE.md ("A message… is a decision or an instruction only when it begins Decision:/Instruction:") and dd "How the owner's marked words reach the record" — **cross-check** (part 5 / part 1). |
| 6.7g | **Unproven:** nothing physical stops a product session from changing the process's files or moving to a changed process | `06d` §7 | Home. Gather-restatements `10` §3 and `10` §6 L102 (two within part 10) — see 10.6a. |
| 6.8a | PROCESS may have lanes of its own and starts them | `06e` §8 | Home. Glossary stub `00-index` §6 ("Onboarding lane"). |
| 6.8b | The onboarding lane: one per product; talks to PROCESS; plans the move and writes the conversion plan; keeps the product's waiting-page with fully-detailed acts; writes the setup brief; ends when ROOT has started | `06e` §8 | Home in design. Matches dd "Onboarding and setting up a product". Conversion-plan open-item gather `10` §2 item 2. |
| 6.8c | Where the lane starts (GitHub setup steps); a GitHub token made only where sessions do not act on GitHub through the connection | `06e` §8 | Home. Carried by `07b` §4 acts 1–5; token rule also dd "Onboarding" pt 3. |
| 6.8d | How the lane reads the product: it does not touch the product's repo/accounts/services; the owner starts a read-only session with the lane's brief; its report reaches the lane by message or through the owner | `06e` §8 | Home. Carried by `07b` §4 act 8. |
| 6.8e | Every onboarding setting change (GitHub or hosting) is the owner's own click from the lane's page; no session is given the means | `06e` §8 | Home. Restated/carried `07b` §4 (acts 3–6) and `09` carrier. |
| 6.8f | **Unproven:** an onboarding lane carried through to a product's ROOT starting | `06e` §8 | Home. Gather-restatement `10` §3. |
| 6.8g | On a new model version, PROCESS puts one question to the owner: which parts / checker-driven working rules may no longer be needed; nothing removed unless he says so | `06e` §8 | Home. No duplicate. |

---

## Part 7 — Claude Code carrier

| # | Rule / subject | Home (file · §) | Single-home status |
|---|---|---|---|
| 7.1 | The carrier table: what each neutral term of parts 1–6 is on Claude Code (session, approvals→CLAUDE.md block, forbidden→settings.json deny, auto mode+checker, start/message/interrupt, scheduled wake, secret values→cloud-env settings, instruction files, fill level→`get_session.context_usage`, compaction, run-time limits, archiving, notification, pages, naming, model/effort, planned replacement, depth 8→`lineage`, shared state→GitHub, GitHub connection, browser, copy-of-process, cost) | `07` §1 | **Carrier home** for each row. Each maps a neutral rule homed in parts 1–6; these are the intended one-directional mappings, not duplicates. Cross-links noted per row in the part-6 table (6.2b, 6.3a, 6.5e). "Open (a session): where cost can be read" also gathered at `10` §2 item 3. |
| 7.2 | Reading as measured on Claude Code: plain read whole to ≈25,000 tokens (≈76k/63k bytes); a file past the cut returns partial with no notice; a file over 256 KB refused | `07` §2 | Home. Cross-group: the 60,000-byte single-text maximum is homed in **part 5 §2** (and dd "The reading values") — **cross-check**; `07` §2 only cites it. |
| 7.3 | Not proven on Claude Code (branch ~1h old; late approvals; browser→dev site; cross-repo session-lifecycle refused even with settings; cross-repo shared-state read refused/403; cross-account reach unavailable; ~50 live-session ceiling; a program reaching GitHub at a real rate, REST only) | `07b` §3 | Home for the measured detail. Gather-restatements at `10` §3 ("Cross-repository acts", "Everything listed as not proven on Claude Code"). Cross-account-one-account also dd "Claude accounts…". |
| 7.4 | The owner's acts to start a product (acts 1–10): GitHub account, access, repo settings, branch rule, Claude↔GitHub connection, tokens+secrets, approvals landed (process then product), setup session writes first files + tranche branch, start ROOT, branch rule after required run | `07b` §4 | Home (the ordered list; 06b §2 L18 points here). Matches dd "Onboarding" pt 4. Gather-restatement `10` §3 ("The owner's acts to start a product"); trial order (act 10 before 9) noted in dd, not a design conflict. |
| 7.5 | The permissions-management settings: `autoMode.environment`+`autoMode.allow` (+`$defaults`); why (checker else refuses internal cross-repo msgs); where written (`~/.claude/settings.json` by the env setup script, with `idleCompaction:false`); the setup/account-switch check; unproven (reduce refusals to zero; honouring idleCompaction) | `07b` §5 | Home. Referenced by `07b` §3 L14, `07b` §4 act 6, `08` §2 (Codex gap), and dd "Claude accounts, the environment's settings, and an account switch". Account-switch gather `10` §2 item 11. |

---

## Part 8 — Codex carrier

| # | Rule / subject | Home (file · §) | Single-home status |
|---|---|---|---|
| 8.1 | The Codex carrier table (mostly "Not known"): session, approvals, forbidden, checker, start-another, message, interrupt, scheduled wake, instruction files (`AGENTS.md`, 32 KiB), worker, fill level (absent), compaction, run-time, replacement, archiving (absent), notification, shared state (host file), owner↔role, depth 4, model/effort, pages, grouping, naming, seeing jobs, starting instructions, reading-a-file limit | `08` §1 | **Carrier home** for Codex. Parallel to `07` §1 by design (per-harness table); not a duplicate of part 7. |
| 8.2 | Rules of this design Codex cannot yet be shown to keep (fill-level refresh; the three holders; the permissions-mgmt settings; message wakes receiver; each role its own session; grouping/archiving; phone notification; sign-in renewal) | `08` §2 | Home for the Codex-gap statement. Each line restates a rule homed in parts 1–7 as a Codex gap (carrier, intended). "Claude Code first, Codex later" decision in dd. |
| 8.3 | The list of what Codex lacks is kept in the working folder; each filled row rewritten in place | `08` §3 | Home. |

---

## Part 9 — Cloudflare carrier

| # | Rule / subject | Home (file · §) | Single-home status |
|---|---|---|---|
| 9.1 | The Cloudflare carrier table: development account, dev site/deployment (sessions may deploy/configure/seed/reset/remove), deploy token (dev account only), the account's limits (+owner's walker caution), install/update, installed sites (no session holds a key) | `09` §1 | **Carrier home** for hosting terms. Secret-values/deploy-token also carried at `07` tbl L20 and homed in part 1 §2–3 — **cross-check**. |
| 9.2 | Decisions: dev-site names kept apart from any installed site; deploy token for the dev account only, only ARCH's instructions name deploying; **nothing physical keeps the token's or a production signing key's value from another session in the same environment** | `09` §2 | Home. The "nothing physical keeps a secret from another session" limit is also in dd "Publishing a release…" (record) and part 1 §2 — **cross-check**. Distinct from 6.7g's "nothing physical stops changing the process". |
| 9.3 | Not known: how many external walkers; whether a deployment fits the run-time limit; whether the installer can place into an empty account; what carries connecting an AI account to the dev deployment | `09` §3 | Home. Walker/deploy items gather at `10` §3 ("Walks made by sessions", "A deployment made from a session"). |

---

## Part 10 — the gather-point (declared)

Part 10 is a gather by design (L5). Each item below restates a rule homed elsewhere; home named; flagged
**gather-restatement (intended)** unless a true duplicate/defect is found.

| # | Item | Home it gathers | Single-home status |
|---|---|---|---|
| 10.1 | §1 Open with the owner — his approvals & forbidden commands for Process4 | `06b` §2 (6.2f) | Gather-restatement (intended); near-verbatim, correct cross-ref. |
| 10.2 | §2 Open design work (items 1–14: procedures; conversion plan; cost-on-CC; tool; starting texts; comment/listing forms; module-list/requirements/config forms; required run; walks; forms-text leftovers; account switch; shared-state forms; archived-session room; part-2-over-Codex-figure) | parts 1–9 + build texts (each cited) | Gather-restatement (intended). Item 3 = `07` tbl cost row; item 11 = `07b` §5 account switch; item 13 = `07` §3 archiving room; item 14 = part 5 §2 Codex figure. Build-work items are design-work pointers, not rule statements. |
| 10.3 | §3 Unproven (long list) | parts 2–9 (each cited) | Gather-restatement (intended). In-group homes restated here: 6.5g (tool), 6.2e (approvals placed), 6.7d/6.7g/7.3 (cross-repo acts, PROCESS owner-start), 6.8f (onboarding), 7.3/7.4 ("not proven on Claude Code", owner's acts), 8.x ("everything on Codex not measured"), 9.3 (walks, deployment). |
| 10.4 | §4 The trial + rehearsal list (items 1–16) | parts 2–9 (trial of each rule) | Gather-restatement (intended, trial lens). In-group: item 10 (fault→PROCESS; owner starts/refreshes PROCESS; cross-repo messaging + non-substantive re-attempt) gathers 6.6/6.7d/6.4; item 11 (approvals edit + restart) gathers 6.2b. |
| 10.5 | §5 Only the first real tranche can show (checker pass rate, fault frequency, cost readable, ARCH pass-on share, lane kept-vs-started) | parts 3,6,10 | Gather-restatement (intended, synthesis); no single prior home for several — legitimately new to this part. |
| 10.6a | §6 Risk — "Most rules held by text alone; nothing physical stops a session changing the process's files or moving to a changed process" | `06d` §7 (6.7g) + `06` §1 (6.1b) | **Flagged:** this restates 6.7g, which `10` §3 (10.3) also restates. So "nothing physical stops changing the process" appears **three times** (06d §7, 10 §3, 10 §6). §3 and §6 are both within part 10 (unproven-gather vs risk-gather). Borderline intra-part-10 repeat — see audit D-note; judged intended (two lenses) but noted. |
| 10.6b | §6 Risks — job's tests judge own work; walkers write/count their own steps; a module's tests run only on its own job | parts 2,3,6 | Gather-restatement (intended, risk synthesis). Cross-group homes (parts 2–3). |

---

## Cross-check flags (rules possibly also homed OUTSIDE group G3) — named, not asserted

For the other groups' auditors:

1. **"The tool is each session's only door to GitHub"** — `06` §3 (home) **and `00-index` §6 glossary**; likely also parts 2/4. Confirm the glossary line is an intended glossary stub, not a competing home.
2. **"Most rules are held by text" / the three enforced holders** — `06` §1 (home); check parts 1 and 4 for restatement.
3. **Secret values / deploy token kept in the cloud environment; "nothing physical keeps a secret from another session"** — `07` tbl + `09` §1–2 (carriers); homed in **part 1 §2–3**. Confirm single home.
4. **The 60,000-byte single-text maximum and the reading figures** — cited `07` §2; homed **part 5 §2**.
5. **Tranche branch reaches main only as a whole / required run passing** — `06` §3b; homed **parts 2–3**.
6. **The velocity / "no new test, gate, review or stop" caution principle** — `06d` §7; homed **part 1 §6–7**.
7. **Process-fault concept (architecture bug vs implementation error)** — `06` §6; homed **part 1 §6** / part 4.
8. **PROCESS: who starts it, how found; roles-record resolution** — `06d` §7; homed **part 4 §5**.
9. **The owner's marked words (Decision:/Instruction:) are the only decisions** — `06d` §7f; homed **part 5 §5 / part 1** and CLAUDE.md.
10. **Depth limit 8 / fresh ROOT** — `07` tbl; homed **part 4 §6**.
