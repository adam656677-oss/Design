// Toe kick, end panels and crown molding for a whole room. Works from the outline of every cabinet (a rectangle, or the cut-corner pentagon of a diagonal
// corner cabinet) in its run's frame (u along the wall, v out from it, inches) and asks of each edge: is it against a wall, against another cabinet
// (on this wall or on the next one), or open to the room? Open fronts get a toe kick board and, on wall cabinets, crown; open sides get an end panel
// (or, with panels switched off, a short return on the toe kick and crown). Plan polygons are in feet (as run.link is); money is integer cents.
// Needs runs made by createRunsForRoom (run.link).
//
// What it simplifies:
//  - Lengths are measured along the cabinet faces, corner to corner. The setback of the toe kick and the mitre allowance are not added: the waste factor covers them.
//  - A cabinet on the next wall counts as a box (its bounding rectangle), so a diagonal corner cabinet on the other wall is treated as square there.
//  - A side counts as closed when anything stands against it, whatever its height (a wall cabinet beside a shorter wall cabinet is treated as closed).
//  - Crown is drawn as the box it fits in (height x projection); the real profile is a moulding, not a box.
import { crossRunObstacles, cornerEndOf } from './crossrun.js';
import { inchesToFeet, sqInToSqFt } from '../core/scale.js';

const TOL = 0.1,
  MIN = 0.25; // matching tolerance, and the shortest edge worth a piece (inches)
const FLOOR_ITEMS = ['base', 'tall', 'corner', 'vanity', 'filler', 'panel'];

export const TRIM_SETTINGS = {
  on: false,
  toeKick: { on: true, setback: 3, thickness: 0.75, waste: 1.1, material: 'Toe kick', pricePerFootCents: 0 },
  endPanels: { on: true, thickness: 0.75, material: 'End panel', pricePerSqFtCents: 0 },
  crown: { on: false, height: 3, projection: 2.75, waste: 1.1, material: 'Crown molding', pricePerFootCents: 0 },
};

export function normalizeTrim(input = {}) {
  const part = (k) => ({ ...TRIM_SETTINGS[k], ...(input[k] ?? {}) });
  const s = { ...TRIM_SETTINGS, ...input, toeKick: part('toeKick'), endPanels: part('endPanels'), crown: part('crown') };
  const positive = (v, what) => {
    if (!(Number.isFinite(v) && v > 0)) throw new Error(`${what} must be a positive number`);
  };
  const nonNeg = (v, what) => {
    if (!(Number.isFinite(v) && v >= 0)) throw new Error(`${what} must be a number, zero or more`);
  };
  const cents = (v, what) => {
    if (!Number.isSafeInteger(v) || v < 0) throw new Error(`${what} must be integer cents, zero or more`);
  };
  nonNeg(s.toeKick.setback, 'Toe kick setback');
  positive(s.toeKick.thickness, 'Toe kick thickness');
  positive(s.endPanels.thickness, 'End panel thickness');
  positive(s.crown.height, 'Crown height');
  positive(s.crown.projection, 'Crown projection');
  for (const [v, what] of [
    [s.toeKick.waste, 'Toe kick waste factor'],
    [s.crown.waste, 'Crown waste factor'],
  ])
    if (!(Number.isFinite(v) && v >= 1)) throw new Error(`${what} must be 1 or more`);
  cents(s.toeKick.pricePerFootCents, 'Toe kick price');
  cents(s.endPanels.pricePerSqFtCents, 'End panel price');
  cents(s.crown.pricePerFootCents, 'Crown price');
  s.on = !!s.on;
  s.toeKick.on = !!s.toeKick.on;
  s.endPanels.on = !!s.endPanels.on;
  s.crown.on = !!s.crown.on;
  for (const k of ['toeKick', 'endPanels', 'crown']) s[k].material = String(s[k].material);
  return s;
}

// outline of a cabinet in its run's frame (inches): the five-point cut corner for a diagonal corner cabinet, otherwise a rectangle
function outline(run, it) {
  const { u, width: W, depth: D } = it;
  if (it.corner?.kind === 'diagonal') {
    const arm = Math.min(it.corner.arm ?? 24, W, D);
    const local =
      cornerEndOf(run, it) === 'end'
        ? [
            [W, 0],
            [0, 0],
            [0, arm],
            [W - arm, D],
            [W, D],
          ]
        : [
            [0, 0],
            [W, 0],
            [W, arm],
            [arm, D],
            [0, D],
          ];
    return local.map(([a, b]) => [u + a, b]);
  }
  return [
    [u, 0],
    [u + W, 0],
    [u + W, D],
    [u, D],
  ];
}

// [lo, hi] less the covered intervals, as the pieces left (each longer than MIN), with whether each piece's start / end was cut by a cover
function visible(lo, hi, covers) {
  let pieces = [{ lo, hi, cutLo: false, cutHi: false }];
  for (const [c0, c1] of covers) {
    if (c1 <= c0) continue;
    pieces = pieces.flatMap((p) => {
      if (c1 <= p.lo + 1e-9 || c0 >= p.hi - 1e-9) return [p];
      const out = [];
      if (c0 > p.lo + 1e-9) out.push({ lo: p.lo, hi: c0, cutLo: p.cutLo, cutHi: true });
      if (c1 < p.hi - 1e-9) out.push({ lo: c1, hi: p.hi, cutLo: true, cutHi: p.cutHi });
      return out;
    });
  }
  return pieces.filter((p) => p.hi - p.lo > MIN);
}

const rect = (run, u0, u1, v0, v1) =>
  [
    [u0, v0],
    [u1, v0],
    [u1, v1],
    [u0, v1],
  ].map(([u, v]) => world(run, u, v));
function world(run, u, v) {
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x };
  return { x: origin.x + dir.x * inchesToFeet(u) + n.x * inchesToFeet(v), y: origin.y + dir.y * inchesToFeet(u) + n.y * inchesToFeet(v) };
}
const money = (value, rate) => Math.round(value * rate);

export function buildRoomTrim(runs, settings, { ceilings } = {}) {
  const s = normalizeTrim(settings);
  const wallNo = new Map(runs.map((r, i) => [r.id, i + 1]));
  const problems = [],
    toeBoards = [],
    toeReturns = [],
    panels = [],
    crownBoards = [];

  for (const run of runs) {
    const link = run.link ?? {};
    const wallAt = { start: link.startWall !== undefined && link.startKind !== 'outside', end: link.endWall !== undefined && link.endKind !== 'outside' };
    const boxes = crossRunObstacles(run, runs);
    const wallOf = wallNo.get(run.id);
    // a finished-end panel product gets no trim of its own, but a cabinet standing against it is closed on that side
    const shapes = run.items.map((it) => ({ it, poly: outline(run, it), floor: !(it.bottom > 0), trims: it.type !== 'panel' }));

    // what stands against item X: same-run neighbours (floor beside floor, wall beside wall, a tall one beside a wall cabinet) and other-run boxes
    const vertical = (x, bottom, top) => bottom < x.top - 1e-9 && x.bottom < top - 1e-9;
    const touchers = (X) =>
      shapes.filter(
        (Y) => Y.it !== X.it && (Y.floor === X.floor ? X.floor || Math.abs(Y.it.bottom - X.it.bottom) < TOL : Y.floor && Y.it.top >= X.it.top - TOL),
      );
    const sideCovers = (X, c, lo, hi) => {
      const out = [];
      if (Math.abs(c) < TOL && wallAt.start) out.push([lo, hi]);
      if (Math.abs(c - run.lengthIn) < TOL && wallAt.end) out.push([lo, hi]);
      for (const Y of touchers(X))
        for (let k = 0; k < Y.poly.length; k++) {
          const a = Y.poly[k],
            b = Y.poly[(k + 1) % Y.poly.length];
          if (Math.abs(a[0] - c) < TOL && Math.abs(b[0] - c) < TOL) out.push([Math.min(a[1], b[1]), Math.max(a[1], b[1])]);
        }
      for (const b of boxes)
        if (vertical(X.it, b.bottom, b.top) && (Math.abs(b.u0 - c) < TOL || Math.abs(b.u1 - c) < TOL)) out.push([Math.max(lo, b.v0), Math.min(hi, b.v1)]);
      return out.map(([a, b]) => [Math.max(lo, a), Math.min(hi, b)]);
    };
    const frontCovers = (X, v, lo, hi) =>
      boxes.filter((b) => vertical(X.it, b.bottom, b.top) && Math.abs(b.v0 - v) < TOL).map((b) => [Math.max(lo, b.u0), Math.min(hi, b.u1)]);

    const fronts = [],
      sides = [],
      joined = []; // visible pieces of open fronts and open sides, across the whole run; sides closed by a cabinet of another wall
    for (const X of shapes.filter((q) => q.trims)) {
      const cu = X.poly.reduce((a, p) => a + p[0], 0) / X.poly.length;
      for (let k = 0; k < X.poly.length; k++) {
        const a = X.poly[k],
          b = X.poly[(k + 1) % X.poly.length];
        if (a[1] < TOL && b[1] < TOL) continue; // back, on the wall
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN) continue;
        if (Math.abs(a[0] - b[0]) < TOL) {
          // a side
          const lo = Math.min(a[1], b[1]),
            hi = Math.max(a[1], b[1]),
            c = a[0];
          for (const p of visible(lo, hi, sideCovers(X, c, lo, hi))) sides.push({ X, u: c, v0: p.lo, v1: p.hi, left: c < cu });
          if (
            boxes.some(
              (b) => vertical(X.it, b.bottom, b.top) && (Math.abs(b.u0 - c) < TOL || Math.abs(b.u1 - c) < TOL) && Math.min(hi, b.v1) - Math.max(lo, b.v0) > MIN,
            )
          )
            joined.push({ X, u: c });
        } else if (Math.abs(a[1] - b[1]) < TOL) {
          // a flat front
          const lo = Math.min(a[0], b[0]),
            hi = Math.max(a[0], b[0]),
            v = a[1];
          for (const p of visible(lo, hi, frontCovers(X, v, lo, hi)))
            fronts.push({ X, kind: 'front', a: [p.lo, v], b: [p.hi, v], inward: [0, -1], cutA: p.cutLo, cutB: p.cutHi });
        } else {
          // a diagonal front
          const dx = b[0] - a[0],
            dy = b[1] - a[1],
            len = Math.hypot(dx, dy),
            n = [dy / len, -dx / len];
          const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
            ctr = [cu, X.poly.reduce((q, p) => q + p[1], 0) / X.poly.length];
          const inward = (ctr[0] - mid[0]) * n[0] + (ctr[1] - mid[1]) * n[1] > 0 ? n : [-n[0], -n[1]];
          fronts.push({ X, kind: 'diagonal', a, b, inward, cutA: false, cutB: false });
        }
      }
    }
    const sideAt = (X, u) => sides.some((p) => p.X === X && Math.abs(p.u - u) < TOL);

    // join flat fronts that continue each other (same face line, touching) into one board; diagonals stay single
    const boards = (list) => {
      const out = [],
        flat = list.filter((f) => f.kind === 'front').sort((p, q) => p.a[1] - q.a[1] || p.a[0] - q.a[0]);
      for (const f of flat) {
        const last = out[out.length - 1];
        if (
          last &&
          Math.abs(last.a[1] - f.a[1]) < TOL &&
          Math.abs(last.b[0] - f.a[0]) < TOL &&
          !last.cutB &&
          !f.cutA &&
          Math.abs((last.top ?? 0) - f.X.it.top) < TOL
        ) {
          last.b = f.b;
          last.cutB = f.cutB;
          last.items.push(f.X);
          last.endX = f.X;
        } else out.push({ ...f, top: f.X.it.top, items: [f.X], startX: f.X, endX: f.X });
      }
      for (const f of list.filter((q) => q.kind === 'diagonal')) out.push({ ...f, top: f.X.it.top, items: [f.X], startX: f.X, endX: f.X });
      return out;
    };
    const lenOf = (b) => Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]);
    const endState = (b, atStart) => {
      if (b.kind === 'diagonal') return 'turn';
      const cut = atStart ? b.cutA : b.cutB;
      if (cut) return 'mitre';
      const X = atStart ? b.startX : b.endX,
        u = atStart ? b.a[0] : b.b[0];
      if (sideAt(X, u)) return 'open';
      return joined.some((j) => j.X === X && Math.abs(j.u - u) < TOL) ? 'mitre' : 'closed'; // against a cabinet of the next wall: the two boards meet in an inside mitre
    };

    // toe kick: every open front of a floor cabinet
    if (s.toeKick.on) {
      for (const b of boards(fronts.filter((f) => f.X.floor))) {
        toeBoards.push({
          runId: run.id,
          wall: wallOf,
          kind: b.kind,
          v: b.a[1],
          u0: b.a[0],
          u1: b.b[0],
          from: b.a,
          to: b.b,
          inward: b.inward,
          line: [b.a, b.b].map(([u, v]) => world(run, u + b.inward[0] * s.toeKick.setback, v + b.inward[1] * s.toeKick.setback)),
          lengthIn: lenOf(b),
          start: endState(b, true),
          end: endState(b, false),
          itemIds: b.items.map((i) => i.it.id),
        });
      }
      if (!s.endPanels.on)
        for (const p of sides.filter((q) => q.X.floor && fronts.some((f) => f.X === q.X)))
          toeReturns.push({ runId: run.id, wall: wallOf, itemId: p.X.it.id, lengthIn: Math.min(s.toeKick.setback, p.v1 - p.v0) });
    }

    // end panels: every open side
    if (s.endPanels.on) {
      for (const p of sides) {
        const it = p.X.it,
          height = it.top - it.bottom,
          widthIn = p.v1 - p.v0,
          t = s.endPanels.thickness,
          u0 = p.left ? p.u - t : p.u,
          u1 = p.left ? p.u : p.u + t;
        const areaSqFt = sqInToSqFt(height * widthIn);
        panels.push({
          id: `panel-${panels.length + 1}`,
          runId: run.id,
          wall: wallOf,
          itemId: it.id,
          code: it.code ?? it.sku,
          kind: p.X.floor ? (it.type === 'tall' ? 'tall' : 'base') : 'wall',
          side: p.left ? 'start' : 'end',
          lengthIn: height,
          widthIn,
          thickness: t,
          z0: it.bottom,
          z1: it.top,
          areaSqFt,
          priceCents: money(areaSqFt, s.endPanels.pricePerSqFtCents),
          polygon: rect(run, u0, u1, p.v0, p.v1),
        });
      }
    }

    // crown: the open fronts of the wall cabinets; a return where a side is open or where a taller cabinet's crown steps up
    if (s.crown.on) {
      const wallBoards = boards(fronts.filter((f) => !f.X.floor));
      for (const b of wallBoards) {
        const st = endState(b, true),
          en = endState(b, false),
          ends = [st, en];
        const taller = (atStart) => {
          const [u, v] = atStart ? b.a : b.b;
          return wallBoards.some((o) => o !== b && o.top < b.top - TOL && [o.a, o.b].some((q) => Math.abs(q[0] - u) < TOL && Math.abs(q[1] - v) < TOL));
        };
        const returns = [st === 'open' || (st === 'closed' && taller(true)), en === 'open' || (en === 'closed' && taller(false))].filter(Boolean).length;
        crownBoards.push({
          runId: run.id,
          wall: wallOf,
          kind: b.kind,
          top: b.top,
          v: b.a[1],
          u0: b.a[0],
          u1: b.b[0],
          lengthIn: lenOf(b),
          start: st,
          end: en,
          mitres: ends.filter((e) => e === 'mitre').length,
          returns,
          polygon:
            b.kind === 'front'
              ? rect(run, b.a[0], b.b[0], b.a[1], b.a[1] + s.crown.projection)
              : [
                  b.a,
                  b.b,
                  [b.b[0] + b.inward[0] * -s.crown.projection, b.b[1] + b.inward[1] * -s.crown.projection],
                  [b.a[0] + b.inward[0] * -s.crown.projection, b.a[1] + b.inward[1] * -s.crown.projection],
                ].map(([u, v]) => world(run, u, v)),
          itemIds: b.items.map((i) => i.it.id),
        });
        if (ceilings?.get(run.id) !== undefined && b.top + s.crown.height > ceilings.get(run.id) + 1e-9)
          problems.push(
            `Wall ${wallOf}: crown on cabinets up to ${b.top.toFixed(1)} in is ${s.crown.height} in tall and reaches past the ${ceilings.get(run.id).toFixed(1)} in ceiling`,
          );
      }
    }
  }

  const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
  const toeFront = sum(toeBoards, (b) => b.lengthIn),
    toeRet = sum(toeReturns, (r) => r.lengthIn),
    toeTotal = toeFront + toeRet,
    toeOrder = toeTotal * s.toeKick.waste;
  const crownFront = sum(crownBoards, (b) => b.lengthIn),
    crownRet = sum(crownBoards, (b) => b.returns) * s.crown.projection,
    crownTotal = crownFront + crownRet,
    crownOrder = crownTotal * s.crown.waste;
  const totals = {
    toeKickFrontIn: toeFront,
    toeKickReturnsIn: toeRet,
    toeKickIn: toeTotal,
    toeKickOrderIn: toeOrder,
    toeKickCents: money(inchesToFeet(toeOrder), s.toeKick.pricePerFootCents),
    endPanelCount: panels.length,
    endPanelAreaSqFt: sum(panels, (p) => p.areaSqFt),
    endPanelCents: sum(panels, (p) => p.priceCents),
    crownFrontIn: crownFront,
    crownReturnsIn: crownRet,
    crownIn: crownTotal,
    crownOrderIn: crownOrder,
    crownMitres: sum(crownBoards, (b) => b.mitres),
    crownCents: money(inchesToFeet(crownOrder), s.crown.pricePerFootCents),
  };
  totals.cents = totals.toeKickCents + totals.endPanelCents + totals.crownCents;
  return { settings: s, toeKick: { boards: toeBoards, returns: toeReturns }, endPanels: panels, crown: { boards: crownBoards }, problems, totals };
}
