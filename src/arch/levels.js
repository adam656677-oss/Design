// Storeys. A level is a floor of the house: its own walls, rooms and cabinets, stacked on the one below. Elevation is the top of that level's finished floor above the ground
// level's floor, in feet; height is the wall height; floorThickness is the floor structure between this level's ceiling and the next level's floor. Pure; plan feet.
const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
export const DEFAULT_LEVEL_HEIGHT = 8, DEFAULT_FLOOR_THICKNESS = 10 / 12;

export function normalizeLevel(raw = {}, fallbackElevation = 0) {
  return { id: String(raw.id ?? ''), name: String(raw.name ?? 'Level'), elevation: n(raw.elevation, fallbackElevation, -30, 300), height: n(raw.height, DEFAULT_LEVEL_HEIGHT, 4, 30), floorThickness: n(raw.floorThickness, DEFAULT_FLOOR_THICKNESS, 0.25, 4) };
}
// levels lowest first, every field filled in
export function stackLevels(levels = []) {
  let next = 0;
  return levels.map((l) => { const lv = normalizeLevel(l, next); next = lv.elevation + lv.height + lv.floorThickness; return lv; }).sort((a, b) => a.elevation - b.elevation);
}
// where a new level goes: on top of the highest one
export function nextElevation(levels) { const s = stackLevels(levels), top = s.at(-1); return top ? Math.round((top.elevation + top.height + top.floorThickness) * 1000) / 1000 : 0; }
export const levelAbove = (levels, id) => { const s = stackLevels(levels), i = s.findIndex((l) => l.id === id); return i >= 0 ? s[i + 1] ?? null : null; };
export const levelOf = (levels, id) => stackLevels(levels).find((l) => l.id === id) ?? stackLevels(levels)[0] ?? null;
// floor to floor, in feet, from a level to the one above (null for the top level)
export function floorToFloor(levels, id) { const lv = levelOf(levels, id), up = levelAbove(levels, lv?.id); return lv && up ? Math.round((up.elevation - lv.elevation) * 1000) / 1000 : null; }
