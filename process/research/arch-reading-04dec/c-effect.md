# C. Effect of the ARCH reading load on real civicsmith ARCH sessions (3–4 Dec 2026)

Research worker for PROCESS #58, 4 Dec 2026 ~12:30Z. Evidence only; every figure says where it came from, and anything estimated is marked **(est.)**.

## Method and sources

- Sessions: every session titled `civicsmith ARCH #<n>` visible to `list_sessions` for 3–4 Dec: #46 to #54 (nine). The listing goes from 3 Dec 22:27Z (PROCESS #56) straight to 2 Dec, so no earlier ARCH session from 3 Dec is visible to this account.
- Transcripts: `list_events` for each session, read in full (all pages, oldest to newest) and parsed with `python3 -I`. #54 was still running; it is read up to 12:26:40Z.
- **Context size** = `input_tokens + cache_read_input_tokens + cache_creation_input_tokens` on each assistant message's `usage`. This is the prompt the model was actually sent. The harness's own autocompact record in #53 agrees with it: `pre_tokens 950,656`, taken from the same transcript where the last usage sum was 950,018.
- **Read sizes** are the characters of each tool result in the transcript. Read output carries `cat -n` line numbers. Tokens per read come from the jump in context across a block of reads (measured). Where only characters are known, tokens are converted at ~2.8 chars/token **(est.)**. That rate comes from the measured blocks: design+build 161,416 chars added 56,642–57,194 tokens, and product files 85,306 chars added 31,653 tokens.
- **Times** are the `created_at` of transcript events (UTC). "Start" is the event of the start message ("You are ARCH for civicsmith…"; 7,249 chars, the same text in all of them).
- Store: `GET https://p4-state.believeinoakland.workers.dev/p/civicsmith/records` (12:2xZ). It holds only the latest `handover-arch` (gen 53 → 54, written 11:38Z) and `roles` (arch = #54's session, 11:40Z), so it has no history. The handover times below come from the transcripts.
- Cost figures are the `costUSD` in the session's last `result` event (`modelUsage`, cost basis "list").

## 1. Summary across sessions

| ARCH | session | start (UTC) | end (last event) | life (min) | ctx at 1st assistant msg | ctx when start reading done / first act | peak ctx | why it ended | cost $ |
|---|---|---|---|---|---|---|---|---|---|
| #46 | session_018BhcedBiietTY6f1fDFjNH | 3 Dec 23:21:42 | 23:59:22 | 37.7 | 85,841 | no required reading; no job act | 230,232 (23:55) | 21st version move merged → cohort refresh (msg to ROOT 23:53:09) | 8.13 |
| #47 | session_018BhcedzamTMDSsSf6cD77p | 3 Dec 23:58:50 | 4 Dec 01:30:09 | 91.3 | 85,826 | 238,873 (00:19:51, after the stop was lifted) | 556,701 (01:28) | 22nd version move → refresh (msg to ROOT 01:26:41 at 550,641) | 35.23 |
| #48 | session_018Bhceggc7ZsL9yFyLpAoGS | 01:29:50 | 02:19:59 | 50.2 | 85,834 | 198,697 (01:41:58, partial reading) | 297,193 (02:14) | 23rd version move → refresh (msg to ROOT 02:12:47 at 289,726) | 11.08 |
| #49 | session_018BhcefTq8SkZjVsPT1YCdH | 02:19:41 | 03:27:45 | 68.1 | 85,906 | 201,538 (02:24:30) | 428,296 (03:22) | 24th version move → refresh (msg to ROOT 03:21:56 at 422,828) | 21.43 |
| #50 | session_018BhcegTAEgoEKLSq8BGKvB | 03:27:29 | 04:37:32 | 70.1 | 85,909 | 219,191 (03:32:50) | 519,553 (04:35) | context ("~47–50%"), msg to ROOT 04:34:43 at 518,400 | 27.11 |
| #51 | session_018Bhcec6qk9mn1cEwVXtLLX | 04:37:13 | 06:46:09 | 128.9 | 85,911 | 170,800 at first act (04:41:20); 191,353 when state reading ended (04:42:10) | 579,958 (06:45) | context ("~53%"), msg to ROOT 06:44:43 at 576,317 | 28.25 |
| #52 | session_018BhcecXTLjtnCqH1KqcGXF | 06:45:48 | 08:22:15 | 96.5 | 85,960 | 206,419 (06:49:58) | 474,872 (08:21) | context ("~45%"), msg to ROOT 08:21:09 at 470,450 | 24.28 |
| #53 | session_018BhcecypqpXSNsYwhxPw77 | 08:21:58 | 11:40:15 | 198.3 | 85,956 | 239,022 (08:27:03) | **950,018 (11:24)** → **autocompacted** 11:34–11:35 | ran to auto-compaction at 95%. Handed over after it, at 120,230 (msg to ROOT 11:38:59) | 77.08 |
| #54 | session_018BhcegiavakAQjUJ1XB1Jb | 11:39:58 | running (read to 12:26:40) | 46.7+ | 85,960 | 181,355 (11:53:43, skipped required reading) | 337,454 so far | — | 10.54 so far |

Source: the transcripts named in each row (assistant `usage`; `system/compact_boundary` for #53; `result.modelUsage.costUSD`).

**Generations per day.** Nine ARCH generations ran between 3 Dec 23:21Z and 4 Dec 12:27Z (13.1 h). Seven of them (#48–#54) were started on 4 Dec before 12:27Z. The eight completed sessions lived 37.7–198.3 min, mean 92.6 min, which is ~15.5 generations per 24 h at that rate **(est., extrapolated)**. Four ended because of a version move (#46–#49) and four because of context (#50–#53). The context-ended ones lived 70.1, 128.9, 96.5 and 198.3 min.

**Gap between generations** (handover request → successor created): #50→#51 2.5 min (04:34:43→04:37:12), #51→#52 1.1 min, #52→#53 0.8 min, #53→#54 1.0 min. For the version-move refreshes: #46→#47 5.7, #47→#48 3.1, #48→#49 6.9, #49→#50 5.5 min.

## 2. Start phase: what was read, its context cost and its wall-clock time

### 2a. The fixed baseline

Every ARCH's first assistant message already carries **85,826–85,960 tokens** of context. That is the system prompt, the tool definitions, the repository's CLAUDE.md and the 7,249-char start message, before any reading. The transcripts don't break this figure down.

### 2b. The required reading, measured by context jumps

The start message's required list is design 00, 01, 01b, 02, 02b, 03, 03b, 04, 04b, 05, 05b, 06, 07 and build 02, 02d, 03, 03b, 05, 05b. That is 19 files: 157,875 bytes / 27,957 words at process4 `5da96ea` (`git show 5da96ea:<file> | wc`), or 161,416 chars as Read output.

| ARCH | process texts (19 files) | product files | shared state | extra process texts at start | ctx before reading → after start reading |
|---|---|---|---|---|---|
| #47 | 59,808 tok (179,065→238,873; 00:18:37–00:18:58) | decisions-owner 15,507 ch (+ bash listings) | state file 34,948+2,872 ch, handover-arch read via bash | — | read only after the owner's stop was lifted at 00:13Z |
| #48 | partial: 00-index 12,686 ch, 04b 10,722 ch | build/handoff.md 6,361, process.json, settings.json | state file 45,996 ch (the handover-arch record then held the prose of every generation #37–#47: 45,626 ch); list_triggers 31,657 ch | build/01b 28,438 ch | 85,834 → 198,697 |
| #49 | 57,194 tok (92,223→149,417; 02:21:50–02:22:10) | 30,065 tok (149,417→179,482): decisions-arch 57,287, decisions-owner 16,772, order 3,322, ranking 1,877, process.json 1,835 ch | `p4` silently printed nothing (symlink entry-guard fault); state read through a workaround up to 02:31 | tool source 4,095 ch | → 201,538 at first act |
| #50 | **57,055 tok** (92,685→149,740; 03:29:05–03:29:32) | **36,556 tok** (→186,296): decisions-arch 57,287, decisions-owner 18,007, waiting-for-arch 9,469, order 3,322, ranking 1,877 ch + process.json via bash | **25,082 tok** (→211,378): `state read` 1,781 ch + full saved state file 61,568 ch | — | 92,685 → 211,378 (+118.7K), first act at 219,191 |
| #51 | **56,907 tok** (91,115→148,022; 04:38:42–04:39:05) | 15,625 tok (→163,647): ranking, order, decisions-owner 19,061 ch, bash listing 10,458 ch. **Did not read decisions-arch.md** | ~27.7K tok (→191,353): state file read in parts, 6,936 + 31,147 ch, of a 114 KB file | — | 91,115 → 191,353 (+100.2K) |
| #52 | **56,642 tok** (95,309→151,951; 06:48:24–06:48:42) | **31,653 tok** (→183,604): decisions-arch 59,211, decisions-owner 19,061, order, ranking, process.json = 85,306 ch | **22,815 tok** (→206,419): state 1,633 + 57,022 ch | — | 95,309 → 206,419 (+111.1K) |
| #53 | **57,175 tok** (94,502→151,677; 08:24:05–08:24:26; also read 04c, 2,048 ch) | **38,213 tok** (→189,890): decisions-arch 62,463, decisions-owner 19,061, waiting-for-arch 9,469, process.json, ranking = 94,705 ch | **24,924 tok** (→214,814): state file 61,966 ch | **24,208 tok** (→239,022): build/01 24,352 + build/01b 30,041 ch | 94,502 → 239,022 (+144.5K) |
| #54 | **none.** It treated the start message as suspect, verified the commit against the repo first, and never read design/build at start | waiting-for-arch 9,469, decisions-owner 19,061, process.json 1,835 ch, settings.json 1,143 | state: partial read 6,772 ch + grep extracts 11,137 ch; list_sessions 32,960 ch | later, on demand: 02c 17,279, design/02 32,269, 07 5,832 ch | 85,960 → 181,355 at first act |

Sources: the transcripts. Token figures are measured differences of the usage sum across each block and include the model's short text between reads, so each is accurate to ~±1–2K.

**Largest single reads at start** (chars of Read output):

1. `process/decisions-arch.md`: 57,287 (02:22 and 03:29Z) → 59,211 (06:48Z) → 62,463 (08:24Z). It grew 5,176 chars in 6 hours, about 22K tokens at 2.8 chars/token **(est.)**.
2. The full `p4 state read` output, read from the saved tool-result file: 57,022–61,968 chars, ~23–25K tokens (measured). The whole file is 114 KB (#51's own count), so a session that read it all would pay ~40K tokens **(est.)**.
3. `design/02-modules-jobs-tests-and-the-notice.md`: 32,269 chars (~11.4K tok **(est.)**).
4. `build/01b-the-commands.md`: 30,041 chars. Not required at start, but #53 read it at start and #50, #51, #52 and #49 read it mid-life.
5. `process/decisions-owner.md`: 15,507 → 19,061 chars.

**Split of the start reading (#50, #52, #53, the clean full-reading cases):** process texts ~57K tokens (48–51%), product files 32–38K (27–33%), shared state 23–25K (19–21%). With #53's extra build 01/01b, the start reading reached 144.5K tokens.

### 2c. Context when the start phase ends

When the first act came, ARCH already stood at **170,800–239,022 tokens** (#49–#53; #47 238,873). That is **17–24% of the 1M window, or 34–48% of the 500K handover budget in rule 9**. About 86K of that is the fixed baseline and 100–145K is reading.

### 2d. Wall-clock time: reading is fast, the slow start comes from elsewhere

| ARCH | start → first assistant msg | the 19-file read took | start → grounded (summary text) | start → first p4 act | start → first `next-job` | start → first merge | start → first job session started | slots at start → full |
|---|---|---|---|---|---|---|---|---|
| #47 | 89 s | 21 s (00:18:37–00:18:58) | n/a (stopped) | +21.0 min (stop lifted 00:13Z) | — (resumed jobs by `open --branch`) | +68.9 min | +23.9 min | 6 stopped jobs resumed 00:22–00:24 |
| #49 | 98 s | 20 s | +3.0 min (design/build/product) | +4.8 min | — (slots 0 by owner) | +58.7 min (version move) | none | slots 0 |
| #50 | 73 s | 27 s | +4.2 min (03:31:38) | +5.4 min (merge-queue) | +10.6 min (after the owner's slots=8 was relayed at 03:36) | +37.9 min | +23.5 min | slots 0→8 raised at 03:34; next-job "1 of 8" at 03:46 |
| #51 | 69 s | 23 s | +5.0 min (04:42:10) | +4.1 min (notify) | +121 min (it used `open --module` from the handover's plan first) | +13.9 min | +15.7 min | 1 free → 8/8 at 04:52–04:53 |
| #52 | 125 s | 18 s | +4.2 min (06:49:57) | +4.2 min (dashboard) | +11.3 min | +25.8 min | +32.0 min | "4 in use, 4 free" 06:51 → 8/8 at 07:19 (+33 min) |
| #53 | 79 s (first turn thought 57.7 s) | 21 s | +4.6 min (+5.1 with build 01/01b) | +5.1 min (brief) | +133 min | +9.8 min | +37.4 min | "0 progressing jobs, 8 free slots" at 08:36 → 8/8 at 09:13–09:14 (+52 min) |
| #54 | 104 s | — (not read) | ~+8 min (verification) | +13.8 min | +14.2 min | +28.4 min (12:08:21) | +22.5 min | "4 of 8 in use" 11:59 → 6/8 12:07, 7/8 12:12 |

Sources: the transcripts. "First job session" means the first `create_session` of a job.

- The 19 design/build files went in as parallel Read calls in **18–27 s**. Product files and state took another 15–90 s, mostly the model's turn on the state file (#50 thought 88 s after reading the state, 03:30:10→03:31:38).
- Container start plus the first model turn took **69–125 s**, as long as the reading or longer.
- The first p4 act came **4.1–5.4 min** after start in every session that did the full reading (#49–#53). #54 skipped the reading and took 13.8 min, spent on verification.
- The 16–37 min to the first job session came from other work: reconciling stale records and session summaries; `next-job` runs of 3.3–5.5 min (#52 06:57→07:00, #54 11:54→11:58, #51 06:38→06:43, #50 03:38→~03:46); auto-mode denials of `gh` loops (#53 08:28:54→08:30:57; #54 11:52:37); fault reports; decision PRs (#52 opened a decision branch at 07:06 before its first job). Nothing in the transcripts ties this time to reading.

## 3. Working life: what grew the context after the start

### 3a. Growth rate and time to the 50% point

| ARCH | from (first act) | to (handover decision / peak) | growth | minutes | tokens/min |
|---|---|---|---|---|---|
| #50 | 219,191 @03:32:50 | 494,313 @04:30:01 | 275.1K | 57.2 | 4.8K |
| #51 | 191,353 @04:42:10 | 558,155 @06:41:11 | 366.8K | 119.0 | 3.1K |
| #52 | 206,419 @06:49:58 | 470,122 @08:20:43 | 263.7K | 90.8 | 2.9K |
| #53 | 239,022 @08:27:03 | 950,018 @11:24:02 | 711.0K | 177.0 | 4.0K |

At 2.9–4.8K tokens/min, the 261–330K left between first act and 500K lasts ~55–115 min, which matches the observed lifetimes. If the start reading (100–145K) were zero, the working budget would be ~414K, about 30–55% more working time per generation **(est., at the same rates)**.

### 3b. Composition of working-life growth (est.)

Decomposition, from first act to end. Tool results are converted at 2.8 chars/token. The model's visible text and tool inputs are converted at ~3 chars/token. The residual is what's left of the measured growth.

| ARCH | growth | tool results | own visible text + tool inputs | residual | output tokens billed (result) − visible |
|---|---|---|---|---|---|
| #50 | 300.4K | 216,933 ch ≈ 77K (25%) | ≈36K (12%) | ≈185K (61%) | ≈194K |
| #51 | 388.6K | 260,752 ch ≈ 93K (23%) | ≈44K (11%) | ≈251K (64%) | ≈249K |
| #52 | 268.5K | 177,203 ch ≈ 63K (23%) | ≈29K (10%) | ≈175K (65%) | ≈179K |
| #53 (to 11:30) | 711.0K | 496,859 ch ≈ 177K (24%) | ≈91K (12%) | ≈442K (62%) | ≈432K |
| #54 (to 12:26) | 156.1K | 139,520 ch ≈ 49K (31%) | ≈16K (10%) | ≈89K (57%) | ≈99K |
| #47 | 317.8K | 256,646 ch ≈ 91K (28%) | ≈44K (13%) | ≈181K (57%) | ≈167K |
| #49 | 226.8K | 157,136 ch ≈ 56K (24%) | ≈31K (13%) | ≈138K (61%) | ≈145K |

In every session the residual matches, within ~5–10%, the output tokens the session was billed for but that don't appear as visible text. The transcripts show the thinking blocks as empty with a signature, so the most likely reading is that **the model's own thinking is kept in context and is ~57–65% of working-life growth (est.)**. Tool results are ~23–31%.

### 3c. Largest tool-result consumers during working life (chars)

| ARCH | notifications (`ReadNotifications`: GitHub check_suite / PR events, job & coordinator messages) | `p4 open` (job start text, ~7.5K each) | session listing (`list_sessions` ~31–33K each; `get_session` ~2.5K) | process texts re-read mid-life | shared state (waiting-work, brief, merge-queue) | other |
|---|---|---|---|---|---|---|
| #47 | 79,429 (16 calls) | 44,866 | 44,823 | 5,758 (06d) | 13,124 | archive_session 18,508 |
| #48 | 33,325 | — | — | 9,928 | 706 | `round-done` output 59,150 (one read) |
| #49 | 45,203 | — | 15,415 | 54,393 | 10,695 | |
| #50 | 76,068 (8 calls; max 34,285 in one) | 59,863 | 5,006 | 30,041 (build/01b) | 15,814 | |
| #51 | 82,855 (11) | 46,489 | 41,704 | 30,041 (build/01b) | 12,578 + 38,026 (state-file parts) | archive 12,850 |
| #52 | 69,493 (10) | 24,354 | 9,964 | 30,041 (build/01b) | 19,923 | |
| #53 | **262,230 (28 calls)** | 90,948 (12 opens) | 12,988 | 7,023 (starting_texts/job.md) | 40,034 | archive_session 53,620; create_session 13,364 |
| #54 | 31,835 | 22,596 | 8,617 (+32,960 at start) | 56,169 (02c, 02, 07) | 7,118 | |

Source: `full.py` categorisation of each transcript's tool results after the first act.

- Notifications are the largest single tool-result category in every long session. In #53 they were 262K chars (~94K tokens **(est.)**). Each wake costs ~3–6K chars plus a model turn, even when nothing needs doing: #53 10:41–11:24 went from 830K to 950K largely on "routine CI … nothing actionable" wakes.
- `notify` output was **not** a context consumer. #50 noted the output was 6.2 MB (04:33:12) and read only its tail (~300–800 chars). #51 read tails only.
- Re-reading process texts mid-life added 30K chars (build/01b) in #50, #51 and #52, and 56K in #54. That is reading moved from start to working life, not avoided.

## 4. The handover trigger: the context reading that sessions use is stale

Rule 9 hands over at 50%. The sessions take their fill from `get_session` (`context_usage.used_tokens`). The table compares that figure with the true size at the same moment.

| ARCH | when | get_session `used_tokens` | true ctx at that moment | equals the true ctx of |
|---|---|---|---|---|
| #50 | 03:59:54 | 243,432 | 331,139 | turn end 03:40:19 (the next turn ran 26 min) |
| #50 | 04:30:02 | 471,626 | 494,313 | turn end 04:24:36 |
| #51 | 05:49:43 | 310,900 | 474,329 | an earlier turn end |
| #51 | 06:41:12 | 535,176 | 558,155 | |
| #52 | 07:03:10 | **0** | 242,646 | — |
| #52 | 08:10:52 | 429,364 | 431,610 | turn end 08:08:09 |
| #53 | 08:30:58 | **0** | 257,817 | — |
| #53 | 09:36:50 | **328,905** | **572,039** | turn end 08:51:03, 45 min earlier, although turns had ended at 09:03, 09:14, 09:16, 09:23 and 09:26 |
| #54 | 12:25:46 | 293,998 | 329,249 | turn end 12:13:39 |

Sources: `get_session` tool results inside each transcript; usage sums; `result` events.

After its stale 33% reading, #53 did not call `get_session` again. It reported "~34%" at 09:49 (true 641,481), "~37%" at 10:28 (758,483), "~38%" at 10:38 (808,271), "~39%" at 10:41 (830,402) and "~41%" at 11:12 (941,729). Its true context passed 50% at about 09:23 (501,175 at the 09:23:49 turn end), and it never handed over by rule 9. Claude Code auto-compacted it at 11:34:22–11:35:55: pre 950,656 → post 18,830 tokens, 92.6 s; the threshold was 950,600 of an effective 980,000 window (`autocompact_state` event). Only after the compaction did it hand over (11:38–11:39), from a summary.

So one of the four context-ended generations (#53, 198 min) ran to 95% and was compacted. The other three handed over at 47–58% true fill.

## 5. Cost side-effect (est.)

Every request re-sends the start-reading block. Summed over each session's requests, the share of all context tokens processed was:

| ARCH | requests | baseline share | start-reading share | working-life share |
|---|---|---|---|---|
| #50 | 94 | 24% | 32% | 43% |
| #51 | 84 | 24% | 22% | 54% |
| #52 | 89 | 26% | 28% | 46% |
| #53 | 167 | 15% | 20% | 65% |
| #49 | 90 | 30% | 36% | 34% |

Source: usage sums per distinct assistant message id. Shares are **(est.)**, since cache-read pricing differs from fresh input. Session costs: #50 $27.11, #51 $28.25, #52 $24.28, #53 $77.08 (`result.modelUsage`).

## 6. Conclusions

1. **Reading at start is a large, fixed share of each generation's budget.** A full start read (19 process texts, product records, shared state) adds 100–145K tokens to an 86K baseline. ARCH starts work at 170–239K, so 34–48% of the 500K budget is gone before the first act. The process texts alone are ~57K tokens, identical in every session. The two biggest single reads are product/state: decisions-arch.md (57–62K chars, still growing) and the saved `p4 state read` output (57–62K chars read of a 114 KB file).
2. **Reading is not what makes starts slow in wall-clock.** The reading takes ~20–30 s of parallel Reads, and grounding is done 4–5 min after start; 1–2 min of that is container start plus the first model turn. The 16–37 min to the first job session and the 33–52 min to a full set of slots go to reconciling stale state, `next-job` runs of 3–5.5 min, auto-mode denials, fault reports and decision PRs.
3. **Working life, not start reading, is most of each generation's growth.** It runs at 2.9–4.8K tokens/min. Roughly 60% is the model's own retained thinking **(est.)**, ~25% tool results (GitHub/job notifications first, then `p4 open` job texts and session listings), ~10% its own messages. Removing the start reading would buy ~30–55% more time per generation **(est.)**. It would not by itself stop refreshes every 1–2 h.
4. **Refresh frequency on 3–4 Dec was half version moves.** Of the eight completed generations, four (#46–#49) ended because of a version move, and four (#50–#53) because of context. Mean lifetime was 92.6 min, ~15 generations/day **(est.)**. Handover-to-successor gaps were 1–2.5 min for context refreshes and 3–7 min for version-move refreshes.
5. **The context gauge that rule 9 relies on is stale.** It lags by one or more turns and sometimes reports 0. In #53 it was 243K tokens / 45 min behind, and the session ran to auto-compaction at 95% instead of handing over at 50%. Any change to the reading load should be paired with a reliable fill reading (for example the usage sum), or the 50% rule will keep misfiring.
6. **Compliance with the required reading is uneven.** #49–#53 did the full list. #47 did it only after the owner's stop was lifted. #48 read part of it. #51 skipped decisions-arch.md. #46 and #54 did none at start, and #54 read 02c, 02 and 07 later on demand.
