// notify's targeted read (the owner's Decision C; usesstore.mjs selectUses, notice.mjs usesOnly), proved against the notice's
// own proof: for each of the 150 recorded changes, the notice read from the uses of only the modules whose rows name the
// changed provider (followed hop by hop through re-exports and relabelled kinds, and the places outside the standard that may
// refer to it) is the notice read from every uses file, exactly; and again where some modules have no uses file yet (read
// from their imports and re-exports). It also counts how few modules the targeted read reads.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { allChanges, buildTrees } from './notice-replay.mjs';
import { notice } from '../lib/notice/notice.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { readUses, transitiveReach, usesPath } from '../lib/usesfile.mjs';
import { selectUses } from '../lib/usesstore.mjs';
import { rowNames, usesRows } from '../../service/src/usesrows.mjs';

const KINDS = ['use', 'mock', 'outside', 'order-fault', 'copy'];

/** The notice of a change read whole and read targeted (the same trees), and the modules the targeted read selects. */
function both(change, drop = []) {
  const { base, before, after } = buildTrees(change);
  try {
    for (const [dir, ms] of drop) for (const m of ms) fs.rmSync(path.join(dir === 'before' ? before : after, usesPath({ process_folder: 'process/' }, m)), { force: true });
    const B = loadTree(before), A = loadTree(after);
    const named = (change.meaning ?? []).map((x) => ({ found: 'named', ...x }));
    const whole = notice(B, A, change.provider, { named });
    const rows = []; const withFile = new Set(); const lacking = new Set();
    for (const t of [B, A]) {
      for (const m of t.modules) {
        const d = readUses(t.root, m.id, { cfg: t.cfg });
        if (!d) { lacking.add(m.id); continue; }
        withFile.add(m.id);
        for (const row of usesRows(d).rows) if (KINDS.includes(row.k)) rows.push({ module: m.id, row });
      }
    }
    const caches = new Map([[A, new Map()], [B, new Map()]]);
    const { selected } = selectUses({
      seeds: [change.provider],
      extra: [...lacking].some((m) => !withFile.has(m)) ? [...lacking] : [],
      rowsNaming: (names) => rows.filter((x) => rowNames(x.row).some((n) => names.includes(n.name))),
      indexOf: (id) => A.byId.get(id)?.index ?? B.byId.get(id)?.index ?? -1,
      reachOf: (u) => new Set([A, B].filter((t) => t.byId.has(u)).flatMap((t) => [...transitiveReach(t, t.byId.get(u), caches.get(t)).reach])),
    });
    const targeted = notice(B, A, change.provider, { named, usesOnly: [...selected] });
    return { whole: JSON.parse(JSON.stringify(whole)), targeted: JSON.parse(JSON.stringify(targeted)), read: selected.size, of: withFile.size };
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

test('the targeted read tells exactly what the whole read tells, for every recorded change of the notice\'s proof, reading fewer modules', () => {
  const wrong = []; let read = 0; let of = 0;
  for (const c of allChanges()) {
    const r = both(c);
    try { assert.deepEqual(r.targeted, r.whole); } catch { wrong.push(`${c.series}/${c.id}`); }
    read += r.read; of += r.of;
  }
  assert.deepEqual(wrong, []);
  assert.ok(read < of * 0.6, `${read} of ${of} module reads`);
});

test('the same where some modules have no uses file yet, on one side or both (read from their imports and re-exports)', () => {
  const wrong = [];
  for (const [i, c] of allChanges().entries()) {
    if (i % 3) continue;
    const drop = i % 2 ? [['before', ['front', 'reports', 'door']], ['after', ['front', 'reports', 'door']]] : [['before', ['rooms', 'billing']], ['after', ['meter']]];
    const r = both(c, drop);
    try { assert.deepEqual(r.targeted, r.whole); } catch { wrong.push(`${c.series}/${c.id}`); }
  }
  assert.deepEqual(wrong, []);
});
