// @ts-check
// Plumbing layouts: fixtures placed on the plan, and supply (cold and hot), drain and vent runs drawn as lines. Each run carries the fixtures
// that sit near it (within REACH ft of any of its segments); the checks then size it:
//   - drains by drainage fixture units (DFU) against the horizontal branch table (IPC Table 710.1(2)), with a toilet needing 3 in;
//   - drain slope at least 1/4 in per ft up to 2 1/2 in pipe and 1/8 in per ft for 3 in and larger (IPC 704.1);
//   - each fixture's trap within the usual distance of a vent (IPC Table 909.1: 1 1/4 in trap 5 ft, 1 1/2 in 6 ft, 2 in 8 ft, 3 in 12 ft);
//   - supply by water supply fixture units (WSFU) against simple size limits for a house (1/2 in to 4 WSFU, 3/4 in to 12, 1 in to 30).
// THE FIXTURE UNITS, TRAP SIZES, TABLES AND DISTANCES ARE THE COMMONLY ADOPTED IPC VALUES AS STARTING VALUES TO CONFIRM with the code the
// local authority has adopted (IPC or UPC) and a plumber. Supply sizing here is a rough check, not a pressure-loss design. Plan feet;
// pipe sizes in inches. Pure.

export const FIXTURES = {
  toilet: { label: 'Toilet (1.6 gpf tank)', letter: 'WC', dfu: 3, trap: 3, wsfu: 2.2, hot: false, w: 1.6, d: 2.4 },
  lavatory: { label: 'Bathroom sink', letter: 'L', dfu: 1, trap: 1.25, wsfu: 0.7, hot: true, w: 1.6, d: 1.4 },
  bathtub: { label: 'Bathtub', letter: 'T', dfu: 2, trap: 1.5, wsfu: 1.4, hot: true, w: 5, d: 2.5 },
  shower: { label: 'Shower', letter: 'SH', dfu: 2, trap: 2, wsfu: 1.4, hot: true, w: 3, d: 3 },
  kitchenSink: { label: 'Kitchen sink', letter: 'KS', dfu: 2, trap: 1.5, wsfu: 1.4, hot: true, w: 2.75, d: 1.75 },
  dishwasher: { label: 'Dishwasher', letter: 'DW', dfu: 2, trap: 1.5, wsfu: 1.4, hot: true, w: 2, d: 2 },
  washer: { label: 'Clothes washer', letter: 'CW', dfu: 3, trap: 2, wsfu: 1.4, hot: true, w: 2.25, d: 2.25 },
  laundrySink: { label: 'Laundry sink', letter: 'LS', dfu: 2, trap: 1.5, wsfu: 1.4, hot: true, w: 2, d: 1.75 },
  floorDrain: { label: 'Floor drain', letter: 'FD', dfu: 2, trap: 2, wsfu: 0, hot: false, w: 0.5, d: 0.5 },
  hoseBib: { label: 'Hose bib', letter: 'HB', dfu: 0, trap: 0, wsfu: 2.5, hot: false, w: 0.4, d: 0.4 },
  waterHeater: { label: 'Water heater', letter: 'WH', dfu: 0, trap: 0, wsfu: 0, hot: false, w: 2, d: 2 },
};
export const RUN_KINDS = {
  cold: { label: 'Cold water', size: 0.75 },
  hot: { label: 'Hot water', size: 0.75 },
  drain: { label: 'Drain', size: 3 },
  vent: { label: 'Vent', size: 1.5 },
};
export const PIPE_SIZES = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
// horizontal fixture branch: the most DFU a size carries (IPC Table 710.1(2)); 3 in carries at most two toilets
export const DRAIN_DFU = { 1.25: 1, 1.5: 3, 2: 6, 2.5: 12, 3: 20, 4: 160 };
// trap size to the farthest the vent may be (IPC Table 909.1)
export const TRAP_TO_VENT = { 1.25: 5, 1.5: 6, 2: 8, 3: 12, 4: 16 };
// supply size to the WSFU it carries in a house: a rough check
export const SUPPLY_WSFU = { 0.5: 4, 0.75: 12, 1: 30, 1.25: 50 };
export const REACH = 3; // ft from a run that a fixture connects to it
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (x) => Math.round(x * 100) / 100;
export const sizeLabel = (s) => ({ 0.5: '1/2', 0.75: '3/4', 1: '1', 1.25: '1 1/4', 1.5: '1 1/2', 2: '2', 2.5: '2 1/2', 3: '3', 4: '4' })[s] ?? String(s);

export function normalizeFixture(raw = {}) {
  const type = FIXTURES[raw.type] ? raw.type : 'lavatory';
  return {
    id: String(raw.id ?? ''),
    type,
    name: String(raw.name ?? FIXTURES[type].label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    rotation: num(raw.rotation, 0, -360, 360),
  };
}
export const planFixture = (input) => ({ fixture: normalizeFixture(input), problems: [], notes: [], ok: true });

export function normalizePlumbRun(raw = {}) {
  const kind = RUN_KINDS[raw.kind] ? raw.kind : 'drain',
    size = PIPE_SIZES.includes(Number(raw.size)) ? Number(raw.size) : RUN_KINDS[kind].size;
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    kind,
    name: String(raw.name ?? RUN_KINDS[kind].label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    size,
    slope: num(raw.slope, kind === 'drain' ? 0.25 : 0, 0, 2), // in per ft, drains only
    material: String(raw.material ?? (kind === 'cold' || kind === 'hot' ? 'PEX' : 'PVC')).slice(0, 40),
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 10, y: 0 })],
  };
}
export function planPlumbRun(input) {
  const line = normalizePlumbRun(input);
  const length = line.points.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - line.points[i].x, q.y - line.points[i].y), 0);
  return { line, length: r2(length), problems: [], notes: [], ok: true };
}

const segDist = (p, a, b) => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    L2 = dx * dx + dy * dy,
    t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
export const distToRun = (p, pts) => Math.min(...pts.slice(1).map((q, i) => segDist(p, pts[i], q)));

/**
 * The fixture schedule, each run's load and size check, the vent distances and the pipe takeoff.
 * @param {{fixture: ReturnType<typeof normalizeFixture>}[]} fixtures
 * @param {{line: ReturnType<typeof normalizePlumbRun>, length: number}[]} runs
 */
export function plumbingSystem(fixtures, runs) {
  const F = fixtures.map((f) => f.fixture),
    problems = [],
    notes = [];
  const sameLevel = (a, b) => !a.levelId || !b.levelId || a.levelId === b.levelId;
  const near = (r) => F.filter((f) => sameLevel(f, r.line) && distToRun(f, r.line.points) <= REACH + 1e-9);
  const runRows = runs.map((r) => {
    const L = r.line,
      on = near(r),
      row = { id: L.id, name: L.name, kind: L.kind, size: L.size, length: r.length, fixtures: on.length, dfu: 0, wsfu: 0, ok: true };
    if (L.kind === 'drain') {
      row.dfu = on.reduce((a, f) => a + FIXTURES[f.type].dfu, 0);
      const max = DRAIN_DFU[L.size] ?? 0,
        toilets = on.filter((f) => f.type === 'toilet').length,
        biggestTrap = Math.max(0, ...on.map((f) => FIXTURES[f.type].trap));
      if (row.dfu > max) problems.push(`${L.name}: ${row.dfu} DFU on a ${sizeLabel(L.size)} in drain, which carries ${max}`);
      if (toilets && L.size < 3) problems.push(`${L.name}: a drain serving a toilet needs to be at least 3 in`);
      if (L.size === 3 && toilets > 2) problems.push(`${L.name}: a 3 in branch serves at most two toilets; this one has ${toilets}`);
      if (biggestTrap > L.size) problems.push(`${L.name}: it is smaller than the ${sizeLabel(biggestTrap)} in trap of a fixture it serves`);
      const minSlope = L.size >= 3 ? 0.125 : 0.25;
      if (L.slope < minSlope - 1e-9)
        problems.push(`${L.name}: falls ${L.slope} in per ft; a ${sizeLabel(L.size)} in drain needs at least ${minSlope} in per ft`);
      row.drop = r2(L.slope * r.length);
    } else if (L.kind === 'cold' || L.kind === 'hot') {
      row.wsfu = r2(on.reduce((a, f) => a + (L.kind === 'hot' && !FIXTURES[f.type].hot ? 0 : FIXTURES[f.type].wsfu * (L.kind === 'hot' ? 0.75 : 1)), 0));
      const max = SUPPLY_WSFU[L.size] ?? Infinity;
      if (row.wsfu > max) problems.push(`${L.name}: about ${row.wsfu} WSFU on ${sizeLabel(L.size)} in pipe, which carries about ${max} in a house`);
    }
    row.ok = !problems.some((p) => p.startsWith(`${L.name}:`));
    return row;
  });
  // every fixture with a trap: a drain run near it and a vent within the trap's distance
  const drains = runs.filter((r) => r.line.kind === 'drain'),
    vents = runs.filter((r) => r.line.kind === 'vent');
  for (const f of F) {
    const T = FIXTURES[f.type];
    if (T.dfu > 0 && drains.length && !drains.some((r) => sameLevel(f, r.line) && distToRun(f, r.line.points) <= REACH + 1e-9))
      problems.push(`${f.name}: no drain run within ${REACH} ft`);
    if (T.trap > 0 && (drains.length || vents.length)) {
      const limit = TRAP_TO_VENT[T.trap] ?? 6,
        d = Math.min(Infinity, ...vents.filter((r) => sameLevel(f, r.line)).map((r) => distToRun(f, r.line.points)));
      if (d > limit + 1e-9)
        problems.push(
          `${f.name}: ${Number.isFinite(d) ? `the nearest vent is ${r2(d)} ft away` : 'there is no vent'}; a ${sizeLabel(T.trap)} in trap needs one within ${limit} ft`,
        );
    }
    if (
      T.hot &&
      runs.some((r) => r.line.kind === 'hot') &&
      !runs.some((r) => r.line.kind === 'hot' && sameLevel(f, r.line) && distToRun(f, r.line.points) <= REACH + 1e-9)
    )
      notes.push(`${f.name}: no hot water run within ${REACH} ft`);
  }
  // schedule and takeoff
  const schedule = Object.entries(FIXTURES)
    .map(([type, T]) => ({ type, label: T.label, letter: T.letter, count: F.filter((f) => f.type === type).length, dfu: T.dfu, wsfu: T.wsfu, trap: T.trap }))
    .filter((r) => r.count);
  const pipe = new Map();
  for (const r of runs) {
    const k = `${r.line.kind}|${r.line.size}|${r.line.material}`,
      cur = pipe.get(k) ?? { kind: r.line.kind, size: r.line.size, material: r.line.material, feet: 0 };
    cur.feet = r2(cur.feet + r.length);
    pipe.set(k, cur);
  }
  const totalDfu = F.reduce((a, f) => a + FIXTURES[f.type].dfu, 0),
    totalWsfu = r2(F.reduce((a, f) => a + FIXTURES[f.type].wsfu, 0));
  if (totalDfu > 0) notes.push(`${totalDfu} DFU in all: a 3 in building drain carries 42 at 1/4 in per ft and a 4 in carries 216 (IPC Table 710.1(1))`);
  if (F.some((f) => f.type === 'waterHeater'))
    notes.push('The water heater needs a relief valve with its discharge pipe, and an expansion tank where the supply has a check valve');
  return {
    schedule,
    runs: runRows,
    takeoff: [...pipe.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.size - b.size),
    totals: { fixtures: F.length, dfu: totalDfu, wsfu: totalWsfu },
    problems,
    notes,
  };
}
