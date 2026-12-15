// Replays the recorded changes of the notice's proof (build text 1, section 6), converted to the Process4 forms in
// fixtures/notice-proof/: the product, and each change as an overlay of the files it writes (proof: proof/trees.mjs).
// What it replays, and what not: for each change, the changed parts of the modules the change's files belong to, read from
// the code before and after (mergeread.mjs mergeChanges, the rule of requirement 24); then the store's own merge step
// (service/src/store/merge.mjs mergeStep, POST /merge, on workerd through Miniflare), which finds who is told inside the step
// by told.mjs over the store's SQL lookup of its uses table (uses.mjs lookup), and writes the notice rows read back here. Each
// module's uses rows are those of the product before the change, read by the tool's own reader (notice/refs.mjs
// readReferences, through usesfiles.mjs), loaded as the fill loads them; a merge rewrites no other module's rows. The merge
// replayed is that of a job on the change's provider, in a store whose every module is converted, under the default
// purpose (which sends notices): of the step's filters (merge.mjs, part 2) it applies the job's own module told of nothing,
// a provider's own rows telling it nothing, and a whole-module notice, in place of part rows, for any other module whose
// files the change touched; it does not apply a module not yet converted told of nothing (the proof's product is not
// converted: there the step would tell no one), nor a conversion's merge, a drop, or a purpose that sends no notices, which
// write no notice rows. A change's `meaning` ({ item, line }) stands for the items ARCH names in the work it placed.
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
import { ifaceRows, useRows } from '../../service/src/store/rows.mjs';
import { ifaceDiffOf } from '../../service/src/store/uses.mjs';
import { usesData } from './usesfiles.mjs';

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

/** Every file of a folder and its text, for the cache of uses data. */
function digestOf(dir) {
  const h = crypto.createHash('sha256');
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r); else h.update(r).update('\0').update(fs.readFileSync(path.join(dir, r))).update('\0');
    }
  };
  walk('');
  return h.digest('hex');
}
const usesCache = new Map();

/** Each module's uses data, as the reader reads it from the product before the change; answers it by module. */
function usesBefore(before) {
  const key = digestOf(before);
  if (!usesCache.has(key)) { const tree = loadTree(before); usesCache.set(key, Object.fromEntries(tree.modules.map((m) => [m.id, usesData(tree, m.id)]))); }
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
  return { base, before, after, uses: usesBefore(before) };
}

/** The files that differ between two products written out, as the repository writes their paths. */
export function filesDiffering(a, b) {
  const list = (dir, rel = '', out = new Map()) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) list(dir, r, out); else out.set(r, fs.readFileSync(path.join(dir, r)));
    }
    return out;
  };
  const x = list(a), y = list(b);
  return [...new Set([...x.keys(), ...y.keys()])].filter((f) => !x.has(f) || !y.has(f) || !x.get(f).equals(y.get(f))).sort();
}

/**
 * A notice row's reason, briefly: the provider, its item and the part reached, and the one line saying what changed; a
 * whole-module notice as such.
 */
export const brief = (n) => (!n.provider ? 'the whole module: its files changed' : n.part === 'files' ? `${n.provider}: its files changed` : `${[n.provider, n.item, n.part].filter(Boolean).join(' ')}: ${n.what}`);

let replayed = 0;
/**
 * Who the store's merge step tells of one change (above): a store of its own in `store` (service/test/store-local.mjs), filled
 * with every module's uses rows before the change, each module converted and a job open on the provider, the full round the
 * fill begins passed by one check session; then the merge of that job, its changed parts as sent; then the notice rows that
 * merge wrote. Answers { module: [brief reason] }, sorted.
 */
async function toldByStore(store, change, uses, sent) {
  const p = `proof-${process.pid}-${++replayed}`;
  const order = Object.keys(uses);
  for (const m of order) await store.post(p, '/fill/rows', { module: m, uses: { put: useRows(m, uses[m]) } });
  await store.post(p, '/fill', { commit: 'before', modules: order.map((name, place) => ({ name, place, converted: true })), jobs: [{ pr: '1', module: change.provider, kind: 'ordinary' }] });
  await store.post(p, '/session', { id: 'settler', role: 'check' });
  for (;;) {
    const t = await store.post(p, '/check/take', { session: 'settler' });
    if (!t.module) break;
    await store.post(p, '/check/result', { session: 'settler', module: t.module, pass: true, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  }
  const { count } = await store.post(p, '/merge', { commit: 'after', compared: 'before', pr: '1', changed: sent });
  // the merge's own notice rows, at its count (the provider's job keeps the fill's whole-module row, which no check takes)
  const told = {};
  for (const m of (await store.get(p, '/modules')).modules) {
    const rows = m.notices.filter((n) => n.count === count);
    if (rows.length) told[m.name] = [...new Set(rows.map(brief))].sort();
  }
  return Object.fromEntries(Object.keys(told).sort().map((u) => [u, told[u]]));
}

/**
 * The tool's answer to one change: who the store's merge step tells and, briefly, why (the changed parts, made JSON and read
 * back, against every module's uses rows in the store: toldByStore); the changed parts; whose check refuses after it; the
 * items the provider's interface rows before and after differ in, as the store's preflight compares them (`records`, uses.mjs
 * ifaceDiffOf, which leaves out a pure addition); and the items the code's means find changed (`means`).
 * @param store the store on workerd (service/test/store-local.mjs startStore)
 * @param o.named false to leave out the items the change's `meaning` names (ARCH's placed work)
 */
export async function answer(store, change, { named = true } = {}) {
  const { base, before, after, uses } = buildTrees(change);
  try {
    const B = loadTree(before), A = loadTree(after);
    const declared = { module: change.provider, named: named ? (change.meaning ?? []) : [] };
    const changed = whileFilesStay(() => mergeChanges(B, A, filesDiffering(before, after), { declared }));
    const sent = JSON.parse(JSON.stringify(changed.map(({ module, files, items }) => ({ module, files, items }))));
    const told = await toldByStore(store, change, uses, sent);
    // the provider's interface rows on each side, from the means the changed parts were worked out with
    const record = (t) => (meansSideOf(t, change.provider) ? ifaceRows(change.provider, interfaceRecord(meansSideOf(t, change.provider), change.provider)) : null);
    const rb = record(B), ra = record(A);
    const records = rb && ra ? [...new Set(ifaceDiffOf(rb, ra).map((d) => d.item))].sort() : null;
    const means = whileFilesStay(() => changedItems(B, A, change.provider).changed.filter((c) => c.found === 'means').map((c) => c.item));
    const tree = loadTree(after);
    const order = tree.modules.map((m) => m.id);
    const fresh = { program: makeProgram(tree.allFiles) };
    const refuses = order.slice(order.indexOf(change.provider)).filter((m) => check(tree, m, { analysis: fresh }).refused);
    return { changed, told, refuses, records, means };
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}
