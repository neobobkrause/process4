// The gate for changes to Process4 (process/lanes/gate/design.md, sections 4 to 6; PROCESS #93's build note,
// process/research/gate-build-14dec.md, section 5). Step one is the owner's line in process/approved-changes.md, put there
// only through his dialog. Step two is here: the required run refuses a process change unless main's file holds a well-formed
// line for the pull request with "approved: yes", the version the line names is the one at the head, and, where the line says
// the audit runs, an audit record stands for the head commit with no open departure. The required run runs it from the base's
// tool, so a pull request cannot weaken the check that judges it.
import { block, parseBlock } from './github.mjs';
import { SHA, short, utc } from './selftest.mjs';
import { fail, git } from './util.mjs';

export const AUDIT_MARK = 'process4-audit-record';

// A process change: a pull request that changes the tool, the state service, the shims, a workflow or a governing text.
const PROCESS_FILE = /^(tool|service|shims|\.github\/workflows|design|build|starting_texts)\//;
export const isProcessChange = (paths) => (paths || []).some((p) => PROCESS_FILE.test(p));

// The paths the pull request changes, from where its head left the base: with no rename detection, so a file moved out of a
// process root counts under its old name too, and NUL-separated, so no path is quoted.
function gatePaths(root, base, head) {
  const paths = git(['-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', '-z', `${base}...${head}`], { cwd: root }).split('\0');
  if (paths[paths.length - 1] === '') paths.pop();
  return paths;
}

// One line of the file, exactly: six fields separated by ` | `, nothing else on the line. With `audit: yes` the version is
// the note (its path and git blob); with `audit: no` it is the head commit. A line of any other shape is not a line.
const LINE = /^(\d{4}-\d{2}-\d{2}) \| pull request ([1-9]\d*) \| approved: (yes|no) \| full path: (yes|no) \| audit: (yes|no) \| version: (?:note (\S+) ([0-9a-f]{40})|commit ([0-9a-f]{40}))$/;

/** The line's fields, or null where the text is not a well-formed line. */
export function parseLine(text) {
  const m = LINE.exec(String(text));
  if (!m) return null;
  const [, date, pr, approved, fullPath, audit, note, blob, commit] = m;
  if (Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return null;
  if ((audit === 'yes') !== (note !== undefined)) return null;
  return { date, pr: Number(pr), approved, fullPath, audit, ...(note !== undefined ? { note, blob } : { commit }) };
}

/** The line for pull request `pr` in the file's text: where two name it, the later rules. Null where none does. */
export function lineFor(fileText, pr) {
  let found = null;
  for (const l of String(fileText || '').split('\n')) { const p = parseLine(l); if (p && p.pr === pr) found = p; }
  return found;
}

/** The audit record among a pull request's comments (the first marked), with its comment id, or null. */
export function auditRecordOf(comments) {
  for (const c of comments || []) { const b = parseBlock(c.body, AUDIT_MARK); if (b) return { ...b.data, id: c.id }; }
  return null;
}

/**
 * `gate verdict`: passes a pull request that is not a process change; otherwise refuses unless `approvals` (main's file, as
 * text) holds a well-formed line for `pr` with "approved: yes", the version it names holds at the head, and with "audit: yes"
 * `record` is the audit record for the head commit with no open departure. `paths` is injected in tests in place of the diff.
 */
export function gateVerdict(root, { base, head, pr, approvals, record, paths, log = console.log } = {}) {
  if (!SHA.test(head || '')) fail('say --head <the head commit>');
  if (!paths && !SHA.test(base || '')) fail('say --base <the base commit>');
  if (!Number.isInteger(pr) || pr < 1) fail('say --pr <the pull request\'s number>');
  if (!isProcessChange(paths || gatePaths(root, base, head))) {
    log(`Passed: pull request ${pr} is not a process change.`);
    return 0;
  }
  const line = lineFor(approvals, pr);
  let why = null;
  if (!line) why = `process/approved-changes.md on main holds no line for pull request ${pr}, a process change`;
  else if (line.approved !== 'yes') why = `the owner's line for pull request ${pr} says approved: no`;
  else if (line.commit && line.commit !== head) why = `the owner's line approves the commit ${short(line.commit)}, not the head ${short(head)}`;
  else if (line.note) {
    const r = git(['rev-parse', `${head}:${line.note}`], { cwd: root, allowFail: true });
    const blob = r.code === 0 ? r.stdout.trim() : null;
    if (blob !== line.blob) why = `the note ${line.note} at the head is ${blob ? short(blob) : 'absent'}, not the version ${short(line.blob)} the owner's line approves`;
  }
  if (!why && line.audit === 'yes') {
    if (!record) why = `the owner's line calls for the audit, and pull request ${pr} has no audit record`;
    else if (record.commit !== head) why = `the audit record is for ${short(record.commit)}, not the head ${short(head)}`;
    else if (!Array.isArray(record.departures) || record.departures.some((d) => d?.open !== false)) why = `the audit record for ${short(head)} has an open departure`;
  }
  if (why) return fail(why);
  log(`Passed: the owner's line of ${line.date} approves pull request ${pr} at ${short(head)}${line.audit === 'yes' ? ', and its audit record has no open departure' : ''}.`);
  return 0;
}

/**
 * `audit record <pr> --from <file>`: writes the audit record on the pull request, rewritten in place, as the self-test record
 * is. The file holds `{commit, departures: [{text, open}]}`: the commit the audit worker audited, and every departure it
 * found, the earlier rounds' among them.
 */
export function auditRecord(ctx, n, data) {
  const pr = ctx.gh.getPR(ctx.slug, n) || fail(`no pull request ${n}`);
  if (!SHA.test(data?.commit || '')) fail('the file must name the audited commit: {"commit": "<40 hex>", "departures": [...]}');
  if (!Array.isArray(data.departures) || data.departures.some((d) => typeof d?.text !== 'string' || !d.text || typeof d.open !== 'boolean')) {
    fail('the file must list the departures: {"departures": [{"text": "…", "open": true|false}, …]}');
  }
  const record = { commit: data.commit, departures: data.departures.map(({ text, open }) => ({ text, open })), written: utc(ctx.nowMs()) };
  const open = record.departures.filter((d) => d.open).length;
  const body = block(AUDIT_MARK, record, `The audit of ${short(record.commit)}: ${record.departures.length} departures, ${open} open. The required run reads it where the owner's line calls for the audit.`);
  const had = auditRecordOf(ctx.gh.comments(ctx.slug, pr.number));
  if (had) ctx.gh.editComment(ctx.slug, had.id, body); else ctx.gh.addComment(ctx.slug, pr.number, body);
  ctx.log(`wrote the audit record on pull request ${pr.number} for ${short(record.commit)}: ${open} open departures`);
  return 0;
}
