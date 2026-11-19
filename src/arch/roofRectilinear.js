// @ts-check
// Roofs over footprints that are not convex: an L, T, U or plus shaped house whose walls all meet at right angles (the house may be turned to any angle).
//
// How it works. The footprint is covered with its largest rectangles (an L is two overlapping bars). Each rectangle gets its own roof, the same pitch everywhere, a hip roof (all four
// sides slope) or a gable roof (the two long sides slope, the short sides are gable ends). The roof of the whole house is the highest of those roofs at every point, which is how a
// builder frames it: where two wings meet the planes cross along a valley, and a wing that stands higher than its neighbour shows through as a cross gable or a cross hip. The roof planes
// are cut into faces where one roof takes over from another, and faces of the same plane are joined back into one. Plan feet; heights are feet above the plate; pitch is rise in 12.
// Not handled here: footprints with angled walls (give each convex part its own roof), holes, and per-edge eave choices (a shed or flat roof is one plane or one level).
import { inchesToFeet } from '../core/scale.js';

const EPS = 1e-9,
  r3 = (x) => Math.round(x * 1000) / 1000;
const area2 = (poly) =>
  poly.reduce((a, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return a + (p.x * q.y - q.x * p.y);
  }, 0);
const polyArea = (poly) => Math.abs(area2(poly)) / 2;
const near = (a, b, t = 1e-7) => Math.hypot(a.x - b.x, a.y - b.y) < t;

function clip(poly, f) {
  // keep where f(point) >= 0, f linear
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
const tidy = (poly) => {
  // drop repeated and collinear vertices
  let p = poly.filter((v, i) => !near(v, poly[(i + 1) % poly.length], 1e-4));
  let changed = true;
  while (changed && p.length > 3) {
    changed = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i - 1 + p.length) % p.length],
        b = p[i],
        c = p[(i + 1) % p.length];
      if (Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < 1e-5) {
        p = p.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return p;
};
const inside = (pt, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

// the largest rectangles inside an axis-aligned polygon, enough of them to cover it
export function coverWithRectangles(poly) {
  const xs = [...new Set(poly.map((p) => r3(p.x)))].sort((a, b) => a - b),
    ys = [...new Set(poly.map((p) => r3(p.y)))].sort((a, b) => a - b);
  const nx = xs.length - 1,
    ny = ys.length - 1,
    cell = [];
  for (let i = 0; i < nx; i++) {
    cell.push([]);
    for (let j = 0; j < ny; j++) cell[i].push(inside({ x: (xs[i] + xs[i + 1]) / 2, y: (ys[j] + ys[j + 1]) / 2 }, poly));
  }
  const full = (i0, i1, j0, j1) => {
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (!cell[i][j]) return false;
    return true;
  };
  const all = [];
  for (let i0 = 0; i0 < nx; i0++)
    for (let i1 = i0; i1 < nx; i1++) for (let j0 = 0; j0 < ny; j0++) for (let j1 = j0; j1 < ny; j1++) if (full(i0, i1, j0, j1)) all.push({ i0, i1, j0, j1 });
  const maximal = all.filter((a) => !all.some((b) => b !== a && b.i0 <= a.i0 && b.i1 >= a.i1 && b.j0 <= a.j0 && b.j1 >= a.j1));
  const area = (r) => (xs[r.i1 + 1] - xs[r.i0]) * (ys[r.j1 + 1] - ys[r.j0]);
  const covered = cell.map((c) => c.map(() => false)),
    chosen = [];
  const gain = (r) => {
    let g = 0;
    for (let i = r.i0; i <= r.i1; i++) for (let j = r.j0; j <= r.j1; j++) if (!covered[i][j]) g += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
    return g;
  };
  for (;;) {
    let best = null,
      bg = 1e-9;
    for (const r of maximal) {
      const g = gain(r);
      if (g > bg + 1e-9 || (best && Math.abs(g - bg) <= 1e-9 && area(r) > area(best))) {
        best = r;
        bg = g;
      }
    }
    if (!best) break;
    chosen.push(best);
    for (let i = best.i0; i <= best.i1; i++) for (let j = best.j0; j <= best.j1; j++) covered[i][j] = true;
  }
  return chosen.map((r) => ({ x0: xs[r.i0], x1: xs[r.i1 + 1], y0: ys[r.j0], y1: ys[r.j1 + 1] }));
}

// put points that lie on an edge of the polygon into it, so neighbouring faces share whole edges
function splitEdges(poly, pts) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    out.push(a);
    const dx = b.x - a.x,
      dy = b.y - a.y,
      L2 = dx * dx + dy * dy,
      on = [];
    for (const p of pts) {
      const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2;
      if (t > 1e-7 && t < 1 - 1e-7 && Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) < 1e-7) on.push({ t, p: { x: p.x, y: p.y } });
    }
    on.sort((u, v) => u.t - v.t);
    for (const o of on) if (!near(o.p, out[out.length - 1])) out.push(o.p);
  }
  return out;
}
export function planRectilinearRoof(roof, poly) {
  const problems = [],
    notes = [],
    empty = (p) => ({ roof, ok: false, problems: p, notes, faces: [], gables: [], lines: [], rafters: [], quantities: null, rects: [] });
  const n = poly.length;
  // turn the house square to the axes
  const theta = Math.atan2(poly[1].y - poly[0].y, poly[1].x - poly[0].x),
    c = Math.cos(theta),
    s = Math.sin(theta);
  const fwd = (p) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c }),
    back = (p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
  const P = poly.map(fwd);
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[(i + 1) % n];
    if (Math.abs(a.x - b.x) > 1e-6 && Math.abs(a.y - b.y) > 1e-6)
      return empty([
        'This footprint has angled walls. A roof over an L, T or U shape needs every wall at a right angle to its neighbours; give each straight part of an angled house its own roof',
      ]);
  }

  const slope = roof.pitch / 12,
    over = inchesToFeet(roof.overhang),
    z0 = roof.plateHeight,
    cosF = Math.sqrt(1 + slope * slope);
  const planeOf = (nrm, o) => ({ A: slope * nrm.x, B: slope * nrm.y, C: z0 - slope * (nrm.x * o.x + nrm.y * o.y), nrm, origin: o });
  const zOf = (pl, p) => pl.A * p.x + pl.B * p.y + pl.C;
  const key = (pl) => `${pl.A.toFixed(5)},${pl.B.toFixed(5)},${pl.C.toFixed(4)}`;

  // outline with the overhang: each edge moved outward, corners where neighbouring moved edges meet
  const edges = P.map((p, i) => {
    const q = P[(i + 1) % n],
      dx = q.x - p.x,
      dy = q.y - p.y,
      len = Math.hypot(dx, dy);
    return { p, q, len, dir: { x: dx / len, y: dy / len }, out: { x: dy / len, y: -dx / len } };
  });
  const outlineR = P.map((v, i) => {
    const e0 = edges[(i - 1 + n) % n],
      e1 = edges[i],
      det = e0.dir.x * e1.dir.y - e0.dir.y * e1.dir.x;
    if (Math.abs(det) < 1e-9) return { x: v.x + e1.out.x * over, y: v.y + e1.out.y * over };
    const a = { x: e0.p.x + e0.out.x * over, y: e0.p.y + e0.out.y * over },
      b = { x: e1.p.x + e1.out.x * over, y: e1.p.y + e1.out.y * over };
    const t = ((b.x - a.x) * e1.dir.y - (b.y - a.y) * e1.dir.x) / det;
    return { x: a.x + e0.dir.x * t, y: a.y + e0.dir.y * t };
  });

  let faces2 = [],
    rectsOut = [],
    planesOf = [],
    eaveNote = null; // faces2: [{ key, plane, poly }]
  const roofRects = [];
  if (roof.type === 'flat') faces2 = [{ key: 'flat', plane: { A: 0, B: 0, C: z0, nrm: { x: 0, y: 1 }, origin: P[0] }, poly: outlineR }];
  else if (roof.type === 'shed') {
    const e = edges[Math.min(n - 1, Math.max(0, roof.shedLow))],
      nrm = { x: -e.out.x, y: -e.out.y },
      pl = planeOf(nrm, e.p);
    faces2 = [{ key: key(pl), plane: pl, poly: outlineR }];
  } else {
    const rects = coverWithRectangles(P);
    rects.forEach((r, k) => {
      const planes = [
        { side: 'bottom', nrm: { x: 0, y: 1 }, o: { x: r.x0, y: r.y0 } },
        { side: 'right', nrm: { x: -1, y: 0 }, o: { x: r.x1, y: r.y0 } },
        { side: 'top', nrm: { x: 0, y: -1 }, o: { x: r.x0, y: r.y1 } },
        { side: 'left', nrm: { x: 1, y: 0 }, o: { x: r.x0, y: r.y0 } },
      ];
      const W = r.x1 - r.x0,
        D = r.y1 - r.y0,
        long = W >= D ? ['bottom', 'top'] : ['left', 'right'];
      const used = (roof.type === 'hip' ? planes : planes.filter((p) => long.includes(p.side))).map((p) => ({ ...p, plane: planeOf(p.nrm, p.o) }));
      roofRects.push({ r, E: { x0: r.x0 - over, x1: r.x1 + over, y0: r.y0 - over, y1: r.y1 + over }, planes: used, index: k });
    });
    const boxPoly = (E) => [
      { x: E.x0, y: E.y0 },
      { x: E.x1, y: E.y0 },
      { x: E.x1, y: E.y1 },
      { x: E.x0, y: E.y1 },
    ];
    const boxSides = (E) => [(p) => p.x - E.x0, (p) => E.x1 - p.x, (p) => p.y - E.y0, (p) => E.y1 - p.y];
    for (const rr of roofRects)
      for (const pl of rr.planes) {
        let piece = boxPoly(rr.E);
        for (const other of rr.planes) if (other !== pl) piece = clip(piece, (p) => zOf(other.plane, p) - zOf(pl.plane, p));
        if (piece.length < 3 || polyArea(piece) < 1e-9) continue;
        let remain = [piece];
        for (const m of roofRects) {
          if (m === rr) continue;
          const delta = m.index < rr.index ? -1e-6 : 1e-6;
          const hs = [...boxSides(m.E), ...m.planes.map((mp) => (p) => zOf(mp.plane, p) - zOf(pl.plane, p) - delta)];
          const next = [];
          for (const pc of remain) {
            let cur = pc;
            for (const h of hs) {
              const outside = clip(cur, (p) => -h(p));
              if (outside.length >= 3 && polyArea(outside) > 1e-9) next.push(outside);
              cur = clip(cur, h);
              if (cur.length < 3) break;
            }
          }
          remain = next;
          if (!remain.length) break;
        }
        for (const pc of remain) if (polyArea(pc) > 1e-4) faces2.push({ key: key(pl.plane), plane: pl.plane, poly: pc });
      }
    rectsOut = roofRects.map((x) => x.r);
    // join the pieces of one plane back together
    const byKey = new Map();
    for (const f of faces2) (byKey.get(f.key) ?? byKey.set(f.key, []).get(f.key)).push(f);
    const joined = [];
    for (const [k, list] of byKey) {
      let polys = list.map((f) => f.poly),
        merged = true;
      while (merged) {
        merged = false;
        outer: for (let a = 0; a < polys.length; a++)
          for (let b = a + 1; b < polys.length; b++) {
            const p = splitEdges(polys[a], polys[b]),
              q = splitEdges(polys[b], polys[a]);
            for (let i = 0; i < p.length; i++)
              for (let j = 0; j < q.length; j++) {
                if (near(p[i], q[(j + 1) % q.length]) && near(p[(i + 1) % p.length], q[j])) {
                  const poly2 = [];
                  for (let t = 1; t <= p.length; t++) poly2.push(p[(i + t) % p.length]);
                  for (let t = 2; t < q.length; t++) poly2.push(q[(j + t) % q.length]);
                  polys = polys.filter((_, t) => t !== a && t !== b);
                  polys.push(tidy(poly2));
                  merged = true;
                  break outer;
                }
              }
          }
      }
      for (const poly2 of polys) joined.push({ key: k, plane: list[0].plane, poly: tidy(poly2) });
    }
    faces2 = joined.map((f) => ({ ...f, poly: tidy(f.poly) }));
  }
  eaveNote = roof.eaves?.length
    ? 'Choosing eave edges one by one is not available on an L, T or U shaped roof; the long sides of each wing are the eaves of a gable roof'
    : null;
  if (eaveNote) notes.push(eaveNote);

  const heightAt = (p) => {
    if (roof.type === 'flat') return z0;
    if (roof.type === 'shed') return zOf(faces2[0].plane, p);
    let z = -Infinity;
    for (const rr of roofRects)
      if (p.x >= rr.E.x0 - 1e-7 && p.x <= rr.E.x1 + 1e-7 && p.y >= rr.E.y0 - 1e-7 && p.y <= rr.E.y1 + 1e-7)
        z = Math.max(z, Math.min(...rr.planes.map((pl) => zOf(pl.plane, p))));
    return z;
  };

  const faces = faces2
    .filter((f) => f.poly.length >= 3 && polyArea(f.poly) > 1e-6)
    .map((f, i) => ({
      edge: i,
      plane: { A: f.plane.A, B: f.plane.B, C: f.plane.C },
      poly2: f.poly.map(back),
      poly3: f.poly.map((p) => ({ ...back(p), z: r3(zOf(f.plane, p)) })),
      _r: f,
    }));

  // gable end walls: wall edges the roof rises above
  const planeList = roof.type === 'gable' || roof.type === 'hip' ? roofRects.flatMap((rr) => rr.planes.map((pl) => pl.plane)) : [];
  const gables = [];
  edges.forEach((e, i) => {
    const ts = [0, 1];
    for (let a = 0; a < planeList.length; a++)
      for (let b = a + 1; b < planeList.length; b++) {
        const fa0 = zOf(planeList[a], e.p) - zOf(planeList[b], e.p),
          fa1 = zOf(planeList[a], e.q) - zOf(planeList[b], e.q);
        if (fa0 * fa1 < 0) ts.push(fa0 / (fa0 - fa1));
      }
    ts.sort((u, v) => u - v);
    const top = ts
      .filter((t, k) => k === 0 || t - ts[k - 1] > 1e-9)
      .map((t) => {
        const p = { x: e.p.x + (e.q.x - e.p.x) * t, y: e.p.y + (e.q.y - e.p.y) * t };
        return { ...back(p), z: r3(Math.max(z0, heightAt(p))) };
      });
    if (Math.max(...top.map((p) => p.z)) - z0 < 1e-3) return;
    const a = back(e.p),
      b = back(e.q);
    gables.push({
      edge: i,
      length: r3(e.len),
      top,
      poly3: [{ x: a.x, y: a.y, z: z0 }, ...top, { x: b.x, y: b.y, z: z0 }].filter(
        (v, k, arr) => k === 0 || Math.hypot(v.x - arr[k - 1].x, v.y - arr[k - 1].y, v.z - arr[k - 1].z) > 1e-7,
      ),
      rise: r3(Math.max(...top.map((p) => p.z)) - z0),
      base: z0,
    });
  });

  // ridges, hips, valleys: edges shared by two faces of different planes; eaves and rakes: the outline
  const allPts = faces.flatMap((f) => f.poly3);
  const fine = faces.map((f) => ({
    f,
    poly: splitEdges(
      f.poly3.map((p) => ({ x: p.x, y: p.y, z: p.z })),
      allPts,
    ).map((p) => (p.z === undefined ? { ...p, z: zOf(f._r.plane, fwd(p)) } : p)),
  }));
  const pk = (p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`;
  const segs = new Map();
  for (const { f, poly: pp } of fine)
    pp.forEach((p, k) => {
      const q = pp[(k + 1) % pp.length],
        id = [pk(p), pk(q)].sort().join('|');
      (segs.get(id) ?? segs.set(id, []).get(id)).push({ p, q, f });
    });
  const lineList = [];
  for (const list of segs.values()) {
    const { p, q } = list[0],
      len3 = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    if (len3 < 1e-3) continue;
    if (list.length >= 2) {
      const [u, v] = list;
      if (key(u.f._r.plane) === key(v.f._r.plane)) continue;
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
        dl = Math.hypot(q.x - p.x, q.y - p.y) || 1,
        nn = { x: -(q.y - p.y) / dl, y: (q.x - p.x) / dl };
      const plus =
          (u.f.poly2.reduce((a, t) => a + t.x, 0) / u.f.poly2.length - mid.x) * nn.x +
            (u.f.poly2.reduce((a, t) => a + t.y, 0) / u.f.poly2.length - mid.y) * nn.y >
          0
            ? u
            : v,
        minus = plus === u ? v : u;
      const m = fwd(mid),
        nr = { x: nn.x * c + nn.y * s, y: -nn.x * s + nn.y * c },
        h = 1e-3;
      const zPlus = zOf(plus.f._r.plane, { x: m.x + nr.x * h, y: m.y + nr.y * h }),
        zMinus = zOf(minus.f._r.plane, { x: m.x - nr.x * h, y: m.y - nr.y * h }),
        zMid = zOf(plus.f._r.plane, m);
      const kind = (zPlus + zMinus) / 2 < zMid - 1e-9 ? (Math.abs(p.z - q.z) < 1e-4 ? 'ridge' : 'hip') : 'valley';
      lineList.push({ kind, a: p, b: q, length: r3(len3) });
    } else lineList.push({ kind: Math.abs(p.z - q.z) < 1e-4 && Math.abs(p.z - (z0 - slope * over)) < 1e-3 ? 'eave' : 'edge', a: p, b: q, length: r3(len3) });
  }

  // rafters: lines up the slope of each face at the spacing, each as long as its face (even-odd across a face that bends)
  const sp = inchesToFeet(roof.spacing),
    rafters = [];
  for (const f of faces) {
    if (roof.type === 'flat') break;
    const pl = f._r.plane,
      g = Math.hypot(pl.A, pl.B);
    if (g < 1e-9) continue;
    const nrm = { x: pl.A / g, y: pl.B / g },
      tdir = { x: -nrm.y, y: nrm.x },
      o = pl.origin ?? { x: 0, y: 0 };
    const poly = f._r.poly,
      us = poly.map((p) => (p.x - o.x) * tdir.x + (p.y - o.y) * tdir.y),
      k0 = Math.ceil(Math.min(...us) / sp - 1e-9),
      k1 = Math.floor(Math.max(...us) / sp + 1e-9);
    for (let k = k0; k <= k1; k++) {
      const u = k * sp,
        ws = [];
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length],
          ua = us[i],
          ub = us[(i + 1) % poly.length];
        if (ua < u !== ub < u) {
          const t = (u - ua) / (ub - ua),
            x = a.x + (b.x - a.x) * t,
            y = a.y + (b.y - a.y) * t;
          ws.push((x - o.x) * nrm.x + (y - o.y) * nrm.y);
        }
      });
      ws.sort((p, q) => p - q);
      for (let i = 0; i + 1 < ws.length; i += 2) {
        const w0 = ws[i],
          w1 = ws[i + 1];
        if (w1 - w0 < 1e-4) continue;
        const at = (w) => back({ x: o.x + tdir.x * u + nrm.x * w, y: o.y + tdir.y * u + nrm.y * w });
        rafters.push({
          face: f.edge,
          offset: r3(u),
          length: r3((w1 - w0) * cosF),
          plan: [
            { x: r3(at(w0).x), y: r3(at(w0).y) },
            { x: r3(at(w1).x), y: r3(at(w1).y) },
          ],
        });
      }
    }
  }

  const surface = faces.reduce((a, f) => a + polyArea(f.poly2) * (roof.type === 'flat' ? 1 : cosF), 0);
  const sum = (kind) => r3(lineList.filter((l) => l.kind === kind).reduce((a, l) => a + l.length, 0));
  const ridgeHeight = faces.length ? Math.max(...faces.flatMap((f) => f.poly3.map((p) => p.z))) : z0;
  const quantities = {
    footprintArea: r3(polyArea(P)),
    roofArea: r3(surface),
    squares: r3(surface / 100),
    squaresWithWaste: r3((surface * (1 + roof.waste)) / 100),
    ridgeLength: sum('ridge'),
    hipLength: sum('hip'),
    valleyLength: sum('valley'),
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
  else if (roof.type !== 'flat' && roof.pitch < 4) notes.push('A pitch under 4:12 needs double underlayment under asphalt shingles in most codes');
  if (roof.type === 'flat') notes.push('A flat roof still needs a slight fall (about 1/4 in per foot) to drain; set it with the framing');
  if (quantities.valleyLength > 0) notes.push(`${quantities.valleyLength} ft of valley: line it with metal or woven shingles and check the flashing`);
  if (quantities.longestRafter > 14)
    notes.push(
      `The longest rafter is ${quantities.longestRafter} ft: check its size and span against the code or an engineer (a ${roof.rafterSize} spans about 10 to 14 ft at ${roof.spacing} in)`,
    );
  return {
    roof,
    outline: outlineR.map(back),
    faces: faces.map(({ _r, ...rest }) => rest),
    gables,
    lines: lineList,
    rafters,
    quantities,
    problems,
    notes,
    ok: problems.length === 0,
    eaves: [],
    gableEdges: gables.map((g) => g.edge),
    rects: rectsOut.map((r) => [fwdBack(r, back)]).flat(),
  };
}
const fwdBack = (r, back) => ({
  corners: [
    { x: r.x0, y: r.y0 },
    { x: r.x1, y: r.y0 },
    { x: r.x1, y: r.y1 },
    { x: r.x0, y: r.y1 },
  ].map(back),
});
