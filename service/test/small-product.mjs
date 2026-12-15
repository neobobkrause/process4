// The service tests' small product (moved here from lib/store-local.mjs: a test helper lives with the tests).
// ---- a small product for tests: modules a, b, c, d in that order; b calls a's `quote`; c reads member `find` of a's kind
// `Rooms`; d reads a's files by path. Rows made by the shared row form (src/store/rows.mjs). ----
import { ifaceRows, useRows } from '../src/store/rows.mjs';

export const USES = {
  a: { uses: [] },
  b: { uses: [{ provider: 'a', item: 'quote', type: 'call', where: ['b/x.ts:1'] }] },
  c: { uses: [{ provider: 'a', item: 'Rooms', type: 'type named', value: 'member', member: 'find', itemKind: 'kind', where: ['c/x.ts:2'] }] },
  d: { uses: [], outside: [{ rule: 'S5', mayRefer: ['a'], where: ['d/x.ts:3'] }] },
};
export const IFACE_A = {
  quote: { kind: 'function', accepts: { k: 'str' }, handsBack: { k: 'num' } },
  Rooms: { kind: 'kind', handsBack: { k: 'obj', props: { find: { k: 'fn' }, size: { k: 'num' } } } },
};
export const usesOf = (m, data = USES[m]) => useRows(m, data);
export const ifaceOf = (m, rec) => ifaceRows(m, rec);

/**
 * Fills `product` (POST /fill/rows then POST /fill) with the four modules, converted, the commit 'c0', and `over` merged
 * into the last request; then settles every module (the full round's notices checked and passed by one check session) unless
 * `settle` is false.
 */
export async function fillSmall(s, product, over = {}, { settle = true } = {}) {
  for (const m of ['a', 'b', 'c', 'd']) {
    await s.post(product, '/fill/rows', { module: m, uses: { put: usesOf(m) }, interface: { put: m === 'a' ? ifaceOf('a', IFACE_A) : [] } });
  }
  const out = await s.post(product, '/fill', { commit: 'c0', modules: ['a', 'b', 'c', 'd'].map((name, place) => ({ name, place, converted: true })), round: { tranche: 't1', number: 1 }, ...over });
  if (settle) await settleAll(s, product);
  return out;
}

/** One check session takes and passes every module whose only work is notices, until the store answers none. */
export async function settleAll(s, product, session = 'settler') {
  await s.post(product, '/session', { id: session, role: 'check' });
  for (let i = 0; i < 100; i++) {
    const t = await s.post(product, '/check/take', { session });
    if (!t.module) return;
    await s.post(product, '/check/result', { session, module: t.module, pass: true, rows: t.rows.map(({ provider, item, part, count }) => ({ provider, item, part, count })) });
  }
  throw new Error('settleAll did not end');
}

/**
 * POST /job/open as the owner's word allows it on any module: a job on a module frozen until the round ends, or with no work
 * the purpose allows, opens only where a `module-first` standing note names it (requirements 2, 3, 9). For the tests that
 * open a job only to exercise what follows: the note naming the module is written for the opening, and the record is put back
 * as it was after it.
 */
export async function openJob(s, product, body) {
  let had = null;
  try { had = await s.get(product, '/records', { key: 'standing-notes' }); } catch (e) { if (e.status !== 404) throw e; }
  const data = had?.data?.data ?? { notes: [] };
  const notes = Array.isArray(data.notes) ? data.notes : [];
  await s.post(product, '/records', { key: 'standing-notes', data: { data: { ...data, notes: [...notes, { kind: 'module-first', module: body?.module, words: 'the test opens it' }] }, words: had?.data?.words ?? '' } });
  try {
    return await s.post(product, '/job/open', body);
  } finally {
    if (had) await s.post(product, '/records', { key: 'standing-notes', data: had.data });
    else await s.post(product, '/records/delete', { key: 'standing-notes' });
  }
}
