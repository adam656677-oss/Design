// Links cabinet runs to room walls. Plan coordinates and wall/opening sizes are in feet; runs are in inches.
// All feet/inches conversion goes through src/core/scale.js.
// Run direction follows the room polygon edge (counter-clockwise, room on the left); u = inches from the finished-face start.
import { feetToInches, inchesToFeet } from '../core/scale.js';
const EPS = 1e-6;
const FLOOR_BASE = ['base', 'corner', 'vanity'];

const wallDir = (w) => {
  const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  return { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L, L };
};
const onWall = (w, p, tol = 1e-4) => {
  const d = wallDir(w);
  const rx = p.x - w.start.x,
    ry = p.y - w.start.y;
  const t = rx * d.x + ry * d.y,
    perp = Math.abs(rx * d.y - ry * d.x);
  return perp <= tol && t >= -tol && t <= d.L + tol;
};

// One entry per room edge that lies on a wall: finished-face segment, run length and mapped openings.
export function roomWallSegments(room, walls, openings = []) {
  const poly = room.polygon,
    inner = room.interior,
    n = poly.length;
  const wallList = Array.isArray(walls) ? walls : Object.values(walls);
  const segs = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i],
      b = poly[(i + 1) % n];
    const wall = wallList.find((w) => onWall(w, a) && onWall(w, b));
    if (!wall) continue;
    const p0 = inner[i],
      p1 = inner[(i + 1) % n];
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    if (len < EPS) continue;
    const dir = { x: (p1.x - p0.x) / len, y: (p1.y - p0.y) / len };
    const wd = wallDir(wall);
    const sameDir = dir.x * wd.x + dir.y * wd.y > 0;
    const uStart = (p0.x - wall.start.x) * wd.x + (p0.y - wall.start.y) * wd.y;
    const lo = sameDir ? uStart : uStart - len,
      hi = sameDir ? uStart + len : uStart;
    const mapped = [];
    for (const o of openings.filter((q) => q.wallId === wall.id)) {
      if (o.offset + o.width <= lo + EPS || o.offset >= hi - EPS) continue;
      const u = sameDir ? o.offset - uStart : uStart - (o.offset + o.width);
      mapped.push({ id: o.id, u: feetToInches(u), width: feetToInches(o.width), bottom: feetToInches(o.sill), top: feetToInches(o.sill + o.height) });
    }
    const prev = poly[(i - 1 + n) % n],
      next = poly[(i + 2) % n];
    // room polygons run counter-clockwise: a left turn is a corner of the room seen from inside (inside), a right turn juts into it (outside)
    const kindAt = (p, q, r) => {
      const c1 = { x: q.x - p.x, y: q.y - p.y },
        c2 = { x: r.x - q.x, y: r.y - q.y };
      const cross = c1.x * c2.y - c1.y * c2.x;
      return Math.abs(cross) < 1e-6 * Math.hypot(c1.x, c1.y) * Math.hypot(c2.x, c2.y) && c1.x * c2.x + c1.y * c2.y > 0
        ? undefined
        : cross > 0
          ? 'inside'
          : 'outside';
    };
    const cornerAt = (p, q, r) => {
      const c1 = { x: q.x - p.x, y: q.y - p.y },
        c2 = { x: r.x - q.x, y: r.y - q.y };
      const cross = c1.x * c2.y - c1.y * c2.x;
      const dot = c1.x * c2.x + c1.y * c2.y;
      return !(Math.abs(cross) < 1e-6 * Math.hypot(c1.x, c1.y) * Math.hypot(c2.x, c2.y) && dot > 0);
    };
    segs.push({
      wallId: wall.id,
      edgeIndex: i,
      lengthIn: feetToInches(len),
      origin: { x: p0.x, y: p0.y },
      dir,
      openings: mapped.sort((x, y) => x.u - y.u),
      startsAtCorner: cornerAt(prev, a, b),
      endsAtCorner: cornerAt(a, b, next),
      startKind: kindAt(prev, a, b),
      endKind: kindAt(a, b, next),
    });
  }
  return segs;
}

// Builds one run per segment. createRun is injectable so the real run.js factory can be used.
export function createRunsForRoom(room, walls, openings = [], { idPrefix = 'run', createRun } = {}) {
  const make = createRun ?? ((id, wallId, lengthIn) => ({ id, wallId, lengthIn, items: [], nextId: 1 }));
  return roomWallSegments(room, walls, openings).map((s, k) => {
    const run = make(`${idPrefix}-${k + 1}`, s.wallId, s.lengthIn);
    return {
      ...run,
      link: {
        edgeIndex: s.edgeIndex,
        origin: s.origin,
        dir: s.dir,
        startWall: s.startsAtCorner ? 0 : undefined,
        endWall: s.endsAtCorner ? s.lengthIn : undefined,
        startKind: s.startKind,
        endKind: s.endKind,
      },
      openings: s.openings,
    };
  });
}

export function runPointToPlan(run, u) {
  const { origin, dir } = run.link;
  return { x: origin.x + dir.x * inchesToFeet(u), y: origin.y + dir.y * inchesToFeet(u) };
}

// Finds the run face closest to a plan point (feet) and the u position along it.
export function nearestRun(runs, point) {
  let best = null;
  runs.forEach((run, index) => {
    const { origin, dir } = run.link;
    const t = (point.x - origin.x) * dir.x + (point.y - origin.y) * dir.y;
    const tc = Math.min(Math.max(t, 0), inchesToFeet(run.lengthIn));
    const px = origin.x + dir.x * tc,
      py = origin.y + dir.y * tc;
    const distance = Math.hypot(point.x - px, point.y - py);
    if (!best || distance < best.distance - 1e-12) best = { runId: run.id, index, u: feetToInches(tc), distance };
  });
  return best;
}

// Run items -> trim.js input (x along the run); wall-mounted items become 'wall'.
export function runToTrim(run) {
  const cabinets = [];
  for (const it of run.items) {
    let type;
    if (it.bottom > 0) type = 'wall';
    else if (it.type === 'tall') type = 'tall';
    else if (FLOOR_BASE.includes(it.type)) type = 'base';
    else continue;
    cabinets.push({ id: it.id, type, x: it.u, width: it.width, height: it.top - it.bottom, depth: it.depth });
  }
  return { cabinets, run: { startWall: run.link.startWall, endWall: run.link.endWall } };
}
