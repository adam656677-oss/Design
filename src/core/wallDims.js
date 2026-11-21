// @ts-check
// Distances from a selected wall to the walls beside it (Chief Architect's "temporary dimensions"): the nearest parallel wall on each side,
// on the same level, that overlaps it along its length. Measured face to face (the gap between the wall surfaces), which is what a builder
// lays out; the centre-to-centre distance is reported too. Plan feet. Pure.

const EPS = 1e-6;

/**
 * @param {Record<string, any>} walls the project's walls
 * @param {string} id the selected wall
 * @returns {{ side: 'left'|'right', otherId: string, face: number, centre: number, a: {x:number,y:number}, b: {x:number,y:number} }[]}
 *   side: which side of the wall (looking from its start to its end); a: on the selected wall's face, b: on the other wall's face
 */
export function wallNeighbourDistances(walls, id) {
  const w = walls[id];
  if (!w) return [];
  const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  if (L < EPS) return [];
  const d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L },
    n = { x: -d.y, y: d.x };
  const along = (p) => (p.x - w.start.x) * d.x + (p.y - w.start.y) * d.y,
    across = (p) => (p.x - w.start.x) * n.x + (p.y - w.start.y) * n.y;
  const best = { left: null, right: null };
  for (const o of Object.values(walls)) {
    if (o.id === id || (o.level ?? null) !== (w.level ?? null)) continue;
    const ol = Math.hypot(o.end.x - o.start.x, o.end.y - o.start.y);
    if (ol < EPS) continue;
    // parallel (either direction) and not on the same line
    if (Math.abs(((o.end.x - o.start.x) / ol) * d.y - ((o.end.y - o.start.y) / ol) * d.x) > 1e-6) continue;
    const centre = across(o.start);
    if (Math.abs(centre) < EPS) continue;
    const lo = Math.max(0, Math.min(along(o.start), along(o.end))),
      hi = Math.min(L, Math.max(along(o.start), along(o.end)));
    if (hi - lo < 0.01) continue; // they must face each other somewhere along the wall
    const side = centre > 0 ? 'left' : 'right',
      face = Math.abs(centre) - (w.thickness + o.thickness) / 2;
    if (best[side] && best[side].abs <= Math.abs(centre)) continue;
    const u = (lo + hi) / 2,
      sgn = centre > 0 ? 1 : -1,
      a = { x: w.start.x + d.x * u + n.x * sgn * (w.thickness / 2), y: w.start.y + d.y * u + n.y * sgn * (w.thickness / 2) },
      b = { x: a.x + n.x * sgn * face, y: a.y + n.y * sgn * face };
    best[side] = { side, otherId: o.id, face, centre: Math.abs(centre), a, b, abs: Math.abs(centre) };
  }
  return /** @type {any[]} */ ([best.left, best.right].filter(Boolean).map(({ abs, ...r }) => r));
}

// How far to move the wall along its own left-hand normal so that the face-to-face distance on `side` becomes `want` feet
export const moveForDistance = (side, face, want) => (side === 'left' ? face - want : want - face);
