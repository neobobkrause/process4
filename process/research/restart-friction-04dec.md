# civicsmith's restart on the new account: the friction audit (4 Dec 2026)

PROCESS #56, on the owner's ask (4 Dec): "You really should look at the transcripts of ARCH and coordinator… You need to
work with these sessions/roles to determine whether they are flaws that can/should be fixed." Grounds: four workers read the
whole transcripts of ROOT #20 (and the abandoned first ROOT attempt), watcher #40, ARCH #46, coordinator #25, and the
refreshed cohort coordinator #26, ARCH #47, watcher #41; ROOT #20's own report; the harness documentation
(code.claude.com/docs/en/permissions, "Wrappers"); and my own session's permission decisions. Friction took roughly
13–22 of every 30–35 minutes of a role's time; no act was refused outright.

## Findings, by cause

**F1. The `p4` allow rules never match (all roles, both repositories).** Every `P4_ROLE=<role> node …/tool/p4.mjs …` line, standalone
or not, carried `permission_decision: {decision: accept, reason_type: classifier}` — 67 of 67 Bash calls in ROOT/watcher, 41 of 41
in the refreshed cohort, and my own `P4_ROLE=process node tool/p4.mjs latest-version` (00:19Z). Read/Grep show `reason_type: rule`,
so rules are read. The harness documents why: "Claude Code also strips a leading assignment of certain known-safe environment
variables… An allow rule won't match past an assignment of any other variable." `P4_ROLE` is not among them. So the classifier
mitigation ("Decision: adopt A", 3 Dec; dd4) rests on a rule that cannot fire: every p4 command still runs on the classifier's
judgment, and one refusal stalls a role. (The dd4 entry's "measured" rule-accept of #54's write is not reproduced; it may have been
read from a decision that was not the p4 line.) **A design question for the owner** — options below.

**F1 — measured after the A+B fix (4 Dec, PROCESS #57).** The deeper premise is now in doubt. #57 started a FRESH
session on the new account AFTER PR 611 merged the repo allow rule, confirmed `.claude/settings.json` holds
`permissions.allow: ["Bash(node tool/p4.mjs *)"]`, and ran the standalone line `node tool/p4.mjs --as process state read
handover-process` (no `P4_ROLE=`, no prefix, no pipe — exactly the shape A/B prescribe). Recorded `permission_decision`:
`{decision: accept, reason_type: "classifier", source: "config"}` — **the classifier, not the rule.** Same session's `Read`
calls record `reason_type: "rule"` (built-in defaults fire), so rule-accepts do happen; the p4 Bash rule did not. This rules
out #56's "settings load only at session start" explanation and resolves option A's own "Unproven until measured: that auto
mode keeps a node-script rule": as measured, **A/B does NOT produce `reason_type: rule`; the allow rule does not short-circuit
the auto-mode classifier.** This contradicts what dd4's classifier entry and design 7b §5 assert as established ("a matching
allow rule short-circuits it… the classifier never runs") — for which there is no reproduced positive evidence. Environment
read: `~/.claude/settings.json` (the setup script's file) carries the `autoMode` block and `idleCompaction` but **no
`permissions.allow`**; `launcher-settings.json` carries only harness `permissions.deny`; the p4 allow rule lives only in the
repo file.

**F1 — ROOT CAUSE CONFIRMED (4 Dec, #57): the WORKSPACE-TRUST gate.** `claude doctor` in this cloud session prints, verbatim:
"Ignoring 1 permissions.allow entry from .claude/settings.json: this workspace has not been trusted. Run Claude Code
interactively here once and accept the trust dialog, or set `projects["/home/user/process4"].hasTrustDialogAccepted: true` in
/root/.claude.json." Claude Code applies a PROJECT `.claude/settings.json` `permissions.allow` entry only after the workspace's
trust dialog is accepted (docs: permissions.md, "Project allow rules and workspace trust"); a cloud session has no interactive
trust dialog and `/root/.claude.json` holds `projects: {}` (no entry for the repo), so the repo rule is **ignored at the trust
gate — before auto mode ever evaluates it**, and every p4 line falls through to the classifier. This is the whole cause of the
measured `reason_type: classifier`. Corollaries: (1) the design/dd4 claim "a matching allow rule short-circuits the classifier"
is TRUE (decision order: allow/ask/deny resolve first, classifier only when nothing matches — permission-modes.md); the flaw is
the premise that a repo-COMMITTED rule is *in effect* in a cloud session — it is not, without trust. (2) PR 611's repo-resident
rule, and civicsmith's pending repo-settings PR, are both INERT in cloud — repo rules can't self-trust (HOLD the civicsmith PR).
(3) `autoMode.classifyAllShell` is ruled out (unset in `~/.claude/settings.json`, absent from `launcher-settings.json`).
Residual, to MEASURE after a load-fix (not guess): whether the broad `node tool/p4.mjs *` form then survives auto mode's
"drop broad allow rules on entry" (permission-modes.md: `Bash(*)`, `Bash(python*)`, `Bash(timeout *)`, wildcard-leading rules
dropped; "narrow rules like `Bash(npm test)` stay"); the rule's concrete `tool/p4.mjs` prefix suggests it survives, but it is
undocumented — narrow per-subcommand if the measurement shows a drop.

**F1 — the fix family (put to the owner; env/setup-script change, his approval-prompt click).** Because repo rules need trust
and cloud sessions can't self-trust, the rule must be made to LOAD by a change to the sessions' cloud environment (the setup
script writes `~/.claude/*`), not by a repo commit:
- **A — trust the workspace (recommended; `claude doctor`'s own fix):** the setup script writes
  `projects["<repo path>"].hasTrustDialogAccepted: true` into `/root/.claude.json` for the process repo and each product repo.
  Keeps rules repo-resident and owner-merged (the existing design, PR 611 untouched); least disruptive; just adds the missing
  trust. Then measure `reason_type` and narrow the rule only if auto mode drops the broad form.
- **B — move the allow rule(s) to user scope:** put them in the env's `~/.claude/settings.json` (setup script), beside the
  `autoMode` block — user-scope allow rules are not subject to the project-trust gate. Rules then live in the environment, not
  the repos; one env serves all repos; abandons repo-committed/owner-merged rules.
- **C — no change:** roles keep running on the classifier; intermittent refusals stall a role until retried.
Both A and B are an environment change the owner approves at the harness prompt (design part 7 §5; his standing approval for the
settings proposal). dd4's classifier entry and design 7b §5 (which say the repo `permissions.allow` is read and works) need the
trust requirement folded in once he chooses — HELD until his word.

**F1 — RESOLVED (4 Dec, PROCESS #57).** The owner's "Decision: proceed with A" (4 Dec, #57 session). BUILT: the BioDefault
setup script now writes `projects["<clone path>"].hasTrustDialogAccepted: true` into `~/.claude.json` for each cloned repo
(idempotent; owner-approved at the harness settings prompt). VERIFIED on a fresh session (archived one-shot worker): `claude
doctor` shows no "has not been trusted" warning and the standalone p4 line resolves `reason_type: subcommandResults` — a
rule-path accept, classifier bypassed; the broad `node tool/p4.mjs --as <role> *` form is NOT dropped on auto-mode entry, so no
narrowing is needed. Folded into dd4's classifier entry and design 7b §5. Reaches running sessions only on restart; a product
collects it on its move to the version, after which its slot number may be raised. civicsmith-copy shares BioDefault, so the one
change fixes it too. The repo-committed allow rules (PR 611 here; the owner's civicsmith-copy edit) stay and become effective
once their workspace is trusted. The approvals-route wording (dd4) corrected: a settings/approvals block routes to a product's
coordinator, not ROOT (ROOT rule 9).

**F2. A service record could not return to an earlier value (tool fault — FIXED here).** `serviceWriteRecord` keyed each
`record.put` by its content hash alone, so A→B→A folded into the first A's event: the service wrote nothing and the tool printed
"wrote". Measured: coordinator #26's lift `{stopped:false}` twice "wrote 37 bytes" and the stop still read true (00:11Z); it got
through only by adding a `since`. The same silently drops a standing note's removal back to an earlier list, a round record
returning to an earlier shape, and any toggle. Fixed: an update that knows the record it read skips only a write equal to it (the
GitHub backend's K1 rule) and otherwise sends a fresh event under a unique key; making the records keeps the content key.
`tool/lib/stateservice.mjs`, `recordstore.mjs`; three tests in `tool/test/recordstore.test.mjs`. PROCESS authority (a broken tool).

**F3. A role's required reading can fail silently on `$HOME`.** The texts name the copy as `$HOME/process4/<commit>/…`; `$HOME` is
`/root` while sessions work in `/home/user/<repo>`, and the file-reading tool does not expand `$HOME`. Coordinator #25's first Read
failed ("File does not exist") and it never read the design; acting without part 6 §7 it told ARCH to HOLD the move and put a
needless question to the owner. A starting-text matter (owner's word).

**F4. Seed prompts read as untrusted.** A seed from `create_session` reaches the model as a background event. ARCH #46 refused it
(fixed by the classifier-clause fold, PR 606); ARCH #47 and watchers #40/#41 still spent 1–2.6 min verifying before the fetch line.
Residual; option B of 4 Dec (name the starter in the seed) remains available.

**F5. Tool output and help.** `p4 help` exits 1 with names only (`--help` works); `p4 words` has no read; `p4 state write` with no
record says "no record is named undefined"; `dashboard --html` ends with `ok`, so the panel HTML must be stripped by hand; outputs
carry headers and `ok` lines that break reuse; the pacing message prints raw floats ("one every 1.5384666666666666 minutes").
PROCESS authority (tool corrections), no gate.

**F6. Pacing with nothing else running.** A coordinator's one-line record waited 241 s ("one every 6.15385 minutes"), because
`branch` is paced as a push and the role's share is small; ARCH waited 41 s. While development is stopped no other session writes.
The shares are the owner's decision (GitHub limits, K1–K5): a design question.

**F7. Unclear text, stale records.** The stop's lift names no command ("Lift it the same way"); ARCH does not know what to do with a
lift typed to it (it relayed and idled); ROOT has no written way to find the new-account PROCESS after a switch (ROOT's own report);
civicsmith's record keeps the 17th move's lift-for-a-move precedent; the coordinator's handover pointed at an old-account panel; the
lanes record still names an old-account ux lane live; ARCH's handover is a 33 KB log of every generation, which ARCH rebuilds by
script. Mostly starting-text and record matters (owner's word, or the product's own records).

**F9. The store's role view keeps the old account's sessions (ARCH #47's report).** `statuses` resolves each role from the
session facts the `sessions --from` feed gives; the old-account sessions were never marked archived, so it showed ARCH #45 etc.
with conflicts, and open_no_session/merged_not_archived listed old jobs. A hand-written feed entry with `"archived": true` already
retires a session by id (no harness listing needed) — told to ARCH. Resolving roles from the roles record instead is a design
question (C4). Also `statuses` read slots.number null while a slot-number note stood (the dashboard read the note): FIXED (#56,
display only) — `/statuses` now reads the standing-notes record; service test; Worker redeployed. Then ARCH found the feed itself
refused to retire a session whose stored `created` body it could not reproduce (the created fact's 409 skipped the archived
fact): FIXED (#56) — `sessions --from` sends an archived entry's archived fact whatever its created fact answers.

**F8. Harness and environment, not the process's.** Messages from other sessions wait for the end of a turn (the coordinator's HOLD and
retraction reached ARCH 6 min late); a 170 s `git fetch` timeout; the harness's stop hook fires on an unpushed commit during a pacing
wait; republishing another generation's artifact requires reading the whole live page first (25,000-token Read limit).

## Options for the owner (rule 1, "no change" included)

**On F1 (the allow rules):**
- **A. Put the role in the command, not in an environment variable.** The tool takes `--role <role>` (P4_ROLE still read, for
  sessions already running); every starting text's `p4` becomes `node <copy>/tool/p4.mjs --role <role>`; each repository's
  `.claude/settings.json` allow rule becomes `Bash(node /root/process4/*/tool/p4.mjs *)` (product) or `Bash(node tool/p4.mjs *)`
  (here), which the owner merges. Unproven until measured: that auto mode keeps a node-script rule with a wildcard path (it drops
  "broad" interpreter rules); measure `reason_type: rule` after the merge.
- **B. A fixed path for the copy.** As A, plus the fetch line also makes `/root/process4/current` point at the fetched copy, so the
  rule has no wildcard in its path (`Bash(node /root/process4/current/tool/p4.mjs *)`), the narrowest form auto mode keeps.
- **C. No change.** The roles run on the classifier, as they have; a refusal stalls one until it is retried.
- **Taken: A and B** ("Decision: as recommended", 4 Dec, standing page). The flag is `--as <role>` (not `--role`, which `brief`
  already uses). The fixed folder `/root/process4/current` also ends F3 for the copy's texts: they now name a literal path.

**On F3 ($HOME):** write the copy's path as `/root/process4/<commit>` in the starting texts (the cloud's home), or have the fetch
line print the absolute path to read from; or no change.

**On F6 (pacing):** let a role borrow the idle shares while development is stopped (or below a load), or no change.

**On F7:** each a small starting-text fold (the lift's command, a lift typed to ARCH, PROCESS re-linking after a switch), put together.
