### Subject: A refused act, an act that cannot be done, and naming a role to message it

**The rule as it now stands.**

1. **Before reporting that an act cannot be done.** The tool reaches GitHub through `node`; a refused direct `gh` or git
   command is expected (the forbidden commands force GitHub through the tool) and is not the tool being blocked. A session
   verifies an act with the tool before telling the owner it cannot be done (PROCESS's starting text, rule 8).
2. **A non-substantive refusal may be re-attempted.** Where the permission checker refuses an act the owner's approvals and
   the permissions-management settings sanction, and the refusal is non-substantive — the checker allowed an identical act
   before or invites another attempt, or the refusal fell on a command the session malformed — the session makes the
   sanctioned act again, cleanly and bounded: it keeps its prior state, retries at its next wake or after a short wait, and
   brings it to the owner if it persists. A genuinely unsanctioned act is still never reworded or handed on, and a relayed
   consent is still not retried; the session reports such an act and does not loop on it, so no separate count of refusals is
   needed to stop it. The former "three refusals in a row stop the session, which is replaced" was folded into this
   clean-re-attempt-and-escalate path (the Group 1–6 fold, `design-decisions-3.md`), being redundant with it (design part 1,
   sections 6–7; part 6, section 4).
3. **Naming a role to message it.** A session resolves a role to its current session address from the roles record (a lane
   from the lanes record) before messaging it, never from a remembered address; a record in another repository is not read: the live
   PROCESS is found in the product's own roles record (design part 4, sections 4, 5 and 11).
4. **Successor registration.** ROOT records in the roles record the address of each standing session it starts or
   refreshes (design part 4, section 5).

Points 2 to 4 hold for every cross-repository act, messaging among the roles chief among them.

Why: the first PROCESS session wrongly reported it could not merge (fix B of round 4); decision B set the three
clarifications, and its mechanism for starting PROCESS was later replaced (the subject "PROCESS: who starts it and how others
find it"). Researched in `process/research/process-refresh-cross-repo-19nov.md`.

**The owner's words.** On fix B: "Decision: adopt the round-4 fixes B, A and C in PR #14" — 19 November 2026.
On decision B: "Decision:option B" — 19 November 2026 (decision B; its re-attempt,
role-to-address resolution and successor registration remain in force for all
cross-repository acts).
