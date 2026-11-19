// @ts-check
// Railings: guards along open edges (a stair well, a balcony, a landing) and handrails with guards along the sides of a stair. A guard is a path of points in plan with a height; a stair railing follows
// a stair's flights up their slope. Each has a top rail, posts, balusters spaced so no gap reaches the stated limit, and checks for height, baluster gap and stairs with no handrail.
//
// THE LIMITS ARE THE COMMON RESIDENTIAL ONES, NOT YOUR CODE: a guard at least 36 in high, a stair handrail 34 to 38 in above the nosing line, no opening a 4 in sphere can pass through, a handrail on a stair
// of four or more risers. They are starting values: the code where you build, the loads the rail must carry and its fastening are not checked. Plan feet for positions, inches for sizes. Pure.
import { inchesToFeet } from '../core/scale.js';
import { planStair, flightFrames, stairOpeningPlan } from './stairs.js';
import { FINISHES } from '../furniture/furniture.js';

const r2 = (x) => Math.round(x * 100) / 100,
  r3 = (x) => Math.round(x * 1000) / 1000;
export const RAILING_RULES = { guardMin: 36, handrailMin: 34, handrailMax: 38, sphere: 4 };

export function normalizeRailing(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const kind = raw.kind === 'stair' ? 'stair' : 'guard',
    pts = Array.isArray(raw.points)
      ? raw.points.filter((p) => Number.isFinite(Number(p?.x)) && Number.isFinite(Number(p?.y))).map((p) => ({ x: Number(p.x), y: Number(p.y) }))
      : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? (kind === 'stair' ? 'Stair railing' : 'Guard')),
    levelId: String(raw.levelId ?? ''),
    kind,
    points: pts,
    stairId: String(raw.stairId ?? ''),
    side: ['a', 'b', 'both'].includes(raw.side) ? raw.side : 'both',
    height: n(raw.height, kind === 'stair' ? 36 : 36, 12, 60),
    postSpacing: n(raw.postSpacing, 5, 2, 10),
    balusterGap: n(raw.balusterGap, 3.75, 1, 8),
    finish: FINISHES[raw.finish] ? raw.finish : 'white',
  };
}

const BW = 1.25,
  POST = 3.5; // baluster and post widths, in

// the posts and balusters of one straight run in a vertical plane: a (start) and b (end) are points with their rail heights (feet above the base); nose(t) is the walking line under them
function layoutRun(a, b, r, base) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = Math.hypot(dx, dy);
  if (len < 1e-6) return { len: 0, posts: [], balusters: [] };
  const spacing = r.postSpacing,
    segs = Math.max(1, Math.ceil(len / spacing - 1e-9)),
    posts = [],
    balusters = [],
    rail = (t) => a.z + (b.z - a.z) * t,
    floor = (t) => (base ? base(t) : a.zb + (b.zb - a.zb) * t);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    posts.push({ x: a.x + dx * t, y: a.y + dy * t, z0: floor(t), z1: rail(t) + 0.1 });
  }
  const bw = inchesToFeet(BW),
    gap = inchesToFeet(r.balusterGap),
    post = inchesToFeet(POST),
    segLen = len / segs;
  for (let s = 0; s < segs; s++) {
    const clear = segLen - post,
      nB = Math.max(0, Math.ceil((clear - gap) / (bw + gap) - 1e-9)),
      gapReal = (clear - nB * bw) / (nB + 1);
    for (let k = 1; k <= nB; k++) {
      const t = (s + (post / 2 + gapReal * k + bw * (k - 0.5)) / segLen) / segs;
      balusters.push({ x: a.x + dx * t, y: a.y + dy * t, z0: floor(t) + 0.05, z1: rail(t) - 0.15, gap: r3(gapReal) });
    }
  }
  return { len, posts, balusters };
}

// stairs: Map of stair id -> planStair result (the app has them from buildArch)
export function planRailing(input, { stairs = new Map() } = {}) {
  const r = normalizeRailing(input),
    problems = [],
    notes = [],
    runs = [],
    posts = [],
    balusters = [];
  const H = inchesToFeet(r.height);
  if (r.kind === 'guard') {
    if (r.points.length < 2)
      return { railing: r, ok: false, problems: ['The guard needs at least two points'], notes, runs, posts, balusters, quantities: null };
    for (let i = 0; i + 1 < r.points.length; i++) {
      const a = { ...r.points[i], z: H, zb: 0 },
        b = { ...r.points[i + 1], z: H, zb: 0 };
      const L = layoutRun(a, b, r);
      if (L.len < 0.05) continue;
      runs.push({ a, b, length: r3(L.len), slope: 0 });
      posts.push(...L.posts);
      balusters.push(...L.balusters);
    }
    if (r.height < RAILING_RULES.guardMin - 1e-9) problems.push(`The guard is ${r.height} in high: ${RAILING_RULES.guardMin} in is the usual minimum`);
  } else {
    const sp = stairs.get(r.stairId);
    if (!sp) return { railing: r, ok: false, problems: ['This railing names a stair that is not there'], notes, runs, posts, balusters, quantities: null };
    const s = sp.stair,
      c = Math.cos((s.rotation * Math.PI) / 180),
      sn = Math.sin((s.rotation * Math.PI) / 180),
      T = sp.treadDepth,
      R = sp.riserHeight,
      w = s.width,
      inset = 1.5;
    const toPlan = (x, y) => ({ x: s.x + inchesToFeet(x * c - y * sn), y: s.y + inchesToFeet(x * sn + y * c) }),
      frames = flightFrames(sp),
      sides = r.side === 'both' ? [0, 1] : [r.side === 'a' ? 0 : 1];
    sp.flights.forEach((f, fi) => {
      const fr = frames[fi];
      for (const side of sides) {
        const across = side === 0 ? inset : w - inset,
          pt = (along) => toPlan(fr.x + fr.dir[0] * along + fr.across[0] * across, fr.y + fr.dir[1] * along + fr.across[1] * across),
          run = f.treads * T;
        const nose = (along) => inchesToFeet(f.startRise + (along * R) / T),
          A = { ...pt(0), z: nose(0) + H, zb: nose(0) },
          B = { ...pt(run), z: nose(run) + H, zb: nose(run) };
        const L = layoutRun(A, B, r);
        if (L.len < 0.05) continue;
        runs.push({ a: A, b: B, length: r3(Math.hypot(L.len, B.z - A.z)), slope: r3((B.z - A.z) / L.len), flight: fi, side });
        posts.push(...L.posts);
        balusters.push(...L.balusters);
      }
    });
    if (r.height < RAILING_RULES.handrailMin - 1e-9 || r.height > RAILING_RULES.handrailMax + 1e-9)
      problems.push(`The handrail is ${r.height} in above the nosing line: ${RAILING_RULES.handrailMin} to ${RAILING_RULES.handrailMax} in is the usual range`);
    notes.push('A handrail is gripped: a round rail 1 1/4 to 2 in across, or a profile with the same grip, is usual. The rail drawn here is a plain top rail.');
  }
  const gaps = balusters.map((b) => b.gap).filter((g) => g !== undefined);
  if (gaps.length && Math.max(...gaps) * 12 > RAILING_RULES.sphere + 1e-6)
    problems.push(`The balusters leave a ${r2(Math.max(...gaps) * 12)} in gap: a ${RAILING_RULES.sphere} in sphere must not pass through a guard`);
  if (r.balusterGap > RAILING_RULES.sphere) problems.push(`The baluster gap is set to ${r.balusterGap} in: ${RAILING_RULES.sphere} in is the usual limit`);
  notes.push('Height, spacing and post spacing are common starting values. The code where you build, the loads and the fastening of posts are not checked.');
  const total = runs.reduce((a, x) => a + x.length, 0);
  return {
    railing: r,
    ok: problems.length === 0,
    problems,
    notes,
    runs,
    posts,
    balusters,
    quantities: { railFeet: r2(total), posts: posts.length, balusters: balusters.length },
  };
}

// a guard around the stair well on the upper floor: the three sides of the opening that are not where the flight arrives (points in plan feet, one polyline)
export function openingGuardPoints(stairPlan) {
  const o = stairOpeningPlan(stairPlan),
    s = stairPlan.stair,
    c = Math.cos((s.rotation * Math.PI) / 180),
    sn = Math.sin((s.rotation * Math.PI) / 180),
    frames = flightFrames(stairPlan),
    last = stairPlan.flights.length - 1,
    f = stairPlan.flights[last],
    fr = frames[last];
  const along = f.treads * stairPlan.treadDepth,
    mid = { x: fr.x + fr.dir[0] * along + fr.across[0] * (s.width / 2), y: fr.y + fr.dir[1] * along + fr.across[1] * (s.width / 2) };
  const arrive = { x: s.x + inchesToFeet(mid.x * c - mid.y * sn), y: s.y + inchesToFeet(mid.x * sn + mid.y * c) };
  const corners = [
      { x: o.x0, y: o.y0 },
      { x: o.x1, y: o.y0 },
      { x: o.x1, y: o.y1 },
      { x: o.x0, y: o.y1 },
    ],
    edges = corners.map((p, i) => ({ i, a: p, b: corners[(i + 1) % 4], m: { x: (p.x + corners[(i + 1) % 4].x) / 2, y: (p.y + corners[(i + 1) % 4].y) / 2 } }));
  const open = edges.reduce((best, e) => (Math.hypot(e.m.x - arrive.x, e.m.y - arrive.y) < Math.hypot(best.m.x - arrive.x, best.m.y - arrive.y) ? e : best)),
    k = open.i; // the edge the flight arrives at stays open
  return [corners[(k + 1) % 4], corners[(k + 2) % 4], corners[(k + 3) % 4], corners[k]];
}
