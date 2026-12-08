#!/usr/bin/env node
// The bulk notification test (PROCESS #75, 8 Dec 2026, for the owner's question: what the uses data must hold so that a
// notice is neither sent without need nor missed). It replays the product's own history: every merge into the tranche
// branch, made by a real job with its real code, through today's tool. Nothing is generated or made up.
//
// For each merge, in the order they were made:
//   - the uses data of every module, written by today's tool from the module's code as its own last change left it (a
//     module's uses are worked out again only where its own files changed, as the tool does at a push); a module the
//     tool cannot read is recorded as such, never dropped;
//   - who today's tool tells, and why, with the merge's job block and declarations read from its pull request as `notify`
//     reads them (a conversion tells no one; a module whose conversion had not merged is told nothing);
//   - the same with the uses data cut (no test-case names, no takes-in or package rows), and with two filters (a place
//     outside the standard tells only where its file imports a changed item, or a module re-exporting it; an order
//     fault tells only where it names a changed item);
//   - the ground truth: every later module type-checked before and after the merge (a new type error in its files is a
//     break), and the tests of every module the merge could reach (told, type-broken, or reachable from the changed
//     module through its declared uses or a place outside the standard) run after the merge, and before it where they fail
//     after; a failure counts only where it fails twice after and passes before.
//
//   node bulk.mjs --product <the product's checkout, at the tranche tip> --out <folder> [--tool <a Process4 tool/>]
//        [--since <commit>] [--shard i/n] [--only <merge sha>,...] [--no-tests] [--test-timeout 600] [--plan] [--all]
// Only a merge that changed a provider's public files can change an interface, so only those are replayed unless --all;
// --plan lists them and estimates the run first, in minutes, reading nothing but git.
//   node bulk.mjs --report <out>
// Read-only on the product: commits are written out into a folder of the test's own; GitHub is only read (one call for
// each merged pull request's comments). Resumable: a merge already in <out>/cases.jsonl is skipped. A shard takes one
// contiguous run of the merges, so its uses data stays warm; each shard works out every module's uses once at its start.
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : dflt; };
const flag = (name) => { const i = args.indexOf(name); if (i >= 0) { args.splice(i, 1); return true; } return false; };
function fail(why) { process.stderr.write(`bulk: ${why}\n`); process.exit(2); }

const REPORT = opt('--report');
if (REPORT) { const { report } = await import(pathToFileURL(path.join(HERE, 'report.mjs')).href); report(REPORT); process.exit(0); }

const PRODUCT = path.resolve(opt('--product') ?? fail('--product <checkout> is required'));
const OUT = path.resolve(opt('--out') ?? fail('--out <folder> is required'));
const TOOL = path.resolve(opt('--tool', path.join(HERE, '..', '..', '..', 'tool')));
const SINCE = opt('--since');
const SHARD = opt('--shard');
const ONLY = opt('--only')?.split(',');
const TESTS = !flag('--no-tests');
const TEST_TIMEOUT = Number(opt('--test-timeout', 600)) * 1000;
const OFFLINE = flag('--offline'); // the tool's own trial only: no GitHub, every merge read as an ordinary job
const PLAN = flag('--plan'); // minutes: lists the merges and which can change an interface, writes <out>/plan.json, runs nothing
const ALL = flag('--all'); // every merge, not only those that changed a provider's public files

const load = (rel) => import(pathToFileURL(path.join(TOOL, rel)).href);
const { notice } = await load('lib/notice/notice.mjs');
const { loadTree } = await load('lib/notice/model.mjs');
const { usesData } = await load('lib/usescmd.mjs');
const tsm = await load('lib/notice/ts.mjs');
const uf = await load('lib/usesfile.mjs');
const gh = await load('lib/github.mjs');
const round = await load('lib/round.mjs');
tsm.loadReader();
const ts = tsm.ts;

fs.mkdirSync(OUT, { recursive: true });
const CASES = path.join(OUT, 'cases.jsonl');
const done = new Set(fs.existsSync(CASES) ? fs.readFileSync(CASES, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).id) : []);
const log = (s) => process.stderr.write(`${new Date().toISOString().slice(11, 19)} ${s}\n`);
const git = (a) => execFileSync('git', a, { cwd: PRODUCT, encoding: 'utf8', maxBuffer: 1 << 30 }).trim();
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-bulk-'));
process.on('exit', () => { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch {} });

// ---- writing a commit out, with the product's installed packages beside it (for its tests) -------------------------
let nmDirs = null;
function nodeModulesDirs() {
  if (nmDirs) return nmDirs;
  nmDirs = [];
  const walk = (rel, depth) => {
    for (const e of fs.readdirSync(path.join(PRODUCT, rel), { withFileTypes: true })) {
      if (!e.isDirectory() || e.name === '.git') continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.name === 'node_modules') nmDirs.push(r); else if (depth < 2) walk(r, depth + 1);
    }
  };
  walk('', 0);
  return nmDirs;
}
function writeOut(sha, name) {
  const dir = path.join(WORK, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  // piped, never held in memory: a product's commit can be larger than a buffer
  const r = spawnSync('sh', ['-c', 'git -C "$1" archive --format=tar "$2" | tar -x -C "$3"', 'sh', PRODUCT, sha, dir], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`writing out ${sha}: ${r.stderr}`);
  for (const nm of nodeModulesDirs()) {
    const to = path.join(dir, nm);
    if (!fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.symlinkSync(path.join(PRODUCT, nm), to); }
  }
  return dir;
}

// ---- the uses data: today's tool, each module worked out again only where its own files changed ---------------------
const usesCache = new Map(); // module -> { digest, data, error }
function digestOf(tree, m) {
  const h = crypto.createHash('sha256');
  for (const f of m.files) h.update(path.relative(tree.root, f)).update('\0').update(fs.readFileSync(f)).update('\0');
  return h.digest('hex');
}
/** Writes today's uses data for every module of `tree` into its folder (cut, where asked); returns the modules worked out again and those the tool could not read. */
function writeUses(tree, cut = false) {
  const again = [], unread = [];
  tsm.whileFilesStay(() => {
    for (const m of tree.modules) {
      const d = digestOf(tree, m);
      let c = usesCache.get(m.id);
      if (!c || c.digest !== d) {
        try { c = { digest: d, data: usesData(tree, m.id, 'test'), error: null }; } catch (e) { c = { digest: d, data: null, error: `${e.message}`.slice(0, 300) }; }
        usesCache.set(m.id, c);
        again.push(m.id);
      }
      const p = path.join(tree.root, uf.usesPath(tree.cfg, m.id));
      if (c.error || !c.data) { fs.rmSync(p, { force: true }); if (c.error) unread.push(m.id); continue; }
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, uf.usesText(cut ? cutData(c.data) : c.data));
    }
  });
  return { again, unread };
}
/** The uses data cut: no test-case names, no takes-in or package rows. */
function cutData(d) {
  d = JSON.parse(JSON.stringify(d));
  for (const u of d.uses ?? []) for (const w of u.where ?? []) delete w.test;
  for (const o of d.outside ?? []) delete o.tests;
  if (d.takesIn) d.takesIn = [];
  if (d.packages) d.packages = [];
  return d;
}

// ---- what a merged pull request says: its job block (kind, named meanings), its declarations -------------------------
const slug = (() => {
  try { const u = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: PRODUCT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); const m = /github\.com[:/](.+?)(\.git)?$/.exec(u) || /\/git\/(.+?)(\.git)?$/.exec(u); return m ? m[1] : null; } catch { return null; }
})();
const PRS = path.join(OUT, 'pull-requests.json');
const prCache = fs.existsSync(PRS) ? JSON.parse(fs.readFileSync(PRS, 'utf8')) : {};
function prFacts(n, branch) {
  const module = round.JOB.exec(branch ?? '')?.[1] ?? null;
  if (OFFLINE || !n) return { kind: null, module, named: [], sameAs: [], read: false };
  if (prCache[n]) return prCache[n];
  const comments = gh.github.comments(slug, n);
  const job = round.jobBlockOf(comments)?.data ?? null;
  const declared = comments.map((c) => gh.parseBlock(c.body, round.MEANING_MARK)?.data).find(Boolean);
  const mod = module ?? job?.module ?? null;
  const facts = {
    kind: job?.kind ?? null, module: mod, read: true,
    named: [...round.meaningsOf(job?.meaning).map((x) => ({ ...x, module: mod, found: 'named' })), ...round.meaningsOf(declared?.meaning).map((x) => ({ ...x, module: mod, found: 'declared' }))],
    sameAs: (Array.isArray(declared?.same) ? declared.same : []).filter((x) => x && typeof x.item === 'string').map((x) => ({ item: x.item, why: String(x.why ?? ''), module: mod })),
  };
  prCache[n] = facts;
  fs.writeFileSync(PRS, `${JSON.stringify(prCache)}\n`);
  return facts;
}

// ---- reach, filters ---------------------------------------------------------------------------------------------------
/** Who a module can reach: later modules declaring it, and later modules whose places outside the standard may refer to it. */
function reachMap(tree) {
  const reach = new Map(tree.modules.map((m) => [m.id, { declared: new Set(), outside: new Set() }]));
  const cache = new Map();
  for (const m of tree.modules) {
    const u = usesCache.get(m.id)?.data;
    if (!u) continue;
    for (const p of new Set([...(u.providers ?? []), ...(u.uses ?? []).map((x) => x.provider)])) reach.get(p)?.declared.add(m.id);
    let trans = null;
    for (const o of u.outside ?? []) {
      for (const r of uf.placeMayRefer(o)) {
        if (r === '*') { for (const e of tree.modules) if (e.index < m.index) reach.get(e.id).outside.add(m.id); }
        else if (r === uf.PROVIDERS) { trans ??= uf.transitiveReach(tree, m, cache).reach; for (const p of trans) reach.get(p)?.outside.add(m.id); }
        else reach.get(r)?.outside.add(m.id);
      }
    }
  }
  return reach;
}
const reasonKind = (r) => (r.outside ? 'outside' : r.orderFault ? 'order fault' : r.noUsesFile ? 'no uses file' : r.mock ? 'mock' : r.found ?? 'means');
const toldOf = (n) => Object.fromEntries((n.told ?? []).map((t) => [t.user, t.reasons.map((r) => ({ kind: reasonKind(r), module: r.module, item: r.item ?? null, changes: r.changes ?? [], place: r.outside ?? r.orderFault ?? null }))]));
function filterTold(tolds, keep) {
  const out = {};
  for (const [u, rs] of Object.entries(tolds)) { const k = rs.filter((r) => keep(r, u)); if (k.length) out[u] = k; }
  return out;
}
/** Filter A: a place outside the standard tells only where its file imports a changed item of the module (or all of it), from it or a module re-exporting it, or has an import the tool cannot read. */
function importFilter(tree, tolds, changedBy) {
  const resolver = uf.makeResolver(tree);
  const re = new Map();
  const reExportsOf = (m) => { if (!re.has(m)) { const mod = tree.byId.get(m); re.set(m, mod ? uf.reExportsOf(tree, mod, usesCache.get(m)?.data ?? null) : new Set()); } return re.get(m); };
  return filterTold(tolds, (r) => {
    if (r.kind !== 'outside') return true;
    const file = String(r.place).split(' ').slice(1).join(' ').replace(/:\d*$/, '');
    let text;
    try { text = fs.readFileSync(path.join(tree.root, file), 'utf8'); } catch { return true; }
    const { specs, cannot } = uf.importsOf(text);
    if (cannot.length) return true;
    const items = new Set((changedBy.get(r.module) ?? []).map((i) => String(i).split(/[.#]/)[0]));
    for (const s of specs) {
      const to = resolver.resolve(s.spec, path.join(tree.root, file));
      const m = to ? tree.moduleOfFile(to) : null;
      if (!m || (m !== r.module && !reExportsOf(m).has(r.module))) continue;
      const stmt = s.text.replace(/^\s*import\s+type\s+/, 'import ');
      if (/\*\s+as\b|^\s*import\s+[\w$]+\s*(,|from)|^\s*export\s+\*/.test(stmt)) return true;
      const names = (stmt.match(/\{([^}]*)\}/)?.[1] ?? '').split(',').map((x) => x.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, '')).filter(Boolean);
      if (!names.length || names.some((x) => items.has(x))) return true;
    }
    return false;
  });
}
/** Filter B: an order fault tells only where it names a changed item (or names no item). */
function faultItemFilter(tolds, changedBy) {
  return filterTold(tolds, (r, user) => {
    if (r.kind !== 'order fault') return true;
    const faults = (usesCache.get(user)?.data?.orderFaults ?? []).filter((f) => typeof f === 'object' && (f.provider === r.module || f.module === r.module));
    if (!faults.length || faults.some((f) => !f.item)) return true;
    const items = new Set((changedBy.get(r.module) ?? []).map((i) => String(i).split(/[.#]/)[0]));
    return faults.some((f) => items.has(String(f.item).split(/[.#]/)[0]));
  });
}

// ---- the ground truth -------------------------------------------------------------------------------------------------
const programFor = (tree, old) => ({ program: tsm.makeStandardProgram(tree.allFiles, old?.program), errors: new Map() });
function errorsOf(tree, prog, moduleId) {
  const out = new Set();
  for (const f of tree.byId.get(moduleId)?.files ?? []) {
    if (!prog.errors.has(f)) {
      const sf = prog.program.getSourceFile(f);
      const keys = [];
      if (sf) {
        const lines = sf.text.split('\n');
        for (const d of [...prog.program.getSyntacticDiagnostics(sf), ...prog.program.getSemanticDiagnostics(sf)]) {
          if (d.category !== ts.DiagnosticCategory.Error) continue;
          const line = d.start === undefined ? 0 : sf.getLineAndCharacterOfPosition(d.start).line + 1;
          keys.push(`${path.relative(tree.root, f)}|TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}|${(lines[line - 1] ?? '').trim()}`);
        }
      }
      prog.errors.set(f, keys);
    }
    for (const k of prog.errors.get(f)) out.add(k);
  }
  return out;
}
function runTests(dir, tree, moduleId) {
  const m = tree.byId.get(moduleId);
  if (!m?.tests.length) return null;
  const [cmd, ...a] = String(tree.cfg.test_command ?? 'node --test').split(/\s+/).filter(Boolean);
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/TOKEN|KEY|SECRET/.test(k) || k === 'NODE_TEST_CONTEXT') delete env[k];
  const t0 = Date.now();
  const r = spawnSync(cmd, [...a, ...m.tests], { cwd: dir, env, encoding: 'utf8', timeout: TEST_TIMEOUT, maxBuffer: 1 << 28 });
  return { ok: r.status === 0, timedOut: r.error?.code === 'ETIMEDOUT', ms: Date.now() - t0 };
}

// ---- the merges -------------------------------------------------------------------------------------------------------
const tip = git(['rev-parse', 'HEAD']);
const range = SINCE ? [`${SINCE}..HEAD`] : ['HEAD'];
const merges = git(['log', '--first-parent', '--merges', '--format=%H%x09%P%x09%s', ...range]).split('\n').filter(Boolean).reverse()
  .map((l) => { const [sha, parents, subject] = l.split('\t'); const m = /Merge pull request #(\d+) from [^/\s]+\/(\S+)/.exec(subject ?? ''); return { sha, first: parents.split(' ')[0], subject, pr: m ? Number(m[1]) : null, branch: m ? m[2] : null }; });
// Which merges can change an interface: those changing a public file (the module list's `public` entries) of a module.
const publicChanged = (m) => {
  const files = git(['diff', '--name-only', '--no-renames', m.first, m.sha]).split('\n').filter(Boolean);
  let order = null;
  try { order = JSON.parse(git(['show', `${m.sha}:process.json`])); } catch {}
  const folder = order?.process_folder ?? 'process/';
  const mods = new Map();
  for (const f of files) { if (f.startsWith(`${folder}modules/`) && f.endsWith('.json') && !f.endsWith('.uses.json') && !f.endsWith('.copies.json')) mods.set('(module list)', true); }
  return { files, moduleListChanged: mods.size > 0, folder };
};
function publicFilesOf(sha, folder) {
  const out = [];
  let names = [];
  try { names = git(['show', `${sha}:${folder}modules/order.txt`]).split('\n').map((x) => x.trim()).filter(Boolean); } catch { return out; }
  for (const n of names) { try { const e = JSON.parse(git(['show', `${sha}:${folder}modules/${n}.json`])); for (const p of e.public ?? []) out.push({ module: n, path: p }); } catch {} }
  return out;
}
const pubCache = new Map();
for (const m of merges) {
  const { files, moduleListChanged, folder } = publicChanged(m);
  if (!pubCache.has(m.first)) pubCache.set(m.first, publicFilesOf(m.first, folder));
  const pub = pubCache.get(m.first);
  m.publicTouched = [...new Set(files.flatMap((f) => pub.filter((p) => f === p.path || f.startsWith(p.path.endsWith('/') ? p.path : `${p.path}/`)).map((p) => p.module)))];
  m.moduleListChanged = moduleListChanged;
  m.candidate = m.publicTouched.length > 0 || moduleListChanged;
}
if (PLAN) {
  const cand = merges.filter((m) => m.candidate);
  const plan = { product: PRODUCT, tip: git(['rev-parse', 'HEAD']), merges: merges.length, candidates: cand.length, byModule: {}, list: cand.map((m) => ({ sha: m.sha.slice(0, 10), pr: m.pr, branch: m.branch, publicTouched: m.publicTouched, moduleListChanged: m.moduleListChanged })) };
  for (const m of cand) for (const x of m.publicTouched) plan.byModule[x] = (plan.byModule[x] ?? 0) + 1;
  fs.writeFileSync(path.join(OUT, 'plan.json'), `${JSON.stringify(plan, null, 1)}\n`);
  log(`plan: ${merges.length} merges; ${cand.length} changed a provider's public files or the module list (written to ${path.join(OUT, 'plan.json')})`);
  process.exit(0);
}
const [si, sn] = SHARD ? SHARD.split('/').map(Number) : [0, 1];
const lo = Math.floor(si * merges.length / sn), hi = Math.floor((si + 1) * merges.length / sn);
log(`product ${PRODUCT} (${slug ?? 'no GitHub remote'}) at ${tip.slice(0, 10)}; ${merges.length} merges, this shard ${lo}..${hi}; tool ${TOOL}`);

// who may be told: modules whose conversion merged since the last drop, counting this shard's earlier merges too
const converted = new Map(); // module -> index of its conversion's merge
let lastDrop = -1;
const note = (m, i, facts) => {
  if (m.branch?.startsWith('drop/')) lastDrop = i;
  if (facts.kind === 'conversion' && facts.module) converted.set(facts.module, i);
};
for (const [i, m] of merges.slice(0, lo).entries()) note(m, i, prFacts(m.pr, m.branch));
const mayTellAt = () => (OFFLINE ? null : [...converted.entries()].filter(([, i]) => i > lastDrop).map(([mod]) => mod));

const gc = () => { if (global.gc) global.gc(); }; // run node with --expose-gc; a no-op otherwise
for (let index = lo; index < hi; index++) {
  const m = merges[index];
  const id = `merge-${m.sha.slice(0, 10)}`;
  const facts = prFacts(m.pr, m.branch);
  if (done.has(id) || (ONLY && !ONLY.some((x) => m.sha.startsWith(x))) || (!ALL && !ONLY && !m.candidate)) { note(m, index, facts); continue; }
  const t0 = Date.now();
  const rec = { id, index, sha: m.sha, pr: m.pr, branch: m.branch, subject: m.subject, kind: facts.kind, prRead: facts.read };
  try {
    const dirB = writeOut(m.first, 'before'), dirA = writeOut(m.sha, 'after');
    const treeB = loadTree(dirB), treeA = loadTree(dirA);
    const files = git(['diff', '--name-only', '--no-renames', m.first, m.sha]).split('\n').filter(Boolean);
    const names = new Set();
    for (const f of files) for (const t of [treeA, treeB]) { const o = t.moduleOfFile(path.join(t.root, f)); if (o) names.add(o); }
    const providers = treeA.modules.map((x) => x.id).filter((x) => names.has(x) && treeB.byId.has(x));
    rec.providers = providers;
    const uB = writeUses(treeB), uA = writeUses(treeA);
    rec.usesWorkedOut = new Set([...uB.again, ...uA.again]).size;
    rec.usesUnread = [...new Set([...uB.unread, ...uA.unread])];
    const reach = reachMap(treeB);
    rec.reach = Object.fromEntries(providers.map((p) => [p, { declared: reach.get(p)?.declared.size ?? 0, outside: reach.get(p)?.outside.size ?? 0 }]));
    const mayTell = mayTellAt();
    rec.mayTell = mayTell ? mayTell.length : null;
    const conversion = facts.kind === 'conversion' ? facts.module : null;
    const told = {}, cut = {}, changed = [];
    const changedBy = new Map();
    const optsFor = (p) => ({ named: facts.named.filter((x) => !x.module || x.module === p), sameAs: facts.sameAs.filter((x) => !x.module || x.module === p), mayTell });
    if (conversion) rec.note = 'a conversion: notify tells no one';
    else if (providers.length) {
      for (const p of providers) {
        let n;
        try { n = notice(treeB, treeA, p, optsFor(p)); } catch (e) { rec.error = `notice ${p}: ${e.message}`.slice(0, 400); continue; }
        for (const ch of n.changed ?? []) { changed.push({ module: ch.module, item: ch.item, changes: ch.changes, tells: !!ch.tells }); if (ch.tells) { if (!changedBy.has(ch.module)) changedBy.set(ch.module, []); changedBy.get(ch.module).push(ch.item); } }
        for (const [u, rs] of Object.entries(toldOf(n))) (told[u] ??= []).push(...rs);
      }
      writeUses(treeB, true); writeUses(treeA, true);
      const tB = loadTree(dirB), tA = loadTree(dirA);
      for (const p of providers) { try { const n = notice(tB, tA, p, optsFor(p)); for (const [u, rs] of Object.entries(toldOf(n))) (cut[u] ??= []).push(...rs); } catch (e) { rec.cutError = `${e.message}`.slice(0, 300); } }
      writeUses(treeB); writeUses(treeA);
    }
    rec.changed = changed;
    rec.told = told;
    rec.toldCut = cut;
    rec.toldImportFilter = importFilter(treeA, told, changedBy);
    rec.toldFaultItemFilter = faultItemFilter(told, changedBy);
    // the strategy: the slim uses data, places outside the standard by import, order faults by item, together
    rec.toldStrategy = importFilter(treeA, faultItemFilter(cut, changedBy), changedBy);
    // the ground truth
    if (providers.length) {
      const first = Math.min(...providers.map((p) => treeA.byId.get(p).index));
      const later = treeA.modules.filter((x) => x.index > first).map((x) => x.id);
      // Hold ONE whole-product TypeScript program at a time: take every later module's errors before the merge, release that
      // program, then build the after-program and diff. No program is carried to the next merge, so memory returns to
      // baseline each merge instead of climbing until it OOMs. Dropping the incremental program reuse changes only speed,
      // not the diagnostics TypeScript reports — so the result is identical, only the run is memory-bounded.
      let pB = programFor(treeB);
      const before = new Map();
      for (const u of later) before.set(u, treeB.byId.has(u) ? [...errorsOf(treeB, pB, u)] : []);
      pB = null; gc();
      const pA = programFor(treeA);
      const typeBroken = {};
      for (const u of later) {
        const was = new Set(before.get(u));
        const fresh = [...errorsOf(treeA, pA, u)].filter((x) => !was.has(x));
        if (fresh.length) typeBroken[u] = fresh.slice(0, 3);
      }
      rec.typeBroken = typeBroken;
      rec.checked = later.length;
      if (TESTS) {
        const cand = new Set([...Object.keys(told), ...Object.keys(typeBroken)]);
        for (const p of providers) for (const u of [...(reach.get(p)?.declared ?? []), ...(reach.get(p)?.outside ?? [])]) cand.add(u);
        const testBroken = {}, testsRun = [];
        let testMs = 0;
        for (const u of [...cand].filter((x) => later.includes(x))) {
          const a = runTests(dirA, treeA, u);
          if (!a) continue;
          testsRun.push(u); testMs += a.ms;
          if (a.ok) continue;
          const b = treeB.byId.has(u) ? runTests(dirB, treeB, u) : { ok: true, ms: 0 };
          testMs += b?.ms ?? 0;
          if (!b?.ok) continue;
          const again = runTests(dirA, treeA, u);
          testMs += again.ms;
          if (!again.ok) testBroken[u] = a.timedOut ? 'times out after the merge' : 'fails after the merge (twice), passes before';
          else rec.flaky = [...(rec.flaky ?? []), u];
        }
        rec.testBroken = testBroken;
        rec.testsRun = testsRun;
        rec.testMs = testMs;
      }
    }
  } catch (e) { rec.error = `${e.message}`.slice(0, 500); }
  note(m, index, facts);
  rec.ms = Date.now() - t0;
  fs.appendFileSync(CASES, `${JSON.stringify(rec)}\n`);
  log(`${index + 1}/${merges.length} ${id} ${m.branch ?? ''}: ${rec.error ? `error ${rec.error}` : `providers ${rec.providers?.join(',') || 'none'}, told ${Object.keys(rec.told ?? {}).length}, broken ${new Set([...Object.keys(rec.typeBroken ?? {}), ...Object.keys(rec.testBroken ?? {})]).size}, uses worked out ${rec.usesWorkedOut}`} (${Math.round(rec.ms / 1000)} s)`);
  gc(); // release this merge's trees, programs and buffers before the next merge
}
log('done');
