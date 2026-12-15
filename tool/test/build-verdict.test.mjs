// Pass or fail on GitHub (tool/lib/build/verdict.mjs; requirement 14; the design of 14 December 2026, section 5): one
// verdict comment, rewritten in place, and the required run that reads it and nothing else (shims/module-tests.yml,
// `run verdict`). The fake GitHub of helpers.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fail } from '../lib/util.mjs';
import { VERDICT_MARK, askRun, commands, verdict, verdictBody, writeVerdict } from '../lib/build/verdict.mjs';
import { fakeGitHub } from './helpers.mjs';

const H = 'a'.repeat(40);
const G = 'b'.repeat(40);
const ctxOf = (gh) => { const out = []; return { ctx: { slug: 'o/p', gh, log: (x) => out.push(String(x)) }, out }; };
const file = (text) => { const f = join(mkdtempSync(join(tmpdir(), 'p4-verdict-')), 'v.txt'); writeFileSync(f, text); return f; };
const judged = (o) => { try { return verdict({ log: () => {}, summary: null, ...o }); } catch (e) { if (e instanceof Fail) return e.message; throw e; } };

test('14: one verdict comment on the pull request, rewritten in place for each commit', () => {
  const gh = fakeGitHub();
  const { ctx } = ctxOf(gh);
  gh.s.comments.push({ id: 1, on: 7, body: 'a person\'s comment' });
  writeVerdict(ctx, 7, { commit: H, result: 'fail' });
  writeVerdict(ctx, 7, { commit: G, result: 'pass' });
  const mine = gh.s.comments.filter((c) => c.body.startsWith(`<!-- ${VERDICT_MARK} -->`));
  assert.equal(mine.length, 1);
  assert.equal(mine[0].body, verdictBody(G, 'pass'));
  assert.equal(gh.s.comments.find((c) => c.id === 1).body, 'a person\'s comment');
  assert.throws(() => writeVerdict(ctx, 7, { commit: G, result: 'maybe' }), /pass, fail or none/);
});

test('14: the required run passes only on a pass or none for the head; a fail, another commit or no verdict fails it', () => {
  assert.equal(judged({ head: H, verdictFile: file(verdictBody(H, 'pass')) }), 0);
  assert.equal(judged({ head: H, verdictFile: file(verdictBody(H, 'none')) }), 0);
  assert.match(judged({ head: H, verdictFile: file(verdictBody(H, 'fail')) }), /is fail/);
  assert.match(judged({ head: H, verdictFile: file(verdictBody(G, 'pass')) }), /not the head/);
  assert.match(judged({ head: H, verdictFile: file('') }), /no verdict/);
  assert.match(judged({ head: H, verdictFile: '/no/such/file' }), /no verdict/);
  // the file as the workflow writes it: the comment's body as gh prints it
  assert.equal(judged({ head: H, verdictFile: file(`${verdictBody(H, 'pass')}\n`) }), 0);
  // a draft cannot merge: it passes at once, as today
  assert.equal(judged({ head: H, verdictFile: file(''), draft: true }), 0);
  // the command as tool/p4.mjs's table holds it
  const { ctx } = ctxOf(fakeGitHub());
  assert.equal(commands['run verdict'](ctx, { _: [], head: H, verdict: file(verdictBody(H, 'none')), draft: 'false' }), 0);
});

test('14: a verdict on a ready pull request asks GitHub for a run by draft and ready again; no run is read back', () => {
  const gh = fakeGitHub();
  const { ctx } = ctxOf(gh);
  const pr = gh.createPR('o/p', { head: 'job/a.2', base: 'tranche', title: 't', draft: true });
  askRun(ctx, pr.number);
  assert.deepEqual(gh.s.calls, [], 'a draft is left: ready asks for its run');
  pr.draft = false;
  askRun(ctx, pr.number);
  assert.deepEqual(gh.s.calls, [['draft', pr.number]]);
  assert.equal(pr.draft, false);
});

test('The required run: its job\'s name and its triggers are as before; its permissions gain only pull-requests: read; it reads the pull request as it is now (his "25. as recommended" of 15 Dec 2026) and the verdict comment, and judges the present head and draft flag', () => {
  const yml = readFileSync(new URL('../../shims/module-tests.yml', import.meta.url), 'utf8');
  assert.match(yml, /\njobs:\n {2}module-tests:\n/);
  assert.equal((yml.match(/permissions:\n {6}contents: read\n {6}pull-requests: read\n {4}steps:/g) || []).length, 1, 'the job: contents and pull requests, read only');
  assert.match(yml, /\npermissions:\n {2}contents: read\nconcurrency:/);
  assert.match(yml, /types: \[opened, synchronize, reopened, edited, ready_for_review, converted_to_draft\]/);
  assert.doesNotMatch(yml, /pull_request_target|: write\b/);
  assert.equal((yml.match(/pull-requests:/g) || []).length, 1);
  assert.doesNotMatch(yml, /process4-job|process4-test-record/);
  assert.match(yml, /gh api "repos\/\$REPO\/pulls\/\$PR" --jq '"draft=\\\(\.draft\)", "head=\\\(\.head\.sha\)"' >> "\$GITHUB_OUTPUT"/);
  assert.match(yml, /HEAD_SHA: \$\{\{ steps\.now\.outputs\.head \}\}\n {10}DRAFT: \$\{\{ steps\.now\.outputs\.draft \}\}/);
  assert.doesNotMatch(yml, /github\.event\.pull_request\.head\.sha/);
  // the discipline gate skips on the present draft flag, read before it (PROCESS's ruling on fix 25): no event's flag is read
  assert.match(yml, /- name: the discipline gate \(doc check --strict --base, sizes --strict\)\n {8}if: steps\.pin\.outputs\.gate == 'true' && steps\.now\.outputs\.draft != 'true'\n/);
  assert.ok(yml.indexOf('id: now') < yml.indexOf('- name: the discipline gate'), 'the pull request is read before the gate');
  assert.doesNotMatch(yml, /github\.event\.pull_request\.draft/);
  assert.match(yml, /startswith\("<!-- process4-verdict -->"\)/);
  assert.match(yml, /run verdict --head "\$HEAD_SHA" --draft "\$DRAFT" --verdict "\$RUNNER_TEMP\/verdict.txt"/);
  assert.match(yml, /the discipline gate \(doc check --strict --base, sizes --strict\)/);
});
