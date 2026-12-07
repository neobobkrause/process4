### Subject: Claude accounts, the environment's settings (idle compaction off among them), and an account switch

**The rule as it now stands.**

1. **One account.** PROCESS and the products it serves run under one Claude account. Their coordination (a coordinator
   reporting a process fault to PROCESS, PROCESS announcing itself to a product's ROOT, PROCESS messaging a coordinator) runs
   on session-to-session messaging, which the harness scopes to a single account; cross-account coordination is not built.
   An account switch (build text 6) that moves a product PROCESS serves to another Claude account moves PROCESS as well
   (design part 7, section 3; build text 6, section 1). A future cross-account channel is not forbidden; it would be a
   process change.
2. **The environment's settings, checked.** The steps for starting development under a Claude account — at a product's
   start, and whenever Process4 development or a product's development moves to another Claude account — include a check,
   before ROOT is started, that the cloud environment the sessions will run under carries the process's
   permissions-management settings (on Claude Code the `autoMode` block that steers the auto-mode checker, so sanctioned
   cross-session and cross-repository acts are not falsely refused). Where they are missing, the session proposes the
   change and the owner approves it with a click (design part 1, section 3; part 4, section 7; part 7, sections 4 and 5;
   part 10, section 2). On Codex the equivalent is not yet known (part 8, section 2).
3. **Idle compaction off.** The same setup script that writes the `autoMode` block also writes `"idleCompaction": false`
   into `~/.claude/settings.json`, so a session left idle for about an hour is not compacted and does not lose what it read
   (design part 7, sections 1 and 5). It takes effect for sessions started fresh. Unproven: that the harness honours it.
4. **What the first real switch showed** (3 December 2026), folded into build text 6: a new-account session cannot see or
   archive an old-account one, so those end on their own or the owner archives them there (section 4); and the state
   service's key is a secret that does not carry over, entered with the deploy token before ROOT starts (sections 2, 3).
5. **The jobs' sessions are archived before a switch.** At the stop for a switch ARCH archives each job's session once its
   push is confirmed, and the stop is done only when all are (ARCH's starting text, rule 6; build text 6, section 3): an
   interrupted job was woken by a waiting message after "all stopped", and a new account cannot stop or archive it. Option
   B of three (A no change; C an idle-and-head check at every stop); research `switch-stop-07dec.md`.

Why: the check was added on the owner's explicit instruction, as a setup prerequisite. Moving PROCESS with the trial was
option B of three (A the trial moves alone, the owner relays across the account line; B move PROCESS too, one account; C
build cross-account coordination first).
Idle compaction: civicsmith ARCH #26 was compacted after 76 idle minutes at 43 percent fill; option A of four (0 no change;
A turn it off in the environment; B correct the claim that the fill cannot be read; C both), research
`arch-compacted-fill-unread-25nov.md`. B was not chosen, and is now moot: the design already records that role
sessions read their fill via `get_session` (part 7 §1, the reading measurement's finding 2 of 20 November 2026), so the
claim B would correct no longer stands.

**The owner's words.** "Instruction: When process4 development (and product development using process4) moves to another Claude account, the steps involved in starting development under the different account should include a check to make sure that the environment the sessions will be running under includes the proper settings for process4's permissions management strategy." — 19 November 2026.
On the first account switch: "Decision: B — Move PROCESS to the new account too (to simplify this first account switch)" — 20 November 2026.
On idle compaction, typed in PROCESS #18's session: "Instruction: Turn idle compaction off" — 26 November 2026.
On the first real switch's findings, a comment on his Process4 standing page: "Decision: add them to the account switch notes" — 3 December 2026.
On the switch's stop, typed in PROCESS #72's session: "Decision: B, as recommended" — 7 December 2026.
