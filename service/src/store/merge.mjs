// The store's one step for a merge (design section 3, "The store's one step", parts 1 to 5 in order), the drop's step and
// the tranche's end (design "A drop", "Tranche end, merged"), and the full round (design "A full round"). Each is called
// inside one transactionSync by the worker. Written against q(sql, ...params) -> rows.
import { filledFirst, getSetting, setSetting, refuse } from './schema.mjs';
import { checkModule, ifacePut, lineGone, lookup, moduleRowsGone, usesPut } from './uses.mjs';
import { purposeNow, roundNow } from './state.mjs';
import { told } from './told.mjs';

/** The kinds of a merge that is not a job's: another pull request, a drop, the tranche's merge into main, a tranche's opening. */
const OTHER_KINDS = new Set(['other', 'drop', 'tranche', 'opening']);

/**
 * A whole-module notice for `module` at `count`: it replaces the module's other notice rows, keeping "check failed" if any
 * had it, and frees them from any check session holding them (they wait again).
 */
function wholeNotice(q, module, count, what) {
  const failed = q('SELECT 1 AS x FROM notices WHERE module = ? AND failed = 1 LIMIT 1', module).length ? 1 : 0;
  q('DELETE FROM notices WHERE module = ?', module);
  q("INSERT INTO notices (module, provider, item, part, count, what, holder, failed) VALUES (?, '', '', '', ?, ?, NULL, ?)", module, count, what, failed);
}

/**
 * A notice of one changed part at `count`: it replaces a row for the same part, keeping its "check failed"; a module with a
 * whole-module notice gets no part rows, its whole-module row is replaced at the new count instead, with the new merge's line
 * (design section 3 step 2; section 2: a notice row has "one line saying what changed"). A replaced row waits again (no check
 * session holds it).
 */
function partNotice(q, module, provider, item, part, count, what) {
  const whole = q("SELECT failed FROM notices WHERE module = ? AND provider = '' AND item = '' AND part = ''", module)[0];
  if (whole) { q("UPDATE notices SET count = ?, what = ?, holder = NULL WHERE module = ? AND provider = '' AND item = '' AND part = ''", count, String(what ?? ''), module); return; }
  const had = q('SELECT failed FROM notices WHERE module = ? AND provider = ? AND item = ? AND part = ?', module, provider, item, part)[0];
  q('INSERT OR REPLACE INTO notices (module, provider, item, part, count, what, holder, failed) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)', module, provider, item, part, count, String(what ?? ''), had?.failed ? 1 : 0);
}

/**
 * After flaw rows are deleted: each open job's work keeps only the flaws that still have a row, so that no row names the
 * number of a deleted flaw when a new flaw takes that number (a flaw's id is SQLite's rowid, with no counter kept).
 */
function flawsGone(q) {
  const have = new Set(q('SELECT id FROM flaws').map((f) => f.id));
  for (const j of q('SELECT pr, work FROM jobs')) {
    const work = JSON.parse(j.work);
    const kept = (work.flaws || []).filter((id) => have.has(id));
    if (kept.length !== (work.flaws || []).length) q('UPDATE jobs SET work = ? WHERE pr = ?', JSON.stringify({ ...work, flaws: kept }), j.pr);
  }
}

/** A module that left the list: its row and every row of it, and each `module-first` note naming it. */
function moduleGone(q, module) {
  moduleRowsGone(q, module);
  for (const t of ['notices', 'requirements', 'flaws']) q(`DELETE FROM ${t} WHERE module = ?`, module);
  q('DELETE FROM modules WHERE name = ?', module);
  flawsGone(q);
  endModuleFirst(q, module);
}

/** The open jobs (pr, module) on the modules named, but the one merged. */
const jobsOn = (q, modules, but = null) => {
  const set = new Set(modules);
  return q('SELECT pr, module FROM jobs ORDER BY pr').filter((j) => set.has(j.module) && j.pr !== but).map((j) => ({ pr: j.pr, module: j.module }));
};

/**
 * The full round (design "A full round"): one whole-module notice for every converted module, at the present count. Answers
 * the open jobs it told.
 */
export function fullRound(q) {
  const count = getSetting(q, 'merges', 0);
  const mods = q('SELECT name FROM modules WHERE converted = 1 ORDER BY place').map((r) => r.name);
  for (const m of mods) wholeNotice(q, m, count, 'the whole module: the full round');
  return jobsOn(q, mods);
}

/**
 * Each `module-first` standing note naming `module` taken out of the standing-notes record: at the merge of that module's job,
 * and when the module leaves the list (design section 2, records: deleted "a standing note when what ends it happens";
 * everything of a module goes "when the module leaves the list"; build text 5, section 3: "That module's job merging"; his
 * answer to point 9 of 15 December 2026, "9. as recommended": PROCESS's recommendation, that the store ends the note in the
 * step that records the merge). Taken out in this step; the record's version is raised, so a write made from a copy read
 * before it is refused (409).
 */
function endModuleFirst(q, module) {
  const had = q("SELECT data, seq FROM records WHERE key = 'standing-notes'")[0];
  if (!had) return;
  const value = JSON.parse(had.data);
  const packed = value && typeof value === 'object' && 'data' in value;
  const content = packed ? value.data : value;
  const notes = Array.isArray(content?.notes) ? content.notes : [];
  const kept = notes.filter((n) => !(n?.kind === 'module-first' && n.module === module));
  if (kept.length === notes.length) return;
  const next = { ...content, notes: kept };
  q("UPDATE records SET data = ?, seq = ? WHERE key = 'standing-notes'", JSON.stringify(packed ? { ...value, data: next } : next), had.seq + 1);
}

function list(x, what) { if (x == null) return []; if (!Array.isArray(x)) refuse(`${what} is a list`); return x; }

/**
 * The store's one step for one merge (POST /merge). Body: { commit, compared, pr?, kind?, changed: [{ module, files, items }],
 * rows: [{ module, uses: { put, del }, interface: { put, del } }], modules: { put: [{ name, place, converted }], gone: [name] },
 * requirements: [{ module, numbers }] }.
 */
export function mergeStep(q, b) {
  const commit = b?.commit;
  if (typeof commit !== 'string' || !commit) refuse('name the merge commit');
  // nothing but the fill sets the commit of a store not yet filled: a merge compared with nothing is refused
  filledFirst(q);
  // 1. already recorded: the commit the rows describe is that commit, or a merge row of this tranche holds it
  const at = getSetting(q, 'commit', null);
  if (at === commit || q('SELECT 1 AS x FROM merges WHERE commit_id = ?', commit).length) return { already: 'recorded', commit: at };
  if (b.compared !== at) refuse(`the rows describe ${at}, not ${b.compared}: record the merges after ${at} first, oldest first`, 409, { commit: at });
  const pr = b.pr == null ? null : String(b.pr);
  const job = pr ? q('SELECT * FROM jobs WHERE pr = ?', pr)[0] : null;
  const kind = job ? job.kind : b.kind;
  if (!job && !OTHER_KINDS.has(kind)) refuse(`a merge that is not an open job's is of kind ${[...OTHER_KINDS].join(', ')}`);
  const changed = list(b.changed, 'changed');
  for (const c of changed) checkModule(c?.module);
  const gone = new Set(list(b.modules?.gone, 'modules.gone').map(checkModule));
  const count = getSetting(q, 'merges', 0) + 1;
  // 2. who is told, found here from the rows as they stand before this merge's rows are written
  const sends = kind !== 'conversion' && kind !== 'drop' && purposeNow(q).notices;
  const toldMods = new Set();
  if (sends) {
    // a module not yet converted is told of nothing, by any point, its conversion job's branch rows included (decision A of
    // 27 November 2026, process/decisions/who-is-told.md point 6)
    const known = (m) => !gone.has(m) && q('SELECT 1 AS x FROM modules WHERE name = ? AND converted = 1', m).length > 0;
    const wholes = new Set(changed.filter((c) => c.files && !(job && c.module === job.module)).map((c) => c.module).filter(known));
    for (const t of told(changed, lookup(q))) {
      if (wholes.has(t.module) || !known(t.module) || (job && t.module === job.module) || t.module === t.provider) continue;
      partNotice(q, t.module, t.provider, t.item, t.part ?? '', count, t.text);
      toldMods.add(t.module);
    }
    for (const m of wholes) { wholeNotice(q, m, count, `the whole module: its files changed at ${commit}`); toldMods.add(m); }
  }
  // 3. the changed modules' rows replaced by those sent; the job's branch rows deleted
  for (const r of list(b.rows, 'rows')) {
    const m = checkModule(r?.module);
    if (gone.has(m)) continue;
    if (r.uses) usesPut(q, m, '', r.uses);
    if (r.interface) ifacePut(q, m, '', r.interface);
  }
  if (job) lineGone(q, job.pr);
  // 4. the module rows and the requirement rows of the modules named, as sent; the flaws the job was handed, fixed
  for (const m of list(b.modules?.put, 'modules.put')) {
    checkModule(m?.name);
    if (!Number.isInteger(m.place)) refuse('a module row is { name, place, converted }');
    q('INSERT INTO modules (name, place, converted, fails) VALUES (?, ?, ?, 0) ON CONFLICT(name) DO UPDATE SET place = excluded.place, converted = excluded.converted', m.name, m.place, m.converted ? 1 : 0);
  }
  for (const m of gone) moduleGone(q, m);
  if (job && kind === 'conversion') q('UPDATE modules SET converted = 1 WHERE name = ?', job.module);
  const reqChanged = new Set();
  for (const r of list(b.requirements, 'requirements')) {
    const m = checkModule(r?.module);
    if (gone.has(m)) continue;
    const now = [...new Set(list(r.numbers, 'numbers').map(String))].sort();
    const was = q('SELECT number FROM requirements WHERE module = ? ORDER BY number', m).map((x) => x.number);
    if (JSON.stringify(was) === JSON.stringify(now)) continue;
    q('DELETE FROM requirements WHERE module = ?', m);
    for (const n of now) q('INSERT INTO requirements (module, number) VALUES (?, ?)', m, n);
    reqChanged.add(m);
  }
  if (job) {
    const ids = JSON.parse(job.work).flaws || [];
    for (const id of ids) q("UPDATE flaws SET state = 'fixed', fixed_by = ? WHERE id = ? AND state = 'open'", commit, id);
  }
  // 5. the merge row, the count, the commit the rows describe; a job's row goes, its module's count of failed runs is none and
  // the owner's module-first note for its module ends; another pull request's last run goes
  q('INSERT INTO merges (commit_id, pr, module, kind, count, round) VALUES (?, ?, ?, ?, ?, ?)', commit, pr, job ? job.module : null, kind, count, roundNow(q).number);
  setSetting(q, 'merges', count);
  setSetting(q, 'commit', commit);
  // the last run of a pull request that is not a job's goes with the step that records its merge
  if (pr) q('DELETE FROM pr_runs WHERE pr = ?', pr);
  const unblocked = [];
  if (job) {
    q('DELETE FROM jobs WHERE pr = ?', job.pr);
    q('UPDATE modules SET fails = 0 WHERE name = ?', job.module);
    endModuleFirst(q, job.module);
    // design/02 l.35: "When the other module merges, the job is made ready again": each open job whose block names this job's
    // module takes it off the modules it waits for; its block ends when none is left
    for (const o of q('SELECT pr, module, cause FROM jobs WHERE block IS NOT NULL AND cause IS NOT NULL')) {
      const waits = JSON.parse(o.cause);
      if (!waits.includes(job.module)) continue;
      const left = waits.filter((x) => x !== job.module);
      if (left.length) q('UPDATE jobs SET cause = ? WHERE pr = ?', JSON.stringify(left), o.pr);
      else { q('UPDATE jobs SET block = NULL, cause = NULL WHERE pr = ?', o.pr); unblocked.push({ pr: o.pr, module: o.module }); }
    }
  }
  const closed = kind === 'drop' ? dropStep(q) : [];
  if (kind === 'tranche') {
    q('DELETE FROM merges');
    q("DELETE FROM flaws WHERE state IN ('fixed', 'aside')");
    q('DELETE FROM pr_runs');
    // the round a flaw was handed back in does not outlive its tranche: a later tranche of the same name and round number
    // holds no module by it
    q('UPDATE flaws SET handed_in = NULL');
    flawsGone(q);
  }
  return {
    recorded: commit, count, kind,
    told: jobsOn(q, [...toldMods], pr),
    requirements_changed: jobsOn(q, [...reqChanged], pr),
    unblocked,
    ...(kind === 'drop' ? { closed } : {}),
  };
}

/**
 * A drop's own step, after its merge is recorded (design "A drop"): each module a merge row of the tranche converted is
 * unconverted, each flaw the tranche fixed is open again, the tranche's jobs are closed, and its notices and merge rows go,
 * the drop's own among them, and every kept run of a pull request that is not a job's; no flaw keeps the round it was handed
 * back in. Answers the jobs it closed: [{ pr, module }].
 */
function dropStep(q) {
  q("UPDATE modules SET converted = 0 WHERE name IN (SELECT module FROM merges WHERE kind = 'conversion' AND module IS NOT NULL)");
  q("UPDATE flaws SET state = 'open', fixed_by = NULL WHERE state = 'fixed'");
  q('UPDATE flaws SET handed_in = NULL');
  const closed = q('SELECT pr, module FROM jobs ORDER BY pr');
  for (const { pr } of closed) lineGone(q, pr);
  q('DELETE FROM jobs');
  q('DELETE FROM notices');
  q('DELETE FROM merges');
  q('DELETE FROM pr_runs');
  return closed;
}
