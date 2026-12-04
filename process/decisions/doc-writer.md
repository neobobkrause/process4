### Subject: The records store — the governing-document writer

**The rule as it now stands.** The records store's second facet makes the process's own tool the only way to change the
governing documents — the design, the decision record, the build texts, the starting texts; configurable per repository, so a
product later names its own foundation (such as civicsmith's multilayered taxonomy). A single map (subject to its one home),
kept by the tool by raising the indexes that already exist into one authoritative map, drives every change: one tool
operation finds the subject's home, serves the AI that home and its neighbourhood, the AI folds the change in (never
appends), and the tool updates the map as a side effect, enforces the structural invariants (one home, home exists, no
structural duplication, size, cross-references resolve) and commits as a process change. The governing documents and the map
stay in GitHub (git — version control, review by diff, history, the owner's own merge of his approvals); the Cloudflare
operational store (the other facet) holds no governing document. The owner confirmed the direction 30 November 2026 ("force a
tool to be the only means by which changes can be made, and that tool will use the map to find its home so that the AI can
properly fold it rather than just append").

Its enforcement carries a gate: the tool is the only way in — the edit tools are denied on the governing-document paths, and
the required run refuses a change that leaves the map out of step, a subject with two homes, or a text over its maximum; the
residue is held by text (the tool guards mistakes, not a session bent on defeating it, design part 6, section 1). The gate
adds a refusal and so crosses the no-new-gates rule (design part 6, section 7), so it needed the owner's explicit word, as A5
and C3 did. The concrete design is `process/research/governing-documents-design-30nov.md`; it becomes build texts as the tool
is built. Stage A — the tool-kept map (`p4 doc map`, `process/governing-map.json`) and the read-only structural check
(`p4 doc check`), which flags length-header drift, an over-size text, a two-home subject and a stale map but refuses nothing
— is built, as build text 7 (`build/07-the-governing-documents.md`), 30 November 2026. Stage B — the change operation, as serve
and finalise bracketing the AI's fold: `p4 doc home` serves the subject's home and its neighbourhood, and `p4 doc update`
finalises a fold by rewriting the length headers to match and regenerating the map (so `doc check` passes), the commit carried
by the tool's ordinary `branch`/`push`/`open`/`merge` — is built, 1 December 2026. Stage C (the gate) carries the new refusal
the owner approved, in three layers; two are built, 1 December 2026, and one is deferred. Built: the required run (`tool-tests`)
runs `p4 doc check --strict` on a governing-document pull request and refuses it on any finding (layer 2, the refusal), and
PROCESS's starting text holds the rule that only the tool changes the governing documents, folding each at its home and
finalising with `doc update`, never appending (layer 3, held-by-text). Deferred: denying the edit tools (Edit, Write,
MultiEdit) on the governing paths in the environment settings (layer 1) is one of the owner's batched acts, enacted with the
operational-store deploy (the build go-ahead entry below); it waits on one open point — a session applies its fold with the
edit tools today, so a way to apply a fold without them is needed before the deny is enacted (build text 7, stage C). The gate
adds a refusal the owner approved; the design document's operating text is unchanged, as the gate alters how a change is made,
not what the process does. The failure the gate guards is measured (the decision-record drift the fold experiment found; the
bloat that pushed reading sets over the maximum).

**The owner's words.** 30 November 2026, PROCESS #29's session, on the gate: "Decision: I approve the gate you've described."
He directed the build the same day (unmarked): "Start building."
