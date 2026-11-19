// @ts-check
// L-shaped countertop at an inside corner. Corner frame (same as corners.js): corner at the origin,
// run A along +x, run B along +y, both tops reaching the walls. Inches; money in integer cents.
import { sqInToSqFt } from '../core/scale.js';
const EPS = 1e-9;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const area = (p) =>
  Math.abs(
    p.reduce((s, a, i) => {
      const b = p[(i + 1) % p.length];
      return s + (a.x * b.y - b.x * a.y);
    }, 0),
  ) / 2;
const bbox = (p) => {
  const xs = p.map((q) => q.x),
    ys = p.map((q) => q.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

export function lShapedTop(a, b, { seam = 'miter', buttPrimary = 'a', maxPieceLen = 120, pricePerSqFtCents = 0 } = {}) {
  if (!['miter', 'butt', 'none'].includes(seam)) throw new Error(`Unknown seam type: ${seam}`);
  if (!['a', 'b'].includes(buttPrimary)) throw new Error('buttPrimary must be "a" or "b"');
  for (const [n, r] of [
    ['A', a],
    ['B', b],
  ])
    if (!(r.length > 0) || !(r.depth > 0)) throw new Error(`Run ${n} needs a positive length and depth`);
  if (!(a.length > b.depth + EPS)) throw new Error("Run A's top must extend past run B's depth");
  if (!(b.length > a.depth + EPS)) throw new Error("Run B's top must extend past run A's depth");
  const aL = a.length,
    aD = a.depth,
    bL = b.length,
    bD = b.depth;
  const outline = [
    { x: 0, y: 0 },
    { x: aL, y: 0 },
    { x: aL, y: aD },
    { x: bD, y: aD },
    { x: bD, y: bL },
    { x: 0, y: bL },
  ];
  const problems = [];
  let pieces,
    seamLengthIn = 0;
  if (seam === 'none') pieces = [outline];
  else if (seam === 'miter') {
    pieces = [
      [
        { x: 0, y: 0 },
        { x: aL, y: 0 },
        { x: aL, y: aD },
        { x: bD, y: aD },
      ],
      [
        { x: 0, y: 0 },
        { x: bD, y: aD },
        { x: bD, y: bL },
        { x: 0, y: bL },
      ],
    ];
    seamLengthIn = Math.hypot(bD, aD);
  } else if (buttPrimary === 'a') {
    pieces = [
      [
        { x: 0, y: 0 },
        { x: aL, y: 0 },
        { x: aL, y: aD },
        { x: 0, y: aD },
      ],
      [
        { x: 0, y: aD },
        { x: bD, y: aD },
        { x: bD, y: bL },
        { x: 0, y: bL },
      ],
    ];
    seamLengthIn = bD;
  } else {
    pieces = [
      [
        { x: 0, y: 0 },
        { x: bD, y: 0 },
        { x: bD, y: bL },
        { x: 0, y: bL },
      ],
      [
        { x: bD, y: 0 },
        { x: aL, y: 0 },
        { x: aL, y: aD },
        { x: bD, y: aD },
      ],
    ];
    seamLengthIn = aD;
  }
  const sized = pieces.map((p, i) => {
    const bb = bbox(p),
      longest = Math.max(bb.w, bb.h);
    if (longest > maxPieceLen + EPS) problems.push(`piece ${i + 1} is ${r4(longest)}" long; the limit is ${maxPieceLen}"`);
    return { polygon: p, areaSqIn: r4(area(p)), longestIn: r4(longest) };
  });
  const areaSqIn = aL * aD + bD * (bL - aD);
  const perimeter = aL + aD + (aL - bD) + (bL - aD) + bD + bL;
  const areaSqFt = sqInToSqFt(areaSqIn);
  return {
    outline,
    insideCorner: { x: bD, y: aD },
    seam,
    seamLengthIn: r4(seamLengthIn),
    pieces: sized,
    problems,
    areaSqIn: r4(areaSqIn),
    areaSqFt,
    finishedEdgeIn: r4(perimeter - aL - bL),
    backsplashRuns: [
      { wall: 'A', lengthIn: aL },
      { wall: 'B', lengthIn: bL },
    ],
    priceCents: Math.round(areaSqFt * pricePerSqFtCents),
  };
}
