# Interface snapshots: can "what changed" be worked out once, at the push? (13 Dec 2026)

Research for PROCESS, read-only, on main 2e20cb3 (tool reader: TypeScript 5.6.3, node 22.23.5). Nothing in the
repository, the store or GitHub was written. Scripts and raw answers are in
`/tmp/claude-0/s/370817698961/scratchpad/redesign/fp/` (`e1.mjs` … `e12.mjs`, `nb2.mjs`, `e1-out.json`, `e4-out.json`,
`e10-kept.txt`).

Each statement is marked **measured** (I ran it), **read** (in the code, file:line), **inferred**, or **unknown**.
Products measured: the proof product (`tool/test/fixtures/notice-proof`, 11 modules, 150 recorded changes), the
synthetic product of `test/notify-typecheck-measure.mjs` (200 modules, 4,000 files), the tool's own `lib/` read as two
modules (22,662 lines, not kept to the standard), and a small adversarial product I wrote (`fp/adv`). No run was made
on civicsmith: every time below is a fixture's, and the real product's times are those of the 12 Dec note.

## The short answer

1. **Most of the redesign already exists.** The interface record (`notice/iface.mjs`) is a per-item, per-member
   snapshot of the means; `compareRecords` (`preflight.mjs:59`) diffs two of them with notify's own `compareItem` and
   `memberChanges`; the push already works the means of the job's module out (`usescmd.mjs:67`) and already compares
   the head's record with the tip's (`preflight`). It only prints. **Measured**: on the 150 recorded changes the diff
   of two records finds every item `changedItems` finds, with the same words, members and `inPlace`, in 146 of 150
   exactly; in 4 it finds more (a kind renamed, which only the checker's identity question can call the same). A diff
   takes 1.3 ms against 123 ms from two trees on the proof product, and 22 ms for a 117 KB record of real code.
2. **The record is not yet a sound cache key.** It is keyed by the module's own files alone
   (`ifacestore.mjs:56-79`), but it is not a function of them alone. **Measured**: in 48 of 1,500 (module, change)
   pairs where the change touched none of the module's files, the module's record changed all the same: its type
   errors (35), and forms built from a provider's kinds without a name of their own (19). So a record made at a push
   can be stale at the merge when a provider merged in between. The key must name the provider inputs too.
3. **Declaration emit works and is exact on everything I tried.** `emitDeclarationOnly` over JS with JSDoc gave no
   diagnostic on any of 300 emits of the proof product, 3,000 files of the synthetic one, or the tool's own `lib/`.
   A user checked against (its own files + every other module's `.d.mts` only) gave the **same** errors and the same
   any-slot kinds as against the sources in 973 of 973 (change, user) pairs, both sides, and in 27 of 27 users of the
   synthetic product. Two divergences found by an adversarial product, both narrow (section 3d). It gives no speed
   by itself on these fixtures; what it gives is a small, exact cache key: a provider's body-only change leaves its
   declarations, and so every user's key, unchanged.
4. **The type-only check frees few modules on the proof product**: 176 (user, reason) pairs went to the checker in
   38 changes, 136 reasons were dropped, but only 3 of 109 checked users were left untold. No structural rule
   decides it alone (section 3b). One likely miss in today's check, found on the way: a named kind that gains a
   member, handed to `JSON.stringify`, tells no one (section 3a).
5. **Proposal**: keep the record's form, add a fingerprint table and a key that names its inputs, send it at the
   push, and let notify read the two sides from the store by key, falling back to today's code when a key is
   missing. Five stages, each proved by replay against today's answer (section 7).

## 1. The interface record today

### What it holds, when, by whom (read)

- **Made by** `interfaceRecord(side, module)` (`iface.mjs:98`) from one side's `moduleMeans`. For every item of the
  listing, the member items included (`Rooms.find`, `Quote#total`, `op:<name>`, `table:<name>`: each member of a
  handle kind, class or operation table is an item of its own, `canon.mjs:6-8`), it keeps `KEPT` (`iface.mjs:55`):
  `kind, accepts, handsBack, side, optional, value, message, bounds, instances, program, needsThis, typeErrors,
  code`. A kind of plain data keeps its members inside its form (`props`), which `memberChanges` reads
  (`notice.mjs:698`). So it is per item and per member already.
- **By reference**: a part declared in another module is written `{k:'named', name, args}` (`iface.mjs:58-81`), a
  bound line written only on another module's kind as `the bound lines of <module>.<kind>` (`:84-92`), a type error
  as a 12-hex digest of its text (`:52`).
- **Not in it**: `throws`, `channels`, `writesArguments`, `takesIn`, `where`. They tell no one (`notice.mjs:654-659`
  names no word for them), and `takesIn` is in the uses set (`usescmd.mjs:67`). So nothing that tells is missing
  from the record as a store of means. `instances`, `program`, `needsThis`, `typeErrors` and `code`, the
  closure-derived parts that do tell, are in it.
- **Written out** by `encodeRecord` (`iface.mjs:115`): every part once, every text over 8 characters once.
- **Version**: `meansVersion()` (`iface.mjs:35`) is a digest of the ten files that make the means, and
  `recordReader()` the reader's version. A record is read only where both match (`ifacestore.mjs:88-97`).
- **Sent** in two places only: by notify after a merge, for each module the merge changed (`notify.mjs:647-651`,
  from `notices.mjs:199-201`), and by a push whose preflight found no record for the tranche tip
  (`preflight.mjs:169`). The head's record of a push is made (`usescmd.mjs:203-204`) but **not sent**: the preflight
  "prints only" (`preflight.mjs:4`).
- **Kept** in the store as the body of an `iface.record` event, two per module (`service/src/iface.mjs:15`,
  `IFACE_KEEP = 2`), 200 KB at most (`ifacestore.mjs:15`); a larger one is not sent.
- **Keyed** by (module, digest of the module's own files and entry, means version, reader)
  (`ifacestore.mjs:56-79`, `:88`). The digest is read from git alone (`ls-tree` and one `cat-file`): no checkout.

### How big, how long (measured)

| Product | Module | Items | Record | Fingerprint table (name + 30 B) | Means | Record made |
|---|---|---|---|---|---|---|
| proof (150 changes) | the changed one | 2-24, median 8 | 0.7-7.3 KB, median 2.7 KB | about 0.3 KB | 11-52 ms warm, 700-860 ms first | under 1 ms |
| synthetic | one of 200 (15 code files) | 14 | 3.7 KB | 0.5 KB | 200-430 ms | under 2 ms |
| the tool's `lib/notice` (17 files, 9,100 lines) | | 74 | 38 KB | 2.9 KB | 3.3 s after a 1.8 s check | 6 ms |
| the tool's `lib/` rest (43 files) | | 73 | 117 KB | 2.8 KB | 6.2 s after a 1.5 s check | 21 ms |

(`e1.mjs`, `e2.mjs`, `e9.mjs`.) What dominates the means: reading the module's files and what they import as one
program and type-checking the module's own files; then the closure over its pieces, which on the tool's own code
was about as much again. The listing and the record are a few milliseconds. On civicsmith the same step is 6 to 27 s
a side (the 12 Dec note: 12 to 55 s for both). **Unknown** how that splits.

### Does a diff of two records reproduce `changedItems`? (measured, `e1.mjs`)

For each of the 150 changes I made both sides' records of the changed module, wrote them out and read them back, and
compared `compareRecords` with `changedItems(...).changed` where `found === 'means'`:

- **Missed: none.** Same items in 146 of 150. In every item both found: the same words, the same members
  (added, removed, changed with through, optional) and the same `inPlace`: 0 differences.
- **More in 4 changes** (`P13-kind-renamed` 4 items, `X05-stale-write` 1, `V13-states-named` 11,
  `W14-list-kind-named` 1): where the written forms differ and notify's checker question finds them the same
  (`makeSame`, `notice.mjs:183-270`, reached through `askerOf`, `:290-295`, which needs both sides' trees). A record
  has no checker beside it. This is what `test/notice-proof.test.mjs:78-82` already asserts; I confirm it.
- **A plain hash of each item is not the diff.** In 62 of 150 changes some item's record text differs and
  `compareItem` says no change: `code` alone in 57 (the digest of the code that runs, which only steers
  `describedBy`, `notice.mjs:162`), and in 5 a constant's `value`, a type error gone, or a part only described. In
  no case did `compareItem` find a change where the hashes were equal. So: equal fingerprints prove "unchanged";
  unequal ones send the item to `compareItem` on the two forms. The forms must be kept, not only their hashes:
  `standsIn`, `widensInPlace`, `memberChanges`, `known` and `onlyInside` all read them.

### What is missing for it to be the one source of "what changed"

1. **`makeSame`** (the 4 changes above). Three ways: (a) accept the superset: a rename of a kind then tells users
   it need not have; (b) at the push, where both trees are written out anyway (`usescmd.mjs:189-192`), ask the
   checker and send the answer with the record: "against the record with fingerprint F, items X and Y are the same"
   (valid only for that pair of fingerprints); (c) fall back to today's code for a merge where the diff shows a
   change whose forms differ only in names. (b) is exact and costs nothing at the merge.
2. **The words for people.** `partsThatDiffer` (`notice.mjs:669`) renders the forms; a record's forms name another
   module's kinds by name, so a reason's "before" and "after" would show `bookings.Booking` where today they show
   the kind written out. A change of wording in a reason, not of who is told.
3. **`named`, `declared` and `sameAs`** come from the pull request and ARCH's placed work, not from any snapshot
   (`changedItems`, `notice.mjs:860-875`). They stay as inputs to the diff. They are small and read from GitHub
   or the store already (`notify.mjs:376`).
4. **`resolvesAnew`** (`notice.mjs:923`): a new item that changes what a used name resolves to reads the uses sets
   and `starExportAt` on both trees. The record gives the fresh names; the `export *` question reads code. It can
   be recorded at the push as a fact of the module ("line N of file F is `export * from <module>`"), in its uses
   set, where the star row already is.
5. **The key** (next point).

### Is the record stable? (measured, `e1.mjs`, `e11.mjs`)

- **Across folders: yes.** The same product at two absolute paths of different depth gave byte-identical records
  for all 11 proof modules and my 3 adversarial ones, and the same twice in one process. Type errors go through
  `withoutFolder` (`means.mjs:779`; PR 833's fix); `where` (a file and line) is not kept.
- **Across a provider's change: no.** For every module whose own code and tests a change did not touch, I compared
  its record before and after: 48 of 1,500 pairs differ, in 32 of the 150 changes.
  - `typeErrors` in 35 pairs (29 of them nothing else): the user's code no longer fits the provider. Known
    (`iface.mjs:7-9`, the owner's ruling (2)).
  - `accepts`, `handsBack`, `bounds` or `kind` in 19 pairs. Example: door's
    `@typedef {BookingOps & RoomOps} AllOps` (`product/door/src/index.mjs:10`). The joined object has no one origin,
    so it is written out in full, and a change to a bookings operation changes door's record of `AllOps` and of each
    `Handlers.<op>`. Likewise a bound line that comes in from a provider's kind newly reached. A third leak, found
    by the adversarial product: a type parameter's constraint is written as a text of the full form
    (`canon.mjs:397`, `:417`), which `byReference` cannot reach into.
  So the design sentence "A record holds only its module's facts" (rule 6) does not hold for these parts, and a
  record read by own-files digest can be one made against an older provider. For the preflight, which prints, that
  is harmless. For notify it would be a wrong side.
- **Across reader or tool versions: by design no**, and guarded: another `means_version` or reader is a miss.
- **A text the checker writes can be ambiguous.** `{k:'generic'}`, `cycle`, `deep` and `other` hold
  `checker.typeToString` text. My case `T extends Q ? import(q).Q : Q` was written `T extends Q ? Q : Q`: two
  different kinds named `Q`, one text. Not a path leak, but a change that swaps them is invisible to `same`. Today's
  notify has the same blind spot (it compares the same forms); `makeSame` is not asked where the forms are equal.

## 2. Cost, and what a snapshot depends on

- **At the push it is free.** `usesData` calls `moduleMeans` for every module it reads (`usescmd.mjs:67`), and the
  job's own module is among them at every push. `writeUsesFiles` then keeps the record (`:203-204`), though only
  where the module was read in the parent process: with several readers it is read in a child
  (`readAllUses`, `:94-101`) and `meansSideOf` is null. The child (`usesworker.mjs`) would have to write the record
  beside the uses data.
- **What it depends on (read).** `moduleMeans` makes one program from `itemFiles(mod)` (`means.mjs:971`): the
  module's files and everything they import, the library and the three description files. Its answer is a function
  of the text of those files, the options and the tool. Nothing else: no clock, no environment, no order of
  reading (**measured**: the same twice).
- **A sound key, three choices.**
  1. *Every file the program read*, by relative path and blob id. Exact by construction. Needs the list of files,
     which is known only after the program is made; kept with the snapshot (a dependency file, as `make` keeps
     one), it is checked from git alone: `ls-tree` and a comparison. One hazard: a new file that changes how an
     import resolves without changing any listed file (an `x.d.mts` put beside `x.mjs`). Guard: also key on the
     names of the files in each folder the program read from.
  2. *The module's own digest plus the own digests of its declared providers, transitively* (`uses` in the module
     entries). From git alone, no list needed, a superset of 1. Any merge of a provider is a miss.
  3. *The module's own digest plus the **surface** digests of the providers it reads*: early cutoff. A provider's
     body-only change is a hit. Sound only if the surface holds everything a user's reading can see of the
     provider. The record is not that: its forms drop a stated `this` and a type predicate
     (`canon.mjs:451-452`), cut at depth 14 (`:243`), and hold ambiguous texts. The provider's **declaration
     text** is: it is what the reader itself uses for this purpose (section 3e), and section 3d shows a user's
     check against it is the same.
     But the means are **not** the same against declarations today (**measured**, `e8.mjs`): 59 of 89 items of
     the proof product equal, 30 differ in `accepts`, `handsBack` or `bounds`, because `makeCanon` takes a
     declaration file's kind for one of the language's library (`isProductDecl`, `canon.mjs:110`, `:299-303`) and
     the bound lines are read from the provider's comments. The closure-derived parts (`instances`, `program`,
     `needsThis`, `typeErrors`, `code`) were equal in all 89. So choice 3 for the *snapshot* needs either a
     proof that "same provider declarations implies same record" (true if the reader's types of a user depend on
     an imported file only through what its declaration text states: the premise of TypeScript's own incremental
     build) or the tool taught to read a product's declaration as the product's. I would start with choice 1 or 2
     and move to 3 once measured.
- **Incremental at the push from the working tree: yes.** The job's machine has the code; `p4 test` merges the
  base in first. Only the job's own module is new; every provider's snapshot is the tip's and is in the store.
  Nothing of this needs two whole-product checkouts: notify's two write-outs (`notify.mjs:492-493`) exist to make
  the two sides' means, and the type check (section 3).

## 3. The type-only question

"Does the user still type-check against the new types, and is every value it hands where anything is taken still
the same kind?" (`newTypeErrors`, `notice.mjs:567`).

### What it decides on the proof product (measured, `e10.mjs`)

38 of 150 changes have an item changed in its stated types alone with a typed reason. 176 (user, reason) pairs went
to the checker: 136 dropped, 40 kept. Counted by module: 109 users checked, **3 left untold**; the other 106 stay
told by another reason. On civicsmith the note gives 19 of about 80 (2387) and 43 (2369) left untold: a far larger
share. **Unknown** why; likely more users whose only reason is a type.

### (a) Today: two sides, one program a user a side

Exact as designed, 174 to 204 s on civicsmith. **One likely miss, measured** (`nb2.mjs`): provider kind
`Q = {id, n}` gains `extra?: string`; the user does `JSON.stringify(makeQ('a'))`. `changedItems` finds `Q`
(member added) and `makeQ`; the user's uses rows are a whole-value `pass on` of `Q`; the check finds no new error
and the slot's kind is the text `Q` on both sides (`slotsIn` compares `typeToString`, `notice.mjs:538`, which
writes a named kind by its name); `notice()` answers `told: []`, `stillTypeChecks: [u, Q]`. The rule says "a
changed value where any value is taken" tells. The slot should be compared by a fingerprint of the kind's form
(`makeCanon` + `fingerprint`), not by its printed name. This is today's behaviour, independent of the redesign;
PROCESS may want it looked at on its own. I did not check whether the design intends it.

### (b) Structural rules alone, no checker

The rules already run before the checker: `reaches` drops a user that reads none of the changed members; `through`
routes a function's change through its kinds. What is left is what they cannot decide. By the changed item's own
facts (words, `inPlace`, members), reasons kept by the checker / dropped:

| The item's change | Kept | Dropped |
|---|---|---|
| accepts more, member-level (in place or not) | 0 | 17 |
| accepts more + hands back differently, in place, through a kind | 0 | 8 |
| accepts more (not in place, not member-level) | 5 | 6 |
| accepts more + hands back differently, in place | 2 | 14 |
| cannot stand in | 8 | 9 |
| hands back differently (plain / members / through) | 13 / 8 / 1 | 8 / 37 / 22 |

Only the first two rows are decided by structure in this sample (25 of 136 drops), and the sample is no proof: a
member added to an accepted object can meet a user's own value of another kind under that name. For the rest the
answer depends on the user's code at places the uses rows do not describe. So (b) is a pre-filter at best, and each
rule would need its own proof like `test/stands-in.test.mjs`. Not a replacement.

### (c) Deferred to the user's own next test run

`p4 check <module>` already runs inside each module's tests and refuses "the module's code that disagrees with a
provider's stated interface" (`check.mjs:1-6`, `:507`). So a told module's test run finds a new type error with no
help from notify. Deferring changes who is *told*: every user of a type-only change would be told, and tested. That
is the note's "coarse for modules with no open job" (section 7 there), the owner's to decide; it tells a superset.
With (d)'s cache it becomes cheaper than it sounds: a module with no open job is tested once on the tip for all
its waiting notices, and one check there answers for all of them.

### (d) Provider declarations (measured)

- **Emit** (`dts.mjs`: the standard options with `declaration`, `emitDeclarationOnly`, `outDir`, `rootDir`):

  | Product | Files | Time | Declarations | Diagnostics |
  |---|---|---|---|---|
  | proof, whole, 300 times (both sides of 150 changes) | 13 | 0.2 s each (0.7 s first) | 17 KB | 0 |
  | proof, one module | 1 | 0.10-0.17 s | 1.3 KB a file | 0 |
  | synthetic, whole | 3,000 | 27.8 s | 6.4 MB | 0 |
  | synthetic, one module | 15 | 0.22-0.27 s | 32 KB | 0 |
  | tool `lib/notice` / `lib/` rest | 17 / 43 | 1.3 s / 2.0 s | 37 KB / 132 KB | 0 |
  | adversarial (`fp/adv/p`) | 5, one `.cjs`, one JSON | — | — | 0 |

  The adversarial module has: an inferred return naming another module's kind never imported (emitted as
  `import("../../q/src/index.mjs").Q`), an instance of a class not exported from the interface file, `#private`
  fields, a type predicate, an assertion function, overloads, generics, a function with an added property, a
  unique-symbol key, a JSON import, `export *`, a default export, an async generator, `Object.freeze`, CommonJS.
  All emitted.
- **A user checked against declarations only** (`e4.mjs`): for each change and each later module, a copy of the
  side with every other module's code and tests removed and its `.d.mts` put in, then `newTypeErrors` as notify
  calls it, and also every error and every any-slot of each side on its own. **973 of 973 pairs**: the same errors
  and slots before, the same after, the same new ones (55 pairs had some). Synthetic (`e5.mjs`): 27 of 27 users,
  33,688 errors and slots, the same digest.
- **Time**: no gain on these products (proof 69 s against 69 s for all pairs; synthetic 5.0 s against 4.3 s, the
  declarations' run re-listing the tree for each user). Their imports are shallow. Where a provider's types are
  inferred through several modules the declarations spare that inference; civicsmith's 3.3 s a module a side
  suggests there is some to spare. **Unknown** how much.
- **What breaks** (adversarial, `e7.mjs`): 56 of 57 answers the same; the differences:
  1. An exported object literal with a const assertion (`/** @type {const} */ ({a: 1, …})`) is emitted as
     `export namespace TABLE { let a: 1; … }`: read-only is lost, so `TABLE.a = 1` in a user is an error against
     the source and none against the declaration.
  2. The same value in an any-slot prints as `typeof TABLE` in place of its members, so a later change of its
     members would not change the slot's text. (Fingerprinting the slot's form, as in (a), mends both this and
     today's miss.)
  3. A printed object's members can come in another order (`{ plain; [KEY] }`). Harmless if both sides are read
     the same way; it means a result against declarations must never be compared with one against sources.
- **What it buys: the key.** A user's check then reads its own files and the declarations of what it imports. Its
  result (errors by key, slot digests) is a function of (user's files digest, the digests of those declarations,
  reader, options, mode). A provider's body-only change, the common merge, changes none of them. Compare D2 of the
  12 Dec note, whose key holds every source file the user's program reads and so misses on any provider edit.
  At a merge of provider P: the before result of user U is a cache hit wherever U was checked since U or one of its
  providers' declarations last changed; the after result needs one check of U against P's new declarations. That
  check needs U's files (from git, `cat-file`) and declarations (from the store or a local cache by digest): no
  whole-product checkout.

### (e) Project references, `.tsbuildinfo` (measured on the synthetic product, `e6.mjs`)

One incremental program over all 4,012 files, noEmit, `.tsbuildinfo` 3.5 MB:

| Build | Time | Files checked again |
|---|---|---|
| cold | 12.4 s | 4,012 |
| nothing changed | 4.7 s | 0 |
| module 0, a body edit (the first edit after a cold build) | 5.2 s | 630 |
| module 0, a second body edit | 4.1 s | 1 |
| module 0, its kind gains a field | 4.7 s | 630 |
| module 150, a body edit | 4.8 s | 20 |

So the reader does cut off at a file whose declaration text is unchanged (1 file), which is the principle (d)
rests on. As a tool for notify it does not fit: about 4 s and 2.2 to 2.7 GB only to load the whole program each
time; the first edit after a cold build checks every dependent (the signature is the file's version until the
first comparison); it keeps diagnostics, not the any-slots; and it has one state, not a before and an after. The
note's D4 said the same. Project references proper need a `tsconfig` a module and declarations on disk, which is
(d) with more machinery. Use the principle, not the feature.

## 4. What the push can work out and send, and what the merge must still do

### At the push (or `p4 test`, on the tree with the base merged in)

Already worked out there, on the job's machine, in parallel with every other job:

| Fact | Where it is made today | Sent today? |
|---|---|---|
| the head's record of the job's module | `usescmd.mjs:203-204` (parent process only) | no |
| the tip's record | store, else from the code (`preflight.mjs:163-171`) | yes, on a miss |
| their diff | `compareRecords` (`preflight.mjs:174`) | no, printed |
| the module's uses rows at the head | `sendBranchData` (`jobevents.mjs:387`) | yes, as the branch's set |
| who the diff would tell, at most | `wouldTell` (`preflight.mjs:82`) | no, printed |

To add: send the head's snapshot with its key; ask `makeSame` there for items whose forms differ (both trees are
written out: `usescmd.mjs:189-192`); emit and send the module's declarations (0.1 to 2 s measured); optionally the
type-only check of the users the diff would tell (the job has both trees; it would move up to 200 s from ARCH's
one-at-a-time notify to the jobs, but onto every push, so I would do it at most at the last push before ready, and
only after stage 4 proves the cache).

### At the merge

The merge commit C and its first parent B differ by the pull request alone. Per changed module M (from the diff of
the two git trees, as today):

1. Work out M's key at C and at B from git and the store's index: `ls-tree`, the module entries, the providers'
   current surface digests. Milliseconds to about a second; `moduleDigests` does the git half already
   (`ifacestore.mjs:56`).
2. Read the two snapshots by key. After: the one the job pushed, **if** its key is C's. Before: the one notify
   stored at the last merge that changed M (after(N) is before(N+1)), or any push's with that key.
3. Diff: fingerprints, then `compareItem` on the forms; apply `named`, `declared`, `sameAs`.
4. Look the changed items up in the uses rows (the narrow read: 250 KB for 8 items, the note's section 3).
5. For typed reasons: the users' checks, from the cache or run against declarations (section 3d).

No code is read in steps 1 to 4. A miss in step 2 falls back to making that one side from the code, as today.

### What moves between push and merge

- **The base moves.** If a provider of M merged after M's last push, M's key at C is not the pushed one where that
  provider's inputs are in the key. With key choice 2 any provider merge is a miss; with choice 3 only one that
  changed the provider's declarations. A miss is not an error: one side is worked out from the code.
  Content-addressing makes it rebase-safe in the plain sense: a snapshot is never used for a content it was not
  made from. It does not make it rebase-*free*.
- **How often a miss?** **Unknown**; it is measurable from git alone on civicsmith: for each of the last 100
  merges, was the module's key (choice 2, and the own digest) at the merge commit that of the head of its last
  push? I recommend this replay before anything is built.
- **GitHub's merge is not the head.** The pull request's head and the merge commit hold different trees when the
  base moved; the key is of contents, so equal contents give the same key whichever commit holds them.
- **The users' sets are the current ones** in store mode (the note, section 1), so the lookup already runs against
  the tip, not the merge. The snapshot changes nothing there.
- **Order**: each merge's after snapshot must be in the store before the next merge's notify reads its before
  side. Notify sends it last (`notify.mjs:753`, `sendRecords`); a missing one is a fallback, not a fault.

## 5. Risks

- **Nondeterminism.** None found: same record twice, at two paths, in 14 modules. The forms are ordered by
  `formKey`; a union's members sort by their full text or fingerprint (`canon.mjs:67`, `:207-209`). Watch: a
  member's name made from a declaration number (`memberKey`, `canon.mjs:91`, mended), a checker-written text that
  holds a path (mended for errors and slots by `withoutFolder`; the forms' own `typeText` calls in `canon.mjs` do
  not pass through it: I could not make one hold a path, the reader shortened my case to a bare name, but nothing
  rules it out). Guard: at notify, for the first weeks, work the after side out as well and compare with the
  pushed snapshot (stage 2).
- **Two machines.** The job's machine makes the snapshot, ARCH's reads it. Same tool and reader are enforced by
  `means_version` and the reader's version. Node's version and the platform are not in the key. The means read no
  platform fact that I found, but the key could carry `process.version`'s major at no cost.
- **Reader or tool upgrade.** Every snapshot is a miss until made again; the first notify of each module after an
  upgrade falls back to code on both sides. That is rule 6 as written. The upgrade's cost is one fallback a module,
  spread over the merges.
- **`named`, `declared`, `sameAs`.** A change of meaning is not in any type and never will be in a snapshot. They
  stay inputs of the diff, read at the merge from the pull request and ARCH's work, as now.
- **A trusted input.** Today notify trusts only the code. A pushed snapshot is made by a job's session; a wrong one
  (a tool bug, a tampered file) would hide a change. The key binds it to content, not to truth. Mitigations: the
  store accepts it only with the push's test record of the same head; notify re-makes a sample; or notify always
  makes the after side itself and uses snapshots only for the before side and the cache (then the saving is half).
  The owner should know this is a change of what notify rests on.
- **Multi-module merges by ARCH.** `changedItems` runs once a changed module; a snapshot per module fits. But no
  job pushed them: ARCH's own command (a mechanical edit, a module-list change) must send the snapshots, or notify
  falls back. `loose` attribution in the type check (`notice.mjs:1236-1241`) is unchanged.
- **Module-list changes.** A split, a move or a rename changes which files a module owns and what its items are
  called (`moduleDigests` keys on the entry, so the key changes: a miss, safe). Items that moved between modules
  have no "before" under the new name: today's rule (design, "in a module-list change for each module touched")
  applies and I would always fall back to code for such a merge.
- **Conversion.** A conversion's merge tells no one and compares nothing (`preflight.mjs:133-139`); `describedBy`
  takes `conversion` as an input. Unchanged.
- **Size.** 117 KB for 73 items of unconverted code; the limit is 200 KB (`IFACE_MAX`) and a larger record is
  silently worked out from code each time. Type errors were most of it before they were made digests
  (`iface.mjs:47-51`). Declarations of the same module: 132 KB. Both want a blob store keyed by digest, not an
  event body, if they are to be relied on.
- **The store's keep.** `IFACE_KEEP = 2` a module. With pushes sending too, a busy module's tip record can be
  pushed out by two jobs' heads. The tip's must be pinned (as the uses index pins a merge's replaced set until
  `notify.done`).

## 6. Proposed snapshot format

One snapshot a (module, key). JSON; sizes from the tool's own code (73 items) and the proof product (8 items).

```
{
  "form": 2,
  "module": "bookings",
  "key": "<sha256, 32 hex>",            // of everything under "made" and "inputs"
  "made": { "means_version": "<32 hex>", "reader": "typescript 5.6.3", "decl_form": 1 },
  "inputs": {
    "own": "<sha256>",                   // moduleDigests(..., {tests:false}): entry, reader settings, path+blob of each file
    "providers": { "rooms": "<surface>", "store": "<surface>", "money": "<surface>" },
                                          // stage 1-3: each provider's `own`; stage 5: its `surface`
    "read": ["rooms/src/index.mjs", …]   // optional: the product files the program read (the check of the key)
  },
  "surface": "<sha256>",                  // of the module's declaration texts (comments removed) and its bound lines
  "items": {                              // the fingerprint table: about 45 B an item
    "Booking":       { "fp": "<12 hex>", "code": null },
    "Bookings.open": { "fp": "<12 hex>", "code": "<16 hex>" },
    …
  },
  "record": { "form": 1, "parts": […], "texts": […], "top": n },   // encodeRecord, unchanged
  "same": [ { "against": "<key of the tip's snapshot>", "items": { "Booking": ["accepts", "handsBack"] } } ],
  "decl": { "bookings/src/index.d.mts": "<sha256>" }                // the texts kept by digest, beside
}
```

- `fp` is a digest of the item's record entry **without `code`** (`code` beside it, because it steers
  `describedBy` and nothing else). Equal `fp` and `code`: unchanged, no form read. Else `compareItem`.
- `same` is the checker's answer of `makeSame`, asked at the push against the tip's snapshot, valid for that pair
  of keys only.
- Sizes: fingerprint table 0.4 KB (8 items) to 3 KB (73); record 0.7-7 KB (proof), 38-117 KB (real code);
  declarations 1.3 KB a file (proof), 2.1 KB (synthetic), 37-132 KB a module (real code). A product of 200 modules:
  the tables together about 0.5 MB, read in one request; records and declarations by key, a few a merge.
- A user's check result, for stage 4: key `sha256(user's own digest with tests, the surface digest of each module
  whose declarations its program read, reader, options, "decl")`; value `{ errors: [key…], slots: { file: {
  text-digest, at: fingerprint } } }`. A few KB a module.

## 7. A staged path, each stage proved against today's answer

Every stage keeps today's code as the fallback and as the proof's other side.

**Stage 0. Measure, build nothing.** On civicsmith, read-only, from git and `GET /iface`: (a) for the last 100
merges, whether the changed module's own digest, and its key with providers' own digests, at the merge commit is
the one of its last push's head; (b) how many records pass 200 KB; (c) declaration emit of every module: time,
diagnostics. This says whether stages 2 and 4 pay.

**Stage 1. The key and the fingerprint table (tool only; no store change).**
- `iface.mjs`: `RECORD_FORM` stays; add `snapshotOf(side, module, inputs)` = `interfaceRecord` + the table.
- `ifacestore.mjs`: `moduleDigests` reused; the digest sent as the record's `digest` becomes the key (own +
  providers). The store's fields do not change (`digest` is opaque to it: `service/src/iface.mjs:21-28`).
- Close the form leaks that are cheap: the constraint text (`canon.mjs:397`) by reference.
- Proof: a new test over the 150 changes that, for every module the change did not touch, the record is the same
  whenever the key is the same (today: 48 counter-examples with the own digest; with the key: must be 0).
  `e1.mjs` is that test in draft.

**Stage 2. The push sends its head's snapshot; notify reads both sides by key, and checks itself.**
- `usescmd.mjs:203`: keep the record also when a reader child read the module (`usesworker.mjs` writes it).
  `commands.mjs:293` (after `preflightSafe`): `sendRecord` for the head. `preflight.mjs` unchanged.
- `service/src/iface.mjs`: keep the tip's record pinned beside the newest two.
- `notify.mjs` `readFacts` (`:140`): before spawning the reader, `readRecord` for B's and C's keys; where both
  are there, `compareRecords` + the `named`/`sameAs` and member-level tail of `changedItems`
  (`notice.mjs:860-906`, to be split out as `settleChanged(changed, mb, ma, …)` so both paths share it).
- For the first N merges notify **also** runs today's `changedFacts` and compares: same items, words, members.
  It prints any difference and uses today's answer. `uses verify --reads` (`usesverify.mjs`) is the model.
- Saves, once trusted: "the changed items found" (12 to 55 s) and, where no typed reason needs a check, both
  write-outs (18 s + 10 s) and the reader process.
- Proof: `notice-proof.test.mjs` already holds the superset property; add the `same` answers so that the 4 known
  extras become 0, and assert equality.

**Stage 3. `makeSame` at the push; the `export *` fact in the uses set.** Makes stage 2 exact (the 4 changes), and
lets `resolvesAnew` run without the trees. Proof: the same replay, 150 of 150 equal; `notify-reads.test.mjs`'s six
star cases without a tree.

**Stage 4. The users' type check against declarations, cached.**
- New `tool/lib/decl.mjs`: `emitDecls` (my `fp/dts.mjs`, 30 lines) at the push, texts sent by digest.
- `notice.mjs` `checkedOf` (`:444`): a mode in which the user's program is its own files plus a folder of
  declarations; `errorsIn` and `slotsIn` unchanged but for the slot's digest, taken from the form's `fingerprint`
  (which also mends section 3a's miss: that part changes who is told, so it needs the owner's word or at least
  its own proof run).
- `newTypeErrors`: before and after results by key from a cache (local first, as `usescache.mjs` does for sets;
  the store later).
- Proof: `test/notify-typecheck-proof.mjs` extended with the declarations mode on both proof products: same
  modules told and not told on every change (`e4.mjs` is that proof in draft: 973 of 973). Then a replay on
  civicsmith of the last 20 merges, both modes, before it is switched on. Expect the const-assertion divergence
  to show if the product exports such objects; then either the emitted text is mended for that case or such a
  user is checked against sources.
- Saves: the before side of every user whose key is cached (up to half of 174-204 s), and the checkouts.

**Stage 5. Early cutoff: providers' surface digests in the key.** Only after stage 4's replay shows declarations
are exact on the real product: `inputs.providers` holds surfaces, so a provider's body-only merge no longer misses.
Needs either the measured property "same declarations, same record" over a long replay, or `makeCanon` reading a
product's declaration file as the product's (`canon.mjs:110`; bound lines from the provider's snapshot, which the
record already names by reference).

**Not proposed**: `.tsbuildinfo` or project references (section 3e); structural rules in place of the checker
(3b); the job running users' checks at every push (section 4) before stage 4 has proved the cache.

## Unknown

- Every time on civicsmith: the means' split, the miss rate of a key between push and merge, declaration emit on
  code not kept to the standard at that size, records over 200 KB.
- Whether "same provider declarations implies same record of the user" holds beyond the fixtures (stage 5).
- Whether the miss of section 3a is intended.
- Why the type check frees so few modules on the proof product and so many on civicsmith.
- Whether GitHub's required checks force a test on the up-to-date merge; if they do, the pushed snapshot's key
  is always the merge's and stage 2 never falls back.
