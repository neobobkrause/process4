# 02 - Measurements: the shape of civicsmith's uses data (13 Dec 2026)

Read-only. Store `https://p4-state.believeinoakland.workers.dev/p/civicsmith/...` (product slug `civicsmith`; every route is
`/p/<product>/<view>`, tool/lib/stateservice.mjs `base`, `serviceView`), read at event seq 95,174. GET requests only, one at
a time. Scripts and raw answers: `/tmp/claude-0/s/370817698961/scratchpad/redesign/measure/` (`heads.py`, `wild.py`,
`wildan.py`, `ids.py`, `graph.py`, `prec.py`, `precan.py`, `told.py`, `toldan.py`; answers under `raw/`).
Each figure is **measured** (M), **inferred** (I) or **unknown** (U). Bytes are compact JSON of the row (`{k,i,v}`) unless said.

Requests made (response bytes): `/uses` 0.13 MB; `/uses/module?limit=1` heads 6 req, 0.22 MB; `/uses/rows?names=*,^&kinds=outside`
39 req, 80.9 MB; `/uses/module?ids=on` 155 req, 23.1 MB; `/uses/rows?names=<provider>&kinds=use,mock,copy,order-fault` for 31
sampled providers, 45 req, 95.1 MB (stopped at the budget: a sample); `/state` 11.6 MB; `/build-states`; for 30 merges:
`/notice/reasons` 396 req, 6.7 MB, `/uses/rows ... under=` 54 req, 17.6 MB, `/uses/rows?names=P&kinds=outside,order-fault`
30 req, 4.2 MB; three whole modules 5.4 MB. The store answered every request; a 2 MB page takes 0.2 s.

## 1. Totals

| Figure | Value | Mark, request |
|---|---|---|
| Modules with a current set | 203 of 203, all complete, 0 pending, 0 stale | M, `/uses` |
| Rows in the current sets | **448,585** | M, `/uses/module?ids=on` (every row's `[k,i,p,id]`) |
| by kind | outside 235,658 (52.5%); use 186,188 (41.5%); package 26,464 (5.9%); mock 275; copy 0; order-fault 0; takes-in 0 | M, same |
| Entries (uses-file list items) | 432,582: outside 235,524, uses 170,594, packages 26,464, copies 0, orderFaults 0 | M, heads `lists` |
| Rows that are parts of a cut entry (>16 KB) | use 19,923; outside 203; mock 2 | M, ids |
| `/uses` index row count | 509,181: stale by 60,596 (it still counts the takes-in rows dropped 9 Dec) | M |
| Rows per module | min 7, median 1,227, p90 5,849, max 29,837 (plane); next: store-assembly 21,095, screens-inquiry 15,125, journey-check 14,570 | M |
| Slices | 3,778 | M, `/uses` |
| Other sets the tables keep | 13 branch sets (111,469 rows by the fold's count), 140 merge "past" entries (before-sets, 379,670 rows by `was.rows`) | M, `/state` `uses_branch`, `uses_past`; their rows not read |
| Bytes, current sets | about **590 MB**: use+mock about 501 MB (I: 2,687 B/row on the 17.8% sample x 186,463); wildcard outside 68.4 MB (M); named outside about 18 MB (I: 43,839 rows x ~420 B from 3 modules); package 1.9 MB (I: 73 B/row) | consistent with the ids read (155 pages of about 4 MB read each) |
| Database | 9.25 GB (log + tables) | M, `/stats` |

## 2. The wildcard rows (`^` and `*`)

All M from `GET /uses/rows?names=*,^&kinds=outside&cap=4194304` (39 pages, 80.9 MB on the wire, 68.4 MB of row JSON).

- **191,819 rows** = 42.8% of all rows, 81% of outside rows. `^` 191,650; `*` 169 (30 modules; all rule R14; plane 79).
- One shape only: `{rule,file,side,line,mayRefer,waitsOn,tests}`. Average 356 B (median 314, max 16,442). 49% of the bytes
  are the `tests` names (33.6 MB), 12% the file path. 150 rows are parts of cut entries.
- **Holders: 195 of 203 modules.** Per holder: min 1, median 209, p90 2,404, max 19,250 (plane); top: screens-inquiry 12,417,
  journey-check 9,025, screens-investigate 8,109, interface-shell 7,146, screens-settings 7,103. Non-holders: act-help,
  basis-version-grammar, civil-time, contradiction-words, filing-texts, jurisdiction-profiles, op-grade-tranches, queue-words.
- By rule: R1 105,430 (55%); R6 38,558; S4 34,325; R2 5,554; R17 3,111; S5 1,281; R16 979; R15 579; S3 439; S6 331; S8 313;
  R7 252; R14 169; S9 164; S2 133; S12 113; R5 86; R18 2. (40 distinct (rule, side, mayRefer, waitsOn) shapes.)
- By side: test 135,925 (70.9%); code 55,894. 2,629 of the 3,182 distinct files are test files. 11 holders hold them in
  tests only, 15 in code only.
- Distinct files 3,182 (rows per file: median 18, p90 159, max 2,558; files per holder: median 11, p90 39, max 194).
  Distinct file:line 114,574; distinct (module, file, line, rule) 138,406; distinct (module, rule) 1,372.
- **Stored once per module: 195 rows** (holder, has-`^`, has-`*`), against 191,819: a factor of about 1,000. Only 30 modules
  hold a `*`. By (module, rule): 1,372. By (module, file): 3,182.
- Cleared and converted (heads `values.cleared`; `GET /build-states`): 75 modules carry `cleared`; 72 of them are holders,
  with 103,045 of the rows (54%), which tell no one. **123 holders are not cleared, holding 88,774 rows** (per holder: median
  135, p90 1,555, max 19,250). Of the 123, 121 are converted (`converted: true`); 2 are not (plane 19,250, journey-check
  9,025: 32% of the uncleared rows). Build states of the 195 holders: merged-frozen 145, settled 39, blocked-provider 6,
  needs-work 4, held-flaw 1; no holder is "needs conversion". So what notify needs from all of this is **123 module ids**.

20 verbatim rows of the commonest shapes (two each of the ten commonest (rule, side)), as the store answered them:

```
{"module":"plane","set":"f0e3f71a0651bbe12ab63fd4","row":{"k":"outside","i":17939,"v":{"rule":"R1","file":"bio-plane/test/m/plane/r8-headofline-entry.mjs","side":"test","line":43,"mayRefer":["^"],"waitsOn":"this module","tests":[]}}}
{"module":"acquisition","set":"7960b13ac79a80066c09a2ec","row":{"k":"outside","i":1329,"v":{"rule":"R1","file":"bio-plane/test/m/acquisition/acquire.test.mjs","side":"test","line":858,"mayRefer":["^"],"waitsOn":"this module","tests":["R23: a supplied credential rides the fetch to its own host only, as its kind says; the capture records whose it was and that the public cannot reproduce it, and never the secret"]}}}
{"module":"screens-action","set":"e572c3fdbcc2fe9aee6543f3","row":{"k":"outside","i":117,"v":{"rule":"R1","file":"bio-plane/src/screens-action/action.mjs","side":"code","line":252,"mayRefer":["^"],"waitsOn":"this module","tests":[]}}}
{"module":"journey-check","set":"51a8ffffd9cb8a69a7aee593","row":{"k":"outside","i":11325,"v":{"rule":"R1","file":"docs/development/ux-substrate/screens/words-reads.src.mjs","side":"code","line":515,"mayRefer":["^"],"waitsOn":"this module","tests":[]}}}
{"module":"run-productions","set":"f02a65e141d138262056d0f0","row":{"k":"outside","i":1348,"v":{"rule":"R6","file":"bio-plane/test/m/run-productions/suggest.test.mjs","side":"test","line":243,"mayRefer":["^"],"waitsOn":"this module","tests":["R3: C-27.16 fails closed past 1,000 held versions; C-27.10 compares as the document would store it, name, parentage and clock excluded"]}}}
{"module":"screens-inquiry","set":"3434bbc7208f329ca9f6b732","row":{"k":"outside","i":4826,"v":{"rule":"R6","file":"bio-plane/test/m/screens-inquiry/fr28-project.test.mjs","side":"test","line":42,"mayRefer":["^"],"waitsOn":"this module","tests":["R94 What each stage needs: every unreached stage draws what it needs and why; a reached stage draws neither","R94 a closed project: every need is null and each unreached stage says why; a stage the read could not decide draws its detail, never a need","R109 Close this project now: an owner sees what is still open, three reasons with none chosen, an optional note and the act; each reason sends the declared fields; the page then reads closed with the reason","and 4 more test cases"]}}}
{"module":"screens-settings","set":"e1f1de809e0f1692e39e893b","row":{"k":"outside","i":5295,"v":{"rule":"S4","file":"bio-plane/test/m/screens-settings/members.test.mjs","side":"test","line":779,"mayRefer":["^"],"waitsOn":"this module: code the checker accepts under the standard's settings","tests":["R2 C89: inviting a third administrator is a proposal the plane records: it is drawn as done (not as a refusal) with who must still endorse, the roster is read again and shows the proposed member; control: another refusal is still a refusal, and an invitation that is not for an administrator is unchanged"]}}}
{"module":"screens-inquiry","set":"3434bbc7208f329ca9f6b732","row":{"k":"outside","i":10354,"v":{"rule":"S4","file":"bio-plane/test/m/screens-inquiry/t50.test.mjs","side":"test","line":55,"mayRefer":["^"],"waitsOn":"this module: code the checker accepts under the standard's settings","tests":["R51 the three steps: each state draws its step as current; the new question draws the three buttons and no Concluding section; secondary acts fold under more"]}}}
{"module":"actions","set":"ddf4261e4869b25acb7d323c","row":{"k":"outside","i":231,"v":{"rule":"S4","file":"bio-plane/src/actions/index.mjs","side":"code","line":3598,"mayRefer":["^"],"waitsOn":"this module: code the checker accepts under the standard's settings","tests":[]}}}
{"module":"screens-investigate","set":"e0766f699ae434f9b8d1ae04","row":{"k":"outside","i":1257,"v":{"rule":"S4","file":"bio-plane/src/screens-investigate/standard.mjs","side":"code","line":334,"mayRefer":["^"],"waitsOn":"this module: code the checker accepts under the standard's settings","tests":[]}}}
{"module":"acquisition","set":"7960b13ac79a80066c09a2ec","row":{"k":"outside","i":615,"v":{"rule":"R6","file":"bio-plane/src/acquisition/index.mjs","side":"code","line":3824,"mayRefer":["^"],"waitsOn":"this module","tests":[]}}}
{"module":"queue-producers","set":"89f0476049ee00ed84d50a13","row":{"k":"outside","i":163,"v":{"rule":"R6","file":"bio-plane/src/queue-producers/index.mjs","side":"code","line":2402,"mayRefer":["^"],"waitsOn":"this module","tests":[]}}}
{"module":"extraction","set":"9e4d0ab381af1ada01654e96","row":{"k":"outside","i":4067,"v":{"rule":"R2","file":"bio-plane/test/m/extraction/t43.test.mjs","side":"test","line":198,"mayRefer":["^"],"waitsOn":"the owner of the data: its reader","tests":["R73 R71 (T43, N853b): an uploaded JPEG promoted, then a stub transcriber asked for page 0: the format read from the bytes, the reading written with container jpeg; a photo promoted before T43 (profiled undetermined, a failed reading) is transcribable with no re-read"]}}}
{"module":"network-notices","set":"e4680482df398aad2c06ab70","row":{"k":"outside","i":226,"v":{"rule":"R2","file":"bio-plane/test/m/network-notices/declared-ops.test.mjs","side":"test","line":50,"mayRefer":["^"],"waitsOn":"the owner of the data: its reader","tests":["R31 network-notices declares noticeprepare: its requires alone raise no refusal naming a field, each missing one is refused naming it, and a field outside accepts is dropped or refused","R31 network-notices declares noticepost: its requires alone raise no refusal naming a field, each missing one is refused naming it, and a field outside accepts is dropped or refused"]}}}
{"module":"promotion","set":"8cd2e9523e9f6f9b6ab51608","row":{"k":"outside","i":97,"v":{"rule":"R2","file":"bio-plane/src/promotion/index.mjs","side":"code","line":825,"mayRefer":["^"],"waitsOn":"the owner of the data: its reader","tests":[]}}}
{"module":"case-checker","set":"df7b4334e5b862247338edad","row":{"k":"outside","i":5,"v":{"rule":"R2","file":"bio-plane/src/case-checker/account.mjs","side":"code","line":256,"mayRefer":["^"],"waitsOn":"the owner of the data: its reader","tests":[]}}}
{"module":"plane","set":"f0e3f71a0651bbe12ab63fd4","row":{"k":"outside","i":22006,"v":{"rule":"R17","file":"bio-plane/test/m/screens-inquiry/r9-seam.test.mjs","side":"test","line":40,"mayRefer":["^"],"waitsOn":"this module","tests":[]}}}
{"module":"op-grades","set":"097e74fa6fc2838894ae2b77","row":{"k":"outside","i":83,"v":{"rule":"R17","file":"bio-plane/test/m/op-grades/ladder.test.mjs","side":"test","line":226,"mayRefer":["^"],"waitsOn":"this module","tests":["R19: nothing here writes \u2014 every export is data or a pure function, and calling each leaves every table as it was"]}}}
{"module":"pdf-reader","set":"a4d6580bb88aa6d6ba562604","row":{"k":"outside","i":254,"v":{"rule":"S5","file":"bio-plane/test/m/pdf-reader/range.test.mjs","side":"test","line":33,"mayRefer":["^"],"waitsOn":"this module: a path anchored to its own folder, or the owner's reader","tests":["R43: BUDGET-2024-APP (1,354 pages) is read 100 pages a call in a heap of 128 MB less its bytes, each page once, the text the whole reading's"]}}}
{"module":"setup-words","set":"f14960f8831e1c395b76db51","row":{"k":"outside","i":103,"v":{"rule":"S5","file":"bio-plane/test/m/setup-words/extraction.test.mjs","side":"test","line":216,"mayRefer":["^"],"waitsOn":"this module: a path anchored to its own folder, or the owner's reader","tests":["R16 the generator writes words-unreviewed.json beside the list: one entry per code-origin row in id order with its id, en, module, file and line; the id the file holds is not listed; --check covers it"]}}}```

## 3. The precise rows (use, mock)

Fan-in by provider module is exact for the whole product (M: each set's header lists its `providers`; checked against the
rows of 31 providers, 0 differences). Everything by item is from a **sample**: the rows naming 31 of the 203 providers,
taken systematically by fan-in rank (every 8th from rank 3, then ranks 7, 15, 23, 31, 39, 47 until 95 MB), 33,181 direct
rows = 17.8% of all use/mock rows, 797 of the 4,106 edges (19.4%). The sample leans slightly to much-used providers.
Product-wide figures are the sample x 5.62 (I).

- Per provider, distinct user modules (M, all 203): min 0, median 12, p90 48, max 189. Top 20: setup-words 189,
  record-grammar 132, record-core 120, test-support 115, membership 113, member-roster 96, provenance 91, promotion 90,
  record-core-tables 87, content 85, entities 72, extraction 70, duties 65, jurisdictions 60, leg-earning 57, capture 57,
  retrieval 56, basis-versions 52, credentials 50, civil-time 50. 200 of 203 modules have a user.
- Distinct (provider, item) used: 3,808 in the sample (M); about **21,400** product-wide (I). Items per provider: median 117,
  p90 216, max 362. 1,947 of the 3,808 are members (`X.y`, `X#m`), 334 handle kinds (`kind:`), 29 the module object `*`.
- **Per (provider, item), distinct user modules (M, sample): min 1, median 2, p90 6, p99 28, max 88.** 1,656 items (43%) have
  one user, 707 two, 1,024 three to five, 198 six to ten, 169 eleven to twenty, 54 over twenty.
  Top 20: test-support OpDeclaration 88; declaredOpHolds 83; OpHoldsArgs 83; OpHoldsArgs.call 82; OpFields 82;
  OpHoldsArgs.same 78; promotion Refusal 78; RefusalFacts 77; RefusalExtra 77; test-support OpHoldsArgs.refusedNaming 76;
  promotion Promotion 76; StepRefusal 72; PromoteIdempotent 70; PromoteAccepted 70; PromoteAnswer 66; leg-earning
  LegEarningHost 56; promotion promotionOf 54; extraction ExtractionStorage 52; promotion PromotionDeps 50;
  Promotion#promote 49.
- Distinct (user, provider, item): 13,516 in the sample (M); about **76,000** product-wide (I). With type, member and kind
  added: 27,437 (M); about 154,000 (I).
- Rows per (user, provider, item): min 1, median 1, p90 5, p99 17, max 116 (M). Places (`where` entries) per (user,
  provider, item): min 1, median 4, p90 30, p99 448, max 3,261; 324,273 places in the sample (M), about 1.8 million
  product-wide (I). 90% of places are in tests (292,619 of 324,273).
- Kinds of use (sample): read 11,082; pass on 5,445; conversion 4,665; receive 4,202; call 2,918; store 2,209; import 1,578;
  type named 752; re-export 90; write 68; iterate 67; mock 55; namespace member 38. Route: direct 30,135, through a middle
  module 3,046 (9%); a further 2,796 rows name a sampled provider only as the middle module. `standard: false` 524.

## 4. The module graph

M, from the 203 headers' `providers` (order from `/build-states`).

- Direct edges user -> provider: **4,106**. Providers per user: median 13, p90 51, max 153. No edge points to a later module.
- Transitive providers per module: min 0, median 63, p90 163, max 200; the closure holds 14,289 pairs, 70% of the 20,503
  (earlier, later) pairs. A module's closure covers a median 75% (p90 95%) of all modules earlier than it. Transitive users per
  provider: median 59, p90 139, max 198.
- Depth (longest provider chain): median 20, p90 54, max 63.
- U: the reach notify uses for `^` is read from the code (`transitiveReach`), not from these headers. In 21 of the 22 merges of
  section 5 where an item changed, every later uncleared holder was told (the other: 7 of 8) (M).

## 5. The 30 most recent merges whose notify is done

M unless said: told = the reasons sets of the merge (`GET /notice/reasons?pr=N`; `/told?pr=N` lists only the 2 to 40
told with an open job); changed items = the `items` list in the merge's first place-outside-the-standard reason, read from
its small sets; index users = the distinct modules among `GET /uses/rows?names=<provider>&kinds=use,mock,copy&under=[items]`
(exact item match and item-or-member match gave the same modules in all 30). "Wildcard only" is derived (I): told, in
neither the index answer nor the modules with a place naming the provider; checked against the 365 small sets read: 340 agree,
25 are index users whose item reason was dropped (the type check), none the other way. `0+`: no item list found, no item reason.

| pr | changed module | changed items | told | exact-index users | item-or-member users | told and index user | told, wildcard only | told, named place only | index users not told | uncleared later holders (told) | small sets read: wildcard only / with an item / read |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2413 | run-rules | 0+ | 12 | 0 | 0 | 0 | 8 | 4 | 0 | 36 (told 11) | 11/0/12 |
| 2414 | ai-use | 6 | 40 | 17 | 17 | 10 | 29 | 1 | 7 | 35 (told 35) | 16/3/21 |
| 2407 | strength | 142 | 52 | 21 | 21 | 21 | 30 | 1 | 0 | 38 (told 38) | 16/8/24 |
| 2401 | hypotheses | 164 | 48 | 7 | 7 | 7 | 40 | 1 | 0 | 42 (told 42) | 20/2/22 |
| 2412 | contradiction | 19 | 43 | 40 | 40 | 16 | 26 | 1 | 24 | 37 (told 37) | 18/5/24 |
| 2415 | ai-runs | 27 | 43 | 19 | 19 | 13 | 27 | 3 | 6 | 34 (told 34) | 15/7/25 |
| 2423 | agent-harness | 21 | 27 | 3 | 3 | 3 | 22 | 2 | 0 | 27 (told 27) | 11/0/11 |
| 2418 | reading-guides | 0+ | 12 | 0 | 0 | 0 | 8 | 4 | 0 | 31 (told 11) | 11/0/12 |
| 2424 | agent-model | 47 | 26 | 2 | 2 | 2 | 22 | 2 | 0 | 26 (told 26) | 10/0/10 |
| 2417 | capture-requests | 6 | 37 | 12 | 12 | 8 | 26 | 3 | 4 | 32 (told 32) | 15/2/20 |
| 2420 | question-explorer | 0+ | 11 | 0 | 0 | 0 | 8 | 3 | 0 | 29 (told 10) | 10/0/11 |
| 2421 | answers | 10 | 35 | 10 | 10 | 9 | 24 | 2 | 1 | 28 (told 28) | 13/1/17 |
| 2425 | agent-runner | 0+ | 9 | 0 | 0 | 0 | 4 | 5 | 0 | 25 (told 9) | 9/0/9 |
| 2431 | intent | 19 | 27 | 12 | 12 | 7 | 17 | 3 | 5 | 21 (told 21) | 9/3/15 |
| 2435 | corpus-export | 0+ | 10 | 0 | 0 | 0 | 6 | 4 | 0 | 18 (told 9) | 8/0/10 |
| 2432 | investigation | 4 | 25 | 7 | 7 | 6 | 18 | 1 | 1 | 20 (told 20) | 8/5/13 |
| 2433 | reevaluation | 45 | 29 | 17 | 17 | 17 | 11 | 1 | 0 | 20 (told 20) | 7/6/13 |
| 2428 | agent-steps | 0+ | 9 | 0 | 0 | 0 | 7 | 2 | 0 | 24 (told 9) | 9/0/9 |
| 2429 | agent-worker-routes | 17 | 24 | 1 | 1 | 1 | 20 | 3 | 0 | 23 (told 23) | 9/0/10 |
| 2430 | agent-worker | 0+ | 12 | 0 | 0 | 0 | 10 | 2 | 0 | 22 (told 8) | 8/0/12 |
| 2434 | case-grammar | 1 | 22 | 3 | 3 | 3 | 13 | 6 | 0 | 19 (told 19) | 7/1/10 |
| 2436 | case-carriage | 10 | 19 | 10 | 10 | 6 | 11 | 2 | 4 | 17 (told 17) | 5/1/7 |
| 2437 | case-tensions | 9 | 18 | 9 | 9 | 6 | 11 | 1 | 3 | 16 (told 16) | 4/0/5 |
| 2438 | publication | 78 | 25 | 25 | 25 | 19 | 5 | 1 | 6 | 15 (told 15) | 3/3/6 |
| 2441 | docket | 13 | 17 | 7 | 7 | 5 | 10 | 2 | 2 | 13 (told 13) | 3/2/7 |
| 2443 | project-stage | 0+ | 7 | 0 | 0 | 0 | 4 | 3 | 0 | 11 (told 6) | 6/0/7 |
| 2439 | publish-schedule | 6 | 18 | 6 | 6 | 6 | 10 | 2 | 0 | 14 (told 14) | 3/3/7 |
| 2449 | case-checker | 1 | 9 | 1 | 1 | 1 | 4 | 4 | 0 | 7 (told 7) | 2/0/4 |
| 2450 | case-import | 125 | 15 | 11 | 11 | 10 | 4 | 1 | 1 | 6 (told 6) | 2/7/10 |
| 2448 | ratification | 37 | 12 | 8 | 8 | 4 | 7 | 1 | 4 | 8 (told 7) | 0/1/2 |

Over the 30: changed items median 10, p90 125, max 164. Told median 22, p90 43, max 52 (693 tellings). Exact-index users
median 7, p90 21, max 40 (248). **442 of 693 tellings (64%) come through wildcard rows alone**; 180 (26%) are index users;
71 through a named place alone. 68 index users were not told (the type check, or an earlier module). Direct users of the
changed module: median 15. A merge's reasons: median 29,698 reasons, 14.7 MB; 358 MB for the 30. In 21 of the 22 merges with
a changed item, every uncleared holder later than the changed module was told (2448: 7 of 8). In the 8 with none, the
told are few (7 to 12): no item tells, only places outside the standard (9 to 11 of the later uncleared holders).
The index lookups themselves: 54 requests returned 17.6 MB, because each row carries its places; one lookup takes 0.15 to 0.7 s.

## 6. Payload sizes and a compact table

| Kind | Rows | Average bytes a row | Total | Mark |
|---|---|---|---|---|
| use | 186,188 | 2,690 (median 852, p90 10,045, max 16,706) | about 501 MB | M on the sample, I for the total |
| mock | 275 | 1,349 | 0.4 MB | same |
| outside, `^`/`*` | 191,819 | 356 | 68.4 MB | M |
| outside, naming modules | 43,839 | about 420 | about 18 MB | I (3 modules) |
| package | 26,464 | 73 | 1.9 MB | I (3 modules) |

In a use row 93.6% of the bytes are the `where` list, and 59.8% of all bytes are test names repeated place by place (M).

A compact edge table for the whole product (I, sample x 5.62):

| Table | Rows | As text | Compressed (zlib) | With integer ids |
|---|---|---|---|---|
| (user, provider, item) | about 76,000 | 3.1 MB (41 B a row) | 0.43 MB | 0.7 MB + 0.44 MB item names |
| (user, provider, item, type, member, kind) | about 154,000 | 8.1 MB (52 B a row) | 0.83 MB | |
| wildcard holders (module, cleared, has `*`) | 195 | under 4 KB | | |
| module graph (user, provider) | 4,106 | about 80 KB | | |

So everything notify's "who is told" lookup reads fits in about 1 MB compressed, against 590 MB of rows: about 1/500.

## What the data says a good index looks like

1. **Two questions, two tiny tables.** Who is told is (a) the users of the changed items and (b) the uncleared holders of a
   place that names no module. (b) is 64% of tellings and today costs 81 MB a run to learn 123 module names. Keep it as one
   row a module: `module -> {holds ^, holds *, cleared}`, 195 rows, updated when a module's set is made current. The answer
   to (b) is then "the uncleared holders later than the changed module (and reaching it)": a filter over 123 ids.
2. **The item index is small and shallow.** About 21,400 (provider, item) keys; half have at most 2 user modules, 90% at
   most 6, the worst 88. A lookup of a merge's changed items (median 10, max 164) returns a median of 7 modules, at most 40.
   Key it `(provider, item) -> [user modules]`, with member items findable under their parent (a prefix range on `item`
   does it: `X`, `X.`, `X#`), about 76,000 edges, about 1 MB. This is what `uses_names(name, item)` already is; the cost
   today is that the answer is the rows with their places (17.6 MB for 54 lookups), not the module ids.
3. **Separate "who" from "where".** 94% of a use row is its place list and 60% is test names. Who is told needs none of
   it. Places (about 1.8 million) are needed only afterwards, for the reasons of the modules actually told, and only for
   the changed items: fetch them by (user, provider, item) on demand. Test names, if kept, belong in a dictionary.
4. **Carry the few attributes the rules read on the edge**: kind of use (13 values), mock, re-export / module-object
   import (the "hands on" rows: 90 re-exports and 29 `*` items in the sample), route via a middle module (9% of rows), and
   whether the use marks a value. That is the 154,000-row form, still under 1 MB compressed.
5. **Keep the graph as data.** 4,106 edges, depth up to 63, closure 14,289 pairs: small enough to hold whole and to
   precompute (203 x 203 bits = 5 KB), so "reaches" is a lookup. Whether the code-derived reach equals this closure is
   unknown and should be measured before relying on it.
6. **Maintain it by module.** One merge replaces one module's set (59 of 60 merges, as measured 12 Dec in notify-algorithm-12dec.md; not re-measured), so the index changes by that
   module's edges only: about 370 (user, provider, item) edges a module on average (76,000 / 203), plus its one holder row.
7. **Size the answer, not the store.** The whole who-is-told input (edges + holders + graph) is about 1 MB compressed and
   could be read in one request (0.2 s for 2 MB today) or held in memory in the object; either answers in milliseconds.
   The 358 MB of reasons for 30 merges is output volume driven by the wildcard rows (about 30,000 reasons a merge), not
   lookup cost; it shrinks with the wildcard holders, not with the index.

Unknown: the rows of branch and past sets (not read); item-level figures for the 172 providers not sampled; whether cleared
status should live on the holder row or stay in the set header; the code-derived reach against the header closure.
