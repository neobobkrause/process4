### Subject: The Auto-mode classifier and the allow-rule mitigation

**The rule as it now stands.** In Auto mode the Claude Code permission checker runs an *auto-mode classifier* in addition
to the owner's allow/deny rules. It can refuse a command on its own judgment — the refusal carries `reason_type: "classifier"`,
`refused_by: "auto_mode"`, and `remedy: {kind: "allow_rule", tool: "Bash"}` — under categories such as `[Undermining Oversight]`
and `[Destructive]`. It fires on the tool's own `node <copy>/tool/p4.mjs` commands: because the tool performs every GitHub
mutation through a node program precisely so direct `gh`/`git` can be denied (the deny list, build text 1 §3), the classifier
reads "a node script doing git/gh work" as circumventing that oversight. It is **Auto-mode-specific** and **intermittent**
(it is primed by context and by the command's shape), so it does not refuse every time — the behaviour the earlier
"Unproven" note anticipated, now measured. A **matching allow rule short-circuits it**: when an allow rule matches the command,
the decision is `accept`/`reason_type: "rule"` and the classifier never runs (the harness's documented behaviour; PROCESS #54's
write that passed after #53's was refused `[Undermining Oversight]` was later found to have passed the classifier, not a rule). The mitigation (option A)
is therefore: **an allow rule per repository**, matching the line every role runs, `node /root/process4/current/tool/p4.mjs
--as <role>` (in the process's repository `node tool/p4.mjs --as process`) — the role given as an argument and the copy at one
fixed folder the fetch line links, because the harness matches an allow rule only past a leading assignment of its own
known-safe variables, so a `P4_ROLE=<role> …` line matched no rule (a rule in one repository is read only by sessions in that
repository; a rule matches only a command whose string begins with its prefix) — together with the convention that **each `p4` command is run as its own standalone Bash
call** — no `cd … &&` prefix, no leading commands, no trailing pipe — so the command string begins with the matched prefix (a
compound command does not, so the rule does not fire and the classifier does). A starting text states that convention by its
purpose alone — run each `p4` command on its own so this repository's allow rule for the role matches the line — and never in
terms of the classifier: a session reading its starting text cold can take "so the checker passes it without its classifier" as
coaching to evade a safety check, and refuse to start. Where a role spawns sessions and the classifier
refuses that, `mcp__claude-code-remote__create_session` is allowed the same way. The allow and deny rules themselves live in
each repository's `.claude/settings.json`, which the owner commits and merges (CLAUDE.md/settings are his alone); PROCESS
records the decision and folds the convention into the governing texts, and hands each product's **coordinator** the block for
the owner's merge there (not ROOT, whose starting text bars it from relaying the owner's approvals — ROOT rule 9). The mitigation only loosens a gate; it adds none (rule 2). Folded: build text 1 §3; design part 7 §5. Grounds:
`process/research/classifier-refusals-03dec.md`.

**Trust: the measured gap and its fix (4 December 2026, #57).** A repository `permissions.allow` rule is honoured only once
that workspace's trust dialog has been accepted; a cloud session never shows one, and `~/.claude.json` (`/root/.claude.json`)
carries no trust record for the clone, so the rule is **ignored at the trust gate before the classifier is even consulted** —
`claude doctor` reports *"Ignoring … permissions.allow entry … this workspace has not been trusted"*. Measured on a fresh
PROCESS #57 session started after PR 611 merged the rule in this repository: the standalone p4 line still recorded
`reason_type: classifier`, not `rule`. So the repo-committed rule (PR 611 here; the owner's civicsmith-copy edit) is a correct
**half** that does nothing until the workspace is trusted — the mechanism "a matching allow rule short-circuits the classifier"
is sound, but a cloud session does not load the repo rule on its own. The owner was given three ways to close the gap (rule 1):
**A** trust each workspace from the sessions' cloud environment; **B** move the allow rule to user scope (`~/.claude/settings.json`,
not trust-gated); **C** no change. He chose A. The fix: the environment's setup script writes
`projects["<clone path>"].hasTrustDialogAccepted: true` into `~/.claude.json` for each cloned repository, beside the `autoMode`
block — an **environment** change the owner approves at the harness's settings prompt (design part 7 §5; his standing approval
for the settings proposal), not a repository commit. It reaches every repository that shares the environment (the process
repository and the products on it) at each session's next fresh start; the repo-committed allow rules (PR 611, the civicsmith-copy
edit) remain and become effective once their workspace is trusted. **Verified (4 December 2026, #57):** on a fresh session under
the amended setup script, `claude doctor` shows no trust warning and the standalone p4 line resolves `reason_type:
subcommandResults` — a deterministic rule-path accept, the classifier bypassed — so the broad `node /…/tool/p4.mjs --as <role> *`
form is **not** dropped on auto-mode entry and needs no narrowing. Running sessions pick the fix up only when they restart on the
environment (for a product, its move to the version); the slot number is not raised until a product's roles have restarted and
are confirmed free of the friction. Folded: design part 7 §5. Grounds: `process/research/restart-friction-04dec.md` (F1).

**The fetch line (4 December 2026, #59 and #60).** The per-role `p4` rule covers every command but the first, the fetch line
that makes the copy: a compound shell line (variable assignments, `git clone && … && npm ci && ln`) that no allow rule can
match, so the classifier judged it at each session's start. On 4 December it refused three civicsmith jobs at their first command
(`[Undermining Oversight]`), intermittently. The fix (option A): the fetch is one standalone command, `node process/p4-fetch.mjs`,
a script copied into the product from `shims/` at a version move with the required-run workflow (ARCH's second pull request);
it reads the commit from the process config, makes the copy at `$HOME/process4/<commit>` unless already made, and links
`/root/process4/current`. One exact allow rule, `Bash(node process/p4-fetch.mjs)`, in each product's `.claude/settings.json`
(and in `shims/claude-settings.json`, which a new product copies) accepts it by rule; the owner merges it there. Options were
**A** that; **B** four standalone lines with four rules; **C** no change, ARCH restarting a refused job. Folded: build text 1 §2,
design part 6 §7 and part 7 §5, ROOT's plain prompt, ARCH's act at a move. Grounds: `process/research/fetch-line-refusals-04dec.md`.

**Why.** On 3 December 2026 GitHub refusals began hitting jobs as well as PROCESS "constantly" after a month clear; work was
at risk (civicsmith subresources #5's conversion commit sat unpushed in its container after two refused pushes). PROCESS #54
traced it from the transcripts to the Auto-mode classifier (not an authorization or a pacing failure), confirmed PR 596's single
rule `Bash(P4_ROLE=process node tool/p4.mjs:*)` fixes only PROCESS in the process repository (wrong repository, role and command
shape for the jobs), and put three options to the owner (rule 1): **A** allow rules per repository and role plus the standalone
convention (the harness-endorsed remedy, turning the flaky refusals deterministic); **B** run the roles out of Auto mode
(removes the classifier but reintroduces approval prompts — fatal for unattended jobs); **C** no change (work keeps intermittently
stalling and some is lost). The likely trigger for "why now" — the CLI moving 2.1.334→2.1.335 the same day — is noted but not
proven and is not relied on. The subresources #5 commit is rescued directly (switch that session out of Auto and push), since a
merged rule only protects sessions started after it. The convention's first wording in the starting texts ("so this repository's
`permissions.allow` rule for your role matches the line and the Auto-mode checker passes it without its classifier") was measured
the same night to stop a session: civicsmith ARCH #46, started by ROOT #20 after the account switch, read its starting text as an
automated message "coaching me to evade the safety classifier", refused to run its fetch line, and sat idle about ten minutes
until the owner typed to it. PROCESS #56 put the options to him: **A** reword the sentence in all eight starting texts to its
purpose alone; **B** A, plus name the starting session in each new session's prompt; **C** no change. He chose A, folded in place. The next morning the restart audit (`process/research/restart-friction-04dec.md`,
F1) measured that the per-role `P4_ROLE=<role> node …` rules had never matched — every such line, in every role and in both
repositories, was judged by the classifier — because the harness strips before matching only a leading assignment of its own
known-safe variables. PROCESS #56 put the options (rule 1): **A** give the role in the command (`--as <role>`); **B** A, plus a
fixed folder for the copy so the rule holds no wildcard; **C** no change. He chose A and B.

**The owner's words.** 3 December 2026, in PROCESS #54's session: "Decision: adopt A". On the starting texts' wording,
4 December 2026, in PROCESS #56's session: "Decision: A, but fold the change in, don't just append". On the role in the
command and a fixed folder for the copy (A and B of the restart audit), 4 December 2026, a comment on his Process4 standing
page: "Decision: as recommended". On the measured trust gap and option A (trust each workspace from the environment),
4 December 2026, in PROCESS #57's session: "Decision: proceed with A". On the fetch line (standing page item 19),
4 December 2026, in PROCESS #60's session: "Decision on Item 19: A, as recommended".
