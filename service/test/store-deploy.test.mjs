// The store deployed under the existing name `p4-state` (the owner's answer of 15 December 2026 on point 1: "yes, deploy the new
// store under p4-state"): wrangler.toml continues the deployed migrations (v1, the old store's class P4StateProduct; v2, this
// store's class P4Store), binds only P4Store, and the Worker still exports the old class, a stub no route reaches, so a deploy
// keeps the old store's objects until the later deploy that deletes the class. On workerd through Miniflare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Miniflare } from 'miniflare';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

test('point 1 (15 Dec 2026): wrangler.toml names the Worker p4-state, keeps the deployed v1 migration exactly and adds v2 for P4Store, and binds no old class', () => {
  const toml = readFileSync(here('../wrangler.toml'), 'utf8');
  assert.match(toml, /^name = "p4-state"$/m);
  const migrations = [...toml.matchAll(/\[\[migrations\]\]\ntag = "(v\d+)"\nnew_sqlite_classes = \[([^\]]*)\]/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(migrations, [['v1', '"P4StateProduct"'], ['v2', '"P4Store"']]);
  assert.doesNotMatch(toml, /^deleted_classes/m, "no deleted_classes migration now");
  const bindings = [...toml.matchAll(/\[\[durable_objects\.bindings\]\]\nname = "([A-Z0-9_]+)"\nclass_name = "([A-Za-z0-9]+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(bindings, [['P4STORE', 'P4Store']]);
});

test('point 1 (15 Dec 2026): the Worker exports the old class P4StateProduct, a stub that holds no routes (workerd finds the class and it has no fetch handler), and every route still goes to P4Store', async () => {
  const dir = here('../src');
  const key = 'w-0123456789abcdef0123456789abcdef';
  const mf = new Miniflare({
    modules: true,
    scriptPath: `${dir}/store-worker.js`,
    modulesRoot: dir,
    modulesRules: [{ type: 'ESModule', include: ['**/*.mjs', '**/*.js'] }],
    compatibilityDate: '2025-09-01',
    // the deployed old class, as v1 made it, beside this store's
    durableObjects: { P4STORE: { className: 'P4Store', useSQLite: true }, OLD: { className: 'P4StateProduct', useSQLite: true } },
    bindings: { KEYS: JSON.stringify({ [createHash('sha256').update(key).digest('hex')]: 'writer' }) },
  });
  try {
    const url = (await mf.ready).toString().replace(/\/$/, '');
    const r = await fetch(`${url}/p/x/settings`, { headers: { authorization: `Bearer ${key}` } });
    assert.equal(r.status, 200);
    assert.ok('stop' in (await r.json()), 'the store\'s own route answered');
    // the old class: exported (a class the script does not export fails as "no such actor class"), holding no routes
    const ns = await mf.getDurableObjectNamespace('OLD');
    await assert.rejects(ns.get(ns.idFromName('x')).fetch('https://object/plan'), /does not export a fetch\(\) function/);
  } finally { await mf.dispose(); }
});
