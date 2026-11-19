// @ts-check
// Shapes of doors and windows beyond the plain rectangle, as plain geometry in the opening's own units: u across from the left edge, v up from the sill. Used by the elevation
// drawing, the 3D parts and the plan.
//   arch: a rectangle with an arched head (riseRatio is rise over width: 0.5 is a half circle, 0.2 a shallow segmental arch)
//   round: an ellipse that fills the opening (a circle when it is as wide as it is high)
//   bay: a window that projects from the wall: a flat front and two angled sides (angle between a side and the wall), of a depth out from the wall
import { openingType } from './openingLibrary.js';

const N = 14;
// the outline of the glazed shape inside a w by h box, counter-clockwise from the bottom left
export function shapeOutline(shape, w, h, riseRatio = 0.5) {
  if (shape === 'round') {
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * 2 * Math.PI;
      pts.push({ u: w / 2 + (w / 2) * Math.cos(a - Math.PI / 2), v: h / 2 + (h / 2) * Math.sin(a - Math.PI / 2) });
    }
    return pts;
  }
  if (shape === 'arch') {
    const r = Math.min(h * 0.9, w * riseRatio),
      pts = [
        { u: 0, v: 0 },
        { u: w, v: 0 },
        { u: w, v: h - r },
      ];
    for (let i = 1; i < N; i++) {
      const a = (i / N) * Math.PI;
      pts.push({ u: w / 2 + (w / 2) * Math.cos(a), v: h - r + r * Math.sin(a) });
    }
    pts.push({ u: 0, v: h - r });
    return pts;
  }
  return [
    { u: 0, v: 0 },
    { u: w, v: 0 },
    { u: w, v: h },
    { u: 0, v: h },
  ];
}
// the bits of the rectangle the shape leaves open (filled with wall): each a polygon, going round from one tangent point to the other
export function spandrels(shape, w, h, riseRatio = 0.5) {
  if (shape === 'arch') {
    const r = Math.min(h * 0.9, w * riseRatio),
      arc = (a) => ({ u: w / 2 + (w / 2) * Math.cos(a), v: h - r + r * Math.sin(a) }),
      left = [{ u: 0, v: h - r }],
      right = [];
    for (let i = 1; i < N; i++) {
      const a = Math.PI - (i / N) * Math.PI;
      (a > Math.PI / 2 + 1e-9 ? left : right).push(arc(a));
    }
    left.push({ u: w / 2, v: h }, { u: 0, v: h });
    right.unshift({ u: w / 2, v: h });
    right.push({ u: w, v: h - r }, { u: w, v: h });
    return [left, right];
  }
  if (shape === 'round') {
    const o = shapeOutline('round', w, h),
      key = (p, cu, cv) => {
        const base = cu === 0 && cv === 0 ? 0 : cu > 0 && cv === 0 ? Math.PI / 2 : cu > 0 ? Math.PI : (3 * Math.PI) / 2;
        return (Math.atan2(p.v - cv, p.u - cu) - base + 2 * Math.PI + 1e-9) % (2 * Math.PI);
      },
      corner = (cu, cv) => {
        const pts = o
          .filter((p) => (cu === 0 ? p.u <= w / 2 + 1e-9 : p.u >= w / 2 - 1e-9) && (cv === 0 ? p.v <= h / 2 + 1e-9 : p.v >= h / 2 - 1e-9))
          .sort((p, q) => key(p, cu, cv) - key(q, cu, cv));
        return [{ u: cu, v: cv }, ...pts];
      };
    return [corner(0, 0), corner(w, 0), corner(w, h), corner(0, h)];
  }
  return [];
}
export const hasShape = (type) => !!type && (type.shape === 'arch' || type.shape === 'round');

// A bay's panels in wall-local plan coordinates: u along the wall from its start, s out from the wall (positive outward). Returns { panels: [{ a, b, kind }], outline, depth, front }.
// run is how far along the wall each angled side reaches: depth / tan(angle) (none for a box bay, where the sides stand square to the wall).
export function bayLayout(opWidth, bay) {
  if (bay?.bow >= 3) return bowLayout(opWidth, bay);
  const depth = bay?.depth ?? 1.5,
    angle = bay?.angle ?? 45,
    run = angle >= 89 ? 0 : depth / Math.tan((angle * Math.PI) / 180),
    front = Math.max(0.5, opWidth - 2 * run),
    r = (opWidth - front) / 2;
  const L = { u: 0, s: 0 },
    FL = { u: r, s: depth },
    FR = { u: r + front, s: depth },
    R = { u: opWidth, s: 0 };
  return {
    panels: [
      { a: L, b: FL, kind: 'side' },
      { a: FL, b: FR, kind: 'front' },
      { a: FR, b: R, kind: 'side' },
    ],
    outline: [L, FL, FR, R],
    depth,
    front: Math.round(front * 1000) / 1000,
    run: Math.round(r * 1000) / 1000,
  };
}
// A bow: bow panels (3 to 7) of equal width on an arc through the two ends of the opening, standing out depth at the middle. The arc's radius follows from the chord (the opening width)
// and the depth: R = (W^2/4 + D^2) / (2 D); the depth is held to half the width, which is a half circle.
function bowLayout(opWidth, bay) {
  const n = Math.min(7, Math.max(3, Math.round(bay.bow))),
    W = opWidth,
    D = Math.min(Math.max(0.25, bay.depth ?? 1.5), W / 2 - 0.01),
    R = ((W * W) / 4 + D * D) / (2 * D),
    theta = Math.asin(Math.min(1, W / (2 * R))),
    cs = D - R,
    pts = [];
  for (let k = 0; k <= n; k++) {
    const phi = -theta + (2 * theta * k) / n;
    pts.push({ u: Math.round((W / 2 + R * Math.sin(phi)) * 1e6) / 1e6, s: Math.round((cs + R * Math.cos(phi)) * 1e6) / 1e6 });
  }
  pts[0] = { u: 0, s: 0 };
  pts[n] = { u: W, s: 0 };
  const panels = pts.slice(0, -1).map((a, i) => ({ a, b: pts[i + 1], kind: i === 0 || i === n - 1 ? 'side' : 'front' }));
  return {
    panels,
    outline: pts,
    depth: D,
    front: Math.round(Math.hypot(pts[1].u - pts[0].u, pts[1].s - pts[0].s) * 1000) / 1000,
    run: 0,
    bow: n,
    radius: Math.round(R * 1000) / 1000,
  };
}
// A pitched roof over a bay or bow: the plan outline pushed out by overhang on every side but the wall, then each free edge makes a plane that rises toward the wall at pitch/12; where two
// planes meet the lower one wins, so the corners hip. Returns faces of { u, s, h } points (h is the rise above the eave line) and the highest point.
export function bayRoof(lay, { pitch = 4, overhang = 0.2 } = {}) {
  const slope = pitch / 12,
    o = lay.outline,
    cen = o.reduce((m, q) => ({ u: m.u + q.u / o.length, s: m.s + q.s / o.length }), { u: 0, s: 0 });
  const lines = []; // free edges: s * n . (u, s) = c (inward distance d = c - n.p, n points outward)
  for (let i = 0; i + 1 < o.length; i++) {
    const a = o[i],
      b = o[i + 1],
      l = Math.hypot(b.u - a.u, b.s - a.s) || 1;
    let n = { u: (b.s - a.s) / l, s: -(b.u - a.u) / l };
    if (n.u * (a.u - cen.u) + n.s * (a.s - cen.s) < 0) n = { u: -n.u, s: -n.s };
    lines.push({ n, c: n.u * a.u + n.s * a.s + overhang });
  }
  const clip = (poly, f) => {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length],
        fp = f(p),
        fq = f(q);
      if (fp <= 1e-12) out.push(p);
      if ((fp < -1e-12 && fq > 1e-12) || (fp > 1e-12 && fq < -1e-12)) {
        const t = fp / (fp - fq);
        out.push({ u: p.u + (q.u - p.u) * t, s: p.s + (q.s - p.s) * t });
      }
    }
    return out;
  };
  const big = Math.max(...o.map((q) => Math.abs(q.u) + Math.abs(q.s))) + 10;
  let area = [
    { u: -big, s: 0 },
    { u: big, s: 0 },
    { u: big, s: big },
    { u: -big, s: big },
  ]; // the wall is s = 0
  for (const L of lines) area = clip(area, (p) => L.n.u * p.u + L.n.s * p.s - L.c);
  const dist = (L, p) => L.c - L.n.u * p.u - L.n.s * p.s,
    faces = [];
  let top = 0;
  lines.forEach((L, i) => {
    let poly = area;
    lines.forEach((M, j) => {
      if (j !== i) poly = clip(poly, (p) => dist(L, p) - dist(M, p) + (j < i ? 1e-9 : 0));
    }); // where this plane is the lowest
    if (poly.length >= 3) {
      const pts = poly.map((p) => ({ u: p.u, s: p.s, h: Math.max(0, slope * dist(L, p)) }));
      top = Math.max(top, ...pts.map((p) => p.h));
      faces.push({ pts });
    }
  });
  return { faces, top: Math.round(top * 1000) / 1000, pitch, overhang };
}
// the plan points of a bay on a wall: its outline in plan feet (the opening starts at offset along the wall; outward is to the right of the wall's direction unless op.outside is 'left')
export function bayPlan(wall, op) {
  const type = openingType(op.type);
  if (type?.operation !== 'bay') return null;
  const L = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y),
    d = { x: (wall.end.x - wall.start.x) / L, y: (wall.end.y - wall.start.y) / L },
    sign = op.outside === 'left' ? 1 : -1,
    n = { x: -d.y * sign, y: d.x * sign };
  const lay = bayLayout(op.width, type.bay),
    at = (p) => ({ x: wall.start.x + d.x * (op.offset + p.u) + n.x * p.s, y: wall.start.y + d.y * (op.offset + p.u) + n.y * p.s });
  return { layout: lay, normal: n, outline: lay.outline.map(at), panels: lay.panels.map((q) => ({ kind: q.kind, a: at(q.a), b: at(q.b) })), at };
}
