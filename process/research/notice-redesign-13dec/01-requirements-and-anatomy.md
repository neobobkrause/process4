# Notify redesign, paper 1: the requirements and the anatomy as built

Read-only research for PROCESS, 13 Dec 2026, on the checkout at HEAD 2e20cb3 (main after pull request 834, plus
`work/same-against-nothing-13dec`). Nothing in the repository, the store or GitHub was written.

Marks: **[read f:l]** = I read it at that file and line; **[measured, f]** = a figure another research note measured and
I only read there; **[inferred]** = my conclusion from what I read; **[unknown]** = not established.

Short names for files:
- D7 = `design/02-modules-jobs-tests-and-the-notice.md` (section 7 is lines 60-111)
- D10 = `design/02e-notice-internals.md` (section 10, lines 7-31)
- B5c = `build/05c-the-means.md`; B2c = `build/02c-the-coding-standard.md`; B1b = `build/01b-the-commands.md`
- WHO = `process/decisions/who-is-told.md`; READS = `process/decisions/notify-reads.md`;
  REACH = `process/decisions/notice-reaches.md`; RECS = `process/decisions/uses-records.md`
- ALG / WHY / COST / STRAT = `process/research/notify-algorithm-12dec.md`, `why-told-12dec.md`,
  `notify-run-cost-12dec.md`, `notice-strategy-12dec.md`
- N = `tool/lib/notice/notice.mjs`; NY = `tool/lib/notify.mjs`; UR = `tool/lib/usesread.mjs`;
  US = `tool/lib/usesstore.mjs`; UT = `service/src/usestable.mjs`; ROWS = `service/src/usesrows.mjs`;
  REFS = `tool/lib/notice/refs.mjs`; UF = `tool/lib/usesfile.mjs`; REL = `tool/lib/notice/related.mjs`

---

## 0. The five findings that matter most for a redesign

1. **On a tranche branch the `^` and `*` rows can no longer tell anyone, yet every run still reads them.** Since
   decision B of 12 Dec, `cleared = marked || may.has(user)` [read N:1061-1062], and a module not in `may` is dropped as
   untold [read N:1202]. So with `mayTell` given (every run on a tranche branch [read NY:502-528]), a place whose
   `mayRefer` is `^` or `*` reaches the test at N:1177 with `providersPlace` and `anyEarlier` both false for every module
   that can be told. Its only remaining effect is the printed count `placesOnly` [read N:1178, 1200, 1259]. These rows are
   191,819 of 509,181 store rows, 80.9 MB [measured, ALG:43-45]. [inferred, from the code; not run]
2. **The interface record of the before side is already in the store and notify does not use it.** notify sends each
   changed module's after-side record at every run [read NY:647-652, notices.mjs:198-201]; only `push`'s preflight reads
   records back [read preflight.mjs:163]. notify recomputes both sides' means from two full write-outs of the product
   [read NY:492-493, N:844-845].
3. **Who is told is a function of three things with different lifetimes**: the changed-item set (this merge only), the
   uses rows naming those items (tranche state, one module's set changes per merge [measured, ALG:124-125]), and the
   type checker's verdict on each candidate user (this merge x that user's code). Only the third is inherently
   expensive, and it is the owner's ruling (requirement R9 below).
4. **The reasons, not the told set, are what downstream needs in bulk**, and 99.5% of reasons were per-place
   "outside the standard" reasons [measured, WHY:48-50] that decision B has now mostly removed.
5. **The algorithm's precision rules are sound only because the uses set is complete** (D10 line 20). Every rule that
   tells fewer rests on that premise; a redesign may re-key and pre-compute, but may not drop any use kind from the data.

---

## 1. REQUIREMENTS: every rule that decides who is told

Columns: the rule; **source** (owner's ruling with quote, or implementation choice); **class**: S = needed for soundness
(never miss a real break, given the two premises of D7 line 93), P = precision (tells fewer), G = gate/scope.

### 1.1 The frame

**R1. One notice per changed module per merge; each told module once per notice.**
D7:95 "A merge sends one notice for each module whose files it changed (a conversion's merge sends none), and each notice
tells each module once, naming each changed item it uses and the places." [read]. Built: `changedModules` from
`git diff --name-only` and both module lists [read NY:115-122]; `mods` also takes a module that only a named/declared
meaning names [read NY:567]. Source: design text; the reading "from the two module lists and the changed file names
alone, before reading any code" is the owner's Decision D of 23 Nov [read READS:5-6, 30-32]. Class: G.

**R2. The governing rule (item 8).** Owner, 7 Dec 2026: "Decision: replace the 25 Nov retest rule. A user module is told
only when the part of a provider item it actually uses changed, as its uses data records it. Missed uses are fixed by
making uses data load-bearingly accurate (the coding standard, rigorous upkeep), not by telling extra modules; each case
where the reader cannot follow a use is studied and mitigated; and missed uses that slip through are caught gracefully
by tests or other means." [read WHO:172-176]. Class: P by intent; it also fixes the *direction* of every repair: never
widen who is told.

**R3. Users are found by lookup in uses sets; no user's code is read to find them.**
D10 rule 1 "Users are found by reading their uses sets." [read D10:26]; WHO item 1 "Who is told is a lookup of the
changed items in the later modules' uses files, directly or through a middle module that passes the item on"
[read WHO:7-8]; owner Decision C of 25 Nov [read WHO:124-126]. Exceptions in the code where a user's files ARE read:
(a) the type check (R9); (b) `transitiveReach` reads every module's files as text to bound `^` [read UF:341-358,
N:1042-1049]; (c) a module with no uses set is read as text [read N:1067-1092]; (d) `starExportAt` reads one line of a
user's file [read UF:431-439]. Class: G (a performance and correctness contract).

### 1.2 What a changed item is (the left side of the lookup)

**R4. Only stated types and bounds tell.** Owner, 26 Nov: "Decision: only a change of an item's stated types or bounds
tells; new errors, other values within the range, side effects and test prerequisites do not." [read WHO:147-148]. Then
"Decision: A" the same day: a started program's start arguments and output tell; a class instance and `this` tell; a
message's stated channel tells; a constant with no stated type tells; changed code under a standing type error does not
[read WHO:149-152]. Built in `compareItem` [read N:603-647]; the words are: kind changed, accepts more, cannot stand in,
hands back differently (also a message's channel), may now be missing, bound changed, plain data or instance changed,
the program it starts changed, now/no longer needs its object as this, type error in its code. Class: P (it cut changed
items 486 to 216 at the cost of 9 more misses, accepted by the owner [read WHO:153-154]).

**R5. Any difference in what is accepted is a change, accepting more included.** Owner, 25 Nov: "Decision: remove the
rule that accepting more tells no one; any change to what a provider accepts tells its users." [read WHO:135-136].
Built: `accepts more` / `cannot stand in` are words only [read N:11-12, 622-626]. Class: S (an added optional parameter
can change an existing hand-over). Later narrowed for precision by R9 and R14.

**R6. Identity is the type checker's, not the written form.** Where two written forms differ, the checker is asked
whether the two declarations are identical and mutually assignable; a part it finds the same is unchanged [read
N:164-172, 617-627]. A part over about 1 MB is taken to differ [read N:176-182]. Source: implementation choice (no
decision file names it). Class: P. Cost: one in-memory program over the module's interface files of both sides
[read N:254].

**R7. A removal, a bound line, a new type error in the item's code are changes that tell every user.**
D7:89 "A changed item is one whose stated types differ ..., whose marked bound lines differ, that is removed, whose code
has a new type error, that ARCH named, or that a pull request declared." [read]. Bound lines: owner's words in D10 rule 3
"If those words are changing, then there must be a reason why. It must be that that interface is changing, right?"
[read D10:28]. Removed: N:852. New type error: N:594, 645; an error gone is no change [read N:641-644]. Class: S.
Note [measured, WHY:136-138]: of 986 item reasons held, 729 were "type error in its code", which tells every user
unchecked; WHY flags it as possibly an artefact; commit 6d08832 on 12 Dec fixed one cause (the run's folder in the
checker's message). Whether the count fell is [unknown].

**R8. Named and declared changes of meaning add items; they never remove one.**
D7:76-77, 89 "ARCH names, and a job declares, a change no stated type or bound shows" [read]; WHO item 2 [read
WHO:33-34]. Built: `named` from the merged job block's `meaning` and the pull request's `process4-meaning` comment
[read NY:553-557]; merged into `changedItems` as `meaning changed`, `tells = true` [read N:860-869]. A named/declared
item is never put to the type check (`found !== 'means'` or `namedBy`) [read N:1229]. Class: S (the only route for a
change no type shows).

**R9. A change to stated types alone tells a user only where the user's own uses no longer type-check.**
Owner, 7 Dec: "Decision: B if we can legitimately expect that the new reasoning will be correct, otherwise A"
[read WHO:177-178]; PROCESS's reading recorded with it: for a stated type the verdict is the type checker's on the
user's own code; for a bound line no checker reads it, so every user stays told [read WHO:92-95]. Design: D7:89
"A changed stated type tells a user only where the user's own uses no longer type-check against it, as the type checker
finds at the places its uses set names; other changes tell every user of the item." Built in `typeChecks`
[read N:1227-1253], exactly:
- Applies to a reason whose item is TYPE_ONLY: every word in {accepts more, cannot stand in, hands back differently,
  may now be missing} and the message channel unchanged [read N:303, 857]; found by its means, not named or declared;
  not through a copy; no marked copy; at least one hit; every hit of a checked type with a file at every place
  [read N:1227-1231].
- Uses the checker does not judge keep the reason: mock, operation by name, table, file, marked copy, throw, catch
  [read N:392].
- `newTypeErrors(B, A, user)`: the user's files (code and tests) on the after side; each error after, less one with the
  same file, message and line text before; plus every expression standing where the checker takes any value (`takesAny`)
  whose type digest differs from the same position before, or any such expression in a file whose text changed
  [read N:549-591, 488-508].
- The reason stays if a fresh error stands at one of its places, else anywhere in a file holding one of its places,
  else if any fresh error stands in a file of the user that holds no place of any typed reason ("loose") [read
  N:1237-1246]; otherwise it is dropped and listed in `stillTypeChecks`. A checker that throws keeps every reason
  [read N:1236]. B5c line 14 states the same [read].
- Program: one per user per side: the user's files, what they import, and the side's `globalReach` files; the whole
  side where more than a quarter of files reach the global scope [read N:425-456].
Class: P. It is the largest cost (174-204 s a run [measured, ALG:218]) and the owner's ruling, so a redesign must keep
its verdict, but is free in how it computes it. "Unproven until built and measured on the proof with no new miss"
[read WHO:95]; the narrow-program proof is `test/notify-typecheck-proof.mjs` [read N:403].

**R10. The `same` record takes one item off.** Owner, 25 Nov (confirmed as a decision): "a job's record that a changed
item's domain and range are the same take that item off the notice so long as all other changes are still properly
factored into the decision of who to notify and who not to notify" [read WHO:140-141]. Design: D10:22 "The record takes
off only that item, and what takes in a change only through it: every other changed item, every item ARCH named or a
pull request declared, and point 3 tell as above." Built: `sameAs` from the meaning comment's `same`; sets
`tells = false` only on an item found by means and not named [read NY:560, N:872-875]. An item with `tells = false` is
not in `byModule`, so it also does not feed point 3's `heardOf` [read N:1004-1007, 1017]. Class: P, held by text
(a wrong record is a miss caught only by tests).

**R11. Describing is not changing; a new item tells no one.** WHO item 3 "An item's first means, at its conversion,
tells no one; nor does a new item." [read WHO:37-38]; D7:91. Built: `known`/`describedBy` (a part read as any value
before, stated narrower after, with the item's code unchanged or at a conversion) [read N:98-162]; a new item goes to
`fresh` [read N:853]. Class: P. Note: at notify the conversion branch of `describedBy` is dead: a conversion's merge
returns before any code is read [read NY:464-472], so `conversion` at NY:562 is always null there [inferred]; the
unchanged-code branch (`b.code === a.code`) is live.

**R12. A new item that changes what a used name resolves to (resolvesAnew).** D7:91 "unless it changes what a name
already used resolves to (two items of one name reaching a module through its re-exports); then that name's users are
told." [read]. B1b command 11 [read B1b:30 as numbered in the file]. Built [read N:923-958]:
- a fresh `op:`/`table:`-style name (`/^[a-z]+:/`): every use of that name of type `operation by name` or `table`
  whose provider is another module makes that other module's item changed (`<provider> now answers the same name`);
- a fresh plain name: every module that imports the provider's module object (`item '*'`, type `import`) at a line that
  is `export *` hands the provider on, hop by hop; each use of the name with that module as provider or as `route.via`
  makes the name, in that module, a changed item (`... now reaches it through a re-export`, `resolves: {via}`).
Source: design text; no owner decision quoted. Class: S. Cost consequence: a fresh `op:` name forces every module's
whole set to be read [read N:993-995, UR:458]; a fresh plain name is now read narrowly [read UR:597-617].
159 of 203 modules have their module object imported by some module [measured, ALG:89-91].

### 1.3 Point 1: uses of a changed item (the lookup proper)

**R13. Point 1.** D7:97 "each later module whose uses set names a changed item, or a member of a changed kind, by any
route, where the change reaches the part the use touches (part 2 §10)". Built [read N:1117-1155]:
- candidate users: every module later in module order than the changed module (`before`, N:1053);
- a use hits when `u.provider === m` and `matches(c.item, u.item)`: the same item, or `item.` / `item#` prefix
  [read N:682, 1133]; "by any route": a use recorded with `provider` = the original owner and `route.via` the middle
  module still has `provider === m`, so it is found whatever the route [read N:1133; the row form B2c:80-81];
- the reason's `route` is `direct` if any hit is direct, else the first hit's route [read N:1148].
Class: S for the lookup; the sub-rules below are P.

**R13a. Member-level reach.** Design D10:15 (verbatim): "A kind, handle kind or class whose means differ only in its
members (a class's are its instances'). A member added reaches the uses of the whole value, building one's own among
them; one removed, changed or made optional reaches those and the reads of that member, and a handle kind's method
changed also reaches the whole handle's uses. A member whose kind differs only inside another kind that changed only in
its members reaches only the whole value's uses. A use that only names the kind, or holds the value under a local name,
is reached through that name's uses. Any other change (what kind it is, a class's constructor, an index or call
signature, a bound line, any part of its means besides its members) reaches every use." Owner basis: R2 ("the part ...
it actually uses") and WHO item 8 "where the file records the whole value as used, any change to it is such a change"
[read WHO:63-64]. Built:
- `memberChanges` returns {added, removed, changed, optional} or null when the change is not member by member
  [read N:698-730]; `through` = changed members whose difference is only inside another member-level kind, moved out of
  `changed` [read N:887-888];
- `reaches(c, u)` [read N:771-783]: use of the item itself: `value: none` -> not reached; `member` -> only if that
  member is removed, changed or made optional (an added member never reaches a member read); `whole` / `handed back` /
  no `value` -> reached. Use of a member item (`Kind.x`, `Class#m`): reached only if that member is hit; a class's
  static members (`.`) are items of their own and are not reached through the class;
- a handle kind's member item changed: also hits uses of the handle item itself unless `value: none`, and a `member`
  use only of that member [read N:894-897, 1134].
Class: P. Depends on the row fields `value` and `member`; a row without `value` reads as whole [read B2c:89, N:775].

**R13b. An item whose means differ only inside member-level kinds is told through them.** D10:16 [read]. Built:
`onlyInside` sets `c.through`; a use of a CALLED type (call, operation by name, receive, import, type named, re-export)
is then not a hit, provided the user's set carries `value` marks at all (`marks`) [read N:685, 755-762, 898-905, 1113,
1133]. Class: P. Cost consequence: narrow reads must read a module whole where its rows cannot show whether the set
carries marks [read UR:690-697].

**R13c. A change of meaning alone is not told to a module that only passes the value on (passedOn).** D10:17 (verbatim):
"A change of meaning alone, its means unchanged, does not reach a module whose every use of the item only names it or
hands it back from its own interface, at least one handing it back and none a marked copy, where a later module that
gets the value through it is told ... This is decided from the last module to the first, and a module whose later
receivers are all left untold stays told." Built [read N:796-821]: only for items with `found !== 'means'` and words
exactly `['meaning changed']`; needs, across all told users, each reason's hits with `value` and `route.via`. Source:
design text; no owner decision quoted. Class: P. It is the one rule that is global over the told set (decided across
users in reverse module order), so it cannot be evaluated per user in isolation.

**R13d. takesIn makes no item changed.** WHO item 2 "... are listed but tell no one, nor does one taken in from a
provider" [read WHO:31-32]; B5c "a provider's error or channel a middle module's item takes in (`takesIn`) makes no item
changed" [read B5c:14]; D7:86 "Only the stated types taken in tell". Owner, 9 Dec: "Decision: stop storing takes-in
records" [read RECS:24 as numbered in that file]. Built: no notify code reads `takesIn` (grep: only `usescmd.mjs`
printing, `means.mjs` computing, `storeForm` dropping) [read US:148-151]. A provider's *type* taken in tells through the
route form of R13 (the use is recorded against the original provider). Class: P (a decided non-rule). It was 61,377 of
one module's 83,266 rows [read RECS:7-8].

### 1.4 Point 2: copies and relabels

**R14a. Marked copies.** D7:98 "each module that holds a marked copy of a changed item"; B2c S13 "A marked copy is a use
of its item." [read B2c:25]. Built: `copies` entries with `provider === m` and `matches(c.item, x.item)` [read N:1135];
also uses of type `marked copy` are ordinary hits. A reason with a marked copy is never dropped by the type check
[read N:1229]. Class: S.

**R14b. Relabelled kinds.** D7:98 "or reads a kind relabelled from one". Built: every S4 `outside` place carrying
`item` and `relabels {provider, item}` in any module builds `relabelled[module|kind]` [read N:1027-1037]; a user with no
direct hit and no copy, that uses a kind of an earlier module which relabels the changed item (either direction of
`matches`), is told with `route {via}` and `copy` [read N:1137-1146]. Not put to the type check (`r.copy`). Class: S.
Data consequence: the relabel table is global (all modules' S4 rows), a tranche-state input.

### 1.5 Point 3: places outside the standard, order faults, mocks, modules with no uses set

**R15. Point 3, as now ruled.** D7:99 (verbatim): "where an item of the provider changed, unless it only asks less of
what it took (a kind widened in place, a member dropped): each later module with a place outside the standard that names
the provider or, until its conversion has cleared its places, may refer to it; and each earlier module with an order
fault naming it, read from its uses set. A place reading the provider's files by path, or starting its program, hears of
any change to its files. A test that replaces or mocks a member of the provider is told only where that member's
interface changed (point 1)." The decisions behind each clause:

- **R15a. Only on an interface change.** Owner, 7 Dec: "Decision: point 3 only on an interface change." [read
  WHO:194-195]. Built: `if (!heardOf(m).length && !CONTENT_RULES.has(o.rule)) continue` [read N:1171]. Class: P
  (needless tells 255 to 208 on the converted proof with no new miss [read WHO:191-193]).
- **R15b. S5 and S6 places hear of any change to the files.** WHO item 1 "save a place reading its files by path or
  starting its program (7 December 2026)" [read WHO:10-11]. Built: `CONTENT_RULES = {S5, S6}` [read N:66]. For the
  provider itself this needs `hearsAny` = `filesChanged` [read N:1023, 1165]. Class: S (the place depends on file
  content, not interface). This is the one case where a merge with no changed item still tells
  ("tells only point 3's S5 and S6 places", D10:22).
- **R15c. A change that only asks less tells no place and no order fault.** Owner, 10 Dec: "Decision: a change that only
  accepts more tells no one through places outside the standard" [read WHO:206-207]; built narrower than his words,
  never wider: exempt only where every changed item's words are `accepts more` alone and `widensInPlace` held
  [read WHO:207-211, N:338-385, 1017]. Class: P, with a soundness argument written at N:316-337.
- **R15d. A place that names the provider tells; one that names none (`^`, `*`) tells only until cleared.**
  D10 rule 2 [read D10:27]. Owner, 7 Dec: "Decision: 2-C, with each module's places cleared during its conversion, using
  workers." and "Decision: 2-C phased per module." [read WHO:182-186]; owner, 12 Dec: "Decision: B" (a module counts as
  cleared once its conversion has merged, whenever that was) [read WHO:197-201]. Built: N:1058-1062, 1172-1183;
  `placeMayRefer`: an R14 place refers to no module unless it waits on `ARCH: the facility list`; no `mayRefer` reads as
  `*` [read UF:102]. Class: before clearing S (15 real breaks had only this route on the unconverted proof
  [read WHO:184-186]); after clearing, a deliberate, owner-accepted hole ("a break through it ... is caught by tests
  already run", D10:27).
- **R15e. Order faults.** "each earlier module with an order fault naming it, read from its uses set" (D7:99). Built:
  `faultable` = every changed module other than the user, any position; an entry names the module by `provider`,
  `module` or `mayRefer`; only on an interface change and not accepts-more-only [read N:1055, 1189-1198]. Class: S.
  In practice empty: no order-fault row named any of ten providers [measured, WHY:44-45].
- **R15f. Mocks.** "the owner's Group 1-6 fold, G2" per the code comment [read N:1100-1102]; D7:99 last sentence. Built:
  a `mock` use whose item matches a changed (telling) item gives a reason `mock: <items>` with `found: 'any change'`
  [read N:1103-1111]; the same use is also an ordinary hit, and being UNCHECKED keeps the item reason from being dropped
  [read N:392, 1133]. Class: P relative to the older "any change to files" rule; S for the mocked member itself.
  The decision file does not quote the owner on G2 [unknown where the marked words are recorded].
- **R15g. A module with no uses set** hears of any change to an earlier module it imports (text read), and of every
  earlier module where its reach cannot be read [read N:1067-1092; WHO:11]. Class: S historically; on a tranche branch
  it is unreachable in practice: such a module is unconverted and so untold (R17) [inferred].

### 1.6 Gates that remove told modules

**R16. A conversion's merge tells no one, and clears what waited for its module.** Owner, 26 Nov: "Decision: a
conversion's merge tells no one." [read WHO:164-166]; WHO item 6. Built: returns before reading code [read NY:464-472];
`clearNotices` removes waiting notices of that module from merges before the conversion's merge time [read NY:863-900].
Class: P by decision (an accidental behaviour change is left to the provider's tests and the walks).

**R17. mayTell: before its conversion merges a module is told of nothing.** Owner, 27 Nov: "Decision: A, G1, G2, H, J,
N" [read WHO:167-169]; WHO item 6 "Before its conversion merges, a module is told of nothing, by any point". Built:
`mayTell` = modules whose store build state is not `needs-conversion` [read NY:515-518]; applied at N:1202 and again in
`settle` for a module the store does not declare [read NY:532-544]. Class: G. 201 of 203 civicsmith modules are
converted [measured, WHY:54].

**R18. cleared.** See R15d. Two sources of truth today: the set header's `cleared: true` (written only by a conversion's
push, kept once set [read usescmd.mjs:216-218, 301-303, 373]) and `mayTell` membership. After decision B the header mark
is redundant wherever `mayTell` is given [inferred from N:1061-1062].

**R19. The whole-tests exception.** D10:18 "A merge does not tell a module whose code or tests it changed where its test
record ran that module's whole tests on the merged result (a mechanical edit, or another pull request ARCH's session
tests; section 9)." Built: the merged pull request's test record is a pass of scope `whole module`, names the module,
and its commit differs from the merge commit in uses files at most [read NY:618-632]. Class: P, sound by construction.
It needs per-merge data (ALG:233-234 notes this is why batching merges is unsound).

**R20. A package or host version tells no one.** WHO item 7 [read WHO:57-60]. Built: nothing is read [read NY:563-565].
Class: P by decision.

**R21. No repeats.** REACH point 4 [read REACH:20-21 as numbered there]. Built in `notifyRun` from the store's
`noticeHeads` (answered; carried by an ended job that answered it) [read NY:761-781]. Class: G (idempotence of re-runs).

**R22. The store reads users at their current set.** B5c:14 "In store mode a user is read at its current set: a merge's
two sides are kept only for the modules it replaced, until its notify ends." [read]; [read UR:418-424]. Consequence: a
late run looks up against the tip's uses while the type check reads code at the merge's two commits [read ALG:57-60].
Class: implementation choice with a design sentence; soundness argument is that a use added after the merge is tested by
its own job on the merged result [inferred].

### 1.7 Summary: soundness set versus precision set

- **Must hold for soundness:** R5, R7, R8, R12, R13 (the base lookup, all routes), R14a, R14b, R15b, R15d for places
  that *name* the provider, R15e, the mocked-member half of R15f, and the completeness of the uses set itself.
- **Precision only (each may be recomputed differently, but its verdict is the owner's or the design's):** R4, R6, R9,
  R10, R11, R13a, R13b, R13c, R15a, R15c, R19.
- **Gates:** R1, R16, R17, R18, R20, R21.

---

## 2. THE DATA MODEL as built

### 2.1 The uses set (one per module)

Form [read B2c:73-93; UF:70]: `{ module, written {commit, tool}, providers [], uses [], outside [], orderFaults [],
copies [], packages [], takesIn [], cleared? }`. Written by the tool from the module's code and tests, never by hand but
for `copies` [read D10:11].

| List | One entry is | Fields | Entry key in the writer |
|---|---|---|---|
| `uses` | one (provider, item, type, route, value, member), with every place | `provider, item, itemKind, type, route ('direct' or {via, item}), standard, value?, member?, where [{file, side, line, in or test}]` | `module|item|type|route|value|member` [read REFS:518-520] |
| `outside` | **one place** outside the standard | `rule, file, side, line, what, item?, relabels? {provider, item}, mayRefer [], waitsOn, tests []` | `rule|file|line|what` [read REFS:536, 548] |
| `orderFaults` | one reference to a later module at one place | `provider, item, itemKind, type, file, line, ...` | `module|item|type|file|line|test` [read REFS:513-515] |
| `copies` | one hand-written JSON copy | `provider, item, file, pointer` | from `<module>.copies.json` [read B2c:92] |
| `packages` | one facility used | `package, facility` | not read by notify |
| `takesIn` | one provider part an own item takes in | `item, provider, providerItem, part` | not stored (RECS) |

`type` is one of 22 words [read B2c:89]; `mock` uses become row kind `mock` [read ROWS:56]. `value` is `member`,
`whole`, `handed back`, `none`; absent reads as `whole`.

What notify reads of a set: `uses`, `outside`, `orderFaults`, `copies`, `cleared` only [read N:76-87]. From a use:
`provider, item, type, route, value, member, where`. From an outside place: `rule, mayRefer, waitsOn (R14 only), item,
relabels, file, line, tests`.

### 2.2 How the store keeps it

Event-sourced: `uses.slice` / `uses.set` events (whole or as a change against a base set), folded into SQL tables that
are a function of the log [read UT:1-10]. Tables [read UT:43-59]:

| Table | Columns | Indexes |
|---|---|---|
| `uses_rows` | `id` (autoincrement), `module, sid, slice, kind, data` (the row's JSON) | `(module, sid, slice)`, `(module, sid, id)` |
| `uses_names` | `row, module, sid, name, item` | `(name, item)`, `(name, row, module, sid, item)`, `(module, sid)` |
| `uses_heads` | `module, sid, head` (the header JSON) | PK `(module, sid)` |
| `uses_current` | `module` PK, `sid` | - |
| `uses_gone` | `module, sid, slice, rid` | `(module, sid, slice)` |
| `uses_meta` | form, seq, rebuilding, state | - |

A row is `{k, i, v}` (kind, place in its list, the entry), cut into parts `{p, n, f}` when over 16 KB [read ROWS:16,
42-63]. `uses_names` holds, for each row, the modules it names [read ROWS:98-122]:
- use/mock: `(provider, item)` and `(route.via, route.item)`;
- copy: `(provider, item)`; order-fault: `(provider, item)`, `module`, each `mayRefer`;
- **outside: each `mayRefer` entry as written, `^` and `*` included, or `*` where none is written**, and
  `(relabels.provider, relabels.item)`.

Sets kept per module: the current set, each open branch's set, and each merge's before and after set until that merge's
`notify.done` [read UT:20-27, reducer.mjs:128-130, 1264-1269]. A set id is a content hash [read US:72-73, 209].

Queries [read UT:578-603, 653-698]:
- `GET /uses/rows?names=&kinds=&items=&under=&hands=&cap=&after=`: rows of **current sets only** naming any of up to 40
  names; `under` = the item or anything under it by byte-range on `uses_names.item`; one indexed stream per name merged
  by row id, texts fetched 64 at a time; pages of at most 8 MB.
- `GET /uses/module?modules=&branch=|pr=&side=&after=&cap=&ids=&whole=`: a module's own rows on a named side.
- `GET /uses`: the index (each module's current set id, row count, `past`, `branch`, caps); 149 KB [measured, ALG:132].

Sizes on civicsmith: 509,181 rows in 203 current sets, of which 191,819 name `*` or `^` [measured, ALG:43-45];
`uses_names` about 2.5 M before takes-in was dropped [read UT:292].

### 2.3 What a `^` row and a `*` row are

- A **`*` row** is an `outside` row whose `mayRefer` is `['*']` (or absent): "may refer to every earlier module". The
  writer keeps `*` only where the place's mechanism is an import or require it cannot resolve
  (`unresolvedImport: true`) [read REFS:133-135, 539, 1703-1704].
- A **`^` row** is an `outside` row whose `mayRefer` contains `'^'` (PROVIDERS): "the tool cannot name the module, but
  the place can only reach this module's own transitive providers" [read UF:89-93, REFS:526-540]. Any `place()` call
  that passes `[ANY]` (the default for every rule but R14) and is not an unresolved import is written `^`
  [read REFS:533, 539-540]. A row may hold `^` together with named modules [read REFS:548].
- **Who writes them:** `refs.mjs` `place()`, during the reading of the module's own code and tests at `push`, `uses`,
  and at a merge for stale modules [read REFS:533-549; usescmd.mjs:194-222, 322-374].
- **When they are resolved:** at who-is-told, against `transitiveReach(tree, user)` computed from the product's files
  at the merge's two sides [read N:1042-1049, 1116; UF:341-358], "so it never goes stale in the file" [read UF:91-92].
  `transitiveReach` closes `reachedModules` (imports, plus any written-out literal that resolves to a path inside
  another module, plus by-path calls) over the import graph by reading file text [read UF:304-358]. On civicsmith the
  reach covered every later unmarked module in 9 of 9 notices [measured, WHY:62-67]; why is [unknown] (WHY suggests the
  path-literal matching or fixtures).
- **Why one row per place:** the `outside` list has one entry per place (key `rule|file|line|what`) because each place
  is something a conversion job must clear and each carries its own `what`, `waitsOn` and `tests`; the row form maps one
  list entry to one row [read REFS:536; ROWS:55-60]. By rule the bulk is R1 "an expression whose type is or holds `any`"
  (181,306 of 261,010 reasons), S4 50,217; 83% in test files [measured, WHY:51-52]. Each row averages about 420 bytes
  (80.9 MB / 191,819) [inferred from ALG:43-44].
- **Who reads them:** every notify run (`anyPlaces` through the machine cache, or the question
  `names=*,^&kinds=outside`) [read UR:338-382, 654-661; US:337-343]; `check` and `uses` for the job's own module; the
  preflight counts them as `wild` [read preflight.mjs:93].

### 2.4 What would be needed to replace `^`/`*` rows with something keyed by provider

For **who is told**, the per-place rows carry no more than this per user module [inferred from N:1166-1184]:
1. does the user hold at least one `*` place (and is any of rule S5/S6); 
2. does it hold at least one `^` place (and is any of rule S5/S6), the non-S5/S6 ones needing `heardOf` non-empty;
3. is the user cleared (header mark, or converted);
4. the user's transitive reach (a function of the code at the tip, not of uses data);
5. the user's position in module order.
With these, "provider P changed -> which users hear through an unnamed place" is the set
`{u later than P, not cleared, (has * ) or (has ^ and P in reach(u))}`, i.e. an inverted map `P -> [u]` that changes
only when a user's set or the import graph changes. After decision B, on a tranche branch that set is empty for every
tellable module (finding 1).

For **reasons**, today each told place becomes its own reason carrying `outside: "<rule> <file>:<line>"` and one place
with its tests [read N:1181-1183], and `related` picks test files from those places [read REL:214-218]. A provider-keyed
summary would therefore still need, for a told user only, the list of its unnamed places (file, line, tests), which can
be read lazily from that user's own set (it is one module's rows, not 195 modules').

Places that **name** a module are already keyed by provider in `uses_names` and are few (349 of 261,010 reasons
[measured, WHY:49-50]).

---

## 3. THE PIPELINE as built at HEAD

`notifyCmd` -> `notifyRun` -> `mergeNotices` (compute, writes nothing) -> writes [read NY:662-681, 733-859, 453-642].

| # | Phase (timer name) | What it does | Where | True dependency | Measured cost |
|---|---|---|---|---|---|
| 1 | the pull request and its comments | `getPR`, comments of the merged pull request: job block (`kind`, `meaning`), meaning comment (`meaning`, `same`), test record | NY:734, 461-463, 549-562, 618 | this merge | 2 requests |
| 2 | conversion short-cut | `kind === 'conversion'`: tell no one; clear waiting notices of the module | NY:464-472, 738-742 | this merge + waiting work | - |
| 3 | both sides written out | `git archive` + `tar` of the whole product at the first parent and at the merge commit; `loadTree` twice | NY:41-50, 492-496 | product size; after(N) = before(N+1), not reused | 18 s [ALG:158] |
| 4 | the tranche's pull requests | `GET /build-states?open_job=on` -> `mayTell`, `isConverted`, open jobs | NY:502-518 | tranche state | 1 request |
| 5 | the changed modules found | `git diff --name-only`; module owners by both module lists | NY:115-122, 566-567 | this merge | small |
| 6 | the changed items found | reader child (`notices.mjs --staged`): `changedItems` for each changed module: `moduleMeans` on both sides, `compareItem`, `makeSame`, member-level marks; writes `facts` {telling, handles, through, fresh} | NY:196-230; notices.mjs:161-171; N:843-907 | this merge (the changed module's code and its providers' stated types on both sides) | 12-55 s [ALG:150] |
| 7 | the rows naming the changed modules | `storeSides`: index read; then `narrowSides`: (a) the merge's replaced sets whole, both sides; (b) rows under the telling items and handles (`under`, `items`); (c) star-export hops for fresh plain names; (d) outside and order-fault rows naming the changed modules; (e) **all `*`/`^` rows** via cache; (f) relabelled kinds' uses; (g) `cleared` headers; fallback: whole sets of every selected module | UR:405-485, 554-728 | (a) this merge; (b)-(g) tranche state filtered by this merge's items | narrow: 250 KB for items, 80.9 MB for `*`/`^` uncached [ALG:68-76]; fallback 660 MB, 140 s [ALG:13-14] |
| 8 | the uses read | rows written into both side folders as partial uses files (`narrowFile`) | UR:710-722 | derived | - |
| 9 | the reader (lookup) | same child continues: `notice()` per changed module: `resolvesAnew`, relabel table, the per-user loop over **all modules in order** (reads each user's two files), reasons | N:984-1204 | tranche state x this merge | "uses sets parsed" 30 s on fallback [ALG:114] |
| 10 | the reader (type check) | `typeChecks` per user with typed reasons: programs on both sides | N:1206-1211, 1232-1253 | this merge x each candidate user's code at both commits | 174-204 s; 3.3 s a module a side [ALG:176, 218] |
| 11 | passedOn, summary, interface record | meaning-only hand-on rule; `interfaceRecord` of the after side per changed module | N:1212-1214; notices.mjs:198-201 | this merge | small |
| 12 | settle; whole-tests exception | unconverted modules moved to untold; modules the merge changed and whole-tested spared | NY:532-544, 606-636 | tranche state; this merge's test record | small |
| 13 | who is told settled, the folders removed | `rm -r` of both sides | NY:638-639 | none | about 10 s [ALG:158] |
| 14 | no repeats | `noticeHeads`: answered, or held by an ended job that answered | NY:761-781 | store state | requests |
| 15 | the ready jobs answered | for a told module whose open job is `ready-to-merge`: related tests on its head merged into the tip; a pass answers in the store | NY:789-796; noticeanswer.mjs | this merge's reasons + job head + tip | within `P4_ANSWER_BUDGET_MS` |
| 16 | the reasons sent to the store | `notice.reasons` pieces per (pr, provider, module), one spawned node per POST | NY:797-814; noticestore.mjs:175 | told set | 45 s for 128 requests [ALG:162] |
| 17 | open jobs told | `notice.carried {job, module, notices:[pointer], seq}` | NY:369-410 | open jobs | requests |
| 18 | waiting work | entries `{module, kind:'notice', from, merged, store, reasons, digest, untried}` | NY:826-857 | told with no open job | 1 record rewrite |
| 19 | the store's events | `notice.arrived {module, provider, pr, items, places}` for told modules not waiting untried; `notify.done {pr}`; `iface.record` per changed module | NY:753; jobevents.mjs:427-472; NY:647-652 | told set | requests |

A whole run: 257-527 s on 0188057, the type check a third to a half [measured, STRAT:16-17]; 491 s for 2387
[measured, ALG:292].

Not depending on this merge, yet redone every run [read ALG:41-55, and the code cited there]: the `*`/`^` rows (now
cached per machine by set id, `usescache.mjs`); every user's "before" type-check result; `globalReach` reading every
file of each side [read N:425-437]; `transitiveReach` reading every reachable module's text [read N:1042-1049]; the
relabel table over all modules [read N:1027-1037]; library and host descriptions parsed; the per-user loop visits every
module in order even when it has no row [read N:1052-1057].

### 3.1 Outputs and every consumer of the reasons

A reason is one of [read N:1081, 1089-1091, 1107-1109, 1128, 1140-1142, 1149-1152, 1181-1183, 1195-1196]:
- **item reason:** `{module (provider), item, found, namedBy?, changes [], why, route, members?, copy?, places [<=6 +
  "and N more"], before/after | cut, typeError?}`;
- **any-change reason:** `{module, items? (first such reason per changed module only), found:'any change', changes:[],
  why, places, and one of: outside:"<rule> <file>:<line>", orderFault, mock:"<items>", noUsesFile}`;
- **guards** written by other code: `{module, whole: <text>}` [read noticestore.mjs:281].

| Consumer | Reads | Where |
|---|---|---|
| Related-tests pick (`p4 test`, `related <pr>`, the sweep, the ready-job answer) | `whole`, `noUsesFile`, `item`, `outside`, `orderFault`, `mock`, `module`, `places`. For an item reason it **re-reads the places from the told module's own current uses set** (`provider === u.module`, item under `u.item`) and uses the reason's `places` only where that finds none. For reasons with no item it uses `places` (first six). | REL:105-111, 210-219; noticeanswer.mjs:155 |
| The store's reasons sets | the reasons array as opaque text; its **sha256 is the set's identity** (`digest`), which pointers in job blocks and waiting work name; a different digest on a re-run raises an open job's notice count | noticestore.mjs:65-75, 175-198; NY:384-391 |
| `notice.arrived` body (store history, `GET /told`, `p4 interface`) | `item` and `items` of all reasons (first 50), `places` (first 50) | jobevents.mjs:427-433; history.mjs:132-137; interface.mjs:253 |
| The job (a told job's Claude session) | each reason printed whole by `open` (first pieces) and `related --reasons`: `why`, `changes`, `before`/`after`, `members`, `typeError`, `places` | noticestore.mjs:389-408; NY:927-931 |
| notify's printout for ARCH | `noticeTextLines`: changed items once; per told module its item reasons and the first 20 any-change reasons | N:1285-1308 |
| `uses verify --reads` | told modules and every reason, compared two ways | usesverify.mjs:87-90 |
| GitHub form (no store) | reasons in job blocks / notice comments, cut by `fitReason`, `jobBlockBodies` | NY:267-344, 831-836 |
| Waiting-work record | pointer only: `{from, merged, store, reasons (count), digest, untried}` | NY:828 |

Other outputs: `report.untold`, `placesOnly`, `stillTypeChecks`, `usesWhole`, `summary` (printout and control flow only)
[read N:989-995, 1200-1202, 1249-1250]; `records` (interface records) [read NY:604].

What a redesign must therefore still produce: (1) the told set per (merge, provider); (2) per told module, a reasons
list whose item reasons name `module`+`item` (enough for the related pick, which re-derives places) and whose no-item
reasons carry `places`; (3) the human fields (`why`, `changes`, before/after, `typeError`); (4) a stable digest for an
unchanged reasons list, or a migration for the pointers that name digests; (5) `notice.arrived`, `notify.done`,
waiting-work entries, `notice.carried` with a monotone `seq` per job (writes must stay in merge order [read
ALG:251-260]).

---

## 4. WHERE INTERFACE FACTS ARE COMPUTED TODAY

**What the facts are.** `moduleMeans(tree, module)` -> each item's means `{kind, accepts, handsBack, optional, value,
message, bounds, instances, program, needsThis, typeErrors, code, throws, channels, writesArguments}` plus `takesIn`
[read means.mjs:1022-1114; N:273-285]. It needs the module's files, its providers' stated types (expanded through), and
a TypeScript program.

**The interface record** (`notice/iface.mjs`): the 13 fields `compareItem`, `memberChanges` and `onlyInside` read,
with every kind declared in another module written by reference `{k:'named', name}`, a provider's bound lines by
reference, type errors as 12-hex digests [read iface.mjs:1-18, 55-112]. Keyed in the store by
`(module, digest of the module's own files, means_version, reader)`; the store keeps the newest two per module
[read ifacestore.mjs:55-78, 87-95; service/src/iface.mjs:15, 32-41]. A record over 200 KB is not sent
[read ifacestore.mjs:15, 105-108]. Design basis: D10 rule 6 [read D10:31].

| When | Who | What is computed | Kept? |
|---|---|---|---|
| each `push` of a job (and `uses <module>`) | `usescmd.mjs` `usesReading` / `writeUsesFiles` | the uses set from code (`refs.mjs`), `moduleMeans` of the job's module at the head (for `takesIn`), and the head's interface record | the uses set -> store as the branch's set; the record only in memory for the preflight (`keep.record`) [read usescmd.mjs:67, 160-161, 204] |
| each `push`, preflight | `preflight.mjs` | tip's record: from the store if `(digest, means_version, reader)` match, else **whole product written out at the tip** and `moduleMeans`; then `compareRecords` (notify's own `compareItem`, `memberChanges`) and `wouldTell` over `GET /uses/rows?names=<module>` | tip record sent to the store when computed; the comparison is printed only [read preflight.mjs:1-17, 44-54, 131-170] |
| each `p4 test` | `jobevents.mjs` | the branch's uses set re-sent if changed | store |
| the `merge` command | `sendMergedUses` | `uses.merged` makes the branch's sets current; stale or set-less modules re-read from code at the merge commit | store [read usescmd.mjs:322-374] |
| each `notify <pr>` | reader child | **both sides' means from scratch** from two whole write-outs; changed items; after-side record | after-side record -> store [read NY:647-652] |
| `notify` type check | reader child | a program per candidate user per side | nothing |

**Recomputed needlessly [inferred, from the table]:**
1. *The before side at notify.* For a module whose last merge ran notify, its record at the first parent is in the store
   under the digest of its files; `moduleDigests` can compute that digest from git without writing anything out
   [read ifacestore.mjs:49-78]. notify never asks.
2. *The after side at notify.* The job's last push computed the head's record. Where the merge commit's files of the
   module equal the head's (same digest), it is the same record. It is not kept past the push.
3. *The changed-item comparison itself.* The preflight has already run `compareItem` on (tip record, head record).
   It differs from notify's comparison in three stated ways [read preflight.mjs:13-17]: it does not ask the checker
   whether two differing forms are the same (R6), so it can find more changed items, never fewer; it does not type-check
   users (R9); a type error at the head may come from a provider's change since the tip record (owner's ruling (2),
   9 Dec [read iface.mjs:7-9]).
4. *Both write-outs* when nothing but the changed module's own files is needed for step 6.
5. *The user's before-side check.* It depends only on the user's files and imports at the first parent.

**Limits on using records in place of code at notify [read unless marked]:**
- records hold provider kinds by reference; notify's `compareItem` runs on fully expanded forms. For a merge that
  changes module M only, the providers' kinds are equal on both sides, so by-reference comparison finds the same
  differences in M's own facts [inferred]. Where one merge changes P and M, expansion makes M's items that embed P's
  changed kind changed in M too; by reference they are not, and those users are reached by the route form of R13
  [inferred; not proven];
- `makeSame` needs both sides' declarations in one program (N:192-270): records cannot answer it. Without it the result
  is a superset of changed items (sound, less precise);
- "type error in its code" depends on providers' code as well as the module's own (iface.mjs:7-9);
- a record is valid only for one `means_version` and reader (iface.mjs:11-14); any change to the ten MEANS_FILES makes
  every record stale;
- `named`, `declared` and `same` come from the pull request, not the code, and are per merge.

---

## 5. HARD CONSTRAINTS, AND RULES THAT ARE PURE COST

### 5.1 Constraints a redesign must not break

1. **The told set and every reason must equal today's on recorded merges**, or each difference must be put to the owner
   as a change of rule. The proofs in place: `test/notice-proof.test.mjs` (replays through `notice()`),
   `test/notify-reads.test.mjs` (narrow against whole), `test/notify-typecheck-proof.mjs`, `test/notify-reader.test.mjs`,
   `p4 uses verify --reads --merges <n>` [read ALG:363-368, 387-389, 405-410].
2. **Never widen who is told to cover a miss** (R2, owner's words). A redesign that is cheaper by telling a superset
   (for example dropping the type check) changes a design sentence and is the owner's to decide [read ALG:272-279].
3. **Never narrow below the soundness set of 1.7.** In particular: all routes of a use (provider recorded as the
   original owner), marked copies, relabels, mocks of a changed member, named places, S5/S6 places on any file change,
   resolvesAnew.
4. **Per-merge identity.** A notice is keyed by (merged pull request, provider, module) in the reasons sets, pointers,
   waiting work, `GET /told`, `notify.done`, and `clearNotices` by merge time; net-change batching across merges is
   unsound for open jobs, for the whole-tests exception, for conversions and for type-check attribution
   [read ALG:225-241].
5. **Writes in merge order**: `notice.carried` `seq` is the job's count plus one; a conversion clears only notices of
   earlier merges; no-repeats and open-job state are read at write time [read ALG:251-260; NY:396-397, 863-884].
6. **A conversion's merge reads no code and tells no one** (R16); **an unconverted module is told of nothing** (R17).
7. **The uses set is rewritten only when its module's own code or tests change** (or a module-list move), never because
   the tool version or facility list changed; every tool version reads older sets as written; a missing field reads as
   before (no `value`: whole; no `mayRefer`: `*`) [read WHO:155-160; B2c:93]. Any provider-keyed index must be derivable
   from existing sets without re-reading 203 modules' code, or be built incrementally at push.
8. **The store is the only home of uses data** (store mode); a store that cannot be read stops the command, with no
   fallback to files [read UR:11-16, 103-107]. The Durable Object's limits are real: 128 MB memory, 30 s CPU, 100 bound
   values a statement, 256 KB an event, 8 MB a page [read UT:128-129, 434-442, 586; ROWS:18-19].
9. **Both sides of a comparison come from one tool-and-reader version** (D10 rule 6).
10. **A reading that does not fit memory tells nobody, says the notice is owed, exits 1** [read READS:13-15; NY:178-180].
11. **The reasons' consumers of section 3.1**, the reasons digest among them.
12. **Interface records are a cache, never a build fact**: a record the store lacks or refuses is a note, not a failure
    (PROCESS's ruling (3), 9 Dec) [read ifacestore.mjs:4-5].

### 5.2 Rules and steps that are cost with no measured benefit

| Item | Cost | Benefit measured | Basis |
|---|---|---|---|
| Reading, caching and filtering the `*`/`^` rows on a tranche branch | 191,819 rows, 80.9 MB, 39 requests uncached; a cache layer (`usescache.mjs`); the `cleared` header reads | none since decision B: they tell no tellable module | inferred from N:1061-1062, 1175-1179, 1202 |
| `transitiveReach` (reads every reachable module's files as text, both sides) | file reads of most of the product | only bounds `^`; same as above | N:1042-1049, 1116; UR:452 |
| One store row per unnamed place | 38% of all rows; every push of a module re-sends its changed ones | needed by the job's conversion work and `check`, not by who-is-told | ALG:43-45; section 2.4 |
| The header mark `cleared` beside `mayTell` | three code paths that carry it (usescmd.mjs:216-218, 301-303, 373), a read per module in the narrow path (UR:698-709) | redundant where `mayTell` is given | inferred |
| The no-uses-set branch of `notice()` and its text readers (`reachedModules`, `reExportsReached`), and the `extra`/`hands` hop reads | code and store questions | unreachable for a tellable module on a tranche branch | inferred from N:1067-1092, 1202; UR:454-455, 675-688 |
| Order faults | rows asked every run | 0 rows named any of ten providers | WHY:44-45 (measured) |
| Recomputing the before-side means and writing out both whole products | 12-55 s + 18 s + 10 s | none over a stored record, save R6's checker question and type errors | section 4 |
| The before side of each user's type check | half of 174-204 s | none over a result kept by content | ALG:205-209 (hit rate unknown) |
| `passedOn` | negligible time, but forces a global pass and `route`/`value` in every hit | no measurement found of a single telling it removed | unknown |
| Per-place any-change reasons | 99.5% of 262,270 reasons; 684 MB sent in one run before the 12 Dec fix | the related pick reads only six places of each | WHY:48-50; COST:8-9 |
| The notice step as a whole, in a backlog | 7-15 h for 100 merges | 75% of decided tellings found nothing; at most 9 of 695 could be a real break; point 1 found nothing as often as point 3 (81%) | STRAT:26-32; WHY:97, 107-109, 121 |

### 5.3 Open questions this paper could not settle

- Whether "type error in its code" (729 of 986 item reasons) is still dominant after commit 6d08832 [unknown]. If it is,
  most item reasons bypass the type check and tell every user.
- Why `transitiveReach` covers the whole product on civicsmith [unknown; WHY:66-67].
- The hit rate of a stored before-side record and of a content-keyed type-check result on real merges [unknown;
  ALG:420].
- Whether by-reference comparison (records) equals expanded comparison on every recorded merge that changes two modules
  [unknown; needs a replay].
- Where the owner's marked words for the Group 1-6 fold (G2: mocks, package versions; Rule 1: `^`) are recorded; the
  code cites them (N:1039-1040, 1100-1102, 1158-1160) and WHO:167-169 quotes only "Decision: A, G1, G2, H, J, N"
  [unknown].
