Length: 152 lines. Last section: "12. The fill".

# Process4 build text 5: the records, and what the tool follows

Beside the design (`design/`, "the design"). **Status: proposed. Built in the tool, not run in a process in force; nothing is in force.** Its other sections: 5 in `05b-`; 6 and 7 in `05c-`. Every example is made up.

Marks: **Decided here:** a choice of this text; the owner or PROCESS can overrule any. **Unproven:** never shown to work.

## 1. Where the records are

- **In a product,** each record is a row of its store (section 9): its key, its JSON (a handover's plain words beside it) and a version the store raises at each write. `state write` names the version `state read` printed on that machine, and the store refuses a write made from an older copy: read again, change that.
- **In the process's repository,** which has no store, the records are on one issue titled `Process4 shared state`, with the label `process4-state`; its body says what it is, and that only the tool writes it. Each record is one comment, or more where it outgrows one, its first line the hidden mark `<!-- process4-record: <key> -->`. **Decided here:** after the mark comes one JSON block; a handover has its plain words after the block; an empty record is the mark and `{}`. The tool takes the lowest-numbered open issue with the label; `state write --create` makes the label, the issue and its empty records, and locks the issue. It lists the comments, 100 to a page, keeping those whose first line is a mark. A record of 60,000 characters or more is written in as many comments as it needs, its longest list spread over them, each further one marked `<!-- process4-record: <key>, part <i> -->`; it is read back as one. On a rate-limit answer, server or network failure the tool waits as GitHub says, or longer each try, up to four times more (the design, part 4, section 4); a gone comment is remade; else exit 1 with GitHub's words, the record as it was, a process fault.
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

## 9. The store: its tables, and what deletes each row

Each product has its own store, a database on Cloudflare (one SQLite object for each product, in the Worker `p4-state`), named by the process config's `state` field (build text 2d, section 7); Process4's own repository has none. Every request is `/p/<product>/<route>` with a bearer key whose role is `reader`, which only reads, or `writer`. The tool is its only reader and writer (build text 1b, section 4). A write is one transaction; refused, it writes nothing. A change replaces the row in place. Each table, the commands that write it, and what deletes a row:

| Table | One row | Written by | Deleted |
|---|---|---|---|
| modules | a module of the list: its place, converted or not, its count of failed runs (at three or more, the design question: its job is blocked, its slot freed, until the count is cleared or falls under three) | the merge step (section 10) clears the count at its job's merge; `test` raises it, `test --provider` takes its fail off, `question settle` clears it | by the step of the merge that takes the module off the list |
| uses | one provider, item and part an entry of a module's uses reaches (the entry's data on its first row only; a place outside the standard or an order fault that names a module, a row naming that module; a copy of another module's kind, a row naming the original), for its current code, or whole for its open job's branch | `merge` (current); `push` and `test` (the job's) | current: replaced by the step of a merge that changes the module; a job's: replaced at each push, deleted at its merge or close; all when the module leaves |
| interface | one part of one item a module offers, for its current code, or whole for its open job's branch | as uses | as uses |
| jobs | an open job: module, pull request, session, kind, work handed out, ready, block and its cause (the modules still to merge), a conversion's corrections, declared meanings and "same" items, its last run (commit; pass, fail or a provider's fail; the notice rows it covered) | `open`, `push` (`--blocked` sets a block, `--unblocked` ends it, never the design question), `test` (a fail sets it not ready), `ready` (with `none` where no run is needed), `sessions`; a merge takes its module off each block's cause | by its merge's step; at its close; by a drop |
| pull request runs | the last run of a pull request that is not a job's: the pull request, the commit, pass, fail or none; at the same commit `test` runs nothing again, and `ready` writes no `none` over a fail and marks ready only on a pass or `none` at the head | `test`; `ready`, `round open --tranche` and `drop` where they write `none`; refused before the fill and for a job's pull request; replaced at a new commit | at its merge, whatever its base (by the step that records it, or by `merge` where none does); every one when the tranche ends (section 10); a close unmerged keeps it, so a reopen finds a fail |
| notices | section 11 | the merge step; a full round | section 11 |
| requirements | an unmet requirement in scope: module and number | the merge step, from the merged file; `scope widen`; `state write round` | when the merged file marks it met or lacks it; when the scope leaves it out; when the module leaves |
| flaws | a flaw: module, words, times handed back (twice: no longer work, ARCH's design question), the round (tranche and number) it was last handed back in, and its state: open, fixed by a merge, set aside; while any flaw row of a module, whatever its state, was handed back in the current round, the module is offered no work, finished for the round | `flaw`, `flaw aside` (both refused before the fill); a job's merge marks its flaws fixed; its close counts each once more handed back, in the current round; the tranche's end and a drop clear that round on the rows they keep | fixed or set aside: at the tranche's merge into main; any: when the module leaves; a deleted flaw leaves open jobs' work |
| merges | a merge of the tranche: merge commit, pull request, module where a job's, kind, its count, its round | the merge step | when the tranche ends (section 10) |
| reports | a conversion's report | `ready`, on a conversion | `report take`, which reads it and then deletes what it read |
| round | one row: tranche, round number, scope, and each open walk's record (section 2) | `round open`, `state write round`, `scope widen`; the walk commands, one walk's record at a time | replaced |
| purposes | the ordered purposes: name, kind, focus, ending condition, whether it sends notices, which is current | `plan set`, `plan advance` | replaced by a new list |
| settings | one cell each: the stop, the scheduled stop, the slot number, ARCH's reserve, and the two cells of section 11 | `state write` (the slot number from the coordinator's last slot-number note), `pool reserve`, `round open`, `plan advance`, the merge step | replaced |
| records | a shared-state record (section 1) | `state write` | a lane's handover when `state write lanes` no longer names the lane, a standing note when what ends it happens; the rest replaced |
| sessions | a live session: its id, role, and who started it | `sessions`, `check-text` | when archived; a check session's when the store gives it no module, or asks while the stop stands |
| write leases | one GitHub write in its window: its time, and its role, or for a push its repository (the push lease, six in any 63.2 seconds for each repository) | the pacer, for each write | by the next request for one of its sort, once older than its window (an hour; 63.2 seconds for a push) |

**Calculated when read, never stored:** a module's state (settled, frozen, blocked, ready), the plan, the slots in use, the frozen frontier (the latest place in the order a job of this round merged at), the merge order (a blocked job holds no merge), the cap on running and waiting jobs (the ceiling of 1.5 times the slot number), what is owed, who a branch would tell, what happened, the dashboard, and the statuses the pacer reads. A module is settled when it is converted and holds no requirement row, no notice row, no open flaw and no open job.

## 10. A merge recorded, and a tranche's opening, end and drop

- **The request.** For each merge commit, in the shared branch's order, `merge` sends one request: the commit; the commit it was compared with; the pull request and, where it is not an open job's, its kind (`other`, `drop`, `tranche` or `opening`); the changed parts (build text 5, section 6); the changed modules' uses and interface rows, as changes against those held; the module rows where the list changed; and the unmet requirement numbers of each module whose file changed. The store refuses a request compared with any commit but its rows' (answering that commit, from which the tool records again), and answers "already recorded" for a commit its rows describe or a merge row holds.
- **The step,** in order, in one transaction: (1) that repeat test; (2) who is told, from the rows as they stand before this merge's (section 6): a notice row for each told module and part, and a whole-module notice to each module whose own files the merge changed but the merged job's, none at all at a conversion's merge, a drop, or under a purpose that sends no notices; (3) the changed modules' current rows replaced by those sent, the job's branch rows deleted; (4) the module and requirement rows brought to what was sent, each flaw the job was handed marked fixed by this merge; (5) the merge row written, the count raised and the rows' commit set; a job's row deleted and its module's count of failed runs cleared, and its module taken off each blocked job's cause, a block whose cause is then empty ending. The answer names the open jobs told, those whose module's requirements changed, and those unblocked, for ARCH to message.
- **A full round** (design part 3, section 2): every converted module gets a whole-module notice at the present count.
- **The tranche's opening** (`round open --tranche`) is main's merge into the tranche branch, recorded as kind `opening` against the rows' commit, so what main holds and the rows do not is read and told.
- **The tranche's merge into main** is recorded alone, kind `tranche`, compared with the tranche's tip; then every merge row, every flaw fixed or set aside, and every pull request run is deleted, and no kept flaw keeps the round it was handed back in.
- **A drop**, after the report, is the merge of its pull request into the tranche branch, recorded with kind `drop`; then each module a conversion of the tranche converted is unconverted again, each flaw the tranche fixed is open again, every open job and its branch rows go, answered as the jobs closed, whose pull requests ARCH closes with `close`, and every notice and merge row, the drop's own among them, and every pull request run is deleted, and no flaw keeps the round it was handed back in.
- **A module that leaves the list** loses, at that step, its row and its rows of every table.

## 11. A notice's row, the module given to a check session, and the two cells

- **A notice's row** holds the told module; the provider, item and part (all three empty for a notice of the whole module); the count of merges it was written at; one line saying what the part was and what it is; the check session holding it, if one does; and whether a check of it failed, a mark only a check session's fail writes (a job's failed run marks no row). Told again of the same part, the row is replaced at the new count, keeping "check failed". A whole-module notice replaces the module's other rows, keeping "check failed" where any had it; while it stands, a part told again raises its count and adds no row. A replaced row is held by no session: it waits again. A job's run covers the rows the store answered, in the same step, to the push inside its `test`; a check's, the rows it was given. A row is deleted by a pass that covered it at its count (a job's or a check's), by a job's "nothing to change" naming it (never a whole-module row or one marked "check failed"; nor does a `none` run delete either), by a drop, and when its module leaves the list.
- **The module given to a check session** (`check-next`). While the stop stands the answer is the stop, the session's row is deleted and its rows freed. A session that holds rows with no result yet is given that module again. Else the earliest module in the order whose only work is notices, with no open job and held by no session, frozen or not; its rows are then held by that session. Where an earlier module waits for a job it can be given now (no open job, not held, not frozen) the answer is none, naming that module, so the slot goes to it; on none the session's row is deleted. A result names the rows covered, at their counts: a pass deletes them, a fail marks them "check failed" and ends the hold. Archiving a session frees the rows it held. Nothing installs the product for a check session (or any session): not built, which the owner accepted.
- **The two cells.** The count of merges, raised by each merge recorded, for the life of the store: a notice row carries it, so a later change to the same part is a different row from one a run already covered. The commit the rows describe, the merge commit last recorded: each merge is compared with it, and `test` and `check-next` take in the shared code against it.

## 12. The fill

Once for each product, in ARCH's one session, before any role reads the build's state (`fill`, build text 1b, command 67). Before it the store answers a read as empty and takes the records, the stop, the scheduled stop, the slots and the sessions; `round open` (both forms), `scope widen`, `state write round`, `plan set`, `plan advance`, `merge`, `rows reread`, `flaw`, `flaw aside`, and `test` and `ready` of a pull request that is not a job's refuse, saying the fill comes first, and so do the store's own merge step and its writes of a flaw, a flaw set aside and a pull request's run (`process/decisions/build-plan-redesign.md`, point 7). At a new product's bring-up it is ARCH's first act, before it reads the `brief`, and ROOT starts the watcher and the coordinator, and reads the `brief`, on ARCH's word that it is done. It refuses a store that holds rows, so a second fill; it answers a repeat of the last request "already filled"; it writes module by module, a few rows a time, going on after a stop. A record written before it is replaced where the fill carries one of its key (its version raised where it changes), else kept; the fill carries no session, so a session written before it stays; a stop, a scheduled stop or a slot number written before it is kept, ARCH's file giving each only where the store holds none. Where the product had an earlier store, the stop stands and no session of the product works; ARCH first writes into each module's requirements file, as a requirement, every change of meaning he had placed on it, and the product's present version writes out every module's uses and the records (`--uses`, `--records`); a product at bring-up has none, and every module's uses rows are then read from the code at the tip, no module converted, and nothing read from GitHub. The fill writes the module rows from the module list, a module converted where its uses were written out or the open tranche merged its conversion, with a merge row for each such conversion carrying the round it merged in; the open job pull requests with their kind, work, last run and declared meanings and "same" items, read from GitHub this once; each module's uses rows from the files written out, leaving out the lines that name no module, and its interface rows from the code at the tranche tip; each open job's branch rows from its head; the requirement rows from the files at the tip; the flaws and the records from the records written out; the round and purposes from ARCH's file, and the slots, the stop and a scheduled stop from it where the store holds none; and last the commit the rows describe, the tip read. No notice is carried; where the purpose it enters sends notices it begins a full round. The fill deletes nothing of an earlier store: at the move PROCESS deploys the new store's code as `p4-state`, the old store's name, so the product's settings keep its address, and the old store's class stays, its data kept until PROCESS's later deploy drops it on the owner's instruction (design part 6, section 8). The move's deploy of `p4-state` drops the old R2 binding; PROCESS deletes the bucket `p4-state-store` after the move is confirmed, on the owner's marked instruction, and where that fails tells him, with the steps (`process/decisions/store-notice-design.md`). **Unproven:** whether the old data stays reachable by deploying the old code again, and how long dropping about 9 GB takes; Cloudflare's documentation does not say.
