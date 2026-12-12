// A notice's full reasons in the store (noticestore.mjs, noticemigrate.mjs; the owner's decision of 10 Dec 2026). Where the
// store takes them, notify sends each told module's whole set before it writes anything on GitHub, and a job block and a
// waiting-work entry name the set by a pointer; every reader gets the same reasons as the comment form gave, so the same
// modules are told and the same tests chosen; a set that cannot be read runs the whole module; the required run's verdict is
// the same; the store retires a set when its job ends; notice migrate, verify and export move waiting notices and back; and
// with no store, or a store that does not say it takes them, notify does exactly what it did.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRINT_REASONS, PRINT_REASON_CHARS, branch, close, merge, open, stateWrite } from '../lib/commands.mjs';
import { notifyCmd, relatedCmd } from '../lib/notify.mjs';
import { block, parseBlock } from '../lib/github.mjs';
import { NOTICE_MARK, jobBlockBodies, writeJobBlock } from '../lib/noticecomments.mjs';
import { noticeExport, noticeMigrate, noticeVerify } from '../lib/noticemigrate.mjs';
import { PIECE_MAX, STORE_GUARD, blockReasons, firstReasons, guardReason, jobView, pieces, pointer, readReasons, reasonsOf, reasonsSet, sendCleared, sendReasons } from '../lib/noticestore.mjs';
import { JOB_MARK, USES_MARK, jobBlockOf } from '../lib/round.mjs';
import { create } from '../lib/state.mjs';
import { TEST_MARK } from '../lib/testrecord.mjs';
import { recordsOf, testCmd, verdict } from '../lib/testrun.mjs';
import { Fail, git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';

const DATES = (bound = '1 to 31') => `/**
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
 * @param {Day} d
 * @returns {string}
 */
export function formatDay(d) { return String(d.n); }
`;
const ORDERS = `import { parseDay } from '../dates/index.mjs';\n/**\n * @param {string} t\n * @returns {number}\n */\nexport function orderDay(t) { return parseDay(t).n; }\n`;
const entry = (name, uses = []) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], uses });
const READER = { language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } };
const STATE = { state: { url: 'https://svc.example', product: 'proddy' } };
const productFiles = (store) => withUsesFiles({
  'process.json': config({ ...READER, ...(store ? STATE : {}) }),
  'process/modules/order.txt': 'dates\norders\nreport\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders', ['dates']),
  'process/modules/report.json': entry('report', ['dates']),
  'src/dates/index.mjs': DATES(),
  'src/orders/index.mjs': ORDERS,
  'src/report/index.mjs': `import { formatDay } from '../dates/index.mjs';\n/** @param {number} n @returns {string} */\nexport const show = (n) => formatDay({ n });\n`,
  'test/orders/index.test.mjs': `import { orderDay } from '../../src/orders/index.mjs';\norderDay('3');\n`,
  'src/orders/plain.mjs': '/** @returns {number} */\nexport function plain() { return 1; }\n',
  'test/orders/plain.test.mjs': `import { plain } from '../../src/orders/plain.mjs';\nplain();\n`,
  'test/report/index.test.mjs': `import { show } from '../../src/report/index.mjs';\nshow(3);\n`,
});

/**
 * A product on its tranche branch: orders has an open told job (pull request 20, its branch pushed, a function no test reaches added), report
 * has none, and pull request 7, a change of dates' bound, is merged into the tranche. `form`: 'store' (its store takes a
 * notice's reasons), 'answered' (a store that also counts an open job's notices, caps.notice_answered: it declares the three
 * modules converted and holds orders' job open), 'comments' (a store from before them) or 'github' (no store).
 */
function product(form = 'store') {
  const store = form !== 'github';
  const root = makeRepo(productFiles(store));
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  const gh = fakeGitHub();
  converted(gh, ['dates', 'orders', 'report']);
  git(['checkout', '-q', '-b', 'job/orders.2'], { cwd: root });
  const head = commit(root, { 'src/orders/extra.mjs': '/** @returns {number} */\nexport function extra() { return 3; }\n' }, 'the told job');
  git(['push', '-q', 'origin', 'job/orders.2'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  gh.s.prs.push({ number: 20, state: 'open', draft: true, html_url: 'https://github.test/o/product/pull/20', head: { ref: 'job/orders.2', sha: head }, base: { ref: 'tranche' } });
  gh.addComment('o/product', 20, block(JOB_MARK, { module: 'orders', work: ['notice from dates (pull request 3)'], kind: 'told', uses: [{ module: 'dates', item: 'old' }] }, 'words kept'));
  git(['checkout', '-q', '-b', 'job/dates.7'], { cwd: root });
  commit(root, { 'src/dates/index.mjs': DATES('1 to 30') }, 'the job');
  git(['checkout', '-q', 'main'], { cwd: root });
  git(['merge', '-q', '--no-ff', '-m', 'Merge pull request #7', 'job/dates.7'], { cwd: root });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: root });
  gh.s.prs.push({ number: 7, state: 'closed', merged_at: '2026-11-20T10:00:00Z', closed_at: '2026-11-20T10:00:00Z', merge_commit_sha: git(['rev-parse', 'HEAD'], { cwd: root }), head: { ref: 'job/dates.7', sha: 'h'.repeat(40) }, base: { ref: 'tranche' } });
  gh.s.next = 30;
  const svc = memoryStore({ product: 'proddy' });
  svc.o.noCaps = form === 'comments';
  svc.o.answered = form === 'answered';
  if (form === 'answered') {
    const send = (kind, body) => svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: `${kind}:${JSON.stringify(body)}`, kind, body } });
    send('module.declared', { modules: ['dates', 'orders', 'report'].map((name, i) => ({ name, order: i + 1, uses: i ? ['dates'] : [], converted: true })) });
    send('job.opened', { pr: 20, module: 'orders' });
  }
  if (!store) create(gh, 'o/product', ['waiting-work'], () => {});
  const w = watched(gh, svc);
  // where the store counts notices, a told module with no open job has its related tests run (noticeanswer.mjs); here they fail,
  // so it waits as these tests expect (notice-answer.test.mjs tests the answer)
  const failing = () => [{ ok: false, check: { code: 0 }, failed: 1, code: 1 }];
  const { ctx, out } = ctxFor(root, gh, store ? { serviceCall: w.call, answerRunner: failing } : {});
  return { root, gh, svc, w, ctx, out };
}

/** One timeline of the store's requests and GitHub's writes, as they happen. */
function watched(gh, svc) {
  const line = [];
  for (const k of ['addComment', 'editComment', 'createIssue', 'editIssue', 'createPR']) {
    const was = gh[k];
    if (typeof was === 'function') gh[k] = (...a) => { line.push(`github ${k}`); return was(...a); };
  }
  const call = (cfg, path, o = {}) => {
    line.push(`store ${o.method || 'GET'} ${path.replace('/p/proddy', '').split('?')[0]}${o.body?.kind ? ` ${o.body.kind}` : ''}`);
    // the module states are worked out from GitHub (a store without these views), as open does then
    if (/\/build-(states|plan)$/.test(path) || (/\/build-states\?/.test(path) && !svc.o.answered)) throw new Fail('the state service answered 404: no such view');
    return svc.call(cfg, path, o);
  };
  return { line, call };
}
const noticeData = (gh, n) => gh.s.comments.filter((c) => c.on === n).map((c) => parseBlock(c.body, NOTICE_MARK)?.data).filter(Boolean);
const posted = (svc, kind = 'notice.reasons') => svc.posted.filter((e) => e.kind === kind);
const sha = (x) => createHash('sha256').update(x).digest('hex');
const waiting = (p) => p.svc.call(null, '/p/proddy/records')['waiting-work']?.data?.work || [];
const blockOn = (p, n) => jobBlockOf(p.gh.comments('o/product', n)).data;
// what a command printed, without the commits two products do not share and the lines that say where the reasons are kept
const said = (out) => out.filter((x) => !/^pull request 7: before|^the uses of \d+ of|^related tests of|^the notice from dates is written|are in the store, for/.test(x));
const POINTER = (reasons) => ({ from: 'dates', merged: 7, store: true, reasons: reasons.length, digest: sha(JSON.stringify(reasons)) });

test('a text is cut into pieces that each fit one event once written as JSON, and joined are the text', () => {
  const plain = 'a'.repeat(1000);
  assert.deepEqual(pieces(plain, 300).map((p) => p.length), [300, 300, 300, 100]);
  assert.deepEqual(pieces('', 300), ['']);
  const hard = `${'"\\\n\u0001'.repeat(200)}${'\u{1F600}'.repeat(100)}\ud800 end${'é'.repeat(50)}`;
  for (const max of [7, 10, 64, 300]) {
    const cut = pieces(hard, max);
    assert.equal(cut.join(''), hard);
    for (const p of cut) {
      assert.ok(JSON.stringify(p).length - 2 <= max, `a piece of ${JSON.stringify(p).length - 2} for ${max}`);
      assert.ok(!/[\ud800-\udbff]$/.test(p) || p.endsWith('\ud800'), 'no surrogate pair is cut in two');
    }
  }
  // a single reason of megabytes: cut by characters, every event under the store's bound for one body
  const reasons = [{ module: 'dates', item: 'parseDay', before: `"quoted"\n`.repeat(150000), after: 'x' }, { module: 'dates', item: 'Day' }];
  const set = reasonsSet(7, 'dates', 'orders', reasons);
  assert.ok(set.of > 5 && set.count === 2 && set.bytes === JSON.stringify(reasons).length);
  for (const e of set.events) assert.ok(JSON.stringify(e.body).length <= 256 * 1024 && e.key.length <= 200);
  assert.equal(set.events.map((e) => e.body.text).join(''), JSON.stringify(reasons));
  assert.equal(set.digest, sha(JSON.stringify(reasons)));
  assert.equal(new Set(set.events.map((e) => e.key)).size, set.of);
  assert.ok(PIECE_MAX < 256 * 1024);
  assert.ok(reasonsSet(7, 'p'.repeat(100), 'm'.repeat(100), []).events[0].key.length <= 200, 'long names: the key still fits');
  assert.deepEqual(reasonsSet(7, 'dates', 'orders', undefined).events.map((e) => e.body.text), ['[]']);
});


test('the store form and the comment form tell the same modules the same reasons, and choose the same related tests', () => {
  const c = product('comments');
  const s = product('store');
  assert.equal(notifyCmd(c.ctx, 7), 0);
  assert.equal(notifyCmd(s.ctx, 7), 0);
  // the comment form: reasons in orders' job block and in a notice comment for report
  const cBlock = blockOn(c, 20);
  const forOrders = cBlock.uses.slice(1);
  const forReport = noticeData(c.gh, 7)[0].users.report;
  assert.ok(forOrders.length >= 1 && forReport.length >= 1);
  assert.deepEqual(waiting(c), [{ module: 'report', kind: 'notice', from: 'dates', merged: 7 }]);
  // the store form: every set in the store before the first write on GitHub; pointers, one guard reason, no notice comment
  const first = s.w.line.findIndex((x) => x.startsWith('github '));
  const sets = s.w.line.flatMap((x, i) => (x.endsWith('notice.reasons') ? [i] : []));
  assert.ok(sets.length === 2 && sets.every((i) => i < first), s.w.line.join('\n'));
  assert.ok(s.w.line.indexOf('store POST /events notice.carried') > first && s.w.line.indexOf('store POST /events notice.arrived') > first);
  const sBlock = blockOn(s, 20);
  assert.deepEqual(sBlock.notices, [POINTER(forOrders)]);
  assert.deepEqual(sBlock.uses, [{ module: 'dates', item: 'old' }, { module: 'dates', whole: STORE_GUARD }]);
  assert.deepEqual([sBlock.work, sBlock.notice_seq, sBlock.kind, sBlock.uses_parts], [cBlock.work, cBlock.notice_seq, cBlock.kind, undefined]);
  assert.equal(noticeData(s.gh, 7).length, 0, 'no notice comment is written');
  assert.equal(s.w.line.filter((x) => x.startsWith('github ')).length, 1, 'one write on GitHub: the job block');
  assert.deepEqual(waiting(s), [{ module: 'report', kind: 'notice', ...POINTER(forReport) }]);
  assert.deepEqual(posted(s.svc, 'notice.carried').map((e) => e.body), [{ job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }] }]);
  // the same modules told, and the store's own notice events the very same
  const arrived = (p) => posted(p.svc, 'notice.arrived').map((e) => e.body);
  assert.deepEqual(arrived(s), arrived(c));
  assert.deepEqual(said(s.out), said(c.out), 'notify prints the same notice');
  // every reader's reasons are the comment form's
  assert.deepEqual(blockReasons(s.ctx, sBlock), cBlock.uses);
  assert.deepEqual(reasonsOf(s.ctx, sBlock.notices, 'orders'), forOrders);
  // related <pr>: the same list
  const related = (p, n) => { p.out.length = 0; assert.equal(relatedCmd(p.ctx, n), 0); return said(p.out); };
  const list = related(c, 20);
  assert.ok(list.some((x) => /test\/orders\/index\.test\.mjs: .*a place its uses file names for a changed item/.test(x)) && list.some((x) => /left out:/.test(x)), list.join('\n'));
  assert.deepEqual(related(s, 20), list);
  // open --module for report, told with no open job: the block names the set, copies no reason; the readers get the same
  for (const p of [c, s]) { branch(p.ctx, 'job/report.2'); p.out.length = 0; p.w.line.length = 0; assert.equal(open(p.ctx, { _: [], module: 'report' }), 0); }
  const n = c.gh.s.prs.at(-1).number;
  assert.equal(s.gh.s.prs.at(-1).number, n);
  assert.deepEqual(blockOn(c, n).uses, forReport);
  assert.deepEqual(blockOn(s, n).notices, [POINTER(forReport)]);
  assert.deepEqual(blockOn(s, n).uses, [{ module: 'dates', whole: STORE_GUARD }]);
  assert.deepEqual(blockReasons(s.ctx, blockOn(s, n)), forReport);
  assert.deepEqual([blockOn(s, n).kind, blockOn(s, n).work], [blockOn(c, n).kind, blockOn(c, n).work]);
  assert.ok(!s.w.line.some((x) => x.includes('GET /notice/reasons') && s.w.line.indexOf(x) < s.w.line.indexOf('github addComment')), 'open reads no reason before it writes the block');
  assert.deepEqual(posted(s.svc, 'notice.carried').at(-1).body, { job: n, module: 'report', notices: [{ from: 'dates', merged: 7 }] });
  assert.deepEqual(waiting(s), []);
  // what open prints for the job: the block, then the notice's reasons without their before and after
  const printed = s.out.join('\n');
  assert.match(printed, new RegExp(`notice from dates \\(pull request 7\\): ${forReport.length} reason\\(s\\), in the store; the first ${forReport.length}, without their before and after:`));
  assert.match(printed, new RegExp(`p4 related ${n} lists the tests these reasons choose; p4 related ${n} --reasons prints every reason whole`));
  assert.ok(forReport.every((r) => printed.includes(`  ${JSON.stringify((({ before, after, ...rest }) => rest)(r))}`)));
  assert.deepEqual(related(s, n), related(c, n));
  // related --reasons prints every reason whole
  s.out.length = 0;
  assert.equal(relatedCmd(s.ctx, n, { reasons: true }), 0);
  assert.deepEqual(s.out.slice(1).map((x) => JSON.parse(x)), forReport);
  // a second notify for the merge changes nothing and sends no set
  const before = [JSON.stringify(s.gh.s.comments), s.svc.posted.filter((e) => e.kind !== 'iface.record').length];
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.deepEqual([JSON.stringify(s.gh.s.comments), s.svc.posted.filter((e) => e.kind !== 'iface.record').length], before);

  // The required run on GitHub reads the block's kind, module and notice_seq alone: its verdict is the same for both forms.
  const v = (data) => { try { return verdict(s.root, { base: git(['rev-parse', 'HEAD~1'], { cwd: s.root }), baseRef: 'tranche', branch: 'job/orders.2', draft: false, head: 'a'.repeat(40), jobBlock: data, record: null, log: () => {}, summary: null }); } catch (e) { return e.message; } };
  assert.equal(v(sBlock), v(cBlock));
  assert.match(String(v(sBlock)), /no pass recorded for a{40}; run p4 test/);
  const rec = { data: { result: 'pass', commit: 'a'.repeat(40), notice_seq: 1, scope: 'related' } };
  const vr = (data) => { try { return verdict(s.root, { base: git(['rev-parse', 'HEAD~1'], { cwd: s.root }), baseRef: 'tranche', branch: 'job/orders.2', draft: false, head: 'a'.repeat(40), jobBlock: data, record: rec, log: () => {}, summary: null }); } catch (e) { return e.message; } };
  assert.equal(vr(sBlock), vr(cBlock));

  // The store keeps a set while its job is open, and retires it when the job merges, or closes with nothing to change; a
  // retired set no job carries then leaves the index ('gone')
  const send = (kind, body) => s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: `${kind}:${JSON.stringify(body)}`, kind, body } });
  const kept = (m) => { const e = s.svc.s.notice_reasons[`7:dates:${m}`]; return e ? e.retired : 'gone'; };
  send('job.opened', { pr: 20, module: 'orders' });
  assert.deepEqual([kept('orders'), kept('report')], [false, false]);
  send('job.closed', { pr: n }); // closed otherwise: its set is kept
  assert.equal(kept('report'), false);
  send('job.closed', { pr: n, nothing_to_change: true });
  assert.deepEqual([kept('orders'), kept('report')], [false, 'gone']);
  send('job.merged', { pr: 20 });
  assert.equal(kept('orders'), 'gone');
  assert.equal(s.svc.log.filter((e) => e.kind === 'notice.reasons' && JSON.parse(e.body).text !== undefined).length, 0);
  assert.deepEqual(s.svc.s.notice_carried, {});
  // a set wrongly gone reads as the whole module's tests, and says so: more tests, never fewer
  s.out.length = 0;
  const lost = blockReasons(s.ctx, sBlock);
  assert.deepEqual(lost.map((r) => [r.module, r.item ?? null, !!r.whole]), [['dates', 'old', false], ['dates', null, true]]);
  assert.match(lost[1].whole, /the reasons from dates \(pull request 7\) could not be read from the store \(the store holds none\); the whole module's tests run/);
  assert.match(s.out.join('\n'), /^note: the reasons from dates \(pull request 7\) could not be read from the store/);
  const wide = related(s, 20);
  assert.ok(wide.some((x) => /test\/orders\/plain\.test\.mjs/.test(x)) && wide.some((x) => /left out: none/.test(x)), `every test of the module runs:\n${wide.join('\n')}`);
  // the other ways a set cannot be read
  const why = (data) => blockReasons({ ...s.ctx, log: () => {} }, data).at(-1).whole;
  assert.match(why({ module: 'orders', notices: [{ from: 'dates', merged: 99, store: true, reasons: 1, digest: 'x' }] }), /the store holds none/);
  assert.match(blockReasons({ ...s.ctx, log: () => {}, serviceCall: () => { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; } }, sBlock).at(-1).whole, /did not answer/);
  assert.match(blockReasons({ ...product('github').ctx, log: () => {} }, sBlock).at(-1).whole, /no store is configured/);
});

test('a block may hold both forms: its own reasons first, then each store notice\'s set in the order of its notices; a set other than the block names is not read', () => {
  const s = product('store');
  const A = [{ module: 'dates', item: 'parseDay', before: 'a', after: 'b' }]; const B = [{ module: 'dates', item: 'Day' }, { module: 'dates', item: 'formatDay' }];
  const one = sendReasons(s.ctx, 8, [{ module: 'orders', from: 'dates', uses: A }]).sets.get('dates:orders');
  const two = sendReasons(s.ctx, 9, [{ module: 'orders', from: 'report', uses: B }]).sets.get('report:orders');
  const data = {
    module: 'orders', kind: 'told',
    uses: [{ module: 'dates', item: 'inline' }, { module: 'report', whole: STORE_GUARD }, { module: 'dates', whole: STORE_GUARD }],
    notices: [{ from: 'dates', merged: 3 }, { from: 'report', merged: 9, store: true, ...two }, { from: 'dates', merged: 8, store: true, ...one }],
  };
  assert.deepEqual(blockReasons(s.ctx, data), [{ module: 'dates', item: 'inline' }, ...B, ...A]);
  assert.deepEqual(blockReasons(s.ctx, { module: 'orders', uses: [{ item: 'x' }], notices: [{ from: 'dates', merged: 3 }] }), [{ item: 'x' }], 'no pointer: as it is, the store not asked');
  // the merge told another way since: the block's pointer names the earlier set, which is not read as if it were
  sendReasons(s.ctx, 8, [{ module: 'orders', from: 'dates', uses: B }]);
  const now = blockReasons({ ...s.ctx, log: () => {} }, data);
  assert.match(now.at(-1).whole, /the store holds another set than the job block names/);
  assert.deepEqual(now.slice(0, 3), [{ module: 'dates', item: 'inline' }, ...B]);
});

test('a set the store does not record fails notify before anything is written on GitHub; run again, only what is lacking is sent', () => {
  const s = product('store');
  const comments = JSON.stringify(s.gh.s.comments);
  const call = s.w.call;
  // the store answers, and takes orders' set, but not report's
  s.ctx.serviceCall = (cfg, path, o = {}) => { if (o.body?.kind === 'notice.reasons' && o.body.body.module === 'report') { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; } return call(cfg, path, o); };
  assert.throws(() => notifyCmd(s.ctx, 7), (e) => e instanceof Fail && e.notRecorded
    && /^the store did not record the reasons of the notice from dates to report \(pull request 7\) .*run the same command again once the store answers/.test(e.message));
  assert.equal(JSON.stringify(s.gh.s.comments), comments, 'no comment is written');
  assert.ok(!s.w.line.some((x) => x.startsWith('github ')));
  assert.deepEqual(s.svc.log.map((e) => e.kind).filter((k) => /^noti/.test(k)), ['notice.reasons'], 'no notice.arrived, no notify.done');
  assert.deepEqual(waiting(s), []);
  // the store refuses the kind outright (a plain refusal): the same, and it says refused
  s.ctx.serviceCall = (cfg, path, o = {}) => { if (o.body?.kind === 'notice.reasons') throw new Fail('the state service answered 400: unknown kind notice.reasons'); return call(cfg, path, o); };
  assert.throws(() => notifyCmd(s.ctx, 7), (e) => e instanceof Fail && !e.notRecorded && /the store refused the reasons of the notice from dates to report/.test(e.message));
  // the store cannot be asked whether it takes them: the same
  s.ctx.serviceCall = (cfg, path, o = {}) => { if (path.endsWith('/uses')) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; } return call(cfg, path, o); };
  assert.throws(() => notifyCmd(s.ctx, 7), (e) => e instanceof Fail && e.notRecorded && /did not record the reasons of the notices of pull request 7/.test(e.message));
  assert.equal(JSON.stringify(s.gh.s.comments), comments);
  // nor does any other failure of that question, or an answer that is no index, fall back to writing the reasons on GitHub
  for (const bad of [() => { throw new Fail('the state service answered 404: no GET /uses'); }, () => { throw new Fail('the state service answered 403: this key reads nothing'); }, () => []]) {
    s.ctx.serviceCall = (cfg, path, o = {}) => (path.endsWith('/uses') ? bad() : call(cfg, path, o));
    assert.throws(() => notifyCmd(s.ctx, 7), (e) => e instanceof Fail && /the reasons of the notices of pull request 7/.test(e.message));
    assert.equal(JSON.stringify(s.gh.s.comments), comments);
  }
  // the job block is written but the store does not record which job carries the set: the command fails; run again, it is sent
  s.ctx.serviceCall = (cfg, path, o = {}) => { if (o.body?.kind === 'notice.carried') { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; } return call(cfg, path, o); };
  s.w.line.length = 0;
  assert.throws(() => notifyCmd(s.ctx, 7), (e) => e.notRecorded && /wrote the notice from dates into the job block of pull request 20, but the store did not record that pull request 20 carries the notices of orders/.test(e.message));
  assert.equal(s.w.line.filter((x) => x.endsWith('notice.reasons')).length, 1, 'report\'s set alone was sent');
  s.ctx.serviceCall = call;
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.deepEqual(posted(s.svc).map((e) => e.body.module), ['orders', 'report']);
  assert.deepEqual(posted(s.svc, 'notice.carried').map((e) => e.body.job), [20]);
  assert.equal(blockOn(s, 20).notices.length, 1, 'the notice is in the block once');
  assert.deepEqual(waiting(s).map((w) => [w.module, w.store]), [['report', true]]);
});

test('a set of several pieces stopped part way goes on from the piece lacking; told another way and back again, the newest whole set stands', () => {
  const { root, gh } = product();
  const svc = memoryStore({ product: 'proddy' });
  const { ctx } = ctxFor(root, gh, { serviceCall: svc.call });
  const big = (tag) => [{ module: 'dates', item: 'parseDay', before: `${tag} `.repeat(60000), after: `"${tag}"\n`.repeat(40000) }, { module: 'dates', item: 'Day', places: [{ file: 'src/orders/index.mjs', line: 6 }] }];
  const A = big('first'); const B = big('other');
  const told = (uses) => [{ module: 'orders', kind: 'notice', from: 'dates', merged: 7, uses }];
  const of = reasonsSet(7, 'dates', 'orders', A).of;
  assert.ok(of >= 3);
  let n = 0;
  ctx.serviceCall = (cfg, path, o = {}) => { if (o.body?.kind === 'notice.reasons' && (n += 1) > 2) { const e = new Error('the state service did not answer'); e.unreachable = true; throw e; } return svc.call(cfg, path, o); };
  assert.throws(() => sendReasons(ctx, 7, told(A)), (e) => e.notRecorded && /did not record the reasons of the notice from dates to orders/.test(e.message));
  assert.equal(posted(svc).length, 2);
  assert.throws(() => reasonsOf(ctx, [{ from: 'dates', merged: 7 }], 'orders'), /not every piece has come/);
  ctx.serviceCall = svc.call;
  const brief = ({ sets, ...x }) => x;
  assert.deepEqual(brief(sendReasons(ctx, 7, told(A))), { sent: ['dates:orders'], held: [], events: of - 2, bytes: reasonsSet(7, 'dates', 'orders', A).events.slice(2).reduce((x, e) => x + e.body.text.length, 0) });
  assert.equal(posted(svc).length, of, 'only the pieces lacking were sent');
  assert.deepEqual(reasonsOf(ctx, [{ from: 'dates', merged: 7 }], 'orders'), A);
  const again = sendReasons(ctx, 7, told(A));
  assert.deepEqual(brief(again), { sent: [], held: ['dates:orders'], events: 0, bytes: 0 });
  assert.deepEqual(again.sets.get('dates:orders'), { reasons: 2, digest: reasonsSet(7, 'dates', 'orders', A).digest });
  // the merge told another way (the code that reads it changed): a new set, which stands once whole
  sendReasons(ctx, 7, told(B));
  assert.deepEqual(reasonsOf(ctx, [{ from: 'dates', merged: 7 }], 'orders'), B);
  // and the first way again: its pieces' keys are held by the store, which counts them no longer, so they go under keys of this run
  const before = posted(svc).length;
  assert.deepEqual(sendReasons(ctx, 7, told(A)).sent, ['dates:orders']);
  assert.equal(posted(svc).length, before + of);
  assert.deepEqual(reasonsOf(ctx, [{ from: 'dates', merged: 7 }], 'orders'), A);
  assert.equal(readReasons(ctx, { state: { url: 'https://svc.example', product: 'proddy' } }, 7, 'dates', 'orders').pages, 1);
  // the sets replaced are retired to stubs as they go: the log holds one set's text, and the index none
  assert.ok(JSON.stringify(svc.s.notice_reasons).length < 2000);
  assert.deepEqual(svc.s.notice_reasons['7:dates:orders'].old, []);
  assert.equal(svc.log.filter((e) => e.kind === 'notice.reasons' && !JSON.parse(e.body).retired).length, of);
  // a set whose pieces are not its digest's is refused by the reader
  const seq = svc.s.notice_reasons['7:dates:orders'].seqs[0];
  const body = JSON.parse(svc.q('SELECT body FROM events WHERE seq = ?', seq)[0].body);
  svc.q('UPDATE events SET body = ? WHERE seq = ?', JSON.stringify({ ...body, text: body.text.replace('first', 'FIRST') }), seq);
  assert.throws(() => reasonsOf(ctx, [{ from: 'dates', merged: 7 }], 'orders'), (e) => e instanceof Fail && /do not give their digest/.test(e.message));
});

test('with no store, or a store that does not say it takes the reasons, notify does exactly what it did', () => {
  // no store: no request at all
  const none = product('github');
  none.ctx.serviceCall = () => { throw new Error('reached a store'); };
  assert.equal(notifyCmd(none.ctx, 7), 0);
  // a store from before the kind (its index names no such cap): asked nothing of the reasons, sent none
  const old = product('comments');
  assert.equal(notifyCmd(old.ctx, 7), 0);
  assert.equal(posted(old.svc).length + posted(old.svc, 'notice.carried').length, 0);
  assert.ok(!old.w.line.some((x) => x.includes('/notice/reasons')));
  assert.deepEqual(old.svc.log.map((e) => e.kind).filter((k) => /^noti/.test(k)), ['notice.arrived', 'notice.arrived', 'notify.done']);
  // both write the same job block and the same notice comment
  const bodies = (p) => p.gh.s.comments.filter((c) => c.on === 20 || c.on === 7).map((c) => c.body);
  assert.deepEqual(bodies(none), bodies(old));
  assert.equal(noticeData(old.gh, 7).length, 1);
  assert.deepEqual(blockOn(old, 20).notices, [{ from: 'dates', merged: 7 }]);
  assert.ok(blockOn(old, 20).uses.length > 1 && !blockOn(old, 20).uses.some((u) => u.whole));
  // a merge that tells no one asks the store nothing of the reasons
  assert.deepEqual(sendReasons(old.ctx, 7, []), { skipped: true });
});

test('notice migrate moves the waiting notices\' reasons from the comments to the store, notice verify checks both ways, notice export is the way back', () => {
  const p = product('comments');
  assert.equal(notifyCmd(p.ctx, 7), 0);
  const forReport = noticeData(p.gh, 7)[0].users.report;
  const comments = () => JSON.stringify(p.gh.s.comments);
  const was = comments();
  // a store from before the kind: refused, plainly
  assert.throws(() => noticeMigrate(p.ctx, {}), (e) => e instanceof Fail && /does not take a notice's reasons/.test(e.message));
  p.svc.o.noCaps = false; // the Worker that takes them is deployed
  p.out.length = 0;
  assert.equal(noticeVerify(p.ctx, {}), 1);
  assert.match(p.out.join('\n'), /differs: the notice from dates to report \(pull request 7\): its reasons are on GitHub only; run notice migrate\n1 difference\(s\)/);
  assert.equal(noticeMigrate(p.ctx, { modules: 'orders' }), 0, 'no waiting notice of the module named');
  assert.equal(posted(p.svc).length, 0);
  // the set read back is not the comments' reasons (a piece of it changed in the store): nothing is marked
  const realCall = p.ctx.serviceCall;
  p.ctx.serviceCall = (cfg, path, o = {}) => { const a = realCall(cfg, path, o); return path.includes('/notice/reasons?') && a?.parts?.length ? { ...a, parts: a.parts.map((x) => ({ ...x, text: x.text.replace('formatDay', 'formatDax') })) } : a; };
  assert.throws(() => noticeMigrate(p.ctx, {}), (e) => e instanceof Fail && /do not give their digest/.test(e.message));
  assert.deepEqual(waiting(p), [{ module: 'report', kind: 'notice', from: 'dates', merged: 7 }], 'the waiting work is as it was');
  // a store that stops saying it takes them between the question and the send: said plainly, nothing marked
  let asked = 0;
  p.ctx.serviceCall = (cfg, path, o = {}) => { const a = realCall(cfg, path, o); if (path.endsWith('/uses') && (asked += 1) > 1) { const { notice_reasons: _n, ...caps } = a.caps; return { ...a, caps }; } return a; };
  assert.throws(() => noticeMigrate(p.ctx, {}), (e) => e instanceof Fail && /the store took no set for pull request 7/.test(e.message));
  assert.deepEqual(waiting(p), [{ module: 'report', kind: 'notice', from: 'dates', merged: 7 }]);
  p.ctx.serviceCall = realCall;
  p.out.length = 0;
  assert.equal(noticeMigrate(p.ctx, {}), 0);
  assert.deepEqual(waiting(p), [{ module: 'report', kind: 'notice', ...POINTER(forReport) }]);
  assert.equal(comments(), was, 'the notice comments and the open job\'s block are left as they are');
  assert.deepEqual(reasonsOf(p.ctx, [{ from: 'dates', merged: 7 }], 'report'), forReport);
  assert.match(p.out.join('\n'), /notice migrate: 1 waiting notice\(s\) now name their reasons in the store/);
  // again: nothing to move, nothing sent
  const n = p.svc.posted.length;
  assert.equal(noticeMigrate(p.ctx, {}), 0);
  assert.equal(p.svc.posted.length, n);
  p.out.length = 0;
  assert.equal(noticeVerify(p.ctx, {}), 0);
  assert.match(p.out.join('\n'), /notice verify: 1 waiting notice\(s\); 1 the same in the store and on GitHub, 0 in the store alone[^\n]*\nno difference/);
  p.out.length = 0;
  assert.equal(noticeVerify(p.ctx, { modules: 'report' }), 0);
  assert.match(p.out.join('\n'), /only a check of every waiting notice is the clean check/);
  // the comments' reasons no longer the store's: a difference; the entry's digest no longer the set's: a difference
  const c = p.gh.s.comments.find((x) => parseBlock(x.body, NOTICE_MARK));
  const body = c.body;
  c.body = body.replace('parseDay', 'parseDay2').replace('formatDay', 'formatDay2');
  p.out.length = 0;
  assert.equal(noticeVerify(p.ctx, {}), 1);
  assert.match(p.out.join('\n'), /the store's \d+ reason\(s\) are not the \d+ its notice comments hold/);
  c.body = body;
  sendReasons(p.ctx, 7, [{ module: 'report', from: 'dates', uses: [{ module: 'dates', item: 'other' }] }]);
  p.out.length = 0;
  assert.equal(noticeVerify(p.ctx, {}), 1);
  assert.match(p.out.join('\n'), /is not the one its entry names/);
  sendReasons(p.ctx, 7, [{ module: 'report', from: 'dates', uses: forReport }]);
  assert.equal(noticeVerify(p.ctx, {}), 0);
  // the comments cannot be read: its own difference, not "in the store alone"
  const read = p.gh.comments;
  p.gh.comments = (slug, k) => { if (k === 7) throw new Error('GitHub answered 502'); return read(slug, k); };
  p.out.length = 0;
  assert.equal(noticeVerify(p.ctx, {}), 1);
  assert.match(p.out.join('\n'), /0 the same in the store and on GitHub, 0 in the store alone[^\n]*\n  differs: the notice from dates to report \(pull request 7\): the comments could not be read \(GitHub answered 502\)/);
  p.gh.comments = read;
  // the way back refuses a set that is not the one the entry names, writing nothing
  sendReasons(p.ctx, 7, [{ module: 'report', from: 'dates', uses: [{ module: 'dates', item: 'other' }] }]);
  assert.throws(() => noticeExport(p.ctx, 7), (e) => e instanceof Fail && /is not the one its entry names .*nothing is written back/.test(e.message));
  assert.equal(comments(), was);
  assert.equal(waiting(p)[0].store, true);
  sendReasons(p.ctx, 7, [{ module: 'report', from: 'dates', uses: forReport }]);
  // the way back: the comments hold the reasons again (they were never emptied), the entry names them, the store retires the set
  assert.equal(noticeExport(p.ctx, 7), 0);
  assert.equal(readReasons(p.ctx, STATE, 7, 'dates', 'report').none, true, 'retired, and gone from the index');
  // moved again after the way back: the retired set is sent again and held whole
  assert.equal(noticeMigrate(p.ctx, {}), 0);
  assert.deepEqual(reasonsOf(p.ctx, [{ from: 'dates', merged: 7 }], 'report'), forReport);
  assert.equal(noticeVerify(p.ctx, {}), 0);
  assert.equal(noticeExport(p.ctx, 7), 0);
  assert.equal(readReasons(p.ctx, STATE, 7, 'dates', 'report').none, true, 'retired again, under a key of that run, and gone');
  assert.deepEqual(waiting(p), [{ module: 'report', kind: 'notice', from: 'dates', merged: 7 }]);
  assert.deepEqual(noticeData(p.gh, 7)[0].users.report, forReport);
  assert.equal(comments(), was);
  assert.equal(noticeExport(p.ctx, 7), 0, 'again: nothing to write back');
  // a notice the store form wrote, which never had a comment: exported, its comment is written
  const s = product('store');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  s.out.length = 0;
  assert.equal(noticeVerify(s.ctx, {}), 0);
  assert.match(s.out.join('\n'), /0 the same in the store and on GitHub, 1 in the store alone/);
  assert.equal(noticeExport(s.ctx, 7), 0);
  assert.deepEqual(noticeData(s.gh, 7).map((d) => d.users), [{ report: forReport }]);
  assert.deepEqual(waiting(s), [{ module: 'report', kind: 'notice', from: 'dates', merged: 7 }]);
});

test('a conversion\'s merge clears its module\'s waiting notices, and the store retires their sets that no job carries', () => {
  const s = product('store');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const entries = waiting(s);
  assert.equal(s.svc.s.notice_reasons['7:dates:report'].retired, false);
  // orders' set is carried by its open job: a clearing that names it does not retire it
  sendCleared(s.ctx, 'orders', [{ module: 'orders', kind: 'notice', from: 'dates', merged: 7, store: true }], { by: 31 });
  assert.equal(s.svc.s.notice_reasons['7:dates:orders'].retired, false);
  sendCleared(s.ctx, 'report', entries, { by: 31 });
  assert.equal(s.svc.s.notice_reasons['7:dates:report'], undefined, 'retired, and gone from the index');
  assert.deepEqual(posted(s.svc, 'notice.cleared').map((e) => e.body), [{ module: 'orders', notices: [{ from: 'dates', merged: 7 }] }, { module: 'report', notices: [{ from: 'dates', merged: 7 }] }]);
  // entries in the comment form are not the store's to clear
  const n = s.svc.posted.length;
  sendCleared(s.ctx, 'report', [{ module: 'report', kind: 'notice', from: 'dates', merged: 3 }], { by: 31 });
  assert.equal(s.svc.posted.length, n);
  // a refold of the log gives the same index
  const was = JSON.stringify(s.svc.s.notice_reasons);
  s.svc.refoldFold();
  assert.equal(JSON.stringify(s.svc.s.notice_reasons), was);
});

test('a retired set is not held: notify run again sends it again, the store holds it whole, and the pointer is good', () => {
  const s = product('store');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const was = reasonsOf(s.ctx, [{ from: 'dates', merged: 7 }], 'report');
  const entry = waiting(s)[0];
  sendCleared(s.ctx, 'report', waiting(s), { by: 31 });
  assert.deepEqual(readReasons(s.ctx, STATE, 7, 'dates', 'report'), { none: true }, 'retired, and gone from the index');
  s.w.line.length = 0;
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.ok(s.w.line.filter((x) => x.endsWith('notice.reasons')).length >= 1, 'the retired set is sent again');
  assert.deepEqual(reasonsOf(s.ctx, [{ from: 'dates', merged: 7 }], 'report'), was);
  assert.deepEqual(waiting(s), [entry]);
  assert.deepEqual(blockReasons(s.ctx, { module: 'report', notices: [entry] }), was);
  assert.equal(s.svc.s.notice_reasons['7:dates:report'].retired, false);
  // the log folded afresh gives the same index; and again after it is retired once more
  const idx = () => JSON.stringify(s.svc.s.notice_reasons);
  let held = idx(); s.svc.refoldFold(); assert.equal(idx(), held);
  sendCleared(s.ctx, 'report', waiting(s), { by: 32 });
  held = idx(); s.svc.refoldFold(); assert.equal(idx(), held);
  assert.equal(readReasons(s.ctx, STATE, 7, 'dates', 'report').none, true);
});

test('notify run again where an open job\'s block names another set than the one standing: the pointer is rewritten, the notice count rises, the job is messaged', () => {
  const s = product('store');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const good = blockOn(s, 20);
  const reasons = blockReasons(s.ctx, good);
  // the block names a set the merge was told as before (another digest); the store's standing set is not it
  const c = s.gh.s.comments.find((x) => x.on === 20 && parseBlock(x.body, JOB_MARK));
  const stale = { ...good, notices: [{ ...good.notices[0], reasons: 9, digest: 'e'.repeat(64) }] };
  c.body = block(JOB_MARK, stale, 'words kept');
  s.out.length = 0;
  assert.match(blockReasons(s.ctx, blockOn(s, 20)).at(-1).whole, /the store holds another set than the job block names; run notify 7 again, which names the standing set in the block/);
  s.out.length = 0; s.w.line.length = 0;
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const now = blockOn(s, 20);
  // the rewritten entry names its count, so merge tells which notice a pass before it did not answer
  assert.deepEqual(now.notices, [{ ...good.notices[0], seq: good.notice_seq + 1 }]);
  assert.equal(now.notice_seq, good.notice_seq + 1, 'the reasons differ, so a pass recorded before no longer stands');
  assert.deepEqual([now.work, now.uses, now.kind], [good.work, good.uses, good.kind]);
  assert.deepEqual(blockReasons(s.ctx, now), reasons);
  assert.match(s.out.join('\n'), /message the job of orders \(pull request 20\): the reasons of the notice from dates \(pull request 7\) changed \(9 before, \d+ now\); it runs p4 test again/);
  assert.ok(s.w.line.includes('store POST /events notice.carried'));
  // again: the block names the standing set, and nothing is written
  const body = c.body;
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.equal(c.body, body);

  // After notice migrate: the set copied from comments that were cut is replaced by the whole set at notify's next run,
  // and the job opened meanwhile has its pointer rewritten to it.
  const p = product('comments');
  assert.equal(notifyCmd(p.ctx, 7), 0);
  const nc = p.gh.s.comments.find((x) => parseBlock(x.body, NOTICE_MARK));
  const data = parseBlock(nc.body, NOTICE_MARK).data;
  const whole = data.users.report;
  const cut = whole.map(({ before, after, ...r }) => ({ ...r, cut: 'its before and after are left out: too large for one comment' }));
  nc.body = block(NOTICE_MARK, { ...data, users: { ...data.users, report: cut } }, '', 0);
  p.svc.o.noCaps = false;
  assert.equal(noticeMigrate(p.ctx, {}), 0);
  assert.deepEqual(reasonsOf(p.ctx, [{ from: 'dates', merged: 7 }], 'report'), cut, 'the store holds the reasons as the comments had them');
  branch(p.ctx, 'job/report.2');
  assert.equal(open(p.ctx, { _: [], module: 'report' }), 0);
  const n = p.gh.s.prs.at(-1).number;
  assert.deepEqual(blockOn(p, n).notices, [POINTER(cut)]);
  assert.deepEqual(blockReasons(p.ctx, blockOn(p, n)), cut);
  p.out.length = 0;
  assert.equal(notifyCmd(p.ctx, 7), 0);
  assert.deepEqual(blockOn(p, n).notices, [{ ...POINTER(whole), seq: 1 }]);
  assert.equal(blockOn(p, n).notice_seq, 1);
  assert.deepEqual(blockReasons(p.ctx, blockOn(p, n)), whole);
  assert.match(p.out.join('\n'), new RegExp(`message the job of report \\(pull request ${n}\\): the reasons of the notice from dates \\(pull request 7\\) changed`));
  // orders' open job holds the notice in the earlier form (its reasons in the block): left as it is
  assert.deepEqual(blockOn(p, 20).notices, [{ from: 'dates', merged: 7 }]);
});

test('p4 test on a told job whose set is missing, not yet whole, or retired runs the whole module\'s tests; with the set, the related ones', () => {
  const s = product('store');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  git(['checkout', '-q', 'job/orders.2'], { cwd: s.root });
  const runner = (root, scope) => scope.modules.map((m) => ({ name: m.name, ok: true, passed: 1, failed: 0, code: 0, check: { code: 0, out: '' } }));
  const c = s.gh.s.comments.find((x) => x.on === 20 && parseBlock(x.body, JOB_MARK));
  const good = blockOn(s, 20);
  const run = (data) => {
    c.body = block(JOB_MARK, data, 'words kept');
    s.out.length = 0;
    s.gh.getPR('o/product', 20).head.sha = git(['rev-parse', 'HEAD'], { cwd: s.root }); // GitHub's head follows the push test made
    assert.equal(testCmd(s.ctx, 20, { runner }), 0);
    const rec = parseBlock(s.gh.s.comments.filter((x) => x.on === 20 && parseBlock(x.body, TEST_MARK)).at(-1).body, TEST_MARK).data;
    return { files: rec.files, scope: rec.scope, out: s.out.join('\n') };
  };
  const ptr = (over) => ({ ...good, notices: [{ ...good.notices[0], ...over }], uses: [guardReason('dates')] });
  // the set whole: the related tests alone
  const related = run({ ...good, uses: [guardReason('dates')] });
  assert.deepEqual([related.scope, related.files], ['related', ['test/orders/index.test.mjs']]);
  assert.doesNotMatch(related.out, /could not be read from the store/);
  const all = ['test/orders/index.test.mjs', 'test/orders/plain.test.mjs'];
  // missing
  const missing = run(ptr({ merged: 99 }));
  assert.deepEqual(missing.files, all);
  assert.match(missing.out, /note: the reasons from dates \(pull request 99\) could not be read from the store \(the store holds none\); the whole module's tests run/);
  // not yet whole: one piece of two has come
  const big = [{ module: 'dates', item: 'parseDay', before: 'x'.repeat(300000) }];
  const set = reasonsSet(98, 'dates', 'orders', big);
  assert.ok(set.of >= 2);
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: set.events[0] });
  const partial = run(ptr({ merged: 98, reasons: 1, digest: set.digest }));
  assert.deepEqual(partial.files, all);
  assert.match(partial.out, /\(not every piece has come\); the whole module's tests run/);
  assert.match(blockReasons({ ...s.ctx, log: () => {} }, ptr({ merged: 98, reasons: 1, digest: set.digest })).at(-1).whole, /not every piece has come/);
  assert.deepEqual(firstReasons(s.ctx, { from: 'dates', merged: 98, digest: set.digest }, 'orders', 5), { why: 'not every piece has come' });
  // retired
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'job.opened:20-x', kind: 'job.opened', body: { pr: 20, module: 'orders' } } });
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'job.merged:20-x', kind: 'job.merged', body: { pr: 20 } } });
  const retired = run({ ...good, uses: [guardReason('dates')] });
  assert.deepEqual(retired.files, all);
  assert.match(retired.out, /\(the store holds none\); the whole module's tests run/); // retired, and gone from the index
});

test('open prints of a store notice its count and at most its first 40 reasons, each cut to a line, and reads only the set\'s first pieces', () => {
  const s = product('store');
  const many = Array.from({ length: 5000 }, (_, i) => ({ module: 'dates', item: `item${i}`, places: [`src/report/index.mjs:${i} show`], before: 'b'.repeat(200), after: 'a'.repeat(200), ...(i === 3 ? { changes: ['c'.repeat(2000)] } : {}) }));
  const set = sendReasons(s.ctx, 8, [{ module: 'report', from: 'dates', uses: many }]).sets.get('dates:report');
  assert.ok(reasonsSet(8, 'dates', 'report', many).of >= 8);
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'record.put:ww-many', kind: 'record.put', body: { key: 'waiting-work', data: { data: { work: [{ module: 'report', kind: 'notice', ...pointer('dates', 8, set) }] }, words: '' } } } });
  branch(s.ctx, 'job/report.2');
  s.out.length = 0; s.w.line.length = 0; s.svc.reads.length = 0;
  assert.equal(open(s.ctx, { _: [], module: 'report' }), 0);
  const lines = s.out;
  const at = lines.findIndex((x) => /^notice from dates \(pull request 8\): 5000 reason\(s\), in the store; the first 40, without their before and after:$/.test(x));
  assert.ok(at > 0, lines.join('\n').slice(0, 2000));
  const printed = lines.slice(at + 1, at + 1 + PRINT_REASONS);
  assert.equal(PRINT_REASONS, 40);
  assert.ok(printed.every((x, i) => x.startsWith(`  {"module":"dates","item":"item${i}"`) && !/"before"|"after"/.test(x)));
  assert.ok(printed.every((x) => x.length <= PRINT_REASON_CHARS + 40));
  assert.match(printed[3], / \.\.\. \(\d+ characters\)$/);
  assert.equal(lines[at + 41], '  and 4960 more');
  assert.match(lines[at + 42], /p4 related \d+ lists the tests these reasons choose; p4 related \d+ --reasons prints every reason whole/);
  assert.equal(s.svc.reads.filter((x) => x.includes('/notice/reasons')).length, 1, 'one piece of the set was read, not the set');
  assert.ok(s.out.join('\n').length < 40000, 'the printout stays small');
  // a set of one reason of megabytes: only its first pieces are read, and the count is still said
  const huge = [{ module: 'dates', item: 'Day', before: 'x'.repeat(3 * 1024 * 1024) }];
  const one = sendReasons(s.ctx, 9, [{ module: 'report', from: 'dates', uses: huge }]).sets.get('dates:report');
  s.svc.reads.length = 0;
  assert.deepEqual(firstReasons(s.ctx, pointer('dates', 9, one), 'report', 40), { count: 1, reasons: [] });
  assert.equal(s.svc.reads.length, 4);
});

test('open copies two notices of one provider, and one in the earlier form, into one block; a block with spilled parts takes a store notice; every reader reads them in order', () => {
  const s = product('store');
  const A = [{ module: 'dates', item: 'parseDay', before: 'a', after: 'b' }]; const B = [{ module: 'dates', item: 'Day' }, { module: 'dates', item: 'formatDay' }];
  const C = [{ module: 'dates', item: 'inComments', places: ['src/report/index.mjs:3 show'] }];
  const a = sendReasons(s.ctx, 8, [{ module: 'report', from: 'dates', uses: A }]).sets.get('dates:report');
  const b = sendReasons(s.ctx, 9, [{ module: 'report', from: 'dates', uses: B }]).sets.get('dates:report');
  // waiting work: a notice in the earlier form (its reasons in a notice comment on pull request 6), then two in the store
  s.gh.addComment('o/product', 6, block(NOTICE_MARK, { from: 'dates', merged: 6, part: 1, users: { report: C } }, '', 0));
  const work = [{ module: 'report', kind: 'notice', from: 'dates', merged: 6 }, { module: 'report', kind: 'notice', ...pointer('dates', 8, a) }, { module: 'report', kind: 'notice', ...pointer('dates', 9, b) }];
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'record.put:ww-three', kind: 'record.put', body: { key: 'waiting-work', data: { data: { work }, words: '' } } } });
  branch(s.ctx, 'job/report.2');
  assert.equal(open(s.ctx, { _: [], module: 'report' }), 0);
  const n = s.gh.s.prs.at(-1).number;
  const data = blockOn(s, n);
  assert.deepEqual(data.notices, [{ from: 'dates', merged: 6 }, pointer('dates', 8, a), pointer('dates', 9, b)]);
  assert.deepEqual(data.uses, [...C, guardReason('dates'), guardReason('dates')]);
  assert.deepEqual([data.kind, data.work], ['told', ['notice from dates (pull request 6)', 'notice from dates (pull request 8)', 'notice from dates (pull request 9)']]);
  assert.deepEqual(blockReasons(s.ctx, data), [...C, ...A, ...B]);
  assert.deepEqual(posted(s.svc, 'notice.carried').at(-1).body, { job: n, module: 'report', notices: [{ from: 'dates', merged: 8 }, { from: 'dates', merged: 9 }] });
  s.out.length = 0;
  assert.equal(relatedCmd(s.ctx, n, { reasons: true }), 0);
  assert.deepEqual(s.out.slice(1).map((x) => JSON.parse(x)), [...C, ...A, ...B]);

  // orders' open job holds reasons that spilled into further comments (the earlier form); the notice of pull request 7
  // reaches it in the store form: the spilled reasons stay, the pointer and its guard are added, and all are read
  const big = Array.from({ length: 40 }, (_, i) => ({ module: 'dates', item: `old${i}`, places: [`src/orders/index.mjs:${i} orderDay`, 'z'.repeat(3000)] }));
  const had = s.gh.comments('o/product', 20);
  const bodies = jobBlockBodies((uses) => ({ module: 'orders', work: ['notice from dates (pull request 3)'], kind: 'told', notices: [{ from: 'dates', merged: 3 }], uses }), '', [], big).bodies;
  assert.ok(bodies.length > 1, 'the earlier reasons spill');
  writeJobBlock(s.gh, 'o/product', 20, bodies, had);
  s.out.length = 0;
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const mixed = blockOn(s, 20);
  // the line says whose reasons spilled: the block's earlier ones, held inline, not the notice's, which are in the store
  const said = s.out.find((l) => /^message the job of orders \(pull request 20\): a notice from dates reached it/.test(l));
  assert.match(said, /reached it; its reasons are in the store, and the block's earlier reasons, held in it, were (shortened to fit it and )?spilled into \d+ further comment\(s\) on its pull request$/, said);
  assert.doesNotMatch(said, /its reasons go on in/);
  const raw = parseBlock(s.gh.s.comments.find((x) => x.on === 20 && parseBlock(x.body, JOB_MARK)).body, JOB_MARK).data;
  assert.ok(raw.uses_parts >= 1 && s.gh.s.comments.filter((x) => x.on === 20 && parseBlock(x.body, USES_MARK)).length >= raw.uses_parts);
  assert.equal(mixed.notices.length, 2);
  assert.equal(mixed.notices[1].store, true);
  assert.deepEqual(mixed.uses.map((u) => u.item ?? u.whole), [...big.map((u) => u.item), STORE_GUARD]);
  const read = blockReasons(s.ctx, mixed);
  assert.deepEqual(read.slice(0, 40).map((u) => u.item), big.map((u) => u.item));
  assert.deepEqual(read.slice(40), reasonsOf(s.ctx, [{ from: 'dates', merged: 7 }], 'orders'));
  assert.ok(read.length > 40 && !read.some((u) => u.whole));
});

// Where the store counts an open job's notices (caps.notice_answered; process/research/notice-answer-design-12dec.md §2 to §4).
const reads = (gh) => {
  const got = [];
  for (const k of ['getPR', 'comments', 'allPRs', 'closedPRs']) { const was = gh[k]; gh[k] = (slug, n, ...r) => { got.push(`${k} ${n}`); return was(slug, n, ...r); }; }
  return got;
};

test('jobView: the block with the larger count and the union of notices, the store\'s set named; with no such store, the block as it is', () => {
  const s = product('answered');
  const R = [{ module: 'dates', item: 'parseDay' }];
  const set = sendReasons(s.ctx, 8, [{ module: 'orders', from: 'dates', uses: R }]).sets.get('dates:orders');
  const data = { module: 'orders', kind: 'told', notice_seq: 2, notices: [{ from: 'dates', merged: 3 }, { ...pointer('dates', 8, set), digest: 'e'.repeat(64) }], uses: [] };
  // the store counts nothing for the job: the block as it is
  assert.equal(jobView(s.ctx, 20, data), data);
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'c1', kind: 'notice.carried', body: { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 8 }, { from: 'dates', merged: 9 }], seq: 4 } } });
  const v = jobView(s.ctx, 20, data);
  assert.equal(v.notice_seq, 4);
  assert.deepEqual(v.notices, [{ from: 'dates', merged: 3 }, pointer('dates', 8, set), { from: 'dates', merged: 9, store: true }]);
  assert.deepEqual([v.kind, v.uses, v.module], [data.kind, data.uses, data.module]);
  // the block's count larger: kept
  assert.equal(jobView(s.ctx, 20, { ...data, notice_seq: 7 }).notice_seq, 7);
  // a store that does not count them, and no store: the block as it is, and the job is not asked of the store
  s.svc.o.answered = false;
  assert.equal(jobView(s.ctx, 20, data), data);
  assert.equal(jobView(product('github').ctx, 20, data), data);
  assert.equal(jobView(s.ctx, 20, null), null);
});

test('notify where the store counts an open job\'s notices: the open job is told in the store alone, nothing is written on GitHub, and GitHub is read for the merged pull request alone', () => {
  const s = product('answered');
  const c = product('store');
  const got = reads(s.gh);
  assert.equal(notifyCmd(c.ctx, 7), 0);
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.deepEqual(s.w.line.filter((x) => x.startsWith('github ')), [], 'no write on GitHub');
  // the merged pull request (its state and comments, once), orders' job block once, to seed the count it had before the store
  // counted, and its state after the carry (a job GitHub merged before the store records it did not carry the notice)
  assert.deepEqual(got, ['getPR 7', 'comments 7', 'comments 20', 'getPR 20']);
  assert.deepEqual(blockOn(s, 20), { module: 'orders', work: ['notice from dates (pull request 3)'], kind: 'told', uses: [{ module: 'dates', item: 'old' }] }, 'the block is not edited');
  const forOrders = blockOn(c, 20).notices[0];
  assert.deepEqual(posted(s.svc, 'notice.carried').map((e) => e.body), [{ job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }], seq: 1 }]);
  assert.match(s.out.join('\n'), /message the job of orders \(pull request 20\): a notice from dates reached it; its reasons are in the store \(notice 1\)/);
  // the readers take the job as the block form had it written
  const v = recordsOf(s.ctx, 20).jobBlock;
  assert.deepEqual([v.notice_seq, v.notices], [1, [forOrders]]);
  assert.deepEqual(blockReasons(s.ctx, v), blockReasons(c.ctx, blockOn(c, 20)));
  const related = (p) => { p.out.length = 0; assert.equal(relatedCmd(p.ctx, 20), 0); return said(p.out); };
  assert.deepEqual(related(s), related(c));
  // report, with no open job, waits in the same entry, marked untried: no test ran for it, and the store is told of no
  // notice arrived for it until `notify --sweep` has tried it (notice-answer.test.mjs); orders' is the same notice.arrived
  assert.deepEqual(waiting(s), waiting(c).map((w) => ({ ...w, untried: true })));
  assert.deepEqual(posted(s.svc, 'notice.arrived').map((e) => e.body), posted(c.svc, 'notice.arrived').map((e) => e.body).filter((b) => b.module !== 'report'));
  // a run again: the store holds orders' notice carried and report's set whole; nothing is sent, nothing written
  const n = s.svc.posted.filter((e) => !['iface.record', 'notice.arrived', 'notify.done'].includes(e.kind)).length;
  s.out.length = 0; got.length = 0;
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.equal(s.svc.posted.filter((e) => !['iface.record', 'notice.arrived', 'notify.done'].includes(e.kind)).length, n);
  assert.match(s.out.join('\n'), /the job of orders \(pull request 20\) holds the notice from dates \(pull request 7\) already/);
  assert.deepEqual(got, ['getPR 7', 'comments 7']);
  // a second notice to the job raises the store's count by one, the block still unread for it
  const second = reasonsSet(8, 'dates', 'orders', [{ module: 'dates', item: 'formatDay' }]);
  for (const ev of second.events) s.svc.call(null, '/p/proddy/events', { method: 'POST', body: ev });
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'c8', kind: 'notice.carried', body: { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 8 }], seq: 2 } } });
  assert.equal(recordsOf(s.ctx, 20).jobBlock.notice_seq, 2);
});

test('merge refuses a job whose tests ran before a notice the store counts, its block counting none', () => {
  const s = product('answered');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const pr = s.gh.getPR('o/product', 20);
  const rec = (seq) => block(TEST_MARK, { commit: pr.head.sha, notice_seq: seq, scope: 'related', why: 'w', modules: ['orders'], files: [], passed: 1, failed: 0, result: 'pass', fails_total: 0, written: '2026-11-20T10:00Z' });
  const c = s.gh.addComment('o/product', 20, rec(0));
  assert.throws(() => merge(s.ctx, 20), /a notice reached orders's job after its tests ran; it must run p4 test again/);
  // the block alone (the required run's verdict, which reads no store) counts no notice: the store's count decides at merge
  assert.equal(jobBlockOf(s.gh.comments('o/product', 20)).data.notice_seq, undefined);
  // a record made after the notice goes on to the store's merge queue (which this store does not answer)
  c.body = rec(1);
  assert.throws(() => merge(s.ctx, 20), (e) => !/after its tests ran/.test(e.message) && /merge-queue/.test(e.message));
});

// civicsmith, 12 Dec (contradiction, pull request 2412), in the store form: a notice the store counts for the job after merge's
// last read and before GitHub merged it goes back into waiting work, as close puts a plain close's back; notify run again
// after a merged carrier that did not answer it tells the module again.
test('merge in the store form: a notice the store counted for the job after merge\'s last read goes back to waiting work as its pointer', () => {
  const s = product('answered');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  s.gh.addComment('o/product', 20, block(TEST_MARK, testRecord(s, 1)));
  s.gh.getPR('o/product', 20).draft = false;
  // the store's merge queue lets it merge (this store does not answer the view)
  const call = s.ctx.serviceCall;
  s.ctx.serviceCall = (cfg, path, o) => (/\/merge-queue/.test(path) ? { ready: [{ pr: 20, verdict: 'merges' }], not_ready: [] } : call(cfg, path, o));
  const second = reasonsSet(8, 'dates', 'orders', [{ module: 'dates', item: 'formatDay' }]);
  const sha8 = git(['rev-parse', 'origin/tranche'], { cwd: s.root });
  s.gh.mergePR = (slug, n, sha, title, before) => {
    before?.();
    // notify of merge 8 tells the open job in the store, after merge's last read
    for (const ev of second.events) s.svc.call(null, '/p/proddy/events', { method: 'POST', body: ev });
    s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'c8', kind: 'notice.carried', body: { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 8 }], seq: 2 } } });
    return { merged: true, sha: sha8 };
  };
  s.out.length = 0;
  assert.equal(merge(s.ctx, 20), 0);
  const back = waiting(s).filter((w) => w.module === 'orders');
  assert.deepEqual(back, [{ module: 'orders', kind: 'notice', ...pointer('dates', 8, { reasons: second.count, digest: second.digest }) }], 'merge 8\'s notice, as its pointer; merge 7\'s, answered at count 1, is not put back');
  assert.match(s.out.join('\n'), /waiting work: orders \(notice from dates, pull request 8\); pull request 20 merged with tests that did not answer them, so they wait for orders's next job/);
});

test('notify in the store form: a job GitHub merged before the store records it does not carry the notice; it waits for the next job', () => {
  const s = product('answered');
  Object.assign(s.gh.getPR('o/product', 20), { state: 'closed', merged_at: '2026-11-20T10:30:00Z', closed_at: '2026-11-20T10:30:00Z' });
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.match(s.out.join('\n'), /the job of orders \(pull request 20\) ended while the notice from dates was told it; it waits for its next job/);
  assert.deepEqual(waiting(s).map((w) => [w.module, w.from, w.merged]).sort(), [['orders', 'dates', 7], ['report', 'dates', 7]]);
});

test('notify run again after the told job merged with tests from before the notice: the job does not hold it, and the module is told again', () => {
  const s = product('answered');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  // its tests ran before the store counted the notice (count 0), and it merged so
  s.gh.addComment('o/product', 20, block(TEST_MARK, testRecord(s, 0)));
  Object.assign(s.gh.getPR('o/product', 20), { state: 'closed', merged_at: '2026-11-20T10:30:00Z', closed_at: '2026-11-20T10:30:00Z' });
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'm20', kind: 'job.merged', body: { pr: 20 } } });
  assert.equal(s.svc.s.notice_reasons['7:dates:orders'], undefined, 'the merge retired orders\' set');
  s.out.length = 0;
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const text = s.out.join('\n');
  assert.match(text, /the job of orders \(pull request 20, merged\) did not answer the notice from dates \(pull request 7\): its tests ran before the notice reached it/);
  assert.doesNotMatch(text, /orders \(pull request 20, merged\) holds the notice/);
  const w = waiting(s).find((x) => x.module === 'orders');
  assert.deepEqual([w.from, w.merged, w.store], ['dates', 7, true]);
  assert.ok(s.svc.s.notice_reasons['7:dates:orders']?.complete, 'its set is sent again, whole');
  // with tests from after it, the merged job holds it (the orphan test above)
});

test('a plain close puts the store\'s notices back in the waiting work; a hand write of the waiting work that takes a store notice out tells the store, which retires its set', () => {
  const s = product('answered');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const ptr = recordsOf(s.ctx, 20).jobBlock.notices[0];
  assert.equal(close(s.ctx, 20, { _: [] }), 0);
  // the block's own notice (a work line) and the store's, as notify would have written the store's
  assert.deepEqual(waiting(s).map((w) => [w.module, w.from, w.merged, w.store, w.digest]), [['report', 'dates', 7, true, waiting(s)[0].digest], ['orders', 'dates', 7, true, ptr.digest], ['orders', 'dates', 3, undefined, undefined]]);
  assert.deepEqual(waiting(s)[1], { module: 'orders', kind: 'notice', ...ptr });
  // orphan (b): the hand write takes report's notice out
  const keep = waiting(s).filter((w) => w.module !== 'report');
  const f = join(s.root, 'ww.json');
  writeFileSync(f, JSON.stringify({ work: keep }));
  assert.ok(s.svc.s.notice_reasons['7:dates:report']);
  assert.equal(stateWrite(s.ctx, 'waiting-work', { _: [], from: f }), 0);
  assert.deepEqual(posted(s.svc, 'notice.cleared').map((e) => e.body), [{ module: 'report', notices: [{ from: 'dates', merged: 7 }] }]);
  assert.equal(s.svc.s.notice_reasons['7:dates:report'], undefined, 'retired, and gone from the index');
  assert.ok(s.svc.s.notice_reasons['7:dates:orders'], 'a notice the write keeps is not cleared');
  // a store that does not count them: a hand write sends nothing, as before
  const t = product('store');
  assert.equal(notifyCmd(t.ctx, 7), 0);
  const g = join(t.root, 'ww.json');
  writeFileSync(g, JSON.stringify({ work: [] }));
  assert.equal(stateWrite(t.ctx, 'waiting-work', { _: [], from: g }), 0);
  assert.deepEqual(posted(t.svc, 'notice.cleared'), []);
});

const testRecord = (p, seq) => ({ commit: p.gh.getPR('o/product', 20).head.sha, notice_seq: seq, scope: 'related', why: 'w', modules: ['orders'], files: [], passed: 1, failed: 0, result: 'pass', fails_total: 0, written: '2026-11-20T10:00Z' });

test('orphan (a): notify run again after the told job merged sends its retired set no more; a notice answered in the store is not told again', () => {
  const s = product('answered');
  assert.equal(notifyCmd(s.ctx, 7), 0);
  const send = (kind, body) => s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: `${kind}:${JSON.stringify(body)}`, kind, body } });
  // its tests ran after the notice (notice 1 in the store): it answered it
  s.gh.addComment('o/product', 20, block(TEST_MARK, testRecord(s, 1)));
  send('job.merged', { pr: 20 });
  assert.equal(s.svc.s.notice_reasons['7:dates:orders'], undefined, 'the merge retired orders\' set');
  send('notice.answered', { pr: 7, provider: 'dates', module: 'report', commit: 'a'.repeat(40), files: [], passed: true, count: 0 });
  s.out.length = 0; s.w.line.length = 0;
  const arrived = posted(s.svc, 'notice.arrived').length;
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.deepEqual(s.w.line.filter((x) => /notice\.(reasons|carried)$|^github /.test(x)), [], 'no set sent again, nothing carried, nothing written');
  assert.match(s.out.join('\n'), /the job of orders \(pull request 20, merged\) holds the notice from dates \(pull request 7\) already/);
  assert.match(s.out.join('\n'), /report answered the notice from dates \(pull request 7\) already, in the store/);
  assert.equal(posted(s.svc, 'notice.arrived').length, arrived, 'the arrivals are sent again under their keys; report\'s is not sent');
  // (report had no open job: it waited untried, so no run sent a notice.arrived for it)
  assert.equal(s.svc.log.filter((e) => e.kind === 'notice.arrived' && JSON.parse(e.body).module === 'report').length, 0);
});

test('where the store counts notices, an open job carrying another set of the notice than this run\'s: its count rises by one, it is messaged, and readers read the standing set', () => {
  const s = product('answered');
  const c = product('store');
  assert.equal(notifyCmd(c.ctx, 7), 0);
  // the merge told before with other reasons, which orders' job carries (open copied them from its waiting entry)
  for (const ev of reasonsSet(7, 'dates', 'orders', [{ module: 'dates', item: 'earlier' }]).events) s.svc.call(null, '/p/proddy/events', { method: 'POST', body: ev });
  s.svc.call(null, '/p/proddy/events', { method: 'POST', body: { key: 'c0', kind: 'notice.carried', body: { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }] } } });
  assert.equal(notifyCmd(s.ctx, 7), 0);
  assert.deepEqual(s.w.line.filter((x) => x.startsWith('github ')), []);
  assert.match(s.out.join('\n'), /message the job of orders \(pull request 20\): the reasons of the notice from dates \(pull request 7\) changed \(1 before, \d+ now\); it runs p4 test again/);
  assert.deepEqual(posted(s.svc, 'notice.carried').at(-1).body, { job: 20, module: 'orders', notices: [{ from: 'dates', merged: 7 }], seq: 1 });
  const v = recordsOf(s.ctx, 20).jobBlock;
  assert.deepEqual([v.notice_seq, v.notices], [1, blockOn(c, 20).notices]);
  assert.deepEqual(blockReasons(s.ctx, v), blockReasons(c.ctx, blockOn(c, 20)));
  assert.deepEqual(waiting(s), waiting(c).map((w) => ({ ...w, untried: true })));
});
