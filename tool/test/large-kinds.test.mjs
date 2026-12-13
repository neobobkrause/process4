// Kinds reached along many paths, and kinds of many parts (civicsmith, 10 Dec 2026): the notice's comparison, its words, the
// interface records and the checker's slots stay bounded in time and size where a product's kinds reach the same shared kinds
// along 3^D paths, and no result changes for a kind of ordinary size.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadTree } from '../lib/notice/model.mjs';
import { changedItems, known, newTypeErrors, noticeText, noticeTextLines, partsThatDiffer, LINE_MAX, SAME_ASK_MAX, SLOT_TYPE_SHOWN } from '../lib/notice/notice.mjs';
import { noticeLines } from '../lib/notice/notices.mjs';
import { meansSideOf, moduleMeans } from '../lib/notice/means.mjs';
import { decodeRecord, encodeRecord, interfaceRecord } from '../lib/notice/iface.mjs';
import { loadReader } from '../lib/notice/ts.mjs';
import { FORM_TEXT_MAX, fingerprint, formSize, render, same, settle } from '../lib/notice/canon.mjs';
import { NOTICE_LIMIT, jobBlockBodies, noticeParts } from '../lib/noticecomments.mjs';
import { compareRecords } from '../lib/preflight.mjs';
import { config, write } from './helpers.mjs';

const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
function product(mods) {
  const root = mkdtempSync(join(tmpdir(), 'p4-large-'));
  const names = Object.keys(mods);
  write(root, {
    'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': `${names.join('\n')}\n`,
    ...Object.fromEntries(names.map((m) => [`process/modules/${m}.json`, entry(m)])),
    ...Object.fromEntries(names.map((m) => [`src/${m}/index.mjs`, mods[m]])),
  });
  return loadTree(root);
}
/** An unnamed kind of D levels: level i's function hands back { a, b, c }, each holding level i+1's one value (3^D paths). */
function inferred(D, leaf) {
  let s = `/** @returns {${leaf}} */\nfunction l${D}() { return /** @type {any} */ (0); }\n`;
  for (let i = D - 1; i >= 0; i--) s += `function l${i}() { const x = l${i + 1}(); return { a${i}: x, b${i}: x, c${i}: x }; }\n`;
  return s;
}
/** Named kinds of D levels: three kinds a level, each naming the next level's union of three. */
function named(D, end) {
  let kinds = `/** @typedef {{end: ${end}}} U${D} */\n`;
  for (let i = D - 1; i >= 0; i--) {
    const ms = [0, 1, 2].map((j) => `M${i}_${j}`);
    kinds += ms.map((m, j) => `/** @typedef {{tag: 'm${j}', next${j}: U${i + 1}, v${i}_${j}: number}} ${m} */\n`).join('');
    kinds += `/** @typedef {${ms.join(' | ')}} U${i} */\n`;
  }
  return `${kinds}/**\n * @param {U0} x\n * @returns {string}\n */\nexport function f(x) { return String(x); }\n`;
}
const timed = (f) => { const s = Date.now(); const r = f(); return [r, Date.now() - s]; };

test('an unnamed kind too large to ask the checker about differs without asking it, at once (fix 1)', () => {
  // eleven levels: asking the checker whether the two are the same took 38 s and 3 GB; thirteen ran out of memory
  loadReader();
  const B = product({ p: `${inferred(11, 'number')}export function f() { return l0(); }\n` });
  const A = product({ p: `${inferred(11, 'string')}export function f() { return l0(); }\n` });
  const [r, ms] = timed(() => changedItems(B, A, 'p'));
  assert.ok(ms < 10_000, `${ms} ms`);
  assert.ok(formSize(moduleMeans(A, 'p').items.f.handsBack) > SAME_ASK_MAX);
  assert.deepEqual(r.changed.map((c) => `${c.item}: ${c.changes.join(', ')}`), ['f: hands back differently']);
  // its words are short (render's budget), and so are its before and after
  assert.ok(r.changed[0].words.length < 4 * FORM_TEXT_MAX, `${r.changed[0].words.length}`);
});

/** A kind of `n` parts, each about 50 KB (under FORM_TEXT_MAX), the whole far over it; its leaves kept once, as canon.mjs keeps them. */
function wide(n, salt, last = salt) {
  const lits = new Map();
  const lit = (v) => { if (!lits.has(v)) lits.set(v, { k: 'lit', v }); return lits.get(v); };
  const part = (i, s) => ({ k: 'obj', props: Object.fromEntries(Array.from({ length: 800 }, (_, j) => [`field_${i}_${j}`, { opt: false, t: lit(`${s}value-${j}`) }])) });
  return settle({ k: 'obj', props: Object.fromEntries(Array.from({ length: n }, (_, i) => [`m${i}`, { opt: false, t: part(i, i === n - 1 ? last : salt) }])) });
}

test('a large unnamed kind of many parts is written to a budget, the rest counted with its fingerprint (fix 2)', () => {
  const b = wide(60, 'a');
  assert.ok(formSize(b.props.m0.t) < FORM_TEXT_MAX && formSize(b) > 40 * FORM_TEXT_MAX);
  const text = render(b);
  assert.ok(text.length < 3 * FORM_TEXT_MAX, `${text.length} characters`);
  assert.match(text, /; … and \d+ more parts \(about \d+ characters, [0-9a-f]{12}\) \}$/);
  assert.ok(text.endsWith(`${fingerprint(b).slice(0, 12)}) }`));
  // two kinds that differ only in a part left out are still written apart
  const c = wide(60, 'a', 'z');
  assert.notEqual(render(c), text);
  assert.equal(render(c).replace(/[0-9a-f]{12}\) \}$/, ''), text.replace(/[0-9a-f]{12}\) \}$/, ''));
  // a kind under the budget is written whole, as before
  const small = wide(1, 'a');
  assert.equal(render(small), `{ m0: ${render(small.props.m0.t)} }`);
  assert.doesNotMatch(render(small), /more parts/);
});

test('a notice of many large items stays bounded: its lines are cut, and before and after no comment holds are left out (fix 2)', () => {
  const b = { kind: 'value', accepts: null, handsBack: wide(60, 'a') }, a = { kind: 'value', accepts: null, handsBack: wide(60, 'b') };
  const words = `hands back differently: ${render(b.handsBack)} -> ${render(a.handsBack)}`;
  const ba = partsThatDiffer(b, a, ['hands back differently']);
  assert.deepEqual(ba, { cut: 'its before and after are left out: too large for one comment' });
  const changed = Array.from({ length: 20 }, (_, i) => ({ module: 'p', item: `x${i}`, changes: ['hands back differently'], found: 'means', tells: true, words, ...ba }));
  const report = { provider: 'p', reader: 'TypeScript', summary: 's', changed, told: [] };
  const lines = noticeTextLines(report);
  assert.ok(lines.every((l) => l.length < LINE_MAX + 100));
  assert.ok(noticeText(report).length < 25 * (LINE_MAX + 200));
  // a reason whose before and after pass one comment goes without them from the first; the others stay whole
  const big = { module: 'p', item: 'x', changes: ['hands back differently'], places: ['src/u/index.mjs:1'], before: { handsBack: 'x'.repeat(NOTICE_LIMIT) }, after: { handsBack: 'y' } };
  const small = { module: 'p', item: 'y', changes: ['hands back differently'], places: ['src/u/index.mjs:2'], before: { handsBack: 'x' }, after: { handsBack: 'y' } };
  const { bodies, cut } = jobBlockBodies((uses) => ({ module: 'u', work: [], uses }), '', [], [big, small]);
  assert.equal(bodies.length, 1);
  assert.ok(cut);
  assert.match(bodies[0], /"cut": ?"its before and after/);
  assert.match(bodies[0], /"before": ?\{\s*"handsBack": ?"x"/);
  const parts = noticeParts('p', 7, [['u', [big, small]]]);
  assert.deepEqual(parts[0].users.u.map((r) => r.before === undefined), [true, false]);
  const told = [{ user: 'u', reasons: [{ ...big }, small] }];
  const json = [...noticeLines({ ...report, changed: [{ ...changed[0], before: big.before, after: big.after }], told })];
  assert.ok(json.every((l) => l.length < 4 * FORM_TEXT_MAX), json.map((l) => l.length).join(', '));
  const [, one, them] = json.map((l) => JSON.parse(l));
  assert.ok(one.changed.cut && one.changed.before === undefined);
  assert.deepEqual(them.told.reasons.map((r) => [!!r.cut, r.before === undefined]), [[true, true], [false, false]]);
});

test('known() of a form kept once, along many paths, is kept once too: comparing it is quick (fix 3)', () => {
  // twelve levels of three members each holding the next level's one kind; before, `any` at the leaf, after, a string
  const level = (leaf) => { let k = leaf; for (let i = 0; i < 12; i++) k = { k: 'obj', props: { a: { opt: false, t: k }, b: { opt: false, t: k }, c: { opt: false, t: k } } }; return settle(k); };
  const b = level({ k: 'any' }), a = level({ k: 'prim', n: 'string' });
  const [k, ms] = timed(() => { const x = known(b, a); return [same(x, a), formSize(x), render(x).length]; });
  assert.ok(ms < 2000, `${ms} ms`);
  assert.equal(k[0], true);
  // named kinds on many paths, compared whole and member by member (byName) on both sides
  loadReader();
  const B = product({ p: named(12, 'true') }), A = product({ p: named(12, 'false') });
  moduleMeans(B, 'p'); moduleMeans(A, 'p');
  const [r, ms2] = timed(() => changedItems(B, A, 'p'));
  assert.ok(ms2 < 5000, `${ms2} ms`);
  assert.ok(r.changed.some((c) => c.item === 'f'));
});

test('interface records of kinds on many paths are compared quickly, fresh and read back (fix 4)', () => {
  loadReader();
  const B = product({ p: named(12, 'true') }), A = product({ p: named(12, 'false') });
  moduleMeans(B, 'p'); moduleMeans(A, 'p');
  const [recs, ms] = timed(() => [interfaceRecord(meansSideOf(B, 'p'), 'p'), interfaceRecord(meansSideOf(A, 'p'), 'p')]);
  assert.ok(ms < 3000, `${ms} ms`);
  const [fresh, ms2] = timed(() => compareRecords(recs[0], recs[1]));
  const [read, ms3] = timed(() => compareRecords(decodeRecord(encodeRecord(recs[0])), decodeRecord(encodeRecord(recs[1]))));
  assert.ok(ms2 < 3000 && ms3 < 3000, `${ms2} ms, ${ms3} ms`);
  assert.ok(fresh.changed.some((c) => c.item === 'f'));
  assert.deepEqual(read.changed.map((c) => c.item), fresh.changed.map((c) => c.item));
});

test('a slot\'s type is kept as its start and a digest: a type changed is found, one unchanged is not, and the text stays short (fix 5)', () => {
  loadReader();
  const user = "import { f } from '../p/index.mjs';\nconsole.log(f());\n";
  const p = (leaf) => `${inferred(10, leaf)}export function f() { return l0(); }\n`;
  const B = product({ p: p('number'), u: user });
  const [fresh] = timed(() => newTypeErrors(B, product({ p: p('string'), u: user }), 'u'));
  assert.equal(fresh.length, 1);
  assert.match(fresh[0].text, /^a value of kind \{ a0: [^]* \(was \{ a0: [^]*\) stands where any value is taken/);
  assert.ok(fresh[0].text.length < 2 * SLOT_TYPE_SHOWN + 200, `${fresh[0].text.length}`);
  // the same type, by its digest, though its text is longer than the part kept
  assert.deepEqual(newTypeErrors(B, product({ p: p('number').replace('return l0();', 'return l0(); // the same'), u: user }), 'u'), []);
});

test('describing a union member that then sorts elsewhere is no change; a member changed still is (side finding 6)', () => {
  loadReader();
  const f = (t) => `/**\n * @param {${t}} v\n * @returns {number}\n */\nexport function f(v) { return 1; }\n`;
  const changes = (b, a) => changedItems(product({ p: f(b) }), product({ p: f(a) }), 'p').changed.map((c) => `${c.item}: ${c.changes.join(', ')}`);
  // `any[] | "x"[]` stated `string[] | "x"[]` is written `"x"[] | string[]`: read by place, it was told as `accepts more`
  assert.deepEqual(changes('any[] | "x"[]', 'string[] | "x"[]'), []);
  assert.deepEqual(changes('{ k: any } | { k: "m" }', '{ k: "z" } | { k: "m" }'), []);
  assert.deepEqual(changes('any[] | number', 'string[] | number'), []);
  // a change beside the describing still tells
  assert.deepEqual(changes('any[] | "x"[]', 'string[] | "y"[]'), ['f: accepts more']);
});

test('a class whose method takes a kind constrained by the class itself is written, and the same whichever item is read first', () => {
  // civicsmith's plane, 10 Dec 2026: `p4 uses` and `p4 push` died with "Maximum call stack size exceeded": a type parameter's
  // constraint is written from an empty stack, which cut no cycle where the constraint's own method is constrained by it again.
  loadReader();
  const chain = `export class Chain {\n  /**\n   * @template {Chain} T\n   * @param {T} x\n   * @returns {T}\n   */\n  add(x) { return x; }\n}\n`;
  const f = `/**\n * @param {Chain} b\n * @returns {number}\n */\nexport function f(b) { return 1; }\n`;
  const g = `/**\n * @template {Chain} T\n * @param {T} b\n * @returns {T}\n */\nexport function g(b) { return b; }\n`;
  const one = moduleMeans(product({ p: chain + f + g }), 'p').items;
  const other = moduleMeans(product({ p: chain + g + f }), 'p').items;
  assert.ok(JSON.stringify(one.f.accepts).includes('T extends'));
  assert.deepEqual(one.f.accepts, other.f.accepts);
  assert.deepEqual(one.g.accepts, other.g.accepts);
  assert.deepEqual(one.Chain, { ...other.Chain, where: one.Chain.where });
});

test('a form shared along many paths against no form is not the same, and is not written out (civicsmith, notify 2442)', () => {
  // 3^60 paths: its text is longer than any string
  let c = { k: 'prim', n: 'string' };
  for (let i = 0; i < 60; i++) c = { k: 'obj', members: { a: c, b: c, c: c } };
  settle(c);
  assert.equal(same(c, null), false);
  assert.equal(same(null, c), false);
  assert.equal(same(c, 'x'), false);
  assert.equal(same(null, null), true);
  assert.equal(same('x', 'x'), true);
  assert.equal(same(undefined, null), false);
});
