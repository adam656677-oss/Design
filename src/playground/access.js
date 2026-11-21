// @ts-check
// Accessibility of a play area: how many play components must be on an accessible route, the route itself and the ground under it.
//
// SOURCE: 2010 ADA Standards for Accessible Design, sections 206.2.17, 240 and 1008, as set out in the U.S. Access Board's guide
// "Chapter 10: Play Areas":
//   - at least one of each type of ground-level play component in the play area on an accessible route
//   - elevated play components: at least 50 percent on an accessible route; with fewer than 20 elevated components a transfer system may
//     connect them; with 20 or more, ramps must connect at least 25 percent and transfer systems may connect no more than 25 percent
//   - ground-level components required on the route, by the number of elevated components (Table 240.2.1.2):
//       1: none; 2-4: 1 component of 1 type; 5-7: 2 of 2; 8-10: 3 of 3; 11-13: 4 of 3; 14-16: 5 of 3; 17-19: 6 of 3; 20-22: 7 of 4;
//       more than 25: 8 plus 1 for each 3 over 25 (or part of 3), of 5 types.
//     The row for 23 to 25 was not in the copy of the table read for this module: the check says so instead of guessing it.
//   - accessible routes in the play area: 60 in clear width (44 in for play areas under 1,000 sq ft; it may narrow to 36 in for 60 in of
//     length), ground-level routes no steeper than 1:16
//   - ramps within play structures: 1:12 at most, 12 in rise per run at most, 36 in clear width
//   - the ground surface of the route must meet ASTM F1951 (and ASTM F1292 inside a use zone)
// Not modelled: route slopes (they need the grading), the narrowing to 36 in, transfer system details, soft contained play structures.
// Plan feet. Pure.
import { pointInPolygon } from './playground.js';

export const GROUND_TYPES = {
  swing: 'Swinging',
  spinning: 'Spinning',
  rocking: 'Rocking',
  climbing: 'Climbing',
  sliding: 'Sliding',
  social: 'Social and imaginative',
  sensory: 'Sensory',
  fitness: 'Fitness',
};

// Table 240.2.1.2: [from, to, components, types]; null where the source copy had no row
const TABLE = [
  [1, 1, 0, 0],
  [2, 4, 1, 1],
  [5, 7, 2, 2],
  [8, 10, 3, 3],
  [11, 13, 4, 3],
  [14, 16, 5, 3],
  [17, 19, 6, 3],
  [20, 22, 7, 4],
];
export function groundRequired(elevated) {
  if (elevated <= 0) return { components: 0, types: 0 };
  for (const [a, b, c, t] of TABLE) if (elevated >= a && elevated <= b) return { components: c, types: t };
  if (elevated > 25) return { components: 8 + Math.ceil((elevated - 25) / 3), types: 5 };
  return null; // 23 to 25: confirm from Table 240.2.1.2
}

const segDist = (p, a, b) => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    L2 = dx * dx + dy * dy,
    t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
// is a piece reached by the route: the route's centre line comes within reach (half the route width plus 1 ft) of its footprint
function reaches(route, footprint) {
  const reach = route.width / 24 + 1,
    P = route.points;
  for (let i = 0; i + 1 < P.length; i++) {
    for (const q of footprint) if (segDist(q, P[i], P[i + 1]) <= reach) return true;
    if (pointInPolygon(P[i], footprint)) return true;
  }
  // a route edge crossing the footprint between its corners
  for (let i = 0; i + 1 < P.length; i++)
    for (let k = 0; k <= 10; k++) {
      const q = { x: P[i].x + ((P[i + 1].x - P[i].x) * k) / 10, y: P[i].y + ((P[i + 1].y - P[i].y) * k) / 10 };
      if (pointInPolygon(q, footprint)) return true;
    }
  return false;
}

/**
 * @param {{ play: any[], surfacing?: any[], routes?: any[] }} input planPlay results (piece.elevated, piece.elevatedRamp, piece.elevatedTransfer,
 *   piece.groundType), planSurfacing results, accessible routes { name, width (in), points }
 */
export function accessibilityChecks({ play, surfacing = [], routes = [] }) {
  const problems = [],
    notes = [],
    facts = {};
  if (!play.length) return { problems, notes, facts };
  const elevated = play.reduce((n, P) => n + (P.piece.elevated || 0), 0),
    ramp = play.reduce((n, P) => n + Math.min(P.piece.elevated || 0, P.piece.elevatedRamp || 0), 0),
    transfer = play.reduce((n, P) => n + Math.min(Math.max(0, (P.piece.elevated || 0) - (P.piece.elevatedRamp || 0)), P.piece.elevatedTransfer || 0), 0);
  const ground = play.filter((P) => P.piece.groundType);
  const onRoute = (P) => routes.some((r) => reaches(r, P.footprint));
  const groundOn = ground.filter(onRoute);
  const typesHere = new Set(ground.map((P) => P.piece.groundType)),
    typesOn = new Set(groundOn.map((P) => P.piece.groundType));
  Object.assign(facts, { elevated, ramp, transfer, ground: ground.length, groundOnRoute: groundOn.length, types: typesHere.size, typesOnRoute: typesOn.size });

  if (!routes.length) problems.push('There is no accessible route in the play area (Accessible route): at least one is required (ADA 206.2.17)');
  // one of each ground-level type
  for (const t of typesHere)
    if (!typesOn.has(t))
      problems.push(
        `No ${GROUND_TYPES[t].toLowerCase()} ground-level play component is on an accessible route; at least one of each type is required (ADA 240.2.1.1)`,
      );
  // ground-level components by the number of elevated ones
  if (elevated > 0) {
    const need = groundRequired(elevated);
    if (!need) notes.push(`${elevated} elevated play components: confirm the ground-level count for 23 to 25 in ADA Table 240.2.1.2`);
    else {
      if (groundOn.length < need.components)
        problems.push(
          `${elevated} elevated play components need at least ${need.components} ground-level components on an accessible route; ${groundOn.length} are (ADA Table 240.2.1.2)`,
        );
      if (typesOn.size < need.types)
        problems.push(
          `${elevated} elevated play components need at least ${need.types} different types of ground-level component on an accessible route; ${typesOn.size} are (ADA Table 240.2.1.2)`,
        );
    }
    // elevated components on a route
    const reached = ramp + transfer;
    if (reached * 2 < elevated)
      problems.push(`Only ${reached} of ${elevated} elevated play components are reached by a ramp or transfer system; at least half must be (ADA 240.2.2)`);
    if (elevated >= 20) {
      if (ramp * 4 < elevated)
        problems.push(`With ${elevated} elevated play components, ramps must reach at least a quarter of them; they reach ${ramp} (ADA 1008.2.1)`);
      if (transfer * 4 > elevated)
        notes.push(`With 20 or more elevated play components, transfer systems may count for no more than a quarter of them (ADA 1008.2.1)`);
    }
  }
  // the route: width and surface
  const playArea = surfacing.reduce((a, s) => a + s.area, 0),
    minWidth = playArea > 0 && playArea < 1000 ? 44 : 60;
  for (const r of routes) {
    if (r.width < minWidth)
      problems.push(
        `${r.name} is ${r.width} in wide; accessible routes in a play area need ${minWidth} in${minWidth === 44 ? ' (play area under 1,000 sq ft)' : ''} (ADA 1008.2.4)`,
      );
    const P = r.points;
    const samples = [];
    for (let i = 0; i + 1 < P.length; i++)
      for (let k = 0; k <= 4; k++) samples.push({ x: P[i].x + ((P[i + 1].x - P[i].x) * k) / 4, y: P[i].y + ((P[i + 1].y - P[i].y) * k) / 4 });
    const bad = new Set();
    for (const q of samples) for (const s of surfacing) if (pointInPolygon(q, s.surfacing.points) && !s.accessible) bad.add(s.surfacing.name);
    for (const n of bad) problems.push(`${r.name} crosses ${n}, which is not marked as meeting ASTM F1951 for an accessible surface (ADA 1008.2.6)`);
  }
  notes.push('Accessibility follows the 2010 ADA Standards (240 and 1008) as set out in the Access Board guide; route slopes are not checked yet.');
  return { problems, notes, facts };
}

export function normalizeRoute(raw = {}) {
  const pt = (p) => ({ x: Number.isFinite(Number(p?.x)) ? Number(p.x) : 0, y: Number.isFinite(Number(p?.y)) ? Number(p.y) : 0 });
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  const w = Number(raw.width);
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Accessible route').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    width: Number.isFinite(w) && w > 0 ? Math.min(240, w) : 60,
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 10, y: 0 })],
  };
}
export function planRoute(input) {
  const r = normalizeRoute(input);
  let length = 0;
  for (let i = 0; i + 1 < r.points.length; i++) length += Math.hypot(r.points[i + 1].x - r.points[i].x, r.points[i + 1].y - r.points[i].y);
  return { route: r, length: Math.round(length * 100) / 100, problems: [], notes: [], ok: true };
}
