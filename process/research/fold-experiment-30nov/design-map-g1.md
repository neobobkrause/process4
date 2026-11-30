# Single-home MAP — design group 1 (parts 0, 1; part 2 §1–5, §9)

Built 30 Nov 2026. Covers `design/00-index.md` (§1–6), `01-purpose-owner-and-decisions.md`
(§6–7), `01b-purpose-and-the-owner.md` (§1–5), `02-modules-jobs-tests-and-the-notice.md`
(§1–4), `02b-slots-and-other-changes.md` (§5, §9).

**Part 2 §6–8 (lines 47–144 of `02-…`) are NOT inventoried here** — they were folded in the
earlier stage; their 33 clauses (C1–C33) and single-home homes live in
`clone-part2-notice.md` and `trace-part2-notice.md`. This file references §6–8 only where a
rule in my sections duplicates or points into them.

Columns: **Rule** (one-line statement, owner's words quoted verbatim where quoted);
**Home** (file + section); **Single-home status** — `ONCE` (stated once in my parts),
`REPEAT-IN` (repeated within my parts — flagged), `ALSO-OUT?` (possibly also stated in a
part OUTSIDE my group — named for cross-check). Audit detail (duplicate/contradiction/
stale) is in `design-audit-g1.md`.

---

## Part 0 — `00-index.md`

### §1–5 (structural / meta)

| Rule | Home | Status |
|---|---|---|
| The design is "the process4 requirements", in eleven parts, some kept in >1 file; it is what sessions follow | 00 §1 | ONCE |
| States the design as it now stands; carries no history; only what a session needs to act on; provenance kept in the record/research, not here | 00 §1 | ONCE (is itself a decision — "The design document carries no history", index) |
| Names no product; a product's facts and conversion steps belong to its conversion plan | 00 §1 | ONCE (→ part 6 §8) |
| Parts 1–6 name no hosting provider, harness-neutral; a harness named only in part 5 (a figure); parts 7/8/9 carry terms per harness/host | 00 §1 | ONCE |
| Status: proposed now; on trial from the owner's acceptance; in force after the first real tranche, on his word | 00 §2 (+ banner, line 5) | ALSO-OUT? the trial — part 10 |
| Quotation-mark words are the owner's exact words unless they only name a term/mark/option | 00 §3 | ONCE |
| "Open" = not settled; the line says who settles it | 00 §3 | ONCE (opens gathered — part 10) |
| "Unproven" = depends on something never shown to work; part 10 gathers these | 00 §3 | ONCE (→ part 10) |
| A rule with no mark is the owner's ruling or follows directly | 00 §3 | ONCE |
| A part in >1 file keeps its section numbers; each file names where its part's other sections are | 00 §4 | ONCE |
| The parts map (which file holds which sections/subject) | 00 §4 | ONCE (navigation) |
| The build texts (in `build/`) say how the tool/forms/walks/starting texts are made; kept in the process repo; a session reads those its starting text names; they change no rule; where a build text and this design differ, this design rules | 00 §5 | ONCE |

### §6 "Words used" (the glossary) — ~41 term entries

The glossary is the group's dominant redundancy surface. Entries split three ways: **pure
definition** (the glossary is the term's single home — fine); **def + pointer** (def here,
operative rule cross-referenced — fine); **def that RESTATES an operative rule/figure/quote
whose home is a part** (a duplicate — flagged). Only the third kind is a defect; it is the
design's analogue of the decision-record "restating design rules" disease.

| Glossary term | Classification | If restated: the rule's operative home |
|---|---|---|
| The owner | **RESTATES** — "The AI decides everything technical and tells him in plain words what it decided" | 01b §1 (verbatim) |
| Harness / Session / Role | pure def | — |
| ROOT, watcher, coordinator, ARCH, PROCESS; lane | def + pointer | part 4 |
| Long-lived role / Handover | def + pointer | part 4 §5 |
| Worker | **RESTATES** (partial) — "starts inside itself for one bounded piece of work" | 01 §6 |
| The account / account after each round | pure def | — |
| Starting instructions | def (overlaps "naming every act" in 02 §3 step 4) | 02 §3 / part 4 |
| Process fault | def + pointer | part 4 §10 / part 6 §6 |
| Architecture bug and implementation error | **RESTATES** the definition | 01 §6 |
| Held merge | pure def (clearest statement here) | — |
| Foundations / Trial repository | def + pointer | part 10 |
| Module | **RESTATES** — "a module may use only modules before it" | 02 §1 (verbatim) |
| Provider and user | def + pointer | index subject; used 02 §1 |
| Interface, domain, range, meaning, Means, Uses file, Declared uses, The coding standard, Conversion | **RESTATES** the whole §7 definitional apparatus; "Conversion: a module's first job under the coding standard" verbatim | 02 §7 (folded clone 7.1, 7.4, 7.7, 7.8, 7.14) |
| Job | def (overlaps the lifecycle) | 02 §3 |
| Slot | **RESTATES** — "Eight by default, counted across the account" | 02b §5 (verbatim) |
| Tranche | **RESTATES** — "built on the tranche branch and reaching the main branch only as a whole" | part 3 §1 (ALSO-OUT) |
| Round | def (overlaps the round steps) | part 3 §2 (ALSO-OUT) |
| Internal walk / External walk | def carrying the owner's defining QUOTES — single home of the quotes (part 3 uses its own words) | ONCE here; operation part 3 §2–3 |
| The Screens document and the journeys / walking session | def + pointer | part 3 / part 4 |
| Area | def + pointer (part 3 §3 gives the operative def) | part 3 §3 (ALSO-OUT) |
| Flaw | def + pointer; **RESTATES** "Anything else a walker notes is an observation" | part 3 §3 (ALSO-OUT) |
| Mechanical edit | **RESTATES** the def + "a word table change" example | 02b §9 (operative); 02 §3 (owner quote) |
| Development site and development deployment | def + pointer | part 1b §2 / part 3 |
| Pull request / draft pull request | pure def | — |
| Release / development release / Installed sites | def + pointer | part 3 §6 |
| The notice / structured comment | def + pointer | 02 §7 |
| Governing text / The maximums | def + pointer | part 5 |
| The tool | def + pointer | part 6 |
| Shared state | def + pointer | part 4 |
| Standing approvals | **RESTATES** — "only he changes it, by his own click" | part 6 §2 (ALSO-OUT) |
| Forbidden commands / Permission checker | def + pointer | part 6 / part 7 |
| Unattended mode / Scheduled wake / Compaction | def + pointer | part 7 |
| Standing page | **RESTATES** — "the one page that always shows everything waiting for the owner" | 01b §5 |
| Full stop | def (overlaps 01b §5 operative) | 01b §5 / part 4 |
| Deploy token / Hosting provider | **RESTATES** — "made once for a product, with every permission its development will need" | 01b §3 |
| Fill level / Refresh | def + pointer | part 4 §5 |
| Lane / UX lane / Design pages / Onboarding lane | def + pointer | part 4 / part 6 §8 |
| Process config (+ fields list) | def + pointer to build text 2d | build text 2 §7 |

---

## Part 1 — `01-…` (§6, 7)

### §6 Working principles

| Rule | Home | Status |
|---|---|---|
| Every problem is an architecture bug or an implementation error; an arch bug is corrected by rewriting the design part (never appending), an impl error in the code/text that has it | 01 §6 | REPEAT-IN (definition also in 00 §6) |
| A workaround is not a fix | 01 §6 | ALSO-OUT? part 6 §4 |
| Two kinds of refusal kept apart: a checker-refused act is never retried elsewhere; an act declined only because instructions did not name it may go to a new session whose instructions do | 01 §6 | REPEAT-IN (§7 refusal row) / ALSO-OUT? part 6 §4 |
| Workers: a narrow brief, a short set-shape answer, ends when done; a brief may hand a decision reported with grounds; no worker reviews another session's work | 01 §6 | REPEAT-IN (00 §6 Worker def) |
| A hard open question gets its own session with a written brief and a bounded task, ending with a written result | 01 §6 | ONCE |
| A session saves its work to the repository before its turn ends | 01 §6 | ONCE (grep-confirmed, not in part 4) |
| A message from the session that directs a session is an instruction; a message from any other session is information | 01 §6 | ONCE (grep-confirmed, not in part 4) |
| Development-velocity principle — weighs cost to velocity at the real product's full scale and across versions; "caution is a cost, paid only against a measured failure or your word"; a session runs only the tests/steps the work and rules call for, seeks a decision/permission only where the rules do not already grant the act | 01 §6 | REPEAT-IN (intended dual with §7 W5 per DD3) |

### §7 Known weaknesses of AI sessions (table; grows only at PROCESS)

The whole table is a distinct facet (weakness → sign → response), each row cross-referencing
its home rule. Home: **01 §7 (ONCE as a table).** Rows and the homes they point to:

| Weakness row | Points to home |
|---|---|
| Full context loses what was read → refresh | part 4 §5 |
| Long text scanned not read → the maximums / tell ARCH | part 5 |
| A claim not checked → say what is proven/not | 01b §5 (W3; general-plus-detail) |
| Conversation taken as a decision → ask once | 01b §4 (W4; general-plus-detail) |
| Choice without weighing velocity → work out the cost and say so | 01 §6 (W5; intended dual) |
| Caution grows the process → do not; report a process fault | part 6 §6 |
| A refusal worked around → clean re-attempt / not retried | part 6 §4 (overlaps §6 refusal rule) |
| Successor acts from memory → start only from shared state + repo | part 4 |
| Same correction fails again → recorded blocked, to ARCH as a design question | part 4 §10 |
| Work stops with nothing calling → go on; a stop nothing called for is a process fault | part 4 §10 |

---

## Part 1 — `01b-…` (§1–5)

| Rule | Home | Status |
|---|---|---|
| Process4 is the way AI sessions build a software product for the owner in a GitHub repo, possibly unwatched | 01b §1 | ONCE |
| Its one output: product behaviour meeting requirements, merged to main quickly and cheaply, still there later | 01b §1 | ONCE |
| The owner defines the product (purpose, audiences, requirements, principles, broad design); the AI decides everything technical and tells him in plain words what it decided | 01b §1 | REPEAT-IN (00 §6 "The owner", verbatim) |
| Development work continues as long as there is work that can be done productively, efficiently and safely | 01b §1 | ONCE (facet of §7 W10) |
| The process owns what can be proven in the repo and on the machines that run the tests | 01b §2 | ONCE |
| Promotion to installed sites, rollback and support belong to the product's procedures and the owner; production signing keys (for the installer, part 3 §6) are kept among the environment's secret values and stay there; the release may use a release token | 01b §2 | ONCE (part 3 §6 cross-refs back here as "part 1, section 2") |
| For those three the process provides written procedures | 01b §2 | ONCE (→ part 3 §8) |
| The owner's acts (table of 12: start ROOT; start/refresh PROCESS; tell the coordinator / give marked decisions; approve a release; at PROCESS choose/approve a process change; decide and land his approvals + forbidden commands; change a permission/rule setting; start a read-only session on a joining repo; connect the harness to GitHub + enter tokens; approve the permissions-settings change; connect an AI account) | 01b §3 | ONCE (consolidated table) |
| Every act is clicks on full-address pages or typed words; no act asks him to edit a file or type a command; his standing page gives each act's steps (page by full address, button by exact label, what he should see) | 01b §3 | REPEAT-IN? ALSO-OUT: part 3 §8 ("none asks him to edit a file or type a command") |
| Each act with a known date appears on his standing page before the date, with the steps | 01b §3 | ONCE |
| Deploy token made once per product, with every permission for the whole lifecycle ("the token with all the permissions that will be needed across all stages…"); onboarding lane works out the list first; one per service; no GitHub token where the harness connects; a renewed token keeps its permissions | 01b §3 | REPEAT-IN (00 §6 Deploy-token def, partial) |
| Every reasonable effort to renew before expiry; fresh sessions start with the new token before the old expires; a full stop only if not replaced in time | 01b §3 | ONCE |
| A harness runs sessions only on what the owner's subscription covers; anything costing more comes to him first | 01b §3 | ONCE |
| A message beginning "Decision:" or "Instruction:" is copied exactly with its date; everything else is conversation | 01b §4 | ONCE in the design (grep-confirmed) |
| A session that thinks he decided without the mark asks once: "Shall I record that as a decision?" | 01b §4 | REPEAT-IN (§7 W4) |
| No session writes its own summary of his words as his | 01b §4 | ONCE (grep-confirmed) |
| His latest statement replaces any earlier one, without a question; no session sets older words against newer | 01b §4 | ONCE (grep-confirmed) |
| A product decision is made through the coordinator, a Process4 change through PROCESS; each keeps its own record and is its only writer | 01b §4 | ONCE (clean cross-ref → part 5 §5) |
| The coordinator is his front door; marked decisions to ARCH/lanes relay to the coordinator exactly as typed; a coordinator standing-note write for a relayed instruction is refused (typed in the coordinator's own session) | 01b §4 | ALSO-OUT? part 4 §3 (relay); part 3 §6 (relayed consent) |
| "Talk to me in plain words. No codes, no shorthand, no references to things I have not seen." | 01b §5 | ONCE |
| A question put inline in one form (title; question; explanation; options each with identity; recommendation + reasons; freedom to set aside) | 01b §5 | ONCE |
| No technical question is brought to him; the AI decides and reports in one plain line | 01b §5 | REPEAT-IN (facet of 00 §6/01b §1 "AI decides…") |
| No session assures him something will work; each claim says what is proven/not, names its source, calls unread/unmeasured unknown | 01b §5 | REPEAT-IN (§7 W3) |
| One standing page always shows everything waiting for him; a phone notification when something only he can clear arrives; the coordinator keeps the page and sends the notification; PROCESS/ROOT pass it theirs; a joining product's onboarding lane keeps that product's page | 01b §5 | REPEAT-IN (00 §6 Standing-page def) |
| Completely blocked → one plain message with a numbered list of his to-dos; otherwise a named blocker and other work goes on | 01b §5 | REPEAT-IN (00 §6 Full-stop def, partial) |

---

## Part 2 — `02-…` (§1–4)

| Rule | Home | Status |
|---|---|---|
| The product is one ordered list of modules; a module may use only modules before it; a use of a later module is a design error corrected by reshaping code without changing behaviour; the check of declared uses refuses one | 02 §1 | REPEAT-IN (00 §6 Module, verbatim); refs §6 |
| Every code file has exactly one owner module; ARCH edits the module list until so | 02 §1 | ONCE |
| Every file belongs to exactly one of: a module, a lane's folder, or the process's named files (approvals, forbidden commands, required-run workflow, process config, module list, facility list, the two decision records, ranking page); a file fitting none is given to a module by ARCH before any job touches it | 02 §1 | ONCE (the enumeration) |
| A module with requirements and no code is a list error; ARCH decides which module's code meets each such requirement; the move is a mechanical edit | 02 §1 | ONCE (refs §9) |
| Each module has one requirements file; each requirement has a permanent number, marked met/not-yet-met | 02 §2 | ONCE |
| ARCH writes/rewords requirement text and touches no code/tests except the mechanical edit; the job marks a requirement met in its PR; ARCH writes "not yet met" on a new requirement, puts it back on a reworded one that changes behaviour, and on each whose met mark came from a dropped tranche | 02 §2 | ONCE (part 3 §5 cross-refs back here) |
| A rewording that changes behaviour comes to the owner first; one that only clarifies is made and told in the account after the round | 02 §2 | ONCE |
| A requirements file is kept under the single-text maximum as a rule ARCH applies; when near, ARCH splits the module into two real modules; nothing refuses a job/merge for size | 02 §2 | ONCE (maximum lives in part 5) |
| The life of one module's job — 8 steps: has work; ready (no open job; does not wait on modules it uses); takes a slot in the §5 order; started with instructions naming every act; works in a draft PR writing only its own files; completes (push, run its module's tests, fix, mark ready, one message to ARCH); ARCH merges into the tranche branch (the only way a session merges) once no job is open among the modules it uses; slot refilled same turn + notice sent | 02 §3 | ONCE (lifecycle; refs §5/§6/§7/§8) |
| The tranche scope: all work unless ARCH records a smaller one in the round record (a list of requirements/modules), rewritten as the tranche goes on, ending with the tranche; a requirement outside it waits | 02 §3 step 1 | ONCE (home; part 3 §1 cross-refs here) |
| A job decides how to meet its requirements and writes that module's tests ("Yes, a job writes its own tests. That's an important responsibility.") | 02 §3 | ONCE (§6 refs the fact) |
| A job writes only its own module's files ("A job for module A isn't allowed to change module B. The only other way… is a mechanical edit (like a word table change)"); held by the job's instructions and no check | 02 §3 | REPEAT-IN (restates step 5 "writing only its own module's files") |
| A job never merges, starts a session, deploys or changes the process | 02 §3 | ONCE (ALSO-OUT? part 4 roles) |
| A job stopped by another module's flaw reports to ARCH, records blocked, pushes, stops; slot freed; made ready again when the other merges; where ARCH ends the block itself and says go on, the job records that and holds its slot again | 02 §3 | ONCE (refs §5/§8; overlaps §4) |
| A job's module tests run at its PR head, which the tool first brings up to the tranche branch's newest commit by a plain merge; a later merge by another module does not rerun them unless a notice makes the job change code; a break caused another way is found by that module's next job or a walk | 02 §3 | ONCE (overlaps §6/§7 by cross-ref) |
| The tool decides both "when a module's work is finished" and "when a round's jobs are done" (each has one right answer) | 02 §4 | ONCE |
| A module's work is finished when its job's PR has merged | 02 §4 | ONCE |
| A module whose only work was a notice is finished when its job records in its PR that nothing needs changing and closes it unmerged | 02 §4 | ONCE (§7 folded 7.13 cross-refs here) |
| A module with a walk flaw / reported flaw is finished by a merge, or by its job recording nothing needs changing and closing unmerged (handing the flaw back to ARCH); ARCH re-places it, or gives it to the UX lane where the walks' document is wrong; a flaw handed back twice is not placed a third time — ARCH decides it as a design question | 02 §4 | ONCE (ALSO-OUT? part 3 §2–3 flaw; part 4 §10) |
| A round's jobs are done when every module that had work (or got work during the round) is finished or recorded blocked on a matter no open job of the round can clear; a blocked module's work carries into the next round and is named in the account after the round | 02 §4 | ONCE (part 3 §2 cross-refs "when the round's jobs are done") |

---

## Part 2 — `02b-…` (§5, §9)

| Rule | Home | Status |
|---|---|---|
| Slots: eight by default, counted across the account; the owner can change the number by a marked instruction; a product's slots in use = its open jobs not recorded blocked + its live walking sessions | 02b §5 | REPEAT-IN (00 §6 Slot, "Eight by default, counted across the account" verbatim) |
| Ready jobs take free slots earliest in module order first, only while slots in use < the number; only the owner's marked instruction puts a module ahead; one exception — after a provider's interface change, a told module with no open job that is earlier than the latest running job's module starts its told job at once, above the number; a later one waits | 02b §5 | ONCE |
| Standing roles and workers use no slot; lane sessions use none; walking sessions use the slots (a walk is made when no job is open) | 02b §5 | ONCE (overlaps part 3 §3 "at most as many walking sessions as slots") |
| When two products run at once, each product's process config names its share of the slots, summing to the account's number; default equal split; the owner changes a share by a marked instruction; no borrowing (no shared record). **Unproven:** two products have never run at once | 02b §5 | ONCE — **but see audit: design-vs-record tension with "only one product under development at a time" (30 Nov)** |
| The mechanical edit — a worker in ARCH's session makes it as one change covering every affected module, each touched module's uses file rewritten by the tool, merged once when no job is open, between a round's last merge and its internal walk; ARCH's session tests it per §6; a module where the change needs judgment gets its own job | 02b §9 | REPEAT-IN (00 §6 def; 02 §3 owner quote) — operative home here |
| A lane's folder — a change touching only files in a lane's own folder needs no module tests; design documents do not need testing | 02b §9 | ONCE (overlaps §6 folded 6.4; part 3 §3) |
| Requirement text, the module list, and the process's named files change no code/tests, so their PRs merge through the tool with no module tests and no record | 02b §9 | ONCE |
| The required run — one required run on GitHub, one name; reports on every PR, judging it with the tool at the version its base branch names; passes at once when no module's code/tests changed, on the tranche's own PR into main, and on a dropped tranche's PR whose every file is main's own | 02b §9 | ONCE (home; §6 folded 6.3 cross-refs here) |
| The owner's approvals and forbidden commands are committed by the owner alone | 02b §9 | ONCE (ALSO-OUT? 01b §3; part 6 §2; 00 §6) |

---

## Single-home findings

- **The glossary (00 §6) is the group's redundancy engine.** Of ~41 entries, **9 restate an
  operative rule, figure, quote or whole definitional apparatus** whose home is a part
  (The owner / Worker / Architecture-bug / Module / the Interface…Conversion block / Slot /
  Tranche / Mechanical edit / Standing page / Deploy token / Standing approvals — several
  verbatim). The rest are pure definitions or def-plus-pointer, which are legitimate
  single-home glossary entries. A fold would turn the restating entries into pure pointers.
- **Parts 1 and 2 proper are disciplined.** Apparent repeats are overwhelmingly
  general-rule-plus-detail or distinct facets with explicit cross-references
  ("(section 6)", "(part 3, section 5)"), not restatements — the opposite of the decision
  record's disease. The §7 weakness table and the §6 principles are an **intended** dual
  layer (confirmed by DD3's Development-velocity entry).
- **No rule in my sections was left un-updated by the 29–30 Nov fold** (the fold's design
  edits all land in part 2 §6–8, part 4 §10, part 6 §3/§4 — none in my sections). See audit.
