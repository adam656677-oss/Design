// @ts-check
// Earthwork by area: for the building pad, each paved area, each graded area drawn on the plan and the whole graded site, the cut and fill
// between the existing and the proposed ground, the topsoil stripped first, and the trucks it takes once cut swells and fill compacts.
// THE TOPSOIL DEPTH (6 IN), SWELL (25 %), COMPACTION (FILL TAKES 1 / 0.9 OF ITS VOLUME IN BANK SOIL) AND THE 10 CU YD TRUCK ARE STARTING
// VALUES TO CONFIRM with the soils report and the excavator. Plan feet; volumes in cubic yards. Pure.
import { pointInPolygon } from './property.js';

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (v) => Math.round(v * 100) / 100;

/** earthwork settings kept with the grading settings */
export function normalizeEarthwork(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  return {
    stripIn: num(g.stripIn, 6, 0, 36), // topsoil stripped under work, inches
    swell: num(g.swell, 1.25, 1, 2), // loose volume of cut / bank volume
    compaction: num(g.compaction, 0.9, 0.5, 1), // compacted fill / bank volume it takes
    truck: num(g.truck, 10, 1, 40), // cu yd a truck carries loose
  };
}

export function normalizeEarthArea(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Graded area').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    strip: raw.strip !== false, // strip the topsoil here first
    points: pts.length >= 3 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 20, y: 0 }), pt({ x: 20, y: 20 }), pt({ x: 0, y: 20 })],
  };
}
export const planEarthArea = (input) => ({ area: normalizeEarthArea(input), problems: [], notes: [], ok: true });

/**
 * Cut, fill and topsoil for one outline, on a grid of `step` ft.
 * @param {{x:number,y:number}[]} poly
 * @param {(x:number,y:number)=>number|null} existingAt
 * @param {(x:number,y:number)=>number|null} proposedAt
 */
export function earthworkIn(poly, existingAt, proposedAt, { step = 1, stripIn = 6, strip = true } = {}) {
  const xs = poly.map((q) => q.x),
    ys = poly.map((q) => q.y);
  let cut = 0,
    fill = 0,
    area = 0,
    unknown = 0;
  for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step)
    for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) {
      if (!pointInPolygon({ x, y }, poly)) continue;
      const e = existingAt(x, y),
        p = proposedAt(x, y);
      if (e === null || p === null) {
        unknown += step * step;
        continue;
      }
      area += step * step;
      // the topsoil comes off first, so cut and fill are measured from the stripped ground
      const base = strip ? e - stripIn / 12 : e;
      if (base > p) cut += (base - p) * step * step;
      else fill += (p - base) * step * step;
    }
  return { area: r2(area), unknown: r2(unknown), cutYards: r2(cut / 27), fillYards: r2(fill / 27), topsoilYards: strip ? r2((area * stripIn) / 12 / 27) : 0 };
}

/**
 * The report: one row per area, the totals, the balance and the trucks.
 * @param {{ name: string, polygon: {x:number,y:number}[], strip?: boolean }[]} regions
 */
export function earthworkReport(regions, existingAt, proposedAt, settings) {
  const s = normalizeEarthwork(settings),
    notes = [];
  const rows = regions.map((r) => ({ name: r.name, ...earthworkIn(r.polygon, existingAt, proposedAt, { stripIn: s.stripIn, strip: r.strip !== false }) }));
  // the whole site is the last row; the totals come from it alone so the overlapping areas above are not counted twice
  const site = rows.at(-1) ?? { cutYards: 0, fillYards: 0, topsoilYards: 0, area: 0 };
  const fillBank = site.fillYards / s.compaction,
    balance = r2(site.cutYards - fillBank);
  const totals = {
    cutYards: site.cutYards,
    fillYards: site.fillYards,
    // topsoil comes off the areas that are worked (the pad, the paving, the graded areas drawn), not the whole site
    topsoilYards: r2(rows.slice(0, -1).reduce((a, r) => a + r.topsoilYards, 0)),
    fillBankYards: r2(fillBank),
    balance, // bank cu yd: positive to haul away, negative to bring in
    trucks: Math.ceil((Math.abs(balance) * (balance > 0 ? s.swell : 1)) / s.truck - 1e-9),
    topsoilTrucks: Math.ceil((rows.slice(0, -1).reduce((a, r) => a + r.topsoilYards, 0) * s.swell) / s.truck - 1e-9),
  };
  if (rows.some((r) => r.unknown > 0))
    notes.push('Some of the areas lie outside the surveyed ground; their earthwork is only counted where both grounds are known');
  if (Math.abs(balance) < 0.05 * Math.max(site.cutYards, fillBank, 1))
    notes.push('Cut and fill about balance on the site, so little earth needs to come or go');
  return { rows, totals, settings: s, notes };
}
