// The simulator's generator: a small deterministic PRNG (mulberry32) and the choice of each step's act among those a role
// could legally attempt now (load-bearing-07dec, option B1). The tool may refuse an act (a merge not ready, a ready with no
// pass, a job handed out while stopped); a refusal is an outcome the checks read, not a fault. What is generated is what the
// roles do: ARCH hands out, merges (notify and the refill in the same turn), opens rounds, reconciles, restarts a job whose
// session went; a job works (sometimes changing its item's stated type, which tells its users), tests (pass or fail), marks
// ready, records a block or its end, answers a notice; the owner sets and lifts the stop; the store has outages; any act may
// be run twice; a session may be archived mid-job.
import { MODULES, USES, blocksOf, jobPRs, moduleOf } from './product.mjs';

/** mulberry32: a 32-bit seed to a function giving numbers in [0, 1), the same sequence for the same seed. */
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];

// One weighted choice among [weight, act] pairs.
function weighted(rnd, choices) {
  const total = choices.reduce((t, [wt]) => t + wt, 0);
  let x = rnd() * total;
  for (const [wt, a] of choices) { x -= wt; if (x < 0) return a; }
  return choices[choices.length - 1][1];
}

/**
 * The next act: { kind, args, role } — `kind` names an act of world.mjs. `last` is the previous act, which may be repeated
 * as it was (a command run twice). `mix` scales the fault acts (outages, archives, repeats, stops): 0 turns them off.
 */
export function nextAct(w, rnd, last, { mix = 1 } = {}) {
  const gh = w.p.gh;
  const open = jobPRs(gh).filter((x) => x.state === 'open' && w.jobs.get(x.number));
  const gone = (pr) => !!w.sessions.get(w.jobs.get(pr.number).session)?.archived;
  const live = open.filter((pr) => !gone(pr));
  const dead = open.filter(gone);
  // What each live job would do next, if anything (a job that is ready, its pass standing, waits for ARCH's merge).
  const jobActs = (pr) => {
    const n = pr.number;
    const m = moduleOf(pr);
    const b = blocksOf(gh, n);
    const blocked = !!b.rec?.blocked && !b.rec?.unblocked;
    const all = [
      [2, act('work', 'job', [n, { change: rnd() < 0.35 && w.USERS[m].length > 0 }])],
      [2, act('test', 'job', [n, { pass: true }])],
      [0.6, act('test', 'job', [n, { pass: false }])],
      [1.5, act('ready', 'job', [n])],
    ];
    if (USES[m].length && !blocked) all.push([0.4, act('block', 'job', [n, pick(rnd, USES[m])])]);
    if (blocked) all.push([0.6, act('unblock', 'job', [n])]);
    if (Number(b.job?.notice_seq) > 0) all.push([1, act('noticeNothing', 'job', [n])]);
    if (b.job?.kind === 'told') all.push([0.5, act('closeNothing', 'job', [n])]);
    return all;
  };
  // A job's life (design part 2 section 3): work, test, ready; answer a notice; now and then stopped by a provider's flaw.
  const lifeAct = (pr) => {
    const n = pr.number;
    const m = moduleOf(pr);
    const b = blocksOf(gh, n);
    if (b.rec?.blocked && !b.rec?.unblocked) return rnd() < 0.3 ? act('unblock', 'job', [n]) : null;
    if (USES[m].length && rnd() < 0.06) return act('block', 'job', [n, pick(rnd, USES[m])]);
    const unanswered = Number(b.job?.notice_seq) > Math.max(Number(b.test?.notice_seq) || 0, Number(b.rec?.notice_needs_no_change?.notice_seq) || 0);
    if (unanswered) return rnd() < 0.5 ? act('noticeNothing', 'job', [n]) : (b.job?.kind === 'told' && rnd() < 0.3 ? act('closeNothing', 'job', [n]) : act('work', 'job', [n, { change: false }]));
    if (pr.head.sha === w.jobs.get(n).startHead) return act('work', 'job', [n, { change: rnd() < 0.35 && w.USERS[m].length > 0 }]);
    if (!b.test || b.test.commit !== pr.head.sha) return act('test', 'job', [n, { pass: rnd() < 0.8 }]);
    if (b.test.result !== 'pass') return act('work', 'job', [n, { change: false }]);
    if (pr.draft) return act('ready', 'job', [n]);
    return rnd() < 0.05 ? act('work', 'job', [n, { change: false }]) : null;
  };
  const act = (kind, role, args = []) => ({ kind, role, args });
  const busy = live.map((pr) => ({ pr, act: lifeAct(pr) })).filter((x) => x.act);
  // first who acts and how (so the fault acts keep their share however many jobs are open), then the act itself
  const cats = [[2, 'handout'], [0.8, 'round'], [0.3, 'reconcile'], [0.15, 'sessions'], [0.4, 'develop']];
  if (live.length) cats.push([busy.length ? 5 : 0.5, 'job'], [0.15 * mix, 'archive']);
  if (open.length) cats.push([open.some((pr) => !pr.draft) ? 3 : 0.3, 'merge']);
  if (dead.length) cats.push([1.5, 'restart']);
  if (w.toPlace.length) cats.push([1.5, 'place']);
  cats.push([w.truth.stopped ? 1 : 0.2 * mix, 'stop']);
  cats.push([w.store.o.outage ? 3 : 0.45 * mix, 'outage']);
  if (last && last.kind !== 'outage' && last.kind !== 'archive') cats.push([0.6 * mix, 'repeat']);
  const cat = weighted(rnd, cats);
  switch (cat) {
    case 'job': {
      // one time in five any act a job may take, on any live job; else the next thing a busy job's life asks
      if (rnd() < 0.2 || !busy.length) return weighted(rnd, jobActs(pick(rnd, live)));
      return pick(rnd, busy).act;
    }
    // ARCH merges what the panel shows ready to merge, or else any job marked ready (and now and then a draft)
    case 'merge': {
      const q = w.store.o.outage ? null : w.store.call(null, `/p/${w.p.PRODUCT}/merge-queue`);
      const merges = (q?.ready || []).filter((r) => r.verdict === 'merges' && open.some((pr) => pr.number === r.pr));
      if (merges.length && rnd() < 0.6) return act('merge', 'arch', [pick(rnd, merges).pr]);
      return act('merge', 'arch', [weighted(rnd, open.map((pr) => [pr.draft ? 0.2 : 2.5, pr.number]))]);
    }
    case 'restart': return act('restart', 'arch', [pick(rnd, dead).number]);
    case 'archive': return act('archive', 'harness', [pick(rnd, live).number]);
    case 'place': return act('place', 'arch');
    // ARCH adds a requirement only to a module with no job open (its job would have to merge the change in by hand)
    case 'develop': { const free = MODULES.filter((m) => !open.some((pr) => moduleOf(pr) === m)); return free.length ? act('develop', 'arch', [pick(rnd, free)]) : act('round', 'arch'); }
    case 'stop': return act('stop', 'owner', [!w.truth.stopped]);
    case 'outage': return act('outage', 'store', [w.store.o.outage ? null : pick(rnd, ['down', '5xx', '429', 'write5xx'])]);
    case 'repeat': return { ...last, repeat: true };
    default: return act(cat, 'arch');
  }
}

/** A readable name for an act, for the trace and the shortest failing sequence. */
export const actName = (a) => `${a.repeat ? 'again: ' : ''}${a.role} ${a.kind}${a.args.length ? ` ${a.args.map((x) => (typeof x === 'object' && x ? JSON.stringify(x) : String(x))).join(' ')}` : ''}`;
