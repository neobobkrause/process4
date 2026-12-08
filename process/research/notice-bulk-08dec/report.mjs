// The bulk notification test's report: reads <out>/cases.jsonl, writes <out>/report.md. Every figure is given per band of
// the changed module's reach (how many later modules it can reach) and per reason told, never only as one average; every
// module broken and not told is listed with its case and its first new error, so a miss shows its path; a merge skipped
// or in error is listed with why.
import fs from 'node:fs';
import path from 'node:path';

const VARIANTS = [
  ['toldStrategy', 'The strategy (slim uses data, places outside the standard by import, order faults by item)'],
  ['told', "Today's tool"],
  ['toldCut', 'Slim uses data alone (check: should equal today)'],
  ['toldImportFilter', 'Places outside the standard by import alone'],
  ['toldFaultItemFilter', 'Order faults by item alone'],
];

export function report(out) {
  const cases = fs.readFileSync(path.join(out, 'cases.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const ran = cases.filter((c) => !c.error && c.told);
  const broken = (c) => new Set([...Object.keys(c.typeBroken ?? {}), ...Object.keys(c.testBroken ?? {})]);
  const reachOf = (c) => Math.max(0, ...Object.values(c.reach ?? {}).map((r) => r.declared + r.outside));
  const band = (c) => (c.kind === 'conversion' ? 'conversions (tell no one by rule)' : reachOf(c) >= 50 ? 'changed module reaches 50+ modules' : reachOf(c) >= 10 ? 'reaches 10-49' : 'reaches under 10');
  const L = [];
  L.push('# Bulk notification test: report', '',
    `${cases.length} merges replayed: ${ran.length} ran, ${cases.filter((c) => c.error).length} in error. A module is broken by a merge where a new type error appears in its files, or its tests fail after the merge (twice) and pass before. Pull requests read: ${cases.filter((c) => c.prRead).length} of ${cases.length}. Modules whose uses the tool could not read: ${[...new Set(cases.flatMap((c) => c.usesUnread ?? []))].join(', ') || 'none'}. Flaky tests (failed once, passed on the second run): ${cases.reduce((n, c) => n + (c.flaky?.length ?? 0), 0)}.`, '');
  const bands = [...new Set(ran.map(band))].sort();
  for (const [key, label] of VARIANTS) {
    L.push(`## ${label}`, '', '| Merges | Count | Told | Broken | Told, not broken | Broken, not told |', '| --- | --- | --- | --- | --- | --- |');
    const row = (name, cs) => {
      let told = 0, br = 0, fp = 0, fn = 0;
      for (const c of cs) { const t = new Set(Object.keys(c[key] ?? {})), b = broken(c); told += t.size; br += b.size; fp += [...t].filter((u) => !b.has(u)).length; fn += [...b].filter((u) => !t.has(u)).length; }
      L.push(`| ${name} | ${cs.length} | ${told} | ${br} | ${fp} | ${fn} |`);
    };
    for (const b of bands) row(b, ran.filter((c) => band(c) === b));
    row('**all**', ran);
    L.push('');
    const missed = ran.flatMap((c) => [...broken(c)].filter((u) => !(c[key] ?? {})[u]).map((u) => ({ c, u })));
    if (missed.length) {
      L.push(`Broken and not told (${missed.length}):`, '');
      for (const { c, u } of missed.slice(0, 100)) L.push(`- ${c.id} (${c.branch ?? c.subject}): ${u} — ${String(c.typeBroken?.[u]?.[0] ?? c.testBroken?.[u]).slice(0, 220)}${c.told?.[u] ? `; today told for: ${[...new Set(c.told[u].map((r) => r.kind))].join(', ')}` : ''}`);
      L.push('');
    }
  }
  const byReason = {};
  for (const c of ran) { const b = broken(c); for (const [u, rs] of Object.entries(c.told)) if (!b.has(u)) { const k = [...new Set(rs.map((r) => r.kind))].sort().join(' + '); byReason[k] = (byReason[k] ?? 0) + 1; } }
  L.push("## Today's tool: told and not broken, by the reasons told", '', '| Reasons | Modules told |', '| --- | --- |');
  for (const [k, v] of Object.entries(byReason).sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${v} |`);
  L.push('', '## The merges that told most today', '', '| Merge | Changed module reaches | Told today | Told by the strategy | Broken |', '| --- | --- | --- | --- | --- |');
  for (const c of [...ran].sort((a, b) => Object.keys(b.told).length - Object.keys(a.told).length).slice(0, 25)) L.push(`| ${c.id} ${c.branch ?? ''} | ${reachOf(c)} | ${Object.keys(c.told).length} | ${Object.keys(c.toldStrategy ?? {}).length} | ${broken(c).size} |`);
  L.push('', '## In error', '');
  for (const c of cases.filter((x) => x.error)) L.push(`- ${c.id}: ${c.error}`);
  const ms = cases.reduce((n, c) => n + (c.ms ?? 0), 0);
  L.push('', `Time: ${Math.round(ms / 60000)} minutes over ${cases.length} merges (tests ${Math.round(cases.reduce((n, c) => n + (c.testMs ?? 0), 0) / 60000)} minutes).`);
  fs.writeFileSync(path.join(out, 'report.md'), `${L.join('\n')}\n`);
  process.stdout.write(`wrote ${path.join(out, 'report.md')}\n`);
}
