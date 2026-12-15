// A small product on real git repositories, a GitHub held in memory that merges for real (git, into the bare origin), and
// the new store on workerd through Miniflare (service/test/store-local.mjs), reached by the tool's own client
// (tool/lib/store.mjs, its one-call child) exactly as a session reaches it. Shared by the build-merge, build-tranche and
// build-fill tests; it holds no test of its own.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStore } from '../../service/test/store-local.mjs';
import { readAll } from '../lib/mergeread.mjs';
import { store } from '../lib/store.mjs';
import { git } from '../lib/util.mjs';
import { commit, config, ctxFor, fakeGitHub, makeRepo } from './helpers.mjs';

export const entry = (name, over = {}) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`], ...over });
// dates offers a kind of plain data and two functions over it; orders calls parseDay and reads dates' files by path; report
// hands the whole value from one function to the other (as tool/test/mergeread.test.mjs).
export const DATES = ({ param = '@param {string} text' } = {}) => `/**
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
export function formatDay(d) { return \`\${d.year}-\${d.month}-\${d.day}\`; }
`;
export const ORDERS = `import { parseDay } from '../dates/index.mjs';
import { readFileSync } from 'node:fs';
/** @param {string} t @returns {number} */
export function orderYear(t) { return parseDay(t).year; }
/** @returns {string} */
export function holidays() { return readFileSync(new URL('../dates/holidays.txt', import.meta.url), 'utf8'); }
`;
export const REPORT = `import { parseDay, formatDay } from '../dates/index.mjs';
/** @param {string} t @returns {string} */
export function again(t) { const d = parseDay(t); return formatDay(d); }
`;
export const REQS = (r1, r2) => `Length: 10 lines. Last section: "Requirements".\n\n# orders: requirements\n\nNext number: 3\n\n## Requirements\n\n- **R1** [${r1}] one\n- **R2** [${r2}] two\n`;
// A narrowing of what parseDay accepts: a change to its interface that tells every use of it (requirement 24).
export const NARROWED = DATES({ param: '@param {"2026-01-01"} text' });

export const productFiles = (state) => ({
  'process.json': config({ language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] }, state }),
  'process/modules/order.txt': 'dates\norders\nreport\n',
  'process/modules/dates.json': entry('dates'),
  'process/modules/orders.json': entry('orders'),
  'process/modules/report.json': entry('report'),
  'process/modules/orders.md': REQS('met', 'met'),
  'src/dates/index.mjs': DATES(),
  'src/dates/holidays.txt': '1-1\n',
  'src/orders/index.mjs': ORDERS,
  'src/report/index.mjs': REPORT,
});

let served = null;
let count = 0;
/** The one store of a test file, started once; each world is its own product in it. */
export async function theStore() {
  if (!served) {
    served = await startStore();
    process.env.P4_STATE_KEY = served.keys.writer;
  }
  return served;
}
export async function stopStore() { if (served) { await served.stop(); served = null; } }

const head = (root, ref = 'HEAD') => git(['rev-parse', ref], { cwd: root });

/**
 * GitHub in memory that merges for real: `mergePR` merges the head into the base with a merge commit in a clone of the
 * origin and pushes it, as GitHub does, its subject "Merge pull request #<n> from <head>".
 */
export function realGitHub(root) {
  const gh = fakeGitHub();
  gh.s.merged = [];
  gh.mergePR = (slug, n, sha, title, before) => {
    before?.();
    const pr = gh.getPR(slug, n);
    const sha2 = mergeOnOrigin(root, pr.base.ref, sha, title);
    Object.assign(pr, { state: 'closed', merged_at: new Date(Date.parse('2026-11-20T09:00:00Z') + gh.s.merged.length * 1000).toISOString(), merge_commit_sha: sha2 });
    gh.s.merged.push(n);
    gh.s.calls.push(['merge', n, sha]);
    return { merged: true, sha: sha2 };
  };
  return gh;
}

/** A merge commit of `sha` into `base` on the origin, made in a clone, as GitHub (or a person outside the tool) makes one. */
export function mergeOnOrigin(root, base, sha, title) {
  const origin = git(['remote', 'get-url', 'origin'], { cwd: root });
  const dir = mkdtempSync(join(tmpdir(), 'p4-gh-merge-'));
  try {
    git(['clone', '-q', origin, dir], { cwd: root });
    for (const [k, v] of [['user.email', 'gh@example.com'], ['user.name', 'GitHub'], ['commit.gpgsign', 'false']]) git(['config', k, v], { cwd: dir });
    git(['checkout', '-q', base], { cwd: dir });
    git(['fetch', '-q', 'origin', sha], { cwd: dir, allowFail: true });
    git(['merge', '-q', '--no-ff', '-m', title, sha], { cwd: dir });
    git(['push', '-q', 'origin', base], { cwd: dir });
    return head(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** A branch made from origin's `from`, with `files` committed, pushed; answers its head. The checkout goes back to main. */
export function branchWith(root, name, files, from = 'tranche') {
  git(['fetch', '-q', 'origin', from], { cwd: root });
  git(['checkout', '-q', '-B', name, 'FETCH_HEAD'], { cwd: root });
  const sha = commit(root, files, `work on ${name}`);
  git(['push', '-q', '-f', 'origin', name], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  return sha;
}

/** An open pull request in the GitHub in memory, of a branch already on origin. */
export function openPR(w, { head: ref, base = 'tranche', title = ref, draft = false }) {
  const sha = git(['ls-remote', '--heads', 'origin', `refs/heads/${ref}`], { cwd: w.root }).split(/\s/)[0];
  const pr = { number: w.gh.s.next++, state: 'open', draft, title, html_url: `https://gh/pr/${w.gh.s.next - 1}`, created_at: '2026-11-20T08:00:00Z', head: { ref, sha }, base: { ref: base }, mergeable_state: 'clean' };
  w.gh.s.prs.push(pr);
  return pr;
}

/**
 * A world: a product on main and its tranche branch, its store filled at the tranche's first commit (every module's rows
 * read from the code, as the fill reads them), every module converted; `fill: false` leaves the store empty.
 */
export async function world({ fill = true, files = {}, over = {} } = {}) {
  const s = await theStore();
  const product = `p${process.pid}-${++count}`;
  const root = makeRepo({ ...productFiles({ url: s.url, product }), ...files });
  git(['checkout', '-q', '-b', 'tranche'], { cwd: root });
  git(['push', '-q', 'origin', 'tranche'], { cwd: root });
  git(['checkout', '-q', 'main'], { cwd: root });
  const c0 = head(root);
  const gh = realGitHub(root);
  const { ctx, out } = ctxFor(root, gh, { role: 'arch' });
  const cfg = { state: { url: s.url, product } };
  const st = store(cfg);
  const w = { s, product, root, c0, gh, ctx, out, st, said: () => out.join('\n') };
  if (fill) {
    const all = readAll({ repoDir: root, commit: c0, readers: 1 });
    for (const [module, r] of Object.entries(all.rows)) st.post('/fill/rows', { module, uses: { put: r.uses }, interface: { put: r.interface } });
    st.post('/fill', { commit: c0, modules: ['dates', 'orders', 'report'].map((name, place) => ({ name, place, converted: true })), round: { tranche: 't1', number: 1 }, ...over });
    // the full round the fill begins (the default purpose sends notices) is passed by one check session
    st.post('/session', { id: 'settler', role: 'check' });
    for (let i = 0; i < 10; i++) {
      const t = st.post('/check/take', { session: 'settler' });
      if (!t.module) break;
      st.post('/check/result', { session: 'settler', module: t.module, pass: true, rows: t.rows.map(({ provider, item, part, count: c }) => ({ provider, item, part, count: c })) });
    }
  }
  return w;
}

/**
 * POST /job/open for a test that opens a job only to exercise its merge: a job opens only on a module with work the purpose
 * allows (requirements 2, 3, 9), so a module with none is first given real work, an unmet requirement in scope (R9), beside
 * the requirement rows it has kept and the scope as it stands.
 */
export function openJob(w, body) {
  const m = w.st.get('/module', { name: body.module });
  if (!m.work_for) {
    const reqs = w.st.get('/modules').modules.flatMap((x) => x.requirements.map((number) => ({ module: x.name, number })));
    w.st.post('/scope', { scope: w.st.get('/settings').round.scope, requirements: [...reqs, { module: body.module, number: 'R9' }] });
  }
  return w.st.post('/job/open', body);
}
