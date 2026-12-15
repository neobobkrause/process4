// Step 7 of the store build: the whole run (process/research/store-build-layout-15dec.md, section 4). One small product is
// carried through a tranche by the real commands, in the order the roles run them, each through the tool's own dispatch
// (tool/p4.mjs) with the role that would run it, on real git repositories, a GitHub in memory that merges for real, and the
// new store on workerd (tool/test/whole-run-world.mjs). After each step both the command's printed answer and the store's
// rows are read (the store's GET routes, and its tables with SQL where "nothing else is stored" is the claim), and
// requirement 11 (nothing stranded) and the views (dashboard, statuses, ask next) are checked.
//
// Read as the story of one tranche. Each test is named after the requirement of process/build-management-design.md ("R<n>")
// or the sentence of the design (process/research/to-the-rule-14dec/design-iteration-3.md, "§<n>") it shows. Where the run
// shows the code does not do what the design says, the test fails (or is a `todo` naming the reason, where the failure would
// stop the rest of the run); it is a finding, not a test to be made to pass by changing the test.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { parseBlock } from '../lib/github.mjs';
import { readBranch } from '../lib/mergeread.mjs';
import { git } from '../lib/util.mjs';
import { commit } from './helpers.mjs';
import { rowChanges } from '../lib/build/jobcommon.mjs';
import { VERDICT_MARK } from '../lib/build/verdict.mjs';
import { store } from '../lib/store.mjs';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { block } from '../lib/github.mjs';
import {
  ADDED_WIDENED_INSIDE, INVOICE, MODULES, NARROWED, ORDERS, REQS, checkout, fileOf, jobSession, mergeOnOrigin, mergeOutside, p4,
  sql, stopStore, testFile, tipOn, world, writes,
} from './whole-run-world.mjs';

let w;
before(async () => { w = await world(); });
after(stopStore);

// ---- reading the world ----
const arch = (...argv) => p4(w, 'arch', w.arch, ...argv);
const coordinator = (...argv) => p4(w, 'coordinator', w.coord, ...argv);
const root = (...argv) => p4(w, 'root', w.rootDir, ...argv);
const ok = (r, re) => { assert.equal(r.code, 0, r.out); if (re) assert.match(r.out, re); return r.out; };
const refused = (r, re) => { assert.equal(r.code, 1, r.out); if (re) assert.match(r.out, re); return r.out; };
const mod = (name) => w.get('/module', { name });
const settings = () => w.get('/settings');
const notices = (module) => sql(w, 'SELECT module, provider, item, part, count, holder, failed FROM notices WHERE (? IS NULL OR module = ?) ORDER BY module, provider, item, part', module ?? null, module ?? null);
const mergeRows = () => sql(w, 'SELECT commit_id, pr, module, kind, count, round FROM merges ORDER BY count');
const verdicts = (n) => w.gh.s.comments.filter((c) => c.on === n).map((c) => parseBlock(c.body, VERDICT_MARK)?.data).filter(Boolean);
const short = (s) => String(s).slice(0, 10);
/** The standing notes the store holds (the coordinator's record), as it keeps them. */
const standingNotes = () => { try { return w.get('/records', { key: 'standing-notes' }).data?.data?.notes ?? []; } catch { return []; } };
const tranche = () => tipOn(w.arch, 'tranche');

/** Requirement 11: every unsettled module is running, blocked by something that can end, frozen, or ready to hand out. */
function nothingStranded() {
  const mods = w.get('/modules').modules;
  const plan = w.get('/plan');
  const s = settings();
  for (const m of mods) {
    if (m.state === 'settled') continue;
    let fine = ['working', 'ready', 'checking', 'frozen'].includes(m.state);
    if (m.state === 'blocked') {
      const cause = w.get('/job', { pr: m.job }).block?.cause;
      const causes = [].concat(cause ?? []).flatMap((c) => (typeof c === 'string' && c.startsWith('[') ? JSON.parse(c) : [c]));
      fine = causes.length > 0 && causes.every((c) => mods.find((x) => x.name === c)?.state !== 'settled');
    }
    if (m.state === 'waiting') fine = plan.stopped || (m.work_for === 'job' ? plan.waiting.some((x) => x.module === m.name && !x.frozen) : plan.check.includes(m.name));
    // outside the current purpose's focus: a later purpose of the list (or the default, which allows all work) takes it
    if (m.state === 'outside the purpose') fine = s.current.place != null;
    // a flaw handed back in this round: finished for the round, offered again when the next round opens (round.md point 4)
    if (m.state === 'finished for the round') fine = m.finished && m.flaws.some((f) => f.handed_in?.tranche === s.round.tranche && f.handed_in?.number === s.round.number);
    assert.ok(fine, `requirement 11: ${m.name} is stranded (${m.state}): ${JSON.stringify(m)}`);
  }
}
/** Requirements 42 to 45: the dashboard, the statuses and `ask next` answer, from the store. */
function viewsAnswer() {
  const d = ok(p4(w, 'coordinator', w.coord, 'dashboard'));
  assert.ok(JSON.parse(d.replace(/\nok$/, '')).slots, d);
  const st = ok(p4(w, 'root', w.rootDir, 'statuses'));
  assert.ok(JSON.parse(st.replace(/\nok$/, '')).counts, st);
  ok(arch('ask', 'next'), /next start: /);
}
const throughout = () => { nothingStranded(); viewsAnswer(); };

/** ARCH hands a module a job: `branch job/<m>.<n>`, then `open --module <m>`; the job's session gets its own checkout. */
function handOut(module, ...extra) {
  w.n[module] = (w.n[module] ?? 0) + 1;
  ok(arch('branch', `job/${module}.${w.n[module]}`));
  const out = ok(arch('open', '--module', module, '--session', `${module}-session-${w.n[module]}`, ...extra));
  const j = jobSession(w, module);
  j.number = j.pr().number;
  j.opened = out;
  return j;
}
/** A job's ordinary finish: commit, push, test (one background command), ready. */
function finish(j, files, msg) {
  if (files) j.commit(files, msg);
  ok(j.p4('push'));
  const t = ok(j.p4('test', '--branch', j.branch));
  ok(j.p4('ready', '--branch', j.branch), /is ready/);
  return t;
}
/** A conversion's own change: one more test of the module's, so that running code changes and its tests run once. */
const conversionTest = (m) => testFile(m, 'converted', `test('R1 ${m} is under the coding standard', () => assert.ok(true));`);

// ============================================================================================================================
// 1. Bring-up of a new product
// ============================================================================================================================

test('R37, §6 (a product with no old store): the store is filled from the code before anyone reads it; a second fill is refused', () => {
  const from = fileOf({ round: { tranche: 't1', number: 1 }, stop: { stopped: false, words: null } });
  const out = ok(arch('fill', '--from', from), /filled the store at/);
  assert.match(out, new RegExp(`filled the store at ${short(w.c0)}: 7 module\\(s\\) \\(0 converted\\)`));
  const s = settings();
  assert.equal(s.commit, w.c0, 'the commit the rows describe is the tranche tip read');
  assert.deepEqual(sql(w, 'SELECT name, place, converted, fails FROM modules ORDER BY place'), MODULES.map((name, place) => ({ name, place, converted: 0, fails: 0 })));
  assert.deepEqual(sql(w, 'SELECT module, number FROM requirements ORDER BY module'), [{ module: 'dates', number: 'R2' }, { module: 'orders', number: 'R2' }, { module: 'report', number: 'R2' }]);
  // every module's rows are read from the code: the uses that name a module, the interface item by item
  const uses = sql(w, "SELECT module, provider, item, part FROM uses WHERE line = '' ORDER BY module, provider, item, part");
  assert.ok(uses.some((u) => u.module === 'orders' && u.provider === 'dates' && u.item === 'parseDay'), JSON.stringify(uses));
  assert.ok(uses.some((u) => u.module === 'invoice' && u.provider === 'orders' && u.item === 'orderYear'));
  assert.ok(uses.some((u) => u.module === 'calendar' && u.provider === 'dates' && u.part === 'files'), 'calendar reads dates\' files by path');
  assert.ok(sql(w, "SELECT 1 FROM interface WHERE module = 'dates' AND item = 'parseDay' AND line = ''").length);
  for (const t of ['notices', 'merges', 'jobs', 'flaws', 'sessions', 'reports']) assert.deepEqual(sql(w, `SELECT * FROM ${t}`), [], `nothing is stored in ${t}`);
  refused(arch('fill', '--from', from), /the store already holds rows/);
  throughout();
});

test('R4: the purposes are set, the first current (conversion, sending no notices); the slots; R6: a tranche opened from main, main taken in and recorded as an opening', () => {
  const plan = fileOf([
    { name: 'convert', kind: 'conversions-only', modules: MODULES.slice(0, 6), notices: 'none', condition: 'every module but legacy converted' },
    { name: 'all work', kind: 'ordinary', modules: MODULES.slice(0, 6), condition: 'nothing left but legacy' },
  ]);
  ok(arch('plan', 'set', '--from', plan), /set 2 purpose\(s\); current: convert: conversions-only/);
  const s = settings();
  assert.deepEqual(s.purposes.map((p) => [p.name, p.notices, p.current]), [['convert', false, true], ['all work', true, false]]);
  // the owner's slot number, written by the coordinator from his word as a standing note (audit 42: no `slots <n>` setter)
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [{ kind: 'slot-number', number: 3, written: '2026-11-20T09:00Z', words: 'Instruction: three slots' }] })), /the slot number is 3/);
  assert.equal(settings().slots, 3);
  const r = ok(arch('round', 'open', '--tranche', 't1'), /main into tranche; merge it with p4 merge (\d+)/);
  const n = Number(r.match(/p4 merge (\d+)/)[1]);
  assert.deepEqual(verdicts(n).map((v) => v.result), ['none'], 'the opening runs no test');
  ok(arch('merge', String(n)), /opening: merge 1/);
  const m = w.gh.getPR('o/product', n).merge_commit_sha;
  assert.equal(settings().commit, m);
  assert.deepEqual(mergeRows(), [{ commit_id: m, pr: String(n), module: null, kind: 'opening', count: 1, round: 1 }]);
  assert.deepEqual(notices(), []);
  throughout();
});

// ---- the standing roles' own forms (starting_texts/root.md, coordinator.md, arch.md), each run as its text writes it ----

test('ROOT (starting_texts/root.md): state write --create, the roles, wakes and handover records, state read; R43: the roles are shown', () => {
  // audit 51: no special answer for a flag of Process4's own repository: a product's store needs no making
  refused(root('state', 'write', '--create'), /no record is named/);
  ok(root('state', 'write', 'roles', '--from', fileOf({ root: 'session_root', watcher: 'session_watch', arch: 'session_arch', coordinator: 'session_coord', process: 'none' })), /wrote roles to the store/);
  ok(root('state', 'write', 'wakes', '--from', fileOf({ root: '2026-11-20T10:00Z' })), /wrote wakes to the store/);
  ok(root('state', 'write', 'handover-root', '--from', fileOf(`${JSON.stringify({ role: 'root', session: 'session_root', generation: 1, written: '2026-11-20T10:00Z' })}\nstarted the watcher, ARCH and the coordinator`)), /wrote handover-root to the store/);
  const read = ok(root('state', 'read'), /== roles\n[\s\S]*"arch": "session_arch"/);
  assert.match(read, /== stop\n/);
  assert.match(read, /== handover-root\n[\s\S]*started the watcher/);
  const st = JSON.parse(ok(root('statuses')).replace(/\nok$/, ''));
  assert.deepEqual(Object.keys(st.roles).sort(), ['arch', 'coordinator', 'root', 'watcher']);
  // ARCH's first reads: state read and the brief; the purposes; the version a move would adopt
  ok(arch('state', 'read', 'handover-arch', 'roles', 'stop', 'standing-notes', 'lanes'), /== roles/);
  ok(arch('brief'), /development runs\nt1, round 1; purpose conversions-only \(sends no notices\)/);
  ok(arch('plan'), /> 1\. convert: conversions-only [^\n]*, sends no notices; condition: every module but legacy converted\n {2}2\. all work: ordinary/);
  ok(arch('latest-version'), new RegExp(`${w.processMain}\\nnewer than the pinned a{40}`));
});

test('The coordinator (starting_texts/coordinator.md): its own record\'s pull request (branch, push, open, ready, results, merge); its handover; dashboard --html renders the panel; statuses', () => {
  const name = 'work/decisions-1';
  ok(coordinator('branch', name), /made from tranche/);
  const dir = checkout(w);
  git(['fetch', '-q', 'origin', name], { cwd: dir });
  git(['checkout', '-q', '-B', name, 'FETCH_HEAD'], { cwd: dir });
  commit(dir, { 'process/decisions.md': '# The owner\'s decisions\n\n- 2026-11-20 Decision: convert first.\n' }, 'the owner\'s decision of 20 November');
  const as = (...argv) => p4(w, 'coordinator', dir, ...argv);
  ok(as('push'));
  const n = Number(ok(as('open', '--title', 'the owner\'s decision of 20 November'), /pull request (\d+)/).match(/pull request (\d+)/)[1]);
  ok(as('ready', String(n)), /no tests needed/);
  ok(as('results', String(n)), /the store holds no open job of pull request \d+ \(it has ended, or is not a job's\)/);
  ok(as('merge', String(n)), /other: merge \d+/);
  assert.deepEqual(notices(), []);
  ok(coordinator('state', 'write', 'handover-coordinator', '--from', fileOf({ role: 'coordinator', session: 'session_coord', generation: 1 })), /wrote handover-coordinator/);
  const html = ok(coordinator('dashboard', '--html'));
  assert.match(html, /<html|<!DOCTYPE html>/i);
  ok(coordinator('statuses'), /"open_jobs": 0/);
  ok(coordinator('state', 'read', 'handover-coordinator', 'roles', 'stop', 'standing-notes'), /== stop\n[\s\S]*== standing-notes/);
  ok(coordinator('ask', 'ahead'), /the plan, in module order:/);
  throughout();
});

// ============================================================================================================================
// 2. Hand-out
// ============================================================================================================================

const jobs = {};

test('R2, R8, R9: next-job names the earliest module with work within the slots; open hands out several, each with its work', () => {
  const out = ok(arch('next-job'), /module: dates\nwork: conversion: bring the module into the coding standard\nkind: conversion/);
  assert.match(out, /slots in use 0 of 3/);
  assert.deepEqual(w.get('/plan').hand_out, ['dates', 'orders', 'invoice']);
  const CORRECTION = 'R1 of dates reads the year of a two-digit date wrongly: correct its expected year';
  for (const m of ['dates', 'orders', 'invoice']) {
    jobs[m] = m === 'dates' ? handOut(m, '--correction', CORRECTION) : handOut(m);
    assert.match(jobs[m].opened, new RegExp(`${m}'s conversion job, session ${m}-session-1`));
    assert.match(jobs[m].opened, /You are the job for the module/);
    const row = w.get('/job', { pr: String(jobs[m].number) });
    assert.equal(row.kind, 'conversion');
    // requirement work is not handed out under a conversion purpose (R2: what the purpose allows)
    assert.deepEqual(row.work, { requirements: [], flaws: [], notices: [], ...(m === 'dates' ? { corrections: [CORRECTION] } : {}) });
  }
  // the owner's decision of 4 December (process/decisions/conversion-purpose.md): ARCH names a conversion's own correction in
  // its work; open prints it, and so do results and the job's own open
  assert.match(jobs.dates.opened, new RegExp(`the correction ARCH names, of a test of dates's own that already fails: ${CORRECTION}`));
  ok(jobs.dates.p4('results'), new RegExp(`the correction ARCH named: ${CORRECTION}`));
  ok(jobs.dates.p4('open', '--module', 'dates'), new RegExp(`dates's conversion job[\\s\\S]*${CORRECTION}`));
  ok(jobs.dates.p4('open'), new RegExp(`pull request ${jobs.dates.number}: `));
  ok(arch('open', '--module', 'orders', '--correction', 'a second correction'), /added to the conversion's work: a second correction/);
  assert.deepEqual(w.get('/job', { pr: String(jobs.orders.number) }).work.corrections, ['a second correction']);
  ok(arch('next-job'), /no free slot: slots in use 3 of 3/);
  throughout();
});

test('R26: while the owner\'s stop stands, next-job, open and merge refuse and say so; nothing is opened or merged; lifted, they go on', () => {
  ok(coordinator('state', 'write', 'stop', '--from', fileOf({ stopped: true, words: 'Instruction: stop' })), /the stop stands/);
  const before = writes(w);
  ok(arch('next-job'), /the owner's stop stands: none handed out/);
  ok(arch('branch', 'job/calendar.1'));
  refused(arch('open', '--module', 'calendar'), /the owner's stop stands: "Instruction: stop"; nothing is opened/);
  refused(arch('merge', String(jobs.dates.number)), /the owner's stop stands/);
  ok(p4(w, 'check', checkout(w), 'check-next', '--session', 'check-0'), /the owner's stop stands: no module is given; end this session and tell ARCH/);
  refused(arch('round', 'open', '--tranche', 't9'), /the owner's stop stands: "Instruction: stop"; no tranche is opened while it does/);
  assert.equal(writes(w), before, 'GitHub was asked to write nothing');
  assert.equal(sql(w, 'SELECT COUNT(*) AS n FROM jobs')[0].n, 3);
  throughout();
  ok(coordinator('state', 'write', 'stop', '--from', fileOf({ stopped: false, words: 'Instruction: go on' })), /the stop is lifted/);
  ok(arch('next-job'), /no free slot/);
});

// ============================================================================================================================
// 3. A job works
// ============================================================================================================================

test('R36: push sends the job\'s branch rows, and on a second push only those that differ (none); preflight is printed', () => {
  const j = jobs.dates;
  j.commit(conversionTest('dates'), 'dates: converted');
  const first = ok(j.p4('push'), /sent dates's rows that differ \((\d+) written\)/);
  assert.match(first, /preflight: a merge of this branch changes no part of an item the module already offers/);
  const line = sql(w, 'SELECT COUNT(*) AS n FROM interface WHERE module = ? AND line = ?', 'dates', String(j.number))[0].n;
  assert.ok(line > 0, 'the branch\'s interface rows are on its line');
  ok(j.p4('push'), /dates's rows in the store are those of [0-9a-f]{10} already/);
  throughout();
});

test('R12, R13, R14: test takes in the newest shared code, runs the module\'s tests once, records the run and writes the verdict; ready marks it', () => {
  const j = jobs.dates;
  const t = finish(j);
  assert.match(t, new RegExp(`with the shared commit ${short(tranche())}`), 'the push inside test names the shared commit it took in');
  assert.equal((t.match(/dates: started, check then/g) || []).length, 1, 'the module\'s tests run once');
  const headNow = j.pr().head.sha;
  git(['merge-base', '--is-ancestor', tranche(), headNow], { cwd: j.dir });
  const row = w.get('/job', { pr: String(j.number) });
  assert.deepEqual([row.run.commit, row.run.result, row.ready], [headNow, 'pass', true]);
  assert.deepEqual(verdicts(j.number), [{ commit: headNow, result: 'pass' }]);
  assert.equal(j.pr().draft, false);
  throughout();
});

test('R14: the required run (run verdict) passes on the head the verdict names and fails on a head with no verdict, running no test', () => {
  const j = jobs.dates;
  const comment = w.gh.s.comments.find((c) => c.on === j.number && parseBlock(c.body, VERDICT_MARK));
  const file = fileOf(comment.body);
  const headNow = j.pr().head.sha;
  ok(p4(w, 'job', j.dir, 'run', 'verdict', '--head', headNow, '--verdict', file), /Passed: the tests passed at/);
  const other = 'f'.repeat(40);
  refused(p4(w, 'job', j.dir, 'run', 'verdict', '--head', other, '--verdict', file), /the verdict is for [0-9a-f]{10}, not the head ffffffffff/);
  refused(p4(w, 'job', j.dir, 'run', 'verdict', '--head', other, '--verdict', fileOf('')), /no verdict on the pull request/);
});

test('R8: running plus finished-and-waiting stay within 1.5 times the slots; a walking session counts in the slots; a blocked job uses none', () => {
  finish(jobs.orders, conversionTest('orders'), 'orders: converted');
  // dates and orders ready, invoice working: 1 running, 2 waiting; 3 slots, ⌈1.5 × 3⌉ = 5 at most running and waiting
  // (process/decisions/round.md point 1; audit round 2: the cap rounds up)
  assert.deepEqual((({ running, jobs_ready, free, cap }) => ({ running, jobs_ready, free, cap }))(w.get('/slots')), { running: 1, jobs_ready: 2, free: 2, cap: 5 });
  // a walking session (recorded from ARCH's session listing) takes a slot: 2 running + 2 waiting, one slot left within the cap
  ok(arch('sessions', '--from', fileOf([{ id: 'walk-session-0', role: 'walk', status: 'running' }])), /sessions: 1 recorded/);
  assert.deepEqual((({ running, walks, in_use, free }) => ({ running, walks, in_use, free }))(w.get('/slots')), { running: 2, walks: 1, in_use: 2, free: 1 });
  ok(arch('next-job'), /slots in use 2 of 3/);
  // invoice's job waits on dates and orders (job.md rule 7: push --blocked): blocked, it uses no slot
  const i = jobs.invoice;
  ok(i.p4('push', '--blocked', 'dates,orders', 'its conversion waits for both providers\' conversions'), /blocked by dates and orders/);
  assert.deepEqual(w.get('/job', { pr: String(i.number) }).block, { words: 'dates, orders: its conversion waits for both providers\' conversions', cause: ['dates', 'orders'] });
  assert.deepEqual((({ running, jobs_blocked, free }) => ({ running, jobs_blocked, free }))(w.get('/slots')), { running: 1, jobs_blocked: 1, free: 2 });
  ok(arch('sessions'), /"walk_sessions": 1/);
  // the walking session ends: ROOT records it archived from its listing (root.md rule 1)
  ok(root('sessions', '--from', fileOf({ sessions: [{ id: 'walk-session-0', archived: true }] })), /1 archived/);
  assert.equal(w.get('/slots').walks, 0);
  throughout();
});

// ============================================================================================================================
// 4. merge
// ============================================================================================================================

test('R18: a ready job\'s merge waits while a job is open on a module it directly uses, and goes once that provider merged; the merge step is recorded', () => {
  const o = jobs.orders;
  ok(arch('merge-queue'), new RegExp(`^${jobs.dates.number} \\(dates\\): may merge\\n${o.number} \\(orders\\): waits for the open job of dates`, 'm'));
  const waits = ok(arch('merge', String(o.number)), new RegExp(`waits for dates \\(pull request ${jobs.dates.number}\\)`));
  assert.match(waits, /not merged: orders uses a module whose job is open \(requirement 18\)/);
  assert.equal(o.pr().merged_at ?? null, null);
  // the provider merges
  const d = jobs.dates;
  const countBefore = settings().merges;
  ok(arch('merge', String(d.number)), /conversion: merge \d+/);
  const sha = w.gh.getPR('o/product', d.number).merge_commit_sha;
  // the merge row; the count raised; the commit the rows describe set
  assert.deepEqual(mergeRows().at(-1), { commit_id: sha, pr: String(d.number), module: 'dates', kind: 'conversion', count: countBefore + 1, round: 1 });
  assert.equal(settings().merges, countBefore + 1);
  assert.equal(settings().commit, sha);
  // the job's row and its branch rows gone; the module converted
  assert.deepEqual(sql(w, 'SELECT pr FROM jobs WHERE module = ?', 'dates'), []);
  assert.deepEqual(sql(w, 'SELECT COUNT(*) AS n FROM uses WHERE line = ?', String(d.number)), [{ n: 0 }]);
  assert.deepEqual(sql(w, 'SELECT COUNT(*) AS n FROM interface WHERE line = ?', String(d.number)), [{ n: 0 }]);
  assert.equal(mod('dates').converted, true);
  // the module's current rows are those of the merged code
  git(['fetch', '-q', 'origin', 'tranche'], { cwd: w.arch });
  const st = store(w.cfg, { transport: w.transport });
  assert.equal(rowChanges(st, 'dates', '', readBranch({ repoDir: w.arch, head: sha, module: 'dates' })).count, 0, 'dates\' current rows are those read at its merge commit');
  // a conversion's merge tells no one (R24)
  assert.deepEqual(notices(), []);
  // design/02 l.35: invoice's block names dates and orders; dates merged, it still waits for orders
  assert.deepEqual(w.get('/job', { pr: String(jobs.invoice.number) }).block?.cause, ['orders']);
  // now orders merges
  const om = ok(arch('merge', String(o.number)), /conversion: merge \d+/);
  assert.equal(mod('orders').converted, true);
  assert.equal(w.get('/job', { pr: String(jobs.invoice.number) }).block, null, 'each module it named has merged: invoice\'s job is made ready again');
  assert.match(om, new RegExp(`unblocked: pull request ${jobs.invoice.number} \\(invoice\\): each module it waited for has merged; message it to go on`));
  throughout();
});

test('R2, R3, R10: the slots refill after the merges; the rest of the conversions are handed out, done and merged in order', () => {
  finish(jobs.invoice, conversionTest('invoice'), 'invoice: converted');
  ok(arch('merge', String(jobs.invoice.number)), /conversion: merge \d+/);
  assert.deepEqual(w.get('/plan').hand_out, ['calendar', 'stamp', 'report']);
  for (const m of ['calendar', 'stamp', 'report']) jobs[m] = handOut(m);
  for (const m of ['calendar', 'stamp', 'report']) finish(jobs[m], conversionTest(m), `${m}: converted`);
  ok(arch('merge', String(jobs.calendar.number)), /conversion: merge \d+/);
  // the owner's decision of 11 December (process/decisions/job-commands.md) and his "17. as recommended" of 15 December (audit
  // N12): where GitHub answers that the required check is in progress, merge asks it to merge again every 30 s, up to ten
  // minutes, and goes on where GitHub merges; no check run is read
  const real = w.gh.mergePR;
  let asks = 0;
  const inProgress = { merged: false, message: 'Required status check "module-tests" is in progress.' };
  w.gh.mergePR = (...args) => (++asks <= 2 ? inProgress : real(...args));
  const st1 = ok(arch('merge', String(jobs.stamp.number)), /is in progress: asking it to merge again every 30 s, up to ten minutes/);
  assert.match(st1, /conversion: merge \d+/);
  assert.equal(asks, 3);
  // a check that never ends: after ten minutes, merge fails saying so, and nothing is merged or recorded
  asks = 0;
  w.gh.mergePR = () => { asks += 1; return inProgress; };
  const count = settings().merges;
  refused(arch('merge', String(jobs.report.number)), /not merged: after ten minutes GitHub still says the required check's run on [0-9a-f]{10} is in progress/);
  assert.equal(asks, 21);
  assert.equal(settings().merges, count);
  assert.equal(jobs.report.pr().merged_at ?? null, null);
  w.gh.mergePR = real;
  ok(arch('merge', String(jobs.report.number)), /conversion: merge \d+/);
  assert.deepEqual(w.get('/modules').modules.map((m) => [m.name, m.converted]), MODULES.map((m) => [m, m !== 'legacy']));
  // legacy is outside the conversion purpose's focus; every converted module is settled
  assert.deepEqual(w.get('/modules').modules.filter((m) => m.state === 'settled').map((m) => m.name), ['invoice', 'calendar', 'stamp']);
  ok(arch('next-job'), /none ready|waiting for the next round/);
  // ARCH takes each conversion's report (§2 conversion reports: deleted when ARCH has taken it)
  ok(arch('report', 'take'), /conversion reports not yet taken: calendar, dates, invoice, orders, report, stamp/);
  for (const m of MODULES.slice(0, 6)) ok(arch('report', 'take', m), /"converted"/);
  ok(arch('report', 'take'), /no conversion report waits/);
  assert.deepEqual(sql(w, 'SELECT * FROM reports'), []);
  throughout();
});

// ============================================================================================================================
// 8 (first half). A purpose that sends no notices, and the full round after it
// ============================================================================================================================

/** ARCH's own pull request (not a job's): its branch, its change, pushed and opened; ARCH tests it where it changes code. */
function archWork(name, files, title) {
  const dir = checkout(w);
  ok(arch('branch', name));
  git(['fetch', '-q', 'origin', name], { cwd: dir });
  git(['checkout', '-q', '-B', name, 'FETCH_HEAD'], { cwd: dir });
  commit(dir, files, title);
  ok(p4(w, 'arch', dir, 'push'));
  const n = Number(ok(p4(w, 'arch', dir, 'open', '--title', title)).match(/pull request (\d+)/)[1]);
  return { dir, number: n, p4: (...argv) => p4(w, 'arch', dir, ...argv) };
}
const checkSession = {};
/** ARCH starts check session n (`check-text`); the session gets its own checkout. */
function startCheck(k) {
  const text = ok(arch('check-text', String(k)), new RegExp(`You are check session ${k}`));
  assert.match(text, new RegExp(`check-next --session check-${k}`));
  const dir = checkout(w);
  checkSession[k] = { dir, next: () => p4(w, 'check', dir, 'check-next', '--session', `check-${k}`) };
  return checkSession[k];
}

test('§3 ("a merge recorded while the current purpose sends no notices writes no notice rows"): ARCH\'s change to dates\' files under the conversion purpose tells no one', () => {
  const a = archWork('work/holidays', { 'src/dates/holidays.txt': '1-1\n12-25\n' }, 'dates: one more holiday');
  ok(a.p4('test', String(a.number)), /scope: whole module/);
  ok(a.p4('ready', String(a.number)), /is ready/);
  ok(arch('merge', String(a.number)), /other: merge \d+/);
  assert.equal(mergeRows().at(-1).kind, 'other');
  assert.deepEqual(notices(), [], 'calendar reads dates\' files by path, and is not told: the purpose sends no notices');
  throughout();
});

test('audit round 6 jobs new 4 (a failing check left at a head that holds a pass): a repeat test asks GitHub for a run, so the stale check needs no new commit; GitHub judges no head again at the merge', () => {
  const a = archWork('work/dates-notes', { 'src/dates/notes.txt': 'kept by hand\n' }, 'dates: a note');
  ok(a.p4('test', String(a.number)), /run recorded in the store/);
  ok(a.p4('ready', String(a.number)), /is ready/);
  // the run of an event that ended before the verdict was written (a push's synchronize run): failing at this very head
  const pr = w.gh.getPR('o/product', a.number);
  pr.check = { head: pr.head.sha, ok: false, why: `no verdict on the pull request; run p4 test at ${short(pr.head.sha)}` };
  refused(arch('merge', String(a.number)), /Required status check "module-tests" is failing/);
  const before = writes(w);
  ok(a.p4('test', String(a.number)), /nothing is run again[\s\S]*put pull request \d+ to draft and marked it ready again/);
  assert.ok(writes(w) > before, 'GitHub was asked for a run');
  ok(arch('merge', String(a.number)), /other: merge \d+/);
  throughout();
});

test('§3 "A full round", R4: plan advance first records the merge made outside the tool under the purpose it was made in, then the purpose that sends notices begins the full round', () => {
  const outside = mergeOutside(w, 'work/outside-1', { 'src/dates/holidays.txt': '1-1\n12-25\n12-26\n' });
  const before = settings().merges;
  // coordinator.md: "for a purpose's-end stop, record that purpose's name (from the plan) in the note, so the tool arms his stop
  // when the plan advances past it". The owner asks to stop at the end of 'all work', the purpose after the current one.
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [{ kind: 'stop-after-purpose', purpose: 'all work', words: 'Instruction: stop at the end of all work' }] })), /scheduled stop: at the end of the purpose/);
  let adv = arch('plan', 'advance');
  purposeStop = { out: adv.out, stopped: settings().stop?.stopped === true, current: settings().current.name };
  if (purposeStop.stopped) {
    // the tool stopped at the end of 'convert': lift it and clear the note (the owner's "clear" word), so the story goes on
    ok(coordinator('state', 'write', 'stop', '--from', fileOf({ stopped: false, words: 'Instruction: go on' })), /the stop is lifted/);
    adv = arch('plan', 'advance');
  } else {
    ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [] })), /scheduled stop is cleared/);
  }
  const out = ok(adv);
  const recordedAt = out.indexOf(`recorded ${short(outside.sha)} (pull request ${outside.n}), other: merge ${before + 1}`);
  const leftAt = out.indexOf('left purpose 1; current: 2. all work: ordinary');
  assert.ok(recordedAt >= 0 && leftAt > recordedAt, out);
  assert.match(out, /a full round begins: every converted module is told of its whole module/);
  // one whole-module notice for every converted module, at the present count; none for legacy, not converted
  assert.deepEqual(notices().map((n) => [n.module, n.provider, n.item, n.part, n.count]), MODULES.slice(0, 6).sort().map((m) => [m, '', '', '', before + 1]));
  throughout();
});

let purposeStop;
test('Build text 5 §3, coordinator.md ("record that purpose\'s name in the note, so the tool arms his stop when the plan advances past it"): a stop at the end of a later purpose does not stop the plan at the end of the current one', () => {
  assert.equal(purposeStop.stopped, false, `plan advance out of 'convert', the note naming 'all work': ${purposeStop.out}`);
});

test('R3, R25: a told module frozen until the round ends is still checked; a pass deletes its rows and writes nothing to GitHub; one with other work waits for the next round', () => {
  const out = ok(arch('next-job'), /check: 3 module\(s\) wait whose only work is notices \(invoice, calendar, stamp\); start a check session/);
  assert.match(out, /slots in use 0 of 3/);
  assert.equal(w.get('/plan').frontier, 5, 'report (place 5) merged this round: every module up to it is frozen');
  const c = startCheck(1);
  assert.equal(w.get('/slots').checks, 1, 'a check session counts within the slots (R8)');
  const before = writes(w);
  for (const m of ['invoice', 'calendar', 'stamp']) {
    const r = ok(c.next(), new RegExp(`module: ${m}, 1 notice row\\(s\\)`));
    assert.match(r, /whole module, because a notice of the whole module waits/);
    assert.match(r, new RegExp(`passed: 1 notice row\\(s\\) of ${m} deleted`));
    assert.deepEqual(notices(m), []);
  }
  ok(c.next(), /none waits: end this session, and tell ARCH/);
  assert.equal(writes(w), before, 'a check writes nothing to GitHub');
  assert.deepEqual(sql(w, "SELECT id FROM sessions WHERE role = 'check'"), [], 'the session\'s row goes when the store answers none');
  ok(arch('next-job'), /none ready\nwaiting for the next round \(frozen this round\): dates, orders, report/);
  throughout();
});

// ============================================================================================================================
// 7 (first). A round's freeze ends with the round
// ============================================================================================================================

let moduleFirst;
test('R3: round open starts the next round; the modules frozen until now are handed out, each job taking its notice with its other work', () => {
  ok(arch('round', 'open'), /opened t1 round 2/);
  assert.equal(w.get('/plan').frontier, null);
  // R9 ("only your word puts one ahead"), build text 5 §2-3: the owner puts report first; the coordinator writes the note
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [{ kind: 'module-first', module: 'report', written: '2026-11-20T10:25Z', words: 'Instruction: do report first' }] })), /wrote standing-notes/);
  moduleFirst = { next: arch('next-job').out, plan: w.get('/plan').hand_out };
  assert.deepEqual(w.get('/plan').hand_out, ['report', 'dates', 'orders'], 'R9: the owner\'s word puts report first (audit 91)');
  for (const m of ['dates', 'orders', 'report']) {
    jobs[m] = handOut(m);
    const row = w.get('/job', { pr: String(jobs[m].number) });
    assert.equal(row.kind, 'ordinary');
    assert.deepEqual(row.work.requirements, ['R2']);
    assert.deepEqual(row.work.notices.map((n) => [n.provider, n.item, n.part]), [['', '', '']], 'the whole-module notice is handed out with the requirement');
    assert.match(jobs[m].opened, /notice of the whole module, at merge \d+/);
  }
  throughout();
});

// ============================================================================================================================
// 5. Telling
// ============================================================================================================================

test('R12, R25: a job with other work tests once for its whole-module notice and its own change; the pass deletes the notice; report is ready, orders goes on working', () => {
  finish(jobs.report, { 'process/modules/report.md': REQS('report', ['met', 'met']) }, 'report: R2');
  assert.deepEqual(notices('report'), []);
  const o = jobs.orders;
  o.commit({ 'process/modules/orders.md': REQS('orders', ['met', 'met']) }, 'orders: R2');
  // job.md rule 6: not a notice of the whole module: it is left, and needs a run
  ok(o.p4('push', '--notice-nothing', 'orders only marks R2 met'), /not answered: notice of the whole module, at merge \d+[^\n]*; it needs a run \(p4 test\)/);
  assert.equal(notices('orders').length, 1);
  ok(o.p4('test', '--branch', o.branch), /scope: whole module, because a notice of the whole module waits/);
  assert.deepEqual(notices('orders'), []);
  assert.equal(w.get('/job', { pr: String(o.number) }).ready, false, 'orders goes on working');
  throughout();
});

test('§3 "Push": preflight warns, before the merge, what a merge of the branch would change and whom it would tell', () => {
  const d = jobs.dates;
  d.commit({ 'src/dates/index.mjs': NARROWED, 'process/modules/dates.md': REQS('dates', ['met', 'met']) }, 'dates: parseDay accepts only the first day');
  const out = ok(d.p4('push'), /preflight \(a warning; nothing is sent/);
  assert.match(out, /parseDay: changed/);
  for (const m of ['orders', 'stamp', 'report', 'calendar']) assert.match(out, new RegExp(`would tell [^\\n]*${m}`));
  assert.doesNotMatch(out, /would tell [^\n]*legacy/, 'legacy, not converted, would be told of nothing');
  assert.match(out, new RegExp(`open jobs it would tell: [^\\n]*orders \\(pull request ${jobs.orders.number}\\)`));
  assert.deepEqual(notices().filter((n) => n.module !== 'dates'), [], 'nothing is sent at a push (dates\' own whole-module notice waits for its own test)');
  throughout();
});

test('R23, R24: dates\' narrowing, merged, tells each module that uses parseDay and the one that reads its files; not legacy, not converted', () => {
  const d = jobs.dates;
  ok(d.p4('test', '--branch', d.branch));
  ok(d.p4('ready', '--branch', d.branch));
  const out = ok(arch('merge', String(d.number)), /ordinary: merge (\d+)/);
  const count = Number(out.match(/ordinary: merge (\d+)/)[1]);
  assert.match(out, new RegExp(`told: pull request ${jobs.orders.number} \\(orders\\) is working: message it; it takes the notice in at its p4 test`));
  assert.match(out, new RegExp(`told: pull request ${jobs.report.number} \\(report\\) is ready: message it to run p4 test now`));
  assert.deepEqual(notices().map((n) => [n.module, n.provider, n.item, n.part, n.count]), [
    ['calendar', 'dates', '', 'files', count],
    ['orders', 'dates', 'parseDay', '', count],
    ['report', 'dates', 'parseDay', '', count],
    ['stamp', 'dates', 'parseDay', '', count],
  ]);
  assert.deepEqual(mod('dates').requirements, [], 'the merged file marks R2 met: its row is gone');
  throughout();
});

test('R25 (a working job): its notice row is there; its p4 test covers it, and the pass deletes exactly that row', () => {
  const o = jobs.orders;
  assert.match(ok(o.p4('results', '--branch', o.branch)), /waiting: notice of dates parseDay, at merge \d+: cannot stand in/);
  ok(arch('results', String(o.number)), /waiting: notice of dates parseDay/);
  ok(o.p4('related', String(o.number)), new RegExp(`related tests of orders for pull request ${o.number}: [\\s\\S]*test/orders/`));
  // the narrowing breaks orders' use (its check finds the disagreement): the job changes orders to accept what parseDay accepts
  o.commit({ 'src/orders/index.mjs': ORDERS('@param {"2026-01-01"} t') }, 'orders: orderYear accepts what parseDay accepts');
  ok(o.p4('push'));
  const t = ok(o.p4('test', '--branch', o.branch), /covering 1 notice row\(s\) \(1 deleted\)/);
  assert.match(t, /lacked tranche's newest commit/, 'the job took in dates\' merge before testing (R13)');
  assert.deepEqual(notices('orders'), []);
  assert.equal(notices().length, 3, 'only orders\' row was deleted');
  ok(o.p4('ready', '--branch', o.branch));
  throughout();
});

test('R19, R25 (a ready job): its earlier pass no longer lets it merge; it runs p4 test again in its own session and stays ready on a pass', () => {
  const r = jobs.report;
  refused(arch('merge', String(r.number)), /1 notice\(s\) wait for report: its job runs p4 test/);
  assert.equal(w.get('/merge-check', { pr: String(r.number) }).may, false);
  const t = ok(r.p4('test', '--branch', r.branch), /covering 1 notice row\(s\) \(1 deleted\)/);
  assert.match(t, /put pull request \d+ to draft and marked it ready again/);
  assert.equal(w.get('/job', { pr: String(r.number) }).ready, true, 'it stays ready');
  assert.equal(r.pr().draft, false);
  assert.equal(w.get('/merge-check', { pr: String(r.number) }).may, true);
  throughout();
});

test('R25 (no open job, notices its only work): next-job says to start a check session; check-next runs the related tests on the newest code; a pass deletes the rows and writes nothing to GitHub', () => {
  ok(arch('next-job'), /check: 2 module\(s\) wait whose only work is notices \(calendar, stamp\)/);
  const c = startCheck(2);
  const before = writes(w);
  const prsBefore = JSON.stringify(w.gh.s.prs);
  const one = ok(c.next(), /module: calendar, 1 notice row\(s\)/);
  assert.match(one, new RegExp(`at ${short(tranche())}: `), 'on the newest shared code');
  assert.match(one, /passed: 1 notice row\(s\) of calendar deleted/);
  const two = ok(c.next(), /module: stamp, 1 notice row\(s\)/);
  assert.match(two, /related, because 1 related test file\(s\)/);
  assert.match(two, /passed: 1 notice row\(s\) of stamp deleted/);
  ok(c.next(), /none waits/);
  assert.equal(writes(w), before);
  assert.equal(JSON.stringify(w.gh.s.prs), prsBefore);
  assert.deepEqual(notices(), []);
  throughout();
});

test('R18, R23 (the chain dates <- orders <- invoice): orders merges; its own narrowing tells invoice, which has no open job', () => {
  const out = ok(arch('merge', String(jobs.orders.number)), /ordinary: merge \d+/);
  assert.doesNotMatch(out, /told: pull request/);
  assert.deepEqual(notices().map((n) => [n.module, n.provider, n.item, n.part]), [['invoice', 'orders', 'orderYear', '']]);
  throughout();
});

test('R25 (a failed check): invoice\'s check fails; its rows are marked "check failed"; it gets a told job handed those rows, which cannot answer "nothing to change"', () => {
  const c = startCheck(3);
  const out = ok(c.next(), /module: invoice/);
  assert.match(out, /failed: invoice's notice row\(s\) are marked "check failed"; it needs a job/);
  assert.deepEqual(notices('invoice').map((n) => [n.failed, n.holder]), [[1, null]]);
  ok(c.next(), /none waits/);
  ok(arch('next-job'), /module: invoice\nwork: 1 notice row\(s\)\nkind: told/);
  // R9: with no slot free (the owner's slot number, 0, written by the coordinator as a standing note: with one, ⌈1.5 × 1⌉ = 2
  // would leave a slot for report's one finished job, audit round 2), a told module earlier than the latest running job
  // (report, ready, place 5) starts at once, above the slot number, as it is not frozen
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [...standingNotes(), { kind: 'slot-number', number: 0, written: '2026-11-20T11:00Z', words: 'Instruction: no slot' }] })), /the slot number is 0/);
  assert.equal(w.get('/slots').free, 0);
  const p = w.get('/plan');
  assert.deepEqual([p.hand_out, p.at_once], [[], ['invoice']]);
  ok(arch('next-job'), /module: invoice\n[\s\S]*invoice is told and earlier than the latest running job: it starts at once, above the slots/);
  jobs.invoice = handOut('invoice');
  const j = jobs.invoice;
  assert.equal(w.get('/job', { pr: String(j.number) }).kind, 'told');
  // audit 24: the notice's one line says what the part was and what it is
  assert.match(j.opened, /notice of orders orderYear, at merge \d+: cannot stand in: \(arg0: string\) -> \(arg0: "2026-01-01"\) \(its check failed\)/);
  const no = j.p4('push', '--notice-nothing', 'invoiceLine only formats the year');
  assert.match(no.out, /not answered: notice of orders orderYear.*\(its check failed\); it needs a run \(p4 test\)/);
  assert.equal(notices('invoice').length, 1, 'the row stays');
  j.commit({ 'src/invoice/index.mjs': INVOICE('@param {"2026-01-01"} t') }, 'invoice: accepts what orderYear accepts');
  ok(j.p4('push'));
  ok(j.p4('test', '--branch', j.branch), /covering 1 notice row\(s\) \(1 deleted\)/);
  ok(j.p4('ready', '--branch', j.branch));
  ok(arch('merge', String(j.number)), /told: merge \d+|ordinary: merge \d+/);
  // the owner's slot number back to 3
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [...standingNotes(), { kind: 'slot-number', number: 3, written: '2026-11-20T11:30Z', words: 'Instruction: three slots' }] })), /the slot number is 3/);
  // build text 5 §3: the owner holds report's merge; merge says so and merges nothing; he lifts it, and it merges
  const r = jobs.report;
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [...standingNotes(), { kind: 'held-merge', pull_request: r.number, written: '2026-11-20T11:40Z', words: 'Instruction: hold the merge of report' }] })), /wrote standing-notes/);
  ok(arch('merge', String(r.number)), new RegExp(`held: the owner holds pull request ${r.number} \\("Instruction: hold the merge of report"\\); not merged`));
  assert.equal(r.pr().merged_at ?? null, null);
  const lifted = standingNotes().map((x) => (x.kind === 'held-merge' ? { ...x, ended: 'lifted' } : x));
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: lifted })), /left out as ended/);
  assert.deepEqual(standingNotes().filter((x) => x.kind === 'held-merge'), []);
  // the module-first note ends with report's job's merge: the store's step that records it takes it out of the standing notes
  // (his answer to point 9 of 15 Dec 2026, "9. as recommended": PROCESS's recommendation)
  ok(arch('merge', String(r.number)), /ordinary: merge \d+/);
  assert.deepEqual(standingNotes(), []);
  assert.deepEqual(notices(), []);
  throughout();
});

test('R9 ("only your word puts one ahead"), build text 5 §2 (module-first): the owner\'s word puts report ahead of dates and orders in the hand-out', () => {
  assert.match(moduleFirst.next, /^module: report\n/, `next-job with report put first: ${moduleFirst.next}`);
});

// ============================================================================================================================
// 7 and 9. Flaws, the freeze, the next round
// ============================================================================================================================

const flaws = () => sql(w, 'SELECT id, module, handed, state, fixed_by FROM flaws ORDER BY id');

let walkIssue;
test('Build text 3, arch.md rule 4 (walks): walk open, the walking session recorded in the round and in the slots, walk text, walk write, walk read, walk areas, walk close; the owner\'s full external walk note ends when the walk is recorded', () => {
  const opened = ok(arch('walk', 'open', 'internal'), /walk issue (\d+) for the internal walk/);
  walkIssue = Number(opened.match(/walk issue (\d+)/)[1]);
  const walk = settings().round.walks.find((x) => x.kind === 'internal');
  assert.equal(walk.issue, walkIssue);
  // ARCH records the walking session in the round (state write round) and from its session listing (sessions --from)
  ok(arch('state', 'write', 'round', '--from', fileOf({ tranche: 't1', round: 2, walks: [{ ...walk, sessions: [{ number: 1, session: 'walk-session-1', live: true }] }] })), /wrote the round: t1 round 2/);
  assert.deepEqual(settings().round.walks.find((x) => x.kind === 'internal').sessions, [{ number: 1, session: 'walk-session-1', live: true }]);
  ok(arch('sessions', '--from', fileOf([{ id: 'walk-session-1', role: 'walk', status: 'running' }])), /1 recorded/);
  assert.equal(w.get('/slots').walks, 1, 'a walking session takes a slot (R8)');
  const text = ok(arch('walk', 'text', '1'), new RegExp(`walk issue|${walkIssue}`));
  assert.match(text, new RegExp(String(walkIssue)));
  // the walking session writes its one comment, then rewrites it in place
  const walker = checkout(w);
  const flawText = 'flaw: F1\nmodule: dates\nthe calendar page shows no week start\n\nobservation: O1\nthe footer is fine\n';
  ok(p4(w, 'walker', walker, 'walk', 'write', String(walkIssue), '--session', '1', '--from', fileOf(flawText)), /wrote walking session 1's comment/);
  ok(p4(w, 'walker', walker, 'walk', 'write', String(walkIssue), '--session', '1', '--from', fileOf(flawText)), /rewrote walking session 1's comment/);
  ok(arch('walk', 'read', String(walkIssue)), /flaw: F1/);
  ok(arch('walk', 'read', String(walkIssue), 'F1'), /^flaw: F1\nmodule: dates\nthe calendar page shows no week start$/m);
  ok(arch('walk', 'areas'), /candidate areas for t1 round 2/);
  ok(root('sessions', '--from', fileOf([{ id: 'walk-session-1', archived: true }])), /1 archived/);
  assert.equal(w.get('/slots').walks, 0);
  // the owner asks for a full external walk; the note ends once the round holds that walk with an outcome (the coordinator
  // reads the record first: report's merge rewrote it, taking out the module-first note, audit round 2)
  ok(coordinator('state', 'read', 'standing-notes'));
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [{ kind: 'full-external-walk', tranche: 't1', written: '2026-11-20T12:00Z', words: 'Instruction: walk everything' }] })), /wrote standing-notes/);
  assert.deepEqual(standingNotes().map((x) => x.kind), ['full-external-walk']);
  const ext = Number(ok(arch('walk', 'open', 'external'), /walk issue (\d+) for the external walk/).match(/walk issue (\d+)/)[1]);
  const walks = settings().round.walks.map((x) => (x.kind === 'external' ? { ...x, full: true, outcome: 'without flaws' } : x));
  ok(arch('state', 'write', 'round', '--from', fileOf({ tranche: 't1', round: 2, walks })), /wrote the round/);
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: standingNotes() })), /left out as ended/);
  assert.deepEqual(standingNotes(), []);
  ok(arch('walk', 'close', String(ext)), /closed walk issue/);
  throughout();
});

test('R3, R7, §2 flaws: flaws from a walk are placed on modules; one on a module frozen this round waits for the next round; one is set aside and stops being work; round open starts round 3', () => {
  ok(arch('flaw', '--module', 'dates', '--words', 'walk: the calendar page shows no week start'), /recorded flaw 1 of dates/);
  ok(arch('flaw', '--module', 'report', '--words', 'walk: the report footer is cut'), /recorded flaw 2 of report/);
  ok(arch('flaw', '--module', 'stamp', '--words', 'walk: the stamp is printed twice'), /recorded flaw 3 of stamp/);
  ok(arch('flaw', '--module', 'dates', '--words', 'walk: the calendar page shows no week start'), /the store holds that flaw already: 1/);
  ok(arch('flaw', 'aside', '2'), /set flaw 2 aside/);
  assert.deepEqual(flaws().map((f) => [f.id, f.module, f.state]), [[1, 'dates', 'open'], [2, 'report', 'aside'], [3, 'stamp', 'open']]);
  assert.equal(mod('report').state, 'settled', 'a flaw set aside is not work (R7)');
  ok(arch('next-job'), /none ready\nwaiting for the next round \(frozen this round\): dates, stamp/);
  throughout();
  // R27: the owner's scheduled stop at the end of the round, written by the coordinator, comes at ARCH's round open
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [{ kind: 'stop-after-round', words: 'Instruction: stop after this round' }] })), /scheduled stop: at the end of the round/);
  ok(arch('round', 'open'), /the owner's scheduled stop at the end of round 2 has come; development is stopped/);
  assert.deepEqual([settings().stop.stopped, settings().round.number, settings().scheduled], [true, 2, null]);
  ok(coordinator('state', 'write', 'stop', '--from', fileOf({ stopped: false, words: 'Instruction: go on' })), /the stop is lifted/);
  ok(arch('round', 'open'), /opened t1 round 3/);
  ok(arch('walk', 'close', String(walkIssue)), new RegExp(`closed walk issue ${walkIssue}`));
  ok(arch('next-job'), /module: dates\nwork: flaws 1\nkind: ordinary/);
  for (const m of ['dates', 'stamp']) jobs[m] = handOut(m);
  assert.match(jobs.dates.opened, /flaw 1: walk: the calendar page shows no week start/);
  throughout();
});

test('R24: an addition, a widening and a type error inside an item\'s own code tell no one; calendar, reading dates\' files by path, is told; the flaw handed out is fixed by the merge', () => {
  const d = jobs.dates;
  // job.md: the job reads the walk flaw placed with it, its module's listing and check, and declares an item the same
  ok(d.p4('walk', 'read', String(walkIssue), 'F1'), /the calendar page shows no week start/);
  d.commit({ 'src/dates/index.mjs': ADDED_WIDENED_INSIDE }, 'dates: weekStart; parseDay takes any day again');
  ok(d.p4('listing', 'dates'), /parseDay/);
  ok(d.p4('check', 'dates'), /no disagreement found/);
  ok(d.p4('push', '--same', 'formatDay', 'only its own code changed: what it takes and hands back are the same'), /formatDay keeps its domain and range/);
  assert.deepEqual(w.get('/job', { pr: String(d.number) }).declared.same, ['formatDay']);
  finish(d);
  const out = ok(arch('merge', String(d.number)), /ordinary: merge (\d+)/);
  assert.doesNotMatch(out, /told: pull request/, 'stamp\'s open job is not told');
  const sha = w.gh.getPR('o/product', d.number).merge_commit_sha;
  assert.deepEqual(notices().map((n) => [n.module, n.provider, n.item, n.part]), [['calendar', 'dates', '', 'files']]);
  assert.deepEqual(flaws().find((f) => f.id === 1), { id: 1, module: 'dates', handed: 0, state: 'fixed', fixed_by: sha });
  throughout();
});

test('§4 (a check session\'s request repeated: the same module is given), §3 Hand-out (no job is opened on a module a check session holds), R41 (a dead check session archived: the rows it held wait again)', () => {
  const c = startCheck(4);
  // the session's run is cut short after the store gave it calendar: its result never reaches the store
  w.failNext = (method, path) => method === 'POST' && path.endsWith('/check/result');
  refused(c.next(), /module: calendar, 1 notice row\(s\)[\s\S]*the store did not answer POST \/check\/result/);
  assert.equal(mod('calendar').held, 'check-4');
  assert.equal(mod('calendar').state, 'checking');
  nothingStranded();
  w.n.calendar += 1;
  ok(arch('branch', `job/calendar.${w.n.calendar}`));
  refused(arch('open', '--module', 'calendar'), /calendar is held by check session check-4/);
  // run again, it is given the same module
  w.failNext = (method, path) => method === 'POST' && path.endsWith('/check/result');
  refused(c.next(), /module: calendar \(held by this session already\)/);
  // the session dies: ARCH archives it, and the rows it held wait again for another
  ok(arch('sessions', '--archive', 'check-4'), /archived session check-4; 1 notice row\(s\) it held wait again/);
  assert.equal(mod('calendar').held, null);
  const c5 = startCheck(5);
  ok(c5.next(), /passed: 1 notice row\(s\) of calendar deleted/);
  ok(c5.next(), /none waits/);
  throughout();
});

test('R7: a module\'s third failed run is a design question for ARCH; question settle clears it; the job then passes and merges, fixing its flaw', () => {
  const j = jobs.stamp;
  // job.md rule 7: a failure the job traces to a provider's change is marked so, and is not counted
  j.commit(testFile('stamp', 'twice', "test('R1 the stamp is printed once (dates)', () => assert.equal(0, 1));"), 'stamp: try 0');
  ok(j.p4('push'));
  refused(j.p4('test', '--branch', j.branch, '--provider', 'dates', 'formatDay now prints the stamp twice'), /the fail is recorded as dates's change \(formatDay now prints the stamp twice\), and not counted/);
  assert.equal(mod('stamp').fails, 0);
  for (let k = 1; k <= 3; k++) {
    j.commit(testFile('stamp', 'twice', `test('R1 the stamp is printed once (try ${k})', () => assert.equal(${k}, 0));`), `stamp: try ${k}`);
    ok(j.p4('push'));
    refused(j.p4('test', '--branch', j.branch), /stamp: FAILED/);
    assert.equal(mod('stamp').fails, k);
  }
  assert.equal(mod('stamp').question, true);
  // design/04 l.41 (audit 75): at the third failed run the store records the job blocked with the reason, its slot freed
  ok(j.p4('failed-runs', String(j.number)), /for ARCH: stamp has failed three runs; the store records its job blocked by its module's third failed run, its slot freed: take it as a design question; that block ends with question settle stamp, with the merge of stamp's job, or where a run recorded as a provider's takes the count under three/);
  assert.equal(w.get('/job', { pr: String(j.number) }).question, true);
  ok(arch('ask', 'next'), /design question with ARCH: stamp/);
  ok(arch('owed'), /design question: stamp \(3 failed run\(s\)/);
  ok(arch('question', 'settle', 'stamp'), /stamp's design question is settled/);
  assert.equal(mod('stamp').fails, 0);
  assert.equal(w.get('/job', { pr: String(j.number) }).question, false, 'question settle ends the block');
  assert.equal(mod('stamp').question, false);
  // R14 (audit round 4, jobs new 7): GitHub's required run decides the merge of a head whose run failed: put back to draft by
  // the failed run, it is refused as a draft; marked ready on GitHub by hand, module-tests reads the verdict fail at the head
  const head = j.pr().head.sha;
  assert.deepEqual(verdicts(j.number).map((v) => [v.commit, v.result]), [[head, 'fail']]);
  refused(arch('merge', String(j.number)), /GitHub did not merge pull request \d+: gh: Pull Request is still a draft/);
  // marked ready by a person on GitHub: its ready_for_review event starts the required run (not a write of the tool's)
  w.gh.markReady('o/product', j.number);
  w.gh.s.writes.pop();
  refused(arch('merge', String(j.number)), new RegExp(`GitHub did not merge pull request \\d+: gh: Required status check "module-tests" is failing \\(HTTP 405\\): the verdict at ${short(head)} is fail`));
  assert.equal(w.gh.getPR('o/product', j.number).merged_at ?? null, null, 'not merged');
  w.gh.getPR('o/product', j.number).draft = true;
  finish(j, testFile('stamp', 'twice', "test('R1 the stamp is printed once', () => assert.equal(1, 1));"), 'stamp: printed once');
  // R15: the product moves to a new process version (only process.json's process changes); the job takes the tranche in and
  // pushes: its pass is carried to the new commit, and no test runs
  const cfg = JSON.parse(git(['show', 'origin/tranche:process.json'], { cwd: w.arch }));
  const move = archWork('work/version-move', { 'process.json': { ...cfg, process: { ...cfg.process, version: '4.0.1', commit: 'b'.repeat(40) } } }, 'the move to Process4 4.0.1');
  ok(move.p4('ready', String(move.number)), /no tests needed/);
  ok(arch('merge', String(move.number)), /other: merge \d+/);
  const passed = j.pr().head.sha;
  git(['fetch', '-q', 'origin', 'tranche'], { cwd: j.dir });
  git(['merge', '-q', '--no-edit', 'FETCH_HEAD'], { cwd: j.dir });
  const carried = ok(j.p4('push'), new RegExp(`differs from ${short(passed)} only in the process version: its pass is carried to [0-9a-f]{10}`));
  assert.doesNotMatch(carried, /started, check then/);
  const now = j.pr().head.sha;
  assert.deepEqual([w.get('/job', { pr: String(j.number) }).run.commit, w.get('/job', { pr: String(j.number) }).run.result], [now, 'pass']);
  assert.deepEqual(verdicts(j.number).map((v) => [v.commit, v.result]), [[now, 'pass']]);
  ok(arch('merge', String(j.number)), /ordinary: merge \d+/);
  assert.equal(flaws().find((f) => f.id === 3).state, 'fixed');
  throughout();
});

// ============================================================================================================================
// 6. Repeats and order
// ============================================================================================================================

test('R33: the same merge run twice records once', () => {
  const before = mergeRows();
  const s = settings();
  ok(arch('merge', String(jobs.stamp.number)), /is merged already/);
  assert.deepEqual(mergeRows(), before);
  assert.deepEqual([settings().merges, settings().commit], [s.merges, s.commit]);
});

const CALENDAR2 = `import { readFileSync } from 'node:fs';
/** @returns {string} */
export function holidays() { return readFileSync(new URL('../dates/holidays.txt', import.meta.url), 'utf8'); }
/** @returns {number} */
export function holidayCount() { return holidays().trim().split('\\n').length; }
`;

test('R33, R35, §3: a merge made outside the tool is recorded, in its place, by the next merge before that one; its module\'s own files changed, it is told of its whole module and its new requirement is a row', () => {
  const outside = mergeOutside(w, 'work/calendar-count', { 'src/calendar/index.mjs': CALENDAR2, 'process/modules/calendar.md': REQS('calendar', ['met', 'not yet met']) });
  assert.notEqual(settings().commit, outside.sha);
  const a = archWork('work/readme', { 'README.md': 'the product, its readme\n' }, 'readme');
  ok(a.p4('ready', String(a.number)), /no tests needed/);
  const out = ok(arch('merge', String(a.number)));
  const merged = w.gh.getPR('o/product', a.number).merge_commit_sha;
  const i = out.indexOf(`recorded ${short(outside.sha)} (pull request ${outside.n}), other`);
  const k = out.indexOf(`recorded ${short(merged)} (pull request ${a.number}), other`);
  assert.ok(i >= 0 && k > i, out);
  assert.deepEqual(mergeRows().slice(-2).map((g) => [g.commit_id, g.kind]), [[outside.sha, 'other'], [merged, 'other']]);
  assert.deepEqual(notices().map((n) => [n.module, n.provider, n.item, n.part]), [['calendar', '', '', '']]);
  assert.deepEqual(mod('calendar').requirements, ['R2']);
  throughout();
});

test('R32, R33, §3: a merge whose recording failed (the store did not answer after GitHub merged) stops p4 test, which names it; the next merge records it in its place', () => {
  // the last purpose of the list is done: the default purpose (all work) is current, and legacy's conversion is work now
  // build text 5 §3: the owner's stop at the end of the current purpose ('all work', named in the note) comes at its advance
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [{ kind: 'stop-after-purpose', purpose: 'all work', words: 'Instruction: stop at the end of all work' }] })), /scheduled stop: at the end of the purpose/);
  ok(arch('plan', 'advance'), /the owner's scheduled stop at the end of the current purpose has come; development is stopped/);
  assert.deepEqual([settings().stop.stopped, settings().current.name, settings().scheduled], [true, 'all work', null]);
  ok(coordinator('state', 'write', 'stop', '--from', fileOf({ stopped: false, words: 'Instruction: go on' })), /the stop is lifted/);
  ok(arch('plan', 'advance'), /left purpose 2; current: the default purpose/);
  // calendar (place 3) is frozen until round 3 ends: stamp (place 4) merged in it
  ok(arch('next-job'), /module: legacy/);
  assert.equal(mod('calendar').state, 'frozen');
  ok(arch('round', 'open'), /opened t1 round 4/);
  ok(arch('next-job'),/module: calendar\nwork: requirements R2; 1 notice row\(s\)\nkind: ordinary/);
  for (const m of ['calendar', 'legacy']) jobs[m] = handOut(m);
  // legacy's job reports it waits on calendar: blocked, it uses no slot (R8), and the block names what ends it
  ok(jobs.legacy.p4('push', '--blocked', 'calendar', 'waits for the holiday count'), /blocked by calendar/);
  assert.equal(w.get('/slots').jobs_blocked, 1);
  assert.equal(mod('legacy').state, 'blocked');
  nothingStranded();
  assert.equal(w.get('/job', { pr: String(jobs.legacy.number) }).kind, 'conversion');
  const c = jobs.calendar;
  finish(c, { 'process/modules/calendar.md': REQS('calendar', ['met', 'met']) }, 'calendar: R2');
  const at = settings().commit;
  w.failNext = (method, path) => method === 'POST' && path.endsWith('/merge');
  const out = refused(arch('merge', String(c.number)), /the store did not answer POST \/merge; work pauses until it is back/);
  assert.match(out, /merged pull request \d+ into tranche/);
  const sha = w.gh.getPR('o/product', c.number).merge_commit_sha;
  assert.ok(sha, 'GitHub merged it');
  assert.equal(settings().commit, at, 'the store did not record it');
  assert.equal(w.get('/job', { pr: String(c.number) }).module, 'calendar', 'its job\'s row is still there');
  // legacy's job tests: the shared code holds a merge the store has not recorded
  const l = jobs.legacy;
  // job.md rule 2: a conversion reads what `uses` lists; legacy states no types, so its uses are places outside the standard
  ok(l.p4('uses', 'legacy'), /parseDay/);
  l.commit(conversionTest('legacy'), 'legacy: converted');
  ok(l.p4('push'));
  refused(l.p4('test', '--branch', l.branch), new RegExp(`tranche holds 1 merge\\(s\\) the store has not recorded, after ${short(at)}: ${short(sha)} \\(Merge pull request #${c.number} from job/calendar\\.\\d+\\)\\. ARCH records them with merge`));
  assert.equal(w.get('/job', { pr: String(l.number) }).run, null, 'nothing is run or recorded');
  ok(arch('merge', String(c.number)), new RegExp(`recorded ${short(sha)} \\(pull request ${c.number}\\), ordinary: merge \\d+`));
  blockEnded = w.get('/job', { pr: String(l.number) }).block;
  assert.equal(settings().commit, sha);
  assert.deepEqual(mergeRows().at(-1).commit_id, sha);
  assert.deepEqual(sql(w, 'SELECT pr FROM jobs WHERE module = ?', 'calendar'), []);
  // legacy now tests, is ready and merges: a conversion tells no one
  ok(l.p4('test', '--branch', l.branch));
  ok(l.p4('ready', '--branch', l.branch));
  ok(arch('merge', String(l.number)), /conversion: merge \d+/);
  assert.equal(mod('legacy').converted, true);
  ok(arch('report', 'take', 'legacy'), /"converted"/);
  assert.deepEqual(notices(), []);
  throughout();
});

// ============================================================================================================================
// 10. A version move that changes how the tool reads code
// ============================================================================================================================

test('§3 "A version move that changes how the tool reads code": rows reread brings every module\'s rows to the reading of the code at the rows\' commit, and changes nothing else', () => {
  // rows written by an older reading: one of stamp's uses entries gone from the store
  const key = w.get('/rows', { module: 'stamp' }).uses[0][0];
  w.post('/rows', { module: 'stamp', line: '', uses: { put: [], del: [key] }, interface: { put: [], del: [] } });
  const tables = () => ({ s: settings(), n: notices(), g: mergeRows(), j: sql(w, 'SELECT * FROM jobs'), f: flaws(), r: sql(w, 'SELECT * FROM requirements ORDER BY module, number'), m: sql(w, 'SELECT * FROM modules ORDER BY place') });
  const before = tables();
  const out = ok(arch('rows', 'reread'), /7 module\(s\) read again: (\d+) change\(s\) written/);
  assert.ok(Number(out.match(/read again: (\d+) change/)[1]) >= 1, out);
  const after = tables();
  assert.deepEqual(after, before);
  git(['fetch', '-q', 'origin', 'tranche'], { cwd: w.arch });
  const st = store(w.cfg, { transport: w.transport });
  for (const m of MODULES) assert.equal(rowChanges(st, m, '', readBranch({ repoDir: w.arch, head: settings().commit, module: m })).count, 0, `${m}'s rows are the code's`);
  ok(arch('rows', 'reread'), /7 module\(s\) read again: 0 change\(s\) written/);
  throughout();
});

// ============================================================================================================================
// 11. The tranche ends: first dropped (t1), then, after a tranche of its own, merged into main (t2)
// ============================================================================================================================

let blockEnded;
test('R5, §2 jobs ("block and its cause"; the change in progress: a block ends when the module it names merges): legacy\'s block on calendar ended with calendar\'s merge', () => {
  assert.equal(blockEnded, null, `legacy's block after calendar merged: ${JSON.stringify(blockEnded)}`);
});

test('R45: the roles\' short answers (ask why, depends, happened, told) are calculated from the store', () => {
  ok(arch('ask', 'depends', 'orders'), /orders: settled[^\n]*\nuses: dates\n {2}dates: settled\nused by: invoice/);
  ok(arch('ask', 'happened'), /merges of this tranche, in order:\n {2}1\. opening/);
  ok(arch('ask', 'why', 'report'), /report: settled\n {2}nothing brings it back/);
  ok(arch('ask', 'told', String(jobs.dates.number)), /merge \d+ of pull request \d+ told, of what still waits/);
  ok(arch('merge-queue'), /no job is ready/);
  ok(arch('owed'), /nothing owed/);
});

let archMeaning;
test('R25: a told job with nothing to change records that, naming the rows up to the count it read; they are deleted with no test', () => {
  ok(arch('flaw', '--module', 'report', '--words', 'walk: the report title is wrong'), /recorded flaw 4 of report/);
  // legacy (place 6) merged in round 4: every module is frozen until round 5
  ok(arch('round', 'open'), /opened t1 round 5/);
  jobs.report = handOut('report');
  // §3 "Merge", step 2: a use an open job's branch adds is told too (design section 8: a use added on a branch cannot slip
  // between a provider's merge and its own test)
  ok(arch('flaw', '--module', 'invoice', '--words', 'walk: the invoice shows no day'), /recorded flaw 5 of invoice/);
  jobs.invoice = handOut('invoice');
  jobs.invoice.commit({ 'src/invoice/day.mjs': "import { parseDay } from '../dates/index.mjs';\n/** @param {\"2026-01-01\"} t @returns {number} */\nexport function invoiceDay(t) { return parseDay(t).day; }\n" }, 'invoice: the day');
  ok(jobs.invoice.p4('push'), /sent invoice's rows that differ/);
  const a = archWork('work/parse-first-day', { 'src/dates/index.mjs': NARROWED }, 'dates: parseDay takes the first day only, again');
  // arch.md rule 3 (audit 94): ARCH's own branch has no job row to hold a meaning; push --meaning says to name it at the merge
  archMeaning = { push: a.p4('push', '--meaning', 'parseDay', 'any day; the first day only') };
  ok(a.p4('test', String(a.number)));
  ok(a.p4('ready', String(a.number)));
  const out = ok(arch('merge', String(a.number), '--meaning', 'parseDay', 'any day; the first day only'), /other: merge (\d+)/);
  archMeaning.notice = sql(w, "SELECT what FROM notices WHERE module = 'report' AND item = 'parseDay'")[0]?.what;
  const count = Number(out.match(/other: merge (\d+)/)[1]);
  assert.match(out, new RegExp(`told: pull request ${jobs.report.number} \\(report\\) is working`));
  assert.deepEqual(notices('report').map((n) => [n.provider, n.item, n.count]), [['dates', 'parseDay', count]]);
  const runs = w.gh.s.comments.length;
  ok(jobs.report.p4('push', '--notice-nothing', 'firstMonth passes the one day parseDay accepts', '--notice', String(count)), /1 notice\(s\) need no change .*; 1 deleted/);
  assert.deepEqual(notices('report'), []);
  assert.equal(w.get('/job', { pr: String(jobs.report.number) }).run, null, 'no test ran');
  assert.equal(w.gh.s.comments.length, runs, 'no verdict was written');
  assert.ok(notices().length > 0, 'the others told wait');
  // §3 "Merge": the answer names the open jobs whose module's requirements changed, for ARCH to message
  const r3 = archWork('work/report-r3', { 'process/modules/report.md': REQS('report', ['met', 'met', 'not yet met']) }, 'report: R3');
  ok(r3.p4('ready', String(r3.number)), /no tests needed/);
  ok(arch('merge', String(r3.number)), new RegExp(`requirements changed: pull request ${jobs.report.number} \\(report\\): message it`));
  assert.deepEqual(mod('report').requirements, ['R3']);
  assert.deepEqual(notices('invoice').map((n) => [n.provider, n.item]), [['dates', 'parseDay']], 'invoice is told by the use its open job\'s branch added (its current rows hold none)');
  throughout();
});

test('R24 (a meaning a job declares tells), §3 "Test" ("so every merge after its push sees this branch\'s rows"): a provider merges while a told job\'s p4 test takes in; the job takes in again, and its run covers the row told anew, as the store answered it with the push', () => {
  ok(arch('flaw', '--module', 'dates', '--words', 'walk: the day is read as the day of the year'), /recorded flaw 6 of dates/);
  const d = jobs.dates = handOut('dates');
  d.commit(testFile('dates', 'meaning', "test('R1 the day is the day of the month', () => assert.ok(true));"), 'dates: the day of the month');
  ok(d.p4('push', '--meaning', 'parseDay', 'its day was the day of the year; is now the day of the month'), /declared on the job of pull request \d+: a change of meaning of parseDay/);
  ok(d.p4('test', '--branch', d.branch));
  ok(d.p4('ready', '--branch', d.branch));
  const i = jobs.invoice;
  const [read] = notices('invoice');
  // ARCH merges dates the moment invoice's p4 test sends its rows with the shared commit it took in
  let merged = null;
  w.failNext = (method, path, body) => {
    if (method !== 'POST' || !path.endsWith('/push') || !body?.commit) return false;
    w.failNext = null;
    const role = process.env.P4_ROLE;
    merged = arch('merge', String(d.number));
    process.env.P4_ROLE = role;
    return false;
  };
  const t = ok(i.p4('test', '--branch', i.branch));
  w.failNext = null;
  assert.match(merged.out, /ordinary: merge (\d+)/);
  assert.match(merged.out, new RegExp(`told: pull request ${i.number} \\(invoice\\) is working`), 'the declared meaning tells invoice');
  const count = Number(merged.out.match(/ordinary: merge (\d+)/)[1]);
  assert.match(t, /the store's rows describe [0-9a-f]{10}, newer than [0-9a-f]{10}: taking in again/);
  assert.match(t, new RegExp(`run recorded in the store: pass at [0-9a-f]{10}, covering 1 notice row\\(s\\) \\(1 deleted\\)`));
  assert.ok(count > read.count, 'dates\' merge told invoice anew, at a new count');
  assert.deepEqual(w.get('/job', { pr: String(i.number) }).run.rows.map((r) => r.count), [count], 'the run names the row as the store answered it with the push, at its new count');
  assert.deepEqual(notices('invoice'), [], 'the row told anew is covered');
  // p4 test again at the same head is a repeat (design section 4), and nothing is left for it to cover
  const again = i.p4('test', '--branch', i.branch);
  repeatAfterRetell = { out: again.out, notices: notices('invoice') };
  throughout();
});

let repeatAfterRetell;
test('§3 "Test", §8 ("p4 test takes in again until its branch holds the commit the store\'s rows describe, so a use added on a branch cannot slip between a provider\'s merge and its own test"), §4: no row is left that a repeat at the same head could not cover', () => {
  assert.match(repeatAfterRetell.out, /the store holds a run at [0-9a-f]{10} already: pass/);
  assert.deepEqual(repeatAfterRetell.notices, [], `p4 test again at the same head: ${repeatAfterRetell.out}`);
});

test('R25, job.md rule 6: close --nothing-to-change closes a told job unmerged, its rows deleted with no test and its flaw handed back; with a declared meaning it marks the job ready instead, and its merge tells the declared item\'s users', () => {
  assert.ok(notices('stamp').length && notices('orders').length, JSON.stringify(notices()));
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [{ kind: 'slot-number', number: 5, written: '2026-11-20T13:00Z', words: 'Instruction: five slots' }] })), /the slot number is 5/);
  const fs = Number(ok(arch('flaw', '--module', 'stamp', '--words', 'walk: the stamp is too small'), /recorded flaw (\d+) of stamp/).match(/flaw (\d+)/)[1]);
  const fo = Number(ok(arch('flaw', '--module', 'orders', '--words', 'walk: the order year is the first day\'s'), /recorded flaw (\d+) of orders/).match(/flaw (\d+)/)[1]);
  const s = jobs.stamp = handOut('stamp');
  const o = jobs.orders = handOut('orders');
  const comments = w.gh.s.comments.length;
  const closed = ok(s.p4('close', '--branch', s.branch, '--nothing-to-change', 'newYear passes the one day parseDay accepts'), /notice\(s\) need no change/);
  assert.match(closed, new RegExp(`closed pull request ${s.number} unmerged`));
  assert.deepEqual(notices('stamp'), []);
  assert.equal(s.pr().state, 'closed');
  assert.equal(mod('stamp').job, null);
  assert.deepEqual(flaws().find((f) => f.id === fs), { id: fs, module: 'stamp', handed: 1, state: 'open', fixed_by: null }, 'its flaw goes back to ARCH');
  assert.equal(w.gh.s.comments.length, comments, 'no test ran, no verdict was written');
  // orders' orderYear computes from parseDay: it changes with it, declared first, then closed with nothing to change
  ok(o.p4('push', '--meaning', 'orderYear', 'the year of the day given; the year of the first day'), /a change of meaning of orderYear/);
  ok(o.p4('close', '--branch', o.branch, '--nothing-to-change', 'orderYear reads only the year'), /declares orderYear of orders changed with its provider: it merges, and its merge tells their users/);
  assert.equal(o.pr().state, 'open');
  assert.equal(o.pr().draft, false);
  assert.deepEqual(verdicts(o.number).map((v) => v.result), ['none']);
  ok(arch('merge', String(o.number)), new RegExp(`told: pull request ${jobs.invoice.number} \\(invoice\\) is working`));
  assert.ok(notices('invoice').some((n) => n.provider === 'orders' && n.item === 'orderYear'));
  assert.equal(flaws().find((f) => f.id === fo).state, 'fixed');
  throughout();
});

test('arch.md rule 3, audit 94 (ARCH names a meaning on its own change at merge <pr> --meaning): push --meaning on ARCH\'s own branch is refused and says where it is named; the merge sends it, and the told module\'s notice carries it', () => {
  refused(archMeaning.push, /work\/parse-first-day is not a job's branch: it has no job row to hold a meaning; name it at the merge: p4 merge <pr> --meaning <item> "<was; is now>"/);
  assert.match(String(archMeaning.notice), /any day; the first day only/);
});

let flawsAtDrop;
test('R22, §3 "A drop": the drop\'s pull request marks unmet what the tranche marked met and main does not; its merge unconverts, reopens the flaws fixed, closes the jobs, deletes the notices and merge rows; no notice, no test', () => {
  // what stands at the drop: an open job (report, handed a flaw), notices waiting (ARCH's change to dates' data file)
  const a = archWork('work/holidays-2', { 'src/dates/holidays.txt': '1-1\n12-25\n12-26\n12-31\n' }, 'dates: new year\'s eve');
  ok(a.p4('test', String(a.number)));
  ok(a.p4('ready', String(a.number)));
  ok(arch('merge', String(a.number)), /other: merge \d+/);
  assert.ok(notices().some((n) => n.module === "calendar" && n.part === "files") && notices().some((n) => n.module === "dates" && n.part === ""), JSON.stringify(notices()));
  const runsBefore = w.gh.s.comments.filter((c) => parseBlock(c.body, VERDICT_MARK)).length;
  flawsAtDrop = flaws();
  const made = ok(arch('drop', '--tranche', 't1'), /pull request (\d+): /);
  const n = Number(made.match(/pull request (\d+): /)[1]);
  assert.match(made, /4 requirements file\(s\) mark unmet again what only the tranche met/);
  const dropHead = w.gh.getPR('o/product', n).head.sha;
  const reqAt = (m) => git(['show', `${dropHead}:process/modules/${m}.md`], { cwd: w.arch });
  git(['fetch', '-q', 'origin', `drop/t1`], { cwd: w.arch });
  for (const m of ['dates', 'orders', 'report']) assert.match(reqAt(m), /- \*\*R2\*\* \[not yet met\]/, `${m}'s R2, met in the tranche only`);
  assert.match(reqAt('calendar'), /- \*\*R2\*\* \[not yet met\]/, 'calendar\'s R2, which the tranche itself added and met');
  assert.deepEqual(verdicts(n), [{ commit: dropHead, result: 'none' }], 'a drop runs no test');
  ok(arch('ready', String(n)));
  const out = ok(arch('merge', String(n)), /the tranche, before its drop is recorded: \d+ merge\(s\)/);
  assert.match(out, new RegExp(`recorded [0-9a-f]{10} \\(pull request ${n}\\), drop: merge \\d+`));
  assert.doesNotMatch(out, /told: /);
  assert.match(out, new RegExp(`closed with the drop: pull request ${jobs.report.number} \\(report\\); its pull request is still open on GitHub: close it with p4 close ${jobs.report.number}`), 'the drop\'s answer names the jobs it closed');
  const sha = w.gh.getPR('o/product', n).merge_commit_sha;
  assert.equal(settings().commit, sha);
  assert.deepEqual(sql(w, 'SELECT name, converted FROM modules ORDER BY place').map((m) => [m.name, m.converted]), MODULES.map((m) => [m, 0]), 'every module the tranche converted is unconverted');
  assert.deepEqual(flaws(), flawsAtDrop.map((f) => (f.state === 'fixed' ? { ...f, state: 'open', fixed_by: null } : f)), 'the flaws the tranche fixed are open again');
  assert.ok(flawsAtDrop.some((f) => f.state === 'fixed'));
  assert.deepEqual(sql(w, 'SELECT * FROM jobs'), [], 'the tranche\'s jobs are closed');
  assert.deepEqual(sql(w, `SELECT COUNT(*) AS n FROM uses WHERE line <> ''`), [{ n: 0 }], 'their branch rows with them');
  assert.deepEqual(notices(), []);
  assert.deepEqual(mergeRows(), [], 'its merge rows, its own among them, are deleted');
  assert.deepEqual(sql(w, 'SELECT module, number FROM requirements ORDER BY module, number'), [...['calendar', 'dates', 'orders', 'report'].map((module) => ({ module, number: 'R2' })), { module: 'report', number: 'R3' }], 'R3, added unmet by the tranche, stays as its file has it');
  // the rows describe main's code again
  git(['fetch', '-q', 'origin', 'tranche'], { cwd: w.arch });
  const st = store(w.cfg, { transport: w.transport });
  for (const m of MODULES) assert.equal(rowChanges(st, m, '', readBranch({ repoDir: w.arch, head: w.c1, module: m })).count, 0, `${m}'s rows are main's`);
  assert.equal(w.gh.s.comments.filter((c) => parseBlock(c.body, VERDICT_MARK)).length, runsBefore + 1, 'no test ran: the one verdict is the drop\'s none');
  throughout();
});

test('design/03b ("closes its open jobs unmerged"): the store holds no job of a pull request the drop closed; ARCH closes it on GitHub with close, as the merge said', () => {
  assert.equal(w.get('/module', { name: 'report' }).job, null);
  assert.equal(w.gh.getPR('o/product', jobs.report.number).state, 'open');
  ok(arch('close', String(jobs.report.number)), /closed pull request \d+ unmerged/);
  assert.equal(w.gh.getPR('o/product', jobs.report.number).state, 'closed');
});

test('R6, §3 "A tranche opens" after a drop: the rows already describe main\'s code; nothing differs and nothing is opened or told', () => {
  const at = settings().commit;
  const out = ok(arch('round', 'open', '--tranche', 't2'), /opened t2 round 1/);
  assert.match(out, /tranche holds main already: nothing to take in/);
  assert.equal(settings().commit, at);
  assert.deepEqual(notices(), []);
  throughout();
});

test('R22, §3 "Tranche end, merged": the tranche\'s merge into main is recorded alone, as one merge, after its report; the merge rows and the flaws fixed or set aside are deleted; the next tranche opens from main and nothing is told', () => {
  ok(arch('next-job'), /module: dates\nwork: conversion: bring the module into the coding standard; requirements R2; flaws 1, 6\n/);
  jobs.dates = handOut('dates');
  assert.deepEqual(w.get('/job', { pr: String(jobs.dates.number) }).work, { requirements: ['R2'], flaws: [1, 6], notices: [] });
  finish(jobs.dates, { ...conversionTest('dates'), 'process/modules/dates.md': REQS('dates', ['met', 'met']) }, 'dates: converted; R2');
  ok(arch('merge', String(jobs.dates.number)), /conversion: merge \d+/);
  ok(arch('flaw', 'aside', '3'), /set flaw 3 aside/);
  const atEnd = flaws();
  assert.deepEqual(atEnd.filter((f) => f.module === 'dates').map((f) => [f.id, f.state]), [[1, 'fixed'], [6, 'fixed']]);
  assert.ok(atEnd.some((f) => f.state === 'aside'));
  // ARCH opens the tranche's pull request into main, from its checkout of the tranche branch
  const dir = checkout(w, 'tranche');
  const n = Number(ok(p4(w, 'arch', dir, 'open', '--title', 'tranche t2 into main', '--into-main'), /pull request (\d+)/).match(/pull request (\d+)/)[1]);
  ok(arch('ready', String(n)), /no tests needed: the tranche's own pull request into main/);
  const count = settings().merges;
  const out = ok(arch('merge', String(n)), /the tranche's report \(t2\): 1 merge\(s\)/);
  const m = w.gh.getPR('o/product', n).merge_commit_sha;
  assert.equal((out.match(/^recorded /gm) || []).length, 1, `recorded alone: ${out}`);
  assert.match(out, new RegExp(`recorded ${short(m)} \\(pull request ${n}\\), tranche: merge ${count + 1}`));
  assert.equal(settings().commit, m);
  assert.equal(settings().merges, count + 1);
  assert.deepEqual(mergeRows(), []);
  assert.deepEqual(flaws(), atEnd.filter((f) => f.state === 'open'), 'the flaws fixed or set aside are deleted; the open ones stay');
  assert.deepEqual(notices(), [], 'main held nothing the tranche had not taken in: no one is told');
  // the next tranche opens from main: main holds the tranche's merge, which the tranche branch takes in
  const r = ok(arch('round', 'open', '--tranche', 't3'), /main into tranche; merge it with p4 merge (\d+)/);
  const o = Number(r.match(/p4 merge (\d+)/)[1]);
  const opened = ok(arch('merge', String(o)), /opening: merge \d+/);
  assert.doesNotMatch(opened, /told: /);
  assert.deepEqual(notices(), [], 'nothing is told');
  assert.deepEqual(mergeRows().map((g) => g.kind), ['opening']);
  throughout();
});

test('Design part 3 §6 (a release): release prepare makes an unpublished release at main; release publish publishes it on the owner\'s words, printed back unjudged', () => {
  ok(arch('release', 'prepare', '1.0.0', '--notes', fileOf('The first release.\n')), /prepared release 1\.0\.0 \(unpublished, awaiting the owner's approval\)/);
  assert.deepEqual(w.gh.s.releases.map((r) => [r.tag_name, r.draft, r.target_commitish]), [['1.0.0', true, 'main']]);
  ok(arch('release', 'publish', '1.0.0', '--approval', 'Decision: publish 1.0.0'), /the owner's approval, recorded not judged: Decision: publish 1\.0\.0/);
  assert.equal(w.gh.s.releases[0].draft, false);
});

let scopeProbe;
test('R5, R6, build text 5 §2 (the scope), design/02 l.35 (a block on two modules): under a conversions-only purpose and a scope, the provider\'s fix a blocked conversion waits on is handed out; its merge takes it off the block, and ARCH\'s word ends the rest', () => {
  ok(arch('plan', 'set', '--from', fileOf([{ name: 'convert t3', kind: 'conversions-only', notices: 'none', condition: 'orders converted' }])), /current: convert t3: conversions-only/);
  ok(arch('state', 'write', 'round', '--from', fileOf({ tranche: 't3', round: 1, scope: { tranche: 't3', holds: ['orders'] } })), /the scope is set: 1 unmet requirement\(s\) in it/);
  assert.deepEqual(sql(w, 'SELECT module, number FROM requirements'), [{ module: 'orders', number: 'R2' }]);
  scopeProbe = w.get('/plan').hand_out;
  ok(arch('scope', 'widen', '--modules', 'invoice'), /the scope now holds 2 entr\(ies\): 1 unmet requirement\(s\) in it/);
  ok(arch('listing', 'orders'), /orderYear/);
  const o = jobs.orders = handOut('orders');
  assert.equal(w.get('/job', { pr: String(o.number) }).kind, 'conversion');
  ok(o.p4('push', '--blocked', 'dates,invoice', 'parseDay must take any day, and invoice must state its line'), /blocked by dates and invoice/);
  const f = Number(ok(arch('flaw', '--module', 'dates', '--words', 't3: parseDay must take any day'), /recorded flaw (\d+) of dates/).match(/flaw (\d+)/)[1]);
  // R5: dates' flaw is not work a conversions-only purpose allows, save that a blocked conversion waits on it
  ok(arch('next-job'), new RegExp(`module: dates\\nwork: flaws ${f}\\nkind: ordinary`));
  const d = jobs.dates = handOut('dates');
  finish(d, testFile('dates', 'any-day', "test('R1 parses any day', () => assert.ok(true));"), 'dates: any day');
  const out = ok(arch('merge', String(d.number)), /ordinary: merge \d+/);
  assert.doesNotMatch(out, /unblocked: /);
  assert.deepEqual(w.get('/job', { pr: String(o.number) }).block?.cause, ['invoice'], 'dates merged: the block waits for invoice alone');
  // ARCH tells the job to go on before invoice merges (job.md rule 7)
  ok(o.p4('push', '--unblocked', 'ARCH: go on, invoice states its line later'), /it goes on/);
  assert.equal(w.get('/job', { pr: String(o.number) }).block, null);
  finish(o, conversionTest('orders'), 'orders: converted');
  ok(arch('merge', String(o.number)), /conversion: merge \d+/);
  assert.equal(mod('orders').converted, true);
  throughout();
});

test('Build text 5 §2 ("a conversion only where holds names the module or one of its requirements"): a scope holding orders alone hands out no other conversion', () => {
  assert.deepEqual(scopeProbe, ['orders'], `the plan's hand-out under a scope of orders: ${JSON.stringify(scopeProbe)}`);
});

// ============================================================================================================================
// 12. The fill of an existing product (civicsmith's path)
// ============================================================================================================================

test('R37, §6 (civicsmith\'s path): the old store\'s export and GitHub\'s open job pull requests fill an empty store once; no notice is carried; a store not empty is refused', async () => {
  w = await world();
  // the open tranche, as the present tool left it: dates' conversion merged into it; an open job of orders on GitHub
  const conv = checkout(w, 'tranche');
  git(['checkout', '-q', '-b', 'job/dates.1'], { cwd: conv });
  const csha = commit(conv, conversionTest('dates'), 'dates: converted');
  git(['push', '-q', 'origin', 'job/dates.1'], { cwd: conv });
  const cm = mergeOnOrigin(w.origin, 'tranche', csha, 'Merge pull request #1 from o/job/dates.1');
  w.gh.s.next = 2;
  w.gh.s.prs.push({ number: 1, state: 'closed', merged_at: '2026-11-20T08:00:00Z', merge_commit_sha: cm, head: { ref: 'job/dates.1', sha: csha }, base: { ref: 'tranche' } });
  w.gh.addComment('o/product', 1, block('process4-job', { module: 'dates', kind: 'conversion', work: ['conversion: bring the module into the coding standard'] }));
  git(['checkout', '-q', '-b', 'job/orders.2', 'origin/tranche'], { cwd: conv });
  git(['fetch', '-q', 'origin', 'tranche'], { cwd: conv });
  git(['reset', '-q', '--hard', 'FETCH_HEAD'], { cwd: conv });
  const osha = commit(conv, { 'src/orders/index.mjs': ORDERS('@param {"2026-01-01"} t') }, 'orders: R2');
  git(['push', '-q', 'origin', 'job/orders.2'], { cwd: conv });
  const pr = { number: 2, state: 'open', draft: true, title: 'orders: job 2', created_at: '2026-11-20T08:00:00Z', html_url: 'https://gh/pr/2', head: { ref: 'job/orders.2', sha: osha }, base: { ref: 'tranche' } };
  w.gh.s.prs.push(pr);
  w.gh.s.next = 3;
  for (const body of [
    block('process4-job', { module: 'orders', kind: 'ordinary', work: ['R2', 'walk flaw 3 https://gh/issues/9#3'] }),
    block('process4-job-record', { blocked: { by: ['dates'], why: 'waits for parseDay' } }),
    block('process4-test-record', { commit: osha, result: 'fail', cause: 'provider' }),
  ]) w.gh.addComment('o/product', 2, body);
  // step 1's files, as the present tool writes them (state export --uses --out <dir>; state read > <file>)
  const dir = mkdtempSync(join(tmpdir(), 'p4-step1-'));
  const uses = join(dir, 'uses');
  mkdirSync(uses);
  writeFileSync(join(uses, 'dates.uses.json'), `${JSON.stringify({ module: 'dates', uses: [], outside: [] })}\n`);
  writeFileSync(join(uses, 'orders.uses.json'), `${JSON.stringify({
    module: 'orders',
    uses: [{ provider: 'dates', item: 'parseDay', type: 'call', where: ['src/orders/index.mjs:3'] }],
    outside: [{ rule: 'S6', file: 'src/orders/x.mjs', line: 1, mayRefer: ['*'], where: ['src/orders/x.mjs:1'] }],
  })}\n`);
  const records = join(dir, 'records.txt');
  writeFileSync(records, [
    'the state service for o/product',
    `== roles\n${JSON.stringify({ arch: 'session_a', coordinator: 'session_c' }, null, 2)}`,
    `== waiting-work\n${JSON.stringify({ work: [
      { kind: 'walk-flaw', module: 'orders', flaw: 3, link: 'https://gh/issues/9#3' },
      { kind: 'notice', module: 'stamp', from: 'dates', merged: 12 },
    ] }, null, 2)}\n\nwhat waits`,
    `== round\n${JSON.stringify({ tranche: 't1', round: 2, since: '2026-11-20T07:30:00Z' }, null, 2)}`,
    `== handover-arch\n${JSON.stringify({ next: 'merge 7' }, null, 2)}\n\nmy words`,
    'ok',
  ].join('\n'));
  const from = fileOf({ round: { tranche: 't1', number: 2 }, purposes: [{ name: 'convert', kind: 'conversions-only', notices: 'none' }, { name: 'all work', kind: 'ordinary' }], current: 0, slots: 4, stop: { stopped: true, words: 'Instruction: stop for the move' } });
  const out = ok(arch('fill', '--uses', uses, '--records', records, '--from', from), /filled the store at/);
  assert.match(out, /7 module\(s\) \(2 converted\).*1 open job\(s\), 1 conversion merge\(s\) of the open tranche, 3 unmet requirement\(s\) in scope, 1 flaw\(s\), 2 record\(s\)/);
  assert.equal(settings().commit, tranche());
  assert.deepEqual(sql(w, 'SELECT name, converted FROM modules ORDER BY place').filter((m) => m.converted).map((m) => m.name), ['dates', 'orders']);
  assert.deepEqual(mergeRows().map((g) => [g.commit_id, g.module, g.kind, g.round]), [[cm, 'dates', 'conversion', 2]]);
  const job = w.get('/job', { pr: '2' });
  assert.deepEqual([job.kind, job.work, job.block, job.run?.result], ['ordinary', { requirements: ['R2'], flaws: [1], notices: [] }, { words: 'waits for parseDay', cause: ['dates'] }, 'provider']);
  assert.ok(sql(w, "SELECT COUNT(*) AS n FROM interface WHERE module = 'orders' AND line = '2'")[0].n > 0, 'the open job\'s branch rows, from its head');
  assert.deepEqual([...new Set(sql(w, "SELECT provider FROM uses WHERE module = 'orders' AND line = ''").map((r) => r.provider))], ['dates'], 'the uses rows from step 1, the line naming no module left out');
  assert.deepEqual(sql(w, 'SELECT module, words FROM flaws'), [{ module: 'orders', words: 'walk flaw 3 https://gh/issues/9#3' }]);
  assert.deepEqual(sql(w, 'SELECT key FROM records ORDER BY key').map((r) => r.key), ['handover-arch', 'roles']);
  assert.deepEqual(notices(), [], 'no notice is carried (the waiting-work notice of stamp among them)');
  refused(arch('fill', '--uses', uses, '--records', records, '--from', from), /the store already holds rows/);
  throughout();
});

// ============================================================================================================================
// 13. What round 1 of the audit fixed (15 Dec), on a product of its own: filled from the old store's export, so its uses rows
// hold what the fill copies (design section 6): invoice has a place outside the standard that names dates (S3), and stamp writes
// its own kind StampDay as a copy of dates' Day (S4), which legacy reads. calendar and report are not converted.
// ============================================================================================================================

/** dates with its kind Day changed (the member `day` removed: a removal, requirement 24) and parseDay narrowed to one day. */
const DATES_NO_DAY = `/**
 * A day of the calendar.
 * @typedef {Object} Day
 * @property {number} year
 * @property {number} month
 */
/**
 * @param {"2026-01-01"} text
 * @returns {Day}
 */
export function parseDay(text) { const [year, month] = String(text).split('-').map(Number); return { year, month }; }
/**
 * @param {Day} d
 * @returns {string}
 */
export function formatDay(d) { return \`\${d.year}-\${d.month}\`; }
`;
const failingTest = (k) => testFile('orders', 'fails', `test('R1 fails (try ${k})', () => assert.equal(${k}, 0));`);

test('Round 1 (setup), R37, §6: a product filled from the old store\'s export: the converted modules\' rows as copied, a place outside the standard naming dates, a copy of dates\' kind; the full round is checked', () => {
  // a fresh world: its own origin, GitHub and store product
  // dates' requirements all met: its only work is the full round's notice
  return world({ files: { 'process/modules/dates.md': REQS('dates', ['met', 'met']), 'process/modules/report.md': REQS('report', ['met', 'met']) } }).then((fresh) => {
    w = fresh;
    const dir = mkdtempSync(join(tmpdir(), 'p4-round1-'));
    const uses = join(dir, 'uses');
    mkdirSync(uses);
    const set = (m, v) => writeFileSync(join(uses, `${m}.uses.json`), `${JSON.stringify({ module: m, uses: [], outside: [], ...v })}\n`);
    set('dates', {});
    set('orders', { uses: [{ provider: 'dates', item: 'parseDay', type: 'call', where: ['src/orders/index.mjs:3'] }] });
    set('invoice', { uses: [{ provider: 'orders', item: 'orderYear', type: 'call', where: ['src/invoice/index.mjs:3'] }], outside: [{ rule: 'S3', file: 'src/invoice/index.mjs', line: 1, mayRefer: ['dates'], where: ['src/invoice/index.mjs:1'] }] });
    set('stamp', { uses: [{ provider: 'dates', item: 'formatDay', type: 'call', where: ['src/stamp/index.mjs:3'] }], outside: [{ rule: 'S4', file: 'src/stamp/index.mjs', line: 1, item: 'StampDay', relabels: { provider: 'dates', item: 'Day' }, mayRefer: [], where: ['src/stamp/index.mjs:1'] }] });
    set('legacy', { uses: [{ provider: 'stamp', item: 'StampDay', type: 'type named', where: ['src/legacy/index.mjs:1'] }] });
    const records = join(dir, 'records.txt');
    writeFileSync(records, ['the state service for o/product', `== roles\n${JSON.stringify({ arch: 'session_a', coordinator: 'session_c' }, null, 2)}`, 'ok'].join('\n'));
    const out = ok(arch('fill', '--uses', uses, '--records', records, '--from', fileOf({ round: { tranche: 't1', number: 1 }, stop: { stopped: false, words: null }, purposes: [{ name: 'the rest', kind: 'ordinary', work: ['requirement', 'flaw', 'notice'], condition: 'nothing left but conversions' }], current: 0 })), /filled the store at/);
    assert.match(out, /7 module\(s\) \(5 converted\)/);
    assert.deepEqual(sql(w, "SELECT module, provider, item, part FROM uses WHERE module IN ('invoice', 'stamp', 'legacy') AND line = '' AND provider <> 'orders' ORDER BY module, part"),
      [{ module: 'invoice', provider: 'dates', item: '', part: 'module' }, { module: 'legacy', provider: 'stamp', item: 'StampDay', part: '' }, { module: 'stamp', provider: 'dates', item: 'Day', part: '' }, { module: 'stamp', provider: 'dates', item: 'formatDay', part: '' }]);
    // orders has other work (R2): its job takes its whole-module notice; a check session passes the others'
    jobs.orders = handOut('orders');
    const c = startCheck(1);
    for (const m of ['dates', 'invoice', 'stamp', 'legacy']) ok(c.next(), new RegExp(`passed: 1 notice row\\(s\\) of ${m} deleted`));
    ok(c.next(), /none waits/);
    finish(jobs.orders, { 'process/modules/orders.md': REQS('orders', ['met', 'met']) }, 'orders: R2');
    assert.deepEqual(notices(), []);
    throughout();
  });
});

test('R23, design/02 l.98-99 (round 1, items 1, 17, 18): dates\' kind Day loses a member: invoice, whose place outside the standard names dates, is told of a change to any item of dates; legacy, reading stamp\'s copy of Day, is told when the original changes', () => {
  const a = archWork('work/day', { 'src/dates/index.mjs': DATES_NO_DAY }, 'dates: a day is its year and month');
  ok(a.p4('test', String(a.number)));
  ok(a.p4('ready', String(a.number)));
  const out = ok(arch('merge', String(a.number)), /other: merge (\d+)/);
  const count = Number(out.match(/other: merge (\d+)/)[1]);
  const told = notices();
  assert.ok(told.some((n) => n.module === 'invoice' && n.provider === 'dates' && n.item === '' && n.part === 'module' && n.count === count), JSON.stringify(told));
  assert.ok(told.some((n) => n.module === 'legacy' && n.provider === 'stamp' && n.item === 'StampDay' && n.count === count), JSON.stringify(told));
  assert.ok(told.some((n) => n.module === 'stamp' && n.provider === 'dates' && n.item === 'Day'), JSON.stringify(told));
  assert.ok(!told.some((n) => n.module === 'calendar' || n.module === 'report'), 'modules not converted are told of nothing');
  assert.match(sql(w, "SELECT what FROM notices WHERE module = 'legacy'")[0].what, /StampDay of stamp is a copy of Day of dates, which changed/);
});

test('round 1, items 37, 48 (design Told: "A pass leaves a ready job ready; a fail gives it the change to make"): the ready job told, its p4 test fails: the store holds it not ready, and its pull request goes back to draft', () => {
  const j = jobs.orders;
  assert.deepEqual([w.get('/job', { pr: String(j.number) }).ready, j.pr().draft], [true, false]);
  assert.ok(notices('orders').length, 'orders was told of parseDay');
  j.commit(failingTest(1), 'orders: a test that fails');
  ok(j.p4('push'));
  refused(j.p4('test', '--branch', j.branch), /put back to draft: the store holds the job not ready/);
  assert.deepEqual([w.get('/job', { pr: String(j.number) }).ready, j.pr().draft], [false, true]);
  assert.deepEqual(verdicts(j.number).map((v) => v.result), ['fail']);
});

test('round 1, item 34 (R14: "the required check only reads the pass or fail the tool wrote from the data store\'s test run"): a recorded fail is never overwritten by "none": ready writes no verdict; the job\'s own failed run marks no row "check failed" (his answer to point 8 of 15 Dec 2026, "8. as recommended": PROCESS\'s recommendation)', () => {
  const j = jobs.orders;
  const head = j.pr().head.sha;
  assert.ok(notices('orders').length && notices('orders').every((r) => r.failed === 0), 'the rows its failed run covered stay, unmarked');
  refused(j.p4('ready', '--branch', j.branch), /not marked ready: the store's run at the head [0-9a-f]{10} is a fail; make the change, commit, and run p4 test again/);
  assert.deepEqual(verdicts(j.number), [{ commit: head, result: 'fail' }]);
  assert.equal(w.get('/job', { pr: String(j.number) }).run.result, 'fail');
});

test('round 1, item 75, design/04 l.41 ("At the module\'s third failed run the module is recorded as blocked with the reason, its slot is freed, and the matter goes to ARCH"): question settle ends the block', () => {
  const j = jobs.orders;
  for (const k of [2, 3]) {
    j.commit(failingTest(k), `orders: try ${k}`);
    ok(j.p4('push'));
    refused(j.p4('test', '--branch', j.branch), /orders: FAILED/);
  }
  const row = w.get('/job', { pr: String(j.number) });
  assert.deepEqual([row.question, row.block], [true, null], 'blocked by its third failed run, a state of its own (audit round 2)');
  const sl = w.get('/slots');
  assert.deepEqual([sl.jobs_blocked, sl.jobs_working], [1, 0], 'its slot is freed');
  ok(j.p4('failed-runs', String(j.number)), /for ARCH: orders has failed three runs; the store records its job blocked by its module's third failed run/);
  ok(arch('question', 'settle', 'orders'), new RegExp(`the block of its third failed run on its job \\(pull request ${j.number}\\) ends`));
  assert.equal(w.get('/job', { pr: String(j.number) }).question, false);
  throughout();
});

test('round 1, item 45 (design Told; section 2 sessions: a check session\'s row goes "when the store answers it that no module waits"): under the owner\'s stop a check session\'s request deletes its row and frees the rows it held; it ends', () => {
  const c = startCheck(2);
  w.failNext = (method, path) => method === 'POST' && path.endsWith('/check/result');
  refused(c.next(), /the store did not answer POST \/check\/result/);
  const held = sql(w, "SELECT DISTINCT module FROM notices WHERE holder = 'check-2'");
  assert.equal(held.length, 1);
  ok(coordinator('state', 'write', 'stop', '--from', fileOf({ stopped: true, words: 'Instruction: stop' })), /the stop stands/);
  ok(c.next(), /the owner's stop stands: no module is given; end this session and tell ARCH/);
  assert.deepEqual(sql(w, "SELECT id FROM sessions WHERE id = 'check-2'"), []);
  assert.deepEqual(sql(w, "SELECT module FROM notices WHERE holder IS NOT NULL"), [], 'the rows it held wait again');
  refused(arch('check-text', '3'), /the owner's stop stands: "Instruction: stop"; no check session is started/);
  ok(coordinator('state', 'write', 'stop', '--from', fileOf({ stopped: false, words: 'Instruction: go on' })), /the stop is lifted/);
});

test('round 1, item 36 (design section 2 records: "a lane\'s handover when the lane ends"): the lanes record marking a lane ended deletes its handover', () => {
  ok(arch('state', 'write', 'handover-lane-ux', '--from', fileOf({ role: 'lane', generation: 1 })), /wrote handover-lane-ux/);
  ok(arch('state', 'write', 'lanes', '--from', fileOf({ lanes: [{ name: 'ux', session: 'session_ux', live: true }] })), /wrote lanes/);
  ok(arch('state', 'read', 'lanes'));
  ok(arch('state', 'write', 'lanes', '--from', fileOf({ lanes: [{ name: 'ux', session: 'session_ux', live: false, ended: 'ARCH: the area needs no further design' }] })), /lane ux has ended: its handover is deleted/);
  assert.deepEqual(sql(w, "SELECT key FROM records WHERE key = 'handover-lane-ux'"), []);
});

test('round 1, item 70, R46 ("You get an account after each round"): ask happened --round prints the round\'s account', () => {
  const out = ok(arch('ask', 'happened', '--round', '1'), /^the account of round 1: \d+ merge\(s\)/);
  assert.match(out, /\d+\. other \(\d+\), [0-9a-f]{10}/);
  assert.match(out, /flaws set aside: none/);
});

// ============================================================================================================================
// 14. What round 2 of the audit fixed (15 Dec), on round 1's product: orders' job has failed its runs (which mark no row:
// his answer to point 8 of 15 Dec, "8. as recommended": PROCESS's recommendation)
// ============================================================================================================================

/** dates with parseDay taking a second, required parameter (a required member added: a change, requirement 24). */
const DATES_YEAR = `/**
 * A day of the calendar.
 * @typedef {Object} Day
 * @property {number} year
 * @property {number} month
 */
/**
 * @param {"2026-01-01"} text
 * @param {string} sep
 * @returns {Day}
 */
export function parseDay(text, sep) { const [year, month] = String(text).split(sep || '-').map(Number); return { year, month }; }
/**
 * @param {Day} d
 * @returns {string}
 */
export function formatDay(d) { return \`\${d.year}-\${d.month}\`; }
`;

test('round 3, N15, his answer to point 8 ("8. as recommended": PROCESS\'s recommendation, the design as written, with no added refusal), R11 ("Nothing is stranded"), R25 ("A notice is deleted once dealt with"): the job closed after its failed runs and its pull request reopened; the rows those runs covered are not marked, so the reopened job answers them "nothing to change", and no row is left that no command can clear', () => {
  const j = jobs.orders;
  const n = j.number;
  const told = notices('orders');
  assert.ok(told.length && told.every((r) => r.failed === 0), JSON.stringify(told));
  ok(arch('close', String(n)), /closed pull request \d+ unmerged/);
  assert.equal(w.gh.getPR('o/product', n).state, 'closed');
  // the pull request reopened on GitHub; ARCH records its opening again
  w.gh.getPR('o/product', n).state = 'open';
  ok(arch('open', '--module', 'orders', '--branch', j.branch), new RegExp(`recorded the job of pull request ${n} in the store`));
  assert.equal(w.get('/job', { pr: String(n) }).run, null, 'the reopened job has no run of its own');
  ok(j.p4('push', '--notice-nothing', 'orderYear reads only the year'), new RegExp(`recorded for pull request ${n} that ${told.length} notice\\(s\\) need no change`));
  assert.deepEqual(notices('orders'), [], 'no row is stranded');
  assert.deepEqual(w.get('/merge-check', { pr: String(n) }).notices, []);
  assert.equal(verdicts(n).at(-1).result, 'fail', 'the fail stands on GitHub until a run');
});

test('round 2, item 34, the second path (design section 3: a row told again replaces the row for the same part): a part told again at a higher count carries no mark from the job\'s failed run, and is answered "nothing to change"', () => {
  const j = jobs.orders;
  const a = archWork('work/sep', { 'src/dates/index.mjs': DATES_YEAR, ...testFile('dates', 'parse', "test('R1 parses a day', () => assert.equal(parseDay('2026-01-01', '-').year, 2026));", "import { parseDay } from '../../src/dates/index.mjs';") }, 'dates: parseDay names its separator');
  ok(a.p4('test', String(a.number)));
  ok(a.p4('ready', String(a.number)));
  const out = ok(arch('merge', String(a.number)), /other: merge (\d+)/);
  const count = Number(out.match(/other: merge (\d+)/)[1]);
  const now = notices('orders');
  assert.ok(now.length && now.every((r) => r.count === count && r.failed === 0), `told at merge ${count}: ${JSON.stringify(now)}`);
  ok(j.p4('push', '--notice-nothing', 'orderYear reads only the year'), /need no change/);
  assert.deepEqual(notices('orders'), [], 'answered');
});

test('round 2, item 35 (process/decisions/job-tests.md points 1 and 5, on main): a pull request into main that changes running code needs a run, and ready writes no "none" for it; the tranche\'s own pull request into main needs none', () => {
  const dir = checkout(w);
  ok(arch('branch', 'work/hotfix', '--into', 'main'));
  git(['fetch', '-q', 'origin', 'work/hotfix'], { cwd: dir });
  git(['checkout', '-q', '-B', 'work/hotfix', 'FETCH_HEAD'], { cwd: dir });
  commit(dir, { 'src/legacy/index.mjs': "import { parseDay } from '../dates/index.mjs';\n/** @param {string} t @returns {number} */\nexport function legacyYear(t) { return parseDay(t).year + 0; }\n" }, 'legacy: an urgent fix on main');
  ok(p4(w, 'arch', dir, 'push'));
  const n = Number(ok(p4(w, 'arch', dir, 'open', '--title', 'an urgent fix', '--into-main'), /pull request (\d+)/).match(/pull request (\d+)/)[1]);
  // his "10. as recommended" (audit N20): ready marks it only on a pass or none at its head, as for a job
  refused(p4(w, 'arch', dir, 'ready', String(n)), /not marked ready: no run is recorded; run p4 test \d+ \(scope whole module, because branch work\/hotfix is not a job's: each module touched\)/);
  assert.deepEqual(verdicts(n), [], 'no "none" is written for it');
  ok(p4(w, 'arch', dir, 'test', String(n)), /scope: whole module/);
  assert.deepEqual(verdicts(n).map((v) => v.result), ['pass']);
  ok(p4(w, 'arch', dir, 'ready', String(n)), /pass recorded at/);
  ok(arch('close', String(n)), /closed pull request/);
  // the tranche's own pull request into main: no tests (it is merged at the tranche's end, below)
  const t = checkout(w, 'tranche');
  const m = Number(ok(p4(w, 'arch', t, 'open', '--title', 'tranche t1 into main', '--into-main'), /pull request (\d+)/).match(/pull request (\d+)/)[1]);
  ok(arch('ready', String(m)), /no tests needed: the tranche's own pull request into main/);
  assert.deepEqual(verdicts(m).map((v) => v.result), ['none']);
  w.intoMain = m;
});

test('round 2 (process/decisions/round.md point 2, "A blocked job holds no one"; R9, build text 5 §3, a module-first note ended at its merge): invoice\'s ready job merges though orders, a module it uses, has a job open, blocked; the owner\'s note putting invoice first ends with that merge, taken out of the standing notes by the store\'s step', () => {
  const o = jobs.orders;
  ok(o.p4('push', '--blocked', 'dates', 'orderYear waits for dates\' day'), /blocked by dates/);
  ok(arch('flaw', '--module', 'invoice', '--words', 'the invoice line names no month'));
  const note = { kind: 'module-first', module: 'invoice', written: '2026-11-20T12:00Z', words: 'Instruction: invoice first' };
  ok(coordinator('state', 'write', 'standing-notes', '--from', fileOf({ notes: [...standingNotes(), note] })), /wrote standing-notes/);
  assert.deepEqual(standingNotes().filter((x) => x.kind === 'module-first'), [note], 'no count is stamped into the note');
  assert.equal(w.get('/plan').hand_out[0], 'invoice');
  jobs.invoice = handOut('invoice');
  finish(jobs.invoice, { 'src/invoice/index.mjs': `${INVOICE('@param {"2026-01-01"} t')}// the line names the year alone\n` }, 'invoice: the flaw answered');
  assert.deepEqual(w.get('/merge-check', { pr: String(jobs.invoice.number) }).providers, [], 'orders, blocked, holds no one');
  const out = ok(arch('merge', String(jobs.invoice.number)), /: merge \d+/);
  assert.doesNotMatch(out, /waits for orders/);
  assert.deepEqual(standingNotes().filter((x) => x.kind === 'module-first'), [], 'the store\'s merge step took it out (his answer to point 9, "9. as recommended")');
  assert.notEqual(w.get('/plan').hand_out[0], 'invoice', 'the plan no longer puts invoice first');
});

test('round 2, item 53 (R3, "frozen until the round ends"): open --module is refused for a module frozen this round, and no pull request is opened', () => {
  ok(arch('flaw', '--module', 'dates', '--words', 'a day reads its month again'));
  assert.equal(mod('dates').frozen, true, 'invoice\'s merge this round freezes the modules before it');
  ok(arch('branch', 'job/dates.1'));
  const prs = w.gh.s.prs.length;
  refused(arch('open', '--module', 'dates'), /dates is frozen until the round ends \(requirement 3\)/);
  assert.equal(w.gh.s.prs.length, prs);
  ok(arch('round', 'open'), /round 2/);
});

test('round 2, item 75 (design/04 l.41): the third failed run\'s block is the job\'s own state: a third fail while blocked on a provider records it; push --unblocked and the provider\'s merge leave it; only question settle ends it', () => {
  const j = jobs.orders;
  let third = '';
  for (const k of [4, 5, 6]) {
    j.commit(failingTest(k), `orders: try ${k}`);
    ok(j.p4('push'));
    third = refused(j.p4('test', '--branch', j.branch), /orders: FAILED/);
  }
  assert.match(third, /the store records this job blocked by its module's third failed run, its slot freed/);
  let row = w.get('/job', { pr: String(j.number) });
  assert.deepEqual([row.question, row.block?.cause], [true, ['dates']], 'blocked on dates and by its third failed run, both');
  ok(j.p4('push', '--unblocked', 'ARCH: go on'), /it goes on/);
  row = w.get('/job', { pr: String(j.number) });
  assert.deepEqual([row.question, row.block], [true, null], 'push --unblocked ends the block on dates only');
  assert.equal(w.get('/slots').jobs_blocked, 1);
  ok(j.p4('push', '--blocked', 'dates', 'orderYear waits for dates again'), /blocked by dates/);
  w.n.dates = 1;
  ok(arch('open', '--module', 'dates', '--session', 'dates-session-1'));
  const d = jobSession(w, 'dates');
  d.number = d.pr().number;
  finish(d, { 'src/dates/index.mjs': `${DATES_YEAR}// a day reads its year\n` }, 'dates: the flaw answered');
  ok(arch('merge', String(d.number)), new RegExp(`unblocked: pull request ${j.number} \\(orders\\)`));
  row = w.get('/job', { pr: String(j.number) });
  assert.deepEqual([row.question, row.block], [true, null], 'the provider\'s merge ends its block, not the question');
  ok(j.p4('failed-runs', String(j.number)), /the store records its job blocked by its module's third failed run/);
  ok(arch('question', 'settle', 'orders'), /the block of its third failed run on its job/);
  assert.equal(w.get('/job', { pr: String(j.number) }).question, false);
});

test('round 2 (R9; build text 5 §3): after the tranche\'s merge into main deletes the merge rows, the ended module-first note does not come back: the order stands', () => {
  // the tranche moved on since its pull request into main was marked ready: GitHub's required check reads the verdict for the
  // present head (R14), so ARCH runs ready again there, then merges (audit round 4, jobs new 7); no run has started at the new
  // head, so GitHub says the check is expected, and merge does not wait on it (audit round 6, merge new 1)
  refused(arch('merge', String(w.intoMain)), new RegExp(`GitHub did not merge pull request ${w.intoMain}: .*Required status check "module-tests" is expected.*: GitHub's required check has not passed at the head [0-9a-f]{10}, which needs its own verdict: p4 ready ${w.intoMain} at the present head comes first, then merge`));
  ok(arch('ready', String(w.intoMain)), /no tests needed: the tranche's own pull request into main/);
  assert.equal(sql(w, 'SELECT result FROM pr_runs WHERE pr = ?', String(w.intoMain))[0]?.result, 'none', 'ready recorded none at the head');
  ok(arch('merge', String(w.intoMain)), /tranche: merge \d+/);
  assert.deepEqual(mergeRows(), []);
  // his "10. as recommended": the run the store kept of a pull request that is not a job's goes with the step recording its merge
  assert.deepEqual(sql(w, 'SELECT pr FROM pr_runs WHERE pr = ?', String(w.intoMain)), []);
  // his "C: build as you're now recommending": the tranche's end deletes every run kept
  assert.deepEqual(sql(w, 'SELECT pr FROM pr_runs'), []);
  ok(arch('flaw', '--module', 'dates', '--words', 'a day reads its week'));
  ok(arch('flaw', '--module', 'invoice', '--words', 'the invoice line is too long'));
  const plan = w.get('/plan');
  assert.ok(plan.hand_out.includes('invoice') && plan.hand_out.includes('dates'), JSON.stringify(plan));
  assert.ok(plan.hand_out.indexOf('dates') < plan.hand_out.indexOf('invoice'), `dates, earlier in the order, first: ${plan.hand_out}`);
});

test('his "10. as recommended" (15 Dec 2026: "we don\'t rerun tests that might have already passed"), audit N20, R14, design Told ("a fail gives it the change to make"): ARCH\'s own pull request (not a job\'s) passes and is marked ready; a second p4 test at the same head runs nothing and rewrites no verdict; a fail at a new head sends it back to draft, a second test there runs nothing, and ready refuses; closed and reopened on GitHub, the fail stands', () => {
  // a test that passes until a marker outside the repository exists: run again at the same head, it would fail
  const marker = join(mkdtempSync(join(tmpdir(), 'p4-marker-')), 'fail-now');
  const a = archWork('work/flaky', testFile('dates', 'flaky', `test('R1 holds until the marker', () => assert.ok(!existsSync(${JSON.stringify(marker)})));`, "import { existsSync } from 'node:fs';"), 'dates: a test that depends on the machine');
  ok(a.p4('test', String(a.number)), /scope: whole module/);
  ok(a.p4('ready', String(a.number)), /pass recorded at .*\n.*is ready/);
  const pr = () => w.gh.getPR('o/product', a.number);
  const head = pr().head.sha;
  const kept = () => sql(w, 'SELECT pr, commit_id, result FROM pr_runs WHERE pr = ?', String(a.number));
  assert.deepEqual(kept(), [{ pr: String(a.number), commit_id: head, result: 'pass' }]);
  assert.deepEqual([pr().draft, pr().check], [false, { head, ok: true }], 'GitHub\'s run at ready passed on the pass');
  writeFileSync(marker, 'x');
  const again = ok(a.p4('test', String(a.number)), /the store holds a run of pull request \d+ at [0-9a-f]{10} already: pass; nothing is run again/);
  assert.doesNotMatch(again, /scope:/, 'nothing runs');
  assert.deepEqual(verdicts(a.number), [{ commit: head, result: 'pass' }], 'the verdict is not rewritten');
  assert.equal(pr().draft, false);
  // a fail at a new head: the pull request goes back to draft; a second test there runs nothing; ready refuses
  commit(a.dir, { 'README.md': 'a new head\n' }, 'a new head');
  ok(a.p4('push'));
  refused(a.p4('test', String(a.number)), /pull request \d+ is put back to draft; after a pass, p4 ready marks it ready again/);
  const head2 = pr().head.sha;
  assert.deepEqual(kept(), [{ pr: String(a.number), commit_id: head2, result: 'fail' }]);
  assert.deepEqual(verdicts(a.number), [{ commit: head2, result: 'fail' }]);
  const once = refused(a.p4('test', String(a.number)), /already: fail; nothing is run again/);
  assert.doesNotMatch(once, /scope:/);
  refused(a.p4('ready', String(a.number)), /not marked ready: the store's run of pull request \d+ at the head [0-9a-f]{10} is a fail/);
  assert.equal(pr().draft, true);
  assert.deepEqual(kept(), [{ pr: String(a.number), commit_id: head2, result: 'fail' }], 'ready wrote no none over the fail');
  // his "25. as recommended": the required run reads the pull request as it is when it runs, so the order in which GitHub ends
  // the runs of "converted to draft" and "ready for review" no longer changes the result: marked ready on GitHub with the fail,
  // both orders fail
  for (const reverse of [false, true]) {
    w.gh.markReady('o/product', a.number);
    w.gh.convertToDraft('o/product', a.number);
    w.gh.markReady('o/product', a.number);
    w.gh.settle({ reverse });
    assert.deepEqual(pr().check, { head: head2, ok: false, why: pr().check.why }, `events ended ${reverse ? 'last first' : 'in order'}`);
    assert.match(pr().check.why, /is fail/);
  }
  const merges = w.gh.s.calls.filter((c) => c[0] === 'merge').length;
  refused(arch('merge', String(a.number)), /Required status check "module-tests" is failing/);
  assert.equal(w.gh.s.calls.filter((c) => c[0] === 'merge').length, merges, 'nothing merged');
  // his "C: build as you're now recommending" (audit round 6 jobs new 2): closed, then reopened on GitHub at the same head, the
  // fail stands: test runs nothing and ready refuses
  ok(arch('close', String(a.number)), /closed pull request \d+ unmerged/);
  assert.deepEqual(kept(), [{ pr: String(a.number), commit_id: head2, result: 'fail' }], 'its close keeps the run the store kept');
  pr().state = 'open';
  assert.doesNotMatch(refused(a.p4('test', String(a.number)), /already: fail; nothing is run again/), /scope:/);
  refused(a.p4('ready', String(a.number)), /not marked ready: the store's run of pull request \d+ at the head [0-9a-f]{10} is a fail/);
});
