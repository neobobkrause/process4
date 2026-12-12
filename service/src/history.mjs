// The bounded versioning window (build-plan redesign PR 10; process/decisions/build-plan-redesign.md item 5, last bullet): a
// derived projection the fold keeps (s.history) that answers exactly three change-questions the build process asks, and holds
// nothing else:
//   why <module>  why did it re-enter the plan — the change-signal(s) that took it out of settled / merged-frozen / held-flaw
//                 (or parked it as reentry_pending), each with when and from what (a notice from provider P's merge #n, a
//                 requirement change, a walk flaw, a moved test, a tranche drop, the round boundary's unproven DONE…);
//   moved         what moved since the last round — every build_state transition (and each re-entry parked) in the current
//                 round, or a named retained one, with the per-module first→last;
//   told <pr>     what a merge told whom — the users its notice fan-out told, the items and places, each user's state when told,
//                 and whether (and how) each answered: a pass after the notice, a nothing-to-change close, settling, superseded.
// RETENTION is pruned to what those questions justify; everything else ages out of the projection:
//   - why: each module's LATEST re-entry episode only, with its newest WHY_CAUSES_CAP causes (the rest counted);
//   - moved: the current and the previous round's windows (HISTORY_ROUNDS), each its newest ROUND_MOVES_CAP moves (rest counted);
//   - told: the merges of the current tranche, plus any whose fan-out is still owed, at most MERGES_CAP (the oldest age out).
// The authoritative event log is NEVER pruned: the window is derived, so a REDUCER_VERSION refold (and an --asof fold) rebuilds
// the same projection from the log. It binds nothing and is a gate nowhere (rule 2): a bounded read.
const ms = (t) => Date.parse(t);

export const HISTORY_ROUNDS = 2;
export const ROUND_MOVES_CAP = 1000;
export const WHY_CAUSES_CAP = 8;
export const MERGES_CAP = 200;
const LIST_CAP = 20;   // items / places kept per told user
const TEXT_CAP = 200;  // a requirement's / flaw's words kept per cause

const OUT_OF_PLAN = new Set(['settled', 'merged-frozen', 'held-flaw', 'superseded']);
const IN_PLAN = new Set(['needs-conversion', 'needs-work', 'in-progress', 'blocked-provider', 'ready-to-merge']);
// The kinds that are a reason a module needs work again (the change-signals, plus the structural re-entries).
const SIGNAL_KINDS = new Set(['notice.arrived', 'requirement.changed', 'test.evolved', 'walk.flaw', 'test.moved']);

export const initialHistory = () => ({ why: {}, rounds: [], merges: {} });
const H = (s) => (s.history ||= initialHistory());
const text = (v) => (v == null ? null : String(v).slice(0, TEXT_CAP));
const capped = (list) => { const a = Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []; return { list: a.slice(0, LIST_CAP), n: a.length }; };

// One cause, compact: what the fact said that matters for "why".
function causeOf(kind, b = {}, ev, extra = {}) {
  const c = { at: ev.at, seq: ev.seq, kind };
  if (kind === 'notice.arrived') {
    c.provider = b.provider ?? b.from ?? null; c.pr = b.pr ?? null;
    const it = capped(b.items); c.items = it.list; if (it.n > it.list.length) c.items_n = it.n;
  } else if (kind === 'requirement.changed') { if (b.req != null) c.req = text(b.req); }
  else if (kind === 'walk.flaw') { if (b.flaw != null) c.flaw = text(b.flaw); if (b.link != null) c.link = text(b.link); }
  else if (kind === 'test.moved') c.from = b.from ?? null;
  else if (kind === 'tranche.dropped') c.tranche = b.tranche ?? null;
  else if (b && b.pr != null) c.pr = b.pr;
  if (Array.isArray(b.work) && b.work.length) c.work = text(b.work[0]);
  return { ...c, ...extra };
}

const pushCause = (ep, c) => {
  ep.causes.push(c);
  if (ep.causes.length > WHY_CAUSES_CAP) { ep.more = (ep.more || 0) + ep.causes.length - WHY_CAUSES_CAP; ep.causes.splice(0, ep.causes.length - WHY_CAUSES_CAP); }
};

// The round a fact falls in: the current window's (opened at the boundary before its modules are routed, so a boundary's own
// re-entries name the round they open), else none.
const roundFace = (s) => {
  const w = s.history && s.history.rounds[s.history.rounds.length - 1];
  return w && w.round != null ? { tranche: w.tranche, round: w.round } : null;
};

// The current round window (a window "before any round" where the store has recorded none yet).
function windowOf(s, at) {
  const h = H(s);
  if (!h.rounds.length) h.rounds.push({ tranche: null, round: null, since: null, at, moves: [], aged: 0 });
  return h.rounds[h.rounds.length - 1];
}

// A round boundary (reducer roundBoundary, before it routes the modules, so the boundary's own resolutions land in the new
// round): open its window, keep the last HISTORY_ROUNDS; a new tranche ages out the merges of older ones (unless still owed).
export function openRound(s, { tranche, round, since, at }) {
  const h = H(s);
  h.rounds.push({ tranche: tranche ?? null, round: round ?? null, since: since || at, at, moves: [], aged: 0 });
  if (h.rounds.length > HISTORY_ROUNDS) h.rounds.splice(0, h.rounds.length - HISTORY_ROUNDS);
  for (const [k, m] of Object.entries(h.merges)) if (m.tranche !== (tranche ?? null) && !(s.notices_owed || {})[k]) delete h.merges[k];
}

// One routed transition (reducer routeStep, and module.declared's direct converted flips): record the move into the current round
// window where build_state changed or a re-entry was parked, and the re-entry episode where the module left the plan's outside
// for its inside, or was parked to re-enter, or a further signal joined a parked re-entry.
export function recordMove(s, ev, module, kind, body, pr, from, to, pendingBefore, pendingAfter, holds = []) {
  const parked = !pendingBefore && pendingAfter;
  if (from !== to || parked) {
    const w = windowOf(s, ev.at);
    w.moves.push({ at: ev.at, seq: ev.seq, module, from, to, kind, ...(pr != null ? { pr } : {}), ...(parked ? { parked: true } : {}) });
    if (w.moves.length > ROUND_MOVES_CAP) { w.aged += w.moves.length - ROUND_MOVES_CAP; w.moves.splice(0, w.moves.length - ROUND_MOVES_CAP); }
  }
  const h = H(s);
  const ep = h.why[module];
  const entered = OUT_OF_PLAN.has(from) && IN_PLAN.has(to);
  const extra = holds.includes('done-unproven') ? { hold: 'done-unproven' } : {};
  if (parked) {
    h.why[module] = { status: 'pending', from, parked_at: ev.at, round: roundFace(s), entered_at: null, to: null, by: null, causes: [causeOf(kind, body, ev, extra)], more: 0 };
  } else if (pendingBefore && pendingAfter && ep && ep.status === 'pending' && (SIGNAL_KINDS.has(kind) || kind === 'job.opened')) {
    pushCause(ep, causeOf(kind, body, ev, extra)); // a further reason joins the parked re-entry
  }
  if (entered) {
    const cur = h.why[module];
    if (cur && cur.status === 'pending' && pendingBefore) {
      Object.assign(cur, { status: 'entered', entered_at: ev.at, to, by: kind, round: roundFace(s) });
    } else {
      h.why[module] = { status: 'entered', from, parked_at: null, round: roundFace(s), entered_at: ev.at, to, by: kind, causes: [causeOf(kind, body, ev, extra)], more: 0 };
    }
  }
  if (to !== from && (to === 'settled' || to === 'superseded')) answer(s, module, ev.at, to, pr);
}

// A merge (reducer job.merged, the first terminal): its fan-out record, told filled in by notice.arrived.
export function recordMerge(s, j, at) {
  const h = H(s);
  const r = roundFace(s);
  h.merges[String(j.pr)] = { pr: j.pr, module: j.module, kind: j.kind, at, tranche: r ? r.tranche : null, round: r ? r.round : null, told: {}, done_at: null };
  const keys = Object.keys(h.merges);
  if (keys.length > MERGES_CAP) {
    for (const k of keys.sort((a, b) => ms(h.merges[a].at) - ms(h.merges[b].at)).slice(0, keys.length - MERGES_CAP)) delete h.merges[k];
  }
}

// A told user (reducer notice.arrived naming a merge's pr): who was told what, and its state when told. With `answered` (reducer
// notice.answered: its related tests passed, no job), the user is recorded told and answered so, where no answer stands yet.
export function recordTold(s, b, at, stateWhenTold, answered = null) {
  if (b.pr == null) return;
  const h = H(s);
  const k = String(b.pr);
  if (!h.merges[k]) {
    const j = s.jobs[k];
    if (!j || j.state !== 'merged') return; // a notice naming no merge the store knows is not a fan-out
    recordMerge(s, j, j.merged_at || at);
  }
  const m = h.merges[k];
  const it = capped(b.items); const pl = capped(b.places);
  const prev = m.told[b.module];
  if (prev && answered) { if (!prev.answered) prev.answered = answered; return; }
  if (prev) { // a second notice to the same user from the same merge: one entry, the lists joined
    prev.items = [...new Set([...prev.items, ...it.list])].slice(0, LIST_CAP);
    prev.places = [...new Set([...prev.places, ...pl.list])].slice(0, LIST_CAP);
    return;
  }
  m.told[b.module] = { at, provider: b.provider ?? null, items: it.list, items_n: it.n, places: pl.list, places_n: pl.n, state: stateWhenTold ?? null, answered };
}

export function recordNotifyDone(s, pr, at) {
  const m = H(s).merges[String(pr)];
  if (m && !m.done_at) m.done_at = at;
}

// A user module's answer to every notice told to it before `at`: a pass, a nothing-to-change close, settling, superseded.
export function answer(s, module, at, by, pr = null) {
  for (const m of Object.values(H(s).merges)) {
    const t = m.told[module];
    if (t && !t.answered && ms(at) > ms(t.at)) t.answered = { at, by, ...(pr != null ? { pr } : {}) };
  }
}

// --- the three answers (pure views over s.history; nothing stored) ---

const kept = (h) => h.rounds.map((w) => ({ tranche: w.tranche, round: w.round, since: w.since }));

export function why(s, { module = null } = {}) {
  if (!module) return { module: null, declared: false, why: 'no module named' };
  const m = s.modules[module];
  const h = s.history || initialHistory();
  const ep = h.why[module] || null;
  return {
    module,
    declared: !!m,
    build_state: m ? (m.build_state ?? null) : null,
    reentry_pending: m ? !!m.reentry_pending : null,
    round: s.round ? { tranche: s.round.tranche ?? null, round: s.round.round ?? null } : null,
    reentry: ep ? { ...ep, causes: ep.causes.slice().reverse() } : null, // newest cause first
    retention: `each module's latest re-entry, its newest ${WHY_CAUSES_CAP} causes`,
  };
}

// The moves of the current round (no round named), or of a retained round (round n, in the current tranche unless one is named).
export function moved(s, { round = null, tranche = null, limit = 200 } = {}) {
  const h = s.history || initialHistory();
  const cur = h.rounds[h.rounds.length - 1] || null;
  let w = cur;
  if (round != null) {
    const t = tranche ?? (s.round ? s.round.tranche ?? null : null);
    w = h.rounds.find((x) => x.round === Number(round) && x.tranche === t) || null;
  }
  const n = Math.max(0, Math.min(Number(limit) || 200, ROUND_MOVES_CAP));
  if (!w) return { found: false, round: round != null ? Number(round) : null, tranche, kept: kept(h), why: round != null ? `round ${round} is not in the window (it keeps the current and the previous round)` : 'nothing has moved since the store began' };
  const per = new Map();
  for (const x of w.moves) {
    const p = per.get(x.module) || { module: x.module, from: x.from, to: x.to, moves: 0, kinds: [], last_at: x.at, parked: false };
    p.to = x.to; p.moves++; p.last_at = x.at; if (x.parked) p.parked = true;
    if (!p.kinds.includes(x.kind)) p.kinds.push(x.kind);
    per.set(x.module, p);
  }
  const modules = [...per.values()].sort((a, b) => ms(b.last_at) - ms(a.last_at));
  const moves = w.moves.slice().reverse();
  return {
    found: true, seq: s.seq, tranche: w.tranche, round: w.round, since: w.since, current: w === cur,
    total: moves.length, aged: w.aged, modules, moves: moves.slice(0, n), more: Math.max(0, moves.length - n), kept: kept(h),
  };
}

export function told(s, { pr = null } = {}) {
  if (pr == null || pr === '') return { pr: null, found: false, why: 'no merge named' };
  const h = s.history || initialHistory();
  const m = h.merges[String(pr)];
  if (!m) {
    const j = s.jobs[String(pr)];
    return { pr, found: false, job: j ? { module: j.module, state: j.state, merged_at: j.merged_at || null } : null,
      why: j && j.state === 'merged' ? 'its merge is not in the window (it keeps the merges of the current tranche, and those still owed)' : j ? `pull request ${pr} has not merged (${j.state})` : `the store knows no pull request ${pr}` };
  }
  const users = Object.entries(m.told).map(([module, t]) => ({ module, ...t }));
  return {
    pr: m.pr, found: true, module: m.module, kind: m.kind, at: m.at, tranche: m.tranche, round: m.round,
    owed: !!(s.notices_owed || {})[String(m.pr)], done_at: m.done_at,
    told: users, answered: users.filter((u) => u.answered).length,
  };
}
