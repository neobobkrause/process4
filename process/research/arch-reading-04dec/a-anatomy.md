# ARCH's reading: a load-bearing anatomy (4 Dec 2026)

Worker A of the ARCH-reading study, for PROCESS. Branch `work/arch-reading-study` at `ce6576b`. Every figure is measured
with `wc -c`, `p4 sizes` or a script over the files unless it is marked **estimated**. Line numbers are the file's own
(`file:line`). Byte figures for a block include its line endings. The judgment of who a block serves (sections 2 and 3) is
mine; each block is given by line range so it can be checked.

## 0. The numbers in brief

| What | Bytes | Share | Status |
|---|---:|---:|---|
| ARCH's process core (20 files: 13 design, 6 build, its starting text) | 165,488 | 95% of the 175,000 max | measured (`p4 sizes`) |
| of which: used in ARCH's routine work (category A) | 88,068 | 53.2% of the core | measured bytes, my classification |
| of which: ARCH's, but only at an event (walk, tranche open/end, drop, release, version move, stop, lane) (B) | 29,356 | 17.7% | " |
| of which: written for other roles, or the tool's own algorithm and forms, which ARCH does not act on in routine work (C) | 48,064 | 29.0% | " |
| History (dated decision tags) inside the core | ~400 | 0.2% | measured |
| The shared state as `state read` prints it (13 records) | 104,894 | — | measured from the live store |
| of which: other roles' handovers ARCH has no use for | 24,776 | 23.6% of the state | measured |
| of which: the round record | 60,609 | 57.8% of the state | measured (204 modules listed) |
| ARCH's bounded brief (`p4 brief`), the alternative view | 8,172 (text 7,142) | — | measured; 89% of its text is one stale anomaly list |
| Product files ARCH reads at start (process config, ranking page, module list, two decision records) | 35,000–150,000 | — | **estimated**; not measurable from here |
| Everything ARCH reads before its first act | ~305,000–420,000 | — | measured 270 KB + estimated product files |

At the harness's measured 3.04 bytes a token for dense prose and 2.52 for table-dense prose (`design/07-harness-claude-code.md:48`),
the 165,488-byte core is ~54,000–66,000 tokens; the whole start (~305–420 KB, the JSON ratio not measured) is roughly
100,000–165,000 tokens, i.e. about 20–34% of the ~490,000 tokens ARCH may fill before its 50% refresh point (window
980,000 for a session-started ARCH: `process/research/arch-compacted-fill-unread-25nov.md:31`). **Estimated** (ratios borrowed
from prose; product files unmeasured).

Frequency context (measured): civicsmith's ARCH handover is at generation 53 (`handover-arch` record, written
2026-12-04T11:38Z); on 25 Nov ARCH had "ran 27 generations" (`process/research/uses-metadata-25nov/civicsmith-state.md:33`).
About 26 ARCH sessions in ~9 days, each paying the full start read. The core grew 161,055 → 165,488 bytes from 1 Dec to 4 Dec
(`process/research/reading-handoff-admin-tool-01dec.md:19`; `p4 sizes` today), +4,433 bytes in three days.

---

## 1. What ARCH reads at start

### 1a. The process texts (arch.md:9, `process/reading-sets.json:19-26`)

`starting_texts/arch.md:9`: "In your copy, the files whose names begin: `design/` 00-, 01-, 01b-, 02-, 02b-, 03-, 03b-, 04-,
04b-, 05-, 05b-, 06- and your harness's (07- on Claude Code, 08- on Codex); then `build/` 02-, 02d-, 03-, 03b-, 05- and 05b-."
The starting text itself is the 20th file of the set.

| # | File | Lines | Bytes | Share | Cumulative |
|---:|---|---:|---:|---:|---:|
| 1 | `design/00-index.md` | 105 | 12,374 | 7.5% | 12,374 |
| 2 | `design/01-purpose-owner-and-decisions.md` | 34 | 5,416 | 3.3% | 17,790 |
| 3 | `design/01b-purpose-and-the-owner.md` | 58 | 7,544 | 4.6% | 25,334 |
| 4 | `design/02-modules-jobs-tests-and-the-notice.md` | 143 | 32,163 | 19.4% | 57,497 |
| 5 | `design/02b-slots-and-other-changes.md` | 20 | 2,616 | 1.6% | 60,113 |
| 6 | `design/03-tranche-rounds-walks-and-release.md` | 37 | 4,246 | 2.6% | 64,359 |
| 7 | `design/03b-the-tranche-and-release.md` | 46 | 7,226 | 4.4% | 71,585 |
| 8 | `design/04-roles-and-sessions.md` | 65 | 13,305 | 8.0% | 84,890 |
| 9 | `design/04b-roles-and-refresh.md` | 78 | 10,500 | 6.3% | 95,390 |
| 10 | `design/05-reading-and-documents.md` | 31 | 3,198 | 1.9% | 98,588 |
| 11 | `design/05b-records-of-decisions.md` | 13 | 1,024 | 0.6% | 99,612 |
| 12 | `design/06-rules-permissions-and-changing-the-process.md` | 30 | 4,054 | 2.4% | 103,666 |
| 13 | `design/07-harness-claude-code.md` | 50 | 5,688 | 3.4% | 109,354 |
| 14 | `build/02-the-forms.md` | 128 | 8,322 | 5.0% | 117,676 |
| 15 | `build/02d-the-process-config.md` | 41 | 4,055 | 2.5% | 121,731 |
| 16 | `build/03-the-walks.md` | 74 | 5,154 | 3.1% | 126,885 |
| 17 | `build/03b-areas-and-the-walks.md` | 74 | 7,805 | 4.7% | 134,690 |
| 18 | `build/05-the-records-and-following.md` | 123 | 13,154 | 7.9% | 147,844 |
| 19 | `build/05b-pull-request-comments.md` | 67 | 10,381 | 6.3% | 158,225 |
| 20 | `starting_texts/arch.md` | 27 | 7,263 | 4.4% | 165,488 |
| | **Design 109,354 (66.1%); build 48,871 (29.5%); starting text 7,263 (4.4%)** | 1,214 | **165,488** | | |

The four largest files (design 02, 04, 00; build 05) are 70,996 bytes, 42.9% of the core. Design part 2 alone is 19.4%, and its
§7 "The notice to user modules" (lines 61-137) is 18,359 bytes, 11.1% of the core by itself.

References, not in the core (arch.md:9; `reading-sets.json:25`): `build/02c` 17,021, `design/06d` 5,696, `design/09` 2,075 —
24,792 bytes in all. (The brief said "only build/02c is a reference today"; in fact all three are, since PR 534 of 1 Dec:
`process/research/reading-handoff-admin-tool-01dec.md:190-191`.)

A stale table: `starting_texts/00-index.md:37` still lists ARCH's design files as "…06, 06d, 07 or 08, 09" with 02c alone as a
reference, contradicting `reading-sets.json:25` and `arch.md:9`. ARCH does not read that index, so it misleads only PROCESS.

### 1b. What ARCH reads from the product at start

arch.md:9: "Then the product's process config, ranking page, module list and two decision records, and the shared state."

**The shared state (measured, live).** `GET https://p4-state.believeinoakland.workers.dev/p/civicsmith/records` returned
200, 94,253 bytes (13 records; 2026-12-04 ~12:20Z). `p4 state read` with no record prints every record, each as
`== <key>\n` + `JSON.stringify(data, null, 2)` + words (`tool/lib/commands.mjs:701-704`); arch.md names no record, so "the shared
state" as written is all 13. Sizes as `state read` prints them:

| Record | Bytes printed | ARCH needs it at start? | Note |
|---|---:|---|---|
| `round` | 60,609 | yes (it writes it) | 204 modules (finished 37, has work 159, blocked 1, open 6); the `modules` list is ~55,400 of it; `scope.holds` 3,675; `walks` [] |
| `handover-arch` | 9,766 | yes (its own) | generation 53; 9,559 characters of words |
| `waiting-work` | 8,309 | yes (it writes it) | 56 entries: 52 notices, 4 job flaws |
| `handover-coordinator` | 6,099 | no | another role's |
| `handover-lane-ux` | 5,786 | no | another role's |
| `handover-watcher` | 5,706 | no | another role's |
| `handover-root` | 4,540 | no | another role's |
| `handover-lane-plane-scope` | 2,645 | no | a lane recorded ended (`lanes` record: "live": false) |
| `lanes` | 496 | yes (it writes it) | |
| `standing-notes` | 378 | yes | slot number 8; stop-after-round 1 |
| `roles` | 289 | yes | |
| `stop` | 218 | yes | stopped false |
| `wakes` | 53 | no | ROOT's |
| **All 13** | **104,894** | | raw JSON 94,047 |
| ARCH's own need (roles, lanes, stop, standing-notes, round, waiting-work, handover-arch) | 80,065 | | |
| Other roles' handovers + wakes | 24,829 | | 23.7% of the state ARCH prints and has no use for |

History of these sizes: on 25 Nov the round record was 89,773 bytes and handover-arch 43,295
(`process/research/uses-metadata-25nov/civicsmith-state.md:37`); restart-friction recorded "ARCH's handover is a 33 KB log of
every generation" (`process/research/restart-friction-04dec.md:107`). They swing widely with the round and the handover habit.

**The brief (measured).** `GET …/p/civicsmith/brief?role=arch` returned 200, 8,172 bytes; its `text` is 7,142 bytes, 68 lines,
bounded by the view (`tool/p4.mjs:157`: "--max … default 8000"). It carries the charter's words, stop, next conversion, merge
queue and anomalies. 6,339 of its 7,142 bytes (89%) are one list, `merged_not_archived` (50 of 617 entries shown, each about
2,478 minutes old) — stale bookkeeping, not work. Neither arch.md nor any file in ARCH's core names `brief`
(arch.md:12 lists ARCH's acts; `brief` is not among them), though ARCH's handover uses it ("`p4 brief`/`next-job` still
re-offer it").

**The product files (estimated; civicsmith's repository cannot be opened from here).**

| File (form: `build/02-the-forms.md:17-29`) | Estimate | Basis |
|---|---:|---|
| Process config `process.json` | 1,000–2,000 | the form's example is ~830 bytes (`build/02d:13-27`); civicsmith adds its state-service fields |
| Ranking page `process/ranking.md` | 300–1,000 | the form is five lines and a rule (`build/02:90-96`) |
| Module list: `process/modules/order.txt` | ~3,000 | 204 names (round record), ~14 characters each |
| Module list: one entry file per module, `process/modules/<name>.json` | 30,000–80,000 | 204 × 150–400 bytes; the form's example is ~120 bytes (`build/02:45-52`). The module list *is* the order file plus every entry (`build/02:33`), so reading it "in full" means 205 files |
| ARCH's decision record `process/decisions-arch.md` | unknown, ≤60,000 if kept under the single-text maximum | five decisions are queued unwritten in the handover; no split rule is settled (`build/02:128`) |
| The owner's record `process/decisions-owner.md` | unknown | grows only: "his record only grows" (`build/02:128`) |
| **Product files** | **~35,000–150,000** | |

Not in arch.md's list but read in practice: the product's `CLAUDE.md` (loaded by the harness; "stays under thirty lines",
`design/07:21`).

### 1c. The start, summed

Measured: 165,488 (process) + 104,894 (state as printed) = 270,382 bytes. Estimated product files 35,000–150,000. **Total
~305,000–420,000 bytes** before ARCH's first act, of which ~170,000–185,000 (process core C and B parts, others' handovers,
and, at the upper end, the module entries) is read but not acted on in routine work. Each of the ~1,214 core lines also comes
back from the Read tool with a line-number prefix (about 7 bytes a line, ~8.5 KB more).

---

## 2. Section by section: who needs what, and how often

### 2a. Method

Each block of the core is put in one of three classes:

- **A, routine:** an act or rule of ARCH's (arch.md:12-27) that ARCH exercises in an ordinary session (merging jobs, `next-job`,
  `notify`, placing work, interface decisions, requirement text, module-list edits, its decision record, messaging, refresh).
  Evidence of what an ordinary session is: the live handover (merges, conversions, interface exposure, notify, module-list
  edits) and the brief (charter "conversions-only").
- **B, event-only:** ARCH's own, but used only at an event: a walk or deployment, a tranche's opening, end or drop, a release,
  a version move or approvals restart, an account switch, a stop on the owner's word, a lane. How often those come (measured):
  no walk of either kind has been made ("No walk of either kind has ever been made by a session", `design/03:37`; the live
  round record's `walks` is `[]`); no release of any kind ("No release of any kind has been made by sessions", `design/03b:36`);
  tranche drops happened (charter words: "drop tranche t3"; t1 dropped, `civicsmith-state.md:20`); version moves are frequent
  (restart-friction F7: "the 17th move", `restart-friction-04dec.md:106`; the handover queues the next one "at the ROUND BOUNDARY"); one account switch happened
  (`lanes` record: "old Claude account's session … after the switch").
- **C, not ARCH's to act on:** written for another role (owner, coordinator, ROOT, watcher, PROCESS, a job, a walker), or the
  tool's own algorithm and comment forms, which "whatever has one right answer is done by the tool" (`design/04b:18`) and
  which build text 5b says are "written and read only by the tool" (`build/05b:11`). ARCH needs the tool-internal part only
  when it diagnoses a notice or settles a boundary — a reference use, not a start use.

Totals (script over the line ranges below):

| File | Bytes | A routine | B event | C other/tool |
|---|---:|---:|---:|---:|
| design/00 | 12,374 | 12,374 | 0 | 0 |
| design/01 | 5,416 | 5,416 | 0 | 0 |
| design/01b | 7,544 | 2,960 | 654 | 3,930 |
| design/02 | 32,163 | 15,527 | 0 | 16,636 |
| design/02b | 2,616 | 2,616 | 0 | 0 |
| design/03 | 4,246 | 157 | 4,089 | 0 |
| design/03b | 7,226 | 157 | 6,782 | 287 |
| design/04 | 13,305 | 7,315 | 429 | 5,561 |
| design/04b | 10,500 | 5,614 | 3,379 | 1,507 |
| design/05 | 3,198 | 3,198 | 0 | 0 |
| design/05b | 1,024 | 1,024 | 0 | 0 |
| design/06 | 4,054 | 2,842 | 0 | 1,212 |
| design/07 | 5,688 | 3,361 | 66 | 2,261 |
| build/02 | 8,322 | 6,781 | 0 | 1,541 |
| build/02d | 4,055 | 0 | 4,055 | 0 |
| build/03 | 5,154 | 345 | 3,493 | 1,316 |
| build/03b | 7,805 | 0 | 6,409 | 1,396 |
| build/05 | 13,154 | 7,450 | 0 | 5,704 |
| build/05b | 10,381 | 3,668 | 0 | 6,713 |
| starting_texts/arch.md | 7,263 | 7,263 | 0 | 0 |
| **Total** | **165,488** | **88,068 (53.2%)** | **29,356 (17.7%)** | **48,064 (29.0%)** |

B by event: walk, round end and deployment 14,057 (design 03 §2-3; build 03 except its step and ARCH lines; build 03b except
§4; the browser row of design 07); tranche open, end, drop and urgent fix 4,423 (03b §1, §5, §7); release 3,014 (01b §2;
03b §6, §8); version move, approvals restart, account switch and full stop 5,307 (04b §7; build 02d whole); lanes 2,127 (04b
§3); a stop on the owner's word 429 (04:47).

C by audience: the tool's algorithm and comment forms 25,907; owner, coordinator, ROOT and PROCESS 17,996; jobs and walkers
4,161 (listed in 2c and 2d below).

### 2b. File by file

Rules below are arch.md's numbered rules (R1-R10, arch.md:18-27); "acts" are arch.md:12-15. Frequency: **E** every session;
**T** tranche open/end; **D** drop; **W** walk/round end/deployment; **R** release; **V** version move or approvals restart;
**X** account switch/full stop; **S** owner's stop; **L** lane; **U** urgent fix; **—** none of ARCH's acts.

**design/00-index.md (12,374)**

| § (lines) | Bytes | Used by | Freq | Note |
|---|---:|---|---|---|
| header, §1 What this is (1-13) | 982 | orientation; "carries no history" | E | |
| §2 Status (14-17) | 226 | — | — | process status |
| §3 Marks (18-25) | 370 | reading Open/Unproven | E | |
| §4 The parts (26-55) | 2,538 | the index: the pointer to every part; the core's "map" in the sense of design 05 §1 | E | the one place ARCH learns where 06c, 06d, 07b, 10 live |
| §5 Build texts (56-59) | 371 | E | E | |
| §6 Words used (60-105) | 7,888 | partial: 44 definitions | E | ~2,300 bytes restate a definition homed in ARCH's own core (see §3 below: domain/range/means 877 B at :78; build plan 333 at :83; walks 386 at :84-85; mechanical edit 151 at :89; process config 352 at :105); terms of other roles: held merge (:73), Foundations (:74), trial repository (:75), standing page/full stop (:101), onboarding lane (:104) |

**design/01-purpose-owner-and-decisions.md (5,416)** — all A.

| § | Bytes | Used by | Freq | Note |
|---|---:|---|---|---|
| §6 Working principles (7-17) | 2,338 | workers, refusals, velocity (R8, R10) | E | the velocity bullet (:16) is 1,253 bytes |
| §7 Known weaknesses (18-34) | 2,885 | R2, R8, R9, R10 | E | 7 of 11 rows restate a rule ARCH also reads elsewhere (see §3). "This list grows only at PROCESS" (:20) is for PROCESS |

**design/01b-purpose-and-the-owner.md (7,544)**

| § | Bytes | Used by | Freq | Note |
|---|---:|---|---|---|
| §1 What Process4 is for (7-13) | 596 | orientation | E | |
| §2 Where the process stops (14-19) | 654 | release keys, release token, procedures | R | |
| §3 The owner's acts (20-41) | 3,384 | the owner's own acts; coordinator surfaces them; onboarding lane works out the token | — (rows for release approval and AI account touch R, W) | the token quote and list (:38-40) are the onboarding lane's |
| §4 Owner's words → decisions (42-50) | 1,568 | R6, R7 (passing marked words exactly) | E | :49 (905 B) is mostly the coordinator's relayed-consent rule |
| §5 Putting things to the owner (51-56) | 597 | "No technical question is brought to him" | E | |
| §5 (57-58) | 546 | standing page, notification, completely-blocked message | — | coordinator's, ROOT's |

**design/02-modules-jobs-tests-and-the-notice.md (32,163)**

| § (lines) | Bytes | Used by | Freq | Note |
|---|---:|---|---|---|
| §1 Modules and order (7-13) | 944 | module list act; R3 | E | |
| §2 Requirements (14-20) | 920 | requirement text act; split at size | E | |
| §3 step 1 (23) | 2,069 | R5 scope, purpose, the two conversion exceptions | E | carries two dated tags, "(the owner's decision of 3 December 2026)" and "(… 4 December 2026)" — history (part 0 §1) |
| §3 steps 2-8 (24-31) | 1,125 | R2 | E | |
| §3 job's own duties (32-34) | 538 | — | — | jobs': "a job writes its own tests", owner quotes |
| §3 blocked job (35) | 344 | R2 (ARCH ends a block) | E | |
| §3 tests at the head (36) | 386 | tool | — | |
| §4 Finished, round done (38-46) | 1,278 | round record; flaw handed back twice | E (W for walk flaws) | |
| §6 the tests of Process4 (47-49) | 296 | R10 | E | |
| §6 test selection, the required run (50-51) | 1,462 | tool, job | — | |
| §6 non-job PR tested by ARCH (52) | 461 | R1 | E | |
| §6 coverage duty, comments, interface (53-55) | 525 | jobs' | — | "a duty of the job, held by its instructions" |
| §6 declared uses vs order (56) | 751 | R3 (order faults) | E | |
| §6 the two approved refusals (57) | 928 | tool | — | |
| §6 tests prove requirements; built files (58-59) | 288 | | E | |
| §7 intro, who knows, how it reaches the tool (61-81) | 3,226 | R3 ("ARCH names in the work it places…") | E | |
| §7 Items and their means; What changes; Not a change; Who uses what (82-95) | 6,165 | the tool's algorithm | reference (a notice or boundary question) | |
| §7 The coding standard (96-97) | 659 | facility list (02c is ARCH's reference) | reference | |
| §7 Who is told, its exceptions, safety; The insides only (98-114) | 4,259 | the tool's algorithm | reference | |
| §7 What a told module does: ARCH tells the job (115-117) | 409+ | R2 | E | |
| §7 told job's test choice (118-120) | 999 | tool, job | — | |
| §7 The conversion; module-list change; Unproven (121-126) | 1,240 | R3 | E (conversion purpose) | |
| §7 Rules for the tool (127-137) | 1,374 | tool | reference | |
| §8 Interfaces; changes landing together (138-143) | 1,230 | R3 | E | |

Of §7's 18,359 bytes, ~5,500 is ARCH's routine (who knows, its naming duty, the conversion, the module-list rule) and
~12,800 is the tool's algorithm, which ARCH runs (`notify`, `uses`) but does not compute.

**design/02b-slots-and-other-changes.md (2,616)** — A. §5 Slots (1,157): R2 refill, the told-job exception, two products
(:12, unproven, rare). §9 (1,270): mechanical edit, non-job PRs, the required run (R1, R5).

**design/03-tranche-rounds-walks-and-release.md (4,246)** — B (W).

| § | Bytes | Used by | Freq |
|---|---:|---|---|
| §2 A round (7-15) | 882 | R4 (round open is E at a round boundary; the walk steps are W) | W |
| §3 The walks (16-37) | 3,208 | R4: areas, flaws, AI journeys, walks' documents, who makes a walk | W (never yet) |

**design/03b-the-tranche-and-release.md (7,226)**

| § | Bytes | Used by | Freq |
|---|---:|---|---|
| §1 Opening a tranche (7-13) | 1,541 | R5; version move (:11, 639 B) R6 | T, V |
| §4 After each round (14-17) | 287 | the coordinator's account | — |
| §5 How a tranche ends (18-27) | 2,518 | R5 (merge, report); drop (:24, 914 B) | T, D |
| §6 Release (28-37) | 1,897 | R6 | R (never yet) |
| §7 An urgent fix (38-42) | 364 | | U |
| §8 Support beyond the process (43-46) | 463 | procedures act (arch.md:13) | R |

**design/04-roles-and-sessions.md (13,305)**

| § / line | Bytes | Used by | Freq | Note |
|---|---:|---|---|---|
| §4 the shared state, the table (7-27) | ~2,400 | round, waiting work, lanes, handover writer | E | |
| §4 GitHub carrier, retries (28-30) | 1,285 | tool, backend | — | civicsmith runs the state service, not the issue |
| §4 records under max (31) | 64 | | E | |
| §4 Unproven (32) | 279 | | — | |
| §8 Messages (34-39) | 397 | | E | |
| §10 job fails; loops (42-43) | 1,226 | R2, R4 | E | |
| §10 session dies (44) | 107 | ROOT's | — | |
| §10 stop nothing called for; fault (45-46) | 408 | R8 | E | "While Process4 is on trial…" is status |
| §10 a stop on the owner's word (47) | 429 | R6 | S | |
| §10 a stop scheduled to a boundary (48) | 2,161 | coordinator, control panel; ARCH's only part: `plan advance` arms the stop | — | three dated tags "(his Decision: …, 3 December)"; "The configure-half is built" is status |
| §11 starting texts (52) | 362 | PROCESS | — | |
| §11 who directs whom; naming a role; naming a session (53-55) | 1,578 | acts (arch.md:14) | E | |
| §11 ROOT's start; a stopped session (56-57) | 458 | ROOT | — | |
| §11 non-job PRs; for a job; job at fill; natural pause; what ARCH learns from the coordinator (58-62) | 1,516 | R1, R2, R9 | E | |
| §11 the one blocked message; the tool; "at most ten rules" (63-65) | 909 | coordinator, ROOT, PROCESS | — | |

**design/04b-roles-and-refresh.md (10,500)**

| § | Bytes | Used by | Freq | Note |
|---|---:|---|---|---|
| §1 The roles (7-19) | 2,677 | context; ARCH's own line (:12, 846 B) restates arch.md | E | |
| §2 Who starts whom (20-36) | 1,379 | acts (start jobs, walkers, lanes; pass model and effort) | E | |
| §3 Lanes (37-55) | 2,127 | R7 | L | |
| §5 refresh (56-60, 63-67) | ~1,360 | R9 | E | |
| §5 ROOT records addresses; PROCESS's refresh and cross-repo acts (61-62) | 1,296 | ROOT, PROCESS, coordinator | — | |
| §7 The one way back (68-74) | 1,252 | R6 (approvals restart :71), account switch | V, X | :72 is ROOT's |
| §9 What the owner can see (75-78) | 211 | harness | — | |

**design/05-reading-and-documents.md (3,198)** — A: §1 reading in full and on demand (1,900), §2 the four values (752: fill
level R9; single-text max for requirements files, `02:19`), §6 the ranking page ARCH keeps (376).

**design/05b-records-of-decisions.md (1,024)** — A: ARCH's record (:11) R1; the owner's record (:7-10) is the coordinator's.

**design/06-rules-permissions-and-changing-the-process.md (4,054)**

| § | Bytes | Used by | Freq |
|---|---:|---|---|
| §1 What holds a rule (7-12) | 476 | context | E |
| §3 forbidden commands; sessions' GitHub account (13-16) | ~700 | context | E |
| §3 GitHub's limits and the budget (17) | 1,212 | the tool's pacing; PROCESS (the deferred live pool) | — |
| §4 Working rules (19-24) | 918 | R8 | E |
| §6 A process fault (25-30) | 537 | R8 | E |

**design/07-harness-claude-code.md (5,688)** — §1 table 4,892, §2 591. ARCH's rows (session, approvals, forbidden commands, auto
mode, starting sessions, messages, instruction files, worker, fill level, compaction, the time one command can run, archiving,
naming, model/effort, planned replacement, copy of the process): A. Other roles' rows: scheduled wake and secrets (:19-20,
236), notification, standing page, owner speaking, control-panel action, grouping, owner seeing jobs (:27-32, 1,250), depth
limit, shared state, connecting GitHub (:37-39, 662), cost (:42, 113). The browser row (:40) is W. Row :38 ("The shared state
| Not carried by the harness. It is on GitHub") is stale for civicsmith, which uses the state service.

**build/02-the-forms.md (8,322)**

| § | Bytes | Used by | Freq |
|---|---:|---|---|
| header (1-8) | 760 | | E |
| §1 forms of 5 and 6 (9-12) | 404 | jobs (build 2b, which ARCH does not read) | — |
| §2 Where everything is (13-30) | 1,350 | | E |
| §3 The module list (31-62) | 1,997 | module list act | E |
| §4 Requirements file (63-85) | 1,474 | requirement text act | E |
| §8 ranking page (86-98) | 553 | | rare |
| §8 the owner's record (99-109) | 488 | coordinator | — |
| §8 ARCH's record; a job's record (110-122) | 647 | R1 | E |
| §9 What could not be settled (123-128) | 649 | PROCESS | — |

**build/02d-the-process-config.md (4,055)** — B. ARCH writes the config (arch.md:13) at a version move (`process` field, :30),
for walks and deployment (`walk`, `deploy`, `walks_folder`), lanes, slots. Read at start for orientation; acted on at V, W, L.

**build/03-the-walks.md (5,154)** — §3 Steps (9-25, 1,661): who writes a step is the job (:20 "The module's job writes the
step"); ARCH's one duty there is the requirement ending (:20, also build 02:84) — C except that line. §6 record, flaw,
observation (26-74, 2,993): walkers' forms (W) and how ARCH turns a flaw into work (:68-74, 1,293, R4, W).

**build/03b-areas-and-the-walks.md (7,805)** — all W. §4 The internal walk (25-39, 1,396) is the walking session's own steps
(C), except its first line (ARCH starts the walker).

**build/05-the-records-and-following.md (13,154)**

| § | Bytes | Used by | Freq |
|---|---:|---|---|
| §1 the issue: form, finding, `--create` by ROOT (11-14) | 831 | tool, ROOT | — |
| §1 reading, writing, record split (15-16) | 944 | `state read`/`write` | E |
| §1 a failed write (17) | 400 | tool | — |
| §1 one writer (18) | 173 | | E |
| §2 The eight records (20-92) | 5,809 | ARCH writes round, waiting work, lanes, its handover; reads roles, stop, notes | E |
| §3 What ends each standing note (93-107) | 2,817 | coordinator writes; tool ends; ARCH only reads notes | — |
| §4 In the process's repository (108-117) | 1,085 | PROCESS, ROOT | — |
| §8 Unproven (118-123) | 572 | | — |

**build/05b-pull-request-comments.md (10,381)** — "Each has a hidden mark … and is written and read only by the tool"
(`build/05b:11`).

| Block | Bytes | Used by | Freq |
|---|---:|---|---|
| header, job block example and `work`/`notice_seq`/`kind`/`meaning` (1-27) | ~3,000 | R2, R3 (what ARCH places reaches the job) | E |
| `uses` reason vocabulary; block size (28-29) | ~1,700 | tool, job | — |
| the job's record (31-42) | 1,620 | job, tool | — |
| conversion's report (43) | 466 | R3 ("For a conversion's report, place…") | E |
| the declaration (45) | 649 | R3 (`push --meaning`) | E |
| the test record (47-57) | 1,745 | tool (ARCH runs `p4 test`, R1) | — |
| the self-test record (59-65) | 1,099 | PROCESS only: process4's own `tool-tests` | — |
| the notice comments (67) | 548 | tool (`notify`) | — |

**starting_texts/arch.md (7,263)** — A: the rules themselves.

### 2c. Content written for other roles (17,996 bytes in C; plus 4,161 for jobs and walkers)

| Audience | Where | Bytes |
|---|---|---:|
| Owner / onboarding lane | design/01b §3 (20-41) | 3,384 |
| Coordinator | 01b:57-58; 03b §4; 04:48 (control panel, scheduled stop); 04:63; build/02:99-109 (owner's record); build/05 §3 (standing-note endings) | ~7,300 |
| ROOT, watcher | 04:44, 04:56-57; 04b:61 (part); 07 rows scheduled wake, depth limit | ~1,500 |
| PROCESS | 04:52, 04:64-65; 04b:62; 06:17 (budget pool); build/02 §9; build/05 §4; build/05b self-test (:59-65) | ~5,900 |
| Owner-facing harness rows | design/07:27-32, 39, 42 | ~1,500 |
| Jobs | 02:32-34, 36, 53-55; build/02 §1; build/03 §3 (except :20) | ~3,170 |
| Walkers | build/03b §4 | 1,396 |

### 2d. The tool's own algorithm and forms (25,907 bytes in C)

design/02 §6 test selection and the two refusals (2,390); §7 items/means, what changes, not a change, who uses what (6,165);
who is told and the insides only (4,259); told-job test selection (999); rules for the tool (1,374); design/04 the issue
carrier and retries (1,564); design/06 the write budget (1,212); build/05 issue form and retries (1,231); build/05b `uses`
vocabulary, job record, test record, self-test, notice comments (6,713). ARCH needs these when a notice misfires or a
boundary is in question — the same trigger arch.md already uses for build/02c ("when you … settle a boundary", arch.md:9).

### 2e. History, rationale and status (part 0 §1: "It carries no history", `design/00:10`)

Measured dated tags in the core: `design/02:23` ×2 (82 B), `design/04:48` ×3 (114 B), `build/05:104` (~90 B), `build/05b:59`
(~110 B), `build/05:62` "(R4.4)" (6 B) — ~400 bytes. Status narration: "The configure-half is built" (`04:48`); "The gate is
ready but dormant — no current suite exceeds three minutes (the notice proof measures ~57s) — so none is written today"
(`build/05b:59`); "While Process4 is on trial…" (`04:45`). Status lines ("**Status: proposed…**") in 7 files, 534 bytes;
"Marks:" lines in 6 build texts, 660 bytes; length headers and "other sections" pointers, 38 lines, 3,585 bytes (functional:
they guard a cut read, design 05 §1). History is not the lever: ~0.2% of the core, consistent with the earlier finding of
~174 bytes safely trimmable (`process/research/reading-set-arch-over-01dec.md:65`).

### 2f. The gap the other way: what ARCH acts on but does not read

- **The commands it runs.** arch.md:12 lists ~30 `p4` commands; their specification is build text 1b (`build/01b`, 29,855 B),
  which is neither in ARCH's core nor its references. ARCH's core points into build text 1/1b 17 times (e.g. `build/02:59`
  "command 1", `build/02d:30` "command 25", `build/05:62` "command 13", `build/05b:26` "command 3").
- **The state service, charter, plan, scope widen, sessions feed.** arch.md:12 and :22 direct ARCH to use them; no file in its
  core describes them ("charter" occurs only in `build/01b` and arch.md; `design/04:28` names "the operational store the tool
  provides (part 6, section 5)", i.e. `design/06c`, not in ARCH's set).
- **arch.md's own pointers outside its core:** arch.md:3 "(build text 1 §3)" — build/01 not read; arch.md:9 "(design part 5,
  section 3)" — design/05c not read; arch.md:23 "part 6, section 7" — 06d, a reference (correct).
- Across the core, 67 pointers name parts outside it (most: part 6 §7 ×10, build text 2b ×8, part 6 §8 ×6, part 8 ×4).

So the core is at once too wide (C and B) and incomplete for the day's actual work (commands, store).

---

## 3. Duplication: one rule stated in more than one file of ARCH's set

Each pair is quoted. arch.md is by design a restatement (a role's rules), but the same rule also appears in two or three
design or build homes ARCH reads.

1. **Naming an interface change in placed work** — five places.
   - arch.md:20: "Name in the work you place each interface change you decided (item; was, is now: a `meaning` entry in waiting work)"
   - design/02:77: "**ARCH** names in the work it places each interface change it decided: the item, and what it was and is now."
   - design/02:90: "Beside the tool, ARCH names in the work it places, and a job declares, a change no stated type or bound shows"
   - design/04b:12: "names in the work it places each interface change it decided (part 2, sections 7 and 8)"
   - build/05:75: "each interface change ARCH names in the work it places (`meaning`: the item, and one line of what it was and is now…)"
2. **Merge waits on the modules used.**
   - design/02:29: "ARCH merges it … once no job is open among the modules this one uses (section 8)."
   - design/02:141: "A job's pull request merges once no job is open among the modules it uses"
3. **Refill in the same turn; keep merging while the notice is worked out.**
   - design/02:30: "The slot is refilled in the same turn … ARCH goes on merging ready jobs while it is worked out."
   - arch.md:19: "Refill the slot that turn. Run `notify` for each merge … keep merging meanwhile"
4. **Two failed corrections → blocked, design question** — three places.
   - design/04:42: "After two failed corrections (the third failed run on the pull request) the module is recorded as blocked with the reason, its slot is freed, and the matter goes to ARCH as a design question."
   - design/01:32: "A job's second correction fails | The module is recorded blocked and the matter goes to ARCH as a design question (part 4, section 10)"
   - arch.md:19: "Where `failed-runs` names a module whose two corrections have failed, record it blocked, free its slot, and take it as a design question (part 4, section 10)."
5. **A flaw handed back twice.**
   - design/02:44: "A flaw handed back twice is not placed a third time; ARCH decides it as a design question (part 4, section 10)."
   - design/04:43: "A flaw handed back twice is decided by ARCH as a design question (part 2, section 4)."
6. **Recording and rewriting the tranche's scope** — four places.
   - design/02:23: "The scope is all the work unless ARCH records a smaller one in the round record … which ARCH rewrites as the tranche goes on"
   - design/03b:9: "ARCH opens it and draws its scope from the current purpose, recording it where the tranche holds less than all the work"
   - arch.md:22: "where it holds less than all the work, record the scope in the round record and rewrite it as the tranche goes on (part 2, section 3)"
   - build/05:64: "ARCH rewrites it with `state write round` as the tranche goes on"
7. **A version move or approvals edit does not change running/stopped** — three places.
   - design/03b:11: "A move does not change the development running or stopped state: a restarted job resumes active development only where the owner's stop does not stand"
   - design/04b:71: "the edit does not change the development running or stopped state: ARCH resumes a job to active development only where the owner's stop does not stand"
   - arch.md:23: "resume it to active development only where his stop does not stand; an update never changes the running or stopped state"
8. **Release approval typed in ARCH's session.**
   - design/03b:34: "He types his approval in ARCH's own session, as a marked decision naming that release. ARCH publishes in that turn and passes his words to the coordinator for the record."
   - arch.md:23: "Publish a release only when he types here a marked decision naming it, and pass his words to the coordinator."
9. **Deploy only after a clean internal walk** — three places.
   - design/03:33: "Only when the internal walk lists no flaw is the product deployed to the development site."
   - build/03b:74: "ARCH's session deploys after ARCH has written that the internal walk is without flaws."
   - arch.md:21: "deployment only when that walk is without flaws"
10. **The lanes record claim before a lane starts** — three places.
    - design/04b:52: "The record is written before the session is started, as a claim naming no session yet; once the start returns, the starter writes the same entry again with the session's address."
    - build/05:33: "The claim written before a start (the design, part 4, section 3) is `\"session\": null` and `\"live\": true`"
    - arch.md:24: "write a lane's entry in the lanes record before starting it, with no session yet, and its address once it has started"
11. **Questions reach a lane only through ARCH** — three places.
    - design/04b:49: "Questions from the work reach a lane only through ARCH"
    - design/01b:49: "(a lane reaches the coordinator only through ARCH; part 4, section 3)"
    - arch.md:24: "Questions reach a lane only through you"
12. **One judged act; a refusal is never reworded** — four places.
    - design/06:21-22: "One judged act for each command." / "A refused act is never reworded or handed to another session."
    - design/01:30: "Does not reword it or hand it on. A sanctioned refusal is re-attempted cleanly…"
    - design/01:11: "An act the permission checker refused is never retried elsewhere."
    - arch.md:25: "One judged act for each command. A refused act is never reworded or handed on, save the clean re-attempt part 6, section 4 allows."
13. **The process-fault path.**
    - design/06:28-29: "A fault goes from the session that met it to ARCH, from ARCH to the coordinator, and from the coordinator to PROCESS. … The fault's description is written once … and passed on unchanged."
    - arch.md:25: "A process fault goes to the coordinator unchanged, which surfaces starting PROCESS to the owner if it is not running."
14. **Refresh at the fill level** — four places.
    - design/04b:58-59: "refreshed on purpose, at the first natural pause in its work after its fill reaches the stated fill level … Before it asks, the role rewrites its handover record."
    - design/01:24: "At its next natural pause, writes what its successor needs and asks for a refresh (part 4, section 5)"
    - design/05:26: "The fill level for a refresh | 50 percent"
    - arch.md:26: "At the first natural pause after your context reaches 50 percent …: rewrite your handover record, then ask ROOT for a refresh."
15. **Adding no test, check, gate, review or stop** — three places.
    - design/01:29: "It is about to add a test, check, gate, review or stop … | Does not."
    - design/02:49: "Nothing more: no further test phases, gates or reviews, and no full regression"
    - arch.md:27: "Never: … add a test, check, gate, review or stop."
16. **ARCH's own role description vs its starting text.**
    - design/04b:12: "It never edits the owner's approvals, changes the process, or publishes a release without him."
    - arch.md:27: "Never: start your own replacement; edit the owner's approvals; change the process…"; arch.md:13-15 restate the act list of 04b:12.
17. **Naming jobs and walkers.**
    - design/04:55: "A job … is named `<product> <module> #<n>` …; a walking session `<product> walk #<number>`"
    - arch.md:14: "name each job `<product> <module> #<n>` and each walking session `<product> walk #<number>`"
18. **The ranking page's rule, word for word.**
    - design/05:31: "A lower one never overrides a higher one. A session that finds two in conflict follows the higher and tells ARCH."
    - build/02:96: "A lower one never overrides a higher one. A session that finds two in conflict follows the higher and tells ARCH."
19. **Decision records rewritten in place.**
    - design/05b:10: "Each entry states the rule as it now stands, and a decision that changes an entry rewrites it in place."
    - build/02:108 and :119: "`Rule now` is rewritten in place when a decision changes it." / "A changed decision rewrites the entry in place."
20. **"Not yet met" after a rewording or a drop.**
    - design/02:17: "puts it back on a met one when a rewording changes what the product does, and on each one whose met mark came from a dropped tranche"
    - build/02:83: "puts it back on a met one in the same change that rewords it so as to change what the product does (part 2, section 2)"
    - design/03b:24: "puts back \"not yet met\" only on each requirement whose met mark came from the dropped tranche (part 2, section 2)"
21. **One writer for each record; retries.**
    - design/04:29-30: "So every record has exactly one writing session. A job writes none." / "the tool waits as long as GitHub's rate-limit answer says … and tries again up to four times."
    - build/05:17-18: "tries again up to four times (the design, part 4, section 4…)" / "**One writing session for each record** … A job writes none."
22. **Glossary vs home.** design/00:78 (877 B: interface, domain, range, meaning, means, uses file, declared uses, coding
    standard, conversion) restates design/02:63, 94, 96 and 121; design/00:83 (build plan, purpose) restates design/02:23;
    design/00:89 (mechanical edit) restates design/02b:16; design/00:105 (process config) restates build/02d:9-30.
23. **Requirement endings naming the screen or journey.**
    - build/02:84: "Requirement text names what it serves by ending with `(screen: <page> / <screen>)` or `(journey: <page> step <n>)`."
    - build/03:20: "ARCH, writing requirement text, names the screen or journey step a requirement serves, by the text's ending (build text 2, section 4)"
24. **The mechanical edit tested by ARCH.**
    - design/02:52: "A pull request that is not a job's and changes module code or tests is tested the same way by ARCH's session, each touched module whole"
    - design/02b:16: "ARCH's session tests it as section 6 says."
    - arch.md:18: "except by the mechanical edit, which you test with `p4 test`"

None of these is a contradiction; each extra copy is one sentence (50–400 bytes), so duplication across the design and build
files is a few kilobytes, not tens — the same conclusion as `reading-set-arch-over-01dec.md:63-69`. Its cost is less the bytes
than the reading: the same rule is met three or four times in a start.

---

## 4. Reference reading: what the design provides, and how far ARCH uses it

**What the design provides.**

- design/05:10: each session reads "a bounded **core** in full when it starts — the governing-document map, the text the
  session directly follows or authors, and the pointers that say when more is needed — and reads the rest of the canon **on
  demand**, guided by the map, in three ways: a single home read in full (**partial**), a whole file read in full when a
  question touches it (**delayed**), and not read where the session does not need it (**avoided**)."
- design/05:9: "A whole governing file, or a single home within one — a section the governing-document map locates — read end
  to end, is read in full."
- design/05:11: "The canon beyond the core grows without bound; only the core is held under the maximum."
- design/05c:41 (part 5 §3): "Which design and build files are in a role's core, and which it reads on demand, is set in its
  starting text and kept with the role's reading set." The indexes named: design/00, process/decisions-index.md,
  build/README.md, each role's research index, and the map.
- design/06c:13: "The map also locates a home for reading on demand (part 5, section 1)." The map is
  `process/governing-map.json` (45,598 B), one entry per document with its homes and their lines; `p4 doc home "<subject>"`
  prints a home's text and its file's other sections (`build/07:68-70`).
- `reading-sets.json` supports a per-role `reference` list, not counted toward the maximum (`reading-sets.json:20`).

**How far ARCH uses it.**

| Mode | ARCH today |
|---|---|
| Delayed (whole file on demand) | three files: build/02c (17,021), design/06d (5,696), design/09 (2,075) = 24,792 B, each with a trigger in arch.md:9 ("when you classify a facility, write the facility list, or settle a boundary"; "a move to a new version"; "a deployment") |
| Partial (one home on demand) | none. Every one of ARCH's 20 core files is read whole at start |
| Avoided | the design files ARCH never reads: 04c, 05c, 06b, 06c, 06e, 07b, 08, 10 (and build 01, 01b, 02b, 03c, 04, 05c, 06, 07) |
| The map in the core | not as such: ARCH's core carries design/00 §4 (2,538 B, the parts table) but not `governing-map.json` |

**Obstacles to partial reading for ARCH, as built.**

- `p4 doc home` is not among ARCH's acts (arch.md:12 lists no `doc` command), though the tool does not role-gate it
  (`tool/p4.mjs:195`, `LOCAL` set).
- `doc home` reads the map of the checkout it runs in: `ctx.root = repoRoot()` (`tool/p4.mjs:197`), which is `git rev-parse
  --show-toplevel` of the current directory (`tool/lib/util.mjs:186`), and `buildMap(ctx.root)` (`tool/lib/govdoc.mjs:168`).
  In ARCH's session the current directory is the product's repository, so it would serve the product's governing set, not
  the process copy's design at `/root/process4/current`. A tool-served partial read of the process design is not available
  to ARCH today without a change (an option to point it at the copy).
- The map exists in the copy (`process/governing-map.json`) and could be read directly, but at 45,598 B it is too large to be
  the core's pointer; design/00 §4 is the compact one.

**PROCESS as the precedent.** PROCESS moved to B2: core = design/00 + four indexes + starting text, 67,663 B (39%), with all
22 other design files as references (`reading-sets.json:28-34`; `p4 sizes`). ARCH stopped at three references. Under the
classification above, ARCH's B (29,356) and C (48,064) together are 77,420 B — 47% of its core — that its own rules do not
need at every start; and the shared state it prints carries 24,829 B of records it has no use for.

---

## 5. What was not measured

- civicsmith's product files (process config, ranking page, module entries, both decision records): estimated only.
- Bytes per token for pretty-printed JSON: not measured; the prose ratios of design/07:48 were used.
- Whether a real ARCH session reads every module entry file and every record at start, or reads selectively: its transcript
  was not read here. arch.md:9 says "module list" and "the shared state" without limit.
- The A/B/C classification is a judgment per block; the line ranges are given so it can be re-cut.
