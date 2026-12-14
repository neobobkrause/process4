// An object's uses rows of before 15 Dec 2026 (one row an entry, with a `use_names` lookup table beside them: the code of
// 94b59ee, loaded from git) moved by ARCH's step (useskeys.mjs usesMoveStep, its table renamed `use_keyed` first, as the
// worker's moveStart does) to one row for each (provider, item) an entry names: every read, the lookup of an item's users
// among them, answers as before, and the old tables are gone. Skipped where the checkout does not hold the old code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/useskeys.mjs';
import { entryRows } from '../src/usesrows.mjs';

const OLD = '94b59ee';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const place = (i) => ({ file: 'src/orders/index.mjs', side: 'code', line: i + 1, in: `f${i}` });
const use = (provider, item, i, more = {}) => ({ provider, item, itemKind: 'function', type: 'call', route: 'direct', standard: true, where: [place(i)], ...more });
const orders = { module: 'orders', uses: [use('dates', 'parse', 1), use('dates', 'Day', 2), use('report', 'show', 3, { route: { via: 'hub', item: 'show' } })],
  outside: [{ rule: 'R1', file: 'src/orders/x.mjs', side: 'code', line: 3, mayRefer: ['money', 'dates'], waitsOn: 'this module', tests: [] }],
  orderFaults: [], copies: [{ provider: 'dates', item: 'MAX', file: 'test/orders/x.json', pointer: '/max' }], packages: [{ package: 'node', facility: 'node:fs' }] };

test('rows one an entry, moved by ARCH\'s step to a row for each (provider, item): every read the same, the old tables gone', async (t) => {
  const dir = mkdtempSync(fileURLToPath(new URL('../.useskeyed-', import.meta.url)));
  try {
    for (const f of ['useskeys.mjs', 'usesrows.mjs']) {
      try { writeFileSync(join(dir, f), execFileSync('git', ['show', `${OLD}:service/src/${f}`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { t.skip(`the checkout does not hold ${OLD}`); return; }
    }
    const O = await import(pathToFileURL(join(dir, 'useskeys.mjs')).href);
    const db = new DatabaseSync(':memory:');
    const q = (sql, ...p) => { const st = db.prepare(sql); return /^\s*(SELECT|WITH)|RETURNING/i.test(sql) ? st.all(...p) : (st.run(...p), []); };
    O.useTablesInit(q);
    const put = entryRows(orders).map(({ key, k, v }) => ({ key, k, v }));
    O.usesPut(q, { module: 'orders', line: '', put });
    O.usesPut(q, { module: 'orders', line: 'job/orders.4', put: [{ ...put[0], v: { ...put[0].v, where: [place(9)] } }], del: [put[1].key] });
    const asks = [{ names: 'dates' }, { names: 'dates', items: 'parse' }, { names: 'dates', under: 'Day' }, { names: 'hub' }, { names: 'money,report', kinds: 'use' }];
    const reads = (X) => ({ users: asks.map((a) => X.usesUsers(q, a)), of: X.usesOf(q, { modules: 'orders' }), line: X.usesOf(q, { modules: 'orders', line: 'job/orders.4' }),
      keys: X.usesOf(q, { modules: 'orders', line: 'job/orders.4', keys: true }), held: X.usesHeld(q) });
    const before = reads(O);
    q('ALTER TABLE use_rows RENAME TO use_keyed');
    assert.deepEqual(K.usesMoveStep(q), { done: true, modules: 1, rows: 8 });
    assert.deepEqual(reads(K), before);
    assert.deepEqual(q("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").map((r) => r.name), ['use_rows']);
    assert.deepEqual(q("SELECT provider, item, COUNT(*) AS n FROM use_rows WHERE line = '' GROUP BY provider, item ORDER BY provider, item").map((r) => `${r.provider}/${r.item}:${r.n}`),
      ['/:1', 'dates/:1', 'dates/Day:1', 'dates/MAX:1', 'dates/parse:1', 'hub/show:1', 'money/:1', 'report/show:1'], 'one row for each (provider, item) an entry names');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
