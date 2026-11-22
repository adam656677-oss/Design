// @ts-check
// Drainage: swales and berms that shape the proposed ground, catch basins, dry wells and outlets, drain pipes (downspout and drain runs)
// with their slope and capacity, and a basic runoff check by the rational method (Q = C i A).
// THE MINIMUM PIPE SLOPE (1 %, 1/8 IN PER FT), THE MINIMUM SWALE FALL (1 %), MANNING'S n (0.011 FOR SMOOTH PVC), THE RUNOFF COEFFICIENTS,
// THE COVER OVER PIPES AND THE DESIGN RAINFALL INTENSITY ARE STARTING VALUES TO CONFIRM with the local code, the local rainfall data and a
// civil engineer. This is a check of the idea, not a drainage design. Plan feet. Pure.

export const PIPE_MIN_SLOPE = 1; // percent
export const SWALE_MIN_SLOPE = 1; // percent
export const MANNING_N = 0.011;
// runoff coefficients (rational method), typical published ranges' middle values
export const RUNOFF_C = { roof: 0.95, paving: 0.9, gravel: 0.6, lawn: 0.25, beds: 0.3, natural: 0.25 };
export const DRAIN_KINDS = {
  basin: { label: 'Catch basin', letter: 'CB' },
  drywell: { label: 'Dry well', letter: 'DW' },
  outlet: { label: 'Outlet (daylight or street)', letter: 'OUT' },
  downspout: { label: 'Downspout', letter: 'DS' },
};

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const runLen = (P) => P.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - P[i].x, q.y - P[i].y), 0);

export function normalizeSwale(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  const kind = raw.kind === 'berm' ? 'berm' : 'swale';
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? (kind === 'berm' ? 'Berm' : 'Swale')).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    kind,
    depth: num(raw.depth, kind === 'berm' ? 1.5 : 0.75, 0.1, 10), // ft below (swale) or above (berm) the ground
    width: num(raw.width, kind === 'berm' ? 8 : 6, 1, 50), // ft, side to side
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 30, y: 0 })],
  };
}
export const planSwale = (input) => {
  const s = normalizeSwale(input);
  return { swale: s, length: r2(runLen(s.points)), problems: [], notes: [], ok: true };
};

export function normalizeDrain(raw = {}) {
  const kind = DRAIN_KINDS[raw.kind] ? raw.kind : 'basin';
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? DRAIN_KINDS[kind].label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    kind,
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    depth: num(raw.depth, kind === 'drywell' ? 4 : kind === 'basin' ? 2 : 1, 0, 30), // ft from the rim to the invert
  };
}
export const planDrain = (input) => ({ drain: normalizeDrain(input), problems: [], notes: [], ok: true });

export function normalizeDrainRun(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Drain pipe').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    size: num(raw.size, 4, 2, 24), // inches, inside diameter
    cover: num(raw.cover, 1, 0.25, 10), // ft of soil over the pipe where it starts (a starting value)
    serves: num(raw.serves, 600, 0, 1e7), // sq ft of roof or paving draining into it
    c: num(raw.c, RUNOFF_C.roof, 0.05, 1),
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 30, y: 0 })],
  };
}
export const planDrainRun = (input) => {
  const r = normalizeDrainRun(input);
  return { run: r, length: r2(runLen(r.points)), problems: [], notes: [], ok: true };
};

/** full-flow capacity (cfs) of a round pipe by Manning: Q = (1.49 / n) A R^(2/3) S^(1/2) */
export function pipeCapacity(diameterIn, slopePercent, n = MANNING_N) {
  const D = diameterIn / 12,
    A = (Math.PI * D * D) / 4,
    R = D / 4,
    S = Math.max(0, slopePercent) / 100;
  return r3((1.49 / n) * A * Math.pow(R, 2 / 3) * Math.sqrt(S));
}

/** rational method peak runoff (cfs) from an area in sq ft at an intensity in in/h: Q = C i A, A in acres */
export const rationalQ = (c, intensity, sqft) => r3((c * intensity * sqft) / 43560);

/** the ground under a swale or berm, as extra points for the proposed surface: the centre line lowered or raised, the edges at the ground */
export function swalePoints(sw, groundAt) {
  const out = [],
    P = sw.points,
    sign = sw.kind === 'berm' ? 1 : -1;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i],
      b = P[i + 1],
      L = Math.hypot(b.x - a.x, b.y - a.y) || 1,
      n = Math.max(1, Math.ceil(L / 5)),
      nx = -(b.y - a.y) / L,
      ny = (b.x - a.x) / L;
    for (let k = 0; k <= n; k++) {
      if (i > 0 && k === 0) continue;
      const q = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n },
        z = groundAt(q.x, q.y);
      if (z === null) continue;
      out.push({ ...q, z: z + sign * sw.depth });
      for (const s of [-1, 1]) {
        const e = { x: q.x + nx * s * (sw.width / 2), y: q.y + ny * s * (sw.width / 2) },
          ze = groundAt(e.x, e.y);
        if (ze !== null) out.push({ ...e, z: ze });
      }
    }
  }
  return out;
}

/**
 * Check the drainage: swale bottoms fall along their run, pipes fall at least the minimum and carry the runoff from what they serve,
 * and the runoff from the site before and after the work.
 * @param {{ swales: any[], drains: any[], runs: any[], groundAt: ((x:number,y:number)=>number|null) | null, areas: { roof: number, paving: number, gravel: number, lawn: number, beds: number, site: number }, intensity: number }} input
 */
export function drainageReport({ swales, drains, runs, groundAt, areas, intensity }) {
  const problems = [],
    notes = [];
  // swales: the bottom (ground minus depth) along the run must keep falling
  const swaleRows = swales.map((sp) => {
    const s = sp.swale;
    if (s.kind === 'berm' || !groundAt) return { swale: s, fall: null, slope: null };
    const P = s.points,
      zs = [];
    let d = 0;
    for (let i = 0; i < P.length; i++) {
      if (i) d += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
      const z = groundAt(P[i].x, P[i].y);
      if (z !== null) zs.push({ d, z: z - s.depth });
    }
    if (zs.length < 2) return { swale: s, fall: null, slope: null };
    const fall = zs[0].z - zs.at(-1).z,
      slope = (Math.abs(fall) / (zs.at(-1).d - zs[0].d || 1)) * 100;
    let rises = false;
    const dir = Math.sign(fall) || 1;
    for (let i = 1; i < zs.length; i++) if ((zs[i - 1].z - zs[i].z) * dir < -0.05) rises = true;
    if (slope < SWALE_MIN_SLOPE - 1e-9)
      problems.push(`${s.name} falls only ${r2(slope)} % along its length; a swale needs about ${SWALE_MIN_SLOPE} % to carry water away (a starting value)`);
    if (rises) problems.push(`${s.name} rises and falls along its length, so water will stand in its low places: regrade it to fall one way`);
    return { swale: s, fall: r2(Math.abs(fall)), slope: r2(slope), toEnd: dir > 0 };
  });
  // drains: rim from the ground, invert below it
  const drainRows = drains.map((dp) => {
    const d = dp.drain,
      rim = groundAt ? groundAt(d.x, d.y) : null;
    return { drain: d, rim, invert: rim === null ? null : r2(rim - d.depth) };
  });
  // pipes: the invert at each end (at a drain when one is within 2 ft, else the ground minus the cover), slope, capacity against runoff
  const near = (q) => drainRows.find((r) => Math.hypot(r.drain.x - q.x, r.drain.y - q.y) <= 2 && r.invert !== null) ?? null;
  const runRows = runs.map((rp) => {
    const r = rp.run,
      a = r.points[0],
      b = r.points.at(-1),
      ga = groundAt ? groundAt(a.x, a.y) : null,
      gb = groundAt ? groundAt(b.x, b.y) : null,
      ia = near(a)?.invert ?? (ga === null ? null : ga - r.cover),
      ib = near(b)?.invert ?? (gb === null ? null : gb - r.cover - (rp.length * PIPE_MIN_SLOPE) / 100);
    const slope = ia === null || ib === null ? null : r2(((ia - ib) / (rp.length || 1)) * 100),
      flow = rationalQ(r.c, intensity, r.serves),
      cap = slope === null || slope <= 0 ? null : pipeCapacity(r.size, slope);
    if (slope !== null && slope < PIPE_MIN_SLOPE - 1e-9)
      problems.push(
        `${r.name} ${slope <= 0 ? 'runs uphill' : `falls only ${slope} %`}; a drain pipe needs at least ${PIPE_MIN_SLOPE} % (1/8 in per ft): lower its end or move the outlet`,
      );
    if (cap !== null && cap < flow)
      problems.push(`${r.name} (${r.size} in at ${slope} %) carries about ${cap} cfs full but ${r.serves} sq ft gives ${flow} cfs: use a larger pipe`);
    const outEnd = near(b);
    if (outEnd && outEnd.drain.kind === 'drywell')
      notes.push(`${r.name} ends in ${outEnd.drain.name}: a dry well works only where the soil drains; a percolation test decides its size`);
    return { run: r, length: rp.length, startInvert: ia === null ? null : r2(ia), endInvert: ib === null ? null : r2(ib), slope, flow, capacity: cap };
  });
  // runoff: before (all of the site as natural ground) and after (roofs, paving, gravel, lawn, beds, the rest natural)
  const hard = areas.roof + areas.paving + areas.gravel + areas.lawn + areas.beds,
    rest = Math.max(0, areas.site - hard);
  const before = rationalQ(RUNOFF_C.natural, intensity, Math.max(areas.site, hard));
  const after = r3(
    rationalQ(RUNOFF_C.roof, intensity, areas.roof) +
      rationalQ(RUNOFF_C.paving, intensity, areas.paving) +
      rationalQ(RUNOFF_C.gravel, intensity, areas.gravel) +
      rationalQ(RUNOFF_C.lawn, intensity, areas.lawn) +
      rationalQ(RUNOFF_C.beds, intensity, areas.beds) +
      rationalQ(RUNOFF_C.natural, intensity, rest),
  );
  // the extra volume in one hour of the design storm, a rough first size for holding water back on the site
  const extraCuFt = r2(Math.max(0, after - before) * 3600);
  const runoff = {
    intensity,
    areas: { ...areas, rest: r2(rest) },
    before,
    after,
    increase: r3(after - before),
    extraCuFt,
    extraGallons: Math.round(extraCuFt * 7.48052),
  };
  if (runoff.increase > 0)
    notes.push(
      `The work adds about ${runoff.increase} cfs of runoff at ${intensity} in/h; holding back one hour of it takes about ${extraCuFt} cu ft (${runoff.extraGallons.toLocaleString('en-US')} gal). Many places require it: check the local stormwater rules`,
    );
  return { swales: swaleRows, drains: drainRows, runs: runRows, runoff, problems, notes, ok: problems.length === 0 };
}
