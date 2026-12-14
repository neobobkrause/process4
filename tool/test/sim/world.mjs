// The simulator's world (load-bearing-07dec, option B1): the product and its GitHub (product.mjs), the store (store.mjs), one
// clock, and the sessions that act — ARCH, the owner, and one session for each job, each with its own checkout and pace file.
// A command whose fact the store did not record fails (build-plan redesign decision 6); the role runs the same command again
// once the store answers: the world keeps each such command owed (w.owed), and simulate.mjs runs it as the role's next act.
// Each act calls the REAL command functions with a context as the tool's own tests make one (helpers.mjs ctxFor): next-job,
// branch, open, push (with --blocked, --unblocked, --notice-nothing), test (its runner the only stand-in: the module's tests
// pass or fail as the act says), ready, close, merge, notify, round-done and round open, reconcile, sessions, state write stop.
// A refusal (the tool's Fail) is an outcome; any other throw is a crash, which the checks report.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as cmd from '../../lib/commands.mjs';
import { sessionsCmd } from '../../lib/charter.mjs';
import { importState } from '../../lib/migrate.mjs';
import { notifyCmd, notifySweepCmd } from '../../lib/notify.mjs';
import { JOB } from '../../lib/round.mjs';
import { testCmd } from '../../lib/testrun.mjs';
import { Fail, git, parseArgs } from '../../lib/util.mjs';
import { commit } from '../helpers.mjs';
import { MODULES, PRODUCT, SLUG, TRANCHE, USES, codeOf, makeClock, makeProduct, reqText } from './product.mjs';
import { simStore } from './store.mjs';

const ENV = ['CLAUDE_CODE_REMOTE_SESSION_ID', 'P4_ROLE'];
// The users of each module (the reverse of USES): who a change of its item tells.
export const USERS = Object.fromEntries(MODULES.map((m) => [m, MODULES.filter((u) => USES[u].includes(m))]));

/**
 * The world for one run. `trace` (optional) receives one line per act; `product` passes makeProduct's options (which
 * modules start converted, how many requirements each has unmet). Bring-up is as a product's: `state import` from GitHub
 * into the empty store and ARCH's first `round open --tranche t1`. No purpose is set, so the default purpose stands
 * (design part 2 §3; X1 of the 9 Dec review: a store with no charter hands out ordinary work, it does not hold).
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
  // owed: the commands that failed for want of the store, each { id, kind, pr, job, run, steps } (run: the same command again)
  const w = { clock, p, store, sessions, jobs: new Map(), placed: [], toPlace: [], truth: { stopped: false }, owed: [] };

  // A session: its id (a harness id's form, session_ and 20 characters), role, checkout and pace file.
  function session(role, { root = null, title = '' } = {}) {
    made += 1;
    const id = `session_${role.replace(/[^a-z]/g, '')}${String(made).padStart(20 - role.replace(/[^a-z]/g, '').length, '0')}`;
    const s = { id, role, title, root, started: clock.iso(), paceFile: join(tmp('pace'), 'pace.json'), kindsFile: join(tmp('kinds'), 'kinds.json'), archived: false, out: [] };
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

  // Runs `fn(ctx)` as session `s`: its session id in the environment the tool reads it from. Returns the outcome:
  // { ok, code, out } or { refused: message, out } or { crash: error, out }.
  // `branch`: a job session's checkout is brought to that branch's tip first. `owe`: where the command fails because the store
  // did not record its fact (decision 6), the command the role runs again once the store answers ({ id, kind, pr, job, run }).
  function as(s, fn, branch = null, owe = null) {
    const was = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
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
      if (e instanceof Fail) { if (e.notRecorded && owe) owes(owe); return { refused: e.message, notRecorded: !!e.notRecorded, out: s.out.join('\n') }; }
      return { crash: e, out: s.out.join('\n') };
    } finally {
      for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      p.sync();
      if (branch && s.root) s.head = git(['rev-parse', 'HEAD'], { cwd: s.root, allowFail: true }).stdout?.trim();
    }
  }
  w.as = as;
  // A command owed: one entry for each (the newest of an id stands in for an older), keeping the steps whose facts wait on it.
  function owes(o) {
    const i = w.owed.findIndex((x) => x.id === o.id);
    const entry = { ...o, steps: i >= 0 ? w.owed[i].steps : [], fresh: true };
    if (i >= 0) w.owed.splice(i, 1, entry); else w.owed.push(entry);
  }
  // Whether an owed command can be run now (the store answers, checked by the caller): a job's by its current session, while
  // it is alive (a restarted session takes the job's owed command over), and while the job's pull request is open.
  // A close the store did not record is run again on the closed pull request (close's re-run records the close: decision 6).
  const closedOwn = (o) => o.kind === 'closeNothing' && prOf(o.pr)?.state === 'closed' && !prOf(o.pr)?.merged_at;
  w.oweReady = (o) => !o.job || ((prOf(o.pr)?.state === 'open' || closedOwn(o)) && !jobSession(o.pr)?.archived);
  w.oweGone = (o) => o.job && prOf(o.pr)?.state !== 'open' && !closedOwn(o);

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
    return as(w.arch, (ctx) => sessionsCmd(ctx, { from: file }), null, { id: 'sessions', kind: 'sessions', run: () => listing() });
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
  // ARCH runs `open --module` again where the store did not record the opening (decision 6).
  const reopen = (module, owe) => ({ what: `open ${module}`, ...as(w.arch, (ctx) => cmd.open(ctx, { _: [], module }), null, owe) });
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
  const jobOwe = (kind, n, run) => ({ id: `${kind} ${n}`, kind, pr: n, job: true, run });

  // The acts. Each returns { what, ...outcome }; the generator picks only acts a role could attempt (gen.mjs).
  const acts = {
    // ARCH hands out the next job (next-job), then makes its branch and opens it (branch, open), or, for a job ready again
    // after its block, opens it again; the job's session is started and ARCH passes the listing in (design part 2 section 3).
    handout() {
      const r = as(w.arch, (ctx) => cmd.nextJob(ctx), null, { id: 'handout', kind: 'handout', run: () => acts.handout() });
      const module = r.out?.match(/^module: (\S+)/m)?.[1];
      const branch = r.out?.match(/^branch: (\S+)/m)?.[1];
      if (!r.ok || !module || !branch) return { what: 'next-job', ...r };
      const again = /its job is ready again/.test(r.out);
      const owe = { id: `open ${module}`, kind: 'open', pr: null, run: () => reopen(module, owe) };
      const o = again ? as(w.arch, (ctx) => cmd.open(ctx, { _: [], branch }))
        : as(w.arch, (ctx) => { cmd.branch(ctx, branch); return cmd.open(ctx, { _: [], module }); }, null, owe);
      const pr = p.gh.prForBranch(SLUG, branch);
      for (const x of w.owed) if (x.id === owe.id && pr) x.pr = pr.number;
      // a job ready again starts a new session (the blocked one pushed and stopped: design part 2 section 3)
      if (pr) { const old = jobSession(pr.number); if (old) old.archived = true; startJob(pr.number, branch); listing(); }
      return { what: again ? `next-job ${module} (ready again)` : `next-job ${module}`, handed: module, again, note: `${module}${again ? ' again' : ''}${pr ? ` (${pr.number})` : ''}`, ...o, out: `${r.out}\n${o.out}` };
    },
    // The job does its work and pushes: its requirements marked met and its code changed (running code, so its tests are
    // needed); with `change`, its item's stated type flipped, a change of domain or range that tells its users (section 7).
    work(n, { change = false } = {}) {
      const j = w.jobs.get(n); const s = jobSession(n);
      // owed: the push alone (the work is committed); run again by the job's session, at the branch's tip
      const owe = { id: `push ${n}`, kind: 'push', pr: n, job: true, run: () => as(jobSession(n), (ctx) => cmd.push(ctx, parseArgs([])), w.jobs.get(n).branch, owe) };
      return as(s, (ctx) => {
        const md = git(['show', `HEAD:process/modules/${j.module}.md`], { cwd: s.root });
        const reqs = [...md.matchAll(/^- \*\*R\d+\*\* \[(met|not yet met)\]/gm)].map(() => true);
        const src = git(['show', `HEAD:src/${j.module}/index.mjs`], { cwd: s.root });
        const rev = Number(src.match(/export const rev = (\d+)/)?.[1] || 0) + 1;
        const type = /@returns \{string\}/.test(src) !== change ? 'string' : 'number';
        commit(s.root, { [`src/${j.module}/index.mjs`]: codeOf(j.module, { type, rev }), [`process/modules/${j.module}.md`]: reqText(j.module, reqs) }, `${j.module}: work ${rev}`);
        return cmd.push(ctx, parseArgs([]));
      }, j.branch, owe);
    },
    // The job runs its tests by the tool; they pass or fail as the act says (the runner is the only stand-in).
    test(n, { pass = true } = {}) {
      const j = w.jobs.get(n); const s = jobSession(n);
      const runner = (cwd, scope) => scope.modules.map((m) => ({ name: m.name, ok: pass, passed: pass ? 1 : 0, failed: pass ? 0 : 1, code: pass ? 0 : 1, check: { code: 0, out: '' }, out: '' }));
      return as(s, (ctx) => testCmd(ctx, n, { runner }), j.branch, { id: `test ${n}`, kind: 'test', pr: n, job: true, run: () => acts.test(n, { pass }) });
    },
    ready(n) { const j = w.jobs.get(n); return as(jobSession(n), (ctx) => cmd.ready(ctx, n), j.branch, jobOwe('ready', n, () => acts.ready(n))); },
    // A job stopped by another module's flaw records itself blocked (push --blocked), and ARCH places the flaw against that
    // module as waiting work (state write waiting-work), so its next job takes it (design part 2 section 3).
    block(n, by) {
      const j = w.jobs.get(n);
      const r = as(jobSession(n), (ctx) => cmd.push(ctx, parseArgs(['--blocked', by, `${by} must change first`])), j.branch, jobOwe('block', n, () => acts.block(n, by)));
      if (!r.ok) return r;
      const pl = place(by, { kind: 'flaw', from: j.module, words: `a flaw ${j.module}'s job ${n} found at ${clock.iso()}` });
      return { ...r, placed: pl, out: `${r.out}\n${pl.out}`, ...(pl.crash ? { crash: pl.crash } : {}) };
    },
    unblock(n) { const j = w.jobs.get(n); return as(jobSession(n), (ctx) => cmd.push(ctx, parseArgs(['--unblocked', 'ARCH: go on'])), j.branch, jobOwe('unblock', n, () => acts.unblock(n))); },
    noticeNothing(n) { const j = w.jobs.get(n); return as(jobSession(n), (ctx) => cmd.push(ctx, parseArgs(['--notice-nothing', 'the notice changes nothing here'])), j.branch, jobOwe('noticeNothing', n, () => acts.noticeNothing(n))); },
    closeNothing(n) { const j = w.jobs.get(n); return as(jobSession(n), (ctx) => cmd.close(ctx, n, { 'nothing-to-change': 'nothing to change' }), j.branch, jobOwe('closeNothing', n, () => acts.closeNothing(n))); },
    // ARCH's merge turn (design part 2 section 3, steps 7-8): merge; where it merged, the notice (notify) and the slot refilled
    // in the same turn (next-job and open). `again`: the turn run again where the store did not record a fact of it (merge
    // finds the pull request merged and records its facts; notify tells again, collapsing on its keys).
    merge(n, { again = false } = {}) {
      const owe = { id: `merge ${n}`, kind: 'merge', pr: n, run: () => acts.merge(n, { again: true }) };
      const r = as(w.arch, (ctx) => cmd.merge(ctx, n), null, owe);
      if (!r.ok || !prOf(n)?.merged_at || !(again || /merged pull request/.test(r.out || ''))) return { what: `merge ${n}`, note: (r.out || '').match(/not merged: [^(]*/)?.[0], ...r };
      let nt = as(w.arch, (ctx) => notifyCmd(ctx, n), null, owe);
      // ARCH acts on notify's last line: the pass that tries the told modules that wait untried (notify --sweep), in the
      // same turn here; not recorded, the turn is owed again, and notify run again says the line again
      if (nt.ok && /wait to be tried: run p4 notify --sweep/.test(nt.out || '')) {
        const sw = as(w.arch, (ctx) => notifySweepCmd(ctx), null, owe);
        nt = { ...sw, out: [nt.out, sw.out].join('\n') };
      }
      if (!nt.ok) return { what: `merge ${n}`, ...r, merged: n, notify: nt, note: 'merged; notify not recorded', out: [r.out, nt.out].join('\n'), ...(nt.crash ? { crash: nt.crash } : {}) };
      const h = acts.handout();
      const note = ['merged', ...(nt.out || '').split('\n').filter((l) => /^waiting work:|^message the job|Nobody is told|not told|left untold/.test(l)), h.handed ? `refill: ${h.handed}` : ''].filter(Boolean).join('; ');
      return { what: `merge ${n}`, ...r, merged: n, notify: nt, refill: h, note, out: [r.out, nt.out, h.out].join('\n'), ...(nt.crash ? { crash: nt.crash } : {}), ...(h.crash ? { crash: h.crash } : {}) };
    },
    // ARCH asks whether the round's jobs are done, and opens the next round where they are (design part 2 section 4).
    round() {
      const r = as(w.arch, (ctx) => cmd.roundDoneCmd(ctx));
      if (!r.ok || !/^done/m.test(r.out)) return { what: 'round-done', ...r };
      const o = as(w.arch, (ctx) => cmd.roundOpenCmd(ctx, {}), null, { id: 'round', kind: 'round', run: () => acts.round() });
      return { what: 'round open', opened: o.ok && /opened /.test(o.out), done: r.out, ...o, out: `${r.out}\n${o.out}` };
    },
    // the repair from GitHub is removed (the store keeps no log; a lost store is filled again by import): the act does nothing
    reconcile() { return { what: 'reconcile (removed)', ok: true, out: '' }; },
    sessions() { return listing(); },
    // A job's session is archived mid-job (its container gone); ARCH's next listing says so. A command it owed passes to the
    // session ARCH restarts the job with.
    archive(n) { const s = jobSession(n); s.archived = true; return { what: `archive ${s.id}`, ...listing() }; },
    // ARCH restarts a job whose session was archived: `open` hands the new session its text (and brings the branch onto its base).
    restart(n) {
      const j = w.jobs.get(n);
      const r = as(w.arch, (ctx) => cmd.open(ctx, { _: [], branch: j.branch }));
      if (r.ok) { startJob(n, j.branch); listing(); }
      return r;
    },
    // A new requirement for a module (ARCH's development work): ARCH's own pull request into the tranche branch, merged by
    // `p4 merge`, which tells the store of it as it merges (jobevents.mjs sendRequirementChanges). Its branch is made in
    // GitHub's own clone; its required run passes (it changes no code). Where the store did not record the merge's facts, ARCH
    // runs the merge again (decision 6); where merge declined before merging, the pull request is left open, unmerged.
    develop(module) {
      const hub = p.hub;
      w.developed = (w.developed || 0) + 1;
      const branch = `work/req-${module}-${w.developed}`;
      git(['fetch', '-q', 'origin'], { cwd: hub });
      git(['checkout', '-q', '-B', branch, `origin/${TRANCHE}`], { cwd: hub });
      const md = git(['show', `HEAD:process/modules/${module}.md`], { cwd: hub });
      const reqs = [...md.matchAll(/^- \*\*R\d+\*\* \[(met|not yet met)\]/gm)].map((m) => m[1] === 'met');
      commit(hub, { [`process/modules/${module}.md`]: reqText(module, [...reqs, false]) }, `ARCH: a new requirement for ${module}`);
      git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], { cwd: hub });
      const pr = p.gh.createPR(SLUG, { head: branch, base: TRANCHE, title: `ARCH: a new requirement for ${module}`, draft: false });
      p.checks.set(pr.head.sha, 'success');
      const owe = { id: `merge ${pr.number}`, kind: 'merge', pr: pr.number, run: () => as(w.arch, (ctx) => cmd.merge(ctx, pr.number), null, owe) };
      return { what: `develop ${module}`, ...as(w.arch, (ctx) => cmd.merge(ctx, pr.number), null, owe) };
    },
    // The owner's stop set or lifted (the stop record, written as `state write stop` writes it; design part 6 section 7).
    stop(on) {
      const file = join(tmp('stop'), 'stop.json');
      writeFileSync(file, JSON.stringify(on ? { stopped: true, words: 'stop: the owner', since: clock.iso(), by: 'the owner' } : { stopped: false }));
      const r = as(w.owner, (ctx) => cmd.stateWrite(ctx, 'stop', { _: [], from: file }), null, { id: 'stop', kind: 'stop', run: () => acts.stop(on) });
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
    for (const [what, fn] of [['import', (ctx) => importState(ctx, {})],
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
