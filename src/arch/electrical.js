// @ts-check
// Electrical plans: outlets, switches, lights, fans and alarms placed on the plan, with the switch-to-light wiring, a legend with counts,
// a circuit list and checks against the rules most US homes are built to:
//   - wall outlets so no point along a wall is more than 6 ft from one (NEC 210.52(A)), estimated here as one outlet per 12 ft of the
//     room's perimeter;
//   - GFCI protection in kitchens, bathrooms, laundries, garages, utility rooms and outdoors (NEC 210.8(A));
//   - at least one outlet in a bathroom (NEC 210.52(D));
//   - a wall switch that works a light in each habitable room, bathroom, hall and garage (NEC 210.70(A));
//   - a smoke alarm in each bedroom and on each level (IRC R314.3), and a carbon monoxide alarm when there is an attached garage or a
//     fuel-burning appliance (IRC R315.2).
// THESE ARE THE COMMONLY ADOPTED NEC AND IRC RULES AS STARTING VALUES TO CONFIRM with the edition the local authority has adopted and an
// electrician. Mounting heights and fixture watts are starting values too. Plan feet; heights in inches. Pure.
import { pointInPolygon } from '../core/rooms.js';

export const DEVICE_TYPES = {
  outlet: { label: 'Outlet (duplex)', symbol: 'outlet', group: 'outlet', height: 16, watts: 0 },
  gfci: { label: 'GFCI outlet', symbol: 'outlet', group: 'outlet', gfci: true, height: 16, watts: 0 },
  wpOutlet: { label: 'Weatherproof GFCI outlet', symbol: 'outlet', group: 'outlet', gfci: true, outdoor: true, height: 18, watts: 0 },
  outlet240: { label: '240 V outlet (range, dryer)', symbol: 'outlet240', group: 'outlet', height: 6, watts: 0 },
  switch: { label: 'Switch', symbol: 'S', group: 'switch', height: 48, watts: 0 },
  switch3: { label: 'Three-way switch', symbol: 'S3', group: 'switch', height: 48, watts: 0 },
  dimmer: { label: 'Dimmer', symbol: 'SD', group: 'switch', height: 48, watts: 0 },
  light: { label: 'Ceiling light', symbol: 'light', group: 'light', height: 0, watts: 60 },
  recessed: { label: 'Recessed light', symbol: 'recessed', group: 'light', height: 0, watts: 12 },
  pendant: { label: 'Pendant', symbol: 'P', group: 'light', height: 0, watts: 40 },
  wallLight: { label: 'Wall light (sconce)', symbol: 'wall', group: 'light', height: 72, watts: 40 },
  exterior: { label: 'Exterior light', symbol: 'wall', group: 'light', outdoor: true, height: 72, watts: 40 },
  fan: { label: 'Ceiling fan', symbol: 'fan', group: 'light', height: 0, watts: 75 },
  exhaust: { label: 'Exhaust fan', symbol: 'EF', group: 'light', height: 0, watts: 30 },
  smoke: { label: 'Smoke alarm', symbol: 'SA', group: 'alarm', height: 0, watts: 0 },
  co: { label: 'CO alarm', symbol: 'CO', group: 'alarm', height: 0, watts: 0 },
  combo: { label: 'Smoke and CO alarm', symbol: 'SC', group: 'alarm', height: 0, watts: 0 },
};
// rooms whose outlets need GFCI protection (NEC 210.8(A)); the outdoors is handled by where the outlet is
export const GFCI_USES = ['kitchen', 'bathroom', 'laundry', 'garage', 'utility'];
// rooms that need a switched light (NEC 210.70(A)(1) and (2))
export const SWITCHED_USES = ['bedroom', 'living', 'kitchen', 'dining', 'office', 'bathroom', 'laundry', 'hall', 'garage', 'utility'];
// rooms whose walls need outlets at 6 ft / 12 ft (NEC 210.52(A)): kitchens are counted too, though their counters have their own rule
export const SPACED_USES = ['bedroom', 'living', 'kitchen', 'dining', 'office'];
export const OUTLET_SPACING = 12; // ft of wall per outlet, from the 6 ft rule

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);

export function normalizeElectric(raw = {}) {
  const type = DEVICE_TYPES[raw.type] ? raw.type : 'outlet',
    T = DEVICE_TYPES[type];
  return {
    id: String(raw.id ?? ''),
    type,
    name: String(raw.name ?? T.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    circuit: Math.round(num(raw.circuit, 1, 1, 200)),
    height: num(raw.height, T.height, 0, 240), // inches above the floor; 0 for the ceiling
    watts: num(raw.watts, T.watts, 0, 5000),
    // a switch lists the ids of the lights, fans or outlets it works
    controls: T.group === 'switch' && Array.isArray(raw.controls) ? [...new Set(raw.controls.map(String))].slice(0, 40) : [],
  };
}
export const planElectric = (input) => ({ device: normalizeElectric(input), problems: [], notes: [], ok: true });

/**
 * The legend (types used with counts), the circuits, the switch legs to draw and the checks.
 * @param {{device: ReturnType<typeof normalizeElectric>}[]} planned
 * @param {{ rooms?: any[], levels?: {id:string,name?:string}[], fuelBurning?: boolean }} [opts]
 */
export function electricalSystem(planned, { rooms = [], levels = [], fuelBurning = false } = {}) {
  const devices = planned.map((p) => p.device),
    byId = new Map(devices.map((d) => [d.id, d])),
    problems = [],
    notes = [];
  // legend: only the types used, in the order of DEVICE_TYPES
  const legend = Object.entries(DEVICE_TYPES)
    .map(([type, T]) => ({ type, label: T.label, symbol: T.symbol, count: devices.filter((d) => d.type === type).length }))
    .filter((r) => r.count);
  // the switch legs: from each switch to what it works
  const legs = [];
  const switchesFor = new Map();
  for (const s of devices.filter((d) => DEVICE_TYPES[d.type].group === 'switch'))
    for (const id of s.controls) {
      const t = byId.get(id);
      if (!t || DEVICE_TYPES[t.type].group === 'switch' || DEVICE_TYPES[t.type].group === 'alarm') {
        problems.push(`${s.name}: it is set to work something that is not on the plan or cannot be switched`);
        continue;
      }
      legs.push({ from: s.id, to: t.id, a: { x: s.x, y: s.y }, b: { x: t.x, y: t.y }, levelId: s.levelId });
      if (!switchesFor.has(t.id)) switchesFor.set(t.id, []);
      switchesFor.get(t.id).push(s);
    }
  // three-way switches work in pairs: a light worked by a single three-way switch is wired wrong
  for (const [id, ss] of switchesFor) {
    const threes = ss.filter((s) => s.type === 'switch3').length;
    if (threes === 1) problems.push(`${byId.get(id).name}: three-way switches work in pairs; it has one`);
  }
  for (const s of devices.filter((d) => DEVICE_TYPES[d.type].group === 'switch'))
    if (!s.controls.length) notes.push(`${s.name}: it does not work anything yet; pick the lights it works`);
  // circuits: what is on each and the lighting load
  const circuits = [...new Set(devices.filter((d) => DEVICE_TYPES[d.type].group !== 'alarm').map((d) => d.circuit))]
    .sort((a, b) => a - b)
    .map((c) => {
      const on = devices.filter((d) => d.circuit === c && DEVICE_TYPES[d.type].group !== 'alarm');
      return {
        circuit: c,
        outlets: on.filter((d) => DEVICE_TYPES[d.type].group === 'outlet').length,
        lights: on.filter((d) => DEVICE_TYPES[d.type].group === 'light').length,
        switches: on.filter((d) => DEVICE_TYPES[d.type].group === 'switch').length,
        watts: on.reduce((a, d) => a + d.watts, 0),
        gfci: on.some((d) => DEVICE_TYPES[d.type].gfci),
      };
    });
  // a 15 A, 120 V circuit carries 1800 W; lighting held to 80 % of that is 1440 W (a starting value to confirm)
  for (const c of circuits)
    if (c.watts > 1440) problems.push(`Circuit ${c.circuit}: ${c.watts} W of lights and fans is more than 80 % of a 15 A circuit (1440 W)`);

  // room checks, only for rooms with a use set
  const inRoom = (d, r) => (!r.levelId || !d.levelId || r.levelId === d.levelId) && pointInPolygon({ x: d.x, y: d.y }, r.interior ?? r.polygon);
  const named = rooms.map((r, i) => ({ r, use: r.props?.use ?? 'other', name: r.props?.name || `${r.props?.use ?? 'Room'} ${i + 1}` }));
  const roomRows = [];
  for (const { r, use, name } of named) {
    if (use === 'other') continue;
    const here = devices.filter((d) => inRoom(d, r)),
      outlets = here.filter((d) => DEVICE_TYPES[d.type].group === 'outlet' && d.type !== 'outlet240'),
      need = SPACED_USES.includes(use) ? Math.max(1, Math.ceil((r.perimeter ?? 0) / OUTLET_SPACING - 1e-9)) : use === 'bathroom' ? 1 : 0;
    roomRows.push({ name, use, outlets: outlets.length, need, lights: here.filter((d) => DEVICE_TYPES[d.type].group === 'light').length });
    if (outlets.length < need)
      problems.push(
        `${name}: ${outlets.length} outlet${outlets.length === 1 ? '' : 's'}; about ${need} are needed so no point along the walls is more than 6 ft from one`,
      );
    if (GFCI_USES.includes(use)) {
      const plain = outlets.filter((d) => !DEVICE_TYPES[d.type].gfci);
      if (plain.length) problems.push(`${name}: ${plain.length} outlet${plain.length === 1 ? ' is' : 's are'} not GFCI; outlets here need GFCI protection`);
    }
    if (SWITCHED_USES.includes(use)) {
      const switched = here.some((d) => DEVICE_TYPES[d.type].group === 'switch' && d.controls.length);
      if (!switched) problems.push(`${name}: needs a wall switch that works a light`);
    }
    if (use === 'bedroom' && !here.some((d) => d.type === 'smoke' || d.type === 'combo')) problems.push(`${name}: a bedroom needs a smoke alarm inside it`);
  }
  // outlets outside every room are outdoors (when there are rooms on their level): they need to be weatherproof GFCI
  if (rooms.length)
    for (const d of devices.filter((x) => DEVICE_TYPES[x.type].group === 'outlet' && x.type !== 'outlet240'))
      if (!rooms.some((r) => inRoom(d, r)) && !DEVICE_TYPES[d.type].outdoor)
        problems.push(`${d.name}: it is outside the rooms, so it needs to be a weatherproof GFCI outlet`);
  // a smoke alarm on each level that has rooms
  const levelIds = [...new Set(rooms.map((r) => r.levelId).filter(Boolean))];
  for (const id of levelIds)
    if (!devices.some((d) => (d.type === 'smoke' || d.type === 'combo') && (!d.levelId || d.levelId === id))) {
      const lv = levels.find((l) => l.id === id);
      problems.push(`${lv?.name ?? 'A level'}: each level needs a smoke alarm`);
    }
  // carbon monoxide with an attached garage or a fuel-burning appliance
  const garage = named.some((x) => x.use === 'garage'),
    bedrooms = named.some((x) => x.use === 'bedroom');
  if ((garage || fuelBurning) && bedrooms && !devices.some((d) => d.type === 'co' || d.type === 'combo'))
    problems.push(`${garage ? 'There is an attached garage' : 'There is a fuel-burning appliance'}: put a carbon monoxide alarm outside each sleeping area`);
  if (devices.some((d) => d.type === 'smoke' || d.type === 'combo') && devices.filter((d) => d.type === 'smoke' || d.type === 'combo').length > 1)
    notes.push('Smoke alarms are interconnected so that one sounds them all');
  return { legend, legs, circuits, rooms: roomRows, problems, notes, count: devices.length };
}

/**
 * Snap a wall device (outlet, switch, wall light) to the face of the nearest wall within `reach` ft, on the side that was clicked.
 * @param {{x:number,y:number}} p
 * @param {{start:{x:number,y:number}, end:{x:number,y:number}, thickness?:number, levelId?:string}[]} walls thickness in feet
 */
export function snapToWallFace(p, walls, { reach = 1.5, levelId = '' } = {}) {
  let best = null;
  for (const w of walls) {
    if (levelId && w.levelId && w.levelId !== levelId) continue;
    const dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y,
      L = Math.hypot(dx, dy);
    if (L < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((p.x - w.start.x) * dx + (p.y - w.start.y) * dy) / (L * L))),
      cx = w.start.x + t * dx,
      cy = w.start.y + t * dy,
      d = Math.hypot(p.x - cx, p.y - cy);
    if (d > reach || (best && d >= best.d)) continue;
    // the side of the wall the click is on, then out to the face
    const nx = -dy / L,
      ny = dx / L,
      side = (p.x - cx) * nx + (p.y - cy) * ny >= 0 ? 1 : -1,
      half = (w.thickness ?? 0) / 2;
    best = { d, x: cx + side * half * nx, y: cy + side * half * ny };
  }
  return best ? { x: Math.round(best.x * 1000) / 1000, y: Math.round(best.y * 1000) / 1000, snapped: true } : { x: p.x, y: p.y, snapped: false };
}
