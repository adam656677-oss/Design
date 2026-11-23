// @ts-check
// Comments and markup on the plans. A comment is a numbered pin at a point with its text, who wrote it, the date, whether it is open or
// resolved, and replies. A markup is a freehand pen line in red, blue or green, for circling and pointing on the drawing. Both sit on a
// level, show with the annotations, and do not change the model. Pure: plan feet.
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : '');

export function normalizeComment(raw = {}) {
  return {
    id: String(raw.id ?? ''),
    levelId: String(raw.levelId ?? ''),
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    text: String(raw.text ?? '').slice(0, 2000),
    author: String(raw.author ?? '').slice(0, 60),
    date: day(raw.date),
    status: raw.status === 'resolved' ? 'resolved' : 'open',
    replies: (Array.isArray(raw.replies) ? raw.replies : [])
      .filter((r) => r && typeof r === 'object' && String(r.text ?? '').trim())
      .slice(0, 100)
      .map((r) => ({ text: String(r.text).slice(0, 2000), author: String(r.author ?? '').slice(0, 60), date: day(r.date) })),
  };
}
export function planComment(input) {
  const comment = normalizeComment(input),
    problems = comment.text.trim() ? [] : ['The comment has no text'];
  return { comment, problems, notes: [], ok: problems.length === 0 };
}

export const MARKUP_COLORS = { red: '#d62828', blue: '#1d4ed8', green: '#15803d' };
export function normalizeMarkup(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points.map(pt).slice(0, 2000) : [];
  return {
    id: String(raw.id ?? ''),
    levelId: String(raw.levelId ?? ''),
    color: MARKUP_COLORS[raw.color] ? raw.color : 'red',
    width: num(raw.width, 2, 1, 8), // pen width, drawing pixels
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 1, y: 0 })],
  };
}
export const planMarkup = (input) => ({ markup: normalizeMarkup(input), problems: [], notes: [], ok: true });

// the comments in order with their numbers (1, 2, ... in the order they were made), and how many are still open
export function commentList(comments) {
  const rows = comments.map((p, i) => ({ number: i + 1, ...p.comment }));
  return { rows, open: rows.filter((r) => r.status === 'open').length };
}
