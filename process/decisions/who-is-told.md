### Subject: Who a change tells

**The rule as it now stands.** The notice's rules are in design part 2, section 7; these are the owner's decisions on them.

1. **Who uses what** is worked out by the tool from each module's code and tests, kept to the coding standard (S1 to S13,
   R1 to R22 and the type checker's settings, build text 2c), and recorded in the module's uses file at every push of its
   jobs and in every change ARCH makes to it. Who is told is a lookup of the changed items in the later modules' uses
   files, directly or through a middle module that passes the item on. A place outside the standard is told of a change of a
   module it names; one naming none (a "wildcard" row) is not kept, written or read, and tells no one (14 December 2026,
   replacing decision 2-C phased per module of 7 December and B of 12 December); a place, and an order fault, hear only of a
   change to an item of the provider, save a place reading its files by path or starting its program, which depends on the
   module's files and hears of any change to them (7 December 2026); a module with no uses file yet, of every change of an earlier module it imports. A module's first job under the standard is its conversion. Whether each facility of Node
   and workerd stays inside the program or reaches outside it is fixed in the tool; ARCH names the product's boundary
   modules and classifies the packages it uses, in its facility list. This replaces the rule that the
   tool infers uses from plain code and that no list is kept by hand (design part 2, section 7, rule 1), and retires
   decision 3B (below): no module is told only because the tool cannot follow it.
   A uses file names the tool version that wrote it, as information only. It is rewritten only when its module's own
   code or tests change, or when the module list moves items into or out of it; never because the Process4 version or
   the facility list changed. Every version of the tool reads uses files written by earlier versions as their version
   meant them. The tool's notes on Node features it does not know are not kept in the file (the owner's decision of 26
   November 2026), nor is a place of any rule that stands only on such a gap; and such a gap never makes the check refuse
   a module's code: it is "cannot tell" (decision H of 27 November 2026). A place outside the standard under R14, which concerns only facilities of Node, workerd, the language and
   packages, refers to no product module and tells no one, in any file, older ones included (the owner's decision A of 26 November
   2026); its two exceptions, a bare name the tool cannot resolve and an older file's place waiting on ARCH's facility
   list, name no module and go with the wildcard rows (14 December 2026).
2. **What changed** is each item's means, worked out before and after the merge: its stated types, expanded through every
   type they name; its named types and read-only arguments; and, from its code over a closure that follows calls and data
   within the module, the errors that can leave it, plain data or a class instance, `this`, the arguments it writes into,
   the channels and settings it reads or writes, and whether it answers at once or later. Only a change to the interface of an
   item the provider already offers tells, never a change to its implementation nor an addition to its interface, as an
   optional parameter or member added (a member dropped from what it accepts tells; 14 December 2026; this replaces, for additions, the 25 November decision that any
   change to what a provider accepts tells). Of the interface, only a change of its stated types or bounds tells: what it accepts and hands back, expanded, with its members, plain data or a class instance and
   `this`; a started program's start arguments and output streams (its interface); and a changed marked bound line. A new type error in an item's code is a change to its implementation and tells
   no one (PROCESS #91's reading of his 14 December words; it replaces that part of the 26 November "Decision: A"). The errors that can leave it, a value within its stated type, its other channels and settings, the
   arguments it writes into and what its tests need are listed but tell no one, nor does one taken in from a provider.
   So does an item whose meaning ARCH names in the work it places, or the job declares in its pull request: ARCH, the
   lanes behind its requirements, and the job are how a change no type or bound shows reaches its users. Whether an item
   still gives the same answers is not asked; an accidental change of meaning is a bug in the provider, caught first by
   its own tests.
3. **Describing is not changing; a changed type tells the users it breaks.** An item's first means, at its conversion,
   tells no one; nor does a new item. This carries decision 2 of 25 November (an unknown kind becoming known tells no one)
   and its union case (decision 1B). A change to an item's stated types tells each user of the changed part, as its uses
   rows record it. The type check of each told module (decision 1 of 7 December 2026, "B if we can legitimately expect
   that the new reasoning will be correct, otherwise A") is removed, and its fallback A holds: a module that uses the
   changed part is told, and its tests decide (14 December 2026). A changed bound line, a removal, and a named or declared change tell
   every user of the item.
   Where the job knows that an item the tool found changed has the same domain and range, it records that in its pull
   request, with one line why, and that item tells no one; every other changed item, named or declared item, and module
   told of any change is told as before. A told job that finds nothing to change closes and runs no test.
4. **An item's name.** An item is named by its name within its module. Where two of a module's interface files export one
   name for two different things, each is an item of its own named `<file>:<name>`, the file as the module list writes it;
   the same thing exported again from a second file stays one item (decision 4B; build text 2b, section 6).
5. **What a notice holds.** One notice row for each told module, with one line saying what changed; the places are the
   told module's own uses rows, read when its tests are picked. No reasons text or places are stored with it (14 December
   2026, replacing the reason printed of 25 November).
6. **A conversion's merge tells no one.** It changes no behaviour, so no user has anything to re-check; the merge reads
   nothing for it. An accidental change of behaviour is caught by the provider's own tests at its interface and by the
   walks (the owner's decision of 26 November 2026, replacing 2-B1 and its narrowing). **Before its conversion merges, a
   module is told of nothing,** by any point; its conversion works on the tranche's newest code, and its merge clears the
   notices already waiting for it (decision A of 27 November 2026).
7. **A package or host version tells no one.** A package or the host that had no version before (the facility list's first
   writing) tells no one (decision 1-A); and a real change of version also auto-notifies no one — the Group 2 fold removed
   that retest (29 November) — so the exposure is caught at the using module's next job, the walks, and the release-time
   install and update.

8. **Told only where the part used changed** (7 December 2026, replacing the retest rule of 14 November that design
   part 2 §7 opened with). A user is told only when the part of a provider item it uses changed, as its uses file records
   it; where the file records the whole value as used, any change to it is such a change. A missed use is fixed by making
   the uses data load-bearingly accurate (the coding standard, rigorous upkeep), never by telling extra modules; each way
   the reader cannot follow a use is studied and mitigated; a missed use that slips through is caught by tests or other
   means already run, adding no test, gate, review or stop. Open, with PROCESS, each brought to the owner as a change: the
   part a use touches in the uses file, and the catching route (point 3: item 1, decision 2-C).
9. **A break that reaches a module no notice named is caught by tests** (14 December 2026): that module's next job, and,
   before a general release, every module's tests run on the code to be released, a failing module getting a job (the
   owner's proposal of 13 December; design part 2, section 6). This replaces the design's rule of no full regression, on
   request or otherwise, and decision 3-0 of 7 December as far as a general release goes.

Retired: decision 3B of 25 November (a user the tool cannot follow fully told only where its files name the entry), and
the rule it narrowed, that such a user is told of every change that tells any user; both rested on inferring uses.

Why: the tool inferred uses from plain JavaScript and told every module it could not follow; after one merge 197 modules
were told, 194 only for that. It compared written descriptions, so a job that changed code and left its comment told no
one: on the proof, 45 needed modules were missed under every earlier option, and 13 more real breaks the proof never
listed. The owner asked for a fix built "directly from a deep understanding of JS's specific means by which a reference is
made", load-bearing, and recorded by rewriting the existing entries. Options: 0 no change; A a file each job writes, with
no standard; B the standard without the rules on types; C the full standard, with a first pass of 8 real modules
(recommended). Researched in `process/research/uses-metadata-25nov.md` and `process/research/uses-metadata-25nov/`
(the design document, https://claude.ai/artifact/FtqUWACJcaoWi9KZmubkAk, revision 58; `study-references.md`,
`study-changes.md`, `every-reference.md`, `standard.md`, `proof.md`); the earlier fixes in
`process/research/not-followed-told-everything-25nov.md`, `notify-1356-anything-to-stated-25nov.md`,
`notify-1356-still-197-25nov.md`, `same-name-entries-25nov.md`, `notify-rerun-repeats-25nov.md` and
`narrowing-decision-2-25nov/`, and `who-is-told-25nov.md`.
Item 8: on civicsmith, 77 of 181 finished ordinary jobs were told and had nothing to change; on the proof set, beyond
the retest rule, 87 tells were needless (54 computed facts over-read, 33 a whole record held, the changed member never
touched). Options: 0 no change; A measure on civicsmith first; B tell only the part used. Researched in
`process/research/uses-and-notices-07dec.md` and `precision-26nov/`.
Item 3, 7 Dec 2026: on civicsmith 16 of 77 told jobs that closed with nothing to change were told of a wider accept
or a narrower limit the user already met (pull request 717). Options: 0 no change; A stop telling on "accepts more"
save users that hand the function on or build its kind; B a narrowing tells only users the tool cannot show unaffected.
The owner chose B where it can legitimately be expected correct, otherwise A. PROCESS's reading, shown to him: for a
stated type it can, since the verdict is the type checker's on the user's own code, a premise the design already rests
on, and code that escapes the checker is a place outside the standard; for a bound line, which no checker reads, it
cannot, and every user stays told. Unproven until built and measured on the proof with no new miss.
Items 6 and 7: the trial on process3-probes (26 Nov) found the facility list's first writing read as a change of the
host's version, telling all six modules (a tool fault against the design), and that converting a product sends O(n²)
notices by point 3 (1,596 in civicsmith's first pass of 8, about 20,700 over 204 modules). Options: for the first, 0 no
change, A the tool fixed; for the second, 0 no change, B1 a conversion tells no one by point 3, B2 notices dropped at the
receiving module's conversion, B3 only the record in parts. Researched in `process/research/conversion-notices-26nov.md`
and `trial-who-is-told-26nov.md`. A conversion that changes an item still tells by point 3, as the owner's page put it
("A conversion that changes what a module offers still tells its users"). Item 6 rewritten 26 Nov 2026: the tool read conversions that only stated types as changing items (a type error gone
counted as a change), so every unconverted importer was told, and five of civicsmith's notices were too large to send;
the owner's view that a conversion run should notify no one. Researched in `process/research/notify-size-26nov.md`.
Item 6's second sentence and item 1's host-gap words, 27 Nov 2026: after the account switch each ordinary merge on
civicsmith told all 199 unconverted modules (698,539 places with "may refer to any earlier module", most in the modules'
own unconverted code), queuing about 199 follow-up jobs, holding merges, and tripping GitHub's write limit; converted
modules kept such places only from gaps in the tool's description of Node; and one gap refused correct code, stopping
two jobs. Options: 0 no change; A (recommended); B hold ordinary work during the sweep. Researched in
`process/research/unconverted-told-every-merge-26nov.md`.

**The owner's words.** All 25 November 2026; the early provider's three fixes and the unknown kind's three are under "What
the notice reads" and "How a notice reaches a user".
On the union case and the reason printed: "Decision: 1b" — 25 November 2026 (a comment on his standing page, on option 1B).
On one name exported twice: "Decision:4b" — 25 November 2026 (a comment on his standing page, on option 4B).
On a user the tool cannot follow fully: "Decision: 3b" — 25 November 2026 (a comment on his standing page, on option 3B);
retired by the decision below.
On how the fix is to be found (conversation, in PROCESS #15's session; all his words of that day are in
`process/research/uses-metadata-25nov/design.md`, section 6): "It's important that the tool that identifies provider uses
be rigorous so that we have a very high level of confidence that no references are being missed." — 25 November 2026.
"Every reference means every reference, not every reference except a bounch of others" — 25 November 2026. "There's no
need for the module jobs to run tests when no code is being run. That needs to be in the instructions given at the top of
these jobs." — 25 November 2026.
On the design: "Decision: C, the full standard, with the first pass of 8; build the conversion job, the notification
tool, and the tool that keeps each module's uses file current on every module job." — 25 November 2026, 18:51 UTC (in
PROCESS #16's session, on the design document above).
On who classifies host facilities: "Decision: use the simplification: the tool carries Node's and workerd's facility
classification; ARCH names the boundary modules and classifies the packages its product uses." — 25 November 2026, 20:26
UTC (in PROCESS #16's session, on the options: no change, ARCH keeps the whole list per product; or this simplification).
On what a change is (his definitions and rule, in the notice session of 14 November, recorded in neobobkrause/process3,
`process4/owner_words/bob_words_14nov_notice_session.md` at commit 2a43eb5, message 3): "The interface to a provider is it's domain. The
bounds of valid values passed to and received from a provider are it's range. So what I'm saying is that any change to
either a provider's domain or range necessitates that its users be retested. But if both domain and range stay the same,
then no retesting of users is needed." — 14 November 2026.
On accepting more: "Decision: remove the rule that accepting more tells no one; any change to what a provider accepts tells
its users." — 25 November 2026, 23:07 UTC (in PROCESS #17's session; researched in `process/research/precision-26nov/`,
`misses.md` §3).
On a job's record and a told job that changes nothing (in PROCESS #17's session, answering the two questions the design
left open; PROCESS asked once whether to record them as decisions, and he answered "yes" — 25 November 2026, about 23:11 UTC):
"1. a job's record that a changed item's domain and range are the same take that item off the notice so long as all other
changes are still properly factored into the decision of who to notify and who not to notify
2. a told module that finds nothing to change, should not still run its related tests before it closes" — 25 November
2026, about 23:10 UTC.
On a version first written, and a conversion's notices, with the record in parts below: "Decision: 1-A, 2-B1, 6B" — 26
November 2026 (in PROCESS #18's session).
On what tells (in PROCESS #19's session, after PROCESS #19 explained that the tool counts errors, values and side
effects as changes): "Decision: only a change of an item's stated types or bounds tells; new errors, other values within
the range, side effects and test prerequisites do not." — 26 November 2026. Then, on the measured build (changed items
486 to 210 and told without need 309 to 254 on the converted proof; 14 more misses, 8 of an error class, 6 of a started
program, these last from a brief that dropped a program's interface), option A, a started program's start arguments and
output tell and four readings stand as built (a class instance and `this` tell; a message's stated channel tells; a
constant with no stated type tells; changed code under a standing type error does not): "Decision: A" — 26 November
2026; with the owner's note that ARCH and the lanes, not the tool alone, give jobs the perspective to declare what tells. Built: on the converted proof changed items that tell 486 to 216, told without need 309 to 255, missed 7 to 16 (the
eight error-class cases, as decided, and one setting a started program reads).
On the uses file and the tool's version (in PROCESS #19's session, after civicsmith's move to 72c177e spent about an
hour rewriting all 203 uses files only because the tool's classification of Node features changed): "Decision: a uses
file names the tool version that wrote it, as information only; it is rewritten only when its module's own code or tests
change, or when the module list moves items into or out of it, never because the Process4 version or the facility list
changed; every version of the tool reads uses files written by earlier versions as their version meant them; and the
tool's notes on Node features it does not know are not kept in the file." — 26 November 2026.
Then, on stored notes in older files still telling every earlier module (a tool fault: an R14 place was written as
possibly referring to every earlier module), option A, such a place refers to no product module in any file: "Decision:
A" — 26 November 2026, typed in PROCESS #19's session.
On a conversion's notices (in PROCESS #19's session, after PROCESS #19 explained that a conversion run in module order
can only tell modules not yet converted, and that the tool had read conversions as changing items): "Decision: a
conversion's merge tells no one." — 26 November 2026.
On notices before a module's conversion, GitHub's limits, and the tool's reading faults (A, G1, G2, H, J, N, put as one
group in PROCESS #20's session and on his page): "Decision: A, G1, G2, H, J, N" — 27 November 2026, 00:22 UTC, typed as
a comment on his page "Process4 Waiting for Bob", sent to PROCESS #20.
On telling only the part used (in PROCESS #73's session, after PROCESS put options 0, A and B on needless notices and
the owner set out that a miss is a flaw in the uses data's accuracy, to be fixed there; PROCESS asked once whether to
record it): "Decision: replace the 25 Nov retest rule. A user module is told only when the part of a provider item it
actually uses changed, as its uses data records it. Missed uses are fixed by making uses data load-bearingly accurate
(the coding standard, rigorous upkeep), not by telling extra modules; each case where the reader cannot follow a use is
studied and mitigated; and missed uses that slip through are caught gracefully by tests or other means." — 7 December
2026.
On item 1 of four put to him (in PROCESS #73's session, after PROCESS measured them on civicsmith): "Decision: B if we
can legitimately expect that the new reasoning will be correct, otherwise A" — 7 December 2026.
On item 2 of four (places outside the standard; options 0 no change, A tell only places naming the provider, B tell
them not at all, C A now and clear the places module by module; in PROCESS #73's session, after PROCESS asked once
whether to record his unmarked "Decision C, but I believe that clearing the places module by module should be done
during the conversion, perhaps in workers"): "Decision: 2-C, with each module's places cleared during its conversion,
using workers." — 7 December 2026.
On 2-C once measured (on the unconverted proof, telling only places that name the provider missed 15 needed users, 0
before; on the converted proof no new miss; options 0 merge as built, 1 phase it per module, 2 have the tool name the
module first): "Decision: 2-C phased per module." — 7 December 2026.
On item 3 of four (a finished module that gets no later job, in code no walk exercises, is caught by nothing that runs
today: 80 of civicsmith's 90 finished converted modules; options 0 no change, A a run at a tranche's end, B at every
round boundary; the owner's planned civicsmith round that runs every module job after re-stacking covers it), after
PROCESS asked once whether to record his unmarked "Decision 3-0": "Decision: 3-0" — 7 December 2026. No process change.
On point 3 (measured: the fan-out comes from places hearing of any edit to a provider's files, e.g. a word added to
setup-words told about 105 modules; telling them only on an item's change cut needless tells 255 → 208 on the converted
proof with no new miss, and on the unconverted proof 540 → 323 with 15 misses of the kinds the 26 Nov rule leaves to
tests; options 0 no change, A on an interface change, B the same for test places only): "Decision: point 3 only on an
interface change." — 7 December 2026. On option 2's first part (the reader names the modules where it holds the kinds
involved): "Decision: The cheap part, measured" — 7 December 2026.
On the 126 converted modules that could never get the mark (options A no change; B a module counts as cleared once
its conversion has merged, whenever that was; C a second clearing pass for each, marked only then; measured on ten
notices of 12 December: 55% of tellings to a module using nothing that changed, 75% of decided notices finding
nothing): "Decision: B" — 12 December 2026, about 23:16 UTC (typed in PROCESS #88's session; just before it,
unmarked, "Decision B"). Research: `process/research/why-told-12dec.md`.

**A change that only asks less tells no place outside the standard (10 December 2026).** civicsmith's bundler merge (pull
request 2223) widened what two functions accept; point 3 told 117 modules, 45,216 place lines, an hour of writes. PROCESS put
it to the owner (options: such a change tells no one through those places; no change), saying such a change cannot break any
use, seen or not. His words, in PROCESS #83's session: "Decision: a change that only accepts more tells no one through places
outside the standard". Building it, PROCESS found its claim too wide and told him: an added optional parameter or member also
reads `accepts more` and can change an existing hand-over (a function given to `map`; a function's `length`). So the rule as
built is narrower than his words, never wider: exempt is a change whose every changed item only asks less in place (a kind
widened, a member dropped, made optional or read-only, a kind widened to `unknown`); a parameter, member or overload added, or
a required parameter made optional, tells as before. A place reading files by path or starting a program hears of any change,
as before. Measured: the reference product and the notice-proof product tell exactly as before (missed 16 and 15, unchanged);
bundler's two functions, in their own before and after forms, are exempt; on civicsmith its notice still told 54 modules by
the places that read files or start a program (671 lines, from 117 modules and 45,216). Design part 2 section 7, point 3. Notices already
written for a merge are not withdrawn by the tool (the store's notices are append-only); ARCH clears them by hand.

**The notification component (14 December 2026).** Items 1, 2, 3, 5 and 9 above now stand as written there. Of the 10
December rule as built, an addition (an optional parameter or member added) now tells no one at all, and a notice row is
deleted once dealt with, so notices are no longer append-only (`notice-reaches.md`). Why: the owner found the rule of which
provider changes tell far too broad; the type check on each told module cost 174 to 204 seconds a merge to spare about two
modules a 25-second re-test; and wildcard rows told modules for places that name no module. Research:
`process/research/notice-redesign-13dec/` and `process/research/store-cleanup-13dec/20-the-plan-to-the-rule.md`. His words,
14 December 2026, his comments on the page "The notification component: design and plan": "This entire row is far to
broad. The Rule of this row should be "Which provider changes could cause users to be notified". The changes that the
notification system needs to know about are limited to interface changes (not implementation changes), but not interface
additions" and "The wildcards can't be justified." The marked words that approve this change are recorded once, under
"How a notice reaches a user" (`notice-reaches.md`).
