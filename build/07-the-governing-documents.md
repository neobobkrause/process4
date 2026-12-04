Length: 123 lines. Last section: "7. A product under the gate".

# Process4 build text 7: the governing documents and the map

The build spec for the governing-document writer, the records store's second facet (design part 5; the designs
`process/research/governing-documents-design-30nov.md` and `discipline-gate-04dec.md`; the decision record's "The records
store — the governing-document writer" and "The discipline gate"). It makes the process's own tool the one way to change the
governing documents, so a change is folded at its one home, never lengthens it, and the index can never go stale. **Status:
proposed. Built: stages A and B, the git layers of C, and the discipline gate (section 6); C's edit-tool deny is deferred.
Nothing here is in force.** Where this text and the design (`design/`) differ, the design rules.

Marks: **Decided here:** a choice of this text. **Unproven:** never shown to work.

## 1. The governing documents, and what the map is for

- **The governing documents** of a repository are the texts a session must read in full and follow, and every document a
  role reads at start: for the process's own repository, the design (`design/`), the decision record
  (`process/design-decisions*.md`), the build texts (`build/`), the starting texts (`starting_texts/`) and the indexes
  (section 2). They drift and bloat when a change is appended instead of folded at its one home.
- **The map** (`process/governing-map.json`) is one tool-kept index over all of them: for each document, its bytes, its
  declared and actual length header, and its **homes** — the places a subject lives. It raises into one tool-kept file the
  indexes the documents carry by hand (`design/00-index.md`, `process/decisions-index.md`, `build/README.md`), which drift
  because nothing keeps them true. The tool writes the map, never a hand.
- **The aim**: the tool is the one way in — the session folds a change at the home `doc home` serves, with its
  neighbourhood, and `doc update` then rewrites headers and map. Placing a change at its home did not by
  itself keep the texts from growing (`process/research/read-budget-04dec.md`), so the gate measures it (section 6).

## 2. The governing-document set

- **Decided here:** the set is configured per repository, in the process config's `governing` field — groups, each with a
  `group` name, a `kind`, and a `dir` (every `.md` in it) or a `files` list. Where the config names none, the default is the
  process repository's own set. A product names its own foundation and indexes there.
- **The kinds**, each fixing how a file's homes are read: `section` — each `## N. …` heading, keyed by the part or text
  number so a part's lettered companions share one numbering; `subject` — each `### Subject: X` (the decision record);
  `file` — the file itself (a starting text); `index` — each heading, top-level bullet and bold-led paragraph of an index read
  at start (`process/research/README.md`, `process/decisions-index.md`, `process/README.md`); `area` — the same, in the
  second-level indexes and their archives (`process/areas/`; section 6). Research files stay free.

## 3. The map, written by the tool

- **`p4 doc map`** rewrites `process/governing-map.json` from the documents. It reads the checkout alone and writes nothing
  to GitHub. The session commits it and `p4 push` pushes it, as with a uses file.
- **Decided here:** the map carries no date and no tool version, and its documents and homes are in a fixed order, so a
  regeneration that changed nothing is byte-identical. That lets the check compare the committed map to a fresh one byte for
  byte and know at once whether it is current. Gives: the map can never silently drift. Costs: the map is regenerated and
  committed with each governing-document change (stage B does this as a step).

## 4. The check

- **`p4 doc check [--strict] [--base <commit>]`** reports these; `--strict` exits 1 on any, as the required run uses it:
  - **length-header** — the `Length: N lines. Last section: "X".` header disagrees with the file (the last-section value
    runs to the final quote on the line).
  - **size-over-max** — a text over the single-text maximum (60,000 bytes on Claude Code; design part 5, section 2), held
    or shrunk, never raised to make room.
  - **area-over-max** — an area index over its limit: split it into two areas (section 6).
  - **duplicate-home** — a decision-record subject, or a design or build section number within one part, in two files.
  - **map-missing / map-stale** — no map, or a committed map out of step with the documents.
  - With `--base`, **longer** and **restated**, home by home against that commit (section 6).

## 5. Stages, and what is unproven

- **A (built).** The map (`p4 doc map`) and the check (`p4 doc check`), tested in `tool/test/govdoc.test.mjs`.
- **B (built).** Serve and finalise around the session's fold: `p4 doc home "<subject>"` prints the subject's one home, its
  line range and text, and the file's other sections (the neighbourhood); `p4 doc update` rewrites the length headers and
  the map after a fold and reports what it cannot fix (a text over the maximum, a two-home subject) for the session to fold
  or split. The commit is the ordinary flow (`branch`, `push`, `open`, `merge`); the fold stays the session's judgment.
- **C (the gate, owner-approved 30 November 2026; layers 2 and 3 built, layer 1 deferred).** Layer 2: the required run
  (`tool-tests`) refuses a governing-document pull request on any finding of section 4. Layer 3: PROCESS's starting text
  holds that only the tool changes the governing documents. Layer 1, denying the edit tools on the governing paths, waits for
  the operational-store deploy (`process/design-decisions-3.md`, the build go-ahead), and first for a way to write a fold
  without them, since a session writes its fold with them today. Flagged, not resolved here.
- **The discipline gate (built).** Section 6's tool parts, its run in `tool-tests` by the base's tool, and the handover cap. Not
  yet done: the process's own indexes and records moved to two levels, and the budgets file reserved to the owner's merge.
- **Unproven:** that folding at home and neighbourhood stays affordable and is used consistently (shown only in a real
  round); that the permission checker honours a path-scoped deny on the edit tools; the refusals at a real rate.

## 6. The discipline gate: fold, budgets, two-level indexes, archiving

- **Whose word.** The owner's "Decision: N1, P, S2" and "Decision: build the discipline gate as described, with two-level
  indexes and status-based archiving" (4 December 2026; the decision record's "The discipline gate"). Every document a role
  reads at start is governed, in every repository that runs the tool, and held as below.
- **The five refusals.** The required run runs `p4 doc check --strict --base <the base>` on the **base's** tool, so a pull
  request cannot weaken the gate that judges it. Home by home: (1) **never longer** — a home present at the base may not
  have more bytes at the head, the lines the tool writes (length headers, archive pointers) left out; a renamed home that
  keeps half its eight-word runs is the same home; (2) a home absent at the base is a **new area**, allowed and reported with
  its bytes, which the budgets count; (3) **no restatement** — added text may not repeat an eight-word run of another
  governed home, which the finding names; (4) **one home per subject**, and a current map (section 4); (5) **budgets** —
  `p4 sizes --strict` refuses a role whose start read is over its budget (`process/budgets.json`, else the config's
  `budgets`; only the owner raises one). The decision record is exempt from 1 and 3: the owner's dated words are only added,
  and an entry is read on demand.
- **Two-level indexes.** A start-read index (kind `index`) is a top index of **areas**, one entry each, a new entry only for a
  new area. An entry may point to an **area index** (kind `area`; `process/areas/` by default, else a configured group), read
  on demand, where the items go. Area indexes and archives are governed (refusals 1 and 3) but in no reading set, so they are
  not budgeted: the data behind an index grows; only what is read at start is held.
- **Split by size. Decided here:** an area index over 12,000 bytes (`AREA_INDEX_MAX` in `tool/lib/govdoc.mjs`, the one place)
  is the finding `area-over-max`: split it into two areas, each a new top-index entry.
- **Archive by status. Decided here:** an entry (a top-level bullet or a bold-led paragraph) is closed when it carries a bold
  status word in capitals, `**RESOLVED` or `**SUPERSEDED`. `p4 doc archive` moves each closed entry, whole, from its area
  index to the end of `<area>-archive.md` (then `-archive-2.md` and on, each opened when the last would pass the single-text
  maximum), leaves one pointer line (`Archived entries: …`) under the area index's title, and rewrites the map. Nothing is
  judged, rewritten or lost; an entry moves down a level. Placement stays the session's judgment; fit is the gate's.
- **The shared state.** Read at start, so held by the tool's own write: a handover's cap, and each role reading only its own
  records (build text 5, section 1).

## 7. A product under the gate

- **The config's fields** (build text 2d, section 7). `governing`: the product's governed set, in section 2's form; naming
  it turns the gate on. `reading`: per role (`arch`, `coordinator`, `root`, `watcher`, `lane`), `{ "files": [ "<path>", … ] }`,
  the product files that role reads in full at start, each governed or fixed in size; a file that grows as data (the module
  order file, `process.json`) stays out and is read on demand. A lane reads the files outside every lane's folder and those
  in its own; `lane` names them all, so its budget is the worst case. Each starting text reads its role's `reading`, and its
  old list where the product names none. `budgets`: per role, the bytes its whole start read may hold, its `reading` plus
  its process set in the copy, as `p4 sizes` adds them. **Decided here:** a product keeps its budgets in
  `process/budgets.json`, which `p4 sizes` reads before the config's field, so its approvals reserve that one small file to
  the owner's merge and leave `process.json` to ARCH. Only the owner raises a budget.
- **The required run.** `module-tests` reads `governing` from the base's config. Where it is named, a ready pull request is
  also judged by `doc check --strict --base <the base>` and `sizes --strict`, on the base's tool; where it is not, the gate
  does not run, so a product not yet prepared is unaffected. A base whose version has no gate skips it and says so.
- **The preparation.** Required before a product's first round (design part 6, section 8): one guided session folds each
  subject to one home, splits the decision records to one file per subject behind an index, makes each start-read index two
  levels, and writes the three fields and the map at the prepared sizes, in one pull request; from its merge the gate holds.
  Its brief: `process/research/canon-prep-brief.md`.
- **Unproven:** the gate on a product's run; that the prepared budgets leave room for a round's work.
