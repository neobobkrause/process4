### Subject: The tool's reading of a product under the standard

**The rule as it now stands.** The tool reads a product's facilities and kinds as build text 2c and design part 2, section
7 already say: a package's facility is named `package:Export.member`, the same on every machine; the product's own members
are no facility; a member of an unnamed host type is named by the declaration it comes from; the host description covers
Buffer and spawn's `maxBuffer`; a RegExp's `.test(...)` is not a test case (S12); an import with a query (`?again`)
resolves to its file; a renamed key taken apart is not a value of kind any (R1); a value of kind `unknown` is read by its
kind at the use, narrowed by `instanceof` or by the module's own guard, the guard placed once at its call (R2). One
judgment in it: `instanceof` a host class clears ordinary data too, where build text 2c names it for errors.
R15 is judged by each union member the value fits, whatever the target type's spelling and whether the value is passed
or assigned to a member. R19 is lifted to guidance (the fold): narrowing makes no place. The host description also covers `process.versions`, node:test's `mock.property` and
`mock.timers.setTime`, added by hand; option C waits. A type error inside an item's code is no change and tells no one (his words of 14
December, `store-notice-design.md`); a notice row's line says only what changed; the reading's result comes back in parts
and equal type parts are kept once. A module's own channel (R2) includes its own data text, the files it writes or generates, the
output of a program it starts itself, and a table it declares; a symbol-keyed member is found by its symbol (R17);
"possibly null" is "cannot tell" in every form; a value passed on purpose in an error assertion is "cannot tell" however
the function reaches the assertion (decision J of 27 November 2026). The host description also covers the text decoder
in full, streams and blobs, compression, Web Crypto and Node's signing and keys, workerd's digest stream, node:zlib,
node:http, node:sqlite, and the file, buffer and process functions civicsmith's jobs met, added by hand (decision N);
option C still waits.

Why: civicsmith's first conversions (ARCH #28 and its jobs) met each as a tool fault against the text: ~15,677 places that
nothing could clear, and complaints on ordinary code. The second group (26 Nov): two rule-reading faults (R15, R19), Node
features missing, a conversion that only stated types read as changing items (all 150 importers told on a product of
civicsmith's shape), and notices too large to send (120 MB to 153 KB once reasons carry only what changed). Researched in
`process/research/rules-r15-r19-host-26nov.md` and `process/research/notify-size-26nov.md`. Options: 0 no change; A merge the corrections (recommended); C, a
question for later: describe Node from its published types rather than by hand. Researched in
`process/research/facility-names-26nov.md`.

**The owner's words.** "Decision: A, as recommended" — 26 November 2026, typed as a comment on his page "Process4 Waiting
for Bob" on option A, sent to PROCESS #18.
On the second group (the four corrections put in PROCESS #19's session and on his page, option A to merge all four as one
version): "Decision: A" — 26 November 2026, typed in PROCESS #19's session.
On the uses files' rewriting (the tool type-checked each module from scratch, 15–20 s a module on civicsmith; shared
files now read once and modules read in up to four processes, every file the same): "Decision: A, the speed fix" — 26
November 2026, typed in PROCESS #19's session. Researched in `process/research/uses-rewrite-slow-26nov.md`.
On the reading faults and Node's features civicsmith's conversion jobs reported after the account switch (J and N, in
the group of 27 November; researched in `process/research/unconverted-told-every-merge-26nov.md`): "Decision: A, G1,
G2, H, J, N" — 27 November 2026, 00:22 UTC, typed as a comment on his page, sent to PROCESS #20.
On the Group 1-6 fold (R19 lifted, R13 narrowed): `design-decisions-3.md` — 29 November 2026.

**A test reading its own module's source or its own program's output (10 December 2026).** The coding standard's R2 lets a
value of type `unknown` take a shape where it is read from the module's own channel, and a module's files and programs are its
channel (build text 2c). The reader lost the channel where the text was transformed first, held in a `let`, or read from an
async child's stream, and raised R2 (civicsmith's installer job). It now follows those forms, bounded, and only where nothing
else flows into the value; a value returned by the module's own function (a cookie from its own login) still raises R2.
Measured: the same modules told on the reference product. PROCESS first put this to the owner as a choice, then judged it a
tool fault and said so; his words, in PROCESS #83's session, 10 December 2026, on PROCESS's recommendation: "Decision: I
agreed with your recommendation".

**A data table's type does not change with its entries (11 December 2026).** Word lists are changed often (setup-words), and a
word list whose function's type is worked out from its entries (an object type naming every key, a tuple of fixed length, a
union of the words, `as const`) changes that type with each word added, so every module using it is told. Put to the owner:
the rule as proposed (a function handing out a data table states a type that does not depend on its entries, such as a list
of strings or a map from a word to its text, so adding or changing an entry changes no item of the interface and tells no
one; added to build text 2c and checked by the tool), or no change. His words, in PROCESS #85's session, 11 December 2026:
"Decision: add to the coding standard that a data table's function states a type that does not change when entries are
added or changed". Then, put to him: eight entries, the first threshold, was a cautious pick from a range (4 to 8) the proof
products could not tell apart; a small set of choices (currencies, room kinds) usually wants its users told of a new value,
a word list does not, and the tool cannot tell them apart by shape. Options: the rule covers every list of fixed values
whatever its size, a deliberately closed set marked in its comment (recommended); lower the threshold to 4; keep 8. His
words, in the same session, 11 December 2026, about 15:13 UTC: "Decision: the data-table rule covers every list of fixed
values, with a mark for a deliberately closed set". As built, R23: an export that is, or hands out, a tuple, a list of
literals, or an object whose entries all hold one shape of data, of two or more entries, states an open type, unless it is
marked `@closed`; the tool lists one that does not as a place of its own module, naming no other module, so it tells no
one and refuses nothing. It works with setup-words offering a reader for each of its files (ARCH's placed work): a module
that reads words.json by its path still hears of any change to the file until it reads through such a reader.
