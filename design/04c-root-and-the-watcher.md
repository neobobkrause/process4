# Part 4 (continued): ROOT and the watcher

Length: 15 lines. Last section: "6. ROOT and the watcher".

Part 4's other sections: 4, 8, 10 and 11 in `04-`; 1, 2, 3, 5, 7 and 9 in `04b-`.

## 6. ROOT and the watcher

**Unproven:** all of it; it is rehearsed in the trial.

- ROOT starts the watcher before the other roles, after fetching and, at a restart, archiving (section 11); else only when the watcher has died. The watcher has no other duty; it is ROOT's parent and stays the watcher.
- The watcher wakes hourly, half an hour after ROOT, and reads the time ROOT last woke. If ROOT has missed two wakes, or asks for its planned refresh, the watcher starts a new ROOT as its own child, then archives the old ROOT if it still exists and removes its wake. The new ROOT, started from the shared state, writes itself into the roles record and makes its own wake. This succession is no restart: ARCH, the coordinator, PROCESS and the watcher go on as they were. They name ROOT by role.
- ROOT and the watcher are not refreshed for a version move: their acts do not change with a version, and a successor reads the new version's texts.
- At its fill level the watcher rewrites its handover record, starts its successor as its own child and tells ROOT, which records it and archives the old one.
- Each ROOT is one level below the watcher; only a watcher's refresh adds a level. A session at the harness's limit on depth can start no session and make no scheduled wake, so ARCH and the coordinator work only while ROOT is at least two levels above it. ROOT reads its depth at start. Three levels above the limit, it puts a fresh ROOT on the owner's standing page. Two levels above, it asks for no planned succession: at its refresh point it rewrites its handover record and the coordinator surfaces the fresh ROOT's start as blocking, as for PROCESS (section 5). A ROOT that has died is still succeeded, and the page then says the fresh ROOT is blocking. The owner starts a fresh ROOT at a pause.
