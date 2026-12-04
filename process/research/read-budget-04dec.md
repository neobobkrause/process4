# Why the reading sets still grow, and a budget that stops it (4 Dec 2026)

The owner (4 Dec, PROCESS #59): PROCESS's set "isn't supposed to be growing. I thought that every change was to be folded in
and result in a size no larger than before the change … I thought we'd added a gate that didn't allow changes to be appended …
Why is that not happening?" — and, for civicsmith, "Can the same thing be done … the preparation of civicsmith's documents was
decided but never carried out. That was a huge mistake that we now need to fix. I've stopped civicsmith development."

## What the gate does, and does not do (measured from the texts and the history)

- The governing-document gate approved 30 Nov ("Decision: I approve the gate you've described"; dd3, "the governing-document
  writer") refuses a pull request only for **structure**: a length header out of step, a single text over the 60,000-byte
  maximum, one subject in two homes, a stale map (`p4 doc check --strict`, build text 7 §4). "Fold, never append" is a rule
  about **where** a change goes (at its home), held by text and by `doc home` serving the home; **nothing measures whether a
  change made its text larger.** The build text's "there is no append, so drift and bloat cannot accumulate" (build text 7 §1)
  assumed that placing a change at its home keeps size flat. It does not: since the gate, governing changes removed 9% of the
  bytes they added, and 17 of 25 changed sections only grew (`arch-reading-04dec/b-growth.md` §3).
- The sizes gate (C3, `p4 sizes --strict`) refuses only past the 175,000-byte **ceiling**; it has no memory of a role's size
  before the change.
- PROCESS's indexes — the research index and the decisions index — are **not governing documents** at all (build text 7 §2:
  "Ordinary research and notes are not governing and stay free"), so neither the writer nor the gate touches them, yet they are
  most of PROCESS's always-read core. The research index went 23,753 → 36,045 bytes from 3 Dec midday to 4 Dec (git history);
  PROCESS's set is 69,391 bytes (40%) and rising.
- The third gate layer (denying the edit tools on governing paths) is deferred, so a fold is written with the ordinary edit tools.
- No product's own documents are measured: `reading-sets.json` and `p4 sizes` cover only the process's texts. ARCH's product
  reads (its decision record ~62K chars, growing ~5K per 6 h; the owner's record 19K; all 13 state records ~105 KB) were over
  half its start read (`arch-reading-04dec/c-effect.md`).
- The product-canon preparation decided 1 Dec ("Decision: B, with B2 …", dd3 "The reading model"; design part 6 §8, option (i):
  the owner starts a write-enabled session on the product's repository with a brief, PROCESS guides it) was never carried out for
  civicsmith: no brief was written and the owner was never asked to start the session.

## What would make it hold

1. **A budget per role, enforced.** Each role's always-read core is held at a fixed byte budget (today's size after the cuts);
   `p4 sizes --strict`, already in the required run, refuses a change that leaves any role's core above its budget. A change that
   must add text to a core folds out as much in the same core, or moves text to a reference. Only the owner raises a budget.
   The indexes count, so a resolved thread leaves the always-read index for an archive read on demand. This is a new refusal
   (rule 2): it needs the owner's explicit word.
2. **The same model for a product**: each role's start read is its starting text, small indexes, and its own records; everything
   else is read on demand through an index. The product names each role's core in its config, and its own required run measures
   it against the same budget. This is the 1 Dec preparation, carried out, plus the enforcement.
3. **Decision records that never outgrow a file**: one file per subject, behind an index (the split question).

## The other roles, measured (`arch-reading-04dec/d-other-roles.md`)

Every long-lived role starts at 30–45% of its handover point on an ~84–86K baseline: the coordinator at 37–38% (process texts
~50K tokens; shared state 36.6K, almost all the round record, which jumped to ~52K chars when it listed all 203 modules); ROOT
at 45% (it also reads ~54K chars of texts outside its set and `p4 --help`); the watcher at 30–32%, for a job that is one hourly
check. Reading is uneven (a coordinator read none of its texts, watchers 0–2 of 11; a coordinator read two stale lane handovers).
Both ROOTs and one coordinator ran past 500K (ROOT #20 to 705K), the stale-gauge fault O3 corrects. Product documents growing
fastest: `decisions-arch.md` ~20.7K chars/day (est.), `decisions-owner.md` ~6.6K chars/day (est.). PROCESS's own set grew
43,430 → 69,391 bytes from 27 Nov to 4 Dec; the research index, cut to 6,383 bytes on 30 Nov, grew ~7.4K bytes a day to 36,045
(52% of the set). No lane has run since 26 Nov.
