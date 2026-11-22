// @ts-check
// Irrigation: sprinkler heads (spray, rotor, rotary nozzle, bubbler, drip) grouped in zones, pipe runs, and a check of each zone's
// flow against the water supply, the pipe velocity and friction, the pressure left at the heads, head-to-head coverage, and a
// weekly water budget from the evapotranspiration.
// THE PRECIPITATION RATES, OPERATING PRESSURES, EFFICIENCIES, THE 5 FT/S VELOCITY LIMIT, THE METER AND BACKFLOW LOSS, THE SUPPLY
// FLOW AND THE ET AND PLANT FACTORS ARE STARTING VALUES TO CONFIRM with the maker's nozzle charts, a pressure reading at the
// hose bib and local ET data. Friction uses Hazen-Williams. Plan feet; flow in gpm; pressure in psi. Pure.

// pr: nominal precipitation rate (in/h) of matched heads; psi: operating pressure; eff: distribution efficiency
export const HEAD_TYPES = {
  spray: { label: 'Spray', pr: 1.6, psi: 30, eff: 0.65, radius: 12 },
  rotor: { label: 'Rotor', pr: 0.5, psi: 45, eff: 0.7, radius: 35 },
  rotary: { label: 'Rotary nozzle', pr: 0.45, psi: 40, eff: 0.75, radius: 15 },
  bubbler: { label: 'Bubbler', pr: 0, psi: 20, eff: 0.8, radius: 1, gpm: 0.5 },
  drip: { label: 'Drip emitter', pr: 0, psi: 25, eff: 0.9, radius: 1, gpm: 1 / 60 },
};
// inside diameters (in) for PVC Class 200 and polyethylene (starting values: check the pipe maker's table)
export const PIPE_SIZES = {
  0.5: { label: '1/2 in', id: 0.68 },
  0.75: { label: '3/4 in', id: 0.93 },
  1: { label: '1 in', id: 1.19 },
  1.25: { label: '1 1/4 in', id: 1.53 },
  1.5: { label: '1 1/2 in', id: 1.79 },
  2: { label: '2 in', id: 2.23 },
};
export const PIPE_MATERIALS = { pvc: { label: 'PVC', c: 150 }, poly: { label: 'Polyethylene', c: 140 } };
export const VELOCITY_LIMIT = 5; // ft/s
// plant factors for the water budget (starting values)
export const PLANT_FACTORS = {
  lawn: { label: 'Lawn', kc: 0.8 },
  shrubs: { label: 'Shrubs and beds', kc: 0.5 },
  natives: { label: 'Native or low-water', kc: 0.3 },
};

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (v) => Math.round(v * 100) / 100;

/** the system: static pressure at the supply, the flow it can give, losses through the meter and backflow, and the peak ET */
export function normalizeIrrigation(raw) {
  if (!raw) return null;
  return {
    staticPsi: num(raw.staticPsi, 60, 10, 150),
    supplyGpm: num(raw.supplyGpm, 10, 1, 500),
    meterLossPsi: num(raw.meterLossPsi, 8, 0, 50),
    et: num(raw.et, 1.5, 0, 5), // in per week at the peak
    zoneNames:
      raw.zoneNames && typeof raw.zoneNames === 'object'
        ? Object.fromEntries(Object.entries(raw.zoneNames).map(([k, v]) => [String(k), String(v).slice(0, 40)]))
        : {},
    zonePlants:
      raw.zonePlants && typeof raw.zonePlants === 'object' ? Object.fromEntries(Object.entries(raw.zonePlants).filter(([, v]) => PLANT_FACTORS[v])) : {},
  };
}

export function normalizeHead(raw = {}) {
  const type = HEAD_TYPES[raw.type] ? raw.type : 'spray',
    T = HEAD_TYPES[type];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? T.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    type,
    zone: Math.round(num(raw.zone, 1, 1, 99)),
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    radius: num(raw.radius, T.radius, 0.5, 100),
    arc: num(raw.arc, 360, 10, 360), // degrees
    start: num(raw.start, 0, -360, 360), // degrees from plan +x, counter-clockwise, where the arc starts
    gpm: raw.gpm === '' || raw.gpm === null || raw.gpm === undefined ? null : num(raw.gpm, null, 0, 100), // a maker's flow overrides the estimate
  };
}

export function normalizeIrrPipe(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Pipe').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    zone: raw.zone === 0 || raw.zone === '0' || raw.zone === 'main' ? 0 : Math.round(num(raw.zone, 1, 1, 99)), // 0 is the mainline
    size: PIPE_SIZES[String(raw.size)] ? String(raw.size) : '0.75',
    material: PIPE_MATERIALS[raw.material] ? raw.material : 'pvc',
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 20, y: 0 })],
  };
}

/** a head's flow: the maker's figure if given, else from the precipitation rate over its share of a head-to-head square
 * spacing (a full circle at radius r spaced r apart serves r x r): gpm = PR x r x r x arc/360 / 96.25 */
export function headFlow(h) {
  const T = HEAD_TYPES[h.type];
  if (h.gpm !== null && h.gpm !== undefined) return h.gpm;
  if (T.gpm) return T.gpm;
  return (T.pr * h.radius * h.radius * (h.arc / 360)) / 96.25;
}
export const planHead = (input) => {
  const h = normalizeHead(input);
  return { head: h, gpm: r2(headFlow(h)), problems: [], notes: [], ok: true };
};
export const planIrrPipe = (input) => {
  const p = normalizeIrrPipe(input);
  const length = p.points.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - p.points[i].x, q.y - p.points[i].y), 0);
  return { pipe: p, length: r2(length), problems: [], notes: [], ok: true };
};

/** velocity (ft/s) and Hazen-Williams friction (psi per 100 ft) for a flow in a pipe */
export function pipeHydraulics(gpm, size, material = 'pvc') {
  const d = PIPE_SIZES[String(size)].id,
    C = PIPE_MATERIALS[material].c;
  const velocity = (0.4085 * gpm) / (d * d);
  const ftPer100 = (0.2083 * Math.pow(100 / C, 1.852) * Math.pow(gpm, 1.852)) / Math.pow(d, 4.8655);
  return { velocity: r2(velocity), psiPer100: r2(ftPer100 * 0.433) };
}

/**
 * Check every zone.
 * @param {any[]} heads planHead results
 * @param {any[]} pipes planIrrPipe results
 * @param {any} system normalizeIrrigation result (or null for the starting values)
 */
export function irrigationZones(heads, pipes, system) {
  const S = system ?? normalizeIrrigation({}),
    problems = [],
    notes = [],
    zones = [];
  const ids = [...new Set(heads.map((h) => h.head.zone))].sort((a, b) => a - b);
  const main = pipes.filter((p) => p.pipe.zone === 0);
  for (const z of ids) {
    const hs = heads.filter((h) => h.head.zone === z),
      ps = pipes.filter((p) => p.pipe.zone === z),
      name = S.zoneNames[String(z)] || `Zone ${z}`,
      types = [...new Set(hs.map((h) => h.head.type))],
      gpm = r2(hs.reduce((a, h) => a + h.gpm, 0));
    const zp = [],
      zn = [];
    if (types.length > 1)
      zp.push(
        `${name} mixes ${types.map((t) => HEAD_TYPES[t].label.toLowerCase()).join(' and ')} heads; they put down water at different rates, so give each its own zone`,
      );
    if (gpm > S.supplyGpm) zp.push(`${name} needs ${gpm} gpm but the supply gives ${S.supplyGpm} gpm; split it into more zones`);
    // pipe: the zone's flow through each lateral (the worst case: all of it at the valve), and the mainline carrying the largest zone
    let friction = 0,
      vmax = 0;
    for (const p of [...ps, ...main]) {
      const hy = pipeHydraulics(gpm, p.pipe.size, p.pipe.material);
      vmax = Math.max(vmax, hy.velocity);
      friction += (hy.psiPer100 * p.length) / 100;
      if (hy.velocity > VELOCITY_LIMIT)
        zp.push(
          `${name}: ${p.pipe.name} (${PIPE_SIZES[p.pipe.size].label}) carries ${gpm} gpm at ${hy.velocity} ft/s; keep it under ${VELOCITY_LIMIT} ft/s with a larger pipe`,
        );
    }
    const need = Math.max(...hs.map((h) => HEAD_TYPES[h.head.type].psi)),
      left = r2(S.staticPsi - S.meterLossPsi - friction);
    if (left < need)
      zp.push(`${name}: about ${left} psi is left at the heads after the meter and ${r2(friction)} psi of pipe friction; the heads need ${need} psi`);
    else if (left > need * 1.5 && types.some((t) => t === 'spray' || t === 'drip'))
      zn.push(`${name}: about ${left} psi at the heads; fit pressure-regulating heads or a regulator to stop misting`);
    // head-to-head: each spraying head should throw to its nearest neighbour in the zone
    const throwers = hs.filter((h) => HEAD_TYPES[h.head.type].pr > 0);
    let gaps = 0;
    for (const h of throwers) {
      const others = throwers.filter((o) => o !== h);
      if (!others.length) continue;
      const d = Math.min(...others.map((o) => Math.hypot(o.head.x - h.head.x, o.head.y - h.head.y)));
      if (d > h.head.radius * 1.1) gaps++;
    }
    if (gaps) zn.push(`${name}: ${gaps} head${gaps > 1 ? 's do' : ' does'} not reach the next head; space them head to head for even watering`);
    // the weekly budget at the peak: the plants' need over the efficiency, the minutes to put it down, the gallons that takes
    const kc = PLANT_FACTORS[S.zonePlants[String(z)] ?? (types.includes('drip') || types.includes('bubbler') ? 'shrubs' : 'lawn')].kc,
      eff = Math.min(...hs.map((h) => HEAD_TYPES[h.head.type].eff)),
      depth = (S.et * kc) / eff;
    let minutes = null;
    const prs = throwers.map((h) => HEAD_TYPES[h.head.type].pr);
    if (prs.length) minutes = Math.round((depth / (prs.reduce((a, b) => a + b, 0) / prs.length)) * 60);
    else {
      // drip and bubblers: water each plant's root zone; a starting value of 1 sq ft of root zone per emitter, 4 per bubbler
      const area = hs.reduce((a, h) => a + (h.head.type === 'bubbler' ? 4 : 1), 0);
      minutes = gpm > 0 ? Math.round((depth * area * 0.623) / gpm) : null;
    }
    const gallons = minutes === null ? null : Math.round(gpm * minutes);
    zones.push({
      zone: z,
      name,
      heads: hs.length,
      types,
      gpm,
      velocity: r2(vmax),
      friction: r2(friction),
      pressureLeft: left,
      needPsi: need,
      depth: r2(depth),
      minutesPerWeek: minutes,
      gallonsPerWeek: gallons,
      problems: zp,
      notes: zn,
    });
    problems.push(...zp);
    notes.push(...zn);
  }
  const weekly = zones.reduce((a, z) => a + (z.gallonsPerWeek ?? 0), 0);
  return { zones, problems, notes, gallonsPerWeek: weekly, system: S };
}

/** the outline of a head's throw: a circle, or a wedge for a part circle, for the plan */
export function throwOutline(h, seg = 24) {
  if (h.arc >= 360) return null;
  const a0 = (h.start * Math.PI) / 180,
    a1 = ((h.start + h.arc) * Math.PI) / 180,
    n = Math.max(2, Math.ceil((seg * h.arc) / 360));
  const pts = [{ x: h.x, y: h.y }];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push({ x: r2(h.x + h.radius * Math.cos(a)), y: r2(h.y + h.radius * Math.sin(a)) });
  }
  return pts;
}
