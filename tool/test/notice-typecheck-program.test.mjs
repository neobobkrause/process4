// The notice's type check reads each checked module with a program of its own files, what they import, and every file of
// the side that may reach it unimported (notice.mjs checkedOf, globalReach); its findings are those of the program over
// every file of the side (`full`, the tool before 11 Dec 2026), here where a file the user does not import changes what it
// sees: a script's global declarations, a module's `declare global`, a reference directive bringing in a library.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { changedItems, newTypeErrors, typeCheckProgram } from '../lib/notice/notice.mjs';
import { meansSideOf } from '../lib/notice/means.mjs';
import { interfaceRecord } from '../lib/notice/iface.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { whileFilesStay, withoutFolder } from '../lib/notice/ts.mjs';

function product(root, after) {
  const w = (p, text) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), text); };
  w('process.json', JSON.stringify({ process_folder: 'process/', test_command: 'node --test', language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs', '**/*.d.ts'] } }));
  const mods = { kinds: ['kinds/'], p: ['p/'], u: ['u/'], other: ['other/'] };
  w('process/modules/order.txt', `${Object.keys(mods).join('\n')}\n`);
  for (const [name, files] of Object.entries(mods)) w(`process/modules/${name}.json`, JSON.stringify({ name, files, tests: [], public: files }));
  // a script: its declarations are global, though no file imports it
  w('kinds/globals.d.ts', `interface Widget { size: ${after ? 'number | string' : 'number'} }\ndeclare var REGISTRY: Widget;\n`);
  // a module adding to the global scope
  w('kinds/more.d.ts', `export {};\ndeclare global { interface Widget { owner: ${after ? 'number' : 'string'} } }\n`);
  // a reference bringing in a library for the whole program, after the change
  w('other/lib.d.ts', `${after ? '/// <reference lib="dom" />\n' : ''}export {};\n`);
  // a module making a global through globalThis, and a module with no import or export (a module all the same, by its name)
  w('other/set.mjs', `globalThis.LIMIT = ${after ? "'ten'" : '10'};\n`);
  w('other/plain.mjs', `var PLAIN = ${after ? "'x'" : '1'};\n`);
  w('p/index.mjs', `/** @param {number} n */\nexport const twice = (n) => n * 2;\n`);
  w('u/index.mjs', [
    "import { twice } from '../p/index.mjs';",
    'console.log(`size ${REGISTRY.size}`);',
    'export const n = twice(REGISTRY.size);',
    "export const who = REGISTRY.owner + '!';",
    'console.log(`title ${document.title}`);',
    'console.log(`limit ${LIMIT}`);',
    '',
  ].join('\n'));
}

function findings(how, before, after) {
  typeCheckProgram(how);
  try {
    return whileFilesStay(() => newTypeErrors(loadTree(before), loadTree(after), 'u'));
  } finally { typeCheckProgram('narrow'); }
}

test('a file no checked module imports, that reaches the global scope, is read by the narrow program too', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-typecheck-program-'));
  try {
    product(path.join(base, 'before'), false);
    product(path.join(base, 'after'), true);
    const full = findings('full', path.join(base, 'before'), path.join(base, 'after'));
    const narrow = findings('narrow', path.join(base, 'before'), path.join(base, 'after'));
    assert.deepEqual(narrow, full);
    // the widened global kind is found: a type error where twice takes a number, and the slot whose kind changed
    assert.ok(full.some((e) => e.line === 3 && /TS2345/.test(e.text)), JSON.stringify(full));
    assert.ok(full.some((e) => e.line === 2 && /stands where any value is taken/.test(e.text)), JSON.stringify(full));
    assert.ok(full.some((e) => e.line === 5 && /stands where any value is taken/.test(e.text)), JSON.stringify(full));
    assert.ok(full.some((e) => e.line === 6 && /stands where any value is taken/.test(e.text)), JSON.stringify(full));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('without the files that reach the global scope, the user\'s findings would differ (each such file counts)', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-typecheck-program-'));
  try {
    product(path.join(base, 'before'), false);
    product(path.join(base, 'after'), true);
    const full = findings('full', path.join(base, 'before'), path.join(base, 'after'));
    for (const gone of ['kinds/globals.d.ts', 'kinds/more.d.ts', 'other/lib.d.ts', 'other/set.mjs']) {
      for (const side of ['before', 'after']) fs.renameSync(path.join(base, side, gone), path.join(base, side, `${gone}.away`));
      // the file still lies on the side, unread (no module's): only a program that reads it finds what full finds
      const without = findings('full', path.join(base, 'before'), path.join(base, 'after'));
      for (const side of ['before', 'after']) fs.renameSync(path.join(base, side, `${gone}.away`), path.join(base, side, gone));
      assert.notDeepEqual(without, full, gone);
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

// A product whose user holds a type error the checker words with a file's whole path (two kinds of one name: `import("<the
// side's folder>/p/a").World`), the same before and after; `breaks`: after the change, a second such error that is new.
function pathNaming(root, after, breaks = false) {
  const w = (p, text) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), text); };
  w('process.json', JSON.stringify({ process_folder: 'process/', test_command: 'node --test', language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs', '**/*.d.ts'] } }));
  const mods = { p: ['p/'], u: ['u/'] };
  w('process/modules/order.txt', `${Object.keys(mods).join('\n')}\n`);
  for (const [name, files] of Object.entries(mods)) w(`process/modules/${name}.json`, JSON.stringify({ name, files, tests: [], public: files }));
  w('p/a.mjs', `export class World { a = 1; }\nexport class Store { s = ${after && breaks ? "''" : '1'}; }\n`);
  w('p/b.mjs', "export class World { b = ''; }\nexport class Store { s = 1; }\n");
  w('u/index.mjs', [
    "import { World as A, Store as SA } from '../p/a.mjs';",
    "import { World as B, Store as SB } from '../p/b.mjs';",
    '/** @type {(w: A) => void} */',
    'export const f = /** @param {B} w */ (w) => { void w; };',
    '/** @type {(s: SA) => void} */',
    'export const g = /** @param {SB} s */ (s) => { void s; };',
    '',
  ].join('\n'));
}

test('a type error the checker words with a file\'s whole path is the same error on both sides and in every run: the side\'s folder is left out of its words (civicsmith, uses verify --reads, 12 Dec 2026)', () => {
  const runs = [];
  for (const breaks of [false, true]) {
    for (let i = 0; i < 2; i += 1) {
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-typecheck-program-'));
      try {
        pathNaming(path.join(base, 'before'), false);
        pathNaming(path.join(base, 'after'), true, breaks);
        const found = findings('narrow', path.join(base, 'before'), path.join(base, 'after'));
        assert.ok(!JSON.stringify(found).includes(base), `no finding names the run's folder: ${JSON.stringify(found)}`);
        runs.push(found);
      } finally {
        fs.rmSync(base, { recursive: true, force: true });
      }
    }
  }
  const [same1, same2, new1, new2] = runs;
  // the error that stood before stands after in the same words: it is not new, though the two sides lie in two folders
  assert.deepEqual(same1, []);
  assert.deepEqual(same2, []);
  // control: an error the change brought is found, worded with the file's path from the side's folder on, the same in two runs
  assert.equal(new1.length, 1, JSON.stringify(new1));
  assert.equal(new1[0].line, 6);
  assert.match(new1[0].text, /^TS2322: .*import\("\/p\/a"[^)]*\)\.Store/);
  assert.deepEqual(new2, new1);
});

// The provider's side: an item whose own code holds such an error, the same before and after; another item changes (`other`),
// and with `breaks` the item's code gets a second such error after.
function providerNaming(root, after, breaks = false) {
  const w = (p, text) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), text); };
  w('process.json', JSON.stringify({ process_folder: 'process/', test_command: 'node --test', language_reader: { name: 'typescript', version: '5.6.3', source: ['**/*.mjs', '**/*.d.ts'] } }));
  const mods = { k: ['k/'], p: ['p/'] };
  w('process/modules/order.txt', `${Object.keys(mods).join('\n')}\n`);
  for (const [name, files] of Object.entries(mods)) w(`process/modules/${name}.json`, JSON.stringify({ name, files, tests: [], public: files }));
  w('k/a.mjs', 'export class World { a = 1; }\nexport class Store { s = 1; }\n');
  w('k/b.mjs', "export class World { b = ''; }\nexport class Store { t = 1; }\n");
  w('p/index.mjs', [
    "import { World as A, Store as SA } from '../k/a.mjs';",
    "import { World as B, Store as SB } from '../k/b.mjs';",
    '/** @param {number} n @returns {number} */',
    'export function twice(n) {',
    '  /** @type {(w: A) => void} */',
    '  const f = /** @param {B} w */ (w) => { void w; };',
    '  void f;',
    ...(after && breaks ? ['  /** @type {(s: SA) => void} */', '  const g = /** @param {SB} s */ (s) => { void s; };', '  void g;'] : ['  /** @type {SA | SB | null} */', '  const g = null;', '  void g;']),
    '  return n * 2;',
    '}',
    `export const other = ${after ? 2 : 1};`,
    '',
  ].join('\n'));
}

/** The provider's changed items and its record's tokens of `twice`'s type errors, on a product written into a folder of this run's own (reached through a link with `linked`). */
function providerRun(breaks, linked = false) {
  const real = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-typecheck-program-'));
  const base = linked ? `${real}-link` : real;
  try {
    if (linked) fs.symlinkSync(real, base);
    providerNaming(path.join(base, 'before'), false);
    providerNaming(path.join(base, 'after'), true, breaks);
    return whileFilesStay(() => {
      const B = loadTree(path.join(base, 'before')), A = loadTree(path.join(base, 'after'));
      const changed = changedItems(B, A, 'p').changed.map((c) => `${c.item}: ${c.changes.join(', ')}`);
      const errors = meansSideOf(A, 'p').items.twice.typeErrors;
      assert.ok(errors.length && !JSON.stringify(errors).includes(real), `no error names the run's folder: ${JSON.stringify(errors)}`);
      return { changed, tokens: interfaceRecord(meansSideOf(A, 'p'), 'p').twice.typeErrors };
    });
  } finally {
    if (linked) fs.rmSync(base, { force: true });
    fs.rmSync(real, { recursive: true, force: true });
  }
}

test('a provider item\'s own type error worded with a file\'s whole path, the same before and after, is no "type error in its code": the item is not changed, and its record\'s token is the same in every run', () => {
  const one = providerRun(false), two = providerRun(false);
  // only the item that changed: `twice` holds the error it held before (before the fix it was told to every user, on every merge)
  assert.deepEqual(one.changed, ['other: hands back differently']);
  assert.deepEqual(two, one);
  assert.equal(one.tokens.length, 1);
  // control: an error the change brought to the item's code is found, and its token too is the same in two runs
  const broke = providerRun(true), again = providerRun(true);
  assert.deepEqual(broke.changed, ['other: hands back differently', 'twice: type error in its code']);
  assert.deepEqual(again, broke);
  assert.equal(broke.tokens.length, 2);
  assert.ok(broke.tokens.includes(one.tokens[0]));
});

test('the folder is left out as the tool named it and by its real path (a temporary folder reached through a link)', (t) => {
  const real = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'p4-typecheck-program-')));
  const link = `${real}-link`;
  try {
    try { fs.symlinkSync(real, link); } catch { t.skip('this platform makes no link'); return; }
    const clean = withoutFolder(link);
    assert.equal(clean(`Type 'import("${link}/after/p/a").World' and 'import("${real}/after/p/b").World'`), "Type 'import(\"/after/p/a\").World' and 'import(\"/after/p/b\").World'");
    // a folder that is no longer there is left out by its name alone
    assert.equal(withoutFolder(path.join(real, 'gone'))(`x ${path.join(real, 'gone')}/a`), 'x /a');
    // the whole reading through a link: the same answers as through the folder itself
    assert.deepEqual(providerRun(false, true), providerRun(false));
    assert.deepEqual(providerRun(true, true), providerRun(true));
  } finally {
    fs.rmSync(link, { force: true });
    fs.rmSync(real, { recursive: true, force: true });
  }
});
