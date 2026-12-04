# The account switch of 3 December 2026: what PROCESS #56 measured

PROCESS #56, the first PROCESS session under the new Claude account (session_018BhcecGMzFT6C51mCxm4cC, environment
BioDefault). Build text 6 governs; this records what its "Unproven" items read as on the first real switch.

## Measured

1. **The permissions-management settings carry over by environment, not by account.** BioDefault's setup script writes
   the `autoMode` environment/allow blocks, `"idleCompaction": false` and the compaction-window variables into
   `~/.claude/settings.json`; read in this session's user settings, all present. No change proposed (build text 6 §3,
   item 5). The process repository's `permissions.allow` rule matched: `p4 state write handover-process` passed as a
   rule-accept on the first try.
2. **A new-account session cannot see or archive an old-account session** (build text 6 §7, item 2; design part 7 §3).
   `get_session` and `archive_session` on PROCESS #55 (session_012hdw2R1nAEoB5seWhvLXH6, old account) both answer
   "the requested resource was not found". Old-account sessions are left to end on their own, or the owner archives
   them from the old account. The account's session listing shows its own sessions only; this account is the one
   Process4 ran under before 26 Nov (PROCESS #19 and civicsmith ROOT #10/#11 are archived in it): a switch back.
3. **The state service's key does not carry over.** The tool reaches the store with a placeholder bearer that the proxy
   replaces with a network secret for the store's host (`tool/lib/stateservice.mjs`; admin-tool-design-30nov §Identity).
   BioDefault's only network secret is for `api.cloudflare.com`; a store read from here answers **401 unauthorized**.
   Every role of a product whose `process.json` names `state` (civicsmith) will get the same 401 until a store key is
   saved on the new environment. Build text 6 §2 names "the deploy token and any others" among what changes; the store
   key is one of the "others", and the first that a restart needs (ROOT reads the store at once).
4. **The Cloudflare credential reaches the same account.** The injected token (a new token id) verifies active and
   lists one account, biocloudflare `20b533…`; `wrangler deploy` of `p4-state` succeeded from here (version
   4e56d2ef, 3 Dec), so the Worker's own `KEYS` secret (sha-256 of each key → role) is unchanged by the deploy.

5. **The restarted ARCH refused to start (the slow version move).** The owner saw the move to a029eab take ~30 minutes
   against 4–5 before. From the transcripts (ROOT #20, ARCH #46, coordinator #25): ROOT started the whole team at 23:21Z;
   ARCH #46's seed prompt (its starting text, `inbound_origin: mcp_create_session`) reached the model as an automated message,
   and its first turn ran nothing: it read "the Auto-mode checker passes it without its classifier" as "coaching me to evade the
   safety classifier", called the fetch line "fetch-and-execute", could not verify ROOT, and waited ~10 minutes idle until the
   owner typed "Instruction: I want me to bootstrap as ARCH" (23:34Z) — hence its belief that the owner started it. It then
   audited the tool's install scripts before running it. The new coordinator, reading civicsmith's record of an old move made by
   lifting the stop (before the 2 Dec stop-gate fix), told ARCH to HOLD at 23:45Z and reversed a minute later. The move itself
   (branch to merge, PR 1934) took ~6 minutes. Not the cause: the model (Opus 4.8, as on the old account), CI, the tool. The
   classifier clause entered every starting text at 19:56Z that day (the "adopt A" mitigation), so this team was the first
   started with it. **RESOLVED — "Decision: A, but fold the change in, don't just append" (4 Dec):** the clause is cut from all
   eight starting texts in place; the convention stands by its purpose (match the allow rule); folded into the classifier entry
   of dd4. Not taken: B (name the starter in each seed prompt; ROOT writing the roles record before starting the team).

## The store key: options for the owner (rule 1)

The Worker checks a key's hash against its `KEYS` secret; a session never holds a key (the proxy injects it). The new
environment needs a network secret for host `p4-state.believeinoakland.workers.dev`, header Authorization, Bearer.
- **A. Re-enter the existing writer key.** If he holds the value he saved on the old environment, he enters it in the
  secure form PROCESS raises (`request_credential`); the Worker is untouched. Least change.
- **B. Rotate.** PROCESS mints new reader/writer/import keys and sets their hashes in the Worker's `KEYS` (part of
  deploying p4-state, which his approvals allow), and the new writer key reaches him for the form without entering the
  chat (a file only he opens). Old keys stop working; only old-account sessions held them (no workflow reads the store).
- **C. No change.** civicsmith's roles cannot read or write the store from this account; its bring-up cannot complete.

**Taken: B** (the owner, 3 Dec, in PROCESS #56's session). New reader/writer/import keys minted and their hashes set as the
Worker's `KEYS`; the owner saved the writer key as BioDefault's network secret for the store's host; verified (writer and reader
200, a bogus key 401; civicsmith's dashboard reads from the new environment). Old keys are dead.

## Folds (made, on "Decision: add them to the account switch notes", 3 Dec)

Build text 6 §7 item 2 can move from "Unproven" to the measured answer, and §2 can name the store key beside the deploy
token. Each is a governing-document change, folded on his word.
