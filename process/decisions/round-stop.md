### Subject: The round boundary and the scheduled round-stop (the owner's round-stop switch)

**The feature as it now stands.** ARCH opens each round with the tool (`round open`, build text 1b command 13), recording the
round's number with no owner approval (no time is kept: the design of 14 December), so a round's end is a boundary the tool
acts on and the dashboard scopes "this round" to, by each merge's round (R4.4; design part 3 §2, build text 5 §2). From the control panel the owner schedules his stop at a
boundary — the end of the current round or the current purpose: the coordinator records a `stop-after-round` or `stop-after-purpose`
note (build text 5 §3); at that boundary (`round open` for a round, `plan advance` for a purpose — the purpose completing is ARCH
advancing the plan) the tool arms the ordinary `stop` with his words and drops the note, so that round or purpose finishes and the
next does not start, lifted like any stop (design part 4 §10). His own stop at a boundary, not a new gate (rule 2). The configure-half is built and
proven: a one-click control the owner makes on his own owner-only panel is his own marked word — his CLAUDE.md rule (PR 588) makes
an authenticated action on his owner-only pages a message he typed himself — carried by the panel's `user`/`comments` capabilities
to the coordinator, which writes the note, never a session's (part 1 §4). A control he sends to Claude **wakes the coordinator at
once, even while stopped** (`sendToClaude` posts his comment and wakes it; the no-wake `create`, read on the next refresh, is the
fallback; part 7), so it acts without a poll. He sets the binary controls — halt, lift, the scheduled stop, the slot number —
directly; the purposes that aim the work are a separate **Purpose plan** card (a purpose is a phase, not a round; part 2 §3): he
adds, reorders and revises them by **intent**, and the coordinator drafts the precise, unambiguous name/focus/completion condition
(one ARCH can judge met), proposes it, and sets it only on his approval, passing it to ARCH (starting_texts/coordinator.md). Proven
by two rehearsals (#51) and the panel browser test (R5.5); grounds: `process/research/configure-half-03dec.md`.

**Why.** The owner asked whether ARCH hand-writing the round record "shouldn't" be so, and for the ability to "click a switch
in the dashboard to stop development when it gets to the end of a specific round"; opening a round, he said, should not need his
approval. Hand-authoring left no reliable round boundary, so "this round" counts and "the end of round N" were undefined. The
fix makes the boundary a tool act (`round open`) and hangs the scheduled stop on it, reusing the existing stop machinery. The
grounds, including the three-block design and the deferral of C: `process/research/round-stop-switch-02dec.md`.

**The owner's words.** Four marked decisions build this, each over options put to him on his standing page (grounds:
`configure-half-03dec.md`):
- 2 December 2026 (#48), on the switch: "Decision: B now, then a true one-click switch as part of the configure-half design." (B
  is the scheduled stop on the `round open` boundary; C, the true one-click switch, deferred to the configure-half.)
- 3 December 2026 (#50), on authentication (A no change / B authenticate on his owner-only panel / C an owner-held store key):
  "Decision: B, authenticate." His CLAUDE.md clause honouring it — an authenticated action on his own owner-only Process4 pages
  counts as a message he typed himself — was added on his marked word the same day (PR 588; his exact words in the changes record).
- 3 December 2026 (#51), on the tiles and the coordinator drafting purpose text: "What I'm not seeing in the page are the one-click
  tiles that I need to be able to click on to configure/reconfigure a round, change the slot max, etc."; "Yes, your two levers are
  what I'm referring to for reconfiguring a round. But proper development results require that the text in purpose, condition, and
  focus to accurately reflect the intent and be unambiguous. So the coordinator should propose text for these fields that meet the
  intent and requirements."; "Decision: yes".
- 3 December 2026 (#52), adding the second stop boundary: "Decision: add stop-at-end-of-purpose". (The scheduled stop gains a
  second checkbox — stop at the end of the current purpose — armed when the plan advances past it, `plan advance`. It is the same
  owner-stop-at-a-boundary, so within rule 2; the arbitrary round-N input was dropped the same day on his call.)
- 3 December 2026 (#53), closing the stopped-state wake gap: "Decision: build the instant-wake (sendToClaude) fix". (Measured on
  civicsmith: the coordinator read the panel only on a poll, and while development is stopped it held no poll, so a control — above
  all Lift the stop, used only while stopped — sat unseen until something else woke it. The one-click send now uses `sendToClaude`,
  which posts his comment and wakes the coordinator at once; `create` is the no-wake fallback. Correcting a broken control, within
  rule 2. Grounds: `configure-half-03dec.md`.)
