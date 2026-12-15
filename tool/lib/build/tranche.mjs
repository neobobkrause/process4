// The tranche's opening (called by `round open --tranche`), its drop, and a version move's re-read of the rows, on the product's store (the design of 14
// December 2026, process/research/to-the-rule-14dec/design-iteration-3.md, section 3: "A tranche opens", "A drop", "A
// version move that changes how the tool reads code"; requirements 6, 22, 26, 33 of process/build-management-design.md).
//
// The tranche's merge into main is `merge <pr>` on the tranche's pull request into main (merge.mjs recordTrancheMerge),
// recorded alone after the report, which `merge` prints from the store's rows (GET /happened) right before. A tranche's
// opening and a drop are each recorded by `merge` on their own pull request, as any merge is, from their own commits.
import { needConfig, CONFIG_FILE, loadConfig, loadModules, notYetMet, ownerOf, readAt, requirementsFile } from '../config.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readAll, readBranch } from '../mergeread.mjs';
import { DROP } from '../scope.mjs';
import { isCopiesPath } from '../usesfile.mjs';
import { fail, git, underPath } from '../util.mjs';
import { writeVerdict } from './verdict.mjs';
import { storeFor } from '../store.mjs';
import { filledAt, holds, pushPace, rowChanges, tipOf } from './jobcommon.mjs';

// ---- a tranche opens ----

/**
 * A tranche's first round, `round open --tranche <name>` (controls.mjs; design section 3, "A tranche opens"; design/03b
 * section 1): ARCH opens a tranche from main.
 * Not while the stop stands (requirement 26: "While your stop stands, nothing is handed out, opened or merged"). The round row becomes the new
 * tranche's first round (POST /round), and the tranche's scope ends with the last tranche (a change of scope: every
 * requirement row replaced from the shared code as it stands, POST /scope). Where main holds what the tranche branch does
 * not (after a tranche's merge into main, or an urgent fix), a pull request of main into the tranche branch is opened, its
 * verdict "no tests needed" written at main's tip (it runs no test, as the tranche's own pull request into main does not);
 * ARCH merges it with `merge`, which records its merge as the tranche's opening (kind `opening`), compared with the commit
 * the store's rows describe, so what main holds that the rows do not is read and told. Where the tranche branch holds main
 * already, nothing differs and nothing is opened.
 */
export function trancheOpen(ctx, a = {}) {
  const name = a.tranche;
  if (typeof name !== 'string' || !/^[A-Za-z0-9._-]+$/.test(name)) fail('say --tranche <name>');
  const cfg = needConfig(ctx.root);
  const tranche = cfg.tranche_branch;
  if (!tranche || tranche === 'main') fail(`${CONFIG_FILE} names no tranche branch apart from main`);
  const st = storeFor(ctx);
  const s = st.get('/settings');
  // nothing is written to the store or opened on GitHub before the fill (process/decisions/build-plan-redesign.md point 7)
  filledAt(st, s);
  if (s.stop?.stopped) fail(`the owner's stop stands${s.stop.words ? `: "${s.stop.words}"` : ''}; no tranche is opened while it does`);
  const r = st.post('/round', { tranche: name, number: 1, walks: [] });
  ctx.log(r.already ? `${name} round 1 is open already` : `opened ${name} round 1`);
  if (s.round?.scope != null) {
    const tip = tipOf(ctx, tranche);
    const requirements = loadModules(ctx.root, cfg, tip).flatMap((m) => notYetMet(readAt(ctx.root, requirementsFile(cfg, m.name), tip)).map((number) => ({ module: m.name, number })));
    const got = st.post('/scope', { scope: null, requirements });
    ctx.log(got.already ? 'the scope is every requirement already' : `the last tranche's scope ended: every unmet requirement is in scope (${requirements.length})`);
  }
  const main = tipOf(ctx, 'main');
  const tip = tipOf(ctx, tranche);
  if (holds(ctx, main, tip)) { ctx.log(`${tranche} holds main already: nothing to take in`); return 0; }
  const open = ctx.gh.prForBranch(ctx.slug, 'main');
  const pr = open && open.base?.ref === tranche ? open : ctx.gh.createPR(ctx.slug, {
    head: 'main', base: tranche, title: `Open tranche ${name}: main into ${tranche}`, draft: false,
    body: `Opens tranche ${name} from main: ${tranche} takes in what main holds. No test runs. Merged with p4 merge, it is recorded as the tranche's opening, and what main holds that the store's rows do not is read and told. Opened by the Process4 tool.`,
  });
  // the store keeps the run of a pull request that is not a job's, written by the command that writes its verdict (POST /pr-run;
  // his "10. as recommended" of 15 December 2026; design section 5: the same command writes both)
  st.post('/pr-run', { pr: String(pr.number), commit: main, result: 'none' });
  writeVerdict(ctx, pr.number, { commit: main, result: 'none' });
  ctx.log(`pull request ${pr.number}: ${pr.html_url}: main into ${tranche}; merge it with p4 merge ${pr.number}`);
  return 0;
}

const metIn = (text) => new Set([...(text || '').matchAll(/^- \*\*(R\d+)\*\* \[met\]/gm)].map((m) => m[1]));

/**
 * A requirements file with each requirement it marks met that main's does not hold as met marked "not yet met" again (design
 * section 3, "A drop"; requirement 22): one the tranche itself added among them. Null where nothing changes.
 */
export function unmetAgain(tipText, mainText) {
  if (tipText == null) return null;
  const onMain = metIn(mainText);
  let changed = false;
  const out = tipText.replace(/^(- \*\*(R\d+)\*\* )\[met\]/gm, (all, lead, id) => {
    if (onMain.has(id)) return all;
    changed = true;
    return `${lead}[not yet met]`;
  });
  return changed ? out : null;
}

// ---- a drop ----

/**
 * drop --tranche <name> (design section 3, "A drop"; design/03b section 5; requirement 22): for ARCH, after the report,
 * drop/<name> from the tranche branch's newest commit: each module's code and test files (and its copies file) back to main's,
 * deleting those main lacks; the requirements files, the module list, process.json, the decision records and the lanes'
 * folders kept as the tranche has them, save that each requirement the tranche marked met that main does not hold as met is
 * marked "not yet met" again. Pushed; a draft pull request into the tranche branch opened, its verdict "no tests needed"
 * written at its head: a drop runs no test. ARCH marks it ready and merges it with `merge`, which prints the tranche's report
 * and records the drop's merge from its own commit (kind `drop`): no notice; the store's step undoes the tranche's
 * conversions and fixed flaws, closes its jobs and deletes its notices and merge rows. Refused while the owner's stop stands,
 * before anything is pushed or opened (requirement 26).
 */
export function drop(ctx, a) {
  const name = a.tranche;
  if (typeof name !== 'string' || !DROP.test(`drop/${name}`)) fail('say --tranche <name>');
  const head = `drop/${name}`;
  const cfg = needConfig(ctx.root);
  const tranche = cfg.tranche_branch;
  if (!tranche || tranche === 'main') fail(`${CONFIG_FILE} names no tranche branch apart from main`);
  // the stop holds a drop (requirement 26; his answer to point 7 of 15 December 2026, "7. as recommended": PROCESS's
  // recommendation, that the stop holds everything of the build): refused before anything is pushed or opened
  const stop = storeFor(ctx).get('/settings').stop;
  if (stop?.stopped) fail(`the owner's stop stands${stop.words ? `: "${stop.words}"` : ''}; no drop is made while it does`);
  if (git(['ls-remote', '--heads', 'origin', `refs/heads/${head}`], { cwd: ctx.root })) fail(`${head} exists already on origin; nothing made`);
  if (!git(['ls-remote', '--heads', 'origin', `refs/heads/${tranche}`], { cwd: ctx.root })) fail(`the tranche branch ${tranche} that ${CONFIG_FILE} names is not on origin`);
  const tip = tipOf(ctx, tranche);
  const main = tipOf(ctx, 'main');

  // Both branches' configs and module lists: a module either names owns its files.
  const cfgs = [loadConfig(ctx.root, tip), loadConfig(ctx.root, main)].filter(Boolean);
  const modules = cfgs.flatMap((c, i) => loadModules(ctx.root, c, i === 0 ? tip : main));
  const kept = (f) => f === CONFIG_FILE || cfgs.some((c) => underPath(f, c.process_folder.replace(/\/?$/, '/'))
    || (c.lanes || []).some((l) => typeof l?.folder === 'string' && l.folder && underPath(f, l.folder.replace(/\/?$/, '/')))
    || modules.some((m) => f === requirementsFile(c, m.name)));
  const differs = git(['diff', '--no-renames', '--name-only', '-z', main, tip], { cwd: ctx.root }).split('\0').filter(Boolean);
  // a copies file, written by hand beside the tests it describes, goes back with them; no uses file is the data (the store is)
  const files = differs.filter((f) => cfgs.some((c) => isCopiesPath(c, f)) || (ownerOf(modules, f) && !kept(f)));

  // the requirements the tranche marked met and main does not hold as met: "not yet met" again
  const tipCfg = cfgs[0] ?? cfg;
  const reqs = new Map();
  for (const m of [...new Set(modules.map((x) => x.name))]) {
    const path = requirementsFile(tipCfg, m);
    const again = unmetAgain(readAt(ctx.root, path, tip), readAt(ctx.root, path, main));
    if (again != null && !reqs.has(path)) reqs.set(path, again);
  }
  if (!files.length && !reqs.size) fail(`nothing to restore: no file a module owns differs between main and ${tranche}, and no requirement is to be marked unmet`);

  const wanted = new Set(files);
  const onMain = new Map();
  for (const l of git(['ls-tree', '-r', '-z', main], { cwd: ctx.root }).split('\0').filter(Boolean)) {
    const tab = l.indexOf('\t');
    const path = l.slice(tab + 1);
    if (!wanted.has(path)) continue;
    const [mode, , sha] = l.slice(0, tab).split(' ');
    onMain.set(path, `${mode},${sha},${path}`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'p4-drop-'));
  const env = {
    GIT_INDEX_FILE: join(dir, 'index'),
    GIT_AUTHOR_NAME: 'Claude', GIT_AUTHOR_EMAIL: 'noreply@anthropic.com',
    GIT_COMMITTER_NAME: 'Claude', GIT_COMMITTER_EMAIL: 'noreply@anthropic.com',
  };
  let c;
  try {
    git(['read-tree', tip], { cwd: ctx.root, env });
    for (const f of files) {
      if (onMain.has(f)) git(['update-index', '--add', '--cacheinfo', onMain.get(f)], { cwd: ctx.root, env });
      else git(['update-index', '--force-remove', '--', f], { cwd: ctx.root, env });
    }
    for (const [path, text] of reqs) {
      const blob = git(['hash-object', '-w', '--stdin'], { cwd: ctx.root, input: text });
      git(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], { cwd: ctx.root, env });
    }
    const tree = git(['write-tree'], { cwd: ctx.root, env });
    c = git(['commit-tree', tree, '-p', tip, '-m', `Drop tranche ${name}: module code and tests back to main's`], { cwd: ctx.root, env });
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const restored = files.filter((f) => onMain.has(f)).length;
  const deleted = files.length - restored;
  pushPace(ctx);
  git(['push', '-q', 'origin', `${c}:refs/heads/${head}`], { cwd: ctx.root });
  ctx.log(`${head} made from ${tranche} at ${tip.slice(0, 10)}; its commit is ${c}`);
  const pr = ctx.gh.createPR(ctx.slug, {
    head, base: tranche, title: `Drop tranche ${name}`, draft: true,
    body: `Drops tranche ${name}: each module's code and tests on ${tranche} go back to main's (${restored} file(s) restored, ${deleted} deleted). Requirements files, the module list, ${CONFIG_FILE}, the decision records and the lanes' folders stay as they are, save that ${[...reqs.keys()].length} requirements file(s) mark "not yet met" again what the tranche marked met and main does not. No test runs. Opened by the Process4 tool.`,
  });
  // the store keeps its run, written with its verdict (POST /pr-run, as at a tranche's opening above)
  storeFor(ctx).post('/pr-run', { pr: String(pr.number), commit: c, result: 'none' });
  writeVerdict(ctx, pr.number, { commit: c, result: 'none' });
  ctx.log(`pull request ${pr.number}: ${pr.html_url}`);
  ctx.log(`${restored} file(s) restored to main's, ${deleted} deleted; ${reqs.size} requirements file(s) mark unmet again what only the tranche met`);
  return 0;
}

// ---- a version move that changes how the tool reads code ----

/**
 * rows reread (design section 3, last paragraph): on a version move whose notes say it changes how the tool reads code
 * (mergeread.mjs readAll, readBranch, readMerge, and the row form of service/src/store/rows.mjs), ARCH runs this once: every module's uses and interface rows read again from the shared code (the
 * commit the store's rows describe), and each open job's branch rows from its head, with the fill's reading (readAll,
 * readBranch), each module's and line's sent as changes against the rows held (POST /rows). Nothing else changes: not the
 * commit the rows describe, the count, a notice or any other row. A repeat writes nothing (equal rows).
 */
export function rowsReread(ctx) {
  const cfg = needConfig(ctx.root);
  const st = storeFor(ctx);
  const at = filledAt(st);
  tipOf(ctx, cfg.tranche_branch);
  if (git(['cat-file', '-e', `${at}^{commit}`], { cwd: ctx.root, allowFail: true }).code !== 0) tipOf(ctx, 'main');
  ctx.log(`reading every module's rows at ${at.slice(0, 10)}`);
  const all = readAll({ repoDir: ctx.root, commit: at });
  let written = 0;
  for (const [module, rows] of Object.entries(all.rows)) {
    const { uses, interface: iface } = rowChanges(st, module, '', rows);
    const r = st.post('/rows', { module, line: '', uses, interface: iface });
    written += r.written ?? 0;
  }
  ctx.log(`${Object.keys(all.rows).length} module(s) read again: ${written} change(s) written`);
  const jobs = st.get('/dashboard').jobs?.list ?? [];
  for (const j of jobs) {
    const pr = ctx.gh.getPR(ctx.slug, Number(j.pr));
    const head = pr?.head?.sha || fail(`GitHub gives no head of pull request ${j.pr}`);
    if (git(['cat-file', '-e', `${head}^{commit}`], { cwd: ctx.root, allowFail: true }).code !== 0) tipOf(ctx, pr.head.ref);
    const b = readBranch({ repoDir: ctx.root, head, module: j.module });
    const { uses, interface: iface } = rowChanges(st, j.module, String(j.pr), b);
    const r = st.post('/rows', { module: j.module, line: String(j.pr), uses, interface: iface });
    ctx.log(`pull request ${j.pr} (${j.module}) at ${head.slice(0, 10)}: ${r.written ?? 0} change(s) written`);
  }
  return 0;
}

export const commands = {
  drop: (ctx, a) => drop(ctx, a),
  'rows reread': (ctx) => rowsReread(ctx),
};

