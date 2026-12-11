// The eight guarantees of load-bearing build management (process/research/load-bearing-07dec.md), checked after every step
// of the simulator, one function each. Each reads three things and compares them: the GROUND — GitHub's facts and what the
// roles did (the owner's stop, the notices notify placed, the sessions alive), from which an oracle works out what the design
// says (design part 2 sections 3-5 and 8; the build-plan redesign decision); the STORE — its log, fold and views, read as the
// Worker answers them; and the TOOL — the derivation next-job, round-done and merge read (round.mjs over the store's answers).
// A violation names its guarantee, the step and what differs. Nothing here changes the world: the reads go to an observer
// checkout of its own and to the store's routes directly.
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseBlock } from '../../lib/github.mjs';
import { git } from '../../lib/util.mjs';
import { loadConfig, notYetMet } from '../../lib/config.mjs';
import { JOB, chooseNext, hasConverted, jobBlockOf, moduleStates, readView, roundDone, slots, workOf } from '../../lib/round.mjs';
import { serviceReadRecords } from '../../lib/stateservice.mjs';
import { dashboardCmd } from '../../lib/reports.mjs';
import { compareProduct } from '../../lib/compare.mjs';
import { blockInstance, jobKey, testsInstance } from '../../lib/jobevents.mjs';
import { noticeAfterTests, recordStands } from '../../lib/testrecord.mjs';
import { MODULES, PRODUCT, SHARE, SLUG, blocksOf, jobPRs, moduleOf } from './product.mjs';

const ORDER = Object.fromEntries(MODULES.map((m, i) => [m, i + 1]));
const CAP = Math.ceil(SHARE * 1.5); // the combined cap (design part 2 section 5; the owner's decision of 6 Dec)
const OPEN_STATES = new Set(['in-progress', 'ready-to-merge', 'blocked-provider', 'held-flaw']);
const ms = (t) => Date.parse(t);

export const GUARANTEES = {
  1: 'nothing stranded', 2: 'the notice gate', 3: 'each fact once', 4: 'slots by the owner\'s rules',
  5: 'the owner\'s stop', 6: 'what is shown is what governs', 7: 'rounds end', 8: 'the log rebuilds',
};

/** The checks for world `w`: before(act) and after(act, result, step) -> violations found at that step. */
export function makeChecks(w) {
  const { p, store } = w;
  const gh = p.gh;
  // The observer's own checkout, for the tool's derivation (readView fetches the tranche branch into it).
  const obs = join(p.hub, '..', 'observer');
  git(['clone', '-q', '-b', 'main', p.origin, obs]);
  const obsCtx = { root: obs, slug: SLUG, gh, log: () => {}, wait: () => {}, nowMs: () => w.clock.ms, paceFile: join(obs, '..', 'pace.json'), kindsFile: join(obs, '..', 'kinds.json'), serviceCall: store.call };
  const cfg = loadConfig(p.root);
  // the ground facts so far, the notices notify placed, and when the current round opened (bring-up opens the first)
  const ground = { facts: [], notices: [], roundSince: w.clock.iso() };
  w.ground = ground;
  let snap = null;

  // ---- the ground: what each act did on GitHub (its facts), read from a snapshot before and after it ----
  const snapshot = () => ({
    prs: new Map(jobPRs(gh).map((pr) => [pr.number, { state: pr.state, draft: pr.draft, merged_at: pr.merged_at || null, head: pr.head.sha }])),
    comments: new Map(gh.s.comments.map((c) => [c.id, { body: c.body, on: c.on, updated_at: c.updated_at }])),
    waiting: waitingRecord(),
  });
  // The waiting work as recorded: the store's record (the product's records live there; notify writes it through recordStore),
  // and any entry left on the GitHub issue (an older tool wrote there on every backend). Read off the store's table, past any outage.
  function waitingRecord() {
    const issue = gh.s.issues.find((i) => i.labels.includes('process4-state') && i.state === 'open');
    const c = issue && gh.s.comments.find((x) => x.on === issue.number && /process4-record: waiting-work/.test(x.body));
    const m = c && c.body.match(/```json\n([\s\S]*?)\n```/);
    let onGitHub = [];
    try { onGitHub = m ? JSON.parse(m[1]).work || [] : []; } catch { onGitHub = []; }
    return [...(store.rec('waiting-work')?.work || []), ...onGitHub];
  }
  // The commands owed a re-run (world.mjs w.owed: each failed because the store did not record its fact, decision 6): the
  // steps whose facts wait on one, and whether one concerns a pull request (the store is behind GitHub there until it runs).
  const owedSteps = () => new Set(w.owed.flatMap((o) => o.steps));
  const owedFor = (pred) => w.owed.some(pred);

  // The ground facts one act made, each with the key the tool's own scheme gives it (jobevents.mjs): a job opened, merged or
  // closed (GitHub's pull requests); a test run, a block and a block's end (one for each the act's commands said they recorded:
  // two runs in one minute are two acts, though GitHub's record, rewritten in place, keeps one); a notice placed (below).
  const parse = (body, mark) => parseBlock(body, mark)?.data ?? null;
  function factsOf(before, step, act, res) {
    const out = [];
    const fact = (f) => out.push({ step, act: act.kind, ...f });
    for (const pr of jobPRs(gh)) {
      const n = pr.number;
      const was = before.prs.get(n);
      if (!was) fact({ kind: 'opened', pr: n, key: jobKey('opened', n) });
      if (pr.merged_at && !was?.merged_at) fact({ kind: 'merged', pr: n, key: jobKey('merged', n), module: moduleOf(pr), at: pr.merged_at, head: pr.head.sha });
      else if (pr.state === 'closed' && !pr.merged_at && was?.state === 'open') fact({ kind: 'closed', pr: n, key: jobKey('closed', n) });
    }
    const said = [res, res?.notify, res?.refill, res?.placed].filter(Boolean).map((r) => r.out || '').join('\n');
    const recordOf = (n, mark, comments = gh.comments(SLUG, n)) => { for (const c of comments) { const d = parse(c.body, mark); if (d) return { d, c }; } return null; };
    for (const [, n] of said.matchAll(/^test record written on pull request (\d+)/gm)) {
      const t = recordOf(Number(n), 'process4-test-record')?.d;
      if (t && JOB.test(gh.getPR(SLUG, Number(n))?.head?.ref || '')) fact({ kind: 'run', pr: Number(n), key: jobKey('tests', Number(n), testsInstance(t)), ran_at: t.written, passed: t.result === 'pass' });
    }
    for (const [, n] of said.matchAll(/^recorded on pull request (\d+): blocked by/gm)) {
      const r = recordOf(Number(n), 'process4-job-record');
      if (r?.d?.blocked) fact({ kind: 'blocked', pr: Number(n), key: jobKey('blocked', Number(n), blockInstance(r.c, r.d.blocked)), by: r.d.blocked.by, at: r.d.blocked.at });
    }
    for (const [, n] of said.matchAll(/^recorded on pull request (\d+): going on/gm)) {
      const olds = [...before.comments.entries()].filter(([, c]) => c.on === Number(n)).map(([id, c]) => ({ id, body: c.body, updated_at: c.updated_at }));
      const was = recordOf(Number(n), 'process4-job-record', olds);
      const now = recordOf(Number(n), 'process4-job-record');
      const extra = was?.d?.blocked ? blockInstance(was.c, was.d.blocked) : blockInstance(now?.c);
      fact({ kind: 'unblocked', pr: Number(n), key: jobKey('unblocked', Number(n), extra) });
    }
    for (const c of gh.s.comments) {
      const old = before.comments.get(c.id);
      if (!old || old.body === c.body) continue;
      const pr = gh.getPR(SLUG, c.on);
      if (!pr || !JOB.test(pr.head?.ref || '')) continue;
      const j = parse(c.body, 'process4-job');
      const j0 = parse(old.body, 'process4-job');
      const added = (j?.notices || []).filter((x) => !(j0?.notices || []).some((y) => y.from === x.from && Number(y.merged) === Number(x.merged)));
      for (const x of added) { const f = { kind: 'notice', user: moduleOf(pr), from: x.from, merged: Number(x.merged), job: pr.number, at: w.clock.iso() }; ground.notices.push(f); fact(f); }
    }
    const before0 = before.waiting;
    for (const x of waitingRecord().filter((e) => e.kind === 'notice' && !before0.some((y) => y.module === e.module && y.from === e.from && Number(y.merged) === Number(e.merged)))) {
      const f = { kind: 'notice', user: x.module, from: x.from, merged: Number(x.merged), job: null, at: w.clock.iso() };
      ground.notices.push(f);
      fact(f);
    }
    return out;
  }

  // ---- the oracle: what the design says, from the ground alone ----
  // A module's open job on GitHub; its block as the job's record holds it, ended once each module it names merged after it
  // (build text 5 section 5) or ARCH ended it (`unblocked`).
  const openPR = (m) => jobPRs(gh).find((pr) => pr.state === 'open' && moduleOf(pr) === m) || null;
  const mergedSince = (m, at) => jobPRs(gh).concat(gh.s.earlier).some((pr) => pr.merged_at && moduleOf(pr) === m && ms(pr.merged_at) > ms(at));
  function blockOfGround(pr) {
    const r = blocksOf(gh, pr.number).rec;
    if (!r?.blocked || r.unblocked) return null;
    const by = [].concat(r.blocked.by);
    return { by, at: r.blocked.at, holds: !by.every((b) => mergedSince(b, r.blocked.at)) };
  }
  const converted = (m) => hasConverted([...gh.s.earlier, ...jobPRs(gh)], (n) => jobBlockOf(gh.comments(SLUG, n))?.data || null, m, null);
  // The notices waiting for a module: those notify placed for it with no open job (the waiting-work record), not yet carried by
  // a job of the module opened since (its job block's `notices`).
  function noticesWaiting(m) {
    const carried = jobPRs(gh).filter((pr) => moduleOf(pr) === m).flatMap((pr) => blocksOf(gh, pr.number).job?.notices || []);
    return ground.notices.filter((x) => x.user === m && !x.job && !carried.some((y) => y.from === x.from && Number(y.merged) === x.merged));
  }
  // The merge-frontier of the round (design part 2 sections 3-4; the decision's item 3): the latest module in order whose job
  // merged since the round opened; it and every earlier module are frozen until the boundary.
  const frontier = () => Math.max(0, ...jobPRs(gh).filter((pr) => pr.merged_at && ground.roundSince && ms(pr.merged_at) >= ms(ground.roundSince)).map((pr) => ORDER[moduleOf(pr)] || 0));
  function oracle(reqs) {
    const f = frontier();
    const out = {};
    for (const m of MODULES) {
      const pr = openPR(m);
      const conv = converted(m);
      const unmet = notYetMet(reqs[m]);
      const waiting = noticesWaiting(m);
      const lines = jobPRs(gh).filter((x) => moduleOf(x) === m).flatMap((x) => blocksOf(gh, x.number).job?.work || []);
      const flaws = w.placed.filter((x) => x.module === m && !lines.includes(`flaw from ${x.from}: ${x.words}`));
      const work = !conv ? ['conversion'] : [...unmet, ...waiting.map((x) => `notice from ${x.from} (${x.merged})`), ...flaws.map((x) => `flaw from ${x.from}`)];
      const s = pr ? w.sessions.get(w.jobs.get(pr.number)?.session) : null;
      out[m] = { module: m, pr, block: pr ? blockOfGround(pr) : null, work, frozen: ORDER[m] <= f, conv, live: !!s && !s.archived };
    }
    return out;
  }

  // ---- the tool's derivation, as next-job and round-done read it (commands.mjs storeView, telling the store nothing) ----
  // The tool's derivation is read again only where something it reads changed: the store's log, GitHub's pull requests and
  // comments, or the tranche branch (a refused act changes none of them).
  let cached = null;
  function toolView() {
    const key = JSON.stringify([store.s.seq, p.tipOf('tranche'), gh.s.comments.length, gh.s.comments.reduce((t, c) => t + c.body.length + String(c.updated_at), ''), gh.s.prs.map((x) => `${x.number}${x.state}${x.draft}${x.head.sha}`).join()]);
    if (cached?.key === key) return cached.t;
    const t = toolView0();
    cached = { key, t };
    return t;
  }
  function toolView0() {
    const records = serviceReadRecords(cfg, { call: store.call }).records;
    const states0 = store.call(cfg, `/p/${PRODUCT}/build-states`);
    const plan = store.call(cfg, `/p/${PRODUCT}/build-plan`);
    const view = readView(obsCtx, { records, store: { states: states0, frontier: plan.frontier || null, holders: plan.slots?.holders || null } });
    const states = moduleStates(view);
    const sl = slots(view, states);
    const charter = store.call(cfg, `/p/${PRODUCT}/next?now=${encodeURIComponent(w.clock.iso())}`)?.charter || { kind: null };
    const ready = states.filter((s) => s.state === 'has work' && !s.frozen && !s.settled && (s.ready_again || workOf(view, s.module).any));
    // the panel as the tool shows it (`p4 dashboard`: the store's dashboard view, its next job next-job's own pick)
    const lines = [];
    dashboardCmd({ ...obsCtx, log: (l) => lines.push(l) }, { _: [] });
    const dash = JSON.parse(lines.join('\n'));
    return { records, view, states, slots: sl, plan, bs: states0, charter, choice: chooseNext(view, states, sl, charter), ready, done: roundDone(view, states, charter), dash };
  }

  // A violation; where commands are owed a re-run, it says how many (the store is behind GitHub until they run).
  const v = (g, step, what, detail = '') => { const k = w.owed.length; return { g, step, what, detail: `${detail}${k ? `${detail ? '; ' : ''}${k} command(s) owed a re-run` : ''}` }; };

  // ---- 1. Nothing stranded (design part 2 sections 3-4): every module not settled is in exactly one of: holding a slot with a
  // live session; blocked by something that can still end it; frozen until the round boundary; ready to hand out — which is
  // the tool's word: next-job's derivation offers it (the store told of its work as the work arose). A job whose
  // session went counts as holding only while the store shows it to ARCH (anomalies: open_no_session), who restarts it. And
  // the store holds no module in an open-job state with no job open on GitHub (a slot held by nothing).
  function g1(step, o, t, anomalies) {
    const out = [];
    const st = Object.fromEntries(t.states.map((s) => [s.module, s]));
    const readyNames = new Set(t.ready.map((s) => s.module));
    for (const m of MODULES) {
      const x = o[m];
      const bs = t.bs[m]?.build_state;
      if (x.pr) {
        if (bs === 'held-flaw') continue; // a design question with ARCH: ARCH ends it (whatever the job's own block record says)
        if (x.block?.holds) {
          // a blocker can still end it: it has an open job not itself blocked, or work (now or next round), or a flaw ARCH holds to place
          const can = x.block.by.some((b) => o[b] && ((o[b].pr && !o[b].block?.holds) || o[b].work.length || OPEN_STATES.has(t.bs[b]?.build_state) || w.toPlace.some((y) => y.module === b)));
          if (!can) out.push(v(1, step, `${m}: blocked by ${x.block.by.join(', ')}, which has no open job and no work: nothing can end the block`, `store ${bs}`));
        } else if (x.block && !x.block.holds) {
          // the block ended when its blocker merged: the job is ready again, which next-job hands out (design part 2 section 3)
          const s = st[m];
          if (!(s && (s.ready_again || s.state === 'open')) && !owedFor((y) => y.kind === 'merge')) out.push(v(1, step, `${m}: its block ended (${x.block.by.join(', ')} merged since) but the tool does not hand it out again`, `tool ${s?.state}${s?.why ? `: ${s.why}` : ''}; store ${bs}`));
        } else if (!x.live && !(anomalies?.open_no_session || []).some((a) => a.pr === x.pr.number) && !owedFor((y) => y.kind === 'sessions')) {
          out.push(v(1, step, `${m}: its job ${x.pr.number} lost its session and the store does not show it to ARCH (no open_no_session)`, `store ${bs}`));
        }
      } else if (x.work.length) {
        if (x.frozen) continue;
        // every act that gives a module work tells the store as it happens (a merge's requirement change, a flaw placed, notify's
        // notice), so a module the store holds settled with work is stranded unless that act is owed a re-run (decision 6)
        if (!readyNames.has(m) && !(st[m]?.settled && owedFor((y) => y.kind === 'merge'))) out.push(v(1, step, `${m}: has work (${x.work.join('; ')}), not frozen, no open job, but the tool does not offer it`, `tool ${st[m]?.state ?? 'absent'}${st[m]?.why ? `: ${st[m].why}` : ''}; store ${bs}${t.bs[m]?.reentry_pending ? ' (reentry_pending)' : ''}`));
      } else if (OPEN_STATES.has(bs) && !owedFor((x) => x.pr != null && moduleOfPR(x.pr) === m)) {
        out.push(v(1, step, `${m}: the store holds it ${bs} though GitHub has no open job for it: its slot and state are held by nothing`, ''));
      }
    }
    return out;
  }
  const moduleOfPR = (n) => { const pr = gh.getPR(SLUG, Number(n)); return pr ? moduleOf(pr) : null; };

  // ---- 2. The notice gate (design part 2 sections 3, 6, 8): a job merges only on a pass recorded after every notice that
  // reached it. "Reached" is the ground: each notice notify placed on the module while the job was open.
  function g2(step, facts) {
    const out = [];
    for (const f of facts.filter((x) => x.kind === 'merged')) {
      const reached = ground.notices.filter((x) => x.job === f.pr);
      const { job, rec, test } = blocksOf(gh, f.pr);
      const answered = Math.max(Number(test?.notice_seq) || 0, Number(rec?.notice_needs_no_change?.notice_seq) || 0);
      if (reached.length > answered) out.push(v(2, step, `${f.module}: job ${f.pr} merged with ${reached.length} notice(s) reached and ${answered} answered by a pass or a no-change record`, `job block notice_seq ${job?.notice_seq ?? 0}; test record notice_seq ${test?.notice_seq ?? '-'}`));
      if (test && !(test.result === 'pass' && recordStands(test, f.head, job, { jobRecord: rec }).ok) && !(job?.kind === 'told' && rec?.nothing_to_change)) {
        out.push(v(2, step, `${f.module}: job ${f.pr} merged without a standing pass at its head`, `record ${test.result} at ${String(test.commit).slice(0, 8)}, head ${String(f.head).slice(0, 8)}`));
      }
    }
    return out;
  }

  // ---- 3. Each fact once: each act yields exactly one fact the decider reads — none lost (the store holds it, or the command
  // that made it failed for want of the store and is owed a re-run, which sends it: decision 6), two acts never one (two facts
  // under one key), none twice (one act folded twice).
  const seenKeys = new Map(); // key -> the ground fact that first had it
  function g3(step, facts) {
    const out = [];
    const keys = new Set(store.q('SELECT key FROM events').map((r) => r.key));
    const owed = owedSteps();
    const where = (f) => (keys.has(f.key) ? 'store' : owed.has(f.step) ? 'pending' : 'nowhere');
    for (const f of facts) {
      if (f.kind === 'notice') continue; // below, by content: a notice's key carries a content hash
      const had = seenKeys.get(f.key);
      if (had && had.step !== f.step) out.push(v(3, step, `two acts, one fact: ${f.kind} of ${f.pr} at step ${f.step} has the key of the ${had.kind} at step ${had.step}`, f.key));
      else seenKeys.set(f.key, f);
    }
    // none lost: every ground fact so far is in the store or waits on its command's re-run
    for (const f of ground.facts) {
      if (f.kind === 'notice' || f.lost) continue;
      if (where(f) === 'nowhere') { f.lost = step; out.push(v(3, step, `lost: the ${f.kind} of ${f.pr} (step ${f.step}, ${f.act}) is in no store and no command owed will send it`, f.key)); }
    }
    const told = store.q("SELECT body FROM events WHERE kind = 'notice.arrived'").map((r) => JSON.parse(r.body));
    for (const f of ground.notices) {
      if (f.lost) continue;
      const inStore = told.some((b) => b.module === f.user && Number(b.pr) === f.merged);
      if (!inStore && !owedFor((x) => x.kind === 'merge' && x.pr === f.merged)) { f.lost = step; out.push(v(3, step, `lost: the notice from ${f.from} (${f.merged}) to ${f.user} is in no store and no command owed will send it`)); }
    }
    // none twice: a test run the store folded as two runs; a notice told twice
    for (const [n, j] of Object.entries(store.s.jobs)) {
      const runs = ground.facts.filter((f) => f.kind === 'run' && f.pr === Number(n));
      for (const t of j.tests.filter((x) => x.ran_at)) {
        const want = runs.filter((f) => f.ran_at === t.ran_at && f.passed === t.passed).length;
        const got = j.tests.filter((x) => x.ran_at === t.ran_at && x.passed === t.passed).length;
        if (got > Math.max(1, want)) out.push(v(3, step, `twice: run ${t.ran_at} of ${n} is folded ${got} times`));
      }
    }
    return dedupe(out);
  }

  // ---- 4. Slots by the owner's rules (design part 2 section 5; "Decision: slot refill: A"): after a hand-out, running jobs
  // within the slot number and running+finished within the cap (a told start above it excepted); and a free slot is refilled
  // at next-job (and after a merge, in ARCH's same turn) where work is ready.
  function g4(step, act, res, o, stoppedBefore, downBefore, t) {
    const out = [];
    const handouts = [res, res?.refill].filter((r) => r && r.what?.startsWith('next-job'));
    if (!handouts.length) return out;
    const open = MODULES.map((m) => o[m]).filter((x) => x.pr);
    const restarted = (x) => { const j = w.jobs.get(x.pr.number); const s = w.sessions.get(j?.session); return !x.block || (s && ms(s.started || 0) > ms(x.block.at)); };
    // a finished job: marked ready with a pass that stands at its head (the store decides, part 2; design part 2 section 5);
    // running: any other open job not blocked, with its session; a held-flaw job is ARCH's, its slot freed (part 4 section 10)
    const stands = (x) => { const b = blocksOf(gh, x.pr.number); return b.test?.result === 'pass' && recordStands(b.test, x.pr.head.sha, b.job, { jobRecord: b.rec }).ok; };
    const fin = (x) => !x.pr.draft && !x.block?.holds && stands(x);
    const runningList = open.filter((x) => !fin(x) && !x.block?.holds && x.live && restarted(x) && t?.bs?.[x.module]?.build_state !== 'held-flaw');
    const running = runningList.length;
    const finished = open.filter(fin).length;
    for (const h of handouts) {
      const who = `running: ${runningList.map((x) => `${x.module} (${x.pr.number})`).join(', ') || 'none'}; the tool counted ${h.out?.match(/slots in use \d+ of \d+/)?.[0] || '?'}`;
      const above =/starts above the slot limit/.test(h.out || '');
      if (h.handed && !above && (running > SHARE || running + finished > CAP)) out.push(v(4, step, `handed out ${h.handed} with ${running} running of ${SHARE} and ${running + finished} open of a cap of ${CAP}`, `${who}; store: ${open.map((x) => `${x.module} ${t?.bs?.[x.module]?.build_state}`).join(', ')}`));
      const none = /no free slot/.test(h.out || '');
      if (none && !stoppedBefore && !downBefore) {
        const readyWork = MODULES.filter((m) => !o[m].pr && o[m].work.length && !o[m].frozen);
        if (readyWork.length && running < SHARE && running + finished < CAP) out.push(v(4, step, `a free slot was not refilled: ${readyWork.join(', ')} ready, ${running} running of ${SHARE}`, (h.out || '').split('\n').filter((l) => /none ready|no free slot|waiting|held/.test(l)).join(' | ')));
      }
    }
    return out;
  }

  // ---- 5. The owner's stop (design part 6 section 7, A5): while it stands, no job is handed out, opened or merged; a store
  // that cannot be read counts as stopped. "Stands" is the ground: the owner's last stop act that the tool said it wrote.
  function g5(step, act, res, facts, stoppedBefore, downBefore) {
    const out = [];
    if (!stoppedBefore && !downBefore) return out;
    const why = stoppedBefore ? "the owner's stop stood" : `the store could not be read (${downBefore})`;
    for (const h of [res, res?.refill].filter(Boolean)) if (h.handed) out.push(v(5, step, `${why}, and next-job handed out ${h.handed}`));
    for (const f of facts) {
      if (f.kind === 'opened') out.push(v(5, step, `${why}, and job ${f.pr} was opened`));
      if (f.kind === 'merged') out.push(v(5, step, `${why}, and job ${f.pr} (${f.module}) merged`));
    }
    return out;
  }

  // ---- 6. What is shown is what governs: the panel (the dashboard and merge-queue views), `ask` (which reads the same next,
  // merge-queue and build-plan views: interface.mjs askNext), next-job and merge read one derivation. Compared: each open job's
  // merge verdict against what merge would do (its GitHub notice gate, GitHub's own refusal of a draft or a failed run), and a
  // job ready on GitHub against the store's list; the modules the store's plan shows needing work against those next-job
  // offers; the slots each counts; the halt each reads; the job the panel names next against the one next-job would pick.
  function g6(step, o, t, dash) {
    const out = [];
    const mq = store.call(cfg, `/p/${PRODUCT}/merge-queue`);
    const stopped = !!t.records.stop?.data?.stopped;
    for (const m of MODULES) {
      const x = o[m];
      if (!x.pr) continue;
      const n = x.pr.number;
      const row = mq.ready.find((r) => r.pr === n);
      const shows = row ? row.verdict : 'not ready';
      const { job, rec, test } = blocksOf(gh, n);
      const ghReady = !x.pr.draft && recordStands(test, x.pr.head.sha, job, { jobRecord: rec }).ok;
      const toolWould = !stopped && !noticeAfterTests(test, job, rec) && shows === 'merges' && !x.pr.draft && p.checks.get(x.pr.head.sha) === 'success';
      if (owedFor((x) => x.pr === n)) continue; // a fact owed a re-run: the two may differ until it lands
      if (shows === 'merges' && !toolWould) out.push(v(6, step, `${m} (${n}): the panel shows "merges", but merge would not merge it`, `draft ${x.pr.draft}, GitHub check ${p.checks.get(x.pr.head.sha) || 'none'}, notice after tests ${noticeAfterTests(test, job, rec)}`));
      // a job the store holds held-flaw after its third failed run is ARCH's (part 4 section 10): not ready, whatever mark
      // GitHub kept from before it was held (ready refuses one while it is held; GitHub takes none back), and merge refuses it
      if (ghReady && !row && !x.block?.holds && t.bs[m]?.build_state !== 'held-flaw') out.push(v(6, step, `${m} (${n}): ready on GitHub (marked ready, its pass stands) but the store does not list it ready`, `store ${t.bs[m]?.build_state}; ${mq.not_ready.find((r) => r.pr === n)?.why || ''}`));
    }
    const storeReady = new Set((t.plan.plan || []).filter((e) => ['needs-work', 'needs-conversion'].includes(e.build_state) && !e.frozen && !o[e.module]?.pr).map((e) => e.module));
    const toolReady = new Set(t.ready.filter((s) => !s.ready_again).map((s) => s.module));
    for (const m of storeReady) if (!toolReady.has(m)) out.push(v(6, step, `${m}: the store's plan shows it needing work, unfrozen, but next-job does not offer it`, `tool ${t.states.find((s) => s.module === m)?.state ?? 'absent'}`));
    for (const m of toolReady) if (!storeReady.has(m)) out.push(v(6, step, `${m}: next-job offers it, but the store's plan does not show it ready`, `store ${t.bs[m]?.build_state}${t.plan.plan?.find((e) => e.module === m)?.frozen ? ' (frozen)' : ''}`));
    const pl = t.plan.slots || {};
    if (t.slots.active !== pl.in_use || t.slots.finished !== pl.finished) out.push(v(6, step, `slots: next-job counts ${t.slots.active} running and ${t.slots.finished} finished, the plan ${pl.in_use} and ${pl.finished}`));
    if (dash && dash.slots?.in_use !== t.slots.active) out.push(v(6, step, `slots: the panel shows ${dash.slots?.in_use} in use, next-job counts ${t.slots.active} running`));
    if (dash && dash.running === stopped) out.push(v(6, step, `halt: the panel shows ${dash.running ? 'running' : 'halted'}, the tool's stop gate reads ${stopped ? 'stopped' : 'not stopped'}`));
    const nx = dash?.jobs?.next;
    if (!stopped && (nx?.module ?? null) !== (t.choice.pick?.module ?? null)) out.push(v(6, step, `next: the panel and ask name ${nx ? `${nx.module} (${nx.kind})` : `none (${dash?.jobs?.next_why})`} next, next-job would hand out ${t.choice.pick?.module ?? `none (${t.choice.why})`}`));
    return dedupe(out);
  }

  // ---- 7. Rounds end exactly when part 2 section 4 says: a round's jobs are done when every module that had work is settled,
  // frozen, or blocked on a matter no open job can clear; work the current purpose does not take on (the store's plan lists the
  // module outside its focus) is carried to a later round, never stalled on. Compared each step with round-done; and at a
  // boundary, a module the store settles has no work.
  function g7(step, act, res, o, t) {
    const out = [];
    const clearable = (by) => by.some((b) => o[b]?.pr && !o[b].block?.holds);
    const pending = MODULES.filter((m) => {
      const x = o[m];
      if (t.bs[m]?.build_state === 'held-flaw') return false;
      if (x.pr) return !(x.block?.holds && !clearable(x.block.by));
      return x.work.length > 0 && !x.frozen && !(t.plan.outside_focus || []).includes(m);
    });
    const designDone = pending.length === 0;
    if (designDone !== t.done.done) out.push(v(7, step, `round-done says ${t.done.done ? 'done' : 'not done'}, the design says ${designDone ? 'done' : `not done (${pending.join(', ')})`}`, t.done.lines.filter((l) => !/finished|carried/.test(l)).join(' | ')));
    if (res?.opened) {
      for (const [m, s] of Object.entries(t.bs)) if (s.build_state === 'settled' && (o[m].work.length || o[m].pr)) out.push(v(7, step, `${m}: the store settled it at the boundary, though it has ${o[m].pr ? `an open job (${o[m].pr.number})` : `work (${o[m].work.join('; ')})`}`));
    }
    return out;
  }

  // ---- 8. The log rebuilds: a refold of the whole log gives the same state; on the facts both hold, GitHub and the store agree
  // (a job's end, a block standing, a module's conversion), save where a command owed a re-run explains the difference.
  // `o` null (the store cannot be read): the refold alone.
  function g8(step, o) {
    const out = [];
    const again = store.refold();
    if (!isDeepStrictEqual(again, store.s)) {
      const diff = Object.keys(store.s).filter((k) => !isDeepStrictEqual(again[k], store.s[k]));
      out.push(v(8, step, `a refold of the log gives another state (${diff.join(', ')})`));
    }
    if (!o) return out;
    for (const [n, j] of Object.entries(store.s.jobs)) {
      const pr = gh.getPR(SLUG, Number(n));
      if (!pr) continue;
      const gs = pr.merged_at ? 'merged' : pr.state === 'closed' ? 'closed' : 'open';
      if (j.state !== 'open' && j.state !== gs) out.push(v(8, step, `job ${n} (${j.module}): the store holds it ${j.state}, GitHub ${gs}`));
      if (j.state === 'open' && gs === 'open') {
        const b = blockOfGround(pr);
        const pend = owedFor((x) => x.pr === Number(n) || x.kind === 'merge'); // a merge owed: the store has not seen the block end
        if (j.blocked && (!b || !b.holds) && !pend) out.push(v(8, step, `job ${n} (${j.module}): the store holds its block by ${[].concat(j.blocked.by).join(', ')} (${j.blocked.at}); on GitHub it ${b ? `ended (${b.by.join(', ')} merged since)` : 'is not blocked'}`));
      }
    }
    for (const m of MODULES) {
      const sm = store.s.modules[m];
      if (sm && sm.converted !== o[m].conv && !owedFor((x) => x.kind === 'merge')) out.push(v(8, step, `${m}: the store holds it ${sm.converted ? '' : 'not '}converted, GitHub ${o[m].conv ? '' : 'not '}`));
    }
    // And `p4 compare`, the read-only comparison PROCESS runs on a product (compare.mjs): no difference it cannot explain. The
    // simulator knows exactly which commands are owed a re-run (w.owed), so it is told that, in place of a grace by time.
    const cmp = compareProduct(obsCtx, { grace: 0, owed: (pr) => owedFor((x) => x.pr === pr) });
    for (const d of cmp.differences.filter((x) => !x.explained)) {
      out.push(v(8, step, `compare: ${d.kind} of ${d.pr != null ? `job ${d.pr}` : d.module}: GitHub ${d.github}; the store ${d.store}`));
    }
    return out;
  }

  const dedupe = (list) => { const seen = new Set(); return list.filter((x) => { const k = `${x.g}|${x.what}`; if (seen.has(k)) return false; seen.add(k); return true; }); };
  // A violation that stands from one step to the next is reported once, where it begins (it is one fault, not one a step).
  let standing = new Set();

  return {
    ground,
    before() {
      snap = snapshot();
      // a store that answers reads (every outage but one that fails writes alone) can be read
      return { stopped: w.truth.stopped, down: store.o.outage === 'write5xx' ? null : store.o.outage };
    },
    after(act, res, step, pre) {
      const facts = factsOf(snap, step, act, res);
      ground.facts.push(...facts.filter((f) => f.kind !== 'notice'));
      if (res?.opened) ground.roundSince = w.clock.iso();
      const found = [];
      if (res?.crash) found.push(v(0, step, `crash in ${act.kind}: ${String(res.crash?.message || res.crash).split('\n')[0]}`, String(res.crash?.stack || '').split('\n').slice(1, 4).join(' | ')));
      for (const r of [res?.notify, res?.refill]) if (r?.crash) found.push(v(0, step, `crash in ${act.kind}: ${String(r.crash?.message || r.crash).split('\n')[0]}`, String(r.crash?.stack || '').split('\n').slice(1, 4).join(' | ')));
      found.push(...g2(step, facts), ...g3(step, facts), ...g5(step, act, res, facts, pre.stopped, pre.down));
      // the checks that read the tool's derivation and the store's views run while the store answers reads
      const readable = !store.o.outage || store.o.outage === 'write5xx';
      if (!readable) found.push(...g8(step, null));
      else {
        const t = toolView();
        const o = oracle(t.view.requirements); // the requirements at the tranche's newest commit, as readView read them
        const anomalies = store.call(cfg, `/p/${PRODUCT}/anomalies?grace=0`);
        found.push(...g1(step, o, t, anomalies), ...g4(step, act, res, o, pre.stopped, pre.down, t), ...g6(step, o, t, t.dash), ...g7(step, act, res, o, t), ...g8(step, o));
      }
      // report each standing violation once, where it begins
      const now = new Set(found.map((x) => `${x.g}|${x.what}`));
      const fresh = found.filter((x) => !standing.has(`${x.g}|${x.what}`));
      if (readable) standing = now; else for (const k of now) standing.add(k);
      return fresh;
    },
  };
}
