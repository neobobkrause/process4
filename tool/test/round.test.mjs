import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { close, finishedCmd, nextJob, open, push, roundDoneCmd, branch, stateWrite } from '../lib/commands.mjs';
import { dropMergedAt, hasConverted, charterAllows, chooseNext, finishedIn, gatingUnknown, moduleStates, providersBlockingConversion, requirementSignals, roundDone as roundDoneDirect, slots, waitingSignals } from '../lib/round.mjs';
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
  assert.match(t.out.join('\n'), new RegExp(`dates starts above the slot limit \\(1 running of 1, 1 open of a cap of 2\\): a notice from clock \\(pull request 5\\) waits for it, and it comes before pricing \\(pull request ${p.number}\\), the latest running job\nslots in use 2 of 1`));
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

test('charter gating (X1, 9 Dec): a store that records no charter has the default purpose; only an answer with no charter is unknown', () => {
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
  // the state-service backend with no charter in the store: the service answers fed:false (kind 'ordinary'; an older one kind
  // null) — or, older still, an ordinary charter with no words. The store KNOWS it holds none, so the default purpose stands:
  // every kind of work is allowed (design part 2 §3), and the blocked-conversion loosening is not needed
  const none = [{ kind: 'ordinary', n: null, words: null, notices: 'hold', fed: false }, { kind: null, n: null, words: null, notices: 'hold', fed: false }, { kind: 'ordinary', n: null, words: null, notices: 'hold' }, { kind: null, fed: false }];
  for (const charter of none) {
    assert.equal(gatingUnknown(charter), false, JSON.stringify(charter));
    assert.equal(providersBlockingConversion(view, charter).size, 0);
    for (const kind of ['conversion', 'ordinary', 'told']) assert.equal(charterAllows(charter, view, 'dates', { kind }), true, `${JSON.stringify(charter)} ${kind}`);
  }
  // the store's answer carries no charter (it could not say): unknown, and every kind is held, the loosening included
  for (const charter of [{ kind: null }, { kind: null, n: null, words: null }]) {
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

// PR 8 of the build-plan redesign: one runtime consumer path. A view as readView gives it, with `store` (the service's
// /build-states + /build-plan answer) or none (the GitHub backend, a rebuild). dates: R1 not yet met; pricing: an open job
// (#10); orders: nothing to do; each converted on GitHub.
function storeView(store, { prs = [{ number: 10, state: 'open', head: { ref: 'job/pricing.2' } }], jobRecords = {}, waiting = [], round = { tranche: 't1', round: 3 } } = {}) {
  const modules = [{ name: 'dates', order: 1 }, { name: 'pricing', order: 2 }, { name: 'orders', order: 3 }];
  const view = {
    cfg: { slots: { share: 4 } }, modules, prs, merged: [], round, notes: [], waiting, store,
    requirements: { dates: '- **R1** [not yet met] one\n', pricing: '- **R1** [met] one\n', orders: '- **R1** [met] one\n' },
    converted: (m) => (view.store?.states?.[m] ? view.store.states[m].build_state !== 'needs-conversion' : true),
    jobBlock: (n) => ({ kind: n === 10 ? 'ordinary' : 'conversion' }),
    jobRecord: (n) => jobRecords[n] ?? null,
  };
  return view;
}
const bs = (build_state, order, extra = {}) => ({ build_state, order, converted: build_state !== 'needs-conversion', reentry_pending: false, ...extra });

test('PR 8: with no store (the GitHub backend, a rebuild), and with a store that agrees, the module states are the same', () => {
  const github = moduleStates(storeView(null));
  assert.deepEqual(github, [
    { module: 'dates', state: 'has work', why: 'no job yet' },
    { module: 'pricing', state: 'open', pull_request: 10 },
  ]);
  assert.deepEqual(moduleStates(storeView({ states: {}, frontier: null, holders: [] })), github); // nothing declared: the facts
  const agree = { states: { dates: bs('needs-work', 1), pricing: bs('in-progress', 2), orders: bs('settled', 3) }, frontier: null, holders: [{ module: 'pricing', pr: 10 }] };
  assert.deepEqual(moduleStates(storeView(agree)), github);
  assert.deepEqual(slots(storeView(null), github), slots(storeView(agree), github)); // 1 in use either way
});

test('PR 8: where the store and the facts differ, the store\'s build_state decides the module state', () => {
  const view = (states, frontier = null, opts) => storeView({ states, frontier, holders: [] }, opts);
  // the store holds pricing's job blocked on a provider (GitHub has no block record): blocked, not open
  assert.deepEqual(moduleStates(view({ pricing: bs('blocked-provider', 2) }))[1], { module: 'pricing', state: 'blocked', pull_request: 10, why: 'the store holds its job blocked on a provider' });
  // where the store names the blocker, the entry names it: an entry blocked with no `by` is ARCH's own block (civicsmith, 12 Dec)
  assert.deepEqual(moduleStates(view({ pricing: bs('blocked-provider', 2, { blocked_by: 'dates' }) }))[1], { module: 'pricing', state: 'blocked', pull_request: 10, by: 'dates', why: 'the store holds its job blocked on a provider' });
  // held-flaw: blocked with no `by` (a design question with ARCH), so round-done carries it
  assert.equal(moduleStates(view({ pricing: bs('held-flaw', 2) }))[1].state, 'blocked');
  assert.equal(moduleStates(view({ pricing: bs('held-flaw', 2) }))[1].by, undefined);
  // the job's record still says blocked, but the store saw the block end: open
  const rec = { 10: { blocked: { by: 'dates', why: 'w' }, at: '2026-12-01T00:00:00Z' } };
  assert.equal(moduleStates(storeView(null, { jobRecords: rec }))[1].state, 'blocked');
  assert.deepEqual(moduleStates(view({ pricing: bs('in-progress', 2) }, null, { jobRecords: rec }))[1], { module: 'pricing', state: 'open', pull_request: 10 });
  // dates has work on GitHub: frozen by the merge-frontier, or merged this round — no job this round; settled — the store is told
  const frozen = moduleStates(view({ dates: bs('needs-work', 1) }, { module: 'pricing', order: 2, pr: 9 }))[0];
  assert.equal(frozen.frozen, true);
  assert.match(frozen.why, /^no job yet; frozen in the store, at\/before the merge-frontier \(pricing, pull request 9\)/);
  assert.equal(moduleStates(view({ dates: bs('merged-frozen', 1) }))[0].frozen, true);
  const settled = moduleStates(view({ dates: bs('settled', 1) }))[0];
  assert.equal(settled.settled, true);
  // a frozen settled module the store already holds reentry_pending is told: only frozen (it re-enters at the boundary)
  const told = moduleStates(view({ dates: bs('settled', 1, { reentry_pending: true }) }, { module: 'pricing', order: 2, pr: 9 }))[0];
  assert.equal(told.frozen, true);
  assert.equal(told.settled, undefined);
  // neither is ready: the picker hands nothing out
  for (const states of [{ dates: bs('settled', 1) }, { dates: bs('merged-frozen', 1) }]) {
    const v = view(states);
    const ms = moduleStates(v);
    assert.equal(chooseNext(v, ms, slots(v, ms), undefined).pick, null);
  }
  // finishedIn: unchanged where the store changes nothing; otherwise the store's state, with its ground
  assert.deepEqual(finishedIn(storeView(null), 'pricing'), { finished: false, why: 'its job is open: pull request 10' });
  assert.deepEqual(finishedIn(view({ pricing: bs('in-progress', 2) }), 'pricing'), { finished: false, why: 'its job is open: pull request 10' });
  assert.match(finishedIn(view({ pricing: bs('blocked-provider', 2) }), 'pricing').why, /^its job is blocked: the store holds/);
});

test('PR 8: the slots are the store\'s holders, less a job ready again after its block (counted once it is handed out)', () => {
  const rec = { 10: { blocked: { by: 'dates', why: 'w' }, at: '2026-12-01T00:00:00Z' } };
  const v = storeView({ states: { pricing: bs('in-progress', 2) }, frontier: null, holders: [{ module: 'pricing', pr: 10 }, { module: 'orders', pr: 11 }] }, { jobRecords: rec });
  v.merged = [{ module: 'dates', merged_at: '2026-12-02T00:00:00Z' }]; // the block ended: pricing is ready again
  const ms = moduleStates(v);
  assert.equal(ms[1].ready_again, true);
  assert.equal(slots(v, ms).inUse, 1);
  // the GitHub path counts the open (not blocked) jobs, as before
  assert.equal(slots(storeView(null), moduleStates(storeView(null))).inUse, 1);
});

test('requirementSignals: a module whose requirements not yet met within the scope gain a line is told, keyed by the act; a line marked met or deleted tells nothing', () => {
  const hash = (t) => `h${t.length}`.padEnd(20, '0');
  const req = (...lines) => `# x\n\n${lines.join('\n')}\n`;
  const before = { dates: req('- **R1** [met] a', '- **R2** [not yet met] b'), orders: req('- **R1** [not yet met] c'), stock: req('- **R1** [not yet met] d') };
  const after = {
    dates: req('- **R1** [met] a', '- **R2** [not yet met] b', '- **R3** [not yet met] new'), // a new requirement
    orders: req('- **R1** [met] c'), // the job's own marking: the work shrinks
    stock: req('- **R1** [not yet met] d, reworded'), // reworded while not yet met
  };
  const sig = requirementSignals(['dates', 'orders', 'stock'], { before, after, act: 'c0ffee', hash });
  assert.deepEqual(sig.map((x) => [x.module, x.event.kind, x.event.body]), [
    ['dates', 'requirement.changed', { module: 'dates', req: 'R3', work: ['R3'] }],
    ['stock', 'requirement.changed', { module: 'stock', req: 'R1', work: ['R1'] }],
  ]);
  assert.match(sig[0].event.key, /^requirement\.changed:dates:c0ffee:h/);
  // a met requirement put back to not yet met is work again
  assert.equal(requirementSignals(['orders'], { before: after, after: before, act: 'a', hash })[0].event.body.req, 'R1');
  // within the scope only: a requirement the scope leaves for a later tranche tells nothing; a scope that takes it in tells it
  const holds = new Set(['stock']);
  assert.deepEqual(requirementSignals(['dates', 'stock'], { before, after, holdsBefore: holds, act: 'a', hash }).map((x) => x.module), ['stock']);
  const widened = requirementSignals(['dates', 'stock'], { before: after, after, holdsBefore: holds, holdsAfter: new Set(['stock', 'dates R3']), act: 'scope', hash });
  assert.deepEqual(widened.map((x) => x.event.body), [{ module: 'dates', req: 'R3', work: ['R3'] }]);
  // unchanged: nothing
  assert.deepEqual(requirementSignals(['dates', 'orders', 'stock'], { before, after: before, act: 'a', hash }), []);
});

test('waitingSignals: each entry ARCH places is told as it is placed — a flaw as walk.flaw, a change of meaning as requirement.changed; a notice is notify\'s', () => {
  const hash = (t) => `h${t.length}`.padEnd(20, '0');
  const round = { tranche: 't1', round: 3 };
  const notice = { module: 'orders', kind: 'notice', from: 'dates', merged: 7 };
  const walk = { module: 'orders', kind: 'walk-flaw', flaw: 't1-3-I-1-2', link: 'https://x/9#c1' };
  const flaw = { ref: 'f', module: 'dates', kind: 'flaw', from: 'orders', words: 'it breaks' };
  const meaning = { module: 'stock', kind: 'meaning', item: 'level', line: 'units; now dozens' };
  const sig = waitingSignals([notice], [notice, walk, flaw, meaning], round, hash);
  assert.deepEqual(sig.map((x) => [x.module, x.event.kind, x.event.body]), [
    ['orders', 'walk.flaw', { module: 'orders', flaw: 't1-3-I-1-2', link: 'https://x/9#c1', work: ['walk flaw t1-3-I-1-2 https://x/9#c1'] }],
    ['dates', 'walk.flaw', { module: 'dates', flaw: null, link: null, work: ['flaw from orders: it breaks'] }],
    ['stock', 'requirement.changed', { module: 'stock', req: 'level', work: ['change of meaning of level: units; now dozens'] }],
  ]);
  assert.match(sig[0].event.key, /^walk\.flaw:orders:t1:3:h/);
  assert.match(sig[2].event.key, /^requirement\.changed:stock:meaning:t1:3:h/);
  // a notice notify wrote tells nothing here; the record written back unchanged (its fields in another order) tells nothing
  assert.deepEqual(waitingSignals([], [notice], round, hash), []);
  const reordered = { link: walk.link, flaw: walk.flaw, kind: walk.kind, module: walk.module };
  assert.deepEqual(waitingSignals([walk, flaw], [flaw, reordered], round, hash), []);
});

test('PR 8: a blocked conversion\'s providers follow the store\'s block where it declares the module', () => {
  const rec = { 10: { blocked: { by: 'dates' }, at: '2026-12-03T19:00:00Z' } };
  const charter = { kind: 'conversions-only', notices: 'hold', fed: true };
  const conv = (states) => { const v = storeView(states && { states, frontier: null, holders: [] }, { jobRecords: rec }); v.jobBlock = () => ({ kind: 'conversion' }); return v; };
  assert.deepEqual([...providersBlockingConversion(conv(null), charter)], ['dates']); // GitHub: the record holds
  assert.deepEqual([...providersBlockingConversion(conv({ pricing: bs('blocked-provider', 2) }), charter)], ['dates']);
  assert.deepEqual([...providersBlockingConversion(conv({ pricing: bs('in-progress', 2) }), charter)], []); // the store saw it end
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

test('roundDone: a block on a module whose work the store holds frozen is carried, so the round can end (audit 7 Dec, fix 4)', () => {
  const states = [
    { module: 'a', state: 'blocked', by: 'p', why: 'needs p' },
    { module: 'p', state: 'has work', frozen: true, why: 'frozen this round' },
  ];
  const r = roundDoneDirect({}, states);
  assert.equal(r.done, true);
  assert.match(r.lines[0], /carried into the next round/);
  // the same blocker with work the round can still hand out: the block can clear, the round is not done
  assert.equal(roundDoneDirect({}, [states[0], { module: 'p', state: 'has work' }]).done, false);
});

test('ARCH\'s round entry blocked with no `by` holds where the job\'s own block does not: an ended block of its own no longer hides it; an entry with a `by` is not ARCH\'s', () => {
  const parked = { module: 'pricing', state: 'blocked', pull_request: 10, why: 'waits for a later purpose' };
  const round = (e) => ({ tranche: 't1', round: 3, modules: [e] });
  // the job's record still carries a block whose provider (dates) merged after it: ARCH's entry stands, not "ready again"
  const ended = { 10: { blocked: { by: 'dates', why: 'w', at: '2026-12-01T00:00:00Z' }, at: '2026-12-01T00:00:00Z' } };
  const v = storeView(null, { jobRecords: ended, round: round(parked) });
  v.merged = [{ module: 'dates', merged_at: '2026-12-02T00:00:00Z' }];
  assert.deepEqual(moduleStates(v)[1], parked);
  // a block of its own that holds wins, with its `by`
  const holds = storeView(null, { jobRecords: ended, round: round(parked) });
  assert.deepEqual(moduleStates(holds)[1], { module: 'pricing', state: 'blocked', pull_request: 10, by: 'dates', why: 'w' });
  // an entry with a `by` (an earlier write's reading of the job's own block, since ended) is not ARCH's: the job is ready again
  const echo = storeView(null, { jobRecords: ended, round: round({ ...parked, by: 'dates' }) });
  echo.merged = v.merged;
  assert.equal(moduleStates(echo)[1].ready_again, true);
});

test('roundDone with a charter: work the charter does not hand out is carried, and so is a block on it; a provider a blocked conversion waits on is not (civicsmith, 11 Dec)', () => {
  // p converted with an unmet requirement (ordinary work); a's open ordinary job is blocked on p; o's conversion is blocked on q
  const view = {
    ...charterView({
      modules: [{ name: 'p', order: 1 }, { name: 'q', order: 2 }, { name: 'a', order: 3 }, { name: 'o', order: 4 }],
      converted: ['p', 'q', 'a'],
      prs: [{ number: 9, state: 'open', head: { ref: 'job/o.1' } }],
      jobBlocks: { 9: { kind: 'conversion' } },
      jobRecords: { 9: { blocked: { by: 'q', why: 'needs q', at: '2026-12-01T00:00:00Z' }, at: '2026-12-01T00:00:00Z' } },
    }),
    requirements: { p: '- **R1** [not yet met] x', q: '- **R1** [not yet met] y' },
    waiting: [],
  };
  const states = [
    { module: 'p', state: 'has work', why: 'pull request 1 merged, but it has work again: R1' },
    { module: 'q', state: 'has work', why: 'pull request 2 merged, but it has work again: R1' },
    { module: 'a', state: 'blocked', pull_request: 5, by: 'p', why: 'needs p' },
    { module: 'o', state: 'blocked', pull_request: 9, by: 'q', why: 'needs q' },
  ];
  const conv = { kind: 'conversions-only', n: null, words: 'convert every module', notices: 'hold', fed: true };
  const r = roundDoneDirect(view, states, conv);
  assert.match(r.lines[0], /^p: has work; its work \(R1\) is not the charter's \(conversions-only\); carried into the next round$/);
  assert.match(r.lines[1], /^q: has work \(/);            // q unblocks o's conversion: the charter hands it out (Decision A)
  assert.match(r.lines[2], /^a: blocked by p, carried into the next round/);
  assert.match(r.lines[3], /^o: blocked by q, which an open job of the round can clear/);
  assert.equal(r.done, false);
  // no charter (the GitHub backend), an ordinary one, or one the store could not say: nothing is carried
  for (const c of [null, { ...conv, kind: 'ordinary' }, { ...conv, fed: false }, { kind: null }]) {
    const x = roundDoneDirect(view, states, c);
    assert.match(x.lines[0], /^p: has work \(/, JSON.stringify(c));
    assert.match(x.lines[2], /which an open job of the round can clear/);
  }
});
