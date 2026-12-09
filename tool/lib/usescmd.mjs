// The uses file at work (design part 2, sections 7 and 9; build text 1b, commands 2, 27 and 28; build text 2c): `push`,
// and `test` where it merges the base in, rewrite the uses file of every module whose code or tests the branch changes
// against its base (a job's: its own module only, or its first uses file), and, where the branch changes the module list, of the modules it touches
// and their users, from the code at the commit pushed, where what the file says differs, and carry it in the push. A
// move to another Process4 version or a change to the facility list rewrites no file (the owner's decision of 26 Nov
// 2026): a file names the tool that wrote it as information only, and every reader reads it as that tool meant it.
// `uses <module>` writes one module's uses file into the checkout from the code there and prints what a conversion's
// first step lists. The uses a rewrite reads (what a file says now, a user's providers, a module's copies before it has a
// copies file) are read through usesread.mjs.
// In store mode (the uses data in the store only, U2) no uses file is written or committed: push, test and close send the
// data they compute as the branch's sets (jobevents.mjs sendBranchData), `uses <module>` prints it alone, and at a merge the
// modules whose set the merge does not make current are read at the merge commit and sent as current sets (sendMergedUses).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, freemem, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadModules } from './config.mjs';
import { loadTree } from './notice/model.mjs';
import { readReferences, ANY } from './notice/refs.mjs';
import { meansSideOf, moduleMeans } from './notice/means.mjs';
import { interfaceRecord } from './notice/iface.mjs';
import { readerVersion, whileFilesStay } from './notice/ts.mjs';
import { isCopiesPath, readUses, sameUses, usesPath, writeUses } from './usesfile.mjs';
import { fillFolder, folderReader, storeMode, storeUnread, usesFor, usesReader } from './usesread.mjs';
import { branchSet, storeForm, storeSet } from './usesstore.mjs';
import { sendBranchData, sendSet, sendUsesEvent, sendUsesMerged, usesIndexOf } from './jobevents.mjs';
import { notRecorded } from './stateservice.mjs';
import { writeOut } from './notify.mjs';
import { fail, git } from './util.mjs';

const MODULE = /^[a-z0-9-]+$/;
const TOOL_DIR = dirname(fileURLToPath(new URL('../p4.mjs', import.meta.url)));
let toolCommit = null;
/** The tool's commit (build text 2c: the uses file's `written.tool`, information only): the commit of the copy it runs from. */
export function toolVersion() {
  if (toolCommit) return toolCommit;
  const r = git(['rev-parse', 'HEAD'], { cwd: TOOL_DIR, allowFail: true });
  const version = JSON.parse(readFileSync(join(TOOL_DIR, 'package.json'), 'utf8')).version;
  toolCommit = r.code === 0 && /^[0-9a-f]{40}$/.test(r.stdout.trim()) ? r.stdout.trim() : `process4-tool ${version}`;
  return toolCommit;
}

/**
 * The reading of one module and its uses file. The file holds what build text 2c states: the providers, the uses, the
 * places outside the standard (rule, file, side, line, what they may refer to, what they wait on, their tests; for a
 * kind written as a copy of another module's, the copy and the kind it copies), the
 * order faults and the hand-written copies in JSON files. The reading also holds what `uses` prints for a conversion:
 * what each place is, the marked copies and their drift, the candidate restated facts, the host facilities used, and
 * the notes on Node's and workerd's facilities the tool does not know (refs.mjs, `unknownHost`), which the file does
 * not keep.
 */
export function usesReading(tree, moduleId, commit, { read = null } = {}) {
  // a module with no copies file yet keeps the copies of its uses as merged (usesfile.mjs authoredCopies), read here: by
  // `read` where given (usesread.mjs usesReader), else from the uses file in the tree's folder (in store mode filled from
  // the store by the caller)
  const r = readReferences(tree, moduleId, { read: read ?? folderReader(tree.root, tree.cfg) });
  const data = {
    module: r.module,
    written: { commit, tool: toolVersion() },
    providers: r.providers,
    uses: r.uses,
    outside: r.outside.filter((o) => !o.unknownHost).map(({ rule, file, side, line, mayRefer, waitsOn, tests, item, relabels }) => ({ rule, file, side, line, ...(relabels ? { item, relabels } : {}), mayRefer, waitsOn, tests })),
    orderFaults: r.orderFaults,
    copies: r.copies,
    packages: r.packages,
    takesIn: moduleMeans(tree, moduleId).takesIn,
  };
  return { data, reading: { ...r, takesIn: data.takesIn } };
}
/** The uses file of one module, as the tool writes it. */
export const usesData = (tree, moduleId, commit) => usesReading(tree, moduleId, commit).data;

const READER = fileURLToPath(new URL('./usesworker.mjs', import.meta.url));
/**
 * How many processes read the uses files of n modules (civicsmith ARCH #28): one for up to 15 modules; otherwise one
 * for each 8 modules, up to four, as the machine's cores and free memory (2 GB a reader) allow.
 */
export const readersFor = (n) => Math.max(1, Math.min(4, Math.floor(n / 8), availableParallelism(), Math.floor(freemem() / 2 ** 31)));

/**
 * The uses file of each of the modules named, by module, from a product written out (a commit, which stays as it is
 * while it is read): read here, one module after another, with their programs sharing what they read of the files
 * (notice/ts.mjs, whileFilesStay); or, with more than one reader, in that many processes at once (usesworker.mjs), each
 * a share of the modules. Each module's file is the same either way: a module's reading depends on the product alone.
 * A module a reader did not give back is read here.
 */
export function readAllUses(tree, ids, commit, dir, readers = null) {
  const k = Math.min(readers ?? readersFor(ids.length), ids.length);
  const got = new Map();
  if (k > 1) {
    mkdirSync(dir, { recursive: true });
    const shares = Array.from({ length: k }, (_, i) => ids.filter((_, j) => j % k === i));
    const heap = process.execArgv.filter((a) => /^--(max-old-space-size|stack-size)=/.test(a));
    spawnSync(process.execPath, [...heap, READER], { input: JSON.stringify({ root: tree.root, commit, shares, out: dir }), stdio: ['pipe', 'ignore', 'pipe'], maxBuffer: 1 << 26 });
    for (const id of ids) { try { got.set(id, JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'))); } catch { /* read here */ } }
  }
  const rest = ids.filter((id) => !got.has(id));
  if (rest.length) whileFilesStay(() => { for (const id of rest) got.set(id, usesData(tree, id, commit)); });
  return got;
}

/** Files changed between two commits. */
const changedFiles = (root, from, to) => git(['diff', '--name-only', '--no-renames', from, to], { cwd: root }).split('\n').filter(Boolean);

/**
 * The modules whose uses files a branch's change asks to rewrite (design part 2, sections 7 and 9): for a job, its own
 * module, where its code, tests or copies file differ from the base or it has no uses file yet; otherwise each module whose
 * code, tests or copies file differ from the base. Where the module list differs from the base
 * (an entry, the order), also the modules it touches (an entry changed, added or removed; a file whose owner changed)
 * and every module whose uses file names one of them, or a provider no longer in the list. A change to the facility
 * list or to process.json's Process4 version adds none. `own` reads the job's module's uses as the branch holds them;
 * `users` the other modules' uses as merged (usesread.mjs usesReader, each here read from the head's folder).
 */
function modulesToWrite(root, baseTree, headTree, base, head, job, { own, users }) {
  const files = changedFiles(root, base, head);
  const out = new Set();
  const ownerAt = (tree, f) => tree?.moduleOfFile(join(tree.root, f)) ?? null;
  // a job's own module: where its code or tests differ from the base, or it has no uses file yet (a conversion's first);
  // a told job that changes nothing leaves a file an earlier tool wrote as it is
  // a module's copies file (the authored home of its uses file's `copies`, PR 9) changes what its uses file says, as its code does
  const copiesOf = (f) => (isCopiesPath(headTree.cfg, f) ? f.slice(f.lastIndexOf('/') + 1, -'.copies.json'.length) : null);
  if (job) { if (headTree.byId.has(job) && (files.some((f) => ownerAt(headTree, f) === job || ownerAt(baseTree, f) === job || copiesOf(f) === job) || !own(job))) out.add(job); }
  else for (const f of files) { const m = ownerAt(headTree, f) ?? copiesOf(f); if (m && headTree.byId.has(m)) out.add(m); }
  const dir = `${(headTree.cfg.process_folder || 'process/').replace(/\/?$/, '/')}modules/`;
  const listChanged = files.some((f) => f.startsWith(dir) && (f.endsWith('.json') && !f.endsWith('.uses.json') && !f.endsWith('.copies.json') && !f.endsWith('facilities.json') || f.endsWith('order.txt')));
  if (!listChanged || !baseTree) return out;
  const touched = new Set();
  const ids = (t) => new Map(t.modules.map((m) => [m.id, JSON.stringify({ files: m.entry.files, tests: m.entry.tests, public: m.entry.public })]));
  const before = ids(baseTree), after = ids(headTree);
  for (const [id, e] of after) if (before.get(id) !== e) touched.add(id);
  const gone = [...before.keys()].filter((id) => !after.has(id));
  for (const id of gone) touched.add(id);
  // a file whose owner changed: an item moved from one module to another
  const all = git(['ls-tree', '-r', '--name-only', head], { cwd: root }).split('\n').filter(Boolean);
  for (const f of all) { const a = ownerAt(baseTree, f), b = ownerAt(headTree, f); if (a !== b) { if (a) touched.add(a); if (b) touched.add(b); } }
  for (const id of touched) if (headTree.byId.has(id)) out.add(id);
  // every user whose uses file names a moved or renamed item: one that names a touched module, or one gone
  for (const m of headTree.modules) {
    const d = users(m.id);
    const named = new Set([...(d?.providers ?? []), ...(d?.uses ?? []).map((u) => u.provider), ...(d?.orderFaults ?? []).map((u) => u.provider)]);
    if ([...touched].some((t) => named.has(t))) out.add(m.id);
  }
  return out;
}

/**
 * Before a push, and in `test` after it merges the base in (build text 1b, commands 2 and 27): rewrites, from HEAD, the
 * uses files the branch's change asks for (modulesToWrite) where what they say differs from what the files hold (when
 * and by which tool a file was written is no difference), and commits them. Returns the modules written. No check of a
 * file is made.
 * `readers`: how many processes read the modules (by default, readersFor).
 * In store mode the same modules are read the same way, against the branch's sets in the store, and those that differ are
 * sent as the branch's sets at HEAD (jobevents.mjs sendBranchData), whole but the `written` stamp; no file is written or
 * committed. Returns the modules sent.
 * `keep` (push's preflight, preflight.mjs): an object given the tranche tip and the base the change was read against, the head,
 * and, where the job's module was read in this process, its interface record at the head (notice/iface.mjs), so the preflight
 * reads no code again for that side.
 */
export function writeUsesFiles(ctx, branch, { job = null, base = null, readers = null, conversion = false, keep = null } = {}) {
  const root = ctx.root;
  const store = storeMode(ctx);
  const cfg = loadConfig(root, 'HEAD');
  if (!cfg || !loadModules(root, cfg, 'HEAD').length) return [];
  const head = git(['rev-parse', 'HEAD'], { cwd: root });
  const has = (sha) => /^[0-9a-f]{40}$/.test(sha || '') && git(['cat-file', '-e', `${sha}^{commit}`], { cwd: root, allowFail: true }).code === 0;
  const tipOf = (b) => {
    const line = git(['ls-remote', '--heads', 'origin', `refs/heads/${b}`], { cwd: root, allowFail: true });
    const sha = line.code === 0 ? line.stdout.split(/\s/)[0] : '';
    if (sha && !has(sha)) git(['fetch', '-q', 'origin', `refs/heads/${b}`], { cwd: root, allowFail: true });
    return has(sha) ? sha : null;
  };
  // the base: where the branch's change starts, against the branch pull requests go into
  let into = null;
  if (!base) {
    into = tipOf(cfg.tranche_branch) ?? tipOf('main');
    const mb = into ? git(['merge-base', into, head], { cwd: root, allowFail: true }) : null;
    base = mb?.code === 0 ? mb.stdout.trim() : null;
  } else {
    const mb = git(['merge-base', base, head], { cwd: root, allowFail: true });
    base = mb.code === 0 ? mb.stdout.trim() : base;
  }
  const tmp = mkdtempSync(join(tmpdir(), 'p4-uses-'));
  const written = [];
  try {
    const headTree = loadTree(writeOut(root, head, tmp));
    let baseTree = null;
    if (base && base !== head && loadConfig(root, base) && loadModules(root, loadConfig(root, base), base).length) baseTree = loadTree(writeOut(root, base, tmp));
    const inHead = { dir: headTree.root, cfg: headTree.cfg };
    const sets = { own: usesReader(ctx, { branch, head, ...inHead }), users: usesReader(ctx, { current: true, ...inHead }, { prefetch: headTree.modules.map((m) => m.id) }) };
    const mods = base ? modulesToWrite(root, baseTree, headTree, base, head, job, sets) : new Set(job && headTree.byId.has(job) ? [job] : []);
    const ids = headTree.modules.map((m) => m.id).filter((x) => mods.has(x));
    // in store mode the head's folder holds the modules' current sets, not git's files, for the copies of a module with no
    // copies file yet (usesReading), read there by every reader process
    if (store && ids.length) fillFolder(ctx, headTree.root, headTree.cfg, ids, { current: true }, { all: true });
    const read = readAllUses(headTree, ids, head, join(tmp, 'uses-read'), readers);
    if (keep) {
      Object.assign(keep, { tip: into, base, head });
      const side = job && meansSideOf(headTree, job);
      if (side) keep.record = interfaceRecord(side, job);
    }
    // what each file says now, as the branch's head commit holds it (the last set written: the branch's, or the merged one)
    const was = usesFor(ctx, ids, { branch, head, commit: 'HEAD', cfg: headTree.cfg });
    for (const id of ids) {
      const data = read.get(id);
      const old = was.get(id);
      // `cleared`: a conversion job has written this module's file, clearing what places it could (the owner's decision
      // 2-C phased per module, 7 Dec 2026); from then its places that name no module tell no one. Kept once set.
      if (old?.cleared || (conversion && id === job)) data.cleared = true;
      if (store ? sameUses(old && storeForm(old), storeForm(data)) : sameUses(old, data)) continue;
      written.push({ module: id, file: store ? null : writeUses(root, id, data, { cfg: headTree.cfg }), data });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  if (!written.length) return [];
  if (store) {
    const r = sendBranchData(ctx, { branch, head, sets: new Map(written.map((w) => [w.module, w.data])) });
    for (const w of written) ctx.log(`sent the uses of ${w.module} to the store as ${branch}'s set at ${head.slice(0, 10)}${r.unchanged.includes(w.module) ? ' (held already)' : ''}: ${w.data.providers.length} provider(s), ${w.data.uses.length} use(s), ${w.data.outside.length} place(s) outside the standard, ${w.data.orderFaults.length} order fault(s)`);
    return written.map((w) => w.module);
  }
  const who = git(['config', 'user.email'], { cwd: root, allowFail: true }).stdout?.trim() ? [] : ['-c', 'user.name=Claude', '-c', 'user.email=noreply@anthropic.com'];
  git(['add', '--', ...written.map((w) => w.file)], { cwd: root });
  git([...who, 'commit', '-q', '-m', `Uses files of ${written.map((w) => w.module).join(', ')}, written by the tool from ${head.slice(0, 10)}`, '--', ...written.map((w) => w.file)], { cwd: root });
  for (const w of written) {
    ctx.log(`wrote ${w.file}: ${w.data.providers.length} provider(s), ${w.data.uses.length} use(s), ${w.data.outside.length} place(s) outside the standard, ${w.data.orderFaults.length} order fault(s)`);
  }
  return written.map((w) => w.module);
}

const placeText = (w) => `${w.file}:${w.line}${w.test ? ` test "${w.test}"` : w.in ? ` in ${w.in}` : ''}`;
const routeText = (r) => (r === 'direct' ? 'direct' : `via ${r.via} ${r.item}`);
const mayText = (m) => (m.includes(ANY) ? 'every earlier module' : m.length ? m.join(', ') : 'no other module');

/** What a conversion's first step lists (build text 2c, "The conversion", step 1), from a module's reading. */
export function printedUses(r) {
  const L = [`Uses of ${r.module}`];
  L.push(`providers: ${r.providers.join(', ') || 'none'}`);
  L.push(`references in standard form (${r.uses.length}):`);
  for (const u of r.uses) {
    const value = u.value === 'member' ? `, member ${u.member}` : u.value === 'none' ? ', no member used' : u.value ? `, ${u.value === 'whole' ? 'the whole value' : 'the whole value handed back'}` : '';
    L.push(`  ${u.provider} ${u.item} (${u.itemKind}): ${u.type}${value}, ${routeText(u.route)}${u.standard ? '' : ', not by a standard form'}`);
    for (const w of u.where) L.push(`      ${placeText(w)}`);
  }
  const byRule = new Map();
  for (const o of r.outside) byRule.set(o.rule, (byRule.get(o.rule) ?? 0) + 1);
  L.push(`places outside the standard (${r.outside.length}${byRule.size ? `: ${[...byRule].sort().map(([k, n]) => `${k} ${n}`).join(', ')}` : ''}):`);
  for (const o of r.outside) {
    L.push(`  ${o.rule} ${o.file}:${o.line} (${o.side}) ${o.what}${o.unknownHost ? ' [a Node or workerd facility the tool does not know: not kept in the uses file]' : ''}`);
    L.push(`      may refer to ${mayText(o.mayRefer)}; waits on ${o.waitsOn}${o.tests.length ? `; tests: ${o.tests.map((t) => `"${t}"`).join(', ')}` : ''}`);
  }
  L.push(`order faults, for ARCH (${r.orderFaults.length}):`);
  for (const o of r.orderFaults) L.push(`  ${o.provider} ${o.item} (${o.type}) at ${placeText(o)}: ${o.provider} is later in the order`);
  L.push(`marked copies (${r.marked.length}):`);
  for (const c of r.marked) L.push(`  ${c.provider} ${c.item} at ${placeText(c)}, marked ${c.marked}${c.differs ? `; differs: ${JSON.stringify(c.differs.here)} here, ${JSON.stringify(c.differs.provider)} in ${c.provider}` : ''}`);
  L.push(`copies in JSON files, kept as written (${r.copies.length}):`);
  for (const c of r.copies) L.push(`  ${c.file}${c.pointer}: ${c.provider} ${c.item}`);
  L.push(`candidate restated facts: written-out values exactly equal to an earlier module's (${r.candidates.length}):`);
  for (const c of r.candidates) L.push(`  ${c.provider} ${c.item} at ${placeText(c)}${c.pointer ? ` ${c.pointer}` : ''}`);
  const waits = [...new Set(r.outside.map((o) => o.waitsOn).filter((w) => !/^this module/.test(w)))];
  L.push(`what the conversion needs first (${waits.length}):`);
  for (const w of waits) L.push(`  ${w}`);
  L.push(`host facilities used (${r.facilities.length}): ${r.facilities.join(', ') || 'none'}`);
  const byPackage = new Map();
  for (const x of r.packages ?? []) byPackage.set(x.package, [...(byPackage.get(x.package) ?? []), x.facility]);
  L.push(`packages used (${byPackage.size}): ${[...byPackage].map(([p, f]) => `${p} (${f.length})`).join(', ') || 'none'}`);
  L.push(`what its items take in of their providers (${r.takesIn?.length ?? 0}):`);
  for (const t of r.takesIn ?? []) L.push(`  ${t.item}: the ${t.part} of ${t.provider} ${t.providerItem}`);
  return L.join('\n');
}

// 28. uses <module>: reads the module's code and tests in the checkout, writes its uses file into the checkout, and
// prints what a conversion's first step lists. Writes nothing to GitHub. In store mode it prints the data, and whether it
// differs from the set the store holds for the checkout's branch, and writes and sends nothing (push sends it); the copies
// of a module with no copies file are read from its current set in the store (G7: it takes the store's transport).
export function usesCmd(ctx, moduleId) {
  if (!MODULE.test(moduleId || '')) fail('name the module');
  if (!existsSync(join(ctx.root, 'process.json'))) fail('this checkout has no process.json');
  const tree = loadTree(ctx.root);
  if (!tree.byId.has(moduleId)) fail(`no module is named ${moduleId}`);
  const want = tree.cfg.language_reader;
  if (want?.version && want.version !== readerVersion()) ctx.log(`note: process.json names ${want.name ?? 'typescript'} ${want.version}; this copy of the tool reads with TypeScript ${readerVersion()}`);
  const head = git(['rev-parse', 'HEAD'], { cwd: ctx.root, allowFail: true });
  if (storeMode(ctx)) {
    const { data, reading } = usesReading(tree, moduleId, head.code === 0 ? head.stdout.trim() : null, { read: usesReader(ctx, { current: true }) });
    ctx.log(printedUses(reading));
    const was = usesFor(ctx, [moduleId], checkoutAtOf(ctx.root)).get(moduleId);
    ctx.log(`${was ? (sameUses(storeForm(was), storeForm(data)) ? 'the same as' : 'differs from') : 'none is'} the set the store holds for ${moduleId}, from the code in the checkout; nothing written (the store holds the uses data: push sends it)`);
    return 0;
  }
  const { data, reading } = usesReading(tree, moduleId, head.code === 0 ? head.stdout.trim() : null);
  const before = readUses(ctx.root, moduleId, { cfg: tree.cfg });
  const file = usesPath(tree.cfg, moduleId);
  if (!sameUses(before, data)) writeUses(ctx.root, moduleId, data, { cfg: tree.cfg });
  ctx.log(printedUses(reading));
  ctx.log(`${sameUses(before, data) ? 'unchanged' : 'written'}: ${file}, from the code in the checkout; push carries it`);
  return 0;
}

// The checkout's branch, as an `at` naming its set (the current set where it is on no branch).
function checkoutAtOf(root) {
  const b = git(['branch', '--show-current'], { cwd: root, allowFail: true });
  const branch = b.code === 0 && b.stdout.trim() ? b.stdout.trim() : null;
  return branch ? { branch } : { current: true };
}

/**
 * The uses at a merge into the tranche branch (pull request `pr`, from `branch` at `head`, merged as `commit`). Outside
 * store mode, jobevents.mjs sendUsesMerged. In store mode `uses.merged` makes the branch's sets current, as there; then each
 * module whose set the merge does not make current — one the store flags stale for this merge (its branch set was formed
 * from a set another merge replaced meanwhile), and one whose code, tests or copies the merge changed (against its first
 * parent; and where it changed the module list, the modules it touches and their users) with no set on the branch — is read
 * at the merge commit from its code (usesReading) and sent as its current set, with no blob (usesstore.mjs branchSet,
 * branch null), as a change against the current set where it can be; nothing where the store holds that very data, but for
 * a stale module, whose set read at the merge is sent whole all the same (it is the merge's after set). A merge commit the
 * checkout cannot have, or a store that cannot be read, stops the command: nothing else holds the uses data. Not recorded,
 * the command fails (decision 6); a re-run's parts collapse on their keys. Returns { merged, sent }.
 */
export function sendMergedUses(ctx, { branch, pr, commit, head }, { did = null, readers = null } = {}) {
  if (!storeMode(ctx)) return sendUsesMerged(ctx, { branch, pr, commit, head }, { did });
  const root = ctx.root;
  const cfg = loadConfig(root) || {};
  const call = { call: ctx.serviceCall };
  if (!/^[0-9a-f]{40,64}$/.test(commit || '')) return { skipped: true };
  const index = () => usesIndexOf(ctx, cfg) || fail(storeUnread(new Error('its index did not answer'), `the merge of pull request ${pr}`).message);
  const idx = index();
  const onBranch = new Set(Object.keys((branch && idx.branch?.[branch]) || {}));
  if (branch && pr != null && /^[0-9a-f]{40,64}$/.test(head || '')) {
    sendUsesEvent(ctx, cfg, 'uses.merged', `uses.merged:${branch}:${pr}`, { branch, pr, commit, head }, `the merge of ${branch}'s uses sets (pull request ${pr})`, did);
  }
  const have = () => git(['cat-file', '-e', `${commit}^{commit}`], { cwd: root, allowFail: true }).code === 0;
  if (!have()) git(['fetch', '-q', 'origin', commit], { cwd: root, allowFail: true });
  if (!have()) fail(`${did ? `${did}, but ` : ''}the merge commit ${commit.slice(0, 10)} could not be fetched, so the uses of the modules it changed could not be read for the store; run the same command again once it can be`);
  const after = index();
  const stale = new Set(Object.entries(after.stale || {}).filter(([, st]) => String(st?.pr) === String(pr)).map(([m]) => m));
  const parent = git(['rev-parse', '-q', '--verify', `${commit}^1`], { cwd: root, allowFail: true });
  const tmp = mkdtempSync(join(tmpdir(), 'p4-uses-merged-'));
  const sent = [];
  try {
    const headTree = loadTree(writeOut(root, commit, tmp));
    const was = parent.code === 0 ? parent.stdout.trim() : null;
    const wasCfg = was ? loadConfig(root, was) : null;
    const baseTree = wasCfg && loadModules(root, wasCfg, was).length ? loadTree(writeOut(root, was, tmp)) : null;
    const users = usesReader(ctx, { current: true }, { prefetch: headTree.modules.map((m) => m.id) });
    const changed = was ? modulesToWrite(root, baseTree, headTree, was, commit, null, { own: () => null, users }) : new Set(headTree.modules.map((m) => m.id));
    const ids = headTree.modules.map((m) => m.id).filter((m) => stale.has(m) || (changed.has(m) && !onBranch.has(m)));
    if (!ids.length) return { merged: true, sent };
    fillFolder(ctx, headTree.root, headTree.cfg, ids, { current: true }, { all: true });
    const read = readAllUses(headTree, ids, commit, join(tmp, 'uses-read'), readers);
    for (const m of ids) {
      let held = null;
      if (!stale.has(m)) { try { held = storeSet(cfg, call, m); } catch (e) { throw notRecorded(`the uses set of ${m} at ${commit.slice(0, 10)} (its set in the store could not be read)`, e, did); } }
      const set = branchSet(m, { branch: null, commit, data: read.get(m), held, pending: after.pending?.[m], store: true });
      if (set.unchanged) continue;
      sendSet(ctx, cfg, set, `the uses set of ${m} at ${commit.slice(0, 10)}`, did);
      sent.push(m);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  if (sent.length) ctx.log(`the uses of ${sent.join(', ')} read at the merge commit ${commit.slice(0, 10)} and sent to the store as current`);
  return { merged: true, sent };
}

/**
 * `uses refresh [--modules <a,b>] [--dry-run]` (store mode; the owner's word of 9 Dec 2026, process/decisions/uses-records.md):
 * reads every module (or those named) from its code at the tranche branch's tip and sends it as its current set in the
 * store's form (usesstore.mjs storeForm: no `written`, no `takesIn`), as a change against the set the store holds, so the
 * rows no reader reads go from the store's tables, and the set they were held in is retired to stubs in its log. A module the
 * store holds that very data for is left as it is; a converted module keeps its `cleared` mark; a module whose current set
 * was read at a commit the tip does not hold (a merge since the tip was read) is left for that merge, so nothing newer is
 * overwritten. Re-runnable: a re-run sends only what still differs. Run with no job pushing or merging (at a move, slots 0).
 * Prints each module sent, left or refused, and the rows before and after; exit 1 where a set was not recorded.
 */
export function usesRefresh(ctx, a = {}) {
  if (!storeMode(ctx)) fail('uses refresh is for a product whose uses data is held in the store alone (store mode)');
  const root = ctx.root;
  const cfg = loadConfig(root) || {};
  const call = { call: ctx.serviceCall };
  const line = cfg.tranche_branch || 'main';
  const remote = git(['ls-remote', '--heads', 'origin', `refs/heads/${line}`], { cwd: root, allowFail: true });
  const tip = remote.code === 0 ? remote.stdout.split(/\s/)[0] : '';
  if (!/^[0-9a-f]{40}$/.test(tip)) fail(`the tip of ${line} could not be read`);
  const has = (sha) => git(['cat-file', '-e', `${sha}^{commit}`], { cwd: root, allowFail: true }).code === 0;
  if (!has(tip)) git(['fetch', '-q', 'origin', `refs/heads/${line}`], { cwd: root, allowFail: true });
  if (!has(tip)) fail(`the tip of ${line} (${tip.slice(0, 10)}) could not be fetched`);
  const named = typeof a.modules === 'string' ? a.modules.split(',').map((x) => x.trim()).filter(Boolean) : null;
  const tmp = mkdtempSync(join(tmpdir(), 'p4-uses-refresh-'));
  const sent = []; const same = []; const left = []; const none = [];
  let before = 0; let after = 0;
  try {
    const tree = loadTree(writeOut(root, tip, tmp));
    const all = tree.modules.map((m) => m.id);
    const unknown = (named || []).filter((m) => !all.includes(m));
    if (unknown.length) fail(`no module is named ${unknown.join(', ')} at ${line}'s tip`);
    const ids = named || all;
    const idx = usesIndexOf(ctx, cfg) || fail('the store\'s uses index could not be read');
    fillFolder(ctx, tree.root, tree.cfg, ids, { current: true }, { all: true });
    const read = readAllUses(tree, ids, tip, join(tmp, 'uses-read'));
    for (const m of ids) {
      let held;
      try { held = storeSet(cfg, call, m); } catch (e) { throw notRecorded(`the uses set of ${m} (its set in the store could not be read)`, e); }
      if (!held || held.none) { none.push(m); continue; }
      const at = held.entry?.commit;
      if (/^[0-9a-f]{40}$/.test(at || '')) {
        if (!has(at)) git(['fetch', '-q', 'origin', at], { cwd: root, allowFail: true });
        if (!has(at) || git(['merge-base', '--is-ancestor', at, tip], { cwd: root, allowFail: true }).code !== 0) { left.push(m); continue; }
      }
      const data = read.get(m);
      if (held.head?.values?.cleared === true) data.cleared = true;
      const set = branchSet(m, { branch: null, commit: tip, data, held, pending: idx.pending?.[m], store: true });
      if (set.unchanged) { same.push(m); continue; }
      before += held.ids.length; after += set.rows;
      if (!a['dry-run']) sendSet(ctx, cfg, set, `the uses set of ${m} at ${tip.slice(0, 10)}`, sent.length ? `${sent.length} module(s) refreshed` : null);
      sent.push(m);
      ctx.log(`${a['dry-run'] ? 'would send' : 'sent'} ${m}: ${held.ids.length} rows held, ${set.rows} in its new set${set.delta ? ' (as a change)' : ' (whole)'}`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  ctx.log(`uses refresh at ${line} ${tip.slice(0, 10)}: ${sent.length} ${a['dry-run'] ? 'to send' : 'sent'} (${before} rows held, ${after} after), ${same.length} held already as read${left.length ? `, ${left.length} left for a merge newer than the tip (${left.join(', ')})` : ''}${none.length ? `, ${none.length} with no current set (${none.join(', ')})` : ''}`);
  return 0;
}
