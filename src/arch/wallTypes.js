// Wall types: a wall as layers (an outside finish, sheathing, studs, an inside finish) instead of one slab. The total of the layers is the wall's thickness, so the plan, the rooms, the openings, the
// framing and the 3D model all use the real thickness; an exterior wall of 2x6 studs with siding is 7 in, with brick 11 1/8 in. The wall line is the centre of the whole thickness.
// Layers belong to a role: outer (the finish seen from outside), core (sheathing, air space, studs, concrete: drawn as one structural piece) or inner (the finish seen from inside). A wall with no
// type keeps its plain thickness and colour, as before. Which side of a wall is the outside comes from the rooms: the side with no room beyond it.
// Layer thicknesses are the usual nominal sizes (a 2x4 stud is 3 1/2 in, drywall 1/2 in, brick 3 5/8 in); they are values to set from your own wall sections, not a code check. Pure.
import { inchesToFeet } from '../core/scale.js';

const L = (name, thickness, role, material = null, stud = null) => ({ name, thickness, role, material, ...(stud ? { stud } : {}) });
const T = (id, label, kind, layers) => ({ id, label, kind, layers });
export const BUILTIN_WALL_TYPES = [
  T('int-2x4', 'Interior, 2x4 studs, drywall both sides', 'interior', [
    L('Drywall', 0.5, 'inner', 'paint-white'),
    L('2x4 studs', 3.5, 'core', 'lumber', '2x4'),
    L('Drywall', 0.5, 'inner', 'paint-white'),
  ]),
  T('int-2x6', 'Interior, 2x6 studs (a plumbing wall), drywall both sides', 'interior', [
    L('Drywall', 0.5, 'inner', 'paint-white'),
    L('2x6 studs', 5.5, 'core', 'lumber', '2x6'),
    L('Drywall', 0.5, 'inner', 'paint-white'),
  ]),
  T('ext-2x4-siding', 'Exterior, 2x4 studs, sheathing, lap siding', 'exterior', [
    L('Lap siding', 0.5, 'outer', 'siding-white'),
    L('Sheathing', 0.5, 'core', 'lumber'),
    L('2x4 studs', 3.5, 'core', 'lumber', '2x4'),
    L('Drywall', 0.5, 'inner', 'paint-white'),
  ]),
  T('ext-2x6-siding', 'Exterior, 2x6 studs, sheathing, lap siding', 'exterior', [
    L('Lap siding', 0.5, 'outer', 'siding-white'),
    L('Sheathing', 0.5, 'core', 'lumber'),
    L('2x6 studs', 5.5, 'core', 'lumber', '2x6'),
    L('Drywall', 0.5, 'inner', 'paint-white'),
  ]),
  T('ext-2x6-brick', 'Exterior, 2x6 studs, sheathing, air space, brick veneer', 'exterior', [
    L('Brick veneer', 3.625, 'outer', 'brick-red'),
    L('Air space', 1, 'core', 'lumber'),
    L('Sheathing', 0.5, 'core', 'lumber'),
    L('2x6 studs', 5.5, 'core', 'lumber', '2x6'),
    L('Drywall', 0.5, 'inner', 'paint-white'),
  ]),
  T('ext-2x6-stucco', 'Exterior, 2x6 studs, sheathing, 3-coat stucco', 'exterior', [
    L('Stucco', 0.875, 'outer', 'stucco'),
    L('Sheathing', 0.5, 'core', 'lumber'),
    L('2x6 studs', 5.5, 'core', 'lumber', '2x6'),
    L('Drywall', 0.5, 'inner', 'paint-white'),
  ]),
  T('ext-2x6-stone', 'Exterior, 2x6 studs, sheathing, stone veneer', 'exterior', [
    L('Stone veneer', 2.5, 'outer', 'stone'),
    L('Sheathing', 0.5, 'core', 'lumber'),
    L('2x6 studs', 5.5, 'core', 'lumber', '2x6'),
    L('Drywall', 0.5, 'inner', 'paint-white'),
  ]),
  T('ext-2x6-cedar', 'Exterior, 2x6 studs, sheathing, cedar boards', 'exterior', [
    L('Cedar boards', 0.75, 'outer', 'cedar'),
    L('Sheathing', 0.5, 'core', 'lumber'),
    L('2x6 studs', 5.5, 'core', 'lumber', '2x6'),
    L('Drywall', 0.5, 'inner', 'paint-white'),
  ]),
  T('ext-concrete-8', 'Exterior, 8 in poured concrete (a basement wall)', 'exterior', [L('Poured concrete', 8, 'core', 'concrete')]),
  T('ext-cmu-8', 'Exterior, 8 in concrete block with drywall on furring', 'exterior', [
    L('Concrete block', 7.625, 'core', 'concrete'),
    L('Furring and drywall', 1.5, 'inner', 'paint-white'),
  ]),
];
const BY_ID = new Map(BUILTIN_WALL_TYPES.map((t) => [t.id, t]));

export function normalizeWallType(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const layers = (Array.isArray(raw.layers) ? raw.layers : [])
    .map((l) => ({
      name: String(l?.name ?? 'Layer').slice(0, 40),
      thickness: n(l?.thickness, 0.5, 0.0625, 24),
      role: ['outer', 'core', 'inner'].includes(l?.role) ? l.role : 'core',
      material: l?.material ? String(l.material) : null,
      ...(['2x4', '2x6', '2x8'].includes(l?.stud) ? { stud: l.stud } : {}),
    }))
    .slice(0, 12);
  return {
    id: String(raw.id ?? ''),
    label: String(raw.label ?? raw.id ?? 'Wall type').slice(0, 80),
    kind: raw.kind === 'interior' ? 'interior' : 'exterior',
    layers,
  };
}
export const normalizeWallTypes = (raw = {}) =>
  Object.fromEntries(
    Object.entries(raw ?? {})
      .map(([id, t]) => [id, normalizeWallType({ ...t, id })])
      .filter(([, t]) => t.layers.length),
  );
export const wallTypeById = (custom, id) => (id ? (custom?.[id] ?? BY_ID.get(id) ?? null) : null);
export const allWallTypes = (custom = {}) => [...BUILTIN_WALL_TYPES, ...Object.values(custom ?? {})];
export const typeThicknessIn = (type) => Math.round(type.layers.reduce((a, l) => a + l.thickness, 0) * 10000) / 10000;
export const typeThicknessFt = (type) => inchesToFeet(typeThicknessIn(type));
export const studOfType = (type) => type?.layers.find((l) => l.stud)?.stud ?? null;

// which side of each wall is the outside: 'left' or 'right' of its start-to-end direction, or null for a wall with a room on both sides or on neither (rooms: from deriveView, with a polygon)
export function exteriorSides(walls, rooms) {
  const inside = (p, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i],
        b = poly[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  const out = new Map();
  for (const w of walls) {
    const dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y,
      len = Math.hypot(dx, dy);
    if (!(len > 0)) {
      out.set(w.id, null);
      continue;
    }
    const nx = -dy / len,
      ny = dx / len,
      d = Math.max(0.5, (w.thickness ?? 0.4) / 2 + 0.25),
      mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
    const mine = rooms.filter((r) => (r.levelId ?? w.level) === (w.level ?? r.levelId) && r.polygon?.length >= 3),
      L = { x: mid.x + nx * d, y: mid.y + ny * d },
      R = { x: mid.x - nx * d, y: mid.y - ny * d };
    const left = mine.some((r) => inside(L, r.polygon)),
      right = mine.some((r) => inside(R, r.polygon));
    out.set(w.id, left && !right ? 'right' : right && !left ? 'left' : null);
  }
  return out;
}

// the layers of a wall as up to three pieces for drawing: from the outside in, each piece's offset from the wall line (feet, positive to the left of start-to-end) and its thickness. outside: 'left' or 'right';
// with no known outside the first outer layer goes on the right
export function layerPieces(type, outside) {
  const total = typeThicknessIn(type),
    sign = outside === 'left' ? 1 : -1,
    pieces = [];
  let at = total / 2; // inches from the wall line, the outside face
  for (const l of type.layers) {
    const centre = at - l.thickness / 2;
    at -= l.thickness;
    const last = pieces.at(-1);
    if (last && last.role === l.role) {
      last.layers.push(l.name);
      last.materials.push(l.material);
      last.bottom = centre - l.thickness / 2;
      last.thickness += l.thickness;
      last.centre = (last.top + last.bottom) / 2;
    } else
      pieces.push({
        role: l.role,
        layers: [l.name],
        materials: [l.material],
        top: centre + l.thickness / 2,
        bottom: centre - l.thickness / 2,
        thickness: l.thickness,
        centre,
      });
  }
  return pieces.map((p) => ({
    role: p.role,
    name: p.layers.join(', '),
    material: p.materials.find(Boolean) ?? null,
    thickness: inchesToFeet(p.thickness),
    offset: inchesToFeet(p.centre) * sign,
  }));
}

// how each material is drawn cut in plan: masonry and concrete hatched, studs lightly filled, finishes plain
export const HATCH = { concrete: 'concrete', 'brick-red': 'brick', brick: 'brick', stone: 'stone', lumber: 'stud' };
export const hatchOf = (material) =>
  HATCH[material] ?? (/brick/.test(material) ? 'brick' : /stone/.test(material) ? 'stone' : /concrete|block/.test(material) ? 'concrete' : 'finish');
// each layer of a wall as a strip across its thickness, from the outside in: its material, its hatch and its two faces as offsets from
// the wall line in feet (positive to the left of start-to-end). outside: 'left' or 'right'; with no known outside the first layer goes on the right
export function layerStrips(type, outside) {
  const sign = outside === 'left' ? 1 : -1,
    strips = [];
  let at = typeThicknessIn(type) / 2;
  for (const l of type.layers) {
    const a = at,
      b = at - l.thickness;
    at = b;
    strips.push({ name: l.name, material: l.material, hatch: hatchOf(l.material), from: inchesToFeet(sign * a), to: inchesToFeet(sign * b) });
  }
  return strips;
}
