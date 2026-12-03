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

## The ruling and the build (#51)
The owner ruled **"Decision: B, authenticate"** (3 Dec, in #50's session; dd3). #51 built the **client side** of the configure-half.

**The channel, confirmed (what "the panel's authenticated owner→session channel" is concretely).** The artifact-runtime
capabilities (`describe_capabilities`): **`user`** — `isOwner()` tells the page, with no setup, whether the signed-in viewer is
the owner (claude.ai's own identity); **`comments`** full form `{comments:{}}` — `anchorFor(el)` + `create({anchor,text})` post a
comment **acting as the viewer, under a consent prompt on the first write** (public-link / email-invitee viewers resolve `null`).
So a control click on the owner's own owner-only panel calls `create` with the composed instruction; claude.ai **attributes the
comment to the signed-in viewer** (the page cannot forge authorship), and the owner's consent is its authentication gesture. The
comment lands on the panel artifact (the coordinator's), **waking the coordinator** (the same comment→wake PROCESS already uses on
the standing page), which reads the owner-authored comment and writes the standing note — the owner's own word, not a relay
(part 1 §4; part 4 §4/§10). The forgeable direct store write (option C) is not used.

**Built in `tool/lib/panel.mjs` (worker-free: `p4 dashboard --html` renders locally; the coordinator publishes the artifact).**
The binary controls (halt, lift, the round-stop set/clear, the slot number) each gained a **"Send as my instruction"** button,
layered on the existing surface-and-type step and **null-safe**: it reveals only after the page confirms, on load, that the
artifact runtime is present, the viewer is the owner (`user.isOwner()`), and `comments.create` is available; otherwise (a plain
HTML file, a non-owner, a `null` capability, a declined consent) the copy-and-type step stands alone. Errors (`consent_required`,
`forbidden`, `rate_limited`, …) fall back to copy-and-type with a plain message. The free-text purpose edits stay surface-and-type
(the owner's scope: binary controls first). Tested in `tool/test/panel-oneclick.test.mjs` (R5.5) — a Playwright DOM harness that
drives the real page in Chromium and **self-skips** when no browser is present, so the required `tool-tests` run (node --test with
only `typescript` installed) stays green while the behaviour is proven wherever a browser exists.

**Bug found and fixed in the same pass (the browser test's first catch).** The panel's `#editModal` edit overlay — and every
`.step`/`.slotstep` — set their own `display:` in author CSS, which **overrides the user-agent `[hidden]` rule** (author beats UA),
so the full-screen modal was always shown and **intercepted every click**: the panel's controls were never actually clickable.
Never caught because no browser test existed. Fixed with `[hidden]{display:none!important}` so the attribute is authoritative.

**Still to activate (needs the owner's marked word — his authority surface): the coordinator's handling.** `starting_texts/
coordinator.md` must tell the coordinator to **declare `{user:{}, comments:{}}`** on the panel artifact, **watch** it, and, when an
owner-**authored** comment carrying a control instruction wakes it, treat it as his marked word and write the note — distinguishing
his own authenticated comment from a relay (a comment authored by a session), exactly as the checker does for typed vs relayed.
Until then the one-click is inert (capabilities undeclared → `claude.use` null → surface-and-type), which is why the client change
is safe to ship first. Wording drafted for his sign-off; with it, the design part 4 §10 / dd3 "confirmed when built" sentence is
folded to name this channel, and the mechanism is folded into a build text.

**UNPROVEN (part 10, like the part 3 §6 release-approval).** The client side is proven (capabilities resolve; `create` posts as
the viewer). What is **not yet proven live** is that the permission checker accepts the **coordinator's standing-note write** when
it is woken by the owner's artifact comment — i.e. that claude.ai treats the owner-authored comment as his own word for that write,
not a relay. Provable only with the owner acting on a live panel and the coordinator writing; flag to the owner, do not assume.

## The stopped-state wake gap and the instant-wake fix (3 Dec 2026, PROCESS #53)

**The assumption above (line ~68, "waking the coordinator") was wrong, and it is the flaw.** Measured on civicsmith coordinator
#23 (3 Dec): a comment posted via `comments.create` is a **page comment** (source `page`, `sent_by_user:false`, the thread not
activated for Claude) — it does **not** wake the session; the coordinator reads it only when it next polls. The coordinator
schedules that poll only *while work runs* and drops it when work stops (coordinator.md). So while development is **stopped** —
exactly when "Lift the stop" is the control the owner reaches for — the coordinator holds no poll, and his click sits unseen: he
clicked lift at 17:40Z and it was acted on at 17:47Z only because he typed to the coordinator to ask why nothing had happened. (A
secondary slip, self-corrected: the coordinator's first stop-clear bundled three shell commands and the harness auto-mode
classifier refused the bundle as a destructive action; its clean single-command re-attempt succeeded — the panel path itself
worked — but it had already told the owner, wrongly, that the panel comment "didn't count as his word." The refusal was the
generic destructive-command block, not the authorship checker.)

**The mechanism that closes it (`describe_capabilities('comments')`).** The full `comments` grant also carries
**`sendToClaude(target)`** — "post a comment AND send it to Claude, which replies in the thread," editors only, from a viewer
gesture — and **`canSendToClaude()`** → `available` | `writers_only` | `no_session` | `off`. `sendToClaude` posts the **same
owner-attributed comment** (same unforgeable authorship as `create`) **and wakes the Claude session associated with the artifact**
— the coordinator, which publishes/keeps the panel watched — **at once, including while stopped**. So the gap closes by sending the
one-click control through `sendToClaude` when `canSendToClaude()` is `available`, keeping `create` (no wake, read on the next
refresh) as the fallback; `claude_unavailable` guarantees nothing was posted, so falling back to `create` never double-posts.

**The fix (#53).** `tool/lib/panel.mjs` (`ocSend`) now probes `canSendToClaude()` and sends via `sendToClaude` when available,
else `create`; `starting_texts/coordinator.md` has the coordinator keep the panel watched so the sent control wakes it, even while
stopped (re-established on each start/refresh). Folded: design part 4 §10 (the control reaches the coordinator as a message that
wakes it, §8), part 7 (the Claude Code carrier row for the panel's `sendToClaude`/`create` channel), dd3 (his marked decision),
register R5.1/R5.5. **Proven:** the client half — `tool/test/panel-oneclick.test.mjs` now checks that `sendToClaude` is used when
Claude is reachable and that a `claude_unavailable` mid-send falls back to `create` without double-posting (479 fast tests green,
browser tests run). **UNPROVEN until a live rehearsal:** that the owner's one-click `sendToClaude` wake actually lands on the
running coordinator (and the checker accepts the woken write) — to prove with a stand-in coordinator and one owner click, as the
#51 rehearsals did.

**The owner's words.** 3 December 2026, in PROCESS #53's session: "Decision: build the instant-wake (sendToClaude) fix".
