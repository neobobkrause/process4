// The form of a reason that names no one item (`found: 'any change'`: a place outside the standard, an order fault, a
// module with no uses file, a mock), and the form it had before 12 Dec 2026.
//
// Before, each such reason carried the provider's whole changed-item list twice: `items`, and `why` beginning with every
// item's name. A told module with many places then held (its places) x (the provider's changed items): civicsmith's
// `notify 2367` sent 684 MB to the store and printed 410 MB (process/research/notify-run-cost-12dec.md). Now:
//   - `why` begins with the count, "<n> item(s) of <module> changed" (itemsChanged);
//   - `items` is carried once for each changed module in a told module's reasons, on the first such reason for it; the ones
//     after carry none. Where no item changed, each reason carries `items: []` and its words, as before.
// No reader picks tests from `items` or `why` (related.mjs reads `item`, `places`, `whole`, `noUsesFile`, `mock`, `outside`,
// `orderFault`); the store's views take a told module's items from every reason's `item` and `items` together
// (jobevents.mjs noticeBody), which the first reason's list gives as before. Both forms read everywhere.
import { createHash } from 'node:crypto';

/** How a reason of any change says what changed: the count of the module's changed items, never their names. */
export const itemsChanged = (n, module) => `${n} item${n === 1 ? '' : 's'} of ${module} changed`;

/** The words a reason of the earlier form began with: every changed item's name. */
const namedChanged = (items) => `${items.join(', ')} changed`;

const any = (r) => !!r && typeof r === 'object' && r.found === 'any change' && typeof r.item !== 'string' && typeof r.module === 'string';

/**
 * A told module's reasons in the form the tool gave them before 12 Dec 2026, key for key: each reason of any change with the
 * module's changed items (those its first such reason carries) and its `why` beginning with their names. A reason already
 * in that form, and every other reason, is given as it is. Only for knowing a set the store holds in that form as the same
 * set (noticestore.mjs sendReasons), and for the tests that prove the forms equal.
 */
export function earlierForm(reasons) {
  const lists = new Map();
  for (const r of reasons || []) if (any(r) && Array.isArray(r.items) && r.items.length && !lists.has(r.module)) lists.set(r.module, r.items);
  return (reasons || []).map((r) => {
    const items = any(r) ? lists.get(r.module) : null;
    if (!items) return r;
    const counted = itemsChanged(items.length, r.module);
    const why = typeof r.why === 'string' && (r.why === counted || r.why.startsWith(`${counted};`)) ? `${namedChanged(items)}${r.why.slice(counted.length)}` : r.why;
    if (Array.isArray(r.items) && why === r.why) return r;
    const { module, items: own, ...rest } = r;
    return { module, items: own ?? items, ...rest, ...('why' in r ? { why } : {}) };
  });
}

/**
 * The digest a set of these reasons had in the earlier form (noticestore.mjs reasonsSet: the sha256 of the reasons' JSON),
 * worked out a reason at a time, as that text can be hundreds of megabytes; and its length in characters.
 */
export function earlierDigest(reasons) {
  const h = createHash('sha256');
  let bytes = 2;
  h.update('[');
  earlierForm(reasons).forEach((r, i) => { const t = `${i ? ',' : ''}${JSON.stringify(r)}`; bytes += t.length; h.update(t); });
  h.update(']');
  return { digest: h.digest('hex'), bytes };
}

/**
 * A reason's `why` for a printout: never an item list. A reason of the earlier form, whose words begin with every changed
 * item's name, is said with their count.
 */
export function whyShown(r) {
  const why = r?.why;
  if (typeof why !== 'string' || !any(r) || !Array.isArray(r.items) || !r.items.length) return why;
  const named = namedChanged(r.items);
  return why.startsWith(named) ? `${itemsChanged(r.items.length, r.module)}${why.slice(named.length)}` : why;
}
