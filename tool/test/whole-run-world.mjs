// The world of the whole run (tool/test/whole-run.test.mjs): one small product on real git repositories (a bare origin and
// one checkout for each session, as each session has its own), a GitHub held in memory that merges for real into the
// origin, and the new store on workerd through Miniflare (service/test/store-local.mjs), persisted to a folder so that its
// tables can be read with SQL as they stand. Every command is run through the tool's own dispatch (tool/p4.mjs `main`,
// the table and context a session's `node tool/p4.mjs <command>` uses), with the role that would run it (`--as`), its
// checkout, this GitHub and the store's transport. It holds no test of its own.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { startStore } from '../../service/test/store-local.mjs';
import { main } from '../p4.mjs';
import { store } from '../lib/store.mjs';
import { VERDICT_MARK, verdict } from '../lib/build/verdict.mjs';
import { Fail, git } from '../lib/util.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

// ---- the product: seven modules under the coding standard, in this order ----
// dates <- orders <- invoice: a chain (orders calls dates' parseDay; invoice calls orders' orderYear).
// calendar reads dates' files by path (holidays.txt): it hears of any change to dates' files.
// stamp and report call parseDay with a literal its narrowing still accepts: their tests still pass after it.
// orders and invoice pass a string: after a narrowing their check finds the disagreement and their tests fail.
// legacy calls parseDay too, and is left unconverted the longest: a module not yet converted is told of nothing.
export const MODULES = ['dates', 'orders', 'invoice', 'calendar', 'stamp', 'report', 'legacy'];
const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });
export const DATES = ({ param = '@param {string} text', extra = '', inside = 'return `${d.year}-${d.month}-${d.day}`;' } = {}) => `/**
 * A day of the calendar.
 * @typedef {Object} Day
 * @property {number} year
 * @property {number} month
 * @property {number} day
 */
/**
 * ${param}
 * @returns {Day}
 */
export function parseDay(text) { const [year, month, day] = String(text).split('-').map(Number); return { year, month, day }; }
/**
 * @param {Day} d
 * @returns {string}
 */
export function formatDay(d) { ${inside} }
${extra}`;
/** What parseDay accepts narrowed to one value: a change to the interface of an item already offered (requirement 24). */
export const NARROWED = DATES({ param: '@param {"2026-01-01"} text' });
/** An addition (a new item), a widening (parseDay accepts any string again) and a type error inside formatDay's own code. */
export const ADDED_WIDENED_INSIDE = DATES({
  extra: '/** @returns {number} */\nexport function weekStart() { return 1; }\n',
  inside: '/** @type {number} */ const n = "x"; return `${d.year}-${d.month}-${d.day}` + (n ? "" : "");',
});
export const ORDERS = (param = '@param {string} t') => `import { parseDay } from '../dates/index.mjs';
/** ${param} @returns {number} */
export function orderYear(t) { return parseDay(t).year; }
`;
export const INVOICE = (param = '@param {string} t') => `import { orderYear } from '../orders/index.mjs';
/** ${param} @returns {string} */
export function invoiceLine(t) { return 'year ' + orderYear(t); }
`;
const CALENDAR = `import { readFileSync } from 'node:fs';
/** @returns {string} */
export function holidays() { return readFileSync(new URL('../dates/holidays.txt', import.meta.url), 'utf8'); }
`;
const STAMP = `import { parseDay, formatDay } from '../dates/index.mjs';
/** @returns {string} */
export function newYear() { return formatDay(parseDay('2026-01-01')); }
`;
const REPORT = `import { parseDay } from '../dates/index.mjs';
/** @returns {number} */
export function firstMonth() { return parseDay('2026-01-01').month; }
`;
const LEGACY = `import { parseDay } from '../dates/index.mjs';
export function legacyYear(t) { return parseDay(t).year; }
`;
/** A test file of module `m`, naming the product requirement it proves. */
export const testFile = (m, name, body, imports) => ({
  [`test/${m}/${name}.test.mjs`]: `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${imports ? `${imports}\n` : ''}${body}\n`,
});
const TESTS = {
  ...testFile('dates', 'parse', "test('R1 parses a day', () => assert.equal(parseDay('2026-01-01').year, 2026));", "import { parseDay } from '../../src/dates/index.mjs';"),
  ...testFile('orders', 'year', "test('R1 the year of an order', () => assert.equal(orderYear('2026-01-01'), 2026));", "import { orderYear } from '../../src/orders/index.mjs';"),
  ...testFile('invoice', 'line', "test('R1 an invoice line', () => assert.equal(invoiceLine('2026-01-01'), 'year 2026'));", "import { invoiceLine } from '../../src/invoice/index.mjs';"),
  ...testFile('calendar', 'holidays', "test('R1 holidays are listed', () => assert.ok(holidays().length > 0));", "import { holidays } from '../../src/calendar/index.mjs';"),
  ...testFile('stamp', 'new-year', "test('R1 new year', () => assert.equal(newYear(), '2026-1-1'));", "import { newYear } from '../../src/stamp/index.mjs';"),
  ...testFile('report', 'month', "test('R1 first month', () => assert.equal(firstMonth(), 1));", "import { firstMonth } from '../../src/report/index.mjs';"),
  ...testFile('legacy', 'year', "test('R1 legacy year', () => assert.equal(legacyYear('2026-01-01'), 2026));", "import { legacyYear } from '../../src/legacy/index.mjs';"),
};
/** A module's requirements file: R1, R2, ... marked as `marks` says ('met' or 'not yet met'). */
export const REQS = (m, marks) => `Length: ${7 + marks.length} lines. Last section: "Requirements".\n\n# ${m}: requirements\n\nNext number: ${marks.length + 1}\n\n## Requirements\n\n${marks.map((k, i) => `- **R${i + 1}** [${k}] requirement ${i + 1} of ${m}`).join('\n')}\n`;
/** dates, orders and report each have one unmet requirement, R2. */
export const STARTING_MARKS = { dates: ['met', 'not yet met'], orders: ['met', 'not yet met'], report: ['met', 'not yet met'] };
export const productFiles = (state, processRepo) => ({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] }, state, ...(processRepo ? { process: { repository: processRepo, version: '4.0.0', commit: 'a'.repeat(40) } } : {}) }),
  'process/modules/order.txt': `${MODULES.join('\n')}\n`,
  ...Object.fromEntries(MODULES.map((m) => [`process/modules/${m}.json`, entry(m)])),
  ...Object.fromEntries(MODULES.map((m) => [`process/modules/${m}.md`, REQS(m, STARTING_MARKS[m] ?? ['met'])])),
  'src/dates/index.mjs': DATES(),
  'src/dates/holidays.txt': '1-1\n',
  'src/orders/index.mjs': ORDERS(),
  'src/invoice/index.mjs': INVOICE(),
  'src/calendar/index.mjs': CALENDAR,
  'src/stamp/index.mjs': STAMP,
  'src/report/index.mjs': REPORT,
  'src/legacy/index.mjs': LEGACY,
  ...TESTS,
});

// ---- the store, persisted so that its tables can be read ----

let served = null;
let persist = null;
export async function theStore() {
  if (!served) {
    persist = mkdtempSync(join(tmpdir(), 'p4-whole-store-'));
    served = await startStore({ persist });
    process.env.P4_STATE_KEY = served.keys.writer;
  }
  return served;
}
export async function stopStore() { if (served) { await served.stop(); served = null; } }
const sqliteFiles = () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  return walk(persist).filter((f) => f.endsWith('.sqlite') && !f.endsWith('metadata.sqlite'));
};

// The store's transport, as the tool's client (tool/lib/store.mjs `request`) makes it: one child per request (the service's
// own one-call child), the same failures. `failOnce(test)` makes the next request that `test` names fail as a store that does
// not answer.
const CHILD = fileURLToPath(new URL('../../service/lib/sync-call.mjs', import.meta.url));
function transportOf(w) {
  return ({ method, path, body }) => {
    if (w.failNext && w.failNext(method, path, body)) {
      w.failNext = null;
      const e = new Fail(`the store did not answer ${method} ${path.replace(/^\/p\/[^/]+/, '')}; work pauses until it is back: run the same command again then`);
      e.unreachable = true;
      throw e;
    }
    const p = spawnSync(process.execPath, [CHILD], {
      input: JSON.stringify({ url: w.s.url + path, key: process.env.P4_STATE_KEY, method, body, timeoutMs: 30000 }), encoding: 'utf8', maxBuffer: 1 << 28,
    });
    const out = JSON.parse(p.stdout);
    if (out.status >= 500) { const e = new Fail(`the store did not answer ${method} ${path} (${out.status})`); e.unreachable = true; throw e; }
    if (out.status >= 400) { const e = new Fail(`the store refused ${method} ${path}: ${out.body?.error || out.status}`); e.status = out.status; e.body = out.body; throw e; }
    return out.body;
  };
}

// ---- GitHub in memory that merges for real ----

const head = (dir, ref = 'HEAD') => git(['rev-parse', ref], { cwd: dir });
export const tipOn = (dir, b) => git(['ls-remote', '--heads', 'origin', `refs/heads/${b}`], { cwd: dir }).split(/\s/)[0] || null;

/** A merge commit of `sha` into `base` on the origin, made in a clone, as GitHub (or a person outside the tool) makes one. */
export function mergeOnOrigin(origin, base, sha, title) {
  const dir = mkdtempSync(join(tmpdir(), 'p4-gh-merge-'));
  try {
    git(['clone', '-q', origin, dir]);
    for (const [k, v] of [['user.email', 'gh@example.com'], ['user.name', 'GitHub'], ['commit.gpgsign', 'false']]) git(['config', k, v], { cwd: dir });
    git(['checkout', '-q', base], { cwd: dir });
    git(['fetch', '-q', 'origin', sha], { cwd: dir, allowFail: true });
    git(['merge', '-q', '--no-ff', '-m', title, sha], { cwd: dir });
    git(['push', '-q', 'origin', base], { cwd: dir });
    return head(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/**
 * The GitHub of helpers.mjs, where a pull request's head is its branch on the origin (read again while it is open), and
 * `mergePR` merges that head into the base with a merge commit on the origin, its subject "Merge pull request #<n> from
 * <head>", as GitHub does, and refuses as GitHub with the required run does: a draft, and a head whose required run did not
 * pass. The required run `module-tests` runs, as GitHub runs it, at the events the tool sends (shims/module-tests.yml:
 * opened, ready_for_review, converted_to_draft), and reads the pull request's present head and draft flag and the verdict
 * when it runs: after the command that sent the event (`settle`, called by p4 below; the run that ends last is the pull
 * request's check, in whichever order the runs end). A draft passes at once and cannot merge; a ready pull request is
 * judged by its verdict as it stood then, not again at the merge: where no event came at the head, its check is the last run's,
 * at another head, and GitHub answers that the required check is expected. (A push's synchronize run, whose order against the
 * verdict's write is not measured, is not modelled: the tool asks for its run after the verdict.) Every write the tool asks
 * of it is counted in `s.writes`.
 */
function realGitHub(w) {
  const gh = fakeGitHub();
  gh.s.writes = [];
  const sha = (ref) => tipOn(w.arch, ref);
  const fresh = (p) => { if (p && p.state === 'open') p.head.sha = sha(p.head.ref) || p.head.sha; return p; };
  const plain = { getPR: gh.getPR, prForBranch: gh.prForBranch, lastPRForBranch: gh.lastPRForBranch };
  gh.getPR = (slug, n) => fresh(plain.getPR(slug, n));
  gh.prForBranch = (slug, b) => fresh(plain.prForBranch(slug, b));
  gh.lastPRForBranch = (slug, b) => fresh(plain.lastPRForBranch(slug, b));
  const write = (name, fn) => { const f = gh[name]; gh[name] = (...args) => { gh.s.writes.push([name, args[1]]); return (fn || f)(...args); }; };
  // the required run `module-tests`: the real `run verdict` over the verdict comments as they stand (the workflow takes every
  // comment beginning with the mark; the first is read), judging the pull request as it is when the run reads it, its head and
  // its draft flag (shims/module-tests.yml; his "25. as recommended" of 15 December 2026), not as its event gave it; a draft
  // passes at once
  const judge = (slug, n, { head: at, draft }) => {
    const dir = mkdtempSync(join(tmpdir(), 'p4-gh-verdict-'));
    try {
      const file = join(dir, 'verdict.txt');
      writeFileSync(file, gh.comments(slug, n).map((c) => c.body).filter((b) => typeof b === 'string' && b.startsWith(`<!-- ${VERDICT_MARK} -->`)).join('\n'));
      try { verdict({ head: at, verdictFile: file, draft, log: () => {}, summary: null }); return { head: at, ok: true }; }
      catch (e) { if (!(e instanceof Fail)) throw e; return { head: at, ok: false, why: e.message }; }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  // the runs the events started, in the order they started; each run, when it runs, reads the pull request as it is now. GitHub
  // may end the runs of two close events in either order (`settle({ reverse: true })` runs them last first): the one that ends
  // last is the pull request's check
  const pending = [];
  const event = (slug, pr) => pending.push({ slug, n: pr.number });
  const now = (slug, n) => { const p = gh.getPR(slug, n); return { head: p.head.sha, draft: p.draft !== false }; };
  gh.settle = ({ reverse = false } = {}) => {
    for (const e of reverse ? pending.slice().reverse() : pending) gh.getPR(e.slug, e.n).check = judge(e.slug, e.n, now(e.slug, e.n));
    pending.length = 0;
  };
  write('createPR', (slug, { head: h, base, title, draft }) => {
    const pr = { number: gh.s.next++, state: 'open', draft, title, created_at: '2026-11-20T08:00:00Z', html_url: `https://gh/pr/${gh.s.next - 1}`, head: { ref: h, sha: sha(h) }, base: { ref: base } };
    gh.s.prs.push(pr);
    event(slug, pr);
    return pr;
  });
  for (const name of ['markReady', 'convertToDraft']) {
    const f = gh[name];
    gh[name] = (slug, n) => { f(slug, n); event(slug, gh.getPR(slug, n)); };
  }
  write('mergePR', (slug, n, at, title, before) => {
    before?.();
    gh.settle();
    const pr = gh.getPR(slug, n);
    // the required run `module-tests`, as GitHub holds a merge to it (requirement 14): a draft cannot merge, and the head
    // merges only where the run of the last event, at this head, passed; nothing is judged again here
    if (pr.draft !== false) throw new Fail(`gh: Pull Request is still a draft (HTTP 405)`);
    const run = pr.check;
    if (run?.head !== at) throw new Fail('gh: Required status check "module-tests" is expected. (HTTP 405)');
    if (!run.ok) throw new Fail(`gh: Required status check "module-tests" is failing (HTTP 405): ${run.why}`);
    const m = mergeOnOrigin(w.origin, pr.base.ref, at, title);
    Object.assign(pr, { state: 'closed', merged_at: new Date(Date.parse('2026-11-20T09:00:00Z') + gh.s.prs.filter((p) => p.merged_at).length * 1000).toISOString(), merge_commit_sha: m });
    gh.s.calls.push(['merge', n, at]);
    return { merged: true, sha: m };
  });
  for (const name of ['markReady', 'convertToDraft', 'addComment', 'editComment', 'closePR']) write(name);
  return gh;
}

// ---- the world ----

/** A checkout of the origin for one session, on `branch`. */
export function checkout(w, branch = 'main') {
  const dir = mkdtempSync(join(tmpdir(), 'p4-session-'));
  git(['clone', '-q', '-b', 'main', w.origin, dir]);
  for (const [k, v] of [['user.email', 'session@example.com'], ['user.name', 'Session'], ['commit.gpgsign', 'false']]) git(['config', k, v], { cwd: dir });
  if (branch !== 'main') git(['checkout', '-q', '-B', branch, `origin/${branch}`], { cwd: dir });
  return dir;
}

/**
 * A new product: main at its first commit, a tranche branch from it, and then one more commit on main (so that a tranche
 * opened from main has something to take in); the store's product, empty. Checkouts: ARCH's (`arch`), the coordinator's
 * (`coord`) and ROOT's (`rootDir`), each on main.
 */
export async function world({ files = {} } = {}) {
  const s = await theStore();
  const product = `whole${process.pid}-${Date.now() % 100000}-${Math.floor(Math.random() * 1000)}`;
  // the process repository the product names (process.json `process.repository`): a local one, so latest-version reads it
  // with no network; its main's newest commit is not the pinned one
  const proc = makeRepo({ 'README.md': 'Process4\n' });
  const processRepo = git(['remote', 'get-url', 'origin'], { cwd: proc });
  const seed = makeRepo({ ...productFiles({ url: s.url, product }, processRepo), ...files });
  const origin = git(['remote', 'get-url', 'origin'], { cwd: seed });
  git(['push', '-q', 'origin', 'main:refs/heads/tranche'], { cwd: seed });
  const c0 = head(seed);
  const c1 = commit(seed, { 'README.md': 'the product, moved on main\n' }, 'main moves on');
  git(['push', '-q', 'origin', 'main'], { cwd: seed });
  const w = { s, product, origin, c0, c1, processRepo, processMain: head(proc), failNext: null, sessions: {}, jobs: {}, n: {}, calls: 0 };
  w.arch = checkout(w);
  w.coord = checkout(w);
  w.rootDir = checkout(w);
  w.gh = realGitHub(w);
  w.transport = transportOf(w);
  w.cfg = { state: { url: s.url, product } };
  const st = store(w.cfg, { transport: w.transport });
  w.get = (route, q) => st.get(route, q);
  w.post = (route, body) => st.post(route, body);
  // the store's product file, made by its first request
  const had = new Set(sqliteFiles());
  w.get('/settings');
  w.dbFile = sqliteFiles().find((f) => !had.has(f));
  return w;
}

/** Rows of the store's tables, read with SQL as they stand (read only). */
export function sql(w, text, ...params) {
  const db = new DatabaseSync(w.dbFile, { readOnly: true });
  try { return db.prepare(text).all(...params).map((r) => ({ ...r })); } finally { db.close(); }
}

/**
 * One command, as a session runs `node tool/p4.mjs --as <role> <argv...>` in checkout `dir`: through tool/p4.mjs `main`, its
 * table and its context, with this world's GitHub and the store's transport. Answers { code, out } (every line the command
 * printed, its own `ok` or `p4 <command>: ...` among them).
 */
export function p4(w, role, dir, ...argv) {
  if (!w.sessions[dir]) w.sessions[dir] = ctxFor(dir, w.gh).ctx;
  const out = [];
  const log = (...x) => out.push(x.map(String).join(' '));
  const was = console.log;
  console.log = log;
  let code;
  try {
    const { root: _r, log: _l, role: _role, ...keep } = w.sessions[dir];
    // The pacer's push lease (six pushes a minute to one repository) is the store's, on the store's own clock, while each
    // session here runs on a clock of its own that a wait only moves on; with one repository's name, the run's pushes would
    // wait on a lease that real time never frees. Each command names the repository by a name of its own (the GitHub here
    // reads no name), so that the run is not held by a limit it does not test.
    code = main(['--as', role, ...argv], { ...keep, slug: `o/product-${++w.calls}`, root: dir, log, storeTransport: w.transport });
  } finally { console.log = was; w.gh.settle(); }
  return { code, out: out.join('\n') };
}

/** A job's session: its own checkout on its branch; `commit(files)` commits its work there; `p4(...)` runs as the job. */
export function jobSession(w, module) {
  const branch = `job/${module}.${w.n[module]}`;
  const dir = checkout(w);
  git(['fetch', '-q', 'origin', branch], { cwd: dir });
  git(['checkout', '-q', '-B', branch, 'FETCH_HEAD'], { cwd: dir });
  const j = {
    module, branch, dir,
    commit: (files, msg = `${module}: work`) => commit(dir, files, msg),
    p4: (...argv) => p4(w, 'job', dir, ...argv),
    pr: () => w.gh.prForBranch('o/product', branch) || w.gh.lastPRForBranch('o/product', branch),
  };
  w.jobs[module] = j;
  return j;
}

/** A pull request merged on the origin by a person, outside the tool: a work branch with `files`, merged into `base`. */
export function mergeOutside(w, name, files, base = 'tranche') {
  const dir = checkout(w, base);
  git(['checkout', '-q', '-b', name], { cwd: dir });
  const sha = commit(dir, files, `outside: ${name}`);
  git(['push', '-q', 'origin', name], { cwd: dir });
  const n = w.gh.s.next++;
  const m = mergeOnOrigin(w.origin, base, sha, `Merge pull request #${n} from o/${name}`);
  w.gh.s.prs.push({ number: n, state: 'closed', merged_at: '2026-11-20T07:00:00Z', merge_commit_sha: m, title: name, head: { ref: name, sha }, base: { ref: base } });
  rmSync(dir, { recursive: true, force: true });
  return { n, sha: m };
}

/** A file written for a command's --from. */
export function fileOf(value) {
  const f = join(mkdtempSync(join(tmpdir(), 'p4-from-')), 'from.json');
  writeFileSync(f, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  return f;
}

/** What GitHub has been asked to write so far (pull requests, comments, merges, marks), as a count. */
export const writes = (w) => w.gh.s.writes.length;
