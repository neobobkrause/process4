# The record of the owner's decisions about the Process4 design, fourth file

PROCESS is the only writer of this record (design part 5, section 5). It continues `design-decisions.md`,
`design-decisions-2.md` and `design-decisions-3.md`, which say how the record works; all four files are read through
`decisions-index.md`. This file was opened because `design-decisions-3.md` had reached the ~60,000-byte mark (part 5,
section 2); it takes each new subject the same way, by the established file-to-file split, until it nears 60,000 bytes.

## Entries

### Subject: The Auto-mode classifier and the allow-rule mitigation

**The rule as it now stands.** In Auto mode the Claude Code permission checker runs an *auto-mode classifier* in addition
to the owner's allow/deny rules. It can refuse a command on its own judgment — the refusal carries `reason_type: "classifier"`,
`refused_by: "auto_mode"`, and `remedy: {kind: "allow_rule", tool: "Bash"}` — under categories such as `[Undermining Oversight]`
and `[Destructive]`. It fires on the tool's own `node <copy>/tool/p4.mjs` commands: because the tool performs every GitHub
mutation through a node program precisely so direct `gh`/`git` can be denied (the deny list, build text 1 §3), the classifier
reads "a node script doing git/gh work" as circumventing that oversight. It is **Auto-mode-specific** and **intermittent**
(it is primed by context and by the command's shape), so it does not refuse every time — the behaviour the earlier
"Unproven" note anticipated, now measured. A **matching allow rule short-circuits it**: when an allow rule matches the command,
the decision is `accept`/`reason_type: "rule"` and the classifier never runs (measured — PROCESS #53's `state write` was
refused `[Undermining Oversight]`, PROCESS #54's identical write passed once PR 596's rule matched). The mitigation (option A)
is therefore: **an allow rule per repository and per role**, matching the exact `P4_ROLE=<role> node <copy>/tool/p4.mjs`
invocation each role runs (a rule in one repository is read only by sessions in that repository; a rule matches only a command
whose string begins with its prefix), together with the convention that **each `p4` command is run as its own standalone Bash
call** — no `cd … &&` prefix, no leading commands, no trailing pipe — so the command string begins with the matched prefix (a
compound command does not, so the rule does not fire and the classifier does). Where a role spawns sessions and the classifier
refuses that, `mcp__claude-code-remote__create_session` is allowed the same way. The allow and deny rules themselves live in
each repository's `.claude/settings.json`, which the owner commits and merges (CLAUDE.md/settings are his alone); PROCESS
records the decision and folds the convention into the governing texts, and hands each product's ROOT the block for the owner's
merge there. The mitigation only loosens a gate; it adds none (rule 2). Folded: build text 1 §3; design part 7 §5. Grounds:
`process/research/classifier-refusals-03dec.md`.

**Why.** On 3 December 2026 GitHub refusals began hitting jobs as well as PROCESS "constantly" after a month clear; work was
at risk (civicsmith subresources #5's conversion commit sat unpushed in its container after two refused pushes). PROCESS #54
traced it from the transcripts to the Auto-mode classifier (not an authorization or a pacing failure), confirmed PR 596's single
rule `Bash(P4_ROLE=process node tool/p4.mjs:*)` fixes only PROCESS in the process repository (wrong repository, role and command
shape for the jobs), and put three options to the owner (rule 1): **A** allow rules per repository and role plus the standalone
convention (the harness-endorsed remedy, turning the flaky refusals deterministic); **B** run the roles out of Auto mode
(removes the classifier but reintroduces approval prompts — fatal for unattended jobs); **C** no change (work keeps intermittently
stalling and some is lost). The likely trigger for "why now" — the CLI moving 2.1.334→2.1.335 the same day — is noted but not
proven and is not relied on. The subresources #5 commit is rescued directly (switch that session out of Auto and push), since a
merged rule only protects sessions started after it.

**The owner's words.** 3 December 2026, in PROCESS #54's session: "Decision: adopt A".

### Subject: The control panel shows the build plan's progress

**The rule as it now stands.** The control panel's display half (the dashboard, D1) now shows, for a conversion purpose, how
far the build plan has got: on the current purpose's focus box it reads *"N of M modules converted (P%)"* with the remainder
broken down into in-progress, blocked and to-start, and a meter. The figure is the charter's scope — every ordered module for a
`conversions-only` charter, the first *n* for a `first-n` charter — and counts the modules the store records converted; it is
left off (null) for an `ordinary` charter, whose completion is not module-conversion, and where no module order is recorded, so
the panel never shows a misleading denominator. It is a read-only readout composed from the modules and jobs the store already
holds (`planProgress`, `service/src/views.mjs`; rendered in `tool/lib/panel.mjs`); it binds nothing and adds no gate (rule 2).
The data field reaches the live panel when the state service is deployed; the rendered line reaches the owner's page when a
product moves to this Process4 version. Grounds: the owner's observation, 3 December 2026 (the panel did not say how many of the
plan's jobs were done); `process/research/charter-provider-work-03dec.md` (the same conversation).

**Why.** On 3 December 2026 the owner noticed the control panel named the purpose and raw job counts (open, blocked, and
lifetime merged/closed) but not how many of the build plan's modules were converted versus the total — so it could not answer
"how far through the plan are we". PROCESS #55 put the options to him (rule 1): **A** add a purpose-progress readout computed
from data the store already has; **B** also scope or relabel the lifetime merged/closed counts so they do not read as purpose
progress; **C** no change. He chose A. (B was not taken; the counts keep their "Overall / to date" labelling from the R4.4 work.)

**The owner's words.** 3 December 2026, in PROCESS #55's session: "Decision: 1, A".
