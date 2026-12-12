import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchLine, loadModules, notYetMet, ownerOf, readAt } from '../lib/config.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Fail, git, makeGh, methodOf, parseArgs, splitHeaders, writePace } from '../lib/util.mjs';
import { config, makeRepo, productFiles } from './helpers.mjs';
import { makeGitHub } from '../lib/github.mjs';

const answers = (...rs) => {
  const calls = [];
  return { calls, exec: (args) => { calls.push(args); return rs.shift(); } };
};

test('a rate-limit answer is waited on and tried again', () => {
  const e = answers({ code: 1, stderr: 'HTTP 403: API rate limit exceeded' }, { code: 0, stdout: '{"ok":1}' });
  const waits = [];
  const gh = makeGh({ exec: e.exec, wait: (ms) => waits.push(ms), pace: () => {} });
  assert.deepEqual(gh(['api', 'x']), { ok: 1 });
  assert.deepEqual(waits, [60000]);
});

// merge's notice count is read again once the pacer's and a rate limit's waits are over, right before the merge is sent
test('a request\'s `before` runs after each wait, right before it is sent; a throw there sends nothing', () => {
  const line = [];
  const e = answers({ code: 1, stderr: 'HTTP 403: API rate limit exceeded' }, { code: 0, stdout: '{"ok":1}' });
  const gh = makeGh({ exec: (a) => { line.push('sent'); return e.exec(a); }, wait: () => line.push('waited'), pace: () => line.push('paced') });
  assert.deepEqual(gh(['api', '-X', 'PUT', 'x'], { before: () => line.push('before') }), { ok: 1 });
  assert.deepEqual(line, ['paced', 'before', 'sent', 'waited', 'paced', 'before', 'sent']);
  line.length = 0;
  assert.throws(() => gh(['api', '-X', 'PUT', 'x'], { before: () => { throw new Fail('a notice reached it'); } }), /a notice reached it/);
  assert.deepEqual(line, ['paced']);
  // the client's merge hands its `before` to the request
  let handed = null;
  makeGitHub((args, opts) => { handed = opts?.before; return { merged: true }; }).mergePR('o/r', 5, 'a'.repeat(40), 't', () => 'x');
  assert.equal(handed(), 'x');
});

test('a write is tried up to four times again, then fails with GitHub\'s words', () => {
  const e = answers(...Array(6).fill({ code: 1, stderr: 'HTTP 502: Bad Gateway' }));
  const gh = makeGh({ exec: e.exec, wait: () => {}, pace: () => {} });
  assert.throws(() => gh(['api', 'x']), (err) => err instanceof Fail && /502/.test(err.message));
  assert.equal(e.calls.length, 5);
});

test('any other refusal is not tried again', () => {
  const e = answers({ code: 1, stderr: 'HTTP 422: Validation Failed' });
  const gh = makeGh({ exec: e.exec, wait: () => {}, pace: () => {} });
  assert.throws(() => gh(['api', 'x']), /422/);
  assert.equal(e.calls.length, 1);
});

test('a call allowed to fail answers null and keeps GitHub\'s words until the next call', () => {
  const e = answers({ code: 1, stderr: 'gh: Validation Failed (HTTP 422)\nbody is too long' }, { code: 0, stdout: '{"ok":1}' });
  const gh = makeGh({ exec: e.exec, wait: () => {}, pace: () => {} });
  assert.equal(gh(['api', 'x'], { allowFail: true }), null);
  assert.equal(gh.refused, 'gh: Validation Failed (HTTP 422) body is too long');
  gh(['api', 'y']);
  assert.equal(gh.refused, null);
});

test('a refusal keeps GitHub\'s own message from standard output, thrown or kept', () => {
  const body = JSON.stringify({ message: 'Validation Failed', errors: [{ resource: 'IssueComment', code: 'custom', field: 'body', message: 'body is too long (maximum is 65536 characters)' }], status: '422' });
  const refused = { code: 1, stderr: 'gh: Validation Failed (HTTP 422)', stdout: body };
  const gh = makeGh({ exec: answers(refused, refused).exec, wait: () => {}, pace: () => {} });
  const words = 'gh: Validation Failed (HTTP 422); GitHub said: Validation Failed; body is too long (maximum is 65536 characters)';
  assert.throws(() => gh(['api', 'x']), (e) => e instanceof Fail && e.message === `GitHub refused: ${words}`);
  assert.equal(gh(['api', 'x'], { allowFail: true }), null);
  assert.equal(gh.refused, words);
});

test('arguments', () => {
  assert.deepEqual(parseArgs(['push', '--blocked', 'dates', 'why not']), { _: ['push', 'why not'], blocked: 'dates' });
  assert.deepEqual(parseArgs(['open', '--into-main', '--title', 't']), { _: ['open'], 'into-main': true, title: 't' });
});

test('the module list, ownership by the longest path, and requirements not yet met', () => {
  const root = makeRepo(productFiles());
  const mods = loadModules(root, config());
  assert.deepEqual(mods.map((m) => [m.name, m.order]), [['dates', 1], ['orders', 2]]);
  assert.equal(ownerOf(mods, 'src/orders/index.mjs').name, 'orders');
  assert.equal(ownerOf(mods, 'README.md'), null);
  assert.equal(ownerOf([...mods, { name: 'deep', files: ['src/orders/deep/'], tests: [] }], 'src/orders/deep/x.mjs').name, 'deep');
  assert.deepEqual(notYetMet(productFiles()['process/modules/orders.md']), ['R2']);
});

test('the fetch line is one standalone command, the fetch script in the process folder, so one exact allow rule matches it', () => {
  assert.equal(fetchLine(config()), 'node process/p4-fetch.mjs');
  assert.equal(fetchLine(config({ process_folder: 'ops' })), 'node ops/p4-fetch.mjs');
  assert.throws(() => fetchLine(config({ process: { repository: 'r', commit: 'abc' } })), /40-character/);
});

// The script itself (shims/p4-fetch.mjs), run as a session runs it: from the product's root, against a process repository.
test('the fetch script makes the copy at the named commit, installs, links the fixed folder, and only relinks a second time', () => {
  const proc = makeRepo({ 'tool/package.json': { name: 't', version: '1.0.0' }, 'tool/package-lock.json': { name: 't', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 't', version: '1.0.0' } } } });
  const sha = git(['rev-parse', 'HEAD'], { cwd: proc });
  const product = makeRepo({ 'process.json': config({ process: { repository: proc, version: '4.0.0', commit: sha } }) });
  const home = mkdtempSync(join(tmpdir(), 'p4-home-'));
  const link = join(home, 'process4', 'current');
  const script = fileURLToPath(new URL('../../shims/p4-fetch.mjs', import.meta.url));
  const env = { ...process.env, HOME: home, P4_FETCH_LINK: link };
  const run = () => execFileSync(process.execPath, [script], { cwd: product, env, encoding: 'utf8' });
  assert.match(run(), new RegExp(`the process at ${sha.slice(0, 10)}`));
  assert.equal(realpathSync(link), realpathSync(join(home, 'process4', sha)));
  assert.ok(existsSync(join(link, '.p4-fetched'))); // installed: a second run makes nothing again
  assert.equal(git(['rev-parse', 'HEAD'], { cwd: link }), sha);
  run(); // the copy is there: no clone, the link replaced in place
  assert.equal(realpathSync(link), realpathSync(join(home, 'process4', sha)));
  assert.throws(() => execFileSync(process.execPath, [script], { cwd: home, env, stdio: 'pipe' }), /process\.json/);
});

// G1 and G2 (the owner's decision, 27 Nov 2026): content-creating writes are paced across this machine's p4 commands;
// a rate-limited call waits as GitHub says, from the answer's headers.
const clock = (start = Date.parse('2026-11-27T10:00:00Z')) => {
  const c = { t: start, waits: [] };
  c.nowMs = () => c.t;
  c.wait = (ms) => { c.waits.push(ms); c.t += ms; };
  return c;
};
const paceFile = () => join(mkdtempSync(join(tmpdir(), 'p4-pace-')), 'writes.json');
const headed = (status, headers, body) => `HTTP/2.0 ${status}\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${body}`;
const LIMITED = 'gh: You have exceeded a secondary rate limit and have been temporarily blocked from content creation. (HTTP 403)';

test('every write starts at least a second after the last write of any p4 command on this machine; reads are not paced', () => {
  const c = clock();
  const file = paceFile();
  const calls = [];
  const exec = (args) => { calls.push([c.t, args]); return { code: 0, stdout: methodOf(args) === 'GET' ? '{"r":1}' : headed('201 Created', { 'Content-Type': 'application/json' }, '{"id":5}') }; };
  const gh = makeGh({ exec, wait: c.wait, nowMs: c.nowMs, paceFile: file, role: 'arch' });
  // another p4 command on the same machine, sharing the file
  const other = makeGh({ exec, wait: c.wait, nowMs: c.nowMs, paceFile: file, role: 'arch' });
  assert.deepEqual(gh(['api', '-X', 'POST', 'repos/o/p/issues/1/comments', '--input', '-'], { input: '{}' }), { id: 5 });
  assert.deepEqual(gh(['api', 'repos/o/p/pulls/1']), { r: 1 });
  assert.deepEqual(gh(['api', 'repos/o/p/pulls/2']), { r: 1 });
  other(['api', '-X', 'PATCH', 'repos/o/p/issues/comments/9', '--input', '-'], { input: '{}' });
  c.t += 5000;
  gh(['api', '--method', 'PUT', 'repos/o/p/pulls/1/merge', '--input', '-'], { input: '{}' });
  assert.deepEqual(c.waits, [1000]);
  const writes = calls.filter(([, a]) => methodOf(a) !== 'GET');
  assert.deepEqual(writes.map(([t]) => t - writes[0][0]), [0, 1000, 6000]);
  // every call asks for the answer's headers, reads as well as writes
  assert.ok(calls.every(([, a]) => a[1] === '-i'));
});

test('writePace never gives two writes the same start, and waits outside its lock', () => {
  const c = clock();
  const file = paceFile();
  const t0 = c.t;
  for (let i = 0; i < 3; i++) writePace({ file, nowMs: c.nowMs, wait: c.wait, role: 'arch' });
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).last, t0 + 2000);
  assert.equal(existsSync(`${file}.lock`), false);
});

test('a rate-limited write waits the retry-after its headers give', () => {
  const c = clock();
  const e = answers({ code: 1, stderr: LIMITED, stdout: headed('403 Forbidden', { 'Retry-After': '30' }, '{"message":"You have exceeded a secondary rate limit"}') },
    { code: 0, stdout: headed('201 Created', {}, '{"id":1}') });
  const gh = makeGh({ exec: e.exec, wait: c.wait, nowMs: c.nowMs, pace: () => {} });
  assert.deepEqual(gh(['api', '-X', 'POST', 'x', '--input', '-']), { id: 1 });
  assert.deepEqual(c.waits, [30000]);
});

test('with no retry-after and x-ratelimit-remaining 0, it waits until x-ratelimit-reset', () => {
  const c = clock();
  const reset = Math.floor(c.t / 1000) + 200;
  const e = answers({ code: 1, stderr: 'gh: API rate limit exceeded (HTTP 403)', stdout: headed('403 Forbidden', { 'X-Ratelimit-Remaining': '0', 'X-Ratelimit-Reset': String(reset) }, '{}') },
    { code: 0, stdout: headed('200 OK', {}, '{"ok":1}') });
  const gh = makeGh({ exec: e.exec, wait: c.wait, nowMs: c.nowMs, pace: () => {} });
  assert.deepEqual(gh(['api', '-X', 'PATCH', 'x', '--input', '-']), { ok: 1 });
  assert.deepEqual(c.waits, [reset * 1000 - Date.parse('2026-11-27T10:00:00Z') + 1000]);
});

test('otherwise a minute, doubling each time; after the fourth wait it fails, naming the time after which to run again; every write is paced', () => {
  const c = clock();
  const e = answers(...Array(6).fill({ code: 1, stderr: LIMITED, stdout: headed('403 Forbidden', { 'X-Ratelimit-Remaining': '4000' }, '{"message":"You have exceeded a secondary rate limit"}') }));
  let paced = 0;
  const gh = makeGh({ exec: e.exec, wait: c.wait, nowMs: c.nowMs, pace: () => { paced++; } });
  assert.throws(() => gh(['api', '-X', 'POST', 'x', '--input', '-'], { allowFail: true }),
    (err) => err instanceof Fail && /secondary rate limit/.test(err.message) && /run the command again after 2026-11-27T10:31:00Z$/.test(err.message));
  assert.deepEqual(c.waits, [60000, 120000, 240000, 480000]);
  assert.equal(e.calls.length, 5);
  assert.equal(paced, 5);
});

test('a server error is still tried again after 5, 10, 15 and 20 seconds; the headers are taken off what a write hands back', () => {
  const c = clock();
  const e = answers({ code: 1, stderr: 'gh: HTTP 502: Bad Gateway' }, { code: 0, stdout: headed('200 OK', { Server: 'GitHub.com' }, '') });
  const gh = makeGh({ exec: e.exec, wait: c.wait, nowMs: c.nowMs, pace: () => {} });
  assert.equal(gh(['api', '-X', 'POST', 'x']), null);
  assert.deepEqual(c.waits, [5000]);
  // a caller that asks for the headers itself gets them
  const f = answers({ code: 0, stdout: headed('201 Created', {}, '') });
  assert.match(makeGh({ exec: f.exec, wait: c.wait, nowMs: c.nowMs, pace: () => {} })(['api', '-i', '-X', 'POST', 'y']), /^HTTP\/2\.0 201/);
  assert.deepEqual(splitHeaders('HTTP/2.0 403 Forbidden\r\nRetry-After: 7\r\n\r\n{"a":1}'), { headers: { 'retry-after': '7' }, body: '{"a":1}', status: 403 });
});

test('a refusal with no body names its status: a 502 so answered is tried again, and another ends naming the status', () => {
  const c = clock();
  const empty = (status) => ({ code: 1, stdout: headed(status, {}, ''), stderr: 'unexpected end of JSON input' });
  const e = answers(empty('502 Bad Gateway'), { code: 0, stdout: headed('201 Created', {}, '{"number":7}') });
  assert.deepEqual(makeGh({ exec: e.exec, wait: c.wait, nowMs: c.nowMs, pace: () => {} })(['api', '-X', 'POST', 'x']), { number: 7 });
  assert.deepEqual(c.waits, [5000]);
  const f = answers(empty('403 Forbidden'));
  assert.throws(() => makeGh({ exec: f.exec, wait: c.wait, nowMs: c.nowMs, pace: () => {} })(['api', '-X', 'POST', 'x']), (err) => err instanceof Fail && /GitHub refused: unexpected end of JSON input \(HTTP 403\)/.test(err.message));
});

test('a file at a commit larger than git\'s output is read is a failure naming it and its size, never "no file"', () => {
  const root = makeRepo({ ...productFiles(), 'big.txt': 'x'.repeat(5000) });
  assert.equal(readAt(root, 'big.txt', 'HEAD').length, 5000);
  assert.equal(readAt(root, 'none.txt', 'HEAD'), null, 'a file not there is still none');
  assert.throws(() => readAt(root, 'big.txt', 'HEAD', { maxBuffer: 1000 }), (e) => e instanceof Fail && /^big\.txt at HEAD is 5000 bytes, more than the 1000 bytes/.test(e.message));
  assert.equal(readAt(root, 'none.txt', 'HEAD', { maxBuffer: 1000 }), null);
});
