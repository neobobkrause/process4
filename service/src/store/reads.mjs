// The read routes: each calculated from the rows when asked, storing nothing (design section 2, "Calculated when read").
// Each a function (q, query) -> answer. Written against q(sql, ...params) -> rows.
import { getSetting, refuse } from './schema.mjs';
import { asksLessOf, checkModule, directProviders, ifaceDiff, lookup, pushed, rowsOf } from './uses.mjs';
import { JOBS, firstModules, frontier, isBlocked, modulesNow, purposeNow, purposeOut, recordData, roundNow, slots, stateOf, stopNow, stopStands, thirdFail } from './state.mjs';
import { told } from './told.mjs';

// `question`: the job is blocked by its module's third failed run (the module's count, read through JOBS: state.mjs thirdFail)
const jobOut = (j) => j && ({
  pr: j.pr, module: j.module, session: j.session, kind: j.kind, work: JSON.parse(j.work), ready: !!j.ready,
  block: j.block == null ? null : { words: j.block, cause: j.cause == null ? [] : JSON.parse(j.cause) }, question: thirdFail(j.fails), declared: JSON.parse(j.declared),
  run: j.run_commit == null ? null : { commit: j.run_commit, result: j.run_result, rows: JSON.parse(j.run_rows || '[]') },
});
const moduleOut = (m) => ({
  name: m.name, place: m.place, state: stateOf(m), converted: m.converted, fails: m.fails, question: m.question, frozen: m.frozen, finished: m.finished,
  requirements: m.requirements, flaws: m.flaws, notices: m.notices, held: m.held, job: m.job ? m.job.pr : null, work_for: m.for,
});

/** A module's state and everything it has (requirement 2; design "Told"): GET /module?name=. */
export function module(q, { name }) {
  checkModule(name);
  const m = modulesNow(q).find((x) => x.name === name);
  if (!m) refuse(`${name} is not in the module list`, 404);
  return moduleOut(m);
}

/** Every module's state, in order: GET /modules. */
export const modules = (q) => ({ modules: modulesNow(q).map(moduleOut) });

/**
 * The plan (requirements 2, 3, 5, 8, 9, 26; design "Hand-out", "Told"): GET /plan. The modules with work the current purpose
 * allows and no open job, in order; `hand_out`: the earliest of them a job can be given now (not frozen, not held by a check
 * session), a module the owner's word puts first ahead of the rest, within the free slots, none while the stop stands;
 * `check`: the modules whose only work is notices, waiting for a check session (frozen ones too); `finished`: the modules
 * that handed a flaw back in this round, given no work until the next round opens (process/decisions/round.md point 4).
 */
export function plan(q) {
  const mods = modulesNow(q);
  const s = slots(q);
  const stopped = stopStands(q);
  const waiting = mods.filter((m) => m.for && !m.job).map((m) => ({ module: m.name, place: m.place, for: m.for, frozen: m.frozen, held: m.held, question: m.question, work: { conversion: m.work.conversion, requirements: m.work.requirements, flaws: m.work.flaws.map((f) => f.id), notices: m.work.notices.length } }));
  const first = firstModules(q);
  const rank = (w) => { const i = first.indexOf(w.module); return i < 0 ? first.length : i; };
  // a module at its third failed run is a design question for ARCH: handed out to no job (requirement 7; design/04 l.41)
  const third = new Set(mods.filter((m) => m.third).map((m) => m.name));
  const can = waiting.filter((w) => w.for === 'job' && !w.frozen && !w.held && !third.has(w.module)).sort((a, b) => rank(a) - rank(b));
  const handOut = stopped ? [] : can.slice(0, s.free).map((w) => w.module);
  // requirement 9: a told module earlier than the latest running job starts at once, unless frozen, above the slot number and
  // the 1.5 cap: a module with a notice waiting, no open job, earlier in the order than the latest running (open, not blocked)
  // job's module. Here, one whose work is a job's (one whose only work is notices is a check session's, which starts in a
  // free slot).
  const latest = Math.max(-Infinity, ...mods.filter((m) => m.job && !isBlocked(m.job)).map((m) => m.place));
  const atOnce = stopped ? [] : can.filter((w) => w.work.notices > 0 && w.place < latest && !handOut.includes(w.module)).map((w) => w.module);
  return {
    stopped, purpose: purposeNow(q), round: roundNow(q).number, frontier: frontier(q), slots: s,
    hand_out: handOut, at_once: atOnce,
    check: stopped ? [] : waiting.filter((w) => w.for === 'check' && !w.held).map((w) => w.module),
    waiting,
    finished: mods.filter((m) => m.finished && !m.job).map((m) => m.name),
  };
}

/**
 * The last run of a pull request that is not a job's: GET /pr-run?pr=: { pr, run: { commit, result } | null }. Read by `test`
 * (a run at the same commit is a repeat) and `ready`.
 */
export function prRun(q, { pr }) {
  const r = q('SELECT commit_id, result FROM pr_runs WHERE pr = ?', String(pr ?? ''))[0];
  return { pr: String(pr ?? ''), run: r ? { commit: r.commit_id, result: r.result } : null };
}

/** The slots in use (requirement 8): GET /slots. */
export const slotsRead = (q) => slots(q);

// The open jobs on the modules a job's module directly uses, by its branch uses rows (requirement 18); a blocked job holds no
// one (process/decisions/round.md point 2; design/02 l.116).
function providerJobs(q, j) {
  const ps = new Set(directProviders(q, j.module, j.pr));
  return q(`${JOBS} ORDER BY j.pr`).filter((o) => o.pr !== j.pr && ps.has(o.module) && !isBlocked(o)).map(({ pr, module }) => ({ pr, module }));
}

const HELD = new Set(['tranche', 'drop', 'opening', 'code']);

/**
 * What a merge is refused by, from the store (requirements 26, 19, 18): GET /merge-check?pr=[&kind=]. The stop holds
 * everything of the build: a job's merge, the tranche's own pull request into main (`kind=tranche`, its end), a drop's
 * (`kind=drop`) and a tranche's opening (`kind=opening`), the kinds the merge step records them by; and any other pull
 * request whose changes touch a module's files (`kind=code`, as the tool reads them; nothing of it is stored). A pull
 * request that is none of these (a version move, a record of the owner's words) still lands (his answer to point 7 of 15
 * December 2026, "7. as recommended", and to its follow-up, "22. as recommended": PROCESS's recommendations, that the stop
 * holds everything of the build and any pull request that changes a module's files, and a pull request that is not part of
 * the build and changes no module's files still lands). `stop`: whether the stop holds this merge.
 */
export function mergeCheck(q, { pr, kind }) {
  const j = q(`${JOBS} WHERE j.pr = ?`, String(pr ?? ''))[0];
  const stop = stopStands(q) && (!!j || HELD.has(kind));
  if (!j) return { pr, job: false, stop, may: !stop };
  const notices = q('SELECT provider, item, part, count, what, failed FROM notices WHERE module = ? ORDER BY provider, item, part', j.module).map((r) => ({ ...r, failed: !!r.failed }));
  const providers = providerJobs(q, j);
  return { pr: j.pr, module: j.module, job: true, stop, notices, providers, may: !stop && !notices.length && !providers.length };
}

/**
 * The order ready jobs merge in (requirements 18, 20): GET /merge-order. Ready jobs not blocked, earliest in the order first;
 * each with what holds it (the stop, its notice rows, open jobs on modules it directly uses).
 */
export function mergeOrder(q) {
  const place = new Map(q('SELECT name, place FROM modules').map((m) => [m.name, m.place]));
  const ready = q(`${JOBS} WHERE j.ready = 1`).filter((j) => !isBlocked(j)).sort((a, b) => (place.get(a.module) ?? Infinity) - (place.get(b.module) ?? Infinity) || (a.pr < b.pr ? -1 : 1));
  return { ready: ready.map((j) => { const c = mergeCheck(q, { pr: j.pr }); return { pr: j.pr, module: j.module, place: place.get(j.module) ?? null, notices: c.notices.length, waits: c.providers, stop: c.stop, may: c.may }; }) };
}

/** A job's row and its module's notice rows: GET /job?pr=. */
export function job(q, { pr }) {
  const j = q(`${JOBS} WHERE j.pr = ?`, String(pr ?? ''))[0];
  if (!j) refuse(`the job of pull request ${pr} has ended`, 404, { ended: true });
  const notices = q('SELECT provider, item, part, count, what, holder, failed FROM notices WHERE module = ? ORDER BY provider, item, part', j.module).map((r) => ({ ...r, failed: !!r.failed }));
  return { ...jobOut(j), notices };
}

/**
 * Preflight (design "Push"): GET /preflight?pr=. What a merge of the job's branch would change (its branch interface rows
 * against the current ones; a new item is an addition and is left out) and whom it would tell, by the same matching as the
 * merge, with the merge's "asks less" mark where the rows show it (uses.mjs asksLessOf). A warning: a part written
 * differently shows as a change here. The module's files are sent as changed once the job has pushed: rows cannot show
 * whether a file differs, only that the branch has rows of its own; before its first push nothing is told of its files.
 */
export function preflight(q, { pr }) {
  const j = q('SELECT * FROM jobs WHERE pr = ?', String(pr ?? ''))[0];
  if (!j) refuse(`the job of pull request ${pr} has ended`, 404, { ended: true });
  const all = ifaceDiff(q, j.module, j.pr);
  const offered = new Set(q("SELECT DISTINCT item FROM interface WHERE module = ? AND line = ''", j.module).map((r) => r.item));
  const diff = all.filter((d) => offered.has(d.item));
  const items = new Map();
  for (const d of diff) { if (!items.has(d.item)) items.set(d.item, []); items.get(d.item).push(d); }
  const changed = [{
    module: j.module,
    files: pushed(q, j.module, j.pr),
    items: [...items].map(([item, ds]) => ({
      item,
      parts: ds.map((d) => ({ part: d.part, text: !d.in_now ? 'removed' : !d.in_was ? 'added' : 'changed' })),
      ...(ds.length === 1 && ds[0].part === '' && ds[0].in_was && ds[0].in_now && asksLessOf(ds[0].was, ds[0].now) ? { asksLess: true } : {}),
    })),
  }];
  // as the merge: a module not yet converted is told of nothing (decision A of 27 November 2026)
  const converted = new Set(q('SELECT name FROM modules WHERE converted = 1').map((r) => r.name));
  const t = told(changed, lookup(q)).filter((x) => x.module !== j.module && converted.has(x.module));
  const open = new Map(q('SELECT pr, module FROM jobs').map((o) => [o.module, o.pr]));
  return { pr: j.pr, module: j.module, changes: diff, told: t, told_jobs: [...new Set(t.map((x) => x.module))].filter((m) => open.has(m)).map((m) => ({ module: m, pr: open.get(m) })) };
}

/**
 * What is owed, for ARCH: GET /owed. The open jobs whose module has notice rows (to message), the ready jobs that may merge,
 * the modules that are a design question (requirement 7), the conversion reports not yet taken.
 */
export function owed(q) {
  const mods = modulesNow(q);
  return {
    message: mods.filter((m) => m.job && m.notices.length).map((m) => ({ pr: m.job.pr, module: m.name, notices: m.notices.length })),
    merge: mergeOrder(q).ready.filter((r) => r.may).map((r) => ({ pr: r.pr, module: r.module })),
    questions: mods.filter((m) => m.question).map((m) => ({ module: m.name, fails: m.fails, flaws: m.flaws.filter((f) => f.handed >= 2).map((f) => f.id) })),
    reports: q('SELECT module FROM reports ORDER BY module').map((r) => r.module),
  };
}

/**
 * What happened, and why a module came back (requirement 45), from the rows while they exist: GET /happened?module=. The
 * tranche's merges and its flaws, each with its state and fixing merge (the round's account and the tranche's report, 22 and
 * 46); for a module, the merges of its jobs, its notice rows each with the merge
 * that wrote it, its requirement rows, its open flaws and whether it is converted.
 */
export function happened(q, { module: name } = {}) {
  const merges = q('SELECT commit_id AS "commit", pr, module, kind, count, round FROM merges ORDER BY count');
  // the tranche's flaws as its report names them (requirement 22): each with its state and the merge that fixed it
  if (!name) return { merges, flaws: q('SELECT id, module, words, handed, state, fixed_by FROM flaws ORDER BY id') };
  checkModule(name);
  const m = modulesNow(q).find((x) => x.name === name);
  if (!m) refuse(`${name} is not in the module list`, 404);
  const byCount = new Map(merges.map((g) => [g.count, g]));
  return {
    module: name, state: stateOf(m),
    merges: merges.filter((g) => g.module === name),
    why: {
      converted: m.converted, requirements: m.requirements, flaws: m.flaws,
      notices: m.notices.map((n) => ({ ...n, merge: byCount.get(n.count) ?? null })),
    },
  };
}

// The ordered purposes, each with its name, kind, focus, ending condition, whether it sends notices and whether it is current.
const purposesList = (q) => q('SELECT * FROM purposes ORDER BY place').map((p) => ({ ...purposeOut(p), current: !!p.current }));

/** The settings, the round and the purposes: GET /settings. */
export function settings(q) {
  return {
    stop: stopNow(q), scheduled: scheduledNow(q), slots: slots(q).number, reserve: getSetting(q, 'reserve', 0),
    merges: getSetting(q, 'merges', 0), commit: getSetting(q, 'commit', null), round: roundNow(q),
    purposes: purposesList(q),
    current: purposeNow(q),
  };
}

const ROLES = ['root', 'watcher', 'arch', 'coordinator', 'process'];
function rolesOf(q) {
  const rec = recordData(q, 'roles');
  const out = {};
  if (!rec || typeof rec !== 'object') return out;
  const by = new Map(q('SELECT id, role, by FROM sessions').map((s) => [s.id, s]));
  for (const r of ROLES) {
    const v = rec[r];
    const id = v && typeof v === 'object' ? (v.session ?? v.id ?? null) : v;
    if (typeof id === 'string' && id && id !== 'none') out[r] = { session: id, live: by.has(id), by: by.get(id)?.by ?? null };
  }
  return out;
}

/** The statuses the pacer reads (tool/p4.mjs liveFleet: roles, counts.open_jobs, counts.walk_sessions): GET /statuses. */
export function statuses(q) {
  const s = slots(q);
  const live = q('SELECT COUNT(*) AS n FROM sessions')[0].n;
  const open = q('SELECT COUNT(*) AS n FROM jobs')[0].n;
  return { roles: rolesOf(q), slots: s, counts: { live_sessions: live, open_jobs: open, open_jobs_not_blocked: open - s.jobs_blocked, blocked_jobs: s.jobs_blocked, walk_sessions: s.walks, check_sessions: s.checks } };
}

/**
 * The dashboard (requirements 42-44): GET /dashboard. What governs (the stop, the slots, the next modules, merges), progress
 * (modules settled, jobs open, ready, blocked, merged this round), the roles, each open job's progress.
 */
export function dashboard(q) {
  const mods = modulesNow(q);
  const s = slots(q);
  const stop = stopNow(q);
  const r = roundNow(q);
  const p = plan(q);
  const jobs = q(`${JOBS} ORDER BY j.pr`).map(jobOut);
  const mergedThisRound = r.number == null ? 0 : q('SELECT COUNT(*) AS n FROM merges WHERE round = ? AND module IS NOT NULL', r.number)[0].n;
  return {
    now: new Date().toISOString(), running: !stop?.stopped, stop: stop?.stopped ? { words: stop.words } : null,
    scheduled: scheduledNow(q), tranche: r.tranche, round: r.number, purpose: purposeNow(q), purposes: purposesList(q), frontier: p.frontier,
    slots: { number: s.number, in_use: s.in_use, free: s.free },
    jobs: { open: jobs.length, ready: s.jobs_ready, blocked: s.jobs_blocked, merged: mergedThisRound, window: 'round', list: jobs.map((j) => ({ pr: j.pr, module: j.module, kind: j.kind, ready: j.ready, block: j.block, question: j.question, run: j.run && { commit: j.run.commit, result: j.run.result } })) },
    next: [...p.at_once, ...p.hand_out], check: p.check,
    modules: { total: mods.length, settled: mods.filter((m) => stateOf(m) === 'settled').length, converted: mods.filter((m) => m.converted).length, with_notices: mods.filter((m) => m.notices.length).length },
    roles: rolesOf(q),
  };
}

/**
 * What depends on a module (requirement 45, "what depends on what"): GET /users?module=. The modules whose current rows use
 * it, each with the items they use, from the uses table's index on provider. Stores nothing.
 */
export function users(q, { module: m }) {
  checkModule(m);
  const by = new Map();
  for (const r of q("SELECT DISTINCT module, item FROM uses WHERE provider = ? AND line = '' AND module <> ? ORDER BY module, item", m, m)) {
    if (!by.has(r.module)) by.set(r.module, []);
    if (r.item) by.get(r.module).push(r.item);
  }
  return { module: m, users: [...by].map(([module, items]) => ({ module, items })) };
}

/** A module's rows on a line, as keys and digests, for the sender to compare with: GET /rows?module=&line=&after=. */
export const rows = (q, { module: m, line = '', after = '', limit }) => rowsOf(q, checkModule(m), line, { after, limit });

/**
 * A module's own uses entries on a line ('' the current ones; a job's pull request its branch's, none before its first push),
 * a page at a time by key: GET /uses?module=&line=&after=. The tool reads the job's branch uses rows to find related tests (design "Test").
 */
export function uses(q, { module: m, line = '', after = '' }) {
  checkModule(m);
  const keys = q('SELECT DISTINCT key, line FROM uses WHERE module = ? AND line = ? AND key > ? ORDER BY key LIMIT 500', m, line, after);
  const out = []; let bytes = 0;
  for (const k of keys) {
    if (out.length && bytes > 4 * 1024 * 1024) return { entries: out, next: out[out.length - 1].key };
    const rows = q('SELECT n, part, provider, item, kind, data FROM uses WHERE module = ? AND line = ? AND key = ? ORDER BY n', m, k.line, k.key);
    bytes += rows.reduce((x, r) => x + (r.data ?? '').length, 0);
    out.push({ key: k.key, rows });
  }
  return { entries: out, next: keys.length === 500 ? out[out.length - 1].key : null };
}

/** The shared-state records: GET /records (key -> data), ?key= (one, with its seq), ?versions=on (each with its seq). */
export function records(q, { key, versions }) {
  if (key) { const r = q('SELECT key, data, seq FROM records WHERE key = ?', key)[0]; if (!r) refuse(`no record ${key}`, 404); return { key: r.key, data: JSON.parse(r.data), seq: r.seq }; }
  const all = q('SELECT key, data, seq FROM records ORDER BY key');
  if (['on', '1', 'true'].includes(versions)) return { records: Object.fromEntries(all.map((r) => [r.key, { data: JSON.parse(r.data), seq: r.seq }])) };
  return Object.fromEntries(all.map((r) => [r.key, JSON.parse(r.data)]));
}

/**
 * The conversion reports not yet taken (module names): GET /reports; with `module`, that report's text, which ARCH reads
 * before it names it taken (POST /report/take): GET /reports?module=.
 */
export function reports(q, { module: name } = {}) {
  if (name == null) return { modules: q('SELECT module FROM reports ORDER BY module').map((r) => r.module) };
  checkModule(name);
  return { module: name, text: q('SELECT text FROM reports WHERE module = ?', name)[0]?.text ?? null };
}

/** The scheduled stop that stands: none where the row is the owner's cancel kept before the fill. */
function scheduledNow(q) {
  const s = getSetting(q, 'scheduled', null);
  return s?.at == null ? null : s;
}
