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
