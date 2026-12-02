# PROCESS's folder

This folder belongs to PROCESS: the session that changes Process4, and the only
place it is changed (design part 6). PROCESS keeps its folder here in the
process's own repository and records its research here before it proposes a
change (design part 6, section 7).

## What is kept here

- `design-decisions.md`, `design-decisions-2.md` and `design-decisions-3.md` — the record of the owner's
  decisions about the Process4 design, one entry per subject, in three files; all are read. PROCESS is its only writer (design part 5, section 5). See the first file
  for how it is ordered and the rule that the owner's exact dated words are kept
  and never edited.
- `decisions-index.md` — one line for each subject of the record, with the file that holds it. PROCESS reads this index in
  full and opens an entry when a question touches it.
- `handover.md` — an interim handover for the next PROCESS session. It is a
  bridge used only while nothing is in force and the tool is still being first
  built. Once the shared-state issue exists, the handover lives there, in the
  `handover-process` record (design part 4, section 4; build text 5, section 4),
  and this file is retired.
- `research/` — PROCESS's working notes and research. PROCESS records its
  research here before it proposes a change, so the grounds of every proposal
  can be read (design part 6, section 7; rule 3 of PROCESS's starting text).
- `requirements-register.md` — the requirements register (the owner's "Decision: enact
  option B", 2 December 2026): per area, what Process4 must guarantee, with each
  requirement's verification status. A PROCESS reference, read on demand and kept current
  like the design; the verification discipline (design part 6, section 7).

## What is not kept here

- The owner's standing approvals and the list of forbidden commands. The owner
  commits those himself (design part 6, section 2). No session writes, edits or
  relays them.
- The design document, the build texts and the starting texts. Those live in
  `design/`, `build/` and `starting_texts/`. PROCESS changes the starting texts
  and the tool only as a process change, on the owner's word. `build/README.md`
  indexes the build texts by section; PROCESS reads it in full with this file, and
  a build text when a question touches it (design part 5, section 3).
- The shared-state records that live on GitHub as comments on the shared-state
  issue (design part 4, section 4).
