// The simulator's small product and its GitHub (load-bearing-07dec, option B1): six modules in a uses chain, so a provider's
// change can tell later modules (design part 2, section 7); every module's uses file written by the tool's own writer; the
// tranche branch on a bare origin; and GitHub in memory (helpers.mjs fakeGitHub) made to merge for real in git, keep a
// required run per head commit, and stamp every time from the simulator's clock. Nothing here decides anything the tool
// decides: it is the ground the tool's commands act on.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { JOB, jobBlockOf, jobRecordOf } from '../../lib/round.mjs';
import { create } from '../../lib/state.mjs';
import { TEST_MARK, recordStands, testRecordOf } from '../../lib/testrecord.mjs';
import { git } from '../../lib/util.mjs';
import { config, converted, fakeGitHub, makeRepo } from '../helpers.mjs';
import { withUsesFiles } from '../usesfiles.mjs';

export const SLUG = 'o/product';
export const PRODUCT = 'simprod';
export const STATE = { url: 'https://sim.example', product: PRODUCT };
export const TRANCHE = 'tranche';
export const SHARE = 3; // the slot number (design part 2 section 5): small, so the slots bind

// The modules in order, and whom each uses: clock <- dates <- orders <- stock, report <- audit (a chain with a fork), so a
// change of clock's stated type tells dates, one of dates' tells orders, and so on down (design part 2 section 7).
export const MODULES = ['clock', 'dates', 'orders', 'stock', 'report', 'audit'];
export const USES = { clock: [], dates: ['clock'], orders: ['dates'], stock: ['orders'], report: ['orders', 'stock'], audit: ['report'] };
// Each module's one item, which its users call.
export const ITEM = { clock: 'tick', dates: 'day', orders: 'order', stock: 'level', report: 'summary', audit: 'check' };

// A module's code: its item, with a stated return type (`type`: number or string), calling its providers' items; and a
// revision line a job bumps, so its change is running code (design part 2 section 6: a comment alone runs nothing).
export function codeOf(module, { type = 'number', rev = 0 } = {}) {
  const imports = USES[module].map((p) => `import { ${ITEM[p]} } from '../${p}/index.mjs';`).join('\n');
  const calls = USES[module].map((p) => `Number(${ITEM[p]}())`).join(' + ') || '1';
  const value = type === 'string' ? `String(${calls})` : `${calls}`;
  return `${imports}${imports ? '\n' : ''}/** @returns {${type}} */\nexport function ${ITEM[module]}() { return ${value}; }\nexport const rev = ${rev};\n`;
}

// A module's requirements file (config.mjs notYetMet reads the `[not yet met]` lines).
export const reqText = (module, reqs) => `Length: ${reqs.length + 5} lines.\n\n# ${module}\n\nNext number: ${reqs.length + 1}\n\n${reqs.map((r, i) => `- **R${i + 1}** [${r ? 'met' : 'not yet met'}] requirement ${i + 1}`).join('\n')}\n`;

const entry = (name) => ({ name, files: [`src/${name}/`], tests: [`test/${name}/`], public: [`src/${name}/index.mjs`] });

// The product's files: process.json on the state service's path (merge-gate-service.test.mjs STATE), the module list, each
// module's requirements (`unmet` of them not yet met), code and one test file; with each module's uses file added.
export function productFiles({ unmet = { orders: 1, report: 1 } } = {}) {
  const files = {
    'process.json': config({ state: STATE, slots: { share: SHARE }, language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs'] } }),
    'process/modules/order.txt': `${MODULES.join('\n')}\n`,
  };
  for (const m of MODULES) {
    files[`process/modules/${m}.json`] = entry(m);
    files[`process/modules/${m}.md`] = reqText(m, [true, ...Array(unmet[m] || 0).fill(false)]);
    files[`src/${m}/index.mjs`] = codeOf(m);
    files[`test/${m}/${m}.test.mjs`] = `import { ${ITEM[m]} } from '../../src/${m}/index.mjs';\nif (${ITEM[m]}() == null) throw new Error('none');\n`;
  }
  return withUsesFiles(files);
}

// The simulator's one clock: the store stamps from it, the tool's context reads it, GitHub stamps its comments and merges.
export function makeClock(start = '2026-12-01T09:00:00Z') {
  const c = { ms: Date.parse(start) };
  c.iso = () => new Date(c.ms).toISOString().replace(/\.\d+Z$/, 'Z');
  c.advance = (min) => { c.ms += Math.round(min * 60000); };
  return c;
}

/**
 * The product's repository (a working checkout, its bare origin, a tranche branch) and its GitHub. `converted` modules had
 * their conversion merged before the run (helpers.mjs converted). GitHub merges a pull request for real, in a clone of its
 * own: a draft, a head that moved, a head whose required run has not passed, or a conflict is refused, as GitHub refuses.
 * The required run (`module-tests`, build text 1 section 5) is kept per head commit: it passes at `ready` (which judged the
 * record before marking), and is judged again from the records on a re-run (`p4 test`'s askRerun) and on a push to a pull
 * request that is not a draft (GitHub's synchronize run) — never at the merge itself, so a notice that came after the run
 * does not stop GitHub, as it does not (only the tool's merge gate reads it).
 */
export function makeProduct({ clock, home = tmpdir(), convertedModules = MODULES.filter((m) => m !== 'audit'), unmet } = {}) {
  const root = makeRepo(productFiles({ unmet }));
  git(['push', '-q', 'origin', `main:refs/heads/${TRANCHE}`], { cwd: root });
  const origin = git(['remote', 'get-url', 'origin'], { cwd: root });
  const hub = join(mkdtempSync(join(home, 'hub-')), 'hub');
  git(['clone', '-q', origin, hub]);
  for (const [k, v] of [['user.email', 'gh@example.com'], ['user.name', 'GitHub'], ['commit.gpgsign', 'false']]) git(['config', k, v], { cwd: hub });

  const checks = new Map(); // head sha -> 'success' | 'failure': the required run's newest conclusion on that commit
  const tipOf = (b) => (git(['ls-remote', '--heads', origin, `refs/heads/${b}`], { cwd: hub }).split(/\s/)[0] || null);
  let gh;
  // The required run's verdict now, from the records on the pull request (as `run verdict` reads them; testrun.mjs).
  const verdictNow = (pr) => {
    const cs = gh.comments(SLUG, pr.number);
    const st = recordStands(testRecordOf(cs)?.data, pr.head.sha, jobBlockOf(cs)?.data || null, { jobRecord: jobRecordOf(cs)?.data || null });
    return st.ok ? 'success' : 'failure';
  };
  gh = fakeGitHub({
    createPR: (slug, { head, base, title, draft }) => {
      const pr = { number: gh.s.next++, state: 'open', draft, title, created_at: clock.iso(), html_url: `https://gh/pr/${gh.s.next - 1}`, head: { ref: head, sha: tipOf(head) || 'h'.repeat(40) }, base: { ref: base } };
      gh.s.prs.push(pr);
      return pr;
    },
    markReady: (slug, n) => { const pr = gh.getPR(slug, n); pr.draft = false; checks.set(pr.head.sha, 'success'); },
    runsForHead: (slug, sha) => (checks.has(sha) ? [{ id: sha, name: 'module-tests', head_sha: sha, status: 'completed', conclusion: checks.get(sha), created_at: clock.iso() }] : []),
    rerunRun: (slug, id) => { const pr = gh.s.prs.find((p) => p.head.sha === id && p.state === 'open'); if (pr) checks.set(id, verdictNow(pr)); return !!pr; },
    mergePR: (slug, n, sha, title, before) => {
      before?.();
      gh.s.calls.push(['merge', n, sha]);
      const pr = gh.getPR(slug, n);
      if (!pr || pr.state !== 'open') return { merged: false, message: 'Pull Request is not open' };
      if (pr.draft) return { merged: false, message: 'Pull Request is still a draft' };
      if (pr.head.sha !== sha || tipOf(pr.head.ref) !== sha) return { merged: false, message: 'Head branch was modified' };
      if (checks.get(sha) !== 'success') return { merged: false, message: 'Required status check "module-tests" has not passed' };
      git(['fetch', '-q', 'origin'], { cwd: hub });
      git(['checkout', '-q', '-B', pr.base.ref, `origin/${pr.base.ref}`], { cwd: hub });
      const m = git(['merge', '-q', '--no-ff', '-m', `Merge pull request #${n} from ${pr.head.ref}`, `origin/${pr.head.ref}`], { cwd: hub, allowFail: true });
      if (m.code !== 0) { git(['merge', '--abort'], { cwd: hub, allowFail: true }); return { merged: false, message: 'Merge conflict' }; }
      git(['push', '-q', 'origin', `HEAD:refs/heads/${pr.base.ref}`], { cwd: hub });
      const at = clock.iso();
      Object.assign(pr, { state: 'closed', merged_at: at, closed_at: at, merge_commit_sha: git(['rev-parse', 'HEAD'], { cwd: hub }) });
      return { merged: true, sha: pr.merge_commit_sha };
    },
    closePR: (slug, n) => { gh.s.calls.push(['close', n]); Object.assign(gh.getPR(slug, n), { state: 'closed', closed_at: clock.iso() }); },
    // a file at a branch on origin (main where none is named), as GitHub's contents read answers it
    fileAt: (slug, path, ref) => { const r = git(['show', `${ref || 'main'}:${path}`], { cwd: origin, allowFail: true }); return r.code === 0 ? r.stdout : null; },
  });
  Object.defineProperty(gh.s, 'time', { get: () => clock.iso(), set: () => {} });
  converted(gh, convertedModules, TRANCHE);
  // Each conversion merged on its pass, as GitHub's required run demands: its test record (`p4 test`'s, written before the
  // merge), which `state import` reads as the module's standing pass (migrate.mjs standingPassReads; simulator G6 b).
  for (const pr of gh.s.earlier) {
    const m = pr.head.ref.match(JOB)[1];
    const rec = { commit: pr.head.sha, notice_seq: 0, scope: 'whole module', why: 'the conversion', modules: [m], files: [`test/${m}/${m}.test.mjs`], passed: 1, failed: 0, result: 'pass', fails_total: 0, written: '2026-10-31T23:50Z', run: `conv-${m}` };
    pr.comments.push({ id: 9500 + pr.number, on: pr.number, body: `<!-- ${TEST_MARK} -->\n\`\`\`json\n${JSON.stringify(rec)}\n\`\`\`\n` });
  }
  // The GitHub shared-state issue, as a product has it from before its move to the store (notify still writes its
  // waiting-work there: notify.mjs).
  create(gh, SLUG, ['roles', 'stop', 'standing-notes', 'round', 'waiting-work'], () => {});

  // Every branch's tip on origin, in one read.
  const tips = () => new Map(git(['ls-remote', '--heads', origin], { cwd: hub }).split('\n').filter(Boolean).map((l) => { const [sha, ref] = l.split(/\s+/); return [ref.replace('refs/heads/', ''), sha]; }));
  // After an act: each open pull request's head follows its branch on origin, and a push to one that is not a draft runs
  // the required run again on the new head (GitHub's synchronize event).
  const sync = () => {
    const all = tips();
    for (const pr of gh.s.prs.filter((p) => p.state === 'open')) {
      const tip = all.get(pr.head.ref);
      if (tip && tip !== pr.head.sha) { pr.head.sha = tip; if (!pr.draft) checks.set(tip, verdictNow(pr)); }
    }
  };
  // makeRepo's two folders (the checkout and the bare origin's parent)
  const cleanup = () => { for (const d of [root, dirname(origin)]) rmSync(d, { recursive: true, force: true }); };
  return { root, origin, hub, gh, checks, sync, tipOf, tips, verdictNow, cleanup, PRODUCT };
}

// Read helpers the checks and the generator share: a pull request's job block, job record and test record.
export const blocksOf = (gh, n) => {
  const cs = gh.comments(SLUG, n);
  return { job: jobBlockOf(cs)?.data || null, rec: jobRecordOf(cs)?.data || null, test: testRecordOf(cs)?.data || null };
};
export const jobPRs = (gh) => gh.s.prs.filter((p) => JOB.test(p.head?.ref || ''));
export const moduleOf = (pr) => pr.head.ref.match(JOB)?.[1] || null;
