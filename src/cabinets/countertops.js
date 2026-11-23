// @ts-check
// Countertops over contiguous base/vanity/corner cabinets in a run. Inches; money in integer cents.
import { sqInToSqFt } from '../core/scale.js';
const EPS = 1e-9;
const COUNTER_TYPES = ['base', 'vanity', 'corner'];

export function buildCountertops(run, opts = {}) {
  const {
    freeEndOverhang = 1.5,
    frontOverhang = 1,
    maxFiller = 3,
    maxPieceLen = 120,
    minCutoutEdge = 3,
    backsplashHeight = 4,
    cutouts = [],
    pricePerSqFtCents = 0,
  } = opts;
  const problems = [];
  const cabs = run.items.filter((i) => COUNTER_TYPES.includes(i.type) && i.bottom === 0).sort((a, b) => a.u - b.u);
  const groups = [];
  for (const c of cabs) {
    const g = groups[groups.length - 1];
    if (g && c.u - g.end <= maxFiller + EPS) {
      g.items.push(c);
      g.end = c.u + c.width;
    } else groups.push({ items: [c], start: c.u, end: c.u + c.width });
  }
  const segments = groups.map((g, idx) => {
    // an end within filler distance of the wall runs to the wall; otherwise it overhangs
    const u0 = g.start <= maxFiller + EPS ? 0 : g.start - freeEndOverhang;
    const u1 = run.lengthIn - g.end <= maxFiller + EPS ? run.lengthIn : g.end + freeEndOverhang;
    const depth = Math.max(...g.items.map((i) => i.depth)) + frontOverhang;
    const segCut = cutouts.filter((c) => c.u + c.width > u0 + EPS && c.u < u1 - EPS);
    for (const c of segCut) {
      if (c.u < u0 + minCutoutEdge - EPS || c.u + c.width > u1 - minCutoutEdge + EPS)
        problems.push(`${c.kind ?? 'cutout'} at ${c.u}" is within ${minCutoutEdge}" of the countertop end`);
      if (!g.items.some((i) => c.u >= i.u - EPS && c.u + c.width <= i.u + i.width + EPS) && !spansTouching(g.items, c))
        problems.push(`${c.kind ?? 'cutout'} at ${c.u}" is not over a cabinet`);
    }
    const pieces = splitPieces(g.items, u0, u1, maxPieceLen, segCut, problems, idx);
    const lengthIn = u1 - u0;
    const areaSqFt = sqInToSqFt(lengthIn * depth);
    return {
      index: idx,
      u0,
      u1,
      lengthIn,
      depthIn: depth,
      backV: 0, // where the top starts behind the cabinets' backs (an island's seating overhang makes it negative)
      joinedTo: null, // a peninsula's top: the number of the wall whose counter it meets
      pieces,
      cutouts: segCut,
      backsplashLengthIn: lengthIn,
      backsplashHeightIn: backsplashHeight,
      areaSqFt,
      priceCents: Math.round(areaSqFt * pricePerSqFtCents),
    };
  });
  return { segments, problems, totalAreaSqFt: segments.reduce((s, x) => s + x.areaSqFt, 0), totalCents: segments.reduce((s, x) => s + x.priceCents, 0) };
}

// A cutout may straddle the boundary between touching cabinets.
function spansTouching(items, c) {
  let reach = c.u;
  for (const i of items) if (i.u <= reach + EPS && i.u + i.width > reach) reach = i.u + i.width;
  return reach >= c.u + c.width - EPS && items.some((i) => i.u <= c.u + EPS);
}

// Break a long top into pieces at cabinet boundaries, never through a cutout.
function splitPieces(items, u0, u1, maxLen, cutouts, problems, idx) {
  const seams = [...new Set(items.flatMap((i) => [i.u, i.u + i.width]))]
    .filter((x) => x > u0 + EPS && x < u1 - EPS && !cutouts.some((c) => x > c.u + EPS && x < c.u + c.width - EPS))
    .sort((a, b) => a - b);
  const pieces = [];
  let s = u0;
  while (u1 - s > maxLen + EPS) {
    const next = seams.filter((x) => x > s + EPS && x - s <= maxLen + EPS).pop();
    if (next === undefined) {
      problems.push(`countertop ${idx}: no valid seam within ${maxLen}" after ${s}"`);
      return pieces;
    }
    pieces.push({ u0: s, u1: next, lengthIn: next - s });
    s = next;
  }
  pieces.push({ u0: s, u1, lengthIn: u1 - s });
  return pieces;
}
