// @ts-check
// Two-finger gestures on the plan: from the two touch points before and after a move, how much to zoom (the ratio of the distances
// between the fingers), about which point (where the fingers meet now), and how far the view moved (the shift of that meeting point).
// Screen pixels. Pure.

/** @param {{a: {x: number, y: number}, b: {x: number, y: number}}} prev @param {{a: {x: number, y: number}, b: {x: number, y: number}}} next */
export function pinchStep(prev, next) {
  const dist = (t) => Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y),
    mid = (t) => ({ x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 }),
    d0 = dist(prev),
    d1 = dist(next),
    m0 = mid(prev),
    m1 = mid(next);
  // fingers closer than a few pixels give a meaningless ratio: pan only
  const factor = d0 > 8 && d1 > 8 ? d1 / d0 : 1;
  return { factor, at: m1, dx: m1.x - m0.x, dy: m1.y - m0.y };
}
