// @ts-check
// A first draft of a kitchen: pick the walls of one room for a one-wall, galley, L or U kitchen, put the sink under the widest window, the dishwasher beside
// it, the range on another stretch of counter and the refrigerator at an end, then fill what is left with base cabinets and, above, wall cabinets.
// It works with whatever catalog is loaded: for each width it takes a base (or wall) cabinet that is offered in that width.
//
// THIS IS A STARTING LAYOUT, NOT A DESIGN: the appliance sizes (sink base 36 in, range 30 in, dishwasher 24 in, refrigerator 36 in), the 24 in left free in
// an inside corner (add a corner cabinet there yourself), and the rule that a base cabinet must not stand under a window sill lower than 36 in are common
// starting values. Inches along a run (u from the run's start), as the runs use. Pure: the runs and the catalog come in; a list of placements comes out.

import { inchesToFeet } from '../core/scale.js';

export const KITCHEN = {
  sink: 36,
  range: 30,
  dishwasher: 24,
  fridge: 36,
  cornerClear: 24,
  baseTop: 34.5,
  wallBottom: 54,
  counterHeight: 36,
  minUpper: 9,
  upperHeight: 30,
};
const EPS = 1e-6;

/** @typedef {{a:number,b:number}} Span */
/** @param {Span[]} spans @param {number} a @param {number} b */
const cut = (spans, a, b) =>
  spans.flatMap((s) => (b <= s.a + EPS || a >= s.b - EPS ? [s] : [...(a > s.a + EPS ? [{ a: s.a, b: a }] : []), ...(b < s.b - EPS ? [{ a: b, b: s.b }] : [])]));
const len = (s) => s.b - s.a;
const endPoint = (run) => ({
  x: run.link.origin.x + run.link.dir.x * inchesToFeet(run.lengthIn),
  y: run.link.origin.y + run.link.dir.y * inchesToFeet(run.lengthIn),
});
const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1.5;

// which runs make up the kitchen: the longest one, then the ones the layout asks for
export function kitchenRuns(roomRuns, layout) {
  const runs = roomRuns.filter((r) => r.lengthIn >= 48).sort((p, q) => q.lengthIn - p.lengthIn);
  if (!runs.length) return [];
  const main = runs[0],
    m0 = main.link.origin,
    m1 = endPoint(main);
  const touches = (r) => {
    const r0 = r.link.origin,
      r1 = endPoint(r);
    return near(r0, m0) || near(r0, m1) || near(r1, m0) || near(r1, m1);
  };
  const dot = (r) => r.link.dir.x * main.link.dir.x + r.link.dir.y * main.link.dir.y;
  if (layout === 'galley') {
    const opp = runs.find((r) => r !== main && dot(r) < -0.9);
    return opp ? [main, opp] : [main];
  }
  const adj = runs.filter((r) => r !== main && touches(r) && Math.abs(dot(r)) < 0.1);
  if (layout === 'L') return [main, ...adj.slice(0, 1)];
  if (layout === 'U') return [main, ...adj.slice(0, 2)];
  return [main];
}

// the room a cabinet needs left free at an inside corner shared with another kitchen run
function cornerReserves(run, others, clear) {
  const s = run.link.origin,
    e = endPoint(run),
    out = [];
  for (const o of others) {
    const o0 = o.link.origin,
      o1 = endPoint(o);
    if (near(s, o0) || near(s, o1)) out.push({ a: 0, b: clear });
    if (near(e, o0) || near(e, o1)) out.push({ a: run.lengthIn - clear, b: run.lengthIn });
  }
  return out;
}

/**
 * @param {object} p
 * @param {any[]} p.runs the kitchen's runs, main first (kitchenRuns)
 * @param {{ products: any[] }} p.catalog
 * @param {(spec:any)=>number[]} p.dimValues the widths, heights or depths a dimension spec allows
 * @param {{ sink?: boolean, dishwasher?: boolean, range?: boolean, fridge?: boolean, uppers?: boolean }} [p.choose]
 */
export function planKitchen({ runs, catalog, dimValues, choose = {} }) {
  const want = { sink: true, dishwasher: true, range: true, fridge: true, uppers: true, ...choose };
  const notes = [],
    cabinets = [],
    appliances = [];
  if (!runs.length) return { cabinets, appliances, notes: ['No wall in this room is long enough for a kitchen (48 in or more)'] };
  const active = catalog.products.filter((p) => p.status !== 'discontinued' && !p.corner && !p.appliance);
  const plain = (p) =>
    !p.sink && !/top hinge|microwave|hood|glass|blind|corner|filler|valance|wine|open|tray|drawer only|vanity|mirror|lift|linen|angle|easy reach/i.test(p.name);
  const widthsOf = (p) => dimValues(p.dims.width);
  const onlyPlain = (list) => (list.some(plain) ? list.filter(plain) : list);
  const bases = active.filter((p) => p.type === 'base' && !p.sink),
    walls = onlyPlain(active.filter((p) => p.type === 'wall')),
    sinks = active.filter((p) => p.type === 'base' && p.sink);
  // wall cabinets about 30 in high (the height nearest that the product offers), not the smallest size a catalog starts with
  const heightFor = (sku) => {
    const p = catalog.products.find((x) => x.sku === sku),
      hs = p ? dimValues(p.dims.height) : [];
    return hs.length ? hs.reduce((m, x) => (Math.abs(x - KITCHEN.upperHeight) < Math.abs(m - KITCHEN.upperHeight) ? x : m)) : undefined;
  };
  // the product to use for a width: a plain one first (a single or double door), anything else that offers the width after that
  const pick = (list, w) => list.filter((p) => widthsOf(p).some((x) => Math.abs(x - w) < EPS)).sort((p, q) => Number(plain(q)) - Number(plain(p)))[0] ?? null;
  const allWidths = (list) => [...new Set(list.flatMap(widthsOf))].sort((x, y) => y - x);
  const baseW = allWidths(bases),
    wallW = allWidths(walls);
  if (!baseW.length) return { cabinets, appliances, notes: ['This catalog has no base cabinets to lay out'] };

  // what stands where on each run: open spans for base cabinets (doors and low windows cut them) and for wall cabinets (any opening that reaches up there)
  const base = new Map(),
    upper = new Map();
  for (const r of runs) {
    let b = [{ a: 0, b: r.lengthIn }],
      u = [{ a: 0, b: r.lengthIn }];
    for (const op of r.openings ?? []) {
      if (op.bottom < KITCHEN.counterHeight - EPS) b = cut(b, op.u, op.u + op.width);
      if (op.top > KITCHEN.wallBottom + EPS) u = cut(u, op.u, op.u + op.width);
    }
    for (const c of cornerReserves(
      r,
      runs.filter((o) => o !== r),
      KITCHEN.cornerClear,
    )) {
      b = cut(b, c.a, c.b);
      u = cut(u, c.a, c.b);
    }
    base.set(r, b);
    upper.set(r, u);
  }
  const take = (r, a, w, map = base) => map.set(r, cut(map.get(r), a, a + w));
  const fits = (r, a, w) => base.get(r).some((s) => a >= s.a - EPS && a + w <= s.b + EPS);
  // put a slot of width w as close as can be to centre c on run r; null when nothing on the run is wide enough
  const near0 = (r, w, c) => {
    let best = null;
    for (const s of base.get(r)) {
      if (len(s) < w - EPS) continue;
      const a = Math.min(Math.max(c - w / 2, s.a), s.b - w);
      if (!best || Math.abs(a + w / 2 - c) < Math.abs(best + w / 2 - c)) best = a;
    }
    return best;
  };
  const main = runs[0];
  const widest = (r) => base.get(r).reduce((m, s) => (len(s) > len(m) ? s : m), { a: 0, b: 0 });

  // 1. sink, centred under the widest window on the main run (or in its widest open stretch), with the dishwasher on its right, or left
  let sinkAt = null;
  if (want.sink) {
    const sw = sinks.length
      ? (allWidths(sinks).find((w) => w <= KITCHEN.sink + EPS) ?? allWidths(sinks).at(-1))
      : (baseW.find((w) => w <= KITCHEN.sink + EPS) ?? baseW.at(-1));
    const win = (main.openings ?? []).filter((op) => op.bottom >= KITCHEN.counterHeight - EPS).sort((p, q) => q.width - p.width)[0];
    const c = win ? win.u + win.width / 2 : (widest(main).a + widest(main).b) / 2;
    const a = near0(main, sw, c);
    if (a === null) notes.push('No room for a sink base on the main wall');
    else {
      const prod = sinks.length ? pick(sinks, sw) : pick(bases, sw);
      if (!sinks.length) notes.push('This catalog has no sink base: a base cabinet stands where the sink goes');
      cabinets.push({ runId: main.id, sku: prod.sku, width: sw, u: a, role: 'sink' });
      take(main, a, sw);
      sinkAt = { a, w: sw };
    }
  }
  if (want.dishwasher && sinkAt) {
    const w = KITCHEN.dishwasher,
      right = sinkAt.a + sinkAt.w,
      left = sinkAt.a - w;
    const a = fits(main, right, w) ? right : fits(main, left, w) ? left : null;
    if (a === null) notes.push('No room for a dishwasher beside the sink');
    else {
      appliances.push({ runId: main.id, template: 'dishwasher', u: a, width: w });
      take(main, a, w);
    }
  }
  // 2. refrigerator at the free end of the last run (away from the corner), or the end of the main run farthest from the sink
  if (want.fridge) {
    const w = KITCHEN.fridge,
      r = runs.at(-1),
      spans = base.get(r);
    const ends = [];
    const first = spans[0],
      last = spans.at(-1);
    if (last && len(last) >= w) ends.push(last.b - w);
    if (first && len(first) >= w) ends.push(first.a);
    const away = (a) => (r === main && sinkAt ? Math.abs(a + w / 2 - (sinkAt.a + sinkAt.w / 2)) : runs.length > 1 ? (a > r.lengthIn / 2 ? 1 : 0) : 0);
    const a = ends.sort((p, q) => away(q) - away(p))[0];
    if (a === undefined) notes.push('No room for a refrigerator at the end of a run');
    else {
      appliances.push({ runId: r.id, template: 'refrigerator', u: a, width: w });
      take(r, a, w);
      take(r, a, w, upper);
    }
  }
  // 3. range: on the second run when there is one, else on the main run as far from the sink as the counter allows; placed after the
  // refrigerator so it lands in the counter that is left and keeps counter on both sides (not hard against the refrigerator)
  if (want.range) {
    const w = KITCHEN.range,
      r = runs[1] ?? main;
    const s = widest(r),
      c =
        r === main && sinkAt ? (sinkAt.a + sinkAt.w / 2 < (s.a + s.b) / 2 ? s.b - (len(s) - w) / 3 - w / 2 : s.a + (len(s) - w) / 3 + w / 2) : (s.a + s.b) / 2;
    const a = near0(r, w, c);
    if (a === null) notes.push('No room for a range');
    else {
      appliances.push({ runId: r.id, template: 'range', u: a, width: w });
      take(r, a, w);
      take(r, a, w, upper); // the hood goes there, not a wall cabinet
    }
  }
  // 4. fill the rest: from each open stretch's start, the widest cabinet that leaves either nothing or room for another; what is left over is a filler gap
  const fill = (spans, widths, list, runId, role) => {
    const min = widths.at(-1);
    for (const s of spans) {
      let a = s.a,
        rest = len(s);
      while (rest >= min - EPS) {
        const w =
          widths.find((x) => x <= rest + EPS && (rest - x < EPS || rest - x >= min - EPS || rest - x <= 3 + EPS)) ?? widths.find((x) => x <= rest + EPS);
        const prod = pick(list, w);
        if (!prod) break;
        cabinets.push({ runId, sku: prod.sku, width: w, u: a, role, ...(role === 'wall' ? { height: heightFor(prod.sku) } : {}) });
        a += w;
        rest -= w;
      }
      if (rest > 0.5 && len(s) >= min - EPS) notes.push(`A ${Math.round(rest * 4) / 4} in gap is left on a run: add a filler there (Items > Add fillers)`);
    }
  };
  for (const r of runs) fill(base.get(r), baseW, bases, r.id, 'base');
  if (want.uppers) {
    if (!wallW.length) notes.push('This catalog has no wall cabinets, so none were added');
    else
      for (const r of runs)
        fill(
          upper.get(r),
          wallW.filter((w) => w >= KITCHEN.minUpper - EPS),
          walls,
          r.id,
          'wall',
        );
  }
  if (runs.length > 1) notes.push('Each inside corner is left open (24 in, base and wall): put corner cabinets there from the catalog');
  return { cabinets, appliances, notes };
}

// where an appliance piece (a furniture template) stands so its back is against the wall of the run, from u to u + width along it (plan feet, degrees)
export function appliancePlacement(run, u, width, depth) {
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x },
    at = (lu, lv) => ({ x: origin.x + dir.x * inchesToFeet(lu) + n.x * inchesToFeet(lv), y: origin.y + dir.y * inchesToFeet(lu) + n.y * inchesToFeet(lv) });
  // the piece's own x runs opposite to the run and its front-to-back y runs into the wall, so its front-left corner sits at the far end, out from the wall
  const p = at(u + width, depth);
  return { x: p.x, y: p.y, rotation: Math.round(((Math.atan2(-dir.y, -dir.x) * 180) / Math.PI + 360) % 360) };
}
