# Single-home MAP — `process/design-decisions.md` (dd1)

Experiment: fold-experiment-30nov. File audited: `process/design-decisions.md` (53,815 bytes).
Cross-checked against `process/decisions-index.md` and `design/` (via `design/00-index.md`).

One row per subject entry in dd1. "Home" = the entry's heading and line range in dd1.
"Single-home?" = whether this subject has exactly one entry here AND, per the index, is not
also carried in another file. The index attributes exactly these 20 subjects to
`design-decisions.md`; each appears once here; none is duplicated to another file by the index.

| # | Subject (heading) | Home (lines) | Single-home? | Current rule as the entry gives it (one line) |
|---|---|---|---|---|
| 1 | How the owner's marked words reach the record | 44–74 | Yes | Marked decisions reach the record through ARCH (lanes via ARCH); standing-notes are typed in the coordinator's own session; recording is carried from a file; a rewritten entry is shown once for transparency, not as a gate. |
| 2 | The owner never edits a file or types a command | 76–116 | Yes | Every owner act is a click on a full-address page or words typed into a session/form; no act asks him to edit a file or type a command. |
| 3 | The design document carries no history | 118–133 | Yes | The design (files in `design/`) states the design as it now stands and carries no history, provenance, lineage or authorship marks; only "Open" and "Unproven" remain. |
| 4 | The terms "provider" and "user" | 135–141 | Yes | A provider provides a service to other modules through an interface; a user uses another module's service through the provider's interface. |
| 5 | Session names | 143–167 | Yes | Every session carries a standard name (`PROCESS #<gen>`; `<product> <role> #<gen>`; `<product> <module> #<n>`; `<product> walk #<number>`), set with set-session-title; generation kept in the handover record. |
| 6 | PROCESS: who starts it and how others find it | 169–200 | Yes | The owner (not ROOT) starts and refreshes PROCESS; the coordinator finds the live PROCESS from its own product's roles record (`process` field), never by cross-repository read. |
| 7 | A refused act, an act that cannot be done, and naming a role to message it | 202–233 | Yes | Verify with the tool before saying an act cannot be done; re-attempt a non-substantive refusal cleanly (the three-strikes count was folded away); resolve a role to its current address from the records; ROOT registers successors. |
| 8 | When a role is refreshed, and its wake | 235–256 | Yes | A long-lived role refreshes at the first natural pause after fill reaches 50% (or at a pause where fill cannot be read); whoever archives a session also removes its scheduled wake. |
| 9 | Writing a lane's entry before the lane starts | 258–271 | Yes | A lane's record entry is written before start as a claim naming no session (`"session": null`, `"live": true`), then rewritten with the address once start returns; the tool accepts that one fill-in only. |
| 10 | Codex — Claude Code first, Codex later | 273–282 | Yes | Process4 proceeds on Claude Code; Codex unknowns are filled from the owner's OpenAI-account work later; until then Codex is unsupported and nothing waits on it. |
| 11 | The reading values and how they are measured | 284–331 | Yes | Four figures: single text 60,000 B (24,000 on Codex), set 175,000 B, starting text 8,192 B / ≤10 rules, refresh fill 50%; a cut read is silent; a session reads its own fill from `get_session`. |
| 12 | What a role reads | 333–364 | Yes | A job reads ARCH's decision record; research is background read through an index; each role reads whole files holding only what it acts on; PROCESS reads every design file. |
| 13 | The smaller readings (part 10, section 1, item 7) | 366–378 | Yes | The smaller interpretive readings stand as recommended, each settled in its home design section. |
| 14 | Onboarding and setting up a product | 380–435 | Yes | PROCESS starts one onboarding lane per product; the owner reads the product via a read-only session and makes every settings change by click; one token per service, made once, with every lifetime permission. |
| 15 | Claude accounts, the environment's settings, and an account switch | 437–467 | Yes* | PROCESS and its products run under one Claude account (a switch moves PROCESS too); before ROOT starts, the environment is checked for the permissions-management settings; idle compaction is off. |
| 16 | Publishing a release, and where secret values are kept | 469–508 | Yes | Installer/updater are proven on a dev account before any release; on the owner's approval ARCH publishes with a release token; production signing keys and Process4's secrets stay in the sessions' environment; products may keep their own repo secrets. |
| 17 | Moving a product to a Process4 version | 510–539 | Yes | The owner's one coordinator-session instruction is his approval; ARCH sets process config to the latest/named commit by PR, then replaces the workflow by a second PR; each session fetches its own read-only copy. |
| 18 | A tranche opens: from main, by ARCH, with its scope | 541–573 | Yes | ARCH opens a tranche (no owner approval) from main's newest commit and records its scope; only in-scope requirements are work, notices/flaws always are. |
| 19 | A tranche ends: clean, merged with its flaws named, or dropped | 575–613 | Yes | A tranche ends clean on partial walks; otherwise the owner chooses merge-with-flaws-named or drop; a drop restores main's module files via `p4 drop`. |
| 20 | An urgent fix while a tranche is open | 615–621 | Yes | The open tranche is paused on the owner's word; the fix is built as its own tranche from main and merged; the paused tranche then takes main in and continues. |

\* Row 15 "Single-home? Yes" with a caveat: the subject has one entry in dd1 and is not
duplicated to another file, but its **heading differs from the index's subject title** (the
index adds "(idle compaction off among them)"). See audit defect S2.

## Cross-entry rule restatements noticed (detail in the audit)

- The rule "the live PROCESS is found in the product's own roles record; a cross-repository
  read is refused" appears in both entry 6 (lines 180–186) and entry 7, point 3 (lines
  219–220). Consistent restatement; flagged as a possible DUPLICATE (D1).
- Entry 6 (lines 171–176) and entry 8 (lines 237–245) both describe the PROCESS refresh
  (owner present; PROCESS rewrites its handover; asks the coordinator). Minor overlap; flagged
  as a possible soft duplicate (D2).

## Header-level note

The dd1 preamble (line 9) states the record "is kept in two files, this one and
`design-decisions-2.md`." The index and `design-decisions-3.md` show a third file now exists.
See audit defect S1.
