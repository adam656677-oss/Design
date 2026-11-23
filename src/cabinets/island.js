// @ts-check
// Kitchen islands and peninsulas: a free-standing run of base cabinets with its own counter, a seating overhang on the back and
// clearance checks round it. The cabinets on it are an ordinary run (the store makes one per island), so placing, the countertop,
// the 3D view, the quote and the cut list treat them like cabinets on a wall.
//
// Where it is: x, y (plan feet) is the middle of the cabinets; angle (degrees) turns the run, 0 = cabinets facing plan +y. The run's
// frame is the same as a wall run's: u inches along dir from the back-left corner, v inches out of the back towards the cabinet fronts.
// The counter covers the cabinets and overhangs them: frontOverhang over the doors, endOverhang at each end, and overhang on the back,
// where the stools go. A peninsula is joined to a wall or a run at its start end (u = 0): no overhang or clearance there.
//
// THE NUMBERS ARE GUIDELINES, NOT CODE: the NKBA Kitchen Planning Guidelines as commonly quoted, starting values to confirm against the
// current edition: work aisle 42 in (48 in for two cooks), walkway 36 in; behind a seated diner 36 in to a wall or obstacle with no
// traffic, 44 in where people walk past; 24 in of counter width per seat; knee space 18 in deep at a 30 in table, 15 in at a 36 in
// counter, 12 in at a 42 in bar. An overhang of more than about 10 in usually needs brackets or a support: the fabricator decides. Pure.
import { feetToInches, inchesToFeet } from '../core/scale.js';

export const ISLAND = {
  workAisle: 42,
  twoCookAisle: 48,
  walkway: 36,
  behindSeat: 36,
  behindSeatWalk: 44,
  seatWidth: 24,
  unsupported: 10,
};
// knee space by counter height (in): the overhang a seated person needs
export function kneeSpace(counterHeight) {
  return counterHeight <= 32 ? 18 : counterHeight <= 39 ? 15 : 12;
}

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const r1 = (x) => Math.round(x * 10) / 10;
const EDGE = 0.01; // ft

export function normalizeIsland(raw = {}) {
  const kind = raw.kind === 'peninsula' ? 'peninsula' : 'island';
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? (kind === 'peninsula' ? 'Peninsula' : 'Island')).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    kind,
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    angle: ((num(raw.angle, 0, -1e4, 1e4) % 360) + 360) % 360,
    lengthIn: num(raw.lengthIn, 72, 12, 360),
    depthIn: num(raw.depthIn, 24, 12, 36), // the cabinets' depth; the run's cabinets may be shallower
    overhang: num(raw.overhang, 15, 0, 30), // back, over the stools
    frontOverhang: num(raw.frontOverhang, 1.5, 0, 6),
    endOverhang: num(raw.endOverhang, 1.5, 0, 24),
    counterHeight: num(raw.counterHeight, 36, 28, 44),
    seats: Math.round(num(raw.seats, -1, -1, 20)), // -1: as many as fit
    cooks: raw.cooks === 2 ? 2 : 1, // two cooks working: the wider aisle
    walkBehind: raw.walkBehind === true, // people walk past behind the stools
  };
}

// the run frame of an island: origin (back-left corner of the cabinets, plan feet) and dir, as a wall run's link
export function islandLink(isl) {
  const a = (isl.angle * Math.PI) / 180,
    dir = { x: Math.cos(a), y: Math.sin(a) },
    n = { x: -dir.y, y: dir.x },
    hl = inchesToFeet(isl.lengthIn / 2),
    hd = inchesToFeet(isl.depthIn / 2);
  return {
    origin: { x: isl.x - dir.x * hl - n.x * hd, y: isl.y - dir.y * hl - n.y * hd },
    dir,
    startWall: isl.kind === 'peninsula' ? 0 : undefined,
    endWall: undefined,
    startKind: undefined,
    endKind: undefined,
  };
}

// a point in an island's run frame (u, v inches) on the plan (feet)
function at(link, u, v) {
  const { origin, dir } = link,
    n = { x: -dir.y, y: dir.x };
  return { x: origin.x + inchesToFeet(dir.x * u + n.x * v), y: origin.y + inchesToFeet(dir.y * u + n.y * v) };
}

// the counter in the run frame: u0..u1 along, v0..v1 out (v0 < 0 is the seating overhang)
export function counterBox(isl) {
  const end = isl.endOverhang;
  return { u0: isl.kind === 'peninsula' ? 0 : -end, u1: isl.lengthIn + end, v0: -isl.overhang, v1: isl.depthIn + isl.frontOverhang };
}

// how many stools fit along the back
export function seatCount(isl) {
  const b = counterBox(isl),
    room = Math.floor((b.u1 - b.u0) / ISLAND.seatWidth + 1e-9);
  if (isl.overhang < 6) return 0; // no knee space: no seats
  return isl.seats < 0 ? room : isl.seats;
}

/** The island as the plan, the checks and the sheets use it. */
export function planIsland(input) {
  const isl = normalizeIsland(input),
    link = islandLink(isl),
    box = counterBox(isl),
    problems = [],
    notes = [];
  const counter = [at(link, box.u0, box.v0), at(link, box.u1, box.v0), at(link, box.u1, box.v1), at(link, box.u0, box.v1)],
    cabinets = [at(link, 0, 0), at(link, isl.lengthIn, 0), at(link, isl.lengthIn, isl.depthIn), at(link, 0, isl.depthIn)];
  const seats = seatCount(isl),
    along = box.u1 - box.u0,
    seatAt = Array.from({ length: seats }, (_, k) => at(link, box.u0 + (along * (k + 0.5)) / Math.max(seats, 1), box.v0 - 9));
  if (seats > 0) {
    if (seats * ISLAND.seatWidth > along + 1e-6)
      problems.push(`${seats} seats along ${r1(along)} in of counter: allow ${ISLAND.seatWidth} in each, so ${Math.floor(along / ISLAND.seatWidth)} fit`);
    const knee = kneeSpace(isl.counterHeight);
    if (isl.overhang < knee - 1e-6)
      problems.push(`The overhang is ${r1(isl.overhang)} in: seats at a ${isl.counterHeight} in counter want ${knee} in of knee space`);
  }
  if (isl.overhang > ISLAND.unsupported + 1e-6)
    notes.push(`An overhang of ${r1(isl.overhang)} in usually needs brackets or a support under it: check with the countertop fabricator`);
  return { piece: isl, island: isl, link, counter, cabinets, seats, seatAt, box, problems, notes, ok: !problems.length };
}

// ---- clearances round the island, against the room
// the first thing hit going from p along d (plan feet), as a distance in feet, or Infinity
function rayHit(p, d, polygons) {
  let best = Infinity;
  for (const P of polygons)
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        ex = b.x - a.x,
        ey = b.y - a.y,
        den = d.x * ey - d.y * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((a.x - p.x) * ey - (a.y - p.y) * ex) / den,
        s = ((a.x - p.x) * d.y - (a.y - p.y) * d.x) / den;
      if (t > 1e-9 && s >= -1e-9 && s <= 1 + 1e-9 && t < best) best = t;
    }
  return best;
}
// does a point lie inside a polygon
function inside(q, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (P[i].y > q.y !== P[j].y > q.y && q.x < ((P[j].x - P[i].x) * (q.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c;
  return c;
}

// do two outlines' edges cross
function edgesCross(A, B) {
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  for (let i = 0; i < A.length; i++)
    for (let j = 0; j < B.length; j++) {
      const a = A[i],
        b = A[(i + 1) % A.length],
        c = B[j],
        d = B[(j + 1) % B.length];
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true;
    }
  return false;
}

/**
 * The clear floor on each side of an island's counter, and what is wrong with it.
 * @param {ReturnType<typeof planIsland>} plan
 * @param {{x:number,y:number}[][]} obstacles outlines that bound the floor (walls, other counters and cabinets, tall furniture), plan feet
 */
export function islandClearances(plan, obstacles) {
  const isl = plan.island,
    { link, box } = plan,
    dir = link.dir,
    n = { x: -dir.y, y: dir.x },
    problems = [];
  // the counter standing in a wall or another counter
  // (half an inch in from its edge, so a peninsula butted against a wall does not count)
  // (a peninsula's joined end may sit under the wall counter's front overhang, so 2 in there)
  const j = isl.kind === 'peninsula' ? 2 : 0.5,
    core = [at(link, box.u0 + j, box.v0 + 0.5), at(link, box.u1 - 0.5, box.v0 + 0.5), at(link, box.u1 - 0.5, box.v1 - 0.5), at(link, box.u0 + j, box.v1 - 0.5)];
  if (obstacles.some((P) => core.some((q) => inside(q, P)) || P.some((q) => inside(q, core)) || edgesCross(core, P)))
    problems.push(`${isl.name}: the counter runs into a wall or other cabinets`);
  // each side: sample along it every 3 in (not at the very corners) and take the smallest gap
  const gap = (u0, u1, v0, v1, out) => {
    let best = Infinity;
    const L = Math.hypot(u1 - u0, v1 - v0),
      k = Math.max(2, Math.ceil(L / 3));
    for (let i = 1; i < k; i++) {
      // from a hair inside the edge, so a wall touching the edge is found at 0 rather than missed
      const p = at(link, u0 + ((u1 - u0) * i) / k, v0 + ((v1 - v0) * i) / k),
        q = { x: p.x - out.x * EDGE, y: p.y - out.y * EDGE };
      // an edge already under something (a peninsula's end under the wall counter's overhang) has no clearance there
      if (obstacles.some((P) => inside(p, P))) best = 0;
      else best = Math.min(best, rayHit(q, out, obstacles) - EDGE);
    }
    return best === Infinity ? Infinity : Math.max(0, feetToInches(best));
  };
  const sides = {
    front: gap(box.u0, box.u1, box.v1, box.v1, n),
    back: gap(box.u0, box.u1, box.v0, box.v0, { x: -n.x, y: -n.y }),
    start: gap(box.u0, box.u0, box.v0, box.v1, { x: -dir.x, y: -dir.y }),
    end: gap(box.u1, box.u1, box.v0, box.v1, dir),
  };
  const say = (side, want, what) => {
    const g = sides[side];
    if (g < want - 0.05) problems.push(`${isl.name}: ${r1(g)} in clear ${what}; the guideline is ${want} in`);
  };
  const aisle = isl.cooks === 2 ? ISLAND.twoCookAisle : ISLAND.workAisle;
  say('front', aisle, `in front of its cabinets (the work aisle${isl.cooks === 2 ? ', two cooks' : ''})`);
  if (plan.seats > 0)
    say('back', isl.walkBehind ? ISLAND.behindSeatWalk : ISLAND.behindSeat, isl.walkBehind ? 'behind the seats, where people walk past' : 'behind the seats');
  else say('back', ISLAND.walkway, 'behind it');
  say('end', ISLAND.walkway, 'past its end');
  if (isl.kind === 'peninsula') {
    if (sides.start > 1)
      problems.push(`${isl.name}: its joined end is ${r1(sides.start)} in from the nearest wall or cabinets; a peninsula meets a wall or a run`);
  } else say('start', ISLAND.walkway, 'past its end');
  return { sides, problems };
}
