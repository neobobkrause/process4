# Part 5. Reading in full, and the documents

Length: 31 lines. Last section: "6. Each product's ranking page".

Part 5's other sections: 5 in `05b-`; 3 and 4 in `05c-`.

## 1. Reading in full, and on demand

- A session acts only on what it has read in full or measured. A whole governing file, or a single home within one — a section the map locates — read end to end, is read in full; a part skimmed or searched is not.
- Each session reads its **start read** in full at start: a bounded **core** (the map, the text it directly follows or authors, and the pointers to more), the top level of its two-level indexes (section 3), and its own records of the shared state. It reads the rest **on demand**, guided by the map, in three ways: a single home read in full (**partial**), a whole file read in full when a question touches it (**delayed**), and unread where not needed (**avoided**).
- Every document read at start is governed (part 6, section 5): a change folds at its one home, never lengthening it, and each role's start read has a budget below the maximum (section 2) that only the owner raises. Nothing can ensure a full reading; keeping below the maximum reliably results in one. The canon and the data behind the indexes grow without bound; only the start read is held.
- The map (part 6; build text 7) makes reading on demand safe: it locates every subject's one home, so a session pulls the right whole unit, not a guess, and the length header each file carries, checked against the map, guards against a cut read. A session that cannot place what it needs reads the whole file.
- The maximums and the fill level are chosen by one yardstick: after a session has read its start read, there is room for a worthwhile piece of correct work and a handover before the fill level.
- Sessions are refreshed so that compaction is never needed. In the owner's words, the process has "session refresh requirements that rigorously eleminate the need for compaction".
- Each governing text says at its top how long it is and what its last section is.

## 2. The four values

A Codex re-measurement is owed before these figures govern there (part 8).

| Value | Figure | What it rests on |
|---|---|---|
| The largest single text read in full | 60,000 bytes on Claude Code; 24,000 bytes on Codex until Codex is measured | Set per harness (part 7, section 2). |
| The largest core read in full together | 175,000 bytes | A role's start read (section 1), held to its budget below this; what is read on demand may grow without bound. Both harnesses. |
| A role's starting text | 8,192 bytes, and at most ten rules | Applies on both harnesses. |
| The fill level for a refresh | 50 percent | Where a harness shows no fill level, as on Codex, the refresh comes only at a natural pause (part 8). |

## 6. Each product's ranking page

- Each product has one short page, kept by ARCH and read by every role, that ranks its kinds of governing text: mission, principles, standards, requirements, design decisions. Mission is highest and design decisions lowest.
- A lower one never overrides a higher one. A session that finds two in conflict follows the higher and tells ARCH.
