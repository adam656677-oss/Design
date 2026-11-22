// @ts-check
// Curved walls: an arc from one point to another, bulging a given distance (the sagitta, feet; positive to the left of start-to-end, plan
// +y up) from the straight line between them. The wall is built as a chain of short straight walls along the arc, so rooms, the 3D model,
// framing, takeoffs and every other engine work with it unchanged; the chain keeps the arc's settings so it can be changed as one.
// Segments are at most MAX_CHORD long (2 ft), and at least 4. Plan feet. Pure.

export const MAX_CHORD = 2;
const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** the circle through the two ends with the given bulge: centre, radius, start angle and sweep (radians, + counterclockwise) */
export function arcFromBulge(a, b, sagitta) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    c = Math.hypot(dx, dy);
  if (c < 1e-9) throw new Error('The two ends of a curved wall must be apart');
  if (Math.abs(sagitta) < 1e-6) return null; // straight
  const h = Math.abs(sagitta);
  if (h > c / 2 + 1e-9) throw new Error(`A bulge over half the span (${r6(c / 2)} ft) would make more than a half circle`);
  const radius = (h * h + (c * c) / 4) / (2 * h),
    // the left normal of start-to-end: a positive sagitta bulges this way, so the centre is the other way
    nx = -dy / c,
    ny = dx / c,
    s = Math.sign(sagitta),
    mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    toCentre = radius - h,
    centre = { x: mid.x - s * nx * toCentre, y: mid.y - s * ny * toCentre },
    a0 = Math.atan2(a.y - centre.y, a.x - centre.x),
    a1 = Math.atan2(b.y - centre.y, b.x - centre.x);
  // go round the side the bulge is on: clockwise for a left bulge (positive), counterclockwise for a right one
  let sweep = a1 - a0;
  if (s > 0) while (sweep > 0) sweep -= 2 * Math.PI;
  else while (sweep < 0) sweep += 2 * Math.PI;
  return { centre, radius, start: a0, sweep };
}

/** the bulge that passes through point p, from the line a-b (signed, + to the left) */
export function bulgeThrough(a, b, p) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    c = Math.hypot(dx, dy);
  if (c < 1e-9) throw new Error('The two ends of a curved wall must be apart');
  // the circle through a, b and p, then its sagitta
  const ax = a.x,
    ay = a.y,
    bx = b.x,
    by = b.y,
    px = p.x,
    py = p.y,
    d = 2 * (ax * (by - py) + bx * (py - ay) + px * (ay - by));
  if (Math.abs(d) < 1e-9) return 0;
  const ux = ((ax * ax + ay * ay) * (by - py) + (bx * bx + by * by) * (py - ay) + (px * px + py * py) * (ay - by)) / d,
    uy = ((ax * ax + ay * ay) * (px - bx) + (bx * bx + by * by) * (ax - px) + (px * px + py * py) * (bx - ax)) / d,
    R = Math.hypot(ax - ux, ay - uy),
    side = Math.sign((-dy / c) * (px - (ax + bx) / 2) + (dx / c) * (py - (ay + by) / 2)) || 1,
    centreSide = Math.sign((-dy / c) * (ux - (ax + bx) / 2) + (dx / c) * (uy - (ay + by) / 2));
  // the point's side of the chord is the bulge's side; the arc is the short one when the centre is on the other side
  const dist = Math.sqrt(Math.max(0, R * R - (c * c) / 4)),
    h = centreSide === side ? R + dist : R - dist;
  return r6(side * h);
}

/** the points along the arc, ends included, at most MAX_CHORD apart (at least 4 segments) */
export function arcPoints(a, b, sagitta, { maxChord = MAX_CHORD, segments = null } = {}) {
  const arc = arcFromBulge(a, b, sagitta);
  if (!arc) return [a, b];
  const length = Math.abs(arc.sweep) * arc.radius,
    n = segments ?? Math.max(4, Math.ceil(length / maxChord));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    if (i === 0) pts.push({ x: a.x, y: a.y });
    else if (i === n) pts.push({ x: b.x, y: b.y });
    else {
      const t = arc.start + (arc.sweep * i) / n;
      pts.push({ x: r6(arc.centre.x + arc.radius * Math.cos(t)), y: r6(arc.centre.y + arc.radius * Math.sin(t)) });
    }
  }
  return pts;
}
