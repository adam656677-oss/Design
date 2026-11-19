// Reads an ASCII DXF drawing (the text kind AutoCAD, BricsCAD, LibreCAD and most survey programs export) and turns what is useful into walls or survey points. Lines, light and heavy
// polylines (with their closing flag and elevation), 3D polylines and points are read; arcs, circles, text, dimensions, hatches, blocks and inserts are counted and skipped, not guessed
// at. Units come from the drawing's $INSUNITS if it has them. Binary DXF is not read. Pure: text in, plain objects out. Plan feet out.
import { splitAtJunctions } from './planTrace.js';

// feet in one drawing unit, by the $INSUNITS code (0 means the drawing does not say)
const UNIT_FEET = {
  1: 1 / 12,
  2: 1,
  3: 5280,
  4: 0.001 / 0.3048,
  5: 0.01 / 0.3048,
  6: 1 / 0.3048,
  7: 1000 / 0.3048,
  8: 1 / (12 * 1e6),
  9: 1 / (12 * 1000),
  10: 3,
  11: 1e-10 / 0.3048,
};
export const DXF_UNITS = {
  in: { code: 1, label: 'inches' },
  ft: { code: 2, label: 'feet' },
  mm: { code: 4, label: 'millimetres' },
  cm: { code: 5, label: 'centimetres' },
  m: { code: 6, label: 'metres' },
};
export const feetPerUnit = (name) => UNIT_FEET[DXF_UNITS[name]?.code] ?? null;

export function parseDxf(text) {
  const src = String(text ?? '');
  if (/^AutoCAD Binary DXF/.test(src))
    throw new Error('This is a binary DXF. Save it again as an ASCII DXF (in AutoCAD: Save As, DXF, and choose ASCII; R12 or 2000 works)');
  const lines = src.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    if (!Number.isInteger(code)) {
      if (lines[i].trim() === '') {
        i -= 1;
        continue;
      }
      throw new Error(`This does not look like a DXF file (line ${i + 1} should be a group code, found "${lines[i].trim().slice(0, 20)}")`);
    }
    pairs.push([code, lines[i + 1].trim()]);
  }
  if (!pairs.some(([c, v]) => c === 0 && v === 'SECTION')) throw new Error('This does not look like a DXF file: no sections found');
  let insunits = 0,
    section = null,
    i = 0;
  const entities = [],
    skipped = {},
    layers = {};
  const num = (v) => Number(v);
  while (i < pairs.length) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') {
      section = pairs[i + 1]?.[1] ?? null;
      i += 2;
      continue;
    }
    if (c === 0 && v === 'ENDSEC') {
      section = null;
      i++;
      continue;
    }
    if (section === 'HEADER' && c === 9 && v === '$INSUNITS') {
      insunits = num(pairs[i + 1]?.[1]);
      i += 2;
      continue;
    }
    if (section !== 'ENTITIES' || c !== 0) {
      i++;
      continue;
    }
    // gather this entity's pairs up to the next 0
    let j = i + 1;
    const g = [];
    while (j < pairs.length && pairs[j][0] !== 0) {
      g.push(pairs[j]);
      j++;
    }
    const layer = g.find(([k]) => k === 8)?.[1] ?? '0',
      first = (k) => num(g.find(([kk]) => kk === k)?.[1]);
    if (v === 'LINE')
      entities.push({
        type: 'line',
        layer,
        points: [
          { x: first(10), y: first(20), z: first(30) || 0 },
          { x: first(11), y: first(21), z: first(31) || 0 },
        ],
        closed: false,
      });
    else if (v === 'LWPOLYLINE') {
      const elev = first(38) || 0,
        pts = [];
      for (let k = 0; k < g.length; k++) if (g[k][0] === 10) pts.push({ x: num(g[k][1]), y: num(g.slice(k + 1).find(([kk]) => kk === 20)?.[1]), z: elev });
      entities.push({ type: 'polyline', layer, points: pts, closed: ((first(70) || 0) & 1) === 1 });
    } else if (v === 'POLYLINE') {
      const flag = first(70) || 0,
        pts = [];
      let k = j;
      while (k < pairs.length && !(pairs[k][0] === 0 && pairs[k][1] === 'SEQEND')) {
        if (pairs[k][0] === 0 && pairs[k][1] === 'VERTEX') {
          let m = k + 1;
          const vg = [];
          while (m < pairs.length && pairs[m][0] !== 0) {
            vg.push(pairs[m]);
            m++;
          }
          const vf = (kk) => num(vg.find(([q]) => q === kk)?.[1]);
          if (!((vf(70) || 0) & 16)) pts.push({ x: vf(10), y: vf(20), z: vf(30) || 0 });
          k = m;
        } else k++;
      }
      entities.push({ type: 'polyline', layer, points: pts, closed: (flag & 1) === 1, is3d: (flag & 8) === 8 });
      j = k;
    } else if (v === 'POINT') entities.push({ type: 'point', layer, points: [{ x: first(10), y: first(20), z: first(30) || 0 }], closed: false });
    else if (!['VERTEX', 'SEQEND'].includes(v)) skipped[v] = (skipped[v] ?? 0) + 1;
    i = j;
  }
  const ok = entities.filter((e) => e.points.length && e.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)));
  for (const e of ok) layers[e.layer] = (layers[e.layer] ?? 0) + 1;
  const all = ok.flatMap((e) => e.points),
    bbox = all.length
      ? {
          x0: Math.min(...all.map((p) => p.x)),
          y0: Math.min(...all.map((p) => p.y)),
          x1: Math.max(...all.map((p) => p.x)),
          y1: Math.max(...all.map((p) => p.y)),
        }
      : null;
  const unit = UNIT_FEET[insunits] ? (Object.entries(DXF_UNITS).find(([, u]) => u.code === insunits)?.[0] ?? null) : null;
  return { entities: ok, layers, skipped, bbox, insunits, unit, hasElevation: all.some((p) => p.z !== 0), dropped: entities.length - ok.length };
}

const pick = (parsed, layers) => parsed.entities.filter((e) => !layers?.length || layers.includes(e.layer));

// straight wall segments in feet from lines and polylines on the chosen layers. scale: feet per drawing unit. moveToOrigin puts the lower left corner of what is imported at 0, 0.
// Walls shorter than minLength (feet) are dropped; walls that end on another wall are split there so rooms can close.
export function dxfToWalls(parsed, { layers = null, scale = 1, moveToOrigin = true, minLength = 0.25 } = {}) {
  const raw = [];
  for (const e of pick(parsed, layers)) {
    if (e.type === 'point') continue;
    const pts = e.points;
    for (let k = 0; k + 1 < pts.length; k++) raw.push([pts[k], pts[k + 1]]);
    if (e.closed && pts.length > 2) raw.push([pts[pts.length - 1], pts[0]]);
  }
  if (!raw.length) return { walls: [], dropped: 0 };
  const ox = moveToOrigin ? Math.min(...raw.flatMap(([a, b]) => [a.x, b.x])) : 0,
    oy = moveToOrigin ? Math.min(...raw.flatMap(([a, b]) => [a.y, b.y])) : 0,
    r = (v) => Math.round(v * 1e4) / 1e4;
  let segs = raw.map(([a, b]) => ({
    start: { x: r((a.x - ox) * scale), y: r((a.y - oy) * scale) },
    end: { x: r((b.x - ox) * scale), y: r((b.y - oy) * scale) },
  }));
  const before = segs.length;
  segs = segs.filter((s) => Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y) >= minLength);
  return { walls: splitAtJunctions(segs, 0.02), dropped: before - segs.length };
}

// survey points (x, y, elevation in feet) from POINT entities and from polyline vertices that have an elevation (a contour drawn at its height is a polyline with an elevation)
export function dxfToPoints(parsed, { layers = null, scale = 1, moveToOrigin = false, spacing = 0.05 } = {}) {
  const pts = [];
  for (const e of pick(parsed, layers)) for (const p of e.points) if (e.type === 'point' || p.z !== 0) pts.push(p);
  if (!pts.length) return { points: [] };
  const ox = moveToOrigin ? Math.min(...pts.map((p) => p.x)) : 0,
    oy = moveToOrigin ? Math.min(...pts.map((p) => p.y)) : 0,
    r = (v) => Math.round(v * 1000) / 1000,
    seen = new Set(),
    out = [];
  for (const p of pts) {
    const q = { x: r((p.x - ox) * scale), y: r((p.y - oy) * scale), z: r(p.z * scale) },
      k = `${Math.round(q.x / spacing)},${Math.round(q.y / spacing)},${q.z}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(q);
    }
  }
  return { points: out };
}
