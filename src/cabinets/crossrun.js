// @ts-check
// Cabinets on other walls as obstacles, seen from one run's own frame (u along the wall, v out from it, inches).
// Used so a cabinet placed or dragged next to a corner stops short of the cabinets that already stand on the neighbouring wall.
// Needs runs made by createRunsForRoom (run.link). Plan coordinates are feet, cabinet sizes inches.
import { feetToInches, inchesToFeet } from '../core/scale.js';

const EPS = 1e-9,
  TIE = 1e-3; // TIE: corners shared by two runs match to a thousandth of a foot
const vOverlap = (a, b) => a.bottom < b.top - EPS && b.bottom < a.top - EPS;
const span = (a0, a1, b0, b1) => a0 < b1 - EPS && b0 < a1 - EPS;

// Every cabinet of the other runs that stands in front of `run`'s wall, as a box in run's frame.
export function crossRunObstacles(run, runs) {
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x },
    out = [];
  for (const other of runs) {
    if (other.id === run.id) continue;
    for (const it of other.items) {
      const o = other.link.origin,
        d = other.link.dir,
        on = { x: -d.y, y: d.x };
      const pts = [
        [it.u, 0],
        [it.u + it.width, 0],
        [it.u + it.width, it.depth],
        [it.u, it.depth],
      ].map(([u, w]) => ({
        x: feetToInches(o.x) + d.x * u + on.x * w,
        y: feetToInches(o.y) + d.y * u + on.y * w,
      }));
      const rel = pts.map((p) => ({
        u: (p.x - feetToInches(origin.x)) * dir.x + (p.y - feetToInches(origin.y)) * dir.y,
        v: (p.x - feetToInches(origin.x)) * n.x + (p.y - feetToInches(origin.y)) * n.y,
      }));
      const box = {
        id: it.id,
        sku: it.code ?? it.sku,
        runId: other.id,
        u0: Math.min(...rel.map((r) => r.u)),
        u1: Math.max(...rel.map((r) => r.u)),
        v0: Math.min(...rel.map((r) => r.v)),
        v1: Math.max(...rel.map((r) => r.v)),
        bottom: it.bottom,
        top: it.top,
      };
      if (box.v1 > TIE) out.push(box); // anything wholly behind this wall belongs to another room
    }
  }
  return out;
}

// The obstacle a cabinet at `item.u` would run into, or null. Touching edges are not a collision.
export const blockedBy = (obstacles, item) =>
  obstacles.find((o) => vOverlap(item, o) && span(item.u, item.u + item.width, o.u0, o.u1) && span(0, item.depth, o.v0, o.v1)) ?? null;

// Smallest u >= from where the cabinet is not blocked (it may run past the end of the wall: the caller checks the fit).
export function freeStart(obstacles, item, from = 0) {
  let u = from;
  for (let guard = 0; guard <= obstacles.length; guard++) {
    const hit = blockedBy(obstacles, { ...item, u });
    if (!hit) return u;
    u = hit.u1;
  }
  return u;
}

// Largest u <= to where the cabinet is not blocked (may go below 0: the caller checks the fit).
export function freeEnd(obstacles, item, to) {
  let u = to;
  for (let guard = 0; guard <= obstacles.length; guard++) {
    const hit = blockedBy(obstacles, { ...item, u });
    if (!hit) return u;
    u = hit.u0 - item.width;
  }
  return u;
}

// The run on the far side of the corner at the `which` ('start' | 'end') of `run`, and which of its ends that corner is.
export function cornerNeighbour(runs, run, which) {
  const { origin, dir } = run.link,
    L = inchesToFeet(run.lengthIn);
  const at = which === 'start' ? origin : { x: origin.x + dir.x * L, y: origin.y + dir.y * L };
  for (const other of runs) {
    if (other.id === run.id) continue;
    const o = other.link.origin,
      d = other.link.dir,
      oL = inchesToFeet(other.lengthIn);
    if (Math.hypot(o.x - at.x, o.y - at.y) < TIE) return { run: other, end: 'start' };
    if (Math.hypot(o.x + d.x * oL - at.x, o.y + d.y * oL - at.y) < TIE) return { run: other, end: 'end' };
  }
  return null;
}

// Cabinets of neighbouring walls that touch this wall's plane, as items of this run (clipped to the wall), so gap analysis
// does not count the space a corner cabinet on the next wall already fills. Facing runs across the room are not included.
export function gapItems(run, runs) {
  return crossRunObstacles(run, runs)
    .filter((o) => o.v0 <= 0.5 && o.u1 > 0 && o.u0 < run.lengthIn)
    .map((o) => {
      const u0 = Math.max(0, o.u0),
        u1 = Math.min(run.lengthIn, o.u1);
      return { id: o.id, sku: o.sku, u: u0, width: u1 - u0, depth: o.v1, bottom: o.bottom, top: o.top, virtual: true };
    });
}

// Which end of the run a cabinet is flush against ('start' | 'end'), or null if it is in the middle.
export function cornerEndOf(run, item, tol = 0.01) {
  if (item.u <= tol) return 'start';
  if (item.u + item.width >= run.lengthIn - tol) return 'end';
  return null;
}
