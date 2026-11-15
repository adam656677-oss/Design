// The application shell as data plus renderers: menu bar, toolbars, tool palette, the edit toolbar that follows the selection, and the command finder.
// Names, groupings and icons are this project's own; the arrangement (menus over compact toolbars, a dock on the right, an edit toolbar at the bottom) follows common desktop CAD practice.
// Every button carries a command id handled in main.js. `when` names a state flag that enables it; `toggle` names a state flag shown as pressed; `more` lists related commands shown in a flyout.
const I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  select: I('<path d="M5 3l14 9-6 1.5L10 20z"/>'),
  draw: I('<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>'),
  move: I('<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'),
  new: I('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
  open: I('<path d="M3 7h6l2 2h10v10H3z"/>'),
  save: I('<path d="M5 3h12l2 2v16H5z"/><path d="M8 3v6h8V3"/><path d="M8 21v-6h8v6"/>'),
  undo: I('<path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 8"/>'),
  redo: I('<path d="m15 7 5 5-5 5"/><path d="M20 12H10a6 6 0 0 0 0 8"/>'),
  trash: I('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>'),
  room: I('<path d="M4 4h16v16H4z"/><path d="M4 12h6"/><path d="M14 4v4"/>'),
  door: I('<path d="M6 21V4h10v17"/><path d="M4 21h16"/><circle cx="13" cy="13" r=".8"/>'),
  window: I('<path d="M5 4h14v16H5z"/><path d="M12 4v16M5 12h14"/>'),
  ruler: I('<path d="M3 15 15 3l6 6L9 21z"/><path d="m7 11 2 2M10 8l2 2M13 5l2 2"/>'),
  note: I('<path d="M5 4h14v12H9l-4 4z"/><path d="M8 8h8M8 11h5"/>'),
  add: I('<path d="M4 8h16v12H4z"/><path d="M12 2v6M9 5h6"/>'),
  pack: I('<path d="M3 5v14"/><path d="M7 8h6v8H7zM15 8h4v8h-4z"/>'),
  filler: I('<path d="M4 8h6v8H4zM14 8h6v8h-6z"/><path d="M11 8h2v8h-2z"/>'),
  trim: I('<path d="M3 4h18v3H3z"/><path d="M3 17h18v3H3z"/><path d="M6 7v10M18 7v10"/>'),
  cutlist: I('<path d="M4 4h16v5H4z"/><path d="M4 11h10v4H4z"/><path d="M4 17h14v3H4z"/>'),
  counter: I('<path d="M3 10h18v4H3z"/><path d="M5 14v6M19 14v6"/><path d="M8 10V7h4v3"/>'),
  gap: I('<path d="M4 8h5v8H4zM15 8h5v8h-5z"/><path d="M10 12h4M10 10l-1 2 1 2M14 10l1 2-1 2"/>'),
  csv: I('<path d="M5 3h10l4 4v14H5z"/><path d="M8 12h8M8 16h8M8 8h4"/>'),
  quote: I('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  glb: I('<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="M4 7l8 4 8-4M12 11v10"/>'),
  print: I('<path d="M7 9V3h10v6"/><path d="M5 9h14v8h-3v4H8v-4H5z"/>'),
  plan: I('<path d="M4 4h16v16H4z"/><path d="M4 10h8v10"/>'),
  elev: I('<path d="M4 4h16v16H4z"/><path d="M4 12h16M10 12v8"/>'),
  house: I('<path d="M3 11 12 4l9 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>'),
  section: I('<path d="M4 20V9l8-5 8 5v11"/><path d="M2 14h20" stroke-dasharray="4 2"/>'),
  cube: I('<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="M12 11v10M4 7l8 4 8-4"/>'),
  split: I('<path d="M3 4h18v16H3z"/><path d="M3 12h18"/>'),
  side: I('<path d="M3 4h18v16H3z"/><path d="M12 4v16"/>'),
  single: I('<path d="M3 4h18v16H3z"/>'),
  iso: I('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>'),
  top: I('<path d="M4 4h16v16H4z"/><path d="M8 8h8v8H8z"/>'),
  front: I('<path d="M4 6h16v12H4z"/>'),
  persp: I('<path d="M3 20 9 6h6l6 14z"/><path d="M9 6l3 14 3-14"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'),
  moon: I('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
  image: I('<path d="M4 5h16v14H4z"/><path d="M4 16l5-5 4 4 3-3 4 4"/><circle cx="16" cy="9" r="1.5"/>'),
  panel: I('<path d="M3 4h18v16H3z"/><path d="M9 4v16"/>'),
  panelr: I('<path d="M3 4h18v16H3z"/><path d="M15 4v16"/>'),
  units: I('<path d="M3 15 15 3l6 6L9 21z"/><path d="m7 11 2 2M10 8l2 2M13 5l2 2"/>'),
  fit: I('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  zoomin: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M8 11h6M11 8v6"/>'),
  zoomout: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M8 11h6"/>'),
  grid: I('<path d="M4 4h16v16H4z"/><path d="M4 10h16M4 16h16M10 4v16M16 4v16"/>'),
  stairs: I('<path d="M3 20h5v-4h4v-4h4V8h5"/><path d="M3 20h18"/>'),
  roof: I('<path d="M2 12 12 4l10 8"/><path d="M5 11v9h14v-9"/>'),
  joists: I('<path d="M3 5h18v14H3z"/><path d="M3 9h18M3 13h18M3 17h18"/>'),
  deck: I('<path d="M3 10h18v4H3z"/><path d="M5 14v6M19 14v6M12 14v6"/><path d="M3 7h18"/>'),
  foundation: I('<path d="M4 20h16"/><path d="M6 20v-8h12v8"/><path d="M8 12V8h8v4"/>'),
  site: I('<path d="M3 17c4-8 8-8 18 0"/><path d="M3 20c4-5 8-5 18 0"/><path d="M3 14c4-8 8-8 18 0" opacity=".5"/>'),
  survey: I('<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="4"/>'),
  up: I('<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>'),
  down: I('<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  help: I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7"/><circle cx="12" cy="17" r=".8"/>'),
  more: I('<path d="m7 10 5 5 5-5"/>'),
};

export const QUICK = [
  { id: 'save', label: 'Save', icon: 'save' }, { id: 'undo', label: 'Undo', icon: 'undo', when: 'canUndo' }, { id: 'redo', label: 'Redo', icon: 'redo', when: 'canRedo' },
];

// The menus. Ids are kept from the earlier ribbon tabs so saved layouts and the browser checks keep working ("home" is the Edit menu).
export const MENUS = [
  { id: 'file', label: 'File', groups: [
    { label: 'Project', items: [{ id: 'new', label: 'New', icon: 'new' }, { id: 'open', label: 'Open', icon: 'open' }, { id: 'save', label: 'Save', icon: 'save' }, { id: 'saveAs', label: 'Save as', icon: 'save', when: 'hasHost' }, { id: 'openRecent', label: 'Recent', icon: 'open', when: 'hasHost' }] },
    { label: 'Import', items: [{ id: 'importDxf', label: 'Drawing (DXF; DWG explained)', icon: 'open' }, { id: 'importIfc', label: 'Model (IFC)', icon: 'open' }, { id: 'importOpeningCatalog', label: 'Door and window catalog (CSV)', icon: 'csv' }, { id: 'openingCatalogTemplate', label: 'Catalog template', icon: 'csv' }] },
    { label: 'Catalog', items: [{ id: 'importCatalog', label: 'Import catalog', icon: 'open' }, { id: 'exportCatalog', label: 'Export catalog', icon: 'save' }, { id: 'removeCatalog', label: 'Remove catalog', icon: 'trash', when: 'userCatalog' }] },
    { label: 'Export', items: [{ id: 'glb', label: 'Model (GLB)', icon: 'glb', when: 'hasWalls' }, { id: 'glbNoSite', label: 'Model, no terrain (GLB)', icon: 'glb', when: 'hasWalls' }, { id: 'ifc', label: 'Model (IFC)', icon: 'glb', when: 'hasWalls' }, { id: 'csv', label: 'Item list (CSV)', icon: 'csv', when: 'hasItems' }, { id: 'planSvg', label: 'Plan (SVG)', icon: 'plan', when: 'hasWalls' }, { id: 'planPng', label: 'Plan (PNG)', icon: 'plan', when: 'hasWalls' }, { id: 'planDxf', label: 'Plan (DXF)', icon: 'plan', when: 'hasWalls' }] },
    { label: 'Print', items: [{ id: 'sheets', label: 'Sheets (PDF)', icon: 'plan', when: 'hasWalls' }, { id: 'print', label: 'Print', icon: 'print' }] },
  ] },
  { id: 'home', label: 'Edit', groups: [
    { label: 'History', items: [{ id: 'undo', label: 'Undo', icon: 'undo', when: 'canUndo' }, { id: 'redo', label: 'Redo', icon: 'redo', when: 'canRedo' }] },
    { label: 'Selection', items: [{ id: 'selectTool', label: 'Select', icon: 'select', toggle: 'selecting' }, { id: 'properties', label: 'Properties', icon: 'note', when: 'hasSelection' }, { id: 'delete', label: 'Delete', icon: 'trash', when: 'canDelete' }] },
    { label: 'Find', items: [{ id: 'findCommand', label: 'Find a command', icon: 'search' }] },
  ] },
  { id: 'room', label: 'Room', groups: [
    { label: 'Walls', items: [{ id: 'drawWalls', label: 'Draw walls', icon: 'draw', toggle: 'drawing' }, { id: 'newRoom', label: 'New room', icon: 'room' }, { id: 'roomProperties', label: 'Room properties', icon: 'room', when: 'hasRooms' }, { id: 'wallLength', label: 'Wall length', icon: 'ruler', when: 'wallSelected' }, { id: 'moveWall', label: 'Move wall', icon: 'move', when: 'wallSelected' }] },
    { label: 'Photo', items: [{ id: 'addPhoto', label: 'Add photo', icon: 'image' }, { id: 'calibratePhoto', label: 'Set scale', icon: 'ruler', when: 'hasPhoto' }, { id: 'photoSettings', label: 'Photo', icon: 'image', when: 'hasPhoto' }, { id: 'traceWalls', label: 'Trace walls', icon: 'draw', when: 'hasPhoto' }] },
    { label: 'Openings', items: [{ id: 'addDoor', label: 'Add door', icon: 'door', when: 'hasWalls' }, { id: 'addWindow', label: 'Add window', icon: 'window', when: 'hasWalls' }] },
  ] },
  { id: 'build', label: 'Build', groups: [
    { label: 'Levels', items: [{ id: 'addLevel', label: 'Add level', icon: 'stairs' }, { id: 'levelUp', label: 'Level above', icon: 'up', when: 'hasLevelUp' }, { id: 'levelDown', label: 'Level below', icon: 'down', when: 'hasLevelDown' }, { id: 'levelSettings', label: 'Level settings', icon: 'ruler' }] },
    { label: 'Stairs', items: [{ id: 'addStair', label: 'Add stairs', icon: 'stairs' }] },
    { label: 'Annotate', items: [{ id: 'addDimension', label: 'Dimension', icon: 'ruler', when: 'hasWalls' }, { id: 'addNote', label: 'Note', icon: 'note', when: 'hasWalls' }, { id: 'addLeader', label: 'Leader', icon: 'note', when: 'hasWalls' }, { id: 'addNorthArrow', label: 'North arrow', icon: 'site', when: 'hasWalls' }] },
    { label: 'Railings', items: [{ id: 'addStairRailing', label: 'Stair railing', icon: 'stairs', when: 'hasWalls' }, { id: 'addGuard', label: 'Guard', icon: 'stairs', when: 'hasWalls' }] },
    { label: 'Walls', items: [{ id: 'wallTypes', label: 'Wall types', icon: 'joists', when: 'hasWalls' }, { id: 'customWallType', label: 'Custom wall type', icon: 'joists' }] },
    { label: 'Framing', items: [{ id: 'wallFramingSettings', label: 'Wall framing', icon: 'joists', when: 'hasRooms' }, { id: 'addFraming', label: 'Add joists', icon: 'joists', when: 'hasRooms' }, { id: 'sizeTables', label: 'Size tables', icon: 'joists' }] },
    { label: 'Deck', items: [{ id: 'addDeck', label: 'Add deck or porch', icon: 'deck', when: 'hasWalls' }, { id: 'addPorchRoof', label: 'Porch roof and columns', icon: 'roof', when: 'hasWalls' }, { id: 'addRetainingWall', label: 'Add retaining wall', icon: 'site', when: 'hasWalls' }] },
    { label: 'Sections', items: [{ id: 'addSection', label: 'Add section', icon: 'section', when: 'hasWalls' }] },
    { label: 'Foundation', items: [{ id: 'foundationSettings', label: 'Foundation', icon: 'foundation', when: 'hasRooms' }] },
    { label: 'Roof', items: [{ id: 'addRoof', label: 'Add roof', icon: 'roof', when: 'hasRooms' }, { id: 'addAutoRoof', label: 'Roof over the house', icon: 'roof', when: 'hasWalls' }, { id: 'addDormer', label: 'Add dormer', icon: 'roof', when: 'hasRoof' }, { id: 'addChimney', label: 'Add chimney', icon: 'roof', when: 'hasRoof' }, { id: 'addSkylight', label: 'Add skylight', icon: 'roof', when: 'hasRoof' }] },
    { label: 'Site', items: [{ id: 'importSurvey', label: 'Import survey', icon: 'survey' }, { id: 'sitePad', label: 'Building pad', icon: 'site', when: 'hasSurvey' }, { id: 'clearSite', label: 'Clear survey', icon: 'trash', when: 'hasSurvey' }] },
  ] },
  { id: 'items', label: 'Items', groups: [
    { label: 'Place', items: [{ id: 'addItem', label: 'Add to run', icon: 'add', when: 'canAdd' }] },
    { label: 'Arrange', items: [{ id: 'pack', label: 'Pack left', icon: 'pack', when: 'runSelected' }, { id: 'gaps', label: 'Show gaps', icon: 'gap', when: 'runSelected' }, { id: 'addFillers', label: 'Add fillers', icon: 'filler', when: 'runSelected' }] },
    { label: 'Furniture', items: [{ id: 'addFurniture', label: 'Add furniture', icon: 'add' }] },
    { label: 'Surfaces', items: [{ id: 'toggleTops', label: 'Countertops', icon: 'counter', toggle: 'topsOn' }, { id: 'topSettings', label: 'Settings', icon: 'ruler' }] },
    { label: 'Trim', items: [{ id: 'toggleTrim', label: 'Trim', icon: 'trim', toggle: 'trimOn' }, { id: 'trimSettings', label: 'Settings', icon: 'ruler' }] },
    { label: 'Shop', items: [{ id: 'designCabinet', label: 'Design cabinet', icon: 'cutlist', when: 'shopSelected' }, { id: 'shopPrices', label: 'Shop prices', icon: 'ruler' }] },
  ] },
  { id: 'present', label: 'Presentation', groups: [
    { label: 'Documents', items: [{ id: 'quote', label: 'Quote', icon: 'quote', when: 'hasItems' }, { id: 'quoteSettings', label: 'Quote settings', icon: 'ruler' }, { id: 'sheetSetup', label: 'Sheet setup (paper, scale)', icon: 'ruler' }, { id: 'textStyle', label: 'Text and dimension style', icon: 'note' }, { id: 'takeoffCsv', label: 'Material takeoff (CSV)', icon: 'csv', when: 'hasWalls' }, { id: 'csv', label: 'Item list (CSV)', icon: 'csv', when: 'hasItems' }, { id: 'cutList', label: 'Cut list', icon: 'cutlist', when: 'hasCutList' }, { id: 'cutCsv', label: 'Cut list (CSV)', icon: 'csv', when: 'hasCutList' }, { id: 'sheets', label: 'Sheets (PDF)', icon: 'plan', when: 'hasWalls' }, { id: 'print', label: 'Print', icon: 'print' }] },
    { label: '3D', items: [{ id: 'glb', label: 'Model (GLB)', icon: 'glb', when: 'hasWalls' }, { id: 'saveImage', label: 'Save image (PNG)', icon: 'image' }] },
    { label: 'Materials', items: [{ id: 'materials', label: 'Materials', icon: 'counter', when: 'hasWalls' }, { id: 'selectionMaterial', label: 'Material of selection', icon: 'counter', when: 'materialTarget' }] },
  ] },
  { id: 'view', label: 'View', groups: [
    { label: 'Layout', items: [{ id: 'layoutSingle', label: 'One view', icon: 'single', toggle: 'single' }, { id: 'layoutSplit', label: 'Two views, stacked', icon: 'split', toggle: 'split' }, { id: 'layoutSide', label: 'Two views, side by side', icon: 'side', toggle: 'side' }] },
    { label: 'Show in view', items: [{ id: 'showPlan', label: 'Floor plan', icon: 'plan', toggle: 'viewPlan' }, { id: 'showElevation', label: 'Cabinet elevation', icon: 'elev', toggle: 'viewElevation' }, { id: 'showExterior', label: 'House elevation', icon: 'house', toggle: 'viewExterior' }, { id: 'showSection', label: 'Section', icon: 'section', toggle: 'viewSection' }, { id: 'show3d', label: '3D', icon: 'cube', toggle: 'view3d' }] },
    { label: 'Plan', items: [{ id: 'zoomIn', label: 'Zoom in', icon: 'zoomin' }, { id: 'zoomOut', label: 'Zoom out', icon: 'zoomout' }, { id: 'zoomFit', label: 'Fit to view', icon: 'fit' }, { id: 'toggleGrid', label: 'Grid', icon: 'grid', toggle: 'grid' }] },
    { label: 'Render', items: [{ id: 'renderMode', label: 'Sun and shadows', icon: 'sun', toggle: 'lookOn' }, { id: 'sunStudy', label: 'Sun study', icon: 'sun' }, { id: 'saveImage', label: 'Save image (PNG)', icon: 'image' }, { id: 'explodeView', label: 'Pull parts apart', icon: 'iso', toggle: 'explodeOn' }] },
    { label: '3D camera', items: [{ id: 'camPersp', label: 'Perspective', icon: 'persp' }, { id: 'camIso', label: 'Isometric', icon: 'iso' }, { id: 'camTop', label: 'Top', icon: 'top' }, { id: 'camFront', label: 'Front', icon: 'front' }, { id: 'saveCamera', label: 'Save this view', icon: 'image', when: 'has3d' }, { id: 'forgetCamera', label: 'Forget a saved view', icon: 'trash', when: 'hasCameras' }] },
    { label: 'Panels', items: [{ id: 'toggleCatalog', label: 'Library and Project', icon: 'panelr', toggle: 'catalogOpen' }, { id: 'toggleSide', label: 'Properties and lists', icon: 'panelr', toggle: 'sideOpen' }, { id: 'togglePalette', label: 'Tool palette', icon: 'panel', toggle: 'paletteOpen' }, { id: 'toggleLabels', label: 'Toolbar labels', icon: 'note', toggle: 'labelsOn' }] },
    { label: 'Appearance', items: [{ id: 'themeLight', label: 'Light', icon: 'sun', toggle: 'themeLight' }, { id: 'themeDark', label: 'Dark', icon: 'moon', toggle: 'themeDark' }, { id: 'themeAuto', label: 'Follow the system', icon: 'panel', toggle: 'themeAuto' }, { id: 'units', label: 'Units', icon: 'units' }] },
  ] },
  { id: 'help', label: 'Help', groups: [
    { label: 'Help', items: [{ id: 'shortcuts', label: 'Keyboard shortcuts (?)', icon: 'help' }, { id: 'findCommand', label: 'Find a command', icon: 'search' }, { id: 'about', label: 'About this app', icon: 'help' }] },
  ] },
];

const SEP = { sep: true };
// Two toolbars under the menus: building the house, then views and cabinets. The level control sits at the right end of the first.
export const TOOLBARS = [
  { id: 'build', label: 'Build', items: [
    { id: 'selectTool', label: 'Select', icon: 'select', toggle: 'selecting' },
    { id: 'drawWalls', label: 'Walls', icon: 'draw', toggle: 'drawing' }, { id: 'newRoom', label: 'Room', icon: 'room' },
    { id: 'addDoor', label: 'Door', icon: 'door', when: 'hasWalls' }, { id: 'addWindow', label: 'Window', icon: 'window', when: 'hasWalls' }, SEP,
    { id: 'addStair', label: 'Stairs', icon: 'stairs', more: ['addStairRailing', 'addGuard'] },
    { id: 'addAutoRoof', label: 'Roof', icon: 'roof', when: 'hasWalls', more: ['addRoof', 'addDormer', 'addChimney', 'addSkylight'] },
    { id: 'addDeck', label: 'Deck', icon: 'deck', when: 'hasWalls', more: ['addPorchRoof', 'addRetainingWall'] },
    { id: 'addFraming', label: 'Framing', icon: 'joists', when: 'hasRooms', more: ['wallFramingSettings', 'wallTypes', 'customWallType', 'sizeTables'] },
    { id: 'foundationSettings', label: 'Foundation', icon: 'foundation', when: 'hasRooms' },
    { id: 'importSurvey', label: 'Site', icon: 'survey', more: ['sitePad', 'clearSite'] }, SEP,
    { id: 'addDimension', label: 'Dimension', icon: 'ruler', when: 'hasWalls', more: ['addNote', 'addLeader', 'addNorthArrow'] },
    { id: 'addSection', label: 'Section', icon: 'section', when: 'hasWalls' },
    { id: 'roomProperties', label: 'Rooms', icon: 'room', when: 'hasRooms' },
    { spacer: true }, { levels: true },
  ] },
  { id: 'views', label: 'Views and cabinets', items: [
    { id: 'showPlan', label: 'Plan', icon: 'plan', toggle: 'viewPlan' }, { id: 'showElevation', label: 'Cab. elev.', icon: 'elev', toggle: 'viewElevation' }, { id: 'showExterior', label: 'House', icon: 'house', toggle: 'viewExterior' }, { id: 'showSection', label: 'Section', icon: 'section', toggle: 'viewSection' }, { id: 'show3d', label: '3D', icon: 'cube', toggle: 'view3d' }, SEP,
    { id: 'layoutSingle', label: 'One', icon: 'single', toggle: 'single' }, { id: 'layoutSplit', label: 'Stacked', icon: 'split', toggle: 'split' }, { id: 'layoutSide', label: 'Side', icon: 'side', toggle: 'side' }, SEP,
    { id: 'camPersp', label: 'Camera', icon: 'persp', more: ['camIso', 'camTop', 'camFront', 'saveCamera', 'forgetCamera'] }, { id: 'renderMode', label: 'Sun', icon: 'sun', toggle: 'lookOn', more: ['sunStudy'] }, { id: 'explodeView', label: 'Apart', icon: 'iso', toggle: 'explodeOn' }, { id: 'saveImage', label: 'Image', icon: 'image' }, SEP,
    { id: 'addItem', label: 'Add', icon: 'add', when: 'canAdd' }, { id: 'addFillers', label: 'Fillers', icon: 'filler', when: 'runSelected' }, { id: 'pack', label: 'Pack', icon: 'pack', when: 'runSelected' }, { id: 'gaps', label: 'Gaps', icon: 'gap', when: 'runSelected' },
    { id: 'toggleTops', label: 'Tops', icon: 'counter', toggle: 'topsOn', more: ['topSettings'] }, { id: 'toggleTrim', label: 'Trim', icon: 'trim', toggle: 'trimOn', more: ['trimSettings'] }, { id: 'designCabinet', label: 'Design', icon: 'cutlist', when: 'shopSelected' }, { id: 'addFurniture', label: 'Furniture', icon: 'add' }, SEP,
    { id: 'quote', label: 'Quote', icon: 'quote', when: 'hasItems' }, { id: 'sheets', label: 'Sheets', icon: 'plan', when: 'hasWalls' }, { id: 'materials', label: 'Materials', icon: 'counter', when: 'hasWalls' },
  ] },
];

// The narrow palette down the left edge: the tools you reach for most while drawing.
export const PALETTE = [
  { id: 'selectTool', label: 'Select', icon: 'select', toggle: 'selecting' }, { id: 'drawWalls', label: 'Draw walls', icon: 'draw', toggle: 'drawing' }, { id: 'newRoom', label: 'New room', icon: 'room' },
  { id: 'addDoor', label: 'Add door', icon: 'door', when: 'hasWalls' }, { id: 'addWindow', label: 'Add window', icon: 'window', when: 'hasWalls' },
  { id: 'addDimension', label: 'Dimension', icon: 'ruler', when: 'hasWalls' }, { id: 'addNote', label: 'Note', icon: 'note', when: 'hasWalls' }, SEP,
  { id: 'zoomIn', label: 'Zoom in', icon: 'zoomin' }, { id: 'zoomOut', label: 'Zoom out', icon: 'zoomout' }, { id: 'zoomFit', label: 'Fit to view', icon: 'fit' }, { id: 'toggleGrid', label: 'Grid', icon: 'grid', toggle: 'grid' },
];

// Every command once, with its menu path, for the finder and the flyouts.
export const COMMANDS = (() => {
  const map = new Map();
  for (const m of MENUS) for (const g of m.groups) for (const it of g.items) if (!map.has(it.id)) map.set(it.id, { ...it, menu: m.id, path: `${m.label} › ${g.label}` });
  return map;
})();
export const findCommands = (text, flags, limit = 8) => {
  const q = text.trim().toLowerCase(); if (!q) return [];
  const words = q.split(/\s+/);
  return [...COMMANDS.values()].filter((c) => { const hay = `${c.label} ${c.path}`.toLowerCase(); return words.every((w) => hay.includes(w)); })
    .sort((a, b) => (a.label.toLowerCase().startsWith(q) ? 0 : 1) - (b.label.toLowerCase().startsWith(q) ? 0 : 1))
    .slice(0, limit).map((c) => ({ ...c, enabled: !c.when || !!flags[c.when] }));
};

// The edit toolbar: the tools that apply to what is selected. `title` is what the selection is called.
export function editTools(selection, flags, title) {
  const t = (id, label) => ({ ...(COMMANDS.get(id) ?? { id, label: id }), ...(label ? { label } : {}) });
  if (!selection) return { title: 'Nothing selected', items: [t('drawWalls'), t('newRoom'), t('addLevel'), t('addFurniture')] };
  if (selection.type === 'item') return { title, items: [t('properties'), t('pack'), t('addFillers'), t('gaps'), ...(flags.shopSelected ? [t('designCabinet')] : []), t('delete')] };
  if (selection.type === 'wall') return { title, items: [t('properties'), t('wallLength'), t('moveWall'), t('addDoor'), t('addWindow'), t('wallTypes'), t('selectionMaterial', 'Material'), t('addDimension')] };
  if (selection.type === 'opening') return { title, items: [t('properties'), t('delete')] };
  return { title, items: [t('properties'), ...(flags.materialTarget ? [t('selectionMaterial', 'Material')] : []), ...(flags.canDelete ? [t('delete')] : [])] };
}

// ---------- rendering ----------
const el = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
// A command button. `attr` is data-cmd in menus and data-tool everywhere else, so a command has one data-cmd element at most.
function button(b, flags, { attr = 'data-tool', cls = 'tb' } = {}) {
  const n = el('button', cls); n.type = 'button'; n.setAttribute(attr, b.id); n.title = b.label; n.setAttribute('aria-label', b.label);
  n.innerHTML = `${ICONS[b.icon] ?? ''}<span>${b.label}</span>`;
  if (b.when) n.disabled = !flags[b.when];
  if (b.toggle) n.setAttribute('aria-pressed', String(!!flags[b.toggle]));
  return n;
}
function menuTitles(menubarEl, openMenu) {
  menubarEl.replaceChildren(...MENUS.map((m) => {
    const b = el('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = m.label; b.dataset.tab = m.id; b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', String(m.id === openMenu));
    return b;
  }));
}
function menuPanel(menuEl, menubarEl, openMenu, flags) {
  const menu = MENUS.find((m) => m.id === openMenu);
  menuEl.hidden = !menu; if (!menu) { menuEl.replaceChildren(); return; }
  menuEl.replaceChildren(...menu.groups.map((g) => {
    const wrap = el('div', 'group'); const label = el('div', 'group-label'); label.textContent = g.label; wrap.append(label);
    wrap.append(...g.items.map((b) => button(b, flags, { attr: 'data-cmd', cls: 'rb' })));
    return wrap;
  }));
  const title = menubarEl.querySelector(`[data-tab="${openMenu}"]`), r = title?.getBoundingClientRect();
  if (r) { menuEl.style.left = `${Math.max(4, Math.min(r.left, innerWidth - menuEl.offsetWidth - 8))}px`; menuEl.style.top = `${r.bottom + 2}px`; }
}
function levelControl(levels, activeLevel) {
  const box = el('div', 'levels'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Level');
  const i = levels.findIndex((l) => l.id === activeLevel);
  const down = button({ id: 'levelDown', label: 'Level below', icon: 'down' }, {}); down.disabled = i <= 0;
  const up = button({ id: 'levelUp', label: 'Level above', icon: 'up' }, {}); up.disabled = i < 0 || i >= levels.length - 1;
  const sel = el('select'); sel.setAttribute('aria-label', 'Level to show and draw on'); sel.dataset.levelPick = '1';
  for (const l of levels) { const o = el('option'); o.value = l.id; o.textContent = l.name; o.selected = l.id === activeLevel; sel.append(o); }
  const add = button({ id: 'addLevel', label: 'Add level', icon: 'add' }, {});
  box.append(down, sel, up, add);
  return box;
}
function toolbar(def, flags, ctx) {
  const row = el('div', 'toolbar'); row.setAttribute('role', 'toolbar'); row.setAttribute('aria-label', def.label);
  for (const it of def.items) {
    if (it.sep) { row.append(el('span', 'tbsep')); continue; }
    if (it.spacer) { row.append(el('span', 'spacer')); continue; }
    if (it.levels) { row.append(levelControl(ctx.levels, ctx.activeLevel)); continue; }
    const b = button(it, flags);
    if (!it.more) { row.append(b); continue; }
    const split = el('span', 'tbsplit'); const more = el('button', 'tbmore'); more.type = 'button'; more.dataset.more = it.id; more.title = `More: ${it.label}`; more.setAttribute('aria-label', `More tools like ${it.label}`); more.setAttribute('aria-expanded', String(ctx.flyout === it.id)); more.innerHTML = ICONS.more;
    split.append(b, more); row.append(split);
  }
  return row;
}
function flyoutPanel(flyoutEl, toolbarsEl, flyout, flags) {
  const parent = [...TOOLBARS.flatMap((t) => t.items)].find((it) => it.id === flyout && it.more);
  flyoutEl.hidden = !parent; if (!parent) { flyoutEl.replaceChildren(); return; }
  flyoutEl.replaceChildren(...[parent.id, ...parent.more].map((id) => button(COMMANDS.get(id) ?? { id, label: id }, flags, { cls: 'rb' })));
  const anchor = toolbarsEl.querySelector(`[data-more="${flyout}"]`), r = anchor?.getBoundingClientRect();
  if (r) { flyoutEl.style.left = `${Math.max(4, Math.min(r.left - 40, innerWidth - flyoutEl.offsetWidth - 8))}px`; flyoutEl.style.top = `${r.bottom + 2}px`; }
}
function editbar(editbarEl, selection, flags, title) {
  const { title: name, items } = editTools(selection, flags, title);
  const label = el('span', 'eb-title'); label.textContent = name;
  editbarEl.replaceChildren(label, ...items.map((b) => button(b, flags, { cls: 'eb' })));
}

// Draws every part of the shell. `openMenu` and `flyout` are the ids of the open menu and flyout, or null.
export function renderShell({ menubarEl, menuEl, toolbarsEl, flyoutEl, paletteEl, editbarEl, quickEl, openMenu, flyout, flags, simple, levels, activeLevel, selection, selectionTitle }) {
  menuTitles(menubarEl, openMenu);
  menuPanel(menuEl, menubarEl, openMenu, flags);
  toolbarsEl.classList.toggle('simple', simple); menuEl.classList.toggle('simple', simple);
  toolbarsEl.replaceChildren(...TOOLBARS.map((t) => toolbar(t, flags, { levels, activeLevel, flyout })));
  flyoutPanel(flyoutEl, toolbarsEl, flyout, flags);
  paletteEl.replaceChildren(...PALETTE.map((b) => (b.sep ? el('span', 'ptsep') : button(b, flags, { cls: 'pt' }))));
  editbar(editbarEl, selection, flags, selectionTitle);
  quickEl.replaceChildren(...QUICK.map((b) => button(b, flags, { cls: 'qb' })));
}
