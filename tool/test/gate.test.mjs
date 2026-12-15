// The gate for changes to Process4 (process/lanes/gate/design.md, section 5; PROCESS #93's build note, element 10): the line's
// parser, which pull requests are a process change, each refusal and each pass of the verdict, and the audit record's
// staleness. Run once by `p4 self-test`.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { auditRecord, auditRecordOf, gateVerdict, isProcessChange, lineFor, parseLine } from '../lib/gate.mjs';
import { commit, makeRepo } from './helpers.mjs';
import { git } from '../lib/util.mjs';

const H = 'a'.repeat(40);
const C = 'c'.repeat(40);
const q = { log: () => {} };
const line = (over = {}) => {
  const f = { date: '2026-12-14', pr: 7, approved: 'yes', full: 'no', audit: 'no', version: `commit ${H}`, ...over };
  return `${f.date} | pull request ${f.pr} | approved: ${f.approved} | full path: ${f.full} | audit: ${f.audit} | version: ${f.version}`;
};

test('parseLine reads each field of a well-formed line, and nothing of any other shape', () => {
  assert.deepEqual(parseLine(line()), { date: '2026-12-14', pr: 7, approved: 'yes', fullPath: 'no', audit: 'no', commit: H });
  assert.deepEqual(parseLine(line({ approved: 'no', full: 'yes', audit: 'yes', version: `note process/lanes/x/note.md ${C}` })),
    { date: '2026-12-14', pr: 7, approved: 'no', fullPath: 'yes', audit: 'yes', note: 'process/lanes/x/note.md', blob: C });
  for (const bad of [
    line({ date: '2026-13-01' }), line({ date: '2026-02-30' }), line({ date: '14 Dec 2026' }),
    line({ pr: 0 }), line({ pr: '07' }), line({ pr: 'x' }),
    line({ approved: 'Yes' }), line({ approved: 'maybe' }), line({ full: '' }), line({ audit: 'y' }),
    line({ version: `commit ${H.slice(1)}` }), line({ version: `commit ${'A'.repeat(40)}` }), line({ version: H }),
    line({ audit: 'yes' }), // the audit runs, so the version is the note
    line({ version: `note n.md ${C}` }), // no audit, so the version is the commit
    line({ audit: 'yes', version: `note ${C}` }), line({ audit: 'yes', version: `note a b ${C}` }),
    `${line()} `, ` ${line()}`, `${line()} | extra`, line().replace(/ \| /g, '|'), `- ${line()}`, `${line()}\r`, '',
  ]) assert.equal(parseLine(bad), null, bad);
});

test('lineFor finds the pull request\'s line, the later of two ruling, and ignores the rest of the file', () => {
  const file = ['# Approved changes', '', 'A line: <date> | pull request <number> | …', line({ pr: 8 }), line(), line({ pr: 9 })].join('\n');
  assert.equal(lineFor(file, 7).approved, 'yes');
  assert.equal(lineFor(`${file}\n${line({ approved: 'no' })}\n`, 7).approved, 'no'); // a "no" after a "yes" withdraws it
  assert.equal(lineFor(file, 10), null);
  assert.equal(lineFor('', 7), null);
  assert.equal(lineFor(null, 7), null);
});

test('isProcessChange: the tool, the state service, the shims, a workflow or a governing text; not the rest', () => {
  for (const p of ['tool/p4.mjs', 'service/src/index.js', 'shims/module-tests.yml', '.github/workflows/tool-tests.yml',
    'design/06d-changing-the-process.md', 'build/01-the-tool-and-the-required-run.md', 'starting_texts/process.md']) {
    assert.equal(isProcessChange([p]), true, p);
    assert.equal(isProcessChange(['process/approved-changes.md', p]), true, p); // a line with a process file cannot approve itself
  }
  for (const p of ['process/approved-changes.md', 'process/decisions/x.md', 'process/decisions-index.md', 'process/research/x.md',
    'process/areas/a.md', 'process/lanes/gate/design.md', 'process/README.md', 'process/governing-map.json', 'CLAUDE.md',
    '.claude/settings.json', 'process/budgets.json', 'tools/x', 'designs/x', '.github/CODEOWNERS']) assert.equal(isProcessChange([p]), false, p);
  assert.equal(isProcessChange([]), false);
});

test('gate verdict passes what is not a process change, and a process change only on the owner\'s line as it holds at the head', () => {
  const v = (approvals, over = {}) => gateVerdict(null, { head: H, pr: 7, approvals, record: null, paths: ['tool/p4.mjs'], ...q, ...over });
  assert.equal(v('', { paths: ['process/research/x.md'] }), 0);
  assert.equal(v(line()), 0);
  assert.throws(() => v(''), /holds no line for pull request 7, a process change/);
  assert.throws(() => v(line({ pr: 8 })), /holds no line for pull request 7/);
  assert.throws(() => v(line({ approved: 'maybe' })), /holds no line for pull request 7/); // malformed is no line
  assert.throws(() => v(line({ approved: 'no' })), /says approved: no/);
  assert.throws(() => v(`${line()}\n${line({ approved: 'no' })}`), /says approved: no/);
  assert.throws(() => v(line({ version: `commit ${C}` })), /approves the commit cccccccccc, not the head aaaaaaaaaa/);
  assert.throws(() => gateVerdict(null, { head: 'x', pr: 7, paths: [], ...q }), /--head/);
  assert.throws(() => gateVerdict(null, { head: H, pr: 7, ...q }), /--base/);
  assert.throws(() => gateVerdict(null, { head: H, pr: Number(undefined), paths: [], ...q }), /--pr/);
});

test('gate verdict reads its own paths: a file moved out of a process root, and a path git would quote, are a process change', () => {
  const root = makeRepo({ 'README.md': 'x', 'tool/lib/x.mjs': 'export const x = 1;\n' });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  mkdirSync(join(root, 'process'));
  git(['mv', 'tool/lib/x.mjs', 'process/x.mjs'], { cwd: root });
  git(['commit', '-q', '-m', 'move'], { cwd: root });
  const moved = git(['rev-parse', 'HEAD'], { cwd: root });
  assert.deepEqual(git(['diff', '--name-only', `${base}...${moved}`], { cwd: root }).split('\n'), ['process/x.mjs']); // what rename detection would show
  assert.throws(() => gateVerdict(root, { base, head: moved, pr: 7, approvals: '', ...q }), /holds no line for pull request 7/);
  const accented = commit(root, { 'design/ü.md': 'x' });
  assert.throws(() => gateVerdict(root, { base: moved, head: accented, pr: 7, approvals: '', ...q }), /holds no line for pull request 7/);
  const quoted = commit(root, { '.github/workflows/a"b.yml': 'x' });
  assert.throws(() => gateVerdict(root, { base: accented, head: quoted, pr: 7, approvals: '', ...q }), /holds no line for pull request 7/);
  assert.equal(gateVerdict(root, { base: quoted, head: commit(root, { 'process/research/ü.md': 'x' }), pr: 7, approvals: '', ...q }), 0);
});

test('gate verdict with the audit: the note must be the approved blob at the head, and the record for the head with no open departure', () => {
  const root = makeRepo({ 'README.md': 'x' });
  const base = git(['rev-parse', 'HEAD'], { cwd: root });
  const head = commit(root, { 'tool/lib/x.mjs': 'x', 'process/lanes/x/note.md': 'what he approved\n' });
  const blob = git(['rev-parse', `${head}:process/lanes/x/note.md`], { cwd: root });
  const yes = line({ audit: 'yes', version: `note process/lanes/x/note.md ${blob}` });
  const rec = (over = {}) => ({ commit: head, departures: [{ text: 'an earlier one, removed', open: false }], written: '2026-12-14T10:00Z', ...over });
  const v = (approvals, record) => gateVerdict(root, { base, head, pr: 7, approvals, record, ...q });
  assert.equal(v(yes, rec()), 0);
  assert.equal(v(yes, rec({ departures: [] })), 0);
  assert.throws(() => v(yes, null), /calls for the audit, and pull request 7 has no audit record/);
  assert.throws(() => v(yes, rec({ commit: C })), /the audit record is for cccccccccc, not the head/); // stale: a new commit
  assert.throws(() => v(yes, rec({ departures: [{ text: 'd', open: true }] })), /has an open departure/);
  assert.throws(() => v(yes, rec({ departures: [{ text: 'd' }] })), /has an open departure/);
  assert.throws(() => v(yes, rec({ departures: undefined })), /has an open departure/);
  assert.throws(() => v(line({ audit: 'yes', version: `note process/lanes/x/note.md ${C}` }), rec()), /note\.md at the head is .*, not the version cccccccccc/);
  assert.throws(() => v(line({ audit: 'yes', version: `note process/lanes/x/gone.md ${blob}` }), rec()), /gone\.md at the head is absent/);
  // the note changed after his approval: the line no longer holds
  const head2 = commit(root, { 'process/lanes/x/note.md': 'more than he approved\n' });
  assert.throws(() => gateVerdict(root, { base, head: head2, pr: 7, approvals: yes, record: rec({ commit: head2 }), ...q }), /not the version/);
  // where the audit is "no", the record is not read
  assert.equal(v(line({ version: `commit ${head}` }), null), 0);
});

test('audit record writes one marked record on the pull request, rewritten in place, naming the commit audited', () => {
  const comments = [];
  const gh = {
    getPR: (_s, n) => (n === 7 ? { number: 7 } : null),
    comments: () => comments,
    addComment: (_s, _n, body) => comments.push({ id: comments.length + 1, body }),
    editComment: (_s, id, body) => { comments.find((c) => c.id === id).body = body; },
  };
  const ctx = { slug: 'o/p', gh, log: () => {}, nowMs: () => Date.parse('2026-12-14T10:00:00Z') };
  assert.equal(auditRecord(ctx, 7, { commit: H, departures: [{ text: 'one', open: true }] }), 0);
  assert.deepEqual(auditRecordOf(comments), { commit: H, departures: [{ text: 'one', open: true }], written: '2026-12-14T10:00Z', id: 1 });
  assert.equal(auditRecord(ctx, 7, { commit: C, departures: [{ text: 'one', open: false }, { text: 'two', open: false }] }), 0);
  assert.equal(comments.length, 1);
  const r = auditRecordOf(comments);
  assert.deepEqual(r.departures.map((d) => d.open), [false, false]);
  assert.throws(() => auditRecord(ctx, 8, { commit: H, departures: [] }), /no pull request 8/);
  assert.throws(() => auditRecord(ctx, 7, { departures: [] }), /name the audited commit/);
  assert.throws(() => auditRecord(ctx, 7, { commit: H, departures: [{ text: 'x', open: 'yes' }] }), /list the departures/);
  assert.throws(() => auditRecord(ctx, 7, { commit: H }), /list the departures/);
});
