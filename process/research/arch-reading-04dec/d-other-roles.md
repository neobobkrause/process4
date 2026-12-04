# D. What civicsmith's other long-lived roles read at start: the coordinator, ROOT, the watcher and the lanes (24 Nov – 4 Dec 2026)

Research worker for PROCESS #59, 4 Dec 2026 ~13:30Z. Evidence only. Every figure names its source. Anything estimated is marked **(est.)**.

## Method and sources

- **Method** is the one in `c-effect.md` (§ Method). Context = `input_tokens + cache_read_input_tokens + cache_creation_input_tokens` on each assistant message's `usage`. Read sizes are the characters of each tool result. Read output includes `cat -n` line numbers, so it runs ~3% above the file's bytes. Tokens per block of reads are the jump in context across the block. Where only characters are known, they are converted at ~2.8 chars/token **(est.)**. The measured process-text blocks below give 2.77–2.88 chars/token.
- **Sessions found.** `list_sessions` (mine, 3 pages, 300 rows) shows this account's sessions from 3 Dec 22:27Z back to 24–26 Nov. Nothing from 27 Nov to 3 Dec 22:27Z is visible, because those sessions ran on the other Claude account. So no session from 1–2 Dec could be read. The older comparison points are 3 Dec 22:36Z–4 Dec 02:30Z.
- **Transcripts read** (`list_events`, every page, oldest to newest, parsed with `python3 -I`):

| role | session | title | start (UTC) | read to |
|---|---|---|---|---|
| ROOT | session_018BhcegZsJSCJoWWy4Hi1bB | civicsmith ROOT #20 (1st try) | 3 Dec 22:36:47 | end 23:09 |
| ROOT | session_018BhcegKLCGmsGtwpDNx55t | civicsmith ROOT #20 | 3 Dec 23:09:37 | end 4 Dec 03:30 |
| ROOT | session_018BhceepCToz9gvk25gHk7Z | civicsmith ROOT #21 (started as watcher #44) | 4 Dec 03:27:26 | running, read to 13:21:59 |
| watcher | session_018BhcegHkC6iS8twcbAbpwQ | watcher #40 | 3 Dec 23:21:10 | end |
| watcher | session_018BhcecP3KtUj1fyviQdkTc | watcher #41 | 3 Dec 23:58:47 | end |
| watcher | session_018Bhcecb6MgvynrjFymcxeE | watcher #42 | 4 Dec 01:29:47 | end |
| watcher | session_018BhcegYSyS2WfPhzTxdRv5 | watcher #43 | 4 Dec 02:19:39 | end |
| watcher | session_018BhceeMReL4yRGZZHRK1yS | watcher #45 | 4 Dec 03:41:39 | idle, read to 12:34:54 |
| coordinator | session_018BhcedHvXGMWmvruvWn8et | coordinator #25 | 3 Dec 23:22:13 | end 23:59 |
| coordinator | session_018BhceetQUW6GiXVV1Fk1B3 | coordinator #28 | 4 Dec 02:19:42 | end 03:27 |
| coordinator | session_018BhcecNZnm5uDwZPxd53ok | coordinator #30 | 4 Dec 07:40:43 | last 4 pages only (12:18–13:08) |
| coordinator | session_018BhcegRJcnoFZn2SsjcAoH | coordinator #31 | 4 Dec 13:07:41 | running, read to 13:18:46 |
| lane | session_018BhceedR5GUZPsUiGzMPAw | civicsmith plane-scope lane #4 | **24 Nov** 23:06:52 | end 23:15 |

- **Lanes.** No lane session titled "…lane…" has run on this account since 24 Nov. The store's `lanes` record (`GET …/p/civicsmith/records`, 13:21Z) names the UX lane as `session_012hdw2R9NJayiuaibVcsT8v`, "live: true", written 26 Nov 22:06Z. That session belongs to the other account: `get_session` answers "not found". The record names plane-scope as ended. So the only lane transcript available is plane-scope lane #4 of 24 Nov, on Process4 `231cc454`. That version's design texts were larger than today's (design/04 was 23,026 chars vs 13,470 now). The UX lane's start (Screens document, journeys pages) could not be measured. Its `handover-lane-ux` record (5,816 B) says UX lane #5 read "design parts 00, 01, 03-07, the ranking page, the research index, decisions.md, the README, the old handover, and build texts 5 and 3".
- **Live store**, 13:21Z: `/p/civicsmith/records` = 93,079 B of JSON. `brief?role=coordinator` = 4,560 B; `role=root` 345 B, `watcher` 348 B, `lane` 345 B. Each of the last three is just the charter and the stop line.
- **Process-text sizes**: `node tool/p4.mjs --as process sizes` at the worktree (17d6a07), and `git cat-file -s` on origin/main after `git fetch --unshallow`.

## 0. The required reading sets today

From `starting_texts/*.md` and `process/reading-sets.json`. Bytes are from `p4 sizes` (17d6a07).

| role | design | build | other required at start | set bytes (`p4 sizes`) |
|---|---|---|---|---|
| coordinator | 00 01 01b 02 02b 03 03b 04 04b 04c 05 05b 06 06b 06d 07 | 02 05 | ranking page, owner's decision record, "the shared state" (all records) (`starting_texts/coordinator.md:9-10`) | 149,956 (86% of 175,000), 19 files |
| ROOT | 00 01 01b 04 04b 04c 05 06 06d 07 | 05 | the shared state (`starting_texts/root.md:17-18`) | 89,143 (51%), 12 files |
| watcher | same as ROOT | 05 | roles, wakes and handover records (`starting_texts/watcher.md:9-10`) | 86,829 (50%), 12 files |
| lane (UX = max) | 00 01 01b 03 04 04b 05 06 06e 07 07b | 05 (+03, 03b for UX) | ranking page, the lane's research index, its design pages, its handover record (`starting_texts/lane.md:9-10`) | 112,728 (64%), 15 files |
| ARCH (for comparison) | 00 01 01b 02 02b 04 04b 05 05b 06 07 | 02 05 05b | (see c-effect) | 137,584 (79%), 15 files |

## 1. The coordinator

**Start message** 7,389–7,438 chars. Life: #25 37 min, #28 68 min, #30 5 h 26 min. #31 is running.

### 1a–1e. Start reading, per session

| | #25 (3 Dec 23:22) | #28 (4 Dec 02:19) | #31 (4 Dec 13:07) |
|---|---|---|---|
| (1) ctx at first assistant msg | 85,359 | 85,926 | 85,980 |
| (2) process texts | **none**. The owner's "Instruction: move civicsmith to the latest Process4 version" arrived 27 s after start, and #25 went straight to it | **50,383 tok** (91,295→141,678; 02:23:05–02:23:27): 18 files, 144,497 chars | **50,166 tok** (89,364→139,530; 13:08:50–13:09:11): the same 18 files, 144,497 chars |
| (3) product files | decisions-owner.md tail-60 8,275 + head-30 3,503 chars | listing 4,353, `process/ranking.md` 1,877 (1,826 B raw), `process/decisions-owner.md` 16,772 (**16,312 B raw**, 142 lines) → **+11.1K tok** (→152,816) | one `cat`: process.json 1,740 B, ranking 1,827 B, decisions-owner **19,278 B** (147 lines), 22,882 chars → **+9.4K tok** (→148,910) |
| (4) shared state | `state read` stub 1,408 + slices 4,871 + 6,222 = 12.5K chars (full output 141 KB) | `p4` printed nothing (the symlink entry-guard fault). 23K tok went on reading tool source to debug it. Then per record: stop 271, standing-notes 734, handover-coordinator 4,589, **round 2,214**, plan 594, charter 312 | **36.6K tok** (150,050→186,626), of which ~31K is the reads **(est.)** and the rest the model's turn. Full output 100.9 KB. Read 60,107 chars (handover-arch 6,447, roles, lanes, wakes, stop, standing-notes, **round 51,739**) + 27,017 (handover-root 4,653, -watcher 5,845, -coordinator 7,796, **-lane-ux 5,950, -lane-plane-scope 2,773**). Skipped waiting-work |
| other at start | `p4 --help` 23,674 chars | tool-source debugging ~36K chars | `list_triggers` 37,798 chars (+28.2K tok, 13:11:18) |
| (5) ctx at first act | 119,951 (`p4 branch`, 23:27:37) = **24%** of 500K | 192,171 (set title, 02:29:02) = **38%** | 186,626 (set title, 13:11:17) = **37%**; 214,819 (43%) after list_triggers; 242,707 (49%) at first standing-page publish (13:16:35) |
| end of life | 234,204 at 23:55 (version-move refresh) | 470,940 at 03:22:55 (version-move refresh) | — |

Source: the transcripts named in each column. Token figures are measured differences of the usage sum.

### 1f. Mid-life

- **#28 grew 192K→471K in 54 min, about 5.2K tok/min.** Its largest tool results after the first act were notifications (62,416 chars, 8 calls), the control-panel artifact read **50,000 chars** (02:31:51, +23K tok) plus the standing page 8,895, `build/01b-the-commands.md` **30,041 chars** (02:40:53; not in its reading set), and tool source again.
- **#30** ended at **567,937 tokens (114% of 500K)** at 13:06. It said "my fill is now ~45%" at 12:37:42, when the usage sum was 468,542–473,257. It crossed 500K at 12:48:42 (501,314) and handed over 18 min later. From 12:18 to 13:06 it grew 3.7K tok/min. Mid-life re-reads were `handover-coordinator` (7,067 at 12:38, 7,975 at 12:53) and `roles` (342) before each message to ARCH.
- **#25** grew 120K→234K in 28 min (4.1K/min).

### 1g. Required but skipped, and read but not required

- Skipped: #25 read none of the 18 process texts. #31 skipped the `waiting-work` record (6,407 B). Its Read of the state file stopped at the round record and resumed at line 1668.
- Not required: `list_triggers` (#31 37.8K chars). Two stale lane handovers inside "the shared state": `handover-lane-ux`, written 26 Nov by a session on the other account, and `handover-lane-plane-scope`, written 24 Nov, 8,723 chars together. Also `p4 --help` (#25, 23.7K) and build/01b mid-life (#28).

## 2. ROOT

Start text: the owner's plain prompt, 449–466 chars (`starting_texts/root.md` part A). ROOT #21 instead started as watcher #44 and took over.

| | #20 first try (3 Dec 22:36) | #20 (3 Dec 23:09) | #21 (4 Dec 03:27, watcher → ROOT) |
|---|---|---|---|
| (1) ctx at first msg | 83,753 | 83,768 | 84,793 (watcher start text 3,682 chars) |
| (2) process texts | root.md 5,532; core 11 files 84,664 chars = **30,176 tok** (91,935→122,111); + build/06 (account switch) 10,376 → 128,704 | root.md 5,532 (~2.4K tok); core 11 files = **30,565 tok** (92,346→122,911, 23:10:42–23:11:15); + build/06 10,376 (+5.2K); then **extra texts not required**: 07b 9,310; starting_texts 00-index 9,027, watcher 3,510, arch 6,968, coordinator 7,205; build/01b lines 1–30 14,464; build/01 lines 18–32 3,847 | as watcher: core 11 files = **30,065 tok** (90,298→120,363); at takeover (03:37) root.md 5,870 + watcher.md 3,529 |
| (3) product files | process.json + ls 3,796; settings.json 1,889 | settings.json 1,889 | (process.json via bash) |
| (4) shared state | blocked: state key missing after the account switch | first 200 lines of the 34.7 KB `state read` = 36,246 chars + handover-root **11,641** + -watcher 1,133 + -coordinator 6,076 = 55,096 chars: **+32.9K tok** (141,001→173,910, including the model's turn) | as watcher: roles, wakes, handover-watcher 5,752 = 8.3K chars (+5.8K tok); at takeover: handover-root 5,809 |
| other at start | — | `p4 --help` 23,674 chars (+10.3K tok); list_sessions 22,295; get_session 2,042 | list_triggers 27,381 (+20.9K tok) |
| (5) ctx at first act | 143,439 at the stop (push to owner) | **224,707** (archive_session 23:19:21) = **45%**. The extra-text + session-list block alone added 50.8K (173,910→224,707) | 154,416 (watcher wake, 03:34) = 31%. First ROOT act ~207,694 (03:41:19) = **42%** |
| life and end | — | **704,815 at 03:30 (141% of 500K)**. It handed over to watcher #44 only at 03:27–03:30. Growth 225K→705K in 4.2 h, ~1.9K/min | running: 230,889 (03:44) → 538,048 (13:21:48), **past 500K**. Its handover record was written 13:19Z. Growth ~0.57K/min |

Source: transcripts as named.

### 2f. Mid-life (ROOT)

- **#21** made 43 `get_session` calls (120,937 chars), checking that sessions were live. It read notifications 20 times (113,685 chars) and made 7 `archive_session` calls (21,161 chars). It re-read `starting_texts/arch.md` (7,092, 04:35) and `coordinator.md` (7,298, 07:40) to start successors. It re-read no design texts.
- **#20** re-read handovers (2–5K each) at each refresh and `roles`/`stop` (~300 chars) at each hourly wake. At the two version moves it cloned new process copies and listed them (4,352 and 9,948 chars at 01:27 and 02:14). It did not re-read design texts.

### 2g. Skipped or extra

- Extra, #20: 54,331 chars of texts outside its set (07b, four starting texts, parts of build/01 and 01b), 64,707 with build/06, plus `p4 --help`. Several of these served a real need: build/06 for the account switch, and the starting texts to fill in successors' prompts. But they all landed in context at start.
- Skipped: nothing of the required set in #20 and #21. #20's first try was blocked before the state.

## 3. The watcher

Start text 3,682–3,707 chars. Generations #40–#43 lived 13–73 min each and were all ended by version-move refreshes. #45 has been idle since 03:48.

| | #40 (3 Dec 23:21) | #41 (00:00) | #42 (01:29) | #43 (02:19) | #45 (03:41) |
|---|---|---|---|---|---|
| (1) first msg | 84,765 | 84,748 | 84,750 | 84,794 | 84,795 |
| (2) process texts | **none** (it verified the setup instead) | 12 files incl. watcher.md, 88,174 chars = **32,334 tok** (115,353→147,687) | 12 files, 88,115 chars = **31,864 tok** (103,066→134,930) | **2 of 11** (04c 2,048, 07 5,832). A 6-file `cat` went to a persisted-output file that it never read (1,838-char preview) | 11 files, 84,664 chars = **30,225 tok** (94,186→124,411) |
| (3) product (verification, not required) | settings.json, process.json, session-start.sh = 8,606 chars | settings 2,043 + process.json 1,835 + listings | same 3,878 + listing 6,578 | same 3,878 + listings | process.json/pin grep 2,531 |
| (4) shared state | whole state file (141 KB) sliced: 1,749 + 344 + 1,870 + **18,760** chars | slices of the 141.4 KB file: 2,319 + **16,026** chars (+12.8K tok) | wakes 106, roles 342, handover-watcher 4,059, **handover-root 13,367** = 17,874 chars (**+10.2K tok**) | none (p4 printed nothing; ~44K chars of tool-source debugging instead) | wakes, roles, handover-watcher 5,272, handover-root 5,809, stop = 13,579 chars (**+12.2K tok**) |
| other | list_triggers 25,584 + get_session 2,118 | tool source 10,464 | list_triggers 25,554 (**+16.3K tok**) | list_sessions 20,842 | list_triggers 30,686 (**+16.2K tok**) |
| (5) ctx at first act | 147,978 (wake, 23:29) = **30%** | 147,687 (title/wake, 00:05) = **30%** | 161,456 (wake, 01:35) = **32%** | 162,941 (fault report, 02:31) = **33%** | 152,815 (wake, 03:47) = **31%** |
| end | 160,230 | 172,345 | 172,722 | 226,635 | 208,657 at 12:34 (idle) |

### 3f. Mid-life (watcher)

Each hourly wake reads `wakes` (106 chars) and `stop`/`roles` (~300 chars), plus notifications of 5–8K chars. #45 grew 168,932 → 208,657 over 8.8 h, about 4.5K tok/h. Notifications were 73,368 of the 82,647 chars of tool results after its first act.

### 3g. Skipped or extra

- Skipped: #40 read no process text. #43 read 2 of 11.
- Extra: `list_triggers`/`list_sessions`, 20–31K chars and ~16–21K tok in every watcher. The watcher needs only ROOT's wake minute from it (`starting_texts/watcher.md:13`). #41 and #40 read slices of the whole state file rather than the named records. The `handover-root` record (5.8–13.4K chars) is arguably within "handover records".

## 4. The lanes

Only plane-scope lane #4 (24 Nov, Process4 `231cc454`) could be measured. No lane has run on this account since 26 Nov (§ Method).

| | plane-scope lane #4 (24 Nov 23:06) |
|---|---|
| (1) first msg | 85,137 (start text 4,189 chars) |
| (2) process texts | design 00+01+03 (34,328 chars, via a persisted file), 04 23,026, 05+06 20,750, 07 13,211 = 91,315 chars → **+29.4K tok** (88,139→117,504). build/05 21,517 → **+7.8K tok** (138,182→145,972). Total **37.2K tok**. Today's lane set is 112,728 B ≈ 40K tok **(est.)** |
| (3) product files | `process/ranking.md` 1,826 B; the lane's `research/README.md` (index) ~10,416 chars; lane `README.md` 3,206 B; `design.md` 25,024 B; `research/evidence-rules.md` ~3.7K → **+8.7K tok** (ranking + index) and **+10.6K tok** (evidence-rules + design.md) = **19.3K tok** |
| (4) shared state | `p4 --help` + `state read \| head -200` 24,417 chars; handover-lane-plane-scope 3,217 → **+12.0K tok** |
| (5) ctx at first act | **156,565** (set title, 23:08:17) = **31%**, 85 s after start |
| end | 199,340 (23:15) |

Not required: `p4 --help`, and the first 200 lines of the whole state. Skipped: 01b, 04b, 06e and 07b, which are in today's set but not in that version's.

## 5. Summary across roles

Tokens are measured context jumps. "Other" is session listings, `p4 --help` and tool-debugging.

| role (sessions) | baseline | process | product | shared state | other | ctx at first act | % of 500K |
|---|---|---|---|---|---|---|---|
| ARCH #49–#53 (c-effect) | 85.8–86.0K | 56.6–57.2K | 15.6–38.2K | 22.8–25.1K | — | 170.8–239.0K | 34–48% |
| **coordinator** #28, #31 | 85.9–86.0K | **50.2–50.4K** | 9.4–11.1K | 36.6K (#31, full state); ~3.5K (#28, per record) **(est.)** | 23K (#28 debugging); 28K list_triggers (#31, just after) | **186.6–192.2K** | **37–38%** |
| coordinator #25 (no reading) | 85.4K | 0 | ~4K **(est.)** | ~4.5K **(est.)** | `p4 --help` ~8.5K **(est.)** | 120.0K | 24% |
| **ROOT** #20 | 83.8K | 30.6K core + 2.4K root.md + 5.2K build/06 + extra texts ~19K **(est.)** (54,331 chars) | ~0.7K **(est.)** | 32.9K | `p4 --help` 10.3K, list_sessions ~8K **(est.)** | **224.7K** | **45%** |
| ROOT #21 (watcher → ROOT) | 84.8K | 30.1K (+ ~3.4K root/watcher.md **(est.)**) | — | 5.8K + ~2K **(est.)** | list_triggers 20.9K | 154.4K as watcher; 207.7K at first ROOT act | 31% / 42% |
| **watcher** #41, #42, #45 | 84.7–84.8K | **30.2–32.3K** | ~1.4K **(est.)** | 10.2–12.8K | list_triggers 16.2–16.3K | **147.7–161.5K** | **30–32%** |
| lane (plane-scope #4, 24 Nov) | 85.1K | 37.2K | 19.3K | 12.0K | — | 156.6K | 31% |

What this shows:
- The fixed baseline is the same for every role, **83.8K–86.0K**. It is 17% of the 500K handover point before anything is read.
- **Process texts** are the largest start read for the coordinator (50K) and ROOT/watcher (30K). They are identical across generations, since the set did not change between 02:19 and 13:07.
- The **coordinator's** shared-state read is now its second-largest item: 36.6K tok in #31, against ~3.5K in #28 eleven hours earlier **(est.)**. Almost all of the difference is the `round` record.
- **Watchers** spend 30–32% of the budget at start to do an hourly 106-char check. A third of that is process text, and 16K is a `list_triggers` call made to find one minute value.

## 6. Every product document read at start

| document | read at start by | size (date) | written by | growth |
|---|---|---|---|---|
| `round` record (shared state) | coordinator (part of "the shared state"); ARCH (state file); ROOT via full state | 2,214 chars (4 Dec 02:28, `state read round`) → 51,739 Read chars (13:09) → 53,672 B JSON (13:21 store; 203 module entries, scope 3,880 B) | ARCH, through the tool (`build/05-the-records-and-following.md:22,62`) | **a step rather than a steady rate**. +51.5K chars in 10.9 h (≈113K chars/day if read as a rate **(est.)**), but the record is ~245 chars × 203 modules, so it now grows only with each module's `why` text **(est.)** |
| `process/decisions-arch.md` | ARCH | 57,287 → 62,463 chars (02:22–08:24, c-effect) | ARCH | **≈20.7K chars/day (est.)** |
| `process/decisions-owner.md` | coordinator, ARCH | 16,312 B (02:23) → 19,278 B (13:09) | coordinator | **≈6.6K chars/day (est.)** (+2,966 B in 10.8 h) |
| `handover-coordinator` | coordinator, ROOT | 6,076 (3 Dec 23:14) → 4,589 (02:27) → 7,975 (12:53) → 7,719 B (13:21) | coordinator | rewritten each generation; +3.4K over 10 h in one generation's life |
| `handover-root` | ROOT, watcher, coordinator | 11,641 (23:14) → **13,367** (01:33) → 5,809 (03:37) → 5,275 B (13:21) | ROOT | cut when ROOT #21 rewrote it |
| `handover-watcher` | watcher, ROOT, coordinator | 1,133 (23:14) → 4,059 (01:33) → 5,773 B (13:21) | watcher | +4.6K in 14 h |
| `handover-arch` | ARCH, coordinator, ROOT | 45,626 (01:4x, c-effect) → 6,409 B (13:21) | ARCH | cut |
| `handover-lane-ux`, `handover-lane-plane-scope` | coordinator (as part of all state) | 5,816 B, 2,650 B; unchanged since 26 / 24 Nov | the lanes | stale: no lane is running |
| `waiting-work` | ARCH; the coordinator should read it but #31 skipped it | 6,407 B, 56 entries | ARCH via the tool | — |
| whole `state read` output | coordinator, ROOT (head), watchers #40/#41 (slices) | 141 KB (3 Dec 23:25) → 127.1 KB (02:43) → 119.5 KB (03:44) → 100.9 KB (13:09); store JSON 93,079 B | — | shrank 40 KB, because handover-arch was cut |
| `process/ranking.md` | coordinator, lane, ARCH | 1,826 B (24 Nov) = 1,827 B (4 Dec 13:09) | onboarding | none |
| `process.json` | everyone checks it | 1,739–1,740 B | ARCH | none |
| lane `research/README.md` (index) | lane | ~10,416 chars (24 Nov) | the lane | not measurable since |
| lane `design.md` / design page | lane | 25,024 B (plane-scope, 24 Nov) | the lane | not measurable since |
| owner's standing page / control panel (artifacts) | coordinator (#28 read the panel, 50,000 chars; standing page 8,895–8,957; comments 5,682–7,518) | — | coordinator | — |
| Screens document / journeys pages (UX lane) | UX lane only. No session read them on 3–4 Dec | not measured | UX lane | — |

**The 2–3 fastest-growing product documents:** `round` (a step of ~+51K chars on 4 Dec), `decisions-arch.md` (~20.7K chars/day **(est.)**, ARCH only), and `decisions-owner.md` (~6.6K chars/day **(est.)**, coordinator + ARCH).

## 7. PROCESS's own start set over time (origin/main)

These are the bytes at the last origin/main commit before 23:59:59Z each day (`git rev-list -1 --before`, `git cat-file -s`). 27 and 28 Nov resolve to the same commit, since no commit was made on 28 Nov. 4 Dec is origin/main head `5db2e610` (13:10Z).

| day (commit) | design/00-index.md | process/README.md | process/decisions-index.md | process/research/README.md | build/README.md | starting_texts/process.md | total |
|---|---|---|---|---|---|---|---|
| 27 Nov (78b7600e) | 12,248 | 2,116 | 3,005 | 14,154 | 5,835 | 6,072 | 43,430 |
| 28 Nov (78b7600e) | 12,248 | 2,116 | 3,005 | 14,154 | 5,835 | 6,072 | 43,430 |
| 29 Nov (edadeb06) | 12,248 | 2,116 | 3,083 | 15,529 | 5,835 | 6,038 | 44,849 |
| 30 Nov (d22250a0) | 12,248 | 2,116 | 3,694 | 6,383 | 6,364 | 6,148 | 36,953 |
| 1 Dec (ff1d6cae) | 12,374 | 2,116 | 3,994 | 9,744 | 6,456 | 6,625 | 41,309 |
| 2 Dec (82fdeb42) | 12,374 | 2,477 | 4,629 | 19,051 | 6,468 | 6,625 | 51,624 |
| 3 Dec (62125597) | 12,374 | 2,477 | 5,036 | 31,225 | 6,468 | 6,898 | 64,478 |
| 4 Dec 13:10 (5db2e610) | 11,683 | 2,477 | 5,704 | 36,045 | 6,527 | 6,955 | 69,391 |
| **rate, 27 Nov → 4 Dec** | −81 B/day | +52 B/day | +386 B/day | **+3,127 B/day overall; +7,416 B/day since the 30 Nov cut** | +99 B/day | +126 B/day | **+3,709 B/day** |

- `process/research/README.md` is the only fast grower. It was cut from 15,529 to 6,383 B on 30 Nov and has since grown to 36,045 B, 5.6× in 4 days. It is now 52% of PROCESS's start set. At ~7.4K B/day it would double the set in about 9 days **(est.)**.
- `p4 sizes` at 17d6a07 puts the PROCESS set at 70,082 B (40% of the 175,000 set maximum). That count was taken before the 13:03Z O4 cleanup reached main, which cut 00-index to 11,683 B.

## 8. Findings

1. **Every long-lived role starts at 30–45% of the 500K handover point, against ARCH's 34–48%.** By role: watcher 30–32% (147.7–161.5K), lane 31%, coordinator 37–38% (186.6–192.2K; 43–49% by its first real acts), ROOT 45% (224.7K). The baseline is ~84–86K for all of them.
2. **The coordinator's process set is the largest of any role**: 18 files, 144,497 chars, **50.2–50.4K tok**. That is close to ARCH's 57K, and it reads the set in full. Its shared-state read grew from ~3.5K **(est.)** to **36.6K tok** between 02:28 and 13:09 on 4 Dec, almost all of it the `round` record (2.2K → 51.7K chars). It also reads two stale lane handovers (8.7K chars) as part of "the shared state".
3. **Watchers spend ~65–75K tokens at start to then do a 106-char hourly check.** Of that, ~31K is process texts, 10–13K is records and 16K is a `list_triggers` call. Two of five watchers (#40, #43) skipped most of the required reading.
4. **ROOT reads well past its set at start.** #20 added 54K chars of texts outside its set (07b, four starting texts, parts of build/01 and 01b; 65K with build/06) plus `p4 --help` (23.7K) and a 22K session list. ROOT then grows slowly but lives long, and both observed ROOTs passed 500K: #20 reached **705K** before its watcher took over, and #21 is at **538K** after 10 h.
5. **Coordinators also overrun.** #30 ended at **568K**: it reported "~45%" at a true 469–473K and handed over 18 min after crossing 500K. #28 grew at 5.2K tok/min, faster than ARCH's 2.9–4.8K, mostly on notifications, the 50K-char control-panel artifact read, and build/01b.
6. **Fastest-growing product documents:** the `round` record (a one-day step of ~+51K chars, now sized by module count), `decisions-arch.md` (~20.7K chars/day **(est.)**, ARCH only), and `decisions-owner.md` (~6.6K chars/day **(est.)**, coordinator and ARCH). The whole state output fell from 141 KB to 101 KB because handover-arch was cut.
7. **PROCESS's own start set grew 43.4K → 69.4K B in 7 days (+60%).** Almost all of that is `process/research/README.md`: +7.4K B/day since its 30 Nov cut, now 36K B and 52% of the set.
8. **The lanes cannot be measured for 3–4 Dec.** The lanes record still names a UX-lane session on the other account as "live". No lane has run on this account since 26 Nov.
