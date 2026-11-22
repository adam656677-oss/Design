// @ts-check
// The energy envelope for REScheck: the parts of the house the energy code looks at, measured from the model in the order REScheck asks for
// them (ceilings, above-grade walls, windows by orientation, doors, skylights, floors over unconditioned space, slab edge, basement walls),
// with the U-factors you enter, the UA (U x area) of each, and a rough total UA check against the IECC prescriptive U-factors for your
// climate zone (the house passes the UA alternative when its UA is no more than the same house built to the table).
// THIS IS NOT A REScheck FILE (its format is not published): it is the list to type into REScheck, which makes the compliance report.
// The table's U-factors are the IECC 2021 Table R402.1.2 values AS STARTING VALUES TO CONFIRM with the edition adopted locally; the UA
// check leaves out REScheck's adjustments (slab F-factors, infiltration, equipment), so it is only a guide. Garages are unconditioned:
// their floor and ceiling are left out. Plan feet, sq ft, U in Btu/h.sq ft.F. Pure.
import { exteriorSides } from './wallTypes.js';

// IECC 2021 Table R402.1.2 maximum U-factors by climate zone (starting values to confirm)
export const IECC_U = {
  1: { window: 0.5, skylight: 0.75, ceiling: 0.035, wall: 0.084, floor: 0.064, basementWall: 0.36 },
  2: { window: 0.4, skylight: 0.65, ceiling: 0.026, wall: 0.084, floor: 0.064, basementWall: 0.36 },
  3: { window: 0.3, skylight: 0.55, ceiling: 0.026, wall: 0.06, floor: 0.047, basementWall: 0.091 },
  4: { window: 0.3, skylight: 0.55, ceiling: 0.024, wall: 0.06, floor: 0.047, basementWall: 0.059 },
  5: { window: 0.3, skylight: 0.55, ceiling: 0.024, wall: 0.045, floor: 0.033, basementWall: 0.05 },
  6: { window: 0.3, skylight: 0.55, ceiling: 0.024, wall: 0.045, floor: 0.033, basementWall: 0.05 },
  7: { window: 0.3, skylight: 0.55, ceiling: 0.024, wall: 0.045, floor: 0.028, basementWall: 0.05 },
  8: { window: 0.3, skylight: 0.55, ceiling: 0.024, wall: 0.045, floor: 0.028, basementWall: 0.05 },
};
export const DOOR_U = 0.3; // an opaque door's U in the UA check, a starting value
export const ENERGY_PARTS = ['ceiling', 'wall', 'window', 'door', 'skylight', 'floor', 'basementWall'];
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;
const uOf = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) <= 0 || Number(v) > 2 ? null : Number(v));

export function normalizeEnergy(raw = {}) {
  /** @type {any} */
  const g = raw && typeof raw === 'object' ? raw : {};
  const zone = Number(g.zone);
  return {
    zone: Number.isInteger(zone) && zone >= 1 && zone <= 8 ? zone : null,
    u: Object.fromEntries(ENERGY_PARTS.map((k) => [k, uOf(g.u?.[k])])), // your proposed U-factors; null when not entered
  };
}

const polyArea = (P) => Math.abs(P.reduce((a, p, i) => a + p.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * p.y, 0) / 2);
/** the compass side a plan direction faces, with true north `north` degrees clockwise from plan up (plan +y up) */
export function facing(v, north = 0) {
  const az = ((((Math.atan2(v.x, v.y) * 180) / Math.PI - north) % 360) + 360) % 360;
  return az >= 315 || az < 45 ? 'N' : az < 135 ? 'E' : az < 225 ? 'S' : 'W';
}

/**
 * @param {{ walls: any[], openings?: any[], rooms?: any[], stack: {id:string,name?:string,kind?:string,height?:number}[], skylights?: any[],
 *   foundation?: any, north?: number, openingType?: (t:any)=>any }} model
 */
export function energyEnvelope(
  { walls, openings = [], rooms = [], stack, skylights = [], foundation = null, north = 0, openingType = () => null },
  settings = {},
) {
  const s = normalizeEnergy(settings),
    rows = [],
    notes = [];
  if (!walls.length || !stack.length) return null;
  const lv = (w) => w.level ?? stack[0].id,
    kindOf = (id) => stack.find((l) => l.id === id)?.kind ?? 'floor',
    sides = exteriorSides(walls, rooms),
    conditioned = rooms.filter((r) => r.props?.use !== 'garage'),
    areaOn = (id) => conditioned.filter((r) => (r.levelId ?? stack[0].id) === id).reduce((a, r) => a + (r.area ?? polyArea(r.interior ?? r.polygon)), 0);
  const add = (part, description, area, orient = '') => {
    if (area > 0.01) rows.push({ part, description, orient, area: r2(area) });
  };
  // ceilings: each level's conditioned area not covered by the level above
  stack.forEach((l, i) => {
    const here = areaOn(l.id),
      above = i + 1 < stack.length ? areaOn(stack[i + 1].id) : 0;
    add('ceiling', `Ceiling over ${l.name ?? 'level'}`, Math.max(0, here - above));
  });
  // walls and their windows and doors, by orientation
  const byWall = new Map();
  for (const o of openings) byWall.set(o.wallId, [...(byWall.get(o.wallId) ?? []), o]);
  const wallSum = new Map(),
    winSum = new Map();
  let doorArea = 0;
  for (const w of walls) {
    const side = sides.get(w.id);
    if (!side) continue;
    const dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y,
      L = Math.hypot(dx, dy);
    if (L < 1e-6) continue;
    // outward: the side away from the room ('left' of start-to-end is (-dy, dx))
    const out = side === 'left' ? { x: -dy / L, y: dx / L } : { x: dy / L, y: -dx / L },
      o = facing(out, north),
      gross = L * (w.height ?? stack.find((x) => x.id === lv(w))?.height ?? 8),
      ops = byWall.get(w.id) ?? [],
      win = ops.filter((x) => x.kind === 'window').reduce((a, x) => a + x.width * x.height, 0),
      door = ops.filter((x) => x.kind === 'door').reduce((a, x) => a + x.width * x.height, 0),
      key = `${kindOf(lv(w)) === 'basement' ? 'basementWall' : 'wall'}|${o}`;
    wallSum.set(key, (wallSum.get(key) ?? 0) + Math.max(0, gross - win - door));
    winSum.set(o, (winSum.get(o) ?? 0) + win);
    doorArea += door;
    if (ops.some((x) => x.kind === 'door' && openingType(x.type)?.operation === 'garage'))
      notes.push('A garage door is counted as a door: leave it out in REScheck if the garage is not heated');
  }
  for (const o of ['N', 'E', 'S', 'W']) add('wall', `Above-grade walls facing ${o} (net of openings)`, wallSum.get(`wall|${o}`) ?? 0, o);
  for (const o of ['N', 'E', 'S', 'W']) add('window', `Windows facing ${o}`, winSum.get(o) ?? 0, o);
  add('door', 'Opaque doors', doorArea);
  add(
    'skylight',
    'Skylights',
    skylights.reduce((a, k) => a + (k.skylight?.width ?? k.width ?? 0) * (k.skylight?.length ?? k.length ?? 0), 0),
  );
  for (const o of ['N', 'E', 'S', 'W']) add('basementWall', `Basement walls facing ${o}`, wallSum.get(`basementWall|${o}`) ?? 0, o);
  // the lowest floor: over a crawl space it is a floor; on a slab, REScheck wants the slab edge (perimeter) instead
  const type = foundation?.settings?.type,
    lowest = areaOn(stack[0].id);
  if (type === 'crawl') add('floor', 'Floor over the crawl space', lowest);
  let slabEdge = 0;
  if (type === 'slab' || type === 'stem') slabEdge = r2((foundation?.footings ?? []).filter((f) => f.exterior).reduce((a, f) => a + f.length, 0));
  if (!foundation) notes.push('Turn the foundation on to list the floor or slab edge');
  if (slabEdge) notes.push(`Slab edge: ${slabEdge} ft of perimeter; enter it in REScheck with the slab insulation's R-value and depth`);
  // U-factors and UA
  const code = s.zone ? IECC_U[s.zone] : null;
  for (const r of rows) {
    r.u = r.part === 'door' ? (s.u.door ?? null) : s.u[r.part];
    r.codeU = r.part === 'door' ? DOOR_U : code ? code[r.part] : null;
    r.ua = r.u === null ? null : r4(r.u * r.area);
    r.codeUa = r.codeU === null ? null : r4(r.codeU * r.area);
  }
  const missing = [...new Set(rows.filter((r) => r.u === null).map((r) => r.part))],
    ua = r4(rows.reduce((a, r) => a + (r.ua ?? 0), 0)),
    codeUa = r4(rows.reduce((a, r) => a + (r.codeUa ?? 0), 0));
  const check = !code
    ? null
    : missing.length
      ? { ok: null, ua, codeUa }
      : { ok: ua <= codeUa + 1e-9, ua, codeUa, margin: codeUa ? r2((100 * (codeUa - ua)) / codeUa) : 0 };
  if (!s.zone) notes.push('Set the climate zone (1 to 8) to compare with the code table');
  if (missing.length) notes.push(`Enter the U-factor for: ${missing.join(', ')}`);
  return {
    settings: s,
    rows,
    slabEdge,
    conditionedArea: r2(conditioned.reduce((a, r) => a + (r.area ?? 0), 0)),
    windowRatio: r2(
      (100 * rows.filter((r) => r.part === 'window').reduce((a, r) => a + r.area, 0)) /
        Math.max(
          1,
          rows.filter((r) => r.part === 'wall' || r.part === 'window' || r.part === 'door').reduce((a, r) => a + r.area, 0),
        ),
    ),
    check,
    notes: [...new Set(notes)],
  };
}

/** CSV for typing into REScheck */
export function energyCsv(env) {
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
  const lines = ['component,description,orientation,area_sqft,u_factor,ua,code_u,code_ua'];
  for (const r of env?.rows ?? []) lines.push([r.part, r.description, r.orient, r.area, r.u ?? '', r.ua ?? '', r.codeU ?? '', r.codeUa ?? ''].map(q).join(','));
  if (env?.slabEdge) lines.push(['slabEdge', 'Slab edge perimeter (ft)', '', env.slabEdge, '', '', '', ''].map(q).join(','));
  return lines.join('\n') + '\n';
}
