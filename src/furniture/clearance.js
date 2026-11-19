// @ts-check
// Clearance checks for furniture in the plan: pieces that overlap each other or run into a wall, pieces standing in a door's swing, too little room
// beside and at the foot of a bed, and too little room around a dining table to pull the chairs out.
//
// THE DISTANCES ARE COMMON STARTING VALUES FROM HOUSE-PLANNING GUIDES, NOT A CODE CHECK: about 24 in beside and at the foot of a bed, about 36 in from a
// dining table's edge to a wall or other furniture, a door's swing kept clear. Pieces touching (within 1/2 in) do not count as overlapping.
// Plan feet throughout; furniture sizes come in inches from planFurniture. Pure: plain objects in and out.
import { inchesToFeet } from '../core/scale.js';
import { wallFootprint } from '../core/geometry.js';

export const CLEARANCE = { bedSide: 24, bedFoot: 24, diningEdge: 36 };
const TOUCH = inchesToFeet(0.5);
const SEATS = new Set(['diningChair', 'barStool', 'counterStool', 'bench', 'patioChair']);
const BEDS = new Set(['bed', 'bedTwin', 'bedFull', 'bedKing']);
const TABLES = new Set(['table', 'picnicTable']);

/** @typedef {{x:number,y:number}} P */
/** @param {P[]} poly @param {P} axis */
const project = (poly, axis) => {
  let lo = Infinity,
    hi = -Infinity;
  for (const p of poly) {
    const d = p.x * axis.x + p.y * axis.y;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return [lo, hi];
};
/** how deep two convex polygons overlap (0 when they do not): the smallest overlap of their projections over every edge normal */
export function overlapDepth(/** @type {P[]} */ a, /** @type {P[]} */ b) {
  let depth = Infinity;
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length],
        L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 1e-9) continue;
      const axis = { x: -(q.y - p.y) / L, y: (q.x - p.x) / L };
      const [a0, a1] = project(a, axis),
        [b0, b1] = project(b, axis);
      const o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= 0) return 0;
      if (o < depth) depth = o;
    }
  return depth === Infinity ? 0 : depth;
}

// a rectangle in a piece's own frame (inches, x across, y front to back) turned into plan feet
const frameOf = (piece) => {
  const c = Math.cos((piece.rotation * Math.PI) / 180),
    s = Math.sin((piece.rotation * Math.PI) / 180);
  return (lx, ly) => ({ x: piece.x + inchesToFeet(lx * c - ly * s), y: piece.y + inchesToFeet(lx * s + ly * c) });
};
const rectIn = (at, x0, y0, x1, y1) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];

// the floor a door leaf sweeps: from the face of the wall out by the leaf's width (half the width for a pair of doors)
function swingZone(wall, op, operation) {
  if (op.kind !== 'door' || !['swing', 'double-swing'].includes(operation)) return null;
  const L = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
  if (L < 1e-9) return null;
  const d = { x: (wall.end.x - wall.start.x) / L, y: (wall.end.y - wall.start.y) / L },
    n = { x: -d.y, y: d.x },
    side = op.swing === 'right' ? -1 : 1,
    h = wall.thickness / 2,
    reach = operation === 'double-swing' ? op.width / 2 : op.width;
  const at = (u, v) => ({ x: wall.start.x + d.x * u + n.x * v * side, y: wall.start.y + d.y * u + n.y * v * side });
  return [at(op.offset, h), at(op.offset + op.width, h), at(op.offset + op.width, h + reach), at(op.offset, h + reach)];
}

/**
 * @param {{ furniture: any[], walls?: Record<string, any>, openings?: Record<string, any>, levels?: {id:string}[], openingType?: (t: string) => any }} input
 *   furniture: planFurniture results; walls and openings: the project's; levels: to put pieces with no level on the first one
 * @returns {{ problems: string[], notes: string[] }}
 */
export function furnitureClearances({ furniture, walls = {}, openings = {}, levels = [], openingType = (_t) => null }) {
  const problems = [],
    notes = [];
  const first = levels[0]?.id ?? '';
  const lvl = (id) => id || first;
  const pieces = furniture.filter((f) => f.parts?.length).map((f) => ({ f, poly: f.footprint, lv: lvl(f.piece.levelId), at: frameOf(f.piece) }));
  const wallList = Object.values(walls).filter((w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) > 1e-9);
  const wallPolys = wallList.map((w) => ({ w, poly: wallFootprint(w), lv: lvl(w.level) }));
  const zones = Object.values(openings)
    .map((op) => {
      const w = walls[op.wallId];
      if (!w) return null;
      const operation = openingType(op.type)?.operation ?? (op.kind === 'door' ? 'swing' : 'fixed');
      const poly = swingZone(w, op, operation);
      return poly ? { op, poly, lv: lvl(w.level) } : null;
    })
    .filter(Boolean);
  // 1. overlaps between pieces, and pieces in walls or door swings
  for (let i = 0; i < pieces.length; i++) {
    const A = pieces[i];
    for (let j = i + 1; j < pieces.length; j++) {
      const B = pieces[j];
      if (A.lv === B.lv && overlapDepth(A.poly, B.poly) > TOUCH) problems.push(`${A.f.piece.name} and ${B.f.piece.name} overlap in the plan: move one of them`);
    }
    if (wallPolys.some((W) => W.lv === A.lv && overlapDepth(A.poly, W.poly) > TOUCH))
      problems.push(`${A.f.piece.name} runs into a wall: move it into the room`);
    const z = zones.find((Z) => Z.lv === A.lv && overlapDepth(A.poly, Z.poly) > TOUCH);
    if (z) problems.push(`${A.f.piece.name} stands where a door swings open: move it, or change which way the door swings`);
  }
  // 2. room around beds and dining tables: a strip outside each edge must be free of walls and other furniture (chairs may stand round a table)
  const blocked = (strip, self, lv, ignore = (_p) => false) =>
    wallPolys.some((W) => W.lv === lv && overlapDepth(strip, W.poly) > TOUCH) ||
    pieces.some((P) => P !== self && P.lv === lv && !ignore(P.f.piece) && overlapDepth(strip, P.poly) > TOUCH);
  for (const P of pieces) {
    const t = P.f.piece.template,
      { w, d } = P.f.bounds;
    if (BEDS.has(t)) {
      // the sides from the foot to two thirds of the way up (nightstands stand by the head), and the foot
      const s = CLEARANCE.bedSide,
        f = CLEARANCE.bedFoot,
        up = (d * 2) / 3;
      const sides = [
        ['left side', rectIn(P.at, -s, 0, 0, up)],
        ['right side', rectIn(P.at, w, 0, w + s, up)],
        ['foot', rectIn(P.at, 0, -f, w, 0)],
      ];
      const tight = sides.filter(([, strip]) => blocked(strip, P, P.lv)).map(([n]) => n);
      if (tight.length)
        notes.push(`${P.f.piece.name}: less than about ${s} in of room at the ${tight.join(' and ')} (a common starting value for walking round a bed)`);
    } else if (TABLES.has(t)) {
      const e = CLEARANCE.diningEdge;
      const sides = [
        ['front', rectIn(P.at, 0, -e, w, 0)],
        ['back', rectIn(P.at, 0, d, w, d + e)],
        ['left end', rectIn(P.at, -e, 0, 0, d)],
        ['right end', rectIn(P.at, w, 0, w + e, d)],
      ];
      const tight = sides.filter(([, strip]) => blocked(strip, P, P.lv, (pc) => SEATS.has(pc.template))).map(([n]) => n);
      if (tight.length)
        notes.push(
          `${P.f.piece.name}: less than about ${e} in from the ${tight.join(', ')} to a wall or furniture, so chairs may not pull out (a common starting value)`,
        );
    }
  }
  return { problems, notes };
}
