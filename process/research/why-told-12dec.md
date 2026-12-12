# Why so many modules are told for every change, and are the notices false? (civicsmith, 12 Dec 2026)

Read-only. Store read at seq 93,499 (about 22:08Z). Nothing written anywhere but this folder.
Scripts and raw answers: `/tmp/claude-0/s/164300634529/scratchpad/told/` (`reasons.py`, `rowsf.py`, `an.py`, `all.json`).
Each figure is marked **measured** (read from the store), **read** (in the code or design), **inferred**, or **unknown**.

Ten notices analysed: 2367 extraction, 2368 content, 2369 entities, 2370 events, 2371 lines, 2373 connections,
2375 law-relations, 2379 money, 2387 bias, 2401 hypotheses. 695 tellings in all (a telling = one module told by one notice).

## How the classes were made (a limit to know)

The store throws away a notice's reasons once the notice is answered (read: service/src/noticereasons.mjs reasonsRetire).
So the exact reasons could be read only for the 209 tellings still unanswered (all 48 of 2401; 8 to 23 of each other).
For the other 486 the class is **derived** from the same data the tool uses: the told module's uses rows naming the
provider, the notice's changed-item list (read from a held set of the same notice; the counts match the printed
summaries: 14, 47, 231, 26, 94, 8, 164), and whether the module's uses set carries the `cleared` mark.
Check of the derivation against the 209 exact sets: "has a point-3 reason" right in 206 of 209; "has a reason naming a
changed item" right in 187 of 209 (21 predicted but absent: the type check, or the member rule, dropped them). So the
derived "both" group overstates point 1.

## 1. Why each module was told

**The floor (measured).** In every one of the nine notices where an item changed, every later module that (a) has not
had its places cleared and (b) holds at least one place that names no module was told: 67 of 67, 66/66, 65/65, 63/63,
61/61, 59/59, 56/56, 52/52, 42/42. Which item changed makes no difference to them.

| Notice | Told | Floor, no use of a changed item | Floor, also uses a changed item | Cleared module using a changed item | Other |
|---|---|---|---|---|---|
| 2367 extraction | 99 | 35 | 32 | 29 | 3 |
| 2368 content | 84 | 18 | 48 | 17 | 1 |
| 2369 entities | 85 | 35 | 30 | 19 | 1 |
| 2370 events (no item tells) | 27 | 22 (places that read files by path or start a program) | 0 | 0 | 5 |
| 2371 lines | 77 | 49 | 14 | 14 | 0 |
| 2373 connections | 84 | 37 | 24 | 23 | 0 |
| 2375 law-relations | 61 | 58 | 1 | 0 | 2 |
| 2379 money | 70 | 38 | 18 | 14 | 0 |
| 2387 bias | 60 | 46 | 6 | 8 | 0 |
| 2401 hypotheses | 48 | 41 | 1 | 6 | 0 |
| **Total** | **695** | **379 (55%)** | **174 (25%)** | **130 (19%)** | **12 (2%)** |

(measured for told and floor membership; "uses a changed item" derived as above.)

Exact classes for the 209 tellings whose reasons are still held (measured): point 3 only 143; point 1 only 21;
both 39; a copy (point 2) 5 (all in 2367); a mock 6 (always beside others); order fault 0 (no order-fault row names any
of the ten providers).
For 2401, the one notice held whole: 41 of 48 point 3 only, 4 point 1 only, 3 both.

**Reasons (measured, the 209 held sets):** 262,270 reasons; 261,010 (99.5%) are "a place outside the standard";
986 name a changed item; 265 a copy; 6 a mock. Of the 261,010: 259,867 are places that name no module, told because
the provider is "a module it imports"; 794 are places that may refer to any earlier module; 349 name the provider.
83% (217,263) of the places are in test files. By rule: R1 (an expression whose type is or holds `any`) 181,306;
S4 (types at a boundary) 50,217; R6 8,205; R2 7,971; R17 3,019; R16 2,413; S5 (reads files by path) 2,406.

**Converted or not (measured).** 203 modules. 201 are converted; 2 are not. But only 75 carry the `cleared` mark; 128
do not. Of the 128: 100 had their conversion merge between 3 and 9 Dec, 26 have no conversion job in the store, 2 are
not converted. The mark was added to the tool on 7 Dec 19:12Z (commit a6ab302); the first marked conversion merged
7 Dec 21:29Z. The unmarked modules are the first ~130 in the order.
Of the 407 tellings classed point 3 only (exact where held, else derived): 386 are converted-but-unmarked modules with
unnamed places; 10 are the two unconverted modules; 11 are marked modules (9 with a place that names the provider). So
the bulk is NOT "modules not yet converted". It is "modules converted before the mark existed".

**Reach is in practice everything (measured + inferred).** A place naming no module is meant to reach only the
module's own providers, directly or through others (read: notice.mjs:1168-1170, usesfile.mjs transitiveReach). Measured:
100% of later unmarked modules were reached in 9 of 9 notices. law-relations is used directly by 5 later modules and
61 were told; hypotheses by 8, 48 told, and it is in the declared-uses closure of only 2 of the 42 unmarked modules told.
Inferred: the reach, read from the text of the module's code and tests (imports and paths), closes over nearly the
whole product. Unknown why (the product's code was not read); worth one measurement.

## 2. Context

| Notice | Modules | Later than provider | Later, using any item of it directly | Told | Told ÷ direct users |
|---|---|---|---|---|---|
| extraction | 203 | 142 | 70 | 99 | 1.4 |
| content | 203 | 141 | 85 | 84 | 1.0 |
| entities | 203 | 140 | 72 | 85 | 1.2 |
| events | 203 | 139 | 39 | 27 | 0.7 |
| lines | 203 | 138 | 42 | 77 | 1.8 |
| connections | 203 | 136 | 47 | 84 | 1.8 |
| law-relations | 203 | 134 | 5 | 61 | 12 |
| money | 203 | 131 | 48 | 70 | 1.5 |
| bias | 203 | 126 | 44 | 60 | 1.4 |
| hypotheses | 203 | 116 | 8 | 48 | 6 |

(measured). Of the told, those that use the provider directly: 62, 67, 57, 16, 28, 47, 3, 33, 22, 7.

## 3. Outcomes (measured, store state at 22:08Z)

| Outcome | Tellings |
|---|---|
| The module's tests passed on the newest code, no job made: nothing needed changing | 450 |
| A told job closed finding nothing to change | 1 |
| Marked failed in a sweep | 113 |
| Taken by a job already open on the module; its tests passed later, after its own commits (25) or unclear (5) | 30 |
| Carried by a job that merged | 7 |
| Not decided: untried 47 (44 are 2401), held by an open job with no answer 38, waiting unmarked 9 | 94 |

Decided 601. **Found nothing: 451 = 75%.** Leaving out the nine modules named as failing their check in every run: 84%.

By cause (class derived):

| Group | Decided | Found nothing | Failed | Job |
|---|---|---|---|---|
| Point 3 only (floor, no use of a changed item) | 319 | 259 (81%) | 60 | 0 |
| Floor, and uses a changed item | 158 | 121 (77%) | 35 | 2 |
| Cleared module using a changed item (point 1) | 113 | 67 (59%) | 16 | 30 |

Where the tool itself ran the tests (no job), point 1 found nothing in 67 of 83 (81%): the same rate as point 3 (81%).
The 30 job cases cannot be judged from the store: the job was already working on that module for its own reasons.
So a point-1 notice does not turn out real more often than a point-3 one in this data.

## 4. The failures are standing ones (measured + read)

- The 113 failed tellings belong to 24 modules. The nine named (connections, progressions, money-checks, duties, people,
  explore, workbooks, leg-earning, agent-worker) hold 64; public-read 9; 14 others 40.
- 20 of the 24 already had a failed notice from a merge before 2367. Read (noticeanswer.mjs:21-23, :418): while a failed
  notice stands for a module, its later notices are marked failed with no test run. So those 104 marks are not a test of
  these notices at all.
- Every failed mark in the store (471, for 32 modules) carries one of two commits: two sweep passes made them all.
- At most 4 modules (action-clocks, action-producers, monitoring, review; 9 tellings) first failed on one of today's
  notices. A module is tried once for all its waiting notices together, so which notice (if any) broke it is unknown.
- So of 601 decided tellings, at most 9 (1.5%) can be a break one of these notices caused; 451 found nothing; 104 are
  standing failures; 37 went to jobs.
- Whether a failure was the check or the tests is not in the store (unknown here; taken from the run printouts).

## 5. From the code

**What makes a changed item tell (read: notice.mjs:1-20, :296-303, :836-872, :1207-1240; design 02 §7 "What changes").**
A changed item is one whose stated types differ, whose marked bound line differs, that is removed, whose code has a new
type error, or that ARCH named or the pull request declared. A new item tells no one (unless it changes what a name
already in use resolves to). An item the job records as keeping its domain and range tells no one.
Only a change to stated types alone (accepts more, cannot stand in, hands back differently, a member that may now be
missing), found by the tool and not named, is put to the type checker: the user is told only where its own files get a
new type error. A bound change, a removal, a named or declared change of meaning, and a new type error in the item's own
code tell EVERY user of the item, with no type check. A use the checker cannot judge (a mock, a call by name, a table, a
file, a copy, an error thrown or caught) also always tells.
Measured, the 986 item reasons in the held sets: 729 "new type error in the provider's own code" (tells every user);
195 where the type checker found the user's use now fails; 36 bound changed; 22 removed; 4 other. Most of 2367, 2373
and 2401's changed items are of the first kind.

**How a module stops hearing point 3 (read: notice.mjs:1158-1175, usescmd.mjs:216-218).** A place that names the provider
keeps telling until it is brought into the standard. A place that names no module stops telling once the module's uses
set carries `cleared`, and only the module's own conversion job sets that mark; once set it is kept. The mark does not
mean the places are gone: the 75 marked modules still hold 103,045 such places (measured 19:34Z); they simply tell no one.
A module converted before the mark existed has no route to it today (read; inferred that none is planned).

## Answers

**(i) Why 50 to 90 of 203 are told.** Two causes. About 42 to 67 modules a notice (553 of 695 tellings, 80%) are told
because they are among the 128 modules whose leftover non-standard places have not been marked cleared; every one of
them later than the provider is told whenever any item of it changes, whatever the item. 379 (55%) of all tellings
have no other reason. The modules told only because they use a changed item number 0 to 29 a notice (130, 19%).

**(ii) Fraction that needed no change.** 75% of decided tellings (451 of 601); 81% for point 3 only; 81% for point 1
where the tool ran the tests. Almost all the rest are standing failures, not findings: at most 9 tellings (1.5%) can
be a break these notices caused.

**(iii) Too broad, or the expected cost?** It is the expected cost of the phased rule, but the phase will not end by
itself: 201 of 203 modules are already converted, and 126 of them were converted before the mark existed. As things
stand the told count will not fall. If those modules were marked, about 55% of tellings would go outright (379 of 695)
and up to 80% (the 174 "both" would stay only where the type check or a use that always tells keeps them): a typical
notice would tell roughly 10 to 35 modules in place of 60 to 85; law-relations 2 or 3 in place of 61, bias 8 to 14 in
place of 60, hypotheses 6 or 7 in place of 48 (inferred from the classes).

**(iv) Narrowing.**
- Needs the owner's decision (it changes who is told): give the 126 already-converted modules the cleared mark, by a
  second pass over them or by declaring them cleared. The 7 Dec measurement behind the phased rule found 15 real
  breaks, on the tool's unconverted proof, whose only route was such a place; that risk is what the decision weighs.
- Cheap and possibly exactly safe, to measure first, not built: (1) why the "modules it imports" reach covers every
  later module (9 of 9 notices). If the closure passes through test fixtures or later modules further than the rule
  intends, tightening it to the rule as written changes no rule. (2) Whether the 729 "new type error in the provider's
  own code" changes are real new errors or an artefact of how the two sides are compared; each tells every user
  unchecked. Both are inferred leads, not findings.
- Already in place, and it limits the cost: a module with no open job is tried once for all its waiting notices, so
  695 tellings cost far fewer test runs than 695.
