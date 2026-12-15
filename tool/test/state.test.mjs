import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { stateRead, stateWrite } from '../lib/own/records.mjs';
import { parseBlock } from '../lib/github.mjs';
import { LABEL, PROCESS_RECORDS, RECORD_LIMIT, laneRefusal, mark, parseRecordFile, partMark, readRecords, recordParts } from '../lib/state.mjs';
import { Fail } from '../lib/util.mjs';
import { ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

// Process4's own repository: no process.json, no store; its records are on its GitHub issue.
const productFiles = () => ({ 'README.md': 'Process4\n' });

const file = (root, name, text) => { const p = join(root, name); writeFileSync(p, text); return p; };

test('--create makes the label, the issue and each empty record once, and locks it', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  assert.equal(stateWrite(ctx, undefined, { _: [], create: true }), 0);
  assert.equal(stateWrite(ctx, undefined, { _: [], create: true }), 0);
  assert.equal(gh.s.issues.length, 1);
  assert.deepEqual(gh.s.issues[0].labels, [LABEL]);
  assert.equal(gh.s.comments.length, PROCESS_RECORDS.length);
  assert.ok(gh.s.calls.some((c) => c[0] === 'lock'));
  assert.match(out.join('\n'), /is there already/);
});

test('a record is rewritten in place and read back; a handover keeps its plain words', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  stateWrite(ctx, undefined, { _: [], create: true });
  const n = gh.s.comments.length;
  stateWrite(ctx, 'changes', { _: [], from: file(root, 'w.json', '{"root_last_woke":"2026-11-20T10:00Z"}') });
  stateWrite(ctx, 'handover-process', { _: [], from: file(root, 'h.txt', '{"role":"process"}\n\nRound 2 is open; orders waits.') });
  assert.equal(gh.s.comments.length, n);
  const h = parseBlock(gh.s.comments.find((c) => c.body.startsWith(`<!-- ${mark('handover-process')} -->`)).body, mark('handover-process'));
  assert.deepEqual(h, { data: { role: 'process' }, words: 'Round 2 is open; orders waits.' });
  stateRead(ctx, 'changes', { _: [] });
  assert.match(out.join('\n'), /root_last_woke/);
  // several records named in one line print those only, in the order named (ARCH's bounded start read)
  out.length = 0;
  stateRead(ctx, ['handover-process', 'changes'], { _: [] });
  const printed = out.join('\n');
  assert.ok(printed.indexOf('== handover-process') < printed.indexOf('== changes'));
  assert.doesNotMatch(printed, /== (roles|stop|wakes)\b/);
  assert.throws(() => stateRead(ctx, ['changes', 'no-such-record'], { _: [] }));
});

test('a record whose comment is gone is made afresh', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh);
  stateWrite(ctx, undefined, { _: [], create: true });
  gh.s.comments = gh.s.comments.filter((c) => !c.body.includes(mark('lanes')));
  stateWrite(ctx, 'lanes', { _: [], from: file(root, 's.json', '{"lanes":[]}') });
  assert.equal(gh.s.comments.filter((c) => c.body.includes(mark('lanes'))).length, 1);
});

test('a record GitHub will not write fails with GitHub\'s own words (build text 5, section 1)', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh);
  stateWrite(ctx, undefined, { _: [], create: true });
  const words = 'gh: Validation Failed (HTTP 422) body is too long (maximum is 65536 characters)';
  // The rewrite is refused while the record's comment is still there: it stays as it was, and GitHub's words are said.
  gh.editComment = () => null;
  gh.refusal = () => words;
  assert.throws(() => stateWrite(ctx, 'lanes', { _: [], from: file(root, 's.json', '{"lanes":[]}') }),
    (e) => e instanceof Fail && e.message === `GitHub would not rewrite the lanes record; it stays as it was. GitHub said: ${words}`);
  // A record made afresh that GitHub will not take says GitHub's words too.
  gh.s.comments = gh.s.comments.filter((c) => !c.body.includes(mark('lanes')));
  gh.addComment = () => { throw new Fail(`GitHub refused: ${words}`); };
  assert.throws(() => stateWrite(ctx, 'lanes', { _: [], from: file(root, 's.json', '{"lanes":[]}') }),
    (e) => e instanceof Fail && e.message === `GitHub would not write the lanes record: GitHub refused: ${words}`);
});

test('no record of another name is written', () => {
  const root = makeRepo(productFiles());
  const { ctx } = ctxFor(root, fakeGitHub());
  assert.throws(() => stateWrite(ctx, 'ledger', { _: [], from: 'x' }), /no record is named ledger/);
});

test('audit N34: Process4\'s own repository writes and reads only its own records (handover-process, lanes, changes) and the lanes\' handovers; a product\'s record is refused, saying so, and nothing is written', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh);
  stateWrite(ctx, undefined, { _: [], create: true });
  const before = gh.s.comments.length;
  for (const key of ['roles', 'wakes', 'stop', 'standing-notes', 'round', 'handover-arch', 'handover-root']) {
    assert.throws(() => stateWrite(ctx, key, { _: [], from: file(root, 'p.json', '{}') }), new RegExp(`${key} is a product's record: Process4's own repository keeps only handover-process, lanes, changes and the lanes' handovers`));
    assert.throws(() => stateRead(ctx, [key], { _: [] }), /is a product's record/);
  }
  assert.equal(gh.s.comments.length, before, 'nothing written');
  assert.equal(stateWrite(ctx, 'handover-lane-ux', { _: [], from: file(root, 'h.txt', '{"lane":"ux"}\n\nThe lane goes on.') }), 0);
  assert.equal(stateRead(ctx, ['handover-lane-ux', 'lanes', 'changes', 'handover-process'], { _: [] }), 0);
});

test('audit round 5, removal new 1 (the help: state read prints "or all: handover-process, lanes, changes and the lanes\' handovers"): a state read naming no record prints Process4\'s own records only, not a product\'s record the issue holds', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  stateWrite(ctx, undefined, { _: [], create: true });
  stateWrite(ctx, 'handover-lane-ux', { _: [], from: file(root, 'h.txt', '{"lane":"ux"}') });
  // a product's records on the issue, written outside this repository's tool
  const { issue, records } = readRecords(gh, ctx.slug);
  for (const key of ['roles', 'handover-arch']) gh.addComment(ctx.slug, issue.number, recordParts(key, { x: 1 }, '')[0]);
  assert.ok(['roles', 'handover-arch'].every((k) => !(k in records)) && ['roles', 'handover-arch'].every((k) => k in readRecords(gh, ctx.slug).records), 'the issue holds them');
  out.length = 0;
  assert.equal(stateRead(ctx, [], { _: [] }), 0);
  const printed = out.join('\n').match(/^== [a-z0-9-]+$/gm).map((l) => l.slice(3));
  assert.deepEqual(printed.sort(), ['changes', 'handover-lane-ux', 'handover-process', 'lanes']);
});

test('a second live session for a lane is refused', () => {
  const live = { lanes: [{ name: 'ux', session: 's1', live: true }] };
  assert.equal(laneRefusal(live, { lanes: [{ name: 'ux', session: 's1', live: true }] }), null);
  assert.equal(laneRefusal(live, { lanes: [{ name: 'ux', session: 's1', live: false }] }), null);
  assert.match(laneRefusal(live, { lanes: [{ name: 'ux', session: 's2', live: true }] }), /second live session/);
  assert.equal(laneRefusal({ lanes: [{ name: 'ux', session: 's1', live: false }] }, { lanes: [{ name: 'ux', session: 's2', live: true }] }), null);
  // the claim written before the start names no session; the address is filled in once, then a second is refused
  const claim = { lanes: [{ name: 'ux', session: null, live: true }] };
  assert.equal(laneRefusal(claim, { lanes: [{ name: 'ux', session: 's2', live: true }] }), null);
  assert.match(laneRefusal({ lanes: [{ name: 'ux', session: 's2', live: true }] }, { lanes: [{ name: 'ux', session: 's3', live: true }] }), /second live session/);
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh);
  stateWrite(ctx, 'lanes', { _: [], create: true, from: file(root, 'l1.json', JSON.stringify(live)) });
  assert.throws(() => stateWrite(ctx, 'lanes', { _: [], from: file(root, 'l2.json', '{"lanes":[{"name":"ux","session":"s2","live":true}]}') }), /second live/);
});

test('a record file must begin with JSON', () => {
  assert.deepEqual(parseRecordFile('{"a":"}"}\n\nwords {here}'), { data: { a: '}' }, words: 'words {here}' });
  assert.deepEqual(parseRecordFile(''), { data: {}, words: '' });
  assert.throws(() => parseRecordFile('plain words'), /must begin with one JSON value/);
});

// Choice 6: a record too large for one comment (civicsmith's waiting work, 25 Nov 2026) is written in parts and read
// back as one.
test('a record too large for one comment is written in parts, each under the limit, and read back whole', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx, out } = ctxFor(root, gh);
  stateWrite(ctx, undefined, { _: [], create: true });
  const work = Array.from({ length: 1937 }, (_, i) => ({ module: `m${i % 200}`, kind: 'notice', from: 'office-readers', merged: 1000 + i }));
  stateWrite(ctx, 'changes', { _: [], from: file(root, 'w.json', JSON.stringify({ work })) });
  const mine = () => gh.s.comments.filter((c) => c.body.split('\n')[0].includes(mark('changes')));
  assert.ok(mine().length > 2);
  assert.ok(mine().every((c) => c.body.length < RECORD_LIMIT));
  assert.deepEqual(readRecords(gh, 'o/product').records['changes'].data, { work });
  // Written again shorter, it takes fewer parts; a part no longer needed is emptied, and nothing of it is read.
  const parts = mine().length;
  stateWrite(ctx, 'changes', { _: [], from: file(root, 'w.json', JSON.stringify({ work: work.slice(0, 10) })) });
  assert.equal(mine().length, parts);
  assert.deepEqual(readRecords(gh, 'o/product').records['changes'].data, { work: work.slice(0, 10) });
  // And longer again, it reuses its comments.
  stateWrite(ctx, 'changes', { _: [], from: file(root, 'w.json', JSON.stringify({ work })) });
  assert.equal(mine().length, parts);
  assert.deepEqual(readRecords(gh, 'o/product').records['changes'].data, { work });
  out.length = 0;
  stateRead(ctx, 'changes', { _: [] });
  assert.match(out.join('\n'), /office-readers/);
  assert.doesNotMatch(out.join('\n'), /"parts"/);
});

test('a record in parts with a part missing fails plainly; one item too large for a comment fails plainly', () => {
  const root = makeRepo(productFiles());
  const gh = fakeGitHub();
  const { ctx } = ctxFor(root, gh);
  stateWrite(ctx, undefined, { _: [], create: true });
  const work = Array.from({ length: 1937 }, (_, i) => ({ module: `m${i}`, kind: 'notice', from: 'p', merged: i }));
  stateWrite(ctx, 'changes', { _: [], from: file(root, 'w.json', JSON.stringify({ work })) });
  gh.s.comments = gh.s.comments.filter((c) => !c.body.startsWith(`<!-- ${partMark('changes', 2)} -->`));
  assert.throws(() => readRecords(gh, 'o/product'), /the changes record is written in \d+ parts and part 2 is missing; write the record again/);
  assert.throws(() => recordParts('round', { modules: [{ why: 'x'.repeat(70000) }] }), /an entry of the round record is too large for one comment on its own/);
  assert.throws(() => recordParts('stop', { words: 'x'.repeat(70000) }), /too large for one comment, and has no list/);
});
