// @ts-check
// Cabinet doors against what stands in front of them: does a door that opens 90 degrees hit another cabinet, on the same wall (a deeper or taller
// neighbour) or on a wall that meets or faces it? Uses swing.js for the geometry and crossrun.js for the cabinets of the other walls.
// Only cabinets whose door layout is known are checked: a vendor single door (its hand says where the hinge is), a vendor double door, a shop-built
// cabinet with one or two doors. A shop-built single door has no hand, so it counts as a conflict only if neither hinge side would clear.
// Drawer fronts, corner cabinets, appliance cabinets and fillers are not checked. Real doors open past 90 degrees; this is the common case, not a guarantee.
import { swingConflicts } from './swing.js';
import { crossRunObstacles } from './crossrun.js';
import { isShopItem, effectiveDesign } from './shopCutList.js';

// { count, hinge } with hinge 'left' (low u) or 'right' (high u), or null when either would do; or undefined when the doors are not known.
// KraftMaid's R and L are the side seen from the front. Run u grows toward the viewer's left, so R is the low-u side.
export function doorLayout(item) {
  if (item.corner || ['filler', 'panel'].includes(item.type)) return undefined;
  if (isShopItem(item)) {
    const d = effectiveDesign(item);
    return d.doors === 1 || d.doors === 2 ? { count: d.doors, hinge: null } : undefined;
  }
  const name = item.snapshot?.name ?? '',
    hand = item.snapshot?.options?.hand;
  if (/Single Door/i.test(name) && (hand === 'R' || hand === 'L')) return { count: 1, hinge: hand === 'R' ? 'left' : 'right' };
  if (/Double Door/i.test(name)) return { count: 2, hinge: null };
  return undefined;
}

export function doorSwingProblems(runs) {
  const label = new Map(runs.flatMap((r, n) => r.items.map((i) => [i.id, `${i.code ?? i.sku} (wall ${n + 1})`])));
  const problems = [];
  runs.forEach((run) => {
    const layouts = new Map(),
      config = {};
    for (const it of run.items) {
      const l = doorLayout(it);
      if (l) layouts.set(it.id, l);
    }
    if (!layouts.size) return;
    const obstacles = crossRunObstacles(run, runs).map((o) => ({ id: o.id, x0: o.u0, x1: o.u1, y0: o.v0, y1: o.v1, bottom: o.bottom, top: o.top }));
    const hits = (hinges) => {
      for (const [id, l] of layouts) config[id] = { count: l.count, hinge: hinges?.[id] ?? l.hinge ?? 'left' };
      return swingConflicts(
        { ...run, items: run.items.filter((i) => layouts.has(i.id)) },
        obstacles.concat(
          run.items.filter((i) => !layouts.has(i.id)).map((i) => ({ id: i.id, x0: i.u, x1: i.u + i.width, y0: 0, y1: i.depth, bottom: i.bottom, top: i.top })),
        ),
        config,
      ).conflicts;
    };
    const left = hits(Object.fromEntries([...layouts].map(([id]) => [id, 'left']))),
      right = hits(Object.fromEntries([...layouts].map(([id]) => [id, 'right'])));
    const seen = new Set();
    for (const c of hits(null)) {
      const l = layouts.get(c.cabinet);
      if (l.hinge === null && l.count === 1) {
        // either hinge would do: only a problem if both sides are blocked
        const both = (xs) => xs.some((x) => x.cabinet === c.cabinet);
        if (!(both(left) && both(right))) continue;
      }
      const key = `${c.cabinet}|${c.obstacle}`;
      if (seen.has(key)) continue;
      seen.add(key);
      problems.push(`Door of ${label.get(c.cabinet)} swings into ${label.get(c.obstacle) ?? c.obstacle}`);
    }
  });
  return problems;
}

// Clear walking width between two facing runs of floor cabinets: the gap between the fronts of the two where they stand opposite each other.
// Only runs that face each other count (opposite directions), not the walls that meet at a corner; wall cabinets are above the aisle and do not.
// 36 in is a common comfortable minimum for a one-cook kitchen, not a code value.
export const MIN_AISLE = 36;
export function aisleProblems(runs, { minAisle = MIN_AISLE } = {}) {
  const wallNo = new Map(runs.map((r, n) => [r.id, n + 1])),
    byId = new Map(runs.map((r) => [r.id, r])),
    worst = new Map();
  for (const run of runs) {
    const floor = run.items.filter((i) => i.bottom === 0 && i.type !== 'panel');
    if (!floor.length) continue;
    for (const o of crossRunObstacles(run, runs)) {
      const other = byId.get(o.runId);
      if (!(o.bottom === 0) || run.link.dir.x * other.link.dir.x + run.link.dir.y * other.link.dir.y > -0.99) continue; // not a facing wall
      for (const c of floor) {
        if (!(c.u < o.u1 - 1e-9 && o.u0 < c.u + c.width - 1e-9)) continue;
        const aisle = o.v0 - c.depth,
          key = [run.id, o.runId].sort().join('|');
        if (aisle < minAisle - 1e-9 && (!worst.has(key) || aisle < worst.get(key))) worst.set(key, aisle);
      }
    }
  }
  return [...worst].map(([key, aisle]) => {
    const [a, b] = key.split('|');
    return `Aisle between wall ${wallNo.get(a)} and wall ${wallNo.get(b)} is ${Math.max(aisle, 0).toFixed(1)} in clear, ${minAisle} in wanted`;
  });
}
