// One simulated run (load-bearing-07dec, option B1): a world brought up, then `steps` acts the generator picks from `seed`
// (or a fixed list, for a replay), the clock moved between them, and the eight guarantees checked after every one. And the
// shrinker: the shortest sequence, cut from a failing run, that still breaks the same guarantee.
import { makeWorld } from './world.mjs';
import { actName, nextAct, prng } from './gen.mjs';
import { GUARANTEES, makeChecks } from './checks.mjs';
import { SLUG } from './product.mjs';

// An act is legal now where what it names still exists: a job act needs the job's pull request open and its session alive.
function legal(w, a) {
  if (a.role === 'job' || ['archive'].includes(a.kind)) {
    const j = w.jobs.get(a.args[0]);
    const pr = w.p.gh.getPR(SLUG, a.args[0]);
    return !!j && pr?.state === 'open' && !w.sessions.get(j.session)?.archived;
  }
  if (['merge', 'restart'].includes(a.kind)) return !!w.jobs.get(a.args[0]);
  return true;
}

/**
 * Runs the simulation. Returns { violations: [{g, step, what, detail, act}], acts: the acts run (each with its clock move
 * `dt`, so a replay runs them alike), outcomes: counts of ok/refused/crash, ms, world } (world.cleanup() removes its
 * folders). P4_SIM_PROFILE=1 prints the milliseconds each kind of act and the checks took.
 */
export function simulate({ seed = 1, steps = 100, mix = 1, acts: fixed = null, trace = null, stopOn = null, product = {} } = {}) {
  const t0 = Date.now();
  const w = makeWorld({ trace, product });
  w.bringUp();
  const checks = makeChecks(w);
  const rnd = prng(seed);
  const done = [];
  const violations = [];
  const outcomes = { ok: 0, refused: 0, crash: 0 };
  let last = null;
  const prof = {};
  let stop = false;
  // One step: the clock moved, the act run, the guarantees checked; a command it left owed is stamped with the step, so the
  // facts it made wait on the command's re-run (checks.mjs, guarantee 3).
  const runStep = (a, dt, fn) => {
    w.clock.advance(dt);
    const pre = checks.before();
    const ta = Date.now();
    const res = fn();
    const tb = Date.now();
    const act = { kind: a.kind, role: a.role, args: a.args, repeat: !!a.repeat, dt, ...(a.rerun ? { rerun: true } : {}) };
    done.push(act);
    const step = done.length;
    for (const o of w.owed) if (o.fresh) { o.steps.push(step); o.fresh = false; }
    outcomes[res?.crash ? 'crash' : res?.refused ? 'refused' : 'ok'] += 1;
    if (trace) trace(`${String(step).padStart(4)} ${actName(act)}: ${res?.crash ? `CRASH ${res.crash.message}` : res?.refused ? `refused: ${res.refused.slice(0, 160)}` : 'ok'}${res?.note ? ` — ${res.note}` : ''}`);
    const found = checks.after(act, res, step, pre);
    if (process.env.P4_SIM_PROFILE) { const k = a.kind; (prof[k] ||= [0, 0]); prof[k][0] += tb - ta; prof[k][1] += 1; prof.checks = (prof.checks || 0) + Date.now() - tb; }
    for (const x of found) { violations.push({ ...x, act: actName(act) }); if (trace) trace(`       G${x.g} ${x.what}${x.detail ? ` [${x.detail}]` : ''}`); }
    if (stopOn != null && found.some((x) => x.g === stopOn)) stop = true;
  };
  // A role whose command failed because the store did not record its fact runs the same command again once the store answers
  // (build-plan redesign decision 6), before anything else it does: each such re-run is a step of its own (`rerun`), made
  // afresh on a replay rather than replayed.
  const rerunOwed = () => {
    if (w.store.o.outage) return;
    for (const o of [...w.owed]) {
      if (stop || !w.owed.includes(o)) continue;
      if (w.oweGone(o)) { w.owed.splice(w.owed.indexOf(o), 1); continue; }
      if (!w.oweReady(o)) continue;
      runStep({ kind: 'rerun', role: o.job ? 'job' : o.kind === 'stop' ? 'owner' : 'arch', args: [o.id], rerun: true }, 0, () => {
        const r = o.run();
        if (w.owed.includes(o)) w.owed.splice(w.owed.indexOf(o), 1); // done, or refused for another reason: not owed again
        return r;
      });
    }
  };
  const n = fixed ? fixed.length : steps;
  for (let i = 0; i < n && !stop; i++) {
    rerunOwed();
    if (stop) break;
    const a = fixed ? fixed[i] : nextAct(w, rnd, last, { mix });
    if (fixed && (a.rerun || !legal(w, a))) continue;
    // the clock moves 0 to 4 minutes between acts (0 now and then: two acts within one minute)
    const dt = fixed ? (a.dt ?? 1) : (rnd() < 0.2 ? 0 : 1 + Math.floor(rnd() * 4));
    runStep(a, dt, () => w.acts[a.kind](...a.args));
    last = a;
  }
  if (!stop) rerunOwed();
  if (process.env.P4_SIM_PROFILE) console.error(JSON.stringify(prof));
  return { seed, violations, acts: done, outcomes, ms: Date.now() - t0, world: w };
}

/** The violations by guarantee: g -> { count, first: the first violation }. */
export function summary(violations) {
  const out = {};
  for (const x of violations) {
    const s = (out[x.g] ||= { name: GUARANTEES[x.g] || 'crash (an act threw, not a refusal)', count: 0, first: x, kinds: new Map() });
    s.count += 1;
    const kind = kindOf(x);
    s.kinds.set(kind, (s.kinds.get(kind) || 0) + 1);
  }
  return out;
}

// A violation's kind: its words with the module names and numbers taken out, so a replay that breaks the guarantee the same
// way matches though the pull request numbers moved.
export const kindOf = (x) => `G${x.g} ${x.what.replace(/\b\d+\b/g, 'N').replace(/\b(clock|dates|orders|stock|report|audit)\b/g, 'M').replace(/\(.*$/, '')}`;

/**
 * The shortest sequence found that still breaks guarantee `g` the same way as its first violation: the run cut there, then
 * acts taken out (halves, then quarters, down to one at a time) while it still breaks. Each try is a full replay; `budget`
 * (tries) and `seconds` bound the search.
 */
export function shrink(acts, g, { budget = 60, seconds = 120 } = {}) {
  const t0 = Date.now();
  const run = (list) => { const r = simulate({ acts: list, stopOn: g }); r.world.cleanup(); return r; };
  const first = run(acts);
  const target = first.violations.find((x) => x.g === g);
  if (!target) return null;
  const same = (r) => r.violations.some((x) => kindOf(x) === kindOf(target));
  let cur = first.acts;
  let tries = 0;
  const more = () => tries < budget && Date.now() - t0 < seconds * 1000;
  for (let size = Math.max(1, Math.floor(cur.length / 2)); size >= 1 && more(); size = Math.floor(size / 2)) {
    for (let i = 0; i + size <= cur.length && more();) {
      tries += 1;
      const r = run([...cur.slice(0, i), ...cur.slice(i + size)]);
      if (same(r)) cur = r.acts; else i += size;
    }
  }
  return { acts: cur, target, tries };
}
export { actName };
