# The build-management design made load-bearing: the owner's decisions of 9 Dec 2026

Recorded by PROCESS #78 from PROCESS #77's session (`session_01RAN5emHZKTQxQy4AgFpEX8`), where #77 put the residue to the
owner and he answered; #76 (`session_01RAN5ejwy4yVm4ioq1iwnSy`) held the earlier design conversation. Background, not
governing text.

## The design it settles

The owner's reference Doc "Process4 build management: design against requirements" (claude.ai, revision 286 at 9 Dec):
the requirements of build management (46, numbered) and the design that meets them, with five diagrams. Two research
threads of #77 checked every open question against the canon; most resolved there. The residue went to the owner as four
points, worked out with options and a recommendation each, and two flagged without a question.

## The four points and his answers (#77, 9 Dec, 01:52Z; his answers 01:57Z)

1. **Keep interface records and compare at push (preflight).** Design part 2 rule 6 had both sides of a comparison worked
   out at once from the code, so nothing of an interface was kept. Piece 2 keeps each module's interface record in the store
   and compares a push's interface with it, so a job learns before it is ready whom its change would tell. A stale stored
   side is ruled out by two conditions: (a) a stored record is compared only where the same tool-and-reader version made
   both sides, else both are worked out afresh from the code; (b) a record holds only its own module's facts and names a
   provider's kinds and errors by reference, so a provider's change never stales a user's record. A (recommended) / 0 (no
   change: no real preflight). **He chose A.**
2. **The uses-data migration (piece 1).** The store becomes the one source of uses data and GitHub holds none, by the safe
   shape: stop civicsmith; move every session onto the new version from its branch; write every copies file; copy each uses
   file into records, every set whole, for the tranche tip and main; a two-way check (rebuild each file from the records
   and compare byte for byte; `notify`, `related` and the check both ways over recent merges) before anything is deleted;
   a write-back command as the way back. A (recommended) / B change the shape / 0 the files stay the source. **He chose A;
   the go rides with his lifting the build gate.**
3. **Drop the round-boundary store check (X7)**: a routine store-against-GitHub comparison at each round's boundary, which
   contradicts requirement 35 (nothing routinely compares the two). It was in the Doc's design only, not in the canon or
   the tool. **He chose to drop it.** The read-only `compare` command PROCESS runs on demand (his "Decision: B", 7 Dec) is
   not routine and stays.
4. **A module blocked twice by one provider becomes a design question for ARCH (X4)**: an anti-loop rule following
   requirement 7's intent. **He handed it to PROCESS** ("a technical question I'm not suited to answer"). PROCESS keeps it:
   without it a module can loop on one provider. PROCESS's ruling, not his.

Flagged, not asked: the new version refuses to run on a product not yet migrated (firmer than today's warning); he
answered "Yes". And his later word that the migration went well is what retires the migration and write-back commands.

Earlier the same night (01:39Z): "Decided: the where everything goes table looks correct" — the Doc's table of each fact's
one home (store or GitHub), and with it the model.

## What PROCESS resolves from the canon (no question to him)

- Requirement changes reach the store through the tool's merge record (piece 4 builds that path).
- Store and GitHub failures are treated alike (requirement 32, reads included); one build text 5 §1 line to reconcile when
  piece 4 is built.
- Frozen wins over told-at-once (the redesign of 6 Dec): requirement 9 gains "unless it is frozen until the round ends".
- "Settled" means every in-scope requirement met (his Done definition): requirement 2's wording.
- A pass after a notice (requirements 19 and 25): no conflict.
- Rules X1, X2, X3, X5 and X6 trace to his decisions or the design, or are faults to fix when building.
- The six requirements inferred rather than quoted (3, 11, 17, 41, 44, 46) each trace to a marked decision or the design.

The two requirement wordings (2 and 9) are laid as suggestions in his Doc for his accept, since the Doc is his.

## Built, 9 Dec (PROCESS #79, on "Decision: do 4, 5, 6, 7, 9,")

(ii) the uses data in the store only: U1–U3 (739–741), U4 the canon (742). (iii) interface records and the push preflight
(746): a record per module and digest of its files, stamped with a hash of the means-making code and the reader's version
(PROCESS's reading of rule 6's "tool-and-reader version"); notify sends the after side; push prints whom a job's change would
tell, never refusing; notify still works both sides from code. Measured: 3.6–7.1 KB a record on the proof product, ~23 KB on
a real-size module without type errors; over the 150 proof changes no item notify finds is missed, 4 over-told. Rule 6(b)
holds for named kinds, classes, bounds and errors, not for unnamed parts (19 of 973 provider-only pairs differ by reference):
the preflight over-tells there, the safe side. (iv) the change signals as they happen (745). Item 7 (748). X1, X2, X6: 747.

## The build order, once he gives the go

(i) The store holds its growing data (modules, jobs, sessions, the uses index, history) as many small indexed rows, not
one snapshot, with metrics built in for analysis on request. (ii) Piece 1, the migration, as above; civicsmith stays stopped
until its two-way check passes, and its move stays off until he lifts it. (iii) Piece 2, interface records and preflight.
(iv) Piece 4, the merge record's change signal. (v) The conformance fixes.

## The go itself

His "Okay, so go build the design well. But refresh first" (9 Dec, 02:12Z) carries no "Decision:" or "Instruction:" mark,
and building was the line he marked. PROCESS #78 asks him once for the marked go before any build work starts.

## The rules X1 to X7, recovered (PROCESS #79, 9 Dec)

The owner's Doc held a table, "Rules that trace to no requirement or decision of yours", X1 to X7 (there is no X8); #77
removed it when it cleaned the Doc (revision 286) and never wrote it into the repository. #79 recovered it from #77's
transcript (`session_01RAN5emHZKTQxQy4AgFpEX8`): the rows as #77 read them from the Doc at 01:46Z, and #77's canon worker's
classification of each (its question 5, delivered 01:49Z). The rows, verbatim:

- X1 "Charter not fed": on a product with a store and no purpose set, no job is handed out at all. The design says the
  default should stand.
- X2 Too large a notice: a notice too big for one comment makes the job re-run its whole module's tests. Your 29 Nov fold
  said to spill it across comments instead.
- X3 `ready` refuses a third failure: added during the simulator work; no words of yours cover a refusal at that point.
- X4 Blocked twice by one module: becomes a design question for ARCH; no words of yours found.
- X5 Mechanical edit waits for no open job: timed to a per-round walk that no longer exists.
- X6 The repair command always fails: it stops on about 683 old events every run, hiding real conflicts.
- X7 The round-boundary store check: a one-off comparison you have said to drop.

The classification, and what each now is:

- **X1 — a fault to fix.** The fail-safe "gating not fed: hold" (`tool/lib/round.mjs` gatingUnknown, ~441-490;
  `panel.mjs` "Charter not fed.") traces to decision 6 (pause when a fact is unknown), but it conflates *unknown* with
  *known to be none*: design part 2 §3 says with no purposes the default stands from the start. Fix: hold only while the
  store cannot say; where it records no purpose, the default stands.
- **X2 — a fault to fix.** The fold of 29 Nov (`process/decisions/conservative-fold.md`, Group 1 rule 4; also
  `notify-reads.md`) says an oversized notice spills across comments rather than collapsing to the whole module; a path that
  still collapses to whole-module tests contradicts it and is removed.
- **X3 — keep, no change.** It traces to requirement 7 and the Group 4 fold (`conservative-fold.md`: at the third failed
  run the job is recorded blocked and goes to ARCH as a design question); `ready` refusing the mark while held is only that
  rule's mechanism (simulator-findings G6(d)).
- **X4 — kept as PROCESS's ruling** (his "a technical question I'm not suited to answer", recorded above, point 4).
- **X5 — a stale line to fold.** The rule (a mechanical edit merges when no job is open) traces to design part 2 §9; only
  its timing, "between a round's last merge and its internal walk", is stale since the walks moved up to the tranche
  (part 3 §2–§3). Fold the timing; keep the rule.
- **X6 — a fault to fix.** `reconcile` is to be a read-only check plus explicit corrections (requirement 35; the redesign's
  item 6). No transcript names the file and line of the "683 old events" failure: it is to be reproduced first.
- **X7 — dropped** by his word (point 3 above).

His "Decision: do 4, 5, 6, 7, 9," (9 Dec, in #78's session; item 6 being X1, X2, X3, X5 and X6) is the go for these.

Done (PR 747, 9 Dec): **X1** — the store answering "no charter" is known, not unknown: the default purpose stands and
ordinary work is handed out; only an unreadable store still holds (decision 6). It supersedes the fail-safe hold of
`build-plan-implementation-plan-06dec.md` (PR 5 finding (f)) and `build-plan-state-machine-05dec.md`. One consequence: a
store rebuilt from GitHub has lost a charter that was set, so the default stands until ARCH sets the plan again.
**X2** — the path was live: an oversized notice in a job block became one `whole` reason and a full re-run; now the reasons
spill into part comments on the job's pull request, read back as one; `whole` remains only for a reason that cannot fit.
**X6** — reproduced from civicsmith's log: about 683 facts sent by older tools under the same keys with older bodies (634
openings, 47 merges, a few runs) answered 409 on every run, though the store showed the same facts. `reconcile` now reads the
store's state once and sends only what it lacks; a real conflict is said once and kept. **X5** — folded (design 02b §9).
