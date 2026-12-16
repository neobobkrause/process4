### Subject: Text a role does not act on is kept out of its start read

**The rule as it now stands.** A section only one role acts on lives in a file only that role reads, at start or before
the act that needs it. So: build text 5's sections 9 to 12 (the store's tables, a merge's step, notice rows, the fill) are
in `05c-`, which ARCH reads before the act; design part 6's sections 9 and 10 (the sequence and the rules of a process
change) are in `06c-`, which only PROCESS reads; a lane reads `06e-` and `07b-` only as an onboarding lane. What those
sections restated of another home was deleted, not moved.

**Why.** Pull requests 883 and 875 appended 16,529 bytes to files ROOT, lanes and the coordinator read at start; a
product's budgets (civicsmith's) were passed and every merge there refused. Measured after: root 93,393 to 74,491; lane
114,544 to 85,108; coordinator 145,415 to 126,489; arch 125,597 to 110,561. No rule changed. The research:
`process/research/start-read-growth-16dec.md`.

**The owner's words.** 16 December 2026, in PROCESS #97's session, unmarked: "If ARCH is the only role that reads the
added four sections, 14,870 bytes, to build text 5 that the store and notice build added, then is there a way for the text
to be organized so that the other roles don't read it unnecessarily? I have the same question about the sequence of a
process change (1,659 bytes, pull request 875) that was added to a design file ROOT and the coordinator read but only
PROCESS acts on.

While we're making these changes, we should also be looking at how to fold as much of this new text into their proper
places and minimize what's appended and new sections added unnecessarily." On PROCESS's description of the change and its
question of weight: "Agree, no audit".
