# Notes and figures — dd1 audit

Experiment: fold-experiment-30nov. File audited: `process/design-decisions.md`.

## Counts

- **Subjects (entries) in dd1:** 20. The index attributes exactly these 20 subjects to
  `design-decisions.md`; each appears once in the file (single-home within the file holds); none
  is duplicated to another file by the index.
- **Defects by kind:**
  - STALE: 3 (S1 preamble "two files"; S2 entry-15 heading vs index title; S3 entry-15 "stays
    open with him" vs design part 10 §1).
  - CONTRADICTION — NEEDS-OWNER: 0. CONTRADICTION — RESOLVED-BY-LATEST: 3 (shown as evidence the
    folds were done correctly, not as defects: who-starts-PROCESS; production keys; no-repository-
    secrets).
  - DUPLICATE: 1 asserted-but-consistent (D1, PROCESS-found-in-own-roles-record rule in entries 6
    and 7) + 1 possible/soft (D2, PROCESS-refresh steps in entries 6 and 8).
  - Observations/uncertainties (unclassified): 2 (model name `claude-opus-5-5` in entry 11; entry
    3's sourcing of the 27 Nov "C & D" decision).

## Byte size of the audited file

- `process/design-decisions.md`: **53,815 bytes** (under the 60,000-byte single-text maximum on
  Claude Code; `design-decisions-2.md` is 58,018 and `design-decisions-3.md` 23,640).

## Effort

- **Files/sections read:**
  - `process/design-decisions.md` (full), `process/decisions-index.md` (full),
    `process/design-decisions-3.md` (first 5 lines only, to confirm file count).
  - Design, via `design/00-index.md`: `00-index.md` (full), `01-purpose-owner-and-decisions.md`,
    `01b-purpose-and-the-owner.md`, `05-reading-and-documents.md`, `05b-records-of-decisions.md`,
    `05c-short-texts-two-documents.md`, `07-harness-claude-code.md`,
    `07b-unproven-acts-settings.md`, `04-roles-and-sessions.md`, `04b-roles-and-refresh.md`,
    `04c-root-and-the-watcher.md`, `03-tranche-rounds-walks-and-release.md`,
    `03b-the-tranche-and-release.md`, `06-rules-permissions-and-changing-the-process.md`,
    `06b-the-approvals.md`, `06d-changing-the-process.md`, `06e-process4-develops-itself.md`,
    `10-open-and-unproven.md` (each read in full), plus `02-modules-jobs-tests-and-the-notice.md`
    (targeted greps for scope/requirement/provider only, not full).
  - Directory listings of `process/`, `process/research/fold-experiment-30nov/`, `design/`,
    `shims/`.
- **Rough bytes read:** ~175,000 bytes (dd1 53,815 + index 3,367 + design files ~115,000 + partial
  grep output + listings).
- **Tool calls:** ~16 (1 preamble bash listing; batched reads of dd1+index+design-index; several
  batched design-file reads; 2 greps; 1 shims/dd3 bash check; 3 Write calls for the outputs).

## Method notes

- Each entry's "rule as it now stands" was checked against the design section(s) it cites (found
  via `design/00-index.md`), and against the latest dated owner decision quoted within the entry.
- STALE was reserved for a divergence from the current design or from the entry's own latest
  quoted decision. Where a reversal was correctly folded (rule restated to the latest, both sets
  of words kept), it is logged under CONTRADICTION/RESOLVED-BY-LATEST as evidence of looking, not
  as a defect.
- No owner words were edited, paraphrased or "cleaned up"; all quotations are verbatim with their
  dates and locations. No NEEDS-OWNER contradiction was resolved and no defect was fixed —
  classified and presented only.
- Uncertain items were flagged rather than asserted (model-name oddity; entry-3 sourcing; D2
  soft overlap).
