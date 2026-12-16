Length: 107 lines. Last section: "8. Unproven, and not settled here".

# Process4 build text 5: the records, and what the tool follows

Beside the design (`design/`, "the design"). **Status: proposed. Built in the tool, not run in a process in force; nothing is in force.** Its other sections: 5 in `05b-`; others in `05c-`. Every example is made up.

Marks: **Decided here:** a choice of this text; the owner or PROCESS can overrule any. **Unproven:** never shown to work.

## 1. Where the records are

- **In a product,** each record is a row of its store (section 9): its key, its JSON (a handover's plain words beside it) and a version the store raises at each write. `state write` names the version `state read` printed on that machine, and the store refuses a write made from an older copy: read again, change that.
- **In the process's repository,** which has no store, the records are on one issue titled `Process4 shared state`, with the label `process4-state`; its body says what it is, and that only the tool writes it. Each record is one comment, or more where it outgrows one, its first line the hidden mark `<!-- process4-record: <key> -->`. **Decided here:** after the mark comes one JSON block; a handover has its plain words after the block; an empty record is the mark and `{}`. The tool takes the lowest-numbered open issue with the label; `state write --create` makes the label, the issue and its empty records, and locks the issue. It lists the comments, 100 to a page, keeping those whose first line is a mark. A record of 60,000 characters or more is written in as many comments as it needs, its longest list spread over them, each further one marked `<!-- process4-record: <key>, part <i> -->`; it is read back as one. A gone comment is remade; a failed write exits 1 with GitHub's words, the record as it was: a process fault.
- Times are UTC, written `2026-11-20T09:00Z`. A session is named by the address its harness gives it. No record uses "@". A missing key reads as empty. A handover over 8,000 bytes (JSON and words) is refused, being read at every start.
- At start a role reads only its own records (its starting text names them) and, in a product, the `brief`.
- **One writing session for each record** (the design, part 4, section 4), held by the starting texts: all act as one GitHub account.

## 2. The records

Keys (each record's one writer: the design, part 4, section 4; the store's merge step also takes out a `module-first` note, section 3): `roles`, `lanes`, `wakes`, `standing-notes`, and `handover-root`, `-watcher`, `-arch`, `-coordinator`, `-lane-<name>` for the handovers. In a product `state read` also shows the store's stop, round row and scheduled stop as `stop`, `round` and a note, and `state write` sets them there (section 9).

**Roles.**

```json
{ "root": "session_01A", "watcher": "session_01B", "arch": "session_01C",
  "coordinator": "session_01D", "process": "session_01G", "written": "2026-11-20T09:00Z" }
```

`process` is the live PROCESS session, written by ROOT from the message PROCESS sends it on start (section 4); it is `"none"` until a PROCESS has announced itself, or when the recorded one no longer answers.

**Lanes.** `state write lanes` refuses a record that names a second live session for a lane the present record shows live (the design's own refusal). The claim written before a start (the design, part 4, section 3) is `"session": null` and `"live": true`; giving it its session is not refused.

```json
{ "lanes": [ { "name": "ux", "session": "session_01E", "live": true } ] }
```

**Wakes.**

```json
{ "root_last_woke": "2026-11-20T10:00Z" }
```

**Stop.** Cleared, it is `{ "stopped": false }`.

```json
{ "stopped": true, "words": "Instruction: stop all work" }
```

**Standing notes.** One entry for each instruction now in force; what ends each is in section 3.

```json
{ "notes": [
  { "kind": "held-merge", "pull_request": 41, "written": "2026-11-20T10:20Z", "words": "Instruction: hold the merge of orders" },
  { "kind": "module-first", "module": "pricing", "written": "2026-11-20T10:25Z", "words": "Instruction: do pricing first" },
  { "kind": "slot-number", "number": 10, "written": "2026-11-20T10:30Z", "words": "Instruction: make it ten" },
  { "kind": "full-external-walk", "tranche": "t1", "written": "2026-11-20T10:35Z", "words": "Instruction: walk everything" } ] }
```

**Round.** The store's round row: the tranche, the round number `round open` sets (build text 1b, command 13), the tranche's scope, and each open walk's whole record: its kind, its issue, whether it is full, its outcome (`not yet`, `without flaws` or `with flaws`), its areas, each with its source, session and outcome, and its walking sessions, each with its number, session, `live` and an external walker's `copy`. The walk commands write a walk's record whole (build text 1b, commands 19 to 22). A module's state is not in it: it is calculated from the store's rows when read (section 9).

Where ARCH records the tranche's scope (the design, part 2, section 3), `scope` is `{ "tranche": "<this tranche>", "holds": ["<module> R<n>", "<module>", ...] }`. While `tranche` names this round's tranche, the plan hands out only what it allows: a requirement not yet met is work only where `holds` names it or its whole module, and a conversion only where `holds` names the module or one of its requirements; every other requirement and conversion waits for a later tranche; notices and flaws are always work. ARCH sets it with `state write round`, widens it with `scope widen`, and in the same act as a split moves requirement lines to a new module; the store's requirement rows are those it takes in. No `scope` counts every requirement, and a new tranche's opening ends the last one's.

```json
{ "tranche": "t1", "round": 2, "scope": { "tranche": "t1", "holds": ["orders R3", "dates"] },
  "walks": [ { "kind": "internal", "issue": 57, "full": false, "outcome": "not yet",
    "areas": [ { "area": "checkout", "source": "orders, step header", "session": 1, "outcome": "not yet" } ],
    "sessions": [ { "number": 1, "session": "session_01F", "live": true, "copy": null } ] } ] }
```

**Handover.** The block, then what the successor needs, in plain words. `generation` is the role's session count, which the successor reads, names itself by and records as the design says (part 4, section 11); absent reads as 0.

```json
{ "role": "arch", "session": "session_01C", "generation": 3, "written": "2026-11-20T11:00Z" }
```

**Slots in use** for a product, and who starts above the slot number, are as build text 1b, command 9 says; the owner's slot number, where he gave one, is the store's slot cell.

## 3. What ends each kind of standing note

| Kind | What ends it | How the tool tells |
|---|---|---|
| `held-merge` | The owner's approval, or his lifting it | The coordinator, on his word, writes the note with `"ended": "approved"` or `"ended": "lifted"` |
| `module-first` | That module's job merging, or the module leaving the list | The store's merge step that records either takes the note out of the standing notes; `merge` writes no record. Until then the plan puts that module first, and nothing more: it passes no freeze and makes no work |
| `slot-number` | A later slot number | In a product the note is the store's slot cell, which the later number replaces |
| `full-external-walk` | That walk recorded | The store's round holds an external walk with `"full": true` and an outcome other than `not yet` |
| `stop-after-round` | The named round reaching its end, or the owner clearing it | `round open` sets the stop with the note's words and clears the note, instead of opening the round; the coordinator clears it on the owner's "clear" word |
| `stop-after-purpose` | The named purpose ending, or the owner clearing it | `plan advance`, leaving that purpose, sets the stop with the note's words and clears the note, instead of advancing; the coordinator clears it on the owner's "clear" word |

The `stop-after-round` and `stop-after-purpose` notes are the owner's scheduled stop at a boundary (design part 4, section 10): `{ "kind": "stop-after-round", "words": "<instruction>" }` and `{ "kind": "stop-after-purpose", "purpose": "<its name>", "words": "<instruction>" }`, which in a product the store keeps as its scheduled-stop cell. The coordinator writes each from his marked instruction, which the control panel composes (a one-click checkbox he authenticates on his own owner-only panel, or surface-and-type). From the stop the tool sets, every gate honours it and the resume control lifts it.

**Decided here:** the coordinator reads the standing notes before it writes them, and a write from a copy read before another session's write is refused, to be read again. `state write standing-notes` leaves each ended note out of what it writes, and a command that reads a note whose ending has come true treats it as gone. Costs: a held merge ends only by the coordinator's write, since nothing on GitHub shows the owner's word.

## 4. In the process's repository

The process's repository has an issue of the same label and form, made by PROCESS with `state write --create`. PROCESS writes its `handover-process`, `lanes` (its own lanes) and `changes` (changes proposed), and each of its lanes its `handover-lane-<name>`; `state read` (with none named: these) and `state write` there refuse any other name. `handover-process` carries a `products` registry: each product PROCESS serves, with its ROOT session. On start PROCESS reads it and messages each product's ROOT its session and generation, which ROOT writes into the product's `roles.process` (section 2; design part 4 §5). The owner seeds a product's ROOT there once; then, at each start, ROOT messages the PROCESS `roles.process` names its new address.

```json
{ "role": "process", "session": "session_01G", "live": true, "generation": 4,
  "products": [ { "product": "acme-shop", "root": "session_01A" } ], "written": "2026-11-20T11:30Z" }
{ "changes": [ { "change": "shorter job text", "pull_request": 12, "waits_for": "the owner's choice" } ] }
```

## 8. Unproven, and not settled here

1. Every form in sections 1 to 5 is built and has not run in a process in force. Not verified on GitHub: a comment's size, that a rewrite notifies no one, that a locked issue takes writes.
2. Whether the owner can read the JSON records on the page.
3. Sections 6, 7, 9 to 12 are built and tested; none has run on a product or Cloudflare.
4. What is read of the shared state to show that an account switch lost no work is not written (build text 4).
