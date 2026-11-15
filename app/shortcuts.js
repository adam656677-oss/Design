// Keyboard shortcuts and mouse gestures, as data: the list the "Shortcuts" dialog shows, and the saved layout. Kept here so a test can check the list.
export const SHORTCUTS = [
  { group: 'Everywhere', keys: 'Ctrl+Z', what: 'Undo' }, { group: 'Everywhere', keys: 'Ctrl+Shift+Z or Ctrl+Y', what: 'Redo' }, { group: 'Everywhere', keys: 'Ctrl+S', what: 'Save' },
  { group: 'Everywhere', keys: 'Delete or Backspace', what: 'Delete the selected cabinet, door or window' }, { group: 'Everywhere', keys: 'Esc', what: 'Close a menu, stop what you are doing, or clear the selection' },
  { group: 'Everywhere', keys: '?', what: 'Show this list' }, { group: 'Everywhere', keys: 'Ctrl+K or /', what: 'Find a command by name' }, { group: 'Everywhere', keys: 'Page Up / Page Down', what: 'Level above / level below' },
  { group: 'Drawing walls', keys: 'Click', what: 'Place a point; the last click on the first point closes the room' }, { group: 'Drawing walls', keys: 'Type a length, Enter', what: 'Place the next point that far along the line you are drawing' },
  { group: 'Drawing walls', keys: 'Shift', what: 'Hold to draw at any angle instead of snapping to 45 degrees' }, { group: 'Drawing walls', keys: 'Backspace', what: 'Take back the last point' }, { group: 'Drawing walls', keys: 'Enter', what: 'Finish the walls you have drawn' },
  { group: 'Plan', keys: 'Click', what: 'Select a wall, door, window or cabinet' }, { group: 'Plan', keys: 'Drag a cabinet', what: 'Move it along its wall or onto another wall; it snaps to neighbours and corners' },
  { group: 'Plan', keys: 'Drag a door or window', what: 'Slide it along its wall in 3 in steps' }, { group: 'Plan', keys: 'Right-click', what: 'Menu for what is under the pointer' },
  { group: 'Wall elevation', keys: 'Click a cabinet', what: 'Select it' },
  { group: 'Setting a photo scale', keys: 'Click, click', what: 'Mark two points whose real distance you know' }, { group: 'Setting a photo scale', keys: 'Esc', what: 'Stop' },
];

// Which parts of the screen are remembered between visits.
export const LAYOUT_KEYS = ['layout', 'panes', 'catalogOpen', 'sideOpen', 'paletteOpen', 'ltab', 'planView', 'grid', 'units', 'simple', 'theme', 'layers', 'dockW'];
const PANE_KINDS = ['plan', 'elevation', 'exterior', 'section', '3d'], LAYOUTS = ['single', 'split', 'side'], UNITS = ['imperial', 'metric'], THEMES = ['auto', 'light', 'dark'];
// Takes whatever was stored and returns only the parts that are valid; anything odd is dropped so a bad value cannot break the screen.
export function sanitizeLayout(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  if (LAYOUTS.includes(raw.layout)) out.layout = raw.layout;
  if (raw.panes && PANE_KINDS.includes(raw.panes.a) && PANE_KINDS.includes(raw.panes.b)) out.panes = { a: raw.panes.a, b: raw.panes.b };
  for (const k of ['catalogOpen', 'sideOpen', 'paletteOpen', 'grid', 'simple']) if (typeof raw[k] === 'boolean') out[k] = raw[k];
  if (['catalog', 'browser'].includes(raw.ltab)) out.ltab = raw.ltab;
  if (typeof raw.planView === 'string' && /^[a-z]{3,20}$/.test(raw.planView)) out.planView = raw.planView;
  if (UNITS.includes(raw.units)) out.units = raw.units;
  if (THEMES.includes(raw.theme)) out.theme = raw.theme;
  if (raw.layers && typeof raw.layers === 'object' && !Array.isArray(raw.layers)) { const L = Object.fromEntries(Object.entries(raw.layers).filter(([k, v]) => /^[a-zA-Z]{3,20}$/.test(k) && typeof v === 'boolean')); if (Object.keys(L).length) out.layers = L; }
  if (Number.isFinite(raw.dockW) && raw.dockW >= 240 && raw.dockW <= 720) out.dockW = Math.round(raw.dockW);
  return out;
}
export const pickLayout = (ui) => Object.fromEntries(LAYOUT_KEYS.map((k) => [k, ui[k]]));
