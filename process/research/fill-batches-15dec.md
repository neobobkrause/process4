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

## Run 3 and what was built (PROCESS #96, 15 December 2026, later)

- Run 3 (23:04Z), one reader (`taskset -c 0`): it read all 203 modules in 39m28s, the group's peak 10.95 GB, not killed; then
  "the store did not answer POST /fill/rows". The fill sent a whole module's rows in one request, and the tool gives a request
  30 seconds. The five largest written-out uses files: store-assembly 66.2 MB (14,708 uses entries), screens-inquiry 24.3 MB,
  case-authoring 24.3 MB, filings 19.3 MB, screens-investigate 17.0 MB; the first modules in the list are a few tens of KB.
- His words, typed in PROCESS #96's session, unmarked, exactly: "the fill process you're supposed to be writing only reads a
  few RECORDS at a time - not a few MODULES at a time." Then: "It sounds like the fill tool is still reading everything into
  memory first before even trying to write to the new store. You know, it just might be the case that the reason fills are
  failing is because the write operation is flawed. We should figure that out ASAP. You know - this isn't rocket science.
  You're just walking the old store module by module, and for each module you're iterating over that module's records in the
  old store: read a record from the old store, then write it to the new store. One at a time."
- Built, by PROCESS itself: the fill walks the module list; for each module it reads that module's uses rows from its
  written-out file and its interface rows from the code, sends them a few rows a request (200 rows or about 256 KB, an
  entry's rows together), and lets them go before the next module; the first write comes with the first module. What is
  written is kept in a file in the checkout's .git folder (no store's, never committed), so a fill that stops goes on from
  there; the file is deleted when the fill's last request lands. The store's /fill/rows takes `first: true` on the first
  request of a module's line and then deletes what that line holds, so a module read again holds only what this pass sent.
  This replaces "The change" above: no kept value in the store, no reader processes; one process, one module at a time.
