# Process4: the design

Length: 60 lines. Last section: "5. The build texts".

**Status: proposed. Nothing here is in force and nothing here has run.**

## 1. What this is

- This is the design of Process4, in eleven parts, some of them kept in more than one file (section 4). It is "the process4 requirements" and is what sessions follow.
- It states the design as it now stands. It carries no history: only what a session needs to act on. Where a figure or a quotation comes from is kept in the record of the owner's decisions and in the research, not here.
- It names no product. A product's own facts and the steps to bring it under Process4 belong to that product's conversion plan, which the product's onboarding lane writes (part 6, section 8).
- Parts 1 to 6 name no hosting provider and use harness-neutral terms. A harness is named there only in part 5, where a figure comes from one. Part 7 says what carries each term on Claude Code, part 8 on Codex, part 9 on Cloudflare.

## 2. Status

Process4 is **proposed** now. It is **on trial** from the owner's acceptance: used for the trial repository and the first real tranche. It is **in force** after the first real tranche ends, on the owner's word.

## 3. Marks used in every part

- Words in quotation marks are the owner's, exactly as typed, unless the marks only name a term, a mark or an option.
- **Open:** not settled. The line says who settles it.
- **Unproven:** the rule depends on something never shown to work. Part 10 gathers these.

A rule with no mark is the owner's ruling, or follows from one directly.

## 4. The parts

A part split across files keeps its section numbers. Each file's top names its other sections.

| Part | File | Sections | Subject |
|---|---|---|---|
| 0 | `00-index.md` | 1-5 | This page |
| 0 | `00b-words-used.md` | 6 | Words used |
| 1 | `01-purpose-owner-and-decisions.md` | 6, 7 | Working principles; known weaknesses of AI sessions |
| 1 | `01b-purpose-and-the-owner.md` | 1-5 | Purpose; where the process stops; the owner's acts; his decisions; putting things to him |
| 2 | `02-modules-jobs-tests-and-the-notice.md` | 1-4, 6-8 | Modules, requirements, jobs, module tests, the notice, interfaces |
| 2 | `02b-slots-and-other-changes.md` | 5, 9 | Slots; changes that are not a job's |
| 2 | `02e-notice-internals.md` | 10 | How the tool finds the notice |
| 3 | `03-tranche-rounds-walks-and-release.md` | 2, 3 | A round; the two walks |
| 3 | `03b-the-tranche-and-release.md` | 1, 4-8 | Opening and ending a tranche; after each round; release; urgent fix; support |
| 4 | `04-roles-and-sessions.md` | 4, 8, 10, 11 | The shared state; messages; when something goes wrong; smaller rules |
| 4 | `04b-roles-and-refresh.md` | 1-3, 5, 7, 9 | The roles; who starts whom; lanes; refresh; the one way back; what the owner sees |
| 4 | `04c-root-and-the-watcher.md` | 6 | ROOT and the watcher |
| 5 | `05-reading-and-documents.md` | 1, 2, 6 | Reading in full; the four values; each product's ranking page |
| 5 | `05b-records-of-decisions.md` | 5 | The records of decisions |
| 5 | `05c-short-texts-two-documents.md` | 3, 4 | Keeping texts under the maximums; the two documents |
| 6 | `06-rules-permissions-and-changing-the-process.md` | 1, 3, 4, 6 | What holds a rule; forbidden commands; working rules; a process fault |
| 6 | `06b-the-approvals.md` | 2 | The owner's standing approvals |
| 6 | `06c-the-tool.md` | 5, 9, 10 | The tool; a process change's sequence and rules |
| 6 | `06d-changing-the-process.md` | 7 | How the process is changed |
| 6 | `06e-process4-develops-itself.md` | 8 | Process4 develops itself; the onboarding lane |
| 7 | `07-harness-claude-code.md` | 1, 2 | What carries each term on Claude Code; reading, as measured |
| 7 | `07b-unproven-acts-settings.md` | 3-5 | Not proven there; the owner's acts to start a product; the permissions-management settings |
| 8 | `08-harness-codex.md` | 1-3 | What carries each term on Codex, and what is not known |
| 9 | `09-hosting-cloudflare.md` | 1-3 | What carries each hosting term on Cloudflare |
| 10 | `10-open-and-unproven.md` | 1-6 | What is open, with whom; what is unproven; the trial |

## 5. The build texts

How the tool, the forms, the walks and each role's starting text are made is written in the build texts, in `build/`. They are kept with this design in the process's repository, and a session reads those its starting text names. They stand beside this design and change no rule of it. Where a build text and this design differ, this design rules.
