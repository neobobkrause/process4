# Research area: the tool
Archived entries: `research-tool-archive*.md`, moved there by `p4 doc archive` (resolved or superseded; read on demand).

- **Listing crashed on kinds reached by many paths ("Invalid string length")** — civicsmith 7-8 Dec (actions, conformance,
  consequences; canon.mjs:107): each kind walked once per path, the union key past V8's string limit. Fixed ("Decision: A",
  8 Dec): forms kept per depth, compared part by part, a named kind over 64 KB written by its name (12 levels 69 s to
  0.24 s). Again 9 Dec (monitoring, link-sweep; `render`): an unnamed kind over 64 KB was still written along every path;
  since 10 Dec written one level deep, large parts by size and fingerprint (display only; forms compare unchanged).

- **The string-length and memory sweep (10 Dec)** — `string-length-sweep-10dec.md`: the reader's texts, time and
  memory; commands holding every module's uses; the store's answers. Fixed in PRs 775-778; who is told unchanged.

- **A store read over 1 MB failed (ENOBUFS), and export does not fit civicsmith's log** — measured 7 Dec at civicsmith's
  restart: spawnSync's 1 MB default broke `state export`; fixed (maxBuffer). The 525 MB event log still cannot be exported
  whole (a 1,000-event page is a 500; the dump passes V8's string limit). No act needs it: no change.

- **A push refused for the tool's own commit** — measured 7 Dec on civicsmith (a job at a restart; the coordinator):
  `branch`'s start commit and `open`'s restart merge land on the remote only, so the first push is non-fast-forward.
  Fixed: `push` merges in those two, never another's commit.

- **A uses file over GitHub's 100 MB limit** — civicsmith case-authoring, 7 Dec: 138 MB, each of 8,114 places listing
  every test case reaching a shared helper; the push refused (GH001). Fixed: three names per place, then a count.
- **civicsmith's overnight tool faults (10 Dec)** — `host-description-10dec.md`: `check` read less of the host description
  than `uses`, missing FormData/File/RequestInit and Node members (fixed, measured: no new refusal); a silent memory kill
  (785); the heap ceiling unmeasured; R2 own channel a real gap. **OPEN: own channel with the owner; the heap ceiling.**
- **notify's time: the two reads of the uses data (10 Dec)** — `notify-time-10dec.md`: civicsmith's notify 2245 and 2221
  spent over half their 730 s and 1,005 s reading every row naming a changed module and those modules' whole sets. Built:
  the changed items first, then only the rows the notice can use; proved byte for byte on both proof products. **OPEN:
  review, deploy the Worker first, measure on civicsmith; 11 Dec, the type check narrowed, the same.**
- **ARCH's fixed hour against a quiet fleet (10 Dec)** — `arch-hour-share-10dec.md`: civicsmith's ARCH waited 414 s and
  709 s to hand out jobs on its 350 an hour with no walking session or lane. Resolved ("Decision: the hourly write limit
  follows the sessions actually running, as the per-minute limits do"): the hour flexes to the live fleet, a job's 10 kept.
- **The pacer over-cautious; notices as GitHub jobs (11 Dec)** — `pacer-overcaution-11dec.md`: ARCH waited 830-917 s on
  its 412 an hour with GitHub refusing nothing; a charge of 10 per job opened and per-role slices, not GitHub limits, held it;
  notices answered by whole GitHub jobs. **OPEN: P1 and N1 with the owner.**
- **A work branch made after the base moved could not be pushed (12 Dec)** — civicsmith's coordinator #59: its second
  record branch, made by `branch` after the tranche took two merges, was refused non-fast-forward, the base's merges
  below the start commit read as someone else's. Fixed: what lies below `Start <branch>` is the base's and comes in.
- **`p4 uses` said "differs" for every converted module (12 Dec)** — civicsmith screens-entry #3 (pull request 2513): the
  store's set carries the conversion's `cleared` mark, a reading never sets it, and `uses` compared without keeping it (push
  and merge keep it). The told job was misled; its close unmerged was right (no code changed). Fixed. Not a fault, found
  with it: `check` reads only `providers` and `orderFaults` from a set, so a set stale in its provider-dependent fields
  causes no disagreement; the nine modules failing check in notify's answer step each merged after a direct provider
  merged past their last pass, so they are probably real disagreements at the tip (unconfirmed until civicsmith is on 822).
- **A restart that conflicts had no hand; a merge beside another was refused (12 Dec)** — civicsmith ARCH #89: `open` on
  two jobs ready again after a block refused "merge by hand" and printed no text, though only the job's session may change
  its files and none exists before `open`; and `merge` within a minute of another met GitHub's "Base branch was modified"
  twice. Fixed: `open` prints the job's text with the merge as its first step; `merge` asks once more.
- **notify failed where the merge commit was a shallow clone's edge (12 Dec)** — civicsmith ARCH #91, `p4 notify 2387`:
  a fresh role's checkout is a shallow clone; the merge commit was held with no parent, and the tool fetched only an absent
  merge commit. Fixed: where the parent is missing the merge is fetched one commit deeper.

- **A type error naming a path always counted as new (12 Dec)** — found by `uses verify --reads` on civicsmith (4
  differences, same told modules): the checker's message held the run's temporary folder
  (`import("<folder>/…").World`, where two kinds share a name); an old error never matched between the two sides, so a
  user was kept told, and a provider's own old error told every user ("type error in its code"). Fixed: the folder, as
  named and by its real path, is removed from the text (ts.mjs `withoutFolder`); a difference's line of `uses verify`
  now names each differing field (`reasonsDiffer`). Unproven on the product: how many told reasons this takes away.
