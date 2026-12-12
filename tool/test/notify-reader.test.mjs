// notify's reading in one process (notify.mjs readerOf; notices.mjs --staged; process/research/notify-algorithm-12dec.md,
// change C): the process that works out what changed waits while the uses are read and writes the notices from the changed
// items it holds. Against the way of before (a process for the facts, another for the notices: P4_ONE_READER=off): the same
// facts, and the file of notices the same byte for byte, on recorded changes of both proof products and on a merge of two
// modules; a store-mode notify tells the same; the changed items are timed once; a process that fails, or is not asked for
// its notices, ends plainly.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { mergeNotices, readerOf } from '../lib/notify.mjs';
import { sendUsesProjections } from '../lib/jobevents.mjs';
import { sendMergedUses, writeUsesFiles } from '../lib/usescmd.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { readUses, usesText } from '../lib/usesfile.mjs';
import * as times from '../lib/times.mjs';
import { Fail, git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { FIXTURE, buildTrees, listChanges, readChange } from './notice-replay.mjs';
import { CONVERTED } from './notify-reads-proof.mjs';
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';

// The reading of one merge both ways: { facts, reports (as JSON), file (the notices' file as written), block (the times said) }.
function read(way, before, after, mods, named) {
  if (way === 'apart') process.env.P4_ONE_READER = 'off';
  const said = [];
  times.begin({ say: (l) => said.push(l) });
  try {
    const r = readerOf(before, after, mods, 7, named, [], null);
    try {
      const facts = r.facts();
      const reports = r.notices(null);
      const file = fs.readFileSync(path.join(path.dirname(after), 'notices.jsonl'), 'utf8');
      return { facts, reports: JSON.stringify(reports), iface: JSON.stringify(reports.iface ?? null), usesRead: reports.usesRead, file, block: times.text(times.report()) };
    } finally { r.close(); }
  } finally {
    times.end();
    delete process.env.P4_ONE_READER;
  }
}
const count = (text, what) => text.split(what).length - 1;

test('one process or two: the same facts and the same file of notices, byte for byte, on recorded changes of both proof products; the changed items are worked out once', () => {
  let told = 0;
  for (const fixture of [FIXTURE, CONVERTED]) {
    for (const id of listChanges('planned', fixture).slice(0, 4)) {
      const change = readChange('planned', id, fixture);
      const { base, before, after } = buildTrees(change);
      try {
        const mods = [{ module: change.provider, filesChanged: true, conversion: false }];
        const named = (change.meaning ?? []).map((x) => ({ found: 'named', ...x }));
        const apart = read('apart', before, after, mods, named);
        const one = read('one', before, after, mods, named);
        assert.deepEqual(one.facts, apart.facts, id);
        assert.equal(one.file, apart.file, `${id}: the notices' file`);
        assert.equal(one.reports, apart.reports, id);
        assert.equal(one.iface, apart.iface, `${id}: the interface record`);
        assert.deepEqual(one.usesRead, apart.usesRead);
        assert.ok(one.file.length > 100);
        told += JSON.parse(one.reports).reduce((n, r) => n + r.told.length, 0);
        // the times: the changed items once, under the part that found them; before, once there and once under the reader
        assert.equal(count(apart.block, 'changed items worked out'), 2, apart.block);
        assert.equal(count(one.block, 'changed items worked out'), 1, one.block);
        assert.match(one.block, /the changed items found [\d,.]+ s \[[^\]]*changed items worked out [\d,.]+ s/);
        assert.match(one.block, /the reader [\d,.]+ s \[/);
        assert.doesNotMatch(one.block.slice(one.block.indexOf('the reader ')), /changed items worked out/);
      } finally { fs.rmSync(base, { recursive: true, force: true }); }
    }
  }
  assert.ok(told > 5, `${told} told module(s) compared`);
});

test('one process or two, a merge of two modules: each module\'s notice and record the same, byte for byte', () => {
  const change = readChange('planned', listChanges('planned')[3]);
  const { base, before, after } = buildTrees(change);
  try {
    const ids = loadTree(before).modules.map((m) => m.id);
    const second = ids.find((m) => m !== change.provider && fs.existsSync(path.join(after, m, 'src/index.mjs')));
    // the second module's change: an item removed (its last export), so both notices have changed items
    fs.appendFileSync(path.join(after, second, 'src/index.mjs'), '\n/**\n * A new name.\n * @returns {number}\n */\nexport function brandNewName() { return 1; }\n');
    const mods = ids.filter((m) => m === change.provider || m === second).map((m) => ({ module: m, filesChanged: true, conversion: false }));
    assert.equal(mods.length, 2);
    const apart = read('apart', before, after, mods, []);
    const one = read('one', before, after, mods, []);
    assert.deepEqual(one.facts, apart.facts);
    assert.equal(one.facts.length, 2);
    assert.ok(one.facts.some((f) => f.fresh.includes('brandNewName')) && one.facts.some((f) => f.telling.length));
    assert.equal(one.file, apart.file);
    assert.equal(JSON.parse(one.reports).length, 2);
    assert.equal(JSON.parse(one.iface).length, 2);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('the process that wrote the facts and is not asked for its notices ends when closed, nothing written; one that fails says why as before', () => {
  const change = readChange('planned', listChanges('planned')[0]);
  const { base, before, after } = buildTrees(change);
  try {
    const mods = [{ module: change.provider, filesChanged: true, conversion: false }];
    const r = readerOf(before, after, mods, 7, [], [], null);
    assert.equal(r.facts().length, 1);
    r.close();
    r.close();
    assert.ok(!fs.existsSync(path.join(base, 'notices.jsonl')), 'no notices written');
    // out of memory while the changed items are worked out: the plain failure, as from a process run for the notices
    process.env.P4_READ_HEAP_MB = '16';
    try {
      const o = readerOf(before, after, mods, 7, [], [], null);
      assert.throws(() => o.facts(), (e) => e instanceof Fail && e.message === 'could not read the product within this machine\'s memory; nobody is told; the notice for pull request 7 is owed');
      o.close();
    } finally { delete process.env.P4_READ_HEAP_MB; }
    // a side that is not there: the reading's own plain failure (its p4-fail line), as from a process run for the notices
    const bad = readerOf(path.join(base, 'no-such-side'), after, mods, 7, [], [], null);
    assert.throws(() => bad.facts(), (e) => e instanceof Fail && /no-such-side has no process.json$/.test(e.message));
    bad.close();
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// A product in store mode whose merged pull request 7 changes a bound of dates, which orders and report use (as
// usesstoreonly.test.mjs builds it): notify reads the facts first, then the rows alone.
const DATES = (bound) => `/**\n * @typedef {Object} Day\n * @property {number} n\n * @bound n: whole number, ${bound}\n */\n/**\n * @param {string} text\n * @returns {Day}\n */\nexport function parseDay(text) { return { n: Number(text) }; }\n/**\n * @param {Day} d\n * @returns {string}\n */\nexport function formatDay(d) { return String(d.n); }\n`;
const MODULES = ['dates', 'orders', 'report', 'misc'];
function storeProduct() {
  const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
  const f = withUsesFiles({
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] }, state: { url: 'https://svc.example', product: 'proddy' } }),
    'process/modules/order.txt': 'dates\norders\nreport\nmisc\n',
    ...Object.fromEntries(MODULES.map((m) => [`process/modules/${m}.json`, entry(m)])),
    'src/dates/index.mjs': DATES('1 to 31'),
    'src/orders/index.mjs': "import { parseDay } from '../dates/index.mjs';\n/**\n * @param {string} t\n * @returns {number}\n */\nexport function orderDay(t) { return parseDay(t).n; }\n",
    'src/report/index.mjs': "import { formatDay } from '../dates/index.mjs';\n/** @param {number} n @returns {string} */\nexport const show = (n) => formatDay({ n });\n",
    'src/misc/index.mjs': '/** @param {number} n @returns {number} */\nexport const twice = (n) => n * 2;\n',
  });
  const root = makeRepo(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k.endsWith('.uses.json') ? usesText(v) : v])));
  const svc = memoryStore({ product: 'proddy' });
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const tip = git(['rev-parse', 'HEAD'], { cwd: root });
  sendUsesProjections(ctx, tip);
  assert.ok(readUses(root, 'orders'));
  svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: `uses.migrated:${tip}`, kind: 'uses.migrated', body: { tip, main: null, modules: MODULES.length } } });
  git(['rm', '-q', ...MODULES.map((m) => `process/modules/${m}.uses.json`)], { cwd: root });
  git(['commit', '-q', '-m', 'the uses files deleted: the store holds them'], { cwd: root });
  git(['branch', '-q', 'tranche'], { cwd: root });
  git(['push', '-q', 'origin', 'main', 'tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/dates.7', 'tranche'], { cwd: root });
  commit(root, { 'src/dates/index.mjs': DATES('1 to 30') });
  writeUsesFiles(ctx, 'job/dates.7', { job: null, base: tip });
  const head = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['checkout', '-q', 'tranche'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge job/dates.7', 'job/dates.7'], { cwd: root });
  const sha = git(['rev-parse', 'HEAD'], { cwd: root });
  git(['push', '-q', 'origin', 'tranche'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  sendMergedUses(ctx, { branch: 'job/dates.7', pr: 7, commit: sha, head });
  const pr = { number: 7, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha, head: { ref: 'job/dates.7', sha: head }, base: { ref: 'tranche' } };
  return { root, svc, pr };
}

test('store mode: notify tells the same, says the same, and reads the same of the store, with one reading process or two; one process times the changed items once', () => {
  const x = storeProduct();
  const run = (way) => {
    if (way === 'apart') process.env.P4_ONE_READER = 'off';
    const gh = fakeGitHub(); converted(gh, MODULES); gh.s.prs.push(x.pr);
    const { ctx, out } = ctxFor(x.root, gh, { serviceCall: x.svc.call });
    const from = x.svc.reads.length;
    const said = [];
    times.begin({ say: (l) => said.push(l) });
    try {
      const got = mergeNotices(ctx, 7, x.pr);
      return { got: JSON.stringify(got.told), records: JSON.stringify(got.records), out: out.join('\n'), reads: x.svc.reads.slice(from), block: times.text(times.report()) };
    } finally { times.end(); delete process.env.P4_ONE_READER; }
  };
  const apart = run('apart');
  const one = run('one');
  assert.equal(one.got, apart.got);
  assert.equal(one.records, apart.records);
  assert.equal(one.out, apart.out);
  assert.deepEqual(one.reads, apart.reads);
  assert.match(one.out, /TOLD orders/);
  assert.match(one.out, /TOLD report/);
  assert.ok(one.reads.some((p) => /^GET \/uses\/rows\?names=dates.*under=/.test(p)), 'the narrow read');
  assert.equal(count(apart.block, 'changed items worked out'), 2, apart.block);
  assert.equal(count(one.block, 'changed items worked out'), 1, one.block);
});

test('uses verify --reads: each of the last merges\' notices worked out from the whole sets and from the rows alone, compared; it writes nothing; a difference is printed and fails', async () => {
  const { usesVerify } = await import('../lib/usesverify.mjs');
  const x = storeProduct();
  const run = (call, a = {}) => {
    const gh = fakeGitHub(); converted(gh, MODULES); gh.s.prs.push(x.pr);
    const { ctx, out } = ctxFor(x.root, gh, { serviceCall: call });
    return { code: usesVerify(ctx, { _: [], reads: true, ...a }), out, gh };
  };
  const posted = x.svc.posted.length;
  const reads = x.svc.reads.length;
  const ok = run(x.svc.call, { merges: 3 });
  assert.equal(ok.code, 0, ok.out.join('\n'));
  assert.deepEqual(ok.out.slice(-3), [
    'pull request 7: 2 told module(s), 4 reason(s): the same reading the whole sets and reading the rows alone',
    `uses verify --reads at tranche ${x.pr.merge_commit_sha.slice(0, 10)} (proddy): 1 merge(s), 2 told module(s) in all, each merge's notices worked out from the whole sets (as before 12 Dec 2026) and from the rows alone (this machine's cache, one reading process)`,
    'no difference: who is told, and every reason, is the same both ways; nothing is written',
  ]);
  assert.equal(x.svc.posted.length, posted, 'no event sent');
  // both ways were read: the whole sets (no question by item) and the rows alone (by item)
  const asked = x.svc.reads.slice(reads);
  assert.ok(asked.some((p) => /^GET \/uses\/rows\?names=dates&kinds=use%2Cmock%2Coutside%2Corder-fault%2Ccopy&after=0$/.test(p)), asked.join('\n'));
  assert.ok(asked.some((p) => /^GET \/uses\/rows\?names=dates.*under=/.test(p)));
  // a store whose narrow answer lacks rows (as a fault in the narrow read would): the difference is said, and it fails
  const lacking = (cfg, p, o) => { const r = x.svc.call(cfg, p, o); return /\/uses\/rows\?.*under=/.test(p) ? { ...r, rows: [] } : r; };
  const bad = run(lacking);
  assert.equal(bad.code, 1);
  assert.ok(bad.out.some((l) => /^ {2}differs: pull request 7: (orders|report) is told of dates reading the whole sets, not reading the rows alone$/.test(l)), bad.out.join('\n'));
  assert.match(bad.out.at(-1), /^\d+ difference\(s\) between the two ways of reading/);
  assert.equal(x.svc.posted.length, posted);
});

test('a difference between two lists of reasons that name the same items says which fields differ, each value cut short; the names listed are bounded', async () => {
  const { reasonsDiffer } = await import('../lib/usesverify.mjs');
  const ways = ['reading the whole sets', 'reading the rows alone'];
  const reason = (item, more = {}) => ({ module: 'dates', item, found: 'means', changes: ['hands back differently'], why: null, route: 'direct', places: ['orders/index.mjs:3'], ...more });
  // the same item and places both ways, the type checker's words different (as two runs' folders made them, civicsmith 12 Dec 2026)
  const a = [reason('World.ctx', { typeError: `t.mjs:4 TS2322: import("/tmp/p4-read-AAAA/after/w").World ${'x'.repeat(400)}` }), reason('World.db')];
  const b = [reason('World.ctx', { typeError: `t.mjs:4 TS2322: import("/tmp/p4-read-BBBB/after/w").World ${'x'.repeat(400)}` }), reason('World.db')];
  const said = reasonsDiffer(a, b, ways);
  assert.match(said, /^1 reason\(s\) differ; reason 1 \("World\.ctx"\) differs in typeError: "t\.mjs:4 TS2322: import\(\\"\/tmp\/p4-read-AAAA\/after\/w\\"\)\.World x+… \(\d+ characters\) reading the whole sets, "t\.mjs:4 TS2322: import\(\\"\/tmp\/p4-read-BBBB\/.*… \(\d+ characters\) reading the rows alone$/);
  assert.ok(said.length < 800, `${said.length}`);
  // a field one way alone, another order, a reason more, and more differing reasons than are shown
  assert.match(reasonsDiffer([reason('a')], [reason('a', { namedBy: ['named'] })], ways), /reason 1 \("a"\) differs in namedBy: absent reading the whole sets, \["named"\] reading the rows alone$/);
  assert.match(reasonsDiffer([reason('a'), reason('b')], [reason('b'), reason('a')], ways), /^the same reasons in another order; 2 reason\(s\) differ; reason 1 \("a", "b" reading the rows alone\) differs in item: "a" reading the whole sets, "b" reading the rows alone;/);
  assert.match(reasonsDiffer([reason('a')], [reason('a'), reason('b')], ways), /^1 reason\(s\) reading the whole sets, 2 reading the rows alone; 1 reason\(s\) differ; reason 2 \(b\) only reading the rows alone$/);
  const many = (tag) => Array.from({ length: 30 }, (_, i) => reason(`i${i}`, { why: tag }));
  assert.match(reasonsDiffer(many('x'), many('y'), ways), /^30 reason\(s\) differ; .*; and 27 more differing reason\(s\) not shown$/);
});
