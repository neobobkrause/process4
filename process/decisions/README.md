# The record of the owner's decisions about the Process4 design

PROCESS is the only writer of this record (design part 5, section 5). It is kept in the process's repository and kept up to
date with the design document in the same step as each decision is recorded (design part 5, section 4). Each subject is one
file here (the owner's "Decision: N1, P, S2", 4 December 2026), named in `process/decisions-index.md`, the only part read at
start; PROCESS opens an entry when a question touches it (design part 5, section 3).

## How this record works

- One entry per subject, in its own file: the rule as it now stands, then the owner's words.
- A decision on an **existing subject rewrites that subject's file in place**: the rule restated as it now stands, his new
  words added beneath the earlier ones, oldest first. It is not a running log; no second entry is written on a subject that
  has one.
- A decision on a **new subject** adds a file, `<subject>.md`, and a line to the index.
- An entry keeps the **why** in a line or two, the options put to the owner, and the research it rests on in
  `process/research/`. The narrative of a fix (measurements, pull requests, incidents) stays in the research.
- No decision here adds a test, gate, review or stop unless its entry says so, and then only on his explicit word (design
  part 6, section 7). A change to the tool or to a starting text reaches a product when the product moves to a version that
  holds it.
- The owner's **exact dated words are kept and never edited**, with the date he typed them and where he gave them; several
  under one subject are each kept, oldest first.
- A rewritten entry is **shown to the owner once, for transparency**, so he can catch a misrecording; it is not an approval
  gate.
- Only the owner's words count as his decision: a message of his is a decision or an instruction only when it begins
  "Decision:" or "Instruction:" (design part 1, section 4). PROCESS writes no summary of his words as his.
- This record holds his decisions about the **design**. His decisions about a **product** are kept by that product's
  coordinator, in the product's own repository.

History: on 25 November 2026 the record's 66 entries were regrouped into one entry per subject, every dated word kept
(`process/research/cleanup-audit-25nov/done-record.md`). On 4 December 2026 the four files `design-decisions*.md` were
split into these files, each byte for byte its subject's section there.

## Earlier decisions not yet migrated

The owner's design decisions made while Process4 was written are kept as his
typed words in the process3 repository, under `process4/owner_words/`.
Migrating those into this record — one entry per subject, in
his exact words — is done only on the owner's word, because the words quoted here
must be his exact typed words and must never be fabricated or paraphrased.
