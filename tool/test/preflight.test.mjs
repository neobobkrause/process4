// Interface records and the preflight at a push (the owner's choice A of 9 Dec 2026; design part 2 §10, rule 6; preflight.mjs,
// ifacestore.mjs, notice/iface.mjs, service/src/iface.mjs). A job's push says whom its change would tell, from its module's
// record at the head and the tranche tip's: the store's where the same version made it from the same files, else worked out
// from the code and sent; notify sends each changed module's record after the merge; a record holds only its module's facts,
// so a provider's change since it was made is not taken for the job's; and the preflight prints only, every failure of it
// a note. The fake service (usesservice.mjs) folds through the service's own reducer and keeps the records as the worker does.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { push } from '../lib/commands.mjs';
import { sendUsesProjections } from '../lib/jobevents.mjs';
import { notifyCmd } from '../lib/notify.mjs';
import { sendMergedUses } from '../lib/usescmd.mjs';
import { moduleDigest } from '../lib/ifacestore.mjs';
import { MEANS_FILES, decodeRecord, encodeRecord, interfaceRecord, meansVersion } from '../lib/notice/iface.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { meansSideOf, moduleMeans } from '../lib/notice/means.mjs';
import { changedItems } from '../lib/notice/notice.mjs';
import { compareRecords, wouldTell } from '../lib/preflight.mjs';
import { writeOut } from '../lib/notify.mjs';
import { readUses, usesText } from '../lib/usesfile.mjs';
import { git } from '../lib/util.mjs';
import { block, parseBlock } from '../lib/github.mjs';
import { JOB_MARK, MEANING_MARK } from '../lib/round.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';

process.env.P4_SPOOL_DIR = mkdtempSync(join(tmpdir(), 'p4-preflight-spool-'));

const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };
const P = (n) => `/p/proddy/${n}`;
const MODULES = ['dates', 'orders', 'report', 'misc'];

const DATES = ({ bound = '1 to 31', sep = false } = {}) => `/**
 * @typedef {Object} Day
 * @property {number} n
 * @bound n: whole number, ${bound}
 */
/**
 * @param {string} text
 * @returns {Day}
 */
export function parseDay(text) { return { n: Number(text) }; }
/**
 * @param {Day} d${sep ? '\n * @param {string} sep' : ''}
 * @returns {string}
 */
export function formatDay(d${sep ? ', sep' : ''}) { return String(d.n)${sep ? ' + sep' : ''}; }
`;
// orders hands back dates' Day: its record names the kind, and its bound lines, by reference
const ORDERS = "import { parseDay } from '../dates/index.mjs';\n/** @import { Day } from '../dates/index.mjs' */\n/**\n * @param {string} t\n * @returns {Day}\n */\nexport function orderDay(t) { return parseDay(t); }\n";
const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
const product = (over = {}) => {
  const f = withUsesFiles({
    'process.json': config({ ...READER, ...over }),
    'process/modules/order.txt': 'dates\norders\nreport\nmisc\n',
    ...Object.fromEntries(MODULES.map((m) => [`process/modules/${m}.json`, entry(m)])),
    'src/dates/index.mjs': DATES(),
    'src/orders/index.mjs': ORDERS,
    'src/report/index.mjs': "import { formatDay } from '../dates/index.mjs';\n/** @param {number} n @returns {string} */\nexport const show = (n) => formatDay({ n });\n",
    'src/misc/index.mjs': '/** @param {number} n @returns {number} */\nexport const twice = (n) => n * 2;\n',
    'test/orders/index.test.mjs': "import { orderDay } from '../../src/orders/index.mjs';\norderDay('3');\n",
  });
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k.endsWith('.uses.json') ? usesText(v) : v]));
};

/** A product in store mode (its uses data in the store only), with a tranche branch on its origin. */
function migrated() {
  const root = makeRepo(product(STATE));
  const svc = memoryStore({ product: 'proddy' });
  const { ctx } = ctxFor(root, fakeGitHub(), { serviceCall: svc.call });
  const tip = git(['rev-parse', 'HEAD'], { cwd: root });
  sendUsesProjections(ctx, tip);
  svc.call(null, P('events'), { method: 'POST', body: { key: `uses.migrated:${tip}`, kind: 'uses.migrated', body: { tip, main: null, modules: MODULES.length } } });
  git(['rm', '-q', ...MODULES.map((m) => `process/modules/${m}.uses.json`)], { cwd: root });
  git(['commit', '-q', '-m', 'the uses files deleted: the store holds them'], { cwd: root });
  git(['branch', '-q', 'tranche'], { cwd: root });
  git(['push', '-q', 'origin', 'main', 'tranche'], { cwd: root });
  return { root, svc };
}
const fresh = (x) => { const gh = fakeGitHub(); return ctxFor(x.root, gh, x.svc ? { serviceCall: x.svc.call } : {}); };
const records = (svc, from = 0) => svc.posted.slice(from).filter((e) => e.kind === 'iface.record');
const flight = (out) => out.filter((l) => /^ {2}|^pre-flight|^note: (the store|the pre-flight)/.test(l)).join('\n');

test('push: the preflight says which items of the job\'s module change and whom they would tell; the tip\'s record worked out once, then read from the store', (t) => {
  const x = migrated();
  git(['checkout', '-q', '-b', 'job/dates.2', 'tranche'], { cwd: x.root });
  commit(x.root, { 'src/dates/index.mjs': DATES({ sep: true }) });
  const tip = git(['rev-parse', 'tranche'], { cwd: x.root });
  let n = x.svc.posted.length;
  const a = fresh(x);
  assert.equal(push(a.ctx, { _: [] }), 0);
  const first = flight(a.out);
  assert.match(first, new RegExp(`^pre-flight of dates against tranche at ${tip.slice(0, 10)} \\([\\d.]+ s; the tip's side from the code\\): what its merge would tell, at most; notify decides at the merge, and nothing is refused$`, 'm'));
  assert.match(first, /^ {2}formatDay: cannot stand in$/m);
  assert.match(first, /^ {2}would tell, by the items they use \(1\): report \(formatDay\)$/m, 'report uses formatDay; orders, which uses parseDay alone, is not named');
  assert.match(first, /a change to stated types alone tells only a user whose uses no longer type-check/);
  // the tip's record, worked out from the code, is sent for the job's later pushes
  const sent = records(x.svc, n);
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].body.module, sent[0].body.commit, sent[0].body.digest, sent[0].body.means_version], ['dates', tip, moduleDigest(x.root, tip, 'dates'), meansVersion()]);
  assert.ok(sent[0].body.bytes > 0 && sent[0].body.bytes === JSON.stringify(sent[0].body.record).length);
  assert.ok(x.svc.s.iface.dates.length === 1);
  // pushed again: the tip has not moved, so its record is the store's, and nothing more is sent
  commit(x.root, { 'src/dates/index.mjs': `${DATES({ sep: true })}// again\n` });
  n = x.svc.posted.length;
  const b = fresh(x);
  assert.equal(push(b.ctx, { _: [] }), 0);
  assert.match(flight(b.out), /the tip's side from the store\)/);
  assert.match(flight(b.out), /^ {2}formatDay: cannot stand in$/m);
  assert.deepEqual(records(x.svc, n), []);
  assert.ok(x.svc.reads.some((r) => r.startsWith('GET /iface?module=dates&digest=')));
  // what the preflight took here, worked out from the code and read from the store (its own line says)
  const took = (out) => /^pre-flight of dates .*\(([\d.]+) s;/m.exec(flight(out))?.[1];
  t.diagnostic(`pre-flight of a small module: ${took(a.out)} s with the tip's side worked out, ${took(b.out)} s with it read from the store`);
  // a push that changes none of the module's files: nothing is compared
  git(['checkout', '-q', '-b', 'job/misc.3', 'tranche'], { cwd: x.root });
  commit(x.root, { 'README.md': 'more\n' });
  const c = fresh(x);
  assert.equal(push(c.ctx, { _: [] }), 0);
  assert.match(flight(c.out), /^pre-flight of misc: this branch changes none of misc's files; its merge tells no one of misc$/m);
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('a record holds only its module\'s facts: a provider\'s change since the tip\'s record was made is not taken for the job\'s change, where the means written out in full differ', () => {
  const x = migrated();
  git(['checkout', '-q', '-b', 'job/orders.4', 'tranche'], { cwd: x.root });
  commit(x.root, { 'test/orders/more.test.mjs': "import { orderDay } from '../../src/orders/index.mjs';\norderDay('4');\n" });
  const t1 = git(['rev-parse', 'tranche'], { cwd: x.root });
  const a = fresh(x);
  assert.equal(push(a.ctx, { _: [] }), 0);
  assert.match(flight(a.out), /the tip's side from the code\)/);
  assert.match(flight(a.out), /^ {2}no item of orders changes$/m);
  // the record names dates' Day, and its bound lines, by reference
  const held = decodeRecord(JSON.parse(x.svc.q("SELECT body FROM events WHERE kind = 'iface.record'").at(-1).body).record);
  assert.deepEqual(held.orderDay.handsBack, { k: 'named', name: 'dates.Day' });
  assert.deepEqual(held.orderDay.bounds, ['the bound lines of dates.Day']);
  // a dates job narrows Day's bound and merges into the tranche: orders' files are as they were, so its record still stands
  git(['checkout', '-q', 'tranche'], { cwd: x.root });
  const t2 = commit(x.root, { 'src/dates/index.mjs': DATES({ bound: '1 to 30' }) }, 'Merge job/dates.5');
  git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
  assert.equal(moduleDigest(x.root, t1, 'orders'), moduleDigest(x.root, t2, 'orders'));
  // written out in full, orders' means differ between the two tips (the provider's bound is in them) ...
  const base = mkdtempSync(join(tmpdir(), 'p4-full-'));
  const full = changedItems(loadTree(writeOut(x.root, t1, base)), loadTree(writeOut(x.root, t2, base)), 'orders').changed.map((c) => `${c.item}: ${c.changes}`);
  assert.deepEqual(full, ['orderDay: bound changed']);
  // ... but the job's next push, its branch brought up to the tranche, reads the stored record and finds nothing of orders changed
  git(['checkout', '-q', 'job/orders.4'], { cwd: x.root });
  git(['merge', '-q', '--no-edit', 'tranche'], { cwd: x.root });
  const n = x.svc.posted.length;
  const b = fresh(x);
  assert.equal(push(b.ctx, { _: [] }), 0);
  assert.match(flight(b.out), /the tip's side from the store\)/);
  assert.match(flight(b.out), /^ {2}no item of orders changes$/m);
  assert.deepEqual(records(x.svc, n), []);
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('notify sends each changed module\'s record after the merge, which a later job\'s preflight reads; the store keeps two of a module, the older retired to a stub', () => {
  const x = migrated();
  const merge = (branch, files, n) => {
    git(['checkout', '-q', '-b', branch, 'tranche'], { cwd: x.root });
    commit(x.root, files);
    const head = git(['rev-parse', 'HEAD'], { cwd: x.root });
    git(['checkout', '-q', 'tranche'], { cwd: x.root });
    git(['merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch], { cwd: x.root });
    const sha = git(['rev-parse', 'HEAD'], { cwd: x.root });
    git(['push', '-q', 'origin', 'tranche'], { cwd: x.root });
    git(['checkout', '-q', 'main'], { cwd: x.root });
    sendMergedUses(fresh(x).ctx, { branch, pr: n, commit: sha, head });
    const gh = fakeGitHub(); converted(gh, MODULES);
    gh.s.prs.push({ number: n, state: 'closed', merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: sha, head: { ref: branch, sha: head }, base: { ref: 'tranche' } });
    const { ctx, out } = ctxFor(x.root, gh, { serviceCall: x.svc.call });
    const from = x.svc.posted.length;
    assert.equal(notifyCmd(ctx, n), 0);
    return { sha, out, sent: records(x.svc, from) };
  };
  const m1 = merge('job/dates.7', { 'src/dates/index.mjs': DATES({ bound: '1 to 30' }) }, 7);
  assert.deepEqual(m1.sent.map((e) => [e.body.module, e.body.commit, e.body.digest]), [['dates', m1.sha, moduleDigest(x.root, m1.sha, 'dates')]]);
  // a later dates job's preflight reads that record: nothing is worked out from the tip's code
  git(['checkout', '-q', '-b', 'job/dates.8', 'tranche'], { cwd: x.root });
  commit(x.root, { 'src/dates/index.mjs': DATES({ bound: '1 to 30', sep: true }) });
  const a = fresh(x);
  const from = x.svc.posted.length;
  assert.equal(push(a.ctx, { _: [] }), 0);
  assert.match(flight(a.out), /the tip's side from the store\)/);
  assert.deepEqual(records(x.svc, from), []);
  git(['checkout', '-q', 'main'], { cwd: x.root });
  // two more merges of dates: the store keeps the newest two records, the oldest event's body a stub that folds the same
  const m2 = merge('job/dates.9', { 'src/dates/index.mjs': DATES({ bound: '1 to 29' }) }, 9);
  merge('job/dates.10', { 'src/dates/index.mjs': DATES({ bound: '1 to 28' }) }, 10);
  assert.deepEqual(x.svc.s.iface.dates.map((e) => e.commit), [m2.sha, git(['rev-parse', 'tranche'], { cwd: x.root })]);
  const bodies = x.svc.q("SELECT body FROM events WHERE kind = 'iface.record' ORDER BY seq").map((r) => JSON.parse(r.body));
  assert.deepEqual(bodies.map((b) => [b.commit === m1.sha, 'record' in b, b.retired ?? false]).filter(([first]) => first), [[true, false, true]]);
  const before = JSON.stringify(x.svc.s.iface);
  x.svc.refoldFold();
  assert.equal(JSON.stringify(x.svc.s.iface), before, 'a refold over the stub gives the same index');
  assert.equal(x.svc.call(null, `${P('iface')}?module=dates&digest=${moduleDigest(x.root, m1.sha, 'dates')}&means_version=${meansVersion()}&reader=${encodeURIComponent(bodies[0].reader)}`).none, true);
});

test('the preflight prints only: a store that cannot be asked, or does not take the record, is a note and the push stands', () => {
  const x = migrated();
  git(['checkout', '-q', '-b', 'job/dates.2', 'tranche'], { cwd: x.root });
  commit(x.root, { 'src/dates/index.mjs': DATES({ sep: true }) });
  x.svc.o.noIface = true;
  x.svc.o.refuseKinds = ['iface.record'];
  const a = fresh(x);
  assert.equal(push(a.ctx, { _: [] }), 0);
  const said = flight(a.out);
  assert.match(said, /^note: the store could not be asked for dates's interface record \(.*\); worked out from the code$/m);
  assert.match(said, /^note: the store did not take the interface record of dates at [0-9a-f]{10} \(.*\); it is a cache, worked out again from the code where it is needed$/m);
  assert.match(said, /^ {2}formatDay: cannot stand in$/m);
  assert.equal(x.svc.s.iface, undefined);
  git(['checkout', '-q', 'main'], { cwd: x.root });
});

test('with no store (the GitHub backend) the preflight works both sides out from the code and reads the uses files at the tip', () => {
  const root = makeRepo(product());
  git(['branch', '-q', 'tranche'], { cwd: root });
  git(['push', '-q', 'origin', 'tranche'], { cwd: root });
  git(['checkout', '-q', '-b', 'job/dates.2', 'tranche'], { cwd: root });
  commit(root, { 'src/dates/index.mjs': DATES({ sep: true }) });
  const a = ctxFor(root, fakeGitHub());
  assert.equal(push(a.ctx, { _: [] }), 0);
  const said = flight(a.out);
  assert.match(said, /the tip's side from the code\)/);
  assert.match(said, /^ {2}would tell, by the items they use \(1\): report \(formatDay\)$/m);
  assert.ok(readUses(root, 'report'), 'the uses files stay the data');
  // a conversion's push compares nothing: its merge tells no one
  git(['checkout', '-q', '-b', 'job/misc.5', 'tranche'], { cwd: root });
  commit(root, { 'src/misc/index.mjs': '/** @param {number} n @returns {number} */\nexport const twice = (n) => n + n;\n' });
  const gh = fakeGitHub();
  const pr = gh.createPR('o/product', { head: 'job/misc.5', base: 'tranche', title: 'misc', draft: true });
  gh.addComment('o/product', pr.number, block(JOB_MARK, { module: 'misc', work: ['conversion: bring the module into the coding standard'], kind: 'conversion' }));
  const c = ctxFor(root, gh);
  assert.equal(push(c.ctx, { _: [] }), 0);
  assert.match(flight(c.out), /^pre-flight of misc: this is misc's conversion, whose merge tells no one$/m);
  assert.doesNotMatch(c.out.join('\n'), /declare/);
  // a change of meaning declared on a conversion is recorded as on any job, and the push says no notice carries it: a note,
  // the push's answer unchanged
  assert.equal(push(c.ctx, { _: ['doubles; adds to itself'], meaning: 'twice' }), 0);
  const first = c.out.join('\n');
  assert.match(first, /^declared on pull request 1: a change of meaning of twice \(doubles; adds to itself\)$/m);
  assert.match(first, /^note: pull request 1 is misc's conversion, and a conversion's merge tells no one: no user is told by notice of the change of meaning declared of twice\. Report it to ARCH, who places it\.$/m);
  assert.doesNotMatch(first, /pre-flight of misc: its pull request declares/); // said once, where it is declared
  assert.deepEqual(gh.s.comments.map((x) => parseBlock(x.body, MEANING_MARK)?.data).filter(Boolean), [{ meaning: [{ item: 'twice', line: 'doubles; adds to itself' }] }]);
  // a later push of the conversion, declaring nothing itself, says it of what the pull request holds
  c.out.length = 0;
  assert.equal(push(c.ctx, { _: [] }), 0);
  assert.match(flight(c.out), /^pre-flight of misc: its pull request declares a change of meaning of twice: no user is told of it by notice, as a conversion's merge tells no one\. Report it to ARCH, who places it\.$/m);
  assert.doesNotMatch(c.out.join('\n'), /^note: pull request 1 is misc's conversion/m);
  git(['checkout', '-q', 'main'], { cwd: root });
});

test('a record is the means by reference, each part once, and reads back the same; its comparison is notify\'s', () => {
  const root = makeRepo(product());
  const sha = git(['rev-parse', 'HEAD'], { cwd: root });
  const tree = loadTree(writeOut(root, sha, mkdtempSync(join(tmpdir(), 'p4-rec-'))));
  moduleMeans(tree, 'orders');
  const items = interfaceRecord(meansSideOf(tree, 'orders'), 'orders');
  const enc = encodeRecord(items);
  assert.deepEqual(decodeRecord(JSON.parse(JSON.stringify(enc))), JSON.parse(JSON.stringify(items)));
  assert.equal(decodeRecord({ ...enc, form: 99 }), null, 'a record of another form is not read');
  moduleMeans(tree, 'dates');
  const dates = interfaceRecord(meansSideOf(tree, 'dates'), 'dates');
  assert.equal(dates.Day.handsBack.name, 'dates.Day', 'a module\'s own kind is written out');
  assert.ok(dates.Day.handsBack.props.n);
  const { changed, added } = compareRecords(dates, { ...dates, formatDay: { ...dates.formatDay, bounds: ['n: whole number, 1 to 5'] }, newOne: dates.parseDay });
  assert.deepEqual(changed.map((c) => [c.item, c.words]), [['formatDay', ['bound changed']]]);
  assert.deepEqual(added, ['newOne']);
});

test('the preflight says as notify does of a change that only accepts more: no place outside the standard, save one reading files by path or starting a program, and no order fault', () => {
  const rows = [
    { module: 'loose', row: { k: 'outside', v: { rule: 'R2', mayRefer: ['dates'] } } },
    { module: 'wild', row: { k: 'outside', v: { rule: 'R1', mayRefer: ['^'] } } },
    { module: 'reader', row: { k: 'outside', v: { rule: 'S5', mayRefer: ['dates'] } } },
    { module: 'starter', row: { k: 'outside', v: { rule: 'S6', mayRefer: ['dates'] } } },
    { module: 'early', row: { k: 'order-fault', v: { provider: 'dates', item: 'formatDay' } } },
    { module: 'orders', row: { k: 'use', v: { provider: 'dates', item: 'parseDay', type: 'call' } } },
  ];
  const said = (changed) => { const t = wouldTell('dates', changed, rows); return { byItem: [...t.byItem.keys()], any: [...t.any.keys()], wild: t.wild, only: t.acceptsMoreOnly }; };
  const more = { item: 'parseDay', words: ['accepts more'], inPlace: true };
  // every changed item only accepts more: its users by their uses (notify asks the type checker), and the places that
  // read its files
  assert.deepEqual(said([more]), { byItem: ['orders'], any: ['reader', 'starter'], wild: [], only: true });
  assert.deepEqual(said([more, { item: 'formatDay', words: ['accepts more'], inPlace: true }]), { byItem: ['orders'], any: ['reader', 'starter'], wild: [], only: true });
  // any other word, on that item or on another: as before
  const before = { byItem: ['orders'], any: ['loose', 'reader', 'starter', 'early'], wild: ['wild'], only: false };
  // accepting more that is not shown to be in place (a parameter added; a record that does not say): as before
  assert.deepEqual(said([{ item: 'parseDay', words: ['accepts more'] }]), before);
  assert.deepEqual(said([more, { item: 'formatDay', words: ['accepts more'] }]), before);
  assert.deepEqual(said([{ item: 'parseDay', words: ['accepts more', 'hands back differently'] }]), before);
  assert.deepEqual(said([{ item: 'parseDay', words: ['cannot stand in'] }]), before);
  assert.deepEqual(said([{ item: 'parseDay', words: ['bound changed'] }]), before);
  assert.deepEqual(said([more, { item: 'formatDay', words: ['removed'] }]), before);
  // the comparison of two records carries it: a parameter's kind widened is in place, a parameter added is not
  const rec = (items) => ({ f: { kind: 'function', accepts: { k: 'params', items }, handsBack: { k: 'prim', n: 'number' }, bounds: [] } });
  const text = { k: 'prim', n: 'string' }, num = { k: 'prim', n: 'number' };
  const cmp = (b, a) => compareRecords(rec(b), rec(a)).changed.map((c) => [c.words, c.inPlace ?? false]);
  assert.deepEqual(cmp([{ t: text }], [{ t: { k: 'union', of: [num, text] } }]), [[['accepts more'], true]]);
  assert.deepEqual(cmp([{ t: text }], [{ t: text }, { t: num, opt: true }]), [[['accepts more'], false]]);
  assert.deepEqual(cmp([{ t: text }], [{ t: text, opt: true }]), [[['accepts more'], false]]);
  // no changed item: as before
  assert.deepEqual(said([]), { ...before, byItem: [] });
});

test('the means version is a digest of the means-making code: MEANS_FILES is the import closure of means.mjs in its folder, and the two descriptions', () => {
  const dir = new URL('../lib/notice/', import.meta.url);
  const seen = new Set(['means.mjs']);
  const todo = ['means.mjs'];
  while (todo.length) {
    const f = todo.pop();
    for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/^import [^;]*? from '\.\/([\w.-]+\.mjs)';/gm)) if (!seen.has(m[1])) { seen.add(m[1]); todo.push(m[1]); }
  }
  for (const f of seen) assert.ok(MEANS_FILES.includes(f), `${f} is in the closure of means.mjs`);
  for (const f of MEANS_FILES) assert.ok(readdirSync(dir).includes(f), f);
  assert.ok(MEANS_FILES.includes('iface.mjs') && MEANS_FILES.includes('node.d.ts') && MEANS_FILES.includes('host.d.ts'));
  assert.match(meansVersion(), /^[0-9a-f]{32}$/);
});
