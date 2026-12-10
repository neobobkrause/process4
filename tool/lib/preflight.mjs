// The preflight at a job's push (the owner's choice A of 9 Dec 2026, "keep interface records and compare at push"; design
// part 2 §10, rule 6): so a job learns, before it is ready, whom its change would tell. It compares the job's module's
// interface record at the head with the tranche tip's, and says which items change and which later modules' uses name them.
// It prints only: nothing is recorded but the tip's record where the store held none, and nothing is refused (the owner's
// rule 2: no new gate); notify decides who is told, at the merge, from the code on both sides.
//
// The head's record is the one the push's uses reading worked out (usescmd.mjs writeUsesFiles, `keep`). The tip's is the
// store's, where the same means version and reader made it from the same content of the module's files; else both sides are
// worked out afresh from the code (rule 6), and the tip's record is sent to the store for the job's later pushes (a cache:
// one the store does not take is a note). Both sides hold only the module's own facts (notice/iface.mjs), so a provider the
// tranche changed since the branch began is not taken for the job's change.
//
// What it says is the most the change can tell, never less, where the uses data is whole: a part whose written form differs
// counts (notify asks the type checker, which may find two forms the same); a change to stated types alone counts for every
// user of the item (notify tells only a user whose uses no longer type-check); a type error the head's code has and the tip's
// record has not may come from a provider's change since that record was made (the owner's ruling (2), 9 Dec 2026). Places
// outside the standard that name no module, and who a change of meaning alone or a new item tells, are left to notify and said so.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { loadConfig, loadModules } from './config.mjs';
import { loadTree } from './notice/model.mjs';
import { meansSideOf, moduleMeans } from './notice/means.mjs';
import { decodeRecord, encodeRecord, interfaceRecord } from './notice/iface.mjs';
import { compareItem, matches, memberChanges, onlyAcceptsMore, reaches } from './notice/notice.mjs';
import { moduleDigests, readRecord, sendRecord } from './ifacestore.mjs';
import { storeMode } from './usesread.mjs';
import { storeRowsNaming } from './usesstore.mjs';
import { readUses } from './usesfile.mjs';
import { rowNames, usesRows } from '../../service/src/usesrows.mjs';
import { writeOut } from './notify.mjs';
import { base as serviceBase } from './stateservice.mjs';

/** The most names a line of the preflight lists; the rest are counted. */
export const SHOWN = 10;
const cut = (xs, n = SHOWN) => `${xs.slice(0, n).join(', ')}${xs.length > n ? ` and ${xs.length - n} more` : ''}`;

/** Items as both sides are compared: written as a record and read back, so that both are alike in every way but their facts. */
const asRecord = (items) => decodeRecord(encodeRecord(items));

/** The record of `module` at `commit`, worked out from the code there (a product written out), or null where it has no such module. */
function recordFromCode(root, commit, module) {
  const tmp = mkdtempSync(join(tmpdir(), 'p4-preflight-'));
  try {
    const tree = loadTree(writeOut(root, commit, tmp));
    if (!tree.byId.has(module)) return null;
    moduleMeans(tree, module);
    return interfaceRecord(meansSideOf(tree, module), module);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * The items that differ between two records: [{ item, words, why?, kind?, members?, handle? }] (a removed item's words are
 * `removed`), and the items new on the head. The comparison is notify's own (notice.mjs compareItem, memberChanges).
 */
export function compareRecords(before, after) {
  const changed = [];
  const added = [];
  for (const item of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const b = before[item], a = after[item];
    if (!a) { changed.push({ item, words: ['removed'] }); continue; }
    if (!b) { added.push(item); continue; }
    const c = compareItem(b, a);
    if (!c) continue;
    const members = memberChanges(b, a);
    const h = /^([^.#]+)\.(.+)$/.exec(item);
    changed.push({ item, words: c.parts, why: c.why, ...(c.inPlace ? { inPlace: true } : {}), kind: a.kind, ...(members ? { members } : {}), ...(h && after[h[1]]?.kind === 'handle kind' ? { handle: h[1] } : {}) });
  }
  return { changed, added };
}

/**
 * Who the changed items would tell, at most, from the later modules' uses rows that name `module` ([{ module, row }], as the
 * store keeps them): { byItem: user -> [items], any: user -> [why] (told of any change to the module's files), wild: users
 * with a place outside the standard that names no module }. Where every changed item only accepts more, in place (`acceptsMoreOnly`
 * says so), no place outside the standard, save one that reads the module's files by path or starts its program, and no
 * order fault is among them, as notify tells none (notice.mjs onlyAcceptsMore; the owner's decision of 10 Dec 2026).
 */
export function wouldTell(module, changed, rows) {
  const byItem = new Map(), any = new Map(), wild = new Set();
  const add = (m, u, x) => { if (!m.has(u)) m.set(u, new Set()); m.get(u).add(x); };
  const acceptsMoreOnly = changed.length > 0 && changed.every((c) => onlyAcceptsMore(c));
  for (const { module: u, row } of rows) {
    const v = row?.v;
    if (u === module || !v) continue;
    if (row.k === 'outside') {
      const may = Array.isArray(v.mayRefer) ? v.mayRefer : null;
      if (acceptsMoreOnly && !['S5', 'S6'].includes(v.rule)) continue;
      if (may?.includes(module)) add(any, u, `a place outside the standard (${v.rule})`);
      else if (!may || may.some((x) => x === '*' || x === '^')) wild.add(u);
      continue;
    }
    if (row.k === 'order-fault') { if (!acceptsMoreOnly) add(any, u, 'an order fault'); continue; }
    if (row.k === 'mock' && v.provider === module) add(any, u, `a test that replaces ${v.item}`);
    if (!['use', 'mock', 'copy'].includes(row.k) || typeof v.item !== 'string') continue;
    for (const c of changed) {
      const direct = v.provider === module && (matches(c.item, v.item) || (c.handle && v.item === c.handle && (v.value ?? 'whole') !== 'none'));
      const via = v.route?.via === module && typeof v.route.item === 'string' && matches(c.item, v.route.item);
      if (!direct && !via) continue;
      if (c.members && direct && matches(c.item, v.item) && !reaches({ item: c.item, kind: c.kind, members: c.members }, v)) continue;
      add(byItem, u, c.item);
    }
  }
  const list = (m) => new Map([...m].map(([u, s]) => [u, [...s].sort()]));
  return { byItem: list(byItem), any: list(any), wild: [...wild].sort(), acceptsMoreOnly };
}

/** The later modules' uses rows that name `module`: from the store (store mode), else from the uses files at `tip`. */
function rowsNaming(ctx, cfg, module, tip) {
  if (storeMode(ctx)) return storeRowsNaming(cfg, { call: ctx.serviceCall }, [module], { kinds: ['use', 'mock', 'copy', 'order-fault', 'outside'] });
  const tipCfg = loadConfig(ctx.root, tip) || cfg;
  const out = [];
  for (const e of loadModules(ctx.root, tipCfg, tip)) {
    if (e.name === module) continue;
    const data = readUses(ctx.root, e.name, { cfg: tipCfg, ref: tip });
    if (!data || typeof data !== 'object') continue;
    for (const row of usesRows(data).rows) if (rowNames(row).some((n) => n.name === module)) out.push({ module: e.name, row });
  }
  return out;
}

/**
 * The preflight of a job's push of `module`: `kept` is what writeUsesFiles kept ({ tip, base, head, record? }). Prints what it
 * finds; answers it ({ changed, added, tell, source, ms }) for the tests. Never throws for what it cannot read: it says so.
 * A conversion's merge tells no one (the owner's decision, 26 Nov 2026), so its push compares nothing; where its pull
 * request declares a change of meaning (`declared`), it says that no user is told of it.
 */
export function preflight(ctx, module, kept, { conversion = false, declared = [] } = {}) {
  const t0 = performance.now();
  if (conversion) {
    ctx.log(`pre-flight of ${module}: this is ${module}'s conversion, whose merge tells no one`);
    // `declared`: the changes of meaning its pull request declares ([{ item }]). A conversion declares none by design, so
    // no notice carries them: the job is told so, and reports them to ARCH.
    if (declared.length) ctx.log(`pre-flight of ${module}: its pull request declares a change of meaning of ${declared.map((x) => x.item).join(', ')}: no user is told of it by notice, as a conversion's merge tells no one. Report it to ARCH, who places it.`);
    return null;
  }
  const root = ctx.root;
  const { tip, base, head } = kept ?? {};
  if (!tip || !head) { ctx.log(`pre-flight of ${module}: the tranche branch's newest commit could not be read; nothing compared`); return null; }
  const cfg = loadConfig(root, head) || {};
  const tranche = cfg.tranche_branch || 'the tranche branch';
  // whether the branch changes any file of the module (its tests too) against where it began: if not, its merge changes none
  const memo = new Map();
  const digest = (c, tests) => {
    if (!c) return null;
    const k = `${c}|${tests}`;
    if (!memo.has(k)) memo.set(k, moduleDigests(root, c, [module], { tests }).get(module));
    return memo.get(k);
  };
  const all = (c) => digest(c, true);
  if (base && all(base) === all(head)) {
    ctx.log(`pre-flight of ${module}: this branch changes none of ${module}'s files; its merge tells no one of ${module}`);
    return { changed: [], added: [], tell: null, source: 'unchanged', ms: performance.now() - t0 };
  }
  const own = (c) => digest(c, false);
  const atTip = own(tip);
  if (!atTip) { ctx.log(`pre-flight of ${module}: ${module} is new to ${tranche}: its items are new, and its merge tells no one of them`); return { changed: [], added: [], tell: null, source: 'new', ms: performance.now() - t0 }; }
  // the tip's side: the store's record where the same version made it from the same files, else worked out from the code
  let source = 'the store';
  let before = readRecord(ctx, cfg, module, atTip);
  if (before?.error) { ctx.log(`note: the store could not be asked for ${module}'s interface record (${before.error}); worked out from the code`); before = null; }
  if (!before) {
    source = 'the code';
    const items = recordFromCode(root, tip, module);
    if (!items) { ctx.log(`pre-flight of ${module}: ${module} is new to ${tranche}: its merge tells no one of its items`); return null; }
    if (serviceBase(cfg).url) sendRecord(ctx, cfg, { module, digest: atTip, commit: tip, items });
    before = asRecord(items);
  }
  // the head's side: the push's own reading, else (rule 6) worked out from the code here too
  const after = asRecord(kept.record ?? recordFromCode(root, head, module) ?? {});
  const { changed, added } = compareRecords(before, after);
  let rows = [];
  let unread = null;
  try { rows = rowsNaming(ctx, cfg, module, tip); } catch (e) { unread = String(e?.message || e).slice(0, 200); }
  const tell = wouldTell(module, changed, rows);
  const ms = performance.now() - t0;
  const L = [`pre-flight of ${module} against ${tranche} at ${tip.slice(0, 10)} (${(ms / 1000).toFixed(2)} s; the tip's side from ${source}): what its merge would tell, at most; notify decides at the merge, and nothing is refused`];
  if (base && own(base) !== atTip) L.push(`  note: ${tranche} has changed ${module}'s code since this branch began; what follows may show that change too (p4 test merges it in)`);
  if (unread) L.push(`  note: the later modules' uses could not be read (${unread}); who would be told is not said`);
  if (!changed.length) L.push(`  no item of ${module} changes`);
  for (const c of changed.slice(0, SHOWN)) {
    const label = c.words.includes('type error in its code') ? ' (a type error may come from a provider\'s change, not this branch\'s)' : '';
    L.push(`  ${c.item}: ${c.words.join(', ')}${c.members ? ` (members ${cut(['added', 'removed', 'changed', 'optional'].flatMap((k) => (c.members[k] ?? []).map((x) => `${x} ${k}`)), 6)})` : ''}${label}`);
  }
  if (changed.length > SHOWN) L.push(`  and ${changed.length - SHOWN} more changed item(s)`);
  if (added.length) L.push(`  new: ${cut(added)} (a new item tells no one, unless notify finds it changes what a used name resolves to)`);
  const users = [...tell.byItem.keys()];
  if (users.length) {
    L.push(`  would tell, by the items they use (${users.length}): ${cut(users.map((u) => `${u} (${cut(tell.byItem.get(u), 3)})`))}`);
    if (changed.some((c) => c.words.every((w) => ['accepts more', 'cannot stand in', 'hands back differently', 'may now be missing'].includes(w)))) {
      L.push('  a change to stated types alone tells only a user whose uses no longer type-check against them (notify asks the type checker)');
    }
  } else if (changed.length) L.push('  no later module\'s uses name a changed item');
  const anyUsers = [...tell.any.keys()];
  if (anyUsers.length) L.push(`  told of any change to ${module}'s files (${anyUsers.length}): ${cut(anyUsers.map((u) => `${u} (${cut(tell.any.get(u), 3)})`))}`);
  if (tell.acceptsMoreOnly) L.push('  a change that only widens the kinds of what is already accepted tells no place outside the standard and no order fault (one reading its files by path or starting its program still hears); a change of meaning the pull request declares tells them still');
  if (tell.wild.length) L.push(`  ${tell.wild.length} module(s) with a place outside the standard that names no module (${cut(tell.wild, 5)}): notify decides whether they hear it`);
  for (const l of L) ctx.log(l);
  return { changed, added, tell, source, ms };
}

/** The preflight of a push, its every failure a note (it prints only: rule 2). */
export function preflightSafe(ctx, module, kept, o = {}) {
  try {
    return preflight(ctx, module, kept, o);
  } catch (e) {
    ctx.log(`note: the pre-flight of ${module} could not be made (${String(e?.message || e).split('\n')[0].slice(0, 200)}); the push stands`);
    return null;
  }
}
