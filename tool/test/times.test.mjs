// Where notify's time went (lib/times.mjs): the block it prints last, and that the timer only watches.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeNotices, notifyCmd } from '../lib/notify.mjs';
import * as times from '../lib/times.mjs';
import { create } from '../lib/state.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo, write } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';

const entry = (name, uses = []) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], uses });
const DATES = (type) => `/**\n * @param {${type}} text\n * @returns {number}\n */\nexport function parseDay(text) { return Number(text); }\n`;
const files = () => withUsesFiles({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
  'process/modules/order.txt': 'dates\norders\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders', ['dates']),
  'src/dates/index.mjs': DATES('string'),
  'src/orders/index.mjs': `import { parseDay } from '../dates/index.mjs';\n/**\n * @param {string} t\n * @returns {number}\n */\nexport function orderDay(t) { return parseDay(t); }\n`,
});

// A product whose merged pull request 7 changes a stated type of dates, which orders uses: the type checker is asked.
function product({ store = false } = {}) {
  const root = makeRepo(files());
  if (store) {
    write(root, { 'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] }, state: { url: 'https://svc.example', product: 'proddy' } }) });
    git(['commit', '-q', '-am', 'the store'], { cwd: root });
  }
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders']);
  if (!store) create(gh, 'o/product', ['waiting-work'], () => {});
  git(['checkout', '-q', '-b', 'job/dates/7'], { cwd: root });
  commit(root, { 'src/dates/index.mjs': DATES('number') }, 'the job');
  git(['checkout', '-q', 'main'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge pull request #7', 'job/dates/7'], { cwd: root });
  const pr = { number: 7, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: git(['rev-parse', 'HEAD'], { cwd: root }), head: { ref: 'job/dates/7', sha: 'h'.repeat(40) }, base: { ref: 'main' } };
  gh.s.prs.push(pr);
  return { root, gh, pr };
}

test('notify prints where its time went, each phase named, after everything else; what it works out is the same timed or not', () => {
  const { root, gh, pr } = product();
  const said = [];
  const { ctx, out } = ctxFor(root, gh, { timesTo: (l) => said.push(l) });
  // not timed (no timer runs outside notifyCmd), then timed: the same notices
  const plain = mergeNotices(ctx, 7, pr);
  const plainOut = [...out];
  out.length = 0;
  times.begin({ say: () => {} });
  const timed = mergeNotices(ctx, 7, pr);
  times.end();
  assert.deepEqual(timed, plain);
  assert.deepEqual(out, plainOut);
  assert.deepEqual(plain.told.map((t) => t.module), ['orders']);
  out.length = 0;
  assert.equal(notifyCmd(ctx, 7), 0);
  // the command's own lines are as they were; the times go apart
  assert.deepEqual(out.slice(0, plainOut.length), plainOut);
  assert.ok(!out.some((l) => /^times:|…$/.test(l)));
  const block = said.at(-1);
  assert.match(block, /^times: /);
  for (const phase of ['the pull request and its comments', 'both sides written out', 'the changed modules found', 'the uses read', 'the reader', 'changed items worked out',
    'uses sets parsed', 'type check, after side', 'type check, before side', 'who is told settled, the folders removed',
    'the reasons sent to the store', 'the job blocks', 'the notice comments', 'waiting work', "the store's events", 'in all']) {
    assert.match(block, new RegExp(`${phase} [\\d,.]+ s`), phase);
  }
  assert.match(block, /type check, after side [\d.]+ s \(1 file of 1 module\)/);
  assert.match(block, /\[.*peak memory [\d,.]+ (MB|GB)\]/, "the reader's peak memory");
  assert.match(block, /\];\n.*peak memory [\d,.]+ (MB|GB); in all/, "notify's own peak memory");
  assert.ok(block.split('\n').length <= 3, 'a few lines');
  assert.deepEqual(said.slice(0, -1), [], 'the running lines of the reader go to standard error itself, not through here');
  assert.equal(times.active(), false);
});

test('on a store product the block counts the store reads, and the running line is said before the uses are read', () => {
  const { root, gh } = product({ store: true });
  const svc = memoryStore({ product: 'proddy' });
  const said = [];
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call, timesTo: (l) => said.push(l) });
  assert.equal(notifyCmd(ctx, 7), 0);
  assert.match(said.at(-1), /^times: .*\d+ requests?\)/);
  // the sets sent are requests of their own part: each event posted is counted, not only the two reads around them
  const sent = svc.posted.filter((e) => e.kind === 'notice.reasons').length;
  assert.ok(sent >= 1);
  const m = /the reasons sent to the store [\d,.]+ s \((\d+) requests?\)/.exec(said.at(-1));
  assert.ok(m, said.at(-1));
  assert.ok(Number(m[1]) >= sent + 2, `${m[1]} requests said for ${sent} event(s) sent and the reads around them`);
  // (a store that holds no set of the product's reads every file: no line; one that does says the line first)
  assert.ok(said.slice(0, -1).every((l) => /^reading the uses of \d+ module\(s\) …$/.test(l)));
});

test('a failed run still says where its time went, and fails as it did', () => {
  const { root, gh } = product();
  const said = [];
  const { ctx } = ctxFor(root, gh, { timesTo: (l) => said.push(l) });
  gh.addComment = () => { throw new Error('GitHub is down'); };
  gh.editComment = () => { throw new Error('GitHub is down'); };
  assert.throws(() => notifyCmd(ctx, 7), /GitHub is down/);
  assert.match(said.at(-1), /^times: [\s\S]*the reader [\s\S]*up to the failure [\d,.]+ s[\s\S]*in all/);
  assert.equal(times.active(), false);
});

test('the timer never throws: a clock or a memory reading that fails reads as nothing', () => {
  const now = performance.now;
  const usage = process.resourceUsage;
  const said = [];
  try {
    performance.now = () => { throw new Error('no clock'); };
    process.resourceUsage = () => { throw new Error('no usage'); };
    times.begin({ say: (l) => said.push(l) });
    times.mark('one', { modules: 2 });
    times.count('requests', 3);
    times.add('two', NaN, { files: 'x' });
    assert.equal(times.timed('three', () => 7, () => { throw new Error('no count'); }), 7);
    assert.throws(() => times.timed('four', () => { throw new Error('its own'); }), /its own/);
    times.under('one', '{not json');
    times.under('one', { parts: [{ name: 'inner', ms: 5 }, null], rss: 'x', ms: 9 });
    times.mark('last');
    times.note('a line');
    assert.equal(times.peakMemory(), null);
    times.print();
    assert.equal(said[0], 'a line');
    assert.match(said[1], /^times: one 0\.0 s \(2 modules\) \[inner 0\.0 s; the rest 0\.0 s\];\n  two 0\.0 s; three 0\.0 s; four 0\.0 s; last 0\.0 s \(3 requests\); in all 0\.0 s$/);
    // a sink that throws, and calls with no timer running
    times.begin({ say: () => { throw new Error('nobody listens'); } });
    times.note('x');
    times.print();
  } finally {
    times.end();
    performance.now = now;
    process.resourceUsage = usage;
  }
  for (const f of [times.mark, times.add, times.count, times.note, times.print, times.under, times.end]) assert.equal(f('x'), undefined);
  assert.equal(times.report(), null);
  assert.equal(times.text(null), '');
  assert.deepEqual(times.takeTimes('a\np4-times: {"parts":[]}\nb\n'), { times: '{"parts":[]}', rest: 'a\nb\n' });
});
