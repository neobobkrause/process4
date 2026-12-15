// A product's shared-state records on its store (the store and notice design of 14 December 2026,
// process/research/to-the-rule-14dec/design-iteration-3.md, "the design": section 2, tables `records` and `settings`;
// build text 5, sections 1 to 3). `state read` and `state write` for a PRODUCT, on the store's /records, with the same
// compare-and-swap a hand write relies on today: a write made from a copy `state read` printed names that copy's version as
// its base, and the store refuses it where the record has moved on (civicsmith, 10 Dec). Process4's own repository has no
// store: its three records stay on its GitHub issue (tool/lib/state.mjs), and that path is not here.
//
// Three keys of today's records are not only records in the design:
//   stop           the settings' stop (POST /stop; requirement 26), read from GET /settings;
//   round          the round row (POST /round) and the scope (POST /scope), read from GET /settings;
//   standing-notes a record, save the owner's scheduled stop (`stop-after-round`, `stop-after-purpose`: the settings' scheduled
//                  stop, POST /stop/scheduled; requirement 27) and the slot number (`slot-number`: the settings' slots,
//                  POST /slots; requirement 8), which are carried to their cells.
// A lane's handover is deleted when the lane ends: the write of the lanes record that marks it ended (`live: false` with
// `ended`), or that no longer names it.
import { readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../config.mjs';
import { storeFor, storeOf } from '../store.mjs';
import { HANDOVER_MAX, checkKey, laneRefusal, parseRecordFile } from '../state.mjs';
import { fail } from '../util.mjs';
import { scopeRequirements } from './controls.mjs';

// ---- the version each record was read at, on this machine ----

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

/** The stop as the stop record showed it: { stopped, words }. */
const stopRecord = (s) => (s.stop ? { stopped: !!s.stop.stopped, words: s.stop.words ?? null } : {});
/** The round as the round record showed it: { tranche, round, scope, walks }. */
const roundRecord = (s) => ({ tranche: s.round.tranche, round: s.round.number, scope: s.round.scope, walks: s.round.walks });
/** The scheduled stop shown as the note the coordinator wrote. */
function scheduledNote(s) {
  const at = s.scheduled?.at;
  if (!at) return null;
  return { kind: SCHEDULED_KIND[at], words: s.scheduled.words ?? null, ...(at === 'round' ? { round: s.round.number } : {}), ...(s.scheduled.purpose ? { purpose: s.scheduled.purpose } : {}) };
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
export function stateRead(ctx, keys) {
  const named = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  for (const k of named) checkKey(k);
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

/**
 * state write <record> --from <file>: the record's new value. A write made from the copy `state read` last printed here names
 * that copy's version, and is refused where the record has moved on (the store's 409). `stop`, `round` and the scheduled stop
 * and slot number in `standing-notes` go to their cells. A write of `lanes` that marks a lane ended (`live: false` with
 * `ended`), or no longer names a lane the record named, deletes that lane's handover (design section 2, records: "a lane's handover when the lane ends").
 */
export function stateWrite(ctx, key, a = {}) {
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
  const ended = key === 'lanes' ? lanesEnded(prev, data) : [];
  if (key === 'standing-notes') {
    const notes = Array.isArray(data?.notes) ? data.notes : [];
    settingsFromNotes(ctx, st, notes);
    const ends = noteEnders(ctx, st);
    const kept = notes.filter((n) => !(n && (SCHEDULED_AT[n.kind] || n.kind === 'slot-number'))).filter((x) => !ends(x));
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
  for (const lane of ended) {
    const d = st.post('/records/delete', { key: `handover-lane-${lane}` });
    ctx.log(d.already ? `lane ${lane} has ended; it has no handover in the store` : `lane ${lane} has ended: its handover is deleted`);
  }
  return 0;
}

/**
 * The lanes a write of the lanes record ends: each entry it marks ended (`live: false` with `ended`), and each lane the present
 * record names that the next no longer does (a lane removed without being marked ended keeps no handover either).
 */
function lanesEnded(present, next) {
  const entries = (next?.lanes || []).filter((l) => l && typeof l.name === 'string');
  const now = new Set(entries.map((l) => l.name));
  const marked = entries.filter((l) => l.live === false && l.ended).map((l) => l.name);
  const removed = (present?.lanes || []).map((l) => l?.name).filter((n) => typeof n === 'string' && !now.has(n));
  return [...new Set([...marked, ...removed])].filter((n) => /^[a-z0-9-]+$/.test(n));
}

/**
 * What ends each kind of standing note on a product's store (build text 5, section 3), as a test of one note. held-merge: its
 * `ended`. full-external-walk: the walk's record in the store's round (GET /settings), an external walk with `full` and an
 * outcome. module-first: the merge of that module's job, at which the `merge` command takes it out of the record
 * (endModuleFirst); no count is stamped into it.
 */
function noteEnders(ctx, st) {
  let walks = null;
  const walksNow = () => (walks ??= st.get('/settings').round.walks ?? []);
  return (n) => {
    switch (n?.kind) {
      case 'held-merge': return !!n.ended;
      case 'full-external-walk': return walksNow().some((w) => w.kind === 'external' && w.full === true && w.outcome && w.outcome !== 'not yet');
      default: return false;
    }
  };
}

/**
 * The merge of `module`'s job ends each `module-first` note naming it (build text 5, section 3: "That module's job merging"):
 * the `merge` command, recording that merge, writes the standing notes without them in the same command, from the record as
 * read (its version the write's base; where another session rewrote it in between, read again and written again). A repeat
 * changes nothing once the note is gone. Answers how many notes it ended.
 */
export function endModuleFirst(ctx, st, module) {
  for (;;) {
    let had = null;
    try { had = st.get('/records', { key: 'standing-notes' }); } catch (e) { if (e.status === 404) return 0; throw e; }
    const value = had.data && typeof had.data === 'object' && 'data' in had.data ? had.data : { data: had.data, words: '' };
    const notes = Array.isArray(value.data?.notes) ? value.data.notes : [];
    const kept = notes.filter((n) => !(n?.kind === 'module-first' && n.module === module));
    if (kept.length === notes.length) return 0;
    try {
      st.post('/records', { key: 'standing-notes', data: { ...value, data: { ...value.data, notes: kept } }, base: had.seq });
    } catch (e) {
      // another session rewrote the record between this read and this write: read it again and write again, as any writer
      if (e.status === 409 && e.body?.conflict) continue;
      throw e;
    }
    ctx.log(`the owner's module-first note for ${module} has ended with its job's merge: taken out of the standing notes`);
    return notes.length - kept.length;
  }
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
  const walks = Array.isArray(data?.walks) ? data.walks : s.round.walks;
  st.post('/round', { tranche: data?.tranche ?? s.round.tranche, number: number == null ? null : Number(number), walks });
  if (data && 'scope' in data && JSON.stringify(data.scope ?? null) !== JSON.stringify(s.round.scope ?? null)) {
    const requirements = scopeRequirements(ctx, data.scope, data?.tranche ?? s.round.tranche);
    const got = st.post('/scope', { scope: data.scope ?? null, requirements });
    ctx.log(`the scope is set: ${got.requirements ?? requirements.length} unmet requirement(s) in it`);
  }
  ctx.log(`wrote the round: ${data?.tranche ?? s.round.tranche} round ${number}`);
  return 0;
}

// The owner's scheduled stop and the slot number, written by the coordinator as standing notes (build text 5, section 3),
// carried to the store's cells: the scheduled stop is the note's (or none, where the notes hold none: his "clear" word), with
// the purpose a purpose's-end note names; the slot number is the newest slot-number note's, the last of them in the record's
// list (counts, not times, order the acts: requirement 33).
function settingsFromNotes(ctx, st, notes) {
  const sched = notes.find((n) => n && SCHEDULED_AT[n.kind]);
  const named = sched?.kind === 'stop-after-purpose' && typeof sched.purpose === 'string' && sched.purpose ? { purpose: sched.purpose } : {};
  const got = st.post('/stop/scheduled', sched ? { at: SCHEDULED_AT[sched.kind], words: sched.words == null ? null : String(sched.words), ...named } : { at: null });
  if (!got.already) ctx.log(sched ? `the owner's scheduled stop: at the end of the ${SCHEDULED_AT[sched.kind]}${named.purpose ? ` "${named.purpose}"` : ''}` : "the owner's scheduled stop is cleared");
  const slot = notes.filter((n) => n?.kind === 'slot-number').at(-1);
  if (slot) {
    const n = Number(slot.number);
    if (!Number.isInteger(n) || n < 0) fail('a slot-number note names its number: { "kind": "slot-number", "number": <n>, "written": "<when>" }');
    const s = st.post('/slots', { number: n });
    if (!s.already) ctx.log(`the slot number is ${n}`);
  }
}

export const commands = {
  'state read': (ctx, a) => stateRead(ctx, a._),
  'state write': (ctx, a) => stateWrite(ctx, a._[0], a),
};
