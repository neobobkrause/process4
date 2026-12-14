// notify's reading in one process (notify.mjs readerOf; notices.mjs --staged; process/research/notify-algorithm-12dec.md,
// change C): the process that works out what changed waits while the uses are read and writes the notices from the changed
// items it holds; a process that fails, or is not asked for its notices, ends plainly.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { mergeNotices, readerOf } from '../lib/notify.mjs';
import { sendRows } from '../lib/usesstore.mjs';
import { loadConfig } from '../lib/config.mjs';
import { sendMergedUses, writeUsesFiles } from '../lib/usescmd.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { readUses, usesText } from '../lib/usesfile.mjs';
import * as times from '../lib/times.mjs';
import { Fail, git } from '../lib/util.mjs';
import { commit, config, converted, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';
import { FIXTURE, buildTrees, listChanges, readChange } from './notice-replay.mjs';
const CONVERTED = new URL('../../process/research/precision-26nov/converted-proof/', import.meta.url).pathname;
import { withUsesFiles } from './usesfiles.mjs';
import { memoryStore } from './usesservice.mjs';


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
  sendRows(ctx, loadConfig(root), { line: '', sets: new Map(MODULES.map((m) => [m, readUses(root, m)])) });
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

