// What a merge changed, read from the merged code itself (tool/lib/mergeread.mjs; the design of 14 December 2026, section 3,
// "Merge"; requirements 23 and 24 of the owner's reference document): real git repositories, each merge read between its own
// two commits, and who is told worked out from the parts read and the rows alone (service/src/store/told.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedParts, readAll, readBranch, readMerge } from '../lib/mergeread.mjs';
import { git } from '../lib/util.mjs';
import { told } from '../../service/src/store/told.mjs';
import { memoryLookup } from './told-lookup.mjs';
import { commit, config, makeRepo } from './helpers.mjs';

const entry = (name, over = {}) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], ...over });
// dates offers a kind of plain data and two functions over it; orders reads one member of it and reads dates' files by path;
// report hands the whole value from one function to the other.
const DATES = ({ members = '', parse = 'const [year, month, day] = text.split(\'-\').map(Number); return { year, month, day };', param = '@param {string} text' } = {}) => `/**
 * A day of the calendar.
 * @typedef {Object} Day
 * @property {number} year
 * @property {number} month
 * @property {number} day${members}
 */
/**
 * ${param}
 * @returns {Day}
 */
export function parseDay(text) { ${parse} }
/**
 * @param {Day} d
 * @returns {string}
 */
export function formatDay(d) { return \`\${d.year}-\${d.month}-\${d.day}\`; }
`;
const ORDERS = `import { parseDay } from '../dates/index.mjs';
import { readFileSync } from 'node:fs';
/** @param {string} t @returns {number} */
export function orderYear(t) { return parseDay(t).year; }
/** @returns {string} */
export function holidays() { return readFileSync(new URL('../dates/holidays.txt', import.meta.url), 'utf8'); }
/** @param {string} name @returns {Promise<unknown>} */
export async function loadAny(name) { return import(name); }
`;
const REPORT = `import { parseDay, formatDay } from '../dates/index.mjs';
/** @param {string} t @returns {string} */
export function again(t) { const d = parseDay(t); return formatDay(d); }
`;
const REQS = (r2) => `Length: 10 lines. Last section: "Requirements".\n\n# orders: requirements\n\nNext number: 3\n\n## Requirements\n\n- **R1** [met] one\n- **R2** [${r2}] two\n`;
const files = (over = {}) => ({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
  'process/modules/order.txt': 'dates\norders\nreport\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders'),
  'process/modules/report.json': entry('report'),
  'process/modules/orders.md': REQS('not yet met'),
  'src/dates/index.mjs': DATES(),
  'src/dates/holidays.txt': '1-1\n',
  'src/orders/index.mjs': ORDERS,
  'src/report/index.mjs': REPORT,
  ...over,
});
const head = (root) => git(['rev-parse', 'HEAD'], { cwd: root });

/** A product at one commit and the store's current rows read from it (the fill), for told's lookup. */
function product(over = {}) {
  const root = makeRepo(files(over));
  const c0 = head(root);
  const all = readAll({ repoDir: root, commit: c0, readers: 1 });
  const rows = Object.entries(all.rows).flatMap(([m, r]) => r.uses.map((x) => ({ module: m, line: '', ...x })));
  return { root, c0, all, lookup: memoryLookup(rows) };
}
/** Who a merge from `before` to `after` tells: { module: [part, ...] }. */
function tells(p, before, after, declared = null) {
  const body = readMerge({ repoDir: p.root, before, after, declared });
  const out = {};
  for (const t of told(JSON.parse(JSON.stringify(body.changed)), p.lookup)) (out[t.module] ??= []).push([t.provider, t.item, t.part].filter(Boolean).join(' '));
  for (const k of Object.keys(out)) out[k].sort();
  return { body, told: out };
}

test('24: an added optional member tells no one', () => {
  const p = product();
  const c1 = commit(p.root, { 'src/dates/index.mjs': DATES({ members: '\n * @property {string} [note]' }) });
  const { body, told: t } = tells(p, p.c0, c1);
  assert.deepEqual(body.changed, [{ module: 'dates', files: true, items: [] }]);
  // only the place that reads dates' files by path hears of the change to them (23)
  assert.deepEqual(t, { orders: ['dates files'] });
});

test('24: a required member added tells the whole value\'s users, not a reader of another member', () => {
  const p = product();
  const c1 = commit(p.root, { 'src/dates/index.mjs': DATES({ members: '\n * @property {string} note' }) });
  const { body, told: t } = tells(p, p.c0, c1);
  const day = body.changed[0].items.find((x) => x.item === 'Day');
  assert.deepEqual(day.parts.map((x) => x.part), ['+note']);
  // report holds the whole Day (handed from parseDay to formatDay); orders reads only Day's year
  assert.ok(t.report.includes('dates Day +note'), JSON.stringify(t));
  assert.ok(!(t.orders ?? []).some((x) => x.startsWith('dates Day')), JSON.stringify(t));
});

test('24: a member removed tells its readers; a reader of another member is not told of it', () => {
  const p = product();
  const c1 = commit(p.root, { 'src/dates/index.mjs': DATES().replace(' * @property {number} year\n', '').replace('return { year, month, day };', 'return { month, day };').replace('${d.year}-', '') });
  const { told: t } = tells(p, p.c0, c1);
  assert.ok(t.orders.includes('dates Day .year'), JSON.stringify(t));
  assert.ok(t.report.includes('dates Day .year'), JSON.stringify(t));
  const c2 = commit(p.root, { 'src/dates/index.mjs': DATES().replace(' * @property {number} month\n', '').replace('return { year, month, day };', 'return { year, day };').replace('-${d.month}', '') });
  const { told: t2 } = tells(p, c1, c2);
  // orders reads only `year`: told of no change of Day's members but year's
  assert.ok(!(t2.orders ?? []).some((x) => x.startsWith('dates Day .month')), JSON.stringify(t2));
});

test('24: a type error inside an item\'s code tells no one', () => {
  const p = product();
  const c1 = commit(p.root, { 'src/dates/index.mjs': DATES({ parse: 'const n = /** @type {number} */ (text.length); n.toUpperCase(); const [year, month, day] = text.split(\'-\').map(Number); return { year, month, day };' }) });
  const { body } = tells(p, p.c0, c1);
  assert.deepEqual(body.changed, [{ module: 'dates', files: true, items: [] }]);
});

test('24: what an item accepts widened (an addition) tells no one; narrowed, it tells every use of the item', () => {
  const p = product();
  const c1 = commit(p.root, { 'src/dates/index.mjs': DATES({ param: '@param {string | number} text', parse: 'const [year, month, day] = String(text).split(\'-\').map(Number); return { year, month, day };' }) });
  assert.deepEqual(tells(p, p.c0, c1).body.changed[0].items, []);
  const c2 = commit(p.root, { 'src/dates/index.mjs': DATES({ param: '@param {"2026-01-01"} text' }) });
  const { body, told: t } = tells(p, p.c0, c2);
  assert.deepEqual(body.changed[0].items, [{ item: 'parseDay', parts: [{ part: '', text: 'cannot stand in: (arg0: string) -> (arg0: "2026-01-01")' }] }]);
  assert.deepEqual(t, { orders: ['dates files', 'dates parseDay'], report: ['dates parseDay'] });
});

test('24: the same thing written differently tells no one', () => {
  const p = product();
  // Day written out as its members in place, not by its name: the checker finds the two the same
  const c1 = commit(p.root, { 'src/dates/index.mjs': DATES().replace(' * @returns {Day}\n */\nexport function parseDay', ' * @returns {{ year: number, month: number, day: number }}\n */\nexport function parseDay') });
  const items = tells(p, p.c0, c1).body.changed[0].items;
  assert.deepEqual(items.filter((x) => x.item === 'parseDay'), [], JSON.stringify(items));
});

test('24: a meaning the job declares is a change of that item; an item it declares the same tells no one', () => {
  const p = product();
  const c1 = commit(p.root, { 'src/dates/holidays.txt': '1-1\n12-25\n' });
  const { body, told: t } = tells(p, p.c0, c1, { module: 'dates', named: [{ item: 'formatDay', line: 'writes months from 1, not 0' }] });
  assert.deepEqual(body.changed[0].items, [{ item: 'formatDay', parts: [{ part: '', text: 'meaning changed: writes months from 1, not 0' }] }]);
  assert.deepEqual(t.report, ['dates formatDay']);
  const c2 = commit(p.root, { 'src/dates/index.mjs': DATES({ param: '@param {"2026-01-01"} text' }) });
  const same = tells(p, c1, c2, { module: 'dates', same: [{ item: 'parseDay', why: 'every caller passes a constant day' }] });
  assert.deepEqual(same.body.changed[0].items, []);
});

test('merge compared between its own two commits, not the push\'s', () => {
  const p = product();
  // two merges in a row: the second is read against the first's commit, and holds only its own change
  const c1 = commit(p.root, { 'src/dates/index.mjs': DATES({ param: '@param {"2026-01-01"} text' }) });
  const c2 = commit(p.root, { 'src/report/index.mjs': `${REPORT}/** @returns {number} */\nexport const two = () => 2;\n` });
  const second = readMerge({ repoDir: p.root, before: c1, after: c2 });
  assert.deepEqual(second.changed, [{ module: 'report', files: true, items: [] }]);
  assert.deepEqual(Object.keys(second.rows), ['report']);
  // read between the earlier commit and the later one, both merges' changes are there
  assert.deepEqual(readMerge({ repoDir: p.root, before: p.c0, after: c2 }).changed.map((c) => c.module), ['dates', 'report']);
  assert.equal(second.before, c1);
  assert.equal(second.after, c2);
});

test('23: the changed modules\' uses and interface rows are read at the merge commit; a line that names no module is not recorded', () => {
  const p = product();
  const c1 = commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('return parseDay(t).year;', 'return parseDay(t).month;') });
  const body = readMerge({ repoDir: p.root, before: p.c0, after: c1 });
  const uses = body.rows.orders.uses;
  assert.ok(uses.some((r) => r.provider === 'dates' && r.item === 'Day' && r.part === '.month'));
  assert.ok(!uses.some((r) => r.part === '.year'));
  // `import(name)` may refer to any module: it names none, and no row records it; takes-in is not kept
  assert.ok(!uses.some((r) => r.provider === '' || r.provider === '*' || r.provider === '^'));
  assert.ok(!uses.some((r) => r.kind === 'takes-in' || r.kind === 'package'));
  assert.deepEqual(body.rows.orders.interface.map((r) => `${r.item} ${r.part}`.trim()), ['holidays', 'loadAny', 'orderYear']);
});

test('the unmet requirements of a module whose requirements file changed, read at the merge commit; none for one unchanged', () => {
  const p = product();
  const c1 = commit(p.root, { 'process/modules/orders.md': REQS('met') });
  assert.deepEqual(readMerge({ repoDir: p.root, before: p.c0, after: c1 }).requirements, { orders: [] });
  const c2 = commit(p.root, { 'process/modules/orders.md': REQS('not yet met'), 'src/dates/holidays.txt': '1-1\n7-4\n' });
  const body = readMerge({ repoDir: p.root, before: c1, after: c2 });
  assert.deepEqual(body.requirements, { orders: ['R2'] });
  assert.equal(body.moduleList, null);
});

test('a module whose entry in the module list changed is a changed module, and the list is sent', () => {
  const p = product();
  const c1 = commit(p.root, { 'process/modules/report.json': entry('report', { public: ['src/report/index.mjs', 'src/report/extra.mjs'] }), 'src/report/extra.mjs': '/** @returns {number} */\nexport const three = () => 3;\n' });
  const body = readMerge({ repoDir: p.root, before: p.c0, after: c1 });
  assert.deepEqual(body.changed.map((c) => c.module), ['report']);
  assert.deepEqual(body.moduleList.order, ['dates', 'orders', 'report']);
  assert.deepEqual(body.moduleList.entries.report.public, ['src/report/index.mjs', 'src/report/extra.mjs']);
});

test('audit 30, requirement 23: a module whose entry alone changed, none of its files, is not sent as one whose files changed', () => {
  const p = product();
  const c1 = commit(p.root, { 'process/modules/report.json': entry('report', { tests: ['test/report/', 'test/more/'] }) });
  const body = readMerge({ repoDir: p.root, before: p.c0, after: c1 });
  assert.deepEqual(body.changed.map((c) => [c.module, c.files]), [['report', false]]);
  assert.deepEqual(told(body.changed, p.lookup), []);
});

test('24: a module taken off the list: each of its items is removed, a change; no rows are sent for it', () => {
  const p = product();
  const c1 = commit(p.root, { 'process/modules/order.txt': 'dates\norders\n' });
  const { body, told: t } = tells(p, p.c0, c1);
  assert.deepEqual(body.changed.map((c) => c.module), ['report']);
  assert.deepEqual(body.rows, {});
  assert.deepEqual(body.changed[0].items.map((x) => x.item), ['again']);
  assert.deepEqual(t, {});
  assert.deepEqual(body.moduleList.order, ['dates', 'orders']);
});

test('a job\'s branch rows at a push are its own module\'s, read from the code at its head', () => {
  const p = product();
  git(['checkout', '-q', '-b', 'job/orders.1'], { cwd: p.root });
  const h = commit(p.root, { 'src/orders/index.mjs': ORDERS.replace('return parseDay(t).year;', 'return parseDay(t).day;') });
  git(['checkout', '-q', 'main'], { cwd: p.root });
  const b = readBranch({ repoDir: p.root, head: h, module: 'orders' });
  assert.equal(b.module, 'orders');
  assert.ok(b.uses.some((r) => r.item === 'Day' && r.part === '.day'));
  assert.deepEqual(head(p.root), p.c0);
});

test('every module\'s rows are the same read in one process and in two', () => {
  const p = product();
  const two = readAll({ repoDir: p.root, commit: p.c0, readers: 2 });
  assert.deepEqual(two.rows, p.all.rows);
});

test('a handle kind\'s method changed is a change of that member of the handle kind too', () => {
  const answer = { changed: [{ module: 'p', item: 'Rooms.find', found: 'means', changes: ['hands back differently'], tells: true, why: null, handle: { item: 'Rooms', member: 'find' } },
    { module: 'p', item: 'Kept', found: 'means', changes: ['cannot stand in'], tells: false, why: null }] };
  assert.deepEqual(changedParts(answer), [
    { item: 'Rooms.find', parts: [{ part: '', text: 'hands back differently' }] },
    { item: 'Rooms', parts: [{ part: '.find', text: 'its method find: hands back differently' }] },
  ]);
});

test('the reference document, "Telling users of a change": a notice\'s one line says what changed, what it was and what it is now', () => {
  const p = product();
  // a member's kind changed: the line says the kind before and after, not only that it changed
  const c1 = commit(p.root, { 'src/dates/index.mjs': DATES().replace(' * @property {number} year', ' * @property {string} year') });
  const parts = readMerge({ repoDir: p.root, before: p.c0, after: c1 }).changed.find((c) => c.module === 'dates').items.find((x) => x.item === 'Day').parts;
  assert.deepEqual(parts.map((x) => x.part), ['.year']);
  assert.match(parts[0].text, /^member year changed: .*year: number \} -> \{ .*year: string \}/);
  // a meaning ARCH names: its own line, what it was and is now
  const c2 = commit(p.root, { 'src/dates/index.mjs': DATES().replace('day: number', 'day: number') });
  const named = readMerge({ repoDir: p.root, before: p.c0, after: c2, declared: { module: 'dates', named: [{ item: 'formatDay', line: 'day first; year first', found: 'named' }] } });
  assert.deepEqual(named.changed.find((c) => c.module === 'dates').items, [{ item: 'formatDay', parts: [{ part: '', text: 'meaning changed: day first; year first' }] }]);
});

test('audit 26 (rule 5, nothing for an unmeasured failure): a reader process that fails fails the reading; nothing is read again in its place', () => {
  const p = product();
  const was = process.env.NODE_OPTIONS;
  process.env.NODE_OPTIONS = '--max-old-space-size=1';
  try {
    assert.throws(() => readAll({ repoDir: p.root, commit: p.c0, readers: 2 }), /the reading of every module's rows at .* failed/);
  } finally { if (was === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = was; }
});

test('audit 22: the fill that copies the uses rows reads only the interface rows from the code', () => {
  const p = product();
  const one = readAll({ repoDir: p.root, commit: p.c0, readers: 1, uses: false });
  const two = readAll({ repoDir: p.root, commit: p.c0, readers: 2, uses: false });
  for (const m of Object.keys(p.all.rows)) {
    assert.deepEqual(one.rows[m], { interface: p.all.rows[m].interface });
    assert.deepEqual(two.rows[m], { interface: p.all.rows[m].interface });
  }
});

test('design part 2 §7 ("one line saying what was and is now"): a declared meaning is told as it was declared, not cut to its first line', () => {
  const p = product();
  const c1 = commit(p.root, { 'src/dates/holidays.txt': '1-1\n12-25\n' });
  const line = 'months counted from 0\nin every answer; counted from 1';
  const { body } = tells(p, p.c0, c1, { module: 'dates', named: [{ item: 'formatDay', line }] });
  assert.deepEqual(body.changed[0].items, [{ item: 'formatDay', parts: [{ part: '', text: `meaning changed: ${line}` }] }]);
});

test('requirement 36 ("GitHub holds none"): the merge\'s reading takes no uses from a uses file left in the product', () => {
  // a uses file of the earlier form, holding a hand-written copy, left in the product's own folder; no copies file
  const p = product({
    'test/report/fixture.json': '{ "day": "2026-01-01" }\n',
    'process/modules/report.uses.json': { module: 'report', copies: [{ provider: 'dates', item: 'parseDay', file: 'test/report/fixture.json', pointer: '/day' }] },
  });
  const rows = readBranch({ repoDir: p.root, head: p.c0, module: 'report' }).uses;
  assert.deepEqual(rows.filter((r) => r.kind === 'copy'), []);
  assert.deepEqual(p.all.rows.report.uses.filter((r) => r.kind === 'copy'), []);
});
