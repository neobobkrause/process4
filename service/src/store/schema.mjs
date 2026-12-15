// The store's tables: one for each row of the design's section 2 table (process/research/to-the-rule-14dec/
// design-iteration-3.md), plain rows, a change replaces the row. Each table names its reader and its deleter in the comment
// above it; the code that reads and deletes is in the files named there. Nothing else is stored.

const TABLES = [
  // modules: a module in the list, its place in the order, converted or not, its count of failed runs (requirement 7).
  // Read: the plan, the freeze, the design question (reads.mjs). Deleted: by the merge step of the merge that takes it off the
  // list (merge.mjs moduleGone).
  'CREATE TABLE IF NOT EXISTS modules (name TEXT PRIMARY KEY, place INTEGER NOT NULL, converted INTEGER NOT NULL, fails INTEGER NOT NULL) WITHOUT ROWID',

  // uses: the rows of one entry of module A's uses (rows.mjs useRows: one for each (provider, item, part) the entry names,
  // n its place among them; the entry's data on its first row only, NULL on the others; item '' with part 'module' where a
  // place outside the standard or an order fault names a module), for A's current code (line '') or, whole, for its open
  // job's branch (line = the pull request). Read: who is told (told.mjs through uses.mjs lookup), related tests and direct providers (reads.mjs). Deleted: current rows replaced by
  // the merge step of a merge that changes A; branch rows replaced at each push, deleted at the job's merge or close; all of
  // A's when A leaves the list.
  'CREATE TABLE IF NOT EXISTS uses (module TEXT NOT NULL, line TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, part TEXT NOT NULL, provider TEXT NOT NULL, item TEXT NOT NULL, kind TEXT NOT NULL, data TEXT, PRIMARY KEY (module, line, key, n)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS uses_provider ON uses (provider, item)',

  // interface: what a module offers, item by item and part by part (rows.mjs ifaceRows: data the packed record, NULL for a
  // handle kind's method), for its current code (line '') or, whole, for its open job's branch. Read: preflight (reads.mjs).
  // Deleted: as uses.
  'CREATE TABLE IF NOT EXISTS interface (module TEXT NOT NULL, line TEXT NOT NULL, item TEXT NOT NULL, part TEXT NOT NULL, data TEXT, PRIMARY KEY (module, line, item, part)) WITHOUT ROWID',

  // jobs: an open job. work: the work handed out { requirements, flaws, notices, corrections? (a conversion's own, ARCH's
  // words) }; block and cause (the modules still to merge before the block ends, a JSON list) (a third failed run's design
  // question is not here: it lives with the module's count, state.mjs thirdFail); declared: { meanings, same }; its last
  // run: run_commit, run_result
  // ('pass', 'fail', 'provider' for a fail recorded as a provider's fault, or 'none': no tests needed at that commit), run_rows
  // (the notice rows it covered, with their counts). Read: the plan, slots, merge order, the merge, progress (reads.mjs, merge.mjs).
  // Deleted: by its merge step; at its close.
  'CREATE TABLE IF NOT EXISTS jobs (pr TEXT PRIMARY KEY, module TEXT NOT NULL UNIQUE, session TEXT, kind TEXT NOT NULL, work TEXT NOT NULL, ready INTEGER NOT NULL, block TEXT, cause TEXT, declared TEXT NOT NULL, run_commit TEXT, run_result TEXT, run_rows TEXT) WITHOUT ROWID',

  // notices: module A has not dealt with this change to part `part` of item `item` of provider `provider` (all three ''
  // for the whole module), at merge count `count`, with one line saying what changed, the check session holding it, and
  // whether a check of it failed (a check session's fail). Read: the merge's
  // refusal (19), the plan, related tests. Deleted: by a pass covering it at
  // that count; by "nothing to change" naming it; when A leaves the list; by a drop.
  'CREATE TABLE IF NOT EXISTS notices (module TEXT NOT NULL, provider TEXT NOT NULL, item TEXT NOT NULL, part TEXT NOT NULL, count INTEGER NOT NULL, what TEXT NOT NULL, holder TEXT, failed INTEGER NOT NULL, PRIMARY KEY (module, provider, item, part)) WITHOUT ROWID',

  // requirements: an unmet requirement in scope. Read: the plan. Deleted: by the merge step when the merged file marks it met
  // or no longer has it; when the scope leaves it out; when the module leaves the list.
  'CREATE TABLE IF NOT EXISTS requirements (module TEXT NOT NULL, number TEXT NOT NULL, PRIMARY KEY (module, number)) WITHOUT ROWID',

  // flaws: the words; times handed back, and the round in which it was last handed back (handed_in: the round row's tranche
  // and number, a JSON pair, as a round's number starts again at 1 in each tranche; written by the close that raises the count:
  // the module that handed it back is finished for the round while any row of it, whatever its state, holds the current round,
  // process/decisions/round.md point 4, his "1. as recommended" of 15 December 2026; cleared on the rows kept when the tranche
  // ends, merged or dropped); open, fixed (by which merge commit), or aside. Read: the plan, the design question, the tranche's
  // report. Deleted: fixed or aside when the tranche ends merged; any when the module leaves the list. An open job's work names
  // its flaws by id: a flaw deleted is taken out of each open job's work in the same step (merge.mjs), so no row names the
  // number of a deleted flaw when a new flaw takes it.
  'CREATE TABLE IF NOT EXISTS flaws (id INTEGER PRIMARY KEY, module TEXT NOT NULL, words TEXT NOT NULL, handed INTEGER NOT NULL, handed_in TEXT, state TEXT NOT NULL, fixed_by TEXT, UNIQUE (module, words))',

  // pr_runs: the last run of a pull request that is not a job's (a job's runs are on its job row): the pull request, the
  // commit, and pass, fail or none (his "10. as recommended" of 15 December 2026: "we don't rerun tests that might have
  // already passed"). Written by `test`, and by `ready` where it writes none (POST /pr-run); read by both (GET /pr-run): a run
  // at the same commit is a repeat. Kept through a close unmerged, so a reopen finds a fail still there (his "C: build as you're
  // now recommending" of 15 December 2026). Deleted: by the merge step that records that pull request's merge; by `merge` of
  // it where no merge step records it (POST /close with merged); every one when the tranche ends (its merge into main, a drop).
  'CREATE TABLE IF NOT EXISTS pr_runs (pr TEXT PRIMARY KEY, commit_id TEXT NOT NULL, result TEXT NOT NULL) WITHOUT ROWID',

  // merges: a merge of this tranche. Read: a repeated merge (33), the freeze, the round's account and report, what happened, a
  // drop. Deleted: when the tranche ends (its merge into main, or a drop).
  'CREATE TABLE IF NOT EXISTS merges (commit_id TEXT PRIMARY KEY, pr TEXT, module TEXT, kind TEXT NOT NULL, count INTEGER NOT NULL, round INTEGER) WITHOUT ROWID',

  // conversion reports: what a conversion changed, for ARCH. Read and deleted: when ARCH takes it.
  'CREATE TABLE IF NOT EXISTS reports (module TEXT PRIMARY KEY, text TEXT NOT NULL) WITHOUT ROWID',

  // round: one row: the tranche, the round's number and scope, the walks open and whether each is without flaws: each walk's
  // record as the walk commands keep it (kind, issue, full, outcome, areas, sessions; its outcome says whether it is without
  // flaws). Read: the plan, the slots, the
  // walk commands (GET /settings). Replaced (one walk's record in place by POST /round/walk).
  'CREATE TABLE IF NOT EXISTS round (id INTEGER PRIMARY KEY CHECK (id = 1), tranche TEXT, number INTEGER, scope TEXT, walks TEXT)',

  // purposes: the ordered purposes, each with its name, its kind, its focus, its ending condition in words (requirement 4:
  // "a round's aim and the round's ending condition", which ARCH judges) and whether it sends notices; `current` marks the current one
  // (none marked, with a list: the list is done and the default purpose stands). Replaced when a new list is set.
  'CREATE TABLE IF NOT EXISTS purposes (place INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, focus TEXT, condition TEXT, notices INTEGER NOT NULL, current INTEGER NOT NULL)',

  // settings: one row each: stop (stopped and the owner's words), scheduled (the scheduled stop: at the end of the round, or of
  // a purpose, named or the current one), slots, reserve (ARCH's reserve of GitHub writes), merges (the
  // count of merges), commit (the shared commit the rows describe). Replaced.
  'CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID',

  // records: a shared-state record, its data and its version (raised at each write, for a write made from a copy: base).
  // Deleted: a lane's handover when the lane ends, a standing note when what ends it happens (POST /records/delete); the rest
  // replaced.
  'CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, data TEXT NOT NULL, seq INTEGER NOT NULL) WITHOUT ROWID',

  // sessions: a live session, its role and who started it. Deleted: when archived; a check session's when the store answers
  // that no module waits.
  'CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, role TEXT NOT NULL, by TEXT) WITHOUT ROWID',

  // write leases: one GitHub write: for a content write, the role that made it (read by the pool: "used, by whom, what
  // remains", process/decisions/write-budget.md); for a push, the repository pushed to (slug; NULL for a content write).
  // Deleted by the next request for a lease of its sort, once older than its window (an hour for a content write, 63.2 s for
  // a push).
  'CREATE TABLE IF NOT EXISTS write_leases (at INTEGER NOT NULL, slug TEXT, role TEXT)',
  'CREATE INDEX IF NOT EXISTS write_leases_at ON write_leases (slug, at)',
];

export function init(q) { for (const ddl of TABLES) q(ddl); }

// ---- settings: one row each ----

export function getSetting(q, name, fallback = null) {
  const r = q('SELECT value FROM settings WHERE name = ?', name)[0];
  return r ? JSON.parse(r.value) : fallback;
}
export function setSetting(q, name, value) {
  if (value == null) { q('DELETE FROM settings WHERE name = ?', name); return; }
  q('INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value', name, JSON.stringify(value));
}

/**
 * The system does not run on a store not yet filled (process/decisions/build-plan-redesign.md point 7): the round, the scope,
 * the purposes, a merge, a flaw, a flaw set aside and the last run of a pull request that is not a job's (writes.mjs, merge.mjs)
 * are refused until the fill has set the commit the rows describe; the fill enters them itself (design section 6, step 3), and
 * nothing but the fill sets that commit on a store not yet filled. The records, the stop, the slots and the sessions stay
 * writable before it.
 */
export function filledFirst(q) {
  if (getSetting(q, 'commit', null) == null) refuse('the store\'s rows describe no commit yet: the fill comes first (p4 fill)', 409, { unfilled: true });
}

/** An error answered with a status (and, where given, more fields in the answer). */
export function refuse(message, status = 400, extra = {}) {
  const e = new Error(message);
  e.status = status;
  e.extra = extra;
  throw e;
}
