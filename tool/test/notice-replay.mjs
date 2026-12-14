// Replays the recorded changes of the notice's proof (build text 1, section 6), converted to the Process4 forms in
// fixtures/notice-proof/: the product, and each change as an overlay of the files it writes (proof: proof/trees.mjs).
// Each module's uses file is written for the product before the change by the tool's own writer (usescmd.mjs, through
// usesfiles.mjs), as each module's last job would have left it; a merge rewrites no other module's uses file, so the product after the
// change holds the same ones. A change's `meaning` ({ item, line }) stands for the items ARCH names in the work it placed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { changedItems, notice } from '../lib/notice/notice.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { check } from '../lib/notice/check.mjs';
import { makeProgram } from '../lib/notice/ts.mjs';
import { meansSideOf } from '../lib/notice/means.mjs';
import { decodeRecord, encodeRecord, interfaceRecord } from '../lib/notice/iface.mjs';
import { compareRecords } from '../lib/preflight.mjs';
import { usesPath, usesText } from '../lib/usesfile.mjs';
import { writeAllUses } from './usesfiles.mjs';

export const FIXTURE = new URL('./fixtures/notice-proof/', import.meta.url).pathname;
export const SERIES = ['planned', 'adversarial', 'adversarial-independent', 'round3-independent', 'round4-independent',
  'round5-independent', 'round6-independent', 'round7-independent', 'round8-independent'];

// (`fixture`: another product with its changes in the same form, the converted proof of process/research/precision-26nov/)
export function readChange(series, id, fixture = FIXTURE) {
  const dir = path.join(fixture, 'changes', series, id);
  return { ...JSON.parse(fs.readFileSync(path.join(dir, 'change.json'), 'utf8')), id, series, dir, fixture };
}

export const listChanges = (series, fixture = FIXTURE) => fs.readdirSync(path.join(fixture, 'changes', series), { withFileTypes: true })
  .filter((e) => e.isDirectory()).map((e) => e.name).sort();

export const allChanges = (fixture = FIXTURE) => SERIES.flatMap((s) => listChanges(s, fixture).map((id) => readChange(s, id, fixture)));

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
}

function applyChange(change, dir) {
  const files = path.join(change.dir, 'files');
  if (fs.existsSync(files)) copyDir(files, dir);
  for (const d of change.delete ?? []) fs.rmSync(path.join(dir, d), { force: true });
}

/** Every file of a folder and its text, for the cache of uses files. */
function digestOf(dir) {
  const h = crypto.createHash('sha256');
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r); else if (!r.endsWith('.uses.json')) h.update(r).update('\0').update(fs.readFileSync(path.join(dir, r))).update('\0');
    }
  };
  walk('');
  return h.digest('hex');
}
const usesCache = new Map();

/** Each module's uses file, written into the product before the change and, the same, into the product after it. */
function writeUses(before, after) {
  const key = digestOf(before);
  if (!usesCache.has(key)) usesCache.set(key, writeAllUses(before));
  else for (const [m, data] of Object.entries(usesCache.get(key))) fs.writeFileSync(path.join(before, usesPath(loadTree(before).cfg, m)), usesText(data));
  const cfg = loadTree(after).cfg;
  for (const [m, data] of Object.entries(usesCache.get(key))) fs.writeFileSync(path.join(after, usesPath(cfg, m)), usesText(data));
}

/** The product before and after one change, in a fresh folder under `base`. */
export function buildTrees(change, base = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-proof-'))) {
  const before = path.join(base, 'before'), after = path.join(base, 'after');
  const fixture = change.fixture ?? FIXTURE;
  copyDir(path.join(fixture, 'product'), before);
  for (const pre of change.before ?? []) {
    const [s, i] = pre.includes('/') ? pre.split('/') : [change.series, pre];
    applyChange(readChange(s, i, fixture), before);
  }
  copyDir(before, after);
  applyChange(change, after);
  writeUses(before, after);
  return { base, before, after };
}

/** A told module's reason, briefly: provider, item and words, and how it was found where not by its means; or provider and why, for a reason with no item. */
export const brief = (r) => (r.item ? `${r.module} ${r.item}: ${r.changes.join(', ')}${[r.found, ...(r.namedBy ?? [])].some((f) => f !== 'means') ? ` (${[r.found, ...(r.namedBy ?? [])].join(', ')})` : ''}`
  : `${r.module}: ${r.outside ? 'a place outside the standard' : r.orderFault ? 'an order fault' : 'no uses file'}`);

/**
 * The tool's answer to one change: who is told and, briefly, why; the changed items' words; whose check refuses after it; and
 * the items the provider's interface records before and after differ in (`records`, the preflight's comparison: iface.mjs).
 * @param o.named false to leave out the items the change's `meaning` names (ARCH's placed work)
 */
export function answer(change, { named = true } = {}) {
  const { base, before, after } = buildTrees(change);
  try {
    const B = loadTree(before), A = loadTree(after);
    const n = notice(B, A, change.provider, { named: named ? (change.meaning ?? []).map((x) => ({ found: 'named', ...x })) : [] });
    // the provider's records, from the means the notice worked out on each side
    const record = (t) => (meansSideOf(t, change.provider) ? decodeRecord(encodeRecord(interfaceRecord(meansSideOf(t, change.provider), change.provider))) : null);
    const rb = record(B), ra = record(A);
    const told = {};
    for (const t of n.told) told[t.user] = [...new Set(t.reasons.map(brief))];
    const tree = loadTree(after);
    const order = tree.modules.map((m) => m.id);
    const fresh = { program: makeProgram(tree.allFiles) };
    const refuses = order.slice(order.indexOf(change.provider)).filter((m) => check(tree, m, { analysis: fresh }).refused);
    return {
      changed: n.changed.map((c) => `${c.module} ${c.item}: ${c.changes.join(', ')}${c.tells ? '' : ' (tells no one)'}`),
      told,
      refuses,
      notice: n,
      records: rb && ra ? compareRecords(rb, ra).changed.map((c) => c.item) : null,
    };
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

/**
 * Who one change tells as a store product's merge works it out (notify.mjs pushChanges, then mergeNotices with `stored`): the
 * provider's changed items worked out at the push, from the code, kept as the store keeps them (as JSON); then the notice from
 * them and the module lists and uses files alone, no code at hand. Answers { told, ms } (ms: the notice's own time).
 */
export function answerStored(change) {
  const { base, before, after } = buildTrees(change);
  try {
    const named = (change.meaning ?? []).map((x) => ({ found: 'named', ...x }));
    const changed = JSON.parse(JSON.stringify(changedItems(loadTree(before), loadTree(after), change.provider, { named })));
    const lists = (dir) => {
      const out = `${dir}-lists`;
      const cfg = loadTree(dir).cfg;
      fs.mkdirSync(out, { recursive: true });
      fs.copyFileSync(path.join(dir, 'process.json'), path.join(out, 'process.json'));
      fs.cpSync(path.join(dir, cfg.process_folder), path.join(out, cfg.process_folder), { recursive: true });
      return loadTree(out);
    };
    const B = lists(before), A = lists(after);
    const t0 = performance.now();
    const n = notice(B, A, change.provider, { changed });
    const ms = performance.now() - t0;
    const told = {};
    for (const t of n.told) told[t.user] = [...new Set(t.reasons.map(brief))];
    return { told, ms };
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}
