// The purposes and the controls of a product, on its store (the store and notice design of 14 December 2026,
// process/research/to-the-rule-14dec/design-iteration-3.md, "the design": section 2, tables `purposes`, `round`,
// `requirements`, `settings`, `sessions`, `flaws`, `conversion reports`, `write leases`; section 3, "A full round"). Each
// command reads and writes the store only; none reads a pull request. A repeat is known by the row it would change (section 4):
// the store answers `already`, and the command says so.
import { existsSync, readFileSync } from 'node:fs';
import { loadModules, needConfig, notYetMet, readAt, requirementsFile } from '../config.mjs';
import { store } from '../store.mjs';
import { fail, git } from '../util.mjs';
import { storeFor } from './records.mjs';

// Builder 2's function (tool/lib/build/merge.mjs): records, oldest first, each merge of the shared code the store has not
// recorded. Advancing the purpose or setting a new list calls it FIRST (the design, "A full round"). Imported where it exists;
// where it does not yet, a command that needs it fails saying so (a test passes its own as ctx.recordUnrecorded).
let mergeModule = null;
try { mergeModule = await import('./merge.mjs'); } catch { mergeModule = null; }
// At the time of writing merge.mjs exports `recordMerges(ctx, st, { branch })` and no `recordUnrecorded`: that is called, on
// the tranche branch, where `recordUnrecorded` is not there.
function recordUnrecorded(ctx) {
  const f = ctx.recordUnrecorded ?? mergeModule?.recordUnrecorded;
  if (typeof f === 'function') return f(ctx);
  if (typeof mergeModule?.recordMerges === 'function') return mergeModule.recordMerges(ctx, storeFor(ctx), { branch: needConfig(ctx.root).tranche_branch });
  return fail('tool/lib/build/merge.mjs exports neither recordUnrecorded nor recordMerges: the merges not yet recorded cannot be recorded first, so the purpose is not changed');
}

const printTold = (ctx, got) => {
  if (got?.full_round) ctx.log('a full round begins: every converted module is told of its whole module');
  for (const t of got?.told || []) ctx.log(`told: pull request ${t.pr} (${t.module}) — message it`);
};
const describePurpose = (p) => `${p.kind}${p.focus ? ` ${JSON.stringify(p.focus)}` : ''}${p.notices ? '' : ', sends no notices'}`;

// ---- the purposes (requirement 4; the design, section 2 `purposes`, section 3 "A full round") ----

/** plan: the ordered purposes and the current one, from GET /settings. */
export function planCmd(ctx) {
  const s = storeFor(ctx).get('/settings');
  if (!s.purposes.length) { ctx.log(`no purposes are set: the default purpose stands (${describePurpose(s.current)})`); return 0; }
  for (const p of s.purposes) ctx.log(`${p.current ? '>' : ' '} ${p.place + 1}. ${describePurpose(p)}`);
  if (s.current.place == null) ctx.log(`the list is done: the default purpose stands (${describePurpose(s.current)})`);
  return 0;
}

/**
 * A purpose of the plan file as the store holds it: { kind, focus: { work?, n?, modules? } | null, notices }. Today's file
 * names `notices: "none"` (or false) for a purpose whose merges tell no module; any other sends notices, as today.
 */
export function purposeRow(p) {
  if (!p || typeof p.kind !== 'string' || !p.kind) fail('each purpose names its kind (first-n, conversions-only, ordinary, or another)');
  const focus = {};
  const f = p.focus && typeof p.focus === 'object' && !Array.isArray(p.focus) ? p.focus : {};
  const n = p.n ?? f.n;
  if (n != null) { if (!Number.isInteger(Number(n)) || Number(n) < 1) fail('a purpose\'s n is a whole number'); focus.n = Number(n); }
  if (p.kind === 'first-n' && focus.n == null) fail('a first-n purpose needs its n');
  const modules = p.modules ?? f.modules;
  if (modules != null) focus.modules = [].concat(modules).map(String);
  const work = p.work ?? f.work;
  if (work != null) focus.work = [].concat(work).map(String);
  return { kind: p.kind, focus: Object.keys(focus).length ? focus : null, notices: !(p.notices === 'none' || p.notices === false) };
}

/**
 * plan set --from <file>: the ordered purposes (a JSON array, or { purposes: [...] }); the first becomes current. First records
 * any merge of the shared code not yet recorded (the design, "A full round"). Where the current purpose now sends notices
 * after one that sent none, the store begins the full round and names the open jobs it told, for ARCH to message.
 */
export function planSetCmd(ctx, a) {
  if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file> (a JSON array of purposes, or { "purposes": [...] })');
  let raw;
  try { raw = JSON.parse(readFileSync(a.from, 'utf8')); } catch (e) { return fail(`the plan is not valid JSON: ${e.message}`); }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.purposes) ? raw.purposes : null;
  if (!list) fail('the plan is a JSON array of purposes, or an object with a "purposes" array');
  if (raw && !Array.isArray(raw) && raw.current != null && raw.current !== 0) fail('the store makes the first purpose current; set the list from the purpose that is to be current');
  const purposes = list.map(purposeRow);
  const dropped = list.some((p) => p && (p.name != null || p.condition != null || typeof p.focus === 'string'));
  recordUnrecorded(ctx);
  const got = storeFor(ctx).post('/purposes', { purposes });
  ctx.log(got.already ? 'the store holds this list of purposes already' : `set ${purposes.length} purpose(s); current: ${describePurpose(got.current)}`);
  if (dropped) ctx.log('not kept: each purpose\'s name, condition and focus words (the store keeps its kind, focus and whether it sends notices)');
  printTold(ctx, got);
  return 0;
}

/**
 * plan advance: ARCH judges the current purpose's condition met (requirement 4). Where the owner's scheduled stop at the end of
 * the purpose stands, the tool sets his stop with its words and clears the scheduled stop, and does not advance (process/
 * decisions/round-stop.md). Otherwise it records any merge not yet recorded, then advances the store's purpose, naming the
 * purpose it leaves (a repeat finds it no longer current), and prints the open jobs a full round told.
 */
export function planAdvanceCmd(ctx, a = {}) {
  if (a.to != null) fail('the store advances one purpose at a time: say plan advance (to move further, advance again, or set a new list)');
  const st = storeFor(ctx);
  let s = st.get('/settings');
  if (s.scheduled?.at === 'purpose') {
    st.post('/stop', { stopped: true, words: s.scheduled.words || 'stop at the end of the current purpose' });
    st.post('/stop/scheduled', { at: null });
    ctx.log("the owner's scheduled stop at the end of the current purpose has come; development is stopped (lift the stop to advance)");
    return 0;
  }
  recordUnrecorded(ctx);
  s = st.get('/settings');
  if (s.current.place == null) { ctx.log(`no purpose of the list is current: the default purpose stands (${describePurpose(s.current)})`); return 0; }
  const got = st.post('/purposes/advance', { leaves: s.current.place });
  ctx.log(got.already ? `purpose ${s.current.place + 1} was already left; current: ${describePurpose(got.current)}` : `left purpose ${got.left + 1}; current: ${got.current.place == null ? 'the default purpose' : `${got.current.place + 1}. `}${describePurpose(got.current)}`);
  printTold(ctx, got);
  return 0;
}

/** charter: the current purpose, which is what the charter was (the store keeps no charter apart from it). */
export function charterCmd(ctx) {
  const s = storeFor(ctx).get('/settings');
  ctx.log(JSON.stringify(s.current, null, 2));
  return 0;
}
/** charter set: no home. The design keeps the purposes (`plan set`); no charter is stored apart from them. */
export function charterSetCmd() {
  return fail('the store keeps no charter apart from the purposes (the design of 14 December, section 2): set the purposes with plan set --from <file>; the current one is what the charter was');
}

// ---- the round and its scope (the design, section 2 `round`, `requirements`) ----

const holdsOf = (scope, tranche) => (scope && Array.isArray(scope.holds) && (!tranche || scope.tranche === tranche)
  ? new Set(scope.holds.map((x) => String(x).trim().replace(/\s+/g, ' '))) : null);
const inScope = (holds, module, r) => !holds || holds.has(module) || holds.has(`${module} ${r}`);

/**
 * The unmet in-scope requirement rows, read from the requirements files in the tool's own checkout at the shared tip (the
 * tranche branch, fetched): [{ module, number }]. A requirement is in scope where the scope names it or its whole module, or
 * where no scope names this tranche (build text 5, section 2).
 */
export function scopeRequirements(ctx, scope, tranche) {
  const cfg = needConfig(ctx.root);
  git(['fetch', '-q', 'origin', `refs/heads/${cfg.tranche_branch}`], { cwd: ctx.root });
  const holds = holdsOf(scope, tranche);
  const out = [];
  for (const m of loadModules(ctx.root, cfg, 'FETCH_HEAD')) {
    for (const number of notYetMet(readAt(ctx.root, requirementsFile(cfg, m.name), 'FETCH_HEAD'))) {
      if (inScope(holds, m.name, number)) out.push({ module: m.name, number });
    }
  }
  return out;
}

/**
 * scope widen --modules <m>[,<m> R<n>]...: the tranche's scope takes in the modules (or requirements) named; every requirement
 * row is replaced by the unmet in-scope requirements read from the shared tip (POST /scope). Where no scope is recorded for
 * this tranche, every requirement is in it already.
 */
export function scopeWidenCmd(ctx, a) {
  const named = [].concat(a.modules ?? []).filter((x) => typeof x === 'string').flatMap((x) => x.split(',')).map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (!named.length) fail('say --modules <module>[,<module> R<n>]: what the scope now takes in');
  const st = storeFor(ctx);
  const s = st.get('/settings');
  const holds = holdsOf(s.round.scope, s.round.tranche);
  if (!holds) { ctx.log('no scope is recorded for this tranche: every requirement is in it already'); return 0; }
  const scope = { tranche: s.round.tranche, holds: [...new Set([...holds, ...named])] };
  const requirements = scopeRequirements(ctx, scope, s.round.tranche);
  const got = st.post('/scope', { scope, requirements });
  ctx.log(got.already ? 'the scope holds these already' : `the scope now holds ${scope.holds.length} entr(ies): ${got.requirements} unmet requirement(s) in it`);
  if (a.what != null || a.words != null) ctx.log('not kept: --what and --words (the store keeps the scope itself)');
  return 0;
}

/**
 * round open [--tranche <name>]: ARCH opens the next round (or a new tranche's first). Where the owner's scheduled stop at the
 * end of the round stands, the tool sets his stop with its words and clears the scheduled stop instead (process/decisions/
 * round-stop.md); a new tranche is a fresh act and does not fire it. Writes the round row (POST /round).
 */
export function roundOpenCmd(ctx, a = {}) {
  const st = storeFor(ctx);
  const s = st.get('/settings');
  const fresh = typeof a.tranche === 'string' && a.tranche ? a.tranche : null;
  const tranche = fresh || s.round.tranche;
  if (!tranche) fail('no tranche: name it with --tranche <name> to open the first round');
  if (!fresh && s.scheduled?.at === 'round') {
    st.post('/stop', { stopped: true, words: s.scheduled.words || `stop at the end of round ${s.round.number}` });
    st.post('/stop/scheduled', { at: null });
    ctx.log(`the owner's scheduled stop at the end of round ${s.round.number} has come; development is stopped (lift the stop to open the next round)`);
    return 0;
  }
  const number = fresh ? 1 : (Number.isInteger(s.round.number) ? s.round.number + 1 : 1);
  st.post('/round', { tranche, number, walks: fresh ? [] : s.round.walks });
  ctx.log(`opened ${tranche} round ${number}`);
  return 0;
}

// ---- walks: the round's walks in the store (the design, sections 2 and 5) ----

/** The round's walks, from the store: [{ name, clean }]. */
export const roundWalks = (ctx) => storeFor(ctx).get('/settings').round.walks;

/** A walk recorded in the round (POST /round): `name` its kind or name, `clean` whether it is without flaws. */
export function setWalk(ctx, name, clean) {
  const st = storeFor(ctx);
  const r = st.get('/settings').round;
  const walks = [...r.walks.filter((w) => w.name !== name), { name, clean: !!clean }];
  return st.post('/round', { tranche: r.tranche, number: r.number, walks });
}

// ---- flaws, the design question, conversion reports (the design, section 2; requirement 7) ----

/** flaw --module <m> --words "<words>": a flaw a walk found or a job reported, placed by ARCH against a module (POST /flaw). */
export function flawCmd(ctx, a) {
  if (typeof a.module !== 'string' || !a.module) fail('say --module <module>');
  if (typeof a.words !== 'string' || !a.words.trim()) fail('say --words "<the flaw, in words>"');
  const got = storeFor(ctx).post('/flaw', { module: a.module, words: a.words.trim() });
  ctx.log(got.already ? `the store holds that flaw already: ${got.id}` : `recorded flaw ${got.id} of ${a.module}`);
  return 0;
}

/** flaw aside <id>: ARCH sets a flaw aside as not fixable in this tranche; it stops being work (requirement 7). */
export function flawAsideCmd(ctx, id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) fail('say flaw aside <id>');
  const got = storeFor(ctx).post('/flaw/aside', { id: n });
  ctx.log(got.already ? `flaw ${n} was set aside already` : `set flaw ${n} aside`);
  return 0;
}

/** question settle <module>: ARCH settles the module's design question; its count of failed runs is none (requirement 7). */
export function questionSettleCmd(ctx, module) {
  if (typeof module !== 'string' || !module) fail('say question settle <module>');
  const got = storeFor(ctx).post('/question/settle', { module });
  ctx.log(got.already ? `${module} has no failed runs counted` : `${module}'s design question is settled: its failed runs count none`);
  return 0;
}

/** report take <module>: ARCH reads a conversion's report; the store answers it and deletes it. With no module, lists them. */
export function reportTakeCmd(ctx, module) {
  const st = storeFor(ctx);
  if (!module) { const r = st.get('/reports'); ctx.log(r.modules.length ? `conversion reports not yet taken: ${r.modules.join(', ')}` : 'no conversion report waits'); return 0; }
  const got = st.post('/report/take', { module });
  ctx.log(got.text == null ? `no conversion report of ${module} waits (taken already, or none written)` : got.text);
  return 0;
}

/** words: no home. The store keeps no list of the owner's words; they are in the decision record (the design, section 6). */
export function wordsCmd() {
  return fail("the store keeps no list of the owner's words (the design of 14 December, section 6: those are in the decision record); record his words there");
}

// ---- sessions (the design, section 2 `sessions`; requirements 8, 41, 43) ----

// A job session's standard name is `<product> <module> #<n>` (design part 4, section 11).
const TITLE_JOB = / ([a-z0-9-]+) #(\d+)$/;
function sessionFacts(e) {
  const id = e.session || e.id || e.session_id || e?.ccr?.id;
  if (typeof id !== 'string' || !id) return null;
  const status = String(e.status || e.session_status || e.status_bucket || e?.ccr?.session_status || '');
  return {
    id, role: e.role || null, title: e.title || e?.ccr?.title || '',
    by: e.by || e.started_by || e.parent_session_id || e.parent || null,
    gone: !!(e.archived || e.archived_at) || /archiv/i.test(status) || e.live === false || !!(e.ended || e.ended_at) || /\bended\b/i.test(status),
  };
}

/**
 * sessions --from <file> | --archive <id>: the sessions a role passes in from its listing. An archived or ended one is archived
 * in the store (POST /session/archive): a check session's notice rows wait again (requirement 41). A live one with a role is
 * recorded (POST /session); a live job session, named `<product> <module> #<n>`, is written on its module's open job (POST
 * /job/session: a dead job replaced from its branch). Without either flag, prints the live sessions the store counts.
 */
export function sessionsCmd(ctx, a = {}) {
  const st = storeFor(ctx);
  if (typeof a.archive === 'string' && a.archive) {
    const got = st.post('/session/archive', { id: a.archive });
    ctx.log(got.already ? `session ${a.archive} is not in the store` : `archived session ${a.archive}${got.freed ? `; ${got.freed} notice row(s) it held wait again` : ''}`);
    return 0;
  }
  if (typeof a.from !== 'string') { ctx.log(JSON.stringify(st.get('/statuses'), null, 2)); return 0; }
  if (!existsSync(a.from)) fail('say --from <file> (a JSON session listing: an array, or { "sessions": [...] })');
  let raw;
  try { raw = JSON.parse(readFileSync(a.from, 'utf8')); } catch (e) { return fail(`the listing is not valid JSON: ${e.message}`); }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.sessions) ? raw.sessions : null;
  if (!list) fail('the listing is a JSON array of sessions, or an object with a "sessions" array');
  const jobs = new Map((st.get('/dashboard').jobs.list || []).map((j) => [j.module, j.pr]));
  const tally = { recorded: 0, archived: 0, linked: 0, skipped: 0 };
  for (const e of list) {
    const f = e && typeof e === 'object' ? sessionFacts(e) : null;
    if (!f) { tally.skipped++; continue; }
    if (f.gone) { const g = st.post('/session/archive', { id: f.id }); if (!g.already) tally.archived++; continue; }
    const tm = f.title.match(TITLE_JOB);
    if (tm && jobs.has(tm[1]) && !f.role) { st.post('/job/session', { pr: jobs.get(tm[1]), session: f.id }); tally.linked++; continue; }
    if (!f.role) { tally.skipped++; continue; }
    st.post('/session', { id: f.id, role: f.role, ...(f.by ? { by: f.by } : {}) });
    tally.recorded++;
  }
  ctx.log(`sessions: ${tally.recorded} recorded, ${tally.archived} archived, ${tally.linked} linked to a job${tally.skipped ? `, ${tally.skipped} skipped (no id, or no role and no open job of its name)` : ''}`);
  return 0;
}

// ---- the stop and the slots (requirements 26, 27, 8) ----

/** slots [<n>]: the slots in use (GET /slots); with a number, the owner's slot number (POST /slots), on his word. */
export function slotsCmd(ctx, a = {}) {
  const st = storeFor(ctx);
  if (a._?.[0] != null) {
    const n = Number(a._[0]);
    if (!Number.isInteger(n) || n < 0) fail('say slots <number>, a whole number');
    const got = st.post('/slots', { number: n });
    ctx.log(got.already ? `the slot number is ${n} already` : `the slot number is ${n}`);
    return 0;
  }
  ctx.log(JSON.stringify(st.get('/slots'), null, 2));
  return 0;
}

// ---- the write pool and the pacer's leases (requirement 38) ----

/** pool [--json]: the product's write pool as the store counts it (GET /write-pool). */
export function poolCmd(ctx, a = {}) {
  const p = storeFor(ctx).get('/write-pool');
  if (a.json === true || a.json === 'on') { ctx.log(JSON.stringify(p, null, 2)); return 0; }
  const list = (m) => Object.entries(m || {}).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).map(([k, n]) => `${k} ${n}`).join(', ') || 'none';
  const h = p.hour || {}; const m = p.minute || {};
  ctx.log(`the product's write pool (GitHub's content writes at 95%, less PROCESS's share: ${h.cap} an hour and ${m.cap} a minute)`);
  ctx.log(`the hour: ${h.used} used, ${h.left} left${p.reserve ? ` (${h.left_to_others} to roles other than ARCH, whose reserve is ${p.reserve})` : ''}`);
  ctx.log(`the minute: ${m.used} used, ${m.left} left`);
  ctx.log(`the hour by role: ${list(p.by_role)}`);
  return 0;
}

/** pool reserve <count>: ARCH holds back <count> of the hour's content writes for its own; 0 lifts it (POST /write-pool/reserve). */
export function poolReserveCmd(ctx, a = {}) {
  if (ctx.role !== 'arch') fail("only ARCH sets the write pool's reserve (p4 --as arch)");
  const n = Number(a._?.[0]);
  if (a._?.[0] == null || !Number.isInteger(n) || n < 0) fail('say pool reserve <count>, a whole number (0 lifts it)');
  const got = storeFor(ctx).post('/write-pool/reserve', { role: 'arch', count: n });
  ctx.log(`the write pool's reserve for arch: ${got.reserve} of the hour`);
  return 0;
}

// The pacer's calls on the new store, for PROCESS to wire into tool/p4.mjs's probes (pace.mjs is not edited here). Each takes
// the product's config, as stateservice.mjs's did, and a short time: a slow or absent store throws, and pace.mjs falls back to
// the role's static share.
export const LEASE_TIMEOUT = 2000;
/** One push to the repository `slug` (POST /push-lease): { go, ... } — the replacement of stateservice.mjs servicePushLease. */
export const pushLease = (cfg, slug, role, { transport } = {}) => store(cfg, { transport }).post('/push-lease', { slug, role }, { timeoutMs: LEASE_TIMEOUT });
/** One content write (POST /write-lease): { go, ... } — the replacement of stateservice.mjs serviceWriteLease. */
export const writeLease = (cfg, role, { transport } = {}) => store(cfg, { transport }).post('/write-lease', { role }, { timeoutMs: LEASE_TIMEOUT });
/** The statuses the live-fleet probe reads (GET /statuses): roles, and counts.open_jobs, walk_sessions, check_sessions. */
export const statuses = (cfg, { transport } = {}) => store(cfg, { transport }).get('/statuses', undefined, { timeoutMs: LEASE_TIMEOUT });
/** Whether the owner's stop stands (GET /settings): the stop probe's read. */
export const stopped = (cfg, { transport } = {}) => !!store(cfg, { transport }).get('/settings', undefined, { timeoutMs: LEASE_TIMEOUT }).stop?.stopped;

export const commands = {
  plan: (ctx) => planCmd(ctx),
  'plan set': (ctx, a) => planSetCmd(ctx, a),
  'plan advance': (ctx, a) => planAdvanceCmd(ctx, a),
  charter: (ctx) => charterCmd(ctx),
  'charter set': () => charterSetCmd(),
  'scope widen': (ctx, a) => scopeWidenCmd(ctx, a),
  'round open': (ctx, a) => roundOpenCmd(ctx, a),
  flaw: (ctx, a) => flawCmd(ctx, a),
  'flaw aside': (ctx, a) => flawAsideCmd(ctx, a._[0]),
  'question settle': (ctx, a) => questionSettleCmd(ctx, a._[0]),
  'report take': (ctx, a) => reportTakeCmd(ctx, a._[0]),
  words: () => wordsCmd(),
  sessions: (ctx, a) => sessionsCmd(ctx, a),
  slots: (ctx, a) => slotsCmd(ctx, a),
  pool: (ctx, a) => poolCmd(ctx, a),
  'pool reserve': (ctx, a) => poolReserveCmd(ctx, a),
};
