# Uses data and notices: the owner's question of 7 December 2026

Recorded by PROCESS #73 before putting options to the owner (rule 3). Read-only research: two workers, one on the design
and the code at main `ca58d8e`, one measuring civicsmith's store (event seq 1–8649, 2 Dec 16:54Z – 7 Dec 16:42Z).

## The question

civicsmith's ARCH told the owner that "the tool rewrites [the uses data] from the code every time a job pushes". His
words, unmarked (conversation), relayed unchanged by civicsmith's coordinator #43 on 7 Dec ~16:30Z: "ARCH has said that
the tool rebuilds the uses data from the code every time a job pushes. There are a number of potential weaknesses related
to that policy, including that rebuilding every time will cause notifies to be sent out every time - which is a
catastrophic waste of time and tokens. We need to undertake a thoroughly considered research study to develop a deep
understanding of all changes that necessitate a change to a module's interface (and when changes don't require a change,
and understand what changes in those cases (as opposed to just saying that all uses data changed), and how to adjust the
notification process to intelligently identify users affected by the provider change(s) and communicate to each not just
that the provider interface changed but specifically which elements of the interface changed. (We need to understand
whether this more nuanced notification information could be extracted by comparing the current and previous versions of
the module's interface in the data store.)"

## What the code and design do (main ca58d8e)

1. **A push never notifies.** `push` re-reads, from the code, the uses file of the job's own module — what that module
   *uses* from its providers, not the interface it offers — and commits it only where its content differs (the `written`
   stamp ignored): tool/lib/commands.mjs:208, tool/lib/usescmd.mjs:103-185, usesfile.mjs:104. To the store a push sends
   only `module.declared` (its provider list, keyed by its hash). Nothing in `push` calls `notify`.
2. **Notices are made only at merge**, by `notify <pr>`, which ARCH runs after each merge (notice-reaches.md). It compares
   the provider's items before and after the merge (two git trees: the merge's first parent and the merge), and only a
   change of stated types or bounds tells (tool/lib/notice/notice.mjs:243-281, 476-506). A conversion's merge tells no one.
3. **Each notice already names what changed**: the changed item, its words of change before and after, the members that
   changed, and up to six places in the told module's own code (notice.mjs:459-465, 762-768, 823-841).
4. **The owner's idea (c) is what notify does**, from git rather than the store: the store keeps no per-module interface;
   `notify` works out both sides' items from the two trees at each merge.
5. **One rule tells without an interface change** (design part 2 §7, point 3; 02e "The insides only"): on any change to a
   provider's files, a converted user with a place outside the standard that may refer to it, and a module with an order
   fault naming it, are told.

## What was measured on civicsmith

| Measure | Value |
|---|---|
| `notice.arrived` events in 5 days | 0 (the 15 `notify` runs told no one; nearly all merged work since 2 Dec was conversions, which tell no one) |
| Uses sets in the store | 107, one per module, sent at merge; 0 re-sent, 0 identical repeats |
| Push-time uses updates | 102 `module.declared`, 27 KB in all |
| Notices visible from before the store | 58 from 3 merges (24, 21 and 13 modules told) |
| Ordinary jobs finished (PRs ~1365–1990) | 104 merged, **77 closed "nothing to change"** (58 citing a notice), 14 closed with no record |
| Uses data in the store | 872,391 rows, 538.7 MB (99.9% of the event log); one module 42.5 MB |

On the proof fixture (precision-26nov/): 108 tells needed, 384 made, 291 needless — 75 the changed item exactly but the
use unaffected, 54 over-approximated computed facts, 33 a whole record held whose changed member is never touched.

## Reading

- The fear as stated — uses rebuilt and notices sent on every push — is not what happens: a push re-reads only what one
  module uses and never tells anyone; telling is per merge, per changed item, with the items and places named.
- The real waste is **needless telling at merge**: about 43% of finished ordinary jobs on civicsmith were told modules
  with nothing to do (measured before the 2 Dec over-telling fix and the conversion rule; unknown how much of it remains),
  and the proof fixture still shows ~2.7 needless tells per needed one. Each costs a job session.
- A second cost, not asked about: the size of the uses data (538 MB), which the store carries and export cannot.
- Not measured: the time a push spends re-reading; told-job outcomes on the current version (civicsmith restarted on
  ca58d8e at 16:07Z, with ordinary work ahead).
- Stale text: build/05c-the-means.md §6 still says an unreadable `^` place is told of every earlier module; the code and
  the 2 Dec fix removed that.
