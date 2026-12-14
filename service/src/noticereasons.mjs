// A notice's full reasons in the store (the owner's decision of 10 Dec 2026; process/research/notice-reasons-store-10dec.md).
// The unit is one set for each (merged pull request, provider, told module): the told module's reasons for that notice, whole
// and in order. The tool sends a set as `notice.reasons {pr, provider, module, digest, part, of, count, bytes, text}` events:
// `text` is one piece of the reasons' JSON (pieces 1..of, joined in order, are the JSON of the reasons array), `digest` the
// sha-256 of that whole JSON, `count` its reasons and `bytes` its length in characters. A piece is cut so that its event's
// body stays under the object's bound for one event.
//
// As with the interface records (iface.mjs) the text stays in its event's body and the fold keeps a small index without it,
// `s.notice_reasons["<pr>:<provider>:<module>"]`:
//   { digest, of, count, bytes, seqs, have, complete, retired, seq, at, old, next? }
// `seqs[part - 1]` is the event holding that piece (0 where it has not come). A set is known by its digest and `of`. The newest
// complete set wins: while a complete set stands, another one arriving is collected in `next` and takes its place only once
// every piece of it has come; where none is complete yet, a different set arriving replaces the one arriving. `old` names the
// events of sets replaced (and pieces sent twice) whose bodies still hold their text. The fold never reads `text` (the object
// drops it before a refold, worker.js FOLD_BODY). A retired set keeps its digest and counts and names no piece (`retired`,
// not `complete`); a refold reads that from its stubs, so it gives the same index; and pieces of it sent again (under keys of
// that run) make it held again.
//
// `notice.carried {job, module, notices: [{from, merged}]}` says which job answers which sets (the store cannot see a job
// block): indexed in `s.notice_carried["<merged>:<from>:<module>"] = { job, seq }`, the newest standing, until that job merges
// or closes with nothing to change. A set is retired to stubs (reasonsFollow) when its job so ends, when a `notice.cleared
// {module, notices}` names it and no job carries it (a job closed unmerged carries nothing: liveCarrier), and when a newer
// whole set replaces it. A retired set no job carries then leaves the index (reasonsPrune), its stubs kept in the log.
//
// `notice.carried` may name the job's notice count, `seq` (the tool's from 12 Dec; process/research/notice-answer-design-12dec.md
// §2): a carry with one is taken only by a job the store does not hold ended, and the job's row then keeps `notice_seq` (the
// largest) and `notices` (the union, [{from, merged}]) while it is open; at its end (merge or close) both stop counting, and
// what it carried stays on the row as `carried`, so a head read still names a carrier whose index entry its merge took away.
// A carry without `seq` (the tool before) folds as it did: indexed, the job's row untouched.
//
// `notice.answered {pr, provider, module, commit, files, passed: true, count}` (design §1): the told module's related tests
// passed on the tranche's commit, so the notice is answered without a job. Indexed in `s.notice_answered[<key>] =
// { commit, at, seq }`; it steps no machine. Its set, where one is held, is retired as a cleared one is (no job carrying it).
//
// The indexes are made only when the first such event comes, so a log without one folds to the very state it folded to before.

const MODULE = /^[a-z0-9-]{1,100}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const whole = (n, least = 0) => Number.isInteger(n) && n >= least;

/** The most pieces one set may have (at about 240 KB a piece, some 4.5 GB). */
export const REASONS_PARTS_MAX = 20000;
/** The most notices one `notice.carried` names. */
export const CARRIED_MAX = 2000;
/** The most of the pieces' text one read answers (as the uses reads' page), one piece at least. */
export const REASONS_PAGE_BYTES = 4 * 1024 * 1024;

/** The index key of a set. */
export const reasonsKey = (pr, provider, module) => `${pr}:${provider}:${module}`;

/** Validation of a `notice.reasons` body (reducer.mjs validate); throws a plain message. */
export function reasonsValid(b) {
  const ok = whole(b.pr, 1) && MODULE.test(b.provider ?? '') && MODULE.test(b.module ?? '') && typeof b.digest === 'string' && DIGEST.test(b.digest)
    && whole(b.of, 1) && b.of <= REASONS_PARTS_MAX && whole(b.part, 1) && b.part <= b.of && whole(b.count) && whole(b.bytes)
    && typeof b.text === 'string' && b.text.length <= b.bytes && b.retired === undefined;
  if (!ok) throw new Error('notice.reasons: {pr, provider, module, digest, part (1 to of), of, count, bytes, text}');
}

/** Validation of a `notice.carried` body (`seq`, the job's notice count, may be left out). */
export function carriedValid(b) {
  const ok = whole(b.job, 1) && MODULE.test(b.module ?? '') && Array.isArray(b.notices) && b.notices.length >= 1 && b.notices.length <= CARRIED_MAX
    && b.notices.every((n) => n && MODULE.test(n.from ?? '') && whole(n.merged, 1)) && (b.seq === undefined || whole(b.seq, 1));
  if (!ok) throw new Error('notice.carried: {job, module, notices: [{from, merged}], seq?}');
}

/** The most test files one `notice.answered` names, and the longest name. */
export const ANSWERED_FILES_MAX = 5000;
const FILE_MAX = 1000;
const COMMIT = /^[0-9a-f]{40,64}$/;

/** Validation of a `notice.answered` body: a pass of the told module's related tests on a commit answers the notice. */
export function answeredValid(b) {
  const ok = whole(b.pr, 1) && MODULE.test(b.provider ?? '') && MODULE.test(b.module ?? '') && typeof b.commit === 'string' && COMMIT.test(b.commit)
    && Array.isArray(b.files) && b.files.length <= ANSWERED_FILES_MAX && b.files.every((f) => typeof f === 'string' && f.length >= 1 && f.length <= FILE_MAX)
    && b.passed === true && whole(b.count);
  if (!ok) throw new Error('notice.answered: {pr, provider, module, commit, files: [test files], passed: true, count}');
}

const fresh = (b) => ({ digest: b.digest, of: b.of, count: b.count, bytes: b.bytes, seqs: new Array(b.of).fill(0), have: 0, complete: false, retired: false });
const held = (x) => (x.retired ? [] : x.seqs.filter(Boolean));
// A retired set in the index: its digest and counts, and no piece. The same whether the object retired it (reasonsRetire) or
// a refold met its stubs, so the two give one state; a piece of it sent again starts it afresh.
function retiredForm(x) {
  x.retired = true;
  x.seqs = new Array(x.of).fill(0);
  x.have = 0;
  x.complete = false;
  delete x.seq;
  delete x.at;
}

/** The fold of a `notice.reasons` piece (a retired stub folds as its piece did: the fold reads no text). */
export function applyReasons(s, ev) {
  const b = ev.body;
  const idx = (s.notice_reasons ||= {});
  const k = reasonsKey(b.pr, b.provider, b.module);
  const e = idx[k] || (idx[k] = { ...fresh(b), old: [] });
  const is = (x) => !!x && x.digest === b.digest && x.of === b.of;
  let set;
  if (is(e)) set = e;
  else if (!e.complete) {
    // no set is complete yet: a different one arriving replaces the one arriving
    e.old.push(...held(e));
    Object.assign(e, fresh(b));
    set = e;
  } else {
    // a complete set stands until another is complete
    if (!is(e.next)) { if (e.next) e.old.push(...held(e.next)); e.next = fresh(b); }
    set = e.next;
  }
  if (b.retired) {
    // a stub: its set was retired, unless it is a piece sent twice, whose first stands
    if (!set.retired && !set.seqs[b.part - 1]) retiredForm(set);
    return;
  }
  // a piece of a retired set, sent again: the set is held again, from this piece on
  if (set.retired) set.retired = false;
  // a piece the set holds already, sent again under another key: the first stands
  if (set.seqs[b.part - 1]) { e.old.push(ev.seq); return; }
  set.seqs[b.part - 1] = ev.seq;
  set.have += 1;
  set.seq = ev.seq;
  set.at = ev.at;
  if (set.have < set.of) return;
  set.complete = true;
  if (set === e) return;
  e.old.push(...held(e));
  delete e.next;
  Object.assign(e, set);
}

/** A piece the index holds already, of a set not retired: sent again, it changes nothing (reducer.mjs repeated). */
export function reasonsHeld(s, b) {
  const e = s.notice_reasons?.[reasonsKey(b.pr, b.provider, b.module)];
  const is = (x) => !!x && x.digest === b.digest && x.of === b.of;
  const set = is(e) ? e : is(e?.next) ? e.next : null;
  return !!set && !set.retired && !!set.seqs[b.part - 1];
}

/** A carry the index (and the open job's row, for a counted one) holds already. */
export function carriedHeld(s, b) {
  const counted = b.seq !== undefined;
  const j = counted ? s.jobs?.[String(b.job)] : null;
  if (j && j.state !== 'open') return true;
  if (!b.notices.every((n) => s.notice_carried?.[reasonsKey(n.merged, n.from, b.module)]?.job === b.job)) return false;
  if (!j) return true;
  const have = new Set((j.notices || []).map(noticeKey));
  return (j.notice_seq || 0) >= b.seq && b.notices.every((n) => have.has(noticeKey(n)));
}

/** A clearing with nothing left to retire or take out of the index. */
export function clearedHeld(s, b) {
  return b.notices.every((n) => {
    const k = reasonsKey(n.merged, n.from, b.module);
    const e = s.notice_reasons?.[k];
    return !e || liveCarrier(s, k) || (e.retired && !!e.next);
  });
}

const noticeKey = (n) => `${n.merged}:${n.from}`;

/**
 * The fold of a `notice.carried`: each named set's job, the newest standing. One that names the job's notice count (`seq`)
 * is not taken by a job the store holds ended, and is kept on an open job's row: `notice_seq` the largest, `notices` the union.
 */
export function applyCarried(s, ev) {
  const b = ev.body;
  const counted = b.seq !== undefined;
  const j = counted ? s.jobs?.[String(b.job)] : null;
  if (j && j.state !== 'open') return; // a carry to an ended job: it answers nothing now (the tool takes the module as having none)
  const idx = (s.notice_carried ||= {});
  for (const n of b.notices) idx[reasonsKey(n.merged, n.from, b.module)] = { job: b.job, seq: ev.seq };
  if (!j) return;
  j.notice_seq = Math.max(j.notice_seq || 0, b.seq);
  const notices = [...(j.notices || [])];
  const have = new Set(notices.map(noticeKey));
  for (const n of b.notices) if (!have.has(noticeKey(n))) { have.add(noticeKey(n)); notices.push({ from: n.from, merged: n.merged }); }
  j.notices = notices;
}

/**
 * A job ended (merged, or closed in any way): its notices and its notice count stop counting. What it carried stays on the row
 * as `carried`, so a head read names the carrier after its merge took the index entry away. A row with no notices is left as
 * it is (a log with no counted carry folds as before).
 */
export function carriedRowEnded(j) {
  if (!j || !j.notices) return;
  j.carried = j.notices;
  delete j.notices;
  delete j.notice_seq;
}

/** The fold of a `notice.answered`: the answer indexed, the newest standing; its set, retired already and carried by no job, goes. */
export function applyAnswered(s, ev) {
  const b = ev.body;
  const k = reasonsKey(b.pr, b.provider, b.module);
  (s.notice_answered ||= {})[k] = { commit: b.commit, at: ev.at, seq: ev.seq };
  if (s.notice_reasons) reasonsPrune(s, [k]);
}

/**
 * A job merged, or closed with nothing to change: the sets it carried are answered, and the index names it for them no
 * longer (the object then retires their bodies, reasonsFollow). A log with no `notice.carried` is left as it is.
 */
export function carriedEnded(s, job) {
  const idx = s.notice_carried;
  if (!idx) return;
  const ended = [];
  for (const k of Object.keys(idx)) if (idx[k].job === job) { delete idx[k]; ended.push(k); }
  reasonsPrune(s, ended); // where the set is retired already (a refold reads its stubs), its entry goes now
}

/** The fold of a `notice.cleared`: the sets it names that are retired already, and carried by no job, go (reasonsPrune). */
export function applyCleared(s, ev) {
  const b = ev.body;
  if (s.notice_reasons) reasonsPrune(s, b.notices.map((n) => reasonsKey(n.merged, n.from, b.module)));
}

/** Validation of a `notice.cleared` body: a module's notices taken from the waiting work unanswered. */
export function clearedValid(b) {
  const ok = MODULE.test(b.module ?? '') && Array.isArray(b.notices) && b.notices.length >= 1 && b.notices.length <= CARRIED_MAX
    && b.notices.every((n) => n && MODULE.test(n.from ?? '') && whole(n.merged, 1));
  if (!ok) throw new Error('notice.cleared: {module, notices: [{from, merged}]}');
}

/**
 * Whether a job still carries the set: `notice.carried` names one, and the store does not hold that job closed (a job closed
 * unmerged answered nothing; a job the store never saw open is taken to carry it). A merged job's carrying is gone already.
 */
export function liveCarrier(s, k) {
  const c = s.notice_carried?.[k];
  if (!c) return false;
  const j = s.jobs?.[String(c.job)];
  return !(j && j.state === 'closed');
}

/**
 * The index entries of sets no reader needs any more go (fault 3, 10 Dec): a set retired (its text out of the log already)
 * that no job carries and no newer set is arriving beside; with it, the carrying a closed job left. Called by the fold at the
 * events that end a set (a carrying job's merge or nothing-to-change close, a clearing) and by the object right after it
 * retires a set at such an event, so the kept state and a refold (where the stubs fold retired) drop the same entries. A read
 * of a dropped set answers { none: true } where it answered { retired: true }; a reader takes both as no whole set (the whole
 * module's tests run; notify sends the set again).
 */
export function reasonsPrune(s, keys) {
  for (const k of keys || []) {
    const e = s.notice_reasons?.[k];
    if (!e || !e.retired || e.next || liveCarrier(s, k)) continue;
    delete s.notice_reasons[k];
    if (s.notice_carried) delete s.notice_carried[k];
  }
}

/**
 * Before an event is folded: the sets it may make needless, for reasonsFollow. A piece's own set (a newer whole set replaces
 * an older); the sets a job carries, at its merge or close; the sets a `notice.cleared` names, and the set a
 * `notice.answered` names, that no job carries. Null
 * where the log holds no set.
 */
export function reasonsTouched(s, ev) {
  if (!s.notice_reasons) return null;
  const b = ev.body || {};
  switch (ev.kind) {
    case 'notice.reasons': return { replaced: [reasonsKey(b.pr, b.provider, b.module)] };
    case 'job.merged': case 'job.closed': {
      const keys = Object.keys(s.notice_carried || {}).filter((k) => s.notice_carried[k].job === b.pr);
      return keys.length ? { carried: keys } : null;
    }
    // a set whose carrier closed unmerged is carried by no job: the notice waits again, and its clearing retires it
    case 'notice.cleared': return { cleared: b.notices.map((n) => reasonsKey(n.merged, n.from, b.module)).filter((k) => !liveCarrier(s, k)) };
    // a notice answered by its related tests: its set, where one is held, is needed no more unless a job carries it
    case 'notice.answered': { const k = reasonsKey(b.pr, b.provider, b.module); return liveCarrier(s, k) ? null : { answered: [k] }; }
    default: return null;
  }
}

/**
 * After the event is folded, inside its transaction: the bodies of the sets it made needless are retired to stubs. A set a
 * newer whole one replaced; a set whose job the fold no longer names for it (the job merged, or closed with nothing to
 * change: a job closed otherwise keeps its sets); a set cleared from the waiting work, or answered by its related tests
 * (`notice.answered`), that no job carries. A set the one
 * job the newest `notice.carried` names for it still carries is not among them. The tool sends `notice.cleared` for entries
 * it has taken out of the waiting work; should anything still name a set retired here, its readers run the whole module's
 * tests, and `notify` run again for that merge sends the set again. Answers { events, bytes }.
 */
export function reasonsFollow(q, s, touched) {
  const out = { events: 0, bytes: 0 };
  const add = (r) => { out.events += r.events; out.bytes += r.bytes; };
  for (const k of touched?.replaced || []) if (s.notice_reasons?.[k]?.old.length) add(reasonsRetire(q, s, k, { replaced: true }));
  for (const k of touched?.carried || []) if (!s.notice_carried?.[k] && s.notice_reasons?.[k] && !s.notice_reasons[k].retired) add(reasonsRetire(q, s, k));
  for (const k of [...(touched?.cleared || []), ...(touched?.answered || [])]) if (s.notice_reasons?.[k] && !s.notice_reasons[k].retired) add(reasonsRetire(q, s, k));
  reasonsPrune(s, [...(touched?.carried || []), ...(touched?.cleared || []), ...(touched?.answered || [])]);
  return out;
}

/**
 * Retires the bodies of a set's events to stubs (their fields but the text, `retired: true`), so the log keeps the counts and
 * the digest and no longer the reasons: the events of the sets it replaced (`old`), and, unless `replaced` alone is asked,
 * the standing set's own, which the index then says is `retired`. A set still arriving beside it (`next`) is left. To be
 * called inside the transaction of the event that makes the set needless (reasonsFollow). Answers { events, bytes } (stubs
 * made, bytes freed).
 */
export function reasonsRetire(q, s, key, { replaced = false } = {}) {
  const e = s.notice_reasons?.[key];
  const out = { events: 0, bytes: 0 };
  if (!e) return out;
  const seqs = [...e.old, ...(replaced ? [] : held(e))];
  for (const seq of seqs) {
    const r = q("SELECT body FROM events WHERE seq = ? AND kind = 'notice.reasons'", seq)[0];
    if (!r) continue;
    const { text, ...rest } = JSON.parse(r.body);
    if (text === undefined) continue;
    const stub = JSON.stringify({ ...rest, retired: true });
    q('UPDATE events SET body = ? WHERE seq = ?', stub, seq);
    out.events += 1;
    out.bytes += r.body.length - stub.length;
  }
  e.old = [];
  if (!replaced) retiredForm(e);
  return out;
}

const haveOf = (x) => x.seqs.flatMap((seq, i) => (seq ? [i + 1] : []));

// A carrier named on an ended job's row (`carried`, carriedRowEnded), for the sets whose index entry its end took away: by set,
// the one that answered first (a merge, then a close that found nothing to change), then any close; among equals the newest pr.
// Only the sets of merge `pr` where one is named.
const RANK = (j) => (j.state === 'merged' ? 2 : j.nothing_to_change ? 1 : 0);
function endedCarriers(s, pr = null) {
  const out = new Map();
  for (const j of Object.values(s.jobs || {})) {
    if (!j.carried) continue;
    for (const n of j.carried) {
      if (pr != null && n.merged !== pr) continue;
      const k = reasonsKey(n.merged, n.from, j.module);
      const was = out.get(k);
      if (!was || RANK(j) > RANK(was) || (RANK(j) === RANK(was) && j.pr > was.pr)) out.set(k, j);
    }
  }
  return out;
}

// What carries a set: the job the index names (a job the store does not hold is taken as open, as liveCarrier takes it), else
// one whose row says it carried it when it ended; its state open, merged or closed, or none. `carrier_nothing_to_change`
// where a closed carrier's close found nothing to change (it answered the notice).
function carrierOf(s, k, ended) {
  const c = s.notice_carried?.[k];
  const j = c ? s.jobs?.[String(c.job)] : ended.get(k);
  if (!c && !j) return { carrier: 'none', carrier_job: null };
  const state = j ? j.state : 'open';
  return { carrier: state, carrier_job: c ? c.job : j.pr, ...(state === 'closed' && j.nothing_to_change ? { carrier_nothing_to_change: true } : {}) };
}

/** What the store holds of a notice to a told module beside its set: whether it is answered, and its carrier. */
function heldOf(s, k, ended) {
  return { job: s.notice_carried?.[k]?.job ?? null, answered: !!s.notice_answered?.[k], ...carrierOf(s, k, ended) };
}

/** A set's head as the read answers it: its counts and state, the parts that have come where it is not complete. */
function headOf(s, k, ended) {
  const e = s.notice_reasons[k];
  return {
    digest: e.digest, of: e.of, count: e.count, bytes: e.bytes, complete: e.complete, retired: e.retired, ...heldOf(s, k, ended),
    seq: e.seq, have: e.complete ? e.of : haveOf(e),
    ...(e.next ? { arriving: { digest: e.next.digest, of: e.next.of, count: e.next.count, bytes: e.next.bytes, have: haveOf(e.next) } } : {}),
  };
}

const bad = (msg) => { const e = new Error(msg); e.status = 400; return e; };

/**
 * GET /job-notices?pr=: what the store counts of one job's notices (the tool's jobView, process/research/notice-answer-design-12dec.md
 * §2), as { pr, module, state, merged_at, notice_seq, notices: [{ from, merged, reasons?, digest? }] }, or { none: true } where
 * the store holds no such job. While the job is open, `notice_seq` and `notices` are its row's (a counted `notice.carried`);
 * once it ended they stop counting (0 and none). Each notice names its standing set's count and digest where the index holds
 * the set whole.
 */
export function jobNoticesQuery(s, { pr } = {}) {
  if (!/^[1-9][0-9]{0,15}$/.test(pr ?? '')) throw bad('name pr');
  const j = s.jobs?.[String(pr)];
  if (!j) return { none: true };
  const open = j.state === 'open';
  const notices = (open ? j.notices || [] : []).map((n) => {
    const e = s.notice_reasons?.[reasonsKey(n.merged, n.from, j.module)];
    return { from: n.from, merged: n.merged, ...(e && e.complete && !e.retired ? { reasons: e.count, digest: e.digest } : {}) };
  });
  return { pr: Number(pr), module: j.module, state: j.state, merged_at: j.merged_at ?? null, notice_seq: open ? j.notice_seq || 0 : 0, notices };
}


const on = (x) => ['on', '1', 'true', true].includes(x);
/** The most index entries one page of the listing answers, and by default. */
export const REASONS_LIST_MAX = 2000;
const REASONS_LIST_DEFAULT = 500;
const splitKey = (k) => { const [p, from, told] = k.split(':'); return { pr: Number(p), provider: from, module: told }; };

/**
 * GET /notice/reasons?pr=&provider=&module=[&after=<part>][&cap=<bytes>][&head=on]: the standing set of that notice for that
 * told module, as { pr, provider, module, digest, of, count, bytes, complete, retired, job, answered, carrier, carrier_job,
 * carrier_nothing_to_change?, seq, have, parts: [{part, text}], next }, or { none: true, job, answered, carrier, carrier_job,
 * carrier_nothing_to_change? } where the store holds none. `parts` are the pieces after `after`, in order, of at most `cap`
 * characters of text together (REASONS_PAGE_BYTES at most and by default; one piece at least); `next` is the part to give as
 * `after` for the following page, null at the end. A set not complete, or retired (`retired`, and then not `complete`), gives no pieces; `have` lists the parts
 * that have come. `head=on` gives no pieces. `arriving`, where a newer set is being collected beside a complete one, names
 * its { digest, of, count, bytes, have }. `job` is the job that carries the set (`notice.carried`), null where none is named.
 * `answered`: a `notice.answered` holds the notice answered. `carrier`: the state of the job that carries it, `open`,
 * `merged` or `closed` (a job the store does not hold, named by the index, is taken as `open`; a job ended is found by its
 * row's `carried` after its merge took the index entry away), or `none`; `carrier_job` that job.
 *
 * GET /notice/reasons?pr= alone: the head of every set of that merge, no piece, as { pr, at_seq, sets: [{ provider, module,
 * digest, of, count, bytes, complete, retired, job, answered, carrier, carrier_job, seq, have, arriving? }] }, so a sender asks
 * once what the store lacks; and, after them, an entry { provider, module, none: true, job, answered, carrier, carrier_job }
 * for each told module of the merge the store holds answered or carried with no set (a fresh answer stores none; a merged
 * carrier's set leaves the index). `at_seq` is the log's newest event then.
 *
 * GET /notice/reasons?all=on[&after=<key>][&limit=n]: every entry of the reasons index, across merges, ordered by key
 * (`<pr>:<provider>:<module>`, as strings), no piece, as { at_seq, sets: [{ key, pr, provider, module, ...the head as
 * above }], next }, at most `limit` (REASONS_LIST_MAX, by default 500) a page; `next` is the key to give as `after` for the
 * following page, null at the end. Read-only, for the one-off pass over orphan sets.
 */
export function reasonsQuery(q, s, { pr, provider, module, after, cap, head, all, limit } = {}) {
  if (on(all)) {
    if (after !== undefined && after !== '' && typeof after !== 'string') throw bad('after is a key');
    const most = Math.min(Number(limit) > 0 ? Math.floor(Number(limit)) : REASONS_LIST_DEFAULT, REASONS_LIST_MAX);
    const keys = Object.keys(s.notice_reasons || {}).filter((k) => !after || k > after).sort();
    const page = keys.slice(0, most);
    const ended = endedCarriers(s);
    return { at_seq: s.seq, sets: page.map((k) => ({ key: k, ...splitKey(k), ...headOf(s, k, ended) })), next: keys.length > most ? page[page.length - 1] : null };
  }
  if (!/^[1-9][0-9]{0,15}$/.test(pr ?? '')) throw bad('name pr, and provider and module for one set');
  if (provider === undefined && module === undefined) {
    const lead = `${pr}:`;
    const ended = endedCarriers(s, Number(pr));
    const sets = Object.keys(s.notice_reasons || {}).filter((k) => k.startsWith(lead)).map((k) => {
      const { provider: from, module: told } = splitKey(k);
      return { provider: from, module: told, ...headOf(s, k, ended) };
    });
    // the told modules held answered or carried with no set
    const bare = new Set([...Object.keys(s.notice_answered || {}), ...Object.keys(s.notice_carried || {}), ...ended.keys()]
      .filter((k) => k.startsWith(lead) && !s.notice_reasons?.[k]));
    for (const k of bare) {
      const { provider: from, module: told } = splitKey(k);
      sets.push({ provider: from, module: told, none: true, ...heldOf(s, k, ended) });
    }
    return { pr: Number(pr), at_seq: s.seq, sets };
  }
  if (!MODULE.test(provider ?? '') || !MODULE.test(module ?? '')) throw bad('name pr, provider and module');
  const k = reasonsKey(pr, provider, module);
  const e = s.notice_reasons?.[k];
  const ended = endedCarriers(s, Number(pr));
  if (!e) return { none: true, ...heldOf(s, k, ended) };
  const out = { pr: Number(pr), provider, module, ...headOf(s, k, ended), parts: [], next: null };
  if (!e.complete || e.retired || on(head)) return out;
  const from = after === undefined || after === '' ? 0 : Number(after);
  if (!whole(from)) throw bad('after is a part number');
  const most = Math.min(Number(cap) > 0 ? Number(cap) : REASONS_PAGE_BYTES, REASONS_PAGE_BYTES);
  let size = 0;
  for (let part = from + 1; part <= e.of; part += 1) {
    if (out.parts.length && size >= most) { out.next = part - 1; break; }
    const r = q("SELECT json_extract(body, '$.text') AS text FROM events WHERE seq = ?", e.seqs[part - 1])[0];
    if (typeof r?.text !== 'string') { const err = new Error(`part ${part} of the set is not held`); err.status = 500; throw err; }
    if (out.parts.length && size + r.text.length > most) { out.next = part - 1; break; }
    out.parts.push({ part, text: r.text });
    size += r.text.length;
  }
  return out;
}
