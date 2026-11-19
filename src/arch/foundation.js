// Foundation: continuous footings under the exterior walls (and, if asked, the walls inside), a stem wall or a thickened slab edge on top, a slab inside for the types that have one,
// the concrete, the anchor bolts, the sill plate and the digging. Three types: 'slab' (a slab on grade with a thickened edge), 'stem' (footing, stem wall and a slab poured inside) and
// 'crawl' (footing and stem wall with a crawl space, no slab; the floor is framed on the sill plate).
//
// THE SIZES ARE TYPICAL, NOT ENGINEERED. A footing's width and depth depend on the soil, the load, the frost depth and the code; every size here can be changed and the frost depth is a
// placeholder you must replace with the local figure. Reinforcing is listed as two continuous bars, which is a common minimum, not a design. Have the foundation checked before it is poured.
// An exterior wall is one that bounds only one room. Plan feet in, inches for the sizes, cubic yards out. Pure: no document, no drawing.
import { feetToInches, inchesToFeet } from '../core/scale.js';

export const FOUNDATION_TYPES = ['slab', 'stem', 'crawl', 'basement'];
const r2 = (x) => Math.round(x * 100) / 100,
  r3 = (x) => Math.round(x * 1000) / 1000;
const pointIn = (pt, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const p = poly[i],
      q = poly[j];
    if (p.y > pt.y !== q.y > pt.y && pt.x < ((q.x - p.x) * (pt.y - p.y)) / (q.y - p.y) + p.x) c = !c;
  }
  return c;
};
const polyArea = (poly) =>
  Math.abs(
    poly.reduce((a, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return a + (p.x * q.y - q.x * p.y);
    }, 0),
  ) / 2;

export function normalizeFoundation(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return {
    on: raw.on === true,
    type: FOUNDATION_TYPES.includes(raw.type) ? raw.type : 'stem',
    footingWidth: n(raw.footingWidth, 16, 6, 60),
    footingDepth: n(raw.footingDepth, 8, 4, 36), // the footing's size, in
    stemHeight: n(raw.stemHeight, 24, 6, 120),
    stemThickness: n(raw.stemThickness, 8, 4, 24), // from the top of the footing to the top of the stem; thickness of the stem wall, in
    slabThickness: n(raw.slabThickness, 4, 3, 12),
    aboveGrade: n(raw.aboveGrade, 8, 0, 48), // slab thickness; how far the top of the stem or slab stands above the ground, in
    frostDepth: n(raw.frostDepth, 12, 0, 96),
    stepHeight: n(raw.stepHeight, 24, 6, 48),
    stepRun: n(raw.stepRun, 48, 12, 240),
    interior: raw.interior === true,
    waste: n(raw.waste, 0.05, 0, 0.3), // frost depth: PLACEHOLDER, use the local figure
  };
}

// Walls cut where another wall ends on them. Each piece is exterior if a room lies on only one side of it (outward is the unit vector away from that room), interior if on both,
// and left out if on neither. Plan feet. Used by the foundation and by the exterior elevations.
export function wallPieces(walls, rooms) {
  const inRoom = (pt) => rooms.some((r) => pointIn(pt, r.polygon)),
    tol = 0.02,
    list = [];
  for (const w of walls) {
    const dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y,
      len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const cuts = [0, 1];
    for (const o of walls)
      if (o.id !== w.id)
        for (const e of [o.start, o.end]) {
          const u = ((e.x - w.start.x) * dx + (e.y - w.start.y) * dy) / (len * len);
          if (u > 1e-6 && u < 1 - 1e-6 && Math.hypot(w.start.x + dx * u - e.x, w.start.y + dy * u - e.y) < tol) cuts.push(u);
        }
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] - cuts[i] < 1e-6) continue;
      const a2 = { x: w.start.x + dx * cuts[i], y: w.start.y + dy * cuts[i] },
        b2 = { x: w.start.x + dx * cuts[i + 1], y: w.start.y + dy * cuts[i + 1] },
        m = { x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2 };
      const th = w.thickness ?? 0.375,
        off = th / 2 + 0.1,
        nx = -dy / len,
        ny = dx / len,
        left = inRoom({ x: m.x + nx * off, y: m.y + ny * off }),
        right = inRoom({ x: m.x - nx * off, y: m.y - ny * off });
      if (!left && !right) continue;
      list.push({
        id: w.id,
        a: a2,
        b: b2,
        u0: cuts[i] * len,
        u1: cuts[i + 1] * len,
        length: r3(Math.hypot(b2.x - a2.x, b2.y - a2.y)),
        thickness: th,
        exterior: left !== right,
        outward: left === right ? null : left ? { x: -nx, y: -ny } : { x: nx, y: ny },
      });
    }
  }
  return list;
}

// grade: an optional function (x, y) -> height of the ground relative to the main floor (feet, negative below it), or null off the survey. With a grade the foundation steps down the slope:
// each piece of footing goes below the frost line under the lowest ground along it and its stem wall is as tall as that needs; without one the ground is taken as flat, aboveGrade under the floor.
export function buildFoundation(walls, rooms, input, { level = null, grade = null } = {}) {
  const s = normalizeFoundation(input),
    problems = [],
    notes = [];
  // a basement: the foundation wall is the basement's own wall, from its slab up to the floor above
  if (s.type === 'basement' && level) s.stemHeight = Math.round(feetToInches(level.height + level.floorThickness) * 100) / 100;
  const list = wallPieces(walls, rooms);
  if (!list.length) return { settings: s, footings: [], quantities: null, problems: ['The foundation needs walls that make a room'], notes, ok: false };
  const footings = list.filter((w) => w.exterior || s.interior),
    exteriorLength = list.filter((w) => w.exterior).reduce((a, w) => a + w.length, 0),
    interiorLength = list.filter((w) => !w.exterior).reduce((a, w) => a + w.length, 0);
  const run = footings.reduce((a, w) => a + w.length, 0),
    W = inchesToFeet(s.footingWidth),
    cu = (cuft) => r2((cuft * (1 + s.waste)) / 27);
  const basement = s.type === 'basement',
    sloped = !!grade,
    refFloor = level?.elevation ?? 0,
    flat = -inchesToFeet(s.aboveGrade),
    frostFt = inchesToFeet(s.frostDepth);
  const g = grade
    ? (x, y) => {
        const v = grade(x, y);
        return v === null || v === undefined ? flat : v;
      }
    : () => flat;

  // each piece of footing: the ground along it, where its bottom goes, and so how tall its stem wall is
  const designBottom =
    refFloor - inchesToFeet(basement && level ? s.slabThickness + s.footingDepth : s.type === 'slab' ? s.footingDepth : s.stemHeight + s.footingDepth);
  const wallH = inchesToFeet(s.stemHeight);
  // On a slope a footing steps down in levels (stepHeight apart, from the design depth) so it stays below the frost line under the ground. A wall is cut into runs of one level; a run shorter than
  // stepRun joins the deeper neighbour, and no step may be higher than stepHeight. These are rule-of-thumb limits (set them to what the code and the engineer say), not a design.
  const stepFt = inchesToFeet(s.stepHeight),
    minRunFt = inchesToFeet(s.stepRun),
    stepNotes = [];
  let pieces = footings;
  if (sloped && !basement) {
    pieces = [];
    for (const f of footings) {
      const n = Math.max(2, Math.ceil(f.length / 0.5)),
        at = (i) => ({ x: f.a.x + ((f.b.x - f.a.x) * i) / n, y: f.a.y + ((f.b.y - f.a.y) * i) / n });
      const ks = [];
      for (let i = 0; i <= n; i++) {
        const p = at(i),
          req = g(p.x, p.y) - frostFt;
        ks.push(req >= designBottom ? 0 : Math.ceil((designBottom - req) / stepFt - 1e-9));
      }
      let runs = [];
      ks.forEach((k, i) => {
        if (runs.length && runs.at(-1).k === k) runs.at(-1).i1 = i;
        else runs.push({ k, i0: i, i1: i });
      });
      const runLen = (r) => ((r.i1 - r.i0 + 1) * f.length) / (n + 1);
      for (;;) {
        if (runs.length < 2) break;
        const j = runs.reduce((m, r, i) => (runLen(r) < runLen(runs[m]) ? i : m), 0);
        if (runLen(runs[j]) >= minRunFt - 1e-9) break;
        const nb = j === 0 ? 1 : j === runs.length - 1 ? j - 1 : runs[j - 1].k >= runs[j + 1].k ? j - 1 : j + 1,
          a = Math.min(j, nb),
          b = Math.max(j, nb);
        runs.splice(a, 2, { k: Math.max(runs[j].k, runs[nb].k), i0: runs[a].i0, i1: runs[b].i1 });
        runs = runs.reduce((m, r) => {
          if (m.length && m.at(-1).k === r.k) m.at(-1).i1 = r.i1;
          else m.push({ ...r });
          return m;
        }, []);
      }
      runs.forEach((r, ri) => {
        const t0 = ri === 0 ? 0 : (runs[ri - 1].i1 + r.i0) / 2 / n,
          t1 = ri === runs.length - 1 ? 1 : (r.i1 + runs[ri + 1].i0) / 2 / n,
          lerp = (t) => ({ x: f.a.x + (f.b.x - f.a.x) * t, y: f.a.y + (f.b.y - f.a.y) * t });
        pieces.push({
          ...f,
          a: lerp(t0),
          b: lerp(t1),
          length: r3(f.length * (t1 - t0)),
          u0: f.u0 + (f.u1 - f.u0) * t0,
          u1: f.u0 + (f.u1 - f.u0) * t1,
          level: r.k,
          prevLevel: ri ? runs[ri - 1].k : null,
        });
      });
    }
    const jumps = pieces.filter((p) => p.prevLevel !== null).map((p) => Math.abs(p.level - p.prevLevel));
    if (jumps.some((j) => j > 1))
      stepNotes.push(
        `the ground changes so fast somewhere that a footing steps down more than ${s.stepHeight} in at once: add a step, or grade the ground more gently`,
      );
    footings.length = 0;
    footings.push(...pieces);
  }
  for (const f of footings) {
    const gs = [];
    for (let i = 0; i <= 6; i++) gs.push(g(f.a.x + ((f.b.x - f.a.x) * i) / 6, f.a.y + ((f.b.y - f.a.y) * i) / 6));
    f.ground = { min: r3(Math.min(...gs)), max: r3(Math.max(...gs)), avg: r3(gs.reduce((a, b) => a + b, 0) / gs.length) };
    f.bottom = sloped && !basement ? designBottom - (f.level ?? 0) * stepFt : designBottom;
    f.depthBelowGround = r2(feetToInches(f.ground.min - f.bottom));
    if (basement) {
      const buried = (v) => Math.min(wallH, Math.max(0, v - refFloor));
      f.buried = { min: r3(buried(f.ground.min)), max: r3(buried(f.ground.max)), avg: r3(buried(f.ground.avg)) };
      f.walkout = f.exterior && f.buried.max <= 1;
      f.stemHeight = s.stemHeight;
    } else if (s.type === 'slab') f.edgeDepth = r2(feetToInches(refFloor - f.bottom));
    else f.stemHeight = r2(feetToInches(refFloor - f.bottom) - s.footingDepth);
  }
  const belowGrade = Math.min(...footings.map((f) => f.depthBelowGround));
  const footingVol = s.type === 'slab' ? 0 : W * inchesToFeet(s.footingDepth) * run;
  const edgeVol = s.type === 'slab' ? footings.reduce((a, f) => a + W * inchesToFeet(Math.max(0, f.edgeDepth - s.slabThickness)) * f.length, 0) : 0; // the thickened edge below the slab
  const stemVol = s.type === 'slab' ? 0 : footings.reduce((a, f) => a + inchesToFeet(s.stemThickness) * inchesToFeet(f.stemHeight) * f.length, 0);
  const slabArea =
    s.type === 'crawl'
      ? 0
      : Math.max(
          0,
          rooms.reduce((a, r) => a + polyArea(r.footprint ?? r.polygon), 0) - list.filter((w) => !w.exterior).reduce((a, w) => a + w.length * w.thickness, 0),
        );
  const slabVol = slabArea * inchesToFeet(s.slabThickness);
  const quantities = {
    exteriorLength: r3(exteriorLength),
    interiorLength: r3(interiorLength),
    footingLength: r3(run),
    slabArea: r2(slabArea),
    footingYards: cu(footingVol + edgeVol),
    stemYards: cu(stemVol),
    slabYards: cu(slabVol),
    totalYards: cu(footingVol + edgeVol + stemVol + slabVol),
    anchorBolts: Math.ceil(run / 6) + new Set(footings.map((f) => f.id)).size,
    sillPlateFeet: r2(run),
    rebarFeet: r2(run * 2 * 1.1),
    belowGrade: r2(belowGrade),
    gravelYards: r2((slabArea * inchesToFeet(4) * 1.1) / 27),
    trenchYards: r2(footings.reduce((a, f) => a + inchesToFeet(s.footingWidth + 12) * inchesToFeet(Math.max(0, f.depthBelowGround)) * f.length, 0) / 27),
  };
  if (sloped) {
    const ext = footings.filter((f) => f.exterior),
      stems = ext.map((f) => (s.type === 'slab' ? f.edgeDepth : f.stemHeight));
    Object.assign(quantities, {
      sloped: true,
      steps: new Set(ext.map((f) => Math.round(f.bottom * 2) / 2)).size,
      tallestStem: ext.length ? Math.max(...stems) : 0,
      shortestStem: ext.length ? Math.min(...stems) : 0,
      groundRange: ext.length ? [Math.min(...ext.map((f) => f.ground.min)), Math.max(...ext.map((f) => f.ground.max))].map(r2) : [0, 0],
    });
  }
  for (const m of stepNotes) problems.push(`Stepped footing: ${m}`);
  if (belowGrade < s.frostDepth - 1e-6)
    problems.push(
      `The footing bottom is ${r2(belowGrade)} in below the ground and the frost depth is set to ${s.frostDepth} in: go deeper, or set the real frost depth for this site`,
    );
  // the foundation top is at the floor: how far below it the highest ground along any wall is
  const clearance = Math.min(...footings.map((f) => feetToInches(refFloor - f.ground.max)));
  if (!sloped && s.aboveGrade < 6)
    problems.push(`The top of the foundation stands ${s.aboveGrade} in above the ground: wood framing needs at least 6 in of clearance`);
  else if (sloped && !basement && clearance < 6 - 1e-6)
    problems.push(
      `The ground rises to ${r2(clearance)} in below the top of the foundation at its highest point along a wall: wood framing needs at least 6 in of clearance, so lower the pad or grade the ground away`,
    );
  if (s.type !== 'slab' && s.footingWidth < s.stemThickness * 1.5)
    problems.push(`The footing (${s.footingWidth} in) is narrow for a ${s.stemThickness} in stem wall`);
  const wallT = Math.max(...footings.map((w) => feetToInches(w.thickness)));
  if (s.type === 'slab' && s.footingWidth < wallT) problems.push('The slab edge is narrower than the wall that stands on it');
  if (basement) {
    const ext = footings.filter((f) => f.exterior),
      perim = ext.reduce((a, f) => a + f.length, 0),
      footprint = rooms.reduce((a, r) => a + polyArea(r.footprint ?? r.polygon), 0),
      floorTop = refFloor;
    let excavation, damp;
    if (sloped) {
      // dig from the ground down to the underside of the basement slab, counted over the footprint on a 2 ft grid, plus a 3 ft working space round the walls
      let cells = 0,
        n = 0,
        avgDepth = 0;
      for (const r of rooms) {
        const poly = r.footprint ?? r.polygon,
          xs = poly.map((q) => q.x),
          ys = poly.map((q) => q.y);
        for (let x = Math.min(...xs) + 1; x < Math.max(...xs); x += 2)
          for (let y = Math.min(...ys) + 1; y < Math.max(...ys); y += 2) {
            let c = false;
            for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
              const a = poly[i],
                b = poly[j];
              if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
            }
            if (!c) continue;
            const d = Math.max(0, g(x, y) - (floorTop - inchesToFeet(s.slabThickness)));
            cells += d * 4;
            n++;
            avgDepth += d;
          }
      }
      excavation = r2((cells + perim * 3 * (n ? avgDepth / n : 0)) / 27);
      damp = r2(ext.reduce((a, f) => a + f.length * f.buried.avg, 0));
    } else {
      const depthFt = inchesToFeet(Math.max(0, belowGrade));
      excavation = r2(((footprint + perim * 4 + 16) * depthFt) / 27);
      damp = r2(perim * Math.max(0, depthFt));
    }
    const walkoutLength = r2(ext.filter((f) => f.walkout).reduce((a, f) => a + f.length, 0));
    Object.assign(quantities, {
      wallArea: r2(perim * wallH),
      dampproofSqft: damp,
      drainTileFeet: r2(perim - walkoutLength + 8),
      excavationYards: excavation,
      basementCeiling: level ? r2(level.height) : null,
      walkoutLength,
    });
    if (level && level.height < 7) problems.push(`The basement ceiling is ${r2(level.height)} ft: 7 ft is the usual minimum for a room you live in`);
    if (walkoutLength > 0)
      notes.push(
        `${walkoutLength} ft of the basement wall has the ground at or below the basement floor: a walkout. Doors and windows there are at grade; the wall is not holding back soil.`,
      );
    notes.push(
      "A basement wall holds back the soil: its thickness and steel are an engineer's job. Waterproofing, drain tile, a sump and egress windows for any bedroom are not designed here.",
    );
  }
  if (sloped && !basement)
    notes.push(
      `The footings step down the slope in ${quantities.steps} level${quantities.steps === 1 ? '' : 's'} so each stays below the frost line; the stem wall grows to ${quantities.tallestStem} in where the ground falls away. Each step is at most ${s.stepHeight} in high and each level runs at least ${s.stepRun} in: rule-of-thumb limits, so have the stepped footings checked.`,
    );
  notes.push('Footing and stem sizes are typical values, not a design: confirm them with the soil, the load, the frost depth and the code before pouring.');
  if (s.type === 'crawl')
    notes.push('A crawl space needs ventilation or a sealed vapor barrier, and the floor framing (Build > Add joists) bears on the sill plate.');
  return {
    settings: s,
    footings,
    slabs: s.type === 'crawl' ? [] : rooms.map((r) => r.footprint ?? r.polygon),
    exteriorWalls: [...new Set(list.filter((w) => w.exterior).map((w) => w.id))],
    quantities,
    problems,
    notes,
    sloped,
    ok: problems.length === 0,
  };
}
