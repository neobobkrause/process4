// The tool interface (build-plan redesign PR 7; the owner's decision, process/decisions/build-plan-redesign.md item 5): one
// source of truth, the store's build_state per module, and the tool the only reader as it is the only writer. A role does not
// read GitHub-versus-store, or the views' raw JSON: it asks the tool one of four bounded decision-questions and gets a short,
// already-reasoned plain-text answer, cut to fit --max bytes (default 8000, as the brief's; requirement 45):
//   next              what runs next — the next start, the merges in order with what holds each, what is not ready and why,
//                     the design questions with ARCH, the open jobs the machine does not track, the slots;
//   depends <module>  what depends on what — its build state and job, the providers it uses and the users that use it, each
//                     with its build state and open job, the merge its job waits on and the merges it holds;
//   happened          what happened this round, newest first — its jobs opened, tested, ready, blocked, merged and closed,
//                     the notices not yet dealt with, the design questions held with ARCH;
//   ahead             what happens next — the derived plan in module order with its holds (the halt, the
//                     merge-frontier, the focus), and what the round owes;
//   why <module>      why a module is in the build plan now — not converted, a notice not dealt with, a design question, a
//                     failed run, a change signalled that no job took up, a block.
// The store keeps no history (process/decisions/store-use.md): `happened` and `why` are worked out when read from the rows it
// holds (a job's row is kept until its round ends; a notice until it is dealt with), and kept nowhere.
// Each answer reads the service's views (next, merge-queue, build-plan, depends, ledger, notices), binds nothing and is a new gate
// nowhere (rule 2): it reshapes reads. `next` names next-job's own pick as the next start (reports.mjs shownPick: the records,
// the tranche branch and GitHub's pull requests, as next-job reads them), so what is shown is what governs (G6c). Where the store lacks what a question needs, the answer says "cannot say" and why, never a
// guess (the fail-safe-unknown bias): an undeclared module, no modules, or a service too old to answer a view (404).
import { serviceView } from './stateservice.mjs';
import { serviceCfg, shownPick } from './reports.mjs';
import { Fail, fail } from './util.mjs';

export const ASK_MAX = 8000;
export const QUESTIONS = ['next', 'depends', 'happened', 'ahead', 'why'];
const USAGE = 'ask next | depends <module> | happened | ahead | why <module>';

// A "cannot say" the answer prints in place of the part it could not read.
class CannotSay extends Error {}

// Reads one view; a service that answers 404 for it (an older p4-state, before the view existed) is "cannot say", not a crash.
// Any other failure (unreachable, a refusal) is a plain failure, as every report's is: a read is re-run, not held.
function reader(ctx, cfg, at) {
  return (name, params = {}) => {
    let v;
    try { v = serviceView(cfg, name, { ...params, ...at }, { call: ctx.serviceCall }); } catch (e) {
      if (e instanceof Fail && /answered 404/.test(e.message)) throw new CannotSay(`the state service does not answer /${name} (deploy p4-state at this version)`);
      throw e;
    }
    if (!v || typeof v !== 'object') throw new CannotSay(`the state service gave no ${name} answer`);
    return v;
  };
}

// Fits render(k) — k the most entries of each list — into max bytes: k halves from 50 until it fits; at 0, the text is cut at a
// line, marked. Always within max.
const bytes = (t) => Buffer.byteLength(t, 'utf8');
export function fit(render, max = ASK_MAX) {
  let k = 50;
  let text = render(k);
  while (bytes(text) > max && k > 0) { k = Math.floor(k / 2); text = render(k); }
  if (bytes(text) <= max) return text;
  const mark = '\n(cut to fit the byte cap)';
  const lines = text.split('\n');
  while (lines.length > 1 && bytes(lines.join('\n')) + bytes(mark) > max) lines.pop();
  const out = lines.join('\n') + mark;
  return bytes(out) <= max ? out : Buffer.from(text, 'utf8').subarray(0, Math.max(0, max)).toString('utf8').replace(/�$/, '');
}

// A list cut to k entries, the rest counted.
const cut = (k, list, f) => [...list.slice(0, k).map(f), ...(list.length > k ? [`  (+${list.length - k} more)`] : [])];
const haltLine = (h) => (h ? `HALT: the owner's stop stands: "${h.words}"${h.at ? ` (since ${h.at})` : ''} — nothing starts and nothing merges until it is lifted` : 'halt: none');
const jobWords = (j) => {
  if (!j) return 'no open job';
  const st = j.tracked === false ? 'untracked' : (j.build_state || 'untracked');
  const what = j.ready ? 'ready (its pass stands)' : j.blocked ? `blocked${j.by ? ` by ${[].concat(j.by).join(', ')}` : ''}` : j.held ? 'held-flaw: a design question is with ARCH' : (j.why || 'working');
  return `job ${j.pr} (${j.kind || 'ordinary'}, ${st}): ${what}`;
};
const verdictWords = (r) => (r.verdict === 'merges' ? 'merges — nothing holds it'
  : r.verdict === 'held' ? "held by the owner's stop"
    : r.verdict === 'waits' ? `waits for ${(r.holders || []).map((h) => (typeof h === 'string' ? h : `${h.module}${h.pr != null ? ` (${h.pr})` : ''}`)).join(', ')}`
      : `unknown — ${r.uses_known === false ? "the store does not know its module's uses" : 'the store cannot say nothing holds it'} (the merge gate holds it)`);
// The focus line: the charter the store records, or — where it records none (`fed: false`) — the default purpose, which stands
// (design part 2 §3; X1 of the 9 Dec review: known none is not unknown).
const focusLine = (c) => `focus: ${c.fed === false ? 'none recorded — the default purpose stands (ordinary: unmet requirements, flaws and notices)' : `${c.kind}${c.n ? ` ${c.n}` : ''}${c.words ? `, the owner's words: "${c.words}"` : ''}`}`;
const untrackedNote = 'the machine does not track it (its module undeclared, or its open refused: opened by hand or before the picker read the store); read off its own runs';

// next: what runs next. The next start is next-job's own pick (`pick`, reports.mjs shownPick), the one derivation; the /next
// view is read for the focus it carries. Without a pick (a caller of answer() that passes none), the view's own.
function askNext(read, pick = null) {
  const v = read('next');
  const n = pick ? { ...v, next: pick.next, why: pick.why, would_be: null, candidates: null } : v;
  const q = read('merge-queue');
  const p = read('build-plan');
  const ready = q.ready || [];
  const notReady = q.not_ready || [];
  const untracked = [...ready, ...notReady].filter((r) => r.tracked === false);
  return (k) => {
    const L = ['# ask next: what runs next'];
    L.push(haltLine(p.halt || q.halt));
    L.push(focusLine(n.charter || {}));
    L.push(n.next ? `start next: ${n.next.module} (${n.next.kind}) — ${n.why}` : `start next: none — ${n.why}${n.would_be ? ` (it would be ${n.would_be.module})` : ''}`);
    if (Array.isArray(n.candidates) && n.candidates.length) L.push(...cut(k, n.candidates, (x) => `  candidate: ${x.module}${x.kind ? ` (${x.kind})` : ''}`));
    L.push(`merge next: ${ready.length} ready, oldest first`, ...cut(k, ready, (r) => `  ${r.module} (${r.pr}): ${verdictWords(r)}; ready ${r.waited_min ?? '?'} min${r.tracked === false ? ' [untracked]' : ''}`));
    L.push(`not ready: ${notReady.length}`, ...cut(k, notReady, (r) => `  ${r.module} (${r.pr}, ${r.tracked === false ? 'untracked' : r.build_state || 'untracked'}): ${r.why}`));
    const held = p.held || [];
    L.push(`design questions with ARCH (held-flaw; no job runs on them until ARCH restarts or ends the work): ${held.length ? '' : 'none'}`, ...cut(k, held, (h) => `  ${h.module}`));
    if (untracked.length) L.push(`untracked open jobs: ${untracked.length} — ${untrackedNote}`, ...cut(k, untracked, (r) => `  ${r.module} (${r.pr})`));
    const sl = p.slots || {};
    const stale = (sl.holders || []).filter((h) => h.stale).length;
    L.push(`slots: ${sl.in_use ?? '?'} running${sl.finished ? `, ${sl.finished} finished-unmerged` : ''}${sl.number != null ? ` (number ${sl.number}${sl.cap != null ? `, cap ${sl.cap}` : ''}${sl.free != null ? `, ${sl.free} free` : ''})` : ''}${stale ? ` (${stale} held by a session the store does not know: kept, fail-safe)` : ''}${(sl.freed || []).length ? `; ${sl.freed.length} freed by a session's end` : ''}`);
    return L.join('\n');
  };
}

// depends <module>: what depends on what.
function askDepends(read, module) {
  const d = read('depends', { module });
  return (k) => {
    const L = [`# ask depends ${module}: what depends on what`];
    if (!d.declared) {
      L.push(`cannot say: ${module} is not declared in the store, so its providers and users are not known (state import or reconcile declares the modules)`);
      if (d.job) L.push(`its ${jobWords(d.job)}`);
      return L.join('\n');
    }
    const marks = [d.converted ? 'converted' : 'not converted', d.frozen ? 'frozen (at/before the merge-frontier: a change for it waits for the next round)' : null,
      d.reentry_pending ? 'reentry pending (re-enters at the next round)' : null, d.notice_open ? 'a notice is unanswered' : null,
      d.own_fail_count ? `${d.own_fail_count} own failed run(s)` : null].filter(Boolean);
    L.push(`${module}: ${d.build_state}, order ${d.order ?? 'unrecorded'}; ${marks.join('; ')}`);
    L.push(haltLine(d.halt));
    L.push(`its ${jobWords(d.job)}`);
    if (d.design_question_at) L.push(`design question with ARCH since ${d.design_question_at}`);
    if (d.merge) L.push(`its merge: ${verdictWords(d.merge)}`);
    const face = (x) => `  ${x.module}${x.order != null ? ` (order ${x.order})` : ''}: ${x.declared ? x.build_state : 'undeclared'}; ${jobWords(x.job)}`;
    const holders = new Set(d.merge ? d.merge.holders || [] : []);
    L.push(`uses (its providers): ${d.providers.length}`, ...cut(k, d.providers, (x) => `${face(x)}${holders.has(x.module) ? ' — holds its merge' : ''}`));
    L.push(`used by (its users): ${d.users.length}`, ...cut(k, d.users, face));
    if ((d.holds || []).length) L.push(`its open job holds the merge of: ${d.holds.map((h) => `${h.module} (${h.pr})`).join(', ')}`);
    return L.join('\n');
  };
}

// A notice not dealt with, in words: whose change, its items, and where it stands.
const noticeWords = (n) => `${n.provider}'s merge #${n.pr}${n.items?.length ? ` (items ${n.items.slice(0, 8).join(', ')}${n.items.length > 8 ? `, +${n.items.length - 8} more` : ''})` : ''}${n.line ? `: ${n.line}` : ''}; ${n.job != null ? `on its job ${n.job}` : n.failed ? `its try failed (${n.failed}): its next job takes it` : 'waiting to be tried'}`;

// happened: what happened this round, newest first: the round's job rows, the notices not yet dealt with, the design questions.
function askHappened(read) {
  const p = read('build-plan');
  const l = read('ledger');
  const { notices = [] } = read('notices');
  const since = p.round?.since || null;
  const inRound = (t) => !!t && (!since || Date.parse(t) >= Date.parse(since));
  const ev = [];
  for (const j of l.jobs || []) {
    const who = `${j.module} (${j.pr})`;
    if (inRound(j.opened)) ev.push({ at: j.opened, who, what: `opened (${j.kind || 'ordinary'})` });
    if (j.last_run && inRound(j.last_run.at)) ev.push({ at: j.last_run.at, who, what: `${j.last_run.passed ? 'passed' : 'failed'} (its run ${j.runs})` });
    if (j.ready_since && inRound(j.ready_since)) ev.push({ at: j.ready_since, who, what: 'ready: its pass stands' });
    if (j.blocked && inRound(j.blocked.since)) ev.push({ at: j.blocked.since, who, what: `blocked by ${[].concat(j.blocked.by).join(', ')}${j.blocked.why ? `: ${j.blocked.why}` : ''}` });
    if (j.ended && inRound(j.ended)) ev.push({ at: j.ended, who, what: j.end_state });
  }
  const mergedAt = new Map((l.jobs || []).filter((j) => j.end_state === 'merged').map((j) => [String(j.pr), j.ended]));
  for (const n of notices) ev.push({ at: mergedAt.get(String(n.pr)) || null, who: n.module, what: `told of ${noticeWords(n)}` });
  for (const h of p.held || []) {
    const d = read('depends', { module: h.module });
    ev.push({ at: d.design_question_at && d.design_question_at !== 'unrecorded' ? d.design_question_at : null, who: h.module, what: 'held: a design question is with ARCH' });
  }
  // newest first; a notice whose merge was in an earlier round (its job's row gone) last
  ev.sort((a, b) => (b.at ? Date.parse(b.at) : -Infinity) - (a.at ? Date.parse(a.at) : -Infinity));
  return (k) => {
    const L = [`# ask happened: what happened ${p.round ? `in ${p.round.tranche} round ${p.round.round}, since ${since}` : 'since the store began (no round recorded)'}, newest first (${ev.length} event(s))`];
    if (!ev.length) L.push('nothing recorded');
    L.push(...cut(k, ev, (e) => `  ${e.at || '(an earlier round)'} ${e.who} ${e.what}`));
    return L.join('\n');
  };
}

// why <module>: why it is in the build plan now.
function askWhy(read, module) {
  const d = read('depends', { module });
  if (!d.declared) throw new CannotSay(`${module} is not declared in the store (state import declares the modules)`);
  const p = read('build-plan');
  const { notices = [] } = read('notices', { module });
  const planned = (p.plan || []).find((x) => x.module === module);
  const where = planned ? `in the build plan${planned.frozen ? ', frozen (at/before the merge-frontier) until the round ends' : ''}`
    : (p.outside_focus || []).includes(module) ? 'outside the focus (a later purpose)' : `not in the build plan (${d.build_state})`;
  const why = [];
  if (!d.converted) why.push('not converted: its conversion is its work');
  for (const n of notices) why.push(`a notice not dealt with: ${noticeWords(n)}`);
  if (d.notice_open) why.push('a notice reached its open job after its tests: its pass no longer counts until it runs them again');
  if (d.design_question_at) why.push(`a design question is with ARCH since ${d.design_question_at}`);
  if (d.own_fail_count) why.push(`${d.own_fail_count} failed run(s) of its own`);
  if (d.job && !d.job.ready && d.job.why) why.push(`its ${jobWords(d.job)}`);
  if (d.signal_at) why.push(`a change signalled at ${d.signal_at} that no job took up (a requirement or its tests changed, a walk found a flaw, or a provider's reference moved)`);
  if (d.reentry_pending) why.push('a change reached it while frozen: it re-enters at the next round');
  return (k) => {
    const L = [`# ask why ${module}: why it is in the build plan`, `${module}: ${d.build_state}, ${where}`];
    if (!why.length) L.push(planned ? 'no reason recorded beyond its state: the round boundary has not proved it settled' : 'nothing gives it work');
    L.push(...cut(k, why, (x) => `  ${x}`));
    return L.join('\n');
  };
}

// ahead: what happens next.
function askAhead(read) {
  const p = read('build-plan');
  if (!Array.isArray(p.plan)) throw new CannotSay('the store gave no build plan');
  return (k) => {
    const L = ['# ask ahead: what happens next — the derived plan (the modules not settled, by the focus), in module order'];
    L.push(haltLine(p.halt));
    const f = p.focus || {};
    L.push(focusLine(f));
    if (p.purpose) L.push(`purpose: ${p.purpose.name} (${p.purpose.kind})${p.purpose.condition ? `; it ends when ${p.purpose.condition}` : ''}`);
    L.push(p.round ? `round: ${p.round.tranche} round ${p.round.round}, since ${p.round.since}` : 'round: none recorded');
    L.push(p.frontier ? `merge-frontier: ${p.frontier.module} (order ${p.frontier.order}, pr ${p.frontier.pr}) — it and every earlier module are frozen for this plan` : 'merge-frontier: none yet this round');
    const total = p.plan.length + (p.outside_focus || []).length + (p.held || []).length + (p.merged_frozen || []).length + (p.settled || 0) + (p.superseded || 0);
    if (!total) L.push('cannot say: the store holds no declared module (state import or reconcile declares them)');
    L.push(`plan: ${p.plan.length} module(s)`, ...cut(k, p.plan, (x) => `  ${x.order ?? '-'}. ${x.module}: ${x.build_state}, ${x.work}${x.frozen ? ', frozen' : ''}${x.reentry_pending ? ', reentry pending' : ''}${x.notice_open ? ', notice unanswered' : ''}${x.held ? `, HELD (${x.held})` : ''}`));
    if ((p.outside_focus || []).length) L.push(`outside the focus (later purposes): ${p.outside_focus.length}`, ...cut(k, p.outside_focus, (m) => `  ${m}`));
    if ((p.held || []).length) L.push(`held with ARCH (a design question): ${p.held.length}`, ...cut(k, p.held, (x) => `  ${x.module}`));
    if ((p.merged_frozen || []).length) L.push(`merged, frozen until the round's end (then settled, or re-entered where pending): ${p.merged_frozen.length}`, ...cut(k, p.merged_frozen, (x) => `  ${x.module}${x.reentry_pending ? ' (re-enters)' : ''}`));
    L.push(`settled: ${p.settled ?? 0}; superseded: ${p.superseded ?? 0}`);
    const sl = p.slots || {};
    L.push(`slots: ${sl.in_use ?? '?'} running${sl.finished ? `, ${sl.finished} finished-unmerged` : ''}${(sl.holders || []).some((h) => h.untracked) ? ' (incl. untracked open jobs)' : ''}`);
    const ar = p.archive_owed || [];
    L.push(`owed: ${ar.length} archive(s)${ar.some((a) => a.held) ? ` (${ar.filter((a) => a.held).length} held: session unknown to the store)` : ''}`, ...cut(k, ar, (a) => `  archive ${a.session || '?'} after ${a.on} of ${a.pr}${a.held ? ' [held]' : ''}`));
    return L.join('\n');
  };
}

// The answer to one question as text, within max bytes. `read` reads one view (its transport injectable through ctx).
export function answer(read, question, { module = null, max = ASK_MAX, pick = null } = {}) {
  const title = `# ask ${question}${module ? ` ${module}` : ''}`;
  let render;
  try {
    render = question === 'next' ? askNext(read, pick) : question === 'depends' ? askDepends(read, module)
      : question === 'happened' ? askHappened(read) : question === 'why' ? askWhy(read, module) : askAhead(read);
  } catch (e) {
    if (e instanceof CannotSay) return fit(() => `${title}\ncannot say: ${e.message}`, max);
    throw e;
  }
  return fit(render, max);
}

// ask <next | depends <module> | happened | ahead | why <module>> [--max <n>] [--now <t>]: the question's answer, as one
// bounded block of plain text.
// Service backend only.
export function askCmd(ctx, a) {
  const question = a._[0];
  if (!QUESTIONS.includes(question)) fail(USAGE);
  const named = question === 'depends' || question === 'why';
  const module = named ? a._[1] : null;
  if (named && !/^[A-Za-z0-9._-]+$/.test(module || '')) fail(`say ask ${question} <module>`);
  const max = a.max === undefined ? ASK_MAX : Number(a.max);
  if (!Number.isInteger(max) || max < 200) fail('say --max <n>, a whole number of bytes of at least 200');
  const cfg = serviceCfg(ctx);
  const at = typeof a.now === 'string' ? { now: a.now } : {};
  const pick = question === 'next' ? shownPick(ctx) : null;
  ctx.log(answer(reader(ctx, cfg, at), question, { module, max, pick }));
  return 0;
}
