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
 * POST /job/open for a test that opens a job only to exercise what follows: a job opens only on a module with work for a job
 * the purpose allows (requirements 2, 3, 9, 25: a module whose only work is notices no check has failed is a check session's),
 * so a module with none is first given real work, an unmet requirement in scope (R9), the requirement rows it has kept and the
 * scope as it stands.
 */
export async function openJob(s, product, body) {
  let m = null;
  try { m = await s.get(product, '/module', { name: body?.module }); } catch { m = null; }
  if (m && m.work_for !== 'job') {
    const reqs = (await s.get(product, '/modules')).modules.flatMap((x) => x.requirements.map((number) => ({ module: x.name, number })));
    const scope = (await s.get(product, '/settings')).round.scope;
    await s.post(product, '/scope', { scope, requirements: [...reqs, { module: body.module, number: 'R9' }] });
  }
  return s.post(product, '/job/open', body);
}
