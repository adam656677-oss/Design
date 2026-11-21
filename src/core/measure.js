// @ts-check
// Measurements that stay on an item ("Keep measurements"): instead of two fixed points, the measurement remembers the wall, furniture piece
// or door/window it belongs to and is worked out again from the project every time it is drawn, so it follows the item when it moves or
// changes size and goes away with it. Plan feet. Pure.
//   wall: its length, and the face-to-face distances to the parallel walls beside it
//   furniture: its width and depth, and the distance from each side to the nearest wall face straight out from that side
//   door or window: its width, and the distance from each end of its wall to the opening's edges
import { wallFootprint } from './geometry.js';
import { wallNeighbourDistances } from './wallDims.js';

export const MEASURE_TARGETS = ['wall', 'furniture', 'opening'];
const REACH = 40; // feet: a furniture side further than this from any wall gets no distance
const EPS = 1e-6;

/** @typedef {{x:number,y:number}} P */
/** @typedef {{ a: P, b: P, offset: number, length: number, role: string }} Dim */

const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const dim = (a, b, offset, role) => ({ a, b, offset, length: Math.round(len(a, b) * 1e4) / 1e4, role });

// how far along the ray from p in direction u it first meets a segment q0-q1 (Infinity if it does not)
function rayHit(p, u, q0, q1) {
  const ex = q1.x - q0.x,
    ey = q1.y - q0.y,
    den = u.x * ey - u.y * ex;
  if (Math.abs(den) < EPS) return Infinity;
  const wx = q0.x - p.x,
    wy = q0.y - p.y,
    t = (wx * ey - wy * ex) / den,
    s = (wx * u.y - wy * u.x) / den;
  return t > EPS && s >= -EPS && s <= 1 + EPS ? t : Infinity;
}

/**
 * The dimension strings for one kept measurement.
 * @param {{type:string,id:string}} target
 * @param {{ walls?: Record<string, any>, openings?: Record<string, any>, furniture?: any[], levels?: {id:string}[] }} model
 *   furniture: planFurniture results (footprint in plan feet, piece with levelId)
 * @returns {{ ok: boolean, dims: Dim[], levelId: string }} ok false when the item is gone
 */
export function measureDims(target, { walls = {}, openings = {}, furniture = [], levels = [] } = {}) {
  const first = levels[0]?.id ?? '';
  if (target?.type === 'wall') {
    const w = walls[target.id];
    if (!w || len(w.start, w.end) < EPS) return { ok: false, dims: [], levelId: '' };
    // the length on the wall's right-hand side (looking from start to end), clear of the wall
    const out = [dim(w.start, w.end, -(w.thickness / 2 + 1.25), 'length')];
    for (const n of wallNeighbourDistances(walls, target.id)) if (n.face > 0.01) out.push(dim(n.a, n.b, 0, `to wall ${n.side}`));
    return { ok: true, dims: out, levelId: w.level ?? first };
  }
  if (target?.type === 'opening') {
    const op = openings[target.id],
      w = op && walls[op.wallId];
    if (!w) return { ok: false, dims: [], levelId: '' };
    const L = len(w.start, w.end),
      d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L },
      at = (u) => ({ x: w.start.x + d.x * u, y: w.start.y + d.y * u }),
      off = w.thickness / 2 + 0.75,
      e0 = op.offset,
      e1 = op.offset + op.width;
    const out = [dim(at(e0), at(e1), off, 'width')];
    if (e0 > 0.01) out.push(dim(at(0), at(e0), off, 'from start'));
    if (L - e1 > 0.01) out.push(dim(at(e1), at(L), off, 'from end'));
    return { ok: true, dims: out, levelId: w.level ?? first };
  }
  if (target?.type === 'furniture') {
    const f = furniture.find((x) => x.piece?.id === target.id);
    if (!f?.footprint?.length) return { ok: false, dims: [], levelId: '' };
    const lv = f.piece.levelId || first,
      [p0, p1, p2, p3] = f.footprint;
    const out = [dim(p0, p1, -1, 'width'), dim(p1, p2, -1, 'depth')];
    const segs = Object.values(walls)
      .filter((w) => (w.level ?? first) === lv && len(w.start, w.end) > EPS)
      .flatMap((w) => {
        const q = wallFootprint(w);
        return q.map((a, i) => [a, q[(i + 1) % 4]]);
      });
    // each side: from its midpoint straight out (away from the piece's centre) to the first wall face
    const c = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
    for (const [a, b, role] of [
      [p0, p1, 'front'],
      [p1, p2, 'right'],
      [p2, p3, 'back'],
      [p3, p0, 'left'],
    ]) {
      const L = len(a, b);
      if (L < EPS) continue;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      let u = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
      if ((m.x - c.x) * u.x + (m.y - c.y) * u.y < 0) u = { x: -u.x, y: -u.y };
      let t = Infinity;
      for (const [q0, q1] of segs) t = Math.min(t, rayHit(m, u, q0, q1));
      if (t > 0.01 && t <= REACH) out.push(dim(m, { x: m.x + u.x * t, y: m.y + u.y * t }, 0, `${role} to wall`));
    }
    return { ok: true, dims: out, levelId: lv };
  }
  return { ok: false, dims: [], levelId: '' };
}
