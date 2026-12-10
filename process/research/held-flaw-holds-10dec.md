# A held-flaw job held its users' merges (10 Dec)

**Fault (civicsmith, round 1).** control-plane's job (pull request 2203) was ready from 07:24Z and `p4 merge 2203`
answered "it waits for screens-inquiry" for six hours. screens-inquiry's job (2196) was `held-flaw` in the store since
its third failed run (`own_fail_count` 3): a design question with ARCH, slot freed, no job running on it. Nothing else
was open in round 1, so the round could not end, the owner's round-end stop could not take effect, and the version
move he decided for the round's end could not happen. Reported by ARCH #73/#74 through coordinator #51.

**Measured.** `GET /p/civicsmith/merge-queue` at 13:30Z: 2203 `verdict: waits`, `holders: [screens-inquiry 2196]`,
`waited_min: 359`; `build-states`: screens-inquiry `held-flaw`, control-plane `ready-to-merge`.

**Cause.** `service/src/views.mjs` `mergeQueue` left out of the holders only a job whose status is `blocked`
(`blocked-provider`). `jobStatus` marks a `held-flaw` job `held`, not `blocked`, so it held every user's merge.

**The design.** Part 2 §8: "A blocked job holds no one." Part 4 §10: after the third failed run "the module is recorded
as blocked with the reason, its slot is freed, and the matter goes to ARCH as a design question" — so held-flaw is the
design's blocked. The tool's round reading already agrees (`round.mjs` `followStore`: held-flaw is `blocked`, carried
into the next round); on the GitHub backend `jobWaits` reads the same recorded block. Only the store's view differed.

**Fix.** A held-flaw job holds no one in the merge queue, as a blocked-provider job holds no one. One test added
(`views.test.mjs`). Store only: deployed, it reaches civicsmith with no version move. No design or build text changes;
no new gate. Risk weighed: the held job's branch may differ from the tranche, but it cannot merge until ARCH restarts
or ends it, and a restart re-runs its tests after its users' merges, as for any blocked job.
