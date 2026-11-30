# Design audit — group 1 (parts 0, 1; part 2 §1–5, §9)

Built 30 Nov 2026. DUPLICATE / CONTRADICTION / STALE for my sections, plus design-vs-record
mismatches. Owner's exact dated words are never edited — quoted verbatim. Nothing is resolved
or fixed here; defects are classified and presented. Part 2 §6–8 are out of scope (folded
earlier; see `clone-part2-notice.md` / `trace-part2-notice.md`) and are referenced only as a
duplicate's other home.

---

## DUPLICATE

A rule stated in >1 place. I assert a duplicate only where two statements truly coincide as
the same rule; weaker overlaps are flagged, not asserted. The dominant pattern is the
**glossary (00 §6) restating an operative rule** whose home is a part.

### DUP-1 — "Eight by default, counted across the account" (VERBATIM)

- **00 §6 (Slot):** "**Eight by default, counted across the account.**"
- **02b §5 (line 9):** "**Eight by default, counted across the account.** The owner can change the number by a marked instruction…"

Same rule (the default slot count and its counting scope), stated verbatim in two homes.
Operative home: **02b §5.** The glossary carries the whole figure, not just a definition.

### DUP-2 — the module ordering rule (VERBATIM)

- **00 §6 (Module):** "The product is one ordered list of modules, and **a module may use only modules before it**."
- **02 §1 (line 9):** "The product is one ordered list of modules. **A module may use only modules before it.**"

Same operative constraint stated in both. Home: **02 §1.**

### DUP-3 — "The AI decides everything technical and tells him in plain words what it decided" (VERBATIM)

- **00 §6 (The owner):** "He defines the product. **The AI decides everything technical and tells him in plain words what it decided.**"
- **01b §1 (line 11):** "The owner defines the product… **The AI decides everything technical and tells him in plain words what it decided.**"

Verbatim duplicate. Home: **01b §1.** (A third, related facet — "No technical question is
brought to him. The AI decides it and reports it in one plain line." at 01b §5 — is a distinct
rule about *questions*, not a duplicate; flagged, not asserted.)

### DUP-4 — the §7 definitional apparatus restated in the glossary

- **00 §6** defines, in one long run, **Interface / domain / range / meaning / Means / Uses file / Declared uses / The coding standard / Conversion** — e.g. "An item's **domain** is its interface, its **range** the values valid there with their **meaning**: what they stand for, their order and units, and the timing, effects and state it requires."
- **02 §7** (folded clone **7.1**, **7.4**, **7.7**, **7.8**, **7.14**) defines the same terms — 7.1 with the owner's domain/range quote.

The glossary restates §7's definitions near-verbatim. Home of the definitional apparatus:
**02 §7** (where the owner's quote lives). Sharpest instance: **"Conversion: a module's first
job under the coding standard"** (00 §6) vs **"A module's first job under the coding standard
is its conversion"** (clone 7.14) — verbatim.

### DUP-5 — architecture bug / implementation error definition

- **00 §6:** "an architecture bug is a fault in the design itself; an implementation error is a fault in code or text that does not follow the design (part 1, section 6)."
- **01 §6 (line 9):** "Every problem is either an architecture bug or an implementation error. An architecture bug is corrected by rewriting the part of the design it belongs to…; an implementation error is corrected in the code or text that has it."

The *definition* is stated in both; 01 §6 adds the *correction* rule. Home: **01 §6** (the
glossary already points to it). General-plus-detail, but the definition itself is a duplicate.

### DUP-6 — Standing page "always shows everything waiting for the owner"

- **00 §6 (Standing page):** "the one page that always shows everything waiting for the owner."
- **01b §5 (line 57):** "One standing page always shows everything waiting for him…"

Near-verbatim. Home: **01b §5** (operative — who keeps it, the notification, the relay).

### DUP-7 — Mechanical edit

- **00 §6:** "**Mechanical edit:** one change that touches many modules in the same trivial way and needs no judgment. The owner's example: 'a word table change'."
- **02b §9 (line 16):** the operative rule (one change covering every affected module, uses files rewritten, merged once when no job is open, ARCH's session tests it).
- **02 §3 (line 33), owner quote:** "The only other way of editing a module is when a mechanical edit (like a word table change) makes the change."

The glossary restates the def; the operative home is **02b §9**. The phrase "a word table
change" appears in both the glossary (as "the owner's example") and inside the longer owner
quote at 02 §3 — two *different* owner quotations sharing the phrase, so not asserted as a
single duplicated quote; flagged.

### DUP-8 — Deploy token "made once … every permission"

- **00 §6 (Deploy token):** "made once for a product, with every permission its development will need (part 1, section 3)."
- **01b §3 (line 38):** "A token he makes for a product is made once… 'the token with all the permissions that will be needed across all stages…'."

The once/all-permissions rule is in both. Home: **01b §3** (carries the owner's quote).

### DUP-9 — Worker

- **00 §6 (Worker):** "a helper that a long-lived role or a job starts inside itself for one bounded piece of work."
- **01 §6 (line 12):** "Workers are the standing way a long-lived role keeps heavy reading out of its own context… the worker ends when its work is done…"

Partial overlap (starts-inside-itself / one-bounded-piece / ends-when-done). Home: **01 §6.**
Medium confidence — flagged.

### DUP-10 (intra-section) — "writes only its own module's files"

- **02 §3 step 5 (line 27):** "The job works in a draft pull request, **writing only its own module's files**, its tests among them."
- **02 §3 bullet (line 33):** "**A job writes only its own module's files.** In the owner's words: 'A job for module A isn't allowed to change module B…'"

The same rule, stated in the numbered step and again in a bullet that adds the owner quote and
the "held by instructions and by no check" enforcement. General-plus-detail within one section;
flagged as the one intra-part-2 restatement.

### Weaker overlaps — FLAGGED, not asserted (general-plus-detail or distinct facets)

1. **§7 weakness rows vs their home rules.** W3 (claim/proven) ↔ 01b §5; W4 (ask once) ↔
   01b §4; W5 (velocity) ↔ 01 §6; W7 (refusal) ↔ 01 §6 + part 6 §4; W9/W10 ↔ part 4 §10.
   Each row is a *sign + response* facet that explicitly points back to its home — the design's
   intended operationalization layer, **not** a duplicate. (DD3 confirms the §6/§7 velocity
   pair is intended.)
2. **Full stop** (00 §6) vs 01b §5 "completely blocked → one plain message…" — related facets.
3. **No-technical-question** (01b §5) vs "AI decides everything technical" (00 §6 / 01b §1) —
   distinct rules (questions vs reporting), not merged.
4. **"A job writes its own tests"** (02 §3) vs §6 folded 6.3 — §3 holds the owner quote; §6
   references the fact. Cross-section general-plus-detail.

### Cross-group duplicate candidates (NAMED for workers on other parts)

These are rules in my sections that likely also appear OUTSIDE group 1 — to be cross-checked:

- **"No act asks him to edit a file or type a command"** — 01b §3 (line 36) **and** part 3 §8
  / 03b line 46 ("none asks him to edit a file or type a command"). Likely a true cross-group
  duplicate; home 01b §3. **(Confirmed both present by grep.)**
- **Tranche** definition — 00 §6 vs **part 3 §1** operative.
- **Round** definition — 00 §6 vs **part 3 §2** operative.
- **Flaw / observation** — 00 §6 ("Anything else a walker notes is an observation") vs
  **part 3 §3** ("Anything else a walker notes goes to ARCH as an observation").
- **Standing approvals "only he changes it"** — 00 §6 vs **part 6 §2**.
- **The coordinator relay / standing-note-in-own-session** — 01b §4 vs **part 4 §3**.
- **"each keeps its own record and is its only writer"** — 01b §4 cross-refs **part 5 §5**
  (clean reference, not asserted duplicate).
- **Production signing keys in secret values** — 01b §2 is the home; **part 3 §6** cross-refs
  it as "part 1, section 2" (clean reference).

---

## CONTRADICTION

**No intra-design contradiction asserted** within my sections. I looked for (a) two passages
that cannot both be true inside parts 0/1/2 §1–5,§9, and (b) a passage conflicting with
another design part without a dated tie-breaker. The fold (29–30 Nov) updated the design
coherently and touched none of my sections, so the usual contradiction source (an un-folded
reversal) is absent here.

Checked and found consistent:
- 02 §3 step 7 "merges… once no job is open among the modules this one uses" vs 02 §8
  "**direct** providers… not theirs in turn" — step 7 is the general statement, §8 the
  precise rule; consistent (and §8 carries the current fold rule).
- 02 §4 "a flaw handed back twice… ARCH decides it as a design question" vs part 4 §10 — the
  current (Group-4 fold) design-question path; consistent.
- 02b §5 slot/blocked counting vs part 3 §3 "at most as many walking sessions as slots" —
  consistent.
- 02 §2 dropped-tranche "not yet met" vs part 3 §5 — part 3 §5 cross-refs 02 §2; consistent.

The **one tension** I found is a design-vs-record mismatch, not a clean two-sided intra-design
contradiction — classified below under STALE / MISMATCH as **MISMATCH-1 (NEEDS-OWNER lean)**.
No RESOLVED-BY-LATEST intra-design contradiction found.

---

## STALE / design-vs-record mismatch

**No STALE passage asserted in my sections against the fold.** The 29–30 Nov over-conservative
fold enumerated its design edits (DD3 Groups 1–6): part 2 §6/§7 (notice/tests — folded clone),
part 2 §8 (merge wait — folded clone), part 4 §10 (failure count), part 6 §3 (shares), part 6
§4 (refusals). **None lands in parts 0/1/2 §1–5,§9.** The Development-velocity principle (01 §6)
and its weakness row (01 §7) match the DD3 "rule as it now stands" (30 Nov) verbatim — current.
This is consistent with the records stage: the **design leads, the decision record lags.**

### MISMATCH-1 — two-products-at-once vs "only one product under development at a time" (NEEDS-OWNER lean)

**Design — 02b §5 (line 12), verbatim:**
> "When two products run at once, each product's process config names its share of the slots, and the shares add up to the account's number. The default is an equal split. The owner changes a share by a marked instruction. A product does not borrow another's unused share, because no record is shared between two products. **Unproven:** two products have never run at once."

(and a matching provision in part 6 — `06d` line 21 — "**Unproven** with two products.")

**Latest dated decision — "The GitHub write budget: one product-wide allowance", `design-decisions-3.md`, 30 November 2026, the owner's words:**
> "The github usage budget shouldn't be divided per session. The usage spans across all sessions of a product, **with the understanding that only one product will be under development at a time.**"

and the entry's rule-as-it-now-stands: "The budget is therefore not divided per product (**one product at a time**)… The earlier G3b proposal — per-product write-share config — is dropped: **with one product at a time there is nothing to split**."

**The tension:** the design still provides for two products running at once (a per-product slot
share in the process config), while the owner's latest word states the operating premise that
only one product is under development at a time — and the write-budget entry drops the
sibling per-product *write*-share config for exactly that reason. The owner did **not**
explicitly rescind the two-product *slot* provision, so this is not a clean STALE supersession;
it is a live tension between a design provision and the latest premise. **NEEDS-OWNER:** should
the two-product slot share (and its "Unproven: two products have never run at once") be kept as
latent capability, or removed to match "one product at a time"? Both sides quoted above; not
resolved here. (Confidence: medium that this is worth the owner's eye; low that it is a hard
supersession.)

---

## Minor observations (not defects; not asked to fix)

- **Per-file header metadata.** Each file carries a "Length: N lines" header that is off by
  ~1 from the actual line count (e.g. 00 header "104 lines", file is 105; 02- header "143",
  file is 144). Cosmetic maintenance lag, not a rule defect — noted for completeness.
