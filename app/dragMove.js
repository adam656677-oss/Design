// Snapping and checking while a cabinet is dragged along a wall (inches, in the run's own u coordinate). No DOM.
import { nearestRun } from '../src/cabinets/link.js';

const EPS = 1e-9;
const vOverlap = (a, b) => a.bottom < b.top - EPS && b.bottom < a.top - EPS;
const hOverlap = (u0, u1, v0, v1) => u0 < v1 - EPS && v0 < u1 - EPS;
const round16 = (x) => Math.round(x * 16) / 16;

// Where `item` would land if its left edge were at desiredU: snapped to the run ends and to the edges of neighbours and openings
// that share its height range (a wall cabinet ignores base cabinets and the other way round), then checked.
export function snapMove(run, item, desiredU, { tolerance = 2 } = {}) {
  const w = item.width, others = run.items.filter((o) => o.id !== item.id && vOverlap(item, o));
  const ops = (run.openings ?? []).filter((o) => vOverlap(item, o));
  const cands = [{ u: 0, snap: 'start' }, { u: run.lengthIn - w, snap: 'end' }];
  for (const o of others) cands.push({ u: o.u + o.width, snap: 'neighbour' }, { u: o.u - w, snap: 'neighbour' });
  for (const o of ops) cands.push({ u: o.u + o.width, snap: 'opening' }, { u: o.u - w, snap: 'opening' });
  let best = null;
  for (const c of cands) {
    const d = Math.abs(c.u - desiredU);
    if (d <= tolerance + EPS && (!best || d < best.d - EPS)) best = { ...c, d };
  }
  const u = best ? best.u : round16(desiredU), snap = best ? best.snap : 'none';
  let reason = null;
  if (u < -EPS || u + w > run.lengthIn + EPS) reason = `does not fit within the ${run.lengthIn.toFixed(1)}" wall`;
  else {
    const hit = others.find((o) => hOverlap(u, u + w, o.u, o.u + o.width));
    const opening = ops.find((o) => hOverlap(u, u + w, o.u, o.u + o.width));
    if (hit) reason = `overlaps ${hit.sku}`; else if (opening) reason = 'collides with an opening';
  }
  return { u, snap, valid: reason === null, reason };
}

// Which run a dragged cabinet belongs to for the pointer position (feet): stays on its own wall unless the pointer is clearly
// closer to another wall, and not at all if the pointer is far from every wall.
export function chooseTarget(runs, sourceRunId, point, { maxDistance = 2.5, margin = 0.5 } = {}) {
  const any = nearestRun(runs, point);
  const own = nearestRun(runs.filter((r) => r.id === sourceRunId), point);
  if (!any || !own) return own ?? any;
  if (any.runId !== sourceRunId && any.distance <= maxDistance && any.distance < own.distance - margin) return any;
  return own;
}
