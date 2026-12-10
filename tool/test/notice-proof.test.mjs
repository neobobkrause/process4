// The recorded changes of the notice's proof, replayed (build text 1, section 6): for each of the 150 changes, who the
// tool tells and, briefly, why, and whose check refuses after it, against the answers recorded under the owner's
// decision C in fixtures/notice-proof/expected.json. An answer changes only on purpose, with the reason written in that
// file (the proof's rule 54).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SERIES, answer, brief, listChanges, readChange } from './notice-replay.mjs';
import { readReasons, reasonsSet } from '../lib/noticestore.mjs';
import { memoryStore } from './usesservice.mjs';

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

// The store form of a notice (noticestore.mjs): each told module's reasons, sent to a store as their set and read back, are
// the very reasons, and tell the recorded answer; so who is told, and why, is the same whichever form carries the reasons.
const store = memoryStore({ product: 'proof' });
const storeCtx = { serviceCall: store.call };
const storeCfg = { state: { url: 'https://svc.example', product: 'proof' } };
let merge = 0;
function throughStore(provider, t) {
  merge += 1;
  for (const ev of reasonsSet(merge, provider, t.user, t.reasons).events) store.call(null, '/p/proof/events', { method: 'POST', body: ev });
  return readReasons(storeCtx, storeCfg, merge, provider, t.user).reasons;
}

for (const series of SERIES) {
  test(`the recorded changes of ${series} are answered as recorded`, () => {
    const wrong = [];
    for (const id of listChanges(series)) {
      const e = expected[id];
      const a = answer(readChange(series, id));
      for (const t of a.notice.told) {
        const back = throughStore(readChange(series, id).provider, t);
        try {
          assert.deepEqual(back, JSON.parse(JSON.stringify(t.reasons)));
          assert.deepEqual([...new Set(back.map(brief))], e.told[t.user]);
        } catch { wrong.push(`${id}: ${t.user}'s reasons read back from the store are not those it was told`); }
      }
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
    'planned/P13-kind-renamed': 4, 'adversarial-independent/X05-stale-write': 1, 'round5-independent/V13-states-named': 11, 'round6-independent/W14-list-kind-named': 1,
  });
});
