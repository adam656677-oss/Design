// @ts-check
// The outline of a house from its outside walls: the loop of walls with a room on one side only, moved out to their outer faces. A roof over that outline is the house's roof; the roof engine adds
// the overhang. Rooms and sides come from the wall types module (the outside is the side with no room). Pure; plan feet, counter-clockwise points.
import { exteriorSides } from './wallTypes.js';

const key = (p) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
const area2 = (poly) =>
  poly.reduce((a, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return a + (p.x * q.y - q.x * p.y);
  }, 0);

// walls: the walls of one level; rooms: from the derived view (with a polygon and levelId). Returns { ok, polygon, walls, problems }
export function exteriorOutline(walls, rooms) {
  const sides = exteriorSides(walls, rooms),
    ext = walls.filter((w) => sides.get(w.id)),
    problems = [];
  if (ext.length < 3)
    return { ok: false, polygon: [], walls: [], problems: ['There is no closed set of outside walls here: draw walls that enclose a room first'] };
  // walk the loops; keep the largest by area
  const used = new Set(),
    loops = [];
  for (const start of ext) {
    if (used.has(start.id)) continue;
    const loop = [],
      pts = [];
    let cur = start,
      from = key(start.start),
      at = start.end,
      guard = 0;
    used.add(start.id);
    loop.push({ w: start, forward: true });
    pts.push(start.start);
    while (guard++ < 1000) {
      const k = key(at),
        next = ext.find((w) => !used.has(w.id) && (key(w.start) === k || key(w.end) === k));
      if (!next) break;
      const forward = key(next.start) === k;
      used.add(next.id);
      loop.push({ w: next, forward });
      pts.push(forward ? next.start : next.end);
      at = forward ? next.end : next.start;
      cur = next;
      if (key(at) === from) break;
    }
    void cur;
    if (key(at) === from && loop.length >= 3) loops.push({ loop, pts });
  }
  if (!loops.length)
    return { ok: false, polygon: [], walls: [], problems: ['The outside walls do not close into a loop: check that every corner meets exactly'] };
  loops.sort((a, b) => Math.abs(area2(b.pts)) - Math.abs(area2(a.pts)));
  const { loop, pts } = loops[0],
    ccw = area2(pts) > 0;
  if (loops.length > 1) problems.push(`There are ${loops.length} separate outlines: the roof covers the largest`);
  // each wall's outer face line, from the wall line moved out by half its thickness (outward is the right of a counter-clockwise loop)
  const lines = loop.map(({ w, forward }) => {
    const a = forward ? w.start : w.end,
      b = forward ? w.end : w.start,
      d = { x: b.x - a.x, y: b.y - a.y },
      L = Math.hypot(d.x, d.y),
      u = { x: d.x / L, y: d.y / L },
      out = ccw ? { x: u.y, y: -u.x } : { x: -u.y, y: u.x },
      t = (w.thickness ?? 0.4) / 2;
    return { p: { x: a.x + out.x * t, y: a.y + out.y * t }, u };
  });
  const polygon = lines.map((l, i) => {
    const m = lines[(i - 1 + lines.length) % lines.length],
      det = m.u.x * -l.u.y - m.u.y * -l.u.x;
    if (Math.abs(det) < 1e-9) return { ...l.p }; // two walls in a row: the point stays on the line
    const t = ((l.p.x - m.p.x) * -l.u.y - (l.p.y - m.p.y) * -l.u.x) / det;
    return { x: Math.round((m.p.x + m.u.x * t) * 1e4) / 1e4, y: Math.round((m.p.y + m.u.y * t) * 1e4) / 1e4 };
  });
  // drop points that lie on a straight line between their neighbours
  const clean = polygon.filter((p, i) => {
    const a = polygon[(i - 1 + polygon.length) % polygon.length],
      b = polygon[(i + 1) % polygon.length];
    return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-6;
  });
  return { ok: clean.length >= 3, polygon: area2(clean) < 0 ? [...clean].reverse() : clean, walls: loop.map((l) => l.w.id), problems };
}
