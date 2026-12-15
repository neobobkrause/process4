// Replays the recorded changes of the notice's proof (build text 1, section 6), converted to the Process4 forms in
// fixtures/notice-proof/: the product, and each change as an overlay of the files it writes (proof: proof/trees.mjs).
// As the store's merge step works it out (the design of 14 December 2026, section 3): the changed parts of the modules the
// change's files belong to, read from the code before and after (mergeread.mjs mergeChanges, the rule of requirement 24),
// then who is told from those parts and every module's uses rows alone (service/src/store/told.mjs), no code at hand. Each
// module's uses are read for the product before the change by the tool's own reader (usescmd.mjs, through usesfiles.mjs), as
// the store's current rows would hold them; a merge rewrites no other module's rows. A change's `meaning` ({ item, line })
// stands for the items ARCH names in the work it placed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { changedItems } from '../lib/notice/notice.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { check } from '../lib/notice/check.mjs';
import { makeProgram, whileFilesStay } from '../lib/notice/ts.mjs';
import { meansSideOf } from '../lib/notice/means.mjs';
import { interfaceRecord } from '../lib/notice/iface.mjs';
import { mergeChanges } from '../lib/mergeread.mjs';
import { usesPath } from '../lib/usesfile.mjs';
import { ifaceRows, useRows } from '../../service/src/store/rows.mjs';
import { told as toldOf } from '../../service/src/store/told.mjs';
import { ifaceDiffOf } from '../../service/src/store/uses.mjs';
import { memoryLookup } from './told-lookup.mjs';
import { usesText, writeAllUses } from './usesfiles.mjs';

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

/** Each module's uses file, written into the product before the change and, the same, into the product after it; answers them by module. */
function writeUses(before, after) {
  const key = digestOf(before);
  if (!usesCache.has(key)) usesCache.set(key, writeAllUses(before));
  else for (const [m, data] of Object.entries(usesCache.get(key))) fs.writeFileSync(path.join(before, usesPath(loadTree(before).cfg, m)), usesText(data));
  const cfg = loadTree(after).cfg;
  for (const [m, data] of Object.entries(usesCache.get(key))) fs.writeFileSync(path.join(after, usesPath(cfg, m)), usesText(data));
  return usesCache.get(key);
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
  const uses = writeUses(before, after);
  return { base, before, after, uses };
}

/** The files that differ between two products written out, as the repository writes their paths (uses files aside). */
export function filesDiffering(a, b) {
  const list = (dir, rel = '', out = new Map()) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) list(dir, r, out); else if (!r.endsWith('.uses.json')) out.set(r, fs.readFileSync(path.join(dir, r)));
    }
    return out;
  };
  const x = list(a), y = list(b);
  return [...new Set([...x.keys(), ...y.keys()])].filter((f) => !x.has(f) || !y.has(f) || !x.get(f).equals(y.get(f))).sort();
}

/** A told module's reason, briefly: the provider, its item and the part reached, and the one line saying what changed. */
export const brief = (t) => (t.part === 'files' ? `${t.provider}: its files changed` : `${[t.provider, t.item, t.part].filter(Boolean).join(' ')}: ${t.text}`);

/**
 * The tool's answer to one change: who is told and, briefly, why (the changed parts, made JSON and read back, against every
 * module's uses rows); the changed parts; whose check refuses after it; the items the provider's interface rows before and
 * after differ in, as the store's preflight compares them (`records`, uses.mjs ifaceDiffOf, items already offered); and the
 * items the code's means find changed (`means`).
 * @param o.named false to leave out the items the change's `meaning` names (ARCH's placed work)
 */
export function answer(change, { named = true } = {}) {
  const { base, before, after, uses } = buildTrees(change);
  try {
    const B = loadTree(before), A = loadTree(after);
    const declared = { module: change.provider, named: named ? (change.meaning ?? []) : [] };
    const changed = whileFilesStay(() => mergeChanges(B, A, filesDiffering(before, after), { declared }));
    const sent = JSON.parse(JSON.stringify(changed.map(({ module, files, items }) => ({ module, files, items }))));
    const rows = Object.entries(uses).flatMap(([m, data]) => useRows(m, data).map((r) => ({ module: m, line: '', ...r })));
    const t0 = performance.now();
    const tells = toldOf(sent, memoryLookup(rows));
    const ms = performance.now() - t0;
    const told = {};
    for (const t of tells) (told[t.module] ??= []).push(brief(t));
    for (const u of Object.keys(told)) told[u] = [...new Set(told[u])];
    const sorted = Object.fromEntries(Object.keys(told).sort().map((u) => [u, told[u]]));
    // the provider's interface rows on each side, from the means the changed parts were worked out with
    const record = (t) => (meansSideOf(t, change.provider) ? ifaceRows(change.provider, interfaceRecord(meansSideOf(t, change.provider), change.provider)) : null);
    const rb = record(B), ra = record(A);
    const offered = new Set((rb ?? []).map((r) => r.item));
    const records = rb && ra ? [...new Set(ifaceDiffOf(rb, ra).filter((d) => offered.has(d.item)).map((d) => d.item))].sort() : null;
    const means = whileFilesStay(() => changedItems(B, A, change.provider).changed.filter((c) => c.found === 'means').map((c) => c.item));
    const tree = loadTree(after);
    const order = tree.modules.map((m) => m.id);
    const fresh = { program: makeProgram(tree.allFiles) };
    const refuses = order.slice(order.indexOf(change.provider)).filter((m) => check(tree, m, { analysis: fresh }).refused);
    return { changed, told: sorted, tells, refuses, records, means, rows: rows.length, ms };
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}
