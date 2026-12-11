# notify's time: the two reads of the uses data (10 Dec)

**Seen.** civicsmith, the tool's own times block. `notify 2245` (46 modules told, 730 s): the rows naming the changed
modules 232 s (564 store requests, 254 MB); the uses read 172 s (103 modules, 1.3 GB); the reader 205 s (its type check
115 s; peak memory 8.6 GB); who is told settled 45 s; the reasons to the store 38 s. `notify 2221` (82 told, 1,005 s): the
rows 230 s (589 requests, 269 MB); the uses read 301 s (143 modules, 1.9 GB); the reader 173 s (peak 7.9 GB); settled 73 s;
the reasons to the store 132 s (3 requests); the job blocks 42 s. The two reads from the store are over half the time.

**Cause** (`tool/lib/usesread.mjs` storeSides). notify asked the store for every row naming a changed module, whatever its
item, in 400 KB pages, then read whole, each side's set apart, every module one of those rows came from. The notice uses
only the rows naming a changed item (or a member or field of one), places outside the standard and order faults, relabelled
kinds, and the rows that hand a module on.

**Change.** The changed items are worked out first, from the code alone (a reader run, `notices.mjs` changedFacts); then,
where the store says `caps.narrow_rows`, only the rows the notice can use are asked for (`GET /uses/rows` with `under`
(an item and what is under it), `items`, `hands`, `cap`), each module written as a uses file of those rows alone
(`narrowSides`). Read whole, as before: the sets the merge replaced, a module whose file lacks `value` marks where an item
changed only through member-wise kinds, an entry with a part missing; a new name the gathered tables answer reads every set;
a new plain name with a module importing the module object, a set changed meanwhile, or a store without the cap falls back
to the earlier read (now with 4 MB pages, each other module's current set read once for both sides). The Worker answers
an old tool exactly as before.

**Proof** (`tool/test/notify-reads-proof.mjs`; fast part `notify-reads.test.mjs`). For all 150 changes of each proof product,
with and without entries put in that their files lack (S4 relabels, re-exports and a module with no set, order faults,
copies, mocks, `*` places, `cleared`, an entry cut into parts, a file without `value` marks, a `*` import), with a merge
replacing the provider's and some users' sets: told modules and reasons byte for byte against the folders' notice, through
the whole read, the narrow read, a store without the cap, and the tool of 807a7ff (whose every answer from the new store is
the old store's, the cap aside). 600 change runs, 1,843 told modules, 6,853 reasons, 2,400 reads compared and 5,100 old-tool answers:
**0 differences** (19.5 min). The narrow read was taken in 584 runs; 8 fell back (a `*` import with a new name), 8 read every set.

**Synthetic measure** (`tool/test/notify-reads-measure.mjs`; not civicsmith, not the Worker: the store's table code over
node:sqlite in one process). 203 modules, 299,647 rows (148 MB), the most used module changed in 2 of its 30 items. Before
(the tool at 807a7ff): rows 111 requests, 48.4 MB; sets 138 requests, 334.3 MB; 11.2 s. After: rows 6 requests, 12.7 MB;
headers 6 requests, 0.2 MB; 0.8 s. With 12 items changed: 8 requests, 16.6 MB; 0.9 s. New tool, old store: rows as before;
sets 63 requests, 167.1 MB; 7.1 s. On workerd (the paged reads' test object, 300,000 rows), rows read for one name: every
row 288,713; `under` 2 items 76,700; 12 items 151,607; `*,^` 104,078; `hands` 268,749 (nothing sent).

**Not measured or not addressed.** civicsmith itself. The extra reader run for the changed items (it works out the changed
modules' means, which the notice works out again: its time shows as `the changed items found`). The `*,^` places are read
as before (56,008 on civicsmith).

**The reader's type check (11 Dec).** Seen: `notify 2256`, type check 100 s after side + 99 s before (1,991 files of 75 modules), peak 10.1 GB. **Cause** (`notice.mjs` checkedOf): one checker program
over every file of each side, both kept for the run. **Change**: a program for one checked module at a time, its files, what
they import (the reader follows imports itself) and every file that may reach it unimported (a script, `declare global` or
`module`, a reference directive, any `globalThis`: globalReach; over a quarter of the files such, the whole program as
before). **Proof** (`notify-typecheck-proof.mjs`; `notice-typecheck-program.test.mjs` for the unimported files): all 300
changes of both proof products, whole program against narrow: the same 290 not-told entries (154 change-and-module pairs), the same told and
reasons (1 kept reason cites another new error); every module's findings the same but where the whole program writes a
union's members in another order (the narrow program finds no such false change). **Synthetic measure**
(`notify-typecheck-measure.mjs`; not civicsmith): 200 modules, 4,000 files, 75 users checked: 20.6 s, 2.1 GB before; 16.6 s,
1.1 GB after. 10 users: 10.2 s, 1.8 GB; 3.6 s, 0.3 GB. 8,000 files, 75 users: 44.0 s, 4.3 GB; 32.6 s, 1.8 GB. Checking the
users' own files stays (11 s of the 20 s): where most modules are checked, the time falls less than the memory.
**OPEN:** measure on civicsmith.
