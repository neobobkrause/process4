// This machine's cache of the places that name no one module (usescache.mjs; notify's narrow read, usesread.mjs anyPlaces):
// with it cold, warm, warm with a set replaced since, and with an entry spoiled, notify's sides hold the very files they hold
// without it, and the notice over them is the same, byte for byte; an entry that does not read back as written is a miss,
// never an error; the folder stays within its bound; two writers of one entry leave one whole entry.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { notice } from '../lib/notice/notice.mjs';
import { changedFacts } from '../lib/notice/notices.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { storeSides } from '../lib/usesread.mjs';
import { anyPlace, usesCache } from '../lib/usescache.mjs';
import { branchSet } from '../lib/usesstore.mjs';
import { readUses, usesPath } from '../lib/usesfile.mjs';
import { usesData } from '../lib/usescmd.mjs';
import { usesRows } from '../../service/src/usesrows.mjs';
import { buildTrees, listChanges, readChange } from './notice-replay.mjs';
import { PR, cfgRoot, storeOf } from './notify-reads-proof.mjs';
import { memoryStore } from './usesservice.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'p4-uses-cache-'));
const cfg = { state: { url: 'https://svc.example', product: 'proof' } };

// One recorded change with places that name no one module put into its later modules; `run(extra)` reads its sides through
// storeSides (the narrow way) and the notice over them: { files (each side's uses files, by name, as text), told, reads }.
function setup(id = listChanges('planned')[2]) {
  const change = readChange('planned', id);
  const { base, before, after } = buildTrees(change);
  const tb = loadTree(before), ta = loadTree(after);
  const ids = tb.modules.map((m) => m.id);
  const files = Object.fromEntries(ids.map((m) => [m, readUses(before, m, { cfg: tb.cfg })]).filter(([, d]) => d));
  const later = ids.slice(ids.indexOf(change.provider) + 1).filter((m) => files[m]);
  for (const [i, m] of later.entries()) {
    files[m] = { ...files[m], outside: [...(files[m].outside ?? []), { rule: 'R1', file: `src/any-${i}.mjs`, line: 5, mayRefer: ['*'] }, { rule: 'R6', file: `src/own-${i}.mjs`, line: 6, mayRefer: ['^'] }, { rule: 'R6', file: `src/none-${i}.mjs`, line: 7 }] };
  }
  const replaced = { [change.provider]: usesData(ta, change.provider, 'b'.repeat(40)) };
  const svc = storeOf(memoryStore, files, replaced);
  const usesOf = (dir, t) => Object.fromEntries(ids.map((m) => path.join(dir, usesPath(t.cfg, m))).filter((f) => fs.existsSync(f)).map((f) => [path.basename(f), fs.readFileSync(f, 'utf8')]));
  const run = (extra = {}) => {
    const from = svc.reads.length;
    const ctx = { root: cfgRoot, serviceCall: svc.call, log: () => {}, ...extra };
    const side = (dir, s) => ({ dir, tree: loadTree(dir), at: { pr: PR, side: s } });
    const target = storeSides(ctx, [side(before, 'before'), side(after, 'after')], [change.provider], { facts: () => [changedFacts(loadTree(before), loadTree(after), { module: change.provider, conversion: false })] });
    const r = notice(loadTree(before), loadTree(after), change.provider, { usesOnly: target.only, usesHeld: target.held });
    const reads = svc.reads.slice(from);
    return { target, files: JSON.stringify([usesOf(before, tb), usesOf(after, ta)]), told: JSON.stringify(r.told), changed: JSON.stringify(r.changed), reads,
      any: reads.filter((x) => /^GET \/uses\/rows/.test(x) && /^[*^,]+$/.test(new URLSearchParams(x.split('?')[1]).get('names'))).length,
      sets: reads.filter((x) => /^GET \/uses\/module/.test(x) && !/[?&](pr|limit)=/.test(x)).length };
  };
  return { change, svc, files, later, run, done: () => fs.rmSync(base, { recursive: true, force: true }) };
}
const same = (a, b, what) => { assert.equal(a.files, b.files, `${what}: the sides' uses files`); assert.equal(a.told, b.told, `${what}: who is told and why`); assert.equal(a.changed, b.changed, `${what}: the changed items`); };

test('cold, then warm: the same files and the same notice as with no cache; warm, the places that name no one module are not asked of the store', () => {
  const s = setup();
  const dir = tmp();
  try {
    const off = s.run();
    assert.ok(off.target.narrow && off.any > 0 && JSON.parse(off.told).length > 0, 'the narrow way, with the question across every module, and someone told');
    // cold, many sets lacking: the question across every module, as before, and each module's answer kept
    const cold = s.run({ usesCacheDir: dir, usesCacheReadRows: 0 });
    same(cold, off, 'cold');
    assert.equal(cold.any, off.any);
    const entries = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    assert.equal(entries.length, Object.keys(s.files).length, 'an entry for each module\'s current set, those with no such place too');
    const warm = s.run({ usesCacheDir: dir });
    same(warm, off, 'warm');
    assert.equal(warm.any, 0, 'not asked');
    assert.equal(warm.sets, 0, 'no set read for it');
    assert.ok(warm.reads.length < off.reads.length);
    // cold with few sets lacking: each lacking module's current set read whole, its places picked here as the store picks them
    fs.rmSync(dir, { recursive: true, force: true });
    const few = s.run({ usesCacheDir: dir });
    same(few, off, 'cold, set by set');
    assert.equal(few.any, 0);
    assert.ok(few.sets > 0);
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort(), entries.sort(), 'the same entries either way');
    for (const f of entries) assert.ok(fs.readFileSync(path.join(dir, f), 'utf8').length > 0);
  } finally { s.done(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an entry is the store\'s own answer for that set: the question across every module, and a set read whole, keep the same rows', () => {
  const s = setup();
  const a = tmp(), b = tmp();
  try {
    s.run({ usesCacheDir: a, usesCacheReadRows: 0 });
    s.run({ usesCacheDir: b });
    const names = fs.readdirSync(a).filter((f) => f.endsWith('.json')).sort();
    assert.ok(names.length > 3);
    for (const f of names) assert.equal(fs.readFileSync(path.join(b, f), 'utf8'), fs.readFileSync(path.join(a, f), 'utf8'), f);
    // and each is what the module's file holds of such places
    const m = s.later[0];
    const set = names.find((f) => f.startsWith(`${m}.`)).split('.')[1];
    // (in the store's order of rows, which is its slices', not the file's)
    assert.deepEqual(usesCache({ usesCacheDir: a }, cfg).get(m, set).sort((x, y) => x.i - y.i), usesRows(s.files[m]).rows.filter(anyPlace));
    assert.equal(usesRows(s.files[m]).rows.filter(anyPlace).length, 3);
  } finally { s.done(); fs.rmSync(a, { recursive: true, force: true }); fs.rmSync(b, { recursive: true, force: true }); }
});

test('warm, and a module\'s set replaced since: only that set is read again, and the notice is the one read with no cache', () => {
  const s = setup();
  const dir = tmp();
  try {
    s.run({ usesCacheDir: dir });
    // a later merge makes another set of a later module current: its places differ
    const m = s.later[1];
    const data = { ...s.files[m], outside: [...s.files[m].outside, { rule: 'R1', file: 'src/new-place.mjs', line: 9, mayRefer: ['*'] }] };
    for (const e of branchSet(m, { branch: null, commit: 'c'.repeat(40), data, store: true }).events) s.svc.call(null, '/p/proof/events', { method: 'POST', body: e });
    const off = s.run();
    const warm = s.run({ usesCacheDir: dir });
    same(warm, off, 'warm, a set replaced');
    assert.ok(warm.files.includes('src/new-place.mjs'), 'the new set\'s place is read');
    assert.equal(warm.any, 0);
    assert.equal(warm.sets, 1, 'one question, for the one set lacking');
    assert.equal(fs.readdirSync(dir).filter((f) => f.startsWith(`${m}.`)).length, 1, 'the entry of the set replaced is gone');
  } finally { s.done(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an entry that does not read back as written is a miss, not an error: cut short, changed, empty, not JSON, of another set', () => {
  const s = setup();
  const dir = tmp();
  try {
    const off = s.run();
    s.run({ usesCacheDir: dir });
    const m = s.later[0];
    const f = path.join(dir, fs.readdirSync(dir).find((x) => x.startsWith(`${m}.`)));
    const good = fs.readFileSync(f, 'utf8');
    const spoil = [
      ['cut short', good.slice(0, good.length - 20)],
      ['a row changed', good.replace('"line":5', '"line":6')],
      ['empty', ''],
      ['not JSON', 'not an entry\n[]'],
      ['its first line alone', good.slice(0, good.indexOf('\n'))],
      ['another set\'s entry under its name', good.replace(/"set":"[0-9a-f]+"/, '"set":"0123456789abcdef"')],
    ];
    for (const [what, text] of spoil) {
      assert.notEqual(text, good, what);
      fs.writeFileSync(f, text);
      const got = s.run({ usesCacheDir: dir });
      same(got, off, what);
      assert.equal(got.sets, 1, `${what}: that one set is read from the store`);
      assert.equal(fs.readFileSync(f, 'utf8'), good, `${what}: the entry is written again, whole`);
    }
    // a folder that cannot be written (a file stands where it should be): nothing kept, the store asked, the same notice
    const blocked = path.join(dir, 'a-file');
    fs.writeFileSync(blocked, 'x');
    same(s.run({ usesCacheDir: path.join(blocked, 'under') }), off, 'a folder that cannot be made');
  } finally { s.done(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('entries: whole or none, one a module, within the bound, and none kept for a handed transport or with P4_USES_CACHE=off', () => {
  const dir = tmp();
  try {
    const rows = (n) => Array.from({ length: n }, (_, i) => ({ k: 'outside', i, v: { rule: 'R1', file: `src/f${i}.mjs`, line: i, mayRefer: ['*'] } }));
    const c = usesCache({ usesCacheDir: dir }, cfg);
    assert.equal(c.get('orders', 'aaaaaaaaaaaa'), null);
    c.put('orders', 'aaaaaaaaaaaa', rows(3));
    assert.deepEqual(c.get('orders', 'aaaaaaaaaaaa'), rows(3));
    assert.deepEqual(c.said, { hits: 1, misses: 1, written: 1 });
    // a second writer of the same entry (a notify and a sweep at once): each writes under its own name and renames
    const d = usesCache({ usesCacheDir: dir }, cfg);
    d.put('orders', 'aaaaaaaaaaaa', rows(3));
    assert.deepEqual(c.get('orders', 'aaaaaaaaaaaa'), rows(3));
    assert.deepEqual(fs.readdirSync(dir), ['orders.aaaaaaaaaaaa.json'], 'one entry, no name of a writer\'s own left');
    // a writer that died half way leaves only a name of its own, which is no entry, and goes after an hour
    const stray = path.join(dir, 'orders.bbbbbbbbbbbb.999.abcdef.tmp');
    fs.writeFileSync(stray, '{"form":1');
    assert.equal(c.get('orders', 'bbbbbbbbbbbb'), null);
    fs.utimesSync(stray, new Date(Date.now() - 2 * 3600000), new Date(Date.now() - 2 * 3600000));
    // the module's next set: the entry of the one before goes
    c.put('orders', 'bbbbbbbbbbbb', rows(4));
    assert.deepEqual(fs.readdirSync(dir), ['orders.bbbbbbbbbbbb.json']);
    assert.equal(c.get('orders', 'aaaaaaaaaaaa'), null);
    // names that are no module's or set's are not kept (no path is made of them)
    c.put('../x', 'aaaaaaaaaaaa', rows(1));
    c.put('orders', '../../x', rows(1));
    assert.deepEqual(fs.readdirSync(dir), ['orders.bbbbbbbbbbbb.json']);
    // the bound: beyond it the entries read longest ago go
    const size = fs.statSync(path.join(dir, 'orders.bbbbbbbbbbbb.json')).size;
    const small = usesCache({ usesCacheDir: dir, usesCacheMax: Math.round(size * 2.5) }, cfg);
    const old = new Date(Date.now() - 60000);
    fs.utimesSync(path.join(dir, 'orders.bbbbbbbbbbbb.json'), old, old);
    small.put('dates', 'cccccccccccc', rows(4));
    small.put('money', 'dddddddddddd', rows(4));
    assert.deepEqual(fs.readdirSync(dir).sort(), ['dates.cccccccccccc.json', 'money.dddddddddddd.json'], 'the one read longest ago went');
    assert.ok(fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0) <= size * 2.5);
    // none kept where the store is a transport handed to the command and no folder is named, nor where it is turned off
    assert.equal(usesCache({ serviceCall: () => ({}) }, cfg), null);
    process.env.P4_USES_CACHE = 'off';
    try { assert.equal(usesCache({ usesCacheDir: dir }, cfg), null); } finally { delete process.env.P4_USES_CACHE; }
    // a product's own folder stands beside the pacer's file
    const own = usesCache({ paceFile: path.join(dir, 'p4-writes.json') }, cfg);
    assert.equal(own.dir, path.join(dir, 'p4-uses-cache', 'proof'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
