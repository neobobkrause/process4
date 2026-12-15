// The commands that read a product's code in the checkout, and nothing else (build text 1b, commands 10, 18 and 28):
// `listing`, `check` and `uses`. They load the language reader (TypeScript, the tool's one dependency) when they run; they read neither the
// store nor GitHub.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadTree } from '../notice/model.mjs';
import { loadReader, readerVersion } from '../notice/ts.mjs';
import { moduleMeans } from '../notice/means.mjs';
import { LINE_MAX, cutLine, describe } from '../notice/notice.mjs';
import { check } from '../notice/check.mjs';
import { ANY, readReferences } from '../notice/refs.mjs';
import { writeOut } from '../mergeread.mjs';
import { folderReader } from '../usesfile.mjs';
import { fail, git } from '../util.mjs';

const MODULE = /^[a-z0-9-]+$/;

/** A commit's id, or a plain failure naming what was given. */
function commitOf(root, at) {
  const r = git(['rev-parse', '--verify', '-q', `${at}^{commit}`], { cwd: root, allowFail: true });
  return r.code === 0 ? r.stdout.trim() : fail(`${at} is not a commit here`);
}

/** The language reader the config names, when it is not the one loaded. */
function readerNote(ctx, tree) {
  const want = tree.cfg.language_reader;
  if (want?.version && want.version !== readerVersion()) ctx.log(`note: process.json names ${want.name ?? 'typescript'} ${want.version}; this copy of the tool reads with TypeScript ${readerVersion()}`);
}

// A listing in build text 2b, section 6's printed form: each item, its stated kinds and bounds, and the rest of its means.
// A printed part longer than this is cut, its length said (notice.mjs cutLine): a product's expanded forms can pass the
// language's longest string when joined (civicsmith's `actions`, 9 Dec: "Invalid string length"), and no reader reads a line
// that long. The listing's own data is unchanged.
export const LISTING_LINE_MAX = LINE_MAX;

/** The listing as lines, each part cut at LISTING_LINE_MAX characters. */
export function listingLines(l) {
  const L = [`Listing of ${l.module}${l.hasInterfaceComments ? '' : ' (no interface comments)'}`];
  for (const [name, e] of Object.entries(l.entries)) {
    L.push(`  ${e.kind} ${name}   [${e.where}]`);
    if (e.accepts) L.push(`      accepts: ${e.accepts}`);
    if (e.handsBack) L.push(`      hands back: ${e.handsBack}`);
    if (e.value !== undefined) L.push(`      value: ${e.value}`);
    if (e.message) L.push(`      a message on: ${e.message}`);
    for (const b of e.bounds ?? []) L.push(`      bound: ${b}`);
    if (e.optional) L.push('      may be missing');
    if (e.throws) L.push(`      errors that can leave it: ${e.throws.join(', ')}`);
    if (e.instances) L.push(`      hands back or builds: ${e.instances.join(', ')}`);
    if (e.needsThis) L.push('      needs its object as this');
    if (e.writesArguments) L.push(`      writes into: ${e.writesArguments.join(', ')}`);
    if (e.channels) L.push(`      channels, settings and files: ${e.channels.join('; ')}`);
    if (e.program) L.push(`      the program it starts: ${e.program.join('; ')}`);
  }
  return L.map(cutLine);
}

/** The listing in build text 2b, section 6's printed form, as one text. */
export const listingText = (l) => listingLines(l).join('\n');

/** One module's listing in a product folder: each item's means (notice/means.mjs). */
export function listingOf(tree, moduleId) {
  loadReader();
  if (!tree.byId.has(moduleId)) fail(`no module is named ${moduleId}`);
  const m = moduleMeans(tree, moduleId);
  return { module: moduleId, hasInterfaceComments: m.listing.hasInterfaceComments, entries: Object.fromEntries(Object.entries(m.items).map(([k, e]) => [k, { ...describe(e), where: e.where }])) };
}

/** listing <module> [--at <commit>]: reads only; writes nothing to GitHub. */
export function listingCmd(ctx, moduleId, a = {}) {
  if (!MODULE.test(moduleId || '')) fail('name the module');
  const sha = commitOf(ctx.root, typeof a.at === 'string' ? a.at : 'HEAD');
  const base = mkdtempSync(join(tmpdir(), 'p4-read-'));
  try {
    const tree = loadTree(writeOut(ctx.root, sha, base));
    readerNote(ctx, tree);
    for (const line of listingLines(listingOf(tree, moduleId))) ctx.log(line); // line by line: never one string past the language's limit
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
  return 0;
}

/**
 * check <module> [--files <list>] (requirement 1): inside the module's tests, each disagreement of a structured comment with
 * its code, and of the code with a provider's stated interface, and each use of a module not before this one in the order.
 * The module's uses are read from its code in the checkout (notice/refs.mjs readReferences, as a push reads them), not
 * from the store. Exit 1 if any part disagrees.
 */
export function checkCmd(ctx, moduleId, a = {}) {
  if (!MODULE.test(moduleId || '')) fail('name the module');
  const files = a.files === undefined ? null : [].concat(a.files).flatMap((x) => (x === true ? fail('say --files <list>') : String(x).split(/[,\s]+/))).filter(Boolean);
  loadReader();
  const tree = loadTree(ctx.root);
  if (!tree.byId.has(moduleId)) fail(`no module is named ${moduleId}`);
  readerNote(ctx, tree);
  const own = readReferences(tree, moduleId, { read: folderReader(tree.root, tree.cfg) });
  const read = (m) => (m === moduleId ? { providers: own.providers, orderFaults: own.orderFaults } : null);
  const r = check(tree, moduleId, { files, read });
  ctx.log(`Check of ${moduleId}: ${r.refused ? `${r.refusals.length} disagreement(s)` : 'no disagreement found'}`);
  for (const x of r.refusals) ctx.log(`  ${x.at} ${x.kind}: ${x.text}`);
  for (const x of r.cannotTell) ctx.log(`  cannot tell, not refused: ${x.at} ${x.why}`);
  if (r.refused) fail(`${r.refusals.length} disagreement(s) in ${moduleId}`);
  return 0;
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

/**
 * uses <module> (build text 1b, command 28): reads the module's code and tests in the checkout, as a push reads them
 * (notice/refs.mjs readReferences), and prints what a conversion's first step lists (build text 2c): every reference in
 * standard form, every place outside the standard with its rule and the modules it may refer to, the order faults, the
 * copies, the candidate restated facts, what the conversion needs from a provider first. Writes nothing: the store's uses
 * rows are written by push, test and merge.
 */
export function usesCmd(ctx, moduleId) {
  if (!MODULE.test(moduleId || '')) fail('name the module');
  loadReader();
  const tree = loadTree(ctx.root);
  if (!tree.byId.has(moduleId)) fail(`no module is named ${moduleId}`);
  readerNote(ctx, tree);
  const r = readReferences(tree, moduleId, { read: folderReader(tree.root, tree.cfg) });
  ctx.log(printedUses({ ...r, takesIn: moduleMeans(tree, moduleId).takesIn }));
  ctx.log(`read from the code in the checkout; nothing written (push sends the uses rows to the store)`);
  return 0;
}

export const commands = {
  listing: (ctx, a) => listingCmd(ctx, a._[0], a),
  check: (ctx, a) => checkCmd(ctx, a._[0], a),
  uses: (ctx, a) => usesCmd(ctx, a._[0]),
};
