// @ts-check
// Inside-corner coordination between two runs. Plan frame: the corner is the origin;
// run A lies along +x, run B along +y, and both project into the room (cabinet depth).
// cornerConflicts is the 90 degree inside-corner special case of planConflicts.js (the general check, any angle,
// uses run.link). test/corners-vs-plan.test.js checks that the two agree. cornerStartOffset has no equivalent there.
const EPS = 1e-9;

const rectA = (a) => ({ x0: a.u, x1: a.u + a.width, y0: 0, y1: a.depth });
const rectB = (b) => ({ x0: 0, x1: b.depth, y0: b.u, y1: b.u + b.width });
const hit = (p, q) => p.x0 < q.x1 - EPS && q.x0 < p.x1 - EPS && p.y0 < q.y1 - EPS && q.y0 < p.y1 - EPS;
const vertical = (a, b) => a.bottom < b.top - EPS && b.bottom < a.top - EPS;

// Every pair of cabinets (one from each run) that occupy the same space at the corner.
export function cornerConflicts(runA, runB) {
  const out = [];
  for (const a of runA.items)
    for (const b of runB.items) if (vertical(a, b) && hit(rectA(a), rectB(b))) out.push({ a: a.id, b: b.id, skuA: a.sku, skuB: b.sku });
  return out;
}

// Smallest u at which run B may start a cabinet of depth `depthB` (in the given layer) without hitting run A.
export function cornerStartOffset(runA, depthB, { bottom = 0, top = 34.5 } = {}) {
  let offset = 0;
  for (const a of runA.items) {
    if (!vertical(a, { bottom, top })) continue;
    if (a.u < depthB - EPS) offset = Math.max(offset, a.depth);
  }
  return offset;
}
