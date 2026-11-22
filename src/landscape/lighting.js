// @ts-check
// Landscape lighting: low-voltage (12 V) LED fixtures on circuits from a transformer. Each circuit's cable runs from the transformer
// through its fixtures (nearest first); the check gives the load, the voltage drop to the last fixture with all the load at the end
// (the cautious case), the transformer tap that brings the far fixture up to its minimum voltage, the cable's load limit and the
// transformer's load against 80 % of its rating, and the energy a year from the hours a night.
// WIRE RESISTANCES (COPPER, OHMS PER 1000 FT), CABLE LOAD LIMITS, THE 10.5 V FIXTURE MINIMUM, THE 80 % RULE, TAPS AND FIXTURE
// WATTS ARE STARTING VALUES TO CONFIRM with the fixture and transformer makers. Line-voltage wiring to the transformer needs a
// GFCI outlet and an electrician. Plan feet. Pure.

export const LIGHT_TYPES = {
  path: { label: 'Path light', watts: 3, letter: 'P' },
  up: { label: 'Up-light (spot)', watts: 5, letter: 'U' },
  well: { label: 'Well light', watts: 6, letter: 'W' },
  wash: { label: 'Wash light', watts: 8, letter: 'F' },
  step: { label: 'Step or wall light', watts: 2, letter: 'S' },
  string: { label: 'String lights (per run)', watts: 20, letter: 'L' },
  transformer: { label: 'Transformer', watts: 0, letter: 'T' },
};
export const WIRE = {
  12: { label: '12/2', ohms: 1.588, maxW: 192 },
  10: { label: '10/2', ohms: 0.999, maxW: 240 },
  8: { label: '8/2', ohms: 0.628, maxW: 300 },
};
export const TRANSFORMER_SIZES = [75, 150, 300, 600, 900];
export const TAPS = [12, 13, 14, 15];
export const MIN_VOLTS = 10.5;
export const SLACK = 1.1; // cable allowance for bends and loops

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const r2 = (v) => Math.round(v * 100) / 100;

export function normalizeLight(raw = {}) {
  const type = LIGHT_TYPES[raw.type] ? raw.type : 'path',
    T = LIGHT_TYPES[type];
  const circuits = {};
  if (type === 'transformer' && raw.circuits && typeof raw.circuits === 'object')
    for (const [k, v] of Object.entries(raw.circuits)) circuits[String(Math.round(Number(k)) || 1)] = { gauge: WIRE[v?.gauge] ? String(v.gauge) : '12' };
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? T.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    type,
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    watts: num(raw.watts, T.watts, 0, 500),
    circuit: Math.round(num(raw.circuit, 1, 1, 12)),
    transformer: String(raw.transformer ?? ''), // id of its transformer; the nearest when blank
    rating: type === 'transformer' ? num(raw.rating, 300, 25, 2000) : 0, // VA
    hours: num(raw.hours, 6, 0, 24), // a night, for a transformer's timer
    circuits,
  };
}
export const planLight = (input) => ({ light: normalizeLight(input), problems: [], notes: [], ok: true });

/** the cable route: from the transformer to the nearest fixture, then on to the nearest left, and so on */
export function cableRoute(from, fixtures) {
  const left = [...fixtures],
    route = [{ x: from.x, y: from.y }];
  let at = from,
    len = 0;
  while (left.length) {
    let bi = 0,
      bd = Infinity;
    left.forEach((f, i) => {
      const d = Math.hypot(f.x - at.x, f.y - at.y);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    const f = left.splice(bi, 1)[0];
    len += bd;
    route.push({ x: f.x, y: f.y });
    at = f;
  }
  return { points: route, length: r2(len * SLACK) };
}

/** voltage drop (V) for a load in watts at the end of a two-wire 12 V run of a length (ft) */
export function voltageDrop(watts, lengthFt, gauge) {
  const amps = watts / 12;
  return r2((2 * lengthFt * amps * WIRE[gauge].ohms) / 1000);
}

/**
 * Group the fixtures by transformer and circuit and check each.
 * @param {any[]} lights planLight results
 */
export function lightingSystem(lights) {
  const problems = [],
    notes = [];
  const trans = lights.filter((l) => l.light.type === 'transformer').map((l) => l.light),
    fixtures = lights.filter((l) => l.light.type !== 'transformer').map((l) => l.light);
  if (fixtures.length && !trans.length) problems.push('Add a transformer for the low-voltage lights');
  const nearest = (f) => trans.reduce((b, t) => (!b || Math.hypot(t.x - f.x, t.y - f.y) < Math.hypot(b.x - f.x, b.y - f.y) ? t : b), null);
  const out = [];
  for (const t of trans) {
    const mine = fixtures.filter((f) => (f.transformer && trans.some((q) => q.id === f.transformer) ? f.transformer === t.id : nearest(f)?.id === t.id));
    const circuits = [];
    for (const c of [...new Set(mine.map((f) => f.circuit))].sort((a, b) => a - b)) {
      const fs = mine.filter((f) => f.circuit === c),
        gauge = t.circuits[String(c)]?.gauge ?? '12',
        watts = r2(fs.reduce((a, f) => a + f.watts, 0)),
        route = cableRoute(t, fs),
        drop = voltageDrop(watts, route.length, gauge),
        need = MIN_VOLTS + drop,
        tap = TAPS.find((v) => v >= need) ?? null,
        label = `${t.name} circuit ${c}`;
      if (watts > WIRE[gauge].maxW)
        problems.push(`${label} carries ${watts} W on ${WIRE[gauge].label} cable, more than about ${WIRE[gauge].maxW} W; split it or use heavier cable`);
      if (tap === null)
        problems.push(
          `${label} drops ${drop} V over ${route.length} ft; even the 15 V tap leaves the last fixture under ${MIN_VOLTS} V: use heavier cable or a shorter run`,
        );
      circuits.push({
        circuit: c,
        gauge,
        fixtures: fs.length,
        watts,
        length: route.length,
        route: route.points,
        drop,
        tap,
        farVolts: tap === null ? r2(15 - drop) : r2(tap - drop),
      });
    }
    const load = r2(circuits.reduce((a, c) => a + c.watts, 0));
    if (load > t.rating * 0.8) problems.push(`${t.name} carries ${load} W, more than 80 % of its ${t.rating} VA; use a larger transformer or a second one`);
    const kwh = r2((load * t.hours * 365) / 1000);
    out.push({ transformer: t, circuits, load, kwhYear: kwh });
  }
  if (out.length) notes.push('The transformer plugs into a GFCI outdoor outlet with an in-use cover; line-voltage work needs an electrician');
  const counts = {};
  for (const f of fixtures) counts[f.type] = (counts[f.type] ?? 0) + 1;
  return {
    transformers: out,
    problems,
    notes,
    counts,
    watts: r2(fixtures.reduce((a, f) => a + f.watts, 0)),
    kwhYear: r2(out.reduce((a, t) => a + t.kwhYear, 0)),
  };
}
