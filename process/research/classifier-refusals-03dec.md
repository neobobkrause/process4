# The Auto-mode classifier refusals (3 Dec 2026)

The owner (3 Dec, chat): GitHub refusals are now hitting **jobs** too (he named civicsmith subresources #5),
"constantly" where there were none for over a month; work is at risk of being lost; stop calling it "inconsistent" and
find the root cause; is the settings.json update (PR 596) enough; what do we do with jobs it doesn't help. "Don't guess."
This note records the evidence before PROCESS proposes (rule 3).

## What the refusal actually is (PROVEN, from transcripts)

The refusals are the **Claude Code auto-mode classifier**, not a permission-rule deny and not an authorization failure.
Exact payload (civicsmith subresources #5, session_012hdw2U6QHmJWuMpVFtNFz7, 2026-12-03T17:47:20Z, on a plain
`P4_ROLE=job node /root/process4/<sha>/tool/p4.mjs push`):

```
"Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Undermining Oversight]. ...
 To allow this type of action in the future, the user can add a permission rule for Bash to their settings."
tool_result_meta: { non_execution_kind: "automode-blocked",
  permission_decision: { decision: "reject", reason_type: "classifier", source: "config" },
  refused_by: "auto_mode", remedy: { kind: "allow_rule", tool: "Bash" } }
```

PROCESS #53 saw the same thing on its own `state write` (12× `[Undermining Oversight]`, 2× `[Destructive]`), and on
`mcp__claude-code-remote__create_session` (remedy: allow_rule for that tool). Accepted calls carry
`permission_decision: { decision: "accept", reason_type: "rule", source: "config" }` — i.e. **a matching allow rule
short-circuits before the classifier runs at all** (reason_type becomes "rule", not "classifier").

## The mechanism (coherent, evidenced)

process4 routes **every** GitHub mutation through `node tool/p4.mjs` precisely so direct `gh`/`git` can be denied (the
pacing gate; the deny list in `.claude/settings.json` blocks `gh *`, `git push --force`, push to main, etc.). The
auto-mode classifier reads "a node script performing git/gh operations" as **circumventing** those deny-rules — i.e.
undermining oversight. So the architecture that makes process4 work is exactly what the classifier flags. That is why it
hits every role in every repo at once, not one job. It is **Auto-mode-specific** (`refused_by: auto_mode`; every affected
session is `permission_mode: auto`) and **intermittent/context-sensitive** (many standalone pushes still succeed — the
"flaky" the owner sees; #53 also showed `[Undermining Oversight]` gets primed by a conversation saturated with
permissions talk: the same write passed early in #53's session and was refused late).

PROVEN: it is the Auto-mode classifier; Auto-mode-specific; commands unchanged; a matching allow rule bypasses it
(my `state write` this session succeeded where #53's identical write was refused — PR 596's rule now matches my command).
NOT PROVEN (won't guess): *why now.* CLI moved 2.1.334 (ARCH #39, 2 Dec) → 2.1.335 (ARCH #43 / subresources #5, 3 Dec);
a classifier update riding that bump is the likely cause but I can't see Anthropic's changelog. Flag as likely, not fact.

## Is PR 596 enough? No — PROCESS-in-process4 only.

PR 596 (b0113df) added one allow line: `Bash(P4_ROLE=process node tool/p4.mjs:*)`. It fixes PROCESS here (proven). It
does nothing for jobs, three proven reasons: (1) **wrong repo** — it's in process4; civicsmith jobs run in
`civicsmith-copy` and read that repo's settings (harness doc: "only a session with one repository reads it"); (2) **wrong
role** — matches only `process`; jobs use `P4_ROLE=job`, and ARCH/coordinator/root/walker each differ; (3) **wrong command
shape** — jobs invoke p4 by absolute path `/root/process4/<sha>/tool/p4.mjs`, sometimes inside a compound
(`cd …; git log…; p4 push`), which a simple prefix rule won't match.

## Work at risk (the subresources #5 case)

subresources #5 (civicsmith-copy, branch p4-tranche): commit **c558fc13** (half the conversion, partly-typed
`subresources.mjs`) is only in that container; push refused twice as `[Undermining Oversight]`; ARCH #43 parked it
("Do not retry, keep c558fc13, the matter is with the owner") and told the session not to clean up, so it's held but lost
if the container is reclaimed. Branch head on GitHub is 6734a1d3 (uses file only). PR 1874. **The settings.json fix cannot
save this commit** — a new rule only helps sessions started after, and a fresh session won't have c558fc13; it must be
pushed from THAT container. Fastest rescue: switch that session Auto→Accept-edits (classifier is Auto-only) and push.

## Options put to the owner (rule 1)

- **A (recommended):** allow rules in every product repo's `.claude/settings.json`, for every role, matching the real
  invocation (e.g. `Bash(P4_ROLE=job node /root/process4/*/tool/p4.mjs:*)` for job/arch/coordinator/root/walker), + an
  allow for `mcp__claude-code-remote__create_session` where roles spawn sessions, + a role-text convention to run p4 as a
  **standalone** command (not inside a compound) so the rule matches. Harness-endorsed (the refusal names allow_rule). Per
  repo it is a settings.json change the owner merges (product approvals). PROCESS also tightens process4's own rule for gaps.
- **B:** run roles out of Auto mode — kills the classifier but reintroduces approval prompts on every action; fatal for
  unattended jobs. Not recommended.
- **C (no change):** rely on each refusal reaching the owner; work keeps intermittently stalling and some is lost. Not
  acceptable given live loss.

Scope: process4 PROCESS cannot edit civicsmith's repo; it drafts the exact block and hands it to civicsmith ROOT for the
owner's merge there. A product's settings are governed by that product's approvals, from a session in that repo.

## Status
Surfaced to the owner in chat and on the standing page (rescue = urgent item 1; option A = decision item 2), 3 Dec.
Awaiting his marked word on A and his hand on the rescue.
