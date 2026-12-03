# The control panel's configure-half: how a click becomes the owner's authenticated marked word (3 Dec 2026, PROCESS #50)

The owner's direction, 3 Dec (conversation, not yet a marked decision): "you get going on the one-click control panel." The
one-click switch is what he already chose to pursue: **"Decision: B now, then a true one-click switch as part of the
configure-half design"** (2 Dec, round-stop-switch-02dec.md). This note is the research behind the options PROCESS puts to him
before building any write control (rule 1; control-panel-01dec.md flagged exactly this piece). Read with `control-panel-01dec.md`
(the widget set and the open question) and `round-stop-switch-02dec.md` (the switch he asked for).

## What is built (the display half + surface-and-type)
`tool/lib/panel.mjs` renders the whole owner-approved control panel from the store's dashboard/anomalies views (`p4 dashboard
--html`), placed on the owner's page by the coordinator. Every control — halt, lift, slot number, the round-stop switch, purpose
edits/reorder — is **surface-and-type**: a click reveals the exact words to type to the coordinator, and the panel updates only
once his word is recorded. Nothing writes on a click, so a stray click can never halt or re-aim the work. This is safe and
shipped; it is the baseline "no change" option.

## The constraint the configure-half must satisfy (the crux)
The owner's authority comes only from **his own typed marked word** ("Decision:"/"Instruction:"), and a standing-note
instruction (held merge, module-first, slot number, stop, full-walk request, round-stop) **he types in the coordinator's own
session** — because **the permission checker refuses the coordinator's standing-note write for an instruction relayed through
another session, as it refuses a relayed consent** (design part 1 §4; part 3 §6; part 4 §10). CLAUDE.md: only messages he typed
himself count. So a true one-click switch must produce a write the checker accepts as *his own act*, not a page's say-so or a
session consenting for him. A static hosted page whose button POSTs to the store is exactly the "relayed/forgeable write" the
rule forbids — which is why the controls are surface-and-type today.

## The options (for the owner — rule 1, "no change" included)

- **Option A — No change (keep surface-and-type).** The panel stays monitor-plus-compose: a click shows the exact words, he
  sends them his usual way. Zero new authentication surface, zero secret to custody, no forgeable path. Cost: two steps, not
  one. The safe baseline; he has said he wants more.

- **Option B — Authenticate by his claude.ai identity on his own owner-only panel (RECOMMENDED).** The panel is an owner-only
  page he owns on claude.ai. A control click composes the instruction and delivers it to the coordinator **through the page's
  own authenticated owner→session channel** — the comment/wake that already works (a comment the owner makes on his owner-only
  artifact wakes the watching session with his authenticated words; claude.ai proves it is him, and only he can act on his own
  owner-only page). The coordinator, receiving *his own* authenticated action (not a relay from another session), writes the
  standing note. This is a genuine one-click (or click-then-confirm) that extends the trust model the design already uses — the
  owner acting in his own authenticated context — with **no new secret and no forgeable page→store write**. The design
  proposition to rule on: *does the owner's action on his own owner-only control panel, delivered through claude.ai's
  authenticated channel, count as his own marked word — the same as typing it in the coordinator's session — so the coordinator
  may write the note on it?* If yes, it is buildable safely. (Exact mechanism — the comment/wake, or an equivalent declared
  interactive artifact capability that carries the same owner-authentication — confirmed at build.)

- **Option C — An owner-held write credential (literal direct one-click).** Add an "owner" store key scoped to his own records
  (stop/lift, the standing-note kinds, charter/plan via a marked `owner.words`), and let the panel POST the write directly on a
  click. This is the most literal one-click, but it needs a **safe key-custody story that does not exist cleanly here**: the
  proxy injects store keys for *sessions*, not the owner's browser, so an owner key would have to live in the page — leakable,
  and forgeable by any session that can render the page, which is the very thing the "relayed write is refused" rule guards
  against. Presented for completeness; not recommended unless a safe custody path is found.

**Scope — which controls first.** Start with the binary, reversible, owner-only controls he asked for: **halt, lift, and the
round-stop switch** (and the slot number). Leave the free-text **purpose/plan edits** surface-and-type at first — they carry
wording that reads best composed and confirmed. Upgrade them later if B proves out.

**Recommendation: Option B, binary controls first.** It gives a real one-click that is authenticated as the owner by claude.ai,
reuses a channel already proven to work, invents no secret, and opens no forgeable write path — so it satisfies the design's
authenticity rule rather than working around it. It needs the owner's ruling on the proposition above before any write control
is built (rule 10).
