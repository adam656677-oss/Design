// Door swing clearance. Run frame: x = u along the wall, y = distance out from the wall. Doors open 90 degrees.
import { DOOR_GAP, EDGE_REVEAL } from './dimensions.js';
const EPS = 1e-9;
const vOverlap = (a, b) => a.bottom < b.top - EPS && b.bottom < a.top - EPS;

export function doorLeaves(item, cfg = {}) {
  const count = cfg.count ?? (item.width > 24 ? 2 : 1);
  if (count !== 1 && count !== 2) throw new Error('Only one or two doors per cabinet are supported');
  const hinge = cfg.hinge ?? 'left';
  const gap = cfg.gap ?? DOOR_GAP;
  const w = (item.width - 2 * EDGE_REVEAL - (count - 1) * gap) / count;
  if (!(w > 0)) throw new Error(`Cabinet ${item.id} is too narrow for its doors`);
  const left = item.u + EDGE_REVEAL,
    right = item.u + item.width - EDGE_REVEAL;
  const leaves =
    count === 2
      ? [
          { cx: left, cy: item.depth, r: w, quadrant: '+x' },
          { cx: right, cy: item.depth, r: w, quadrant: '-x' },
        ]
      : hinge === 'right'
        ? [{ cx: right, cy: item.depth, r: w, quadrant: '-x' }]
        : [{ cx: left, cy: item.depth, r: w, quadrant: '+x' }];
  return { count, hinge: count === 2 ? 'both' : hinge, assumed: cfg.count === undefined || (count === 1 && cfg.hinge === undefined), leaves };
}

export function sectorHitsRect(s, r) {
  let x0 = r.x0,
    x1 = r.x1;
  const y0 = Math.max(r.y0, s.cy),
    y1 = r.y1;
  if (s.quadrant === '+x') x0 = Math.max(x0, s.cx);
  else x1 = Math.min(x1, s.cx);
  if (x0 >= x1 - EPS || y0 >= y1 - EPS) return false;
  const nx = Math.min(Math.max(s.cx, x0), x1),
    ny = Math.min(Math.max(s.cy, y0), y1);
  return Math.hypot(nx - s.cx, ny - s.cy) < s.r - EPS;
}

// Cabinets of a perpendicular run B at the start corner of run A (same frame as corners.js).
export function perpendicularObstacles(runB) {
  return runB.items.map((b) => ({ id: b.id, x0: 0, x1: b.depth, y0: b.u, y1: b.u + b.width, bottom: b.bottom, top: b.top }));
}
// Cabinets of a run facing run A across `gap` inches between the two walls; mirror = measured from the other end.
export function oppositeObstacles(runOpp, gap, { mirror = true, lengthIn } = {}) {
  const L = lengthIn ?? runOpp.lengthIn;
  return runOpp.items.map((o) => {
    const x0 = mirror ? L - (o.u + o.width) : o.u;
    return { id: o.id, x0, x1: x0 + o.width, y0: gap - o.depth, y1: gap, bottom: o.bottom, top: o.top };
  });
}

export function swingConflicts(run, obstacles = [], doorConfig = {}) {
  const sameRun = run.items.map((i) => ({ id: i.id, x0: i.u, x1: i.u + i.width, y0: 0, y1: i.depth, bottom: i.bottom, top: i.top }));
  const out = [],
    assumptions = [];
  for (const it of run.items) {
    if (it.noDoors || it.type === 'filler' || it.type === 'panel') continue;
    const cfg = doorConfig[it.id] ?? {};
    if (cfg.count === 0) continue;
    const d = doorLeaves(it, cfg);
    if (d.assumed) assumptions.push(it.id);
    for (const ob of [...sameRun.filter((o) => o.id !== it.id), ...obstacles]) {
      if (!vOverlap(it, ob)) continue;
      d.leaves.forEach((leaf, k) => {
        if (sectorHitsRect(leaf, ob)) out.push({ cabinet: it.id, leaf: k + 1, obstacle: ob.id });
      });
    }
  }
  return { conflicts: out, assumedDoorLayouts: assumptions };
}

// Clear walking width between two facing runs; limits are editable defaults, not code values.
export function aisleCheck(depthA, depthB, gap, { minAisle = 36 } = {}) {
  const aisle = gap - depthA - depthB;
  return { aisleIn: aisle, ok: aisle >= minAisle - EPS, minAisle };
}
