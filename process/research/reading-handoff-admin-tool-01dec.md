# The admin tool's impact on the initial handoff set vs. read-as-needed (1 Dec 2026)

The owner's question (PROCESS #41's session, 1 Dec 2026): "Has proper and full consideration been
given to the new admin tool's impact on what must be included in the initial handoff document set and
what can be referred as available as needed?"

## What HAS been decided (the admin tool's reading-model impact, as far as it went)
- **The record/knowledge base goes behind the tool, query-served in bounded slices** (lookup / search /
  neighbours), never read whole; read-in-full governing text stays small, the query-served base can grow
  (`scale-thread-29nov.md`). This is the records store / governing-document-writer direction the owner
  approved (design-decisions-3: the records store entries).
- **The owner rejected slicing the governing text a role *follows*** ("doesn't smell right"); that
  harder, locality-dependent move was set aside (`scale-thread-29nov.md`). So the design document and
  starting texts stay read-in-full.
- **Research and build texts are already index-served** (design part 5 §3): read through an index, opened
  as needed.
- **ARCH already reads build/02c (the coding standard) as an on-demand reference, not always**
  (`reading-sets.json` arch note; `reading-set-arch-over-01dec.md`). Precedent: a *whole* reference file
  can leave the always-read set without slicing a text mid-stream. This is why arch is now 161,055 (92%),
  not over.

## The GAP the question points at (not worked through)
The reading *model* was reconsidered for the admin tool, but the handoff *set itself* has not been
re-inventoried against what the tool now serves. Two concrete pieces:

1. **The store and the dashboard now hold/show live operational state and status.** Things a fresh
   session reads at start (parts of the shared state) and prose a handover carries (status, liveness,
   where work stands) can in principle become "query the store / read the panel as needed." No deliberate
   pass has moved what the store/dashboard now cover out of the initial handoff set or the handover
   records. (Relates to the parked "Small process habits" H: a handover names the record, carries no
   copied state.)
2. **PROCESS's own read-in-full set is at the ceiling.** It is 172,886 (99% of 175,000) and reads *all*
   of design/ (145,722 B) plus build/README.md and three indexes. The next planned step — folding the
   admin tool into the design document — pushes it over. The ARCH precedent shows the fix need not be
   slicing: a whole design file could be read as a reference, not always. But PROCESS is the one role that
   *authors and folds* the whole design, so moving design files out of its always-read set is more
   delicate than for a role that only follows the design (it must still catch cross-references and fold
   coherently). This tension is the heart of the options.

## Figures (1 Dec 2026, `p4 sizes`)
- Reading sets near the 175,000 max: **process 172,886 (99%)**, arch 161,055 (92%). Others <80%.
- design/ total 145,722 B. Largest: 02 (31,397), 00-index (12,374), 10 (11,166), 04 (10,928),
  04b (10,215). Candidates PROCESS arguably need not always read in full (to weigh, not yet proposed):
  08-harness-codex (4,469) when not on Codex; 09-hosting-cloudflare (2,075); parts of 07/07b harness
  tables. Each would have to be read as a reference when a question touches it.

## The analysis (owner reopened the question, 1 Dec; grounds for the options below)

**Three distinct ways to cut what a role reads at start — only one was rejected.**
1. **Slice a text a role follows** (read only part of a file, mid-stream). The owner rejected this ("doesn't
   smell right"); it also fights the core principle "act only on what you read in full or measured" (design
   part 5 §1) and the silent-cut-read risk (part 7 §2). **Not proposed.**
2. **Whole-file reference-reading on demand** — read a WHOLE governing file in full, but only when a
   question touches it, not always. The always-read core tells the role *when* (the index/map). Precedent
   already in force: ARCH reads build/02c (the coding standard) as a reference, not always
   (`reading-sets.json`). Preserves "read in full" per file; only delays/avoids the read. **This is the main
   lever, and it is not what the owner set aside.**
3. **Avoid entirely** — a role never reads a file it never needs (e.g. PROCESS reading the Codex harness part
   08, or the hosting part 09, when not touching them). Already partly done via tailored reading sets.

**The hinge is already built.** The governing-document map (`governing-map.json`, build text 7) is one
tool-kept, authoritative subject→home index over the whole canon; `doc home "<subject>"` serves a subject's
home and its neighbourhood in full, on demand. That is already the approved *editing* model (serve home +
neighbourhood for a fold). Extending it to *reading* makes whole-file reference-reading reliable: the role
reads the index/map always, and pulls the whole home-file in full when a question touches it.

**The scale-control invariant (the "means of keeping the canon in check ongoing").** Give each role a bounded
**always-read core** (the index/map + the governing text it directly follows or authors + the pointers that
say when to pull more) and a **reference set** read in full on demand via the map. New canon (the admin-tool
fold, and future growth) lands in the reference set by default. Then the existing sizes gate (C3) measures
the *core* against the maximum, and the canon can grow indefinitely in the reference set without the core —
or the handoff — growing past the limit. No new gate: this reuses the sizes gate and the map and *removes*
always-read load (design part 6 §7 / rule 2 satisfied — it corrects/removes, adds no test, gate, review or
stop). Safety condition preserved: a role still acts only on what it read in full; the core must carry the
index and the pointers so the role knows *when* to pull a reference — exactly as ARCH's 02c note does today.

**PROCESS is the hard case** (it authors and folds the whole design). Keeping the whole design in its
always-read core only delays its ceiling (the core grows with the canon). The map + `doc home` already serve
PROCESS the home + neighbourhood for a fold; the map's structural cross-reference check guards coherence. So
PROCESS *can* move to core + reference, but it is the one role whose "read the whole thing" instinct is
strongest, so it is the explicit sub-choice below.

## The options (for the owner; rule 1 one-form; "no change" included)
- **A — No change.** Every role reads its whole set in full always; the whole set is capped; growth handled
  by splitting/trimming when the cap is hit. Consequence: the admin-tool fold cannot be absorbed without
  trimming elsewhere, PROCESS (99%) goes over, and the scramble recurs at each growth. Honest baseline, not
  sustainable.
- **B — Whole-file reference-reading as the standing model (recommended).** Bounded always-read core + a
  reference set read in full on demand via the map; new canon lands in the reference set; the sizes gate
  measures the core. Not slicing; the ARCH-02c precedent made the standing rule; this *is* the ongoing
  scale-control means. The admin-tool fold is then written with its material as reference-read (homes in the
  map), so it does not enlarge any core. Sub-choice for PROCESS:
  - **B1** — PROCESS still reads the whole design always (treat the design's author as special); room made by
    other roles' cores + the fold being reference-read for them. Only delays PROCESS's ceiling.
  - **B2 (recommended)** — PROCESS also moves to core (design index/map + decisions/research/build indexes +
    its starting text) + reads a design file in full when it folds or a question touches it (`doc home`).
    Holds PROCESS's core bounded as the canon grows; the trade-off is PROCESS reasons from the index +
    on-demand reads rather than the whole design in context, mitigated by the map's cross-reference check.
- **C — Scale-discipline only (lighter).** Keep current reading sets; adopt the standing rule that NEW canon
  is written reference-read by default and the sizes gate is read as a core target with headroom; do not
  reclassify existing material now. Smaller step; defers the PROCESS question.

Recommendation: **B with B2** — the only option that keeps the canon's scale in check ongoing, built on a
mechanism already in place (the map) and already accepted (ARCH's 02c), and explicitly *not* the slicing the
owner set aside. Any change here is to design part 5 and `reading-sets.json`, so it is the owner's marked
word before merge.

## Preparing a canon for the change (owner asked, 1 Dec: process4's, civicsmith's, or any product's)

A canon is "ready" for whole-file, on-demand, map-served reference reading when any one file can be pulled
and read whole on demand, and a small always-read core tells a session when to pull. Conditions (any canon):
1. **One home per subject (folded, not appended)** — the map's one-home invariant; pulling a file gives the
   whole of a subject, nothing scattered/duplicated. An appended canon is folded first.
2. **Coherent whole-file units, each under the single-text maximum** (60,000 B Claude Code; 24,000 Codex
   until measured). The model reads whole files, so each is a self-contained topic, small enough to fit, and
   pulling one must not force pulling many (locality — the owner's earlier "locality-dependent" concern).
   Oversized/grab-bag files re-split by topic.
3. **A tool-kept map over the whole set** — the `governing` config names the files and kinds (already
   per-repository, build text 7 §2); `doc map`/`doc check` keep an authoritative, current subject→home index.
   This makes "pull the right file" reliable, not guesswork.
4. **Length headers + structural consistency** — each file states its length/last-section; the check keeps
   files and map in step and refuses drift, so a pulled file was read whole, not silently cut (part 7 §2).
5. **A defined core-vs-reference split per role** — for each session kind: the always-read core (index +
   what it directly uses) vs. the reference set; and a check that routine work is covered by the small core,
   references genuinely occasional (affordability — scale-thread).
6. **"Know when to pull" signals in the core** — the index/map in every core, and explicit pointers in the
   core texts/starting texts ("read X when the question touches Y", the ARCH-02c pattern). The safety
   condition: no session acts on something it did not realise it needed.
7. **Folding discipline in force** — the tool is the way the canon changes (fold, never append), so it does
   not re-bloat (the governing-document-writer gate, stage C).

**The work** is a one-time pass per canon: fold to one home; re-split oversized/mixed files; write/verify
length headers; declare the governing set and build the map; define each role's core/references; add the
pointers; turn on the folding discipline.

**Where each canon stands.** *process4's own* is most of the way: design split into coherent parts, map
built, folding tool and checks exist, gate mostly in place — remaining is the core/reference split, the
pointers, any re-split, and the sizes gate measuring the core (i.e. option B itself). *A product's canon*
(civicsmith's, or another) needs the full pass, because a running product's docs are usually prose grown by
appending; this fits **onboarding** — the governing-document support is already per-repository precisely so a
product's own foundation (civicsmith's taxonomy) is kept the same way, so preparing it becomes part of the
conversion plan (the onboarding lane's work), not a separate project.

**Velocity trade-off** (design part 1 §6): a one-time preparation cost per canon, paid back by an ongoing
saving at every session start — a bounded core instead of an ever-growing full read (the C&D split already
saved ~millions of tokens per pass for jobs; on-demand extends it and keeps it bounded as the canon grows).
"No change" remains on the table.

## DECIDED 1 Dec (PROCESS #41): B, with B2 — built to support partial, delayed and avoided reading

The owner's marked decision and direction are recorded in `design-decisions-3.md` ("The reading model — a
bounded core plus reference reading…"). Three map-guided reading modes to support: **partial** (read one
home — a located section — in full), **delayed** (read a whole file in full on demand), **avoided** (not read
where not needed). The sizes gate measures the bounded core; the canon grows in the reference set. No new gate.

### The concrete build plan for process4's own canon (reversible stages, his marked word given)
1. **Design part 5 rewrite** (`design/05*`): define the core + reference model and the three reading modes
   (map-guided; a home or file read in full is not slicing); state the sizes gate measures the core; §1 and §3
   reworked. design/ → his word (given); show him the drafted text.
2. **reading-sets.json**: extend the schema so each role's set is split into `core` (always-read) and
   `reference` (read on demand, by file or home); `sizes` measures the core against the max and reports the
   reference set separately. Update the file's note.
3. **Starting texts** (`starting_texts/*`): each role's "Read in full" list becomes its core + "read on demand
   via the map: X when a question touches Y" pointers (the ARCH-02c pattern generalised). starting_texts/ →
   his word (given). Keep ≤8,192 B / ≤10 rules.
4. **The sizes gate** (tool): measure the core, report the reference set; tool change, run the tool's tests.
5. **Prepare process4's own canon**: re-split any oversized/grab-bag design file so homes are fine enough for
   partial reading (candidate: design part 2, 31 KB); verify the map's homes; confirm each role's routine work
   is covered by its core. design/ → his word.
6. **Then** write the admin-tool fold into the design as reference material (homes in the map), not the core.

### The product-canon-prep session (the owner's lead direction, 1 Dec)
A product's canon (civicsmith's, or another's) is prepared by a **separate session with that product's repo
mounted, guided by PROCESS**. Constraints: PROCESS works in its own repo; cross-repo **messaging** between
roles works, but cross-repo **session-lifecycle** acts (start/archive) are refused to PROCESS (design part 7
§3). So PROCESS cannot start the session; it guides it. The governing-document tool is per-repository (build
text 7 §2), so the product's canon is declared in its own `governing` config and folded/split/mapped by that
session in its own repo. PROCESS owns the preparation **method** (the conditions above) and guides interactively
by message; the session reports back. Open sub-choice (who starts it / how guided), to put to the owner:
- **(i) Owner-started, PROCESS-guided (recommended for the first/trial):** the owner starts a write-enabled
  session in the product repo with PROCESS's brief (the onboarding read-only-session pattern, made write); it
  and PROCESS message back and forth; it reports to PROCESS. Mirrors a proven pattern.
- **(ii) Product-ARCH-started:** the product's ARCH starts a dedicated canon-prep session, guided by PROCESS
  by message. Keeps it inside the product's own session tree.
- **(iii) Method-only:** PROCESS hands the product's ARCH the method; ARCH folds the canon as part of its
  conversion. Lightest; least direct PROCESS guidance.
This fits the onboarding lane (design part 6 §8): preparing a product's canon joins its conversion plan.

## State
**BUILT 1 Dec (PROCESS #41), merged to main:** design part 5 states the model (PR 533); PROCESS B2 (core ~41 KB,
PR 533); ARCH B — 02c/06d/09 on demand (PR 534); the admin-tool fold into the design's operating text (part 6 §5,
part 4 §4; PR 535). Other roles under the maximum take up the pattern on need (velocity). Design part 2 kept whole
(under the single-text max; its sections are already map-locatable homes, so partial reading works without a split).
**Still open with the owner:** the product-canon-prep session mechanism, sub-choice (i)/(ii)/(iii) — needed at the
civicsmith move/onboarding, non-blocking. Options history above kept. Decision is his (changes
design part 5, needs his marked word). Pairs with the admin-tool design fold, which should be written the
chosen way. Non-blocking for the civicsmith restart. Grounds: `scale-thread-29nov.md`,
`reading-set-arch-over-01dec.md`, `reading-sets.json`, build text 7.
