// Keyboard shortcuts and mouse gestures, as data: the list the "Shortcuts" dialog shows, and the saved layout. Kept here so a test can check the list.
export const SHORTCUTS = [
  { group: 'Everywhere', keys: 'Ctrl+Z', what: 'Undo' },
  { group: 'Everywhere', keys: 'Ctrl+Shift+Z or Ctrl+Y', what: 'Redo' },
  { group: 'Everywhere', keys: 'Ctrl+S', what: 'Save' },
  { group: 'Everywhere', keys: 'Ctrl+C', what: 'Copy the selected walls, furniture or other object' },
  { group: 'Everywhere', keys: 'Ctrl+V', what: 'Paste a copy 2 ft over and down (paste again to keep stepping)' },
  { group: 'Everywhere', keys: 'Delete or Backspace', what: 'Delete the selected cabinet, door or window' },
  { group: 'Everywhere', keys: 'Esc', what: 'Close a menu, stop what you are doing, or clear the selection' },
  { group: 'Everywhere', keys: '?', what: 'Show this list' },
  { group: 'Drawing walls', keys: 'Click', what: 'Place a point; the last click on the first point closes the room' },
  { group: 'Drawing walls', keys: 'Type a length, Enter', what: 'Place the next point that far along the line you are drawing' },
  { group: 'Drawing walls', keys: 'Shift', what: 'Hold to draw at any angle instead of snapping to 45 degrees' },
  { group: 'Drawing walls', keys: 'Backspace', what: 'Take back the last point' },
  { group: 'Drawing walls', keys: 'Enter', what: 'Finish the walls you have drawn' },
  { group: 'Plan', keys: 'Mouse wheel', what: 'Zoom in and out about the pointer' },
  { group: 'Plan', keys: 'Drag with the middle button (wheel pressed), or Space + drag', what: 'Move the view' },
  { group: 'Plan', keys: 'Drag on empty floor', what: 'Move the view' },
  { group: 'Plan', keys: 'Middle double-click, or Fit', what: 'Fit the whole drawing in the pane' },
  { group: 'Plan', keys: 'Click', what: 'Select a wall, door, window or cabinet' },
  { group: 'Walls', keys: 'Drag the middle handle of a selected wall', what: 'Move the wall; the walls joined to it follow' },
  { group: 'Walls', keys: 'Drag an end handle', what: 'Change the length (in line: the square wall slides along) or the angle (Shift: any angle)' },
  { group: 'Walls', keys: 'Double-click a wall', what: 'Wall specification: type, height, length' },
  { group: 'Walls', keys: 'Click a distance beside a selected wall', what: 'Type the distance to the wall beside it; the selected wall moves' },
  { group: 'Plan', keys: 'Shift + click', what: 'Add a wall or furniture piece to the selection, or take it out' },
  { group: 'Plan', keys: 'Shift + drag on empty floor', what: 'Select everything the box touches; change wall type or height for all, or delete them' },
  { group: 'Plan', keys: 'Delete', what: 'Delete the selected wall (its doors, windows and cabinets go with it) or everything selected' },
  { group: 'Walls', keys: 'Right-click a wall', what: 'Pick a wall type, split the wall where you clicked, add a door or window' },
  { group: 'Plan', keys: 'Drag a cabinet', what: 'Move it along its wall or onto another wall; it snaps to neighbours and corners' },
  { group: 'Plan', keys: 'Drag a door or window', what: 'Slide it along its wall in 3 in steps' },
  { group: 'Plan', keys: 'Drag a furniture piece', what: 'Move it anywhere in 3 in steps' },
  { group: 'Plan', keys: 'M', what: 'Keep the measurements on the selected wall, door, window or furniture piece (they follow it); M again takes them off' },
  { group: 'Plan', keys: 'R or Shift+R', what: 'Turn the selected furniture piece a quarter turn, about its middle' },
  { group: 'Plan', keys: 'Door or Window, then click a wall', what: 'Add it centred where you clicked; Esc cancels' },
  { group: 'Plan', keys: 'Right-click', what: 'Menu for what is under the pointer' },
  { group: 'Wall elevation', keys: 'Click a cabinet', what: 'Select it' },
  { group: 'Setting a photo scale', keys: 'Click, click', what: 'Mark two points whose real distance you know' },
  { group: 'Setting a photo scale', keys: 'Esc', what: 'Stop' },
];

// Which parts of the screen are remembered between visits.
export const LAYOUT_KEYS = ['layout', 'panes', 'catalogOpen', 'sideOpen', 'ltab', 'planView', 'grid', 'units', 'tab', 'simple'];
const PANE_KINDS = ['plan', 'elevation', '3d'],
  LAYOUTS = ['single', 'split'],
  UNITS = ['imperial', 'metric'];
// Takes whatever was stored and returns only the parts that are valid; anything odd is dropped so a bad value cannot break the screen.
export function sanitizeLayout(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  if (LAYOUTS.includes(raw.layout)) out.layout = raw.layout;
  if (raw.panes && PANE_KINDS.includes(raw.panes.a) && PANE_KINDS.includes(raw.panes.b)) out.panes = { a: raw.panes.a, b: raw.panes.b };
  for (const k of ['catalogOpen', 'sideOpen', 'grid', 'simple']) if (typeof raw[k] === 'boolean') out[k] = raw[k];
  if (['catalog', 'furniture', 'browser'].includes(raw.ltab)) out.ltab = raw.ltab;
  if (typeof raw.planView === 'string' && /^[a-z]{3,20}$/.test(raw.planView)) out.planView = raw.planView;
  if (UNITS.includes(raw.units)) out.units = raw.units;
  if (typeof raw.tab === 'string' && /^[a-z]{3,20}$/.test(raw.tab)) out.tab = raw.tab;
  return out;
}
export const pickLayout = (ui) => Object.fromEntries(LAYOUT_KEYS.map((k) => [k, ui[k]]));
