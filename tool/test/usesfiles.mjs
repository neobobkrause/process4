// Each module's uses file, from the reference reader of notice/refs.mjs (the reading a push and a merge turn into uses rows),
// for the tool's tests: a product as it stands once every module's job has pushed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadTree } from '../lib/notice/model.mjs';
import { moduleMeans } from '../lib/notice/means.mjs';
import { readReferences } from '../lib/notice/refs.mjs';
import { folderReader, usesPath } from '../lib/usesfile.mjs';

/** The file's text: its keys in a fixed order, each listed item on a line of its own, so that a change reads as lines. */
export function usesText(data) {
  const KEYS = ['module', 'written', 'providers', 'uses', 'outside', 'orderFaults', 'copies', 'packages', 'takesIn'];
  const keys = [...KEYS.filter((k) => k in data), ...Object.keys(data).filter((k) => !KEYS.includes(k))];
  const lines = keys.map((k) => {
    const v = data[k];
    if (Array.isArray(v) && v.length && v.some((x) => x && typeof x === 'object')) return `  ${JSON.stringify(k)}: [\n${v.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]`;
    return `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

/** A module's uses data as the reader reads it from the code (what its uses file held). */
export function usesData(tree, moduleId, commit = 'test') {
  const r = readReferences(tree, moduleId, { read: folderReader(tree.root, tree.cfg) });
  return {
    module: r.module,
    written: { commit, tool: 'test' },
    providers: r.providers,
    uses: r.uses,
    outside: r.outside.filter((o) => !o.unknownHost).map(({ rule, file, side, line, mayRefer, waitsOn, tests, item, relabels }) => ({ rule, file, side, line, ...(relabels ? { item, relabels } : {}), mayRefer, waitsOn, tests })),
    orderFaults: r.orderFaults,
    copies: r.copies,
    packages: r.packages,
    takesIn: moduleMeans(tree, moduleId).takesIn,
  };
}

/** Writes a module's uses file into the folder; returns its path relative to the folder. */
export function writeUses(root, module, data, { cfg } = {}) {
  const rel = usesPath(cfg ?? loadTree(root).cfg, module);
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), usesText(data));
  return rel;
}

/** Writes every module's uses file in a product folder; returns them by module. */
export function writeAllUses(root, commit = 'test') {
  const tree = loadTree(root);
  const out = {};
  for (const m of tree.modules) {
    const data = usesData(tree, m.id, commit);
    fs.mkdirSync(path.dirname(path.join(root, usesPath(tree.cfg, m.id))), { recursive: true });
    fs.writeFileSync(path.join(root, usesPath(tree.cfg, m.id)), usesText(data));
    out[m.id] = data;
  }
  return out;
}

const made = new Map();
/** A product's files (path -> text or JSON, as helpers.mjs writes them) with each module's uses file added. */
export function withUsesFiles(files) {
  const key = JSON.stringify(files);
  if (!made.has(key)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-uses-'));
    try {
      for (const [p, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
        fs.writeFileSync(path.join(dir, p), typeof text === 'string' ? text : `${JSON.stringify(text, null, 2)}\n`);
      }
      const cfg = loadTree(dir).cfg;
      const added = {};
      for (const [m, d] of Object.entries(writeAllUses(dir))) added[usesPath(cfg, m)] = d;
      made.set(key, added);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  return { ...files, ...made.get(key) };
}
