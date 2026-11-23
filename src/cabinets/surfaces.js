// @ts-check
// Countertops and backsplash for a whole room: runs the per-wall engine (countertops.js, backsplash.js) on every run, joins the tops
// that meet at an inside corner, and returns drawable geometry. Inches inside the engine; plan polygons are in feet (as run.link is);
// money is integer cents. Needs runs made by createRunsForRoom (run.link).
//
// What it simplifies: a top is as deep as the deepest ordinary cabinet in its stretch of a wall (plus the front overhang). A corner cabinet that is
// deeper than its neighbours (a 33 in lazy susan next to 24 in bases) adds a rectangular patch where it sticks out, covering its bounding square,
// so a diagonal-fronted corner cabinet still gets a square top. Sink cutouts are estimated from the cabinet (see below), not from a sink.
import { buildCountertops } from './countertops.js';
import { backsplashZones } from './backsplash.js';
import { cornerNeighbour, crossRunObstacles, cornerEndOf } from './crossrun.js';
import { inchesToFeet, feetToInches, sqInToSqFt } from '../core/scale.js';

const EPS = 1e-9;
const COUNTER_TYPES = ['base', 'vanity', 'corner'];

export const SURFACE_DEFAULTS = {
  on: false,
  material: 'Countertop',
  pricePerSqFtCents: 0,
  frontOverhang: 1,
  freeEndOverhang: 1.5,
  maxFiller: 3,
  maxPieceLen: 120,
  minCutoutEdge: 3,
  thickness: 1.5,
  counterHeight: 36,
  seam: 'miter',
  backsplash: { style: 'short', height: 4, pricePerSqFtCents: 0 },
};

export function normalizeSurfaces(input = {}) {
  const s = { ...SURFACE_DEFAULTS, ...input, backsplash: { ...SURFACE_DEFAULTS.backsplash, ...(input.backsplash ?? {}) } };
  const nonNeg = (v, what) => {
    if (!(Number.isFinite(v) && v >= 0)) throw new Error(`${what} must be a number, zero or more`);
  };
  for (const [k, label] of [
    ['frontOverhang', 'Front overhang'],
    ['freeEndOverhang', 'Free-end overhang'],
    ['maxFiller', 'Largest filler gap'],
    ['minCutoutEdge', 'Cutout edge distance'],
  ])
    nonNeg(s[k], label);
  if (!(Number.isFinite(s.thickness) && s.thickness > 0)) throw new Error('Thickness must be a positive number');
  if (!(Number.isFinite(s.counterHeight) && s.counterHeight > 0)) throw new Error('Counter height must be a positive number');
  if (!(Number.isFinite(s.maxPieceLen) && s.maxPieceLen > 0)) throw new Error('Longest piece must be a positive number');
  if (!['miter', 'butt'].includes(s.seam)) throw new Error(`Unknown seam type: ${s.seam}`);
  if (!['none', 'short', 'full'].includes(s.backsplash.style)) throw new Error(`Unknown backsplash style: ${s.backsplash.style}`);
  nonNeg(s.backsplash.height, 'Backsplash height');
  for (const [v, what] of [
    [s.pricePerSqFtCents, 'pricePerSqFtCents'],
    [s.backsplash.pricePerSqFtCents, 'backsplash pricePerSqFtCents'],
  ])
    if (!Number.isSafeInteger(v) || v < 0) throw new Error(`${what} must be integer cents, zero or more`);
  s.on = !!s.on;
  s.material = String(s.material);
  return s;
}

const shoelaceIn = (poly) =>
  Math.abs(
    poly.reduce((a, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return a + (p.u * q.v - q.u * p.v);
    }, 0),
  ) / 2;

// A peninsula's joined end: the wall run whose counter it meets, and where its own top starts so the two do not overlap (the wall top's
// front overhang reaches over the peninsula's first inch or so). Inches along the peninsula; null if it meets no counter.
function peninsulaJoin(run, runs, wallFrontOverhang) {
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x },
    mid = (run.island?.depthIn ?? 24) / 2,
    p = { x: origin.x + n.x * inchesToFeet(mid), y: origin.y + n.y * inchesToFeet(mid) }; // the middle of the joined end, plan feet
  let best = null;
  for (const r of runs) {
    if (r === run || r.island) continue;
    const o = r.link.origin,
      d = r.link.dir,
      rn = { x: -d.y, y: d.x },
      u = feetToInches((p.x - o.x) * d.x + (p.y - o.y) * d.y),
      v = feetToInches((p.x - o.x) * rn.x + (p.y - o.y) * rn.y);
    // a counter cabinet on that run behind the joined end, its front within an inch or two of it
    const cab = r.items.find((i) => i.bottom === 0 && COUNTER_TYPES.includes(i.type) && u >= i.u - EPS && u <= i.u + i.width + EPS);
    if (!cab) continue;
    const gap = v - cab.depth;
    if (gap < -1 || gap > 2) continue;
    if (!best || Math.abs(gap) < Math.abs(best.gap)) best = { runId: r.id, gap, u0: Math.max(0, wallFrontOverhang - gap) };
  }
  return best;
}

export function buildRoomSurfaces(runs, settings) {
  const s = normalizeSurfaces(settings);
  const problems = [],
    tops = [],
    backsplashes = [];
  const wallNo = new Map(runs.map((r, i) => [r.id, i + 1]));
  const itemById = new Map(runs.flatMap((r) => r.items.map((i) => [i.id, i])));
  // frame helpers: u along the wall, v out from it, inches -> plan feet
  const world = (run, u, v) => {
    const { origin, dir } = run.link,
      n = { x: -dir.y, y: dir.x };
    return { x: origin.x + dir.x * inchesToFeet(u) + n.x * inchesToFeet(v), y: origin.y + dir.y * inchesToFeet(u) + n.y * inchesToFeet(v) };
  };

  // 1. per-run tops from the engine
  const built = new Map();
  for (const run of runs) {
    const real = run.items.filter((i) => i.bottom === 0 && COUNTER_TYPES.includes(i.type));
    if (!real.length) continue;
    const ordinary = real.filter((i) => !i.corner),
      depth = Math.max(...(ordinary.length ? ordinary : real).map((i) => i.depth));
    // a corner cabinet deeper than the rest is handled as a patch (step 3), so the engine sees it at the ordinary depth
    const deep = real.filter(
      (i) =>
        i.corner &&
        i.depth > depth + EPS &&
        ['start', 'end'].includes(cornerEndOf(run, i)) &&
        (cornerEndOf(run, i) === 'start' ? run.link.startKind : run.link.endKind) === 'inside',
    );
    const engineReal = real.map((i) => (deep.includes(i) ? { ...i, depth } : i));
    // fillers on the floor row and corner/base cabinets of the next wall that touch this wall carry the top across, at this run's depth
    const fillers = run.items.filter((i) => i.bottom === 0 && i.type === 'filler').map((i) => ({ ...i, type: 'base', depth }));
    const virtual = crossRunObstacles(run, runs)
      .filter((o) => o.v0 <= 0.5 && o.bottom === 0 && COUNTER_TYPES.includes(itemById.get(o.id)?.type))
      .map((o) => {
        const u0 = Math.max(0, o.u0),
          u1 = Math.min(run.lengthIn, o.u1);
        return { id: `v:${o.id}`, type: 'base', bottom: 0, top: o.top, u: u0, width: u1 - u0, depth, virtual: true };
      })
      .filter((v) => v.width > EPS);
    const cutouts = real
      .filter((i) => i.sink && !i.corner)
      .map((i) => {
        const w = Math.min(i.sink.opening?.width ?? i.width - 6, i.width),
          d = Math.min(i.sink.opening?.depth ?? i.depth - 8, i.depth);
        return { id: i.id, kind: 'sink', u: i.u + (i.width - w) / 2, width: w, v0: (i.depth - d) / 2, depth: d };
      });
    const top = buildCountertops(
      { ...run, items: [...engineReal, ...fillers, ...virtual] },
      {
        freeEndOverhang: s.freeEndOverhang,
        frontOverhang: s.frontOverhang,
        maxFiller: s.maxFiller,
        maxPieceLen: s.maxPieceLen,
        minCutoutEdge: s.minCutoutEdge,
        backsplashHeight: s.backsplash.height,
        cutouts,
      },
    );
    // an island or peninsula: its own overhangs (ends, front, the seating overhang at the back), and no wall to run to
    const isl = run.island;
    if (isl)
      for (const seg of top.segments) {
        const on = real.filter((i) => i.u < seg.u1 + EPS && i.u + i.width > seg.u0 - EPS),
          lo = Math.min(...on.map((i) => i.u)),
          hi = Math.max(...on.map((i) => i.u + i.width));
        const joined = isl.kind === 'peninsula' && lo <= s.maxFiller + EPS ? peninsulaJoin(run, runs, s.frontOverhang) : null;
        seg.u0 = joined ? joined.u0 : lo - isl.endOverhang;
        if (joined) seg.joinedTo = wallNo.get(joined.runId);
        seg.u1 = hi + isl.endOverhang;
        seg.pieces[0].u0 = seg.u0;
        seg.pieces[seg.pieces.length - 1].u1 = seg.u1;
        seg.lengthIn = seg.u1 - seg.u0;
        seg.depthIn = Math.max(...on.map((i) => i.depth)) + isl.frontOverhang + isl.overhang;
        seg.backV = -isl.overhang;
        seg.backsplashLengthIn = 0;
      }
    // the cabinets of the next wall only carry a top across to the corner; a stretch made of nothing else is not a top
    const carriers = [...real, ...fillers];
    top.segments = top.segments.filter((seg) => carriers.some((c) => c.u < seg.u1 - EPS && c.u + c.width > seg.u0 + EPS));
    if (!top.segments.length) continue;
    problems.push(...top.problems.map((p) => `Wall ${wallNo.get(run.id)}: ${p}`));
    built.set(run.id, { run, top, cutouts, deep });
  }

  // 2. corner joins: the end of one wall meets the start of the next at an inside corner and both tops reach it
  const segKey = (runId, i) => `${runId}#${i}`;
  const joinAtStart = new Map(),
    joinAtEnd = new Map(); // segKey -> { neighbour segment, neighbour depth }
  for (const run of runs) {
    const a = built.get(run.id);
    if (!a || run.link.endKind !== 'inside') continue;
    const nb = cornerNeighbour(runs, run, 'end');
    if (!nb || nb.end !== 'start' || nb.run.link.startKind !== 'inside') continue;
    const b = built.get(nb.run.id);
    if (!b) continue;
    const ia = a.top.segments.length - 1,
      sa = a.top.segments[ia],
      sb = b.top.segments[0];
    if (!(Math.abs(sa.u1 - run.lengthIn) < 1e-6 && Math.abs(sb.u0) < 1e-6)) continue;
    if (!(sa.lengthIn > sb.depthIn + EPS && sb.lengthIn > sa.depthIn + EPS)) {
      problems.push(`Wall ${wallNo.get(run.id)} and wall ${wallNo.get(nb.run.id)}: a top is too short to join at the corner`);
      continue;
    }
    joinAtEnd.set(segKey(run.id, ia), { other: segKey(nb.run.id, 0), otherDepth: sb.depthIn, primary: true, runId: nb.run.id });
    joinAtStart.set(segKey(nb.run.id, 0), { other: segKey(run.id, ia), otherDepth: sa.depthIn, primary: false, runId: run.id });
  }

  // 3. polygons: each segment piece, cut back at a joined corner (mitre: diagonal; butt: the second wall stops at the first wall's front edge)
  const comps = new Map(),
    parent = new Map();
  const find = (k) => {
    while (parent.get(k) !== k) k = parent.get(k);
    return k;
  };
  const segs = [];
  for (const { run, top, cutouts } of built.values())
    top.segments.forEach((seg, i) => {
      const k = segKey(run.id, i);
      parent.set(k, k);
      segs.push({ run, seg, i, k, cutouts });
    });
  for (const [k, j] of joinAtEnd) parent.set(find(k), find(j.other));
  const byComp = new Map();
  for (const e of segs) {
    const root = find(e.k);
    (byComp.get(root) ?? byComp.set(root, []).get(root)).push(e);
  }
  for (const list of byComp.values()) {
    const polys = [],
      cuts = [];
    let areaIn = 0,
      lengthIn = 0,
      patches = 0,
      runIds = new Set();
    for (const e of list) {
      const { run, seg } = e,
        B = seg.backV ?? 0, // an island's top starts behind its cabinets, over the seats
        D = seg.depthIn + B,
        endJoin = joinAtEnd.get(e.k),
        startJoin = joinAtStart.get(e.k);
      runIds.add(run.id);
      lengthIn += seg.lengthIn;
      seg.pieces.forEach((pc, pi) => {
        const first = pi === 0,
          last = pi === seg.pieces.length - 1;
        const startCut = first && startJoin,
          endCut = last && endJoin;
        let pts;
        if (s.seam === 'miter') {
          pts = [
            { u: startCut ? pc.u0 : pc.u0, v: B },
            { u: pc.u1, v: B },
          ];
          // wall-side corner stays; the front corner moves in by the other top's depth
          pts = [
            { u: pc.u0, v: B },
            { u: pc.u1, v: B },
            { u: endCut ? pc.u1 - endJoin.otherDepth : pc.u1, v: D },
            { u: startCut ? pc.u0 + startJoin.otherDepth : pc.u0, v: D },
          ];
        } else {
          // butt: the first wall (the one whose end is the corner) runs through to the wall; the other stops at its front edge
          const a0 = startCut && !startJoin.primary ? pc.u0 + startJoin.otherDepth : pc.u0;
          const a1 = endCut && !endJoin.primary ? pc.u1 - endJoin.otherDepth : pc.u1;
          pts = [
            { u: a0, v: B },
            { u: a1, v: B },
            { u: a1, v: D },
            { u: a0, v: D },
          ];
        }
        areaIn += shoelaceIn(pts);
        polys.push(pts.map((p) => world(run, p.u, p.v)));
      });
      // a deeper corner cabinet: add the part of its bounding square that sticks out past this top and the next wall's top
      for (const it of built.get(run.id).deep) {
        if (!(it.u < seg.u1 - EPS && it.u + it.width > seg.u0 + EPS)) continue;
        const atStart = cornerEndOf(run, it) === 'start',
          join = atStart ? startJoin : endJoin,
          bD = join?.otherDepth ?? 0;
        const x0 = bD,
          x1 = it.width,
          y0 = D,
          y1 = it.depth + s.frontOverhang;
        if (!(x1 > x0 + EPS && y1 > y0 + EPS)) continue;
        const L = run.lengthIn,
          uOf = (x) => (atStart ? x : L - x); // distance from the corner -> position along this wall
        const pts = [
          { u: uOf(x0), v: y0 },
          { u: uOf(x1), v: y0 },
          { u: uOf(x1), v: y1 },
          { u: uOf(x0), v: y1 },
        ];
        areaIn += (x1 - x0) * (y1 - y0);
        patches++;
        polys.push(pts.map((p) => world(run, p.u, p.v)));
      }
      for (const c of e.cutouts)
        if (c.u + c.width > seg.u0 + EPS && c.u < seg.u1 - EPS) {
          cuts.push({
            id: c.id,
            kind: c.kind,
            polygon: [
              [c.u, c.v0],
              [c.u + c.width, c.v0],
              [c.u + c.width, c.v0 + c.depth],
              [c.u, c.v0 + c.depth],
            ].map(([u, v]) => world(run, u, v)),
          });
        }
    }
    const areaSqFt = sqInToSqFt(areaIn),
      joined = list.length > 1;
    let outline = [];
    if (list.length === 2 && !patches) {
      // a plain L: its 6-point outline in plan feet
      const [a, b] = list[0].run.link.endKind === 'inside' && joinAtEnd.has(list[0].k) ? list : [list[1], list[0]];
      const aL = a.seg.lengthIn,
        aD = a.seg.depthIn,
        bL = b.seg.lengthIn,
        bD = b.seg.depthIn,
        dirA = a.run.link.dir,
        dirB = b.run.link.dir;
      const C = world(a.run, a.run.lengthIn, 0),
        at = (x, y) => ({ x: C.x - dirA.x * inchesToFeet(x) + dirB.x * inchesToFeet(y), y: C.y - dirA.y * inchesToFeet(x) + dirB.y * inchesToFeet(y) });
      outline = [at(0, 0), at(aL, 0), at(aL, aD), at(bD, aD), at(bD, bL), at(0, bL)];
    }
    tops.push({
      id: `top-${tops.length + 1}`,
      kind: joined ? 'L' : 'straight',
      island: list[0].run.island ? `${list[0].run.island.name}${list[0].seg.joinedTo ? `, joined to wall ${list[0].seg.joinedTo}` : ''}` : null, // an island's or peninsula's top is named for it, not a wall
      runIds: [...runIds],
      walls: [...runIds].map((id) => wallNo.get(id)),
      legs: list.map((e) => ({ runId: e.run.id, wall: wallNo.get(e.run.id), u0: e.seg.u0, u1: e.seg.u1, lengthIn: e.seg.lengthIn, depthIn: e.seg.depthIn })),
      lengthIn,
      depthIn: Math.max(...list.map((e) => e.seg.depthIn)),
      pieces: polys.length,
      polygons: polys,
      outline,
      cutouts: cuts,
      areaSqFt,
      priceCents: Math.round(areaSqFt * s.pricePerSqFtCents),
    });
  }

  // 4. backsplash behind each run's tops
  if (s.backsplash.style !== 'none')
    for (const { run, top } of built.values()) {
      if (run.island) continue; // an island has no wall behind it
      const bs = backsplashZones(run, top.segments, {
        counterHeight: s.counterHeight,
        style: s.backsplash.style,
        shortHeight: s.backsplash.height,
        pricePerSqFtCents: s.backsplash.pricePerSqFtCents,
      });
      problems.push(...bs.problems.map((p) => `Wall ${wallNo.get(run.id)}: ${p}`));
      const strips = bs.zones.flatMap((z) =>
        z.intervals.map((iv) => ({
          polygon: [
            [iv.u0, 0],
            [iv.u1, 0],
            [iv.u1, 0.75],
            [iv.u0, 0.75],
          ].map(([u, v]) => world(run, u, v)),
          z0: s.counterHeight,
          z1: iv.top,
        })),
      );
      backsplashes.push({ runId: run.id, wall: wallNo.get(run.id), strips, areaSqFt: bs.totalAreaSqFt, priceCents: bs.totalCents });
    }

  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
  const totals = {
    countertopAreaSqFt: sum(tops, (t) => t.areaSqFt),
    countertopCents: sum(tops, (t) => t.priceCents),
    backsplashAreaSqFt: sum(backsplashes, (b) => b.areaSqFt),
    backsplashCents: sum(backsplashes, (b) => b.priceCents),
  };
  totals.cents = totals.countertopCents + totals.backsplashCents;
  return { settings: s, tops, backsplashes, problems, totals };
}
