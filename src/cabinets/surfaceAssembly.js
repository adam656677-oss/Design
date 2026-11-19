// @ts-check
import { buildCountertops } from './countertops.js';
import { lShapedTop } from './lcounter.js';
import { backsplashZones } from './backsplash.js';

// Inches and integer cents. L-pairs explicitly declare the existing lcounter
// local frame: A along +x and B along +y from the same inside corner.
// The caller is responsible for world placement and cabinet support.
export function buildSurfaceAssembly(runs, { countertop = {}, backsplash = {}, lCorners = [] } = {}) {
  if (!Array.isArray(runs)) throw new Error('Expected an array of runs');
  const byId = new Map(),
    used = new Set(),
    problems = [];
  for (const run of runs) {
    if (typeof run.id !== 'string' || !run.id || byId.has(run.id)) throw new Error('Run IDs must be unique non-empty strings');
    if (!Number.isFinite(run.lengthIn) || run.lengthIn <= 0 || !Array.isArray(run.items)) throw new Error(`Invalid run ${run.id}`);
    const topOptions = { ...countertop, ...(run.surfaceOptions?.countertop ?? {}) };
    const splashOptions = { ...backsplash, ...(run.surfaceOptions?.backsplash ?? {}) };
    for (const rate of [topOptions.pricePerSqFtCents ?? 0, splashOptions.pricePerSqFtCents ?? 0])
      if (!Number.isSafeInteger(rate) || rate < 0) throw new Error('Surface rates must be non-negative integer cents');
    const top = buildCountertops(run, topOptions);
    const splash = backsplashZones(run, top.segments, splashOptions);
    problems.push(...top.problems.map((p) => `${run.id}: ${p}`), ...splash.problems.map((p) => `${run.id}: ${p}`));
    byId.set(run.id, { run, top, splash, topOptions });
  }
  const corners = [];
  for (const pair of lCorners) {
    if (pair.frame !== 'local-origin') throw new Error('L-corner requires explicit frame: local-origin');
    if (pair.a === pair.b || !byId.has(pair.a) || !byId.has(pair.b)) throw new Error('L-corner needs two distinct known run IDs');
    if (used.has(pair.a) || used.has(pair.b)) throw new Error('A run cannot belong to multiple L-corners');
    const a = byId.get(pair.a),
      b = byId.get(pair.b);
    for (const entry of [a, b]) {
      if (entry.top.segments.length !== 1 || Math.abs(entry.top.segments[0].u0) > 1e-9)
        throw new Error('L-corner legs require one continuous top starting at the corner');
      if ((entry.topOptions.cutouts ?? []).length) throw new Error('L-corner cutouts are not implemented');
    }
    const rateA = a.topOptions.pricePerSqFtCents ?? 0,
      rateB = b.topOptions.pricePerSqFtCents ?? 0;
    if (rateA !== rateB) throw new Error('L-corner legs must use the same countertop rate');
    const limitA = a.topOptions.maxPieceLen ?? 120,
      limitB = b.topOptions.maxPieceLen ?? 120;
    const sa = a.top.segments[0],
      sb = b.top.segments[0];
    const top = lShapedTop(
      { length: sa.lengthIn, depth: sa.depthIn },
      { length: sb.lengthIn, depth: sb.depthIn },
      { seam: pair.seam ?? 'miter', buttPrimary: pair.buttPrimary ?? 'a', maxPieceLen: Math.min(limitA, limitB), pricePerSqFtCents: rateA },
    );
    problems.push(...top.problems.map((p) => `${pair.a}/${pair.b}: ${p}`));
    corners.push({ a: pair.a, b: pair.b, frame: pair.frame, top });
    used.add(pair.a);
    used.add(pair.b);
  }
  const straight = [...byId.values()].filter((v) => !used.has(v.run.id)).map((v) => ({ runId: v.run.id, ...v.top }));
  const splashes = [...byId.values()].map((v) => ({ runId: v.run.id, ...v.splash }));
  const countertopAreaSqFt = straight.reduce((s, r) => s + r.totalAreaSqFt, 0) + corners.reduce((s, r) => s + r.top.areaSqFt, 0);
  const countertopCents = straight.reduce((s, r) => s + r.totalCents, 0) + corners.reduce((s, r) => s + r.top.priceCents, 0);
  const backsplashAreaSqFt = splashes.reduce((s, r) => s + r.totalAreaSqFt, 0);
  const backsplashCents = splashes.reduce((s, r) => s + r.totalCents, 0);
  return {
    straight,
    corners,
    backsplashes: splashes,
    problems,
    valid: problems.length === 0,
    totals: problems.length ? null : { countertopAreaSqFt, countertopCents, backsplashAreaSqFt, backsplashCents, cents: countertopCents + backsplashCents },
  };
}
