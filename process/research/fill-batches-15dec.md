# The fill at civicsmith's size: it read everything before writing anything, and ran out of memory (15 Dec 2026)

PROCESS #96's record, before the change is built. Measured by civicsmith's ARCH #94 during civicsmith's move, on
Process4 f597cc7, 203 modules, a container whose command group allows 14,338,273,280 bytes (14.34 GB).

## What was measured

| Run | Readers | Modules a reader | One reader when killed | Real time | Result |
|---|---|---|---|---|---|
| 1 (22:26Z) | 4 (the tool's choice) | about 50 | 4.25 GB (another 3.41 GB) | 14m59s | killed: the group's memory limit |
| 2 (22:43Z) | 2 (`taskset -c 0,1`, heap 5120 MB) | about 100 | 6.4 GB | 20m45s | killed: the same |

- The group's peak was its limit both times. `mergeread.mjs` `readersFor` counted readers by `os.freemem()`, which in
  the container is the host's free memory (15 GB shown), not the group's limit.
- A reader's memory grows with the modules it has read and is not released: fewer readers do not help.
- `fill` read every module's rows (`readAll`) before its first write, so each run left the store empty and its minutes
  were lost. The tool printed nothing after "failed: " (a killed reader leaves no error text).
- Nothing was written to the store in any run; nothing of civicsmith was lost. Its uses and records are written out on
  ARCH's machine only, and the old store no longer answers.

## His words (typed in PROCESS #96's session, 15 December 2026, unmarked, exactly)

On PROCESS's first description (readers that read a small batch and exit): "Have you considered not doing so much reading
before writing? Then even an incremental fill can continue from where it left off."

On the corrected description, and its weight: "Yes, no full path, one audit pass. You can even have multiple concurrent
sessions if the tool tells each session which module to work on next. The key thing though is to only a few records
before writing them, then going to get more. Memory management is important."

## The change (PROCESS's description, as he corrected it)

1. The fill reads a few modules, writes their rows to the store at once, then reads more.
2. A fill that stops continues: it asks the store which modules' rows it already holds and skips them.
3. Each small share is read by a fresh process that exits, which bounds memory; the tool gives each reader the modules
   to read next, and how many run at once follows the container's own memory limit.
4. The store counts as filled only at the fill's last request, as now.
5. One stored value: while a fill is under way the store keeps the commit its partial rows were read at and which
   modules are done. Written at the fill's first rows; where a later run reads another commit, the partial rows are
   deleted and it begins again; deleted by the fill's last request.

## Against the rules of a process change

(1) Each element is needed by the measured failure and his words. (2) The one stored value has its deleter (the fill's
last request) and its reader (the fill). (3) No test, gate, review or stop is added. (4) Nothing is measured by the
tool. (5) The failure handled was measured, twice. (6) It is the product's real size that failed. (7) It adds a stored
value and a route's field: put to him and agreed. (8) Earlier problems not to bring back: a fill that could not be run
again; rows of two commits mixed; anything kept after the fill.
