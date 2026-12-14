// The recorded changes of the notice's proof, replayed (build text 1, section 6): for each of the 150 changes, who the
// tool tells and, briefly, why, and whose check refuses after it, against the answers recorded under the owner's
// decision C in fixtures/notice-proof/expected.json. An answer changes only on purpose, with the reason written in that
// file (the proof's rule 54).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SERIES, answer, answerStored, listChanges, readChange } from './notice-replay.mjs';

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

// The preflight's comparison of the provider's interface records (design part 2 §10, rule 6; preflight.mjs), on every change:
// it never misses an item notify's means find changed; it finds more only where notify's type checker finds two written
// forms the same (a kind's name given or dropped), which a record, with no checker beside it, cannot ask.
const extra = {};
const missed = [];

for (const series of SERIES) {
  test(`the recorded changes of ${series} are answered as recorded`, () => {
    const wrong = [];
    for (const id of listChanges(series)) {
      const e = expected[id];
      const a = answer(readChange(series, id));
      if (a.records) {
        // (a new item that changes what a used name of another module resolves to is that module's: the preflight lists new
        // items and says notify decides them)
        const means = a.notice.changed.filter((c) => c.found === 'means' && c.module === readChange(series, id).provider).map((c) => c.item);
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

test('the interface records\' comparison misses no changed item, and finds more only where the checker finds two forms the same', () => {
  assert.deepEqual(missed, []);
  assert.deepEqual(extra, {
    'planned/P13-kind-renamed': 3,
  });
});

// A store product's merge reads no code: it tells from the changed items its job's push stored, the module lists and the uses
// rows alone (notify.mjs pushChanges and mergeNotices with `stored`). On every recorded change it tells exactly as recorded.
test('the merge from the changed items the push stored tells exactly as recorded, with no code at hand', (t) => {
  const wrong = [];
  let ms = 0; let n = 0;
  for (const series of SERIES) {
    for (const id of listChanges(series)) {
      const a = answerStored(readChange(series, id));
      ms += a.ms; n += 1;
      try { assert.deepEqual(a.told, expected[id].told); } catch { wrong.push(`${series}/${id}: got ${JSON.stringify(a.told)}, recorded ${JSON.stringify(expected[id].told)}`); }
    }
  }
  t.diagnostic(`the notice of a merge from stored changed items: ${(ms / n).toFixed(1)} ms on average over ${n} changes`);
  assert.deepEqual(wrong, []);
});
