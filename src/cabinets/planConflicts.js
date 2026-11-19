// @ts-check
// Finds cabinets from different runs that occupy the same floor space.
// Works in plan view for any wall angle, so it covers inside corners, outside corners, facing runs and 3+ wall rooms.
// Plan coordinates: run.link.origin is in feet, run.link.dir is a unit vector, cabinets stand to the left of dir.
// Item sizes (u, width, depth, bottom, top) are inches. Cabinets that only touch are not conflicts.
import { feetToInches } from '../core/scale.js';
export const OVERLAP_TOLERANCE_IN = 0.001;

function plan(run, it) {
  const { origin, dir } = run.link;
  const ox = feetToInches(origin.x),
    oy = feetToInches(origin.y),
    nx = -dir.y,
    ny = dir.x;
  const pt = (u, w) => ({ x: ox + dir.x * u + nx * w, y: oy + dir.y * u + ny * w });
  return {
    pts: [pt(it.u, 0), pt(it.u + it.width, 0), pt(it.u + it.width, it.depth), pt(it.u, it.depth)],
    axes: [
      { x: dir.x, y: dir.y },
      { x: nx, y: ny },
    ],
  };
}

// Depth of overlap along the axis where the two rectangles overlap least; 0 if they do not overlap.
function penetration(a, b, tol) {
  let least = Infinity;
  for (const ax of [...a.axes, ...b.axes]) {
    const pa = a.pts.map((p) => p.x * ax.x + p.y * ax.y),
      pb = b.pts.map((p) => p.x * ax.x + p.y * ax.y);
    const o = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
    if (o <= tol) return 0;
    least = Math.min(least, o);
  }
  return least;
}

function check(run) {
  const l = run?.link;
  if (!l?.origin || !l?.dir || ![l.origin.x, l.origin.y, l.dir.x, l.dir.y].every(Number.isFinite))
    throw new Error(`Run ${run?.id ?? '?'} has no plan link (create runs with createRunsForRoom)`);
  if (Math.abs(Math.hypot(l.dir.x, l.dir.y) - 1) > 1e-6) throw new Error(`Run ${run.id}: link.dir must be a unit vector`);
  for (const it of run.items ?? [])
    if (![it.u, it.width, it.depth, it.bottom, it.top].every(Number.isFinite) || !(it.width > 0) || !(it.depth > 0) || !(it.top > it.bottom))
      throw new Error(`Cabinet ${it.id ?? '?'} in run ${run.id}: invalid size or position`);
}

export function planConflicts(runs, { tolerance = OVERLAP_TOLERANCE_IN } = {}) {
  runs.forEach(check);
  const boxes = runs.map((run) => (run.items ?? []).map((it) => ({ it, ...plan(run, it) })));
  const out = [];
  for (let i = 0; i < runs.length; i++)
    for (let j = i + 1; j < runs.length; j++)
      for (const a of boxes[i])
        for (const b of boxes[j]) {
          if (!(a.it.bottom < b.it.top - tolerance && b.it.bottom < a.it.top - tolerance)) continue;
          const depth = penetration(a, b, tolerance);
          if (depth > 0) out.push({ runA: runs[i].id, itemA: a.it.id, skuA: a.it.sku, runB: runs[j].id, itemB: b.it.id, skuB: b.it.sku, penetrationIn: depth });
        }
  return out;
}

export const describeConflict = (c) =>
  `cabinet ${c.itemA} (${c.skuA}) in ${c.runA} overlaps cabinet ${c.itemB} (${c.skuB}) in ${c.runB} by ${c.penetrationIn.toFixed(2)} in`;
