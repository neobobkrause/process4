// The tool interface (build-plan redesign PR 7; the owner's decision, process/decisions/build-plan-redesign.md item 5): one
// source of truth, the store's build_state per module, and the tool the only reader as it is the only writer. A role does not
// read GitHub-versus-store, or the views' raw JSON: it asks the tool one of four bounded decision-questions and gets a short,
// already-reasoned plain-text answer, cut to fit --max bytes (default 8000, as the brief's):
//   next              what runs next — the next start, the merges in order with what holds each, what is not ready and why,
//                     the design questions with ARCH, the open jobs the machine does not track, the slots;
//   depends <module>  what depends on what — its build state and job, the providers it uses and the users that use it, each
//                     with its build state and open job, the merge its job waits on and the merges it holds;
//   happened          what has happened — merges, closes, blocks, runs and every transition the machine recorded with an
//                     effect, flag or hold, newest first (--since <t> keeps the newer);
//   ahead             what happens next — the derived plan in module order with its holds (the halt, gating-unknown, the
//                     merge-frontier, the focus), and what the round owes.
// PR 10 adds the three change-questions of the bounded versioning window (the store's s.history, retention pruned to them):
//   why <module>      why it re-entered the plan — the signal(s) that took it out (or parked it), when and from what;
//   moved             what moved since the current round began (--round <n>: a round the window still keeps), per module;
//   told <pr>         what merge <pr> told whom — each user told, the items and places, and whether each answered.
// `happened` keeps its own sources (the job rows and the capped effects log): it answers the event-level history — runs, flags,
// holds, untracked jobs — which the window, holding only declared modules' build_state moves for two rounds, does not.
// Each answer reads the service's views (next, merge-queue, build-plan, depends, happened, why, moved, told), binds nothing and is a new gate
// nowhere (rule 2): it reshapes reads. `next` names next-job's own pick as the next start (reports.mjs shownPick: the records,
// the tranche branch and GitHub's pull requests, as next-job reads them), so what is shown is what governs (G6c). Where the store lacks what a question needs, the answer says "cannot say" and why, never a
// guess (the fail-safe-unknown bias): an undeclared module, no modules, or a service too old to answer a view (404).
import { serviceView } from './stateservice.mjs';
import { serviceCfg, shownPick } from './reports.mjs';
import { Fail, fail } from './util.mjs';

export const ASK_MAX = 8000;
export const QUESTIONS = ['next', 'depends', 'happened', 'ahead', 'why', 'moved', 'told'];
const USAGE = 'ask next | depends <module> | happened [--since <t>] | ahead | why <module> | moved [--round <n>] | told <pr>';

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
const GATING = 'GATING UNKNOWN: no charter (focus) is recorded in the store; nothing is named and every planned module is held until ARCH\'s plan set or charter set feeds it (fail-safe)';
const untrackedNote = 'the machine does not track it (its module undeclared, or its open refused: opened by hand or before the picker read the store); read off its own runs';

// next: what runs next. The next start is next-job's own pick (`pick`, reports.mjs shownPick), the one derivation; the /next
// view is read for the focus and gating it carries. Without a pick (a caller of answer() that passes none), the view's own.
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
    if (p.gating === 'unknown' || n.gating === 'unknown') L.push(GATING);
    const c = n.charter || {};
    L.push(`focus: ${c.fed === false ? 'not fed (gating-unknown)' : `${c.kind}${c.n ? ` ${c.n}` : ''}${c.words ? `, the owner's words: "${c.words}"` : ''}`}`);
    const why = n.gating === 'unknown' ? 'gating unknown (above)' : n.why;
    L.push(n.next ? `start next: ${n.next.module} (${n.next.kind}) — ${n.why}` : `start next: none — ${why}${n.would_be ? ` (it would be ${n.would_be.module})` : ''}`);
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

// happened [--since <t>]: what has happened.
function askHappened(read, since) {
  const h = read('happened', { since, limit: 200 });
  const ev = h.events || [];
  const line = (e) => {
    const who = e.module ? `${e.module}${e.pr != null ? ` (${e.pr})` : ''}` : (e.pr != null ? `pr ${e.pr}` : '');
    let what = e.what;
    if (e.what === 'round') what = `round boundary: ${e.tranche ?? '?'} round ${e.round ?? '?'} (${e.settled} settled, ${e.needs_work} re-entered)`;
    else if (e.what === 'halt') what = `the owner's stop: "${e.words}"`;
    else if (e.what === 'failed') what = `failed (cause ${e.cause || 'unknown'})`;
    else if (e.what === 'blocked') what = `blocked by ${[].concat(e.by).join(', ')}${e.why ? `: ${e.why}` : ''}`;
    else if (e.what === 'opened') what = `opened (${e.kind || 'ordinary'})`;
    else if (!['passed', 'merged', 'closed'].includes(e.what)) what = `on ${e.what}`;
    const tail = [e.effects?.length ? `effects ${e.effects.join(', ')}` : null, e.flags?.length ? `FLAG ${e.flags.join(', ')}` : null, e.holds?.length ? `HOLD ${e.holds.join(', ')}` : null].filter(Boolean);
    return `  ${e.at} ${who ? `${who} ` : ''}${what}${tail.length ? ` — ${tail.join('; ')}` : ''}`;
  };
  return (k) => {
    const L = [`# ask happened${since ? ` since ${since}` : ''}: what has happened, newest first (${h.total ?? ev.length} event(s), to store event ${h.seq ?? '?'})`];
    if (!ev.length) L.push(`nothing recorded${since ? ` since ${since}` : ''}`);
    L.push(...cut(k, ev, line));
    if (h.more) L.push(`  (+${h.more} older not read)`);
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
    L.push(p.gating === 'unknown' ? GATING : `focus: ${f.kind}${f.n ? ` ${f.n}` : ''}${f.words ? `, the owner's words: "${f.words}"` : ''}`);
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
    const no = p.notices_owed || [];
    L.push(`owed: ${ar.length} archive(s)${ar.some((a) => a.held) ? ` (${ar.filter((a) => a.held).length} held: session unknown to the store)` : ''}, ${no.length} notice fan-out(s)`, ...cut(k, ar, (a) => `  archive ${a.session || '?'} after ${a.on} of ${a.pr}${a.held ? ' [held]' : ''}`), ...cut(k, no, (x) => `  notify ${x.pr} (${x.module})`));
    return L.join('\n');
  };
}

// --- the change-questions (PR 10): the bounded versioning window ---
const causeWords = (c) => {
  const items = c.items && c.items.length ? ` (items ${c.items.join(', ')}${c.items_n ? `, +${c.items_n - c.items.length} more` : ''})` : '';
  const w = c.kind === 'notice.arrived' ? `a notice from ${c.provider ?? '?'}'s merge #${c.pr ?? '?'}${items}`
    : c.kind === 'requirement.changed' ? `a requirement change${c.req ? `: ${c.req}` : ''}`
      : c.kind === 'walk.flaw' ? `a walk flaw${c.flaw ? `: ${c.flaw}` : ''}${c.link ? ` (${c.link})` : ''}`
        : c.kind === 'test.evolved' ? 'its tests evolved'
          : c.kind === 'test.moved' ? `a test moved in from ${c.from ?? '?'}`
            : c.kind === 'tranche.dropped' ? `tranche ${c.tranche ?? '?'} was dropped: its conversion reverted`
              : c.kind === 'round.advanced' ? (c.hold === 'done-unproven' ? 'the round boundary could not prove it done (DONE unproven)' : 'the round boundary')
                : c.kind === 'job.unblocked' ? `ARCH ended its held work${c.pr != null ? ` (pr ${c.pr})` : ''}`
                  : c.kind === 'job.opened' ? `a job opened on it${c.pr != null ? ` (pr ${c.pr})` : ''}` : c.kind;
  return `  ${c.at} ${w}${c.work ? ` — ${c.work}` : ''}`;
};
const roundWords = (r) => (r && r.round != null ? `${r.tranche ?? '?'} round ${r.round}` : null);

// why <module>: why it re-entered the plan.
function askWhy(read, module) {
  const w = read('why', { module });
  return (k) => {
    const L = [`# ask why ${module}: why it re-entered the plan`];
    if (!w.declared) { L.push(`cannot say: ${module} is not declared in the store (state import or reconcile declares the modules)`); return L.join('\n'); }
    L.push(`${module}: ${w.build_state}${w.reentry_pending ? ', reentry pending (re-enters at the next round boundary)' : ''}`);
    const e = w.reentry;
    if (!e) { L.push("no re-entry recorded (the window keeps each module's latest re-entry)"); return L.join('\n'); }
    const rw = roundWords(e.round);
    L.push(e.status === 'pending'
      ? `parked since ${e.parked_at} (from ${e.from}, at/before the merge-frontier): it re-enters at the next round boundary, for:`
      : `re-entered the plan at ${e.entered_at}${rw ? ` (${rw})` : ''}: ${e.from} -> ${e.to}, ${e.by === 'round.advanced' ? 'at the round boundary' : `on ${e.by}`}, for:`);
    L.push(...cut(k, e.causes || [], causeWords));
    if (e.more) L.push(`  (+${e.more} older cause(s) aged out of the window)`);
    return L.join('\n');
  };
}

// moved [--round <n>]: what moved since the round began.
function askMoved(read, round) {
  const m = read('moved', { round, limit: 200 });
  if (!m.found) throw new CannotSay(`${m.why}${(m.kept || []).length ? `; the window keeps ${m.kept.map((x) => roundWords(x) || 'the time before any round').join(', ')}` : ''}`);
  const span = m.round != null ? `${roundWords(m)} began (${m.since})` : 'the store began (no round recorded)';
  return (k) => {
    const L = [`# ask moved${round != null ? ` --round ${round}` : ''}: what moved since ${span}${m.current ? '' : ', to the next round'} — ${m.total} move(s), to store event ${m.seq ?? '?'}`];
    if (!m.total) L.push('nothing moved');
    L.push(`by module: ${m.modules.length}`, ...cut(k, m.modules, (x) => `  ${x.module}: ${x.from} -> ${x.to} (${x.moves} move(s): ${x.kinds.join(', ')})${x.parked ? '; a re-entry parked' : ''}`));
    L.push('moves, newest first:', ...cut(k, m.moves || [], (x) => `  ${x.at} ${x.module}${x.pr != null ? ` (${x.pr})` : ''}: ${x.parked && x.from === x.to ? `${x.from}, re-entry parked` : `${x.from} -> ${x.to}`} on ${x.kind}`));
    if (m.more) L.push(`  (+${m.more} older not read)`);
    if (m.aged) L.push(`  (+${m.aged} older aged out of the window)`);
    return L.join('\n');
  };
}

// told <pr>: what a merge told whom.
const answeredWords = (a) => (!a ? 'NOT answered'
  : `answered ${a.by === 'pass' ? `by a pass${a.pr != null ? ` (pr ${a.pr})` : ''}` : a.by === 'nothing-to-change' ? `by a nothing-to-change close${a.pr != null ? ` (pr ${a.pr})` : ''}` : a.by === 'settled' ? 'by settling' : a.by} at ${a.at}`);
function askTold(read, pr) {
  const t = read('told', { pr });
  if (!t.found) throw new CannotSay(t.why || `merge ${pr} is not in the window`);
  return (k) => {
    const L = [`# ask told ${pr}: what merge #${pr} told whom`];
    const rw = roundWords(t);
    L.push(`merge #${t.pr} of ${t.module} (${t.kind || 'ordinary'}) at ${t.at}${rw ? `, ${rw}` : ''}`);
    if (t.kind === 'conversion') L.push('a conversion merge tells no module');
    L.push(`fan-out: ${t.done_at ? `done at ${t.done_at}` : t.owed ? 'still owed (its notify has not finished)' : 'not recorded as done'}`);
    const list = (xs, n) => (xs.length ? `${xs.join(', ')}${n > xs.length ? `, +${n - xs.length} more` : ''}` : 'none named');
    L.push(`told: ${t.told.length} user(s), ${t.answered} answered`, ...cut(k, t.told, (u) => `  ${u.module} (${u.state || 'undeclared'} when told, ${u.at}): items ${list(u.items || [], u.items_n || 0)}; places ${list(u.places || [], u.places_n || 0)}; ${answeredWords(u.answered)}`));
    return L.join('\n');
  };
}

// The answer to one question as text, within max bytes. `read` reads one view (its transport injectable through ctx).
export function answer(read, question, { module = null, since = null, round = null, pr = null, max = ASK_MAX, pick = null } = {}) {
  const title = `# ask ${question}${module ? ` ${module}` : pr != null ? ` ${pr}` : ''}`;
  let render;
  try {
    render = question === 'next' ? askNext(read, pick) : question === 'depends' ? askDepends(read, module)
      : question === 'happened' ? askHappened(read, since) : question === 'why' ? askWhy(read, module)
        : question === 'moved' ? askMoved(read, round) : question === 'told' ? askTold(read, pr) : askAhead(read);
  } catch (e) {
    if (e instanceof CannotSay) return fit(() => `${title}\ncannot say: ${e.message}`, max);
    throw e;
  }
  return fit(render, max);
}

// ask <next | depends <module> | happened [--since <t>] | ahead | why <module> | moved [--round <n>] | told <pr>> [--max <n>]
// [--now <t>] [--asof <t>]: the question's answer, as one bounded block of plain text. Service backend only.
export function askCmd(ctx, a) {
  const question = a._[0];
  if (!QUESTIONS.includes(question)) fail(USAGE);
  const module = question === 'depends' || question === 'why' ? a._[1] : null;
  if ((question === 'depends' || question === 'why') && !/^[A-Za-z0-9._-]+$/.test(module || '')) fail(`say ask ${question} <module>`);
  const pr = question === 'told' ? Number(a._[1]) : null;
  if (question === 'told' && !(Number.isInteger(pr) && pr > 0)) fail('say ask told <pr>, the merged pull request\'s number');
  const round = question === 'moved' && a.round !== undefined ? (typeof a.round === 'string' && a.round.trim() ? Number(a.round) : NaN) : null;
  if (round !== null && !(Number.isInteger(round) && round >= 0)) fail('say --round <n>, a whole round number');
  const max = a.max === undefined ? ASK_MAX : Number(a.max);
  if (!Number.isInteger(max) || max < 200) fail('say --max <n>, a whole number of bytes of at least 200');
  const since = a.since === undefined ? null : a.since;
  if (since !== null && (typeof since !== 'string' || Number.isNaN(Date.parse(since)))) fail('say --since <time>, an ISO time');
  const cfg = serviceCfg(ctx);
  const at = { ...(typeof a.now === 'string' ? { now: a.now } : {}), ...(typeof a.asof === 'string' ? { asof: a.asof } : {}) };
  const pick = question === 'next' && !at.asof ? shownPick(ctx) : null; // --asof reads the past: the view's own then
  ctx.log(answer(reader(ctx, cfg, at), question, { module, since, round, pr, max, pick }));
  return 0;
}
