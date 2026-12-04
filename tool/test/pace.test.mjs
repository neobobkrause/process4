// The owner's decisions K1-K5 (27 Nov 2026), as amended: "support all published limits, and add no restriction GitHub
// doesn't name as a limit"; shares at about 95% of each limit (decision A). Clocks, sleeps and gh's answers are injected.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { branch, jobText, merge, nextJob, open, stateWrite } from '../lib/commands.mjs';
import { BUDGET, JOB_CHARGE, SHARES, STOPPED_SHARES, flexedShare, note, paceState, roleFor, roomAt, setBulk, setLiveProbe, setPushLeaseProbe, setStopProbe, sharesFor, take } from '../lib/pace.mjs';
import { liveFleet } from '../p4.mjs';
import { servicePushLease } from '../lib/stateservice.mjs';
import { mergedKinds } from '../lib/round.mjs';
import { mark, readRecords, writeRecord } from '../lib/state.mjs';
import { Fail, git, makeGh, methodOf } from '../lib/util.mjs';
import { config, converted, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

const T0 = Date.parse('2026-11-27T10:00:00Z');
const clock = () => {
  const c = { t: T0, waits: [], said: [] };
  c.nowMs = () => c.t;
  c.wait = (ms) => { c.waits.push(ms); c.t += ms; };
  c.say = (l) => c.said.push(l);
  return c;
};
const file = () => join(mkdtempSync(join(tmpdir(), 'p4-pace-')), 'writes.json');
const headed = (status, headers, body) => `HTTP/2.0 ${status}\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${body}`;
const sum = (k, counts = { arch: 1, job: 8, coordinator: 1, root: 1, watcher: 1, walker: 4, process: 1, lane: 4 }) => Object.entries(counts).reduce((t, [r, n]) => t + SHARES[r][k] * n, 0);

test('the one table of shares comes to about 95% of each of GitHub\'s limits with eight jobs, four walkers and four lanes', () => {
  assert.equal(sum('minute'), 76);
  // the jobs' hour is counted in ARCH's, by its charge for each job it opens, not again
  assert.equal(sum('hour', { arch: 1, coordinator: 1, root: 1, watcher: 1, walker: 4, process: 1, lane: 4 }), 475);
  assert.equal(sum('points'), 854);
  assert.ok(Math.abs(sum('pushes') - 5.7) < 0.02 && sum('pushes') <= 6);
  assert.equal(JOB_CHARGE, SHARES.job.hour);
});

test('the role: P4_ROLE, else process where the repository has no process.json, else job', () => {
  const product = makeRepo({ 'process.json': config() });
  const processRepo = makeRepo();
  assert.equal(roleFor(product, { P4_ROLE: 'arch' }), 'arch');
  assert.equal(roleFor(product, {}), 'job');
  assert.equal(roleFor(processRepo, {}), 'process');
  assert.equal(roleFor(processRepo, { P4_ROLE: 'nonsense' }), 'process');
});

test('roomAt: the earliest time a sliding window has room', () => {
  assert.equal(roomAt([[0, 1], [10, 1]], 60, 3, 1), 0);
  assert.equal(roomAt([[0, 1], [10, 1], [20, 1]], 60, 3, 1), 60);
  assert.equal(roomAt([[0, 6], [5, 6]], 3600, 12, 6), 3600);
});

test('K2: a job\'s content writes keep to 3 a minute, a second apart; the fourth waits for the window, saying so', () => {
  const c = clock();
  const f = file();
  for (let i = 0; i < 4; i++) take({ kind: 'write', role: 'job', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
  assert.deepEqual(paceState(f).writes.map((t) => (t - T0) / 1000), [0, 1, 2, 60]);
  assert.equal(c.said.length, 1);
  assert.match(c.said[0], /^p4: waiting 58 s for the job share of content writes, 3 a minute on this machine$/);
  assert.equal(existsSync(`${f}.lock`), false);
});

test('K3: an hour\'s share; a wait over 30 minutes fails as G2 does, naming the time to run again', () => {
  const c = clock();
  const f = file();
  const h = SHARES.job.hour;
  // a job's hour, spread five minutes apart
  for (let i = 0; i < h; i++) { take({ kind: 'write', role: 'job', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say }); c.t += 5 * 60000; }
  // the next waits until the first is an hour old, under 30 minutes from now, which is borne
  c.t = T0 + 31 * 60000;
  take({ kind: 'write', role: 'job', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
  assert.equal(c.t, T0 + 3600000);
  assert.match(c.said.at(-1), new RegExp(`${h} an hour on this machine`));
  // the one after: the second write (T0 + 5 min) leaves the hour at T0 + 65 min
  take({ kind: 'write', role: 'job', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
  assert.equal(c.t, T0 + 65 * 60000);
  // a fresh file full for the hour fails at once
  const g = file();
  const d = clock();
  for (let i = 0; i < h; i++) take({ kind: 'write', role: 'job', file: g, nowMs: d.nowMs, wait: d.wait });
  assert.throws(() => take({ kind: 'write', role: 'job', file: g, nowMs: d.nowMs, wait: d.wait }),
    (e) => e instanceof Fail && /run the command again after 2026-11-27T11:00:00Z$/.test(e.message));
});

test('K3: ARCH\'s charge for each job it opens counts in its hour; when spent, room waits', () => {
  const c = clock();
  const f = file();
  const n = Math.floor(SHARES.arch.hour / JOB_CHARGE);
  for (let i = 0; i < n; i++) take({ kind: 'charge', role: 'arch', file: f, nowMs: c.nowMs, wait: c.wait });
  assert.equal(paceState(f).charges.length, n);
  // the charges are bookkeeping only: no write, no points, and the minute is untouched
  assert.deepEqual([paceState(f).writes.length, paceState(f).points.length], [0, 0]);
  c.t = T0 + 40 * 60000;
  take({ kind: 'room', role: 'arch', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
  assert.equal(c.t, T0 + 3600000);
  assert.match(c.said[0], new RegExp(`arch share of content writes, ${SHARES.arch.hour} an hour \\(each job opened counts ${JOB_CHARGE}\\)`));
  assert.equal(paceState(f).charges.length, n);
});

test('REST points: a watcher\'s 11 a minute, a write 5 and a read 1', () => {
  const c = clock();
  const f = file();
  take({ kind: 'write', role: 'watcher', file: f, nowMs: c.nowMs, wait: c.wait });
  c.t += 60000 - 1;
  // the write's minute has not ended: 5 + 1 x 6 = 11
  for (let i = 0; i < 6; i++) take({ kind: 'read', role: 'watcher', file: f, nowMs: c.nowMs, wait: c.wait });
  assert.deepEqual(c.waits, []);
  take({ kind: 'read', role: 'watcher', file: f, nowMs: c.nowMs, wait: c.wait });
  assert.deepEqual(c.waits, [1]);
});

test('a bulk read yields points headroom so a role\'s write is not starved', () => {
  // ROOT's 22 points a minute; a bulk op's reads keep 5 points (one write) of headroom, so reads cap at 17.
  const reserve = 5;
  const cap = SHARES.root.points - reserve; // 17
  try {
    setBulk(true);
    // 17 bulk reads at one instant all fit under the 17-point cap: none waits
    const c = clock();
    const f = file();
    for (let i = 0; i < cap; i++) take({ kind: 'read', role: 'root', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
    assert.deepEqual(c.waits, []);
    // an 18th bulk read now hits the cap and would wait, but a write still has room (17 + 5 = 22 <= 22): it does not wait
    take({ kind: 'write', role: 'root', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
    assert.deepEqual(c.waits, []);
    // the same 18th read, as a bulk read, does wait (the reserve holds it off the last 5 points)
    const d = clock();
    const g = file();
    for (let i = 0; i < cap; i++) take({ kind: 'read', role: 'root', file: g, nowMs: d.nowMs, wait: d.wait, say: d.say });
    assert.deepEqual(d.waits, []);
    take({ kind: 'read', role: 'root', file: g, nowMs: d.nowMs, wait: d.wait, say: d.say });
    assert.equal(d.waits.length, 1);
    // off bulk mode, a plain read may again use the full 22-point share: an 18th read at one instant is immediate
    setBulk(false);
    const e = clock();
    const h = file();
    for (let i = 0; i <= cap; i++) take({ kind: 'read', role: 'root', file: h, nowMs: e.nowMs, wait: e.wait, say: e.say });
    assert.deepEqual(e.waits, []);
  } finally {
    setBulk(false);
  }
});

test('pushes: the role\'s share a minute to one repository, each repository apart', () => {
  const c = clock();
  const f = file();
  for (let i = 0; i < 2; i++) take({ kind: 'push', role: 'arch', slug: 'o/a', file: f, nowMs: c.nowMs, wait: c.wait });
  take({ kind: 'push', role: 'arch', slug: 'o/b', file: f, nowMs: c.nowMs, wait: c.wait });
  // ARCH's 0.65 a minute: one push every 92 s, to each repository
  assert.deepEqual(c.waits, [92308]);
  // a push is no content write, and takes no point
  assert.deepEqual([paceState(f).writes.length, paceState(f).points.length], [0, 0]);
});

test('K4 and the primary limit: a secondary refusal pauses every write of the machine; remaining 0 pauses every request', () => {
  const c = clock();
  const f = file();
  const limited = { code: 1, stderr: 'gh: You have exceeded a secondary rate limit (HTTP 403)', stdout: headed('403 Forbidden', { 'Retry-After': '120' }, '{}') };
  const ok = (h = {}) => ({ code: 0, stdout: headed('200 OK', h, '{"ok":1}') });
  const rs = [limited, ok()];
  const gh = makeGh({ exec: () => rs.shift(), wait: c.wait, nowMs: c.nowMs, paceFile: f, role: 'arch', say: c.say });
  assert.deepEqual(gh(['api', '-X', 'POST', 'x', '--input', '-']), { ok: 1 });
  assert.equal(paceState(f).notBefore, T0 + 120000);
  // another p4 command on this machine, started during the pause: its read goes now, its write waits for the pause
  const calls = [];
  const d = clock();
  const other = makeGh({ exec: (a) => { calls.push([d.t, methodOf(a)]); return ok(); }, wait: d.wait, nowMs: d.nowMs, paceFile: f, role: 'arch', say: d.say });
  d.t = T0 + 10000;
  other(['api', 'y']);
  other(['api', '-X', 'PATCH', 'y', '--input', '-']);
  // (a second after the refused write's own retry, at 120 s)
  assert.deepEqual(calls.map(([t, m]) => [(t - T0) / 1000, m]), [[10, 'GET'], [121, 'PATCH']]);
  assert.match(d.said[0], /GitHub's refusal \(a secondary rate limit\) on this machine/);
  // a read's answer says the primary limit is spent: every request waits until its reset
  const reset = Math.floor((T0 + 600000) / 1000);
  const e = clock();
  e.t = T0 + 200000;
  const at = [];
  const third = makeGh({ exec: () => { at.push(e.t); return ok(at.length === 1 ? { 'X-Ratelimit-Remaining': '0', 'X-Ratelimit-Reset': String(reset) } : {}); }, wait: e.wait, nowMs: e.nowMs, paceFile: f, role: 'arch', say: e.say });
  third(['api', 'z']);
  third(['api', 'z']);
  assert.deepEqual(at.map((t) => (t - T0) / 1000), [200, 601]);
  note({ file: f, nowMs: e.nowMs, points: 3 });
  assert.ok(paceState(f).points.some(([, p]) => p === 3));
});

test('a paginated read is counted page by page, and its primary refusal reads the free /rate_limit for the reset', () => {
  const c = clock();
  const f = file();
  const reset = Math.floor((T0 + 300000) / 1000);
  const calls = [];
  const rs = [
    { code: 1, stderr: 'gh: API rate limit exceeded for user ID 1. (HTTP 403)', stdout: '' },
    { code: 0, stdout: JSON.stringify({ resources: { core: { remaining: 0, reset } } }) },
    { code: 0, stdout: '[[1,2],[3],[4]]' },
  ];
  const gh = makeGh({ exec: (a) => { calls.push(a); return rs.shift(); }, wait: c.wait, nowMs: c.nowMs, paceFile: f, role: 'arch', say: c.say });
  assert.deepEqual(gh(['api', '--paginate', '--slurp', 'repos/o/p/issues/1/comments']), [[1, 2], [3], [4]]);
  assert.deepEqual(calls[1], ['api', 'rate_limit']);
  assert.ok(!calls[0].includes('-i'));
  assert.equal(c.t, T0 + 301000);
  // within the minute: the read that answered, and its two further pages (the refused read's minute has passed)
  assert.deepEqual(paceState(f).points.map(([, p]) => p), [1, 2]);
});

test('K1: a record whose body is unchanged is not written again; next-job writes the round record only when it changes', () => {
  const root = makeRepo({
    'process.json': config(),
    'process/modules/order.txt': 'dates\n',
    'process/modules/dates.json': { name: 'dates', files: ['src/dates/'], tests: ['test/dates/'], uses: [] },
    'process/modules/dates.md': '- **R1** [not yet met] one\n',
  });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates']);
  let edits = 0;
  const edit = gh.editComment;
  gh.editComment = (...a) => { edits++; return edit(...a); };
  const t = ctxFor(root, gh, { role: 'arch' });
  stateWrite(t.ctx, undefined, { _: [], create: true });
  const { issue, records } = readRecords(gh, 'o/product');
  edits = 0;
  writeRecord(gh, 'o/product', issue, records, 'stop', {});
  assert.equal(edits, 0);
  writeRecord(gh, 'o/product', issue, records, 'stop', { stop: true });
  writeRecord(gh, 'o/product', issue, records, 'stop', { stop: true });
  assert.equal(edits, 1);
  // back to what it was, from the same records: written, since the comment now holds the other body
  writeRecord(gh, 'o/product', issue, records, 'stop', {});
  assert.equal(edits, 2);
  edits = 0;
  nextJob(t.ctx);
  nextJob(t.ctx);
  nextJob(t.ctx);
  assert.equal(edits, 1);
  assert.match(t.out.join('\n'), /module: dates/);
});

test('K3: ARCH\'s open --module charges its hour, locally; next-job waits for room when the hour is spent', () => {
  const root = makeRepo({
    'process.json': config(),
    'process/modules/order.txt': 'dates\n',
    'process/modules/dates.json': { name: 'dates', files: ['src/dates/'], tests: ['test/dates/'], uses: [] },
    'process/modules/dates.md': '- **R1** [not yet met] one\n',
  });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates']);
  const t = ctxFor(root, gh, { role: 'arch' });
  stateWrite(t.ctx, undefined, { _: [], create: true });
  branch(t.ctx, 'job/dates.2');
  open(t.ctx, { _: [], module: 'dates' });
  assert.equal(paceState(t.ctx.paceFile).charges.length, 1);
  // a job's own open charges nothing
  const u = ctxFor(root, gh, { role: 'job' });
  open(u.ctx, { _: [], module: 'dates' });
  assert.equal(paceState(u.ctx.paceFile).charges.length, 0);
  // ARCH's hour spent: next-job waits for room
  writeFileSync(t.ctx.paceFile, JSON.stringify({ charges: [[t.ctx.nowMs(), SHARES.arch.hour]] }));
  t.out.length = 0;
  let now = t.ctx.nowMs() + 40 * 60000;
  t.ctx.wait = (ms) => { t.out.push(`(waited ${ms})`); now += ms; };
  t.ctx.nowMs = () => now;
  nextJob(t.ctx);
  assert.match(t.out[0], /^\(waited 1200000\)$/);
});

test('merges keep to GitHub\'s one a minute per repository, whatever the branch', () => {
  const root = makeRepo({ 'process.json': config() });
  const gh = fakeGitHub();
  const t = ctxFor(root, gh);
  const other = gh.createPR('o/product', { head: 'work/a', base: 'main', draft: false });
  Object.assign(other, { state: 'closed', merged_at: new Date(t.ctx.nowMs() - 20000).toISOString() });
  const pr = gh.createPR('o/product', { head: 'work/b', base: 'tranche', draft: false });
  assert.equal(merge(t.ctx, pr.number), 0);
  assert.ok(t.out.includes('waiting 40 s since the last merge into o/product'));
});

test('K5: a merged pull request\'s job block kind is read once, then kept by repository and number', () => {
  const kindsFile = join(mkdtempSync(join(tmpdir(), 'p4-kinds-')), 'k.json');
  let reads = 0;
  const read = () => { reads++; return 'conversion'; };
  assert.equal(mergedKinds({ slug: 'o/a', kindsFile })(5, read), 'conversion');
  assert.equal(mergedKinds({ slug: 'o/a', kindsFile })(5, read), 'conversion');
  assert.equal(mergedKinds({ slug: 'o/a', kindsFile })(6, () => { reads++; return null; }), null);
  assert.equal(mergedKinds({ slug: 'o/a', kindsFile })(6, read), null);
  assert.equal(mergedKinds({ slug: 'o/b', kindsFile })(5, () => { reads++; return 'ordinary'; }), 'ordinary');
  assert.equal(reads, 3);
  assert.deepEqual(JSON.parse(readFileSync(kindsFile, 'utf8')), { 'o/a#5': 'conversion', 'o/a#6': null, 'o/b#5': 'ordinary' });
});

test('K5: next-job reads a merged job pull request\'s comments once, across calls', () => {
  const root = makeRepo({
    'process.json': config(),
    'process/modules/order.txt': 'dates\npricing\n',
    'process/modules/dates.json': { name: 'dates', files: ['src/dates/'], tests: ['test/dates/'], uses: [] },
    'process/modules/pricing.json': { name: 'pricing', files: ['src/pricing/'], tests: ['test/pricing/'], uses: [] },
    'process/modules/dates.md': '- **R1** [not yet met] one\n',
    'process/modules/pricing.md': '- **R1** [met] one\n',
  });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'pricing']);
  const read = {};
  const comments = gh.comments;
  gh.comments = (slug, n) => { read[n] = (read[n] || 0) + 1; return comments(slug, n); };
  const t = ctxFor(root, gh, { role: 'arch' });
  stateWrite(t.ctx, undefined, { _: [], create: true });
  for (let i = 0; i < 3; i++) nextJob(t.ctx);
  const merged = gh.s.earlier.map((p) => p.number);
  assert.ok(merged.every((n) => read[n] === 1), JSON.stringify(read));
});

test('each starting text\'s p4 line gives its role as --as <role>, the filled job and walking texts included, each under 8,192 bytes', () => {
  const texts = new URL('../../starting_texts/', import.meta.url);
  const roles = { 'arch.md': 'arch', 'coordinator.md': 'coordinator', 'job.md': 'job', 'lane.md': 'lane', 'process.md': 'process', 'root.md': 'root', 'walking-session.md': 'walker', 'watcher.md': 'watcher' };
  for (const [f, role] of Object.entries(roles)) {
    const text = readFileSync(new URL(f, texts), 'utf8');
    assert.match(text, new RegExp(`\`p4\` means \`node [^\`]*tool/p4\\.mjs --as ${role}\``), f);
    assert.ok(Buffer.byteLength(text) <= 8192, f);
  }
  const job = jobText({ slug: 'o/product' }, config(), { module: 'dates', branch: 'job/dates.2', url: 'https://github.com/o/product/pull/12' });
  assert.match(job, /`p4` means `node \/root\/process4\/current\/tool\/p4\.mjs --as job`/);
  assert.ok(Buffer.byteLength(job) <= 8192);
  // the filled walking text: walk.test.mjs
});

// The owner's "Decision: A and B, fix $HOME, borrow while stopped, fold the texts" (4 Dec 2026): while development is stopped,
// no job runs, so the standing roles borrow the eight jobs' idle shares, in proportion, and the total stays at the 95%.
test('while stopped, the standing roles borrow the idle jobs\' shares, and together take no more than the jobs held', () => {
  const standing = { arch: 1, coordinator: 1, root: 1, watcher: 1, lane: 4 };
  for (const m of ['minute', 'hour', 'points', 'pushes']) {
    const extra = Object.entries(standing).reduce((n, [r, k]) => n + (STOPPED_SHARES[r][m] - SHARES[r][m]) * k, 0);
    assert.ok(extra >= 0 && extra <= 8 * SHARES.job[m] + 1e-9, `${m}: ${extra}`);
    for (const r of Object.keys(standing)) assert.ok(STOPPED_SHARES[r][m] >= SHARES[r][m], `${r} ${m}`);
  }
  for (const r of ['job', 'walker', 'process']) assert.equal(sharesFor(r, true), SHARES[r]);
  assert.equal(sharesFor('coordinator', false), SHARES.coordinator);
});

test('a push that would wait asks once whether development is stopped, and waits on the borrowed share if so', () => {
  let asked = 0;
  try {
    for (const [stopped, expect] of [[false, 369231], [true, 150451]]) {
      const c = clock();
      const f = file();
      asked = 0;
      setStopProbe(() => { asked++; return stopped; });
      take({ kind: 'push', role: 'coordinator', slug: 'o/a', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
      take({ kind: 'push', role: 'coordinator', slug: 'o/a', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
      assert.deepEqual(c.waits, [expect], `stopped ${stopped}`);
      assert.equal(asked, 1, 'the stop is asked only when a request would wait, and once');
      if (stopped) assert.match(c.said[0], /one every 2\.51 minutes \(borrowed while development is stopped\)/);
      else assert.match(c.said[0], /one every 6\.15 minutes$/);
    }
  } finally {
    setStopProbe(null);
  }
});

// Flexing the backstopped per-minute limits to the live fleet (the design "flex to actual load"): a quiet fleet is not held
// to its slice of the PEAK concurrency, while the aggregate stays at the budget and the reactive backstop still clamps.
test('flex: an idle fleet gets a much larger per-minute share, where the static share is its slice of the peak', () => {
  try {
    // coordinator alone (every other role idle) may use the whole 854-point / 76-write-a-minute budget, not its static 43 / 4
    const idle = { arch: 0, coordinator: 1, root: 0, watcher: 0, walker: 0, job: 0, process: 0, lane: 0 };
    assert.equal(Math.round(flexedShare('coordinator', 'points', idle)), BUDGET.points);
    assert.equal(Math.round(flexedShare('coordinator', 'minute', idle)), BUDGET.minute);
    assert.equal(flexedShare('coordinator', 'hour', idle), null, 'the hour is never flexed');
    assert.equal(flexedShare('coordinator', 'pushes', idle), null, 'pushes are never flexed');

    // flex off: the 44th read of a minute waits on the static 43
    const a = clock();
    const fa = file();
    for (let i = 0; i < SHARES.coordinator.points; i++) take({ kind: 'read', role: 'coordinator', file: fa, nowMs: a.nowMs, wait: a.wait, say: a.say });
    take({ kind: 'read', role: 'coordinator', file: fa, nowMs: a.nowMs, wait: a.wait, say: a.say });
    assert.equal(a.waits.length, 1);
    // flex on (coordinator alone): a hundred reads in the same instant all fit, none waits, and the line names the flex
    setLiveProbe(() => idle);
    const b = clock();
    const fb = file();
    for (let i = 0; i < 100; i++) take({ kind: 'read', role: 'coordinator', file: fb, nowMs: b.nowMs, wait: b.wait, say: b.say });
    assert.deepEqual(b.waits, []);
    // the 855th (one point each) finally waits for the window, naming the flexed 854 share
    for (let i = 100; i < BUDGET.points; i++) take({ kind: 'read', role: 'coordinator', file: fb, nowMs: b.nowMs, wait: b.wait, say: b.say });
    take({ kind: 'read', role: 'coordinator', file: fb, nowMs: b.nowMs, wait: b.wait, say: b.say });
    assert.equal(b.waits.length, 1);
    assert.match(b.said.at(-1), /the coordinator share of REST points, 854 \(flexed to the live fleet\) a minute on this machine/);
  } finally {
    setLiveProbe(null);
  }
});

test('flex: a full live fleet divides to the static shares, so the aggregate stays at the budget (<= the limit)', () => {
  const full = { arch: 1, coordinator: 1, root: 1, watcher: 1, walker: 4, job: 8, process: 1, lane: 4 }; // the PEAK fleet
  assert.equal(BUDGET.points, 854);
  assert.equal(BUDGET.minute, 76);
  for (const role of Object.keys(SHARES)) {
    for (const m of ['points', 'minute']) {
      // at peak the flexed share is the static share, so there is no loosening and no regression
      assert.ok(Math.abs(flexedShare(role, m, full) - SHARES[role][m]) < 1e-9, `${role} ${m}`);
    }
  }
  // the whole live fleet's flexed shares sum to exactly the budget, whichever present mix, so the aggregate is never over
  for (const m of ['points', 'minute']) {
    const agg = Object.entries(full).reduce((t, [r, k]) => t + k * flexedShare(r, m, full), 0);
    assert.ok(Math.abs(agg - BUDGET[m]) < 1e-6, `${m}: ${agg}`);
  }
  // an OVERcounting roster is clamped to the peak, so a flexed share never drops below the static one
  const over = { arch: 9, coordinator: 9, root: 9, watcher: 9, walker: 99, job: 99, process: 9, lane: 99 };
  for (const role of Object.keys(SHARES)) assert.ok(flexedShare(role, 'points', over) >= SHARES[role].points - 1e-9, role);
});

test('flex: undercount cannot persistently exceed — pushes ignore the roster, and the backstop still clamps an over-allocation', () => {
  try {
    const idle = { arch: 0, coordinator: 1, root: 0, watcher: 0, walker: 0, job: 0, process: 0, lane: 0 };
    setLiveProbe(() => idle);
    // (a) pushes are never flexed by the roster: the coordinator keeps its static one-every-6.15-min cadence, so a stale
    //     roster that undercounts live pushers cannot make the backstop-less push limit overshoot.
    const c = clock();
    const f = file();
    take({ kind: 'push', role: 'coordinator', slug: 'o/a', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
    take({ kind: 'push', role: 'coordinator', slug: 'o/a', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
    assert.deepEqual(c.waits, [369231]);
    assert.match(c.said[0], /one every 6\.15 minutes$/);
    // (b) for the backstopped limits, even if an undercount lets a machine take the whole flexed budget, GitHub's primary
    //     refusal (remaining 0) still pauses every request of the machine until the reset — so an overshoot cannot persist.
    const d = clock();
    const g = file();
    const reset = Math.floor((T0 + 300000) / 1000);
    note({ file: g, nowMs: d.nowMs, primaryUntil: reset * 1000 });
    take({ kind: 'read', role: 'coordinator', file: g, nowMs: d.nowMs, wait: d.wait, say: d.say });
    assert.equal(d.t, reset * 1000);
  } finally {
    setLiveProbe(null);
  }
});

test('flex: the secondary-limit (notBefore) backstop still holds a write while a live probe is set', () => {
  try {
    setLiveProbe(() => ({ arch: 0, coordinator: 1, root: 0, watcher: 0, walker: 0, job: 0, process: 0, lane: 0 }));
    const c = clock();
    const f = file();
    note({ file: f, nowMs: c.nowMs, notBefore: T0 + 120000 });
    take({ kind: 'write', role: 'coordinator', file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });
    assert.equal(c.t, T0 + 120000);
    assert.match(c.said[0], /GitHub's refusal \(a secondary rate limit\) on this machine/);
  } finally {
    setLiveProbe(null);
  }
});

test('liveFleet maps the /statuses view to live counts, and is null-safe (static shares on a garbled answer)', () => {
  assert.equal(liveFleet(null), null);
  assert.equal(liveFleet({}), null);
  assert.deepEqual(
    liveFleet({ roles: { coordinator: { session: 'x' }, arch: { session: 'y' } }, counts: { open_jobs: 3, walk_sessions: 2 } }),
    { arch: 1, coordinator: 1, root: 0, watcher: 0, job: 3, walker: 2 },
  );
  // roles the view does not resolve (lanes, PROCESS) are left out, so pace.mjs takes them at their peak (conservative)
  const m = liveFleet({ roles: {}, counts: {} });
  assert.deepEqual(m, { arch: 0, coordinator: 0, root: 0, watcher: 0 });
});

// The push lease (the pacer redesign, option B; the owner's decision of 4 Dec 2026): where the product's state service hands
// out GitHub's six pushes a minute to one repository, a push takes a lease from it instead of its static slice of the peak
// fleet; on any failure of the service the static share holds, exactly as before.
const push = (c, f, role = 'coordinator', slug = 'o/a') => take({ kind: 'push', role, slug, file: f, nowMs: c.nowMs, wait: c.wait, say: c.say });

test('push lease: a granted lease pushes at once, where the static share would have the coordinator wait 6.15 minutes', () => {
  try {
    const asked = [];
    setPushLeaseProbe((q) => { asked.push(q); return { go: true, at: T0, granted: asked.length, cap: 6, windowMs: 60000 }; });
    const c = clock();
    const f = file();
    for (let i = 0; i < 3; i++) push(c, f);
    assert.deepEqual(c.waits, []);
    assert.deepEqual(asked, Array.from({ length: 3 }, () => ({ slug: 'o/a', role: 'coordinator' })));
    // each leased push is recorded in the machine's file too, so a later fallback to the static share still sees it
    assert.deepEqual(paceState(f).pushes['o/a'], [T0, T0, T0]);
  } finally {
    setPushLeaseProbe(null);
  }
});

test('push lease: a refused lease waits for the time the service names, saying so, then asks again and pushes', () => {
  try {
    const answers = [{ go: false, retryAt: T0 + 45000, waitMs: 45000, cap: 6 }, { go: true }];
    let asked = 0;
    setPushLeaseProbe(() => answers[asked++]);
    const c = clock();
    const f = file();
    push(c, f);
    assert.deepEqual(c.waits, [45000]);
    assert.equal(asked, 2);
    assert.match(c.said[0], /^p4: waiting 45 s for the product's push lease for o\/a \(GitHub's six pushes a minute to one repository, shared by its sessions\)$/);
    assert.deepEqual(paceState(f).pushes['o/a'], [T0 + 45000]);
    // with no waitMs, retryAt is read against this machine's clock; a lease that would take past LONGEST fails as G2 does
    asked = 0;
    answers.splice(0, 2, { go: false, retryAt: c.t + 20000 }, { go: true });
    push(c, f);
    assert.equal(c.waits.at(-1), 20000);
    setPushLeaseProbe(() => ({ go: false, waitMs: 31 * 60000 }));
    assert.throws(() => push(c, f), (e) => e instanceof Fail && /push lease for o\/a .* would take 31 minutes: run the command again after /.test(e.message));
  } finally {
    setPushLeaseProbe(null);
  }
});

test('push lease: any failure of the probe falls back to the static share, unchanged, and is not asked again', () => {
  for (const broken of [() => { throw new Fail('the state service did not answer'); }, () => null, () => ({ go: 'yes' }), () => ({ go: false }), () => 'garbled']) {
    try {
      let asked = 0;
      setPushLeaseProbe(() => { asked++; return broken(); });
      const c = clock();
      const f = file();
      push(c, f);
      push(c, f);
      // the coordinator's static 0.1625 a minute: one push every 6.15 minutes, as with no service at all
      assert.deepEqual(c.waits, [369231], String(broken));
      assert.match(c.said[0], /the coordinator share of pushes to o\/a, one every 6\.15 minutes$/);
      assert.equal(asked, 1, 'a failed probe is not asked again by this command');
    } finally {
      setPushLeaseProbe(null);
    }
  }
  // a failure after a wait falls back too, and the static share sees the pushes the lease granted before it
  try {
    const answers = [{ go: true }, { go: false, waitMs: 30000 }];
    let asked = 0;
    setPushLeaseProbe(() => { if (asked >= answers.length) throw new Error('gone'); return answers[asked++]; });
    const c = clock();
    const f = file();
    push(c, f); // leased at T0
    push(c, f); // refused, waits 30 s, the service is gone: the static share counts the leased push at T0
    assert.deepEqual(c.waits, [30000, 369231 - 30000]);
    assert.deepEqual(paceState(f).pushes['o/a'], [T0, T0 + 369231]);
  } finally {
    setPushLeaseProbe(null);
  }
});

test('push lease: with no probe (the PROCESS repository, a GitHub-backend product) every push keeps its static share', () => {
  setPushLeaseProbe(null);
  const c = clock();
  const f = file();
  push(c, f);
  push(c, f);
  assert.deepEqual(c.waits, [369231]);
});

test('push lease: the client posts the repository and role to the product\'s push-lease route, with a short timeout', () => {
  const calls = [];
  const cfg = { state: { url: 'https://state.example', product: 'proddy' } };
  const got = servicePushLease(cfg, 'o/a', 'coordinator', { call: (...a) => { calls.push(a); return { go: true }; } });
  assert.deepEqual(got, { go: true });
  assert.equal(calls[0][1], '/p/proddy/push-lease');
  assert.deepEqual(calls[0][2].body, { slug: 'o/a', role: 'coordinator' });
  assert.equal(calls[0][2].method, 'POST');
  assert.ok(calls[0][2].timeoutMs <= 3000);
});
