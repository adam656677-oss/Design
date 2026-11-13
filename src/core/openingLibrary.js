// A library of doors and windows: the usual types and sizes, each with how it opens, how many panes it has and the size of the opening it needs in the wall. The opening in a wall
// is the rough opening, which is what the framing and the wall mesh use; a unit's own size is a little smaller, so check the maker's rough opening when ordering. Sizes are common
// stock sizes, not any one maker's catalog. Pure: no drawing here; plan, elevation and section drawings read `operation`, `leaves` and `grid` to draw each type.
import { inchesToFeet } from './scale.js';

const I = inchesToFeet;
const D = (id, name, wIn, hIn, operation, extra = {}) => ({ id, name, kind: 'door', width: I(wIn), height: I(hIn), sill: 0, operation, leaves: 1, glazing: 0, panels: 'panel', ...extra });
const W = (id, name, wIn, hIn, sillIn, operation, extra = {}) => ({ id, name, kind: 'window', width: I(wIn), height: I(hIn), sill: I(sillIn), operation, leaves: 1, grid: { cols: 1, rows: 1 }, ...extra });

// operation: swing, double-swing, sliding, bifold, pocket, garage (doors); fixed, single-hung, double-hung, casement, slider, awning, hopper (windows)
export const OPENING_TYPES = [
  D('door-passage-24', 'Interior door, 24 in', 24, 80, 'swing', { group: 'Interior' }), D('door-passage-28', 'Interior door, 28 in', 28, 80, 'swing', { group: 'Interior' }),
  D('door-passage-30', 'Interior door, 30 in', 30, 80, 'swing', { group: 'Interior' }), D('door-passage-32', 'Interior door, 32 in', 32, 80, 'swing', { group: 'Interior' }),
  D('door-pocket-32', 'Pocket door, 32 in', 32, 80, 'pocket', { group: 'Interior' }), D('door-bifold-48', 'Bifold closet door, 4 ft', 48, 80, 'bifold', { leaves: 2, group: 'Interior' }),
  D('door-bifold-72', 'Bifold closet door, 6 ft', 72, 80, 'bifold', { leaves: 4, group: 'Interior' }), D('door-double-60', 'Double doors, 5 ft', 60, 80, 'double-swing', { leaves: 2, group: 'Interior' }),
  D('door-entry-36', 'Entry door, 3 ft', 36, 80, 'swing', { panels: 'panel', group: 'Exterior' }), D('door-entry-glass-36', 'Entry door with glass, 3 ft', 36, 80, 'swing', { glazing: 0.5, group: 'Exterior' }),
  D('door-entry-sidelights', 'Entry door with two sidelights', 72, 82, 'swing', { glazing: 0.35, sidelights: true, group: 'Exterior' }),
  D('door-french-60', 'French doors, 5 ft', 60, 80, 'double-swing', { leaves: 2, glazing: 0.7, group: 'Exterior' }), D('door-french-72', 'French doors, 6 ft', 72, 80, 'double-swing', { leaves: 2, glazing: 0.7, group: 'Exterior' }),
  D('door-slider-72', 'Sliding glass door, 6 ft', 72, 80, 'sliding', { leaves: 2, glazing: 0.9, group: 'Exterior' }), D('door-slider-96', 'Sliding glass door, 8 ft', 96, 80, 'sliding', { leaves: 2, glazing: 0.9, group: 'Exterior' }),
  D('door-garage-108', 'Garage door, 9 x 7 ft', 108, 84, 'garage', { panels: 'sectional', group: 'Garage' }), D('door-garage-192', 'Garage door, 16 x 7 ft', 192, 84, 'garage', { panels: 'sectional', group: 'Garage' }),
  W('win-dh-2436', 'Double-hung, 2 x 3 ft', 24, 36, 48, 'double-hung', { grid: { cols: 1, rows: 2 } }), W('win-dh-3048', 'Double-hung, 2.5 x 4 ft', 30, 48, 36, 'double-hung', { grid: { cols: 1, rows: 2 } }),
  W('win-dh-3660', 'Double-hung, 3 x 5 ft', 36, 60, 30, 'double-hung', { grid: { cols: 1, rows: 2 } }), W('win-dh-3648', 'Double-hung, 3 x 4 ft', 36, 48, 36, 'double-hung', { grid: { cols: 1, rows: 2 } }),
  W('win-dh-4860', 'Double-hung, 4 x 5 ft', 48, 60, 30, 'double-hung', { grid: { cols: 2, rows: 2 } }), W('win-sh-3648', 'Single-hung, 3 x 4 ft', 36, 48, 36, 'single-hung', { grid: { cols: 1, rows: 2 } }),
  W('win-cs-2448', 'Casement, 2 x 4 ft', 24, 48, 36, 'casement'), W('win-cs-3648', 'Casement pair, 3 x 4 ft', 36, 48, 36, 'casement', { leaves: 2, grid: { cols: 2, rows: 1 } }),
  W('win-pic-4848', 'Picture window, 4 x 4 ft', 48, 48, 30, 'fixed'), W('win-pic-7248', 'Picture window, 6 x 4 ft', 72, 48, 30, 'fixed'), W('win-pic-6060', 'Picture window, 5 x 5 ft', 60, 60, 24, 'fixed'),
  W('win-sl-6036', 'Slider, 5 x 3 ft', 60, 36, 42, 'slider', { leaves: 2, grid: { cols: 2, rows: 1 } }), W('win-sl-7248', 'Slider, 6 x 4 ft', 72, 48, 36, 'slider', { leaves: 2, grid: { cols: 2, rows: 1 } }),
  W('win-aw-3624', 'Awning, 3 x 2 ft', 36, 24, 72, 'awning'), W('win-hop-3216', 'Hopper (basement), 32 x 16 in', 32, 16, 72, 'hopper'),
  W('win-bath-3636', 'Bathroom window, 3 x 3 ft', 36, 36, 48, 'slider', { leaves: 2, grid: { cols: 2, rows: 1 } }),
];
const BY_ID = new Map(OPENING_TYPES.map((t) => [t.id, t]));
export const openingType = (id) => BY_ID.get(id) ?? null;
export const openingTypesFor = (kind) => OPENING_TYPES.filter((t) => t.kind === kind);
// the defaults a new opening of this type starts from (the size can still be changed)
export function typeDefaults(id) { const t = BY_ID.get(id); return t ? { type: t.id, width: t.width, height: t.height, sill: t.sill } : null; }
export const DEFAULT_TYPE = { door: 'door-passage-30', window: 'win-dh-3048' };
// a short mark for the schedule: D for doors, W for windows
export const markLetter = (kind) => (kind === 'door' ? 'D' : kind === 'window' ? 'W' : 'X');
