// The owner's decision of 27 Nov 2026, H, J and N: a gap in the tool's description of the host never refuses code, and a
// note standing only on one is not kept (H); the reading faults the jobs reported, corrected where the tool contradicted
// build text 2c (J); the host facilities they reported, described and classified (N).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadTree } from '../lib/notice/model.mjs';
import { check } from '../lib/notice/check.mjs';
import { loadReader, makeProgram, makeStandardProgram, NODE_DESCRIPTION, HOST_DESCRIPTION, STANDARD_DESCRIPTION } from '../lib/notice/ts.mjs';
import { hostFacilities, packageOf, isHostFacility } from '../lib/notice/refs.mjs';
import { usesReading } from '../lib/usescmd.mjs';
import { caseProduct, read } from './refs-helpers.mjs';

const outside = (r, rule) => r.outside.filter((o) => !rule || o.rule === rule);
const at = (r, rule) => outside(r, rule).map((o) => `${o.rule} ${o.line}${o.unknownHost ? ' host' : ''}`);
// a place that is only a facility genuinely reaching out (not a gap in the host model): left aside when a case is "clean"
const notReachOut = (r) => r.outside.filter((o) => !(o.rule === 'R14' && /reaches out/.test(o.what)));

test('N: node:zlib crc32 reads clean, in the reading and the check (civicsmith content #5, PR 1962)', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { crc32 } from 'node:zlib';
/** @param {Uint8Array} bytes @returns {number} */
export function check32(bytes) {
  return crc32(bytes) ^ crc32('abc', 0);
}
` });
  const r = read(root, 'u');
  assert.deepEqual(notReachOut(r), []);
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.equal(hostFacilities().get('node:zlib.crc32'), 'in');
});

test('N: URL.canParse reads clean, in the reading and the check (civicsmith capture job, host gap)', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {string} s @returns {boolean} */
export function isUrl(s) {
  return URL.canParse(s) && URL.canParse(s, 'https://example.com');
}
` });
  const r = read(root, 'u');
  assert.deepEqual(notReachOut(r), []);
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.equal(hostFacilities().get('URL.canParse'), 'in');
});

test('N: new TextDecoder("utf-16le", { fatal: true }) and .decode(bytes, { stream: true }) read clean, in the reading and the check', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {Uint8Array} bytes @returns {string} */
export function utf16(bytes) {
  const d = new TextDecoder('utf-16le', { fatal: true });
  return d.decode(bytes, { stream: true }) + d.encoding + String(d.fatal && d.ignoreBOM) + String(globalThis.TextDecoder === TextDecoder);
}
` });
  const r = read(root, 'u');
  assert.deepEqual(r.outside.filter((o) => !(o.rule === 'R14' && /reaches out/.test(o.what))), []);
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell, []);
  for (const f of ['TextDecoder', 'TextDecoder.decode', 'TextDecoder.encoding', 'TextDecoder.fatal', 'TextDecoder.ignoreBOM']) assert.equal(hostFacilities().get(f), 'in', f);
});

test('N: the facilities the jobs reported are described and classified, those that reach out as out', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { gzipSync, constants } from 'node:zlib';
import { webcrypto, createPrivateKey, createPublicKey, sign, verify, KeyObject, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstatSync, chmodSync, chownSync, openSync, closeSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
/** @param {Uint8Array} bytes @returns {Promise<string>} */
export async function all(bytes) {
  const z = gzipSync(bytes, { level: constants.Z_BEST_SPEED });
  const h = await crypto.subtle.digest('SHA-256', bytes);
  const h2 = await webcrypto.subtle.digest('SHA-256', bytes);
  const k = createPrivateKey('pem');
  const pub = createPublicKey(k);
  const s = sign(null, bytes, k);
  const ok = verify(null, bytes, pub, s) && k instanceof KeyObject;
  const c = createCipheriv('aes-256-gcm', bytes, bytes); c.update(bytes); c.final();
  const dc = createDecipheriv('aes-256-gcm', bytes, bytes); dc.setAuthTag(bytes);
  const dig = createHash('sha256').update(bytes).digest();
  const b = Buffer.of(1, 2, 3); const n = b.readUInt32BE(0); b.writeUIntLE(1, 0, 2);
  const out = spawnSync('ls', []).output;
  const mode = lstatSync('/x').mode; chmodSync('/x', 0o644); chownSync('/x', 1, 1); closeSync(openSync('/x', 'r')); rmSync('/x', { maxRetries: 3 });
  const uid = process.getuid?.(); const mem = process.memoryUsage().rss; const cpu = process.cpuUsage().user;
  process.stdout.write(bytes); process.stdout.once('drain', () => {}); process.stdout.end(() => {});
  const blob = new Blob([bytes]); const ab = await blob.arrayBuffer();
  const reader = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader(); const chunk = await reader.read();
  const cs = new CompressionStream('gzip');
  const dgs = new crypto.DigestStream('SHA-256');
  const a = atob(btoa('x'));
  const row = new DatabaseSync(':memory:').prepare('select 1').get();
  const srv = createServer((req, res) => { res.writeHead(200); res.end(String(req.url)); });
  const nx = [1].values().next(); const done = nx.done;
  return [z, h, h2, ok, dig, n, out, mode, uid, mem, cpu, ab, chunk.done, cs, dgs, a, row, srv, done].join();
}
` });
  const r = read(root, 'u');
  // nothing left out of the description or the classification; closeSync takes a descriptor, not a path (no S5)
  assert.deepEqual(r.outside.filter((o) => !(o.rule === 'R14' && /reaches out/.test(o.what))).map((o) => `${o.rule} ${o.line} ${o.what}`), []);
  assert.deepEqual(check(loadTree(root), 'u').refusals, []);
  const cls = hostFacilities();
  for (const f of ['atob', 'btoa', 'Blob', 'ReadableStream.pipeThrough', 'DecompressionStream', 'CompressionStream', 'crypto.subtle', 'SubtleCrypto.digest',
    'crypto.DigestStream', 'node:crypto.createPrivateKey', 'node:crypto.verify', 'node:crypto.KeyObject', 'node:crypto.createCipheriv', 'node:crypto.webcrypto',
    'BufferConstructor.of', 'Buffer.readUInt32BE', 'Buffer.writeUIntLE', 'node:zlib.gzipSync', 'NodeSpawnResult.output', 'NodeStats.mode', 'IteratorResult.done', 'IteratorResult.value']) {
    assert.equal(cls.get(f), 'in', f);
  }
  for (const f of ['node:crypto.sign', 'SubtleCrypto.sign', 'SubtleCrypto.encrypt', 'node:http.createServer', 'node:sqlite.DatabaseSync', 'NodeStatementSync.get',
    'node:fs.lstatSync', 'node:fs.chmodSync', 'node:fs.openSync', 'NodeProcess.getuid', 'NodeProcess.memoryUsage', 'NodeProcess.cpuUsage', 'NodeWritable.once', 'crypto.randomUUID']) {
    assert.equal(cls.get(f), 'out', f);
  }
});

test('H: a complaint that rests only on the host\'s description is "cannot tell" in the check, even beside the module\'s own comments', () => {
  // URL takes at most two arguments in the tool's description; the third is the module's own stated parameter, which
  // made this refusal (a) before
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {string} label @param {{ fatal: boolean }} opts @returns {URL} */
export const f = (label, opts) => new URL(label, 'http://x/', opts);
/** @param {string} s @returns {number} */
export const g = (s) => s.length;
/** @returns {number} */
export const h = () => g(3);
` });
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals.map((x) => x.at), ['src/u/index.mjs:6']);
  assert.ok(c.cannotTell.some((x) => x.at === 'src/u/index.mjs:2' && x.code === 2554 && /the tool's description of it/.test(x.why)), JSON.stringify(c.cannotTell));
});

test('H: a value of kind any that only a gap in the host\'s description makes is a note on the host, not kept; any other is printed, and not kept as it names no module', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import dgram from 'node:dgram';
/** @returns {Promise<unknown>} */
export async function gaps() {
  const usage = process.resourceUsage();
  const { resourceUsage } = process;
  const key = await crypto.subtle.generateKey('AES-GCM', true, []);
  return [usage.maxRSS, resourceUsage, key.type, dgram.createSocket('udp4')];
}
/** @returns {void} */
export function listen() { process.on('x', (v) => { console.log(v.a); }); }
` });
  const r = read(root, 'u');
  assert.deepEqual(at(r, 'R1'), ['R1 4 host', 'R1 6 host', 'R1 7 host', 'R1 10']);
  assert.ok(at(r, 'S4').every((x) => x.endsWith(' host')), at(r, 'S4').join(', '));
  const { data } = usesReading(loadTree(root), 'u', 'a'.repeat(40));
  assert.deepEqual(data.outside.filter((o) => o.rule === 'R1' || o.rule === 'S4').map((o) => `${o.rule} ${o.line}`), []);
});

test('H: a loop\'s label is never read as a value, beside a const of the same name', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {number[][]} rows @returns {number} */
export function find(rows) {
  const outer = 3;
  let n = 0;
  outer: for (const r of rows) { for (const x of r) { if (x === outer) break outer; n++; } }
  return n;
}
` });
  assert.deepEqual(at(read(root, 'u'), 'R1'), []);
});

test('J: the module\'s own data, a file it wrote in a folder it made, its own program\'s output and its own map are its own channel (R2); a caller\'s are not', () => {
  const root = caseProduct({
    'src/u/data.mjs': 'export const DATA = \'{"a":1}\';\n',
    'src/u/child.mjs': 'process.stdout.write(\'{"a":1}\');\n',
    'src/a/index.mjs': 'export const other = \'{}\';\n',
    'src/u/index.mjs': `import { DATA } from './data.mjs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { other } from '../a/index.mjs';
/** @returns {unknown} */
export function a() { const v = JSON.parse(DATA); return v.a; }
/** @returns {unknown} */
export function b() { const dir = mkdtempSync(join(tmpdir(), 'u-')); const f = join(dir, 'x.json'); writeFileSync(f, '{}'); const v = JSON.parse(readFileSync(f, 'utf8')); return v.a; }
const CHILD = fileURLToPath(new URL('./child.mjs', import.meta.url));
/** @returns {unknown} */
export function c() { const r = spawnSync(process.execPath, [CHILD], { encoding: 'utf8' }); const v = JSON.parse(r.stdout); return v.a; }
/** @type {Map<string, unknown>} */
const cache = new Map();
/** @param {string} k @returns {unknown} */
export function d(k) { cache.set(k, 1); const v = cache.get(k); return v.a; }
/** @param {Map<string, unknown>} m @param {string} k @returns {unknown} */
export function e(m, k) { const v = m.get(k); return v.a; }
/** @param {string} dir @returns {unknown} */
export function f(dir) { const v = JSON.parse(readFileSync(join(dir, 'p.json'), 'utf8')); return v.a; }
/** @returns {unknown} */
export function g() { const v = JSON.parse(other); return v.a; }
/** @param {string} s @returns {unknown} */
export function h(s) { const r = spawnSync(process.execPath, [s], { encoding: 'utf8' }); const v = JSON.parse(r.stdout); return v.a; }
`,
  }, { order: ['a', 'u'] });
  // a map handed in (20), a folder the caller names (22), another module's data (24), a program the caller names (26)
  assert.deepEqual(at(read(root, 'u'), 'R2'), ['R2 20', 'R2 22', 'R2 24', 'R2 26']);
});

// The module's own channel by construction (R2): the text of a file it owns and the output of a program it starts from
// a file it owns stay its own after they are cut up, held in a variable, or gathered from the program's stream. One
// form a line in a test file of module u; the function's name says which.
const OWN_TEXT_HEAD = `import { execFile, execFileSync, exec, fork, spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { login } from '../../src/u/index.mjs';
const CHILD = fileURLToPath(new URL('../../src/u/child.mjs', import.meta.url));
const OWN_URL = new URL('../../src/u/child.mjs', import.meta.url);
const OTHER = fileURLToPath(new URL('../../src/a/data.txt', import.meta.url));
const run = promisify(execFile);
let held = '';
export function setUp() { held = readFileSync(CHILD, 'utf8'); }
`;
const ownTextProduct = (forms) => {
  const text = OWN_TEXT_HEAD + forms.join('\n') + '\n';
  const root = caseProduct({
    'src/u/child.mjs': 'process.stdout.write(\'{"a":1}\');\n',
    'src/u/index.mjs': '/** @returns {Promise<Response>} */\nexport async function login() { return new Response(\'\', { headers: { \'set-cookie\': \'s=%7B%7D\' } }); }\n',
    'src/a/index.mjs': 'export const other = 1;\n',
    'src/a/data.txt': '{}',
    'test/u/x.test.mjs': text,
  }, { order: ['a', 'u'] });
  const lines = text.split('\n');
  return [...new Set(outside(read(root, 'u'), 'R2').map((o) => /function (\w+)/.exec(lines[o.line - 1] ?? '')?.[1] ?? `line ${o.line}`))];
};

test('R2: own-file text and own-program output stay the module\'s own channel through text transforms, variables and streams', () => {
  assert.deepEqual(ownTextProduct([
    // as before: read where it stands
    'export function syncSpawn() { const v = JSON.parse(spawnSync(process.execPath, [CHILD]).stdout); return v.a; }',
    'export function syncExecFile() { const v = JSON.parse(execFileSync(process.execPath, [CHILD])); return v.a; }',
    // (a) the text of a file the module owns, cut up
    'export function sliced() { const v = JSON.parse(readFileSync(CHILD, \'utf8\').slice(1)); return v.a; }',
    'export async function awaitedSliced() { const t = await readFile(OWN_URL, \'utf8\'); const v = JSON.parse(t.slice(t.indexOf(\'{\'), t.lastIndexOf(\'}\') + 1).trim()); return v.a; }',
    'export function letText() { let t = \'\'; t = readFileSync(CHILD, \'utf8\'); const v = JSON.parse(t); return v.a; }',
    'export function letElsewhere() { const v = JSON.parse(held.trim()); return v.a; }',
    'export function decoded() { const b = readFileSync(CHILD); const v = JSON.parse(b.toString(\'utf8\').replace(/x/g, \'\')); return v.a; }',
    'export function template() { const t = readFileSync(CHILD, \'utf8\'); const v = JSON.parse(`[${t.substring(1)}]` + \'\'); return v.a; }',
    'export function splitIndex() { const v = JSON.parse(String(readFileSync(CHILD)).split(\'\\n\')[0]); return v.a; }',
    'export function eachLine() { for (const line of readFileSync(CHILD, \'utf8\').split(\'\\n\')) { const v = JSON.parse(line.trim()); if (v.a) return v.a; } return 0; }',
    'export function mapLine() { return readFileSync(CHILD, \'utf8\').split(\'\\n\').map((line) => { const v = JSON.parse(line.trim()); return v.a; }); }',
    // (b) the output of a program started from a file the module owns, gathered from its stream
    'export async function dataListener() { const c = spawn(process.execPath, [CHILD]); let out = \'\'; c.stdout.on(\'data\', (d) => { out += d; }); await new Promise((r) => c.on(\'close\', r)); const v = JSON.parse(out); return v.a; }',
    'export async function stderrListener() { const c = spawn(process.execPath, [CHILD]); let err = \'\'; c.stderr.setEncoding(\'utf8\'); c.stderr.on(\'data\', (d) => { err = err + d; }); const v = JSON.parse(err); return v.a; }',
    'export async function forAwait() { const c = spawn(process.execPath, [CHILD]); let out = \'\'; for await (const chunk of c.stdout) out += chunk; const v = JSON.parse(out.trim()); return v.a; }',
    'export async function chunkList() { const c = spawn(process.execPath, [CHILD]); const chunks = []; c.stdout.on(\'data\', (d) => chunks.push(d)); await new Promise((r) => c.on(\'close\', r)); const v = JSON.parse(Buffer.concat(chunks).toString()); return v.a; }',
    'export async function forked() { const c = fork(CHILD, [], { silent: true }); let out = \'\'; c.stdout?.on(\'data\', (d) => { out += String(d); }); const v = JSON.parse(out); return v.a; }',
    'export async function promisified() { const { stdout } = await run(process.execPath, [CHILD]); const v = JSON.parse(stdout); return v.a; }',
    'export async function promisifiedResult() { const r = await run(process.execPath, [CHILD]); const v = JSON.parse(r.stdout.split(\'\\n\')[0]); return v.a; }',
    'export function callback() { execFile(process.execPath, [CHILD], (error, stdout) => { const v = JSON.parse(stdout.trim()); return v.a; }); }',
  ]), []);
});

test('R2: text that is not the module\'s own by construction is still a place, with the same transforms', () => {
  const forms = [
    'export function otherFile() { const v = JSON.parse(readFileSync(OTHER, \'utf8\').slice(1)); return v.a; }',
    'export function ownJoinedWithOther() { const t = readFileSync(CHILD, \'utf8\'); const v = JSON.parse(t.slice(1) + readFileSync(OTHER, \'utf8\')); return v.a; }',
    '/** @param {string} p */\nexport function letAlsoFromParameter(p) { let t = readFileSync(CHILD, \'utf8\'); if (p) t = p; const v = JSON.parse(t); return v.a; }',
    'export async function ownFunctionCookie() { const r = await login(); const c = r.headers.get(\'set-cookie\') ?? \'\'; const v = JSON.parse(decodeURIComponent(c.slice(2))); return v.a; }',
    'export async function otherProgram() { const c = spawn(\'ls\', [OTHER]); let out = \'\'; c.stdout.on(\'data\', (d) => { out += d; }); const v = JSON.parse(out); return v.a; }',
    '/** @param {string} p */\nexport async function seededFromParameter(p) { const c = spawn(process.execPath, [CHILD]); let out = p; c.stdout.on(\'data\', (d) => { out += d; }); const v = JSON.parse(out); return v.a; }',
    'export async function twoPrograms() { const c = spawn(process.execPath, [CHILD]); const o = spawn(\'ls\', [OTHER]); let out = \'\'; c.stdout.on(\'data\', (d) => { out += d; }); o.stdout.on(\'data\', (d) => { out += d; }); const v = JSON.parse(out); return v.a; }',
    '/** @param {string} p */\nexport function replacedWithParameter(p) { const t = readFileSync(CHILD, \'utf8\'); const v = JSON.parse(t.replace(\'x\', p)); return v.a; }',
    '/** @param {ReturnType<typeof spawn>} c */\nexport async function childHandedIn(c) { let out = \'\'; c.stdout.on(\'data\', (d) => { out += d; }); const v = JSON.parse(out); return v.a; }',
    'export async function promisifiedOther() { const { stdout } = await run(\'ls\', [OTHER]); const v = JSON.parse(stdout); return v.a; }',
    'export async function throughPromise() { const out = await new Promise((res) => { execFile(process.execPath, [CHILD], (error, stdout) => res(stdout)); }); const v = JSON.parse(String(out)); return v.a; }',
    '/** @param {string} p */\nexport async function listAlsoParameter(p) { const c = spawn(process.execPath, [CHILD]); const chunks = [p]; c.stdout.on(\'data\', (d) => chunks.push(d)); const v = JSON.parse(Buffer.concat(chunks).toString()); return v.a; }',
    '/** @param {(l: string[]) => void} add */\nexport async function listHandedOn(add) { const c = spawn(process.execPath, [CHILD]); const chunks = []; c.stdout.on(\'data\', (d) => chunks.push(d)); add(chunks); const v = JSON.parse(Buffer.concat(chunks).toString()); return v.a; }',
    'export async function shellLine() { const c = exec(`node ${CHILD}`); let out = \'\'; c.stdout?.on(\'data\', (d) => { out += d; }); const v = JSON.parse(out); return v.a; }',
    'export function otherListener() { const c = spawn(process.execPath, [CHILD]); let out = \'\'; c.stdout.on(\'data\', (d) => { out += d; }); process.stdin.on(\'data\', (d) => { out += d; }); const v = JSON.parse(out); return v.a; }',
  ];
  assert.deepEqual(ownTextProduct(forms), forms.map((f) => /function (\w+)/.exec(f)?.[1]));
});

test('J: a member keyed by a well-known symbol is looked up by its own name (R17); one really dropped is still a place', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @typedef {{ name: string, [Symbol.asyncIterator]: () => AsyncIterator<string> }} Lines */
/** @returns {Lines} */
function make() { const it = { name: 'x', async *[Symbol.asyncIterator]() { yield 'a'; } }; return it; }
/** @type {AsyncIterable<string>} */
export const lines = make();
/** @type {Iterable<number>} */
export const nums = { *[Symbol.iterator]() { yield 1; } };
/** @type {{ name: string }} */
export const named = make();
` });
  const r = read(root, 'u');
  assert.deepEqual(outside(r, 'R17').map((o) => `${o.line} ${o.what}`), ['9 a value given a stated type: drops [Symbol.asyncIterator], which the language calls by itself']);
});

test('J: "Object is possibly \'null\'" (2531) is "cannot tell", as 2532, 18047 and 18048 are', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @returns {{ a: string } | null} */
function g() { return null; }
/** @returns {string} */
export const h = () => g().a;
` });
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell.map((x) => x.code), [2531]);
});

test('J: a deliberately bad input in a function stored before and handed to assert.throws or assert.rejects is "cannot tell", never a disagreement', () => {
  const root = caseProduct({
    'src/u/index.mjs': `/** @param {string} s @returns {number} */\nexport function len(s) { if (typeof s !== 'string') throw new TypeError('s'); return s.length; }\n`,
    'test/u/index.test.mjs': `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { len } from '../../src/u/index.mjs';
test('bad', () => {
  const bad = () => len(3);
  assert.throws(bad, TypeError);
  const cases = [() => len(null)];
  for (const c of cases) assert.throws(c);
  const later = async () => len(4);
  return assert.rejects(later);
});
`,
  });
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell.filter((x) => x.code === 2345).map((x) => x.at), ['test/u/index.test.mjs:5', 'test/u/index.test.mjs:7', 'test/u/index.test.mjs:9']);
  assert.deepEqual(at(read(root, 'u'), 'S4'), []);
});

test('J: a guard TypeScript infers (5.5) is no hand-written guard (R3); a written one still is', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {unknown[]} xs @returns {number[]} */
export function nums(xs) { return xs.filter((x) => typeof x === 'number'); }
/** @param {unknown} x @returns {x is number} */
export const isNum = (x) => typeof x === 'number';
` });
  assert.deepEqual(at(read(root, 'u'), 'R3'), ['R3 4']);
});

// The owner's decision C, D, A and B (2 Dec 2026): the tool's model of the Cloudflare Worker + Node platform, filled in
// and corrected from civicsmith's conversions (process/research/civicsmith-worker-tool-gaps-02dec.md).

test('C: the Worker and host globals read clean — Response, Request, Headers, URL.username/password, AbortSignal.timeout, WebAssembly (value and type), TransformStream, FixedLengthStream, console.debug, subtle digest', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {Request} req @returns {Promise<Response>} */
export async function handle(req) {
  const h = new Headers({ 'content-type': 'application/json' });
  h.set('x', h.get('content-type') ?? '');
  const u = new URL(req.url); const who = u.username + ':' + u.password;
  const sig = AbortSignal.timeout(1000);
  const bytes = await req.arrayBuffer();
  const dig = await crypto.subtle.digest('SHA-256', bytes);
  const mod = await WebAssembly.instantiate(bytes, {});
  /** @type {WebAssembly.Instance} */
  const inst = mod.instance;
  const t = new TransformStream(); const fx = new FixedLengthStream(bytes.byteLength);
  console.debug(who, sig.aborted, dig.byteLength, inst.exports, t.readable, fx.writable);
  return Response.json({ ok: true }, { status: 200, headers: h });
}
` });
  const r = read(root, 'u');
  // no complaint rests on the host's description (no "Cannot find name"/"Cannot use namespace as a value", no spurious any)
  assert.deepEqual(at(r, 'S4'), []);
  assert.deepEqual(at(r, 'R1'), []);
  // nothing left as a place but the facilities that genuinely reach out (console, crypto)
  assert.deepEqual(notReachOut(r), []);
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell, []);
  const cls = hostFacilities();
  for (const f of ['Response', 'Response.status', 'Response.json', 'Request', 'Request.arrayBuffer', 'Headers', 'Headers.get', 'URL.username', 'URL.password',
    'AbortSignal.timeout', 'WebAssembly', 'WebAssembly.instantiate', 'WebAssembly.Instance', 'TransformStream', 'FixedLengthStream', 'SubtleCrypto.digest', 'Proxy']) {
    assert.equal(cls.get(f), 'in', f);
  }
});

test('C: Response is recognised whichever runtime the module is written for (a worker that only builds a Response)', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @returns {Response} */
export function notFound() { return new Response('nope', { status: 404, headers: { 'content-type': 'text/plain' } }); }
` });
  const r = read(root, 'u');
  assert.deepEqual(notReachOut(r), []);
  assert.deepEqual(r.uses, []);
});

test('C: node:fs/promises open and rename, and node:module register, are recognised — placed by their own rule, not read as a missing export', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { open, rename } from 'node:fs/promises';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
/** @returns {Promise<number>} */
export async function f() {
  const p = fileURLToPath(new URL('./d/x', import.meta.url));
  const fh = await open(p, 'r'); const st = await fh.stat(); await fh.close();
  await rename(p, p + '2');
  register('./hook.mjs', import.meta.url);
  return st.size;
}
` });
  const r = read(root, 'u');
  // the description now has open/rename/register, so no "has no exported member" and no host-description gap
  assert.deepEqual(at(r, 'S4'), []);
  assert.ok(!r.outside.some((o) => o.unknownHost), JSON.stringify(r.outside.filter((o) => o.unknownHost)));
  // register is forbidden (S2) and placed by that rule, not swallowed as an unknown export
  assert.ok(outside(r, 'S2').some((o) => /node:module.register/.test(o.what)), JSON.stringify(outside(r, 'S2')));
  const cls = hostFacilities();
  assert.equal(cls.get('node:fs/promises.open'), 'out');
  assert.equal(cls.get('node:fs/promises.rename'), 'out');
});

test('C: node:sqlite StatementSync.columns() is recognised, and a Uint8Array bind parameter raises no R6', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { DatabaseSync } from 'node:sqlite';
export class Blobs {
  db = new DatabaseSync(':memory:');
  /** @param {Uint8Array} bytes @returns {void} */
  save(bytes) { this.db.prepare('insert into b values (?)').run(bytes); }
  /** @returns {(string | null)[]} */
  cols() { return this.db.prepare('select * from b').columns().map((c) => c.column); }
}
` });
  const r = read(root, 'u');
  assert.deepEqual(at(r, 'S4'), []);     // columns() is described
  assert.deepEqual(at(r, 'R6'), []);     // a real Uint8Array bound as a blob is not a writable-view place
  assert.deepEqual(at(r, 'R1'), []);
  assert.equal(hostFacilities().get('NodeStatementSync.columns'), 'out');
});

test('D: a module decoding its own node:sqlite-stored JSON is its own channel (no R2); a value from outside still is not', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { DatabaseSync } from 'node:sqlite';
/** @typedef {{ theme: string }} Settings */
export class Store {
  db = new DatabaseSync(':memory:');
  constructor() { this.db.exec('create table kv (k text primary key, v text)'); }
  /** @param {string} k @param {Settings} value @returns {void} */
  put(k, value) { this.db.prepare('insert into kv (k, v) values (?, ?)').run(k, JSON.stringify(value)); }
  /** @param {string} k @returns {Settings | undefined} */
  get(k) {
    const row = this.db.prepare('select v from kv where k = ?').get(k);
    if (!row || typeof row.v !== 'string') return undefined;
    return /** @type {Settings} */ (JSON.parse(row.v));
  }
  /** @param {unknown} blob @returns {Settings} */
  fromCaller(blob) { return /** @type {Settings} */ (JSON.parse(String(blob))); }
}
` });
  const r = read(root, 'u');
  // the own-storage decode (get, line 12) raises no R2; only the decode of the caller's value (fromCaller, line 15) does
  assert.deepEqual(outside(r, 'R2').map((o) => o.line), [15]);
});

test('a class extending a host module\'s class (cloudflare:workers DurableObject), constructed in its tests with the host\'s arguments, is "cannot tell", never refused', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { DurableObject } from 'cloudflare:workers';
import * as cf from 'cloudflare:workers';
export class RemoteSession extends DurableObject {
  /** @returns {string} */
  hello() { return 'hi'; }
}
export class Other extends cf.DurableObject {}
export class Deeper extends RemoteSession {}
/** @param {number} n @returns {number} */
export function own(n) { return n; }
`, 'test/u/u.test.mjs': `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RemoteSession, Other, Deeper, own } from '../../src/u/index.mjs';
test('u > constructs', () => {
  const s = new RemoteSession(/** @type {any} */ (null), {});
  assert.ok(new Other(/** @type {any} */ (null), {}) && new Deeper(/** @type {any} */ (null), {}));
  assert.equal(s.hello(), 'hi');
  assert.equal(own(1, 2), 1);
});
` });
  const c = check(loadTree(root), 'u');
  // the three constructions stand on the host's gap; a wrong arity on the module's own function is still refused
  assert.equal(c.refusals.length, 1, JSON.stringify(c.refusals));
  assert.match(JSON.stringify(c.refusals[0]), /Expected 1 arguments?, but got 2/);
});

test('S7: a callback typed in a keys-marked helper\'s comment, called with an object, is no call by name; the helper still is', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/**
 * @param {{ at: number, member: string }} tables
 * @param {(x: { at: number, member: string, owner: string, use: string }) => void} useCheck
 * @returns {void}
 * @carriestable keys
 */
export function helper(tables, useCheck) { useCheck({ at: 1, member: 'm', owner: 'o', use: 'u' }); }
/** @returns {void} */
export function caller() { helper({ at: 1, member: 'm' }, () => {}); }
` });
  const r = read(root, 'u');
  // the callback's call (line 7) names nothing; the helper's own call (line 9) still carries its table names
  assert.deepEqual([...new Set(r.outside.filter((o) => o.rule === 'S7').map((o) => o.line))], [9]);
});

test('R16: typed rows a module reads back from its own node:sqlite table, cast to its row kind, are no place; a caller\'s value cast down still is', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { DatabaseSync } from 'node:sqlite';
/** @typedef {{ id: number, name: string }} StepRow */
export class Steps {
  db = new DatabaseSync(':memory:');
  constructor() { this.db.exec('create table steps (id integer primary key, name text)'); }
  /** @returns {StepRow[]} */
  all() { return /** @type {StepRow[]} */ (this.db.prepare('select id, name from steps').all()); }
  /** @param {{ id: number }} given @returns {StepRow} */
  fromCaller(given) { return /** @type {StepRow} */ (given); }
}
` });
  const r = read(root, 'u');
  // the own-table decode (all, line 7) raises no R16; only the downcast of the caller's value (fromCaller, line 9) does
  assert.deepEqual(outside(r, 'R16').map((o) => o.line), [9]);
});

test('D (deeper): a module decoding its own Durable Object (ctx.storage.sql) stored JSON is its own channel (no R2); a caller\'s value still is not', () => {
  // The deferred, deeper part of D (process/research/civicsmith-worker-tool-gaps-02dec.md): a Worker module that reads
  // its OWN tables directly via workerd ctx.storage.sql (raw Durable-Object SQLite), with no get/list/put handle. The
  // state (ctx/state) is handed to the Durable Object by the runtime, so a DurableObjectState in the module's own files
  // is by definition the module's own storage; its rows are the module's own channel, exactly as node:sqlite's and
  // @storedrows rows are. Recognised tool-only (a modelled host type + ownership data-flow), with no new author form.
  const root = caseProduct({ 'src/u/index.mjs': `/** @typedef {{ theme: string }} Settings */
export class Store {
  /** @type {DurableObjectState} */
  ctx;
  /** @param {DurableObjectState} ctx */
  constructor(ctx) { this.ctx = ctx; this.ctx.storage.sql.exec('create table kv (k text primary key, v text)'); }
  /** @param {string} k @param {Settings} value @returns {void} */
  put(k, value) { this.ctx.storage.sql.exec('insert into kv (k, v) values (?, ?)', k, JSON.stringify(value)); }
  /** @param {string} k @returns {Settings | undefined} */
  get(k) {
    const row = this.ctx.storage.sql.exec('select v from kv where k = ?', k).one();
    if (typeof row.v !== 'string') return undefined;
    return /** @type {Settings} */ (JSON.parse(row.v));
  }
  /** @returns {(Settings | undefined)[]} */
  all() {
    const rows = this.ctx.storage.sql.exec('select v from kv').toArray();
    return rows.map((r) => typeof r.v === 'string' ? /** @type {Settings} */ (JSON.parse(r.v)) : undefined);
  }
  /** @param {unknown} blob @returns {Settings} */
  fromCaller(blob) { return /** @type {Settings} */ (JSON.parse(String(blob))); }
}
/** @param {DurableObjectState} state @param {string} k @returns {Settings | undefined} */
export function readOne(state, k) {
  const row = state.storage.sql.exec('select v from kv where k = ?', k).one();
  if (typeof row.v !== 'string') return undefined;
  return /** @type {Settings} */ (JSON.parse(row.v));
}
` });
  const r = read(root, 'u');
  // own-storage decodes are own channel: get() via .one() (line 13), all() via .toArray().map (line 18), and the
  // ctx/state PARAMETER of a plain function (readOne, line 27) — only the decode of the caller's value (fromCaller,
  // line 21) raises R2. A foreign Durable Object's storage is not expressible: a stub to another DO is a Fetcher,
  // reached by fetch/RPC (a Response or RPC value), never a DurableObjectStorage, so there is no cross-module provider
  // to under-tell here.
  assert.deepEqual(outside(r, 'R2').map((o) => o.line), [21]);
  // the Durable Object SQL storage is modelled and classified as reaching out (out), as node:sqlite's DatabaseSync is
  const cls = hostFacilities();
  for (const f of ['DurableObjectState.storage', 'DurableObjectStorage.sql', 'SqlStorage.exec', 'SqlStorageCursor.one', 'SqlStorageCursor.toArray']) assert.equal(cls.get(f), 'out', f);
  assert.equal(cls.get('SqlStorageValue'), 'in');
});

test('B: a host-declared type stays the host\'s even where a package augments it, whichever declaration the checker lists first', () => {
  // URL is declared by the host; a package augments it (adds a member). The checker may list either declaration first.
  const hostFile = fileURLToPath(new URL('../lib/notice/node.d.ts', import.meta.url));
  const pkg = '/proj/node_modules/urlx/index.d.ts';
  const decl = (f) => ({ getSourceFile: () => ({ fileName: f }) });
  for (const [label, decls] of [['host first', [decl(hostFile), decl(pkg)]], ['package first (the pdf-pixels case)', [decl(pkg), decl(hostFile)]]]) {
    const sym = { declarations: decls };
    assert.equal(packageOf(sym), 'node', label);   // stays the host's, never 'urlx'
    assert.equal(isHostFacility(sym), true, label);
  }
  // the fix narrows nothing it should not: a type only a package declares is still that package's
  assert.equal(packageOf({ declarations: [decl(pkg)] }), 'urlx');
});

test('B: a module using the host URL that a package has augmented checks clean, not counted as using the package', () => {
  const root = caseProduct({
    'node_modules/urlx/package.json': JSON.stringify({ name: 'urlx', types: 'index.d.ts' }),
    'node_modules/urlx/index.d.ts': 'export {};\ndeclare global { interface URL { toPretty(): string; } }\n',
    'src/u/index.mjs': `import 'urlx';
/** @param {string} s @returns {string} */
export function host(s) { const u = new URL(s); return u.hostname + (u.username ? '@' : ''); }
`,
  });
  const r = read(root, 'u');
  assert.deepEqual(notReachOut(r), []);
  assert.ok(!r.packages.some((p) => p.package !== 'node'), JSON.stringify(r.packages));
  assert.ok(r.facilities.includes('URL') && !r.facilities.some((f) => /urlx:/.test(f)), JSON.stringify(r.facilities));
});

test('N (civicsmith file-safety #4, 3 Dec): node:util promisify and the test context hooks are described and classified', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { promisify, isDeepStrictEqual, types, format, deprecate } from 'node:util';
import util from 'node:util';
/** @param {(cb: (e: unknown, v: string) => void) => void} f @returns {Promise<string>} */
export async function all(f) {
  const p = promisify(f);
  const same = isDeepStrictEqual({ a: 1 }, { a: 1 }) && types.isPromise(p()) && util.inspect({ a: 1 }) !== format('%s', 'x');
  const old = deprecate(() => same, 'old');
  return String(await p()) + String(old());
}
`, 'test/u/index.test.mjs': `import { test } from 'node:test';
import { all } from '../../src/u/index.mjs';
test('all', async (t) => {
  t.before(() => {}); t.after(() => {}); t.beforeEach(() => {}); t.afterEach(() => {});
  t.diagnostic(t.fullName); t.signal.aborted;
  await all((cb) => cb(null, 'v'));
});
` });
  const r = read(root, 'u');
  // only a genuine reach-out (deprecate's process-wide warning) is left; no gap in the host's description
  assert.deepEqual(notReachOut(r).map((o) => `${o.rule} ${o.line} ${o.what}`), []);
  assert.deepEqual(check(loadTree(root), 'u').refusals, []);
  const cls = hostFacilities();
  for (const f of ['node:util.promisify', 'node:util.isDeepStrictEqual', 'node:util.types', 'NodeUtilTypes.isPromise', 'node:util.format', 'node:util.inspect', 'util.promisify']) {
    assert.equal(cls.get(f), 'in', f);
  }
  for (const f of ['node:util.deprecate', 'node:util.parseArgs']) assert.equal(cls.get(f), 'out', f);
  for (const f of ['NodeTestContext.before', 'NodeTestContext.after', 'NodeTestContext.beforeEach', 'NodeTestContext.afterEach', 'NodeTestContext.diagnostic',
    'NodeTestContext.signal', 'NodeTestContext.fullName']) assert.equal(cls.get(f), 'tests', f);
});

// ---- The host description every reading reads (faults a product's conversion jobs reported, 10 Dec 2026) ----
const checkerLines = (r) => r.outside.filter((o) => o.rule === 'S4' || o.rule === 'R1').map((o) => `${o.rule} ${o.line} ${o.what}`);

test('the check reads the host description the reading reads: a name `uses` finds, `check` finds (DurableObjectState, SqlStorage)', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {DurableObjectState} state @returns {number} */
export function rows(state) {
  /** @type {SqlStorage} */
  const sql = state.storage.sql;
  return sql.exec('select 1').toArray().length;
}
` });
  assert.deepEqual(checkerLines(read(root, 'u')), []);
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []); // before: Cannot find name 'DurableObjectState', Cannot find name 'SqlStorage'
  assert.deepEqual(c.cannotTell, []);
});

test('both programs hold node.d.ts and host.d.ts; only the reading under the standard holds standard.d.ts (JSON.parse unknown)', () => {
  loadReader();
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {string} s @returns {{ a: number }} */
export function parse(s) {
  /** @type {{ a: number }} */
  const v = JSON.parse(s);
  return v;
}
` });
  const file = `${root}/src/u/index.mjs`;
  const names = (p) => new Set(p.getSourceFiles().map((sf) => sf.fileName));
  const plain = names(makeProgram([file])), standard = names(makeStandardProgram([file]));
  for (const d of [NODE_DESCRIPTION, HOST_DESCRIPTION]) { assert.ok(plain.has(d), d); assert.ok(standard.has(d), d); }
  assert.ok(standard.has(STANDARD_DESCRIPTION) && !plain.has(STANDARD_DESCRIPTION));
  // the check's JSON.parse is the language's own (any): a value read from text never makes a refusal there
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell, []);
  // the reading's is unknown: R2 lists the decoding
  assert.ok(read(root, 'u').outside.some((o) => o.line === 4));
});

test('FormData, File and RequestInit are described: no "Cannot find name", in the reading or the check', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {Request} req @param {RequestInit} init @param {File} file @returns {Promise<string>} */
export async function form(req, init, file) {
  const fd = new FormData();
  fd.append('a', 'b');
  fd.set('f', file, file.name);
  /** @type {FormData} */
  const got = await req.formData();
  const v = got.get('a');
  /** @type {RequestInit} */
  const i2 = { method: 'POST', headers: [['a', 'b']], body: fd, redirect: 'manual', signal: AbortSignal.timeout(5) };
  const f = new File(['a'], 'a.txt', { type: 'text/plain', lastModified: 1 });
  const again = new Request('https://example.com/', i2);
  const size = f.size + file.lastModified + (init.method ?? '').length + again.url.length;
  for (const [k, e] of got) if (typeof e !== 'string') return k + e.name;
  return typeof v === 'string' ? v : String(size);
}
/** @param {RequestInit} init @returns {Promise<Response>} */
export function send(init) { return fetch('https://example.com/', init); }
` });
  assert.deepEqual(checkerLines(read(root, 'u')), []);
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell, []);
  assert.equal(hostFacilities().get('Request.formData'), 'in');
  assert.equal(hostFacilities().get('Response.formData'), 'in');
});

test('the node:fs, node:fs/promises, node:module and node:url members the jobs named are described and classified by their module', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import fs, { accessSync, constants, cpSync, realpathSync, symlinkSync, readlinkSync, linkSync, rmdirSync, utimesSync, truncateSync, ftruncateSync, fstatSync, fsyncSync, readSync, writeSync, promises } from 'node:fs';
import { access, appendFile, chmod, copyFile, cp, lstat, realpath, unlink, rmdir, symlink, readlink, link, utimes, truncate } from 'node:fs/promises';
import { isBuiltin, findPackageJSON, syncBuiltinESMExports } from 'node:module';
import { URL as NodeURL, URLSearchParams as NodeParams, domainToASCII, domainToUnicode, urlToHttpOptions, format, parse } from 'node:url';
/** @param {string} p @param {number} fd @returns {Promise<string>} */
export async function all(p, fd) {
  accessSync(p, constants.R_OK); cpSync(p, p, { recursive: true }); symlinkSync(p, p); linkSync(p, p); rmdirSync(p);
  utimesSync(p, 0, new Date(0)); truncateSync(p, 0); ftruncateSync(fd); fsyncSync(fd); fs.accessSync(p, fs.constants.F_OK);
  const n = readSync(fd, new Uint8Array(4), 0, 4, null) + writeSync(fd, 'x') + fstatSync(fd).size;
  await access(p); await appendFile(p, 'x'); await chmod(p, 0o600); await copyFile(p, p); await cp(p, p, { recursive: true });
  await unlink(p); await rmdir(p); await symlink(p, p); await link(p, p); await utimes(p, 0, 0); await truncate(p);
  const st = (await lstat(p)).size + (await promises.stat(p)).size;
  const u = new NodeURL('https://example.com/a?b=c');
  const parts = [realpathSync(p), readlinkSync(p), await realpath(p), await readlink(p), String(isBuiltin('node:fs')), findPackageJSON('x', p) ?? '',
    domainToASCII('x'), domainToUnicode('x'), urlToHttpOptions(u).hostname, format(u, { search: false }), format({ pathname: '/a' }), parse('/a?b').pathname ?? '',
    new NodeParams('a=b').toString(), String(n + st)];
  syncBuiltinESMExports();
  return parts.join(' ');
}
` });
  assert.deepEqual(checkerLines(read(root, 'u')), []);
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell, []);
  const cls = hostFacilities();
  for (const f of ['node:fs.cpSync', 'node:fs.accessSync', 'node:fs.constants', 'node:fs.promises', 'node:fs/promises.cp', 'node:fs/promises.lstat', 'node:module.isBuiltin',
    'node:module.findPackageJSON']) assert.equal(cls.get(f), 'out', f);
  for (const f of ['node:url.format', 'node:url.parse', 'node:url.domainToASCII', 'node:url.urlToHttpOptions', 'node:url.URL']) assert.equal(cls.get(f), 'in', f);
});

test('the timers take a handler, a delay and the handler\'s arguments, as globals and as members of globalThis', () => {
  const root = caseProduct({ 'src/u/index.mjs': `/** @param {(a: number, b: string) => void} f @returns {void} */
export function later(f) {
  const t = globalThis.setTimeout(f, 10, 1, 'x');
  globalThis.clearTimeout(t);
  globalThis.clearInterval(globalThis.setInterval(f, 10, 1, 'x'));
  clearTimeout(setTimeout(f, 10, 1, 'x'));
  globalThis.setTimeout(() => {});
}
` });
  assert.deepEqual(checkerLines(read(root, 'u')), []);
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell, []);
});

test('H: the answer of a host call the description writes too small never refuses, though a comment states its kind', () => {
  const root = caseProduct({ 'src/u/index.mjs': `import { statSync } from 'node:fs';
/** @param {string} p @returns {bigint} */
export function size(p) {
  /** @type {bigint} */
  const big = statSync(p, { bigint: true }).size;
  const st = statSync(p, { bigint: true });
  /** @type {bigint} */
  const again = st.size;
  return big + again;
}
` });
  const c = check(loadTree(root), 'u');
  assert.deepEqual(c.refusals, []);
  assert.deepEqual(c.cannotTell.map((x) => `${x.at.split(':')[1]} ${x.code}`).sort(), ['5 2322', '5 2554', '6 2554', '8 2322']);
  // a kind the description does give still disagrees with a comment that states another
  const wrong = caseProduct({ 'src/u/index.mjs': `import { readFileSync } from 'node:fs';
/** @param {string} p @returns {string} */
export function text(p) {
  /** @type {string} */
  const s = readFileSync(p);
  return s;
}
` });
  assert.deepEqual(check(loadTree(wrong), 'u').refusals.map((x) => `${x.at.split(':')[1]} ${x.code}`), ['5 2322']);
});
