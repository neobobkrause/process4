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
// Both indexes are made only when the first such event comes, so a log without one folds to the very state it folded to before.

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

/** Validation of a `notice.carried` body. */
export function carriedValid(b) {
  const ok = whole(b.job, 1) && MODULE.test(b.module ?? '') && Array.isArray(b.notices) && b.notices.length >= 1 && b.notices.length <= CARRIED_MAX
    && b.notices.every((n) => n && MODULE.test(n.from ?? '') && whole(n.merged, 1));
  if (!ok) throw new Error('notice.carried: {job, module, notices: [{from, merged}]}');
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

/** The fold of a `notice.carried`: each named set's job, the newest standing. */
export function applyCarried(s, ev) {
  const b = ev.body;
  const idx = (s.notice_carried ||= {});
  for (const n of b.notices) idx[reasonsKey(n.merged, n.from, b.module)] = { job: b.job, seq: ev.seq };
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
 * an older); the sets a job carries, at its merge or close; the sets a `notice.cleared` names that no job carries. Null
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
    default: return null;
  }
}

/**
 * After the event is folded, inside its transaction: the bodies of the sets it made needless are retired to stubs. A set a
 * newer whole one replaced; a set whose job the fold no longer names for it (the job merged, or closed with nothing to
 * change: a job closed otherwise keeps its sets); a set cleared from the waiting work that no job carries. A set the one
 * job the newest `notice.carried` names for it still carries is not among them. The tool sends `notice.cleared` for entries
 * it has taken out of the waiting work; should anything still name a set retired here, its readers run the whole module's
 * tests, and `notify` run again for that merge sends the set again. Answers { events, bytes }.
 */
export function reasonsFollow(q, s, touched) {
  const out = { events: 0, bytes: 0 };
  const add = (r) => { out.events += r.events; out.bytes += r.bytes; };
  for (const k of touched?.replaced || []) if (s.notice_reasons?.[k]?.old.length) add(reasonsRetire(q, s, k, { replaced: true }));
  for (const k of touched?.carried || []) if (!s.notice_carried?.[k] && s.notice_reasons?.[k] && !s.notice_reasons[k].retired) add(reasonsRetire(q, s, k));
  for (const k of touched?.cleared || []) if (s.notice_reasons?.[k] && !s.notice_reasons[k].retired) add(reasonsRetire(q, s, k));
  reasonsPrune(s, [...(touched?.carried || []), ...(touched?.cleared || [])]);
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
/** A set's head as the read answers it: its counts and state, the parts that have come where it is not complete. */
function headOf(s, k) {
  const e = s.notice_reasons[k];
  return {
    digest: e.digest, of: e.of, count: e.count, bytes: e.bytes, complete: e.complete, retired: e.retired, job: s.notice_carried?.[k]?.job ?? null,
    seq: e.seq, have: e.complete ? e.of : haveOf(e),
    ...(e.next ? { arriving: { digest: e.next.digest, of: e.next.of, count: e.next.count, bytes: e.next.bytes, have: haveOf(e.next) } } : {}),
  };
}

const bad = (msg) => { const e = new Error(msg); e.status = 400; return e; };

/**
 * GET /notice/reasons?pr=&provider=&module=[&after=<part>][&cap=<bytes>][&head=on]: the standing set of that notice for that
 * told module, as { pr, provider, module, digest, of, count, bytes, complete, retired, job, seq, have, parts: [{part, text}],
 * next }, or { none: true } where the store holds none. `parts` are the pieces after `after`, in order, of at most `cap`
 * characters of text together (REASONS_PAGE_BYTES at most and by default; one piece at least); `next` is the part to give as
 * `after` for the following page, null at the end. A set not complete, or retired (`retired`, and then not `complete`), gives no pieces; `have` lists the parts
 * that have come. `head=on` gives no pieces. `arriving`, where a newer set is being collected beside a complete one, names
 * its { digest, of, count, bytes, have }. `job` is the job that carries the set (`notice.carried`), null where none is named.
 *
 * GET /notice/reasons?pr= alone: the head of every set of that merge, no piece, as { pr, at_seq, sets: [{ provider, module,
 * digest, of, count, bytes, complete, retired, job, seq, have, arriving? }] }, so a sender asks once what the store lacks.
 * `at_seq` is the log's newest event then.
 */
export function reasonsQuery(q, s, { pr, provider, module, after, cap, head } = {}) {
  if (!/^[1-9][0-9]{0,15}$/.test(pr ?? '')) throw bad('name pr, and provider and module for one set');
  if (provider === undefined && module === undefined) {
    const lead = `${pr}:`;
    const sets = Object.keys(s.notice_reasons || {}).filter((k) => k.startsWith(lead)).map((k) => {
      const [, from, told] = k.split(':');
      return { provider: from, module: told, ...headOf(s, k) };
    });
    return { pr: Number(pr), at_seq: s.seq, sets };
  }
  if (!MODULE.test(provider ?? '') || !MODULE.test(module ?? '')) throw bad('name pr, provider and module');
  const k = reasonsKey(pr, provider, module);
  const e = s.notice_reasons?.[k];
  if (!e) return { none: true, job: s.notice_carried?.[k]?.job ?? null };
  const out = { pr: Number(pr), provider, module, ...headOf(s, k), parts: [], next: null };
  if (!e.complete || e.retired || ['on', '1', 'true', true].includes(head)) return out;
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
