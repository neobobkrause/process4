# The records-store trial launch — the plan and the deploy facts (1 Dec 2026, PROCESS #38)

The operational store's pure build (stages A–D) is merged; the next step is its trial on **process3-probes**,
running the service as the live store beside the GitHub fallback. This note records the launch path and the deploy
facts so a successor need not re-derive them. Grounds: `admin-tool-design-30nov.md`, `cloudflare-account-check-30nov.md`,
`service/README.md` + `service/wrangler.toml`, design part 7 §4/§5, `build/07`, worker study (this session).

## Who does what
A **session deploys** the service (`service/README` §Deploy: the approvals "let a session deploy and reach the
host"); the owner's acts are the account, the token, the approvals wording and the env host. In the process
repository that deploying session is **PROCESS**. The owner never types a command or edits a file (design part 1 §3).

## The ordered path (his acts bold; mine between)
1. **Owner: make one Cloudflare token + enter it.** biocloudflare account; one API token covering the store's
   whole life. Permissions: **Workers Scripts·Edit** (covers Workers, Durable Objects, workers.dev, `wrangler
   secret`), **Workers R2 Storage·Edit** (bucket `p4-state-store`), **Account Settings·Read**, **User Details·Read**,
   **Memberships·Read**. (The store uses only Workers+DO+R2; KV/D1/Queues/AI are not needed by it, so not included —
   the "one token, all lifecycle permissions" rule is met for the store's own lifecycle.) Value → BioDefault env var
   `CLOUDFLARE_API_TOKEN`. **Token-scope correction (PROCESS #38, 1 Dec):** the env token for biocloudflare is valid and has
   broad READ, but its Workers/R2 **EDIT (deploy) scope is UNVERIFIED** — do NOT assert a new token is needed. The 30 Nov
   "read-scoped" was inferred from a subscriptions/D1 auth error, a scope deploy tokens also lack, so it does not prove edit
   is absent. Edit scope is unreadable from a session (the token can't read its own policies; `wrangler whoami` points to the
   dashboard; no clean read proves edit). Settle it by: the owner's word on how `CLOUDFLARE_API_TOKEN` was provisioned, or the
   deploy step itself (once the deploy approval is in place) — it succeeds, or names the exact missing permission. If it
   already has Workers Scripts·Edit + R2·Edit, NO new token is needed; otherwise widen it/make one with the permissions above.
2. **Owner: merge the approvals PR** PROCESS opens on process4 — adds the wording that lets a session deploy and
   reach the store (part 6 §2: PROCESS places it, the owner merges; his merge is his approval).
3. **Owner: approve the env host add** at the harness prompt — the store's host into the environment's allowed hosts
   so sessions can reach it.
4. **PROCESS (between 1–5): deploy + wire.** `wrangler deploy` from `service/` (name **p4-state**, DO
   `P4StateProduct`/`P4STATE_PRODUCT` migration v1, R2 `p4-state-store`/`P4STATE_R2`) + `wrangler secret put KEYS`
   (JSON sha256→reader/writer/import bearer keys). Host = `p4-state.<account-subdomain>.workers.dev` (subdomain is a
   fixed account property, discoverable with the token; **not yet known here**). Then point the trial product's
   `process.json` at `state.{url,product}` and put the writer key where the tool reads it, and confirm the store is live.
5. **Owner: confirm process3-probes is set up as a Process4 product on biocloudflare** — the one thing PROCESS
   cannot verify cross-repo. It ran as a full Process4 product on 24 Nov (process.json, module-tests workflow,
   ROOT/ARCH/coordinator, real merges) but the account is unverifiable from here. If set up: PROCESS points it at the
   store. If not: PROCESS drafts its setup first (design part 7 §4 acts 1–8 for biocloudflare + the autoMode settings §5).
6. **Owner: start process3-probes ROOT** — repo alone, tranche branch, Auto mode, plain prompt (PROCESS gives the text).

Internal ordering (PROCESS's to manage; some unproven): deploying may need the approval (step 2) merged first, so the
likely real order is 1 → 2 → deploy/get-host → 3 → wire → 5 → 6; re-attempt non-substantive refusals (part 6 §4).
Shown to the owner as the whole batch (not piecemeal), executed with my steps interleaved.

## Decided / open
- Token scope: **mint one dedicated p4-state token** (the store's own lifecycle), per the owner's "one token, all
  permissions" rule — technical, PROCESS's call.
- start-now vs bundle (the #36 open question): **bundled** into this one path (ROOT start is step 6).
- **OPEN (owner):** process3-probes set up on biocloudflare (step 5). **OPEN (fact):** the account's workers.dev
  subdomain, hence the exact host — discoverable with the token at deploy time.
- **Deferred, off the trial path:** the edit-tool deny (A3) needs the non-Edit fold-application path built first
  (`build/07` stage C); kept out of this batch so it does not hold up the trial.
- **Facet-1 documentation** (design/build texts) stays owner-marked-word + headroom-gated; not needed to run the trial.

## Update (PROCESS #38, 1 Dec pm): the token mechanism, the full list, and the unrestricted network
The owner asked to replace the token with one holding all permissions Process4 + products need ongoing. On investigating:
- **The effective Cloudflare credential is the `api.cloudflare.com` NETWORK SECRET, injected by the proxy — NOT the
  `CLOUDFLARE_API_TOKEN` env var.** Verified: a verify call with a bogus bearer, and with no auth header, both still return
  token id `e70737a15a25481c7a48b6e558ec725c`, active. So the proxy replaces whatever is sent. `get_environment` confirms one
  network secret: hosts `[api.cloudflare.com]`, header `Authorization`, name `api.cloudflare.com`. To upgrade permissions, the
  owner must set THAT secret (via `request_credential` for api.cloudflare.com, or the BIO env settings → Network secrets /
  API credentials), not the env var. (Update the `CLOUDFLARE_API_TOKEN`/`CF_TOKEN` env vars too, belt-and-suspenders, for any
  non-proxied use.)
- **The environment is named `BIO` (not "BioDefault"); its network is `unrestricted`** → the earlier "approve the env host"
  act is UNNEEDED (the Worker host is already reachable). Remove it from the batch.
- **The full permission list = civicsmith `tokens.md` §2** (same account, biocloudflare `20b533…`), which the owner approved
  22 Nov as "all permissions for the lifecycle"; it already covers the records store (Workers Scripts·Edit → DO+secrets;
  R2·Edit → the store bucket). Account rows (all scoped to biocloudflare): Workers Scripts·Edit; Workers R2 Storage·Edit;
  Containers·Edit; Cloudchamber·Edit; Browser Run·Edit; Email Routing Addresses·Edit; Email Sending·Edit; Connectivity
  Directory·Admin; Workers Observability·Edit; Workers Tail·Read; Account Settings·Read; Workers KV Storage·Edit; D1·Edit;
  Queues·Edit; Workers AI·Edit. User rows: User Details·Read; Memberships·Read.
- **Two routes** (as `tokens.md` §3): (A) edit the existing token `e70737a…` in place — add the missing permissions, value
  unchanged, nothing re-entered; (B) make a new token and set it into the `api.cloudflare.com` network secret (the owner's
  "replace"). Owner chose the replace route (this message).
