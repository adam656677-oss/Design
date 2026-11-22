// @ts-check
// HVAC layouts: equipment (furnace or air handler, heat pump or condenser outside, ductless heads, thermostat), supply registers and return
// grilles placed on the plan, and supply and return ducts drawn as runs. A duct carries the registers or grilles within REACH ft of it.
// The checks are a rough first pass:
//   - each room with a use gets an airflow target from its floor area (CFM_PER_SQFT), shared among the supply registers in it, and needs
//     at least one supply (closets and halls excepted);
//   - each level with supplies needs a return, and a bedroom with a supply but no return needs a return path (a jumper or transfer grille);
//   - each duct's velocity at the airflow it carries against the usual limits (supply trunk 900 fpm, branch 700, return 700), with the
//     smallest round size that keeps under the limit;
//   - the equipment's capacity against the total airflow at 400 CFM a ton.
// THIS IS NOT A MANUAL J LOAD OR A MANUAL D DUCT DESIGN: 1 CFM A SQ FT, 400 CFM A TON AND THE VELOCITY LIMITS ARE STARTING VALUES TO
// CONFIRM with a load calculation and an HVAC designer. Plan feet; duct sizes in inches. Pure.
import { pointInPolygon } from '../core/rooms.js';

export const HVAC_TYPES = {
  supply: { label: 'Supply register', letter: 'S', group: 'register' },
  return: { label: 'Return grille', letter: 'R', group: 'return' },
  furnace: { label: 'Furnace', letter: 'F', group: 'equipment', tons: 3 },
  airHandler: { label: 'Air handler', letter: 'AH', group: 'equipment', tons: 3 },
  condenser: { label: 'Condenser or heat pump (outside)', letter: 'HP', group: 'outdoor', tons: 3 },
  miniSplit: { label: 'Ductless head', letter: 'MS', group: 'ductless', tons: 0.75 },
  thermostat: { label: 'Thermostat', letter: 'T', group: 'control' },
};
export const DUCT_KINDS = { supply: { label: 'Supply duct', size: 8 }, return: { label: 'Return duct', size: 14 } };
export const ROUND_SIZES = [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24];
export const VELOCITY = { trunk: 900, branch: 700, return: 700 }; // fpm
export const CFM_PER_SQFT = 1;
export const CFM_PER_TON = 400;
export const REACH = 3;
const NO_SUPPLY_USES = ['closet', 'hall', 'other'];
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

export function normalizeHvac(raw = {}) {
  const type = HVAC_TYPES[raw.type] ? raw.type : 'supply',
    T = HVAC_TYPES[type];
  return {
    id: String(raw.id ?? ''),
    type,
    name: String(raw.name ?? T.label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    x: num(raw.x, 0, -1e5, 1e5),
    y: num(raw.y, 0, -1e5, 1e5),
    // a register's airflow; blank shares the room's target among its registers
    cfm: raw.cfm === '' || raw.cfm === null || raw.cfm === undefined ? null : num(raw.cfm, null, 0, 5000),
    // equipment capacity in tons
    tons: T.tons ? num(raw.tons, T.tons, 0.5, 10) : null,
  };
}
export const planHvac = (input) => ({ unit: normalizeHvac(input), problems: [], notes: [], ok: true });

export function normalizeDuct(raw = {}) {
  const kind = DUCT_KINDS[raw.kind] ? raw.kind : 'supply',
    pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    kind,
    name: String(raw.name ?? DUCT_KINDS[kind].label).slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    size: ROUND_SIZES.includes(Number(raw.size)) ? Number(raw.size) : DUCT_KINDS[kind].size, // round diameter, in
    trunk: raw.trunk === true,
    material: String(raw.material ?? 'Sheet metal').slice(0, 40),
    points: pts.length >= 2 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 10, y: 0 })],
  };
}
export function planDuct(input) {
  const duct = normalizeDuct(input),
    length = duct.points.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - duct.points[i].x, q.y - duct.points[i].y), 0);
  return { duct, length: r2(length), problems: [], notes: [], ok: true };
}

const segDist = (p, a, b) => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    L2 = dx * dx + dy * dy,
    t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const distTo = (p, pts) => Math.min(...pts.slice(1).map((q, i) => segDist(p, pts[i], q)));
/** velocity in a round duct, fpm */
export const velocity = (cfm, diameterIn) => cfm / ((Math.PI * (diameterIn / 2) ** 2) / 144);
/** the smallest round size that keeps the velocity at or under the limit */
export const roundSizeFor = (cfm, limit) => ROUND_SIZES.find((d) => velocity(cfm, d) <= limit + 1e-9) ?? null;

/**
 * Room targets, register airflows, duct loads and checks.
 * @param {{unit: ReturnType<typeof normalizeHvac>}[]} units
 * @param {{duct: ReturnType<typeof normalizeDuct>, length: number}[]} ducts
 * @param {{ rooms?: any[], levels?: {id:string,name?:string}[], cfmPerSqft?: number }} [opts]
 */
export function hvacSystem(units, ducts, { rooms = [], levels = [], cfmPerSqft = CFM_PER_SQFT } = {}) {
  const U = units.map((u) => u.unit),
    problems = [],
    notes = [];
  const sameLevel = (a, b) => !a.levelId || !b.levelId || a.levelId === b.levelId;
  const inRoom = (u, r) => (!r.levelId || !u.levelId || r.levelId === u.levelId) && pointInPolygon({ x: u.x, y: u.y }, r.interior ?? r.polygon);
  const supplies = U.filter((u) => u.type === 'supply'),
    returns = U.filter((u) => u.type === 'return');
  // each supply's airflow: its own, else its room's target shared among the room's supplies that have none
  const cfmOf = new Map();
  const roomRows = [];
  rooms.forEach((r, i) => {
    const use = r.props?.use ?? 'other',
      name = r.props?.name || `${use} ${i + 1}`,
      target = Math.round((r.area ?? 0) * cfmPerSqft),
      here = supplies.filter((u) => inRoom(u, r)),
      set = here.filter((u) => u.cfm !== null),
      unset = here.filter((u) => u.cfm === null),
      left = Math.max(0, target - set.reduce((a, u) => a + u.cfm, 0));
    for (const u of set) cfmOf.set(u.id, u.cfm);
    for (const u of unset) cfmOf.set(u.id, Math.round(left / unset.length));
    if (use === 'other') return;
    const supplied = here.reduce((a, u) => a + cfmOf.get(u.id), 0);
    roomRows.push({ name, use, area: r2(r.area ?? 0), target, registers: here.length, cfm: supplied });
    if (!here.length && !NO_SUPPLY_USES.includes(use) && supplies.length) problems.push(`${name}: no supply register (about ${target} CFM)`);
    else if (here.length && supplied < target * 0.8) problems.push(`${name}: its registers give ${supplied} CFM; about ${target} CFM is wanted`);
    if (use === 'bedroom' && here.length && !returns.some((u) => inRoom(u, r)))
      notes.push(
        `${name}: no return grille in the room: give it a return path (a jumper duct or transfer grille) so the closed door does not choke the supply`,
      );
  });
  for (const u of supplies) if (!cfmOf.has(u.id)) cfmOf.set(u.id, u.cfm ?? 0);
  const totalCfm = supplies.reduce((a, u) => a + cfmOf.get(u.id), 0);
  // returns share the supply airflow of their level
  const returnCfm = new Map();
  for (const u of returns) {
    const lv = returns.filter((x) => sameLevel(x, u)),
      sup = supplies.filter((x) => sameLevel(x, u)).reduce((a, x) => a + cfmOf.get(x.id), 0);
    returnCfm.set(u.id, u.cfm ?? Math.round(sup / lv.length));
  }
  const supplyLevels = [...new Set(supplies.map((u) => u.levelId).filter(Boolean))];
  for (const id of supplyLevels)
    if (!returns.some((u) => !u.levelId || u.levelId === id))
      problems.push(`${levels.find((l) => l.id === id)?.name ?? 'A level'}: it has supplies but no return grille`);
  if (supplies.length && !supplyLevels.length && !returns.length) problems.push('There are supply registers but no return grille');
  // ducts: the registers or grilles near each, its airflow, velocity and the round size it wants
  const ductRows = ducts.map((dp) => {
    const D = dp.duct,
      on = (D.kind === 'supply' ? supplies : returns).filter((u) => sameLevel(u, D) && distTo(u, D.points) <= REACH + 1e-9),
      cfm = on.reduce((a, u) => a + (D.kind === 'supply' ? cfmOf.get(u.id) : returnCfm.get(u.id)), 0),
      limit = D.kind === 'return' ? VELOCITY.return : D.trunk ? VELOCITY.trunk : VELOCITY.branch,
      v = Math.round(velocity(cfm, D.size)),
      want = roundSizeFor(cfm, limit);
    if (cfm > 0 && v > limit)
      problems.push(`${D.name}: ${cfm} CFM in ${D.size} in round runs at ${v} fpm, over ${limit}; use ${want ? `${want} in` : 'a larger duct'}`);
    return { id: D.id, name: D.name, kind: D.kind, size: D.size, length: dp.length, outlets: on.length, cfm, velocity: v, limit, want };
  });
  // equipment
  const equipment = U.filter((u) => HVAC_TYPES[u.type].group === 'equipment'),
    tonsNeeded = r1(totalCfm / CFM_PER_TON),
    tonsHave = equipment.reduce((a, u) => a + (u.tons ?? 0), 0);
  if (supplies.length && !equipment.length) notes.push('Place the furnace or air handler that feeds the ducts');
  if (equipment.length && totalCfm > 0 && tonsHave * CFM_PER_TON < totalCfm * 0.95)
    problems.push(`The equipment is ${tonsHave} tons (about ${tonsHave * CFM_PER_TON} CFM) for ${totalCfm} CFM of supply: about ${tonsNeeded} tons are wanted`);
  if (U.some((u) => u.type === 'condenser') && !equipment.length) notes.push('A condenser or heat pump outside needs an air handler or furnace inside');
  const thermostats = U.filter((u) => u.type === 'thermostat').length;
  if ((equipment.length || U.some((u) => u.type === 'miniSplit')) && !thermostats && !U.some((u) => u.type === 'miniSplit'))
    notes.push('Place a thermostat on an inside wall away from supply registers and sun');
  // schedule and takeoff
  const schedule = Object.entries(HVAC_TYPES)
    .map(([type, T]) => ({ type, label: T.label, letter: T.letter, count: U.filter((u) => u.type === type).length }))
    .filter((r) => r.count);
  const bag = new Map();
  for (const dp of ducts) {
    const k = `${dp.duct.kind}|${dp.duct.size}|${dp.duct.material}`,
      cur = bag.get(k) ?? { kind: dp.duct.kind, size: dp.duct.size, material: dp.duct.material, feet: 0 };
    cur.feet = r2(cur.feet + dp.length);
    bag.set(k, cur);
  }
  return {
    schedule,
    rooms: roomRows,
    ducts: ductRows,
    registers: supplies.map((u) => ({ id: u.id, name: u.name, cfm: cfmOf.get(u.id), own: u.cfm !== null })),
    takeoff: [...bag.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.size - b.size),
    totals: { cfm: totalCfm, tonsNeeded, tonsHave, supplies: supplies.length, returns: returns.length },
    problems,
    notes,
  };
}
