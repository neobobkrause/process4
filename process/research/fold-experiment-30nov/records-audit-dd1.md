# Audit of defects — `process/design-decisions.md` (dd1)

Experiment: fold-experiment-30nov. File audited: `process/design-decisions.md` (53,815 bytes).
Cross-check inputs: `process/decisions-index.md`; `design/` (located via `design/00-index.md`);
and `process/design-decisions-3.md` (read only its first 5 lines, to confirm the file count).

Classification: **STALE** (rule-as-it-stands diverges from current design, or from the latest
dated decision quoted in the entry), **CONTRADICTION** (RESOLVED-BY-LATEST or NEEDS-OWNER),
**DUPLICATE**. I do not resolve or fix anything; I classify and present. Owner's dated words are
quoted verbatim and never edited.

---

## STALE

### S1 — The preamble names "two files"; a third file now exists

dd1 line 9, verbatim:

> "The record is kept in two files, this one and `design-decisions-2.md`, each under the single-text maximum (design part 5,
> section 2)."

Diverges from the current record structure:
- `process/decisions-index.md` attributes five subjects to a third file: "Archiving a superseded
  PROCESS session — `design-decisions-3.md`" (index line 15); "The GitHub write budget: one
  product-wide allowance — `design-decisions-3.md`" (line 16); "Development velocity —
  `design-decisions-3.md`" (line 44); "The over-conservative-rules fold (Groups 1–6) —
  `design-decisions-3.md`" (line 46); "The administrator tool ... — `design-decisions-3.md`"
  (line 47).
- `process/design-decisions-3.md` exists (23,640 bytes) and states, verbatim at its top: "It
  continues `design-decisions.md` and `design-decisions-2.md` ... all three files are read
  through `decisions-index.md`."

Governing basis: dd1's own rule (line 24) "A **further file** is started only when a file nears
60,000 bytes" — `design-decisions-2.md` is 58,018 bytes, which triggered the third file. The
preamble's "two files" sentence was not updated when the third file opened.

(No dated owner decision governs the file count; this is a factual staleness in the record's own
description of itself, not a design-part divergence.)

### S2 — The "Claude accounts" entry heading is stale against the index subject title

dd1 entry heading, line 437, verbatim:

> "### Subject: Claude accounts, the environment's settings, and an account switch"

`process/decisions-index.md` line 23, verbatim:

> "- Claude accounts, the environment's settings (idle compaction off among them), and an account switch — `design-decisions.md`"

The index title carries "(idle compaction off among them)"; the entry heading does not. The
entry body did absorb idle compaction (dd1 point 3, lines 454–456, and the owner's words line
467: "Instruction: Turn idle compaction off" — 26 November 2026), and the index title was
updated to reflect that, but the entry's own heading was not. A subject's two recorded titles
diverge.

### S3 — The entry names an item "open with him" that the design's open-items list omits

dd1 entry 15 ("Claude accounts..."), lines 461–463, verbatim:

> "Idle compaction: civicsmith ARCH #26 was compacted after 76 idle minutes at 43 percent fill; option A of four (0 no change;
> A turn it off in the environment; B correct the claim that the fill cannot be read; C both), research
> `arch-compacted-fill-unread-25nov.md`. B was not chosen and stays open with him."

The design's current wording, `design/10-open-and-unproven.md` section 1 ("Open with the
owner"), lines 9–11, verbatim:

> "One item remains open with the owner, to be put to him in full before the design can be called settled.
>  1. **His approvals and forbidden commands for Process4** (part 6, section 2) ..."

Divergence: the record states that option B (whether to "correct the claim that the fill cannot
be read") "stays open with him," while design part 10 §1 says exactly **one** item is open with
the owner — his approvals/forbidden commands — and does not list the fill-reading item. The
design still carries the underlying claim it would correct (`design/07-harness-claude-code.md`
line 23: a bare headless reader "cannot see it and guesses"; and the "refresh only at a natural
pause" fallback in `04b-` §5), so the matter is genuinely unexercised.

Governing latest decision: the idle-compaction decision quoted in the entry is "Instruction:
Turn idle compaction off" — 26 November 2026 (option A); it says nothing about option B's
status, so the "stays open with him" wording is the record's own, unanchored to a dated owner
word and unreflected in the design.

Uncertainty flag: "stays open with him" may be meant as an informal deferral rather than a
formal part-10 open item. Either way the record and the design's "Open with the owner" list do
not agree, so it is surfaced here for the owner, not resolved.

---

## CONTRADICTION

### NEEDS-OWNER — none found

I looked for reversals left un-folded and for entries conflicting with each other or with the
design, within dd1. The reversals present are all folded correctly (below). No genuinely
unresolved, both-sides-standing contradiction was found in this file.

### RESOLVED-BY-LATEST (reversals folded correctly — shown as evidence, not defects)

These are supersessions the record handled as the design requires (rule restated to the latest;
both sets of the owner's exact words kept, oldest first):

1. **Who starts PROCESS** (entry 6, lines 196–199). The rule as it stands is owner-start. The
   record keeps the superseding word verbatim: "Decision: option C (for now)" — 19 November 2026,
   noted as "superseding decision B's ROOT-starts-PROCESS mechanism for that one act." Current by
   date; matches `design/06d-changing-the-process.md` §7 and `design/04b-` §5 (owner starts and
   refreshes PROCESS; a cross-repository archive by ROOT is refused). Correctly folded.

2. **Production signing keys** (entry 16, lines 496–505). The 20 November word
   ("Decision: No session directly holds a production key. ...") is superseded by the 22 November
   word, kept verbatim: "I have no recollection of saying that no session should hold production
   keys. ... Decision: BIO_RELEASE_SEED and BIO_RATIFY_SEED production signing keys, and they
   stay." — 22 November 2026. The rule as it stands (line 482) and `design/01b-` §2 (line 17)
   both say the keys stay in the sessions' environment. Current by date; correctly folded.

3. **"No repository secrets"** (entry 16, lines 491–494, 506–508). The false act-3 rule was
   removed; the owner's words are kept verbatim ("Process4 keeps getting caught up with this
   false rule ... That is not the case." — 23 November 2026 (conversation); "Decision: B" — 23
   November 2026). `design/07b-` §4 act 3 (line 28) no longer mentions repository secrets.
   Correctly folded.

---

## DUPLICATE

### D1 — The "find PROCESS in the product's own roles record / cross-repo read refused" rule is stated in two entries

- Entry 6 ("PROCESS: who starts it..."), lines 180–186, states it at length: "The coordinator
  finds the live PROCESS from its **own product's `roles` record** (`process` field), a local
  read; it never reads the process's repository, since a cross-repository read is refused ...".
- Entry 7 ("A refused act..."), point 3, lines 219–220: "A session resolves a role to its current
  session address from the roles record ... a record in another repository is not read: the live
  PROCESS is found in the product's own roles record".

The two statements coincide on the same rule. They are consistent (no conflict). Entry 6 is the
natural home for the PROCESS-finding rule; entry 7 restates it as an instance of the general
role-resolution rule (its own subject). Flagged for the owner to decide whether entry 7 should
cross-reference entry 6 rather than restate it. Not a conflicting duplicate.

### D2 — PROCESS-refresh steps appear in two entries (possible, flagged not asserted)

- Entry 6, lines 171–176: "At its refresh point PROCESS rewrites its handover record and asks the
  coordinator; the coordinator puts the start prompt on the owner's standing page and notifies
  him; the owner starts the successor...".
- Entry 8 ("When a role is refreshed, and its wake"), lines 237–245: the general refresh rule,
  which also notes PROCESS among the roles that rewrite their handover before asking.

The overlap is partial (entry 8 is the general refresh/wake rule; entry 6 is PROCESS-specific).
I do not assert a true duplicate because the two do not fully coincide; flagged as a possible
soft overlap for the owner.

---

## Observations / uncertainties (not classified as defects)

- **Model name in entry 11.** dd1 line 287 states the reading-fidelity measurement was on model
  "`claude-opus-5-5`". The current session runs on `claude-opus-4-8`. The design names no model,
  so this cannot be checked as a design divergence; it is a quoted measurement fact. Flagged as
  an oddity only (a later-numbered model named for a 20 November measurement), not asserted as a
  defect.
- **Entry 3's sourcing of the 27 November "C & D" decision.** Entry 3 ("The design document
  carries no history"), line 123, says the rule rests in part on "the owner's decision C & D of
  27 November 2026, which reaches the build texts and starting texts too," but entry 3 quotes
  only his 20 November words. The verbatim "Decision: C & D" — 27 November 2026 words are homed
  in entry 12 ("What a role reads," line 360). This is a cross-entry reference, not necessarily a
  defect, but flagged: if the C&D decision materially governs entry 3's rule, the owner may want
  its words visible there too. Not asserted as STALE or DUPLICATE.
