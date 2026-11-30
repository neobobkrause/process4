# Fold experiment — conclusion so far (A1 + A2), 30 Nov 2026

The experiment the owner directed: can the canon be re-expressed as a single-home "map" of properly folded
text, faithfully, and what does it cost and buy? Run as a slice (part 2 notice), then A1 (decision record)
and A2 (design), map-first, pointed at the records first. Touched no live canon. Defects for the decision
point are in `defects-register.md`.

## 1. The apples-to-apples size answer (measured, not guessed)

- **The design is at its folded floor.** A faithful single-home fold does **not** shrink it. The slice
  (part 2 §6–8) came out ~2.8 KB **larger** (single-home scaffolding offsets the few hundred bytes of true
  dedup). A2 measured the rest directly: parts 3–5 ~300–600 B recoverable; parts 6–10 ~one sentence; parts
  0–2 ~1–3% of 33 KB, almost all in the glossary. Total recoverable intra-design redundancy ≈ **1–2 KB out of
  143 KB (<1.5%)**.
- So generating the whole updated design (A3) would spend a large, judgment-heavy, wrong-merge-prone effort to
  **confirm a number we can already state**: a folded design is the same size or larger. A3's size purpose is
  now confirmatory. (It would still produce the mapped artifact itself, if that artifact is wanted for its own
  sake — but not for the size question.)
- **Fidelity is reachable.** The slice fold preserved all 33 rules; the one near-miss (C28) was caught only by
  re-reading the primary text, not trusting a redundancy summary — confirming that folding cannot be driven
  mechanically off a redundancy score; the merge judgment, with primary-source checks, is the real cost.

## 2. Where redundancy and staleness actually live: restatement engines

The canon is mostly single-home already. The recoverable redundancy and the staleness are concentrated in
**two restatement engines** that copy a rule out of its design home:

- **The decision record** — each entry states "the rule as it now stands" (design part 5 §5), a second copy
  of the design rule that drifts. A1 found the staleness class here (~several stale entries un-folded after the
  29–30 Nov fold updated the design but not the record). 0 needs-owner; all record-maintenance folds.
- **The glossary (design 00 §6)** — 9 entries restate operative rules verbatim from their home parts.

The cure for both is the same and is the owner's own single-home principle applied **across artifacts**: keep
the owner's exact words + reasons + a **reference** to the design home; do not restate the rule. That removes
the redundancy *and* the staleness class at once. This is a process-design change (how the record and glossary
relate to the design) for the records-store/map work — not applied until the decision point.

## 3. The records store: what it is for (design considerations)

Consolidated from the owner's 30 Nov thread:

- **Enforcement = a write-time refusal, not a size cap at the limit.** A size-refusal that fires only at the
  maximum accepts every append until then and forces a panic-fold. Instead, make the *add* operation a
  rewrite-in-place of the subject's single home (no sibling-append verb): appending is impossible from the
  first write, folds are small and local, nothing load-bearing is cut to fit.
- **Consistency = run document updates through the tool.** Make the tool the *writer* of governing documents:
  a records-store op that takes subject + content, places it in the mapped home, **updates the map as a side
  effect**, enforces invariants (single home, size, cross-refs resolve), then commits. Then the map cannot go
  stale, because you cannot change the doc without the tool updating the map. Pair with a forbidden-commands-
  style gate: governing docs change only through that op. (Same pattern that already makes GitHub access and
  the uses files reliable — derived/tool-only, not session-discipline.)
- **Use: maintenance is enforced; use is not gated.** Use-on-write is guaranteed (writing goes through the
  map). Use-on-read (ARCH/lane/job lookups) is made consistent by **serving** each session its map slice in its
  brief — used by receiving, not by remembering — not by a gate. It is stable (unlike folding) because the
  served map is the *cheaper* path.
- **The irreducible limit.** The tool guarantees *where* content goes, *that* the map updates, the invariants,
  and "changed only via the tool." It cannot guarantee the content/merge is *good* — that stays judgment,
  narrowed (integrate into this served home) and visible (a diff). Enforcement tracks judgment inversely.
- **ROI is a set of measurable assumptions, not givens.** The map is worth maintaining only if it is used
  consistently and that use is faster and accurate. "Accurate" and "maintenance cost" this experiment tests;
  "faster" and "actually used" are behavioral and can only be shown in a real round (civicsmith). Build the
  records store so these can be measured; be willing to drop the map if they do not hold.
- **Scope.** Route-through-the-tool applies to the canon + its map, where drift is load-bearing — not to
  ordinary research/notes (gating those is drag for no drift-risk).

## 4. The civicsmith (product) canon hypothesis

The owner's prediction (30 Nov): mapping the civicsmith canon will show much more staleness and redundancy
than the process design. **Plausible and likely true:** the product canon grows every tranche, is written by
many sessions, has no map and no single curating role, and is where the scale failures bit — the append-prone
environment the process design is not. This strengthens the case that the map/enforcement earns its keep most
on *product* canons. Confirming it is **product work**: PROCESS and its lanes do not read the product repo
(design part 6 §8), and civicsmith-copy is outside PROCESS's approvals — the proper route is a read-only
session on civicsmith-copy (the owner's act, or via the civicsmith lane's brief), or the map mechanism
revealing it once built. A hypothesis until that read measures it.

## 5. Open for the owner

1. **Skip A3** (generate the whole updated design) as a size exercise — recommended, since the number is
   already known — or run it if the mapped design artifact is wanted for its own sake.
2. **The two-product slot provision** (defects-register.md NEEDS-OWNER): keep as latent capability or remove?
3. **Proceed to the records-store design** (§3), where the restatement cure, the enforcement, and the map all
   land — and which is civicsmith's critical path (it stays halted until the tool changes merge).
