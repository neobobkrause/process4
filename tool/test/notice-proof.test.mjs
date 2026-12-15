// The recorded changes of the notice's proof, replayed (build text 1, section 6) through the store's own merge step on
// workerd (notice-replay.mjs says exactly what it replays and which of the step's filters it does and does not apply): for
// each of the 150 changes, the changed parts read from the code before and after (mergeread.mjs, requirement 24), then who is
// told by the store's merge step (service/src/store/merge.mjs, told.mjs over uses.mjs's SQL lookup, requirement 23), read
// back from its notice rows, no code at hand; and whose check refuses after it. Compared with the answers recorded in
// fixtures/notice-proof/expected.json. An answer changes only on purpose, with the reason written in that file (the proof's
// rule 54); `needs`, recorded with the proof, is its ground truth and never changes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { startStore } from '../../service/test/store-local.mjs';
import { SERIES, answer, listChanges, readChange } from './notice-replay.mjs';

let store;
before(async () => { store = await startStore(); });
after(() => store.stop());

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

// The preflight's comparison of the provider's interface rows (rows.mjs ifaceRows, compared as the store compares them,
// service/src/store/uses.mjs ifaceDiffOf), on every change: it never misses an item the code's means find changed; it shows
// no pure addition (an item or an optional member the current rows do not hold, an item's row that differs only in its
// members); it finds more only where a part's form, compared as written, differs and the merge's comparison finds no change
// that tells (a widening or an addition inside the form, the same thing written differently, a description), which rows
// compared part by part cannot tell apart: a warning.
const extra = {};
const missed = [];
const sorted = (told) => Object.fromEntries(Object.entries(told).map(([u, why]) => [u, [...why].sort()]));

for (const series of SERIES) {
  test(`23 and 24: the recorded changes of ${series} are told by the store's merge step, from the changed parts and the uses rows, as recorded`, async () => {
    const wrong = [];
    for (const id of listChanges(series)) {
      const change = readChange(series, id);
      const e = expected[id];
      const a = await answer(store, change);
      if (a.records) {
        const means = a.means;
        for (const x of means) if (!a.records.includes(x)) missed.push(`${series}/${id}: ${x}`);
        const more = a.records.filter((x) => !means.includes(x));
        if (more.length) extra[`${series}/${id}`] = more.length;
      }
      const got = { told: sorted(a.told), refuses: a.refuses };
      const want = { told: sorted(e.told), refuses: e.refuses };
      try { assert.deepEqual(got, want); } catch { wrong.push(`${id}: got ${JSON.stringify(got)}, recorded ${JSON.stringify(want)}`); }
    }
    assert.deepEqual(wrong, []);
  });
}

test('23 (audit 23): the preflight\'s comparison, the store\'s own, misses no changed item; it finds more only where the rows differ as written and nothing tells', () => {
  assert.deepEqual(missed, []);
  assert.deepEqual(extra, {
    'planned/P07-accept-optional': 3,
    'planned/P10-answer-gains-field': 7,
    'planned/P11-list-gains-name': 1,
    'planned/P13-kind-renamed': 4,
    'planned/P22a-first-job-comments-step': 3,
    'planned/P25-two-changes-one-commit': 1,
    'adversarial/A12-caught-error-makes-user-unfollowed': 3,
    'adversarial-independent/X01-optional-param-callback': 1,
    'adversarial-independent/X05-stale-write': 2,
    'adversarial-independent/X07-list-gains-name-lookup-table': 1,
    'round3-independent/Y03-handle-member-optional': 1,
    'round4-independent/Z07-handle-method-handed-on': 1,
    'round4-independent/Z14-member-may-be-undefined': 1,
    'round5-independent/V01-accepts-more-hides-static': 1,
    'round5-independent/V13-states-named': 11,
    'round5-independent/V14-overload-added': 1,
    'round6-independent/W14-list-kind-named': 1,
  });
});
