### Subject: The restart audit's smaller fixes: borrowing while stopped, and the text folds

**The rule as it now stands.**
1. **Borrowing while stopped.** While a product's development is stopped no job runs, so the eight jobs' shares of GitHub's
   limits sit idle. The product's standing roles (ARCH, the coordinator, ROOT, the watcher and the lanes) then borrow that
   pool, each in proportion to its own share of each limit, so together they take no more than the jobs held and the total
   stays at the 95% of "GitHub's limits" (`design-decisions-2.md`); a job, a walking session and PROCESS borrow nothing.
   A request asks whether development is stopped only when it would otherwise wait, once per command, from the product's
   stop record. (`STOPPED_SHARES`, `tool/lib/pace.mjs`; build text 1 §3.) A coordinator's push, one every 6.15 minutes,
   becomes one every 2.51 while stopped.
2. **The texts.** The coordinator lifts a stop with `p4 state write stop` and `"stopped": false`, and reads the record back;
   ARCH passes a stop or lift typed to it to the coordinator, which writes the record, and acts on the record; ROOT, where the
   roles record's PROCESS no longer answers after an account switch, messages its address to the highest-numbered PROCESS in
   its account's session listing and records it once it answers; build text 1b lists every command the tool has (items 33 to
   56), and `p4 help` prints every command's usage.
3. **The old account's sessions in the store.** At an account switch ROOT archives what it can and, where the state service
   is configured, records every session it cannot reach (another account's) as ended there, with one `p4 sessions --from`
   run listing their ids marked archived, so the store's views name only the new team from the start (build text 6 §4,
   step 2; `starting_texts/root.md`). `sessions --from` retires a session by its id alone.
4. **`$HOME`.** The texts name the process copy by its literal folder, `/root/process4/current` (the same decision's A and
   B, the classifier entry above), which the file-reading tool can open.

**Why.** The restart audit (`process/research/restart-friction-04dec.md`, F3, F5, F6, F7, F9): the store kept naming the old
account's ARCH, coordinator and watcher as live, beside the new ones, until ARCH retired them by hand; a coordinator's one-line record
waited four minutes for its push share while nothing else ran; coordinator #25 skipped its required reading when a `$HOME`
path did not open; the lift, a lift typed to ARCH and PROCESS after a switch had no written act; and roles learned the
state-service commands from the tool's source. PROCESS #56 put each to the owner with "no change" beside it (rule 1). None adds
a test, gate, review or stop (rule 2).

**The owner's words.** 4 December 2026, a comment on his Process4 standing page: "Decision: A and B, fix $HOME, borrow while
stopped, fold the texts". On the old account's sessions in the store, after he wrote "The references to the old team sound
like a shortcoming in the account switching support. This should be corrected." (4 December 2026, in PROCESS #56's session),
a comment on the same page: "Decision: as recommended".
