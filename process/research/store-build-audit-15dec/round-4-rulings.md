# Round 3's 82 open departures: PROCESS #95's rulings, as carried out before round 4

For round 4's auditors. These are PROCESS's CLAIMS, not evidence: check each against the code and texts at the head.
Numbers are those of `round-3-open.txt` (E-numbers, then N1 to N51). The owner answered the nine points on 15
December; his words, exactly, are in `../store-build-15dec.md`, "His answers to the nine points". The fixers' briefs
are `fix-round-4-*.md` beside this file.

## Answered by the owner (15 December; the description he agreed to is corrected by his answers)

- E2, E19, E28 (the service's name): "yes, deploy the new store under p4-state". No second service. Built:
  `service/wrangler.toml` name `p4-state`, migrations `v1` (the old class, as deployed) and `v2` (`P4Store`); a stub
  of the old class stays exported until the deploy that deletes it. CLOSED if built so.
- E3, E7, E18, E25 (the old store deleted): his "2. as recommended", as changed by his answer on point 1: the old
  data is dropped by a later deploy of `p4-state` by PROCESS, on his instruction, after the move is confirmed. The
  fill deletes nothing and says so. That later deploy is a later change, not in this pull request. CLOSED if the
  code and texts say exactly this; listed for him as a stated departure from the reference document's "a deploy
  changes no stored data".
- E5 (the one telling "to be safe"): "3. as recommended": kept. CLOSED.
- E6, E20, N51 (his hold on a named merge): "decision: 4. as recommended": kept; the design's texts and
  `merge --help` now name it. CLOSED.
- E13, E29 (the panel's anomaly tile): "5. as recommended": gone; `panel-age.md` brought to it. CLOSED.
- E24 (who fills a new product's store): "6. as recommended": ARCH, as its first act; ROOT has ARCH's word that it
  is done before anyone reads the store. CLOSED if the texts say so.
- E12, N44 (what the stop holds): "7. as recommended": everything of the build (handing out, opening a job, a check
  session, every job's merge, a tranche's opening, its end and a drop); a pull request that is not part of the
  build still lands (a version move, a record of his words). CLOSED if built so. `round open` (the next round) and
  `plan advance` hand out, open and merge nothing and are not held.
- E49, N15, N16, N41 (a job's failed run marking notice rows): "8. as recommended": the design as written; a job's
  own failed run marks no notice row. CLOSED if no path leaves a row no command can clear.
- N7, N13, N38 (who ends the `module-first` note): "9. as recommended": the store's merge step ends it; `merge`
  writes no record. CLOSED if built so.

## Fixed (check the fix and its test on the real path)

E17, N3, N17 (`module-first` only orders; `open` refuses a frozen module and one with no work, noted or not; no
kindNow fallback). N2, N22, N24, N50 (the design question is the module's count of failed runs; no cell on the
job's row; the messages true). N1 (a flaw handed back twice is not work). N4, N18 (no job on a module whose only
work is notices no check has failed). N5 (notice rows are work under every purpose that sends notices). N6 (a
whole-module notice told again takes the new line). N8 (STORE-API.md says what the Worker refuses). N9 (the
preflight's "asks less" mark; no `files` before the first push). N10 ("asks less" beside an addition). N14, N27
(the notice proof runs the store's own merge step on workerd and says what it replays). N19 (`ready` and a re-test
after a notice that reached the module). N21 (the tranche branch read from the base's process.json). E43
(`merge --meaning`: refused on a job's pull request; a second module's item attributed to it; a meaning not
carried is said, with who was not told). E44 (no uses file read from a product). E21, E23, N25, N26, N28, N29, N30,
N31, N32 (leftovers, the suites' triggers, the restored tests). Texts: N33, N35, N36, N37, N40, N42, N43, N45, N46,
N47, N48, N49.

## Stated departures: listed for the owner in `../store-build-15dec.md`, not yet accepted by him

Each is open until he accepts it. Do not re-argue them; say only whether the list states each truly.
E4 (an older merge resent after its rows are deleted is refused, not answered); E8 (the preflight can warn of a
widening or an addition inside a part); E14 (walks stay on GitHub); E15 (the verdict comment's author is not
checked); E30 (nothing installs the product for a session); E31 (Cloudflare's per-request logs are kept); E32
(nothing measured at real size; step 0 not done); E38 (the records keep a version and refuse a write from an older
copy); E42 (a constant with no stated type tells when its value changes); E53 (the workflow file's comment); E64
(the on-demand comparison is gone); N11 (a copy of a copy is told one level only); N20 (ARCH's test of a pull
request that is not a job's can be run again at the same commit); N23 ("the module that handed a flaw back is
finished for the round" is not built: no row the design names says in which round a flaw was handed back); N34
(`state write` in Process4's own repository accepts every record name, as on main); N39 (no command carries ARCH's
naming of a meaning into a job's work: ARCH writes it in the requirement's or flaw's words and the job declares it
with `push --meaning`); N12 (`merge` waits the ten minutes on a run that ended in failure: GitHub's state does not
tell it from one in progress, and no check run is read).
