// Foundation: continuous footings under the exterior walls (and, if asked, the walls inside), a stem wall or a thickened slab edge on top, a slab inside for the types that have one,
// the concrete, the anchor bolts, the sill plate and the digging. Three types: 'slab' (a slab on grade with a thickened edge), 'stem' (footing, stem wall and a slab poured inside) and
// 'crawl' (footing and stem wall with a crawl space, no slab; the floor is framed on the sill plate).
//
// THE SIZES ARE TYPICAL, NOT ENGINEERED. A footing's width and depth depend on the soil, the load, the frost depth and the code; every size here can be changed and the frost depth is a
// placeholder you must replace with the local figure. Reinforcing is listed as two continuous bars, which is a common minimum, not a design. Have the foundation checked before it is poured.
// An exterior wall is one that bounds only one room. Plan feet in, inches for the sizes, cubic yards out. Pure: no document, no drawing.
import { feetToInches, inchesToFeet } from '../core/scale.js';

export const FOUNDATION_TYPES = ['slab', 'stem', 'crawl', 'basement'];
const r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;
const pointIn = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const p = poly[i], q = poly[j]; if ((p.y > pt.y) !== (q.y > pt.y) && pt.x < ((q.x - p.x) * (pt.y - p.y)) / (q.y - p.y) + p.x) c = !c; } return c; };
const polyArea = (poly) => Math.abs(poly.reduce((a, p, i) => { const q = poly[(i + 1) % poly.length]; return a + (p.x * q.y - q.x * p.y); }, 0)) / 2;

export function normalizeFoundation(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return {
    on: raw.on === true, type: FOUNDATION_TYPES.includes(raw.type) ? raw.type : 'stem',
    footingWidth: n(raw.footingWidth, 16, 6, 60), footingDepth: n(raw.footingDepth, 8, 4, 36),          // the footing's size, in
    stemHeight: n(raw.stemHeight, 24, 6, 120), stemThickness: n(raw.stemThickness, 8, 4, 24),             // from the top of the footing to the top of the stem; thickness of the stem wall, in
    slabThickness: n(raw.slabThickness, 4, 3, 12), aboveGrade: n(raw.aboveGrade, 8, 0, 48),               // slab thickness; how far the top of the stem or slab stands above the ground, in
    frostDepth: n(raw.frostDepth, 12, 0, 96), interior: raw.interior === true, waste: n(raw.waste, 0.05, 0, 0.3),    // frost depth: PLACEHOLDER, use the local figure
  };
}

// Walls cut where another wall ends on them. Each piece is exterior if a room lies on only one side of it (outward is the unit vector away from that room), interior if on both,
// and left out if on neither. Plan feet. Used by the foundation and by the exterior elevations.
export function wallPieces(walls, rooms) {
  const inRoom = (pt) => rooms.some((r) => pointIn(pt, r.polygon)), tol = 0.02, list = [];
  for (const w of walls) {
    const dx = w.end.x - w.start.x, dy = w.end.y - w.start.y, len = Math.hypot(dx, dy); if (len < 1e-6) continue;
    const cuts = [0, 1];
    for (const o of walls) if (o.id !== w.id) for (const e of [o.start, o.end]) {
      const u = ((e.x - w.start.x) * dx + (e.y - w.start.y) * dy) / (len * len);
      if (u > 1e-6 && u < 1 - 1e-6 && Math.hypot(w.start.x + dx * u - e.x, w.start.y + dy * u - e.y) < tol) cuts.push(u);
    }
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] - cuts[i] < 1e-6) continue;
      const a2 = { x: w.start.x + dx * cuts[i], y: w.start.y + dy * cuts[i] }, b2 = { x: w.start.x + dx * cuts[i + 1], y: w.start.y + dy * cuts[i + 1] }, m = { x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2 };
      const th = w.thickness ?? 0.375, off = th / 2 + 0.1, nx = -dy / len, ny = dx / len, left = inRoom({ x: m.x + nx * off, y: m.y + ny * off }), right = inRoom({ x: m.x - nx * off, y: m.y - ny * off });
      if (!left && !right) continue;
      list.push({ id: w.id, a: a2, b: b2, u0: cuts[i] * len, u1: cuts[i + 1] * len, length: r3(Math.hypot(b2.x - a2.x, b2.y - a2.y)), thickness: th, exterior: left !== right, outward: left === right ? null : left ? { x: -nx, y: -ny } : { x: nx, y: ny } });
    }
  }
  return list;
}

export function buildFoundation(walls, rooms, input, { level = null } = {}) {
  const s = normalizeFoundation(input), problems = [], notes = [];
  // a basement: the foundation wall is the basement's own wall, from its slab up to the floor above
  if (s.type === 'basement' && level) s.stemHeight = Math.round(feetToInches(level.height + level.floorThickness) * 100) / 100;
  const list = wallPieces(walls, rooms);
  if (!list.length) return { settings: s, footings: [], quantities: null, problems: ['The foundation needs walls that make a room'], notes, ok: false };
  const footings = list.filter((w) => w.exterior || s.interior), exteriorLength = list.filter((w) => w.exterior).reduce((a, w) => a + w.length, 0), interiorLength = list.filter((w) => !w.exterior).reduce((a, w) => a + w.length, 0);
  const run = footings.reduce((a, w) => a + w.length, 0), W = inchesToFeet(s.footingWidth), cu = (cuft) => r2((cuft * (1 + s.waste)) / 27);

  // below grade: the footing's bottom measured from the ground
  const belowGrade = s.type === 'slab' ? s.footingDepth - s.aboveGrade : s.stemHeight + s.footingDepth - s.aboveGrade;
  const footingVol = s.type === 'slab' ? 0 : W * inchesToFeet(s.footingDepth) * run;
  const edgeVol = s.type === 'slab' ? W * inchesToFeet(s.footingDepth - s.slabThickness) * run : 0;       // the thickened edge below the slab
  const stemVol = s.type === 'slab' ? 0 : inchesToFeet(s.stemThickness) * inchesToFeet(s.stemHeight) * run;
  const slabArea = s.type === 'crawl' ? 0 : Math.max(0, rooms.reduce((a, r) => a + polyArea(r.footprint ?? r.polygon), 0) - list.filter((w) => !w.exterior).reduce((a, w) => a + w.length * w.thickness, 0));
  const slabVol = slabArea * inchesToFeet(s.slabThickness);
  const quantities = {
    exteriorLength: r3(exteriorLength), interiorLength: r3(interiorLength), footingLength: r3(run), slabArea: r2(slabArea),
    footingYards: cu(footingVol + edgeVol), stemYards: cu(stemVol), slabYards: cu(slabVol), totalYards: cu(footingVol + edgeVol + stemVol + slabVol),
    anchorBolts: Math.ceil(run / 6) + new Set(footings.map((f) => f.id)).size, sillPlateFeet: r2(run), rebarFeet: r2(run * 2 * 1.1), belowGrade: r2(belowGrade),
    gravelYards: r2((slabArea * inchesToFeet(4) * 1.1) / 27), trenchYards: r2((inchesToFeet(s.footingWidth + 12) * inchesToFeet(Math.max(0, belowGrade)) * run) / 27),
  };
  if (belowGrade < s.frostDepth) problems.push(`The footing bottom is ${r2(belowGrade)} in below the ground and the frost depth is set to ${s.frostDepth} in: go deeper, or set the real frost depth for this site`);
  if (s.aboveGrade < 6) problems.push(`The top of the foundation stands ${s.aboveGrade} in above the ground: wood framing needs at least 6 in of clearance`);
  if (s.type !== 'slab' && s.footingWidth < s.stemThickness * 1.5) problems.push(`The footing (${s.footingWidth} in) is narrow for a ${s.stemThickness} in stem wall`);
  const wallT = Math.max(...footings.map((w) => feetToInches(w.thickness)));
  if (s.type === 'slab' && s.footingWidth < wallT) problems.push('The slab edge is narrower than the wall that stands on it');
  if (s.type === 'basement') {
    const perim = footings.filter((f) => f.exterior).reduce((a, f) => a + f.length, 0), depthFt = inchesToFeet(Math.max(0, belowGrade)), footprint = rooms.reduce((a, r) => a + polyArea(r.footprint ?? r.polygon), 0);
    Object.assign(quantities, { wallArea: r2(perim * inchesToFeet(s.stemHeight)), dampproofSqft: r2(perim * Math.max(0, depthFt)), drainTileFeet: r2(perim + 8), excavationYards: r2(((footprint + perim * 4 + 16) * depthFt) / 27), basementCeiling: level ? r2(level.height) : null });
    if (level && level.height < 7) problems.push(`The basement ceiling is ${r2(level.height)} ft: 7 ft is the usual minimum for a room you live in`);
    notes.push('A basement wall holds back the soil: its thickness and steel are an engineer\'s job. Waterproofing, drain tile, a sump and egress windows for any bedroom are not designed here.');
  }
  notes.push('Footing and stem sizes are typical values, not a design: confirm them with the soil, the load, the frost depth and the code before pouring.');
  if (s.type === 'crawl') notes.push('A crawl space needs ventilation or a sealed vapor barrier, and the floor framing (Build > Add joists) bears on the sill plate.');
  return { settings: s, footings, slabs: s.type === 'crawl' ? [] : rooms.map((r) => r.footprint ?? r.polygon), exteriorWalls: [...new Set(list.filter((w) => w.exterior).map((w) => w.id))], quantities, problems, notes, ok: problems.length === 0 };
}
