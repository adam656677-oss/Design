// @ts-check
// Kitchen work checks: the work triangle between the sink, the cooking surface and the refrigerator, and the counter (landing area)
// beside the sink and the range.
//
// THE NUMBERS ARE GUIDELINES, NOT CODE: they are the NKBA (National Kitchen & Bath Association) Kitchen Planning Guidelines as commonly
// quoted: each leg of the triangle 4 to 9 ft, the three together no more than 26 ft; at least 24 in of counter on one side of the sink and
// 18 in on the other; 15 in on one side of a cooking surface and 12 in on the other; 15 in of counter beside a refrigerator (on its handle
// side, which is not known here, so either side counts) or across from it no more than 48 in away; the nearest edge of a dishwasher within
// 36 in of the nearest edge of a sink; 15 in beside an oven or across from it within 48 in; a microwave with counter under it or 15 in beside it. They are starting values: confirm them against the current edition of the guidelines. A designer may
// break them on purpose; the checks only say so.
//
// Where things are: the sink is the middle of the front of a sink base cabinet; the range and the refrigerator are the middle of their
// furniture pieces (the kitchen layout places them as furniture). Counter is the base cabinets standing next to each other along the same
// wall; counter that turns a corner onto the next wall is not counted, so an L-shaped counter can read short. Plan feet for positions,
// inches for counter lengths. Pure.
import { feetToInches, inchesToFeet } from '../core/scale.js';

export const TRIANGLE = { legMin: 4, legMax: 9, totalMax: 26 }; // feet
export const LANDING = { sink: { long: 24, short: 18 }, range: { long: 15, short: 12 }, fridge: 15, fridgeAcross: 48, oven: 15 }; // inches
export const DISHWASHER_TO_SINK = 36; // in, nearest edge to nearest edge
const GAP = 1; // in: cabinets closer than this count as one counter
const r1 = (x) => Math.round(x * 10) / 10;

// a base cabinet that carries counter: on the floor, no taller than a base, deep enough
const isCounter = (it) => it.bottom === 0 && it.top <= 37 && it.depth >= 20 && it.type !== 'panel';

// a point along a run (u, inches along the wall; v, inches out from it) in plan feet
function toPlan(run, u, v) {
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x };
  return { x: origin.x + inchesToFeet(dir.x * u + n.x * v), y: origin.y + inchesToFeet(dir.y * u + n.y * v) };
}
// a plan point (feet) in a run's frame (inches)
function toRun(run, p) {
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x },
    dx = feetToInches(p.x - origin.x),
    dy = feetToInches(p.y - origin.y);
  return { u: dx * dir.x + dy * dir.y, v: dx * n.x + dy * n.y };
}

// the sink bases: the middle of each one's front, in plan feet
export function sinkPoints(runs) {
  return runs.flatMap((run) => run.items.filter((it) => it.sink).map((it) => ({ id: it.id, ...toPlan(run, it.u + it.width / 2, it.depth), run, item: it })));
}

// counter on each side of the span u0..u1 of a run: the base cabinets that touch it, and those that touch them, out to a gap or a tall cabinet
// under: under-counter appliances on this run (a dishwasher), as { u, width }: the counter runs over them
export function counterBeside(run, u0, u1, under = []) {
  const items = [...run.items, ...under.map((x) => ({ ...x, depth: 24, bottom: 0, top: 34.5 }))].filter((it) => it.bottom === 0).sort((a, b) => a.u - b.u);
  const walk = (edge, step) => {
    let total = 0,
      at = edge;
    for (;;) {
      const next = items.find((it) => (step < 0 ? Math.abs(it.u + it.width - at) <= GAP : Math.abs(it.u - at) <= GAP) && !(it.u < u1 && it.u + it.width > u0));
      if (!next || !isCounter(next)) return total;
      total += next.width;
      at = step < 0 ? next.u : next.u + next.width;
    }
  };
  return { left: walk(u0, -1), right: walk(u1, 1) };
}

// is the long side at least `long` and the other at least `short`?
const landingOk = ({ left, right }, { long, short }) => Math.max(left, right) >= long && Math.min(left, right) >= short;

// the three legs between a sink, a range and a refrigerator (plan feet) and what is wrong with them
export function workTriangle(sink, range, fridge) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
    legs = [
      { from: 'sink', to: 'range', ft: d(sink, range) },
      { from: 'range', to: 'refrigerator', ft: d(range, fridge) },
      { from: 'refrigerator', to: 'sink', ft: d(fridge, sink) },
    ],
    problems = [];
  // compared as shown, to a tenth of a foot, so a leg is never reported as "9 ft, over the 9 ft guideline"
  for (const l of legs) l.ft = r1(l.ft);
  for (const l of legs) {
    if (l.ft < TRIANGLE.legMin) problems.push(`Work triangle: ${l.from} to ${l.to} is ${r1(l.ft)} ft, under the ${TRIANGLE.legMin} ft guideline`);
    if (l.ft > TRIANGLE.legMax) problems.push(`Work triangle: ${l.from} to ${l.to} is ${r1(l.ft)} ft, over the ${TRIANGLE.legMax} ft guideline`);
  }
  const total = r1(legs.reduce((a, l) => a + l.ft, 0));
  if (total > TRIANGLE.totalMax) problems.push(`Work triangle: the three legs total ${r1(total)} ft, over the ${TRIANGLE.totalMax} ft guideline`);
  return { legs, total, problems };
}

// all the kitchen work checks for one kitchen: runs (with link), and the range and refrigerator centres (plan feet) if there are any.
// With several sinks, ranges or refrigerators the triangle uses the three closest together.
// the span of a piece standing against one of the runs, in that run's frame, or null
function againstWall(runs, footprint) {
  for (const run of runs) {
    const pts = footprint.map((p) => toRun(run, p)),
      v0 = Math.min(...pts.map((q) => q.v)),
      v1 = Math.max(...pts.map((q) => q.v));
    if (v0 > -GAP && v0 < 6 && v1 < 40) return { run, u0: Math.min(...pts.map((q) => q.u)), u1: Math.max(...pts.map((q) => q.u)) };
  }
  return null;
}
export function kitchenWorkProblems(runs, { ranges = [], fridges = [], underCounter = [] } = {}) {
  const wallNo = new Map(runs.map((r, n) => [r.id, n + 1])),
    problems = [],
    sinks = sinkPoints(runs);
  const under = new Map(runs.map((r) => [r.id, []]));
  for (const pc of underCounter) {
    const at = againstWall(runs, pc.footprint);
    if (at) under.get(at.run.id).push({ u: at.u0, width: at.u1 - at.u0 });
  }
  // landing beside each sink
  for (const s of sinks) {
    const c = counterBeside(s.run, s.item.u, s.item.u + s.item.width, under.get(s.run.id));
    if (!landingOk(c, LANDING.sink))
      problems.push(
        `Sink ${s.item.code ?? s.item.sku} (wall ${wallNo.get(s.run.id)}): counter ${r1(c.left)} in and ${r1(c.right)} in beside it; the guideline is ${LANDING.sink.long} in on one side and ${LANDING.sink.short} in on the other`,
      );
  }
  // landing beside each range that stands against a wall with cabinets
  for (const rg of ranges) {
    const home = againstWall(runs, rg.footprint);
    if (!home) continue;
    const c = counterBeside(home.run, home.u0, home.u1, under.get(home.run.id));
    if (!landingOk(c, LANDING.range))
      problems.push(
        `Range (wall ${wallNo.get(home.run.id)}): counter ${r1(c.left)} in and ${r1(c.right)} in beside it; the guideline is ${LANDING.range.long} in on one side and ${LANDING.range.short} in on the other`,
      );
  }
  // counter on another run or an island whose nearest point is within 48 in in front of the span u0..u1 of a run
  const acrossWithin = (run, u0, u1) => {
    const front = toPlan(run, (u0 + u1) / 2, 30),
      n = { x: -run.link.dir.y, y: run.link.dir.x };
    return runs.some(
      (r) =>
        r !== run &&
        r.items.some((it) => {
          if (!isCounter(it)) return false;
          const corners = [toPlan(r, it.u, 0), toPlan(r, it.u + it.width, 0), toPlan(r, it.u + it.width, it.depth), toPlan(r, it.u, it.depth)];
          return corners.some((q) => {
            const dx = feetToInches(q.x - front.x),
              dy = feetToInches(q.y - front.y);
            return dx * n.x + dy * n.y > 0 && Math.hypot(dx, dy) <= LANDING.fridgeAcross + 1e-6;
          });
        }),
    );
  };
  // ovens (a tall oven cabinet): 15 in of counter beside it, or across within 48 in; a wall microwave: counter under it, or 15 in beside it
  for (const run of runs)
    for (const it of run.items) {
      const kind = it.appliance?.kind;
      if (kind !== 'oven' && kind !== 'microwave') continue;
      const c = counterBeside(run, it.u, it.u + it.width, under.get(run.id)),
        beside = Math.max(c.left, c.right) >= LANDING.oven;
      if (kind === 'oven' && !beside && !acrossWithin(run, it.u, it.u + it.width))
        problems.push(
          `Oven ${it.code ?? it.sku} (wall ${wallNo.get(run.id)}): counter ${r1(c.left)} in and ${r1(c.right)} in beside it and none across within ${LANDING.fridgeAcross} in; the guideline is ${LANDING.oven} in`,
        );
      if (kind === 'microwave' && it.bottom > 0) {
        const below = run.items.some((b) => isCounter(b) && b.u < it.u + it.width - GAP && b.u + b.width > it.u + GAP);
        if (!below && !beside)
          problems.push(
            `Microwave ${it.code ?? it.sku} (wall ${wallNo.get(run.id)}): no counter under it and ${r1(Math.max(c.left, c.right))} in beside it; the guideline is ${LANDING.oven} in of counter under or beside it`,
          );
      }
    }
  // landing beside each refrigerator that stands against a wall with cabinets, or across from it
  for (const f of fridges) {
    const home = againstWall(runs, f.footprint);
    if (!home) continue;
    const c = counterBeside(home.run, home.u0, home.u1, under.get(home.run.id));
    if (Math.max(c.left, c.right) >= LANDING.fridge) continue;
    const across = acrossWithin(home.run, home.u0, home.u1);
    if (!across)
      problems.push(
        `Refrigerator (wall ${wallNo.get(home.run.id)}): counter ${r1(c.left)} in and ${r1(c.right)} in beside it and none across within ${LANDING.fridgeAcross} in; the guideline is ${LANDING.fridge} in on its handle side`,
      );
  }
  // each dishwasher within 36 in of a sink
  for (const pc of underCounter) {
    if (!sinks.length) break;
    const home = againstWall(runs, pc.footprint);
    let gap = Infinity;
    for (const sk of sinks)
      if (home && sk.run === home.run) gap = Math.min(gap, Math.max(0, sk.item.u - home.u1, home.u0 - (sk.item.u + sk.item.width)));
      else {
        // on different runs (across a corner): the nearest corners
        const sc = [
          toPlan(sk.run, sk.item.u, 0),
          toPlan(sk.run, sk.item.u + sk.item.width, 0),
          toPlan(sk.run, sk.item.u, sk.item.depth),
          toPlan(sk.run, sk.item.u + sk.item.width, sk.item.depth),
        ];
        for (const a of sc) for (const b of pc.footprint) gap = Math.min(gap, feetToInches(Math.hypot(a.x - b.x, a.y - b.y)));
      }
    if (gap > DISHWASHER_TO_SINK + 1e-6)
      problems.push(
        `Dishwasher${home ? ` (wall ${wallNo.get(home.run.id)})` : ''}: ${r1(gap)} in from the nearest sink; the guideline is within ${DISHWASHER_TO_SINK} in`,
      );
  }
  // the triangle, from the tightest set of one of each
  let best = null;
  for (const s of sinks)
    for (const rg of ranges)
      for (const f of fridges) {
        const t = workTriangle(s, rg, f);
        if (!best || t.total < best.total) best = t;
      }
  if (best) problems.push(...best.problems);
  return { problems, triangle: best };
}
