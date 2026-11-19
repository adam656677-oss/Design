// Ribbon definition and renderer. Tab and group names are this project's own proposal; they are not taken from any other product.
// Each button has an id handled in main.js. `when` names a state flag that enables it; `toggle` names a state flag shown as pressed.
const I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICONS = {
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
  cube: I('<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="M12 11v10M4 7l8 4 8-4"/>'),
  split: I('<path d="M3 4h18v16H3z"/><path d="M3 12h18"/>'),
  single: I('<path d="M3 4h18v16H3z"/>'),
  iso: I('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>'),
  top: I('<path d="M4 4h16v16H4z"/><path d="M8 8h8v8H8z"/>'),
  front: I('<path d="M4 6h16v12H4z"/>'),
  persp: I('<path d="M3 20 9 6h6l6 14z"/><path d="M9 6l3 14 3-14"/>'),
  panel: I('<path d="M3 4h18v16H3z"/><path d="M9 4v16"/>'),
  panelr: I('<path d="M3 4h18v16H3z"/><path d="M15 4v16"/>'),
  units: I('<path d="M3 15 15 3l6 6L9 21z"/><path d="m7 11 2 2M10 8l2 2M13 5l2 2"/>'),
  fit: I('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  stairs: I('<path d="M3 20h5v-4h4v-4h4V8h5"/><path d="M3 20h18"/>'),
  roof: I('<path d="M2 12 12 4l10 8"/><path d="M5 11v9h14v-9"/>'),
  joists: I('<path d="M3 5h18v14H3z"/><path d="M3 9h18M3 13h18M3 17h18"/>'),
  site: I('<path d="M3 17c4-8 8-8 18 0"/><path d="M3 20c4-5 8-5 18 0"/><path d="M3 14c4-8 8-8 18 0" opacity=".5"/>'),
  survey: I('<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="4"/>'),
};

export const QUICK = [
  { id: 'save', label: 'Save', icon: 'save' },
  { id: 'undo', label: 'Undo', icon: 'undo', when: 'canUndo' },
  { id: 'redo', label: 'Redo', icon: 'redo', when: 'canRedo' },
];

export const TABS = [
  {
    id: 'file',
    label: 'File',
    groups: [
      {
        label: 'Project',
        items: [
          { id: 'new', label: 'New', icon: 'new' },
          { id: 'open', label: 'Open', icon: 'open' },
          { id: 'save', label: 'Save', icon: 'save' },
          { id: 'saveAs', label: 'Save as', icon: 'save', when: 'hasHost' },
          { id: 'openRecent', label: 'Recent', icon: 'open', when: 'hasHost' },
        ],
      },
      {
        label: 'Import',
        items: [
          { id: 'importDxf', label: 'Drawing (DXF; DWG explained)', icon: 'open' },
          { id: 'importIfc', label: 'Model (IFC)', icon: 'open' },
          { id: 'importOpeningCatalog', label: 'Door and window catalog (CSV)', icon: 'csv' },
          { id: 'openingCatalogTemplate', label: 'Catalog template', icon: 'csv' },
        ],
      },
      {
        label: 'Catalog',
        items: [
          { id: 'importCatalog', label: 'Import catalog', icon: 'open' },
          { id: 'exportCatalog', label: 'Export catalog', icon: 'save' },
          { id: 'removeCatalog', label: 'Remove catalog', icon: 'trash', when: 'userCatalog' },
        ],
      },
      {
        label: 'Export',
        items: [
          { id: 'glb', label: 'Model (GLB)', icon: 'glb', when: 'hasWalls' },
          { id: 'glbNoSite', label: 'Model, no terrain (GLB)', icon: 'glb', when: 'hasWalls' },
          { id: 'ifc', label: 'Model (IFC)', icon: 'glb', when: 'hasWalls' },
          { id: 'csv', label: 'Item list (CSV)', icon: 'csv', when: 'hasItems' },
          { id: 'planSvg', label: 'Plan (SVG)', icon: 'plan', when: 'hasWalls' },
          { id: 'planPng', label: 'Plan (PNG)', icon: 'plan', when: 'hasWalls' },
          { id: 'planDxf', label: 'Plan (DXF)', icon: 'plan', when: 'hasWalls' },
        ],
      },
    ],
  },
  {
    id: 'home',
    label: 'Home',
    groups: [
      {
        label: 'History',
        items: [
          { id: 'undo', label: 'Undo', icon: 'undo', when: 'canUndo' },
          { id: 'redo', label: 'Redo', icon: 'redo', when: 'canRedo' },
        ],
      },
      { label: 'Edit', items: [{ id: 'delete', label: 'Delete', icon: 'trash', when: 'canDelete' }] },
    ],
  },
  {
    id: 'room',
    label: 'Room',
    groups: [
      {
        label: 'Walls',
        items: [
          { id: 'drawWalls', label: 'Draw walls', icon: 'draw', toggle: 'drawing' },
          { id: 'newRoom', label: 'New room', icon: 'room' },
          { id: 'roomProperties', label: 'Room properties', icon: 'room', when: 'hasRooms' },
          { id: 'wallLength', label: 'Wall length', icon: 'ruler', when: 'wallSelected' },
          { id: 'moveWall', label: 'Move wall', icon: 'move', when: 'wallSelected' },
        ],
      },
      {
        label: 'Photo',
        items: [
          { id: 'addPhoto', label: 'Add photo', icon: 'plan' },
          { id: 'calibratePhoto', label: 'Set scale', icon: 'ruler', when: 'hasPhoto' },
          { id: 'photoSettings', label: 'Photo', icon: 'elev', when: 'hasPhoto' },
          { id: 'traceWalls', label: 'Trace walls', icon: 'draw', when: 'hasPhoto' },
        ],
      },
      {
        label: 'Openings',
        items: [
          { id: 'addDoor', label: 'Add door', icon: 'door', when: 'wallSelected' },
          { id: 'addWindow', label: 'Add window', icon: 'window', when: 'wallSelected' },
        ],
      },
    ],
  },
  {
    id: 'build',
    label: 'Build',
    groups: [
      {
        label: 'Levels',
        items: [
          { id: 'addLevel', label: 'Add level', icon: 'stairs' },
          { id: 'levelSettings', label: 'Level settings', icon: 'ruler' },
        ],
      },
      { label: 'Stairs', items: [{ id: 'addStair', label: 'Add stairs', icon: 'stairs' }] },
      {
        label: 'Annotate',
        items: [
          { id: 'addDimension', label: 'Dimension', icon: 'ruler', when: 'hasWalls' },
          { id: 'addNote', label: 'Note', icon: 'trim', when: 'hasWalls' },
          { id: 'addLeader', label: 'Leader', icon: 'trim', when: 'hasWalls' },
          { id: 'addNorthArrow', label: 'North arrow', icon: 'site', when: 'hasWalls' },
        ],
      },
      {
        label: 'Railings',
        items: [
          { id: 'addStairRailing', label: 'Stair railing', icon: 'stairs', when: 'hasWalls' },
          { id: 'addGuard', label: 'Guard', icon: 'stairs', when: 'hasWalls' },
        ],
      },
      {
        label: 'Walls',
        items: [
          { id: 'wallTypes', label: 'Wall types', icon: 'joists', when: 'hasWalls' },
          { id: 'customWallType', label: 'Custom wall type', icon: 'joists' },
        ],
      },
      {
        label: 'Framing',
        items: [
          { id: 'wallFramingSettings', label: 'Wall framing', icon: 'joists', when: 'hasRooms' },
          { id: 'addFraming', label: 'Add joists', icon: 'joists', when: 'hasRooms' },
          { id: 'sizeTables', label: 'Size tables', icon: 'joists' },
        ],
      },
      {
        label: 'Deck',
        items: [
          { id: 'addDeck', label: 'Add deck or porch', icon: 'joists', when: 'hasWalls' },
          { id: 'addPorchRoof', label: 'Porch roof and columns', icon: 'roof', when: 'hasWalls' },
          { id: 'addRetainingWall', label: 'Add retaining wall', icon: 'site', when: 'hasWalls' },
        ],
      },
      { label: 'Sections', items: [{ id: 'addSection', label: 'Add section', icon: 'elev', when: 'hasWalls' }] },
      { label: 'Foundation', items: [{ id: 'foundationSettings', label: 'Foundation', icon: 'site', when: 'hasRooms' }] },
      {
        label: 'Roof',
        items: [
          { id: 'addRoof', label: 'Add roof', icon: 'roof', when: 'hasRooms' },
          { id: 'addAutoRoof', label: 'Roof over the house', icon: 'roof', when: 'hasWalls' },
          { id: 'addDormer', label: 'Add dormer', icon: 'roof', when: 'hasRoof' },
          { id: 'addChimney', label: 'Add chimney', icon: 'roof', when: 'hasRoof' },
          { id: 'addSkylight', label: 'Add skylight', icon: 'roof', when: 'hasRoof' },
        ],
      },
      {
        label: 'Site',
        items: [
          { id: 'importSurvey', label: 'Import survey', icon: 'survey' },
          { id: 'sitePad', label: 'Building pad', icon: 'site', when: 'hasSurvey' },
          { id: 'clearSite', label: 'Clear survey', icon: 'trash', when: 'hasSurvey' },
        ],
      },
    ],
  },
  {
    id: 'items',
    label: 'Items',
    groups: [
      { label: 'Place', items: [{ id: 'addItem', label: 'Add to run', icon: 'add', when: 'canAdd' }] },
      {
        label: 'Arrange',
        items: [
          { id: 'pack', label: 'Pack left', icon: 'pack', when: 'runSelected' },
          { id: 'gaps', label: 'Show gaps', icon: 'gap', when: 'runSelected' },
          { id: 'addFillers', label: 'Add fillers', icon: 'filler', when: 'runSelected' },
        ],
      },
      { label: 'Furniture', items: [{ id: 'addFurniture', label: 'Add furniture', icon: 'add' }] },
      {
        label: 'Surfaces',
        items: [
          { id: 'toggleTops', label: 'Countertops', icon: 'counter', toggle: 'topsOn' },
          { id: 'topSettings', label: 'Settings', icon: 'ruler' },
        ],
      },
      {
        label: 'Trim',
        items: [
          { id: 'toggleTrim', label: 'Trim', icon: 'trim', toggle: 'trimOn' },
          { id: 'trimSettings', label: 'Settings', icon: 'ruler' },
        ],
      },
      {
        label: 'Shop',
        items: [
          { id: 'designCabinet', label: 'Design cabinet', icon: 'cutlist', when: 'shopSelected' },
          { id: 'shopPrices', label: 'Shop prices', icon: 'ruler' },
        ],
      },
    ],
  },
  {
    id: 'present',
    label: 'Presentation',
    groups: [
      {
        label: 'Documents',
        items: [
          { id: 'quote', label: 'Quote', icon: 'quote', when: 'hasItems' },
          { id: 'quoteSettings', label: 'Quote settings', icon: 'ruler' },
          { id: 'sheetSetup', label: 'Sheet setup (paper, scale)', icon: 'ruler' },
          { id: 'takeoffCsv', label: 'Material takeoff (CSV)', icon: 'csv', when: 'hasWalls' },
          { id: 'csv', label: 'Item list (CSV)', icon: 'csv', when: 'hasItems' },
          { id: 'cutList', label: 'Cut list', icon: 'cutlist', when: 'hasCutList' },
          { id: 'cutCsv', label: 'Cut list (CSV)', icon: 'csv', when: 'hasCutList' },
          { id: 'sheets', label: 'Sheets (PDF)', icon: 'plan', when: 'hasWalls' },
          { id: 'print', label: 'Print', icon: 'print' },
        ],
      },
      { label: '3D', items: [{ id: 'glb', label: 'Model (GLB)', icon: 'glb', when: 'hasWalls' }] },
      {
        label: 'Materials',
        items: [
          { id: 'materials', label: 'Materials', icon: 'counter', when: 'hasWalls' },
          { id: 'selectionMaterial', label: 'Material of selection', icon: 'counter', when: 'materialTarget' },
        ],
      },
    ],
  },
  {
    id: 'view',
    label: 'View',
    groups: [
      {
        label: 'Layout',
        items: [
          { id: 'layoutSingle', label: 'One view', icon: 'single', toggle: 'single' },
          { id: 'layoutSplit', label: 'Two views', icon: 'split', toggle: 'split' },
        ],
      },
      {
        label: 'Show in view',
        items: [
          { id: 'showPlan', label: 'Plan', icon: 'plan' },
          { id: 'showElevation', label: 'Cabinet elevation', icon: 'elev' },
          { id: 'showExterior', label: 'House elevation', icon: 'elev' },
          { id: 'showSection', label: 'Section', icon: 'elev' },
          { id: 'show3d', label: '3D', icon: 'cube' },
        ],
      },
      {
        label: 'Render',
        items: [
          { id: 'renderMode', label: 'Sun and shadows', icon: 'persp', toggle: 'lookOn' },
          { id: 'sunStudy', label: 'Sun study', icon: 'persp' },
          { id: 'saveImage', label: 'Save image (PNG)', icon: 'plan' },
          { id: 'explodeView', label: 'Pull parts apart', icon: 'iso', toggle: 'explodeOn' },
        ],
      },
      {
        label: '3D camera',
        items: [
          { id: 'camPersp', label: 'Perspective', icon: 'persp' },
          { id: 'camIso', label: 'Isometric', icon: 'iso' },
          { id: 'camTop', label: 'Top', icon: 'top' },
          { id: 'camFront', label: 'Front', icon: 'front' },
        ],
      },
      {
        label: 'Panels',
        items: [
          { id: 'toggleCatalog', label: 'Catalog', icon: 'panel', toggle: 'catalogOpen' },
          { id: 'toggleSide', label: 'Properties', icon: 'panelr', toggle: 'sideOpen' },
          { id: 'units', label: 'Units', icon: 'units' },
          { id: 'shortcuts', label: 'Shortcuts (?)', icon: 'panel' },
        ],
      },
    ],
  },
];

const button = (b, flags, quick) => {
  const el = document.createElement('button');
  el.className = 'rb';
  el.type = 'button';
  el.dataset.cmd = b.id;
  el.title = b.label;
  el.setAttribute('aria-label', b.label);
  el.innerHTML = `${ICONS[b.icon] ?? ''}<span>${b.label}</span>`;
  if (b.when) el.disabled = !flags[b.when];
  if (b.toggle) el.setAttribute('aria-pressed', String(!!flags[b.toggle]));
  return el;
};

export function renderRibbon({ tabsEl, bodyEl, quickEl, activeTab, flags, simple }) {
  tabsEl.replaceChildren(
    ...TABS.map((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.role = 'tab';
      b.textContent = t.label;
      b.dataset.tab = t.id;
      b.setAttribute('aria-selected', String(t.id === activeTab));
      return b;
    }),
  );
  const tab = TABS.find((t) => t.id === activeTab) ?? TABS[0];
  bodyEl.classList.toggle('simple', simple);
  bodyEl.replaceChildren(
    ...tab.groups.map((g) => {
      const wrap = document.createElement('div');
      wrap.className = 'group';
      const items = document.createElement('div');
      items.className = 'group-items';
      items.append(...g.items.map((b) => button(b, flags)));
      const label = document.createElement('div');
      label.className = 'group-label';
      label.textContent = g.label;
      wrap.append(items, label);
      return wrap;
    }),
  );
  quickEl.replaceChildren(...QUICK.map((b) => button(b, flags)));
}
