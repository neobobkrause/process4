# Part 6. What holds a rule, the tool, and changing the process

Length: 30 lines. Last section: "6. A process fault".

Part 6's other sections: 2 in `06b-`; 5 in `06c-`; 7 in `06d-`; 8 in `06e-`.

## 1. What holds a rule

- Three things hold a rule whatever a session intends: the owner's standing approvals, judged by the permission checker; the list of forbidden commands; and GitHub's own rules, which are the owner's settings.
- Every other rule in this design is held by text: by a session's instructions and by this document. That is a known limit.
- The tool guards against mistakes, and not against a session that sets out to defeat it. That too is a known limit.

## 3. Forbidden commands and GitHub's rules

- The list of forbidden commands takes these away from every session outright: every direct push, every GitHub command, the ordinary merge commands, overwriting a branch's history, deleting branches, and writing files through GitHub's web interface. So the tool is each session's only door to GitHub. The one exception: a session's first command fetches its copy of the process, the tool with it, and that fetch is not made by the tool.
- Sessions act as a second GitHub account that can push and merge but cannot change settings. No branch can be deleted or overwritten. The tranche branch takes a session's change only by pull request with its required run passing.
- GitHub's published limits are kept to: sessions stay within them with a margin and obey GitHub's own rate-limit responses. GitHub's limits are the whole account's (80 content writes a minute, 500 an hour), and with one product in development at a time they are that product's. Where the product's store is configured they are one pool, run by the tool in the store under ARCH's control and held to about 95 percent: each session draws on it as it writes, so no session holds an unused allocation; ARCH sees who uses it and what remains, and may hold back a reserve for its own writes, so other sessions wait first when it runs low. Where the store does not answer, or a product has none, each role keeps to a fixed share, together within the same 95 percent. A write beyond the pool or a share waits for room, writes that change nothing are not made, and a machine GitHub has refused writes nothing until GitHub's wait ends (build text 1, section 3).

## 4. Working rules that exist because of the permission checker

- One judged act for each command.
- A refused act is never reworded or handed to another session.
- A non-substantive refusal does not count as working the act around. Where the checker refuses an act the approvals and the permissions-management settings (part 7, section 5) sanction, and it allowed an identical act before or invites a retry, or the refusal fell on a command the session malformed (mixing a forbidden command into a legitimate one), the session re-attempts the sanctioned act cleanly and bounded: it keeps its prior state, tries again at its next wake or after a short wait, and brings the matter to the owner if it persists. A genuinely unsanctioned act, and a relayed consent (part 3, section 6), are still never retried: the session reports the act and does not loop on it, so no separate count of refusals is needed to stop it.

## 6. A process fault

- No session building a product fixes a process fault or works round it.
- A fault goes from the session that met it to ARCH, from ARCH to the coordinator, and from the coordinator to PROCESS. If PROCESS is not running, the coordinator puts starting it on the owner's standing page and notifies him; the owner starts it (section 7).
- The fault's description is written once by the session that met it and passed on unchanged.
- A process fault that stops work waits for the owner at PROCESS. Other work goes on.
