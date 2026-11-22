// @ts-check
// Automatic dimension strings for a level: outside the house, on each of its four sides, a string to every jog of the outside walls
// facing that side (and to the centre of each door and window in them), and beyond it the overall size; inside, the width and depth
// of each room across its middle. They are ordinary dimension annotations (src/arch/annotations.js), named 'Auto dimension' so running
// it again replaces them; a dimension you draw yourself is never touched. Outside strings measure to the outer face of the walls, taken
// as the wall line plus half the thickest outside wall. Plan feet; plan +y is up. Pure.
import { exteriorSides } from './wallTypes.js';

export const AUTO_NAME = 'Auto dimension';
const TOL = 0.05;
const r3 = (x) => Math.round(x * 1000) / 1000;

const uniq = (vals) => {
  const s = [...vals].sort((a, b) => a - b),
    out = [];
  for (const v of s) if (!out.length || v - out[out.length - 1] > TOL) out.push(v);
  return out;
};
// a dimension from a to b, its line `gap` ft out along `out` (a unit vector)
const dim = (a, b, gap, out, levelId) => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    L = Math.hypot(dx, dy) || 1,
    side = Math.sign((-dy / L) * out.x + (dx / L) * out.y) || 1;
  return { kind: 'dimension', name: AUTO_NAME, levelId: levelId ?? '', a: { x: r3(a.x), y: r3(a.y) }, b: { x: r3(b.x), y: r3(b.y) }, offset: r3(gap * side) };
};

/**
 * @param {{ walls: any[], openings?: any[], rooms?: any[], levelId?: string|null }} model walls and rooms of the one level
 * @param {{ outside?: boolean, inside?: boolean, openings?: boolean, gap?: number }} [opts]
 */
export function autoDimensions(
  { walls, openings = [], rooms = [], levelId = null },
  { outside = true, inside = true, openings: withOpenings = true, gap = 2.5 } = {},
) {
  const out = [];
  const ws = walls.filter((w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) > 1e-6);
  if (!ws.length) return out;
  if (outside) {
    const sides = exteriorSides(ws, rooms),
      ext = ws.filter((w) => sides.get(w.id)),
      use = ext.length ? ext : ws,
      half = Math.max(...use.map((w) => (w.thickness ?? 0.4) / 2)),
      xs = use.flatMap((w) => [w.start.x, w.end.x]),
      ys = use.flatMap((w) => [w.start.y, w.end.y]),
      x0 = Math.min(...xs) - half,
      x1 = Math.max(...xs) + half,
      y0 = Math.min(...ys) - half,
      y1 = Math.max(...ys) + half;
    // the outward direction of each outside wall
    const outward = (w) => {
      const dx = w.end.x - w.start.x,
        dy = w.end.y - w.start.y,
        L = Math.hypot(dx, dy),
        s = sides.get(w.id);
      return s === 'left' ? { x: -dy / L, y: dx / L } : s === 'right' ? { x: dy / L, y: -dx / L } : null;
    };
    const faces = [
      { u: { x: 0, y: -1 }, along: 'x', at: y0, lo: x0, hi: x1 },
      { u: { x: 0, y: 1 }, along: 'x', at: y1, lo: x0, hi: x1 },
      { u: { x: -1, y: 0 }, along: 'y', at: x0, lo: y0, hi: y1 },
      { u: { x: 1, y: 0 }, along: 'y', at: x1, lo: y0, hi: y1 },
    ];
    for (const f of faces) {
      const facing = ext.filter((w) => {
        const o = outward(w);
        return o && o.x * f.u.x + o.y * f.u.y > 0.7;
      });
      const marks = [f.lo, f.hi];
      for (const w of facing) {
        marks.push(f.along === 'x' ? w.start.x : w.start.y, f.along === 'x' ? w.end.x : w.end.y);
        if (withOpenings) {
          const dx = w.end.x - w.start.x,
            dy = w.end.y - w.start.y,
            L = Math.hypot(dx, dy);
          for (const o of openings.filter((x) => x.wallId === w.id)) {
            const t = o.offset + o.width / 2,
              p = { x: w.start.x + (dx / L) * t, y: w.start.y + (dy / L) * t };
            marks.push(f.along === 'x' ? p.x : p.y);
          }
        }
      }
      const at = (v) => (f.along === 'x' ? { x: v, y: f.at } : { x: f.at, y: v });
      // a wall line within half a wall of the outer face ends at that face
      const m = uniq(marks.map((v) => (v - f.lo <= half + TOL ? f.lo : f.hi - v <= half + TOL ? f.hi : v)));
      if (m.length > 2) for (let i = 0; i + 1 < m.length; i++) out.push(dim(at(m[i]), at(m[i + 1]), gap, f.u, levelId));
      out.push(dim(at(f.lo), at(f.hi), m.length > 2 ? gap * 2 : gap, f.u, levelId));
    }
  }
  if (inside)
    for (const r of rooms) {
      const P = r.interior ?? r.polygon;
      if (!P?.length) continue;
      const xs = P.map((q) => q.x),
        ys = P.map((q) => q.y),
        cx = (Math.min(...xs) + Math.max(...xs)) / 2,
        cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      out.push(dim({ x: Math.min(...xs), y: cy }, { x: Math.max(...xs), y: cy }, 0, { x: 0, y: 1 }, levelId));
      out.push(dim({ x: cx, y: Math.min(...ys) }, { x: cx, y: Math.max(...ys) }, 0, { x: -1, y: 0 }, levelId));
    }
  return out;
}
