// Where a command's time went (notify): a timer that only watches. Nothing a command computes, writes or says to anyone
// depends on it, and nothing here throws: a clock or a memory reading that fails reads as nothing.
//   begin()            starts the one timer of this process (until then every call below does nothing);
//   mark(name, counts) the wall time since the last mark (or begin), under `name`; marks of one name add up. With it go the
//                      counts given, and the store reads counted since the last mark (`requests`, `bytes`: count());
//   add(name, ms, counts), timed(name, fn, counts): time that is part of a mark's span, said apart (a reader's own parts);
//   note(line)         a running line, said at once, so a watcher of a silent run sees which phase it is in;
//   report()           { parts: [{ name, ms, counts, sub }], rss, ms }, as JSON keeps it; under(name, report) puts another
//                      process's report under a part; text(report) the block as it is printed.
// P4_TIMES=live says each mark as it is made too, for a run that may be killed before its block is printed.
import { writeSync } from 'node:fs';

let T = null; // { t0, last, parts: Map(name -> { name, ms, counts, sub }), held: {}, say }

const clock = () => { try { const t = performance.now(); return Number.isFinite(t) ? t : 0; } catch { return 0; } };
const toStderr = (line) => { try { writeSync(2, `${line}\n`); } catch { /* nobody is watching */ } };
const guard = (fn) => (...a) => { try { return fn(...a); } catch { return undefined; } };

/** This process's peak resident memory in bytes, or null where it cannot be read. */
export function peakMemory() {
  try { const kb = process.resourceUsage().maxRSS; return Number.isFinite(kb) && kb > 0 ? kb * 1024 : null; } catch { return null; }
}

/** Starts the timer. `say` takes each printed line (standard error where not given). */
export const begin = guard(({ say = null } = {}) => {
  const t = clock();
  T = { t0: t, last: t, parts: new Map(), held: {}, say: typeof say === 'function' ? say : toStderr };
});

/** Stops the timer: every call does nothing again. */
export const end = guard(() => { T = null; });

export const active = () => T !== null;

/** The file descriptor a process started from here may say running lines on (standard error), or null where the lines go elsewhere. */
export const noteFd = () => (T && T.say === toStderr ? 2 : null);

function put(name, ms, counts) {
  if (!T.parts.has(name)) T.parts.set(name, { name, ms: 0, counts: {} });
  const p = T.parts.get(name);
  p.ms += Number.isFinite(ms) && ms > 0 ? ms : 0;
  for (const [k, v] of Object.entries(counts || {})) if (Number.isFinite(v) && v) p.counts[k] = (p.counts[k] ?? 0) + v;
  return p;
}

/** Counts something toward the next mark (`requests`, `bytes`). */
export const count = guard((what, n = 1) => { if (T && Number.isFinite(n)) T.held[what] = (T.held[what] ?? 0) + n; });

/** The time since the last mark, under `name`, with the counts given and those counted since. */
export const mark = guard((name, counts = null) => {
  if (!T) return;
  const t = clock();
  const ms = t - T.last;
  T.last = t;
  const held = T.held;
  T.held = {};
  put(name, ms, { ...held, ...(counts || {}) });
  if (process.env.P4_TIMES === 'live') T.say(`times so far: ${name} ${seconds(ms)}; in all ${seconds(t - T.t0)}`);
});

/** Time inside a mark's span, said apart: it is not taken from the span. */
export const add = guard((name, ms, counts = null) => { if (T) put(name, ms, counts); });

/** Runs `fn` and adds its time under `name`; what `fn` returns or throws is its own. */
export function timed(name, fn, counts = null) {
  if (!T) return fn();
  const t = clock();
  try { return fn(); } finally { add(name, clock() - t, typeof counts === 'function' ? guard(counts)() : counts); }
}

/** A running line, said at once. */
export const note = guard((line) => { if (T) T.say(line); });

/** What was timed so far, as JSON keeps it; null where no timer runs. */
export const report = guard(() => (T ? { parts: [...T.parts.values()].map((p) => ({ ...p, counts: { ...p.counts } })), rss: peakMemory(), ms: clock() - T.t0 } : null));

/** Another process's report (a JSON text or its value), put under the part `name`; one of the same name before adds up. */
export const under = guard((name, other) => {
  if (!T) return;
  const r = typeof other === 'string' ? JSON.parse(other) : other;
  if (!r || !Array.isArray(r.parts)) return;
  const p = put(name, 0, null);
  if (!p.sub) { p.sub = { parts: [], rss: null, ms: 0 }; }
  for (const x of r.parts) {
    if (!x || typeof x.name !== 'string') continue;
    let had = p.sub.parts.find((y) => y.name === x.name);
    if (!had) { had = { name: x.name, ms: 0, counts: {} }; p.sub.parts.push(had); }
    had.ms += Number.isFinite(x.ms) ? x.ms : 0;
    for (const [k, v] of Object.entries(x.counts || {})) if (Number.isFinite(v)) had.counts[k] = (had.counts[k] ?? 0) + v;
  }
  if (Number.isFinite(r.rss)) p.sub.rss = Math.max(p.sub.rss ?? 0, r.rss);
  if (Number.isFinite(r.ms)) p.sub.ms += r.ms;
});

const whole = (n) => Math.round(n).toLocaleString('en-US');
const seconds = (ms) => { const s = (Number.isFinite(ms) ? ms : 0) / 1000; return `${s < 10 ? (Math.round(s * 10) / 10).toFixed(1) : whole(s)} s`; };
const memory = (bytes) => (bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(1)} GB` : `${whole(bytes / 2 ** 20)} MB`);
const plural = (n, word) => `${whole(n)} ${word}${n === 1 ? '' : 's'}`;

// A part's counts in words: "(2,140 files of 97 modules)", "(182 modules, 4,310 requests, 760 MB)".
function countsText(c = {}) {
  const out = [];
  if (c.files) out.push(`${plural(c.files, 'file')}${c.modules ? ` of ${plural(c.modules, 'module')}` : ''}`);
  else if (c.modules) out.push(plural(c.modules, 'module'));
  if (c.reads) out.push(plural(c.reads, 'read'));
  if (c.requests) out.push(plural(c.requests, 'request'));
  if (c.bytes) out.push(memory(c.bytes));
  return out.length ? ` (${out.join(', ')})` : '';
}

/**
 * The block as printed, a few lines: each part and its time in the order first marked, another process's parts in brackets
 * after its own, then this process's peak memory and the time in all. Empty where there is no report.
 */
export function text(r) {
  try {
    if (!r || !Array.isArray(r.parts)) return '';
    const one = (p) => `${p.name} ${seconds(p.ms)}${countsText(p.counts)}`;
    const part = (p) => {
      if (!p.sub) return one(p);
      const said = p.sub.parts.reduce((n, x) => n + x.ms, 0);
      const inner = [...p.sub.parts.map(one), ...(p.sub.ms > said ? [`the rest ${seconds(p.sub.ms - said)}`] : []), ...(p.sub.rss ? [`peak memory ${memory(p.sub.rss)}`] : [])];
      return `${one(p)}${inner.length ? ` [${inner.join('; ')}]` : ''}`;
    };
    // another process's part stands on a line of its own
    const all = [...r.parts.map((p) => [part(p), !!p.sub]), ...(r.rss ? [[`peak memory ${memory(r.rss)}`, false]] : []), [`in all ${seconds(r.ms)}`, false]];
    return all.reduce((out, [t, own], i) => `${out}${i === 0 ? '' : own || all[i - 1][1] ? ';\n  ' : '; '}${t}`, 'times: ');
  } catch { return ''; }
}

/** Prints the block (standard error, or where begin was told), after everything else the command said. */
export const print = guard(() => { if (!T) return; const t = text(report()); if (t) T.say(t); });

// The line a reading process says its times on (standard error), and that line read out of what it said.
const LINE = /^p4-times: (.*)$/m;
export const timesLine = (r) => `p4-times: ${JSON.stringify(r)}`;
export function takeTimes(stderr) {
  try {
    const s = String(stderr ?? '');
    const m = LINE.exec(s);
    return m ? { times: m[1], rest: s.replace(/^p4-times: .*\n?/gm, '') } : { times: null, rest: s };
  } catch { return { times: null, rest: String(stderr ?? '') }; }
}
