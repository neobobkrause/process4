// What is calculated from the rows when it is needed, and stored nowhere (design section 2, "Calculated when read"): the
// current purpose and the work it allows, the frozen frontier, the slots in use, and each module's state and work. Read by
// the read routes (reads.mjs) and by the write steps that must decide from them (a check session's request, the merge's
// full round). Written against q(sql, ...params) -> rows.
import { getSetting } from './schema.mjs';

const WORK = ['conversion', 'requirement', 'flaw', 'notice'];
/** The slot number where none is set (requirement 8). */
const SLOTS = 8;

/**
 * The current purpose: { place, name, kind, focus, condition, notices } of the row marked current; where none is marked (no list, or the list
 * is done) the default purpose (requirement 4), which allows all work and sends notices.
 */
/** A purposes row as read: { place, name, kind, focus, condition, notices }. */
export const purposeOut = (r) => ({ place: r.place, name: r.name, kind: r.kind, focus: r.focus == null ? null : JSON.parse(r.focus), condition: r.condition ?? null, notices: !!r.notices });

export function purposeNow(q) {
  const r = q('SELECT place, name, kind, focus, condition, notices FROM purposes WHERE current = 1')[0];
  if (!r) return { place: null, name: null, kind: 'default', focus: null, condition: null, notices: true };
  return purposeOut(r);
}

/**
 * The work a purpose allows (requirement 2: "which kinds of work the purpose allows"): its focus's `work` where it names
 * one; else a conversion purpose ('conversions-only', 'first-n') allows conversion only, and any other kind all four.
 */
export function allowed(p) {
  if (Array.isArray(p.focus?.work)) return new Set(p.focus.work.filter((w) => WORK.includes(w)));
  return new Set(p.kind === 'conversions-only' || p.kind === 'first-n' ? ['conversion'] : WORK);
}

/** The round row: { tranche, number, scope, walks } (nulls where none is set). */
export function roundNow(q) {
  const r = q('SELECT tranche, number, scope, walks FROM round WHERE id = 1')[0];
  return { tranche: r?.tranche ?? null, number: r?.number ?? null, scope: r?.scope == null ? null : JSON.parse(r.scope), walks: r?.walks == null ? [] : JSON.parse(r.walks) };
}

/**
 * The round a flaw was handed back in, as its row keeps it (schema.mjs flaws.handed_in): the round row's tranche and number,
 * as a JSON pair, since a round's number starts again at 1 in each tranche (controls.mjs round open, tranche.mjs).
 */
export const roundKey = (q) => { const r = roundNow(q); return JSON.stringify([r.tranche, r.number]); };
const roundOf = (key) => { if (key == null) return null; const [tranche, number] = JSON.parse(key); return { tranche, number }; };

/** The frozen frontier (requirement 3): the highest place in the order among the jobs merged this round, or null. */
export function frontier(q) {
  const n = roundNow(q).number;
  if (n == null) return null;
  return q('SELECT MAX(m.place) AS top FROM merges g JOIN modules m ON m.name = g.module WHERE g.round = ? AND g.pr IS NOT NULL', n)[0]?.top ?? null;
}

/**
 * The design question of a module's failed runs (requirement 7: "A module's third failed run ... becomes a design question
 * for ARCH"; design section 2: the modules row's count, read for "the design question (7)"): three or more counted. It lives
 * with the module, not its job: design/04 l.41, "At the module's third failed run the module is recorded as blocked ..., its
 * slot is freed". `question settle`, or a run taken off as a provider's that brings the count under three, ends it.
 */
export const thirdFail = (fails) => (fails ?? 0) >= 3;
/** The open jobs, each with its module's count of failed runs (`fails`), read for whether it is blocked. */
export const JOBS = 'SELECT j.*, m.fails AS fails FROM jobs j LEFT JOIN modules m ON m.name = j.module';
/** Whether an open job (a row of JOBS) is blocked: on a provider (its block), or by its module's third failed run. */
export const isBlocked = (j) => j.block != null || thirdFail(j.fails);

/** A record's content: the tool writes { data, words }; the content is .data (a bare value is taken as is). */
export const recordData = (q, key) => { const r = q('SELECT data FROM records WHERE key = ?', key)[0]; if (!r) return null; const v = JSON.parse(r.data); return v && typeof v === 'object' && 'data' in v ? v.data : v; };

/**
 * The modules the owner's word puts first (requirement 9, "only your word puts one ahead"; build text 5, sections 2 and 3):
 * each `module-first` standing note of the coordinator's record that is in force, in the note's order. A note is in force
 * while the record holds it: the merge of that module's job ends it, taken out of the record in the store's merge step
 * (merge.mjs endModuleFirst).
 */
export function firstModules(q) {
  const rec = recordData(q, 'standing-notes');
  const notes = Array.isArray(rec?.notes) ? rec.notes : [];
  return [...new Set(notes.filter((n) => n?.kind === 'module-first' && typeof n.module === 'string').map((n) => n.module))];
}

export const stopNow = (q) => getSetting(q, 'stop', null);
export const stopStands = (q) => !!stopNow(q)?.stopped;

/**
 * The slots (requirement 8): the number; running (open jobs neither blocked nor ready, and live walk and check sessions);
 * finished and waiting (ready jobs not blocked); `cap`, the combined cap ⌈1.5 × the number⌉ (process/decisions/round.md
 * point 1); free (within the number, and running plus waiting within the cap).
 */
export function slots(q) {
  const number = getSetting(q, 'slots', SLOTS);
  const jobs = q(JOBS);
  const sessions = q("SELECT role, COUNT(*) AS n FROM sessions WHERE role IN ('walk', 'check') GROUP BY role");
  const by = Object.fromEntries(sessions.map((r) => [r.role, r.n]));
  const working = jobs.filter((j) => !isBlocked(j) && !j.ready).length;
  const waiting = jobs.filter((j) => !isBlocked(j) && j.ready).length;
  const blocked = jobs.filter(isBlocked).length;
  const running = working + (by.walk || 0) + (by.check || 0);
  const cap = Math.ceil(number * 1.5);
  const free = Math.max(0, Math.min(number - running, cap - running - waiting));
  return { number, running, jobs_working: working, jobs_ready: waiting, jobs_blocked: blocked, walks: by.walk || 0, checks: by.check || 0, in_use: running, cap, free };
}

/**
 * Every module with what it has (each read once): [{ name, place, converted, fails, requirements: [number], flaws: [{ id,
 * words, handed, handed_in }] (open), notices: [row], job: row | null, held: session | null, frozen, third (its third failed
 * run's design question: no job of it uses a slot, the plan hands it out to none), question (that, or a flaw handed back
 * twice), finished, work, for }]. `work` is the work the current purpose allows ({ conversion, requirements, flaws (none
 * handed back twice), notices }), `for` 'job' (other work, or a notice whose check failed), 'check' (notices its only work) or
 * null (nothing to do now); by place. `finished`: a flaw row of it, open, fixed or set aside, was handed back in the current
 * round, so it is finished for the round (process/decisions/round.md point 4; his "1. as recommended" of 15 December 2026): it is given no work, its
 * other work too, until the next round opens.
 */
export function modulesNow(q) {
  const p = purposeNow(q);
  const may = allowed(p);
  const top = frontier(q);
  const mods = q('SELECT name, place, converted, fails FROM modules ORDER BY place, name');
  const group = (rows, key = 'module') => { const m = new Map(); for (const r of rows) { if (!m.has(r[key])) m.set(r[key], []); m.get(r[key]).push(r); } return m; };
  const reqs = group(q('SELECT module, number FROM requirements ORDER BY module, number'));
  const flaws = group(q("SELECT id, module, words, handed, handed_in FROM flaws WHERE state = 'open' ORDER BY id"));
  // finished for the round: a flaw row of the module, whatever its state now (set aside, or placed again on another module),
  // handed back in the current round (his "the module gets no work until the next round")
  const finishedIn = new Set(q('SELECT DISTINCT module FROM flaws WHERE handed_in = ?', roundKey(q)).map((f) => f.module));
  const notices = group(q('SELECT module, provider, item, part, count, what, holder, failed FROM notices ORDER BY module, provider, item, part'));
  const jobs = new Map(q(JOBS).map((j) => [j.module, j]));
  // requirement 5: a conversion purpose still hands out a provider's fix a blocked conversion waits on
  const waitedOn = new Set([...jobs.values()].filter((j) => j.kind === 'conversion' && j.block != null && j.cause).flatMap((j) => JSON.parse(j.cause)));
  const n = Number.isInteger(p.focus?.n) ? p.focus.n : null;
  const named = Array.isArray(p.focus?.modules) ? new Set(p.focus.modules) : null;
  // the round's scope, where it names this round's tranche (build text 5, section 2): a conversion is work only where `holds`
  // names the module or one of its requirements (its requirement rows are those the scope takes in)
  const r = roundNow(q);
  const holds = r.scope && Array.isArray(r.scope.holds) && r.scope.tranche === r.tranche
    ? r.scope.holds.map((x) => String(x).trim().replace(/\s+/g, ' ')) : null;
  const scoped = (name) => !holds || holds.some((x) => x === name || x.startsWith(`${name} `));
  return mods.map((m, i) => {
    const inFocus = (n == null || i < n) && (!named || named.has(m.name));
    const ok = (w) => (inFocus && may.has(w)) || waitedOn.has(m.name);
    const rs = (reqs.get(m.name) || []).map((r) => r.number);
    const fs = (flaws.get(m.name) || []).map(({ id, words, handed, handed_in }) => ({ id, words, handed, handed_in: roundOf(handed_in) }));
    const finished = finishedIn.has(m.name);
    const ns = (notices.get(m.name) || []).map(({ module, ...r }) => ({ ...r, failed: !!r.failed }));
    const work = {
      conversion: !m.converted && scoped(m.name) && ok('conversion'),
      requirements: ok('requirement') ? rs : [],
      // design/02 section 4: "A flaw handed back twice is not placed again; ARCH decides it as a design question"
      flaws: ok('flaw') ? fs.filter((f) => f.handed < 2) : [],
      // design "Told": "Its notice rows put it in the plan at its place in the order": under a purpose that sends notices the
      // focus does not hide them (only the other work is "that the current purpose allows")
      notices: p.notices || ok('notice') ? ns : [],
    };
    const other = work.conversion || work.requirements.length > 0 || work.flaws.length > 0 || work.notices.some((x) => x.failed);
    const now = finished ? null : other ? 'job' : work.notices.length ? 'check' : null;
    const job = jobs.get(m.name) || null;
    return {
      name: m.name, place: m.place, converted: !!m.converted, fails: m.fails,
      requirements: rs, flaws: fs, notices: ns, job,
      held: ns.find((x) => x.holder)?.holder ?? null,
      frozen: top != null && m.place <= top,
      third: thirdFail(m.fails),
      question: thirdFail(m.fails) || fs.some((f) => f.handed >= 2),
      finished,
      work,
      for: now,
    };
  });
}

/** A module's state (requirement 2): settled, or what keeps it from being so. */
export function stateOf(m) {
  if (m.job) return isBlocked(m.job) ? 'blocked' : m.job.ready ? 'ready' : 'working';
  if (m.held) return 'checking';
  const settled = m.converted && !m.requirements.length && !m.notices.length && !m.flaws.length;
  if (settled) return 'settled';
  // a design question for ARCH (requirement 7): its third failed run, with work for a job; or a flaw handed back twice, which
  // is not placed again, as all the work it has
  // a flaw handed back in this round: the module is finished for the round, whatever else it has (round.md point 4)
  if (m.finished) return 'finished for the round';
  if ((m.third && m.for === 'job') || (!m.for && m.flaws.some((f) => f.handed >= 2))) return 'blocked';
  if (m.frozen && m.for === 'job') return 'frozen';
  return m.for ? 'waiting' : 'outside the purpose';
}
