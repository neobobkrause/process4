# A notify run's cost (12 Dec 2026)

One run on civicsmith, measured by PROCESS: `p4 notify 2367`, provider `extraction`, 2,528 s in all.

## Measured (the run's times line and output)

- The reader: 338 s.
- The reasons sent to the store: 539 s, and 222 s more said as "the job blocks" (the second send was not marked). Together
  2,812 `notice.reasons` POSTs, 684 MB.
- The answers: 1,213 s, the 20-minute budget (`P4_ANSWER_BUDGET_MS`) used whole. 51 of 92 told modules answered; the
  sweep of the waiting notices answered 0 of 1,455.
- About 410 MB printed to the run's output.

## The cause

A reason that names no one item (`found: 'any change'`: a place outside the coding standard, an order fault, a module
with no uses set) carried the provider's whole changed-item list twice: in `items`, and in `why`, which began with every
item's name (tool/lib/notice/notice.mjs, `itemsOf` and `anyChange`). For `extraction` that was about 10.8 kB and 10 kB in
each reason. A told module holds one such reason for each of its places, so its reasons grew with (its places) x (the
provider's changed items): one told module (`plane`) had 325 MB of reasons. Each was sent to the store whole, and
`noticeTextLines` printed one line a reason with its `why`; a line is cut only above 20,000 characters, and the number of
lines had no bound.

## Changed (tool only; branch work/notice-reason-size-12dec)

- `why` begins with the count, "<n> item(s) of <module> changed". The list is carried once for each changed module in a told
  module's reasons, in `items` of its first such reason; the ones after carry none (tool/lib/notice/anychange.mjs).
- Readers. The related tests are picked from `item`, `places`, `whole`, `noUsesFile`, `mock`, `outside` and `orderFault`
  (related.mjs), never from `items` or `why`: the pick is the same, proved on a fixture against the earlier form. The
  store's views take a told module's items from `item` and `items` of all its reasons together (jobevents.mjs
  `noticeBody`): the same body, so the same event key. No other reader reads either field; `related --reasons` and
  `open` print a reason as it is held.
- The printout: under a told module no reason prints an item list (the changed items are printed once, above), and of its
  reasons that name no one item the first 20 are printed, the rest counted. A reason that names an item is always printed.
- The times line: the second send is counted with "the reasons sent to the store", and each event posted is a request.
  A related run whose check did not exit 0 says "its check exited N" and the check's last line (240 characters at most),
  not always "its check found a disagreement".
- A merge told before and told again: the store holds its sets in the earlier form, under another digest. `sendReasons`
  works out the earlier form's digest of this run's reasons; where it is the store's, the set is the same: nothing is
  sent, the pointers stand, no job's notice count rises. Sets held in the earlier form read as before.

## Measured after (a made-up product: 300 changed items, one told module with 50 places outside the standard)

| | before | after |
|---|---|---|
| the told module's reasons, as JSON | 284,433 characters | 13,783 |
| printed under the told module | 135,540 characters, 50 lines | 2,878, 21 lines |

With 10 changed items the 49 reasons after the first take the same space as with 300, give or take the count's digits.
Not measured on civicsmith: by the same arithmetic `plane`'s 325 MB would be near 4 MB (about 250 characters a reason).

## Not changed, and to decide

- build/05b-pull-request-comments.md, section 5, says a reason of `any change` holds "`items`, the provider's changed
  items, where any". After this change only the first such reason for each changed module in a told module's reasons
  holds them. The sentence is the owner's to change (a build text).
- **OPEN: the answering budget and the queue, with the owner.** 1,213 s answered 51 of 92 and the sweep 0 of 1,455: the
  20 minutes do not cover one merge's told modules, so the waiting notices are never reached.
