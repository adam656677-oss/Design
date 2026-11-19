// @ts-check
// Wall framing: every stud, plate, header and cripple of each wall, with the lumber list and the sheet goods. A wall is framed in its own length (inches from the wall's start) and
// height; studs stand at the spacing with an end stud at each end, an opening gets a king stud and a jack stud (trimmer) each side, a header over it, cripples above (and below a window)
// and a rough sill under a window; the bottom plate is cut across a door; the top plate is doubled. Corners and T-junctions of walls get an extra stud to nail to.
//
// THE HEADER TABLE IS A PLACEHOLDER: round numbers for a doubled header in a non-bearing or lightly loaded wall, not a code table. A header over a wide opening in a bearing wall needs the
// table for your species, grade and load, or an engineer. Wall height, plate and stud sizes are common starting values. Pure: no document, no drawing.
import { LUMBER } from './joists.js';
import { feetToInches, inchesToFeet } from '../core/scale.js';

export const STUD_SIZES = { '2x4': { t: 1.5, d: 3.5 }, '2x6': { t: 1.5, d: 5.5 } };
export const PRECUT_STUDS = [92.625, 104.625, 116.625, 140.625]; // 8, 9, 10 and 12 ft walls with three plates
export const HEADER_TABLE = [
  { span: 36, size: '2x6' },
  { span: 60, size: '2x8' },
  { span: 84, size: '2x10' },
  { span: 108, size: '2x12' },
]; // clear span in inches, doubled (placeholder)
const STOCK = [8, 10, 12, 14, 16],
  PLATE = 1.5,
  TOL = 1e-6,
  r3 = (x) => Math.round(x * 1000) / 1000;

export function normalizeWallFraming(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return {
    on: raw.on === true,
    size: STUD_SIZES[raw.size] ? raw.size : '2x4',
    spacing: [12, 16, 19.2, 24].includes(Number(raw.spacing)) ? Number(raw.spacing) : 16,
    doubleTop: raw.doubleTop !== false,
    waste: n(raw.waste, 0.1, 0, 0.5),
  };
}

// the shortest stock board (feet) that is at least `lenIn` inches long; null if it is longer than the longest
export const stockFeet = (lenIn) => STOCK.find((s) => s * 12 >= lenIn - TOL) ?? null;

export function headerSize(spanIn, table = HEADER_TABLE) {
  return table.find((r) => r.span >= spanIn - TOL)?.size ?? null;
}

export function frameWall(
  wall,
  openings = [],
  { size = '2x4', spacing = 16, doubleTop = true, startCorner = false, endCorner = false, tees = [], headerTable = HEADER_TABLE } = {},
) {
  const dim = STUD_SIZES[size] ?? STUD_SIZES['2x4'],
    H = feetToInches(wall.height ?? 8),
    L = feetToInches(Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y));
  const problems = [],
    pieces = [],
    top = doubleTop ? 2 * PLATE : PLATE,
    z0 = PLATE,
    z1 = H - top,
    studLen = z1 - z0;
  if (studLen < 12)
    return { wall, ok: false, problems: ['The wall is too low to frame'], pieces: [], lumber: [], totals: null, studLength: studLen, size, spacing };
  const add = (kind, s, u0, u1, a, b, sizeName = size) => {
    if (u1 - u0 > 0.01 && b - a > 0.01) pieces.push({ kind, size: sizeName, u0: r3(u0), u1: r3(u1), z0: r3(a), z1: r3(b) });
  };
  const stud = (kind, c, a = z0, b = z1) => add(kind, c, c - dim.t / 2, c + dim.t / 2, a, b);

  const ops = openings
    .map((o) => ({
      ...o,
      u0: feetToInches(o.offset),
      u1: feetToInches(o.offset + o.width),
      lo: feetToInches(o.sill ?? 0),
      hi: feetToInches((o.sill ?? 0) + o.height),
    }))
    .sort((p, q) => p.u0 - q.u0);
  const zones = ops.map((o) => [o.u0 - 3 * dim.t, o.u1 + 3 * dim.t]); // king and jack studs on each side
  const inZone = (c, margin = 0) => zones.some(([a, b]) => c + dim.t / 2 > a - margin && c - dim.t / 2 < b + margin);

  // plates: the bottom plate is cut across a door
  let bottom = [[0, L]];
  for (const o of ops)
    if (o.lo <= PLATE + TOL)
      bottom = bottom.flatMap(([a, b]) =>
        [
          [a, Math.min(b, o.u0 - dim.t)],
          [Math.max(a, o.u1 + dim.t), b],
        ].filter(([p, q]) => q - p > 0.5),
      );
  for (const [a, b] of bottom) add('bottomPlate', null, a, b, 0, PLATE);
  add('topPlate', null, 0, L, H - PLATE, H);
  if (doubleTop) add('topPlate', null, 0, L, H - 2 * PLATE, H - PLATE);

  // studs: an end stud at each end, then the spacing grid; none where an opening's king and jack studs stand
  const grid = [];
  for (let c = spacing; c < L - dim.t * 2; c += spacing) grid.push(c);
  stud('stud', dim.t / 2);
  stud('stud', L - dim.t / 2);
  if (startCorner) stud('corner', dim.t * 1.5);
  if (endCorner) stud('corner', L - dim.t * 1.5);
  for (const c of grid) if (!inZone(c) && c > dim.t * 2 && c < L - dim.t * 2) stud('stud', c);
  for (const u of tees)
    for (const c of [u - dim.t * 1.5, u + dim.t * 1.5])
      if (
        c > dim.t &&
        c < L - dim.t &&
        !inZone(c) &&
        !pieces.some((p) => p.kind !== 'bottomPlate' && p.kind !== 'topPlate' && Math.abs((p.u0 + p.u1) / 2 - c) < dim.t - TOL && p.z0 <= z0 + TOL)
      )
        stud('backer', c);

  for (const o of ops) {
    const span = o.u1 - o.u0,
      hs = headerSize(span, headerTable),
      d = hs ? LUMBER[hs].d : LUMBER['2x12'].d;
    if (o.hi + d > z1 + TOL)
      problems.push(`The ${o.kind} at ${r3(inchesToFeet(o.u0))} ft is too tall for a header under the plate: lower it or raise the wall`);
    if (!hs)
      problems.push(`The ${o.kind} at ${r3(inchesToFeet(o.u0))} ft is ${r3(inchesToFeet(span))} ft wide: a header this wide needs a beam sized by an engineer`);
    stud('king', o.u0 - 2.5 * dim.t);
    stud('king', o.u1 + 2.5 * dim.t);
    add('jack', null, o.u0 - 1.5 * dim.t, o.u0 - 0.5 * dim.t, z0, Math.min(o.hi, z1));
    add('jack', null, o.u1 + 0.5 * dim.t, o.u1 + 1.5 * dim.t, z0, Math.min(o.hi, z1));
    const hb = Math.min(o.hi, z1 - d);
    for (let k = 0; k < 2; k++) add('header', null, o.u0 - 1.5 * dim.t, o.u1 + 1.5 * dim.t, hb, hb + d, hs ?? '2x12');
    const above = z1 - (hb + d),
      crip = (a, b, ca, cb) => {
        if (b - a >= 3)
          for (const c of [o.u0 + dim.t / 2, ...grid.filter((g) => g > o.u0 + dim.t && g < o.u1 - dim.t), o.u1 - dim.t / 2])
            if (c > ca && c < cb) stud('cripple', c, a, b);
      };
    if (above >= 3) crip(hb + d, z1, o.u0, o.u1);
    if (o.lo > PLATE + TOL) {
      // a window: rough sill and the cripples under it
      for (let k = 0; k < 1; k++) add('sill', null, o.u0, o.u1, o.lo - PLATE, o.lo);
      crip(z0, o.lo - PLATE, o.u0, o.u1);
    }
  }

  // lumber list: each kind of piece by size and the stock length it is cut from
  const bag = new Map(),
    buy = (kind, size2, lenIn, count = 1) => {
      let stock = stockFeet(lenIn);
      const parts = [];
      if (!stock) {
        const n = Math.ceil(lenIn / (16 * 12) - TOL);
        for (let i = 0; i < n; i++) parts.push(16);
      } else parts.push(stock);
      if (kind === 'stud' || kind === 'king' || kind === 'corner' || kind === 'backer') {
        const pre = PRECUT_STUDS.find((p) => p >= lenIn - TOL);
        if (pre) {
          parts.length = 0;
          parts.push(pre / 12);
        }
      }
      for (const s of parts) {
        const k = `${size2}|${r3(s)}`;
        const cur = bag.get(k) ?? { size: size2, stock: r3(s), count: 0 };
        cur.count += count;
        bag.set(k, cur);
      }
    };
  for (const p of pieces) {
    const len = p.kind === 'bottomPlate' || p.kind === 'topPlate' || p.kind === 'sill' || p.kind === 'header' ? p.u1 - p.u0 : p.z1 - p.z0;
    buy(p.kind, p.size, len);
  }
  const lumber = [...bag.values()]
    .map((l) => ({
      ...l,
      boardFeet: r3(((LUMBER[l.size] ? LUMBER[l.size].t * LUMBER[l.size].d : STUD_SIZES[l.size].t * STUD_SIZES[l.size].d) / 12) * l.stock * l.count),
    }))
    .sort((a, b) => a.size.localeCompare(b.size) || a.stock - b.stock);
  const count = (k) => pieces.filter((p) => p.kind === k).length;
  const grossArea = inchesToFeet(L) * wall.height,
    openArea = ops.reduce((a, o) => a + o.width * o.height, 0);
  const totals = {
    studs: count('stud') + count('king') + count('jack') + count('corner') + count('backer'),
    cripples: count('cripple'),
    headers: count('header') / 2,
    plates: r3(inchesToFeet(pieces.filter((p) => p.kind === 'bottomPlate' || p.kind === 'topPlate').reduce((a, p) => a + p.u1 - p.u0, 0))),
    grossArea: r3(grossArea),
    openingArea: r3(openArea),
    netArea: r3(Math.max(0, grossArea - openArea)),
    boardFeet: r3(lumber.reduce((a, l) => a + l.boardFeet, 0)),
  };
  return {
    wall,
    ok: problems.length === 0,
    problems,
    pieces,
    lumber,
    totals,
    studLength: r3(studLen),
    studStock: PRECUT_STUDS.find((p) => p >= studLen - TOL) ?? null,
    size,
    spacing,
  };
}

// every wall of the project, with the corners and T-junctions found from where the walls meet
export function frameProject(walls, openings, settings = {}) {
  const s = { ...normalizeWallFraming(settings), headerTable: settings.headerTable ?? HEADER_TABLE, studOf: settings.studOf },
    tol = 0.02,
    list = Object.values(walls),
    results = [],
    problems = [];
  const lv = (w) => w.level ?? '';
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < tol;
  for (const w of list) {
    const others = list.filter((o) => o.id !== w.id && lv(o) === lv(w)),
      len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
    const startCorner = others.some((o) => near(o.start, w.start) || near(o.end, w.start)),
      endCorner = others.some((o) => near(o.start, w.end) || near(o.end, w.end));
    const tees = [];
    for (const o of others)
      for (const e of [o.start, o.end]) {
        const t = ((e.x - w.start.x) * (w.end.x - w.start.x) + (e.y - w.start.y) * (w.end.y - w.start.y)) / (len * len);
        if (
          t > 0 &&
          t < 1 &&
          Math.hypot(w.start.x + (w.end.x - w.start.x) * t - e.x, w.start.y + (w.end.y - w.start.y) * t - e.y) < tol &&
          !near(e, w.start) &&
          !near(e, w.end)
        )
          tees.push(feetToInches(t * len));
      }
    const f = frameWall(
      w,
      Object.values(openings).filter((o) => o.wallId === w.id),
      {
        size: STUD_SIZES[s.studOf?.(w)] ? s.studOf(w) : s.size,
        spacing: s.spacing,
        doubleTop: s.doubleTop,
        startCorner,
        endCorner,
        tees,
        headerTable: s.headerTable,
      },
    );
    results.push(f);
    problems.push(...f.problems.map((t) => `Wall framing: ${t}`));
  }
  const bag = new Map();
  for (const f of results)
    for (const l of f.lumber) {
      const k = `${l.size}|${l.stock}`;
      const cur = bag.get(k) ?? { size: l.size, stock: l.stock, count: 0, boardFeet: 0 };
      cur.count += l.count;
      cur.boardFeet = r3(cur.boardFeet + l.boardFeet);
      bag.set(k, cur);
    }
  const lumber = [...bag.values()]
    .map((l) => ({ ...l, count: Math.ceil(l.count * (1 + s.waste)), boardFeet: r3(l.boardFeet * (1 + s.waste)) }))
    .sort((a, b) => a.size.localeCompare(b.size) || a.stock - b.stock);
  const sum = (k) => results.reduce((a, f) => a + (f.totals?.[k] ?? 0), 0),
    net = sum('netArea');
  const totals = {
    walls: results.length,
    studs: sum('studs'),
    cripples: sum('cripples'),
    headers: sum('headers'),
    plates: r3(sum('plates')),
    netArea: r3(net),
    boardFeet: r3(lumber.reduce((a, l) => a + l.boardFeet, 0)),
    sheathingSheets: Math.ceil((net * (1 + s.waste)) / 32),
    drywallSheets: Math.ceil((net * 2 * (1 + s.waste)) / 32),
  };
  return { settings: s, walls: results, lumber, totals, problems };
}
