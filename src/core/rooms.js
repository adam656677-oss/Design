const EPS = 1e-6;
const key = (p) => `${Math.round(p.x / EPS)},${Math.round(p.y / EPS)}`;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function segIntersect(a, b, c, d) {
  const r = { x: b.x - a.x, y: b.y - a.y },
    s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < EPS) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  const tol = 1e-9;
  if (t < -tol || t > 1 + tol || u < -tol || u > 1 + tol) return null;
  return { x: a.x + t * r.x, y: a.y + t * r.y };
}

function splitWalls(walls) {
  const cuts = walls.map((w) => [w.start, w.end]);
  for (let i = 0; i < walls.length; i++)
    for (let j = i + 1; j < walls.length; j++) {
      const p = segIntersect(walls[i].start, walls[i].end, walls[j].start, walls[j].end);
      if (p) {
        cuts[i].push(p);
        cuts[j].push(p);
      }
    }
  const edges = [];
  walls.forEach((w, i) => {
    const dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y,
      L2 = dx * dx + dy * dy;
    if (L2 < EPS) return;
    const pts = cuts[i].map((p) => ({ p, t: ((p.x - w.start.x) * dx + (p.y - w.start.y) * dy) / L2 })).sort((a, b) => a.t - b.t);
    for (let k = 0; k < pts.length - 1; k++)
      if (dist(pts[k].p, pts[k + 1].p) > EPS) edges.push({ a: pts[k].p, b: pts[k + 1].p, wall: w.id, thickness: w.thickness ?? 0 });
  });
  return edges;
}

function buildGraph(edges) {
  const nodes = new Map();
  const seen = new Set();
  const list = [];
  const node = (p) => {
    const k = key(p);
    if (!nodes.has(k)) nodes.set(k, { k, p: { x: p.x, y: p.y }, out: [] });
    return nodes.get(k);
  };
  for (const e of edges) {
    const A = node(e.a),
      B = node(e.b);
    const id = A.k < B.k ? `${A.k}|${B.k}` : `${B.k}|${A.k}`;
    if (A === B || seen.has(id)) continue;
    seen.add(id);
    list.push({ A, B, wall: e.wall, thickness: e.thickness, alive: true });
  }
  let changed = true;
  while (changed) {
    changed = false;
    const deg = new Map();
    for (const e of list) if (e.alive) for (const n of [e.A, e.B]) deg.set(n.k, (deg.get(n.k) ?? 0) + 1);
    for (const e of list)
      if (e.alive && (deg.get(e.A.k) === 1 || deg.get(e.B.k) === 1)) {
        e.alive = false;
        changed = true;
      }
  }
  return list.filter((e) => e.alive);
}

export const polygonArea = (poly) =>
  poly.reduce((s, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return s + (p.x * q.y - q.x * p.y);
  }, 0) / 2;

export function pointInPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// Offset a CCW polygon inward by per-edge distance (negative = outward).
export function offsetPolygon(poly, offsets) {
  const n = poly.length,
    lines = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i],
      b = poly[(i + 1) % n],
      L = dist(a, b);
    const ux = (b.x - a.x) / L,
      uy = (b.y - a.y) / L,
      o = offsets[i];
    lines.push({ p: { x: a.x - uy * o, y: a.y + ux * o }, u: { x: ux, y: uy } });
  }
  return poly.map((_, i) => {
    const l1 = lines[(i - 1 + n) % n],
      l2 = lines[i];
    const den = l1.u.x * l2.u.y - l1.u.y * l2.u.x;
    if (Math.abs(den) < EPS) return { x: l2.p.x, y: l2.p.y };
    const t = ((l2.p.x - l1.p.x) * l2.u.y - (l2.p.y - l1.p.y) * l2.u.x) / den;
    return { x: l1.p.x + t * l1.u.x, y: l1.p.y + t * l1.u.y };
  });
}

export function detectRooms(walls) {
  const edges = buildGraph(splitWalls(walls));
  const half = [];
  for (const e of edges) {
    const h1 = { from: e.A, to: e.B, e, used: false },
      h2 = { from: e.B, to: e.A, e, used: false };
    h1.twin = h2;
    h2.twin = h1;
    half.push(h1, h2);
    e.A.out.push(h1);
    e.B.out.push(h2);
  }
  for (const h of half) h.angle = Math.atan2(h.to.p.y - h.from.p.y, h.to.p.x - h.from.p.x);
  for (const h of half) {
    const n = h.from;
    if (!n.sorted) {
      n.out.sort((a, b) => a.angle - b.angle);
      n.sorted = true;
    }
  }

  const rooms = [];
  for (const start of half) {
    if (start.used) continue;
    const loop = [];
    let h = start,
      guard = 0;
    while (!h.used && guard++ < half.length + 2) {
      h.used = true;
      loop.push(h);
      const outs = h.to.out,
        i = outs.indexOf(h.twin);
      h = outs[(i - 1 + outs.length) % outs.length];
    }
    if (h !== start || loop.length < 3) continue;
    const poly = loop.map((x) => ({ x: x.from.p.x, y: x.from.p.y }));
    const grossArea = polygonArea(poly);
    if (grossArea <= EPS) continue;
    const half_t = loop.map((x) => x.e.thickness / 2);
    const interior = offsetPolygon(poly, half_t);
    rooms.push({
      polygon: poly,
      interior,
      footprint: offsetPolygon(
        poly,
        half_t.map((t) => -t),
      ),
      grossArea,
      netArea: polygonArea(interior),
      holes: [],
      perimeter: loop.reduce((s, x) => s + dist(x.from.p, x.to.p), 0),
      walls: [...new Set(loop.map((x) => x.e.wall))],
    });
  }
  assignIslands(rooms);
  rooms.forEach((r) => {
    r.area = r.netArea - r.holes.reduce((s, h) => s + polygonArea(h), 0);
  });
  return rooms;
}

// A room fully inside another room, sharing no walls with it, is an island (a hole in its smallest container).
function assignIslands(rooms) {
  for (const b of rooms) {
    let parent = null;
    for (const a of rooms) {
      if (a === b || a.grossArea <= b.grossArea) continue;
      if (a.walls.some((id) => b.walls.includes(id))) continue;
      if (!b.polygon.every((p) => pointInPolygon(p, a.polygon))) continue;
      if (!parent || a.grossArea < parent.grossArea) parent = a;
    }
    if (parent) {
      parent.holes.push(b.footprint);
      b.parent = rooms.indexOf(parent);
    }
  }
}
