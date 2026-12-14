// For the tests that tell a module of a change directly: a `notice.arrived {module, provider?, from?, items?}` in a list of
// messages stands for the merge of a job of another module (`x-<provider>`, never declared, so no machine of the provider moves)
// that writes the notice (merge.recorded), and the notice's try failing (notice.failed): what reached a module as a notice
// before the notice rows (notices.mjs). Each made message keeps the place of the one it stands for.
export const withNotices = (events) => events.flatMap((e) => {
  if (e.kind !== 'notice.arrived') return [e];
  const module = e.body.module;
  const provider = `x-${e.body.provider ?? e.body.from ?? 'p'}`;
  const pr = 90000 + e.seq;
  const one = (kind, body, i) => ({ ...e, kind, body, key: `${e.key ?? kind}:${i}` });
  return [
    one('job.opened', { pr, module: provider }, 1),
    one('merge.recorded', { pr, module: provider, notices: [{ module, provider, items: e.body.items || [], line: 'changed' }] }, 2),
    one('notice.failed', { module, provider, pr, why: 'its related tests failed' }, 3),
  ];
});
