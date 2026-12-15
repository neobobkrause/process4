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
import { rowChanges } from '../lib/build/jobcommon.mjs';
import { VERDICT_MARK } from '../lib/build/verdict.mjs';
import { store } from '../lib/store.mjs';
import {
  ADDED_WIDENED_INSIDE, DATES, INVOICE, MODULES, NARROWED, ORDERS, REQS, checkout, fileOf, jobSession, mergeOutside, p4, sql,
  stopStore, testFile, tipOn, world, writes,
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
  refused(arch('fill', '--from', from), /the store is not empty/);
  throughout();
});

test('R4: the purposes are set, the first current (conversion, sending no notices); the slots; R6: a tranche opened from main, main taken in and recorded as an opening', () => {
  const plan = fileOf([
    { name: 'convert', kind: 'conversions-only', modules: MODULES.slice(0, 6), notices: 'none', condition: 'every module but legacy converted' },
    { name: 'all work', kind: 'ordinary', condition: 'nothing left' },
  ]);
  ok(arch('plan', 'set', '--from', plan), /set 2 purpose\(s\); current: convert: conversions-only/);
  const s = settings();
  assert.deepEqual(s.purposes.map((p) => [p.name, p.notices, p.current]), [['convert', false, true], ['all work', true, false]]);
  ok(arch('slots', '3'), /the slot number is 3/);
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

// ============================================================================================================================
// 2. Hand-out
// ============================================================================================================================

const jobs = {};

test('R2, R8, R9: next-job names the earliest module with work within the slots; open hands out several, each with its work', () => {
  const out = ok(arch('next-job'), /module: dates\nwork: conversion: bring the module into the coding standard\nkind: conversion/);
  assert.match(out, /slots in use 0 of 3/);
  assert.deepEqual(w.get('/plan').hand_out, ['dates', 'orders', 'invoice']);
  for (const m of ['dates', 'orders', 'invoice']) {
    jobs[m] = handOut(m);
    assert.match(jobs[m].opened, new RegExp(`${m}'s conversion job, session ${m}-session-1`));
    assert.match(jobs[m].opened, /You are the job for the module/);
    const row = w.get('/job', { pr: String(jobs[m].number) });
    assert.equal(row.kind, 'conversion');
    // requirement work is not handed out under a conversion purpose (R2: what the purpose allows)
    assert.deepEqual(row.work, { requirements: [], flaws: [], notices: [] });
  }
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
  git(['merge-base', '--is-ancestor', tranche(), headNow], { cwd: w.arch });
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

// ============================================================================================================================
// 4. merge
// ============================================================================================================================

test('R18: a ready job\'s merge waits while a job is open on a module it directly uses, and goes once that provider merged; the merge step is recorded', () => {
  const o = jobs.orders;
  finish(o, conversionTest('orders'), 'orders: converted');
  const waits = ok(arch('merge', String(o.number)), new RegExp(`waits for dates \\(pull request ${jobs.dates.number}\\)`));
  assert.match(waits, /not merged: orders uses a module whose job is open \(requirement 18\)/);
  assert.equal(o.pr().merged_at ?? null, null);
  // the provider merges
  const d = jobs.dates;
  const countBefore = settings().merges;
  ok(arch('merge', String(d.number)), /conversion: merge 2/);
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
  // now orders merges
  ok(arch('merge', String(o.number)), /conversion: merge 3/);
  assert.equal(mod('orders').converted, true);
  throughout();
});

test('R2, R3, R10: the slots refill after the merges; the rest of the conversions are handed out, done and merged in order', () => {
  finish(jobs.invoice, conversionTest('invoice'), 'invoice: converted');
  ok(arch('merge', String(jobs.invoice.number)), /conversion: merge 4/);
  assert.deepEqual(w.get('/plan').hand_out, ['calendar', 'stamp', 'report']);
  for (const m of ['calendar', 'stamp', 'report']) jobs[m] = handOut(m);
  for (const m of ['calendar', 'stamp', 'report']) {
    finish(jobs[m], conversionTest(m), `${m}: converted`);
    ok(arch('merge', String(jobs[m].number)), /conversion: merge \d+/);
  }
  assert.deepEqual(w.get('/modules').modules.map((m) => [m.name, m.converted]), MODULES.map((m) => [m, m !== 'legacy']));
  // legacy is outside the conversion purpose's focus; every converted module is settled
  assert.deepEqual(w.get('/modules').modules.filter((m) => m.state === 'settled').map((m) => m.name), ['invoice', 'calendar', 'stamp']);
  ok(arch('next-job'), /none ready|waiting for the next round/);
  throughout();
});
