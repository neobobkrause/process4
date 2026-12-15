// A module's uses data, from the reference reader of notice/refs.mjs (the reading a push and a merge turn into uses rows),
// for the tool's tests.
import { moduleMeans } from '../lib/notice/means.mjs';
import { readReferences } from '../lib/notice/refs.mjs';

/** A module's uses data as the reader reads it from the code (what a uses file held). */
export function usesData(tree, moduleId, commit = 'test') {
  const r = readReferences(tree, moduleId);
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
