// Snapping and checking while a cabinet is dragged along a wall (inches, in the run's own u coordinate). No DOM.
import { nearestRun } from '../src/cabinets/link.js';
import { blockedBy } from '../src/cabinets/crossrun.js';

const EPS = 1e-9;
const vOverlap = (a, b) => a.bottom < b.top - EPS && b.bottom < a.top - EPS;
const hOverlap = (u0, u1, v0, v1) => u0 < v1 - EPS && v0 < u1 - EPS;
const round16 = (x) => Math.round(x * 16) / 16;

// Where `item` would land if its left edge were at desiredU: snapped to the run ends and to the edges of neighbours and openings
// that share its height range (a wall cabinet ignores base cabinets and the other way round), then checked.
// obstacles: cabinets on other walls in this run's frame (crossRunObstacles), so a drop next to a corner stops at the corner cabinet.
export function snapMove(run, item, desiredU, { tolerance = 2, obstacles = [] } = {}) {
  const w = item.width,
    others = run.items.filter((o) => o.id !== item.id && vOverlap(item, o));
  const ops = (run.openings ?? []).filter((o) => vOverlap(item, o));
  const cands = [
    { u: 0, snap: 'start' },
    { u: run.lengthIn - w, snap: 'end' },
  ];
  for (const o of others) cands.push({ u: o.u + o.width, snap: 'neighbour' }, { u: o.u - w, snap: 'neighbour' });
  for (const o of ops) cands.push({ u: o.u + o.width, snap: 'opening' }, { u: o.u - w, snap: 'opening' });
  const cross = obstacles.filter((o) => o.id !== item.id && vOverlap(item, o) && o.v0 < item.depth - EPS);
  for (const o of cross) cands.push({ u: o.u1, snap: 'neighbour' }, { u: o.u0 - w, snap: 'neighbour' });
  let best = null;
  for (const c of cands) {
    const d = Math.abs(c.u - desiredU);
    if (d <= tolerance + EPS && (!best || d < best.d - EPS)) best = { ...c, d };
  }
  const u = best ? best.u : round16(desiredU),
    snap = best ? best.snap : 'none';
  let reason = null;
  if (u < -EPS || u + w > run.lengthIn + EPS) reason = `does not fit within the ${run.lengthIn.toFixed(1)}" wall`;
  else {
    const hit = others.find((o) => hOverlap(u, u + w, o.u, o.u + o.width));
    const opening = ops.find((o) => hOverlap(u, u + w, o.u, o.u + o.width));
    const other = blockedBy(
      obstacles.filter((o) => o.id !== item.id),
      { ...item, u },
    );
    if (hit) reason = `overlaps ${hit.code ?? hit.sku}`;
    else if (opening) reason = 'collides with an opening';
    else if (other) reason = `overlaps ${other.sku} on another wall`;
  }
  return { u, snap, valid: reason === null, reason };
}

// Which run a dragged cabinet belongs to for the pointer position (feet): stays on its own wall unless the pointer is clearly
// closer to another wall, and not at all if the pointer is far from every wall.
export function chooseTarget(runs, sourceRunId, point, { maxDistance = 2.5, margin = 0.5 } = {}) {
  const any = nearestRun(runs, point);
  const own = nearestRun(
    runs.filter((r) => r.id === sourceRunId),
    point,
  );
  if (!any || !own) return own ?? any;
  if (any.runId !== sourceRunId && any.distance <= maxDistance && any.distance < own.distance - margin) return any;
  return own;
}

// First position along the wall (from the left) where `item` fits: clear of the other cabinets, openings, cabinets on other walls and the
// ends of the wall. Candidates are the places things end, so a hole left in the middle is used before the space after the last cabinet.
// Returns null when there is no room. item: { width, depth, bottom, top }.
export function firstFit(run, item, obstacles = []) {
  const probe = { id: '(new)', ...item };
  const level = (o) => vOverlap(probe, o);
  const cands = [
    0,
    ...run.items.filter(level).map((o) => o.u + o.width),
    ...(run.openings ?? []).filter(level).map((o) => o.u + o.width),
    ...obstacles.filter(level).map((o) => o.u1),
  ];
  for (const u of [...new Set(cands.map((c) => Math.max(0, c)))].sort((a, b) => a - b)) {
    if (u + item.width > run.lengthIn + EPS) break;
    if (snapMove(run, probe, u, { tolerance: 0, obstacles }).valid) return round16(u) === u ? u : u;
  }
  return null;
}
