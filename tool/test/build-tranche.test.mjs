// The tranche's opening, its merge into main, a drop, and a version move's re-read, on the new store
// (tool/lib/build/tranche.mjs, tool/lib/build/merge.mjs; design section 3): real git repositories, a GitHub in memory that
// merges for real, the store on workerd. Each test is named after the requirement or the audit finding it encodes.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { merge } from '../lib/build/merge.mjs';
import { drop, rowsReread, trancheOpen, unmetAgain } from '../lib/build/tranche.mjs';
import { git } from '../lib/util.mjs';
import { NARROWED, REQS, branchWith, mergeOnOrigin, openPR, stopStore, world, openJob } from './build-merge-world.test.mjs';

after(stopStore);

const show = (root, ref, path) => { const r = git(['show', `${ref}:${path}`], { cwd: root, allowFail: true }); return r.code === 0 ? r.stdout : null; };
const tipOf = (w, b) => git(['ls-remote', '--heads', 'origin', `refs/heads/${b}`], { cwd: w.root }).split(/\s/)[0];
const verdictOf = (w, n) => w.gh.s.comments.filter((c) => c.on === n && c.body.startsWith('<!-- process4-verdict -->')).map((c) => JSON.parse(c.body.match(/```json\n([\s\S]*?)\n```/)[1]));

test('22: unmetAgain marks unmet each requirement met here and not on main, one the tranche added among them', () => {
  const tip = '- **R1** [met] one\n- **R2** [met] two\n- **R3** [met] three\n- **R4** [not yet met] four\n';
  const main = '- **R1** [met] one\n- **R2** [not yet met] two\n';
  assert.equal(unmetAgain(tip, main), '- **R1** [met] one\n- **R2** [not yet met] two\n- **R3** [not yet met] three\n- **R4** [not yet met] four\n');
  assert.equal(unmetAgain('- **R1** [met] one\n', main), null);
});

test('22 (audit: the drop reads everything again from main and reopens the flaws the tranche fixed): a drop marks unmet what only the tranche met, runs no test, and its merge undoes the tranche\'s conversions and fixed flaws, closes its jobs, deletes its notices and merge rows', async () => {
  const w = await world({ files: { 'process/modules/orders.md': REQS('met', 'not yet met') }, over: { requirements: [{ module: 'orders', number: 'R2' }], modules: [{ name: 'dates', place: 0, converted: true }, { name: 'orders', place: 1, converted: true }, { name: 'report', place: 2, converted: false }] } });
  // the tranche: orders' job meets R2 and adds R3 met; report's conversion fixes a flaw
  branchWith(w.root, 'job/orders.2', { 'process/modules/orders.md': `${REQS('met', 'met')}- **R3** [met] three\n`, 'src/orders/more.mjs': 'export const m = 1;\n' });
  const opr = openPR(w, { head: 'job/orders.2' });
  const opened = openJob(w, { pr: opr.number, module: 'orders', kind: 'ordinary' });
  w.st.post('/run', { pr: opr.number, commit: opr.head.sha, pass: true, rows: opened.work.notices });
  assert.equal(merge(w.ctx, opr.number), 0);
  const flaw = w.st.post('/flaw', { module: 'report', words: 'the report reads the wrong year' });
  branchWith(w.root, 'job/report.1', { 'src/report/index.mjs': `${'import { parseDay, formatDay } from \'../dates/index.mjs\';\n'}/** @param {string} t @returns {string} */\nexport function again(t) { return formatDay(parseDay(t)); }\n` });
  const rpr = openPR(w, { head: 'job/report.1' });
  openJob(w, { pr: rpr.number, module: 'report', kind: 'conversion' });
  assert.equal(merge(w.ctx, rpr.number), 0);
  assert.equal(w.st.get('/module', { name: 'report' }).converted, true);
  assert.deepEqual(w.st.get('/happened').flaws.map((f) => f.state), ['fixed']);
  // a job still open when the tranche is dropped
  branchWith(w.root, 'job/dates.2', { 'src/dates/more.mjs': 'export const x = 1;\n' });
  const dpr = openPR(w, { head: 'job/dates.2' });
  w.st.post('/round', { tranche: 't1', number: 2 }); // dates is frozen until the round ends (requirement 3): the next round
  openJob(w, { pr: dpr.number, module: 'dates', kind: 'ordinary' });

  // the stop holds a drop (his answer to point 7 of 15 Dec 2026, "7. as recommended": PROCESS's recommendation): refused before anything is pushed or opened
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => drop(w.ctx, { _: [], tranche: 't1' }), /the owner's stop stands/);
  assert.equal(tipOf(w, 'drop/t1'), '', 'no drop branch is pushed');
  assert.ok(!w.gh.s.prs.some((p) => p.head.ref === 'drop/t1'), 'no pull request is opened');
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  assert.equal(drop(w.ctx, { _: [], tranche: 't1' }), 0);
  const d = w.gh.s.prs.find((p) => p.head.ref === 'drop/t1');
  const dtip = tipOf(w, 'drop/t1');
  d.head.sha = dtip;
  // module code back to main's; requirements kept, save what only the tranche met: R2 (unmet on main) and R3 (added by it)
  assert.equal(show(w.root, dtip, 'src/report/index.mjs'), show(w.root, 'main', 'src/report/index.mjs'));
  assert.equal(show(w.root, dtip, 'src/orders/more.mjs'), null);
  assert.equal(show(w.root, dtip, 'process/modules/orders.md'), `${REQS('met', 'not yet met')}- **R3** [not yet met] three\n`);
  // a drop runs no test: its verdict is "no tests needed" at its head
  assert.deepEqual(verdictOf(w, d.number), [{ commit: dtip, result: 'none' }]);
  assert.equal(d.draft, true);

  // the stop holds the drop's merge too, opened before the stop (his answer to point 7 of 15 Dec 2026, "7. as recommended": PROCESS's recommendation)
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => merge(w.ctx, d.number), /the owner's stop stands/);
  assert.equal(w.gh.getPR(w.ctx.slug, d.number).merged_at ?? null, null, 'the drop is not merged under the stop');
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  w.out.length = 0;
  assert.equal(merge(w.ctx, d.number), 0);
  const said = w.said();
  // the tranche's report, printed from the store's rows before the drop's step deletes them (22, 46)
  assert.match(said, /the tranche, before its drop is recorded: 2 merge\(s\)/);
  assert.match(said, /flaws: 0 open, 1 fixed, 0 set aside/);
  assert.match(said, /, drop: merge 3/);
  const h = w.st.get('/happened');
  assert.deepEqual(h.merges, []);
  assert.deepEqual(h.flaws.map((f) => [f.id, f.state]), [[flaw.id, 'open']]);
  assert.equal(w.st.get('/module', { name: 'report' }).converted, false);
  assert.equal(w.st.get('/module', { name: 'dates' }).job, null);
  assert.deepEqual(w.st.get('/module', { name: 'orders' }).requirements, ['R2', 'R3']);
  assert.equal(w.st.get('/settings').commit, w.gh.getPR(w.ctx.slug, d.number).merge_commit_sha);
  assert.ok(w.st.get('/modules').modules.every((m) => !m.notices.length));
});

test('22, 46, design "Tranche end, merged" and "A tranche opens": the report is printed, the tranche\'s merge into main is recorded alone; the next tranche\'s opening reads and tells what main held that the rows did not', async () => {
  const w = await world();
  branchWith(w.root, 'job/report.2', { 'src/report/more.mjs': 'export const r = 1;\n' });
  const rpr = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: rpr.number, module: 'report', kind: 'ordinary' });
  assert.equal(merge(w.ctx, rpr.number), 0);
  const fl = w.st.post('/flaw', { module: 'dates', words: 'aside for now' });
  w.st.post('/flaw/aside', { id: fl.id });
  // the tranche's pull request into main: the stop holds it (its end: his answer to point 7 of 15 Dec 2026, "7. as recommended": PROCESS's recommendation)
  const tpr = openPR(w, { head: 'tranche', base: 'main' });
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => merge(w.ctx, tpr.number), /the owner's stop stands/);
  assert.equal(w.gh.getPR(w.ctx.slug, tpr.number).merged_at ?? null, null, 'not merged under the stop');
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  w.out.length = 0;
  assert.equal(merge(w.ctx, tpr.number), 0);
  const m = w.gh.getPR(w.ctx.slug, tpr.number).merge_commit_sha;
  assert.match(w.said(), /the tranche's report \(t1\): 1 merge\(s\)/);
  assert.match(w.said(), /, tranche: merge 2/);
  assert.equal(w.st.get('/settings').commit, m);
  assert.deepEqual(w.st.get('/happened'), { merges: [], flaws: [] });
  // an urgent fix lands on main outside the tranche: dates narrows parseDay
  const fix = branchWith(w.root, 'work/urgent', { 'src/dates/index.mjs': NARROWED }, 'main');
  mergeOnOrigin(w.root, 'main', fix, 'Merge pull request #77 from o/work/urgent');
  // orders has an open job when the next tranche opens
  branchWith(w.root, 'job/orders.2', { 'src/orders/more.mjs': 'export const m = 2;\n' });
  const opr = openPR(w, { head: 'job/orders.2' });
  openJob(w, { pr: opr.number, module: 'orders', kind: 'ordinary' });
  // the stop holds an opening
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => trancheOpen(w.ctx, { tranche: 't2' }), /the owner's stop stands/);
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  w.out.length = 0;
  assert.equal(trancheOpen(w.ctx, { tranche: 't2' }), 0);
  const round = w.st.get('/settings').round;
  assert.deepEqual([round.tranche, round.number], ['t2', 1]);
  const open = w.gh.s.prs.find((p) => p.head.ref === 'main' && p.base.ref === 'tranche');
  assert.ok(open, w.said());
  open.head.sha = tipOf(w, 'main');
  assert.deepEqual(verdictOf(w, open.number), [{ commit: open.head.sha, result: 'none' }]);
  // the stop holds the opening's merge, opened before the stop (his answer to point 7 of 15 Dec 2026, "7. as recommended": PROCESS's recommendation)
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => merge(w.ctx, open.number), /the owner's stop stands/);
  assert.equal(w.gh.getPR(w.ctx.slug, open.number).merged_at ?? null, null, 'the opening is not merged under the stop');
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  w.out.length = 0;
  assert.equal(merge(w.ctx, open.number), 0);
  const said = w.said();
  // the count of merges is the store's for its life (design section 2): the third
  assert.match(said, /, opening: merge 3/);
  assert.match(said, new RegExp(`told: pull request ${opr.number} \\(orders\\) is working`));
  const h = w.st.get('/happened');
  assert.deepEqual(h.merges.map((g) => [g.kind, g.round]), [['opening', 1]]);
  // the tranche holds main now: a second opening takes in nothing
  w.out.length = 0;
  assert.equal(trancheOpen(w.ctx, { tranche: 't2' }), 0);
  assert.match(w.said(), /holds main already: nothing to take in/);
});

test('design section 3, last paragraph: rows reread reads every module\'s rows and each open job\'s branch rows again, changing nothing else; a repeat writes nothing', async () => {
  const w = await world();
  branchWith(w.root, 'job/report.2', { 'src/report/index.mjs': 'export const again = 1;\n' });
  const pr = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: pr.number, module: 'report', kind: 'ordinary' });
  // rows written in an older reading: one of report's uses entries is not held
  const key = w.st.get('/rows', { module: 'report' }).uses[0][0];
  w.st.post('/rows', { module: 'report', uses: { put: [], del: [key] }, interface: { put: [], del: [] } });
  const before = w.st.get('/settings');
  assert.equal(rowsReread(w.ctx), 0);
  assert.ok(w.st.get('/rows', { module: 'report' }).uses.some(([k]) => k === key));
  // the branch, which no longer uses dates, holds its own rows whole: no use, and its one item
  const line = w.st.get('/rows', { module: 'report', line: String(pr.number) });
  assert.deepEqual([line.uses, line.interface.map(([item]) => item)], [[], ['again']], JSON.stringify(line));
  const now = w.st.get('/settings');
  assert.deepEqual([now.commit, now.merges], [before.commit, before.merges]);
  w.out.length = 0;
  assert.equal(rowsReread(w.ctx), 0);
  assert.match(w.said(), /3 module\(s\) read again: 0 change\(s\) written/);
  assert.match(w.said(), /0 change\(s\) written\n?$/);
});
