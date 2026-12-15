// `merge <pr>` on the new store (tool/lib/build/merge.mjs; design section 3, "Merge"): real git repositories, a GitHub in
// memory that merges for real, the store on workerd. Each test is named after the requirement (process/build-management-
// design.md) or the audit finding (design section 8) it encodes.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { commands, merge, recordMerges } from '../lib/build/merge.mjs';
import { close } from '../lib/build/jobs.mjs';
import { git } from '../lib/util.mjs';
import { DATES, NARROWED, ORDERS, REPORT, REQS, branchWith, entry, mergeOnOrigin, openPR, stopStore, world, openJob } from './build-merge-world.test.mjs';

after(stopStore);

const happened = (w) => w.st.get('/happened');
const rowsCommit = (w) => w.st.get('/settings').commit;
const tipOf = (w, b = 'tranche') => git(['ls-remote', '--heads', 'origin', `refs/heads/${b}`], { cwd: w.root }).split(/\s/)[0];

test('33, 35 (audit: merges recorded oldest first): a merge made outside the tool and one whose recording failed are recorded in their place, each from its own commit, before this one', async () => {
  const w = await world();
  // a merge made outside the tool: a work branch merged by a person on GitHub, no p4
  branchWith(w.root, 'work/readme', { 'README.md': 'outside\n' });
  const m1 = mergeOnOrigin(w.root, 'tranche', git(['ls-remote', '--heads', 'origin', 'refs/heads/work/readme'], { cwd: w.root }).split(/\s/)[0], 'Merge pull request #41 from o/work/readme');
  w.gh.s.prs.push({ number: 41, state: 'closed', merged_at: '2026-11-20T07:00:00Z', head: { ref: 'work/readme' }, base: { ref: 'tranche' } });
  // a merge whose recording failed: merged by the tool's GitHub, the store never told
  branchWith(w.root, 'job/orders.2', { 'process/modules/orders.md': REQS('met', 'not yet met') });
  const pr2 = openPR(w, { head: 'job/orders.2' });
  openJob(w, { pr: pr2.number, module: 'orders', kind: 'ordinary' });
  const m2 = w.gh.mergePR(w.ctx.slug, pr2.number, pr2.head.sha, `Merge pull request #${pr2.number} from job/orders.2`);
  assert.equal(rowsCommit(w), w.c0);
  // now ARCH merges a third pull request with the tool
  branchWith(w.root, 'job/report.2', { 'src/report/extra.mjs': 'export const x = 1;\n' });
  const pr3 = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: pr3.number, module: 'report', kind: 'ordinary' });
  assert.equal(merge(w.ctx, pr3.number), 0);
  const h = happened(w);
  const m3 = w.gh.getPR(w.ctx.slug, pr3.number).merge_commit_sha;
  // first-parent history between the rows' commit and the merge, oldest first, this one last
  assert.deepEqual(h.merges.map((g) => [g.commit, g.count, g.kind]), [[m1, 1, 'other'], [m2.sha, 2, 'ordinary'], [m3, 3, 'ordinary']]);
  assert.equal(rowsCommit(w), m3);
  // the job recorded late is ended with its merge, and its requirement row followed the file at its own commit
  assert.deepEqual(w.st.get('/module', { name: 'orders' }).requirements, ['R2']);
  assert.equal(w.st.get('/module', { name: 'orders' }).job, null);
  // run again on the merged pull request: already recorded, nothing sent twice (33)
  w.out.length = 0;
  assert.equal(merge(w.ctx, pr3.number), 0);
  assert.match(w.said(), /merged already/);
  assert.equal(happened(w).merges.length, 3);
});

test('35 (audit: a 409 naming another commit): the listing starts again from the commit the store names', async () => {
  const w = await world();
  branchWith(w.root, 'work/a', { 'README.md': 'a\n' });
  const m1 = mergeOnOrigin(w.root, 'tranche', tipOf(w, 'work/a'), 'Merge pull request #51 from o/work/a');
  branchWith(w.root, 'work/b', { 'README.md': 'b\n' });
  const m2 = mergeOnOrigin(w.root, 'tranche', tipOf(w, 'work/b'), 'Merge pull request #52 from o/work/b');
  for (const n of [51, 52]) w.gh.s.prs.push({ number: n, state: 'closed', merged_at: 'x', head: { ref: `work/${n}` }, base: { ref: 'tranche' } });
  // the command's read says the rows describe m1, while the store's rows still describe c0: its request for m2, compared
  // with m1, is refused 409 naming c0, and the listing starts again from c0
  let first = true;
  const st = { get: (r, q) => { const a = w.st.get(r, q); if (first && r === '/settings') { first = false; return { ...a, commit: m1 }; } return a; }, post: w.st.post };
  const at = recordMerges(w.ctx, st, { branch: 'tranche' });
  assert.equal(at, m2);
  assert.match(w.said(), /the store's rows describe [0-9a-f]{10}: recording from there/);
  assert.deepEqual(happened(w).merges.map((g) => g.commit), [m1, m2]);
});

test('26, 19, 18: merge refuses only as the document does: the stop, a notice waiting, a job open on a module it uses', async () => {
  const w = await world();
  branchWith(w.root, 'job/orders.2', { 'src/orders/more.mjs': 'export const m = 1;\n' });
  const pr = openPR(w, { head: 'job/orders.2' });
  openJob(w, { pr: pr.number, module: 'orders', kind: 'ordinary' });
  // 18: a job open on dates, which orders uses directly
  branchWith(w.root, 'job/dates.2', { 'src/dates/more.mjs': 'export const m = 1;\n' });
  const dpr = openPR(w, { head: 'job/dates.2' });
  openJob(w, { pr: dpr.number, module: 'dates', kind: 'ordinary' });
  assert.equal(merge(w.ctx, pr.number), 0);
  assert.match(w.said(), new RegExp(`waits for dates \\(pull request ${dpr.number}\\)`));
  assert.ok(!w.gh.s.calls.some((c) => c[0] === 'merge'));
  // 26: the stop, for a job's pull request
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => merge(w.ctx, dpr.number), /the owner's stop stands/);
  assert.ok(!w.gh.s.calls.some((c) => c[0] === 'merge'), 'nothing is merged');
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  // dates merges; its narrowing tells orders, whose job is open: 19 holds orders' merge
  branchWith(w.root, 'job/dates.2', { 'src/dates/index.mjs': NARROWED });
  dpr.head.sha = tipOf(w, 'job/dates.2');
  w.out.length = 0;
  assert.equal(merge(w.ctx, dpr.number), 0);
  assert.match(w.said(), new RegExp(`told: pull request ${pr.number} \\(orders\\) is working`));
  assert.throws(() => merge(w.ctx, pr.number), /notice\(s\) wait for orders/);
  // a told ready job: ARCH is told to message it to run p4 test now (25)
  w.st.post('/ready', { pr: pr.number, ready: true });
  const notices = w.st.get('/job', { pr: pr.number }).notices;
  assert.ok(notices.length > 0);
});

test('26, his answer to point 7 (15 Dec 2026, "7. as recommended": PROCESS\'s recommendation, that a pull request that is not part of the build still lands, a version move or a record of his words): under the stop a pull request that is not a job\'s merges and is recorded; a job\'s is refused', async () => {
  const w = await world();
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  branchWith(w.root, 'work/record-words', { 'README.md': 'his words\n' });
  const rpr = openPR(w, { head: 'work/record-words' });
  assert.equal(merge(w.ctx, rpr.number), 0);
  const m = w.gh.getPR(w.ctx.slug, rpr.number).merge_commit_sha;
  assert.ok(m, 'merged');
  assert.deepEqual(w.st.get('/happened').merges.map((g) => [g.commit, g.kind]), [[m, 'other']], 'and recorded');
  branchWith(w.root, 'job/report.2', { 'src/report/extra.mjs': 'export const x = 1;\n' });
  const jpr = openPR(w, { head: 'job/report.2' });
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  openJob(w, { pr: jpr.number, module: 'report', kind: 'ordinary' });
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => merge(w.ctx, jpr.number), /the owner's stop stands/);
  assert.equal(w.gh.getPR(w.ctx.slug, jpr.number).merged_at ?? null, null, 'the job\'s pull request is not merged');
});

test('26, his answer "22. as recommended" (15 Dec 2026: under the stop, also hold any pull request that changes a module\'s files): ARCH\'s own pull request that changes a module\'s code is refused under the stop before GitHub is asked, naming the modules, and merges once the stop is lifted; a version move\'s and a record\'s pull request, which touch no module\'s file, land under the stop', async () => {
  const w = await world();
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  // ARCH's own change to the product's code (open --title): a file of orders' code and one of report's tests
  branchWith(w.root, 'work/arch-fix', { 'src/orders/fix.mjs': 'export const f = 1;\n', 'test/report/fix.test.mjs': 'export {};\n' });
  const apr = openPR(w, { head: 'work/arch-fix' });
  assert.throws(() => merge(w.ctx, apr.number), new RegExp(`pull request ${apr.number} not merged: the owner's stop stands, and it holds this pull request because it changes module orders, report`));
  assert.ok(!w.gh.s.calls.some((c) => c[0] === 'merge'), 'GitHub was not asked');
  // a version move (process.json) and a record of his words (a file no module owns) land under the stop and are recorded
  const cfg = JSON.parse(git(['show', 'origin/tranche:process.json'], { cwd: w.root }));
  branchWith(w.root, 'work/version-move', { 'process.json': `${JSON.stringify({ ...cfg, version_note: 'moved' }, null, 2)}\n` });
  const vpr = openPR(w, { head: 'work/version-move' });
  assert.equal(merge(w.ctx, vpr.number), 0);
  branchWith(w.root, 'work/record-words', { 'process/records/words.md': 'his words\n' });
  const rpr = openPR(w, { head: 'work/record-words' });
  assert.equal(merge(w.ctx, rpr.number), 0);
  const landed = [vpr, rpr].map((p) => w.gh.getPR(w.ctx.slug, p.number).merge_commit_sha);
  assert.ok(landed.every(Boolean), 'both merged under the stop');
  assert.deepEqual(happened(w).merges.map((g) => [g.commit, g.kind]), landed.map((m) => [m, 'other']), 'and recorded');
  // the stop lifted: ARCH's code change merges
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  assert.equal(merge(w.ctx, apr.number), 0);
  const m = w.gh.getPR(w.ctx.slug, apr.number).merge_commit_sha;
  assert.ok(m, 'merged once the stop is lifted');
  assert.deepEqual(happened(w).merges.at(-1).commit, m);
});

test('26, his answer "B: as recommended" (15 Dec 2026; PROCESS\'s recommendation: under the stop only a version move or a record of his words lands): a pull request that changes only a requirements file, or only the module list, is held under the stop, saying which, before GitHub is asked; each merges once the stop is lifted', async () => {
  const w = await world();
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  branchWith(w.root, 'work/reword', { 'process/modules/orders.md': REQS('met', 'met').replace('two', 'two, reworded') });
  const qpr = openPR(w, { head: 'work/reword' });
  assert.throws(() => merge(w.ctx, qpr.number), new RegExp(`pull request ${qpr.number} not merged: the owner's stop stands, and it holds this pull request because it changes requirements of orders:`));
  branchWith(w.root, 'work/widen', { 'process/modules/report.json': entry('report', { files: ['src/report/', 'src/shared/'] }) });
  const lpr = openPR(w, { head: 'work/widen' });
  assert.throws(() => merge(w.ctx, lpr.number), new RegExp(`pull request ${lpr.number} not merged: the owner's stop stands, and it holds this pull request because it changes the module list:`));
  branchWith(w.root, 'work/reorder', { 'process/modules/order.txt': 'dates\nreport\norders\n' });
  const opr = openPR(w, { head: 'work/reorder' });
  assert.throws(() => merge(w.ctx, opr.number), /because it changes the module list/);
  assert.ok(!w.gh.s.calls.some((c) => c[0] === 'merge'), 'GitHub was not asked');
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  for (const p of [qpr, lpr, opr]) { assert.equal(merge(w.ctx, p.number), 0); assert.ok(w.gh.getPR(w.ctx.slug, p.number).merged_at); }
});

test('26, his answer "22. as recommended" (a pull request that changes a module\'s files), audit round 6 merge new 2 and jobs new 5: under the stop a pull request that adds a module, its files and its line in the module list, is held, naming it: the module list is read at the merge base and at the head', async () => {
  const w = await world();
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  branchWith(w.root, 'work/add-tax', { 'process/modules/order.txt': 'dates\norders\nreport\ntax\n', 'process/modules/tax.json': entry('tax'), 'src/tax/index.mjs': 'export const rate = 1;\n' });
  const tpr = openPR(w, { head: 'work/add-tax' });
  assert.throws(() => merge(w.ctx, tpr.number), new RegExp(`pull request ${tpr.number} not merged: the owner's stop stands, and it holds this pull request because it changes module tax`));
  assert.ok(!w.gh.s.calls.some((c) => c[0] === 'merge'), 'GitHub was not asked');
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  assert.equal(merge(w.ctx, tpr.number), 0);
  assert.ok(w.gh.getPR(w.ctx.slug, tpr.number).merged_at, 'merged once the stop is lifted');
});

test('audit round 4, jobs new 1, design section 4 ("A message about a job that has no row and is not an opening is refused, saying the job has ended"), R19, R26: a job\'s pull request closed and reopened on GitHub is refused before GitHub is asked, with and without the stop; recorded again (POST /job/open, as open --module does) it merges as a job\'s; one found already merged is still recorded', async () => {
  const w = await world();
  branchWith(w.root, 'job/report.2', { 'src/report/extra.mjs': 'export const x = 1;\n' });
  const pr = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: pr.number, module: 'report', kind: 'ordinary' });
  // closed by the tool, then reopened on GitHub by hand
  w.st.post('/close', { pr: String(pr.number) });
  Object.assign(w.gh.getPR(w.ctx.slug, pr.number), { state: 'open' });
  assert.throws(() => merge(w.ctx, pr.number), /not merged: it is from job\/report\.2, a job's branch of report, and the job of pull request \d+ has ended in the store: ARCH opens it again with p4 open --module report/);
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => merge(w.ctx, pr.number), /has ended in the store/);
  assert.ok(!w.gh.s.calls.some((c) => c[0] === 'merge'), 'GitHub was not asked');
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  // ARCH opens it again: the store records it, and it merges as a job's
  openJob(w, { pr: pr.number, module: 'report', kind: 'ordinary' });
  assert.equal(merge(w.ctx, pr.number), 0);
  assert.deepEqual(happened(w).merges.map((g) => [g.pr, g.kind, g.module]), [[String(pr.number), 'ordinary', 'report']]);
  // a job's pull request merged on GitHub after its job ended, by hand: found merged, it is still recorded
  branchWith(w.root, 'job/orders.2', { 'src/orders/extra.mjs': 'export const y = 1;\n' });
  const o = openPR(w, { head: 'job/orders.2' });
  w.gh.mergePR(w.ctx.slug, o.number, o.head.sha, `Merge pull request #${o.number} from job/orders.2`);
  assert.equal(merge(w.ctx, o.number), 0);
  assert.deepEqual(happened(w).merges.map((g) => [g.pr, g.kind]).at(-1), [String(o.number), 'other']);
});

test('audit round 5, jobs new 3, E12, R11 ("Nothing is stranded"), R26, design section 4 (a job goes into the tranche\'s branch): a job\'s pull request whose base was changed outside the tool is refused before GitHub is asked, with its job row and without it, the stop standing and not; nothing merges', async () => {
  const w = await world();
  branchWith(w.root, 'job/report.2', { 'src/report/extra.mjs': 'export const x = 1;\n' });
  const pr = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: pr.number, module: 'report', kind: 'ordinary' });
  // its base changed on GitHub, outside the tool
  w.gh.getPR(w.ctx.slug, pr.number).base.ref = 'main';
  const BASE = new RegExp(`pull request ${pr.number} not merged: it is from job/report\\.2, a job's branch of report, and its base is main, not the tranche's branch tranche: a job goes into the tranche's branch only, and its base was changed outside the tool; ARCH sets its base back to tranche on GitHub, or closes it`);
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => merge(w.ctx, pr.number), BASE);
  w.st.post('/stop', { stopped: false, words: 'Instruction: go' });
  assert.throws(() => merge(w.ctx, pr.number), BASE);
  // its job ended (closed, reopened and retargeted on GitHub)
  w.st.post('/close', { pr: String(pr.number) });
  assert.throws(() => merge(w.ctx, pr.number), BASE);
  w.st.post('/stop', { stopped: true, words: 'Instruction: stop' });
  assert.throws(() => merge(w.ctx, pr.number), BASE);
  assert.ok(!w.gh.s.calls.some((c) => c[0] === 'merge'), 'GitHub was not asked');
  assert.equal(tipOf(w, 'main'), w.c0, 'nothing merged into main');
  assert.deepEqual(happened(w).merges, [], 'nothing recorded');
});

test('audit round 6, merge new 3 and jobs new 6, R11 ("Nothing is stranded"): a job\'s pull request whose base was changed on GitHub and which was merged there by hand, its job row open: merge never says it is recorded and says to run close; close records the job ended as one closed outside the tool (its rows go, its flaw goes back to ARCH), records no merge and tells no one, and says so', async () => {
  const w = await world();
  const flaw = w.st.post('/flaw', { module: 'report', words: 'the totals are wrong' }).id;
  branchWith(w.root, 'job/report.2', { 'src/report/extra.mjs': 'export const x = 1;\n' });
  const pr = openPR(w, { head: 'job/report.2' });
  assert.deepEqual(openJob(w, { pr: pr.number, module: 'report', kind: 'ordinary' }).work.flaws, [flaw]);
  // its base changed on GitHub and it is merged there by hand, its job row open
  w.gh.getPR(w.ctx.slug, pr.number).base.ref = 'main';
  w.gh.mergePR(w.ctx.slug, pr.number, pr.head.sha, `Merge pull request #${pr.number} from job/report.2`);
  w.out.length = 0;
  assert.throws(() => merge(w.ctx, pr.number), new RegExp(`pull request ${pr.number} is merged already into main, not the tranche's branch tranche: its merge is not recorded; the store holds its job of report open: run p4 close ${pr.number}, which records the job ended`));
  assert.doesNotMatch(w.said(), /its merge is recorded/);
  assert.ok(w.st.get('/job', { pr: pr.number }), 'the job row stands until close');
  // close records it ended
  const count = w.st.get('/settings').merges;
  w.out.length = 0;
  assert.equal(close(w.ctx, pr.number), 0);
  assert.match(w.said(), new RegExp(`pull request ${pr.number} was merged on GitHub into main, not the tranche's branch: the store records its job of report ended, as a close \\(its row and branch rows go; each flaw it was handed goes back to ARCH\\); nothing is recorded as a merge, and no module is told of it`));
  assert.throws(() => w.st.get('/job', { pr: pr.number }), /has ended/);
  assert.equal(w.st.get('/module', { name: 'report' }).job, null, 'the module holds no open job');
  assert.equal(w.st.get('/module', { name: 'report' }).flaws.find((f) => f.id === flaw).handed, 1, 'its flaw goes back to ARCH');
  assert.equal(w.st.get('/settings').merges, count, 'no merge recorded');
  assert.deepEqual(happened(w).merges, [], 'nothing recorded');
  assert.ok(!w.gh.s.calls.some((c) => c[0] === 'close'), 'nothing closed on GitHub');
  // again: nothing more; merge now says what is true
  w.out.length = 0;
  assert.equal(close(w.ctx, pr.number), 0);
  assert.match(w.said(), /the store holds no open job of it/);
  w.out.length = 0;
  assert.equal(merge(w.ctx, pr.number), 0);
  assert.match(w.said(), new RegExp(`pull request ${pr.number} is merged already \\([0-9a-f]{40}\\) into main, which is not the tranche's branch: the store records no merge of it`));
  // a job's pull request merged into the tranche's branch is still merge's to record
  branchWith(w.root, 'job/orders.2', { 'src/orders/extra.mjs': 'export const y = 1;\n' });
  const o = openPR(w, { head: 'job/orders.2' });
  w.gh.mergePR(w.ctx.slug, o.number, o.head.sha, `Merge pull request #${o.number} from job/orders.2`);
  assert.throws(() => close(w.ctx, o.number), new RegExp(`pull request ${o.number} is merged: ARCH records it with p4 merge ${o.number}`));
});

test('his "10. as recommended" (the last run of a pull request that is not a job\'s, "deleted at its merge or close"), audit round 6 store new 2, merge new 4, jobs new 1: merge deletes it where the pull request merges into main, and where it finds it merged by a commit that does not name it, recorded with no pull request', async () => {
  const w = await world();
  // into main: its merge is not recorded; its kept run goes all the same
  branchWith(w.root, 'work/urgent', { 'README.md': 'urgent\n' }, 'main');
  const u = openPR(w, { head: 'work/urgent', base: 'main' });
  w.st.post('/pr-run', { pr: String(u.number), commit: u.head.sha, result: 'none' });
  w.out.length = 0;
  assert.equal(merge(w.ctx, u.number), 0);
  assert.ok(w.gh.getPR(w.ctx.slug, u.number).merged_at);
  assert.equal(w.st.get('/pr-run', { pr: String(u.number) }).run, null);
  assert.match(w.said(), new RegExp(`the store's last run of pull request ${u.number} is deleted with its merge`));
  assert.deepEqual(happened(w).merges, [], 'a merge into main is not recorded');
  // into the tranche's branch by a squash outside the tool, recorded by another command with no pull request
  branchWith(w.root, 'work/squash', { 'README.md': 'squashed\n' });
  const q = openPR(w, { head: 'work/squash' });
  w.st.post('/pr-run', { pr: String(q.number), commit: q.head.sha, result: 'pass' });
  const m = mergeOnOrigin(w.root, 'tranche', q.head.sha, 'Tidy the readme');
  Object.assign(w.gh.getPR(w.ctx.slug, q.number), { state: 'closed', merged_at: '2026-11-20T09:30:00Z', merge_commit_sha: m });
  recordMerges(w.ctx, w.st, { branch: 'tranche' });
  assert.deepEqual(happened(w).merges.map((g) => [g.commit, g.pr]), [[m, null]]);
  assert.ok(w.st.get('/pr-run', { pr: String(q.number) }).run, 'the recording that does not know the pull request leaves it');
  assert.equal(merge(w.ctx, q.number), 0);
  assert.equal(w.st.get('/pr-run', { pr: String(q.number) }).run, null, 'merge, by its number, deletes it');
});

test('24, 25: a told ready job is named for ARCH to message to run p4 test now; a conversion\'s merge tells no one', async () => {
  const w = await world();
  branchWith(w.root, 'job/report.2', { 'src/report/more.mjs': 'export const r = 1;\n' });
  const rpr = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: rpr.number, module: 'report', kind: 'ordinary' });
  w.st.post('/ready', { pr: rpr.number, ready: true });
  branchWith(w.root, 'job/dates.2', { 'src/dates/index.mjs': NARROWED });
  const dpr = openPR(w, { head: 'job/dates.2' });
  openJob(w, { pr: dpr.number, module: 'dates', kind: 'conversion' });
  assert.equal(merge(w.ctx, dpr.number), 0);
  // a conversion's merge writes no notice (24)
  assert.doesNotMatch(w.said(), /told:/);
  assert.equal(w.st.get('/job', { pr: rpr.number }).notices.length, 0);
  // the same change by an ordinary job tells the ready job
  branchWith(w.root, 'job/dates.3', { 'src/dates/index.mjs': NARROWED.replace('"2026-01-01"', '"2026-01-02"') });
  const d3 = openPR(w, { head: 'job/dates.3' });
  w.st.post('/round', { tranche: 't1', number: 2 }); // dates, merged this round, is frozen until the round ends (requirement 3)
  openJob(w, { pr: d3.number, module: 'dates', kind: 'ordinary' });
  w.out.length = 0;
  assert.equal(merge(w.ctx, d3.number), 0);
  assert.match(w.said(), new RegExp(`told: pull request ${rpr.number} \\(report\\) is ready: message it to run p4 test now`));
});

test('22, 2 (requirement rows from the merged file, in scope): a merge that marks a requirement met deletes its row; one that adds an unmet one in scope adds it', async () => {
  const w = await world();
  branchWith(w.root, 'job/orders.2', { 'process/modules/orders.md': REQS('not yet met', 'met') });
  const pr = openPR(w, { head: 'job/orders.2' });
  openJob(w, { pr: pr.number, module: 'orders', kind: 'ordinary' });
  assert.equal(merge(w.ctx, pr.number), 0);
  assert.deepEqual(w.st.get('/module', { name: 'orders' }).requirements, ['R1']);
  // a scope that leaves orders' R2 out: a later merge that makes R2 unmet again adds no row for it
  w.st.post('/scope', { scope: { tranche: 't1', holds: ['orders R1'] }, requirements: [{ module: 'orders', number: 'R1' }] });
  branchWith(w.root, 'work/reword', { 'process/modules/orders.md': REQS('not yet met', 'not yet met') });
  const wpr = openPR(w, { head: 'work/reword' });
  assert.equal(merge(w.ctx, wpr.number), 0);
  assert.deepEqual(w.st.get('/module', { name: 'orders' }).requirements, ['R1']);
});

test('build text 5, section 3: a held-merge standing note holds that pull request\'s merge until it is ended; the hold is read from the store\'s standing notes', async () => {
  const w = await world();
  branchWith(w.root, 'job/report.2', { 'src/report/extra.mjs': 'export const x = 1;\n' });
  const pr = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: pr.number, module: 'report', kind: 'ordinary' });
  const note = { kind: 'held-merge', pull_request: pr.number, written: '2026-11-20T10:20Z', words: 'Instruction: hold the merge of report' };
  w.st.post('/records', { key: 'standing-notes', data: { data: { notes: [note] }, words: '' } });
  assert.equal(merge(w.ctx, pr.number), 0);
  assert.match(w.said(), /held: the owner holds pull request \d+ \("Instruction: hold the merge of report"\); not merged/);
  assert.equal(w.gh.getPR(w.ctx.slug, pr.number).merged_at ?? null, null);
  w.st.post('/records', { key: 'standing-notes', data: { data: { notes: [{ ...note, ended: 'lifted' }] }, words: '' } });
  assert.equal(merge(w.ctx, pr.number), 0);
  assert.ok(w.gh.getPR(w.ctx.slug, pr.number).merged_at);
});

// His "17. as recommended" of 15 December 2026 (audit N12), within the rule of the owner's decision of 11 December 2026 as
// process/decisions/job-commands.md gives it (up to ten minutes, saying so): where GitHub answers that the required check's run
// is in progress, merge asks it to merge again every 30 s; it stops at the first answer that the check is failing, merges
// where GitHub merges, and stops at ten minutes. A check that is expected (no run started) fails at once (audit round 6,
// merge new 1). No check run, and no pull request's state, is read.
const waitWorld = async (answers) => {
  const w = await world();
  branchWith(w.root, 'job/report.2', { 'src/report/extra.mjs': 'export const x = 1;\n' });
  const pr = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: pr.number, module: 'report', kind: 'ordinary' });
  const real = w.gh.mergePR;
  const t = { asks: 0, waited: 0, reads: 0 };
  w.gh.mergePR = (...args) => { const a = answers(++t.asks); return a ? { merged: false, message: a } : real(...args); };
  w.gh.checkRuns = () => { throw new Error('no check run is read'); };
  w.gh.runsForHead = () => { throw new Error('no run is read'); };
  const plain = w.gh.getPR;
  w.gh.getPR = (slug, n) => { if (n === pr.number && t.asks > 0) t.reads += 1; return plain(slug, n); };
  const wait = w.ctx.wait;
  w.ctx.wait = (ms) => { t.waited += ms; wait(ms); };
  return { w, pr, t };
};
const IN_PROGRESS = 'Required status check "module-tests" is in progress.';

test('N12, his "17. as recommended": a check in progress, then failing: merge stops at the next ask, at once, saying the check failed; nothing merged or recorded', async () => {
  const { w, pr, t } = await waitWorld((k) => (k === 1 ? IN_PROGRESS : 'Required status check "module-tests" is failing.'));
  const count = w.st.get('/settings').merges;
  assert.throws(() => merge(w.ctx, pr.number), /GitHub did not merge pull request \d+: Required status check "module-tests" is failing\.: GitHub's required check has not passed at the head/);
  assert.deepEqual([t.asks, t.waited, t.reads], [2, 30000, 0]);
  assert.match(w.said(), /is in progress: asking it to merge again every 30 s, up to ten minutes/);
  assert.equal(w.st.get('/settings').merges, count);
  assert.equal(w.gh.getPR(w.ctx.slug, pr.number).merged_at ?? null, null);
});

test('N12, his "17. as recommended": a check in progress, then in progress, then passing: merge asks every 30 s and merges at the ask GitHub takes, no check run read', async () => {
  const { w, pr, t } = await waitWorld((k) => (k <= 2 ? IN_PROGRESS : null));
  assert.equal(merge(w.ctx, pr.number), 0);
  assert.deepEqual([t.asks, t.waited], [3, 60000]);
  assert.ok(w.gh.getPR(w.ctx.slug, pr.number).merged_at);
});

test('audit round 6, merge new 1 (rule 8; the owner\'s decision of 10 December 2026, ready starts the run): a check GitHub says is expected (no run started) is not waited on: merge fails at once, saying test or ready at the present head comes first; nothing merged or recorded', async () => {
  const { w, pr, t } = await waitWorld(() => 'Required status check "module-tests" is expected.');
  const count = w.st.get('/settings').merges;
  assert.throws(() => merge(w.ctx, pr.number), new RegExp(`GitHub did not merge pull request ${pr.number}: Required status check "module-tests" is expected\\.: GitHub's required check has not passed at the head [0-9a-f]{10}, which needs its own verdict: p4 test ${pr.number} in the job's session \\(or p4 ready ${pr.number}, where no tests are needed\\) at the present head comes first, then merge`));
  assert.deepEqual([t.asks, t.waited], [1, 0]);
  assert.doesNotMatch(w.said(), /asking it to merge again/);
  assert.equal(w.st.get('/settings').merges, count);
  assert.equal(w.gh.getPR(w.ctx.slug, pr.number).merged_at ?? null, null);
});

test('the rule of the owner\'s decision of 11 December 2026 as process/decisions/job-commands.md gives it (up to ten minutes, saying so), N12: a check whose run never ends: merge asks every 30 s and stops at ten minutes, saying so; nothing merged or recorded', async () => {
  const { w, pr, t } = await waitWorld(() => IN_PROGRESS);
  const count = w.st.get('/settings').merges;
  assert.throws(() => merge(w.ctx, pr.number), /pull request \d+ not merged: after ten minutes GitHub still says the required check's run on [0-9a-f]{10} is in progress: Required status check "module-tests" is in progress\./);
  assert.deepEqual([t.asks, t.waited], [21, 600000]);
  assert.equal(w.st.get('/settings').merges, count);
});

test('design/02 l.35 ("When the other module merges, the job is made ready again"): merge names the job whose block ended, for ARCH to message', async () => {
  const w = await world();
  branchWith(w.root, 'job/dates.2', { 'src/dates/extra.mjs': 'export const e = 1;\n' });
  const pr = openPR(w, { head: 'job/dates.2' });
  openJob(w, { pr: pr.number, module: 'dates', kind: 'ordinary' });
  openJob(w, { pr: '90', module: 'report', kind: 'ordinary' });
  w.st.post('/block', { pr: '90', block: 'dates: parseDay must take a Day', cause: ['dates'] });
  assert.equal(merge(w.ctx, pr.number), 0);
  assert.match(w.said(), /unblocked: pull request 90 \(report\): each module it waited for has merged; message it to go on/);
  assert.equal(w.st.get('/job', { pr: '90' }).block, null);
});

test('audit 94, design part 2 §7 ("ARCH ... names ... what it was and is now"): ARCH names a meaning on its own change at merge --meaning, sent with the merge as what ARCH names', async () => {
  const w = await world();
  // ARCH's own pull request changes formatDay's code only: its means are unchanged, so without the meaning no one is told
  branchWith(w.root, 'arch/day-first', { 'src/dates/index.mjs': DATES().replace('${d.year}-${d.month}-${d.day}', '${d.day}-${d.month}-${d.year}') });
  const pr = openPR(w, { head: 'arch/day-first' });
  assert.equal(commands.merge(w.ctx, { _: [String(pr.number), 'year first; day first'], meaning: 'formatDay' }), 0);
  const notices = w.st.get('/module', { name: 'report' }).notices;
  assert.deepEqual(notices.map((n) => [n.provider, n.item, n.part, n.what]), [['dates', 'formatDay', '', 'meaning changed: year first; day first']]);
  // orders, which reads dates' files by path, hears only that its files changed
  assert.deepEqual(w.st.get('/module', { name: 'orders' }).notices.map((n) => [n.provider, n.item, n.part]), [['dates', '', 'files']]);
});

test('audit round 2 ("nothing is lost silently"), audit round 4 merge new 1 (R33, "applied once"): merge --meaning fails before merging where the item is not an item of a module the merge changes; where the pull request\'s merge is recorded already it says so, that a meaning named now is not carried, and exits 0', async () => {
  const w = await world();
  // ARCH's own pull request changes dates alone: again is report's item, nope no module's
  branchWith(w.root, 'arch/day-first', { 'src/dates/index.mjs': DATES().replace('${d.year}-${d.month}-${d.day}', '${d.day}-${d.month}-${d.year}') });
  const pr = openPR(w, { head: 'arch/day-first' });
  for (const item of ['again', 'nope']) {
    assert.throws(() => commands.merge(w.ctx, { _: [String(pr.number), 'year first; day first'], meaning: item }), new RegExp(`pull request ${pr.number} not merged: ${item} is not an item of a module this merge changes \\(dates\\)`));
  }
  assert.equal(w.gh.getPR(w.ctx.slug, pr.number).merged_at ?? null, null);
  // merged and recorded without a meaning: a meaning named now is not carried, and the command says only that
  assert.equal(merge(w.ctx, pr.number), 0);
  w.out.length = 0;
  assert.equal(commands.merge(w.ctx, { _: [String(pr.number), 'year first; day first'], meaning: 'formatDay' }), 0);
  assert.match(w.said(), new RegExp(`pull request ${pr.number}'s merge is recorded already \\([0-9a-f]{10}\\): the meaning named now \\(formatDay\\) is not carried by this run; if an earlier run of this command recorded the merge with the meaning, it was told then`));
  assert.doesNotMatch(w.said(), /not told/);
  assert.deepEqual(w.st.get('/module', { name: 'report' }).notices, []);
});

test('audit round 4, merge new 1 (R33: "A message received twice is ... applied once"): merge --meaning run again after it carried the meaning exits 0, tells no one again, and says nothing untrue of the first run', async () => {
  const w = await world();
  branchWith(w.root, 'arch/day-first', { 'src/dates/index.mjs': DATES().replace('${d.year}-${d.month}-${d.day}', '${d.day}-${d.month}-${d.year}') });
  const pr = openPR(w, { head: 'arch/day-first' });
  assert.equal(commands.merge(w.ctx, { _: [String(pr.number), 'year first; day first'], meaning: 'formatDay' }), 0);
  const first = w.st.get('/module', { name: 'report' }).notices;
  assert.deepEqual(first.map((n) => [n.provider, n.item, n.what]), [['dates', 'formatDay', 'meaning changed: year first; day first']]);
  const count = w.st.get('/settings').merges;
  w.out.length = 0;
  assert.equal(commands.merge(w.ctx, { _: [String(pr.number), 'year first; day first'], meaning: 'formatDay' }), 0);
  assert.match(w.said(), /is recorded already .*: the meaning named now \(formatDay\) is not carried by this run; if an earlier run of this command recorded the merge with the meaning, it was told then/);
  assert.doesNotMatch(w.said(), /was not carried|told to no one/);
  assert.equal(w.st.get('/settings').merges, count, 'nothing recorded twice');
  assert.deepEqual(w.st.get('/module', { name: 'report' }).notices, first, 'the notice as the first run wrote it');
});

test('audit round 4, merge new 3, R23 ("never by telling more modules"): where two modules the merge changes both offer an item of the name given, merge --meaning fails before merging and asks for <module>:<item>; --meaning orders:formatDay tells only the users of orders\' formatDay', async () => {
  // orders offers a formatDay of its own, which report uses beside dates'
  const w = await world({ files: {
    'src/orders/index.mjs': `${ORDERS}/** @param {number} n @returns {string} */\nexport function formatDay(n) { return String(n); }\n`,
    'src/report/index.mjs': `${REPORT}import { formatDay as orderDay } from '../orders/index.mjs';\n/** @param {number} n @returns {string} */\nexport const dayOf = (n) => orderDay(n);\n`,
  } });
  branchWith(w.root, 'arch/two-days', {
    'src/dates/index.mjs': DATES().replace('${d.year}-${d.month}-${d.day}', '${d.day}-${d.month}-${d.year}'),
    'src/orders/index.mjs': `${ORDERS}/** @param {number} n @returns {string} */\nexport function formatDay(n) { return String(n + 0); }\n`,
  });
  const pr = openPR(w, { head: 'arch/two-days' });
  assert.throws(() => commands.merge(w.ctx, { _: [String(pr.number), 'a day; a day and its month'], meaning: 'formatDay' }), new RegExp(`pull request ${pr.number} not merged: formatDay is an item of dates and orders, which this merge both changes: name the one whose meaning changed, --meaning <module>:formatDay`));
  assert.equal(w.gh.getPR(w.ctx.slug, pr.number).merged_at ?? null, null, 'nothing merged');
  assert.throws(() => commands.merge(w.ctx, { _: [String(pr.number), 'a day; a day and its month'], meaning: 'report:formatDay' }), /report:formatDay is not an item of a module this merge changes/);
  assert.equal(commands.merge(w.ctx, { _: [String(pr.number), 'a day; a day and its month'], meaning: 'orders:formatDay' }), 0);
  const told = w.st.get('/module', { name: 'report' }).notices.map((n) => [n.provider, n.item, n.what]);
  assert.deepEqual(told, [['orders', 'formatDay', 'meaning changed: a day; a day and its month']], 'only orders\' formatDay, not dates\'');
});


test('E43, round 1 ruling 94 ("ARCH names a meaning on its own change at merge --meaning, which has no job row to hold it"): --meaning on a job\'s pull request is refused before anything is merged; the job declares its own', async () => {
  const w = await world();
  branchWith(w.root, 'job/dates.2', { 'src/dates/index.mjs': DATES().replace('${d.year}-${d.month}-${d.day}', '${d.day}-${d.month}-${d.year}') });
  const pr = openPR(w, { head: 'job/dates.2' });
  openJob(w, { pr: pr.number, module: 'dates', kind: 'ordinary' });
  assert.throws(() => commands.merge(w.ctx, { _: [String(pr.number), 'year first; day first'], meaning: 'formatDay' }), new RegExp(`pull request ${pr.number} not merged: it is the job of dates, which declares its own changes of meaning \\(push --meaning`));
  assert.equal(w.gh.s.calls.filter((c) => c[0] === 'merge').length, 0, 'nothing is merged');
});

test('E43, design section 3 ("a meaning ... ARCH names is a change of that item"): a meaning ARCH names for an item of a second module the merge changes is that module\'s change, told to its users', async () => {
  // report uses orders' orderYear as well as dates'
  const w = await world({ files: { 'src/report/index.mjs': `${REPORT}import { orderYear } from '../orders/index.mjs';\n/** @param {string} t @returns {number} */\nexport const year = (t) => orderYear(t);\n` } });
  // ARCH's own pull request changes the code of dates and of orders, no means of either
  branchWith(w.root, 'arch/two', { 'src/dates/index.mjs': DATES().replace('${d.year}-${d.month}-${d.day}', '${d.day}-${d.month}-${d.year}'), 'src/orders/index.mjs': ORDERS.replace('return parseDay(t).year;', 'return parseDay(t).year + 0;') });
  const pr = openPR(w, { head: 'arch/two' });
  assert.equal(commands.merge(w.ctx, { _: [String(pr.number), 'the year of the order; the year of its delivery'], meaning: 'orderYear' }), 0);
  const notices = w.st.get('/module', { name: 'report' }).notices.map((n) => [n.provider, n.item, n.part, n.what]);
  assert.deepEqual(notices, [['orders', 'orderYear', '', 'meaning changed: the year of the order; the year of its delivery']]);
});

test('E43 ("silently lost"), audit round 4 merge new 1 and 2: where GitHub merged but the recording failed, merge --meaning says the meaning goes only with its own recording; where another command recorded the merge first, it says only what is true: recorded already, the meaning not carried by this run', async () => {
  const w = await world();
  branchWith(w.root, 'arch/day-first', { 'src/dates/index.mjs': DATES().replace('${d.year}-${d.month}-${d.day}', '${d.day}-${d.month}-${d.year}') });
  const pr = openPR(w, { head: 'arch/day-first' });
  // GitHub merges; the store then refuses every call (its key no longer holds), so the recording fails
  const mergePR = w.gh.mergePR;
  const key = process.env.P4_STATE_KEY;
  w.gh.mergePR = (...a) => { const r = mergePR(...a); process.env.P4_STATE_KEY = 'not-a-key'; return r; };
  try {
    assert.throws(() => commands.merge(w.ctx, { _: [String(pr.number), 'year first; day first'], meaning: 'formatDay' }), new RegExp(`pull request ${pr.number} is merged \\([0-9a-f]{10}\\), but its merge is not recorded: .*The meaning named \\(dates:formatDay\\) goes only with this command's recording: run it again with the same --meaning; where another command records the merge first, it is not carried`));
  } finally { process.env.P4_STATE_KEY = key; w.gh.mergePR = mergePR; }
  assert.ok(w.gh.getPR(w.ctx.slug, pr.number).merged_at);
  // another command records the merge first, without the meaning
  recordMerges(w.ctx, w.st, { branch: 'tranche' });
  assert.deepEqual(w.st.get('/module', { name: 'report' }).notices, []);
  // named again now: recorded already; the meaning named now is not carried by this run (and was not: report has no notice)
  w.out.length = 0;
  assert.equal(commands.merge(w.ctx, { _: [String(pr.number), 'year first; day first'], meaning: 'formatDay' }), 0);
  assert.match(w.said(), new RegExp(`pull request ${pr.number}'s merge is recorded already \\([0-9a-f]{10}\\): the meaning named now \\(formatDay\\) is not carried by this run`));
  assert.deepEqual(w.st.get('/module', { name: 'report' }).notices, []);
});

test('audit round 2 ("nothing is lost silently"): merge --meaning fails before merging on the tranche\'s pull request into main (recorded alone) and on a pull request into another base (not recorded)', async () => {
  const w = await world();
  const main = openPR(w, { head: 'tranche', base: 'main' });
  assert.throws(() => commands.merge(w.ctx, { _: [String(main.number), 'year first; day first'], meaning: 'formatDay' }), new RegExp(`pull request ${main.number} not merged: it is the tranche's pull request into main, whose merge is recorded alone`));
  branchWith(w.root, 'arch/side', { 'src/dates/index.mjs': DATES().replace('${d.year}-${d.month}-${d.day}', '${d.day}-${d.month}-${d.year}') });
  const side = openPR(w, { head: 'arch/side', base: 'other' });
  assert.throws(() => commands.merge(w.ctx, { _: [String(side.number), 'year first; day first'], meaning: 'formatDay' }), new RegExp(`pull request ${side.number} not merged: it goes into other, not the shared branch`));
  assert.equal(w.gh.s.calls.filter((c) => c[0] === 'merge').length, 0, 'nothing is merged');
});

const firstNote = (module) => ({ kind: 'module-first', module, written: '2026-11-20T10:00Z', words: `Instruction: ${module} first` });
const notesNow = (w) => w.st.get('/records', { key: 'standing-notes' }).data.data.notes;

test('his answer to point 9 (15 Dec 2026, "9. as recommended": PROCESS\'s recommendation, that the store ends the note in the step that records the merge), build text 5 §3 ("That module\'s job merging"): merge ends the module-first note through the store\'s step and writes no record itself; a merge made outside the tool, recorded late by a later merge, ends its note the same way', async () => {
  const w = await world();
  w.st.post('/records', { key: 'standing-notes', data: { data: { notes: [firstNote('orders'), firstNote('report'), firstNote('dates')] }, words: '' } });
  const seq = w.st.get('/records', { key: 'standing-notes' }).seq;
  // orders' job merged on GitHub outside the tool: the store has not recorded it, and its note stands
  branchWith(w.root, 'job/orders.2', { 'process/modules/orders.md': REQS('met', 'not yet met') });
  const pr1 = openPR(w, { head: 'job/orders.2' });
  openJob(w, { pr: pr1.number, module: 'orders', kind: 'ordinary' });
  w.gh.mergePR(w.ctx.slug, pr1.number, pr1.head.sha, `Merge pull request #${pr1.number} from job/orders.2`);
  assert.deepEqual(notesNow(w), [firstNote('orders'), firstNote('report'), firstNote('dates')]);
  // ARCH merges report's job with the tool: orders' merge is recorded first, then report's; each step ends its module's note
  branchWith(w.root, 'job/report.2', { 'src/report/extra.mjs': 'export const x = 1;\n' });
  const pr2 = openPR(w, { head: 'job/report.2' });
  openJob(w, { pr: pr2.number, module: 'report', kind: 'ordinary' });
  assert.equal(merge(w.ctx, pr2.number), 0);
  assert.doesNotMatch(w.said(), /module-first/, 'the command writes no record');
  assert.deepEqual(notesNow(w), [firstNote('dates')], 'both notes ended in the steps that recorded the merges');
  assert.equal(w.st.get('/records', { key: 'standing-notes' }).seq, seq + 2, 'each step raised the record\'s version');
  // run again on the merged pull request: nothing recorded, nothing written
  assert.equal(merge(w.ctx, pr2.number), 0);
  assert.equal(w.st.get('/records', { key: 'standing-notes' }).seq, seq + 2, 'a repeat writes nothing');
});
