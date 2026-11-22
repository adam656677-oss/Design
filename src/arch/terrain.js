// Terrain from survey points: a triangulated surface (Delaunay, by the Bowyer-Watson method), the elevation and the slope at any point, contour lines at an interval, a
// profile along a line, the cut and fill to level a building pad, and the drainage fall away from the house. Plan coordinates are feet (x east, y north), elevations are feet.
// Points come from a survey, typed in, or a CSV of x,y,z (or x,y,elevation) rows. Pure: no document, no drawing.
//
// The drainage rule checked is the common residential one (IRC R401.3): the ground falls at least 5 percent (6 in) over the first 10 ft away from the foundation. Confirm it
// with the local code and the soils report.

const EPS = 1e-9,
  r3 = (x) => Math.round(x * 1000) / 1000;

export function normalizeSite(raw = {}) {
  const points = Array.isArray(raw.points)
    ? raw.points.filter((p) => ['x', 'y', 'z'].every((k) => Number.isFinite(Number(p?.[k])))).map((p) => ({ x: Number(p.x), y: Number(p.y), z: Number(p.z) }))
    : [];
  const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const pad =
    raw.pad && Array.isArray(raw.pad.polygon) && raw.pad.polygon.length >= 3
      ? {
          polygon: raw.pad.polygon.map((p) => ({ x: Number(p.x), y: Number(p.y) })),
          elevation: num(raw.pad.elevation, 0, -1000, 100000),
          slopeOut: num(raw.pad.slopeOut, 0.5, 0.05, 10),
        }
      : null;
  // proposed grading settings (src/site/grading.js normalizes them); kept as given so the site file stays free of the grading module
  const grading = raw.grading && typeof raw.grading === 'object' ? { ...raw.grading } : null;
  return { points, interval: num(raw.interval, 1, 0.1, 50), pad, grading };
}

// CSV or whitespace text: x,y,z per line; an optional header line is skipped; lines starting with # are comments. Returns { points, skipped }.
export function parsePoints(text) {
  const points = [],
    skipped = [];
  String(text ?? '')
    .split(/\r?\n/)
    .forEach((line, i) => {
      const t = line.trim();
      if (!t || t.startsWith('#')) return;
      const cells = t.split(/[,;\t ]+/).filter((c) => c !== '');
      const nums = cells.map(Number);
      if (cells.length >= 4 && nums.slice(0, 4).every(Number.isFinite)) {
        points.push({ x: nums[1], y: nums[2], z: nums[3] });
        return;
      } // four numbers: a point number first, then x, y, z
      if (cells.length >= 3 && nums.slice(0, 3).every(Number.isFinite)) {
        points.push({ x: nums[0], y: nums[1], z: nums[2] });
        return;
      }
      if (i > 0 || !/[a-z]/i.test(t)) skipped.push({ line: i + 1, text: t }); // a header on line 1 is fine, anything else is reported
    });
  return { points, skipped };
}

function circumcircle(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < EPS) return null;
  const a2 = a.x * a.x + a.y * a.y,
    b2 = b.x * b.x + b.y * b.y,
    c2 = c.x * c.x + c.y * c.y;
  const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { x, y, r2: (a.x - x) ** 2 + (a.y - y) ** 2 };
}

export function buildTerrain(input) {
  const site = normalizeSite(input),
    problems = [];
  // merge points that share a position (keep the average height), so the triangulation has no zero-length edges
  const merged = new Map();
  for (const p of site.points) {
    const k = `${p.x.toFixed(4)},${p.y.toFixed(4)}`,
      e = merged.get(k) ?? { x: p.x, y: p.y, zs: [] };
    e.zs.push(p.z);
    merged.set(k, e);
  }
  const pts = [...merged.values()].map((e) => ({ x: e.x, y: e.y, z: e.zs.reduce((a, b) => a + b, 0) / e.zs.length }));
  if (pts.length < 3)
    return {
      site,
      points: pts,
      triangles: [],
      bounds: null,
      problems: [pts.length ? 'The terrain needs at least three survey points' : 'There are no survey points yet'],
      ok: false,
      elevationAt: () => null,
      slopeAt: () => null,
      contours: () => [],
      range: null,
    };
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y),
    bounds = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const span = Math.max(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0, 1),
    cx = (bounds.x0 + bounds.x1) / 2,
    cy = (bounds.y0 + bounds.y1) / 2;
  const sup = [
    { x: cx - 20 * span, y: cy - span, z: 0, sup: true },
    { x: cx, y: cy + 20 * span, z: 0, sup: true },
    { x: cx + 20 * span, y: cy - span, z: 0, sup: true },
  ];
  let tris = [{ a: sup[0], b: sup[1], c: sup[2], cc: circumcircle(sup[0], sup[1], sup[2]) }];
  for (const p of pts) {
    const bad = [],
      keep = [];
    for (const t of tris) (t.cc && (p.x - t.cc.x) ** 2 + (p.y - t.cc.y) ** 2 < t.cc.r2 - 1e-9 ? bad : keep).push(t);
    const edges = [];
    for (const t of bad)
      for (const [u, v] of [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ]) {
        const i = edges.findIndex((e) => (e[0] === v && e[1] === u) || (e[0] === u && e[1] === v));
        if (i >= 0) edges.splice(i, 1);
        else edges.push([u, v]);
      }
    tris = keep;
    for (const [u, v] of edges) {
      const cc = circumcircle(u, v, p);
      if (cc) tris.push({ a: u, b: v, c: p, cc });
    }
  }
  const triangles = tris
    .filter((t) => !t.a.sup && !t.b.sup && !t.c.sup)
    .map((t) => [t.a, t.b, t.c])
    .filter(([a, b, c]) => Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) > 1e-9);
  if (!triangles.length) problems.push('The survey points are in a line, so they make no surface');
  const zs = pts.map((p) => p.z),
    range = { min: Math.min(...zs), max: Math.max(...zs) };

  // the triangle holding a point (a linear scan is fine for survey-sized data) and the plane height there
  const inside = (t, x, y) => {
    const [a, b, c] = t,
      d = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    const l1 = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / d,
      l2 = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / d,
      l3 = 1 - l1 - l2;
    return l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9 ? [l1, l2, l3] : null;
  };
  const elevationAt = (x, y) => {
    for (const t of triangles) {
      const l = inside(t, x, y);
      if (l) return r3(l[0] * t[0].z + l[1] * t[1].z + l[2] * t[2].z);
    }
    return null;
  };
  const plane = (t) => {
    // z = z0 + gx * x + gy * y
    const [a, b, c] = t,
      d = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    const gx = ((b.z - a.z) * (c.y - a.y) - (c.z - a.z) * (b.y - a.y)) / d,
      gy = ((c.z - a.z) * (b.x - a.x) - (b.z - a.z) * (c.x - a.x)) / d;
    return { gx, gy };
  };
  const slopeAt = (x, y) => {
    for (const t of triangles)
      if (inside(t, x, y)) {
        const { gx, gy } = plane(t),
          g = Math.hypot(gx, gy);
        return { percent: r3(g * 100), degrees: r3((Math.atan(g) * 180) / Math.PI), downhill: g < 1e-12 ? null : r3((Math.atan2(-gy, -gx) * 180) / Math.PI) };
      }
    return null;
  };

  // contours: where each triangle crosses an elevation, a segment; segments joined into lines
  const contours = (interval = site.interval) => {
    if (!(interval > 0)) return [];
    const levels = [],
      start = Math.ceil(range.min / interval - 1e-9) * interval;
    for (let z = start; z <= range.max + 1e-9; z += interval) levels.push(r3(z) + 0);
    return levels
      .map((level) => {
        const segs = [],
          lv = level + 1e-7; // nudged so a level that passes exactly through a survey point still makes a closed line
        for (const t of triangles) {
          const ends = [];
          for (const [p, q] of [
            [t[0], t[1]],
            [t[1], t[2]],
            [t[2], t[0]],
          ]) {
            const lo = Math.min(p.z, q.z),
              hi = Math.max(p.z, q.z);
            if (lv < lo || lv > hi || Math.abs(hi - lo) < 1e-12) continue;
            const u = (lv - p.z) / (q.z - p.z);
            ends.push({ x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u });
          }
          const uniq = ends.filter((e, i) => ends.findIndex((f) => Math.hypot(f.x - e.x, f.y - e.y) < 1e-7) === i);
          if (uniq.length === 2) segs.push(uniq);
        }
        // join segments that share an end into polylines
        const lines = [],
          key = (p) => `${p.x.toFixed(5)},${p.y.toFixed(5)}`,
          used = new Array(segs.length).fill(false);
        const byEnd = new Map();
        segs.forEach((s, i) =>
          s.forEach((p) => {
            const k = key(p);
            (byEnd.get(k) ?? byEnd.set(k, []).get(k)).push(i);
          }),
        );
        for (let i = 0; i < segs.length; i++) {
          if (used[i]) continue;
          used[i] = true;
          const line = [segs[i][0], segs[i][1]];
          for (const dir of [1, -1]) {
            for (;;) {
              const tip = dir === 1 ? line[line.length - 1] : line[0],
                next = (byEnd.get(key(tip)) ?? []).find((j) => !used[j]);
              if (next === undefined) break;
              used[next] = true;
              const s = segs[next],
                other = key(s[0]) === key(tip) ? s[1] : s[0];
              if (dir === 1) line.push(other);
              else line.unshift(other);
            }
          }
          lines.push(line.map((p) => ({ x: r3(p.x), y: r3(p.y) })));
        }
        return { level, lines };
      })
      .filter((c) => c.lines.length);
  };

  // elevations along a line, for a section
  const profile = (a, b, step = 1) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y),
      n = Math.max(1, Math.ceil(len / step)),
      out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        x = a.x + (b.x - a.x) * t,
        y = a.y + (b.y - a.y) * t;
      out.push({ d: r3(len * t), x: r3(x), y: r3(y), z: elevationAt(x, y) });
    }
    return out;
  };

  // cut and fill: the ground inside the pad polygon compared with the pad elevation, summed over a grid; and the fall away from the pad edge
  const cutFill = (pad = site.pad, { step = 1 } = {}) => {
    if (!pad) return null;
    const poly = pad.polygon,
      px = poly.map((p) => p.x),
      py = poly.map((p) => p.y);
    const inPoly = (x, y) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
        if (poly[i].y > y !== poly[j].y > y && x < ((poly[j].x - poly[i].x) * (y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
      return c;
    };
    let cut = 0,
      fill = 0,
      area = 0,
      outside = 0;
    for (let x = Math.min(...px) + step / 2; x < Math.max(...px); x += step)
      for (let y = Math.min(...py) + step / 2; y < Math.max(...py); y += step) {
        if (!inPoly(x, y)) continue;
        const z = elevationAt(x, y);
        if (z === null) {
          outside += step * step;
          continue;
        }
        area += step * step;
        const dz = z - pad.elevation;
        if (dz > 0) cut += dz * step * step;
        else fill += -dz * step * step;
      }
    const cy = (v) => r3(v / 27);
    return {
      area: r3(area),
      cutCubicFeet: r3(cut),
      fillCubicFeet: r3(fill),
      cutYards: cy(cut),
      fillYards: cy(fill),
      netYards: cy(cut - fill),
      outsideSurvey: r3(outside),
      averageGround: area ? r3(pad.elevation + (cut - fill) / area) : null,
    };
  };
  // fall from the pad edge outward: elevation 10 ft out from each edge midpoint compared with the pad
  const drainage = (pad = site.pad) => {
    if (!pad) return [];
    const poly = pad.polygon,
      area2 = poly.reduce((a, p, i) => {
        const q = poly[(i + 1) % poly.length];
        return a + p.x * q.y - q.x * p.y;
      }, 0),
      ccw = area2 > 0;
    return poly.map((p, i) => {
      const q = poly[(i + 1) % poly.length],
        len = Math.hypot(q.x - p.x, q.y - p.y),
        nx = ccw ? (q.y - p.y) / len : -(q.y - p.y) / len,
        ny = ccw ? -(q.x - p.x) / len : (q.x - p.x) / len;
      const mx = (p.x + q.x) / 2,
        my = (p.y + q.y) / 2,
        finished = pad.elevation,
        away = elevationAt(mx + nx * 10, my + ny * 10);
      const fall = away === null ? null : r3(finished - away); // positive when the ground 10 ft out is lower than the pad
      return {
        edge: i,
        midpoint: { x: r3(mx), y: r3(my) },
        groundOut: away,
        fallFeet: fall,
        percent: fall === null ? null : r3((fall / 10) * 100),
        ok: fall === null ? null : fall >= 0.5 - 1e-9,
      };
    });
  };
  return { site, points: pts, triangles, bounds, range, elevationAt, slopeAt, contours, profile, cutFill, drainage, problems, ok: problems.length === 0 };
}

// everything the interface and the sheets need: contour lines, the pad's cut and fill and drainage, with problems written as sentences
export function buildSite(raw) {
  const t = buildTerrain(raw),
    problems = [...t.problems],
    notes = [];
  const contours = t.ok ? t.contours() : [],
    pad = t.site.pad;
  const cf = t.ok && pad ? t.cutFill() : null,
    drain = t.ok && pad ? t.drainage() : [];
  if (cf && cf.outsideSurvey > 0)
    problems.push(`Part of the building pad (${cf.outsideSurvey} sq ft) is outside the surveyed area, so its cut and fill is not counted there`);
  for (const d of drain)
    if (d.ok === false)
      problems.push(
        `Ground ${d.fallFeet >= 0 ? `falls only ${d.percent}%` : `rises ${-d.percent}%`} over 10 ft from pad edge ${d.edge + 1}: the usual rule is 5% (6 in in 10 ft) away from the foundation`,
      );
  if (pad && t.ok)
    notes.push('Cut and fill is the volume between the ground and the pad level, without compaction, swell or the footing and basement excavation');
  return { terrain: t, contours, cutFill: cf, drainage: drain, problems, notes, ok: problems.length === 0 };
}
