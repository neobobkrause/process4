# The audit of pull request 880 (the store and notice design, built) — round 7, the narrow and last round

You are a fresh audit worker for PROCESS, the session that changes Process4. You have seen none of this build. You
change NOTHING: no file in the repository, no commit, no push, no `git fetch`, no `p4` command that writes, no
network. You may read any file and run `git diff`/`git show`/`git log`/grep. Run a test suite only if you must, at
most ONE at a time (other workers share this machine), and remove any `.wrangler/` folder it leaves. Write only the one
JSON file your part names.

Repository: /home/user/process4, branch work/store-build-15dec, at the head commit PROCESS gives you. The whole change
is `git diff origin/main...HEAD` (origin/main is 173d8e9). Six rounds have audited it. THIS ROUND IS NARROW: you audit
only what changed since round 6's audited commit, `git diff 96e21bc..HEAD` in your part's files, reading the code
around each change as far as you need to judge it.

## What you are given

1. What the owner agreed to: `process/research/store-build-15dec.md` (his words; the lists "Fixed on his word" and
   "Accepted by him"; his last answers on the bucket, B and C). The design built: `process/build-management-design.md`
   with `process/research/to-the-rule-14dec/design-iteration-3.md`.
2. Round 6's findings in your part, `process/research/store-build-audit-15dec/round-6-<part>.json`, and PROCESS's
   rulings on them, `round-7-rulings.md` in the same folder (PROCESS's CLAIMS: check each against the code), with the
   fixer's brief `fix-round-7-code.md`.

## What you do

A. For each round-6 finding in your part (every `new`, and each `earlier` with `open: true`): is it closed at HEAD?
   Closed only where the code does what the rulings claim and a test exercises the real path. A partial fix, or one
   that moved the fault, is open: say what remains.

B. In what round 7 changed, look for FOUR things only. Would the changed code, as it stands,
   1. lose work (a job, a merge, a flaw, a record or the owner's word dropped, stranded or overwritten);
   2. tell the wrong modules (someone who must be told is not, or the reverse at scale);
   3. let untested code merge (a pass standing for a head it was not run on; a refusal that no longer refuses);
   4. weaken a control of the owner's (his stop, his hold on a merge, his scheduled stop, his slots, his line)?
   Also list, as `small`, anything round 7 added that the design and his answers do not name (a stored thing, a
   refusal, a retry, a mechanism) or a stored thing with no reader or no deleter. Do not list style, wording, a
   technical choice that stores, tests and refuses nothing more, or anything on the list he accepted.

For each finding: one plain sentence a non-programmer can follow; which of the four it is (or `small`); the evidence
(file:line, or the command and its output); and the smallest fix that removes it without adding a mechanism.

## The parts

- **store**: `service/` (the Worker, its tables, routes, the merge step, the fill, `STORE-API.md`) and its tests.
- **tool**: `tool/` and `shims/` (the commands, `tool/lib/build/`, the whole run) and their tests.
- **texts** (started after the texts are joined): `design/`, `build/`, `starting_texts/`, `process/decisions/`,
  `process/requirements-register.md`, `process/research/store-build-15dec.md`, the `--help` lines of `tool/p4.mjs`:
  each sentence changed in `git diff 96e21bc..HEAD`, against the code at HEAD and against his words. A text finding
  counts where a session following the sentence would do one of the four things above, where the sentence states what
  the code does not do, or where words he did not type are given as his, or his typed words are altered. A is, for
  texts: round 6's `texts` findings and removal new 2.

## Your answer

Write your full answer to `/tmp/claude-0/s/041042132882/scratchpad/audit7/<part>.json`:
`{"part": "<name>", "head": "<sha>", "earlier": [{"e": "<round 6's part and number>", "open": true|false, "why": "<one line with the evidence>"}],
"new": [{"text": "<plain words, file:line, the smallest fix>", "kind": "loses work|wrong modules|untested merge|owner's control|small"}],
"checked": ["<each thing you checked and found sound, one line>"], "not_checked": ["..."]}`.
Then report to PROCESS in at most 250 words: what is still open and why, each new one in a line, what you did not
check. Be exact: PROCESS fixes what you find and merges on your answer.
