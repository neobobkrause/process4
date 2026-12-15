# PROCESS's folder

This folder belongs to PROCESS: the session that changes Process4, and the only
place it is changed (design part 6). PROCESS records its research here before it
proposes a change (design part 6, section 7).

## What is kept here

- `decisions/` — the record of the owner's design decisions, one file per subject. PROCESS is its
  only writer (design part 5, section 5). Its `README.md` says how it works and keeps the rule that the owner's exact
  dated words are never edited.
- `decisions-index.md` — one line for each subject of the record, with its file. PROCESS reads this index in
  full and opens an entry when a question touches it.
- `handover.md` — an interim handover for the next PROCESS session. It is a
  bridge used only while nothing is in force and the tool is still being first
  built. Once the shared-state issue exists, the handover lives there, in the
  `handover-process` record (design part 4, section 4; build text 5, section 4),
  and this file is retired.
- `research/` — PROCESS's working notes and research, recorded before it proposes
  a change. Its `README.md` names the areas; `areas/` holds
  each area's index of live threads and its archive (build text 7 §6).
- `requirements-register.md` — the requirements register (the owner's "Decision: enact
  option B", 2 December 2026): per area, what Process4 must guarantee, with each
  requirement's verification status. A PROCESS reference, read on demand and kept current
  like the design; the verification discipline (design part 6, section 7).
- `audit-brief.md` — the brief of the session that audits a process change and fixes what it finds.

## Workers

Every worker and lane PROCESS starts runs on Fable 5.2 at medium effort (the owner, 15 December 2026: "Everything
should be running under Fable 5.2 medium"). Which model is used is no process change and needs no marked word.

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
