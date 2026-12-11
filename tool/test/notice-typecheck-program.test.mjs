// The notice's type check reads each checked module with a program of its own files, what they import, and every file of
// the side that may reach it unimported (notice.mjs checkedOf, globalReach); its findings are those of the program over
// every file of the side (`full`, the tool before 11 Dec 2026), here where a file the user does not import changes what it
// sees: a script's global declarations, a module's `declare global`, a reference directive bringing in a library.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { newTypeErrors, typeCheckProgram } from '../lib/notice/notice.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { whileFilesStay } from '../lib/notice/ts.mjs';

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
