# The governing-document writer: concrete design (30 Nov 2026, PROCESS #29)

The second facet of the records-store work. The first facet — the **operational store** (the live shared state on
Cloudflare: roles, round, charter, owed notices, handovers) — is in `admin-tool-design-30nov.md` and is unaffected by this.
This facet makes the process's own tool **the only way to change the governing documents**, map-based, so a change is
**folded at its one home**, never appended, and the map never goes stale. Direction confirmed by the owner (30 Nov:
"force a tool to be the only means by which changes can be made, and that tool will use the map to find its home so that the
AI can properly fold it rather than just append"; and "I agree with everything you're saying"). Grounds:
`experiment-conclusion-30nov.md` §3, `scale-thread-29nov.md`, the fold experiment (`fold-experiment-30nov/`).

Residence, stated first because it caused confusion: **the governing documents and the single map that indexes them stay in
GitHub (git) — not Cloudflare.** Git is where documents get version control, review by diff, history, and the owner's own
merge of his approvals. Cloudflare holds only the operational state (the other facet). The dividing line is "a reviewed
document" vs "a live operational record", not "lasting" vs "throwaway".

## 1. The problem it solves (measured)

Governing documents drift and bloat, from one root cause — nothing forces a change to the one right place, and folding (the
careful integration of a change at its home) is skipped under pressure, so appending wins:

- **The same rule written in more than one place** — the design states a rule; the decision record restates it as "the rule
  as it now stands"; the glossary restates it again. When the rule changes, one copy is updated and the others drift. The
  fold experiment *measured* this: several decision-record entries had gone stale against the design (fixed in PR 466).
- **Bloat** — a change tacked on the end scatters a subject across a file and grows it past the size a session can read in
  full. The job-reading study measured reading sets over the 175,000-byte maximum.
- The scale invariant (`scale-thread-29nov.md`): **no quantity a session must hold may grow with the product's size.**
  Governing texts are read in full, so they must stay small; the owner rejected slicing the governing text a role *follows*
  ("doesn't smell right"). Keeping them small and drift-free is therefore the mechanism's job.

A size-refusal that fires only at the limit is "too little, too late" (the owner, 30 Nov): it lets appends and restatements
pile up to the edge, then forces a panic-fold. The cure attacks the cause, not the symptom.

## 2. The mechanism

- **The governing documents** — a set configured per repository. For Process4: the design, the decision record, the build
  texts, the starting texts. **Configurable, not hard-coded**: a product names its own in its process config, so the same
  tool later serves a product's foundation (e.g. civicsmith's multilayered taxonomy and its other foundations), through the
  product's own work. Ordinary research and notes are **not** governing — they stay free (gating them is drag for no drift
  risk).
- **The map** — a single index: **subject → its one home** (file + anchor within it). It is maintained by the tool and lives
  in git beside the documents. It is not new machinery invented whole: it **elevates the indexes that already exist**
  (`process/decisions-index.md`, the design's `00-index.md`, `build/README.md`, `process/research/README.md`) into one
  authoritative, tool-kept map. Today those indexes are kept by hand and drift; under this design the tool keeps them.
- **One change-operation** — the tool becomes the only way to change a governing document. A session calls the op with the
  subject and the change; the tool reads the map, finds the subject's home, **serves the session that home and its
  neighbourhood**, the session **folds** the change in (integrates, rewrites in place), and the tool **updates the map and
  the length headers as a side effect**, checks the structural invariants, and commits through the normal pull-request flow.
  **There is no "append" verb at all** — adding a sibling restatement is not an available move, so drift and bloat cannot
  accumulate from the first write.

## 3. What the tool guarantees, and what stays the AI's judgment

The tool guarantees the **mechanical, one-right-answer** parts, never the semantic ones (`scale-thread-29nov.md`):

- Guaranteed by the tool: *where* a change goes (the home from the map); *that* the map updates with every write; the
  structural invariants — one home per subject, every subject's home exists, no structural duplication, each text under its
  size maximum, cross-references resolve; and "changed only through the tool".
- Stays the AI's judgment: the **fold itself** — how to integrate the change so the home reads well — which the tool cannot
  guarantee is *good*, and which stays visible as an ordinary diff for review; reading the owner's words into the record;
  where a brand-new subject belongs; and escalating a contradiction the fold reveals. This is the irreducible reasoning act
  the fold experiment confirmed cannot be driven off a score. The tool makes it **affordable** (it serves the home and
  neighbourhood, so the reading does not grow with the record) — enforcement without affordability just halts.

## 4. Enforcement — the tool as the only way in (the gate)

This is the analog of the forbidden-commands list making the tool the only door to GitHub. Three layers, strongest first:

1. **Permission-checker deny** on the edit tools (Edit, Write, MultiEdit) for the governing-document paths. A session cannot
   hand-edit those files with the structured edit tools; the only structured way to change them is the op, which runs as a
   program (node) and writes via the file system. This blocks the easy, casual append.
2. **The required run refuses** a pull request that changes a governing-document path inconsistently with the tool — the map
   out of step with the documents, a subject with two homes, a text over its maximum, a dangling cross-reference. The op
   leaves these consistent by construction; a change made another way (a shell edit) that does not keep them consistent is
   refused, naming what is wrong. This is the new **refusal** — a gate.
3. **Held by text** — the starting-text rule that only the tool changes the governing documents, for the residue a shell
   edit could still reach (a hand-edit that also updated the map consistently). As everywhere in Process4, the tool guards
   **mistakes, not a session bent on defeating it** (design part 6 §1); this residue is the same trust the text-held rules
   already carry, and it is small because layers 1 and 2 remove the casual paths.

**This gate crosses the no-new-gates rule** (design part 6 §7: "a change must not add a new test, gate, review or stop"), so
— exactly as the two admin-tool gates A5 and C3 did — **it needs the owner's explicit word.** The failure it guards is
*measured* (the drift the fold experiment found; the bloat that pushed reading sets over the maximum), so it is caution paid
against a real failure, not speculation — but it is still the owner's to allow. The size maximums are **held or shrunk by
it, never raised** to make room.

## 5. Use on read

The owner rejected slicing the governing text a role *follows*, so **readers still read the governing documents in full** —
which is exactly why the documents must stay small, which this mechanism ensures. The map is a **write-time** aid (find the
home and neighbourhood to fold affordably) and a structural enforcer. It may also be *served* to a session as a lookup
(subject → where it lives) in its brief, as a convenience that never replaces full reading.

## 6. The open design questions (mine to settle, surfaced for the record)

- **The map's granularity** — a "subject" is a record entry's subject, a design section, a glossary term, a requirement:
  the grain at which the existing indexes already work. The op keys on it.
- **The required run's structural check** — map↔document consistency, one-home, size, cross-refs: all mechanical, all
  one-right-answer, reusing the size logic of the C3 gate already approved.
- **Direct commit vs pull request** — a governing-document change is a process change, so the op produces a branch, commit
  and pull request with the required run, merged as process changes are today; the op does not bypass that.
- **Reuse** — the op reuses the existing branch/push/open/merge of `p4`, the C3 size logic, and the hand-kept indexes as the
  map's seed; the enforcement reuses the permission-deny and required-run machinery already in place. Little is new beyond
  the map-keeping and the fold-serving.

## 7. Build stages (smallest useful first; each reversible)

- **A. The map + the structural check, read-only.** Elevate the existing indexes into the tool-kept map; the required run
  *flags* (does not yet refuse) a map↔document inconsistency, a two-home subject, an over-size text. Pure value; nothing
  blocks yet. This alone would have caught the stale entries the fold experiment found.
- **B. The change-op (`p4 doc …`).** Find the home, serve the neighbourhood, the AI folds, the tool updates the map and the
  length headers, commits via pull request. The convenient path, before anything is forbidden.
- **C. The gate (the owner's explicit word).** Permission-deny on the edit tools for the governing paths; the required run
  **refuses** on inconsistency; the held-by-text rule in the starting texts.

Stages A and B add no gate and could proceed on the direction already agreed; **C is the gate and waits on his explicit
word.**

## 8. Open with the owner (to put one-form)

1. **The gate** (stage C — making the tool the only way to change the governing documents): it crosses the no-new-gates rule,
   so it needs his explicit word, as A5 and C3 did. Recommended: yes — it is the whole point, and the failure is measured.
2. **Build order** — build this facet's stages A–B alongside the operational store, with the gate (C) slotted on his word;
   or after it. (This facet is git-only and independent of the Cloudflare deploy, so it need not wait on the account/key.)
3. **Confirm the governing-document set** (the four) and that it is configured per repository, so a product can later name
   its own foundation.

## 9. Unproven / to prove in the trial

- That the permission checker honours a deny on the edit tools scoped to specific paths.
- That the required run's structural refusal passes the checker at a real rate (as all merges-by-tool are still unproven at
  rate).
- That folding served home+neighbourhood stays affordable and is actually *used* consistently — behavioural, shown only in a
  real round (the same ROI caveat as the operational store: build so it can be measured, be willing to drop what does not
  hold). Kept lightweight and real-world per the prototyping-and-measurement discipline.
