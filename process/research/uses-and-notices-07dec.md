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

## The study after the owner's decision of 7 Dec ("told only where the part used changed")

Three read-only workers, 7 Dec ~17:30Z, on main f44c77a and the precision study's data. Corrections to the reading above:
the "54 computed facts" are stale — the 26 Nov rule (only stated types and bounds tell) already removed about 40 of
them; and the uses file already records the member a use touches (`value`: member, whole, handed back, none), and
`notify` already tells member by member (notice.mjs:396-415). So the question is where the reader writes `whole`.

**Where the needless tells now come from** (joined run, 286 told without need): 123 from one proof module, `door`, that
the standard cannot express (point 3: places outside the standard told on any provider file change); 75 kind A (the
exact item used changed, the use not affected — under the new rule the part used did change, so they are still told:
narrowing them means reading whether a change reaches *this* use, which would reverse "accepting more tells", 25 Nov);
about 14 provider facts (`this` 5, instance 4, type error 5); about 33 whole-value uses.

**The six ways a use could be missed** (U = the user reaches a field; M = the diff reading):
| Case | Today | Mitigation |
|---|---|---|
| U1 field by run-time name | literal key → member; otherwise whole (refs.mjs:1626) | `keyof T` truly uses all; a union of literal names can be recorded member by member (small, low risk) |
| U2 copy or loop over every field | whole; `values`/`entries`/`assign` are R17 places | none: it truly depends on every member. Gap: a provider handing back members its type hides changes JSON output with no type change — its own interface tests are the catch |
| U3 hand the record on | whole ("pass on", refs.mjs:1654-1658) | record the members the receiving parameter's type names; keep whole for unknown/object/generic (medium, reader only; uncertain until tested) |
| M1 a started program's output/start-up (11) | told only on its streams or start arguments | rests on its own tests and the job's declaration; probably harmless |
| M2 two same-type parameters swapped (2) | not told; R13 unchecked | ARCH names it, the job declares it; or keep parameter names in the means (+2 tells, partial) |
| M3 X01, A14 | closed (accepting more tells; relabel is an S4 place) | none |

**Removable at low to moderate risk:** about 25–35 of 162 on the cleaned basis — `this` only to users that detach the
method (~5, low); hand-on recorded by the parameter's members (U3, ~13, moderate); instances read from what is handed
back (~4, moderate). Not without risk: holders told only when the receiving item is told (~14–20; brings X03 back and
drops 6 real transitive breaks); a type error telling only with a stated-type change (~5; contradicts decision A).

**Graceful failure, from what already runs** (design part 2 §6–7, 3b; testrun.mjs, scope.mjs): nothing ever runs every
module's tests against the merged tranche. A missed use surfaces at the user's next ordinary job (whole-module tests, on
the newest tranche code) or at a walk whose areas cover it. Today such a failure counts as the innocent job's own strike
(`cause` always `unknown`, testrun.mjs:135, 175, though the store already takes `cause: 'provider'`), and nothing ties
it to the provider or records that the uses data was wrong. A route that adds nothing: the job marks a failure
provider-caused (no strike), ARCH re-runs `notify` for the provider's merge and sends the uses gap to PROCESS as a
process fault, and PROCESS fixes the reader. Never caught by anything that runs today: a settled module with no later
job, in code no walk exercises; a use whose test mocks the provider; untested code.

**Stale text:** build/05c §6 (`^` place told of every earlier module); notice.mjs:28-29 header (a mock told on any
change to the provider's files).

## The four open items, measured on civicsmith (store seq ~8904–8928, 7 Dec ~17:40Z, GET only)

1. **Users the change could not affect.** 76 of the 77 "nothing to change" closes (round record, PRs ~1365–1990, older
   tools) say the notice could not affect the use: comments or stated kinds only, no code change 30 (describing — tells
   no one under today's rules); a narrower bound the user already met 11; a member or shape changed but untouched 9;
   accepts more 5; reached only as "not followed" 5 (retired rule); through an outside place or no route 3; the provider
   changed only its own tests 4 (point 3); unspecified 9. Keyword-classed, approximate. 58 notices still wait from three
   pre-store merges; 8 of their recipients have no route to the provider in today's uses data.
2. **Places outside the standard.** 107 of 110 converted modules have one; 74,337 places (55,485 `^`, 10,555 naming a
   module, 56 `*`, 8,241 naming none); by rule, of named ones: R1 24,364, R6 13,188, S5 10,307, S4 9,833, R2 3,002, R17
   2,388, R16 1,495. Point 3 would tell 4,559 (provider, user) pairs on any provider change — against 1,098 declared
   direct pairs and 962 named pairs: setup-words 105 users, test-support 90, record-grammar 90, runtime-limits 84.
3. **Finished and untouched.** Of 90 converted modules out of the plan with no open job, 80 have had no job since their
   conversion merged. The walks list is empty: no walk has examined them.
4. **Failures counted against the wrong job.** 156 test runs in jobs, 60 failed; `cause` is `unknown` on every one. 19
   jobs were blocked, every block naming a provider; 24 of the 60 failed runs are on such jobs; 6 of the 8 jobs with two
   failures were blocked by a provider. All 60 count against the job that ran them.

## Decision 2-C built and measured (7 Dec ~20:00Z), before merge

Point 3 changed to tell only places whose `mayRefer` names the provider (tool/lib/notice/notice.mjs). On the converted
proof (precision-26nov measure.mjs): told without need 255 → 152 (all 103 `outside` gone), missed 16 → 16, the same 16.
On the tool's own unconverted proof (fixtures/notice-proof): told 652 → 292, told without need 540 → 195, **missed 0 →
15** — real breaks (error kinds, swapped parameters, a renamed table, casts) whose only route to the user was a `^` place
in code not yet brought into the standard. civicsmith's converted modules still hold 55,485 `^` places. Held for the owner; he chose
"Decision: 2-C phased per module.": a `^`/`*` place tells as before until its module's conversion writes `cleared`. Worker findings on the places (estimates from the reader's code, not measured per place): about 70% the
job can clear, 15–20% the tool could name instead of `^` (R6, R16, R17, R15 pass `[ANY]` though both kinds are known;
R1's `any` traceable to its origin; S5 temp folders a tool fault), 5–8% truly outside (generic copy and compare, run-time
paths, one call-by-name dispatcher). Jobs and compaction: 21 civicsmith job sessions since the switch, none compacted,
fill at most 51%, median 28%; a job starts near 180k; rule 9 stops a job at 50%.

## The fan-out's driver, and point 3 firing only on an interface change (7 Dec ~20:30Z, measured)

civicsmith (113 converted modules): 56,008 `^` places (R1 24,418, three quarters in tests; R6 13,406; S4 9,084; R2 3,171;
R17 2,444; R16 1,503; S5 607; R15 472; S3 290), 56 `*` (all R14); 109 modules hold one. Point-3 users reached *only*
through `^`/`*`: setup-words 4 of 108 (107 declare it), test-support 29 of 93, record-grammar 21 of 93. So the fan-out is
not reach: it is that a `^` place hears of *any* change to the provider's files. Naming the module (option 2) keeps 3,921
of 3,929 pairs; it does not cut the fan-out.
Experiment, not merged: point 3 fires only where an item of the provider changed, except S5/S6 places (they depend on
file contents). Converted proof: told without need 255 → 208 (`outside` 103 → 56), missed 16 → 16, the same. Unconverted
proof: told 652 → 420, told without need 540 → 323, missed 0 → 15 — the 15 of the same kinds the 26 Nov rule already
leaves to tests for a precise use (an error kind, two same-kind parameters swapped, a renamed table, a cast).
Decided 7 Dec ("Decision: point 3 only on an interface change."), built (orders faults too, keeping their file-change
guard); the proof re-recorded with its reason. Option 2's cheap part ("Decision: The cheap part, measured") built by a
worker in its own worktree, measured before any merge.

## Option 2's cheap part, and civicsmith's interface history (7 Dec ~20:30Z)

Built by a worker (refs.mjs `kindOwners`, `originOf`): R2 casts and guards, R6, R15, R16, R17 and S3 places name the
modules that declare the kinds involved, `^` kept where a kind cannot be placed (any, unknown, {}, a free generic, a
caller's structural parameter, a walk too deep); S5 no longer flags a test's own temporary folder. Gate: 665 fast tests,
the notice proof unchanged, both proofs' numbers byte-identical — their only such places (door) truly involve unknown,
so the gain is not measurable on them; it reaches civicsmith as each module's uses file is next rewritten.
ARCH #67's history (87 merges, 4–7 Dec, one tranche of conversions): setup-words and test-support untouched;
record-grammar test-only; 4 real interface changes among 46 touched providers (2 widened, 2 narrowed, a member added, a
type renamed), each a provider fix for a user; 39 conversions stating types. setup-words' word list is broadly typed
(`key: string`, WordRow[]): an added word changes data only, never a stated type; about 20 users read WORD_ROWS directly.

## Decision 1 built; uses data out of GitHub; a version move's restarts (7 Dec ~21:30Z)

Decision 1 (the checker decides): a type-only change tells a user only where a type error is new in the user's files at
its places, or a changed value now sits where any value is accepted (a template, a `+` making text, an any/unknown
parameter: code that escapes the checker without being a place outside the standard; unsure, tell); checker failure
tells. Converted proof: told 300 → 247, without need 208 → 155, missed the same 16; unconverted 420 → 417, the same 15.
Uses data out of GitHub (worker, read-only): readers of uses files and what each needs (notify, related, scope, check,
walk areas, push's rewrite and `cleared`, close, conversion report, drop, import/reconcile); the store keeps only the
live set per module (no job-head set, no before side, superseded sets retired), so a per-push set keyed by commit,
retained until the merge's notices are done, is needed first. Six steps, about 12 tool files and 4 service files.
Main risk: the store becomes the only, unrebuildable home (re-reading every module takes about an hour); a backup of the
uses rows must be part of the design. History keeps civicsmith's 512 MB unless rewritten (force-push is forbidden);
removing the files from the tip saves every new clone's checkout.
A version move-now restarts each open job (design part 3 §1): a session loads its tool copy and text at start. Its
test record then stands no longer, because the head differs beyond the uses file (build text 5b §5): a move re-tests
every open job though only the process config's version line changed.

## Why the files stayed, and the build that retires them (PROCESS #74, 7 Dec ~22:30Z)

The owner, unmarked (conversation), 7 Dec: why uses data stayed in the repository after the store was agreed as its only
source. The answer given him: PROCESS #67 (PR 669, 6 Dec) proved the store's copy current by the uses file's git blob, so
kept the files and push's writing of them, and recorded retiring them as "a measured need or the owner's call"
(build-plan-implementation-plan-06dec.md, PR 9 ruling 3) — part of his decision 3 made optional and never put to him;
#68–#73 carried it. A fault in carrying out his decision, not a choice: finish it, report each step.
Measured (store, GET only, seq 9743): 115 of 115 modules complete, none pending, 941,676 rows; log 586 MB, database
1.45 GB. Nothing is lost if the store is lost: uses data derives from code, tests and `<module>.copies.json`, all in
GitHub; regenerating is the named recovery (build-plan-redesign.md §5). No separate backup (dropped as over-cautious).
Readers (worker, main e6ba175): notify (before and after sides of a merge), related, scope/test, check, conversion report,
close --nothing-to-change (a job's branch head); push's rewrite, merge wait, walk areas, import/reconcile, copies fallback
(merged sets, mostly providers only); drop. The smallest store addition: one set per module per branch, made current at
the merge; the set a merge replaces kept until that merge's `notify.done`. Additive: no REDUCER_VERSION or USES_FORM bump,
so no refold of the 586 MB log. Surgical: no reader reads `package` (~7%) or `takes-in` (~29%) rows, `outside.tests`,
`side`, `itemKind`, `standard` or the header's `written`: the sender drops them. Six PRs: (1) one accessor, files only;
(2) the service's branch and kept sets; (3) push/test/close/merge/drop send them; (4) readers read the store; (5) push
stops committing files on the service backend, `state export --uses` writes them back; (6) civicsmith's ARCH removes
the files right after its move. Texts to fold at (4)–(5): build 02c §10, 01b §4 (2, 5, 6, 10, 11, 18, 26, 28), 05c §6–7;
design 02 §6–§8, 02b, 03b, 06c. Existing fault found: check.mjs:654 reads `x.what`, which no file holds.
Audit of the 6 Dec follow-up list (build-plan-implementation-plan-06dec.md, "OPEN FOLLOW-UPS") for other parts of his
decision 3 deferred the same way: one more. Requirement changes and walk flaws reach the store only when a round reads
GitHub's facts, finds a module the store holds settled with work, and sends the signal then (round.mjs `storeSignals`,
"the fact a requirement change or a recorded flaw should have sent") — the re-derive-and-compare decision 3 rules out.
Correction, after the uses build: the command that records a requirement change or a flaw sends its fact as it happens.
The rest is housekeeping (the untracked-job history reading) or settled (blob bodies, superseded sets: done).

## R31: the store as the only home of the uses data (PROCESS #75, 8 Dec ~01:40Z)

The owner, unmarked, 8 Dec ~01:17Z, for requirement 31 of his build-management document: a mapping of the uses files to
the store's records, confirmed load-bearing; records read a piece at a time (one per provider and item); a bulk move of
the files into the store with a rigorous isomorphism test, after which the next job's merge deletes the files; every tool
function keeps its interface and reads the store instead. Two read-only workers, main eba4205; civicsmith's store GET only.

**Granularity already there.** The store holds one row per list entry (each use of one provider's item with its places,
each place outside the standard, order fault, copy, package, taken-in part) plus one header per set
(service/src/usesrows.mjs), indexed by the modules and items each row names (usestable.mjs `uses_names (name, item)`).
Missing reads: rows of module M naming P.I (`/uses/rows` has no `modules`, `branch` or `pr/side` filter); the distinct
users of P.I (only by paging every row); a set's header alone. A namespace import is stored as item `*`.

**Isomorphism.** Main-line sets carry git's blob and reassemble byte for byte (usesstore.test.mjs:160-185; live: 4 of 4
civicsmith modules checked, `blobId(usesText(reassemble)) = blob`). civicsmith now: 132 modules, all complete, all whole
with a blob, reader typescript 5.6.3, 1,163,265 rows, database 1.99 GB, 12,410 events; no branch sets sent yet. Branch
sets (part 3) are lossy (`sentForm` drops `written`, `packages`, `takesIn`, `itemKind`, `standard`, `side`,
`outside.tests`) and a merge makes one current (reducer.mjs:1041) — fine while files remain, wrong once they go.
`uses migrate` checks only that each set is complete; no check reads every module back against its file.

**Load-bearing fields.** Read by some command: `providers`, `cleared`, every `uses` field but `itemKind`/`standard`/
`where.side`; `outside` rule/file/line/mayRefer/waitsOn/item/relabels/**tests** (notice.mjs:943 — dropped by sentForm);
`orderFaults` provider/item/type/file/line; `copies`. Read by nobody: `module`, `written`, `itemKind`, `standard`, each
`side`, `packages`, `takesIn` (means.mjs computes it afresh). `writeUsesFiles` compares the whole old file (`sameUses`).

**Readers.** Through usesread.mjs: notify (both sides of a merge), related, check, merge wait, import/reconcile, walk
areas, push's rewrite, copies fallback, conversion report, close (`usesDiffer`), sendModuleUses. Bypassing it: notice.mjs
`readUses`/`existsSync` on side folders, `writeOut` folder copies, `usesOnly` (verdict, ready), `changedUses`,
`sendTestedUses`, drop's restore and removal, `modulesWithUses`, `p4 uses`. Three readers labelled `current` read a head
or working tree (usescmd.mjs:48, :173; walk.mjs:148); `scope.mjs:73` calls related with no transport.

**Faults found that block removal.** With no file, `sendBranchUses` sends `uses.none` and the merge deletes the module's
set (jobevents.mjs:244, reducer.mjs:1028): destructive. `usesSet`, `changeAgainst`, `blobsAt` and `modulesWithUses` all
need the file in git. Stale: p4.mjs:189 help text names a package-version notice since removed.

**The build (one plan, PROCESS's choices):** (A) the store answers the three missing reads; branch sets go whole with a
content digest computed from the text (git's blob id needs no repository); "no file" never means "no uses". (B) every
reader above, the bypasses included, reads the store through usesread.mjs with its interface unchanged; the tests' file
fixtures load a store instead. (C) `uses migrate` gains the whole-product proof: for every module at the tip, the store's
set rebuilt to text has the blob git holds, the module lists match both ways, one reader version; pass is recorded as the
product's fact. (D) from that fact on, push generates uses data and sends it, writing no file, and the next job's push
removes every uses file, so its merge deletes them; a branch still holding one has it removed on its next push or
tranche bring-in. Texts to fold: build 02c §10, 01b §4, 05c §6-7; design 02 §6-8, 02b, 03b, 06c. A product moves only
on the owner's approval (rule 5). Not in his bullets but in requirement 31: requirement changes and flaws reach the store
only when a round compares (round.mjs `storeSignals`).

## R31 piece 2: interfaces as records (PROCESS #75, 8 Dec)

Worker, read-only, main eba4205. A listing entry (tool/lib/notice/listing.mjs:65-275): kind, accepts, handsBack
(canonical, providers' kinds expanded), side, optional, value (120 chars), message channel, bounds, where; module-level
hasInterfaceComments, ranges; worked from code (means.mjs:909-1112): throws, instances, needsThis, writesArguments,
channels, program, typeErrors, code digest, wholeModule, takesIn. Build 02b §6 names a printed declaration no code makes.
`listing` writes the product out (git archive), builds one TS program: fixture ~0.5 s start, 30-75 ms a module; 89 items
over 11 modules; largest item 8.1 KB. Readers: listing (in job/ARCH command lists, no text says when); notify (both sides,
item by item; makeSame and decision 1's typeChecks need code); check and the uses writer (compile providers' public
files); related (code). Store holds no items; `iface.changed-by-job` accepted by the reducer, never sent. Two problems:
stored forms embed providers' kinds expanded, so a provider's merge stales its users' records (answer: store kinds by
reference, expand on read); design 02e:31 rule 6 (both sides by the same tool) — answer: a record carries its tool and
reader versions; a mismatch works both sides out from code. civicsmith estimate (3 modules sampled): 50-120 items a
mid-size module, ~5k-15k items. Written into the owner's document as piece 2 of the R31 plan.

## What the uses data must hold: operations, information, and the cost of each cut (PROCESS #75, 8 Dec ~20:30Z)

The owner, unmarked, 8 Dec: work out the requirements of the build management system's use of uses data from the tool
operations it supports and the information each needs; false positives run needless jobs, false negatives leave a user
broken. Two read-only code studies (notice.mjs; every other reader) and one experiment: both proofs (unconverted
tool/test/fixtures/notice-proof, converted precision-26nov) replayed, 150 changes each, with the uses data cut one way at a
time (scripts: scratchpad exp/m.mjs, notice-req/strip*.mjs). Sizes: civicsmith sample, 17 of 132 modules (16% of rows).

**Measured (told / needless / missed; converted, then unconverted).** Today 247/155/16, 417/320/15. Without test-case names,
takes-in and package rows, line numbers, itemKind, standard, side, route.item, outside file/line/tests, order-fault and copy
text fields, outside collapsed by content: identical on all 150 changes of both. Places in code only: 295/203/16 (+48
needless). No places: 300/208/16 (+53). Uses only from tests dropped: 207/123/24 (+8 missed). value/member as whole: +3
needless. Outside dropped: +4 missed (unconverted +16).

**Why.** Decision 1 drops a type-only reason unless a new type error appears in the files of the user's places, so the
files of the places (tests included) avoid needless tells; places in test files are how a change that breaks only a user's
tests reaches it. Lines only pick the error quoted. `related` picks whole test files: a place in a test file selects that
file; a place in code selects tests through the enclosing function (related.mjs:134-138, 206-236). Test-case names
(where.test), takes-in and packages are read by no decision; takes-in is 80% of civicsmith's rows, test-case names about
half its bytes.

**Minimal record.** Per (user, provider, item): its distinct uses (type, value, member, via), the places as (file,
enclosing function; a test file alone), an export-all flag. Per user: cleared; outside places as (rule, mayRefer, waitsOn,
S5/S6) with (file, line) for the conversion report and check; order faults (provider, module, mayRefer, file); S4 relabels.
Per module: providers. Copies belong in the copies files. civicsmith: about 19K (provider, item) pairs, 73K use entries.

**Found.** Design 02 §7 says a takes-in type tells users; the code never reads takes-in (stale design). notify-reads.md
says notify reads no user's code; decision 1 does (stale). `p4 uses` writes data without `cleared` (possible loss at the
next push). Outside places and order faults tell on any changed item of the provider (item unread): a possible cut of
needless tells. Mocks: no proof contains one (unmeasured). For an outside reason related uses only the first six places.
