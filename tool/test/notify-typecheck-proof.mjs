// A comparison, not a gate (run: node test/notify-typecheck-proof.mjs [unconverted|converted|both] [how many changes]): for
// every recorded change of the notice's two proof products (fixtures/notice-proof, and the converted proof of
// process/research/precision-26nov/converted-proof), the notice's type check (notice.mjs typeChecks, the step "N module(s)
// not told of N changed type(s) their uses still type-check against") read with the program over every file of each side
// (`full`, the tool before 11 Dec 2026) and with the narrower program of each checked module (`narrow`, checkedOf), each on
// trees of its own, inside one run of whileFilesStay as notify reads it. Compared byte for byte: the modules not told because
// their uses still type-check (`stillTypeChecks`); who is told and every reason (the type error a kept reason cites counted
// apart: `citedOtherwise`). Compared finding by finding, for every module of the product other than the provider: what the
// check finds new after the change (newTypeErrors). The whole program's checker writes a union's members in the order it met
// them, which differs between its two sides as it reads module after module; so a finding of one program only is a difference
// unless it is the other's finding at the same place with the same code (`writtenOtherwise`), or, found by the whole program
// only, its text differs from what the before side has there only in that order (`reorderedFull`, `fullOnlyReordered`).
// Prints the counts; exits 1 on any difference.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { newTypeErrors, notice, typeCheckProgram } from '../lib/notice/notice.mjs';
import { loadTree } from '../lib/notice/model.mjs';
import { makeStandardProgram, ts, whileFilesStay } from '../lib/notice/ts.mjs';
import { FIXTURE, SERIES, buildTrees, listChanges, readChange } from './notice-replay.mjs';

const CONVERTED = new URL('../../process/research/precision-26nov/converted-proof/', import.meta.url).pathname;
const which = process.argv[2] || 'both';
const most = Number(process.argv[3]) || Infinity;

/** One change read in one mode: the notice's answer and every module's new findings, as text. */
function read(how, before, after, change) {
  typeCheckProgram(how);
  return whileFilesStay(() => {
    const B = loadTree(before), A = loadTree(after);
    const named = (change.meaning ?? []).map((x) => ({ found: 'named', ...x }));
    const r = notice(B, A, change.provider, { named });
    const B2 = loadTree(before), A2 = loadTree(after);
    const fresh = {};
    for (const m of A2.modules) {
      if (m.id === change.provider) continue;
      try { fresh[m.id] = newTypeErrors(B2, A2, m.id); } catch (e) { fresh[m.id] = `failed: ${e.message}`; }
    }
    return { still: r.stillTypeChecks ?? [], told: r.told, fresh };
  });
}

/** A kind's text as the set of its top-level union members, sorted: two texts the same but for the order the checker wrote the members in are the same here. */
function members(text) {
  const out = [];
  let depth = 0, at = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('{([<'.includes(ch)) depth += 1;
    else if ('})]>'.includes(ch) && text[i - 1] !== '=') depth -= 1;
    else if (!depth && text.startsWith(' | ', i)) { out.push(text.slice(at, i)); at = i + 3; }
  }
  out.push(text.slice(at));
  return out.sort().join(' | ');
}
/** A finding that only says a value's kind was written with its union's members in another order (the kind the same). */
const reorderOnly = (e) => {
  const m = /^a value of kind (.*) \(was (.*)\) stands where any value is taken, which the checker does not judge$/.exec(e.text ?? '');
  return !!m && m[1].length < 240 && members(m[1]) === members(m[2]);
};

/** A text with every union's members, at every depth (brackets and quoted kinds), in sorted order. */
function unordered(text) {
  const open = { '{': '}', '(': ')', '[': ']', '<': '>', "'": "'", '`': '`' };
  function level(i, close) {
    let out = '';
    while (i < text.length) {
      const ch = text[i];
      if (close && ch === close && !(ch === '>' && text[i - 1] === '=')) break;
      if (open[ch] && !(ch === "'" && /\w/.test(text[i - 1] ?? '') && /\w/.test(text[i + 1] ?? ''))) {
        const [inner, j] = level(i + 1, open[ch]);
        out += ch + inner + (text[j] ?? '');
        i = j + 1;
      } else { out += ch; i += 1; }
    }
    return [out.split(' | ').sort().join(' | '), i];
  }
  return level(0, null)[0];
}
/**
 * Whether a finding of the whole program only is one whose text differs from what the before side has at the same place
 * only in the order of a union's members: a value's kind the same as it was; or a type error the before side's own whole
 * program finds in the same file, at a line of the same text, with the same code and the same text unordered.
 */
function sameButOrder(e, before) {
  const m = /^a value of kind (.*) \(was (.*)\) stands where any value is taken, which the checker does not judge$/.exec(e.text);
  if (m) return m[1].length < 240 && unordered(m[1]) === unordered(m[2]);
  const code = /^TS(\d+):/.exec(e.text)?.[1];
  if (!code) return false;
  const tree = loadTree(before);
  const file = path.join(before, e.file);
  const p = makeStandardProgram(tree.allFiles);
  const sf = p.getSourceFile(file);
  const after = fs.readFileSync(path.join(path.dirname(before), 'after', e.file), 'utf8').split('\n')[e.line - 1]?.trim();
  return p.getSemanticDiagnostics(sf).some((d) => String(d.code) === code && sf.text.split('\n')[sf.getLineAndCharacterOfPosition(d.start).line]?.trim() === after
    && unordered(`TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`) === unordered(e.text));
}

const counts = {};
const diffs = [];
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const t0 = Date.now();
  for (const product of which === 'both' ? ['unconverted', 'converted'] : [which]) {
    const fixture = product === 'converted' ? CONVERTED : FIXTURE;
    const c = counts[product] = { changes: 0, stillTypeChecks: 0, usersNotTold: 0, told: 0, reasons: 0, modulesChecked: 0, findings: 0, reorderedFull: 0, reorderedNarrow: 0, citedOtherwise: 0, writtenOtherwise: 0, fullOnlyReordered: 0 };
    let n = 0;
    for (const series of SERIES) {
      for (const id of listChanges(series, fixture)) {
        if (n++ >= most) break;
        const change = readChange(series, id, fixture);
        const { base, before, after } = buildTrees(change);
        try {
          const full = read('full', before, after, change);
          const narrow = read('narrow', before, after, change);
          c.changes += 1;
          c.stillTypeChecks += full.still.length;
          c.usersNotTold += new Set(full.still.map((x) => x.user)).size;
          c.told += full.told.length;
          c.reasons += full.told.reduce((a, t) => a + t.reasons.length, 0);
          c.modulesChecked += Object.keys(full.fresh).length;
          c.findings += Object.values(full.fresh).reduce((a, f) => a + (Array.isArray(f) ? f.length : 0), 0);
          // the per-module findings, a finding that only reorders a union's members aside in each (the whole program's checker
          // writes a union's members in the order it met them, which differs between the sides as it reads module after module)
          for (const x of [full, narrow]) for (const [m, f] of Object.entries(x.fresh)) if (Array.isArray(f)) x.fresh[m] = f.filter((e) => !(reorderOnly(e) && (x === full ? (c.reorderedFull += 1) : (c.reorderedNarrow += 1))));
          // who is told and why, the type error a kept reason cites aside (which of the new findings is cited), compared below on its own
          const bare = (x) => JSON.stringify(x.told.map((t) => ({ ...t, reasons: t.reasons.map(({ typeError, ...r }) => ({ ...r, typeError: !!typeError })) })));
          if (bare(full) !== bare(narrow)) diffs.push(`${product} ${series}/${id}: who is told, or a reason, differs`);
          else if (JSON.stringify(full.told) !== JSON.stringify(narrow.told)) c.citedOtherwise += 1;
          if (JSON.stringify(full.still) !== JSON.stringify(narrow.still)) diffs.push(`${product} ${series}/${id}: stillTypeChecks differs\n    full:   ${JSON.stringify(full.still)}\n    narrow: ${JSON.stringify(narrow.still)}`);
          for (const m of Object.keys(full.fresh)) {
            const show = (f) => (Array.isArray(f) ? f : [{ file: '', line: 0, text: String(f) }]);
            const text = (e) => `${e.file}:${e.line} ${e.text}`;
            const a = show(full.fresh[m]), b = show(narrow.fresh[m]);
            const onlyA = a.filter((y) => !b.some((z) => text(z) === text(y))), onlyB = b.filter((y) => !a.some((z) => text(z) === text(y)));
            // the same finding written otherwise: the same place and error code (or both a value's changed kind), the text
            // differing in the order of a union's members or the member an error message names
            const at = (e) => `${e.file}:${e.line} ${/^TS\d+/.exec(e.text)?.[0] ?? 'slot'}`;
            for (const x of onlyA) {
              const twin = onlyB.findIndex((y) => at(y) === at(x));
              if (twin >= 0) { onlyB.splice(twin, 1); c.writtenOtherwise += 1; continue; }
              // found by the whole program only, where a finding's text differs from before only in the order of a union's members
              if (sameButOrder(x, before, product)) { c.fullOnlyReordered += 1; continue; }
              diffs.push(`${product} ${series}/${id}: ${m} finding, full only: ${text(x)}`);
            }
            for (const y of onlyB) diffs.push(`${product} ${series}/${id}: ${m} finding, narrow only: ${text(y)}`);
          }
        } finally {
          fs.rmSync(base, { recursive: true, force: true });
        }
      }
    }
    console.log(`${product}: ${JSON.stringify(c)}`);
  }
  typeCheckProgram('narrow');
  console.log(`differences: ${diffs.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
  for (const d of diffs.slice(0, Number(process.env.P4_SHOW) || 40)) console.log(`  ${d}`);
  process.exitCode = diffs.length ? 1 : 0;
}
