// Smart stairs: from the floor-to-floor rise and the stair's shape, work out the risers and treads, the footprint, the opening the floor above needs for headroom,
// the lumber, and the problems against the usual residential rules. Inches in local coordinates: the stair starts at its bottom riser and climbs toward +y;
// x is across the stair. The plan puts a stair at a position (feet) and a rotation (degrees). Pure: no document, no drawing.
//
// The limits below are the common US residential-code defaults (IRC R311.7: 7 3/4 in riser, 10 in tread, 36 in width, 6 ft 8 in headroom, 12 ft 3 in between landings).
// They are starting values, not a code check: confirm them with the local building department. Every one can be changed per stair.

import { inchesToFeet, feetToInches } from '../core/scale.js';
export const STAIR_RULES = { maxRiser: 7.75, minTread: 10, minWidth: 36, minHeadroom: 80, maxFlightRise: 147, comfortLow: 24, comfortHigh: 25 };
export const STAIR_SHAPES = ['straight', 'L', 'U'];
const EPS = 1e-9,
  r3 = (x) => Math.round(x * 1000) / 1000;

export function normalizeStair(raw = {}) {
  const n = (v, d, lo = -Infinity, hi = Infinity) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const shape = STAIR_SHAPES.includes(raw.shape) ? raw.shape : 'straight';
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Stair'),
    shape,
    levelId: String(raw.levelId ?? ''), // levelId: the level it climbs from; with levels set up, the rise comes from them
    totalRise: n(raw.totalRise, 108, 6, 300), // floor to floor, finished surface to finished surface, in
    width: n(raw.width, 36, 12, 120), // clear width of a flight, in
    treadDepth: n(raw.treadDepth, 0, 0, 24), // 0 chooses one that is comfortable
    risers: n(raw.risers, 0, 0, 60), // 0 chooses the fewest that keep every riser under the limit
    turn: raw.turn === 'right' ? 'right' : 'left', // which way an L or a U turns
    landingRisers: n(raw.landingRisers, 0, 0, 59), // risers in the first flight of an L or U; 0 splits them evenly
    floorThickness: n(raw.floorThickness, 10, 0, 40), // the floor structure above, in (headroom is measured to its underside)
    nosing: n(raw.nosing, 1, 0, 3),
    treadThickness: n(raw.treadThickness, 1, 0.5, 3),
    maxRiser: n(raw.maxRiser, STAIR_RULES.maxRiser, 4, 12),
    minTread: n(raw.minTread, STAIR_RULES.minTread, 6, 16),
    x: n(raw.x, 0),
    y: n(raw.y, 0),
    rotation: n(raw.rotation, 0, -360, 360), // plan position of the bottom riser's left corner, feet; degrees counter-clockwise
  };
}

const flightRect = (x0, y0, x1, y1) => ({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });

export function planStair(input) {
  const s = normalizeStair(input),
    w = s.width,
    problems = [],
    notes = [];
  const n = s.risers || Math.max(2, Math.ceil(s.totalRise / s.maxRiser - EPS));
  const R = s.totalRise / n;
  const T = s.treadDepth || Math.max(s.minTread, Math.floor((25 - 2 * R) * 8) / 8);
  let a = n; // risers in the first flight
  if (s.shape !== 'straight') {
    a = s.landingRisers && s.landingRisers < n ? s.landingRisers : Math.floor(n / 2);
    if (n < 4) {
      problems.push('Too few steps for a landing: use a straight stair');
      a = Math.max(1, Math.floor(n / 2));
    }
  }
  const flights = [],
    rects = [],
    treadLines = [];
  const riserAt = (k) => r3(k * R); // height of the top of riser k above the bottom floor
  const lines = (x0, y0, dx, dy, count, across) => {
    // tread nosing lines of a flight, across its width
    for (let k = 0; k <= count; k++) {
      const px = x0 + dx * k * T,
        py = y0 + dy * k * T;
      treadLines.push(dx === 0 ? [px, py, px + across, py] : [px, py, px, py + across]);
    }
  };

  if (s.shape === 'straight') {
    const treads = n - 1;
    rects.push(flightRect(0, 0, w, treads * T));
    lines(0, 0, 0, 1, treads, w);
    flights.push({ risers: n, treads, startRise: 0, endRise: s.totalRise, run: treads * T, dir: [0, 1], start: { x: 0, y: 0 }, across: [1, 0] });
  } else {
    const t1 = a - 1,
      b = n - a,
      t2 = b - 1; // treads before the landing; risers and treads after it
    const y1 = t1 * T;
    rects.push(flightRect(0, 0, w, y1));
    lines(0, 0, 0, 1, t1, w);
    const left = s.turn === 'left';
    if (s.shape === 'L') {
      rects.push(flightRect(0, y1, w, y1 + w)); // the landing
      const x2 = left ? 0 : w; // second flight leaves the landing sideways
      const dir = left ? [-1, 0] : [1, 0];
      rects.push(flightRect(x2, y1, x2 + dir[0] * t2 * T, y1 + w));
      for (let k = 0; k <= t2; k++) {
        const px = x2 + dir[0] * k * T;
        treadLines.push([px, y1, px, y1 + w]);
      }
      flights.push({ risers: a, treads: t1, startRise: 0, endRise: riserAt(a), run: t1 * T, dir: [0, 1], start: { x: 0, y: 0 }, across: [1, 0] });
      flights.push({ risers: b, treads: t2, startRise: riserAt(a), endRise: s.totalRise, run: t2 * T, dir, start: { x: x2, y: y1 }, across: [0, 1] });
    } else {
      // U: the landing is two flights wide and the second flight comes back beside the first
      const x0 = left ? -w : 0,
        x1 = left ? w : 2 * w;
      rects.push(flightRect(x0, y1, x1, y1 + w));
      const xb = left ? -w : w; // second flight's left edge
      rects.push(flightRect(xb, y1, xb + w, y1 - t2 * T));
      for (let k = 0; k <= t2; k++) {
        const py = y1 - k * T;
        treadLines.push([xb, py, xb + w, py]);
      }
      flights.push({ risers: a, treads: t1, startRise: 0, endRise: riserAt(a), run: t1 * T, dir: [0, 1], start: { x: 0, y: 0 }, across: [1, 0] });
      flights.push({ risers: b, treads: t2, startRise: riserAt(a), endRise: s.totalRise, run: t2 * T, dir: [0, -1], start: { x: xb, y: y1 }, across: [1, 0] });
    }
  }

  // headroom: the upper floor's underside is at totalRise - floorThickness; the stair line climbs R in T. The opening must reach back to where the clear height drops to the minimum.
  const last = flights.at(-1),
    slope = R / T;
  const clearAboveLanding = s.totalRise - s.floorThickness - last.startRise;
  const backToHeadroom = Math.max(0, (clearAboveLanding - STAIR_RULES.minHeadroom) / slope); // distance from the flight's start where headroom first reaches the minimum
  const openingLength = r3(Math.max(0, last.run - backToHeadroom)); // floor opening needed along the last flight, in, measured back from the upper floor's edge
  const stringerLength = (f) => r3(Math.hypot(f.run + T, f.endRise - f.startRise) + 12);
  for (const f of flights) f.stringerLength = stringerLength(f);

  // problems and notes
  if (R > s.maxRiser + EPS)
    problems.push(`Risers are ${r3(R)} in, over the ${s.maxRiser} in limit: use more risers (${Math.ceil(s.totalRise / s.maxRiser)} at least)`);
  if (T < s.minTread - EPS) problems.push(`Treads are ${r3(T)} in deep, under the ${s.minTread} in minimum`);
  if (w < STAIR_RULES.minWidth - EPS) problems.push(`The stair is ${w} in wide, under the usual ${STAIR_RULES.minWidth} in minimum`);
  for (const f of flights)
    if (f.endRise - f.startRise > STAIR_RULES.maxFlightRise + EPS)
      problems.push(`A flight rises ${r3(f.endRise - f.startRise)} in without a landing; the usual limit is ${STAIR_RULES.maxFlightRise} in`);
  const comfort = 2 * R + T;
  if (comfort < STAIR_RULES.comfortLow - EPS || comfort > STAIR_RULES.comfortHigh + EPS)
    notes.push(`2 x riser + tread is ${r3(comfort)} in; 24 to 25 in feels most natural`);
  const run = flights.reduce((m, f) => m + f.run, 0);
  const xs = rects.flatMap((q) => [q.x0, q.x1]),
    ys = rects.flatMap((q) => [q.y0, q.y1]);
  const bounds = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const stringers = Math.ceil(w / 16) + 1;
  return {
    stair: s,
    risers: n,
    riserHeight: r3(R),
    treadDepth: r3(T),
    treads: n - 1,
    flights,
    rects,
    treadLines,
    bounds,
    totalRun: r3(run),
    width: w,
    footprint: { width: r3(bounds.x1 - bounds.x0), length: r3(bounds.y1 - bounds.y0) },
    openingLength,
    headroomNeeded: STAIR_RULES.minHeadroom,
    lumber: { stringers: stringers * flights.length, stringerLength: Math.max(...flights.map((f) => f.stringerLength)), treads: n - 1, risers: n },
    problems,
    notes,
    ok: problems.length === 0,
    summary: `${n} risers at ${r3(R)} in, ${n - 1} treads at ${r3(T)} in${s.shape === 'straight' ? '' : `, ${s.shape} shape`}`,
  };
}

// The box pieces of a stair in local inches ({ kind, x0, y0, z0, x1, y1, z1 }): treads and risers of every flight, and the landing slab. Enough for a 3D view.
export function stairBoxes(input) {
  const p = planStair(input),
    s = p.stair,
    R = p.riserHeight,
    T = p.treadDepth,
    w = s.width,
    out = [];
  const th = s.treadThickness,
    rt = 0.75;
  const flightOrigin = [];
  // rebuild each flight's start corner and direction from the plan rectangles so the boxes sit exactly where the footprint is
  const f0 = p.flights[0];
  flightOrigin.push({ x: 0, y: 0, dir: f0.dir, across: [1, 0] });
  if (p.flights[1]) {
    const y1 = f0.treads * T,
      f1 = p.flights[1],
      left = s.turn === 'left';
    if (s.shape === 'L') flightOrigin.push({ x: left ? 0 : w, y: y1, dir: f1.dir, across: [0, 1] });
    else flightOrigin.push({ x: left ? -w : w, y: y1, dir: f1.dir, across: [1, 0] });
  }
  p.flights.forEach((f, fi) => {
    const o = flightOrigin[fi];
    for (let k = 1; k <= f.risers; k++) {
      const top = f.startRise + k * R,
        isTop = k === f.risers;
      if (isTop && fi === p.flights.length - 1) break; // the top of the last flight is the upper floor
      const along0 = (k - 1) * T,
        along1 = k * T;
      const box = (a0, a1, z0, z1, kind) => {
        const [dx, dy] = o.dir,
          acr = o.across;
        const xa = o.x + dx * a0,
          xb = o.x + dx * a1,
          ya = o.y + dy * a0,
          yb = o.y + dy * a1;
        const wx = acr[0] * w,
          wy = acr[1] * w;
        const xs = [xa, xb, xa + wx, xb + wx],
          ys = [ya, yb, ya + wy, yb + wy];
        out.push({ kind, x0: Math.min(...xs), y0: Math.min(...ys), z0, x1: Math.max(...xs), y1: Math.max(...ys), z1 });
      };
      box(along0, along1 + (k === f.risers ? 0 : s.nosing), top - th, top, 'tread');
      box(along0 - rt, along0, top - R, top - th, 'riser');
    }
  });
  if (p.flights[1]) {
    const y1 = p.flights[0].treads * T,
      left = s.turn === 'left',
      top = p.flights[0].endRise;
    const x0 = s.shape === 'U' ? (left ? -w : 0) : 0,
      x1 = s.shape === 'U' ? (left ? w : 2 * w) : w;
    out.push({ kind: 'landing', x0, y0: y1, z0: top - th, x1, y1: y1 + w, z1: top });
  }
  return out;
}

// The opening the upper floor needs over the last flight, as a rectangle in local inches: from the upper floor's edge back along the flight by `openingLength`, as wide as the flight.
export function stairOpening(plan) {
  const f = plan.flights.at(-1),
    [dx, dy] = f.dir,
    [ax, ay] = f.across,
    w = plan.width;
  const ex = f.start.x + dx * f.run,
    ey = f.start.y + dy * f.run; // where the flight ends, at the upper floor's edge
  const bx = ex - dx * plan.openingLength,
    by = ey - dy * plan.openingLength;
  const xs = [ex, bx, ex + ax * w, bx + ax * w],
    ys = [ey, by, ey + ay * w, by + ay * w];
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

// the floor opening in plan feet (a rectangle), for the floor above to leave out
export function stairOpeningPlan(plan) {
  const o = stairOpening(plan),
    s = plan.stair,
    c = Math.cos((s.rotation * Math.PI) / 180),
    n = Math.sin((s.rotation * Math.PI) / 180);
  const pts = [
    [o.x0, o.y0],
    [o.x1, o.y0],
    [o.x1, o.y1],
    [o.x0, o.y1],
  ].map(([x, y]) => ({ x: s.x + inchesToFeet(x * c - y * n), y: s.y + inchesToFeet(x * n + y * c) }));
  return {
    x0: Math.min(...pts.map((q) => q.x)),
    y0: Math.min(...pts.map((q) => q.y)),
    x1: Math.max(...pts.map((q) => q.x)),
    y1: Math.max(...pts.map((q) => q.y)),
  };
}

// Where each flight starts and which way it runs, in the stair's own inches, the way stairBoxes lays them out: { x, y, dir, across } with the flight's width running along `across` from its first side.
export function flightFrames(p) {
  const s = p.stair,
    w = s.width,
    T = p.treadDepth,
    out = [{ x: 0, y: 0, dir: p.flights[0].dir, across: [1, 0] }];
  if (p.flights[1]) {
    const y1 = p.flights[0].treads * T,
      f1 = p.flights[1],
      left = s.turn === 'left';
    out.push(s.shape === 'L' ? { x: left ? 0 : w, y: y1, dir: f1.dir, across: [0, 1] } : { x: left ? -w : w, y: y1, dir: f1.dir, across: [1, 0] });
  }
  return out;
}
