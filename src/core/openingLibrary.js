// @ts-check
// A library of doors and windows: the usual types and sizes, each with how it opens, how many panes it has and the size of the opening it needs in the wall. The opening in a wall
// is the rough opening, which is what the framing and the wall mesh use; a unit's own size is a little smaller, so check the maker's rough opening when ordering. Sizes are common
// stock sizes, not any one maker's catalog. Pure: no drawing here; plan, elevation and section drawings read `operation`, `leaves` and `grid` to draw each type.
import { inchesToFeet } from './scale.js';

const I = inchesToFeet;
const D = (id, name, wIn, hIn, operation, extra = {}) => ({
  id,
  name,
  kind: 'door',
  width: I(wIn),
  height: I(hIn),
  sill: 0,
  operation,
  leaves: 1,
  glazing: 0,
  panels: 'panel',
  ...extra,
});
const W = (id, name, wIn, hIn, sillIn, operation, extra = {}) => ({
  id,
  name,
  kind: 'window',
  width: I(wIn),
  height: I(hIn),
  sill: I(sillIn),
  operation,
  leaves: 1,
  grid: { cols: 1, rows: 1 },
  ...extra,
});

// operation: swing, double-swing, sliding, bifold, pocket, garage (doors); fixed, single-hung, double-hung, casement, slider, awning, hopper (windows)
export const OPENING_TYPES = [
  D('door-passage-24', 'Interior door, 24 in', 24, 80, 'swing', { group: 'Interior' }),
  D('door-passage-28', 'Interior door, 28 in', 28, 80, 'swing', { group: 'Interior' }),
  D('door-passage-30', 'Interior door, 30 in', 30, 80, 'swing', { group: 'Interior' }),
  D('door-passage-32', 'Interior door, 32 in', 32, 80, 'swing', { group: 'Interior' }),
  D('door-pocket-32', 'Pocket door, 32 in', 32, 80, 'pocket', { group: 'Interior' }),
  D('door-bifold-48', 'Bifold closet door, 4 ft', 48, 80, 'bifold', { leaves: 2, group: 'Interior' }),
  D('door-bifold-72', 'Bifold closet door, 6 ft', 72, 80, 'bifold', { leaves: 4, group: 'Interior' }),
  D('door-double-60', 'Double doors, 5 ft', 60, 80, 'double-swing', { leaves: 2, group: 'Interior' }),
  D('door-entry-36', 'Entry door, 3 ft', 36, 80, 'swing', { panels: 'panel', group: 'Exterior' }),
  D('door-entry-glass-36', 'Entry door with glass, 3 ft', 36, 80, 'swing', { glazing: 0.5, group: 'Exterior' }),
  D('door-entry-sidelights', 'Entry door with two sidelights', 72, 82, 'swing', { glazing: 0.35, sidelights: true, group: 'Exterior' }),
  D('door-french-60', 'French doors, 5 ft', 60, 80, 'double-swing', { leaves: 2, glazing: 0.7, group: 'Exterior' }),
  D('door-french-72', 'French doors, 6 ft', 72, 80, 'double-swing', { leaves: 2, glazing: 0.7, group: 'Exterior' }),
  D('door-slider-72', 'Sliding glass door, 6 ft', 72, 80, 'sliding', { leaves: 2, glazing: 0.9, group: 'Exterior' }),
  D('door-slider-96', 'Sliding glass door, 8 ft', 96, 80, 'sliding', { leaves: 2, glazing: 0.9, group: 'Exterior' }),
  D('door-garage-108', 'Garage door, 9 x 7 ft', 108, 84, 'garage', { panels: 'sectional', group: 'Garage' }),
  D('door-garage-192', 'Garage door, 16 x 7 ft', 192, 84, 'garage', { panels: 'sectional', group: 'Garage' }),
  W('win-dh-2436', 'Double-hung, 2 x 3 ft', 24, 36, 48, 'double-hung', { grid: { cols: 1, rows: 2 } }),
  W('win-dh-3048', 'Double-hung, 2.5 x 4 ft', 30, 48, 36, 'double-hung', { grid: { cols: 1, rows: 2 } }),
  W('win-dh-3660', 'Double-hung, 3 x 5 ft', 36, 60, 30, 'double-hung', { grid: { cols: 1, rows: 2 } }),
  W('win-dh-3648', 'Double-hung, 3 x 4 ft', 36, 48, 36, 'double-hung', { grid: { cols: 1, rows: 2 } }),
  W('win-dh-4860', 'Double-hung, 4 x 5 ft', 48, 60, 30, 'double-hung', { grid: { cols: 2, rows: 2 } }),
  W('win-sh-3648', 'Single-hung, 3 x 4 ft', 36, 48, 36, 'single-hung', { grid: { cols: 1, rows: 2 } }),
  W('win-cs-2448', 'Casement, 2 x 4 ft', 24, 48, 36, 'casement'),
  W('win-cs-3648', 'Casement pair, 3 x 4 ft', 36, 48, 36, 'casement', { leaves: 2, grid: { cols: 2, rows: 1 } }),
  W('win-pic-4848', 'Picture window, 4 x 4 ft', 48, 48, 30, 'fixed'),
  W('win-pic-7248', 'Picture window, 6 x 4 ft', 72, 48, 30, 'fixed'),
  W('win-pic-6060', 'Picture window, 5 x 5 ft', 60, 60, 24, 'fixed'),
  W('win-sl-6036', 'Slider, 5 x 3 ft', 60, 36, 42, 'slider', { leaves: 2, grid: { cols: 2, rows: 1 } }),
  W('win-sl-7248', 'Slider, 6 x 4 ft', 72, 48, 36, 'slider', { leaves: 2, grid: { cols: 2, rows: 1 } }),
  W('win-aw-3624', 'Awning, 3 x 2 ft', 36, 24, 72, 'awning'),
  W('win-hop-3216', 'Hopper (basement), 32 x 16 in', 32, 16, 72, 'hopper'),
  W('win-bath-3636', 'Bathroom window, 3 x 3 ft', 36, 36, 48, 'slider', { leaves: 2, grid: { cols: 2, rows: 1 } }),
  W('win-arch-3660', 'Arch-top window, 3 x 5 ft', 36, 60, 30, 'fixed', { shape: 'arch', riseRatio: 0.5, group: 'Shaped' }),
  W('win-arch-4872', 'Arch-top window, 4 x 6 ft', 48, 72, 24, 'fixed', { shape: 'arch', riseRatio: 0.5, grid: { cols: 2, rows: 1 }, group: 'Shaped' }),
  W('win-segment-4848', 'Segmental arch window, 4 x 4 ft', 48, 48, 36, 'fixed', { shape: 'arch', riseRatio: 0.2, group: 'Shaped' }),
  W('win-round-3636', 'Round window, 3 ft', 36, 36, 48, 'fixed', { shape: 'round', group: 'Shaped' }),
  W('win-round-2424', 'Round window, 2 ft', 24, 24, 60, 'fixed', { shape: 'round', group: 'Shaped' }),
  D('door-arch-entry-36', 'Arch-top entry door, 3 ft', 36, 96, 'swing', { shape: 'arch', riseRatio: 0.4, glazing: 0.35, group: 'Shaped' }),
  W('bay-45-7x5', 'Bay window, 45 degrees, 7 ft wide', 84, 60, 30, 'bay', { bay: { angle: 45, depth: 1.5 }, leaves: 3, group: 'Bay' }),
  W('bay-30-8x5', 'Bay window, 30 degrees, 8 ft wide', 96, 60, 30, 'bay', { bay: { angle: 30, depth: 1.5 }, leaves: 3, group: 'Bay' }),
  W('bay-box-6x5', 'Box bay window, 6 ft wide', 72, 60, 30, 'bay', { bay: { angle: 90, depth: 1.5 }, leaves: 3, group: 'Bay' }),
  W('bay-45-10x5', 'Bay window, 45 degrees, 10 ft wide', 120, 60, 30, 'bay', { bay: { angle: 45, depth: 2 }, leaves: 3, group: 'Bay' }),
  W('bow-3-6x4', 'Bow window, 3 panels, 6 ft wide', 72, 48, 36, 'bay', { bay: { bow: 3, depth: 1.25 }, leaves: 3, group: 'Bow' }),
  W('bow-5-10x5', 'Bow window, 5 panels, 10 ft wide', 120, 60, 30, 'bay', { bay: { bow: 5, depth: 2 }, leaves: 5, group: 'Bow' }),
];
const BY_ID = new Map(OPENING_TYPES.map((t) => [t.id, t]));
// Types imported from a maker's catalog (see openingCatalog.js) live in the project file and are registered here, so the drawings and the 3D view find them by id. The store sets them
// whenever the document changes; the set belongs to the project that is open.
let custom = new Map();
export function setCustomOpeningTypes(list = []) {
  custom = new Map((list ?? []).filter((t) => t?.id && !BY_ID.has(t.id)).map((t) => [t.id, t]));
}
export const customOpeningTypes = () => [...custom.values()];
export const openingType = (id) => BY_ID.get(id) ?? custom.get(id) ?? null;
export const openingTypesFor = (kind) => [...OPENING_TYPES, ...custom.values()].filter((t) => t.kind === kind);

// a type from outside (a catalog row) made safe: sizes in feet, known kind and operation, a grid of whole numbers; null if it cannot be used
const OPS = {
  door: ['swing', 'double-swing', 'sliding', 'bifold', 'pocket', 'garage'],
  window: ['fixed', 'single-hung', 'double-hung', 'casement', 'slider', 'awning', 'hopper', 'bay'],
};
export function normalizeOpeningType(raw = {}) {
  const kind = raw.kind === 'door' || raw.kind === 'window' ? raw.kind : null;
  if (!kind || !raw.id) return null;
  const w = Number(raw.width),
    h = Number(raw.height),
    sill = kind === 'door' ? 0 : Number(raw.sill ?? 3);
  if (!(w > 0.5 && w < 30 && h > 0.5 && h < 12 && sill >= 0 && sill + h < 12)) return null;
  const grid = {
    cols: Math.min(8, Math.max(1, Math.round(Number(raw.grid?.cols) || 1))),
    rows: Math.min(8, Math.max(1, Math.round(Number(raw.grid?.rows) || 1))),
  };
  return {
    id: String(raw.id),
    name: String(raw.name ?? raw.id).slice(0, 80),
    kind,
    width: w,
    height: h,
    sill,
    operation: OPS[kind].includes(raw.operation) ? raw.operation : OPS[kind][0],
    leaves: Math.min(6, Math.max(1, Math.round(Number(raw.leaves) || 1))),
    glazing: Math.min(1, Math.max(0, Number(raw.glazing) || 0)),
    ...(kind === 'window' ? { grid } : { panels: 'panel' }),
    group: String(raw.group ?? '').slice(0, 60),
    maker: raw.maker ? String(raw.maker).slice(0, 60) : undefined,
    series: raw.series ? String(raw.series).slice(0, 60) : undefined,
    sku: raw.sku ? String(raw.sku).slice(0, 40) : undefined,
    ...(raw.shape === 'arch' || raw.shape === 'round' ? { shape: raw.shape, riseRatio: Math.min(0.5, Math.max(0.1, Number(raw.riseRatio) || 0.5)) } : {}),
    ...(raw.bay && raw.operation === 'bay'
      ? {
          bay: {
            angle: Math.min(90, Math.max(20, Number(raw.bay.angle) || 45)),
            depth: Math.min(4, Math.max(0.5, Number(raw.bay.depth) || 1.5)),
            ...(Number(raw.bay.bow) >= 3 ? { bow: Math.min(7, Math.round(Number(raw.bay.bow))) } : {}),
            pitch: Math.min(12, Math.max(0, Number(raw.bay.pitch ?? 4) || 0)),
          },
        }
      : {}),
    unit: raw.unit && Number(raw.unit.width) > 0 ? { width: Number(raw.unit.width), height: Number(raw.unit.height) } : undefined,
  };
}
export const OPERATIONS = OPS;

// Trim around a door or window. width in inches; `head` adds a head cap, `sill` a stool and apron on windows. Interior and exterior casings are chosen separately.
export const CASINGS = [
  { id: 'none', name: 'No casing (drywall return)', width: 0 },
  { id: 'colonial-2.25', name: 'Colonial, 2 1/4 in', width: 2.25 },
  { id: 'flat-3.5', name: 'Flat, 3 1/2 in', width: 3.5 },
  { id: 'craftsman-3.5', name: 'Craftsman with head cap, 3 1/2 in', width: 3.5, head: true, sill: true },
  { id: 'wide-5.5', name: 'Wide flat, 5 1/2 in', width: 5.5 },
  { id: 'brickmould-2', name: 'Brickmould, 2 in (outside)', width: 2, exterior: true },
  { id: 'exterior-5.5', name: 'Exterior trim with head cap, 5 1/2 in', width: 5.5, head: true, sill: true, exterior: true },
];
const CASING_BY_ID = new Map(CASINGS.map((c) => [c.id, c]));
export const casingById = (id) => (id && id !== 'none' ? (CASING_BY_ID.get(id) ?? null) : null);
// lineal feet of casing on one side of an opening: head and both jambs, plus a stool and apron under a window if the casing has them
export function casingFeet(op, id) {
  const c = casingById(id);
  if (!c) return 0;
  return Math.round((op.width + 2 * op.height + (op.kind === 'window' && c.sill ? 2 * op.width : 0) + (c.head ? op.width : 0)) * 100) / 100;
}
// the defaults a new opening of this type starts from (the size can still be changed)
export function typeDefaults(id) {
  const t = openingType(id);
  return t ? { type: t.id, width: t.width, height: t.height, sill: t.sill } : null;
}
export const DEFAULT_TYPE = { door: 'door-passage-30', window: 'win-dh-3048' };
// a short mark for the schedule: D for doors, W for windows
export const markLetter = (kind) => (kind === 'door' ? 'D' : kind === 'window' ? 'W' : 'X');
