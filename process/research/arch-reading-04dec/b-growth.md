# ARCH's reading set: the dynamics that make it grow (4 Dec 2026, research worker B for PROCESS)

Question: why ARCH's always-read process texts keep growing, measured from git history. Every figure below comes from `main`
in this repository (`git rev-list`, `git show <sha>:<path>`, `git diff`), measured on 4 Dec 2026 at `ce6576b` (PR #619,
12:20Z). Today's figure matches `p4 --as process sizes`: **ARCH 165,488 bytes, 20 files, 95% of the 175,000-byte max.**

## 0. Method, and what the numbers do and do not mean

- **History.** The clone was shallow (3 days). It was deepened with `git fetch --unshallow` (no branch, commit or push
  changed). `main` now runs from `9dbb2be` (18 Nov 2026, "Initial commit") to `ce6576b`: 1,569 commits, 149 first-parent
  merges that touch `design/`, `build/`, `starting_texts/` or `process/reading-sets.json`. The texts came into this
  repository on 18 Nov (PR #1, imported from process3), so the series starts there with ARCH's set already at 127,721 bytes.
- **The set at each date** is resolved the way `tool/lib/sizes.mjs` resolves it: from `process/reading-sets.json` where it
  exists (from `e7c811c`, 1 Dec 04:56Z), and before that from the "Read in full" paragraph of `starting_texts/arch.md` as it
  stood then. Two forms of that paragraph existed. Until 26 Nov it read "`design/` parts 00 to 06, your harness's part (07)
  and 09; then `build/…`", so every `design/0[0-6]*` file, plus 07 and 09, plus the named build files. From 27 Nov it lists
  stems. The harness part is taken as Claude Code (07). The starting text itself is counted, as the tool counts it.
- **Day boundaries** are the end of each UTC day (`git rev-list -1 --before="<next day> 00:00:00 +0000" main`). 4 Dec is a
  partial day, to 12:20Z.
- **Bytes per change** are measured per first-parent merge (one PR). The net is the change in file size. "Added" and
  "removed" come from `git diff --word-diff=porcelain` against the first parent, counting bytes of whole words. Their
  difference is within 0.3% of the net (85,376 − 29,142 = 56,234, against a net of 56,395).
- **Membership events** are kept apart from content growth. These are merges that add a file to ARCH's set or take one out.
  There were five: #1, #347, #403 (the C&D split), #499 and #534.
- **Classification** (section 2) is my judgment, one primary category per PR. I read the PR title and body and the words
  it added (per-file excerpts in my working notes). It is reproducible from the table in section 2.4, but another reader
  could move borderline PRs. Most process changes carry an owner decision, so "owner decision" here means one that
  *refines an existing rule* without adding a new mechanism.

## 1. Size of ARCH's process reading set over time

### 1.1 Daily series (end of UTC day)

| Day (end) | main | Set from | Files | ARCH set (bytes) | % of 175,000 | Δ day | PRs touching set | all `design/` | all `build/` |
|---|---|---|---|---|---|---|---|---|---|
| 19 Nov | 8e02242 | arch.md text | 12 | 137,653 | 79% | — | 10 | 113,295 | 112,545 |
| 20 Nov | b79ffe6 | arch.md text | 12 | 144,562 | 83% | +6,909 | 31 | 114,585 | 117,703 |
| 21 Nov | 792b6df | arch.md text | 12 | 144,562 | 83% | 0 | 0 | 114,585 | 117,703 |
| 22 Nov | aaa7664 | arch.md text | 12 | 150,978 | 86% | +6,416 | 9 | 120,776 | 119,606 |
| 23 Nov | 3b80c61 | arch.md text | 12 | 151,301 | 86% | +323 | 3 | 120,924 | 121,572 |
| 24 Nov | 231cc45 | arch.md text | 12 | 158,769 | 91% | +7,468 | 4 | 125,772 | 131,548 |
| 25 Nov | 398c1ce | arch.md text | 13 | **180,195** | **103%** | +21,426 | 12 | 136,309 | 149,744 |
| 26 Nov | 5ebeffa | arch.md text | 13 | **182,299** | **104%** | +2,104 | 9 | 137,063 | 151,210 |
| 27 Nov | 78b7600 | arch.md stems | 23 | 173,116 | 99% | −9,183 (split) | 4 | 141,126 | 153,107 |
| 28 Nov | 78b7600 | arch.md stems | 23 | 173,116 | 99% | 0 | 0 | 141,126 | 153,107 |
| 29 Nov | edadeb0 | arch.md stems | 23 | 174,992 | 100% | +1,876 | 8 | 141,962 | 154,807 |
| 30 Nov | d22250a | arch.md stems | 23 | **176,869** | **101%** | +1,877 | 6 | 143,839 | 163,149 |
| 1 Dec | ff1d6ca | reading-sets.json | 20 | 156,324 | 89% | −20,545 (two cuts) | 5 | 150,341 | 167,217 |
| 2 Dec | 82fdeb4 | reading-sets.json | 20 | 160,968 | 92% | +4,644 | 3 | 154,336 | 171,520 |
| 3 Dec | 6212559 | reading-sets.json | 20 | 164,785 | 94% | +3,817 | 10 | 159,407 | 174,398 |
| 4 Dec (12:20Z) | ce6576b | reading-sets.json | 20 | 165,488 | 95% | +703 | 4 | 161,255 | 178,530 |

The set was **over the 175,000 maximum from 25 Nov to 1 Dec**. It peaked at 182,639 just before the C&D split on 27 Nov
01:38Z. That is six days over, and no one noticed until the `p4 sizes` report was built (`e7c811c`, 1 Dec). The maximum
has stood in design part 5 §2 since the texts were imported (18 Nov, re-measured 20 Nov in #63).

### 1.2 Membership events and the content growth between them

The set's total moves for two reasons: content grows inside its files, and files join or leave it. Taken apart:

| Event (merge, time) | What changed in membership | Total before → after | Content growth in the segment that follows |
|---|---|---|---|
| #1 `1e938be`, 18 Nov 17:06 PST | 12 files imported | 0 → 127,721 | **+33,965** over 7.0 days (4,850 B/day) |
| #347 `29c05fe`, 25 Nov 17:14 PST | build/02c joins (15,039) | 161,686 → 176,510 | **+6,129** over 1.0 day |
| #403 `ab72c8a`, 26 Nov 17:38 PST | C&D split: design 01b, 02b, 03b, 04b, 05b, 06d and build 02, 02d, 03b, 05b join (61,762 B, mostly text split out of files ARCH already read); the text that became 04c, 05c, 06b, 06c, 06e, 07b and build 03c, 05c (27,051 B at the split) leaves the set | 182,639 → 172,783 (−9,856) | **+5,658** over 4.5 days (1,257 B/day; 28 Nov had no commits) |
| #499 `e05a6f2`, 1 Dec 05:35 PST | build/02c to reference (−17,148) | 178,441 → 161,055 | **+1,263** over 0.4 day |
| #534 `53e1442`, 1 Dec 15:42 PST | design/06d and 09 to reference (−6,347) | 162,318 → 156,108 | **+9,380** over 2.53 days (**3,713 B/day**) to now |

- **Content growth in total, outside membership events:** +56,395 bytes over 15.47 days, **3,646 bytes/day**. Over the
  same days `design/` as a whole grew 113,295 → 161,255 (+47,960; ~3,100 B/day). It never shrank from one day's end to
  the next.
- **Membership cuts bought 33,351 bytes** (#403 net −9,856, #499 −17,148, #534 −6,347). One membership addition cost
  15,039 (#347). The headroom from the two 1 Dec cuts was 22,333 bytes (178,441 → 156,108). Content growth has used
  **9,380 of it (42%) in 2.5 days**.

### 1.3 Per file: today's 20 files (constant membership, from the split on)

| File | 27 Nov | 1 Dec | 4 Dec | Δ since split | B/day (7 d) | Δ since last cut |
|---|---|---|---|---|---|---|
| design/04-roles-and-sessions | 10,847 | 11,144 | 13,305 | **+2,458** | 351 | +2,161 |
| build/05-the-records-and-following | 10,847 | 10,847 | 13,154 | **+2,307** | 330 | +2,307 |
| design/02-modules-jobs-tests-and-the-notice | 30,109 | 31,397 | 32,163 | **+2,054** | 293 | +766 |
| starting_texts/arch.md | 5,357 | 5,738 | 7,263 | **+1,906** | 272 | +1,525 |
| design/05-reading-and-documents | 1,935 | 3,198 | 3,198 | +1,263 | 180 | 0 |
| design/01-purpose-owner-and-decisions | 4,267 | 5,416 | 5,416 | +1,149 | 164 | 0 |
| build/05b-pull-request-comments | 9,351 | 9,282 | 10,381 | +1,030 | 147 | +1,099 |
| design/06-rules-permissions-… | 3,381 | 4,054 | 4,054 | +673 | 96 | 0 |
| design/07-harness-claude-code | 5,148 | 5,148 | 5,688 | +540 | 77 | +540 |
| design/04b-roles-and-refresh | 9,993 | 10,215 | 10,500 | +507 | 72 | +285 |
| design/03b-the-tranche-and-release | 6,780 | 6,969 | 7,226 | +446 | 64 | +257 |
| design/03-tranche-rounds-… | 3,893 | 4,022 | 4,246 | +353 | 50 | +224 |
| design/00-index | 12,248 | 12,374 | 12,374 | +126 | 18 | 0 |
| design/01b, 02b, 05b; build/02, 02d, 03, 03b | — | — | unchanged | 0 | 0 | 0 |
| **Total (20 files)** | **150,676** | **156,324** | **165,488** | **+14,812** | **~2,100–2,300** | **+9,164** |

Seven of the 20 files have not changed since the split, among them every build text ARCH reads except 05 and 05b. Four
files carry 59% of the growth since the split: design/04, build/05, design/02 and arch.md.

### 1.4 Per part (all lettered companions together, membership-independent), 19 Nov → 4 Dec

| Part | 19 Nov | 26 Nov | 4 Dec | Δ | ARCH reads now |
|---|---|---|---|---|---|
| design/02 (02, 02b) | 16,084 | 32,536 | 34,779 | **+18,695** | both |
| build/02 (02, 02b, 02c, 02d) | 24,994 | 39,924 | 40,424 | +15,430 | 02, 02d |
| build/05 (05, 05b, 05c) | 17,002 | 25,105 | 29,584 | **+12,582** | 05, 05b |
| design/06 (06, 06b–e) | 10,827 | 14,818 | 23,471 | +12,644 | 06 only |
| design/07 (07, 07b) | 9,586 | 13,053 | 16,397 | +6,811 | 07 only |
| design/04 (04, 04b, 04c) | 22,138 | 22,203 | 25,811 | +3,673 | 04, 04b |
| starting_texts/arch.md | 3,823 | 5,316 | 7,263 | +3,440 (+90%) | yes |
| design/01 (01, 01b) | 10,263 | 11,598 | 12,960 | +2,697 | both |
| design/03 (03, 03b) | 9,190 | 10,477 | 11,472 | +2,282 | both |
| design/00 | 10,680 | 10,975 | 12,374 | +1,694 | yes |
| design/05 (05, 05b, 05c) | 5,647 | 4,341 | 6,281 | +634 | 05, 05b |
| build/03 (03, 03b, 03c) | 20,073 | 13,736 | 14,518 | −5,555 (text moved to 02c in #347) | 03, 03b |

design part 2 doubled in one week. One PR did most of it: #347 ("Who is told of a change… decision C", 25 Nov) took
design/02 from 19,564 to 30,957 bytes (+11,393). Its §7, "The notice to user modules", is now 18,358 bytes, the largest
single section in ARCH's set.

## 2. What drove the growth

### 2.1 Bytes by category (112 PRs that changed ARCH-set content outside membership events)

| Category (primary) | PRs | Bytes added | Bytes removed | Net |
|---|---|---|---|---|
| New mechanism (a new record, command, gate, switch, control, lane, naming scheme, plan) | 20 | 25,801 | 2,178 | **+23,721** |
| Owner decision folded in, refining an existing rule | 53 | 26,325 | 6,657 | **+19,742** |
| Fault fix's rule | 15 | 15,092 | 1,714 | **+13,416** |
| Harness-specific detail (Claude Code behaviour) | 6 | 4,987 | 398 | +4,604 |
| Measured/Unproven note | 2 | 3,060 | 956 | +2,111 |
| Rationale / working principle | 3 | 1,923 | 64 | +1,863 |
| Cleanup, consistency, history removal | 13 | 8,188 | 17,175 | **−9,062** |
| **All** | **112** | **85,376** | **29,142** | **+56,395** |

Add #347, a membership event that is also a new mechanism: the notice machinery moved text into the new build/02c and
put 02c into ARCH's list, a net +14,824 to the set. With it, **new mechanisms account for ~38,500 bytes**, the largest
driver. Mechanisms, owner refinements and fault fixes together are 79% of all bytes added (86% of positive net growth).

**Since the last cut (1 Dec 15:42 PST → now, 18 PRs, +9,380):** new mechanism 10 PRs **+6,480 (69%)**, fault fix 2 PRs
+1,256, harness detail 2 PRs +941, owner refinement 4 PRs +703. The mechanisms were the round-stop switch (#574), the
records-check gate record (#577), stop at end of purpose (#593), the state-service commands in arch.md (#569), the
control-panel PRs (#586, #589, #590, #591, #592), and the admin-tool fold (#535). The two fault fixes were the
stopped-state invariant (#562) and the charter exception (#603).

### 2.2 The notes, the history and the harness detail are small (text-marker check)

Each sentence of the current 20 files was tested against three marker patterns: Unproven/Measured/Open; dated
attribution or history ("3 December", "the owner's decision", "Decision:", "Claude decided", "option B"); and harness
terms (Claude Code, claude.ai, Auto mode, permission checker, Codex, session-tool names).

| Marker | Bytes in today's set | Share | Share of all text ever added |
|---|---|---|---|
| Unproven / Measured / Open | 3,194 | 2.0% | 2.7% |
| Dated attribution / history | 2,215 | 1.4% | 10.1% (8,619) |
| Harness-specific | 2,215 | 1.4% | 4.8% |

History *was* a large share of what was added. Most of it was taken out again: #69 (20 Nov, "Clean history out of the
design", −8,447) and the C&D split (#403, which moved 07b and 10's Unproven material out of the set). **What remains and
grows is operative rule text**, about 95% of the set. History still leaks back. Six dated attributions were added to
ARCH's texts on 2–4 Dec, after the 26 Nov "no history in the governing texts" decision: design/02 twice ("the owner's
decision of 3/4 December 2026"), design/04 three times ("his Decision: B / yes / add stop-at-end-of-purpose, 3 December"),
and build/05b ("Decision: the Comment-based approach" and "Decision: A", 2 December 2026).

### 2.3 Top 15 additions to ARCH's set

| # | Merge | Date | Net to set | Category | What it added |
|---|---|---|---|---|---|
| 1 | #347 `29c05fe` | 25 Nov | **+14,824** | New mechanism (+ membership) | Who is told of a change: the notice design (design/02 +11,393), the coding standard split out as build/02c and added to ARCH's list |
| 2 | #233 `16914c5` | 24 Nov | +4,638 | New mechanism | Tests run once in the job by the tool, with a test record; notices to running jobs; merge waits for the modules a job uses (02, 04, 06, 07, build/05, arch.md) |
| 3 | #24 `5f50579` | 19 Nov | +3,776 | Fault fix | PROCESS refresh fault: re-attempt of non-substantive refusals, role addressing, successor registration (01, 04, 06, 07) |
| 4 | #124 `32beab6` | 21 Nov | +2,903 | New mechanism | The onboarding lane; tokens made once |
| 5 | #18 `4accedc` | 19 Nov | +2,834 | Harness detail | The permissions-management settings check (design/07 §5, `autoMode`), +2,450 in 07 |
| 6 | #77 `9f5a9f7` | 20 Nov | +2,739 | Fault fix | The coordinator finds the live PROCESS via the roles record's `process` field (a cross-repo read was refused) |
| 7 | #74 `82853d4` | 20 Nov | +2,344 | New mechanism | The standard session-naming scheme |
| 8 | #574 `c2882df` | 2 Dec | +2,241 | New mechanism | The round boundary stamped by `round open`; the scheduled round-stop switch (03 §2, 04 §10, build/05) |
| 9 | #85 `05019b1` | 20 Nov | +2,137 | Owner decision | The owner never edits a file or types a command |
| 10 | #63 `e7d8f43` | 20 Nov | +1,809 | Measured note | The four reading values as measured 20 Nov (design/05, 07) |
| 11 | #19 `916e49f` | 19 Nov | +1,625 | New mechanism | A one-instruction move to the latest Process4 version |
| 12 | #477 `9f90921` | 30 Nov | +1,572 | New mechanism | The build plan of purposes (glossary 00 +496, 02 +730, 03, 03b, 04) |
| 13 | #246 `b541972` | 24 Nov | +1,398 | New mechanism | A tranche's scope recorded by ARCH (`scope` in the round record) |
| 14 | #360 `26fbf9e` | 25 Nov | +1,377 | Owner decision | Three choices before civicsmith moves (conversion merges; a record spread over comments) |
| 15 | #533 `8b82c0c` | 1 Dec | +1,263 | Owner decision | The reading model: bounded core plus on-demand reading (design/05 §1) |

Next in size: #32 owner starts PROCESS (fault, +1,203); #283 decision 3B (+1,195); #382 uses file not rewritten for a
version (+1,147); #379 only stated types or bounds tell (+1,144); #577 records-check gate (mechanism, +1,099).

### 2.4 By file, for the files that grew most (net bytes by category, non-membership PRs)

| Part | Net | Main drivers |
|---|---|---|
| build/05 | +10,644 | mechanism 6,387; owner decision 2,670; fault 1,678 |
| design/07 | +7,997 | harness 3,819; mechanism 2,071; fault 1,849; measured 770 |
| design/02 | +7,496 (+11,393 more in #347) | owner decision 4,118; mechanism 2,975; fault 1,407; cleanup −1,004 |
| design/06 | +7,415 | owner decision 3,275; mechanism 2,836; fault 1,468 |
| design/04 | +7,100 | fault 3,829; mechanism 3,566; owner decision 780; cleanup −1,384 |
| design/01 | +5,562 | rationale 1,863; fault 1,811; owner decision 1,035; mechanism 923 |
| arch.md | +2,558 | mechanism 1,746; owner decision 627; fault 531; cleanup −614 |

(Per-PR category key: Appendix A.)

## 3. Does "fold, don't append" hold?

The rule: build text 7 §1 and §5 and PROCESS's rule 7 say to fold each change at its one home through `p4 doc home` /
`p4 doc update` and never to append. Its gate went in as stage C, `6336c35`, 1 Dec 01:33Z.

### 3.1 Rewrite versus add, per PR (bytes removed as a share of bytes added)

| Period | PRs | Added | Removed | Removed/added | Append-only PRs (<5% removed) | Rewrite-dominant PRs (≥50%) |
|---|---|---|---|---|---|---|
| All history | 112 | 85,376 | 29,142 | 34% | 37 | 24 |
| Before the fold gate | 93 | 73,722 | 28,093 | 38% | 28 | 22 |
| Split → fold gate (27 Nov–1 Dec) | 16 | 7,251 | 1,595 | 22% | 6 | 3 |
| **After the fold gate** | **19** | **11,654** | **1,049** | **9%** | **9** | **2** |

Before the gate, the removals came almost entirely from dedicated cleanups (#69, #300, #303, #304: 17,175 bytes removed
in the 13 cleanup PRs). Ordinary changes removed little whatever the period: fault fixes 11%, mechanisms 8%.

**Where the added text goes after the gate:** 64% of the growth (6,853 B) lengthens existing lines, which here are whole
bullets or paragraphs. 36% (3,790 B) is new lines, and 3,165 of those bytes sit mid-section, not at a section's end. So the
discipline holds **as placement**: changes land at their home, inside the relevant bullet. It does **not hold as
integration**: almost nothing is rewritten shorter, and existing bullets grow longer. Since the gate, 11.7 KB has been
added and 1.0 KB removed.

### 3.2 Sections grow monotonically

Every `## ` section of today's 20 files was tracked across the 36 merges since the split (`ab72c8a` → `ce6576b`):

- 97 sections. **24 grew, 1 shrank** (design/04b §3 Lanes, −138), 72 unchanged.
- Of the 25 that changed, **17 only ever grew**. Over all sections there were 50 growth steps and 12 shrink steps.
- The growth is concentrated. Three sections took 5,620 bytes, 38% of all growth since the split:
  - design/04 §10 "When something goes wrong": 2,151 → 4,365, doubled (stop, round-stop, stop-after-purpose,
    control-panel controls, configure-half).
  - build/05 §3 "What ends each kind of standing note": 906 → 2,816, tripled, with 5 growth steps and 0 shrink steps.
  - design/02 §3 "The life of one module's job": 3,002 → 4,498.
  - Next: arch.md Rules 3,181 → 4,387 (5 up, 1 down); build/05b §5 +1,030; design/06 §3 979 → 1,925 (doubled); design/01
    §6 "Working principles" +727.
- (Caveat: a renamed heading counts as a new section. design/05 §1, renamed for the reading model, is not in these counts.)

### 3.3 Rules restated in more than one section

A search for 8-word runs shared between sections of the current set found 58 section pairs sharing 262 runs. Most are
file-header boilerplate ("Marks: Decided here…", "Status: proposed"). The genuine restatements of a rule:

- **An update never changes the running/stopped state.** Its home is design/06d (§ "An update does not change the
  development running state"). #562 (2 Dec, a fault fix "fix both variants", after the fold gate) also wrote it into
  **design/03b §1, design/04b §7 and arch.md rule 6**. That is four statements, three of them in ARCH's always-read set,
  while the home itself (06d) is one of ARCH's reference texts.
- **The ranking page rule**, word for word in design/05 §6 and build/02 §8: "A lower one never overrides a higher one. A
  session that finds two in conflict follows the higher and tells ARCH."
- **The build plan of purposes**, defined in the glossary (design/00 §6, +496 B) and again in design/02 §3 (+730 B) by the
  same PR (#477). Also named in 03b, 04 and arch.md.
- **The glossary's domain / range / means**: design/00 §6 restates design/02 §7 (18 shared runs). The fold experiment
  (`fold-experiment-30nov/experiment-conclusion-30nov.md` §2) found the same thing: 9 glossary entries restate operative
  rules.
- **The shared state's carrier** (one issue, a comment per record "or more where it outgrows one"): design/04 §4 and
  build/05 §1.
- **One judged act per command**: design/06 §4 and arch.md rule 8. The starting text is a summary by design.
- Smaller: the owner's acts as "clicks on pages named by their full address" (01b §3 and 03b §8); areas and the internal
  walk (build/03b §2 and design/03 §3); "goes to ARCH as a design question" (01 §7 and 04 §10).

Verbatim duplication is small, a few kilobytes at most. That agrees with the fold experiment's measure of <1.5%
redundancy. The restatement that matters is structural: one new rule is written into several role-facing places (home,
neighbour part, starting text), and ARCH reads all of them.

## 4. Structural causes (each with evidence)

1. **ARCH reads most of the design, so almost every process change lands in its always-read texts.** ARCH reads 13 of 22
   design files: 109,354 of 161,255 bytes (**68%**), and 89% before the split. Since the split, **31 of the 37 PRs that
   changed `design/` touched ARCH's set**, and 36 of 52 governing-text PRs did. ARCH's set took 48% of the design's net
   growth (+9,569 of +20,129) and 29% of all governing growth (+15,867 of +54,439). The rest went chiefly to tool
   texts ARCH doesn't read: build/01 (26,594 → 54,415 since 19 Nov), build/01b, the new build/07 (8,133), design/06c and
   06e.
2. **New mechanisms are written into texts ARCH reads, not into reference texts.** Since the split, new-mechanism PRs
   added 14,864 governing bytes, **54% of them (8,052) in ARCH's set**. Since the last cut they are 69% of ARCH's growth.
   The pattern is that the *mechanism's spec* goes to tool texts, but its *operating rule* goes to design/04 §10, build/05
   §2–3, build/05b and arch.md. The round-stop switch, stop-after-purpose, control-panel tiles and configure-half
   authentication went to design/04 §10 and build/05 §3. The records-check gate's record went to build/05b. The state
   service's commands went into arch.md rule 5 (+606 B, #569), though "state service" appears nowhere else in ARCH's set.
   Counter-evidence, so the claim holds only in part: the state service, the governing-document writer and the pacer (not
   yet on main) have their homes in build/01, 01b, 06c, 06e and 07, which ARCH does not read.
3. **Faults are fixed by adding rule text.** There were 15 fault-fix PRs, net +13,416. They removed only **11%** of what
   they added. #562 shows the pattern: one fault, one rule, written into four places (§3.3). Fault fixes are the largest
   driver of design/04 (+3,829).
4. **Owner decisions accrete as exceptions and clarifications.** There were 53 refining PRs, net +19,742, removing 25% of
   what they added. Recent examples: #619 lets a conversion correct its own module's failing test (+579, "Two exceptions
   keep … completable"); #603 adds "The one exception: a purpose that hands out only conversions…" (+416). A refinement
   usually adds a clause and seldom replaces one.
5. **The 175,000 maximum is a ceiling, not a budget, and no tool measured it until 1 Dec.** The figure has been in design
   part 5 §2 since 18 Nov. The set was first measured by tool on 1 Dec (`e7c811c`), after six days over (25 Nov–1 Dec,
   peak 182,639); the hand-kept figure in starting_texts/00-index §2 (167,439) was stale. The gate came in at 1 Dec 14:34Z
   (`13470f8`, `p4 sizes --strict` in `tool-tests`) and refuses only past 175,000. The "near" mark at ≥90% does nothing.
   There is no per-file or per-change byte allowance for the set, and no rule that a change pay for its bytes. The only
   remedy used so far is **moving whole files to reference reading**. Trimming was tried and found ~174 bytes
   (`reading-set-arch-over-01dec.md`), and raising the maximum is ruled out (build/07 §4: "held or shrunk by the writer,
   never raised"). Two moves bought 22,333 bytes on 1 Dec, and 42% of that went in 2.5 days.
6. **The fold gate checks structure, not size.** `doc check --strict` refuses a stale map, a two-home subject, an over-size
   *single* text or a header drift. Nothing in it asks a change to net out. After it went in, removed/added *fell* from
   38% to 9% (§3.1).
7. **The starting text is capped, so growth spills into longer rules.** arch.md is 7,263 / 8,192 bytes (89%) with
   10 / 10 rules. Its Rules section grew 3,181 → 4,387 since the split, by lengthening existing rules (rule 5 now names
   eight state-service commands; rule 6 carries the stopped-state invariant). The cap stops new rules but not longer ones.
8. **The unit ARCH reads is a whole file, and the biggest file holds the busiest subject.** design/02 is 32,163 bytes, of
   which §7 "The notice to user modules" is 18,358. ARCH reads it whole even when it only needs §3. Moving a file to
   reference is all or nothing (02c 17,148; 06d + 09 6,347). The section-level "partial" reading of design/05 §1 (#533)
   is not used in ARCH's set definition.

## 5. Projection: when the set would cross 175,000 again

Headroom today: 175,000 − 165,488 = **9,512 bytes**. Since 1 Dec 14:34Z the C3 gate refuses the PR that would cross. So
"crossing" means the first refused PR, or a membership change made before it.

| Rate basis | Rate | Days to cross | Date |
|---|---|---|---|
| Since the last cut (1 Dec 23:42Z → now; 18 PRs, ~7/day, ~520 B each) | 3,713 B/day | 2.6 | **~7 Dec 2026, ~02:00Z** (evening of 6 Dec PST) |
| Whole-history content growth, membership excluded (15.5 days) | 3,646 B/day | 2.6 | ~7 Dec, ~03:00Z |
| Today's 20 files held constant, end of 30 Nov → now | 3,447 B/day | 2.8 | ~7 Dec, ~06:00Z |
| Today's 20 files held constant, end of 27 Nov → now (includes the commit-free 28 Nov) | 2,275 B/day | 4.2 | ~8 Dec, ~17:00Z |

**Central estimate: 7 Dec 2026, range 6–8 Dec.** That is about 18 more ARCH-touching PRs at the recent size and pace.
A pause in process changes (as on 28 Nov) delays it day for day. The growth comes from merges, not the calendar.

## 6. Summary of evidence for PROCESS

- Growth is steady and it is rule text: +3,650 B/day of content over 15 days, never a shrinking day, ~95% operative rules.
  Notes, history and harness detail are under 5% of the set.
- Its drivers: new mechanisms (~38.5 KB incl. #347), owner refinements (+19.7 KB), fault fixes (+13.4 KB). Cleanups
  removed 9 KB in all, most of it before 26 Nov.
- Fold-in-place holds for placement but not for subtraction: removed/added 9% since the fold gate, 17 of 25 changed
  sections only grow, and the same rule appears in up to four places.
- The only brake is the refusal at 175,000. Each time it is hit, whole files move to reference. The last move bought 22 KB,
  and 42% of it went in 2.5 days. At the current rate the next refusal falls around 7 Dec.

## Appendix A. Category key: each PR's primary category and net bytes to ARCH's set (non-membership PRs)

- **New mechanism** (20): #19 (+1625), #74 (+2344), #104 (+509), #124 (+2903), #133 (+874), #204 (+346), #225 (+1032), #233 (+4638), #246 (+1398), #477 (+1572), #535 (+216), #569 (+606), #574 (+2241), #577 (+1099), #586 (+504), #589 (+65), #590 (+700), #591 (+188), #592 (-2), #593 (+863)
- **Owner decision** (53): #35 (+467), #36 (+67), #37 (+151), #38 (+873), #39 (+30), #40 (-21), #41 (-13), #42 (+360), #43 (+345), #44 (+540), #45 (+62), #46 (+185), #47 (+39), #51 (+306), #55 (+278), #85 (+2137), #86 (+300), #89 (+73), #127 (+203), #128 (+201), #144 (+412), #176 (+147), #195 (-23), #242 (+400), #256 (+65), #264 (+991), #271 (+342), #283 (+1195), #298 (+334), #360 (+1377), #374 (-159), #379 (+1144), #382 (+1147), #383 (+374), #397 (+263), #400 (+77), #406 (+333), #437 (+229), #438 (+574), #439 (+294), #440 (+587), #441 (+250), #444 (+118), #445 (-354), #446 (+178), #448 (-88), #449 (+360), #451 (+626), #533 (+1263), #606 (-59), #610 (+78), #612 (+105), #619 (+579)
- **Fault fix** (15): #13 (+402), #16 (+311), #24 (+3776), #32 (+1203), #53 (+545), #70 (+275), #77 (+2739), #172 (+225), #174 (+463), #185 (+988), #255 (+237), #275 (+214), #353 (+782), #562 (+840), #603 (+416)
- **Harness detail** (6): #18 (+2834), #80 (+592), #107 (-141), #350 (+378), #594 (+673), #597 (+268)
- **Measured/Unproven note** (2): #63 (+1809), #65 (+302)
- **Rationale** (3): #381 (+746), #447 (+360), #468 (+757)
- **Cleanup** (13): #3 (-13), #27 (-240), #34 (+34), #49 (+94), #50 (+114), #69 (-8447), #73 (-5), #300 (+52), #302 (-34), #303 (-388), #304 (-263), #305 (+172), #466 (-138)

Membership events, outside this key: #1 (import), #347 (+14,824 incl. build/02c joining; counted as a new mechanism in
§2.1), #403 (C&D split, −9,856), #499 (02c to reference, −17,148 + content −238), #534 (06d and 09 to reference,
−6,347 + content +137).
