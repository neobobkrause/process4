// The simulator's world (load-bearing-07dec, option B1): the product and its GitHub (product.mjs), the store (store.mjs), one
// clock, and the sessions that act — ARCH, the owner, and one session for each job, each with its own checkout, its own
// outage spool (spool.mjs keeps one per machine: P4_SPOOL_DIR is set to the acting session's folder) and its own pace file.
// Each act calls the REAL command functions with a context as the tool's own tests make one (helpers.mjs ctxFor): next-job,
// branch, open, push (with --blocked, --unblocked, --notice-nothing), test (its runner the only stand-in: the module's tests
// pass or fail as the act says), ready, close, merge, notify, round-done and round open, reconcile, sessions, state write stop.
// A refusal (the tool's Fail) is an outcome; any other throw is a crash, which the checks report.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as cmd from '../../lib/commands.mjs';
import { charterSetCmd, sessionsCmd } from '../../lib/charter.mjs';
import { importState, reconcileState } from '../../lib/migrate.mjs';
import { notifyCmd } from '../../lib/notify.mjs';
import { JOB } from '../../lib/round.mjs';
import { testCmd } from '../../lib/testrun.mjs';
import { Fail, git, parseArgs } from '../../lib/util.mjs';
import { commit } from '../helpers.mjs';
import { MODULES, PRODUCT, SLUG, TRANCHE, USES, codeOf, makeClock, makeProduct, reqText } from './product.mjs';
import { simStore } from './store.mjs';

const ENV = ['P4_SPOOL_DIR', 'CLAUDE_CODE_REMOTE_SESSION_ID', 'P4_ROLE'];
// The users of each module (the reverse of USES): who a change of its item tells.
export const USERS = Object.fromEntries(MODULES.map((m) => [m, MODULES.filter((u) => USES[u].includes(m))]));

/**
 * The world for one run. `trace` (optional) receives one line per act; `product` passes makeProduct's options (which
 * modules start converted, how many requirements each has unmet). Bring-up is as a product's: `state import` from GitHub
 * into the empty store, the owner's charter (ordinary: every kind of work), and ARCH's first `round open --tranche t1`.
 */
export function makeWorld({ trace = null, product = {} } = {}) {
  // every folder the world makes is under one of its own, removed by cleanup()
  const home = mkdtempSync(join(tmpdir(), 'p4-sim-'));
  const tmp = (x) => mkdtempSync(join(home, `${x}-`));
  const clock = makeClock();
  const p = makeProduct({ clock, home, ...product });
  const store = simStore({ clock, product: PRODUCT });
  const sessions = new Map();
  let made = 0;
  // jobs: pull request -> its module, branch and sessions; placed: the flaws ARCH placed (toPlace: those it holds still);
  // truth.stopped: the owner's stop as the owner last set it (the ground guarantee 5 reads)
  const w = { clock, p, store, sessions, jobs: new Map(), placed: [], toPlace: [], truth: { stopped: false } };

  // A session: its id (a harness id's form, session_ and 20 characters), role, checkout, spool and pace file.
  function session(role, { root = null, title = '' } = {}) {
    made += 1;
    const id = `session_${role.replace(/[^a-z]/g, '')}${String(made).padStart(20 - role.replace(/[^a-z]/g, '').length, '0')}`;
    const s = { id, role, title, root, started: clock.iso(), spool: tmp('spool'), paceFile: join(tmp('pace'), 'pace.json'), kindsFile: join(tmp('kinds'), 'kinds.json'), archived: false, out: [] };
    sessions.set(id, s);
    return s;
  }
  w.arch = session('arch', { root: p.root, title: `${PRODUCT} ARCH #1` });
  w.owner = session('root', { root: p.root, title: `${PRODUCT} ROOT #1` });

  const ctxOf = (s) => ({
    root: s.root, slug: SLUG, gh: p.gh, role: s.role === 'root' ? 'root' : s.role,
    log: (x) => s.out.push(String(x)), wait: (ms) => { clock.ms += ms; }, nowMs: () => clock.ms,
    paceFile: s.paceFile, kindsFile: s.kindsFile, serviceCall: store.call,
  });

  // Runs `fn(ctx)` as session `s`: its spool and session id in the environment the tool reads them from. Returns the outcome:
  // { ok, code, out } or { refused: message, out } or { crash: error, out }.
  // `branch`: a job session's checkout is brought to that branch's tip first.
  function as(s, fn, branch = null) {
    const was = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
    process.env.P4_SPOOL_DIR = s.spool;
    process.env.CLAUDE_CODE_REMOTE_SESSION_ID = s.id;
    process.env.P4_ROLE = s.role;
    s.out = [];
    try {
      if (branch) checkoutFor(s, branch);
      // never run a command outside the simulated product (a null root would run git in the process's own folder)
      if (!s.root || !s.root.startsWith(tmpdir())) throw new Error(`the session ${s.id} has no checkout of the product`);
      const code = fn(ctxOf(s));
      return { ok: true, code, out: s.out.join('\n') };
    } catch (e) {
      if (e instanceof Fail) return { refused: e.message, out: s.out.join('\n') };
      return { crash: e, out: s.out.join('\n') };
    } finally {
      for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      p.sync();
      if (branch && s.root) s.head = git(['rev-parse', 'HEAD'], { cwd: s.root, allowFail: true }).stdout?.trim();
    }
  }
  w.as = as;

  // A job session's checkout: a clone of origin at the job's branch, brought to the branch's tip before each act (a session
  // pulls what ARCH's `open` pushed at a restart; nothing it made is lost, as it commits and pushes in one act).
  function checkoutFor(s, branch) {
    const tip = p.tipOf(branch);
    if (s.root && s.branch === branch && s.head === tip && !git(['status', '--porcelain'], { cwd: s.root })) return;
    if (!s.root) {
      s.root = join(tmp('job'), 'co');
      git(['clone', '-q', '-b', 'main', p.origin, s.root]);
      for (const [k, v] of [['user.email', 'job@example.com'], ['user.name', 'Job'], ['commit.gpgsign', 'false']]) git(['config', k, v], { cwd: s.root });
    }
    git(['fetch', '-q', 'origin', `refs/heads/${branch}`], { cwd: s.root });
    git(['checkout', '-q', '-B', branch, 'FETCH_HEAD'], { cwd: s.root });
    git(['reset', '-q', '--hard', 'FETCH_HEAD'], { cwd: s.root });
    git(['clean', '-qfd'], { cwd: s.root });
    s.branch = branch;
    s.head = tip;
  }

  // ARCH passes the harness's session listing in (`sessions --from`): every job session, live or archived, so the store
  // links a live one to its job by name and frees the slot of one archived (design part 2 section 2; charter.mjs sessionsCmd).
  function listing() {
    const file = join(tmp('listing'), 'sessions.json');
    const list = [...sessions.values()].filter((s) => s.role === 'job').map((s) => ({ id: s.id, title: s.title, role: 'job', ...(s.archived ? { archived: true } : {}) }));
    writeFileSync(file, JSON.stringify(list));
    return as(w.arch, (ctx) => sessionsCmd(ctx, { from: file }));
  }

  // A new session for the job of pull request `n` (its first, or one ARCH restarts it with).
  function startJob(n, branch) {
    const [, module, num] = branch.match(JOB);
    const s = session('job', { title: `${PRODUCT} ${module} #${num}` });
    const was = w.jobs.get(n);
    w.jobs.set(n, { pr: n, module, branch, session: s.id, sessions: [...(was?.sessions || []), s.id], startHead: was?.startHead ?? p.tipOf(branch) });
    return s;
  }

  const prOf = (n) => p.gh.getPR(SLUG, n);
  // ARCH places a flaw against a module: the waiting-work record read (state read), the entry added, written back (state
  // write). Where the store cannot be read, the flaw waits with ARCH (w.toPlace) and is placed by a later act.
  function place(module, entry) {
    const r = as(w.arch, (ctx) => cmd.stateRead(ctx, ['waiting-work'], { _: [] }));
    if (!r.ok) { w.toPlace.push({ module, entry }); return r; }
    const lines = r.out.split('\n');
    const data = JSON.parse(lines.slice(lines.indexOf('== waiting-work') + 1).join('\n').split('\n\n')[0] || '{}');
    const file = join(tmp('ww'), 'waiting.json');
    writeFileSync(file, JSON.stringify({ ...data, work: [...(data.work || []), { ref: `${module} flaw ${w.placed.length + 1}`, module, ...entry }] }));
    const wr = as(w.arch, (ctx) => cmd.stateWrite(ctx, 'waiting-work', { _: [], from: file }));
    if (wr.ok) w.placed.push({ module, ...entry, at: clock.iso() }); else w.toPlace.push({ module, entry });
    return wr;
  }
  const jobSession = (n) => sessions.get(w.jobs.get(n)?.session);

  // The acts. Each returns { what, ...outcome }; the generator picks only acts a role could attempt (gen.mjs).
  const acts = {
    // ARCH hands out the next job (next-job), then makes its branch and opens it (branch, open), or, for a job ready again
    // after its block, opens it again; the job's session is started and ARCH passes the listing in (design part 2 section 3).
    handout() {
      const r = as(w.arch, (ctx) => cmd.nextJob(ctx));
      const module = r.out?.match(/^module: (\S+)/m)?.[1];
      const branch = r.out?.match(/^branch: (\S+)/m)?.[1];
      if (!r.ok || !module || !branch) return { what: 'next-job', ...r };
      const again = /its job is ready again/.test(r.out);
      const o = again ? as(w.arch, (ctx) => cmd.open(ctx, { _: [], branch }))
        : as(w.arch, (ctx) => { cmd.branch(ctx, branch); return cmd.open(ctx, { _: [], module }); });
      const pr = p.gh.prForBranch(SLUG, branch);
      // a job ready again starts a new session (the blocked one pushed and stopped: design part 2 section 3)
      if (pr) { const old = jobSession(pr.number); if (old) old.archived = true; startJob(pr.number, branch); listing(); }
      return { what: again ? `next-job ${module} (ready again)` : `next-job ${module}`, handed: module, again, note: `${module}${again ? ' again' : ''}${pr ? ` (${pr.number})` : ''}`, ...o, out: `${r.out}\n${o.out}` };
    },
    // The job does its work and pushes: its requirements marked met and its code changed (running code, so its tests are
    // needed); with `change`, its item's stated type flipped, a change of domain or range that tells its users (section 7).
    work(n, { change = false } = {}) {
      const j = w.jobs.get(n); const s = jobSession(n);
      return as(s, (ctx) => {
        const md = git(['show', `HEAD:process/modules/${j.module}.md`], { cwd: s.root });
        const reqs = [...md.matchAll(/^- \*\*R\d+\*\* \[(met|not yet met)\]/gm)].map(() => true);
        const src = git(['show', `HEAD:src/${j.module}/index.mjs`], { cwd: s.root });
        const rev = Number(src.match(/export const rev = (\d+)/)?.[1] || 0) + 1;
        const type = /@returns \{string\}/.test(src) !== change ? 'string' : 'number';
        commit(s.root, { [`src/${j.module}/index.mjs`]: codeOf(j.module, { type, rev }), [`process/modules/${j.module}.md`]: reqText(j.module, reqs) }, `${j.module}: work ${rev}`);
        return cmd.push(ctx, parseArgs([]));
      }, j.branch);
    },
    // The job runs its tests by the tool; they pass or fail as the act says (the runner is the only stand-in).
    test(n, { pass = true } = {}) {
      const j = w.jobs.get(n); const s = jobSession(n);
      const runner = (cwd, scope) => scope.modules.map((m) => ({ name: m.name, ok: pass, passed: pass ? 1 : 0, failed: pass ? 0 : 1, code: pass ? 0 : 1, check: { code: 0, out: '' }, out: '' }));
      return as(s, (ctx) => testCmd(ctx, n, { runner }), j.branch);
    },
    ready(n) { const j = w.jobs.get(n); return as(jobSession(n), (ctx) => cmd.ready(ctx, n), j.branch); },
    // A job stopped by another module's flaw records itself blocked (push --blocked), and ARCH places the flaw against that
    // module as waiting work (state write waiting-work), so its next job takes it (design part 2 section 3).
    block(n, by) {
      const j = w.jobs.get(n);
      const r = as(jobSession(n), (ctx) => cmd.push(ctx, parseArgs(['--blocked', by, `${by} must change first`])), j.branch);
      if (!r.ok) return r;
      const pl = place(by, { kind: 'flaw', from: j.module, words: `a flaw ${j.module}'s job ${n} found at ${clock.iso()}` });
      return { ...r, placed: pl, out: `${r.out}\n${pl.out}`, ...(pl.crash ? { crash: pl.crash } : {}) };
    },
    unblock(n) { const j = w.jobs.get(n); return as(jobSession(n), (ctx) => cmd.push(ctx, parseArgs(['--unblocked', 'ARCH: go on'])), j.branch); },
    noticeNothing(n) { const j = w.jobs.get(n); return as(jobSession(n), (ctx) => cmd.push(ctx, parseArgs(['--notice-nothing', 'the notice changes nothing here'])), j.branch); },
    closeNothing(n) { const j = w.jobs.get(n); return as(jobSession(n), (ctx) => cmd.close(ctx, n, { 'nothing-to-change': 'nothing to change' }), j.branch); },
    // ARCH's merge turn (design part 2 section 3, steps 7-8): merge; where it merged, the notice (notify) and the slot refilled
    // in the same turn (next-job and open).
    merge(n) {
      const r = as(w.arch, (ctx) => cmd.merge(ctx, n));
      if (!prOf(n)?.merged_at || !/merged pull request/.test(r.out || '')) return { what: `merge ${n}`, note: (r.out || '').match(/not merged: [^(]*/)?.[0], ...r };
      const nt = as(w.arch, (ctx) => notifyCmd(ctx, n));
      const h = acts.handout();
      const note = ['merged', ...(nt.out || '').split('\n').filter((l) => /^waiting work:|^message the job|Nobody is told|not told|left untold/.test(l)), h.handed ? `refill: ${h.handed}` : ''].filter(Boolean).join('; ');
      return { what: `merge ${n}`, ...r, merged: n, notify: nt, refill: h, note, out: [r.out, nt.out, h.out].join('\n'), ...(nt.crash ? { crash: nt.crash } : {}), ...(h.crash ? { crash: h.crash } : {}) };
    },
    // ARCH asks whether the round's jobs are done, and opens the next round where they are (design part 2 section 4).
    round() {
      const r = as(w.arch, (ctx) => cmd.roundDoneCmd(ctx));
      if (!r.ok || !/^done/m.test(r.out)) return { what: 'round-done', ...r };
      const o = as(w.arch, (ctx) => cmd.roundOpenCmd(ctx, {}));
      return { what: 'round open', opened: o.ok && /opened /.test(o.out), done: r.out, ...o, out: `${r.out}\n${o.out}` };
    },
    reconcile() { return as(w.arch, (ctx) => reconcileState(ctx)); },
    sessions() { return listing(); },
    // A job's session is archived mid-job (its container gone, and its spool with it); ARCH's next listing says so.
    archive(n) { const s = jobSession(n); s.archived = true; return { what: `archive ${s.id}`, ...listing() }; },
    // ARCH restarts a job whose session was archived: `open` hands the new session its text (and brings the branch onto its base).
    restart(n) {
      const j = w.jobs.get(n);
      const r = as(w.arch, (ctx) => cmd.open(ctx, { _: [], branch: j.branch }));
      if (r.ok) { startJob(n, j.branch); listing(); }
      return r;
    },
    // A new requirement lands on the tranche branch for a module (ARCH's development work, merged): the tool learns of it from
    // the facts at next-job (round.mjs storeSignals). Made in GitHub's own clone, as a merged pull request would be.
    develop(module) {
      const hub = p.hub;
      git(['fetch', '-q', 'origin'], { cwd: hub });
      git(['checkout', '-q', '-B', TRANCHE, `origin/${TRANCHE}`], { cwd: hub });
      const md = git(['show', `HEAD:process/modules/${module}.md`], { cwd: hub });
      const reqs = [...md.matchAll(/^- \*\*R\d+\*\* \[(met|not yet met)\]/gm)].map((m) => m[1] === 'met');
      commit(hub, { [`process/modules/${module}.md`]: reqText(module, [...reqs, false]) }, `ARCH: a new requirement for ${module}`);
      git(['push', '-q', 'origin', `HEAD:refs/heads/${TRANCHE}`], { cwd: hub });
      return { ok: true, what: `develop ${module}` };
    },
    // The owner's stop set or lifted (the stop record, written as `state write stop` writes it; design part 6 section 7).
    stop(on) {
      const file = join(tmp('stop'), 'stop.json');
      writeFileSync(file, JSON.stringify(on ? { stopped: true, words: 'stop: the owner', since: clock.iso(), by: 'the owner' } : { stopped: false }));
      const r = as(w.owner, (ctx) => cmd.stateWrite(ctx, 'stop', { _: [], from: file }));
      if (r.ok) w.truth.stopped = on;
      return r;
    },
    // ARCH places the flaws it holds (those a store outage kept it from placing).
    place() {
      const list = w.toPlace.splice(0);
      const rs = list.map((x) => place(x.module, x.entry));
      return { what: 'place', ok: rs.every((r) => r.ok), ...(rs.find((r) => r.crash) || {}), out: rs.map((r) => r.out).join('\n') };
    },
    outage(mode) { store.o.outage = mode; return { ok: true, what: mode ? `outage ${mode}` : 'outage ends' }; },
  };
  w.acts = acts;

  // Bring-up.
  w.bringUp = () => {
    const out = [];
    for (const [what, fn] of [['import', (ctx) => importState(ctx, {})], ['charter', (ctx) => charterSetCmd(ctx, { kind: 'ordinary', words: 'the default purpose' })],
      ['round open', (ctx) => cmd.roundOpenCmd(ctx, { tranche: 't1' })]]) {
      const r = as(w.arch, fn);
      if (!r.ok) throw new Error(`bring-up ${what} failed: ${r.refused || r.crash?.stack}`);
      out.push(r.out);
    }
    if (trace) trace(out.join('\n'));
  };
  w.cleanup = () => { rmSync(home, { recursive: true, force: true }); p.cleanup(); };
  w.USERS = USERS;
  return w;
}
