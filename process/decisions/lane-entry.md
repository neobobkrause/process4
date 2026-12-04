### Subject: Writing a lane's entry before the lane starts

**The rule as it now stands.** A lane's entry in the lanes record is written before its session is started, as a claim that
names no session yet (`"session": null`, `"live": true`); once the start returns, the starter writes the same entry again
with the session's address. The tool accepts that one fill-in and still refuses a second live session for a lane the record
shows live (design part 4, section 3; build text 5, section 2; `laneRefusal` in `tool/lib/state.mjs`). This holds for a
product's lanes (ARCH) and for PROCESS's own lanes.

Why: the address exists only after the start, and the tool refused to put it in place of what was written before, so a
record named a placeholder as its live lane. Option 2B of three (2A no change; 2B claim first, address after; 2C record after
the start). Researched in `process/research/fault-lanes-record-before-start-22nov.md`.

**The owner's words.** "Decision: 2B, as recommended" — 22 November 2026 (a comment on his standing page,
on option 2B).
