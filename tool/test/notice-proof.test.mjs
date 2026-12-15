// The recorded changes of the notice's proof, replayed (build text 1, section 6) as the store's merge step works them out
// (the design of 14 December 2026, section 3): for each of the 150 changes, the changed parts read from the code before and
// after (mergeread.mjs, requirement 24), then who is told from those parts, made JSON and read back, against every module's
// uses rows alone (service/src/store/told.mjs, requirement 23), no code at hand; and whose check refuses after it. Compared with
// the answers recorded in fixtures/notice-proof/expected.json. An answer changes only on purpose, with the reason written in
// that file (the proof's rule 54); `needs`, recorded with the proof, is its ground truth and never changes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SERIES, answer, listChanges, readChange } from './notice-replay.mjs';

const recorded = JSON.parse(readFileSync(new URL('./fixtures/notice-proof/expected.json', import.meta.url), 'utf8'));
const expected = recorded.changes;

test('every recorded change has an expected answer, and every expected answer a change; the totals are the answers\'', () => {
  const ids = SERIES.flatMap((s) => listChanges(s));
  assert.equal(ids.length, 150);
  assert.deepEqual(ids.slice().sort(), Object.keys(expected).sort());
  const t = { needed: 0, told: 0, toldWithoutNeed: 0, neededAndMissed: 0 };
  for (const e of Object.values(expected)) {
    const told = Object.keys(e.told);
    t.needed += e.needs.length;
    t.told += told.length;
    t.toldWithoutNeed += told.filter((u) => !e.needs.includes(u)).length;
    t.neededAndMissed += e.needs.filter((u) => !told.includes(u)).length;
  }
  assert.deepEqual(t, recorded.totals);
});

// The preflight's comparison of the provider's interface rows (rows.mjs ifaceRows, compared item by item with compareItem and
// no checker beside it), on every change: it never misses an item the code's means find changed; it finds more only where the
// checker, asked at the merge, finds two written forms the same (a kind's name given or dropped), which rows alone cannot ask.
const extra = {};
const missed = [];
let ms = 0;

for (const series of SERIES) {
  test(`23 and 24: the recorded changes of ${series} are told from the changed parts and the uses rows as recorded`, () => {
    const wrong = [];
    for (const id of listChanges(series)) {
      const change = readChange(series, id);
      const e = expected[id];
      const a = answer(change);
      ms += a.ms;
      if (a.records) {
        const means = a.changed.filter((c) => c.module === change.provider).flatMap((c) => c.means);
        for (const x of means) if (!a.records.includes(x)) missed.push(`${series}/${id}: ${x}`);
        const more = a.records.filter((x) => !means.includes(x));
        if (more.length) extra[`${series}/${id}`] = more.length;
      }
      const got = { told: a.told, refuses: a.refuses };
      const want = { told: e.told, refuses: e.refuses };
      try { assert.deepEqual(got, want); } catch { wrong.push(`${id}: got ${JSON.stringify(got)}, recorded ${JSON.stringify(want)}`); }
    }
    assert.deepEqual(wrong, []);
  });
}

test('the interface rows\' comparison misses no changed item, and finds more only where the checker finds two forms the same', (t) => {
  t.diagnostic(`who is told, from the changed parts and the rows: ${(ms / 150).toFixed(2)} ms on average over 150 changes`);
  assert.deepEqual(missed, []);
  assert.deepEqual(extra, {
    'planned/P13-kind-renamed': 3,
  });
});
