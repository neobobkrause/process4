// A product's shared-state records on its store (the store and notice design of 14 December 2026,
// process/research/to-the-rule-14dec/design-iteration-3.md, "the design": section 2, tables `records` and `settings`;
// build text 5, sections 1 to 3). `state read` and `state write` for a PRODUCT, on the store's /records, with the same
// compare-and-swap a hand write relies on today: a write made from a copy `state read` printed names that copy's version as
// its base, and the store refuses it where the record has moved on (civicsmith, 10 Dec). Process4's own repository has no
// store: its three records stay on its GitHub issue (tool/lib/state.mjs), and that path is not here.
//
// Four keys of today's records are not records in the design:
//   stop           the settings' stop (POST /stop; requirement 26), read from GET /settings;
//   round          the round row (POST /round) and the scope (POST /scope), read from GET /settings;
//   standing-notes a record, save the owner's scheduled stop (`stop-after-round`, `stop-after-purpose`: the settings' scheduled
//                  stop, POST /stop/scheduled; requirement 27) and the slot number (`slot-number`: the settings' slots,
//                  POST /slots; requirement 8), which are carried to their cells;
//   waiting-work   removed by the design (section 7): it has no home. Its entries are rows now: a flaw is `p4 flaw`, a change
//                  of meaning the job's or ARCH's `/declare`, a notice the merge's row.
import { readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../config.mjs';
import { storeFor, storeOf } from '../store.mjs';
import { HANDOVER_MAX, checkKey, laneRefusal, parseRecordFile, readRecords } from '../state.mjs';
import { fail } from '../util.mjs';
import { scopeRequirements } from './controls.mjs';

// ---- the version each record was read at, on this machine (as recordstore.mjs READS_FILE keeps it today) ----

export const READS_FILE = join(tmpdir(), 'p4-record-reads.json');
const readsOf = (file) => { try { const v = JSON.parse(readFileSync(file, 'utf8')); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const slotOf = (ctx, key) => { const cfg = loadConfig(ctx.root) || {}; const { url, product } = storeOf(cfg); return JSON.stringify([url, product, ctx.role ?? process.env.P4_ROLE ?? null, ctx.root ?? null, key]); };
function remember(ctx, versions) {
  const file = ctx.readsFile || READS_FILE;
  const all = readsOf(file);
  for (const [key, seq] of Object.entries(versions)) all[slotOf(ctx, key)] = { seq };
  try { const tmp = `${file}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify(all)); renameSync(tmp, file); } catch { /* no memory: no base */ }
}
const lastRead = (ctx, key) => readsOf(ctx.readsFile || READS_FILE)[slotOf(ctx, key)] ?? null;

// ---- the cells shown as records ----

const SCHEDULED_KIND = { round: 'stop-after-round', purpose: 'stop-after-purpose' };
const SCHEDULED_AT = { 'stop-after-round': 'round', 'stop-after-purpose': 'purpose' };

/** The stop as the stop record showed it: { stopped, words, since }. */
const stopRecord = (s) => (s.stop ? { stopped: !!s.stop.stopped, words: s.stop.words ?? null, since: s.stop.at ?? null } : {});
/** The round as the round record showed it: { tranche, round, scope, walks }. */
const roundRecord = (s) => ({ tranche: s.round.tranche, round: s.round.number, scope: s.round.scope, walks: s.round.walks });
/** The scheduled stop shown as the note the coordinator wrote. */
function scheduledNote(s) {
  const at = s.scheduled?.at;
  if (!at) return null;
  return { kind: SCHEDULED_KIND[at], words: s.scheduled.words ?? null, ...(at === 'round' ? { round: s.round.number } : {}) };
}

/** Every record of the product, with the cells shown as records: key -> { data, words, seq }. */
export function readAllRecords(ctx) {
  const st = storeFor(ctx);
  const got = st.get('/records', { versions: 'on' }).records || {};
  const s = st.get('/settings');
  const out = {};
  for (const [key, { data, seq }] of Object.entries(got)) {
    const packed = data && typeof data === 'object' && 'data' in data;
    out[key] = { data: packed ? data.data : data, words: packed ? data.words ?? '' : '', seq };
  }
  out.stop = { data: stopRecord(s), words: '', seq: null };
  out.round = { data: roundRecord(s), words: '', seq: null };
  const note = scheduledNote(s);
  const notes = out['standing-notes'] ?? { data: { notes: [] }, words: '', seq: 0 };
  if (note) notes.data = { ...notes.data, notes: [...(Array.isArray(notes.data?.notes) ? notes.data.notes : []), note] };
  out['standing-notes'] = notes;
  return out;
}

/** state read [<record> ...]: prints the records named, or all; each record's version is kept on this machine. */
export function stateRead(ctx, keys, a = {}) {
  if (typeof a.repository === 'string') fail("state read --repository reads another repository's GitHub issue; a product's store holds its own records only");
  const named = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  for (const k of named) { if (k === 'waiting-work') fail(WAITING_WORK); checkKey(k); }
  const records = readAllRecords(ctx);
  ctx.log('the store');
  const shown = named.length ? named : Object.keys(records).sort();
  for (const k of shown) {
    const r = records[k] || { data: {}, words: '' };
    ctx.log(`== ${k}\n${JSON.stringify(r.data, null, 2)}${r.words ? `\n\n${r.words}` : ''}`);
  }
  remember(ctx, Object.fromEntries(shown.filter((k) => records[k]?.seq != null || !records[k]).map((k) => [k, records[k]?.seq ?? 0])));
  return 0;
}

/** What today's writers of the waiting-work record use instead (the design, section 7, removes the record). */
export const WAITING_WORK = 'the waiting-work record is gone (the design of 14 December, section 7): a flaw is recorded with `p4 flaw --module <m> --words "<words>"`; a change of meaning with `p4 push --meaning` (the job) or the job\'s declaration (ARCH names it to the job); a notice is a row the merge writes, never written by hand';

/**
 * state write <record> --from <file>: the record's new value. A write made from the copy `state read` last printed here names
 * that copy's version, and is refused where the record has moved on (the store's 409). `stop`, `round` and the scheduled stop
 * and slot number in `standing-notes` go to their cells; `waiting-work` has no home.
 */
export function stateWrite(ctx, key, a = {}) {
  if (a.create) { if (!key) { ctx.log('the store needs no making: a record is made when it is first written'); return 0; } }
  if (key === 'waiting-work') fail(WAITING_WORK);
  checkKey(key);
  if (typeof a.from !== 'string' || !existsSync(a.from)) fail('say --from <file>');
  let { data, words } = parseRecordFile(readFileSync(a.from, 'utf8'));
  const st = storeFor(ctx);
  if (key === 'stop') return writeStop(ctx, st, data);
  if (key === 'round') return writeRound(ctx, st, data);
  if (key.startsWith('handover-')) {
    const size = Buffer.byteLength(JSON.stringify(data), 'utf8') + Buffer.byteLength(words, 'utf8');
    if (size > HANDOVER_MAX) fail(`the ${key} record is ${size} bytes (its JSON and words), over the ${HANDOVER_MAX}-byte handover cap; fold it — keep what the next session must act on, and point to the rest`);
  }
  const had = (() => { try { return st.get('/records', { key }); } catch (e) { if (e.status === 404) return null; throw e; } })();
  const prev = had ? (had.data && typeof had.data === 'object' && 'data' in had.data ? had.data.data : had.data) : undefined;
  if (key === 'lanes') { const why = laneRefusal(prev, data); if (why) fail(why); }
  if (key === 'standing-notes') {
    const notes = Array.isArray(data?.notes) ? data.notes : [];
    settingsFromNotes(ctx, st, notes);
    const ends = noteEnders(ctx, st, notes);
    const kept = notes.filter((n) => !(n && (SCHEDULED_AT[n.kind] || n.kind === 'slot-number'))).filter((x) => !ends(x))
      .map((x) => (x?.kind === 'module-first' && !Number.isInteger(x.count) ? { ...x, count: ends.count } : x));
    if (kept.length !== notes.length) ctx.log(`carried ${notes.length - kept.length} note(s) to the store's settings or left out as ended`);
    data = { ...data, notes: kept };
  }
  const value = { data, words };
  const holds = had && JSON.stringify(had.data) === JSON.stringify(value);
  const read = holds ? null : lastRead(ctx, key);
  let got;
  try { got = st.post('/records', { key, data: value, ...(read ? { base: read.seq } : {}) }); } catch (e) {
    if (e.status === 409 && e.body?.conflict) fail(`${key} is not written: the record changed since you read it (it is at version ${e.body.seq}, you read ${e.body.base}). Read it again (p4 state read ${key}), make your change to that copy, and write it.`);
    throw e;
  }
  remember(ctx, { [key]: got.seq });
  ctx.log(`wrote ${key} to the store${got.already ? ' (it already held this)' : ''}: ${Buffer.byteLength(JSON.stringify(value))} bytes`);
  return 0;
}

/**
 * What ends each kind of standing note on a product's store (build text 5, section 3), as a test of one note; `.count` is the
 * store's count of merges now. held-merge: its `ended`. module-first: a merge of the module's own job after the note was
 * written, known by the count of merges the note carries (stamped with the count at the write that first holds it: GET
 * /settings `merges`) against the merge rows' counts (GET /happened). full-external-walk: the walk's record, which stays on
 * GitHub (walks are unchanged; walk.mjs keeps it in the round record of the product's shared-state issue), holding an external
 * walk with `full` and an outcome.
 */
function noteEnders(ctx, st, notes) {
  const count = st.get('/settings').merges;
  const firsts = notes.filter((n) => n?.kind === 'module-first' && Number.isInteger(n.count));
  const merged = firsts.length ? st.get('/happened').merges ?? [] : [];
  let walks = null;
  const walksNow = () => {
    if (walks) return walks;
    try { walks = readRecords(ctx.gh, ctx.slug).records.round?.data?.walks ?? []; } catch { walks = []; }
    return walks;
  };
  const ends = (n) => {
    switch (n?.kind) {
      case 'held-merge': return !!n.ended;
      case 'module-first': return Number.isInteger(n.count) && merged.some((g) => g.module === n.module && g.pr != null && g.count > n.count);
      case 'full-external-walk': return walksNow().some((w) => w.kind === 'external' && w.full === true && w.outcome && w.outcome !== 'not yet');
      default: return false;
    }
  };
  ends.count = count;
  return ends;
}

// The stop record: the owner's stop (requirement 26). Only his word sets or lifts it, through the coordinator's write.
function writeStop(ctx, st, data) {
  if (typeof data?.stopped !== 'boolean') fail('the stop record is { "stopped": true | false, "words": "<his words>" }');
  const got = st.post('/stop', { stopped: data.stopped, words: data.words == null ? null : String(data.words) });
  ctx.log(`${data.stopped ? 'the stop stands' : 'the stop is lifted'}${got.already ? ' (it already was)' : ''}`);
  return 0;
}

// The round record: the round row (tranche, number, walks) and, where it names one, the scope (POST /scope with the unmet
// in-scope requirements read from the shared code; controls.mjs scopeRequirements).
function writeRound(ctx, st, data) {
  const s = st.get('/settings');
  const number = data?.round ?? data?.number ?? s.round.number;
  const walks = Array.isArray(data?.walks) ? data.walks.map(walkRow) : s.round.walks;
  st.post('/round', { tranche: data?.tranche ?? s.round.tranche, number: number == null ? null : Number(number), walks });
  if (data && 'scope' in data && JSON.stringify(data.scope ?? null) !== JSON.stringify(s.round.scope ?? null)) {
    const requirements = scopeRequirements(ctx, data.scope, data?.tranche ?? s.round.tranche);
    const got = st.post('/scope', { scope: data.scope ?? null, requirements });
    ctx.log(`the scope is set: ${got.requirements ?? requirements.length} unmet requirement(s) in it`);
  }
  ctx.log(`wrote the round: ${data?.tranche ?? s.round.tranche} round ${number}`);
  return 0;
}

/** A walk as the store's round row holds it: { name, clean } (the design's round table). */
export function walkRow(w) {
  if (w && typeof w.name === 'string' && typeof w.clean === 'boolean') return w;
  return { name: String(w?.kind ?? w?.name ?? ''), clean: w?.outcome === 'without flaws' || w?.clean === true };
}

// The owner's scheduled stop and the slot number, written by the coordinator as standing notes (build text 5, section 3),
// carried to the store's cells: the scheduled stop is the note's (or none, where the notes hold none: his "clear" word); the
// slot number is the latest slot-number note's, where one is written.
function settingsFromNotes(ctx, st, notes) {
  const sched = notes.find((n) => n && SCHEDULED_AT[n.kind]);
  const got = st.post('/stop/scheduled', sched ? { at: SCHEDULED_AT[sched.kind], words: sched.words == null ? null : String(sched.words) } : { at: null });
  if (!got.already) ctx.log(sched ? `the owner's scheduled stop: at the end of the ${SCHEDULED_AT[sched.kind]}` : "the owner's scheduled stop is cleared");
  const slot = notes.filter((n) => n?.kind === 'slot-number').sort((x, y) => String(y.written).localeCompare(String(x.written)))[0];
  if (slot) {
    const n = Number(slot.number);
    if (!Number.isInteger(n) || n < 0) fail('a slot-number note names its number: { "kind": "slot-number", "number": <n>, "written": "<when>" }');
    const s = st.post('/slots', { number: n });
    if (!s.already) ctx.log(`the slot number is ${n}`);
  }
}

export const commands = {
  'state read': (ctx, a) => stateRead(ctx, a._, a),
  'state write': (ctx, a) => stateWrite(ctx, a._[0], a),
};
