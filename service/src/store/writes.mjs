// Every write route but the merge (merge.mjs): each a function (q, body) -> answer, run by the worker inside one
// transactionSync. A repeat is known by the row it would change (design section 4) and answered `already`, changing nothing.
// A message about a job that has no row, other than its opening, is refused, saying the job has ended.
import { filledFirst, getSetting, setSetting, refuse } from './schema.mjs';
import { checkModule, ifacePut, lineGone, usesPut } from './uses.mjs';
import { fullRound } from './merge.mjs';
import { modulesNow, purposeNow, roundKey, stopStands, thirdFail } from './state.mjs';

const str = (x, what) => { if (typeof x !== 'string' || !x) refuse(`${what}: a string, not empty`); return x; };
const prOf = (b) => str(b?.pr == null ? b?.pr : String(b.pr), 'pr');

function jobOf(q, b) {
  const pr = prOf(b);
  const j = q('SELECT * FROM jobs WHERE pr = ?', pr)[0];
  if (!j) refuse(`the job of pull request ${pr} has ended`, 404, { ended: true });
  return j;
}

// A notice row named in a request: { provider, item, part, count } ('' for each of the three: the whole module).
function noticeKeys(rows) {
  if (!Array.isArray(rows)) refuse('rows: [{ provider, item, part, count }]');
  return rows.map((r) => {
    if (!r || typeof r.provider !== 'string' || typeof r.item !== 'string' || typeof r.part !== 'string' || !Number.isInteger(r.count)) refuse('a notice row is { provider, item, part, count }');
    return { provider: r.provider, item: r.item, part: r.part, count: r.count };
  });
}
const isWhole = (r) => r.provider === '' && r.item === '' && r.part === '';
const failedRow = (q, module, r) => !!q('SELECT failed FROM notices WHERE module = ? AND provider = ? AND item = ? AND part = ? AND count = ?', module, r.provider, r.item, r.part, r.count)[0]?.failed;
// "Nothing to change", and a run that needed no tests, answer a notice the job has not tested: never a whole-module notice nor
// one whose check failed (design "Told"; requirement 25): refused, as both /nothing and a `none` run are.
function untestable(q, module, rows, what) {
  for (const r of rows) {
    if (isWhole(r)) refuse(`a whole-module notice cannot be answered with ${what}: it needs a run`, 409);
    if (failedRow(q, module, r)) refuse(`the notice of ${r.provider} ${r.item} ${r.part} failed its check: it cannot be answered with ${what}; it needs a run`, 409);
  }
}
const delAtCount = (q, module, rows) => rows.reduce((n, r) => n + (q('DELETE FROM notices WHERE module = ? AND provider = ? AND item = ? AND part = ? AND count = ? RETURNING 1 AS x', module, r.provider, r.item, r.part, r.count).length), 0);

// ---- jobs ----

/**
 * Open a job: { pr, module, kind, session }. Refused for a module frozen until the round ends (requirement 3: "frozen until
 * the next round, so every round ends"), for one with no work the current purpose and scope allow (requirement 2), and for
 * one whose only work is notices on which no check has failed, which is a check session's (design "Told"; requirement 25:
 * "only a failure makes a told job"); and for one that handed a flaw back in this round, which is finished for the round
 * (process/decisions/round.md point 4). The owner's `module-first` note puts a module first in the plan and nothing more
 * (requirement 9). Repeat: its row exists, or a merge row holds that pull request.
 */
export function openJob(q, b) {
  const pr = prOf(b);
  const module = checkModule(b.module);
  const kind = str(b.kind, 'kind');
  const had = q('SELECT * FROM jobs WHERE pr = ?', pr)[0];
  if (had) return { already: 'open', pr, module: had.module };
  if (q('SELECT 1 AS x FROM merges WHERE pr = ?', pr).length) return { already: 'merged', pr };
  if (stopStands(q)) refuse('the stop stands: nothing is opened', 409, { stop: true });
  const m = modulesNow(q).find((x) => x.name === module);
  if (!m) refuse(`${module} is not in the module list`, 404);
  if (m.job) refuse(`${module} has an open job: pull request ${m.job.pr}`, 409);
  if (m.held) refuse(`${module} is held by check session ${m.held}`, 409);
  if (m.frozen) refuse(`${module} is frozen until the round ends (requirement 3): it is handed out in the next round`, 409, { frozen: true });
  if (m.finished) refuse(`${module} handed a flaw back in this round: it is finished for the round (process/decisions/round.md point 4) and is offered again when the next round opens`, 409, { finished: true });
  if (!m.for) refuse(`${module} has no work the current purpose and scope allow (requirement 2)`, 409, { work: false });
  if (m.for === 'check') refuse(`${module}'s only work is notices no check has failed: it is given to a check session, and only a failure makes a told job (requirement 25)`, 409);
  const work = { requirements: m.work.requirements, flaws: m.work.flaws.map((f) => f.id), notices: m.work.notices.map(({ provider, item, part, count }) => ({ provider, item, part, count })) };
  if (b.correction != null) {
    if (kind !== 'conversion') refuse('a correction is named only in a conversion\'s work (process/decisions/conversion-purpose.md)');
    work.corrections = [str(b.correction, 'correction')];
  }
  q('INSERT INTO jobs (pr, module, session, kind, work, ready, block, cause, declared, run_commit, run_result, run_rows) VALUES (?, ?, ?, ?, ?, 0, NULL, NULL, ?, NULL, NULL, NULL)',
    pr, module, b.session == null ? null : str(b.session, 'session'), kind, JSON.stringify(work), JSON.stringify({ meanings: {}, same: [] }));
  return { opened: pr, module, work };
}

/**
 * A conversion's own correction, named by ARCH in its work (the owner's "Decision: A, allow the fix now", 4 December 2026,
 * process/decisions/conversion-purpose.md): { pr, correction }, added to an open conversion job's work. Repeat: its work
 * holds those words.
 */
export function jobCorrection(q, b) {
  const j = jobOf(q, b);
  if (j.kind !== 'conversion') refuse('a correction is named only in a conversion\'s work (process/decisions/conversion-purpose.md)');
  const words = str(b.correction, 'correction');
  const work = JSON.parse(j.work);
  const list = work.corrections ?? [];
  if (list.includes(words)) return { already: 'set', pr: j.pr };
  work.corrections = [...list, words];
  q('UPDATE jobs SET work = ? WHERE pr = ?', JSON.stringify(work), j.pr);
  return { pr: j.pr, corrections: work.corrections };
}

/** A dead job replaced from its branch: { pr, session } written on its row. */
export function jobSession(q, b) {
  const j = jobOf(q, b);
  const s = str(b.session, 'session');
  if (j.session === s) return { already: 'set', pr: j.pr };
  q('UPDATE jobs SET session = ? WHERE pr = ?', s, j.pr);
  return { pr: j.pr, session: s };
}

/**
 * A push (design "Push", "Test"): { pr, commit?, uses: { put, del }, interface: { put, del } }, changes against the branch's
 * own rows. With `commit` (the shared commit taken in, the push inside `p4 test`): refused, nothing written, where the rows
 * describe another commit (the answer names it); taken, the answer holds the module's notice rows as they stand in the same
 * step, which the test's run covers. Without: no comparison. Repeat: rows equal, nothing written.
 */
export function push(q, b) {
  const j = jobOf(q, b);
  const at = getSetting(q, 'commit', null);
  // the push inside `p4 test` names the shared commit it took in, compared in the same step (design "Test"); a push mid-work
  // names none and is not compared (design "Push")
  if (b.commit != null && b.commit !== at) refuse(`the rows describe ${at}, not ${b.commit}: take in the newest shared code (or record its merges) and push again`, 409, { commit: at });
  const written = usesPut(q, j.module, j.pr, b.uses || {}) + ifacePut(q, j.module, j.pr, b.interface || {});
  // the push inside `p4 test`, its commit taken: the module's notice rows as they stand in this same step, every one written
  // up to the commit the branch holds, which its run covers (design "Test": "so every merge after its push sees this
  // branch's rows"; a merge recorded after it is a newer commit, a new take-in)
  const notices = b.commit == null ? undefined : q('SELECT provider, item, part, count, what, holder, failed FROM notices WHERE module = ? ORDER BY provider, item, part', j.module).map((r) => ({ ...r, failed: !!r.failed }));
  return { pr: j.pr, written, ...(written ? {} : { already: 'equal' }), ...(notices ? { notices } : {}) };
}

/**
 * A run (design "Test"): { pr, commit, pass, rows, none? } (the notice rows it covered, with their counts; `none`: no tests
 * were needed at that commit, recorded as 'none' and taken as a pass, refused for a whole-module row or one whose check
 * failed, as "nothing to change" is). A pass deletes exactly those rows where their counts are unchanged. A fail marks no
 * notice row: "a notice whose check failed" is a check session's (requirement 25; design "Told"; his answer to point 8 of 15
 * December 2026, "8. as recommended": PROCESS's recommendation, the design as written, with no added refusal). It raises the module's count of failed runs and sets the
 * job not ready ("a fail gives it the change to make"); at the module's third failed run its job is blocked as a design
 * question, its slot freed (design/04 l.41; the module's count says so: state.mjs thirdFail). Repeat: the job's last run holds
 * that commit and is a fail, or covered every row this one names (answered with its result); a run at the same commit that
 * names a row the last run did not cover is a new run (requirement 25: "its earlier pass no longer counts").
 */
export function run(q, b) {
  const j = jobOf(q, b);
  const commit = str(b.commit, 'commit');
  if (typeof b.pass !== 'boolean') refuse('pass: true or false');
  if (b.none != null && (b.none !== true || !b.pass)) refuse('none: true, only with pass: true (no tests needed)');
  const rows = noticeKeys(b.rows ?? []);
  const had = JSON.parse(j.run_rows || '[]');
  const coveredBefore = (r) => had.some((x) => x.provider === r.provider && x.item === r.item && x.part === r.part && x.count === r.count);
  if (j.run_commit === commit && (j.run_result === 'fail' || j.run_result === 'provider' || rows.every(coveredBefore))) return { already: 'recorded', pr: j.pr, commit, result: j.run_result };
  if (b.none) untestable(q, j.module, rows, 'a run that needed no tests');
  const result = b.none ? 'none' : b.pass ? 'pass' : 'fail';
  q('UPDATE jobs SET run_commit = ?, run_result = ?, run_rows = ? WHERE pr = ?', commit, result, JSON.stringify(rows), j.pr);
  if (!b.pass) {
    q('UPDATE jobs SET ready = 0 WHERE pr = ?', j.pr);
    const fails = q('UPDATE modules SET fails = fails + 1 WHERE name = ? RETURNING fails', j.module)[0]?.fails ?? 0;
    return { pr: j.pr, commit, result, ready: false, fails, ...(thirdFail(fails) ? { question: true } : {}) };
  }
  return { pr: j.pr, commit, result, deleted: delAtCount(q, j.module, rows) };
}

/**
 * The job records its last run's fail as a provider's fault (requirement 7): { pr, commit }; the module's count of failed runs
 * is taken off (a third failed run's design question ends where the count is then below three). Answers the count and
 * whether the design question stands. Repeat: the run is already so recorded.
 */
export function providerFault(q, b) {
  const j = jobOf(q, b);
  if (j.run_commit !== b.commit || (j.run_result !== 'fail' && j.run_result !== 'provider')) refuse(`the job's last run is not a fail at ${b.commit}`, 409);
  if (j.run_result === 'provider') return { already: 'recorded', pr: j.pr, ...countOf(q, j.module) };
  q("UPDATE jobs SET run_result = 'provider' WHERE pr = ?", j.pr);
  q('UPDATE modules SET fails = MAX(fails - 1, 0) WHERE name = ?', j.module);
  return { pr: j.pr, result: 'provider', ...countOf(q, j.module) };
}

// A module's count of failed runs and whether its third failed run's design question stands: { fails, question }.
const countOf = (q, module) => { const fails = q('SELECT fails FROM modules WHERE name = ?', module)[0]?.fails ?? 0; return { fails, question: thirdFail(fails) }; };

/** Ready or not: { pr, ready }. Repeat: the cell holds it. */
export function ready(q, b) {
  const j = jobOf(q, b);
  if (typeof b.ready !== 'boolean') refuse('ready: true or false');
  if (!!j.ready === b.ready) return { already: 'set', pr: j.pr, ready: b.ready };
  q('UPDATE jobs SET ready = ? WHERE pr = ?', b.ready ? 1 : 0, j.pr);
  return { pr: j.pr, ready: b.ready };
}

/**
 * Block: { pr, block (the words), cause (the modules waited on: one or a list, or null) }. The cause is kept as the list of
 * modules still to merge: each merge of one takes it off, and the block ends when none is left (design/02 l.35; merge.mjs).
 * A third failed run's design question is a state of its own: a block neither ends nor overwrites it. Repeat: the cells hold
 * it.
 */
export function block(q, b) {
  const j = jobOf(q, b);
  const words = str(b.block, 'block');
  const list = b.cause == null ? [] : [...new Set([].concat(b.cause).map(checkModule))];
  const cause = list.length ? JSON.stringify(list) : null;
  if (j.block === words && j.cause === cause) return { already: 'set', pr: j.pr };
  q('UPDATE jobs SET block = ?, cause = ? WHERE pr = ?', words, cause, j.pr);
  return { pr: j.pr, block: words, cause: list };
}

/**
 * Unblock: { pr } ends a block on a provider, never a third failed run's design question, which is the module's count; the
 * answer says whether that question still stands. Repeat: no block.
 */
export function unblock(q, b) {
  const j = jobOf(q, b);
  if (j.block == null) return { already: 'unblocked', pr: j.pr, question: countOf(q, j.module).question };
  q('UPDATE jobs SET block = NULL, cause = NULL WHERE pr = ?', j.pr);
  return { pr: j.pr, unblocked: true, question: countOf(q, j.module).question };
}

/**
 * A declared meaning or "same" items: { pr, meanings: { item: words }, same: [item] } added to the job's cell (a meaning ARCH
 * names is sent the same way). Repeat: the cell holds them.
 */
export function declare(q, b) {
  const j = jobOf(q, b);
  const d = JSON.parse(j.declared);
  const meanings = b.meanings ?? {};
  if (typeof meanings !== 'object' || Array.isArray(meanings) || Object.values(meanings).some((v) => typeof v !== 'string')) refuse('meanings: { item: words }');
  const same = Array.isArray(b.same) ? b.same.map((x) => str(x, 'same item')) : refuse('same: [item]');
  const next = { meanings: { ...d.meanings, ...meanings }, same: [...new Set([...d.same, ...same])].sort() };
  if (JSON.stringify(next) === JSON.stringify({ meanings: d.meanings, same: [...d.same].sort() })) return { already: 'declared', pr: j.pr, declared: d };
  q('UPDATE jobs SET declared = ? WHERE pr = ?', JSON.stringify(next), j.pr);
  return { pr: j.pr, declared: next };
}

/**
 * Nothing to change (design "Told"): { pr, rows } naming the job's module's notice rows, at their counts; deleted with no
 * test. Refused for a whole-module notice or one whose check failed (a check session's fail). Repeat: the rows are gone.
 */
export function nothingToChange(q, b) {
  const j = jobOf(q, b);
  const rows = noticeKeys(b.rows);
  untestable(q, j.module, rows, 'nothing to change');
  const deleted = delAtCount(q, j.module, rows);
  return { pr: j.pr, deleted, ...(deleted ? {} : { already: 'gone' }) };
}

/**
 * Close (a pull request closed unmerged): { pr }. A job's: its row and its branch rows go; each flaw it was handed and did not
 * fix counts one more time handed back, in this round (the round row's tranche and number: its module is finished for the
 * round, process/decisions/round.md point 4). A pull request that is not a job's: nothing changes; its last run stays, so a
 * reopen finds a fail still there (his "C: build as you're now recommending" of 15 December 2026), until the tranche ends.
 * With `merged: true`, a pull request that is not a job's merged where no merge step records it (into another base, or by a
 * commit that does not name it): its last run goes. Repeat: no row.
 */
export function close(q, b) {
  const pr = prOf(b);
  const j = q('SELECT * FROM jobs WHERE pr = ?', pr)[0];
  if (!j) {
    if (b.merged === true && q('DELETE FROM pr_runs WHERE pr = ? RETURNING 1 AS x', pr).length) return { closed: pr, module: null };
    return { already: 'closed', pr };
  }
  const round = roundKey(q);
  for (const id of JSON.parse(j.work).flaws || []) q("UPDATE flaws SET handed = handed + 1, handed_in = ? WHERE id = ? AND state = 'open'", round, id);
  lineGone(q, pr);
  q('DELETE FROM jobs WHERE pr = ?', pr);
  return { closed: pr, module: j.module };
}

// ---- the last run of a pull request that is not a job's (his "10. as recommended" of 15 December 2026) ----

/**
 * The run of a pull request that is not a job's: { pr, commit, result: 'pass' | 'fail' | 'none' }, replacing its last run.
 * Repeat: its last run holds that commit, which is never rewritten (answered with the result held): a run at the same commit
 * runs nothing, and `ready` writes no none over a fail at the same head. Refused before the fill, and for a job's pull request.
 */
export function prRun(q, b) {
  filledFirst(q);
  const pr = prOf(b);
  const commit = str(b.commit, 'commit');
  if (!['pass', 'fail', 'none'].includes(b.result)) refuse("result: 'pass', 'fail' or 'none'");
  // a job's runs are on its job row: the run of a job's pull request is never kept here as well
  if (q('SELECT 1 AS x FROM jobs WHERE pr = ?', pr).length) refuse(`pull request ${pr} is a job's: its runs are kept on its job row`, 409);
  const had = q('SELECT commit_id, result FROM pr_runs WHERE pr = ?', pr)[0];
  if (had?.commit_id === commit) return { already: 'recorded', pr, commit, result: had.result };
  q('INSERT INTO pr_runs (pr, commit_id, result) VALUES (?, ?, ?) ON CONFLICT(pr) DO UPDATE SET commit_id = excluded.commit_id, result = excluded.result', pr, commit, b.result);
  return { pr, commit, result: b.result };
}

// ---- check sessions (design "Told", the module with no open job) ----

/**
 * A check session asks for a module: { session }. While the stop stands, no module is given: the session's row is deleted and
 * the rows it held wait again, and the answer names the stop, so the session ends. Repeat: it holds a module with no result
 * yet, which is given again. Else the earliest module whose only work is notices, with no open job and held by no session; but
 * "none" where an earlier module waits for a job it can be given now (not frozen, not at its third failed run). On "none" the
 * session's row is deleted.
 */
export function checkTake(q, b) {
  const session = str(b?.session, 'session');
  if (stopStands(q)) {
    const freed = q('UPDATE notices SET holder = NULL WHERE holder = ? RETURNING 1 AS x', session).length;
    q('DELETE FROM sessions WHERE id = ?', session);
    return { module: null, stop: true, freed };
  }
  const held = q('SELECT module, provider, item, part, count, what, failed FROM notices WHERE holder = ? ORDER BY module, provider, item, part', session);
  if (held.length) return { module: held[0].module, rows: held.filter((r) => r.module === held[0].module).map(({ module, ...r }) => ({ ...r, failed: !!r.failed })), already: 'given' };
  const mods = modulesNow(q);
  const pick = mods.find((m) => m.for === 'check' && !m.job && !m.held);
  const waiting = pick && mods.find((m) => m.place < pick.place && m.for === 'job' && !m.job && !m.held && !m.frozen && !m.third);
  if (!pick || waiting) {
    q('DELETE FROM sessions WHERE id = ?', session);
    return { module: null, none: true, ...(waiting ? { yields_to: waiting.name } : {}) };
  }
  q('UPDATE notices SET holder = ? WHERE module = ?', session, pick.name);
  return { module: pick.name, rows: pick.notices.map(({ holder, ...r }) => r) };
}

/**
 * A check's result: { session, module, pass, rows } (the rows the check covered, at their counts). A pass deletes them; a
 * fail marks them "check failed". The session's hold on the module's rows ends. Repeat: the rows it names are gone (pass) or
 * marked (fail).
 */
export function checkResult(q, b) {
  const session = str(b?.session, 'session');
  const module = checkModule(b.module);
  if (typeof b.pass !== 'boolean') refuse('pass: true or false');
  const rows = noticeKeys(b.rows);
  let changed = 0;
  if (b.pass) changed = delAtCount(q, module, rows);
  else for (const r of rows) changed += q('UPDATE notices SET failed = 1 WHERE module = ? AND provider = ? AND item = ? AND part = ? AND count = ? AND failed = 0 RETURNING 1 AS x', module, r.provider, r.item, r.part, r.count).length;
  q('UPDATE notices SET holder = NULL WHERE module = ? AND holder = ?', module, session);
  return { module, pass: b.pass, changed, ...(changed ? {} : { already: 'recorded' }) };
}

// ---- flaws ----

/** A flaw found by a walk or reported by a job: { module, words }. Repeat: module and words. Refused before the fill. */
export function flaw(q, b) {
  filledFirst(q);
  const module = checkModule(b?.module);
  const words = str(b.words, 'words');
  const had = q('SELECT id FROM flaws WHERE module = ? AND words = ?', module, words)[0];
  if (had) return { already: 'recorded', id: had.id };
  const id = q("INSERT INTO flaws (module, words, handed, state, fixed_by) VALUES (?, ?, 0, 'open', NULL) RETURNING id", module, words)[0].id;
  return { id };
}

/** ARCH sets a flaw aside as not fixable in this tranche: { id }. Repeat: it is aside. Refused before the fill. */
export function flawAside(q, b) {
  filledFirst(q);
  const f = q('SELECT id, state FROM flaws WHERE id = ?', b?.id)[0];
  if (!f) refuse(`no flaw ${b?.id}`, 404);
  if (f.state === 'aside') return { already: 'aside', id: f.id };
  q("UPDATE flaws SET state = 'aside' WHERE id = ?", f.id);
  return { id: f.id, state: 'aside' };
}

/**
 * ARCH settles a module's design question (requirement 7): { module }; its count of failed runs is none, so the block of its
 * third failed run on its open job ends (a block on a provider stays). Answers that job as `unblocked` where the count was
 * three or more. Repeat: the count is none.
 */
export function settleQuestion(q, b) {
  const module = checkModule(b?.module);
  const m = q('SELECT fails FROM modules WHERE name = ?', module)[0];
  if (!m) refuse(`${module} is not in the module list`, 404);
  if (!m.fails) return { already: 'none', module };
  const open = thirdFail(m.fails) ? q('SELECT pr FROM jobs WHERE module = ?', module)[0]?.pr : null;
  q('UPDATE modules SET fails = 0 WHERE name = ?', module);
  return { module, fails: 0, ...(open ? { unblocked: open } : {}) };
}

// ---- purposes, stop, slots, round, scope ----

function purposeRows(list) {
  if (!Array.isArray(list)) refuse('purposes: [{ name, kind, focus, condition, notices }]');
  return list.map((p, place) => {
    if (!p || typeof p.name !== 'string' || !p.name || typeof p.kind !== 'string' || !p.kind || typeof p.notices !== 'boolean' || (p.condition != null && typeof p.condition !== 'string')) refuse('a purpose is { name, kind, focus?, condition? (its ending condition in words), notices: true|false }');
    return { place, name: p.name, kind: p.kind, focus: p.focus == null ? null : JSON.stringify(p.focus), condition: p.condition ?? null, notices: p.notices ? 1 : 0 };
  });
}
// Where the current purpose now sends notices after one that sent none, the full round begins: the open jobs it told.
const afterChange = (q, before) => (!before && purposeNow(q).notices ? fullRound(q) : null);

/**
 * Set the purposes: { purposes: [{ name, kind, focus, condition, notices }] }; the first is current. Repeat: the equal list.
 * Refused on a store not yet filled (filledFirst); the fill sets its purposes with putPurposes.
 */
export function setPurposes(q, b) {
  filledFirst(q);
  return putPurposes(q, b);
}

/** The purposes written, as setPurposes, with no check of the fill: the fill's own step (fill.mjs). */
export function putPurposes(q, b) {
  const rows = purposeRows(b?.purposes);
  const have = q('SELECT place, name, kind, focus, condition, notices FROM purposes ORDER BY place');
  const cur = q('SELECT place FROM purposes WHERE current = 1')[0];
  if (JSON.stringify(have) === JSON.stringify(rows) && (rows.length ? cur?.place === 0 : true)) return { already: 'set' };
  const before = purposeNow(q).notices;
  q('DELETE FROM purposes');
  for (const r of rows) q('INSERT INTO purposes (place, name, kind, focus, condition, notices, current) VALUES (?, ?, ?, ?, ?, ?, ?)', r.place, r.name, r.kind, r.focus, r.condition, r.notices, r.place === 0 ? 1 : 0);
  const told = afterChange(q, before);
  return { current: purposeNow(q), ...(told ? { full_round: true, told } : {}) };
}

/**
 * Advance the purpose: { leaves } (the place of the purpose it leaves). The next one becomes current, or, after the last, the
 * default. Repeat: the purpose it names is no longer current.
 */
export function advance(q, b) {
  filledFirst(q);
  const cur = q('SELECT place FROM purposes WHERE current = 1')[0];
  if (!cur || cur.place !== b?.leaves) return { already: 'left', current: purposeNow(q) };
  const before = purposeNow(q).notices;
  q('UPDATE purposes SET current = 0');
  q('UPDATE purposes SET current = 1 WHERE place = ?', cur.place + 1);
  const told = afterChange(q, before);
  return { left: cur.place, current: purposeNow(q), ...(told ? { full_round: true, told } : {}) };
}

/** The owner's stop: { stopped, words }. Repeat: equal value. */
export function stop(q, b) {
  if (typeof b?.stopped !== 'boolean') refuse('stopped: true or false');
  const v = { stopped: b.stopped, words: b.words == null ? null : str(b.words, 'words') };
  const had = getSetting(q, 'stop', null);
  if (had && had.stopped === v.stopped && had.words === v.words) return { already: 'set', stop: had };
  setSetting(q, 'stop', v);
  return { stop: v };
}

/**
 * A scheduled stop: { at: 'round' | 'purpose' | null, words, purpose? } (`purpose`: the name of the purpose at whose end it
 * comes, where the note names one; else the current one's). Repeat: equal value.
 */
export function scheduledStop(q, b) {
  if (b?.at != null && b.at !== 'round' && b.at !== 'purpose') refuse("at: 'round', 'purpose' or null");
  if (b?.purpose != null && (b.at !== 'purpose' || typeof b.purpose !== 'string' || !b.purpose)) refuse("purpose: a purpose's name, with at: 'purpose'");
  const v = b.at == null ? null : { at: b.at, words: b.words == null ? null : str(b.words, 'words'), ...(b.purpose != null ? { purpose: b.purpose } : {}) };
  const had = getSetting(q, 'scheduled', null);
  if (JSON.stringify(had?.at == null ? null : had) === JSON.stringify(v) && (v != null || had != null || getSetting(q, 'commit', null) != null)) return { already: 'set', scheduled: v };
  // a cancel before the fill is kept as a row with no boundary, so that the fill does not enter its file's over the owner's
  // cancel (requirement 26); the fill deletes that row
  setSetting(q, 'scheduled', v == null && getSetting(q, 'commit', null) == null ? { at: null } : v);
  return { scheduled: v };
}

/** The slot number: { number }. Repeat: equal value. */
export function setSlots(q, b) {
  if (!Number.isInteger(b?.number) || b.number < 0) refuse('number: a whole number');
  if (getSetting(q, 'slots', null) === b.number) return { already: 'set', number: b.number };
  setSetting(q, 'slots', b.number);
  return { number: b.number };
}

/**
 * A walk open in the round, its record as the walk commands keep it (build text 3; walks are unchanged, design section 10):
 * { kind, issue, full, outcome, areas, sessions: [{ number, session, live, copy }] }; whether it is without flaws is its
 * outcome, held once. Checked, and kept with those fields only.
 */
export function walkRecord(w) {
  const bad = (what) => refuse(`a walk is { kind, issue?, full?, outcome?, areas?, sessions? }: ${what}`);
  if (!w || typeof w !== 'object' || Array.isArray(w)) bad('not an object');
  if (typeof w.kind !== 'string' || !w.kind) bad('kind');
  if (w.issue != null && !Number.isInteger(w.issue)) bad('issue');
  if (w.full != null && typeof w.full !== 'boolean') bad('full');
  if (w.outcome != null && typeof w.outcome !== 'string') bad('outcome');
  if (w.areas != null && !Array.isArray(w.areas)) bad('areas');
  if (w.sessions != null && (!Array.isArray(w.sessions) || w.sessions.some((s) => !s || !Number.isInteger(s.number)))) bad('sessions: [{ number, session, live, copy }]');
  const out = {};
  for (const k of ['kind', 'issue', 'full', 'outcome', 'areas', 'sessions']) if (w[k] !== undefined) out[k] = w[k];
  return out;
}

/** The round: { tranche, number, walks: [walk record] } (scope is set by POST /scope). Repeat: equal value. */
export function setRound(q, b) {
  filledFirst(q);
  const tranche = b?.tranche == null ? null : str(b.tranche, 'tranche');
  if (b?.number != null && !Number.isInteger(b.number)) refuse('number: a whole number');
  if (b?.walks != null && !Array.isArray(b.walks)) refuse('walks: [walk record]');
  const walks = (b?.walks ?? []).map(walkRecord);
  if (new Set(walks.map((w) => w.kind)).size !== walks.length) refuse('one record for each kind of walk');
  const had = q('SELECT tranche, number, walks FROM round WHERE id = 1')[0];
  if (had && had.tranche === tranche && had.number === (b.number ?? null) && had.walks === JSON.stringify(walks)) return { already: 'set' };
  q('INSERT INTO round (id, tranche, number, scope, walks) VALUES (1, ?, ?, NULL, ?) ON CONFLICT(id) DO UPDATE SET tranche = excluded.tranche, number = excluded.number, walks = excluded.walks', tranche, b.number ?? null, JSON.stringify(walks));
  return { tranche, number: b.number ?? null, walks };
}

/**
 * One walk's record replaced in place in the round row (or added): { walk } (a walk command's write, which leaves the round's
 * other walks as they are). Repeat: the round holds that record.
 */
export function setWalk(q, b) {
  const w = walkRecord(b?.walk);
  const r = q('SELECT tranche, number, walks FROM round WHERE id = 1')[0];
  if (!r?.tranche) refuse('no round is open', 409);
  const walks = JSON.parse(r.walks || '[]');
  const at = walks.findIndex((x) => x.kind === w.kind);
  if (at >= 0 && JSON.stringify(walks[at]) === JSON.stringify(w)) return { already: 'set', walk: w };
  if (at >= 0) walks[at] = w; else walks.push(w);
  q('UPDATE round SET walks = ? WHERE id = 1', JSON.stringify(walks));
  return { walk: w };
}

/**
 * A change of scope: { scope, requirements: [{ module, number }] } (the unmet in-scope requirements, read from the shared code
 * as it then stands): every requirement row replaced. Repeat: equal value.
 */
export function setScope(q, b) {
  filledFirst(q);
  if (!Array.isArray(b?.requirements)) refuse('requirements: [{ module, number }]');
  const rows = [...new Map(b.requirements.map((r) => [`${checkModule(r?.module)}\u0000${String(r.number)}`, { module: r.module, number: String(r.number) }])).values()]
    .sort((x, y) => (x.module < y.module ? -1 : x.module > y.module ? 1 : x.number < y.number ? -1 : x.number > y.number ? 1 : 0));
  const scope = JSON.stringify(b.scope ?? null);
  const had = q('SELECT module, number FROM requirements ORDER BY module, number');
  const hadScope = q('SELECT scope FROM round WHERE id = 1')[0]?.scope ?? 'null';
  if (hadScope === scope && JSON.stringify(had) === JSON.stringify(rows)) return { already: 'set' };
  q('INSERT INTO round (id, tranche, number, scope, walks) VALUES (1, NULL, NULL, ?, ?) ON CONFLICT(id) DO UPDATE SET scope = excluded.scope', scope, '[]');
  q('DELETE FROM requirements');
  for (const r of rows) q('INSERT INTO requirements (module, number) VALUES (?, ?)', r.module, r.number);
  return { scope: b.scope ?? null, requirements: rows.length };
}

// ---- records, sessions, conversion reports ----

/**
 * A shared-state record: { key, data, base? }. `base`, where given, is the record's seq as it was read (0: not written); the
 * write is refused where the record has moved on. Repeat: equal value (answered with its seq).
 */
export function putRecord(q, b) {
  const key = str(b?.key, 'key');
  const data = JSON.stringify(b.data ?? null);
  const had = q('SELECT data, seq FROM records WHERE key = ?', key)[0];
  if (had && had.data === data) return { already: 'equal', key, seq: had.seq };
  if (b.base != null && b.base !== (had?.seq ?? 0)) refuse(`the ${key} record changed since it was read (seq ${b.base}): it is at seq ${had?.seq ?? 0}; nothing is written`, 409, { conflict: true, record: key, base: b.base, seq: had?.seq ?? 0 });
  const seq = (had?.seq ?? 0) + 1;
  q('INSERT INTO records (key, data, seq) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, seq = excluded.seq', key, data, seq);
  return { key, seq };
}

/** A record deleted (a lane's handover when the lane ends, a standing note when what ends it happens): { key }. Repeat: no row. */
export function deleteRecord(q, b) {
  const key = str(b?.key, 'key');
  if (!q('DELETE FROM records WHERE key = ? RETURNING 1 AS x', key).length) return { already: 'gone', key };
  return { deleted: key };
}

/** A live session: { id, role, by }. Repeat: equal value. */
export function putSession(q, b) {
  const id = str(b?.id, 'id'); const role = str(b.role, 'role');
  const by = b.by == null ? null : str(b.by, 'by');
  const had = q('SELECT role, by FROM sessions WHERE id = ?', id)[0];
  if (had && had.role === role && had.by === by) return { already: 'recorded', id };
  q('INSERT INTO sessions (id, role, by) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET role = excluded.role, by = excluded.by', id, role, by);
  return { id, role, by };
}

/** A session archived: { id }; its name comes off the notice rows it held, which wait again. Repeat: no row. */
export function archiveSession(q, b) {
  const id = str(b?.id, 'id');
  const freed = q('UPDATE notices SET holder = NULL WHERE holder = ? RETURNING 1 AS x', id).length;
  if (!q('DELETE FROM sessions WHERE id = ? RETURNING 1 AS x', id).length && !freed) return { already: 'archived', id };
  return { archived: id, freed };
}

/** A conversion's report: { module, text }. Repeat: equal value. */
export function putReport(q, b) {
  const module = checkModule(b?.module);
  const text = str(b.text, 'text');
  const had = q('SELECT text FROM reports WHERE module = ?', module)[0];
  if (had?.text === text) return { already: 'equal', module };
  q('INSERT INTO reports (module, text) VALUES (?, ?) ON CONFLICT(module) DO UPDATE SET text = excluded.text', module, text);
  return { module };
}

/**
 * ARCH has taken a conversion's report: { module, text } (the text it read with GET /reports?module=); the report is deleted
 * where it still holds that text, so a lost answer loses no report. Repeat: no such row (answered none).
 */
export function takeReport(q, b) {
  const module = checkModule(b?.module);
  const text = str(b.text, 'text (the report as read)');
  const r = q('DELETE FROM reports WHERE module = ? AND text = ? RETURNING 1 AS x', module, text)[0];
  return r ? { module, deleted: true } : { module, deleted: false, already: 'taken' };
}
