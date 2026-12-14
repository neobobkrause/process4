// The reading of notify (command 11), run in a process of its own: running out of memory ends V8 at once, beyond any
// catch, so notify reads the product here and says plainly when this process could not finish. Reads, on standard
// input, { dirB, dirA, mods, named, sameAs, out }: the product written out before and after the merge; the modules to
// read that were there before, each { module, filesChanged, conversion }; the items whose meaning ARCH named or the pull
// request declared; those it records as keeping their domain and range; where given, the only modules that may be told
// (`mayTell`: those whose conversion may have merged), and the only modules whose uses files are read (`usesOnly`: notify's
// targeted read, usesstore.mjs targetUses), with, in store mode, the modules with a set on each side (`usesHeld`: { before,
// after }; usesread.mjs storeSides); and the file to write the notices into. Its last line names the modules whose uses
// files it read; after each module's notice comes its interface record after the change ({ iface: { module, record } }).
//
// In two steps in one process (`--staged <file of the input>`, notify.mjs readerOf; process/research/notify-algorithm-12dec.md,
// change C): what changed in each module is worked out first and written as facts ({ facts } lines into `factsOut`, then
// `p4-facts` on standard output), for notify to read only the rows of the uses the notice can use; the process then waits
// for one line on standard input ({ usesOnly, usesHeld }, the folders filled meanwhile) and writes the notices, each from the
// changed items it worked out for the facts, so they are worked out once. Standard input closed with no line: it ends, nothing written.
//
// The notices are written into that file one JSON line at a time (noticeLines), never as one text: a notice of an early
// provider can tell a hundred modules, each reason carrying the changed item's parts before and after, and one text of
// them all passes the language's longest string (civicsmith, 26 Nov 2026: "RangeError: Invalid string length"). Each
// changed item's before and after are written once, on its own line; a reason that carries them names that line.
import { closeSync, openSync, readFileSync, readSync, writeFileSync, writeSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadTree } from './model.mjs';
import { changedItems, notice, USES_READ } from './notice.mjs';
import { meansSideOf, moduleMeans } from './means.mjs';
import { encodeRecord, interfaceRecord } from './iface.mjs';
import { whileFilesStay } from './ts.mjs';
import { Fail, sleep } from '../util.mjs';
import { fitReason } from '../noticecomments.mjs';
import * as times from '../times.mjs';

/**
 * One notice as JSON lines: { notice } (the report, its changed items and told modules written as null), then { changed } for
 * each changed item, then { told } for each told module, whose reasons carry `ba: <index of the changed item>` where
 * their before and after are that item's own (written there as null).
 */
export function* noticeLines(report) {
  // a before and after that no comment holds are left out before they are written (fitReason): a reason that shares them
  // with its changed item loses them as the item does
  const changed = report.changed.map(fitReason);
  const told = report.told.map((t) => ({ ...t, reasons: t.reasons.map(fitReason) }));
  yield JSON.stringify({ notice: { ...report, changed: null, told: null } });
  const index = new Map();
  for (const [i, c] of changed.entries()) {
    if (c.before !== undefined && !index.has(c.before)) index.set(c.before, i);
    yield JSON.stringify({ changed: c });
  }
  for (const t of told) {
    const reasons = t.reasons.map((r) => {
      const i = r.before === undefined ? undefined : index.get(r.before);
      // in their places, so that the reason read back is written as it was
      return i === undefined || changed[i].after !== r.after ? r : { ...r, before: null, after: null, ba: i };
    });
    yield JSON.stringify({ told: { ...t, reasons } });
  }
}

/** Reads a file of JSON lines a part at a time, so that no text of the whole file is made; calls `each` with each line's value. */
export function readLines(file, each, size = 1 << 24) {
  const fd = openSync(file, 'r');
  try {
    const chunk = Buffer.alloc(size);
    let held = [];
    for (let n; (n = readSync(fd, chunk, 0, chunk.length, null)) > 0;) {
      let start = 0;
      for (let nl = chunk.indexOf(10, 0); nl !== -1 && nl < n; nl = chunk.indexOf(10, start)) {
        const line = held.length ? Buffer.concat([...held, chunk.subarray(start, nl)]) : chunk.subarray(start, nl);
        held = [];
        if (line.length) each(JSON.parse(line.toString('utf8')));
        start = nl + 1;
      }
      if (start < n) held.push(Buffer.from(chunk.subarray(start, n)));
    }
    if (held.length) each(JSON.parse(Buffer.concat(held).toString('utf8')));
  } finally {
    closeSync(fd);
  }
}

/**
 * The notices written by noticeLines, read back: each report as notice() returned it, its reasons' before and after
 * the changed item's own (one object each, not a copy for each told module).
 */
export function readNoticeLines(file) {
  const reports = [];
  let r = null;
  readLines(file, (x) => {
    if (x.usesRead) { reports.usesRead = x.usesRead; return; }
    if (x.iface) { (reports.iface ||= []).push(x.iface); return; }
    if (x.notice) { r = Object.assign(x.notice, { changed: [], told: [] }); reports.push(r); return; }
    if (x.changed) { r.changed.push(x.changed); return; }
    const reasons = x.told.reasons.map((y) => {
      if (y.ba === undefined) return y;
      const { ba, ...rest } = y;
      rest.before = r.changed[ba].before;
      rest.after = r.changed[ba].after;
      return rest;
    });
    r.told.push({ ...x.told, reasons });
  });
  return reports;
}

/**
 * What changed in one module, as far as it decides which rows of the other modules' uses the notice can read (usesread.mjs
 * narrowSides): its changed items that tell, the handle kinds a changed member is of, whether an item changed only inside
 * kinds told member by member, and its new items. Worked out from the module's own code on both sides, as the notice works
 * it out (changedItems): no uses file is read.
 */
export function changedFacts(treeB, treeA, m, named = [], sameAs = []) {
  return factsOf(changedOf(treeB, treeA, m, named, sameAs));
}

/** One module's changed items, with what of the merge the notice works them out with (changedItems, as notice() calls it). */
const changedOf = (treeB, treeA, m, named, sameAs) => changedItems(treeB, treeA, m.module, {
  named: named.filter((n) => n.module === m.module || !n.module), conversion: m.conversion, sameAs: sameAs.filter((x) => x.module === m.module || !x.module),
});

/** The facts of a module's changed items (changedFacts). */
function factsOf(mine) {
  const telling = mine.changed.filter((c) => c.tells);
  return {
    module: mine.module, telling: [...new Set(telling.map((c) => c.item))], handles: [...new Set(telling.filter((c) => c.handle).map((c) => c.handle.item))],
    through: telling.some((c) => !!c.through), fresh: mine.fresh,
  };
}

// One line of standard input, read as it comes (the process waits for it); null where the input ends before a line does.
function lineOfInput() {
  const held = [];
  const chunk = Buffer.alloc(1 << 16);
  for (;;) {
    let n;
    try { n = readSync(0, chunk, 0, chunk.length, null); } catch (e) {
      if (e.code === 'EAGAIN') { sleep(20); continue; }
      if (e.code === 'EOF') return null;
      throw e;
    }
    if (n === 0) return null;
    const nl = chunk.subarray(0, n).indexOf(10);
    if (nl === -1) { held.push(Buffer.from(chunk.subarray(0, n))); continue; }
    held.push(Buffer.from(chunk.subarray(0, nl)));
    return Buffer.concat(held).toString('utf8');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const staged = process.argv[2] === '--staged';
  const input = JSON.parse(readFileSync(staged ? process.argv[3] : 0, 'utf8'));
  const { dirB, dirA, mods, named = [], sameAs = [], mayTell = null, factsOnly = false, recordsOnly = false, out } = input;
  let { usesOnly = null, usesHeld = null } = input;
  // A timed run (times.mjs; notify sets P4_TIMES_OF): this process's times go back on one line of standard error, last, and
  // its running line goes to notify's own standard error (descriptor 3) where notify handed it on.
  const timer = () => { if (process.env.P4_TIMES_OF) times.begin({ say: process.env.P4_NOTE_FD === '3' ? (line) => { try { writeSync(3, `${line}\n`); } catch { /* not handed on */ } } : () => {} }); };
  timer();
  let stopped = false;
  try {
    const [treeB, treeA] = times.timed('module lists read', () => [recordsOnly ? null : loadTree(dirB), loadTree(dirA)]);
    // each module's changed items as worked out for the facts, for its notice (the two steps in one process)
    const worked = new Map();
    if (staged) {
      // the two folders stay as they are while the changed modules' code is read (no uses file is read)
      whileFilesStay(() => {
        const lines = [];
        for (const m of mods) {
          const mine = times.timed('changed items worked out', () => changedOf(treeB, treeA, m, named, sameAs));
          worked.set(m.module, mine);
          lines.push(`${JSON.stringify({ facts: factsOf(mine) })}\n`);
        }
        writeFileSync(input.factsOut, lines.join(''));
      });
      // this step's times go with the facts; the step after is timed anew, so the wait between is no part of either
      const r = times.report();
      if (r) { try { writeFileSync(`${input.factsOut}.times`, JSON.stringify(r)); } catch { /* the times are lost, nothing else */ } }
      times.end();
      writeSync(1, 'p4-facts\n');
      const line = lineOfInput();
      if (line === null) stopped = true;
      else ({ usesOnly = null, usesHeld = null } = JSON.parse(line));
      timer();
    }
    if (!stopped) {
      const fd = openSync(out, 'w');
      try {
        // the two folders stay as they are while they are read: the programs of every module share what they read of them
        whileFilesStay(() => {
          // asked first, for what changed alone (`factsOnly`): notify then reads only the rows of the uses the notice can use
          if (factsOnly) {
            for (const m of mods) writeSync(fd, `${JSON.stringify({ facts: times.timed('changed items worked out', () => changedFacts(treeB, treeA, m, named, sameAs)) })}\n`);
            return;
          }
          // the interface records alone (`recordsOnly`: a merge under a purpose that sends no notices): each module's means
          // after the merge, and no changed item, user or notice worked out
          if (recordsOnly) {
            for (const m of mods) {
              if (treeA.byId.has(m.module)) times.timed('means worked out', () => moduleMeans(treeA, m.module));
              const side = meansSideOf(treeA, m.module);
              if (side) writeSync(fd, `${JSON.stringify({ iface: { module: m.module, record: encodeRecord(interfaceRecord(side, m.module)) } })}\n`);
            }
            return;
          }
          for (const m of mods) {
            const report = notice(treeB, treeA, m.module, {
              named: named.filter((n) => n.module === m.module || !n.module), filesChanged: m.filesChanged, conversion: m.conversion,
              sameAs: sameAs.filter((x) => x.module === m.module || !x.module), mayTell, usesOnly, usesHeld, changed: worked.get(m.module) ?? null,
            });
            for (const line of noticeLines(report)) writeSync(fd, `${line}\n`);
            // the module's interface record after the merge, from the means worked out for the notice (design part 2 §10, rule 6;
            // iface.mjs): notify sends it to the store, for a later push's preflight to compare with
            const side = meansSideOf(treeA, m.module);
            if (side) writeSync(fd, `${JSON.stringify({ iface: { module: m.module, record: encodeRecord(interfaceRecord(side, m.module)) } })}\n`);
          }
        });
        if (!factsOnly && !recordsOnly) writeSync(fd, `${JSON.stringify({ usesRead: [...USES_READ].sort() })}\n`);
      } finally {
        closeSync(fd);
      }
    }
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    process.stderr.write(`p4-fail: ${e.message}\n`);
    process.exitCode = 2;
  } finally {
    const r = times.report();
    if (r) { try { process.stderr.write(`${times.timesLine(r)}\n`); } catch { /* the times are lost, nothing else */ } }
  }
}
