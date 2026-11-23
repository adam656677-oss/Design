// @ts-check
// Walkthroughs and panoramas. A walkthrough is a path drawn on the plan (points in plan feet) walked at eye height and a steady
// pace; walkFrames gives one camera position and the point it looks at for each video frame, looking a few feet ahead along the path
// so the view turns smoothly at corners. A panorama looks every way from one point; equirectDir gives the direction for a pixel of the
// 2:1 image (the same sum the 3D view's shader does). Pure: plan feet, heights in feet above the level's floor.
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (x) => Math.round(x * 100) / 100;

export function normalizeWalk(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Walkthrough').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    eye: num(raw.eye, 5.25, 1, 20), // eye height above the floor, ft
    speed: num(raw.speed, 3, 0.5, 20), // walking pace, ft per second (3 ft/s is an easy stroll)
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 10, y: 0 })],
  };
}
const pathLength = (points) => points.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - points[i].x, q.y - points[i].y), 0);
export function planWalk(input) {
  const walk = normalizeWalk(input),
    length = pathLength(walk.points),
    problems = [];
  if (length < 1) problems.push('The walkthrough path is shorter than 1 ft: click points further apart');
  return { walk, length: r2(length), seconds: r2(length / walk.speed), problems, notes: [], ok: problems.length === 0 };
}

// the point at distance s along a polyline; past either end it carries on along the end segment
function along(points, s) {
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      L = Math.hypot(b.x - a.x, b.y - a.y);
    if (s <= acc + L || i === points.length - 1) {
      const t = L > 0 ? (s - acc) / L : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    acc += L;
  }
  return points[0];
}

// one frame per 1/fps second from the start of the path to its end: { pos, look } in plan feet, z the eye height above the floor
export function walkFrames(input, { fps = 30, lookAhead = 4, maxFrames = 3600 } = {}) {
  const walk = normalizeWalk(input),
    L = pathLength(walk.points);
  if (L < 1e-6) return [];
  const n = Math.min(maxFrames, Math.max(2, Math.ceil((L / walk.speed) * fps) + 1)),
    frames = [];
  for (let i = 0; i < n; i++) {
    const s = (L * i) / (n - 1),
      p = along(walk.points, s),
      q = along(walk.points, s + lookAhead);
    frames.push({ pos: { x: p.x, y: p.y, z: walk.eye }, look: { x: q.x, y: q.y, z: walk.eye } });
  }
  return frames;
}

// the view direction for a pixel of an equirectangular panorama: u (0..1) runs west to east round the horizon starting behind the
// viewer, v (0..1) runs from straight up to straight down. Returned in plan axes: x east, y north, z up; a unit vector.
export function equirectDir(u, v) {
  const lon = (u - 0.5) * 2 * Math.PI,
    lat = (0.5 - v) * Math.PI;
  return { x: Math.cos(lat) * Math.sin(lon), y: Math.cos(lat) * Math.cos(lon), z: Math.sin(lat) };
}
