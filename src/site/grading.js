// @ts-check
// Proposed grading: a proposed ground surface made from the existing survey, the building pad (flat at its finished elevation), a graded
// ring round the pad that falls away from the house, and proposed spot elevations. From it: proposed contours beside the existing ones,
// each spot's existing and proposed elevation, slope arrows on a grid pointing the way water runs, flat places where water will stand,
// slopes too steep to mow, and the cut and fill between the existing and the proposed ground.
// THE 6 IN FALL IN 10 FT ROUND THE HOUSE IS THE COMMON RESIDENTIAL RULE (IRC R401.3) THE SITE CHECK ALREADY USES; THE 1 % "STANDS WATER"
// AND 33 % (3:1) "TOO STEEP TO MOW" LIMITS ARE STARTING VALUES TO CONFIRM with the local code and a civil engineer. Plan feet. Pure.
import { buildTerrain } from '../arch/terrain.js';
import { insetPolygon, pointInPolygon } from './property.js';
import { swalePoints } from './drainage.js';

export const FLAT_PERCENT = 1;
export const STEEP_PERCENT = 33.3;

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const r2 = (v) => Math.round(v * 100) / 100;

export function normalizeSpot(raw = {}) {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Spot').slice(0, 40),
    levelId: String(raw.levelId ?? ''),
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    z: num(raw.z, 100, -1000, 100000), // proposed elevation, ft
    radius: num(raw.radius, 3, 0, 50), // existing points this close are replaced by the spot
  };
}
export const planSpot = (input) => ({ spot: normalizeSpot(input), problems: [], notes: [], ok: true });

/** grading settings kept with the site: on or off, the graded ring round the pad, the arrow spacing */
export function normalizeGrading(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  return {
    on: !!g.on,
    ring: g.ring !== false,
    ringWidth: num(g.ringWidth, 10, 2, 50), // ft out from the pad
    ringFall: num(g.ringFall, 0.5, 0, 5), // ft of fall over that width
    arrowSpacing: num(g.arrowSpacing, 10, 2, 100), // ft between slope arrows
    rain: num(g.rain, 4, 0.5, 15), // design rainfall intensity, in/h (a starting value: use the local storm data)
  };
}

/**
 * The proposed surface: survey points outside the graded areas, the pad corners at the pad elevation, the ring corners where the
 * ground has fallen by the ring fall (or lower, if the existing ground there is lower still), and the spots.
 * @param {{ points: {x:number,y:number,z:number}[], pad: any, interval?: number }} site normalized site
 * @param {any[]} spots normalized spots
 * @param {any} grading normalized grading settings
 */
export function proposedSurface(site, spots, grading, existing, swales = []) {
  const pts = [],
    pad = site.pad,
    g = grading;
  const ring =
    pad && g.ring
      ? insetPolygon(
          pad.polygon,
          pad.polygon.map(() => -g.ringWidth),
        )
      : null;
  const zone = ring ?? pad?.polygon ?? null;
  for (const p of site.points) {
    if (zone && pointInPolygon(p, zone)) continue;
    if (spots.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < s.radius)) continue;
    if (swales.some((sw) => nearLine(p, sw.points) < sw.width / 2)) continue;
    pts.push(p);
  }
  if (pad) {
    // the pad's corners and points along its edges, so the flat area keeps its shape when it is triangulated
    for (let i = 0; i < pad.polygon.length; i++) {
      const a = pad.polygon[i],
        b = pad.polygon[(i + 1) % pad.polygon.length],
        n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 10));
      for (let k = 0; k < n; k++) pts.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n, z: pad.elevation });
    }
  }
  if (ring) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length],
        n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 10));
      for (let k = 0; k < n; k++) {
        const q = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n },
          ex = existing?.elevationAt?.(q.x, q.y) ?? null,
          target = pad.elevation - g.ringFall;
        pts.push({ ...q, z: ex === null ? target : Math.min(ex, target) });
      }
    }
  }
  for (const s of spots) pts.push({ x: s.x, y: s.y, z: s.z });
  // swales and berms: the centre line lowered or raised, the edges at the existing ground
  if (existing?.elevationAt) for (const sw of swales) pts.push(...swalePoints(sw, (x, y) => existing.elevationAt(x, y)));
  return { terrain: buildTerrain({ points: pts, interval: site.interval, pad: null }), ring };
}

/**
 * Proposed grading against the existing ground.
 * @param {any} site normalized site (with .grading)
 * @param {any[]} spots normalized spots
 * @param {any} existing the existing terrain (buildTerrain)
 */
export function planGrading(site, spots, existing, swales = []) {
  const g = normalizeGrading(site.grading),
    problems = [],
    notes = [];
  const { terrain: P, ring } = proposedSurface(site, spots, g, existing, swales);
  if (!P.ok) return { grading: g, proposed: P, ring, contours: [], spots: [], arrows: [], earthwork: null, problems: P.problems, notes, ok: false };
  const contours = P.contours();
  const spotRows = spots.map((s) => {
    const ex = existing?.elevationAt?.(s.x, s.y) ?? null;
    return { spot: s, proposed: s.z, existing: ex, change: ex === null ? null : r2(s.z - ex) };
  });
  // slope arrows on a grid over the proposed surface
  const b = P.bounds,
    sp = g.arrowSpacing,
    arrows = [];
  let flat = 0,
    steep = 0;
  for (let x = b.x0 + sp / 2; x < b.x1; x += sp)
    for (let y = b.y0 + sp / 2; y < b.y1; y += sp) {
      if (site.pad && pointInPolygon({ x, y }, site.pad.polygon)) continue;
      const s = P.slopeAt(x, y);
      if (!s) continue;
      arrows.push({ x: r2(x), y: r2(y), percent: s.percent, downhill: s.downhill });
      if (s.percent < FLAT_PERCENT) flat++;
      if (s.percent > STEEP_PERCENT) steep++;
    }
  if (flat)
    notes.push(
      `${flat} place${flat > 1 ? 's' : ''} on the proposed ground fall${flat > 1 ? '' : 's'} less than ${FLAT_PERCENT} %, where water may stand; give ${flat > 1 ? 'them' : 'it'} a little more slope or a drain`,
    );
  if (steep)
    notes.push(
      `${steep} place${steep > 1 ? 's' : ''} on the proposed ground ${steep > 1 ? 'are' : 'is'} steeper than 3:1 (33 %), too steep to mow safely; plant ${steep > 1 ? 'them' : 'it'} or hold ${steep > 1 ? 'them' : 'it'} with a wall`,
    );
  // cut and fill between the existing and the proposed ground, on a 2 ft grid where both are known
  let cut = 0,
    fill = 0,
    area = 0;
  const step = 2;
  for (let x = b.x0 + step / 2; x < b.x1; x += step)
    for (let y = b.y0 + step / 2; y < b.y1; y += step) {
      const zp = P.elevationAt(x, y),
        ze = existing?.elevationAt?.(x, y) ?? null;
      if (zp === null || ze === null) continue;
      area += step * step;
      if (ze > zp) cut += (ze - zp) * step * step;
      else fill += (zp - ze) * step * step;
    }
  const earthwork = { area: r2(area), cutYards: r2(cut / 27), fillYards: r2(fill / 27), netYards: r2((cut - fill) / 27) };
  // the ground round the house: the proposed fall over the ring
  if (site.pad && ring) {
    const fall = g.ringFall;
    if (fall < 0.5 - 1e-9)
      problems.push(`The graded ring falls only ${r2(fall * 12)} in over ${g.ringWidth} ft; the usual rule is 6 in in the first 10 ft away from the house`);
  }
  if (!site.pad) notes.push('Set the building pad (Site, Building pad) to grade the ground round the house');
  return { grading: g, proposed: P, ring, contours, spots: spotRows, arrows, earthwork, problems, notes, ok: problems.length === 0 };
}

/** the distance from a point to a polyline */
function nearLine(p, P) {
  let d = Infinity;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i],
      b = P[i + 1],
      dx = b.x - a.x,
      dy = b.y - a.y,
      t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return d;
}
