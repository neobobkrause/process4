// What a merge changed, read from the merged code itself (the design of 14 December 2026, section 3, "Merge"; requirements
// 23 and 24 of the owner's reference document): the body of the one request the tool sends the store for one merge. Read
// only: nothing is sent, written or kept here, and both commits are written out to a folder that is removed after.
//
// readMerge: for the merge commit `after` and the commit the store's rows describe, `before` (each merge compared between
// its own two commits, never with what a push worked out), the modules whose files differ between the two, and those whose
// entry in the module list changed; for each, the changed parts (notice.mjs changedItems, the rule of requirement 24, read
// from the code of both sides), and its uses rows and interface rows at `after` (service/src/store/rows.mjs); the unmet
// requirements of each module whose requirements file changed, read at `after`; and the module list, where it changed.
// readBranch: one module's rows at a job's head (a push). readAll: every module's rows at one commit (the fill; a version
// move that changes the reading), read in up to four processes, each sharing what it reads of the files; where a reader
// fails, the command fails.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, freemem, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig, loadModules, notYetMet, readAt, requirementsFile } from './config.mjs';
import { loadTree } from './notice/model.mjs';
import { readReferences } from './notice/refs.mjs';
import { meansSideOf, moduleMeans } from './notice/means.mjs';
import { interfaceRecord } from './notice/iface.mjs';
import { changedItems } from './notice/notice.mjs';
import { whileFilesStay } from './notice/ts.mjs';
import { fail, git, run } from './util.mjs';
import { ifaceRows, useRows } from '../../service/src/store/rows.mjs';

const SELF = fileURLToPath(import.meta.url);

/** Writes the product's files at a commit into a fresh folder `base`/<sha> outside the working tree (git archive). */
export function writeOut(root, sha, base) {
  const dir = join(base, sha);
  mkdirSync(dir, { recursive: true });
  const tar = join(base, `${sha}.tar`);
  git(['archive', '--format=tar', '-o', tar, sha], { cwd: root });
  const r = run('tar', ['-xf', tar, '-C', dir]);
  if (r.code !== 0) fail(`could not write out ${sha.slice(0, 10)}: ${r.stderr.trim()}`);
  rmSync(tar, { force: true });
  return dir;
}

/**
 * How many processes read n modules (civicsmith ARCH #28): one for up to 15 modules; otherwise one for each 8 modules, up to
 * four, as the machine's cores and free memory (2 GB a reader) allow.
 */
const readersFor = (n) => Math.max(1, Math.min(4, Math.floor(n / 8), availableParallelism(), Math.floor(freemem() / 2 ** 31)));

/**
 * A module's uses as the reader reads them from the code (notice/refs.mjs readReferences, without the `written` stamp and
 * `takesIn`, which the store does not keep): the lists the rows are made of. No uses file in the product is read (requirement
 * 36: the store holds the uses records, GitHub none).
 */
export function usesOf(tree, moduleId) {
  const r = readReferences(tree, moduleId);
  return {
    module: r.module,
    uses: r.uses,
    outside: r.outside.filter((o) => !o.unknownHost).map(({ rule, file, side, line, mayRefer, waitsOn, tests, item, relabels }) => ({ rule, file, side, line, ...(relabels ? { item, relabels } : {}), mayRefer, waitsOn, tests })),
    orderFaults: r.orderFaults,
    copies: r.copies,
  };
}

/** A module's interface record from the means last worked out for it on this side, or worked out now. */
function recordOf(tree, moduleId) {
  if (!meansSideOf(tree, moduleId)) moduleMeans(tree, moduleId);
  return interfaceRecord(meansSideOf(tree, moduleId), moduleId);
}

/** One module's rows on one side: { uses, interface } (rows.mjs); with `uses` false, its interface rows alone. */
export function rowsOf(tree, moduleId, { uses = true } = {}) {
  return { ...(uses ? { uses: useRows(moduleId, usesOf(tree, moduleId)) } : {}), interface: ifaceRows(moduleId, recordOf(tree, moduleId)) };
}

/**
 * The changed parts of one module's changed items (changedItems' answer), as the store's step reads them (told.mjs): an item
 * changed as a whole is the part ''; one changed member by member names each member a use can reach (rows.mjs, told.mjs);
 * one changed only inside such kinds is 'inside'; a handle kind's method changed is also the handle kind's member. Each
 * part's one line says what changed: what it was and what it is now (compareItem's words), a removal, or the meaning ARCH
 * named or the job declared ("<was>; <is now>"), whole. An item whose every change only asks less of what it took is marked
 * `asksLess`.
 */
export function changedParts(answer) {
  const items = new Map();
  let less = false;
  const add = (item, part, text) => {
    if (!items.has(item)) items.set(item, { parts: [], less: true });
    const it = items.get(item);
    it.less &&= less;
    if (!it.parts.some((p) => p.part === part)) it.parts.push({ part, text });
  };
  for (const c of answer.changed) {
    if (!c.tells) continue;
    // a change that only asks less of what the item took (compareItem's one word `no longer takes a member`: every value it
    // took it still takes, a member dropped), which tells no place outside the standard and no order fault (design part 2,
    // section 7, point 3: "unless it only asks less of what it took")
    less = c.found === 'means' && !c.why && c.changes.length > 0 && c.changes.every((w) => w === 'no longer takes a member');
    // what it was and is now: compareItem's words for a change of its means; ARCH's or the job's line for a meaning
    const said = [c.words, c.why && `meaning changed: ${String(c.why)}`].filter(Boolean).join('; ');
    const words = said || c.changes.join(', ');
    if (c.members) {
      const sep = c.kind === 'class' ? '#' : '.';
      for (const m of c.members.removed) add(c.item, `${sep}${m}`, `member ${m} removed: ${words}`);
      for (const m of c.members.changed) add(c.item, `${sep}${m}`, `member ${m} changed: ${words}`);
      for (const m of c.members.optional) add(c.item, `${sep}${m}`, `member ${m} may now be missing: ${words}`);
      for (const m of c.members.added) add(c.item, `+${m}`, `required member ${m} added: ${words}`);
      for (const m of c.members.through ?? []) add(c.item, `~${m}`, `member ${m} changed only inside kinds that changed member by member: ${words}`);
    } else if (c.through) add(c.item, 'inside', `${words}; only inside ${c.through.join(', ')}`);
    else add(c.item, '', words);
    if (c.handle) add(c.handle.item, `.${c.handle.member}`, `its method ${c.handle.member}: ${words}`);
  }
  return [...items].map(([item, { parts, less: l }]) => ({ item, parts, ...(l ? { asksLess: true } : {}) }));
}

/** The module list's place in a product: its order file and each module's entry. */
const listPaths = (cfg, names) => {
  const dir = requirementsFile(cfg, 'x').slice(0, -'x.md'.length);
  return new Set([`${dir}order.txt`, ...names.map((n) => `${dir}${n}.json`)]);
};

/**
 * The modules of two products written out (`treeB` before, `treeA` after) and the files that differ between them: `all` the
 * modules of either side, in the module list's order; `owners` those whose files differ; `listChanged` those whose entry in
 * the module list changed (its files, tests or interface files, read from both sides' lists).
 */
function changedModules(treeB, treeA, files) {
  const ids = (t) => t.modules.map((m) => m.id);
  const owners = new Set();
  for (const f of files) for (const t of [treeA, treeB]) { const m = t.moduleOfFile(join(t.root, f)); if (m) owners.add(m); }
  const entryOf = (t, m) => (t.byId.has(m) ? JSON.stringify(t.byId.get(m).entry, (k, v) => (k === 'order' ? undefined : v)) : null);
  const all = [...new Set([...ids(treeA), ...ids(treeB)])];
  const listChanged = new Set(all.filter((m) => entryOf(treeA, m) !== entryOf(treeB, m)));
  return { all, owners, listChanged };
}

/**
 * The modules a merge from commit `before` to commit `after` changes, as readMerge finds them (mergeChanges): those whose
 * files differ and those whose entry in the module list changed. No code is read.
 */
export function modulesChanged({ repoDir, before, after }) {
  const base = mkdtempSync(join(tmpdir(), 'p4-modules-'));
  try {
    const treeB = loadTree(writeOut(repoDir, before, base));
    const treeA = loadTree(writeOut(repoDir, after, base));
    const files = git(['diff', '--name-only', '--no-renames', before, after], { cwd: repoDir }).split('\n').filter(Boolean);
    const { all, owners, listChanged } = changedModules(treeB, treeA, files);
    return all.filter((m) => owners.has(m) || listChanged.has(m));
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/**
 * What a merge changed, from two products written out (`treeB` before, `treeA` after) and the files that differ between
 * them (`files`, paths as the repository writes them): the changed modules, each { module, files, listChanged, gone, items }, in
 * the module list's order (modules gone from the list last).
 * @param o.only where given, only these modules are read (a measure; a test)
 * @param o.declared { module, named: [{ item, line, found: 'named' | 'declared' }], same: [{ item, why }], conversion }: what
 *   ARCH named in the work it placed and the job declared (a meaning, a "same"), and whether the merge is that module's
 *   conversion (describing then tells no one); with no module, what ARCH names on its own pull request
 */
export function mergeChanges(treeB, treeA, files, { only = null, declared = null } = {}) {
  const { all, owners, listChanged } = changedModules(treeB, treeA, files);
  const named = declared?.module ? new Set([declared.module]) : new Set();
  const changed = all.filter((m) => (owners.has(m) || listChanged.has(m) || named.has(m)) && (!only || only.includes(m)));
  const out = [];
  for (const m of changed) {
    // a job's declared items are its own module's; ARCH's, named on its own pull request (merge --meaning), name no module
    // and belong to the changed module that offers the item (changedItems)
    const mine = !!declared && (declared.module ? declared.module === m : true);
    const answer = changedItems(treeB, treeA, m, {
      named: mine ? (declared.named ?? []).map((x) => ({ ...(declared.module ? { module: m } : {}), found: 'named', ...x })) : [],
      sameAs: mine ? (declared.same ?? []).map((x) => ({ module: m, ...x })) : [],
      conversion: mine && !!declared.conversion,
    });
    // `files`: its own files differ (requirement 23: the places that read them hear of it); an entry changed alone is not that
    out.push({ module: m, files: owners.has(m), listChanged: listChanged.has(m), gone: !treeA.byId.has(m), items: changedParts(answer) });
  }
  return out;
}

/**
 * The request body for one merge: { before, after, changed: [{ module, files, items }], rows: { module: { uses, interface } }
 * (none for a module gone from the list), requirements: { module: [numbers not yet met] } (each module whose requirements file
 * changed and that is still on the list), moduleList: null or { order, entries } }.
 */
export function readMerge({ repoDir, before, after, modules = null, declared = null }) {
  const base = mkdtempSync(join(tmpdir(), 'p4-merge-'));
  try {
    const treeB = loadTree(writeOut(repoDir, before, base));
    const treeA = loadTree(writeOut(repoDir, after, base));
    const files = git(['diff', '--name-only', '--no-renames', before, after], { cwd: repoDir }).split('\n').filter(Boolean);
    const changed = whileFilesStay(() => mergeChanges(treeB, treeA, files, { only: modules, declared }));
    const rows = {};
    whileFilesStay(() => { for (const c of changed) if (!c.gone) rows[c.module] = rowsOf(treeA, c.module); });
    const cfgA = loadConfig(repoDir, after);
    const namesA = treeA.modules.map((m) => m.id);
    const namesB = treeB.modules.map((m) => m.id);
    const requirements = {};
    for (const m of namesA) {
      const f = requirementsFile(cfgA, m);
      if (files.includes(f)) requirements[m] = notYetMet(readAt(repoDir, f, after));
    }
    const paths = listPaths(cfgA, [...new Set([...namesA, ...namesB])]);
    const moduleList = files.some((f) => paths.has(f))
      ? { order: namesA, entries: Object.fromEntries(loadModules(repoDir, cfgA, after).map(({ order, ...e }) => [e.name, e])) }
      : null;
    return {
      before, after,
      changed: changed.map(({ module, files: f, items }) => ({ module, files: f, items })),
      rows, requirements, moduleList,
    };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/** A job's branch rows at a push: { module, head, uses, interface } of its own module, read from the code at `head`. */
export function readBranch({ repoDir, head, module }) {
  const base = mkdtempSync(join(tmpdir(), 'p4-branch-'));
  try {
    const tree = loadTree(writeOut(repoDir, head, base));
    return { module, head, ...whileFilesStay(() => rowsOf(tree, module)) };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/**
 * Every module's rows at `commit`, for the fill: { commit, rows: { module: { uses, interface } } }; with `uses` false, the
 * interface rows alone (the fill that copies the uses rows from the old store reads none of them from the code). Read in
 * `readers` processes (by default as readersFor allows: up to four), each a share of the modules, one module after another
 * with their programs sharing what they read of the files (whileFilesStay). A reader that fails fails the command.
 */
export function readAll({ repoDir, commit, readers = null, uses = true }) {
  const base = mkdtempSync(join(tmpdir(), 'p4-all-'));
  try {
    const root = writeOut(repoDir, commit, base);
    const tree = loadTree(root);
    const ids = tree.modules.map((m) => m.id);
    const k = Math.max(1, Math.min(readers ?? readersFor(ids.length), ids.length));
    const rows = {};
    if (k === 1) {
      whileFilesStay(() => { for (const id of ids) rows[id] = rowsOf(tree, id, { uses }); });
      return { commit, rows };
    }
    const out = join(base, 'rows');
    mkdirSync(out, { recursive: true });
    const shares = Array.from({ length: k }, (_, i) => ids.filter((_, j) => j % k === i));
    const heap = process.execArgv.filter((a) => /^--(max-old-space-size|stack-size)=/.test(a));
    const r = spawnSync(process.execPath, [...heap, SELF], { input: JSON.stringify({ root, shares, out, uses }), stdio: ['pipe', 'ignore', 'pipe'], maxBuffer: 1 << 26 });
    if (r.status !== 0) fail(`the reading of every module's rows at ${commit.slice(0, 10)} failed: ${String(r.stderr ?? r.error ?? '').trim().split('\n').slice(-3).join(' ')}`);
    for (const id of ids) rows[id] = JSON.parse(readFileSync(join(out, `${id}.json`), 'utf8'));
    return { commit, rows };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/**
 * Each module's rows at `commit`, one module at a time, for the fill: `each(module, { uses, interface })` is called as soon as
 * that module is read, in the list's order, so the caller writes a module's rows before the next is read and never holds
 * every module's. Modules in `skip` (a Set) are not read. With `uses` false, the interface rows alone. One process, the
 * modules' programs sharing what they read of the files (whileFilesStay).
 */
export function eachModule({ repoDir, commit, uses = true, skip = null }, each) {
  const base = mkdtempSync(join(tmpdir(), 'p4-each-'));
  try {
    const tree = loadTree(writeOut(repoDir, commit, base));
    whileFilesStay(() => { for (const m of tree.modules) if (!skip?.has(m.id)) each(m.id, rowsOf(tree, m.id, { uses })); });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

// A reader of readAll: started with { root, shares, out }, it starts one process for each share and waits for them; started
// with { root, share, out }, it reads its share, writing each module's rows whole as <out>/<module>.json (written, then
// renamed), so a reader that fails leaves nothing half written.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const job = JSON.parse(readFileSync(0, 'utf8'));
  if (job.share) {
    const tree = loadTree(job.root);
    whileFilesStay(() => {
      for (const id of job.share) {
        const file = join(job.out, `${id}.json`);
        writeFileSync(`${file}.part`, JSON.stringify(rowsOf(tree, id, { uses: job.uses !== false })));
        renameSync(`${file}.part`, file);
      }
    });
  } else {
    const { spawn } = await import('node:child_process');
    const codes = await Promise.all(job.shares.map((share) => new Promise((done) => {
      const c = spawn(process.execPath, [...process.execArgv, SELF], { stdio: ['pipe', 'ignore', 'inherit'] });
      c.on('error', () => done(1));
      c.on('exit', (code) => done(code ?? 1));
      c.stdin.end(JSON.stringify({ root: job.root, out: job.out, share, uses: job.uses }));
    })));
    process.exitCode = codes.some((c) => c !== 0) ? 1 : 0;
  }
}
