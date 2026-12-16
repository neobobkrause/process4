// The fill (design section 6, step 3): a store that holds no rows yet, loaded once. The records and sessions may be written
// before it (ROOT records itself before ARCH exists): a record the fill carries replaces the one of the same key the store
// holds ("a change replaces the row"), and one it does not carry stays; the fill carries no session, so a session written
// before it stays as it is. A stop, a scheduled stop or a slot number written before it stays: the fill's is entered only
// where the store holds none. The rows of every module's uses and
// interface come first, a module and a line at a time and a few rows at a time (POST /fill/rows), as they are too many for
// one request (civicsmith's largest module's uses alone are 66 MB, and one request of them got no answer); the rest
// comes in one last request (POST /fill), which sets the commit the rows describe and so ends the fill. Both refuse a store
// whose commit is set or that holds a module (one filled, or one already in use), save the last request sent again: it finds
// the commit it set, and is answered "already filled" (requirement 33).
import { getSetting, setSetting, refuse } from './schema.mjs';
import { checkModule, ifacePut, usesPut } from './uses.mjs';
import { fullRound } from './merge.mjs';
import { purposeNow } from './state.mjs';
import { putPurposes, walkRecord } from './writes.mjs';

const HOLDS_ROWS = 'the store already holds rows (it is filled, or in use): the fill loads a store that holds no rows yet';
const holdsRows = (q) => getSetting(q, 'commit', null) != null || q('SELECT 1 AS x FROM modules LIMIT 1').length > 0;

/**
 * Some of one module's rows on one line: { module, line ('' or an open job's pull request), first?, uses: { put }, interface:
 * { put } }. A module's rows come a few at a time, in as many requests as the fill makes of them (every row of one uses
 * entry in the same request). `first: true` marks the first request of a module's line in a pass of the fill: the rows that
 * line holds are deleted before these are written, so a module read again (a fill that stopped and goes on, or the code
 * moved) holds exactly what this pass sent and nothing an earlier pass left.
 */
export function fillRows(q, b) {
  if (holdsRows(q)) refuse(HOLDS_ROWS, 409);
  const module = checkModule(b?.module);
  const line = b.line == null ? '' : String(b.line);
  if (b.first === true) {
    q('DELETE FROM uses WHERE module = ? AND line = ?', module, line);
    q('DELETE FROM interface WHERE module = ? AND line = ?', module, line);
  }
  const written = usesPut(q, module, line, { put: b.uses?.put ?? [] }) + ifacePut(q, module, line, { put: b.interface?.put ?? [] });
  return { module, line, written };
}

const arr = (x, what) => { if (x == null) return []; if (!Array.isArray(x)) refuse(`${what} is a list`); return x; };

/**
 * The fill's last request: { commit, merges_count?, modules: [{ name, place, converted }], merges: [{ commit, pr, module,
 * kind, round }], jobs: [{ pr, module, session, kind, work, ready, block, cause, declared, run: { commit, result, rows } }],
 * requirements: [{ module, number }], flaws: [{ module, words, handed, state }], records: { key: data }, round: { tranche,
 * number, scope, walks }, purposes: [{ name, kind, focus, condition, notices }], current (place of the current purpose, or
 * null for the default), stop, scheduled, slots }. No notice is carried; the fill begins the full round where
 * the purpose it enters sends notices.
 */
export function fill(q, b) {
  const at = getSetting(q, 'commit', null);
  if (at != null && at === b?.commit) return { already: 'filled', filled: at };
  if (holdsRows(q)) refuse(HOLDS_ROWS, 409);
  if (typeof b?.commit !== 'string' || !b.commit) refuse('name the commit the rows describe (the tip read)');
  const mods = arr(b.modules, 'modules');
  if (!mods.length) refuse('the module list is empty');
  for (const m of mods) { checkModule(m?.name); if (!Number.isInteger(m.place)) refuse('a module is { name, place, converted }'); q('INSERT INTO modules (name, place, converted, fails) VALUES (?, ?, ?, 0)', m.name, m.place, m.converted ? 1 : 0); }
  const merges = arr(b.merges, 'merges');
  const count = Number.isInteger(b.merges_count) ? b.merges_count : merges.length;
  merges.forEach((g, i) => {
    q('INSERT INTO merges (commit_id, pr, module, kind, count, round) VALUES (?, ?, ?, ?, ?, ?)', String(g.commit), g.pr == null ? null : String(g.pr), g.module ?? null, String(g.kind), Number.isInteger(g.count) ? g.count : i + 1, Number.isInteger(g.round) ? g.round : null);
  });
  for (const j of arr(b.jobs, 'jobs')) {
    q('INSERT INTO jobs (pr, module, session, kind, work, ready, block, cause, declared, run_commit, run_result, run_rows) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      String(j.pr), checkModule(j.module), j.session ?? null, String(j.kind), JSON.stringify(j.work ?? { requirements: [], flaws: [], notices: [] }), j.ready ? 1 : 0,
      j.block ?? null, j.cause == null || (Array.isArray(j.cause) && !j.cause.length) ? null : JSON.stringify([].concat(j.cause)), JSON.stringify(j.declared ?? { meanings: {}, same: [] }), j.run?.commit ?? null, j.run?.result ?? null, j.run ? JSON.stringify(j.run.rows ?? []) : null);
  }
  for (const r of arr(b.requirements, 'requirements')) q('INSERT OR IGNORE INTO requirements (module, number) VALUES (?, ?)', checkModule(r?.module), String(r.number));
  for (const f of arr(b.flaws, 'flaws')) q('INSERT OR IGNORE INTO flaws (module, words, handed, state, fixed_by) VALUES (?, ?, ?, ?, ?)', checkModule(f?.module), String(f.words), Number.isInteger(f.handed) ? f.handed : 0, ['open', 'fixed', 'aside'].includes(f.state) ? f.state : 'open', f.fixed_by ?? null);
  // a record carried replaces one of the same key written before the fill, as any write replaces it: its version is raised
  // where its data changes, so a later write from a copy read before the fill is still refused
  for (const [key, data] of Object.entries(b.records ?? {})) {
    const value = JSON.stringify(data ?? null);
    const had = q('SELECT data, seq FROM records WHERE key = ?', key)[0];
    if (had?.data === value) continue;
    q('INSERT INTO records (key, data, seq) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, seq = excluded.seq', key, value, (had?.seq ?? 0) + 1);
  }
  if (b.round) q('INSERT INTO round (id, tranche, number, scope, walks) VALUES (1, ?, ?, ?, ?)', b.round.tranche ?? null, b.round.number ?? null, JSON.stringify(b.round.scope ?? null), JSON.stringify((b.round.walks ?? []).map(walkRecord)));
  // the owner's stop, the scheduled stop and the slot number written before the fill are kept ("Only you set and lift it",
  // requirement 26): ARCH's file gives each only where the store holds none
  const unset = (name) => getSetting(q, name, null) == null;
  if (b.stop && unset('stop')) setSetting(q, 'stop', { stopped: !!b.stop.stopped, words: b.stop.words ?? null });
  if (getSetting(q, 'scheduled', null)?.at === null) setSetting(q, 'scheduled', null); // his cancel before the fill: none stands
  else if (b.scheduled && unset('scheduled')) setSetting(q, 'scheduled', b.scheduled);
  if (Number.isInteger(b.slots) && unset('slots')) setSetting(q, 'slots', b.slots);
  setSetting(q, 'merges', count);
  // the purposes, with the one entered current; then the commit, which ends the fill
  if (b.purposes) {
    putPurposes(q, { purposes: b.purposes });
    q('UPDATE purposes SET current = 0');
    if (b.current != null) q('UPDATE purposes SET current = 1 WHERE place = ?', b.current);
  }
  setSetting(q, 'commit', b.commit);
  const told = purposeNow(q).notices ? fullRound(q) : null;
  return { filled: b.commit, modules: mods.length, merges: count, ...(told ? { full_round: true, told } : {}) };
}

/**
 * A version move that changes how the tool reads code (design section 3, last paragraph): a module's current rows (line '')
 * or an open job's branch rows (line = its pull request), read again with the fill's reading, written outside a merge: { module,
 * line?, uses: { put, del }, interface: { put, del } }, changes against the rows held (GET /rows). Nothing else changes: not
 * the commit the rows describe, the count, notices or any other row. Equal rows write nothing (the repeat).
 */
export function reread(q, b) {
  const module = checkModule(b?.module);
  if (!q('SELECT 1 AS x FROM modules WHERE name = ?', module).length) refuse(`${module} is not in the module list`, 404);
  const line = b.line == null ? '' : String(b.line);
  if (line && !q('SELECT 1 AS x FROM jobs WHERE pr = ? AND module = ?', line, module).length) refuse(`no open job of ${module} on pull request ${line}`, 404, { ended: true });
  const written = usesPut(q, module, line, b.uses || {}) + ifacePut(q, module, line, b.interface || {});
  return { module, line, written, ...(written ? {} : { already: 'equal' }) };
}
