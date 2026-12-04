# The discipline gate: fold, right home, never longer — for every document a role reads at start (4 Dec 2026)

The owner (4 Dec, PROCESS #59): "Rules aren't followed. Gates must be. How do we institute a gate that enforces the needed
discipline? — fold, only add when a new area; always in the right home; change must never increase the document length. The
research index must be a governed document — as must every document that is read at the start. The same gated discipline must
be instituted for all civicsmith's (and all products) roles. Process4 must enforce that discipline." With it: "Decision: N1, P,
S2" (`read-budget-04dec.md`). Grounds: `read-budget-04dec.md`, `arch-reading-04dec/`.

## What is governed

**Every document any role reads at start**, in every repository that runs the tool, plus the design and build texts (read on
demand, kept by the same writer). In the process's repository: the design, the build texts, the starting texts, the map, and the
indexes — `process/research/README.md`, `process/decisions-index.md`, `process/README.md`, `build/README.md`. In a product: the
files its roles read at start, named per role in its process config (`reading`, below) — the decision records' indexes, the
ranking page, the module list's order file, a lane's research index and design-page links. A document read only on demand (a
research file, a decision entry, a design part outside a role's core) is governed for placement but not budgeted.

Each governed document has **homes**, read by the tool (the map, build text 7): a design/build section, a decision subject, an
**index entry** (a new kind: each top-level bullet or bold-led paragraph of an index), a whole file.

## The gate: five refusals, in the required run, on the base's tool

`p4 doc check --strict --base <sha>` (process: `tool-tests`; product: `module-tests`, which already runs the tool fetched at
the **base's** version, so a pull request cannot weaken the gate that judges it). It compares head with base, home by home:

1. **Never longer (fold).** A home that exists at the base may not be longer at the head (bytes). A change to it must fold:
   rewrite so the home is no longer than before. Length headers and the map are excluded (the tool writes them).
2. **Only add for a new area.** A home absent at the base (a new section, subject, index entry or file) is allowed: that is a
   new area. Its bytes are not free — they count against the budgets (5).
3. **Right home, no restatement.** Added text may not repeat any run of 8 words found in another home of the governed set
   (the measure the growth study used; boilerplate lines such as length headers and status lines are excluded). A rule stated
   twice is refused, naming the other home: the change goes there instead.
4. **One home per subject** (built): a subject or section number in two files is refused; the map must be current.
5. **Budgets (N1).** Each role's start read — the process texts in its reading set plus its product core — is measured against
   its budget in `process/reading-sets.json` (process) and the product's config (product), set at today's size. A change that
   leaves any role over its budget is refused. So a new area in a core must be paid for by folding elsewhere in the same core,
   or go to a reference read on demand. A resolved thread leaves the research index for an archive read on demand.

Two exemptions, both required by other rules: the owner's exact dated words in a decision entry are added, never edited (a
decision entry is read on demand under S2, so it is not budgeted, and refusal 1 exempts the dated-words lines); the owner's
approvals and the forbidden-commands list are his alone.

**Who may raise a budget.** Only the owner. Enforced: the budgets live in a file the standing approvals reserve to his merge,
as CLAUDE.md and `.claude/settings.json` are now (`process/budgets.json`; a product's in its own reserved file). That needs his
own change to the approvals (PROCESS drafts the text; he merges).

## The shared state read at start

The records live in the store, not git, so the gate there is the tool's own write: `state write` refuses a handover over a cap
(8,000 bytes), and each role reads only its own records plus the `brief` (as O2 made ARCH). The round record is read only by its
writer.

## Products (P), and how the discipline reaches them

The 1 Dec preparation, carried out while civicsmith is stopped: PROCESS writes the brief; the owner starts one write-enabled
session on civicsmith's repository with it; PROCESS guides it. It folds each subject to one home, moves both decision records to
one file per subject behind an index (S2), gives each role's documents an index, names each role's core in `process.json`
(`reading`) and its governing set (`governing`), and sets the budgets at the prepared size. From then on civicsmith's
`module-tests` refuses any change breaking the five rules, on the tool of the base. Every product onboarded later is prepared
the same way before its first round (design part 6 §8).

## S2 for the process's own records

`process/design-decisions*.md` become `process/decisions/<subject>.md`, one per subject, behind `process/decisions-index.md`
(the only part read at start). No file outgrows the maximum; dated words are added inside their own subject's file.

## Order of building (each a pull request, folded into design part 5 §1–3, part 6 §5, build text 7, the dd entry)

1. The tool: homes for indexes; `doc check --base` with refusals 1–3 and 5; product `reading` and budgets in `sizes`; the state
   handover cap. Tests.
2. The process's repository brought within the gate: the research index cut to live threads (archive file), S2 for the decision
   records, budgets file; the workflow passes `--base`.
3. The approvals text reserving the budgets file to the owner (drafted for him; he merges).
4. The product side: `shims/module-tests.yml` runs the gate; the P brief; the guided civicsmith session; civicsmith moves once.
