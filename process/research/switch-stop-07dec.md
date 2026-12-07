# The account-switch stop said "safe" seven minutes early (7 Dec 2026)

Reported by civicsmith coordinator #40, raised by the owner ("If ARCH said it was safe to start the switch but it wasn't
then that's a flaw that should be communicated to PROCESS so that it doesn't cause problems in later account switches",
typed in the coordinator's session about 14:22Z, 7 Dec). Read by PROCESS #72 from the coordinator's account and the
account's session listing.

## Measured
- 14:02Z the owner stopped civicsmith for a switch; the stop record was written. ARCH #63 told each running job to push
  and stop, and interrupted each once its push was confirmed (design part 4 §10: "tells ARCH, which interrupts each job").
- 14:12Z ARCH told the coordinator every open job was saved and none running, naming investigation's head 606693c2; the
  coordinator told the owner it was safe to switch (standing page and phone).
- A stop message already queued in investigation #2 (session_018Bhcee7n7QooDV5A6rRUqo) woke it after the interrupt: an
  interrupt ends the current turn, and a queued message starts a new one. It pushed two more commits, the last 41d8dbc1
  at 14:18:33Z, and reported stopped at 14:19Z. ARCH's 14:12Z message itself noted a queued message "may still wake it".
- Nothing lost: the owner had not switched. The listing at 14:21Z shows every civicsmith job session idle or archived.

## What it would have cost
A switch inside the window leaves the old-account session running (a new-account session can neither see nor archive
it: account-switch-03dec.md, measured). ARCH's replacement job would start from 606693c2 while the old session still
pushed: two writers on one branch, the replacement's push refused or the old commits stranded.

## The gap
The design defines no point at which a stop is complete; ARCH judged it from each job's push and the interrupt, not from
the session being unable to act again. Build text 6 §4 step 2 has ROOT archive the old job sessions after the switch,
which the 3 Dec switch measured cannot work across accounts.

## Options (put to the owner 7 Dec)
- A. No change. The owner waits a few minutes after "safe" and the risk is rare.
- B. For an account switch only: ARCH archives each open job's session in the old account once its push is confirmed
  (an archived session cannot be woken by a queued message), and says "safe" only when every one is archived; the job's
  work lives on its branch, and the new account starts new sessions from it anyway. It moves an existing act (build text
  6 §4 step 2, ROOT's archive of job sessions, measured impossible after the switch) to before it. Recommended.
- C. For every stop: ARCH counts a job stopped only when the listing shows its session idle and its branch head is the one
  it reported, read after the last interrupt. Weaker: an idle session can still be woken by a late message.
