// @ts-check
// Utilities on the site: water, sewer, storm, gas, electric and communication lines, drawn in the APWA uniform colour code (blue water,
// green sewer and drain, yellow gas, red electric, orange communications) with their letter, size, depth and length, and an easement
// band along a line when one is recorded. Checks: a house, deck or play equipment standing in an easement (easements usually forbid
// structures: read the recorded easement), and a structure built over a line. Plan feet. Pure.
import { overlapDepth } from '../playground/playground.js';

export const UTILITY_KINDS = {
  water: { label: 'Water', letter: 'W', color: '#1d5fa8' },
  sewer: { label: 'Sanitary sewer', letter: 'SS', color: '#2e7d32' },
  storm: { label: 'Storm drain', letter: 'SD', color: '#558b2f' },
  gas: { label: 'Gas', letter: 'G', color: '#c9a000' },
  electric: { label: 'Electric', letter: 'E', color: '#c62828' },
  comm: { label: 'Communications', letter: 'T', color: '#e67e22' },
};

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e6, 1e6), y: num(p?.y, 0, -1e6, 1e6) });

export function normalizeUtility(raw = {}) {
  const kind = UTILITY_KINDS[raw.kind] ? raw.kind : 'water';
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? UTILITY_KINDS[kind].label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    kind,
    size: num(raw.size, 0, 0, 120), // pipe or conduit size, inches
    depth: num(raw.depth, 0, 0, 100), // cover, feet
    easement: num(raw.easement, 0, 0, 200), // total width of the easement band, feet (0: none)
    existing: raw.existing !== false,
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 20, y: 0 })],
  };
}

// a band of half-width h each side of the segment a-b (a rectangle)
const band = (a, b, h) => {
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1,
    nx = (-(b.y - a.y) / L) * h,
    ny = ((b.x - a.x) / L) * h;
  return [
    { x: a.x + nx, y: a.y + ny },
    { x: b.x + nx, y: b.y + ny },
    { x: b.x - nx, y: b.y - ny },
    { x: a.x - nx, y: a.y - ny },
  ];
};

export function planUtility(input) {
  const u = normalizeUtility(input);
  let length = 0;
  const segs = [];
  for (let i = 0; i + 1 < u.points.length; i++) {
    const a = u.points[i],
      b = u.points[i + 1];
    length += Math.hypot(b.x - a.x, b.y - a.y);
    segs.push([a, b]);
  }
  return {
    utility: u,
    length: Math.round(length * 100) / 100,
    // the easement band, one rectangle per segment (convex pieces for the overlap test)
    easementBands: u.easement > 0 ? segs.map(([a, b]) => band(a, b, u.easement / 2)) : [],
    // the line itself as thin bands, to find structures built over it
    lineBands: segs.map(([a, b]) => band(a, b, 0.25)),
    problems: [],
    notes: [],
    ok: true,
  };
}

/**
 * @param {any[]} utilities planUtility results
 * @param {{ name: string, poly: {x:number,y:number}[] }[]} structures convex footprints (walls, decks, play equipment)
 */
export function utilityChecks(utilities, structures) {
  const problems = [];
  for (const U of utilities)
    for (const s of structures) {
      if (U.easementBands.some((b) => overlapDepth(b, s.poly) > 0.01))
        problems.push(
          `${s.name} stands in the ${U.utility.name} easement (${U.utility.easement} ft wide): easements usually forbid structures; read the recorded easement`,
        );
      else if (U.lineBands.some((b) => overlapDepth(b, s.poly) > 0.01))
        problems.push(`${s.name} is built over the ${U.utility.name} line: move it, or plan to move the line with the utility`);
    }
  return problems;
}
