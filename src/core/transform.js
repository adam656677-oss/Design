// @ts-check
// Copy, mirror and repeat: the geometry for moving a group of things as one. A transform is a mirror (flip left to right, 'x', or top to
// bottom, 'y', about a point, usually the group's centre) followed by a move (dx, dy). Points, outlines (points arrays), rectangles
// (x0, y0, x1, y1) and turning angles (degrees) are carried through it. A mirrored angle keeps a piece facing the same way across the
// flip axis: flipping left to right turns a rotation r into -r; flipping top to bottom turns it into 180 - r. Plan feet. Pure.

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const norm = (deg) => r6((((deg % 360) + 540) % 360) - 180);

/** the centre of the bounding box of some points */
export function groupCentre(points) {
  if (!points.length) return { x: 0, y: 0 };
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  return { x: r6((Math.min(...xs) + Math.max(...xs)) / 2), y: r6((Math.min(...ys) + Math.max(...ys)) / 2) };
}

/**
 * @typedef {{ dx?: number, dy?: number, mirror?: 'x'|'y'|null, about?: {x:number,y:number} }} Transform
 * @param {{x:number,y:number}} p
 * @param {Transform} t
 */
export function transformPoint(p, { dx = 0, dy = 0, mirror = null, about = { x: 0, y: 0 } } = {}) {
  let x = p.x,
    y = p.y;
  if (mirror === 'x') x = 2 * about.x - x;
  if (mirror === 'y') y = 2 * about.y - y;
  return { ...p, x: r6(x + dx), y: r6(y + dy) };
}

/** a turning angle (degrees) through the mirror */
export const transformAngle = (deg, mirror) => (mirror === 'x' ? norm(-deg) : mirror === 'y' ? norm(180 - deg) : deg);

/**
 * Any stored object carried through the transform: its x, y (and rotation), its points, start and end, and rect. The rest is copied as it is.
 * @param {any} item
 * @param {Transform} t
 */
export function transformItem(item, t) {
  const out = structuredClone(item);
  if (Number.isFinite(out.x) && Number.isFinite(out.y)) Object.assign(out, transformPoint({ x: out.x, y: out.y }, t));
  if (Number.isFinite(out.rotation) && t.mirror) out.rotation = transformAngle(out.rotation, t.mirror);
  for (const k of ['start', 'end', 'a', 'b', 'at']) if (out[k] && Number.isFinite(out[k].x) && Number.isFinite(out[k].y)) out[k] = transformPoint(out[k], t);
  if (Array.isArray(out.points)) out.points = out.points.map((q) => (Number.isFinite(q?.x) ? transformPoint(q, t) : q));
  if (out.rect && ['x0', 'y0', 'x1', 'y1'].every((k) => Number.isFinite(out.rect[k]))) {
    const a = transformPoint({ x: out.rect.x0, y: out.rect.y0 }, t),
      b = transformPoint({ x: out.rect.x1, y: out.rect.y1 }, t);
    out.rect = { ...out.rect, x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
  }
  return out;
}

/** the points an object adds to its group's extent */
export function itemPoints(item) {
  const pts = [];
  if (Number.isFinite(item?.x) && Number.isFinite(item?.y)) pts.push({ x: item.x, y: item.y });
  for (const k of ['start', 'end', 'a', 'b']) if (item?.[k] && Number.isFinite(item[k].x)) pts.push(item[k]);
  if (Array.isArray(item?.points)) pts.push(...item.points.filter((q) => Number.isFinite(q?.x)));
  if (item?.rect && Number.isFinite(item.rect.x0)) pts.push({ x: item.rect.x0, y: item.rect.y0 }, { x: item.rect.x1, y: item.rect.y1 });
  return pts;
}
