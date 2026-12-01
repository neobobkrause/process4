Length: 89 lines. Last section: "5. Stages, and what is unproven".

# Process4 build text 7: the governing documents and the map

The build spec for the governing-document writer, the records store's second facet (design part 5; the concrete design,
`process/research/governing-documents-design-30nov.md`; the owner's decision, `process/design-decisions-3.md`, "The records
store — the governing-document writer"). It makes the process's own tool the one way to change the governing documents, so a
change is folded at its one home and the index can never go stale. **Status: proposed. Stages A (the map and the read-only
check) and B (the change operation: serve and finalise) are built, and stage C's git layers (the required-run refusal and the
held-by-text rule) are built; stage C's edit-tool deny is deferred to the operational-store deploy. Nothing here is in
force.** Where this text and the design (`design/`) differ, the design rules.

Marks: **Decided here:** a choice of this text. **Unproven:** never shown to work.

## 1. The governing documents, and what the map is for

- **The governing documents** of a repository are the texts a session must read in full and follow: for the process's own
  repository, the design (`design/`), the decision record (`process/design-decisions*.md`), the build texts (`build/`) and
  the starting texts (`starting_texts/`). They drift and bloat when a change is appended instead of folded at its one home.
- **The map** (`process/governing-map.json`) is one tool-kept index over all of them: for each document, its bytes, its
  declared and actual length header, and its **homes** — the places a subject lives. It raises into one authoritative,
  tool-kept file the indexes the documents already carry by hand (`design/00-index.md`, `process/decisions-index.md`,
  `build/README.md`), which drift because nothing keeps them true. The tool writes the map, never a hand; `p4 doc check`
  reports where a document and the map have drifted.
- **The aim** (the gate, stage C, not yet built): every change to a governing document goes through the tool — `doc home`
  serves the subject's home and its neighbourhood, the session folds the change in (never append), and `doc update` updates
  the length headers and the map as it writes, before the ordinary commit flow carries it. There is no append, so drift and
  bloat cannot accumulate; stage C makes the tool the only way in.

## 2. The governing-document set

- **Decided here:** the set is configured per repository, in the process config's `governing` field — a list of groups, each
  with a `group` name, a `kind`, and either a `dir` (every `.md` in it) or an explicit `files` list. Where the config names
  none, the default is the process repository's own set above. So the same tool later keeps a product's foundation (such as
  civicsmith's taxonomy), named in that product's config. A repository without the default folders has an empty set.
- **The kinds**, each fixing how a file's homes are read: `section` — each level-2 heading (`## N. …`), keyed by the file's
  part or text number so a part's lettered companions share one numbering (a design or build text); `subject` — each
  `### Subject: X` (the decision record); `file` — one home, the file itself (a starting text).
- Ordinary research and notes are **not** governing and stay free; gating them would be drag for no drift risk.

## 3. The map, written by the tool

- **`p4 doc map`** rewrites `process/governing-map.json` from the documents. It reads the checkout alone and writes nothing
  to GitHub. The session commits it and `p4 push` pushes it, as with a uses file.
- **Decided here:** the map carries no date and no tool version, and its documents and homes are in a fixed order, so a
  regeneration that changed nothing is byte-identical. That lets the check compare the committed map to a fresh one byte for
  byte and know at once whether it is current. Gives: the map can never silently drift. Costs: the map is regenerated and
  committed with each governing-document change (stage B does this as a step).

## 4. The check

- **`p4 doc check [--strict]`** prints the structural findings and reads the checkout alone:
  - **length-header** — a file's `Length: N lines. Last section: "X".` header disagrees with the file (the last-section value
    runs to the final quote on the line, so a title that itself holds quotes is read whole).
  - **size-over-max** — a text over the single-text maximum (60,000 bytes on Claude Code; design part 5, section 2). The
    maximum is held or shrunk by the writer, never raised to make room.
  - **duplicate-home** — a decision-record subject, or a design or build section number within one part, in two files.
  - **map-missing / map-stale** — no map, or a committed map out of step with the documents.
- **Decided here:** stage A **flags and refuses nothing** (exit 0); `--strict` exits 1 on any finding, for PROCESS's own use
  and for the gate. The refusal in the required run, and the deny of the edit tools on the governing paths, are the gate — a
  new refusal that crosses design part 6, section 7, approved by the owner (30 November 2026). The required-run refusal
  (`tool-tests` runs `doc check --strict` on a governing-document pull request) and the held-by-text rule are built as stage
  C; the edit-tool deny is deferred to the operational-store deploy (section 5).

## 5. Stages, and what is unproven

- **A (built).** The map (`p4 doc map`) and the read-only check (`p4 doc check`), with their tests (`tool/test/govdoc.test.mjs`).
- **B (built).** The change operation, as serve and finalise bracketing the session's fold. **Serve:** `p4 doc home
  "<subject>"` finds the subject's one home in the map and prints its file, line range, section text and the file's other
  sections (the neighbourhood), so a change is folded at its home, not appended. **Finalise:** `p4 doc update` rewrites each
  length header to match its content and regenerates the map after a fold, so `doc check` passes, and reports any finding it
  cannot fix mechanically (a text over the maximum, a two-home subject) for the session to fold or split. The
  **commit-by-pull-request flow** is the tool's ordinary one — `branch`, `push` (which carries the map as it carries a uses
  file), `open`, `merge` — not new machinery. The folding itself stays the session's judgment; the tool guarantees where a
  change goes, that the headers match and that the map stays true. Stage B adds no gate.
- **C (the gate — the required-run refusal and held-by-text built; the edit-tool deny deferred).** The gate makes the tool
  the only way in, in three layers (the owner approved the new refusal, 30 November 2026). **Built:** the required run
  (`tool-tests`) runs `p4 doc check --strict` on a governing-document pull request and refuses it (exit 1) on any finding —
  a map out of step, a two-home subject, an over-size text, a length-header drift (layer 2, the refusal); and the
  held-by-text rule in PROCESS's starting text, that only the tool changes the governing documents, folding each at its home
  (`doc home`) and finalising with `doc update`, never appending (layer 3). **Deferred:** denying the edit tools (Edit,
  Write, MultiEdit) on the governing paths in the environment settings (layer 1) is one of the owner's batched acts, enacted
  with the operational-store deploy (the build go-ahead, `process/design-decisions-3.md`). It waits on one open point: a
  session applies its fold with the edit tools today, so denying them removes how a fold is written — before layer 1 is
  enacted, a way to apply a fold without the edit tools is needed (a `doc`-op write step, or the convention that a fold is
  written through the file system in a shell command). Flagged, not resolved here.
- **Unproven:** that folding served home-and-neighbourhood stays affordable and is used consistently (shown only in a real
  round); that the permission checker honours a path-scoped deny on the edit tools, and the structural refusal at a real rate
  (stage C). Stage A adds no gate and is reversible.
