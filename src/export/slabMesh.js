// @ts-check
// Floor and ceiling meshes from slab data (see slabs.js): an outline with optional holes, extruded between two elevations.
const EPS = 1e-9;
const signedArea = (p) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length];
    return s + (a.x * b.y - b.x * a.y);
  }, 0) / 2;
const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const same = (a, b) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;

function segmentsCross(a, b, c, d) {
  if (same(a, c) || same(a, d) || same(b, c) || same(b, d)) return false;
  const d1 = cross(a, b, c),
    d2 = cross(a, b, d),
    d3 = cross(c, d, a),
    d4 = cross(c, d, b);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}
function edgesOf(poly) {
  return poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);
}

// Join each hole (clockwise) to the outline (counter-clockwise) with a bridge so ear clipping sees one polygon.
function bridge(outer, holes) {
  let poly = outer.slice();
  const pending = holes.map((h) => h.slice()).sort((a, b) => Math.max(...b.map((p) => p.x)) - Math.max(...a.map((p) => p.x)));
  while (pending.length) {
    const hole = pending.shift();
    let mi = 0;
    hole.forEach((p, i) => {
      if (p.x > hole[mi].x) mi = i;
    });
    const M = hole[mi];
    const blockers = [...edgesOf(poly), ...pending.flatMap(edgesOf), ...edgesOf(hole)];
    let best = -1,
      bestD = Infinity;
    poly.forEach((V, i) => {
      const d = Math.hypot(V.x - M.x, V.y - M.y);
      if (d >= bestD) return;
      if (blockers.some(([a, b]) => segmentsCross(M, V, a, b))) return;
      best = i;
      bestD = d;
    });
    if (best < 0) throw new Error('Could not connect a hole to the outline');
    const ring = [...hole.slice(mi), ...hole.slice(0, mi), hole[mi]];
    poly = [...poly.slice(0, best + 1), ...ring, poly[best], ...poly.slice(best + 1)];
  }
  return poly;
}

export function triangulate(outline, holes = []) {
  if (outline.length < 3) throw new Error('A slab outline needs at least 3 points');
  const ccw = (p) => (signedArea(p) >= 0 ? p.slice() : p.slice().reverse());
  const cw = (p) => (signedArea(p) <= 0 ? p.slice() : p.slice().reverse());
  const poly = bridge(ccw(outline), holes.map(cw));
  const idx = poly.map((_, i) => i),
    tris = [];
  const inside = (p, a, b, c) => cross(a, b, p) >= -EPS && cross(b, c, p) >= -EPS && cross(c, a, p) >= -EPS;
  let guard = 0;
  while (idx.length > 3) {
    if (guard++ > poly.length * poly.length + 10) throw new Error('Could not triangulate slab');
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k + idx.length - 1) % idx.length],
        ib = idx[k],
        ic = idx[(k + 1) % idx.length];
      const a = poly[ia],
        b = poly[ib],
        c = poly[ic];
      if (cross(a, b, c) <= EPS) continue;
      const blocked = idx.some(
        (j) => j !== ia && j !== ib && j !== ic && !same(poly[j], a) && !same(poly[j], b) && !same(poly[j], c) && inside(poly[j], a, b, c),
      );
      if (blocked) continue;
      tris.push([ia, ib, ic]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) throw new Error('Could not triangulate slab');
  }
  if (cross(poly[idx[0]], poly[idx[1]], poly[idx[2]]) > EPS) tris.push([idx[0], idx[1], idx[2]]);
  return { points: poly, triangles: tris };
}

export function buildSlabMesh(slab) {
  const { outline, holes = [], topElevation: top, bottomElevation: bot } = slab;
  if (!(top > bot)) throw new Error('Slab top must be above its bottom');
  const ccw = (p) => (signedArea(p) >= 0 ? p : p.slice().reverse());
  const cw = (p) => (signedArea(p) <= 0 ? p : p.slice().reverse());
  const { points, triangles } = triangulate(outline, holes);
  const positions = [],
    normals = [],
    indices = [];
  const vertex = (p, z, n) => {
    positions.push(p.x, p.y, z);
    normals.push(...n);
    return positions.length / 3 - 1;
  };
  const topIdx = points.map((p) => vertex(p, top, [0, 0, 1]));
  for (const [a, b, c] of triangles) indices.push(topIdx[a], topIdx[b], topIdx[c]);
  const botIdx = points.map((p) => vertex(p, bot, [0, 0, -1]));
  for (const [a, b, c] of triangles) indices.push(botIdx[a], botIdx[c], botIdx[b]);
  const ring = (loop) =>
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length],
        L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < EPS) return;
      const n = [(b.y - a.y) / L, -(b.x - a.x) / L, 0];
      const s = [vertex(a, bot, n), vertex(b, bot, n), vertex(b, top, n), vertex(a, top, n)];
      indices.push(s[0], s[1], s[2], s[0], s[2], s[3]);
    });
  ring(ccw(outline));
  holes.forEach((h) => ring(cw(h)));
  return { positions, normals, indices };
}
