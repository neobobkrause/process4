# Research area: sessions
Archived entries: `research-sessions-archive*.md`, moved there by `p4 doc archive` (resolved or superseded; read on demand).

- **Merged/ended-job sessions not archived under a halt** — `coordinator-flaws-04dec.md` §2: 17 ended jobs with
  sessions unarchived is expected paused housekeeping; archiving is an owed act, not stop-gated, and the `anomalies`
  view surfaces all of them for clearing on resume. No correctness/restart impact. **RESOLVED: no flaw.**
- **The account-switch stop said "safe" seven minutes early** — `switch-stop-07dec.md`: a queued message woke an
  interrupted job, which pushed after ARCH reported every job stopped; options A (no change), B (archive job sessions
  before a switch), C (idle and head check at every stop). Decided B, 7 Dec (accounts.md).
- **The environment's setup script, copied for an account switch** — `environment-setup-script-07dec.sh`: BioDefault's
  script, exact, for the new account's PROCESS to propose by approval card (its settings page refused a paste).
