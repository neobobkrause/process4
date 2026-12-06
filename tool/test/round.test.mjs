import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { close, finishedCmd, nextJob, open, push, roundDoneCmd, branch, stateWrite } from '../lib/commands.mjs';
import { dropMergedAt, hasConverted, charterAllows, gatingUnknown, providersBlockingConversion } from '../lib/round.mjs';
import { parseBlock } from '../lib/github.mjs';
import { mark } from '../lib/state.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

// Three made-up modules: dates (R1 not yet met), pricing (R1 not yet met), orders (all met).
function product(over = {}) {
  const root = makeRepo({
    'process.json': config({ slots: { default: 8, share: 2 } }),
    'process/modules/order.txt': 'dates\npricing\norders\n',
    'process/modules/dates.json': { name: 'dates', files: ['src/dates/'], tests: ['test/dates/'], uses: [] },
    'process/modules/pricing.json': { name: 'pricing', files: ['src/pricing/'], tests: ['test/pricing/'], uses: ['dates'] },
    'process/modules/orders.json': { name: 'orders', files: ['src/orders/'], tests: ['test/orders/'], uses: ['pricing'] },
    'process/modules/dates.md': '- **R1** [not yet met] one\n',
    'process/modules/pricing.md': '- **R1** [not yet met] one\n',
    'process/modules/orders.md': '- **R1** [met] one\n',
    ...over,
  });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  // Each module has had its conversion (design part 2, section 7): its next job is job/<module>.2.
  converted(gh, ['dates', 'pricing', 'orders']);
  const c = ctxFor(root, gh);
  stateWrite(c.ctx, undefined, { _: [], create: true });
  c.out.length = 0;
  return { root, gh, ...c };
}
const record = (gh, key) => parseBlock(gh.s.comments.find((c) => c.body.startsWith(`<!-- ${mark(key)} -->`)).body, mark(key)).data;
const writeRec = (ctx, root, key, data) => { const f = join(root, `${key}.json`); writeFileSync(f, JSON.stringify(data)); stateWrite(ctx, key, { _: [], from: f }); };
const merged = (gh, n, at) => Object.assign(gh.getPR('o/product', n), { state: 'closed', merged_at: at });
function startJob(t, module) {
  t.out.length = 0;
  nextJob(t.ctx);
  const b = t.out.find((l) => l.startsWith('branch: ')).split(' ')[1];
  branch(t.ctx, b);
  open(t.ctx, { _: [], module });
  return t.gh.s.prs.at(-1);
}

test('next-job skips a job number whose job/<module>.<n> branch still exists on origin (a dropped tranche left it), so a new job never reuses a stale branch', () => {
  const t = product();
  // A dropped tranche leaves its job branches on origin (no session deletes a branch); the plain next number would
  // name one, and `branch` would reuse it, landing the job on dropped code. next-job must skip it. (fault: branch reuse after a drop)
  git(['push', '-q', 'origin', 'main:refs/heads/job/dates.2'], { cwd: t.root });
  t.out.length = 0; nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 2), ['module: dates', 'branch: job/dates.3']);
});

test('next-job picks the earliest ready module, one for each call, and stops at the share', () => {
  const t = product();
  nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 4), ['module: dates', 'branch: job/dates.2', 'work: R1', 'kind: ordinary']);
  // Same inputs, same answer, every time.
  t.out.length = 0; nextJob(t.ctx);
  assert.equal(t.out[0], 'module: dates');
  startJob(t, 'dates');
  const p = startJob(t, 'pricing');
  assert.equal(p.head.ref, 'job/pricing.2');
  t.out.length = 0; nextJob(t.ctx);
  assert.match(t.out[0], /none ready; slots in use 2 of 2/);
  assert.deepEqual(record(t.gh, 'round').modules.map((m) => [m.module, m.state, m.pull_request]), [['dates', 'open', t.gh.s.prs[0].number], ['pricing', 'open', p.number]]);
});

test('the owner\'s module first and slot number are obeyed', () => {
  const t = product();
  writeRec(t.ctx, t.root, 'standing-notes', { notes: [
    { kind: 'module-first', module: 'pricing', written: '2026-11-20T09:00Z', words: 'Instruction: do pricing first' },
    { kind: 'slot-number', number: 1, written: '2026-11-20T09:00Z', words: 'Instruction: one at a time' }] });
  const p = startJob(t, 'pricing');
  assert.equal(p.head.ref, 'job/pricing.2');
  t.out.length = 0; nextJob(t.ctx);
  assert.match(t.out[0], /no free slot: 1 in use of 1, from the owner's slot number/);
});

test('with no free slot, a told module earlier than the latest running job starts at once; a later one waits its turn', () => {
  // The owner's decision of 24 Nov 2026, item 4.
  const t = product({ 'process/modules/dates.md': '- **R1** [met] one\n', 'process/modules/orders.md': '- **R1** [met] one\n' });
  writeRec(t.ctx, t.root, 'standing-notes', { notes: [{ kind: 'slot-number', number: 1, written: '2026-11-20T09:00Z' }] });
  const p = startJob(t, 'pricing');
  writeRec(t.ctx, t.root, 'waiting-work', { work: [
    { module: 'orders', kind: 'notice', from: 'pricing', merged: 4, uses: [] },
    { module: 'dates', kind: 'notice', from: 'clock', merged: 5, uses: [] }] });
  t.out.length = 0; nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 4), ['module: dates', 'branch: job/dates.2', 'work: notice from clock (pull request 5)', 'kind: told']);
  assert.match(t.out.join('\n'), new RegExp(`dates starts above the slot number \\(1 in use of 1\\): a notice from clock \\(pull request 5\\) waits for it, and it comes before pricing \\(pull request ${p.number}\\), the latest running job\nslots in use 2 of 1`));
  assert.match(t.out.join('\n'), /waiting their turn \(after pricing, the latest running job\): orders, each with a notice waiting/);
  branch(t.ctx, 'job/dates.2');
  open(t.ctx, { _: [], module: 'dates' });
  // orders comes after pricing, the latest running job: it waits for a free slot.
  t.out.length = 0; nextJob(t.ctx);
  assert.deepEqual(t.out, ['no free slot: 2 in use of 1, from the owner\'s slot number (1)', 'waiting their turn (after pricing, the latest running job): orders, each with a notice waiting']);
  // A module with only a requirement does not start above the slot number either.
  const t2 = product({ 'process/modules/orders.md': '- **R1** [met] one\n' });
  writeRec(t2.ctx, t2.root, 'standing-notes', { notes: [{ kind: 'slot-number', number: 1, written: '2026-11-20T09:00Z' }, { kind: 'module-first', module: 'pricing', written: '2026-11-20T09:00Z' }] });
  startJob(t2, 'pricing');
  t2.out.length = 0; nextJob(t2.ctx);
  assert.match(t2.out[0], /^no free slot: 1 in use of 1/);
});

test('a job whose block ARCH ended by its own decision says so with push --unblocked, and holds its slot again', () => {
  // civicsmith, 23 Nov 2026: three blocks ended by ARCH's module-list change or rewritten decision, not by a merge.
  const t = product();
  writeRec(t.ctx, t.root, 'standing-notes', { notes: [{ kind: 'slot-number', number: 1, written: '2026-11-20T09:00Z' }] });
  startJob(t, 'dates');
  git(['fetch', '-q', 'origin', 'job/dates.2'], { cwd: t.root });
  git(['checkout', '-q', '-b', 'job/dates.2', 'FETCH_HEAD'], { cwd: t.root });
  push(t.ctx, { _: ['pricing refuses a leap day'], blocked: 'pricing' });
  assert.throws(() => push(t.ctx, { _: [], unblocked: true }), /say --unblocked "<why>"/);
  push(t.ctx, { _: [], unblocked: 'ARCH gave the leap-day rule to dates' });
  git(['checkout', '-q', 'main'], { cwd: t.root });
  t.out.length = 0; nextJob(t.ctx);
  assert.match(t.out[0], /no free slot: 1 in use of 1/);
  assert.equal(record(t.gh, 'round').modules.find((m) => m.module === 'dates').state, 'open');
  assert.equal(t.gh.s.comments.filter((c) => c.body.includes('process4-job-record')).length, 1);
});

test('a blocked job frees its slot, and is ready again once the blocking module merges after the block', () => {
  const t = product();
  writeRec(t.ctx, t.root, 'standing-notes', { notes: [{ kind: 'slot-number', number: 1, written: '2026-11-20T09:00Z' }] });
  const d = startJob(t, 'dates');
  // An earlier merge of pricing does not end the block.
  t.gh.s.prs.push({ number: 90, state: 'closed', merged_at: '2026-11-20T09:00:00Z', head: { ref: 'job/pricing/9' }, base: { ref: 'tranche' } });
  git(['fetch', '-q', 'origin', 'job/dates.2'], { cwd: t.root });
  git(['checkout', '-q', '-b', 'job/dates.2', 'FETCH_HEAD'], { cwd: t.root });
  push(t.ctx, { _: ['pricing refuses a leap day'], blocked: 'pricing' });
  git(['checkout', '-q', 'main'], { cwd: t.root });
  const p = startJob(t, 'pricing');
  assert.equal(p.head.ref, 'job/pricing.10');
  assert.equal(record(t.gh, 'round').modules.find((m) => m.module === 'dates').state, 'blocked');
  t.out.length = 0; roundDoneCmd(t.ctx);
  assert.match(t.out.join('\n'), /not done[\s\S]*dates: blocked by pricing, which an open job of the round can clear/);
  merged(t.gh, p.number, '2026-11-20T11:00:00Z');
  t.out.length = 0; nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 2), ['module: dates', 'branch: job/dates.2 (its job is ready again: the block by pricing ended when pricing merged)']);
  // Handed out once: it holds its slot again and is not handed out a second time.
  t.out.length = 0; nextJob(t.ctx);
  assert.match(t.out[0], /no free slot: 1 in use of 1/);
  assert.equal(record(t.gh, 'round').modules.find((m) => m.module === 'dates').state, 'open');
});

test('finished, close --nothing-to-change, and round-done', () => {
  const t = product({ 'process/modules/pricing.md': '- **R1** [met] one\n' });
  writeRec(t.ctx, t.root, 'waiting-work', { work: [{ module: 'pricing', kind: 'notice', from: 'dates', merged: 5, uses: [] }] });
  const d = startJob(t, 'dates');
  const p = startJob(t, 'pricing');
  t.out.length = 0; finishedCmd(t.ctx, 'dates');
  assert.match(t.out[0], new RegExp(`^not finished: its job is open: pull request ${d.number}`));
  assert.throws(() => close(t.ctx, p.number, { _: [], 'nothing-to-change': true }), /--nothing-to-change "<why>"/);
  close(t.ctx, p.number, { _: [], 'nothing-to-change': 'pricing reads no date' });
  assert.equal(p.state, 'closed');
  t.out.length = 0; finishedCmd(t.ctx, 'pricing');
  assert.match(t.out[0], new RegExp(`^finished: pull request ${p.number} closed with nothing to change: pricing reads no date`));
  t.out.length = 0; roundDoneCmd(t.ctx);
  assert.match(t.out.join('\n'), new RegExp(`^not done\n {2}dates: open, pull request ${d.number}\n {2}pricing: finished`));
  // dates' job merged, but its requirement is still not met at the tranche's tip: it has work again.
  merged(t.gh, d.number, '2026-11-20T11:00:00Z');
  t.out.length = 0; finishedCmd(t.ctx, 'dates');
  assert.match(t.out[0], new RegExp(`^not finished: pull request ${d.number} merged, but it has work again: R1`));
  git(['checkout', '-q', 'tranche'], { cwd: t.root });
  commit(t.root, { 'process/modules/dates.md': '- **R1** [met] one\n' });
  git(['push', '-q', 'origin', 'tranche'], { cwd: t.root });
  t.out.length = 0; roundDoneCmd(t.ctx);
  assert.match(t.out.join('\n'), new RegExp(`^done\n {2}dates: finished \\(pull request ${d.number} merged\\)`));
});

test('a job closed with nothing to change is not finished while the module has an unmet requirement', () => {
  const t = product();
  const d = startJob(t, 'dates');
  close(t.ctx, d.number, { _: [], 'nothing-to-change': 'nothing' });
  t.out.length = 0; finishedCmd(t.ctx, 'dates');
  assert.match(t.out[0], /not finished: .*has work again: R1/);
});

// Item 12 (owner's decision, 20 Nov 2026): a walk-flaw module whose job finds the fix belongs
// elsewhere and closes unmerged is finished for the round (the flaw is handed back to ARCH).
test('a walk-flaw module whose job closes nothing-to-change is finished for the round', () => {
  const t = product({ 'process/modules/dates.md': '- **R1** [met] one\n' });
  writeRec(t.ctx, t.root, 'waiting-work', { work: [{ module: 'dates', kind: 'walk-flaw', flaw: 't1-1-I-1-1', link: '<the comment>' }] });
  const d = startJob(t, 'dates');
  close(t.ctx, d.number, { _: [], 'nothing-to-change': 'the fix belongs in pricing' });
  t.out.length = 0; finishedCmd(t.ctx, 'dates');
  assert.match(t.out[0], /^finished: pull request \d+ closed with nothing to change: the fix belongs in pricing/);
});

test('a block recorded by ARCH at the fifth failed run carries into the next round', () => {
  const t = product();
  const d = startJob(t, 'dates');
  const round = record(t.gh, 'round');
  writeRec(t.ctx, t.root, 'round', { ...round, modules: round.modules.map((m) => (m.module === 'dates' ? { ...m, state: 'blocked', why: 'five failed runs' } : m)) });
  t.out.length = 0; roundDoneCmd(t.ctx);
  assert.match(t.out.join('\n'), /dates: blocked, carried into the next round: five failed runs/);
  assert.equal(d.state, 'open');
});

test('a job blocked by two modules stays blocked until both have merged after the block (fault n)', () => {
  const t = product();
  const o = startJob(t, 'dates');
  git(['fetch', '-q', 'origin', 'job/dates.2'], { cwd: t.root });
  git(['checkout', '-q', '-b', 'job/dates.2', 'FETCH_HEAD'], { cwd: t.root });
  push(t.ctx, { _: ['both refuse a leap day'], blocked: ['pricing', 'orders'] });
  git(['checkout', '-q', 'main'], { cwd: t.root });
  t.out.length = 0; roundDoneCmd(t.ctx);
  assert.match(t.out.join('\n'), /dates: blocked by pricing and orders/);
  t.gh.s.prs.push({ number: 91, state: 'closed', merged_at: '2026-11-20T11:00:00Z', head: { ref: 'job/pricing/1' }, base: { ref: 'tranche' } });
  t.out.length = 0; roundDoneCmd(t.ctx);
  assert.match(t.out.join('\n'), /dates: blocked by pricing and orders/);
  t.gh.s.prs.push({ number: 92, state: 'closed', merged_at: '2026-11-20T11:05:00Z', head: { ref: 'job/orders/1' }, base: { ref: 'tranche' } });
  t.out.length = 0; nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 2), ['module: dates', `branch: job/dates.2 (its job is ready again: the block by pricing and orders ended when pricing and orders merged)`]);
  assert.equal(record(t.gh, 'round').modules.find((m) => m.module === 'dates').pull_request, o.number);
});

test('the tranche\'s scope: only the requirements it names are work; the rest wait, and the round can finish', () => {
  const t = product({
    'process/modules/dates.md': '- **R1** [not yet met] one\n- **R2** [not yet met] two\n',
  });
  // ARCH writes the scope for tranche t2: dates R2 only. pricing's R1 waits.
  writeRec(t.ctx, t.root, 'round', { tranche: 't2', round: 1, scope: { tranche: 't2', holds: ['dates R2'] } });
  t.out.length = 0;
  nextJob(t.ctx);
  assert.ok(t.out.includes('module: dates'));
  assert.ok(t.out.some((l) => l === 'work: R2'), t.out.join('\n'));
  const b = t.out.find((l) => l.startsWith('branch: ')).split(' ')[1];
  branch(t.ctx, b);
  open(t.ctx, { _: [], module: 'dates' });
  const blk = parseBlock(t.gh.s.comments.filter((c) => c.body.startsWith('<!-- process4-job -->')).at(-1).body, 'process4-job').data;
  assert.deepEqual(blk.work, ['R2']);
  assert.deepEqual(blk.not_this_tranche, ['R1']);
  // No other job is ready: pricing's R1 is outside the scope.
  t.out.length = 0;
  nextJob(t.ctx);
  assert.match(t.out.join('\n'), /none ready/);
  // Once dates' job merges, the round is done, though dates R1 and pricing R1 are not yet met.
  merged(t.gh, t.gh.s.prs.at(-1).number, '2026-11-24T23:00:00Z');
  git(['checkout', '-q', 'main'], { cwd: t.root });
  commit(t.root, { 'process/modules/dates.md': '- **R1** [not yet met] one\n- **R2** [met] two\n' }, 'dates R2 met');
  git(['push', '-q', 'origin', 'HEAD:refs/heads/tranche', '--force'], { cwd: t.root });
  t.out.length = 0;
  roundDoneCmd(t.ctx);
  assert.equal(t.out[0], 'done', t.out.join('\n'));
});

test('a whole module in the scope, and a scope written for another tranche counts nothing out', () => {
  const t = product();
  writeRec(t.ctx, t.root, 'round', { tranche: 't2', round: 1, scope: { tranche: 't2', holds: ['pricing'] } });
  t.out.length = 0;
  nextJob(t.ctx);
  assert.ok(t.out.includes('module: pricing'), t.out.join('\n'));
  const t2 = product();
  writeRec(t2.ctx, t2.root, 'round', { tranche: 't3', round: 1, scope: { tranche: 't2', holds: ['pricing'] } });
  t2.out.length = 0;
  nextJob(t2.ctx);
  assert.ok(t2.out.includes('module: dates'), t2.out.join('\n'));
});

test('a module\'s conversion is its work until a conversion of it has merged: its job is kind conversion, its other work waits', () => {
  const t = product();
  t.gh.s.earlier.length = 0; // no module has had its conversion
  writeRec(t.ctx, t.root, 'waiting-work', { work: [{ module: 'dates', kind: 'walk-flaw', flaw: 't1-1-I-1-1', link: 'L' }] });
  t.out.length = 0;
  nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 4), ['module: dates', 'branch: job/dates.1',
    'work: conversion: bring the module into the coding standard (its other work waits for its next job: R1; walk flaw t1-1-I-1-1 L)', 'kind: conversion']);
  const p = startJob(t, 'dates');
  const blk = parseBlock(t.gh.s.comments.filter((c) => c.on === p.number).at(-1).body, 'process4-job').data;
  assert.deepEqual(blk, { module: 'dates', work: ['conversion: bring the module into the coding standard'], kind: 'conversion' });
  // Its other work stays in waiting work for its next job.
  assert.deepEqual(record(t.gh, 'waiting-work').work.map((w) => w.module), ['dates']);
  // pricing has its conversion as its work too.
  t.out.length = 0;
  nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 2), ['module: pricing', 'branch: job/pricing.1']);
  // Once dates' conversion merges, its next job is ordinary, with the work that waited.
  merged(t.gh, p.number, '2026-11-24T23:00:00Z');
  writeRec(t.ctx, t.root, 'round', { tranche: 't2', round: 1, scope: { tranche: 't2', holds: ['dates'] } });
  t.out.length = 0;
  nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 4), ['module: dates', 'branch: job/dates.2', 'work: R1; walk flaw t1-1-I-1-1 L', 'kind: ordinary']);
});

test('a conversion is work only within the tranche\'s scope: where the scope names the module or one of its requirements', () => {
  const t = product();
  t.gh.s.earlier.length = 0;
  writeRec(t.ctx, t.root, 'round', { tranche: 't2', round: 1, scope: { tranche: 't2', holds: ['pricing R1'] } });
  t.out.length = 0;
  nextJob(t.ctx);
  assert.deepEqual(t.out.slice(0, 4), ['module: pricing', 'branch: job/pricing.1', 'work: conversion: bring the module into the coding standard (its other work waits for its next job: R1)', 'kind: conversion']);
  t.out.length = 0;
  finishedCmd(t.ctx, 'orders');
  assert.match(t.out.join('\n'), /^finished/);
});

test('after a drop a module is converted only by a conversion merged since the drop (fault PR 540, refined by ARCH #38, 2 Dec)', () => {
  // blockOf gives a pull request's job-block kind: 1 and 3 are conversions, 4 is an ordinary/told job.
  const blockOf = (n) => (n === 1 || n === 3 ? { kind: 'conversion' } : { kind: 'ordinary' });
  const convBefore = { number: 1, merged_at: '2026-12-01T00:00:00Z', head: { ref: 'job/setup-words.1' } };
  const dropPr = { number: 2, merged_at: '2026-12-02T00:00:00Z', head: { ref: 'drop/t3' } };
  const convAfter = { number: 3, merged_at: '2026-12-03T00:00:00Z', head: { ref: 'job/setup-words.5' } };
  const toldAfter = { number: 4, merged_at: '2026-12-03T00:00:00Z', head: { ref: 'job/setup-words.6' } };
  const dropAt = dropMergedAt([convBefore, dropPr, convAfter]);
  // No drop: a merged conversion stands.
  assert.equal(hasConverted([convBefore], blockOf, 'setup-words', null), true);
  // Drop merged, a conversion merged since: converted.
  assert.equal(hasConverted([convBefore, convAfter], blockOf, 'setup-words', dropAt), true);
  // Drop merged, only the pre-drop conversion and a told/ordinary job since (id-spaces): not converted — re-offer it.
  assert.equal(hasConverted([convBefore, toldAfter], blockOf, 'setup-words', dropAt), false);
  // Drop merged, nothing since (freshly dropped): not converted.
  assert.equal(hasConverted([convBefore], blockOf, 'setup-words', dropAt), false);
  // Never converted (no merged conversion): false regardless of a drop.
  assert.equal(hasConverted([toldAfter], blockOf, 'setup-words', dropAt), false);
});

test('dropMergedAt finds the drop in the FULL pull-request list, which PR 540 wrongly filtered out (fault, 2 Dec)', () => {
  const jobPr = { number: 1, merged_at: '2026-12-01T00:00:00Z', head: { ref: 'job/setup-words.1' } };
  const drop1 = { number: 2, merged_at: '2026-12-02T00:00:00Z', head: { ref: 'drop/t3' } };
  const drop2 = { number: 5, merged_at: '2026-12-04T00:00:00Z', head: { ref: 'drop/t4' } };
  const openDrop = { number: 6, merged_at: null, head: { ref: 'drop/t5' } };
  // The latest MERGED drop, read from a list that still holds job pull requests (the drop is not job-filtered away).
  assert.equal(dropMergedAt([jobPr, drop1, drop2, openDrop]), '2026-12-04T00:00:00Z');
  // No drop merged: null, so a merged conversion stands.
  assert.equal(dropMergedAt([jobPr, openDrop]), null);
  assert.equal(dropMergedAt([]), null);
});

// A minimal view for the charter unit tests (option A): modules in order, open job PRs, their job blocks (kind) and job
// records (blocked), and the merged list blockOf reads to end a block. Only job PRs appear in view.prs (as readView filters).
function charterView({ modules, converted = [], prs = [], jobBlocks = {}, jobRecords = {}, merged = [] }) {
  return {
    modules,
    converted: (m) => converted.includes(m),
    prs,
    merged,
    round: {},
    jobBlock: (n) => jobBlocks[n] ?? null,
    jobRecord: (n) => jobRecords[n] ?? null,
  };
}

test('charter option A: a provider a blocked in-scope conversion waits on is allowed its non-conversion work', () => {
  // orders (unconverted, in scope) has an open conversion job blocked on dates (a converted provider that needs a correction).
  // Under conversions-only the charter would refuse dates' ordinary work and deadlock orders; option A allows dates because a
  // blocked conversion waits on it (the owner's "Decision: A", 3 Dec 2026). The loosening only adds to the kind-filter.
  const view = charterView({
    modules: [{ name: 'dates', order: 1 }, { name: 'orders', order: 2 }, { name: 'pricing', order: 3 }],
    converted: ['dates'],
    prs: [{ number: 10, state: 'open', head: { ref: 'job/orders.1' } }],
    jobBlocks: { 10: { kind: 'conversion' } },
    jobRecords: { 10: { blocked: { by: 'dates' }, at: '2026-12-03T19:00:00Z' } },
  });
  const charter = { kind: 'conversions-only', notices: 'hold' };
  const unblockers = providersBlockingConversion(view, charter);
  assert.deepEqual([...unblockers], ['dates']);
  assert.equal(charterAllows(charter, view, 'dates', { kind: 'ordinary' }, unblockers), true);   // the provider correction
  assert.equal(charterAllows(charter, view, 'pricing', { kind: 'ordinary' }, unblockers), false); // an unrelated ordinary module
  assert.equal(charterAllows(charter, view, 'orders', { kind: 'conversion' }, unblockers), true);  // a conversion, as before
});

test('charter option A is auto-closing: once the block ends (provider merged after it), the exception drops', () => {
  const view = charterView({
    modules: [{ name: 'dates', order: 1 }, { name: 'orders', order: 2 }],
    converted: ['dates'],
    prs: [{ number: 10, state: 'open', head: { ref: 'job/orders.1' } }],
    jobBlocks: { 10: { kind: 'conversion' } },
    jobRecords: { 10: { blocked: { by: 'dates' }, at: '2026-12-03T19:00:00Z' } },
    merged: [{ module: 'dates', merged_at: '2026-12-03T20:00:00Z' }], // merged after the block → block ended
  });
  const charter = { kind: 'conversions-only', notices: 'hold' };
  const unblockers = providersBlockingConversion(view, charter);
  assert.equal(unblockers.has('dates'), false);
  assert.equal(charterAllows(charter, view, 'dates', { kind: 'ordinary' }, unblockers), false);
});

test('charter option A: a non-conversion blocked job does not open the exception, and first-n bounds it to its scope', () => {
  // an ordinary (not conversion) open job blocked on dates must not pull dates' work into a conversions-only round
  const vOrdinary = charterView({
    modules: [{ name: 'dates', order: 1 }, { name: 'orders', order: 2 }],
    converted: ['dates', 'orders'],
    prs: [{ number: 11, state: 'open', head: { ref: 'job/orders.2' } }],
    jobBlocks: { 11: { kind: 'ordinary' } },
    jobRecords: { 11: { blocked: { by: 'dates' }, at: '2026-12-03T19:00:00Z' } },
  });
  assert.equal(providersBlockingConversion(vOrdinary, { kind: 'conversions-only' }).has('dates'), false);
  // first-n: a blocked conversion whose module is outside the first n does not open the exception
  const vLate = charterView({
    modules: [{ name: 'dates', order: 1 }, { name: 'orders', order: 2 }, { name: 'late', order: 9 }],
    converted: ['dates'],
    prs: [{ number: 12, state: 'open', head: { ref: 'job/late.1' } }],
    jobBlocks: { 12: { kind: 'conversion' } },
    jobRecords: { 12: { blocked: { by: 'dates' }, at: '2026-12-03T19:00:00Z' } },
  });
  assert.equal(providersBlockingConversion(vLate, { kind: 'first-n', n: 2 }).has('dates'), false);
});

test('charter gating fed (PR 5, finding (f)): a store charter that is not fed holds every kind (gating-unknown), never "allow all"', () => {
  const view = charterView({
    modules: [{ name: 'dates', order: 1 }, { name: 'orders', order: 2 }],
    converted: ['dates'],
    prs: [{ number: 10, state: 'open', head: { ref: 'job/orders.1' } }],
    jobBlocks: { 10: { kind: 'conversion' } },
    jobRecords: { 10: { blocked: { by: 'dates' }, at: '2026-12-03T19:00:00Z' } },
  });
  // the GitHub backend (no store) passes no charter: gating is not expected, so nothing is held — unchanged
  assert.equal(gatingUnknown(undefined), false);
  assert.equal(gatingUnknown(null), false);
  for (const kind of ['conversion', 'ordinary', 'told']) assert.equal(charterAllows(undefined, view, 'orders', { kind }), true);
  // the state-service backend with no charter in the store: the service says fed:false (kind null) — or, an older service, the
  // null charter as { kind: 'ordinary', words: null } — and every kind of work is held, the blocked-conversion loosening included
  const unfed = [{ kind: null, n: null, words: null, notices: 'hold', fed: false }, { kind: 'ordinary', n: null, words: null, notices: 'hold' }, { kind: null, fed: false }];
  for (const charter of unfed) {
    assert.equal(gatingUnknown(charter), true, JSON.stringify(charter));
    const unblockers = providersBlockingConversion(view, charter);
    assert.equal(unblockers.size, 0);
    for (const kind of ['conversion', 'ordinary', 'told']) assert.equal(charterAllows(charter, view, 'dates', { kind }, unblockers), false, `${JSON.stringify(charter)} ${kind}`);
  }
  // a FED ordinary charter (a set charter carries its words; the new service also says fed:true) still gates nothing
  for (const charter of [{ kind: 'ordinary', words: 'Refactor', notices: 'hold' }, { kind: 'ordinary', words: 'Refactor', fed: true }]) {
    assert.equal(gatingUnknown(charter), false);
    assert.equal(charterAllows(charter, view, 'orders', { kind: 'ordinary' }), true);
  }
  // a fed conversions-only charter gates by its kind, as before
  const conv = { kind: 'conversions-only', words: 'convert', notices: 'hold', fed: true };
  assert.equal(charterAllows(conv, view, 'orders', { kind: 'conversion' }), true);
  assert.equal(charterAllows(conv, view, 'orders', { kind: 'ordinary' }), false);
});

test('push warns when tracked changes were left uncommitted, and is quiet when the tree is clean (the job-commit fix)', () => {
  // The owner's "Decision: build the job-commit fix" (3 Dec 2026): p4 push pushes only HEAD and the tool commits only the
  // uses files, so a job's uncommitted edits are left behind. push now prints a warning naming the tracked files it did not
  // carry (a print, not a gate). A clean tree stays quiet; an untracked (built) file raises no warning.
  const t = product();
  startJob(t, 'dates');
  git(['fetch', '-q', 'origin', 'job/dates.2'], { cwd: t.root });
  git(['checkout', '-q', '-b', 'job/dates.2', 'FETCH_HEAD'], { cwd: t.root });
  // clean: the job committed nothing of its own; the push is quiet about uncommitted work
  t.out.length = 0;
  push(t.ctx, { _: [] });
  assert.doesNotMatch(t.out.join('\n'), /uncommitted changes/);
  // the job edits a tracked file but forgets to commit it; a built (untracked) file is also present
  writeFileSync(join(t.root, 'process/modules/dates.md'), '- **R1** [met] one\n');
  writeFileSync(join(t.root, 'built.out'), 'generated\n');
  t.out.length = 0;
  push(t.ctx, { _: [] });
  const text = t.out.join('\n');
  assert.match(text, /warning: .*uncommitted changes that this push did NOT carry/);
  assert.match(text, /process\/modules\/dates\.md/);        // the tracked edit is named
  assert.doesNotMatch(text, /built\.out/);                  // the untracked (built) file is not flagged
});
