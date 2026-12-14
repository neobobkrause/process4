// A job block on its pull request, and the most one comment holds (build text 5, section 5).
import { block, parseBlock } from './github.mjs';
import { JOB_MARK } from './round.mjs';

/** The most characters one job block holds; GitHub takes 65,536. */
export const NOTICE_LIMIT = 60000;

/**
 * A job block's comment: `data` with `words`, its notices written whole where the block fits one comment, else without their
 * items and lines (each such notice then names every use of its provider: notice/related.mjs noticePlaces).
 */
export function jobBlockBody(data, words = '') {
  const body = block(JOB_MARK, data, words);
  if (body.length < NOTICE_LIMIT || !Array.isArray(data.notices)) return body;
  return block(JOB_MARK, { ...data, notices: data.notices.map((x) => ({ from: x.from, merged: Number(x.merged) })) }, words);
}

/**
 * Writes a job block on pull request n, whose comments are `comments`: edited in place, or added. A comment that already holds
 * the body is not written again. Returns undo(), which puts back the comment it edited.
 */
export function writeJobBlock(gh, slug, n, body, comments = []) {
  const c = comments.find((x) => parseBlock(x.body, JOB_MARK));
  if (!c) { gh.addComment(slug, n, body); return () => {}; }
  if (typeof c.body === 'string' && c.body.trimEnd() === body.trimEnd()) return () => {};
  const was = c.body;
  gh.editComment(slug, c.id, body);
  return () => gh.editComment(slug, c.id, was);
}
