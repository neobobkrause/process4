// What is calculated from the rows when it is needed, and stored nowhere (design section 2, "Calculated when read"): the
// current purpose and the work it allows, the frozen frontier, the slots in use, and each module's state and work. Read by
// the read routes (reads.mjs) and by the write steps that must decide from them (a check session's request, the merge's
// full round). Written against q(sql, ...params) -> rows.
import { getSetting } from './schema.mjs';

const WORK = ['conversion', 'requirement', 'flaw', 'notice'];
/** The slot number where none is set (requirement 8). */
export const SLOTS = 8;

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

/** The frozen frontier (requirement 3): the highest place in the order among the jobs merged this round, or null. */
export function frontier(q) {
  const n = roundNow(q).number;
  if (n == null) return null;
  return q('SELECT MAX(m.place) AS top FROM merges g JOIN modules m ON m.name = g.module WHERE g.round = ? AND g.pr IS NOT NULL', n)[0]?.top ?? null;
}

/** Whether an open job is blocked: on a provider (its block), or by its module's third failed run (its question). */
export const isBlocked = (j) => j.block != null || !!j.question;

/** A record's content: the tool writes { data, words }; the content is .data (a bare value is taken as is). */
export const recordData = (q, key) => { const r = q('SELECT data FROM records WHERE key = ?', key)[0]; if (!r) return null; const v = JSON.parse(r.data); return v && typeof v === 'object' && 'data' in v ? v.data : v; };

/**
 * The modules the owner's word puts first (requirement 9, "only your word puts one ahead"; build text 5, sections 2 and 3):
 * each `module-first` standing note of the coordinator's record that is in force, in the note's order. A note is in force
 * while the record holds it: the merge of that module's job ends it, by the `merge` command taking it out of the record in
 * the same command (tool/lib/build/records.mjs endModuleFirst).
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
  const jobs = q('SELECT ready, block, question FROM jobs');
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
 * words, handed }] (open), notices: [row], job: row | null, held: session | null, frozen, question, work, for }]. `work` is
 * the work the current purpose allows ({ conversion, requirements, flaws, notices }), `for` 'job' (other work, or a notice
 * whose check failed), 'check' (notices its only work) or null (nothing to do now); by place.
 */
export function modulesNow(q) {
  const p = purposeNow(q);
  const may = allowed(p);
  const top = frontier(q);
  const mods = q('SELECT name, place, converted, fails FROM modules ORDER BY place, name');
  const group = (rows, key = 'module') => { const m = new Map(); for (const r of rows) { if (!m.has(r[key])) m.set(r[key], []); m.get(r[key]).push(r); } return m; };
  const reqs = group(q('SELECT module, number FROM requirements ORDER BY module, number'));
  const flaws = group(q("SELECT id, module, words, handed FROM flaws WHERE state = 'open' ORDER BY id"));
  const notices = group(q('SELECT module, provider, item, part, count, what, holder, failed FROM notices ORDER BY module, provider, item, part'));
  const jobs = new Map(q('SELECT * FROM jobs').map((j) => [j.module, j]));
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
    const fs = (flaws.get(m.name) || []).map(({ id, words, handed }) => ({ id, words, handed }));
    const ns = (notices.get(m.name) || []).map(({ module, ...r }) => ({ ...r, failed: !!r.failed }));
    const work = {
      conversion: !m.converted && scoped(m.name) && ok('conversion'),
      requirements: ok('requirement') ? rs : [],
      flaws: ok('flaw') ? fs : [],
      notices: ok('notice') ? ns : [],
    };
    const other = work.conversion || work.requirements.length > 0 || work.flaws.length > 0 || work.notices.some((x) => x.failed);
    const job = jobs.get(m.name) || null;
    return {
      name: m.name, place: m.place, converted: !!m.converted, fails: m.fails,
      requirements: rs, flaws: fs, notices: ns, job,
      held: ns.find((x) => x.holder)?.holder ?? null,
      frozen: top != null && m.place <= top,
      question: m.fails >= 3 || fs.some((f) => f.handed >= 2),
      work,
      for: other ? 'job' : work.notices.length ? 'check' : null,
    };
  });
}

/** A module's state (requirement 2): settled, or what keeps it from being so. */
export function stateOf(m) {
  if (m.job) return isBlocked(m.job) ? 'blocked' : m.job.ready ? 'ready' : 'working';
  if (m.held) return 'checking';
  const settled = m.converted && !m.requirements.length && !m.notices.length && !m.flaws.length;
  if (settled) return 'settled';
  if (m.frozen && m.for === 'job') return 'frozen';
  return m.for ? 'waiting' : 'outside the purpose';
}
