# Build step (ii): the uses data in the store only (9 Dec 2026)

Under the owner's "Instruction: build the build-management design" (9 Dec) and his "Decided: A" on the migration's safe
shape (`build-design-decisions-09dec.md`). PROCESS #78; the inventory below is a read-only worker's, on main 58a05f7.

## What is there (main 58a05f7)

PRs 729, 730 and 733 (7 Dec) gave one accessor (`tool/lib/usesread.mjs`), the store's branch sets and the sets a merge
replaces (kept until `notify.done`), and push/test/merge/close/drop sending them. Every reader still reads committed uses
files; the store's copy is trusted only where its git blob matches the file (`usesstore.mjs` `targetUses`,
`readStoreUses`, `materialise`).

The inventory: 23 reading points (notify's two sides and its targeting; related; scope; the conversion report; close
--nothing-to-change; the merge wait; import and reconcile; walk areas; check; push's rewrite and its module-list users;
the test's branch send; merge's current sets; migrate; drop), 6 writing points (push/test/close commit the files;
`uses <m>` writes one; `migrate --write-copies`; drop restores files; export carries none), and these gaps:

- G1 the rows-naming lookup searches current sets only (notify's targeting needs the before side too);
- G2 no set addressed by an arbitrary commit (close's merge-base);
- G3 branch sets are sent cut down (`sentForm`), but the notice reads `outside.tests` and `packages`;
- G4 a current set needs a blob, so a set read at a merge for a stale module cannot be sent without a file;
- G5 a drop restores main's files; the store holds no main-line sets;
- G6 the fallback "read the uses files" has nothing left to read;
- G7 `check` and `uses` run as local commands;
- G8 `state export --to-issue` carries no uses data (no way back).
Eighteen test files assume committed files.

## The design

**Store mode.** A product is in store mode once its store records `uses.migrated` (written only by `uses migrate` after
its two-way check passes). In store mode the store is the uses data's one home and git holds none; before it, everything
works as now. A tool version that holds store mode refuses every command on a service product not yet migrated, but
the migration's own commands and the reads of state (the owner's decision 5).

**Sets and their names.** A set is named as the readers already name it: current; a branch at its head; a merge's before
or after side. main's sets are the store's branch `main` (G5). A set's identity is its id and digest, never a git blob
(G4: the blob becomes optional on every set). Sets are sent whole, but the `written` stamp (G3): the readers need what
`sentForm` cut, and correctness comes before the 36% it saved.

**Readers.** The accessor fills the folders the readers already read (a side written out, the checkout) from the store's
set for that side, so notice, related, check and scope read files exactly as now. notify's targeting asks the rows naming
the providers among current sets, and adds the before sets of the modules the merge replaced, read whole (G1 without a
new route: the before side differs from the after side only in those modules). close --nothing-to-change compares the
branch's set with the current set by digest (G2). A store that cannot be read stops the command with its reason; it never
falls back to files (G6). `check` and `uses` take the store's transport (G7).

**Writers.** push, test and close compute the uses data as now and send it as the branch's set; nothing is committed. The
diff-based detections (which uses files changed; the test record standing when only uses files differ) become the
modules the push computed. At a merge the branch's sets become current (`uses.merged`); a module flagged stale is read
at the merge commit and sent without a blob.

**main and the drop.** `uses.copy {from, to, modules}` points one line's entries at another's sets (no rows copied; a set
any line keeps is kept). At a tranche's merge into main, current is copied to `main`; a drop copies `main`'s sets of the
restored modules to the drop branch, `uses.none` for those main lacks; its merge makes them current.

**The migration (the decided safe shape).** Run by the product's ARCH while development is stopped, after the move:
1. `uses migrate --write-copies`: every copies file written (committed by ARCH);
2. every module's uses file sent whole, at the tranche tip as current and at main as branch `main`;
3. the two-way check, before anything is deleted: each file put together again from the store's rows and compared byte
   for byte with git's at both commits; then notify, related and check run both ways (files, store) over recent merges,
   their outputs compared;
4. only on a clean check, `uses.migrated {tip, main}`; ARCH then deletes the files in a pull request.
The way back: `state export --uses` writes every current set (and `main`'s) back as files.

## The pull requests

U1 (service): blob optional; `uses.copy`; `uses.migrated` in the state and GET /uses. U2 (tool): store mode in the
accessor and the writers, the refusal. U3 (tool): migrate's two lines, the two-way check, the write-back. U4 (canon):
build texts 01b §4, 02c §10, 05c §6–7; design part 2 §6–§8 (02e §10 "Who uses what"), 02b, 03b, 06c.

## The two limits of what was built (11 and 12), worked out for the owner (PROCESS #79, 9 Dec)

**11 — in store mode `notify` reads a user at its current set.** `notify` for a merge M works out what changed in the
merged module from the code (git's two commits, as before) and then who uses the changed items, from the users' uses data.
In file mode it reads each user's uses file at M's merge commit. In store mode the store keeps the current set of each module
and, for M, only the sets M itself replaced (until M's `notify.done`, at most four per module: `reducer.mjs` USES_PAST_CAP),
so a user is read at its current set. Why: sets are retired as soon as nothing names them — the store's bound; keeping every
module's set as it stood at every merge was not built. When it differs: only when a user U merges its own change after M and
before M's notify ends (notify runs in the background up to two hours while ARCH goes on merging). Then: where U's new code
dropped the use, U is not told — its code no longer uses the item; where U's new code added a use of the changed item, U is
told — which file mode would miss when U's tests ran before M merged; the places named are U's current lines, the ones its
next job edits. Inferred, not measured: no store-mode merge has run. The edge: more than four merges of one module before the
first's notify ends drops the oldest's sides, and that notify then reads the module's current set for it. The exact
alternative (A): at each merge, record which set each module had (a list of ids, a few KB) and keep a set alive until every
merge naming it is notified. PROCESS recommends 0, no change: the current read tells by the code as it stands, and A costs
store and code for a case not yet seen. Moot while civicsmith's purpose holds notices (a conversion sends none, and held notices
are not acted on), so it cannot arise there before the purpose changes.

**12 — `uses verify` (b) checks reading, not each merge's history.** The migration's check has two parts. (a) rebuilds every
module's uses file from the store's rows, at the tranche tip and at main, and compares it byte for byte with git's: this is
the data check, complete for every module. (b) works out the notices of the last five merges both ways (files; store) and
compares them, with the told modules' related tests and check. For a merge whose notify is done — every merge, on a stopped
product — the store no longer holds that merge's sides (11), so the store side reads users at the tip and the file side at
the merge commit; (b) therefore proves the store's readers answer as the files do, not that the store held that merge's
history. Why: that history is retired by design. Impact: the data is proven by (a); the reading of a merge's two sides from
the store is proven by the service's tests and first meets real data at the first merge after the migration. PROCESS
recommends 0, no change.
