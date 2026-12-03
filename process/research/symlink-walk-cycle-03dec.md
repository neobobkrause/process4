# The reader's directory walks loop on a cyclic directory symlink (3 Dec 2026)

Surfaced by civicsmith (pdf-reader #8, via ARCH #43 / coordinator #23), in the job's words: "`p4 check` crashed with
'Maximum call stack size exceeded' in tool/lib/notice/model.mjs `walk` when worker worktrees under `.claude/worktrees/`
held a `bio-plane/node_modules` symlink back into the checkout (the walk follows the directory symlink in a loop).
Removing the worktrees cleared it; a job that uses worktree workers can meet it." It did not stop the job.

## Mechanism (traced)

Two directory walks in the reader:
- `walk` in `model.mjs` (loadTree) — enumerates a product's files with `readdirSync({withFileTypes:true})` and recurses on
  `e.isDirectory()`. On an ordinary filesystem a directory symlink's entry is a symlink (`isDirectory()` false), so it is
  not followed. **But the stack trace named this walk**, which means on civicsmith's container filesystem `readdir`'s
  d_type reports the directory symlink as a real directory (`isDirectory()` true), so `walk` descends into it; a symlink
  pointing back up the tree then recurses until the stack overflows. The `node_modules`/`.git` name-skip does not help
  when the loop runs through any other directory in the cycle.
- `otherFiles` in `refs.mjs` — used `fs.statSync` (which FOLLOWS symlinks) and recursed on `isDirectory()`. This also
  follows a directory symlink, but its `try{statSync}catch{return}` makes it bottom out on `ENAMETOOLONG` rather than
  overflow, so it was not the crash site — but following symlinks there is still wrong.

## Fix (#54)

- `model.mjs` `walk`: a real-path cycle guard — it records each directory's `fs.realpathSync` and enters a real directory
  once, so a symlink back up the tree is entered a single time and not followed round and round. The guard is on the real
  path, not on the entry kind, so it holds however the filesystem reports the symlink's d_type.
- `refs.mjs` `otherFiles`: `statSync` → `lstatSync`, so a directory symlink is neither descended nor taken for the
  module's own file — matching `model.mjs`'s walk.
PROCESS authority (corrects a crash on a valid tree; adds no gate, rule 2).

## Reproduction caveat (honest)

The production overflow needs a filesystem that reports a directory symlink as a real directory through `readdir`; this
session's filesystem reports it as a symlink, which both walks already skip, so the overflow could NOT be reproduced
locally. The real-path guard is correct by construction (it terminates any directory cycle whatever the filesystem
reports), and the `lstat` change stops `otherFiles` following symlinks. Verified: `tool/test/symlink-walk.test.mjs` (a
cyclic directory symlink → both walks terminate and still enumerate the real files) + `test:fast` 484 green.

## Status
NON-BLOCKING (the job worked around it by removing the worktrees). Fixed 3 Dec; on main once the PR merges; civicsmith
picks it up on its next version move.
