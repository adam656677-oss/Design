// @ts-check
// Smart roof: a roof from a footprint, a pitch and an overhang. Every roof plane rises at the same slope from the edge it sits on, and the roof surface is the lowest of those
// planes, so the faces, ridges and hips fall out of clipping the footprint (a hip roof for every edge, a gable roof when two opposite edges are gable ends, a shed roof from one edge).
// A convex footprint (any rectangle, trapezoid or hexagon) is done here; an L, T or U shaped footprint with right-angle walls goes to roofRectilinear.js (valleys, cross gables). Plan coordinates are feet, heights are feet above the
// floor of the level, the pitch is rise in 12 of run. Pure: no document, no drawing. Defaults (overhang, spacing, waste) are common starting values, not engineering.
import { feetToInches, inchesToFeet } from '../core/scale.js';
import { planRectilinearRoof } from './roofRectilinear.js';

export const ROOF_TYPES = ['gable', 'hip', 'shed', 'flat'];
const EPS = 1e-9,
  TOL = 1e-6,
  r3 = (x) => Math.round(x * 1000) / 1000;

export function normalizeRoof(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const type = ROOF_TYPES.includes(raw.type) ? raw.type : 'gable';
  const poly = Array.isArray(raw.polygon) ? raw.polygon.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)).map((p) => ({ x: p.x, y: p.y })) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Roof'),
    type,
    levelId: String(raw.levelId ?? ''),
    polygon: poly,
    pitch: n(raw.pitch, 6, 0, 24),
    overhang: n(raw.overhang, 12, 0, 60),
    rakeOverhang: n(raw.rakeOverhang, raw.overhang ?? 12, 0, 60),
    plateHeight: n(raw.plateHeight, 9, 0, 60),
    spacing: n(raw.spacing, 24, 8, 48),
    rafterSize: String(raw.rafterSize ?? '2x8'),
    waste: n(raw.waste, 0.1, 0, 0.5),
    framing: raw.framing === 'trusses' ? 'trusses' : 'rafters',
    trim: { soffit: !!raw.trim?.soffit, fascia: !!raw.trim?.fascia, gutters: !!raw.trim?.gutters },
    eaves: Array.isArray(raw.eaves) ? raw.eaves.map(Number).filter(Number.isInteger) : null,
    shedLow: Number.isInteger(raw.shedLow) ? raw.shedLow : 0,
  };
}

const area2 = (poly) =>
  poly.reduce((a, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return a + (p.x * q.y - q.x * p.y);
  }, 0);
const isConvex = (poly) =>
  poly.every((p, i) => {
    const a = poly[(i + 1) % poly.length],
      b = poly[(i + 2) % poly.length];
    return (a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x) > -TOL;
  });

// keep the part of a polygon where f(point) >= 0, for f linear (Sutherland-Hodgman)
function clip(poly, f) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      fa = f(a),
      fb = f(b);
    if (fa >= -EPS) out.push(a);
    if ((fa > EPS && fb < -EPS) || (fa < -EPS && fb > EPS)) {
      const t = fa / (fa - fb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}
const polyArea = (poly) => Math.abs(area2(poly)) / 2;
const dedupe = (poly) =>
  poly.filter((p, i) => {
    const q = poly[(i + 1) % poly.length];
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-7;
  });

export function planRoof(input) {
  const roof = normalizeRoof(input),
    problems = [],
    notes = [];
  let poly = roof.polygon;
  if (poly.length < 3)
    return {
      roof,
      ok: false,
      problems: ['The roof needs a footprint of at least three corners'],
      notes,
      faces: [],
      gables: [],
      lines: [],
      rafters: [],
      quantities: null,
    };
  if (area2(poly) < 0) poly = [...poly].reverse(); // counter-clockwise, so the left of an edge is inside
  if (!isConvex(poly)) return planRectilinearRoof(roof, poly); // L, T, U and plus shapes: a roof for each wing, valleys where they meet
  const n = poly.length,
    slope = roof.pitch / 12,
    over = inchesToFeet(roof.overhang),
    rake = inchesToFeet(roof.rakeOverhang),
    z0 = roof.plateHeight;
  const edges = poly.map((p, i) => {
    const q = poly[(i + 1) % n],
      dx = q.x - p.x,
      dy = q.y - p.y,
      len = Math.hypot(dx, dy);
    return { i, p, q, len, dir: { x: dx / len, y: dy / len }, nrm: { x: -dy / len, y: dx / len } };
  });

  // which edges carry roof planes (eaves) and which are gable ends
  let eaveIdx;
  if (roof.type === 'flat') eaveIdx = [];
  else if (roof.type === 'hip') eaveIdx = edges.map((e) => e.i);
  else if (roof.type === 'shed') eaveIdx = [Math.min(n - 1, Math.max(0, roof.shedLow))];
  else if (roof.eaves) eaveIdx = roof.eaves.filter((i) => i >= 0 && i < n);
  else {
    const longest = edges.reduce((m, e) => (e.len > m.len ? e : m), edges[0]);
    eaveIdx = edges.filter((e) => Math.abs(e.dir.x * longest.dir.y - e.dir.y * longest.dir.x) < 0.35).map((e) => e.i); // within about 20 degrees of the longest edge
  }
  if (roof.type === 'gable' && eaveIdx.length < 2) problems.push('A gable roof needs two eave edges; set which edges are eaves');
  const gableIdx = roof.type === 'gable' ? edges.filter((e) => !eaveIdx.includes(e.i)).map((e) => e.i) : [];
  const overhangOf = (e) => (eaveIdx.includes(e.i) ? over : gableIdx.includes(e.i) ? rake : roof.type === 'shed' ? rake : over);

  // outline with the overhang: each edge moved outward, corners where neighbouring moved edges meet
  const lines = edges.map((e) => ({ x: e.p.x - e.nrm.x * overhangOf(e), y: e.p.y - e.nrm.y * overhangOf(e), dx: e.dir.x, dy: e.dir.y }));
  const outline = lines.map((l, i) => {
    const m = lines[(i - 1 + n) % n],
      det = m.dx * -l.dy - m.dy * -l.dx;
    const t = ((l.x - m.x) * -l.dy - (l.y - m.y) * -l.dx) / det;
    return { x: m.x + m.dx * t, y: m.y + m.dy * t };
  });

  const dist = (e) => (pt) => (pt.x - e.p.x) * e.nrm.x + (pt.y - e.p.y) * e.nrm.y; // how far inside edge e a point is (negative outside)
  const heightAt = (pt) => (eaveIdx.length ? z0 + slope * Math.min(...eaveIdx.map((i) => dist(edges[i])(pt))) : z0);
  const faces = [];
  if (roof.type === 'flat') faces.push({ edge: -1, poly2: outline, poly3: outline.map((p) => ({ ...p, z: z0 })) });
  else
    for (const i of eaveIdx) {
      let f = outline;
      for (const j of eaveIdx) if (j !== i) f = clip(f, (pt) => dist(edges[j])(pt) - dist(edges[i])(pt));
      f = dedupe(f);
      if (f.length >= 3 && polyArea(f) > 1e-6) faces.push({ edge: i, poly2: f, poly3: f.map((p) => ({ x: p.x, y: p.y, z: r3(heightAt(p)) })) });
    }

  // gable end walls: the triangle (or trapezoid) between the plate line and the roof, from the roof height along the edge
  const gables = gableIdx.map((i) => {
    const e = edges[i],
      ts = [0, 1];
    for (const a of eaveIdx)
      for (const b of eaveIdx)
        if (a < b) {
          const da = dist(edges[a]),
            db = dist(edges[b]),
            fa0 = da(e.p) - db(e.p),
            fa1 = da(e.q) - db(e.q);
          if (fa0 * fa1 < 0) ts.push(fa0 / (fa0 - fa1));
        }
    ts.sort((x, y) => x - y);
    const top = ts.map((t) => {
      const pt = { x: e.p.x + (e.q.x - e.p.x) * t, y: e.p.y + (e.q.y - e.p.y) * t };
      return { x: pt.x, y: pt.y, z: r3(heightAt(pt)) };
    });
    return {
      edge: i,
      length: r3(e.len),
      poly3: top.filter((v, k, arr) => k === 0 || Math.hypot(v.x - arr[k - 1].x, v.y - arr[k - 1].y, v.z - arr[k - 1].z) > 1e-7),
      rise: r3(Math.max(...top.map((p) => p.z)) - z0),
    };
  });

  // ridges and hips: boundaries shared by two faces; eaves and rakes: the outline
  const key = (p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`;
  const segs = new Map();
  for (const f of faces)
    f.poly3.forEach((p, k) => {
      const q = f.poly3[(k + 1) % f.poly3.length],
        id = [key(p), key(q)].sort().join('|');
      (segs.get(id) ?? segs.set(id, []).get(id)).push({ p, q, face: f.edge });
    });
  const lineList = [];
  for (const list of segs.values()) {
    const { p, q } = list[0],
      length3 = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    if (list.length >= 2) lineList.push({ kind: Math.abs(p.z - q.z) < 1e-4 ? 'ridge' : 'hip', a: p, b: q, length: r3(length3) });
    else {
      const e = edges.find((ed) => ed.i === list[0].face);
      lineList.push({
        kind: e && eaveIdx.includes(e.i) && Math.abs(p.z - q.z) < 1e-4 && Math.abs(p.z - (z0 - slope * over)) < 1e-3 ? 'eave' : 'edge',
        a: p,
        b: q,
        length: r3(length3),
      });
    }
  }

  // common and jack rafters: lines up the slope from each eave edge, at the spacing, each as long as its face
  const sp = inchesToFeet(roof.spacing),
    cosF = Math.sqrt(1 + slope * slope),
    rafters = [];
  for (const f of faces) {
    if (f.edge < 0) continue;
    const e = edges[f.edge];
    for (let t = 0; t <= e.len + 1e-9; t += sp) {
      const px = e.p.x + e.dir.x * t,
        py = e.p.y + e.dir.y * t;
      const ts = []; // where the line up the slope crosses the face's boundary
      f.poly2.forEach((a, k) => {
        const b = f.poly2[(k + 1) % f.poly2.length],
          sx = b.x - a.x,
          sy = b.y - a.y,
          det = e.nrm.x * -sy - e.nrm.y * -sx;
        if (Math.abs(det) < 1e-12) return;
        const u = ((a.x - px) * -sy - (a.y - py) * -sx) / det,
          w = (e.nrm.x * (a.y - py) - e.nrm.y * (a.x - px)) / det;
        if (w >= -1e-9 && w <= 1 + 1e-9) ts.push(u);
      });
      if (ts.length < 2) continue;
      const u0 = Math.min(...ts),
        u1 = Math.max(...ts);
      if (u1 - u0 > 1e-4)
        rafters.push({
          face: f.edge,
          offset: r3(t),
          length: r3((u1 - u0) * cosF),
          plan: [
            { x: r3(px + e.nrm.x * u0), y: r3(py + e.nrm.y * u0) },
            { x: r3(px + e.nrm.x * u1), y: r3(py + e.nrm.y * u1) },
          ],
        });
    }
  }

  const surface = faces.reduce((a, f) => a + polyArea(f.poly2) * (f.edge < 0 ? 1 : cosF), 0);
  const sum = (kind) => r3(lineList.filter((l) => l.kind === kind).reduce((a, l) => a + l.length, 0));
  const ridgeHeight = faces.length ? Math.max(...faces.flatMap((f) => f.poly3.map((p) => p.z))) : z0;
  const quantities = {
    footprintArea: r3(polyArea(poly)),
    roofArea: r3(surface),
    squares: r3(surface / 100),
    squaresWithWaste: r3((surface * (1 + roof.waste)) / 100),
    ridgeLength: sum('ridge'),
    hipLength: sum('hip'),
    eaveLength: sum('eave'),
    rakeLength: r3(gables.reduce((a, g) => a + g.length * cosF, 0)),
    ridgeHeight: r3(ridgeHeight),
    riseOverPlate: r3(ridgeHeight - z0),
    angle: r3((Math.atan(slope) * 180) / Math.PI),
    rafters: rafters.length,
    rafterFeet: r3(rafters.reduce((a, r) => a + r.length, 0)),
    longestRafter: rafters.length ? r3(Math.max(...rafters.map((r) => r.length))) : 0,
  };
  if (roof.type !== 'flat' && roof.pitch < 2)
    problems.push(`A ${roof.pitch}:12 pitch is under 2:12, the usual lowest for shingles; use membrane roofing or more pitch`);
  else if (roof.type !== 'flat' && roof.pitch < 4) notes.push(`A pitch under 4:12 needs double underlayment under asphalt shingles in most codes`);
  if (roof.type === 'flat') notes.push('A flat roof still needs a slight fall (about 1/4 in per foot) to drain; set it with the framing');
  const longest = rafters.length ? quantities.longestRafter : 0;
  if (longest > 14)
    notes.push(
      `The longest rafter is ${longest} ft: check its size and span against the code or an engineer (a ${roof.rafterSize} spans about 10 to 14 ft at ${roof.spacing} in)`,
    );
  return {
    roof,
    outline,
    faces,
    gables,
    lines: lineList,
    rafters,
    quantities,
    problems,
    notes,
    ok: problems.length === 0,
    eaves: eaveIdx,
    gableEdges: gableIdx,
  };
}

export { feetToInches };
