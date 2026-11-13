// Shapes of doors and windows beyond the plain rectangle, as plain geometry in the opening's own units: u across from the left edge, v up from the sill. Used by the elevation
// drawing, the 3D parts and the plan.
//   arch: a rectangle with an arched head (riseRatio is rise over width: 0.5 is a half circle, 0.2 a shallow segmental arch)
//   round: an ellipse that fills the opening (a circle when it is as wide as it is high)
//   bay: a window that projects from the wall: a flat front and two angled sides (angle between a side and the wall), of a depth out from the wall
import { openingType } from './openingLibrary.js';

const N = 14;
// the outline of the glazed shape inside a w by h box, counter-clockwise from the bottom left
export function shapeOutline(shape, w, h, riseRatio = 0.5) {
  if (shape === 'round') { const pts = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * 2 * Math.PI; pts.push({ u: w / 2 + (w / 2) * Math.cos(a - Math.PI / 2), v: h / 2 + (h / 2) * Math.sin(a - Math.PI / 2) }); } return pts; }
  if (shape === 'arch') {
    const r = Math.min(h * 0.9, w * riseRatio), pts = [{ u: 0, v: 0 }, { u: w, v: 0 }, { u: w, v: h - r }];
    for (let i = 1; i < N; i++) { const a = (i / N) * Math.PI; pts.push({ u: w / 2 + (w / 2) * Math.cos(a), v: h - r + r * Math.sin(a) }); }
    pts.push({ u: 0, v: h - r }); return pts;
  }
  return [{ u: 0, v: 0 }, { u: w, v: 0 }, { u: w, v: h }, { u: 0, v: h }];
}
// the bits of the rectangle the shape leaves open (filled with wall): each a polygon, going round from one tangent point to the other
export function spandrels(shape, w, h, riseRatio = 0.5) {
  if (shape === 'arch') {
    const r = Math.min(h * 0.9, w * riseRatio), arc = (a) => ({ u: w / 2 + (w / 2) * Math.cos(a), v: h - r + r * Math.sin(a) }), left = [{ u: 0, v: h - r }], right = [];
    for (let i = 1; i < N; i++) { const a = Math.PI - (i / N) * Math.PI; (a > Math.PI / 2 + 1e-9 ? left : right).push(arc(a)); }
    left.push({ u: w / 2, v: h }, { u: 0, v: h }); right.unshift({ u: w / 2, v: h }); right.push({ u: w, v: h - r }, { u: w, v: h });
    return [left, right];
  }
  if (shape === 'round') {
    const o = shapeOutline('round', w, h), key = (p, cu, cv) => { const base = cu === 0 && cv === 0 ? 0 : cu > 0 && cv === 0 ? Math.PI / 2 : cu > 0 ? Math.PI : (3 * Math.PI) / 2; return (Math.atan2(p.v - cv, p.u - cu) - base + 2 * Math.PI + 1e-9) % (2 * Math.PI); }, corner = (cu, cv) => { const pts = o.filter((p) => (cu === 0 ? p.u <= w / 2 + 1e-9 : p.u >= w / 2 - 1e-9) && (cv === 0 ? p.v <= h / 2 + 1e-9 : p.v >= h / 2 - 1e-9)).sort((p, q) => key(p, cu, cv) - key(q, cu, cv)); return [{ u: cu, v: cv }, ...pts]; };
    return [corner(0, 0), corner(w, 0), corner(w, h), corner(0, h)];
  }
  return [];
}
export const hasShape = (type) => !!type && (type.shape === 'arch' || type.shape === 'round');

// A bay's panels in wall-local plan coordinates: u along the wall from its start, s out from the wall (positive outward). Returns { panels: [{ a, b, kind }], outline, depth, front }.
// run is how far along the wall each angled side reaches: depth / tan(angle) (none for a box bay, where the sides stand square to the wall).
export function bayLayout(opWidth, bay) {
  const depth = bay?.depth ?? 1.5, angle = bay?.angle ?? 45, run = angle >= 89 ? 0 : depth / Math.tan((angle * Math.PI) / 180), front = Math.max(0.5, opWidth - 2 * run), r = (opWidth - front) / 2;
  const L = { u: 0, s: 0 }, FL = { u: r, s: depth }, FR = { u: r + front, s: depth }, R = { u: opWidth, s: 0 };
  return { panels: [{ a: L, b: FL, kind: 'side' }, { a: FL, b: FR, kind: 'front' }, { a: FR, b: R, kind: 'side' }], outline: [L, FL, FR, R], depth, front: Math.round(front * 1000) / 1000, run: Math.round(r * 1000) / 1000 };
}
// the plan points of a bay on a wall: its outline in plan feet (the opening starts at offset along the wall; outward is to the right of the wall's direction unless op.outside is 'left')
export function bayPlan(wall, op) {
  const type = openingType(op.type); if (type?.operation !== 'bay') return null;
  const L = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y), d = { x: (wall.end.x - wall.start.x) / L, y: (wall.end.y - wall.start.y) / L }, sign = op.outside === 'left' ? 1 : -1, n = { x: -d.y * sign, y: d.x * sign };
  const lay = bayLayout(op.width, type.bay), at = (p) => ({ x: wall.start.x + d.x * (op.offset + p.u) + n.x * p.s, y: wall.start.y + d.y * (op.offset + p.u) + n.y * p.s });
  return { layout: lay, normal: n, outline: lay.outline.map(at), panels: lay.panels.map((q) => ({ kind: q.kind, a: at(q.a), b: at(q.b) })), at };
}
