// UI wiring: ribbon, catalog panel, work area panes, properties and lists. All design logic lives in store.js and src/.
import { parsePlayCatalog, PLAY_CATALOG_TEMPLATE } from '../src/playground/catalog.js';
import { createApp } from './store.js';
import { planView, PLAN_VIEWS, cabinetPolygon, resolveView } from './planView.js';
import { wallLength, wallFootprint } from '../src/core/geometry.js';
import { previewSegment, pointAlong, closesLoop, segmentsFromPoints, overlaySvg } from './wallTool.js';
import { snapMove, chooseTarget } from './dragMove.js';
import { crossRunObstacles } from '../src/cabinets/crossrun.js';
import { productBottom } from '../src/cabinets/run.js';
import { renderRibbon, tabOf } from './ribbon.js';
import { askForm, showInfo, toast } from './dialogs.js';
import { dimValues, defaultConfig, groupProducts, formatMoney } from './catalogUi.js';
import { importCatalog, configureProduct, findProduct } from '../src/catalog/catalog.js';
import { elevationSvg, fmtIn } from '../src/cabinets/elevation.js';
import { toCsv, CABINET_COLUMNS } from '../src/cabinets/schedule.js';
import { cutListRows, CUT_LIST_COLUMNS, isShopItem, effectiveDesign, shopInput, frontLayout, describeDesign } from '../src/cabinets/shopCutList.js';
import { frontSketch } from './frontView.js';
import { cutOutRange } from '../src/cabinets/applianceCheck.js';
import { writeSafe, readSafe } from '../src/core/safeSave.js';
import { planSvg, planToDxf } from './planExport.js';
import { exportIfc } from '../src/export/ifc.js';
import { buildTakeoff, takeoffCsv } from '../src/arch/takeoff.js';
import { lumberCsv } from '../src/arch/lumberList.js';
import { projectCosts, priceBookCsv } from '../src/arch/costReport.js';
import { energyCsv } from '../src/arch/energy.js';
import { sunPosition } from '../src/core/sun.js';
import { SHORTCUTS, sanitizeLayout, pickLayout } from './shortcuts.js';
import { addUserCatalog, listUserCatalogs, readUserCatalog, removeUserCatalog } from './userCatalogs.js';
import { composeCatalogs } from '../src/catalog/compose.js';
import { createArchUi } from './archUi.js';
import { createShopUi } from './shopUi.js';
import { TEMPLATES, CATEGORIES } from '../src/furniture/furniture.js';
import { kitchenRuns, planKitchen, appliancePlacement } from '../src/cabinets/kitchenLayout.js';
import { wallNeighbourDistances, moveForDistance } from '../src/core/wallDims.js';
import { overlapDepth } from '../src/furniture/clearance.js';
import { exteriorElevation, buildingSection, defaultSections, FACES } from '../src/arch/houseViews.js';
import { houseSvg } from './houseSvg.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { nearestRun } from '../src/cabinets/link.js';
import { parseLength, formatLength } from '../src/core/units.js';
import { feetToInches, inchesToFeet } from '../src/core/scale.js';
import { openingType, openingTypesFor, DEFAULT_TYPE, CASINGS } from '../src/core/openingLibrary.js';
import { parseOpeningCatalog, OPENING_CATALOG_TEMPLATE } from '../src/core/openingCatalog.js';
import { itemPoints } from '../src/core/transform.js';
import { walkFrames } from '../src/core/walkthrough.js';
import { PROJECT_TEMPLATES } from './templates.js';
import { clientViewerHtml } from '../src/export/clientViewer.js';
import { buildProjectNodes } from '../src/export/projectExport.js';
import { buildSheets } from './sheets.js';
import { commentList } from '../src/core/comments.js';
import { LOGO_MAX } from '../src/cabinets/quoteLines.js';
import { pinchStep } from '../src/core/pinch.js';

const $ = (id) => document.getElementById(id);
const AUTOSAVE = 'designapp.autosave.v1';
// Catalogs the app can load. The choice is remembered; each catalog has its own autosave because a project's cabinets belong to one catalog.
const CATALOGS = [
  { id: 'sample', file: 'sample-catalog.json', label: 'Sample (invented test data)' },
  { id: 'kraftmaid', file: 'kraftmaid-2022-23-slice.json', label: 'KraftMaid 2022-23 Spec Book (no prices)' },
  { id: 'shop', file: 'shop-catalog.json', label: 'Shop-built cabinets (custom, with cut list)' },
  { id: 'mixed', compose: ['kraftmaid', 'shop'], name: 'KraftMaid Spec Book + shop-built', label: 'KraftMaid + shop-built (one project)' },
];
let catalogId = 'sample';
const LAYOUT_KEY = 'designapp.layout.v1';
const autosaveKey = () => `${AUTOSAVE}.${catalogId}`;
let autosaveFailed = false;
const safe = (fn, fallback) => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

// Small DOM builder: text goes in as text, never as HTML.
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

const host = typeof window !== 'undefined' ? (window.designHost ?? null) : null;
// in the desktop app, errors in the page go to its error log (Help > Show the error log), so a problem can be reported afterwards
if (host?.log) {
  window.addEventListener('error', (e) => host.log('ERROR', `${e.message} (${e.filename}:${e.lineno})${e.error?.stack ? `\n${e.error.stack}` : ''}`));
  window.addEventListener('unhandledrejection', (e) => host.log('ERROR', `unhandled: ${e.reason?.stack ?? e.reason}`));
}
function adopt(opened) {
  if (!opened) return;
  try {
    app.load(opened.text);
    ui.selection = null;
    ui.file = { path: opened.path, name: opened.name };
    toast(opened.recovered ? `Opened the backup of ${opened.name}: the file itself was damaged` : `Opened ${opened.name}`, !!opened.recovered);
  } catch (err) {
    toast(`Could not open ${opened.name}: ${err.message}`, true);
  }
}
async function saveToHost(existing) {
  const saved = await host.save({ text: app.save(), name: fileName('design.json'), path: existing ?? undefined });
  if (saved) {
    ui.file = saved;
    toast(`Saved ${saved.name}`);
  }
}
const SNAPS_KEY = 'designapp.snaps';
const ui = {
  // snap switches in the status bar: whole-inch grid, 45 degree angles, wall ends and midpoints (remembered in this browser)
  snaps: { grid: true, angle: true, ends: true, square: true },
  explode: 0,
  look: { on: false, azimuth: 225, elevation: 45, latitude: 40, month: 6, day: 21, hour: 15 },
  face: 'south',
  sectionId: null,
  tab: 'home',
  simple: false,
  layout: 'single',
  panes: { a: 'plan', b: 'elevation' },
  active: 'a',
  units: 'imperial',
  catalogOpen: true,
  sideOpen: true,
  selection: null,
  product: null,
  config: null,
  search: '',
  elevationRun: null,
  ltab: 'catalog',
  planView: 'all',
  grid: true,
  zoom: 1,
  pan: { x: 0, y: 0 }, // screen px the plan is moved by in its pane (drag to pan)
  frame: null, // the plan extent held still once the view is zoomed or panned; Fit lets go of it
  draw: null,
};
let app, catalog;
const money = (cents) => (catalog.priced === false ? '\u2014' : formatMoney(cents, catalog.currency));
const viewports = {}; // pane key -> viewport
let createViewport = null;

// ---------- selection helpers ----------
const runById = (id) => app.view.runs.find((r) => r.id === id);
const itemOf = (sel) => {
  const r = sel?.type === 'item' && runById(sel.runId);
  return r ? { run: r, item: r.items.find((i) => i.id === sel.itemId) } : null;
};
const runForSelection = () => {
  const s = ui.selection;
  if (s?.type === 'item') return runById(s.runId);
  if (s?.type === 'wall') return app.view.runs.find((r) => r.wallId === s.id);
  return null;
};
const targetRun = () => runForSelection() ?? app.view.runs[0] ?? null;
const validSelection = () => {
  const s = ui.selection;
  if (!s) return;
  const ok =
    s.type === 'item'
      ? itemOf(s)?.item
      : s.type === 'wall'
        ? app.view.project.walls[s.id]
        : s.type === 'arch'
          ? s.kind === 'site'
            ? app.arch.site.points.length
            : app.arch[s.kind]?.[s.id]
          : app.view.project.openings[s.id];
  if (!ok) ui.selection = null;
};
const fmt = (feet) => formatLength(feet, ui.units);

// ---------- commands ----------
const download = (name, data, type) => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
// a client or job-site viewer file (src/export/clientViewer.js)
async function viewerFile(site) {
  const nodes = buildProjectNodes(app.view.project, {
    roomProps: app.arch.rooms,
    wallTypes: app.view.arch.wallTypes,
    runs: app.view.runs,
    surfaces: app.view.surfaces,
    trim: app.view.trim,
    extraNodes: archNodes(),
    materials: app.view.materials,
    openingParts: true,
    cornerCheck: 'off',
    ceilings: false,
  }).nodes;
  const text = async (u) => {
    const r = await fetch(new URL(u, import.meta.url));
    if (!r.ok) throw new Error('The 3D viewer scripts could not be read');
    return r.text();
  };
  const html = clientViewerHtml({
    name: app.view.project.name || 'Project',
    date: new Date().toISOString().slice(0, 10),
    nodes,
    threeSrc: await text('../node_modules/three/build/three.module.js'),
    orbitSrc: await text('./vendor/OrbitControls.js'),
    ...(site
      ? {
          sheets: buildSheets(app.view, { catalog, units: ui.units, projectName: app.view.project.name || 'Project', setup: app.arch.sheet }),
          sheetCss: await text('./styles.css'),
          comments: commentList(app.view.arch.comments ?? []).rows,
        }
      : {}),
  });
  download(fileName(site ? 'site.html' : '3d.html'), html, 'text/html');
  toast(
    site
      ? `Saved the job-site file (${Math.round(html.length / 1024)} KB): the 3D view, every sheet and the comments in one HTML file. Copy it to a phone or tablet; it opens in the browser with no app and no internet. It is a copy as of now.`
      : `Saved a 3D view for the client (${Math.round(html.length / 1024)} KB): one HTML file that opens in any browser, with no install and no internet. Email it or put it on a shared drive. It is a copy as of now, not a live link.`,
  );
  return html.length;
}

// the 3D view, opening one in the other pane when none is showing
function need3d() {
  if (!Object.values(viewports).length) {
    // the other pane shows the 3D view, side by side with the plan
    ui.layout = 'split';
    ui.panes[ui.active === 'a' ? 'b' : 'a'] = '3d';
    render();
  }
  const vp = Object.values(viewports)[0];
  if (!vp) throw new Error('The 3D view could not be opened');
  return vp;
}
const fileName = (ext) => `${(app.view.project.name || 'project').replace(/[^\w.-]+/g, '_')}.${ext}`;
const feetField = (label, value, hint) => ({ name: label, label, value, hint });

async function cmdNewRoom() {
  const r = await askForm('New room', [feetField('Width', "12'", "Feet and inches, e.g. 12' or 12'-6\""), feetField('Depth', "10'")], { ok: 'Create' });
  if (!r) return;
  app.newRoom(parseLength(r.Width), parseLength(r.Depth), nextRoomOrigin());
}
function nextRoomOrigin() {
  const ws = Object.values(app.view.project.walls);
  return ws.length ? { x: Math.max(...ws.flatMap((w) => [w.start.x, w.end.x])) + 4, y: 0 } : { x: 0, y: 0 };
}
const parseSigned = (text) => {
  const t = String(text).trim();
  return t.startsWith('-') ? -parseLength(t.slice(1).trim(), ui.units) : parseLength(t.replace(/^\+/, ''), ui.units);
};
// ---- copy, paste, mirror and repeat (src/core/transform.js, app.copyGroup): the selection as a group of walls, furniture and other objects
function selectedGroup() {
  if (ui.multi) return { walls: [...ui.multi.walls], furniture: [...ui.multi.furniture], arch: [] };
  const s = ui.selection;
  if (s?.type === 'wall') return { walls: [s.id], furniture: [], arch: [] };
  if (s?.type === 'arch' && s.kind === 'furniture') return { walls: [], furniture: [s.id], arch: [] };
  if (s?.type === 'arch' && s.kind !== 'site') return { walls: [], furniture: [], arch: [{ kind: s.kind, id: s.id }] };
  return null;
}
const groupSize = (g) => g.walls.length + g.furniture.length + g.arch.length;
function selectMade(made) {
  if (made.walls.length + made.furniture.length + made.arch.length === 1 && made.arch.length) {
    ui.multi = null;
    ui.selection = { type: 'arch', kind: made.arch[0].kind, id: made.arch[0].id };
  } else if (made.walls.length + made.furniture.length === 1 && !made.arch.length) {
    ui.multi = null;
    ui.selection = made.walls.length ? { type: 'wall', id: made.walls[0] } : { type: 'arch', kind: 'furniture', id: made.furniture[0] };
  } else {
    ui.selection = null;
    ui.multi = made.walls.length + made.furniture.length ? { walls: made.walls, furniture: made.furniture } : null;
  }
}
async function cmdMoveWall() {
  const w = app.view.project.walls[ui.selection?.id];
  if (!w) return;
  const r = await askForm(
    'Move wall',
    [feetField('Distance', "1'", 'Positive moves the wall toward the room, negative away from it. Walls joined at its ends follow.')],
    { ok: 'Move' },
  );
  if (r) app.moveWall(w.id, parseSigned(r.Distance));
}
async function cmdWallLength() {
  const w = app.view.project.walls[ui.selection?.id];
  if (!w) return;
  const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  const r = await askForm(
    'Wall length',
    [
      feetField('Length', formatLength(len), 'The far end of the wall moves.'),
      {
        name: 'Corners',
        label: 'Corners',
        type: 'select',
        value: 'square',
        options: [
          ['square', 'Keep square (neighbour slides)'],
          ['corner', 'Only move the shared corner'],
        ],
      },
    ],
    { ok: 'Apply' },
  );
  if (r) app.resizeWall(w.id, parseLength(r.Length), { square: r.Corners === 'square' });
}
// With a wall selected the dialog opens at once; otherwise the next click on a wall in the plan picks it (and where along it), Esc cancels.
async function cmdOpening(kind, at = null) {
  const w = app.view.project.walls[ui.selection?.type === 'wall' ? ui.selection.id : ''];
  if (!w) {
    if (!Object.keys(app.view.project.walls).length) return toast('Draw walls first (Home > Draw walls or New room).', true);
    ui.pickWall = { kind };
    if (ui.panes[ui.active] !== 'plan') ui.panes[ui.active] = 'plan';
    render();
    toast(`Click the wall for the ${kind}. Esc cancels.`);
    return;
  }
  const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  const types = openingTypesFor(kind),
    groups = [...new Set(types.map((x) => x.group ?? ''))];
  const r = await askForm(
    `Add ${kind}`,
    [
      {
        name: 'type',
        label: 'Type',
        type: 'select',
        value: DEFAULT_TYPE[kind],
        options: types.map((x) => [x.id, `${x.group ? `${x.group}: ` : ''}${x.name}`]),
        hint: groups.length > 1 ? "The opening takes the type's size; change it afterwards in Properties" : '',
      },
      feetField(
        'Offset',
        '',
        at === null
          ? 'Distance from the start of the wall to the left edge. Leave blank to centre it'
          : 'Distance from the start of the wall to the left edge. Leave blank to centre it where you clicked',
      ),
    ],
    { ok: 'Add' },
  );
  if (!r) return;
  const t = openingType(r.type),
    off = String(r.Offset ?? '').trim() ? parseLength(r.Offset) : Math.max(0, Math.min(len - t.width, at === null ? (len - t.width) / 2 : at - t.width / 2));
  app.addOpening(w.id, kind, off, undefined, undefined, undefined, r.type);
}
function cmdAddItem() {
  const run = targetRun();
  if (!ui.product) return toast('Pick an item in the catalog first.', true);
  if (!run) return toast('Draw a room first (Room > New room).', true);
  const corner = !!findProduct(catalog, ui.config.sku)?.corner;
  if (corner) app.placeCorner(run.id, ui.config.sku, autoHand(ui.config));
  else app.place(run.id, ui.config.sku, ui.config);
  toast(`Added ${ui.config.sku} ${corner ? 'in the corner of' : 'to'} wall ${app.view.runs.indexOf(run) + 1}`);
}
// A blind corner's hand is set by which corner it goes in, so the configurator's hand is dropped before placing.
function autoHand(cfg) {
  const prod = findProduct(catalog, cfg.sku ?? '');
  if (!(prod?.corner?.kind === 'blind' && prod.options?.hand)) return cfg;
  const { hand, ...options } = cfg.options;
  return { ...cfg, options };
}
function cmdAddFillers() {
  const run = runForSelection();
  if (!run) return;
  const r = app.addFillers(run.id);
  toast(
    `Added ${r.placed} filler${r.placed > 1 ? 's' : ''}${r.skipped.length ? `; ${r.skipped.length} gap${r.skipped.length > 1 ? 's' : ''} skipped: ${r.skipped[0]}` : ''}`,
    r.skipped.length > 0,
  );
}
function cmdGaps() {
  const run = runForSelection();
  if (!run) return;
  const gaps = app.view.gaps[run.id];
  const body = gaps.length
    ? h(
        'table',
        { class: 'list' },
        h('tr', {}, h('th', {}, 'Row'), h('th', {}, 'From'), h('th', {}, 'Width'), h('th', {}, 'Status')),
        ...gaps.map((g) =>
          h(
            'tr',
            {},
            h('td', {}, g.layer),
            h('td', {}, fmtIn(g.u)),
            h('td', {}, fmtIn(g.width)),
            h('td', {}, { filler: 'needs a filler', tooSmall: 'too small to fill', open: 'open space' }[g.status]),
          ),
        ),
      )
    : h('p', {}, 'The run is completely filled.');
  showInfo(`Gaps along ${run.id}`, body);
}
let archNodesFor = null,
  archNodesCache = null,
  archNodesExplode = 0;
const archNodes = () => {
  const a = app.view.arch;
  if (a !== archNodesFor || archNodesExplode !== ui.explode) {
    archNodesFor = a;
    archNodesExplode = ui.explode;
    const w = Object.values(app.view.project.walls);
    archNodesCache = buildArchNodes(a, {
      explode: ui.explode,
      levels: app.view.project.levels,
      ceilingHeightFt: w.length ? Math.max(...w.map((x) => x.height ?? 8)) : 8,
    });
  }
  return archNodesCache;
};
const shopUi = createShopUi({
  get app() {
    return app;
  },
  get catalog() {
    return catalog;
  },
  h,
  ui,
  $,
  render: () => render(),
  money: (c) => money(c),
  itemOf: (s) => itemOf(s),
  toggleDraw: () => toggleDraw(),
});
const {
  cmdTopSettings,
  cmdTrimSettings,
  cmdDesign,
  cmdSheets,
  readPhoto,
  cmdCalibratePhoto,
  cmdStraightenPhoto,
  calibClick,
  cmdTraceWalls,
  cmdPhotoSettings,
  cmdShopPrices,
  cmdCutList,
  surfaceLines,
  grandTotal,
  cmdQuoteSettings,
  cmdQuote,
  toInches,
} = shopUi;
const archUi = createArchUi({
  getApp: () => app,
  ui,
  h,
  askForm,
  toast,
  parseLength,
  formatLength,
  render: () => render(),
  select: (x) => select(x),
  field: (l, c) => field(l, c),
  run2: (fn) => run2(fn),
  units: () => ui.units,
  onPano: (pt) => run2(() => commands.panoramaAt(pt)),
});
const commands = {
  ...archUi.commands,
  // Wall specification: type, height and length of the selected wall (double-click a wall, or right-click it)
  async wallSpec() {
    const w = app.view.project.walls[ui.selection?.type === 'wall' ? ui.selection.id : ''];
    if (!w) return toast('Click a wall first.', true);
    const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
    const r = await askForm(
      'Wall specification',
      [
        {
          name: 'type',
          label: 'Wall type',
          type: 'select',
          value: w.type ?? '',
          options: [['', 'Plain wall (no layers)'], ...app.wallTypeList.map((t) => [t.id, t.label])],
          hint: `Thickness now ${fmt(w.thickness)}; a wall type sets it from its layers`,
        },
        { name: 'height', label: 'Height', value: formatLength(w.height, ui.units) },
        // a piece of a curved wall: the whole curve is reshaped by its bulge instead of one piece's length
        w.curve
          ? {
              name: 'bulge',
              label: 'Curve bulge (ft, + bulges to the left of its start)',
              value: String(w.curve.bulge),
              hint: 'How far the middle of the curve stands off the straight line between its ends; 0 makes it straight',
            }
          : { name: 'length', label: 'Length', value: formatLength(len, ui.units), hint: 'The start stays put; the end moves (the walls joined there follow)' },
      ],
      { ok: 'Apply' },
    );
    if (!r) return;
    const ids = w.curve
      ? Object.values(app.view.project.walls)
          .filter((x) => x.curve?.id === w.curve.id)
          .map((x) => x.id)
      : [w.id];
    if ((r.type || null) !== (w.type ?? null)) app.setWallType(ids, r.type || null);
    const hgt = parseLength(r.height);
    if (Math.abs(hgt - w.height) > 1e-6) for (const id of ids) app.setWallHeight(id, hgt);
    if (w.curve) {
      const bulge = Number(r.bulge);
      if (!Number.isFinite(bulge)) throw new Error('Type the bulge in feet, such as 3 or -2.5');
      if (Math.abs(bulge - w.curve.bulge) > 1e-9) {
        app.setCurveBulge(w.curve.id, bulge);
        ui.selection = null;
        return render();
      }
    } else {
      const newLen = parseLength(r.length);
      if (Math.abs(newLen - len) > 1e-6) app.resizeWall(w.id, newLen);
    }
    ui.selection = { type: 'wall', id: w.id };
    render();
  },
  // a first draft of a kitchen in one room: walls for a one-wall, galley, L or U kitchen, the appliances, then cabinets from the loaded catalog (one undo step)
  async kitchenLayout() {
    const lv = app.activeLevel,
      rooms = app.view.rooms.map((r, i) => ({ r, i })).filter(({ r }) => !lv || !r.levelId || r.levelId === lv);
    if (!rooms.length) return toast('Draw a closed room first (Home > New room or Draw walls).', true);
    const yes = [
      ['yes', 'Yes'],
      ['no', 'No'],
    ];
    const r = await askForm(
      'Kitchen layout',
      [
        ...(rooms.length > 1
          ? [
              {
                name: 'room',
                label: 'Room',
                type: 'select',
                value: String(rooms[0].i),
                options: rooms.map(({ r: rm, i }) => [String(i), `Room ${i + 1} (${Math.round(rm.area)} sq ft)`]),
              },
            ]
          : []),
        {
          name: 'layout',
          label: 'Shape',
          type: 'select',
          value: 'L',
          options: [
            ['one', 'One wall (the longest)'],
            ['galley', 'Galley (two facing walls)'],
            ['L', 'L-shape (two walls at a corner)'],
            ['U', 'U-shape (three walls)'],
          ],
        },
        { name: 'sink', label: 'Sink (under the widest window)', type: 'select', value: 'yes', options: yes },
        { name: 'dishwasher', label: 'Dishwasher (beside the sink)', type: 'select', value: 'yes', options: yes },
        { name: 'range', label: 'Range (30 in)', type: 'select', value: 'yes', options: yes },
        { name: 'fridge', label: 'Refrigerator (36 in)', type: 'select', value: 'yes', options: yes },
        { name: 'uppers', label: 'Wall cabinets', type: 'select', value: 'yes', options: yes },
      ],
      { ok: 'Lay out' },
    );
    if (!r) return;
    const roomIndex = rooms.length > 1 ? Number(r.room) : rooms[0].i,
      runs = kitchenRuns(
        app.view.runs.filter((x) => x.roomIndex === roomIndex && !x.island), // the layout is along the walls; islands are added on their own
        r.layout,
      );
    const plan = planKitchen({
      runs,
      catalog,
      dimValues,
      choose: Object.fromEntries(['sink', 'dishwasher', 'range', 'fridge', 'uppers'].map((k) => [k, r[k] === 'yes'])),
    });
    if (!plan.cabinets.length && !plan.appliances.length) return toast(plan.notes[0] ?? 'Nothing could be laid out in this room.', true);
    const cabs = plan.cabinets.map((c) => ({
      runId: c.runId,
      sku: c.sku,
      selection: { ...defaultConfig(catalog, c.sku), width: c.width, ...(c.height ? { height: c.height } : {}) },
      u: c.u,
    }));
    const pieces = plan.appliances.map((a) => {
      const run0 = runById(a.runId),
        T = TEMPLATES[a.template];
      return { template: a.template, w: a.width, d: T.d, h: T.h, ...appliancePlacement(run0, a.u, a.width, T.d) };
    });
    const skipped = app.placeMany('Kitchen layout', cabs, pieces);
    ui.selection = null;
    render();
    const lines = [...plan.notes, ...skipped.map((t) => `Left out: ${t}`)];
    showInfo(
      'Kitchen laid out',
      h(
        'div',
        {},
        h(
          'p',
          {},
          `${cabs.length - skipped.length} cabinet(s) and ${pieces.length} appliance(s) placed as one step (Undo takes it all back). A starting layout, not a design: check every size.`,
        ),
        lines.length ? h('ul', {}, ...lines.map((t) => h('li', {}, t))) : null,
      ),
    );
  },
  // a new project from a template (app/templates.js): built with the ordinary commands, so all of it can be changed
  async newFromTemplate() {
    const keys = Object.keys(PROJECT_TEMPLATES);
    const r = await askForm(
      'New from a template',
      [
        {
          name: 'template',
          label: 'Template',
          type: 'select',
          value: keys[0],
          options: keys.map((k) => [k, PROJECT_TEMPLATES[k].label]),
          hint: keys.map((k) => `${PROJECT_TEMPLATES[k].label}: ${PROJECT_TEMPLATES[k].description}`).join(' '),
        },
      ],
      { ok: app.canUndo ? 'Discard this project and start' : 'Start' },
    );
    if (!r) return;
    const T = PROJECT_TEMPLATES[r.template];
    start();
    T.build(app);
    ui.zoom = 1;
    ui.pan = { x: 0, y: 0 };
    ui.frame = null;
    render();
    toast(`${T.label}: ${T.description}`);
  },
  async new() {
    if (app.canUndo && !(await askForm('Start a new project?', [], { ok: 'Discard and start new' }))) return;
    start();
  },
  // with the desktop shell (window.designHost) files are real files, written crash-safely; in a browser they are a download and a file picker
  async open() {
    if (!host) {
      $('file-open').click();
      return;
    }
    adopt(await host.open());
  },
  async save() {
    if (!host) {
      download(fileName('design.json'), app.save(), 'application/json');
      toast('Saved');
      return;
    }
    await saveToHost(ui.file?.path);
  },
  async saveAs() {
    if (host) await saveToHost(null);
    else await commands.save();
  },
  async openRecent() {
    const list = host ? await host.recent() : [];
    if (!list.length) {
      toast('No recent projects yet');
      return;
    }
    const r = await askForm(
      'Open a recent project',
      [{ name: 'file', label: 'Project', type: 'select', value: list[0].path, options: list.map((e) => [e.path, `${e.name}  (${e.path})`]) }],
      { ok: 'Open' },
    );
    if (r) adopt(await host.openRecent(r.file));
  },
  glb() {
    const r = app.exportGlb();
    download(fileName('glb'), r.glb, 'model/gltf-binary');
    toast(`Exported 3D model${r.warnings.length ? ` with ${r.warnings.length} warning(s)` : ''}`);
  },
  ifc() {
    const r = exportIfc(app.view, { name: app.view.project.name || 'Project' });
    download(fileName('ifc'), r.text, 'application/x-step');
    toast(
      `Exported IFC: ${r.counts.walls} walls, ${r.counts.doors} doors, ${r.counts.windows} windows, ${r.counts.slabs} floors, ${r.counts.roofs} roofs, ${r.counts.cabinets} cabinets.${r.notes.length ? ` ${r.notes[0]}.` : ''}`,
    );
  },
  glbNoSite() {
    const r = app.exportGlb({ site: false });
    download(fileName('house.glb'), r.glb, 'model/gltf-binary');
    toast(
      `Exported the 3D model without the terrain and retaining walls, grouped by level, for Twinmotion or another viewer with its own landscape${r.warnings.length ? ` (${r.warnings.length} warning(s))` : ''}`,
    );
  },
  takeoffCsv() {
    const t = buildTakeoff(app.view);
    if (!t.rows.length) throw new Error('Nothing to count yet: add walls, a roof, a foundation or framing');
    download(fileName('takeoff.csv'), takeoffCsv(t), 'text/csv');
    toast(`Material takeoff: ${t.rows.length} lines in ${t.sections.length} sections, quantities only`);
  },
  lumberCsv() {
    const L = app.view.arch?.lumber;
    if (!L) throw new Error('Nothing is framed yet: turn on wall framing, or add joists, a deck or a roof with rafters');
    download(fileName('lumber.csv'), lumberCsv(L), 'text/csv');
    toast(`Lumber list: ${L.totals.boards} boards, ${L.totals.boardFeet} board ft, ${L.totals.savedPct} % less than a board for each cut`);
  },
  energyCsv() {
    const E = app.view.arch?.energy;
    if (!E) throw new Error('Draw the outside walls first');
    download(fileName('energy-envelope.csv'), energyCsv(E), 'text/csv');
    toast('Energy envelope: the areas and U-factors to type into REScheck (this is not a REScheck file)');
  },
  priceBookCsv() {
    const P = projectCosts(app.view);
    if (!P) throw new Error('Nothing to price yet: add walls, a roof, a foundation or framing');
    download(fileName('price-book.csv'), priceBookCsv(P.rows, app.view.arch.costs), 'text/csv');
    toast('Price book: fill in unit_price (and labour_hours_per_unit) from your supplier, then File, Import price book');
  },
  planSvg() {
    download(fileName('plan.svg'), planSvg(app.view, { units: ui.units }), 'image/svg+xml');
    toast('Exported the plan as SVG');
  },
  planDxf() {
    download(fileName('plan.dxf'), planToDxf(app.view), 'application/dxf');
    toast('Exported the plan as DXF (inches; layers WALLS, DOORS, WINDOWS, CAB-BASE, CAB-WALL, CAB-TALL, COUNTERTOPS, TRIM, LABELS)');
  },
  // PNG: the SVG drawn onto a canvas at twice its size
  async planPng() {
    const svg = planSvg(app.view, { units: ui.units, width: 1400, height: 1000 }),
      img = new Image(),
      url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    await new Promise((ok, no) => {
      img.onload = ok;
      img.onerror = () => no(new Error('The plan could not be drawn'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.width * 2;
    c.height = img.height * 2;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    download(fileName('plan.png'), blob, 'image/png');
    toast('Exported the plan as PNG');
  },
  csv() {
    download(fileName('items.csv'), toCsv(app.view.schedule.rows, CABINET_COLUMNS), 'text/csv');
  },
  undo() {
    app.undo();
  },
  redo() {
    app.redo();
  },
  copySel() {
    const g = selectedGroup();
    if (!g) throw new Error('Select walls, furniture or another drawn object first (Shift + click or drag a box for several)');
    ui.clipboard = g;
    toast(`Copied ${groupSize(g)} thing${groupSize(g) === 1 ? '' : 's'}. Ctrl+V pastes a copy 2 ft over and down.`);
  },
  pasteSel() {
    if (!ui.clipboard) throw new Error('Copy something first (select it, then Ctrl+C)');
    const made = app.copyGroup(ui.clipboard, { dx: 2, dy: -2 });
    // the next paste copies the new copy, so repeated pastes step across the plan
    ui.clipboard = { walls: made.walls, furniture: made.furniture, arch: made.arch };
    selectMade(made);
    render();
    toast('Pasted: drag it into place, or use Move.');
  },
  async mirrorSel() {
    const g = selectedGroup();
    if (!g) throw new Error('Select what to mirror first');
    const r = await askForm(
      'Mirror',
      [
        {
          name: 'axis',
          label: 'Flip',
          type: 'select',
          value: 'x',
          options: [
            ['x', 'Left to right'],
            ['y', 'Top to bottom'],
          ],
        },
        {
          name: 'how',
          label: 'Keep the original',
          type: 'select',
          value: 'copy',
          options: [
            ['copy', 'Yes: make a mirrored copy beside it'],
            ['move', 'No: flip it where it is'],
          ],
        },
      ],
      { ok: 'Mirror' },
    );
    if (!r) return;
    if (r.how === 'move') {
      app.copyGroup(g, { mirror: r.axis, inPlace: true });
      toast('Mirrored. Door swings and cabinet hands are not flipped: check them.');
    } else {
      // the copy goes beside the original, across the side of the group's box
      const pts = [
          ...g.walls.flatMap((id) => [app.view.project.walls[id].start, app.view.project.walls[id].end]),
          ...[...g.furniture.map((id) => ({ kind: 'furniture', id })), ...g.arch].flatMap((x) => itemPoints(app.arch[x.kind][x.id])),
        ],
        span = (k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
      const made = app.copyGroup(g, { mirror: r.axis, dx: r.axis === 'x' ? span('x') : 0, dy: r.axis === 'y' ? -span('y') : 0 });
      selectMade(made);
      toast('Mirrored copy made beside it. Door swings and cabinet hands are not flipped: check them.');
    }
    render();
  },
  async rotateSel() {
    const g = selectedGroup();
    if (!g) throw new Error('Select what to turn first');
    const r = await askForm('Rotate', [{ name: 'angle', label: 'Turn by (degrees, + counterclockwise)', value: '90' }], { ok: 'Rotate' });
    if (!r) return;
    const a = Number(r.angle);
    if (!Number.isFinite(a) || !a) throw new Error('Type an angle in degrees, such as 90 or -45');
    app.copyGroup(g, { rotate: a, inPlace: true });
    render();
    toast(`Turned ${a}\u00b0 about the middle of the selection.`);
  },
  async alignSel() {
    const g = selectedGroup();
    if (!g || g.furniture.length + g.arch.length < 2)
      throw new Error('Select two or more furniture pieces (Shift + click or drag a box); walls are not lined up this way');
    const r = await askForm(
      'Align and distribute',
      [
        {
          name: 'how',
          label: 'Line them up',
          type: 'select',
          value: 'left',
          options: [
            ['left', 'Left edges'],
            ['right', 'Right edges'],
            ['top', 'Top edges'],
            ['bottom', 'Bottom edges'],
            ['centerX', 'Centres, in a column'],
            ['centerY', 'Centres, in a row'],
            ['distributeX', 'Spread evenly across'],
            ['distributeY', 'Spread evenly up and down'],
          ],
        },
      ],
      { ok: 'Arrange' },
    );
    if (!r) return;
    app.arrangeGroup(g, r.how);
    render();
  },
  async arraySel() {
    const g = selectedGroup();
    if (!g) throw new Error('Select what to repeat first');
    const r = await askForm(
      'Repeated copies',
      [
        { name: 'count', label: 'How many copies', value: '3' },
        { name: 'dx', label: 'Spacing across (+ right, - left)', value: "4'" },
        { name: 'dy', label: 'Spacing up and down (+ up, - down)', value: '0' },
      ],
      { ok: 'Copy' },
    );
    if (!r) return;
    const made = app.copyGroup(g, { count: Number(r.count), dx: parseSigned(r.dx || '0'), dy: parseSigned(r.dy || '0') });
    selectMade(made);
    render();
    toast(`${Math.max(1, Math.round(Number(r.count) || 1))} copies made at even spacing.`);
  },
  delete() {
    if (ui.multi) {
      const { walls, furniture } = ui.multi;
      for (const id of furniture) app.removeArch('furniture', id);
      if (walls.length) app.removeWalls(walls);
      ui.multi = null;
      ui.selection = null;
      return;
    }
    const s = ui.selection;
    if (!s) return;
    if (s.type === 'wall') app.removeWalls([s.id]);
    else if (s.type === 'item') app.remove(s.runId, s.itemId);
    else if (s.type === 'opening') app.removeOpening(s.id);
    else if (s.type === 'arch' && s.kind !== 'site') app.removeArch(s.kind, s.id);
    ui.selection = null;
  },
  // Keep measurements on the selected items (M); when they all have them already, take them off
  keepMeasure() {
    const list = measureTargets();
    if (!list.length) return toast('Select a wall, door, window or furniture piece first.', true);
    if (list.every(isMeasured)) {
      app.clearMeasurements(list);
      toast(list.length > 1 ? `Kept measurements removed from ${list.length} items.` : 'Kept measurements removed.');
    } else {
      app.keepMeasurements(list);
      toast('The measurements stay on the plan and follow the item when it moves. M again, or right-click, takes them off.');
    }
  },
  clearMeasures() {
    const n = app.measuredItems().length;
    if (!n) return;
    app.clearMeasurements();
    toast(`Kept measurements removed from ${n} item${n === 1 ? '' : 's'}.`);
  },
  newRoom: cmdNewRoom,
  wallLength: cmdWallLength,
  moveWall: cmdMoveWall,
  drawWalls() {
    toggleDraw();
  },
  importPlayCatalog() {
    $('play-catalog-open').click();
  },
  playCatalogTemplate() {
    download(fileName('playground-catalog-template.csv'), PLAY_CATALOG_TEMPLATE, 'text/csv');
    toast("Template saved: one product per row, sizes in feet. Fill it in from the maker's spec sheets, then Playground catalog (CSV).");
  },
  importOpeningCatalog() {
    $('opening-catalog-open').click();
  },
  openingCatalogTemplate() {
    download(fileName('door-window-catalog-template.csv'), OPENING_CATALOG_TEMPLATE, 'text/csv');
    toast("Template saved: one product per row, sizes in inches. Fill it in from a maker's spec sheet, then File > Door and window catalog.");
  },
  addDoor: () => cmdOpening('door'),
  addWindow: () => cmdOpening('window'),
  addItem: cmdAddItem,
  addFillers: cmdAddFillers,
  toggleTops() {
    app.setSurfaces({ on: !app.surfaceSettings.on });
    toast(app.surfaceSettings.on ? 'Countertops on (Items > Surfaces > Settings to change them)' : 'Countertops off');
  },
  topSettings: cmdTopSettings,
  toggleTrim() {
    app.setTrim({ on: !app.trimSettings.on });
    toast(app.trimSettings.on ? 'Trim on (Items > Trim > Settings to change it)' : 'Trim off');
  },
  trimSettings: cmdTrimSettings,
  cutList: cmdCutList,
  shopPrices: cmdShopPrices,
  designCabinet: cmdDesign,
  cutCsv() {
    download(fileName('cutlist.csv'), toCsv(cutListRows(app.view.cutList.cutList), CUT_LIST_COLUMNS), 'text/csv');
    toast('Exported the cut list');
  },
  pack() {
    const r = runForSelection();
    if (r) app.pack(r.id);
  },
  gaps: cmdGaps,
  quote: cmdQuote,
  sheets: cmdSheets,
  quoteSettings: cmdQuoteSettings,
  // catalogs: bring one in from a JSON file (checked first), save the current one, drop an imported one
  importCatalog() {
    $('catalog-open').click();
  },
  exportCatalog() {
    download(`${catalog.vendor.id}-${catalog.revision}.catalog.json`, JSON.stringify(catalog, null, 1), 'application/json');
    toast('Exported the catalog');
  },
  async removeCatalog() {
    const entry = CATALOGS.find((c) => c.id === catalogId);
    if (!entry?.user) return;
    if (!(await askForm('Remove this catalog?', [], { ok: `Remove ${entry.label}` }))) return;
    removeUserCatalog(localStorage, entry.id);
    safe(() => localStorage.setItem('designapp.catalog', 'sample'));
    location.href = new URL(location.pathname, location.href).href;
  },
  // the list of keyboard shortcuts and gestures, grouped
  shortcuts() {
    const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
    showInfo(
      'Keyboard shortcuts',
      h(
        'div',
        {},
        ...groups.flatMap((g) => [
          h('h3', { style: 'margin:10px 0 4px' }, g),
          h(
            'table',
            { class: 'list' },
            ...SHORTCUTS.filter((s) => s.group === g).map((s) =>
              h('tr', {}, h('td', { style: 'white-space:nowrap' }, h('kbd', {}, s.keys)), h('td', {}, s.what)),
            ),
          ),
        ]),
      ),
    );
  },
  addPhoto() {
    $('photo-open').click();
  },
  calibratePhoto: cmdCalibratePhoto,
  straightenPhoto: cmdStraightenPhoto,
  photoSettings: cmdPhotoSettings,
  traceWalls: cmdTraceWalls,
  print() {
    window.print();
  },
  layoutSingle() {
    ui.layout = 'single';
    render();
  },
  layoutSplit() {
    ui.layout = 'split';
    render();
  },
  showPlan() {
    ui.panes[ui.active] = 'plan';
    render();
  },
  showExterior() {
    ui.panes[ui.active] = 'exterior';
    render();
  },
  showSection() {
    ui.panes[ui.active] = 'section';
    render();
  },
  showElevation() {
    ui.panes[ui.active] = 'elevation';
    render();
  },
  show3d() {
    ui.panes[ui.active] = '3d';
    render();
  },
  // render mode: sun, shadows and sky in the 3D views; the sun study places the sun from a latitude, a date and an hour of solar time
  explodeView() {
    ui.explode = ui.explode ? 0 : 0.7;
    render();
    toast(ui.explode ? 'Parts pulled apart in the 3D view' : 'Parts back together');
  },
  renderMode() {
    ui.look.on = !ui.look.on;
    render();
    toast(ui.look.on ? 'Render mode on: sun and shadows. Use View > Sun study to move the sun. This is a lit view, not ray tracing.' : 'Render mode off');
  },
  async sunStudy() {
    const r = await askForm(
      'Sun study',
      [
        {
          name: 'lat',
          label: 'Latitude (degrees, south is negative)',
          value: String(app.arch.location?.lat ?? ui.look.latitude),
          hint: 'About 40 for Philadelphia or Denver, 34 for Los Angeles, 47.6 for Seattle',
        },
        {
          name: 'month',
          label: 'Month',
          type: 'select',
          value: String(ui.look.month),
          options: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => [
            String(i + 1),
            m,
          ]),
        },
        { name: 'day', label: 'Day', value: String(ui.look.day) },
        {
          name: 'hour',
          label: 'Hour of solar time (0 to 24)',
          value: String(ui.look.hour),
          hint: 'Solar noon is 12, when the sun is due south. Clock time and daylight saving are not applied.',
        },
      ],
      { ok: 'Place the sun' },
    );
    if (!r) return;
    const lat = Number(r.lat),
      day = Number(r.day),
      hour = Number(r.hour);
    if (![lat, day, hour].every(Number.isFinite) || lat < -90 || lat > 90) throw new Error('Latitude is -90 to 90, the day 1 to 31 and the hour 0 to 24');
    const s = sunPosition({ latitude: lat, month: Number(r.month), day, hour });
    // the 3D view measures from plan up; true north may be turned on the plan (Roof & Site > Site location)
    const north = app.arch.location?.north ?? 0;
    Object.assign(ui.look, {
      latitude: lat,
      month: Number(r.month),
      day,
      hour,
      azimuth: (s.azimuth + north) % 360,
      elevation: Math.max(s.elevation, 0.5),
      on: true,
    });
    render();
    toast(
      s.up
        ? `Sun at ${s.azimuth} degrees from true north, ${s.elevation} degrees up. ${app.arch.location?.north ? `True north is turned ${app.arch.location.north} degrees on the plan.` : 'North is the top of the plan.'}`
        : 'The sun is below the horizon at that time, so shadows are shown from just above the horizon.',
      !s.up,
    );
  },
  saveImage() {
    const vp = Object.values(viewports)[0];
    if (!vp) throw new Error('Show a 3D view first (View > 3D), then save the image');
    const url = vp.image(2),
      bin = atob(url.split(',')[1]),
      bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    download(fileName('view.png'), bytes, 'image/png');
    toast('Saved the 3D view as a PNG at twice the pane size');
  },
  // the company logo on the cover and in the title block of every sheet: a PNG or JPEG of up to about 200 KB
  async companyLogo() {
    if (app.quoteSettings.logo) {
      const r = await askForm('Company logo', [
        {
          name: 'what',
          label: 'Logo',
          type: 'select',
          value: 'replace',
          options: [
            ['replace', 'Choose another picture'],
            ['remove', 'Remove the logo'],
          ],
        },
      ]);
      if (!r) return;
      if (r.what === 'remove') {
        app.setQuote({ logo: '' });
        return toast('Logo removed from the sheets');
      }
    }
    const inp = h('input', { type: 'file', accept: 'image/png,image/jpeg', hidden: true });
    inp.addEventListener('change', () => {
      const f = inp.files?.[0];
      inp.remove();
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () =>
        run2(() => {
          const url = String(rd.result);
          if (!/^data:image\/(png|jpeg);base64,/.test(url)) throw new Error('Choose a PNG or JPEG picture');
          if (url.length > LOGO_MAX) throw new Error(`That picture is ${Math.round(f.size / 1024)} KB: use one of about 200 KB or less`);
          app.setQuote({ logo: url });
          toast('Logo added: it shows on the cover and in the title block of every sheet');
        });
      rd.readAsDataURL(f);
    });
    document.body.append(inp);
    inp.click();
  },
  // a 360 panorama from a point on the plan, at eye height on the active level, saved as a 2:1 PNG
  panoramaAt(pt) {
    const vp = need3d(),
      lv = app.levels.find((l) => l.id === app.activeLevel) ?? app.levels[0],
      pano = vp.panorama({ x: pt.x, y: pt.y, z: (lv?.elevation ?? 0) + 5.25 }, 4096),
      bin = atob(pano.url.split(',')[1]);
    download(
      fileName('360.png'),
      Uint8Array.from(bin, (c) => c.charCodeAt(0)),
      'image/png',
    );
    toast(`Saved a 360 panorama (${pano.width} x ${pano.height}). Open it in any panorama viewer, or share it with the client.`);
    return pano.url;
  },
  // a client viewer: one HTML file with the model and a small 3D viewer, to email or put on a shared drive (src/export/clientViewer.js)
  async shareViewer() {
    return viewerFile(false);
  },
  // the job-site version: the 3D view plus the printed sheets and the comments, for a phone or tablet on site, offline
  async jobSiteViewer() {
    return viewerFile(true);
  },
  // record a walkthrough path as a WebM video: the 3D view walks the path in real time
  async recordWalk() {
    const walks = app.view.arch.walks ?? [];
    if (!walks.length) throw new Error('Draw a walkthrough path first (View > Walkthrough path)');
    let pick = walks[0];
    if (walks.length > 1) {
      const r = await askForm('Record walkthrough', [
        {
          name: 'walk',
          label: 'Path',
          type: 'select',
          value: pick.walk.id,
          options: walks.map((p) => [p.walk.id, `${p.walk.name} (${Math.round(p.seconds)} s)`]),
        },
      ]);
      if (!r) return;
      pick = walks.find((p) => p.walk.id === r.walk) ?? pick;
    }
    const vp = need3d(),
      lv = app.levels.find((l) => l.id === pick.walk.levelId) ?? app.levels[0],
      base = lv?.elevation ?? 0,
      frames = walkFrames(pick.walk, { fps: 30 }).map((f) => ({ pos: { ...f.pos, z: f.pos.z + base }, look: { ...f.look, z: f.look.z + base } }));
    toast(`Recording "${pick.walk.name}": ${Math.round(pick.seconds)} seconds. Leave the window open until it is saved.`);
    const blob = await vp.recordWalk(frames, { fps: 30 });
    if (!blob.size) throw new Error('The video came out empty: this window could not record the 3D view. Try again with the 3D view showing.');
    download(fileName('walkthrough.webm'), blob, 'video/webm');
    toast(`Saved the walkthrough video (${Math.round(blob.size / 1024)} KB, WebM).`);
    return blob.size;
  },
  camPersp: () => cam('persp'),
  camIso: () => cam('iso'),
  camTop: () => cam('top'),
  camFront: () => cam('front'),
  zoomIn() {
    zoomPlanAt(null, 1.25);
  },
  zoomOut() {
    zoomPlanAt(null, 1 / 1.25);
  },
  zoomFit() {
    ui.zoom = 1;
    ui.pan = { x: 0, y: 0 };
    ui.frame = null;
    render();
  },
  toggleGrid() {
    ui.grid = !ui.grid;
    render();
  },
  toggleCatalog() {
    ui.catalogOpen = !ui.catalogOpen;
    render();
  },
  toggleSide() {
    ui.sideOpen = !ui.sideOpen;
    render();
  },
  units() {
    ui.units = ui.units === 'imperial' ? 'metric' : 'imperial';
    toast(`Showing ${ui.units} lengths. The project is stored in feet.`);
    render();
  },
};
const cam = (k) => Object.values(viewports).forEach((v) => v.setCamera(k));
async function run(cmd) {
  try {
    await commands[cmd]?.();
  } catch (e) {
    toast(e.message, true);
    console.warn(e);
  } // a refused edit is a message for the user, not a program error
}

// ---------- rendering ----------
// ---------- wall drawing ----------
function toggleDraw() {
  if (ui.draw) {
    ui.draw = null;
    toast('Stopped drawing walls');
    return render();
  }
  ui.draw = { points: [], preview: null, pointer: null, refocus: false };
  ui.selection = null;
  ui.product = null;
  ui.config = null;
  if (ui.panes[ui.active] !== 'plan') ui.panes[ui.active] = 'plan';
  toast('Click to place the first point. Type a length and press Enter to place the next one. Enter finishes, Esc cancels.');
  render();
}
// Existing walls plus the chain drawn so far, so the pointer can snap to the chain's own corners (to close a loop).
const chainProject = () => {
  const walls = { ...app.view.project.walls };
  segmentsFromPoints(ui.draw.points).forEach((sg, i) => {
    walls[`chain${i}`] = { id: `chain${i}`, start: sg.start, end: sg.end };
  });
  return { walls };
};
// the drawing options from the status-bar snap switches; Shift (ortho false) still frees the angle
const snapOpts = (ortho = true) => ({ ortho: ortho && ui.snaps.angle, ends: ui.snaps.ends, ...(ui.snaps.grid ? {} : { grid: 0 }) });
function setupSnaps() {
  safe(() => Object.assign(ui.snaps, JSON.parse(localStorage.getItem(SNAPS_KEY) ?? '{}')));
  const spacer = document.querySelector('#status .spacer');
  if (!spacer || document.querySelector('#status [data-snap]')) return;
  for (const [k, label, title] of [
    ['grid', 'Grid', 'Snap lengths to whole inches'],
    ['angle', '45°', 'Snap wall directions to 45 degree steps (Shift frees it for one wall)'],
    ['ends', 'Ends', 'Snap to wall ends and midpoints'],
    ['square', 'Square', 'Keep rooms square when stretching a wall: the walls square to it slide along (off: they just follow the end)'],
  ].reverse()) {
    const b = h('button', { type: 'button', class: 'snap-toggle', 'data-snap': k, title, 'aria-pressed': String(ui.snaps[k]) }, label);
    b.addEventListener('click', () => {
      ui.snaps[k] = !ui.snaps[k];
      safe(() => localStorage.setItem(SNAPS_KEY, JSON.stringify(ui.snaps)));
      b.setAttribute('aria-pressed', String(ui.snaps[k]));
      toast(`${title}: ${ui.snaps[k] ? 'on' : 'off'}`);
    });
    spacer.after(b);
  }
}
function refreshPreview(ortho = true) {
  const d = ui.draw;
  if (!d?.pointer) return;
  d.preview = previewSegment(chainProject(), d.points.at(-1) ?? null, d.pointer, snapOpts(ortho));
}
function updateOverlay(body) {
  const g = body.querySelector('svg .overlay');
  if (g && body._plan && ui.draw) g.innerHTML = overlaySvg(ui.draw.points, ui.draw.preview, body._plan.toScreen, (ft) => formatLength(ft, ui.units));
}
function finishDraw(closed) {
  const d = ui.draw;
  if (!d) return;
  const segs = segmentsFromPoints(d.points, closed);
  d.points = [];
  d.preview = null;
  if (!segs.length) return render();
  app.addWalls(segs, { fromPhoto: app.references.some((r) => r.visible && r.calibration), type: ui.drawType || null }); // walls traced over a calibrated photo are flagged until measured
  toast(closed ? 'Room closed' : `Drew ${segs.length} wall${segs.length > 1 ? 's' : ''}`);
}
function addDrawPoint(end) {
  const d = ui.draw;
  if (d.points.length && Math.hypot(end.x - d.points.at(-1).x, end.y - d.points.at(-1).y) < 1e-6) return; // same point twice (double click)
  if (closesLoop(d.points, end)) return finishDraw(true);
  d.points.push(end);
  refreshPreview();
  render();
}
function drawClick(e, body) {
  if (!body._toWorld) return;
  const d = ui.draw;
  d.pointer = body._toWorld(e.clientX, e.clientY);
  refreshPreview(!e.shiftKey);
  addDrawPoint(d.preview.end);
}
function drawTyped(text) {
  const d = ui.draw,
    last = d.points.at(-1);
  if (!last) throw new Error('Click a start point on the plan first.');
  const end = pointAlong(last, d.preview?.end ?? last, parseLength(text, ui.units));
  d.refocus = true;
  addDrawPoint(end);
}

function flags() {
  const v = app.view,
    s = ui.selection;
  return {
    hasHost: !!host,
    userCatalog: !!CATALOGS.find((c) => c.id === catalogId)?.user,
    hasPhoto: app.references.length > 0,
    canUndo: app.canUndo,
    canRedo: app.canRedo,
    hasWalls: Object.keys(v.project.walls).length > 0,
    hasItems: v.schedule.totalQty > 0,
    hasSelection: !!selectedGroup(),
    canPaste: !!ui.clipboard,
    canDelete: !!ui.multi || s?.type === 'item' || s?.type === 'opening' || s?.type === 'wall' || (s?.type === 'arch' && s.kind !== 'site'),
    hasRooms: v.rooms.length > 0,
    hasRoof: v.arch.roofs.length > 0,
    materialTarget: s?.type === 'wall' || (s?.type === 'arch' && (s.kind === 'roofs' || s.kind === 'stairs')),
    hasSurvey: app.arch.site.points.length > 0,
    wallSelected: s?.type === 'wall',
    canMeasure: measureTargets().length > 0,
    hasMeasures: app.measuredItems().length > 0,
    runSelected: !!runForSelection(),
    canAdd: !!ui.product && v.runs.length > 0,
    lookOn: ui.look.on,
    explodeOn: ui.explode > 0,
    drawing: !!ui.draw,
    topsOn: app.surfaceSettings.on,
    trimOn: app.trimSettings.on,
    hasCutList: !!app.view.cutList,
    shopSelected: s?.type === 'item' && isShopItem(itemOf(s)?.item),
    single: ui.layout === 'single',
    split: ui.layout === 'split',
    catalogOpen: ui.catalogOpen,
    sideOpen: ui.sideOpen,
  };
}
function renderRibbonNow() {
  renderRibbon({ tabsEl: $('tabs'), bodyEl: $('ribbon'), quickEl: $('quick'), activeTab: ui.tab, flags: flags(), simple: ui.simple });
  $('ribbon-mode').textContent = ui.simple ? 'Standard ribbon' : 'Simplify ribbon';
}

// the left panel shows one of: the cabinet catalog, the furniture library, the project browser
function applyLtab() {
  document.querySelectorAll('[data-ltab]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.ltab === ui.ltab)));
  for (const k of ['catalog', 'furniture', 'browser']) $(`ltab-${k}`).hidden = ui.ltab !== k;
  if (ui.ltab === 'furniture') renderFurnitureLib();
}
function renderFurnitureLib() {
  const q = String(ui.furnSearch ?? '')
    .trim()
    .toLowerCase();
  const entries = Object.entries(TEMPLATES).filter(([, t]) => !q || `${t.cat} ${t.label}`.toLowerCase().includes(q));
  const size = (t) => `${fmt(inchesToFeet(t.w))} x ${fmt(inchesToFeet(t.d))}`;
  $('furn-list').replaceChildren(
    ...[...CATEGORIES, 'Custom'].flatMap((cat) => {
      const list = entries.filter(([, t]) => t.cat === cat);
      if (!list.length) return [];
      return [
        h('div', { class: 'grp' }, `${cat} (${list.length})`),
        ...list.map(([k, t]) =>
          h(
            'button',
            { type: 'button', class: 'prod furn', draggable: 'true', 'data-furn': k, title: `Drag onto the plan or click to add: ${t.label}` },
            h('span', { class: 'code' }, t.label),
            h('span', { class: 'muted' }, size(t)),
          ),
        ),
      ];
    }),
  );
  if (!entries.length) $('furn-list').append(h('p', { class: 'muted', style: 'padding:8px 10px' }, 'No furniture matches.'));
}
// add a library piece with its usual size, centred on a plan point (feet), or in the middle of the walls on this level when there is no point
function placeFurniture(key, at) {
  const t = TEMPLATES[key];
  if (!t) return;
  const w = inchesToFeet(t.w),
    d = inchesToFeet(t.d);
  let c = at;
  if (!c) {
    const ws = Object.values(app.view.project.walls).filter((x) => !app.activeLevel || x.level === app.activeLevel || !x.level);
    c = ws.length
      ? { x: ws.reduce((a, q) => a + q.start.x + q.end.x, 0) / (2 * ws.length), y: ws.reduce((a, q) => a + q.start.y + q.end.y, 0) / (2 * ws.length) }
      : { x: 0, y: 0 };
  }
  const id = app.addArch('furniture', { template: key, levelId: app.activeLevel, x: Math.round((c.x - w / 2) * 4) / 4, y: Math.round((c.y - d / 2) * 4) / 4 });
  ui.selection = { type: 'arch', kind: 'furniture', id };
  if (ui.panes[ui.active] !== 'plan' && ui.panes[ui.active] !== '3d') ui.panes[ui.active] = 'plan';
  if (!resolveView(ui.planView, app.view.arch).furniture && ui.planView !== 'all') ui.planView = 'all';
  render();
  toast(`Added ${t.label}. Move it with its Position boxes or turn it in Properties.`);
}
function renderCatalog() {
  const list = $('catalog-list'),
    groups = groupProducts(catalog, ui.search);
  $('catalog-name').textContent = `${catalog.vendor.name.split(' (')[0]} · ${catalog.revision}`;
  list.replaceChildren(
    ...(groups.length
      ? groups.map((g) =>
          h(
            'details',
            { open: true },
            h('summary', {}, `${g.type} (${g.products.length})`),
            ...g.products.map((p) => {
              const cfg = safe(() => defaultConfig(catalog, p.sku)),
                r = cfg && configureProduct(catalog, p.sku, cfg);
              return h(
                'button',
                {
                  class: `prod${p.status === 'discontinued' ? ' disc' : ''}`,
                  type: 'button',
                  draggable: 'true',
                  'data-sku': p.sku,
                  'aria-pressed': String(ui.product === p.sku),
                  title: 'Click to configure, or drag onto the plan',
                },
                h('span', { class: 'sku' }, p.sku),
                h('span', { class: 'nm' }, p.name),
                h('span', { class: 'pr' }, r?.valid && catalog.priced !== false ? `from ${money(r.priceCents)}` : ''),
              );
            }),
          ),
        )
      : [h('p', { class: 'muted', style: 'padding:8px 10px' }, 'No items match.')]),
  );
}

// Zoom the plan by `factor` keeping the point under the pointer (client x, y) where it is, as the mouse wheel does in a CAD program;
// with no point it zooms about the middle of the pane. The first zoom or pan holds the plan's frame still (Fit lets go).
// ---- wall edit handles
const wallTypeLabel = (w) => (w.type ? (app.wallTypeList.find((t) => t.id === w.type)?.label ?? w.type) : 'Plain wall');
function drawWallHandles(svg, p, w) {
  if (!svg || !w || !svg.querySelector(`[data-wall="${CSS.escape(w.id)}"]`)) return;
  const NS = 'http://www.w3.org/2000/svg',
    el = (tag, attrs, text) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      if (text) n.textContent = text;
      return n;
    };
  const a = p.toScreen(w.start),
    b = p.toScreen(w.end),
    L = Math.hypot(b.x - a.x, b.y - a.y) || 1,
    ux = (b.x - a.x) / L,
    uy = (b.y - a.y) / L,
    nx = -uy,
    ny = ux,
    mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const g = el('g', { class: 'wall-handles' });
  for (const [which, q] of [
    ['start', a],
    ['end', b],
  ]) {
    const r = el('rect', { class: 'whandle end', 'data-handle': which, x: q.x - 6, y: q.y - 6, width: 12, height: 12, rx: 2 });
    r.append(el('title', {}, 'Drag to change the length and angle (Shift: any angle)'));
    g.append(r);
  }
  // the Move handle: a disc with arrows across the wall
  const mv = el('g', { class: 'whandle move', 'data-handle': 'move' });
  mv.append(
    el('circle', { cx: mid.x, cy: mid.y, r: 9 }),
    el('path', {
      d: `M${mid.x + nx * 5} ${mid.y + ny * 5}L${mid.x + nx * 15} ${mid.y + ny * 15}M${mid.x - nx * 5} ${mid.y - ny * 5}L${mid.x - nx * 15} ${mid.y - ny * 15}`,
    }),
    el('title', {}, 'Drag to move the wall; the walls joined to it follow'),
  );
  g.append(mv);
  // what the wall is: its type and length, beside it (double-click the wall to change them)
  const off = 22,
    tx = mid.x + nx * off,
    ty = mid.y + ny * off,
    lenFt = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  g.append(
    el(
      'text',
      { class: 'whandle-label', x: tx, y: ty, 'text-anchor': 'middle' },
      `${wallTypeLabel(w).split(',')[0]} \u00b7 ${fmt(lenFt)} \u00b7 double-click to change`,
    ),
  );
  g.append(
    el('line', { class: 'wall-preview', x1: a.x, y1: a.y, x2: b.x, y2: b.y, visibility: 'hidden' }),
    el('text', { class: 'wall-preview-label', visibility: 'hidden' }),
  );
  // distances to the walls beside it, face to face; click one to type a new distance (Chief Architect's temporary dimensions)
  wallNeighbourDistances(app.view.project.walls, w.id).forEach((dd, i) => {
    if (dd.face < 1e-3) return;
    const pa = p.toScreen(dd.a),
      pb = p.toScreen(dd.b),
      tx = (pa.x + pb.x) / 2,
      ty = (pa.y + pb.y) / 2;
    g.append(el('line', { class: 'tempdim', x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y }));
    for (const q of [pa, pb]) g.append(el('circle', { class: 'tempdim-end', cx: q.x, cy: q.y, r: 2.5 }));
    const lab = el('g', { class: 'tempdim-label', 'data-tempdim': String(i) });
    const txt = fmt(dd.face);
    lab.append(
      el('rect', { x: tx - 4 - txt.length * 3.3, y: ty - 9, width: 8 + txt.length * 6.6, height: 17, rx: 3 }),
      el('text', { x: tx, y: ty + 4, 'text-anchor': 'middle' }, txt),
      el('title', {}, 'Distance to the wall beside it (face to face). Click to type a new distance'),
    );
    g.append(lab);
  });
  svg.append(g);
}
// type the distance from the selected wall to the wall beside it; the wall moves (the walls joined to it follow)
async function editWallDistance(i) {
  const w = app.view.project.walls[ui.selection?.type === 'wall' ? ui.selection.id : ''],
    dd = w && wallNeighbourDistances(app.view.project.walls, w.id)[i];
  if (!dd) return;
  const r = await askForm(
    'Distance to the wall beside it',
    [
      {
        name: 'dist',
        label: 'Face to face',
        value: formatLength(dd.face, ui.units),
        hint: `Now ${fmt(dd.face)} (${fmt(dd.centre)} centre to centre). The selected wall moves; the wall beside it stays.`,
      },
    ],
    { ok: 'Move' },
  );
  if (!r) return;
  const want = parseLength(r.dist);
  if (!(want >= 0)) throw new Error('Type a distance of zero or more');
  app.moveWall(w.id, moveForDistance(dd.side, dd.face, want), { along: 'left' });
  ui.selection = { type: 'wall', id: w.id };
  render();
}
// ---- several things selected at once (Shift + click, Shift + drag a box): walls and furniture pieces
function toggleMulti(kind, id) {
  const mm = ui.multi ?? { walls: [], furniture: [] };
  const s = ui.selection;
  if (!ui.multi && s?.type === 'wall') mm.walls.push(s.id);
  if (!ui.multi && s?.type === 'arch' && s.kind === 'furniture') mm.furniture.push(s.id);
  mm[kind] = mm[kind].includes(id) ? mm[kind].filter((x) => x !== id) : [...mm[kind], id];
  ui.selection = null;
  ui.multi = mm.walls.length + mm.furniture.length ? mm : null;
  render();
}
function highlightMulti(svg) {
  if (!ui.multi || !svg) return;
  for (const id of ui.multi.walls) svg.querySelector(`[data-wall="${CSS.escape(id)}"]`)?.classList.add('selected');
  for (const id of ui.multi.furniture) svg.querySelector(`[data-arch="furniture:${CSS.escape(id)}"]`)?.classList.add('selected');
}
// everything drawn on this level that the box (plan feet) touches
function selectInBox(body, p0, p1) {
  const box = [
      { x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y) },
      { x: Math.max(p0.x, p1.x), y: Math.min(p0.y, p1.y) },
      { x: Math.max(p0.x, p1.x), y: Math.max(p0.y, p1.y) },
      { x: Math.min(p0.x, p1.x), y: Math.max(p0.y, p1.y) },
    ],
    svg = body.querySelector('svg');
  const walls = Object.values(app.view.project.walls)
    .filter((w) => svg.querySelector(`[data-wall="${CSS.escape(w.id)}"]`) && overlapDepth(wallFootprint(w), box) > 0)
    .map((w) => w.id);
  const furniture = app.view.arch.furniture
    .filter((f) => svg.querySelector(`[data-arch="furniture:${CSS.escape(f.piece.id)}"]`) && overlapDepth(f.footprint, box) > 0)
    .map((f) => f.piece.id);
  ui.selection = null;
  ui.multi = walls.length + furniture.length ? { walls, furniture } : null;
  render();
  if (ui.multi) toast(`${walls.length} wall(s) and ${furniture.length} furniture piece(s) selected. Shift + click adds or removes one.`);
}
// where a drag of a wall handle would put the wall (feet): the moved wall's two ends, and what to show
function wallHandleDrag(d, pt, free) {
  const w = d.wall;
  if (d.mode === 'move') {
    const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
      n = { x: -(w.end.y - w.start.y) / L, y: (w.end.x - w.start.x) / L };
    let dist = (pt.x - d.p0.x) * n.x + (pt.y - d.p0.y) * n.y;
    dist = inchesToFeet(Math.round(feetToInches(dist))); // whole inches
    return {
      dist,
      start: { x: w.start.x + n.x * dist, y: w.start.y + n.y * dist },
      end: { x: w.end.x + n.x * dist, y: w.end.y + n.y * dist },
      text: `Move ${dist < 0 ? '-' : ''}${fmt(Math.abs(dist))}`,
    };
  }
  const which = d.mode,
    other = which === 'start' ? w.end : w.start,
    moving = w[which],
    near0 = (q) => Math.hypot(q.x - moving.x, q.y - moving.y) < 1e-6;
  // snap like drawing: 45 degree steps from the other end and whole inches (Shift: any angle), and to the ends of walls not at this corner
  const others = Object.fromEntries(Object.entries(app.view.project.walls).filter(([id, o]) => id !== w.id && !near0(o.start) && !near0(o.end)));
  const pv = previewSegment({ walls: others }, other, pt, snapOpts(!free));
  const to = pv.end;
  return {
    to,
    start: which === 'start' ? to : w.start,
    end: which === 'end' ? to : w.end,
    text: `${fmt(pv.length)}${pv.angleDeg !== undefined ? ` at ${Math.round(((pv.angleDeg % 360) + 360) % 360)}\u00b0` : ''}`,
  };
}
// Space held down: a left drag pans the plan (as in many drawing programs)
let spaceDown = false,
  lastWallClick = null;
// move: an extra shift of the view in screen pixels after the zoom (a two-finger drag on a touch screen)
function zoomPlanAt(at, factor, move = null) {
  const key = ui.panes[ui.active] === 'plan' ? ui.active : ['a', 'b'].find((k) => ui.panes[k] === 'plan');
  const body = key && $(`body-${key}`),
    p = body?._plan;
  const z = Math.min(40, Math.max(0.1, ui.zoom * factor));
  if (!p || (z === ui.zoom && !move)) {
    ui.zoom = z;
    return render();
  }
  const r = body.querySelector('svg').getBoundingClientRect(),
    sx = at ? at.x - r.left : p.width / 2,
    sy = at ? at.y - r.top : p.height / 2,
    w = p.toWorld(sx, sy);
  ui.frame = ui.frame ?? p.frame;
  ui.zoom = z;
  // where that world point lands at the new zoom with the same pan, then move the pan so it lands under the pointer again
  const q = planView(app.view, { ...body._planOpts, zoom: z, pan: ui.pan, frame: ui.frame }).toScreen(w);
  ui.pan = { x: ui.pan.x + sx - q.x + (move?.x ?? 0), y: ui.pan.y + sy - q.y + (move?.y ?? 0) };
  render();
}
function renderPane(key) {
  const kind = ui.panes[key],
    body = $(`body-${key}`),
    sel = $(`view-${key}`),
    extra = $(`extra-${key}`);
  const foot = $(`foot-${key}`);
  sel.value = kind;
  extra.replaceChildren();
  foot.replaceChildren();
  $(`pane-${key}`).style.outline = ui.layout === 'split' && ui.active === key ? '2px solid var(--accent)' : '';
  if (kind !== 'plan')
    $(`pane-${key}`)
      .querySelectorAll('.levelchip')
      .forEach((n) => n.remove());
  body.classList.remove('planbody');
  if (kind !== '3d' && viewports[key]) {
    viewports[key].dispose();
    delete viewports[key];
    body.replaceChildren();
  }
  if (kind === 'plan') {
    const fit = { width: Math.max(300, body.clientWidth - 2), height: Math.max(200, body.clientHeight - 2) };
    let include = [];
    if (ui.draw) {
      const pts = [...Object.values(app.view.project.walls).flatMap((w) => [w.start, w.end]), ...ui.draw.points];
      if (pts.length) {
        const xs = pts.map((q) => q.x),
          ys = pts.map((q) => q.y);
        include = [
          { x: Math.min(...xs) - 6, y: Math.min(...ys) - 6 },
          { x: Math.max(...xs) + 6, y: Math.max(...ys) + 6 },
        ];
      }
    }
    const planOpts = {
      selection: ui.selection,
      units: ui.units,
      fit,
      show: resolveView(ui.planView, app.view.arch),
      grid: ui.grid,
      zoom: ui.zoom,
      pan: ui.pan,
      frame: ui.frame,
      include,
      hint: !ui.draw,
      marks: ui.calib?.points ?? [],
      levelId: app.activeLevel,
    };
    const p = planView(app.view, planOpts);
    body._planOpts = planOpts;
    body._plan = p;
    body.classList.toggle('drawing', !!ui.draw || !!ui.calib || !!ui.pickWall);
    body.classList.add('planbody');
    body.innerHTML = p.svg;
    const svg = body.querySelector('svg');
    // a selected wall gets Chief Architect-style edit handles: one in the middle to slide it, one at each end to change its length and angle
    if (!ui.draw && !ui.calib && ui.selection?.type === 'wall') drawWallHandles(svg, p, app.view.project.walls[ui.selection.id]);
    highlightMulti(svg);
    // a new, empty project gets a few clear ways to begin instead of a blank sheet
    if (
      !ui.draw &&
      !ui.calib &&
      !Object.keys(app.view.project.walls).length &&
      !app.view.references.length &&
      !app.view.arch.stairs.length &&
      !app.view.arch.roofs.length &&
      !app.view.arch.furniture.length &&
      !app.view.arch.play.length &&
      !app.view.arch.surfacing.length &&
      !app.view.arch.playRoutes.length &&
      !app.view.arch.lots.length &&
      !app.view.arch.utilities.length &&
      !app.view.arch.plants.length &&
      !app.view.arch.hardscape.length &&
      !app.view.arch.beds.length &&
      !app.view.arch.fences.length &&
      !app.view.arch.water.length &&
      !app.view.arch.sprinklers.length &&
      !app.view.arch.lights.length &&
      !app.view.arch.electric.length &&
      !app.view.arch.fixtures.length &&
      !app.view.arch.plumbRuns.length &&
      !app.view.arch.hvac.length &&
      !app.view.arch.ducts.length &&
      !app.view.arch.structures.length &&
      !app.view.arch.spots.length &&
      !app.view.arch.swales.length &&
      !app.view.arch.drains.length &&
      !app.view.arch.drainRuns.length &&
      !app.view.arch.earthAreas.length &&
      !app.arch.site.points.length
    ) {
      const way = (cmd, title, text) =>
        h('button', { type: 'button', class: 'start-way', onclick: () => run(cmd) }, h('strong', {}, title), h('span', {}, text));
      body.append(
        h(
          'div',
          { class: 'start-card', role: 'region', 'aria-label': 'Ways to start' },
          h('h2', {}, 'Start a design'),
          h('p', { class: 'muted' }, 'Pick one. You can mix them: trace a picture, then add rooms, cabinets, stairs and a roof.'),
          way('newRoom', 'A room of a known size', 'Type the width and depth. The walls and a floor appear at once.'),
          way('newFromTemplate', 'From a template', 'A house, a kitchen remodel, a backyard or a playground, ready to change.'),
          way('drawWalls', 'Draw walls', 'Click the corners, or type each wall length. Closed loops become rooms.'),
          way('addPhoto', 'Trace a picture', 'Add a photo or a floor-plan picture, set its scale from one known length, then Room > Trace walls.'),
          way('addFurniture', 'A furniture piece', 'Pick a table, bed, sofa or bookcase from the library and change its size and parts.'),
          way('addPlay', 'A playground', 'Place play equipment with its use zones, then surfacing; the checks follow the CPSC playground handbook.'),
          way('open', 'Open a saved project', 'Continue from a project file.'),
          h('div', { class: 'start-recent', id: 'start-recent' }),
        ),
      );
      if (host)
        host
          .recent()
          .then((list) => {
            const box = $('start-recent');
            if (!box || !list?.length) return;
            box.replaceChildren(
              h('strong', {}, 'Recent projects'),
              ...list
                .slice(0, 5)
                .map((r) => h('button', { type: 'button', class: 'link', title: r.path, onclick: () => host.openRecent(r.path).then(adopt) }, r.name)),
            );
          })
          .catch(() => {});
    }
    if (ui.draw) {
      // the wall type new walls get (as Chief Architect's wall tools do); kept for the next time you draw
      const wt = h(
        'select',
        {
          id: `drawtype-${key}`,
          'aria-label': 'Wall type for new walls',
          title: 'The wall type the walls you draw get',
          onchange: (e) => {
            ui.drawType = e.target.value || null;
          },
        },
        h('option', { value: '' }, 'Plain wall'),
        ...app.wallTypeList.map((t) => h('option', { value: t.id, selected: t.id === ui.drawType }, t.label.split(',').slice(0, 2).join(','))),
      );
      extra.append(h('label', { class: 'planshow-label' }, ' Draw ', wt));
      svg.insertAdjacentHTML('beforeend', '<g class="overlay"></g>');
      updateOverlay(body);
      const len = h('input', {
        id: 'draw-len',
        type: 'text',
        autocomplete: 'off',
        placeholder: `type a length, e.g. 12'6"`,
        'aria-label': 'Wall length to place',
        onkeydown: (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          try {
            if (!e.target.value.trim()) finishDraw(false);
            else drawTyped(e.target.value);
          } catch (err) {
            toast(err.message, true);
          }
        },
      });
      extra.append(
        h(
          'span',
          { class: 'drawhud' },
          h('strong', {}, 'Draw walls'),
          len,
          h(
            'small',
            { class: 'muted' },
            'click or type a length \u00b7 Shift: free angle \u00b7 Backspace: undo point \u00b7 Enter: finish \u00b7 Esc: cancel',
          ),
          h('button', { type: 'button', class: 'ghost', onclick: () => run('drawWalls') }, 'Done'),
        ),
      );
      if (ui.draw.refocus) {
        ui.draw.refocus = false;
        setTimeout(() => len.focus(), 0);
      }
    }
    // the level chip floats over the top right of the plan so the pane header keeps its room
    const paneEl = $(`pane-${key}`);
    paneEl.querySelectorAll('.levelchip').forEach((n) => n.remove());
    paneEl.append(
      h(
        'div',
        { class: 'levelchip', role: 'group', 'aria-label': 'Level' },
        ...(app.levels.length > 1
          ? [
              h('span', { class: 'levelchip-label', title: 'The level below shows faintly under this one' }, 'Drawing on'),
              h(
                'select',
                {
                  'aria-label': 'Level to show and draw on',
                  title: 'The level you are drawing on',
                  onchange: (e) => {
                    app.setActiveLevel(e.target.value);
                    ui.selection = null;
                    render();
                  },
                },
                ...app.levels.map((l) => h('option', { value: l.id, selected: l.id === app.activeLevel }, l.name)),
              ),
            ]
          : []),
        h('button', { type: 'button', title: 'Add a level above this one', onclick: () => run('addLevel') }, '+ Level'),
      ),
    );
    extra.append(
      h(
        'span',
        { class: 'navbar', role: 'group', 'aria-label': 'Plan navigation' },
        h('button', { type: 'button', 'aria-label': 'Zoom out', title: 'Zoom out (mouse wheel)', onclick: () => run('zoomOut') }, '\u2212'),
        h('button', { type: 'button', 'aria-label': 'Zoom in', title: 'Zoom in (mouse wheel)', onclick: () => run('zoomIn') }, '+'),
        h('button', { type: 'button', 'aria-label': 'Fit plan to view', title: 'Fit to view', onclick: () => run('zoomFit') }, 'Fit'),
        h(
          'button',
          { type: 'button', 'aria-label': 'Grid', 'aria-pressed': String(ui.grid), title: 'Show or hide the grid', onclick: () => run('toggleGrid') },
          'Grid',
        ),
      ),
    );
    // what the plan shows: one menu instead of a strip of tabs that ran off the edge
    const show = h(
      'select',
      {
        id: `planshow-${key}`,
        class: 'planshow',
        'aria-label': 'Show in plan',
        title: 'What the plan shows',
        onchange: (e) => {
          ui.planView = e.target.value;
          render();
        },
      },
      ...Object.entries(PLAN_VIEWS).map(([id, v]) => h('option', { value: id }, v.label)),
      ...Object.entries(app.view.arch?.layerSets ?? {}).map(([id, v]) => h('option', { value: `set:${id}` }, `Set: ${v.name}`)),
    );
    show.value = ui.planView;
    extra.prepend(h('label', { class: 'planshow-label' }, 'Show ', show));
    body._toWorld = (cx, cy) => {
      const pt = svg.createSVGPoint();
      pt.x = cx;
      pt.y = cy;
      const q = pt.matrixTransform(svg.getScreenCTM().inverse());
      return p.toWorld(q.x, q.y);
    };
  } else if (kind === 'elevation') {
    const runs = app.view.runs,
      cur = runForSelection() ?? runById(ui.elevationRun) ?? runs.find((r) => r.items.length) ?? runs[0];
    if (!cur) {
      body.replaceChildren(h('p', { class: 'muted', style: 'padding:16px' }, 'Draw a room to see wall elevations.'));
      return;
    }
    extra.append(
      h(
        'label',
        {},
        'Wall ',
        h(
          'select',
          {
            'aria-label': 'Wall to show',
            onchange: (e) => {
              ui.elevationRun = e.target.value;
              ui.selection = { type: 'wall', id: runById(e.target.value).wallId };
              render();
            },
          },
          ...runs.map((r, i) =>
            h(
              'option',
              { value: r.id, selected: r.id === cur.id },
              `${r.island ? r.island.name : i + 1}: ${fmtIn(r.lengthIn)} long${r.items.length ? `, ${r.items.length} item(s)` : ''}`,
            ),
          ),
        ),
      ),
    );
    // scale the wall to the pane's width so its labels stay readable, rather than drawing it at a fixed scale and shrinking the picture
    const elScale = Math.max(
      1.2,
      Math.min(6, (body.clientWidth - 2 * 40 - 46 - 8) / Math.max(cur.lengthIn, 1), (body.clientHeight - 2 * 40 - 38) / Math.max(cur.wallHeight ?? 96, 1)),
    );
    body.innerHTML = elevationSvg(cur, {
      scale: elScale,
      selectedId: ui.selection?.type === 'item' && ui.selection.runId === cur.id ? ui.selection.itemId : null,
    });
    // pointerdown, not click: the first press in a pane that is not active redraws it, which would swallow the click
    body.onpointerdown = (e) => {
      if (e.button !== 0) return;
      const hit = e.target.closest('[data-item]');
      if (hit) select({ type: 'item', runId: cur.id, itemId: hit.dataset.item });
    };
    const svg = body.querySelector('svg');
    svg.style.width = '100%';
    svg.style.height = 'auto';
    svg.style.maxHeight = '100%';
  } else if (kind === 'exterior') {
    extra.append(
      h(
        'label',
        {},
        'Side ',
        h(
          'select',
          {
            'aria-label': 'Side of the house',
            onchange: (e) => {
              ui.face = e.target.value;
              render();
            },
          },
          ...Object.entries(FACES).map(([k, v]) => h('option', { value: k, selected: k === ui.face }, v.label)),
        ),
      ),
    );
    body.innerHTML = houseSvg(exteriorElevation(app.view, ui.face), {
      width: Math.max(400, body.clientWidth - 2),
      height: Math.max(260, body.clientHeight - 2),
      units: ui.units,
      uid: `ex${key}`,
    });
  } else if (kind === 'section') {
    const stored = app.view.arch.sections.map((p) => p.section),
      list = stored.length ? stored : defaultSections(app.view),
      cur = list.find((s) => s.id === ui.sectionId) ?? list[0];
    extra.append(
      ...(list.length
        ? [
            h(
              'label',
              {},
              'Section ',
              h(
                'select',
                {
                  'aria-label': 'Section to show',
                  onchange: (e) => {
                    ui.sectionId = e.target.value;
                    render();
                  },
                },
                ...list.map((s) => h('option', { value: s.id, selected: s.id === cur?.id }, s.name)),
              ),
            ),
          ]
        : []),
      h('button', { type: 'button', title: 'Cut a new section through the house', onclick: () => run('addSection') }, '+ Section'),
    );
    body.innerHTML = houseSvg(cur ? buildingSection(app.view, cur) : null, {
      width: Math.max(400, body.clientWidth - 2),
      height: Math.max(260, body.clientHeight - 2),
      units: ui.units,
      uid: `se${key}`,
    });
  } else if (kind === '3d') {
    if (!viewports[key]) {
      if (!createViewport) {
        body.replaceChildren(h('p', { class: 'muted', style: 'padding:16px' }, '3D view is not available: Three.js did not load.'));
        return;
      }
      body.replaceChildren();
      viewports[key] = createViewport(body);
    }
    const failed = viewports[key].update(
      app.view.project,
      app.view.runs,
      app.view.surfaces,
      app.view.trim,
      archNodes(),
      app.view.materials,
      app.view.arch.wallTypes,
      app.arch.rooms,
    );
    // camera presets and a one-view switch on the 3D view itself (the same commands are under View)
    const camBtn = (cmd, label, title) => h('button', { type: 'button', title, onclick: () => run(cmd) }, label);
    extra.append(
      h(
        'span',
        { class: 'navbar', role: 'group', 'aria-label': '3D camera' },
        camBtn('camPersp', 'Corner', 'Look at the house from a corner'),
        camBtn('camFront', 'Front', 'Look at the front'),
        camBtn('camTop', 'Top', 'Look down from above'),
        camBtn('camIso', 'Iso', 'Isometric view'),
        ui.layout === 'split'
          ? h(
              'button',
              {
                type: 'button',
                title: 'Show only the 3D view',
                onclick: () => {
                  ui.panes.a = '3d';
                  ui.active = 'a';
                  ui.layout = 'single';
                  render();
                },
              },
              'Full size',
            )
          : null,
      ),
    );
    if (failed && failed !== ui.lastViewFail) toast(`The 3D view could not be built: ${failed}`, true);
    ui.lastViewFail = failed ?? null;
    viewports[key].select(ui.selection?.type === 'item' ? ui.selection.itemId : null);
    const L = viewports[key].look;
    if (L.on !== ui.look.on || L.azimuth !== ui.look.azimuth || L.elevation !== ui.look.elevation)
      viewports[key].setLook({ on: ui.look.on, azimuth: ui.look.azimuth, elevation: ui.look.elevation });
  }
}

function field(label, control) {
  return [h('label', {}, label), control];
}
function optionName(group, value) {
  return catalog.options[group]?.[value]?.name ?? value;
}

function renderConfigurator(box) {
  const prod = findProduct(catalog, ui.product),
    cfg = ui.config;
  const r = configureProduct(catalog, prod.sku, cfg);
  const change = (fn) => (e) => {
    fn(e.target.value);
    renderProps();
  };
  const dimSel = (d) =>
    h(
      'select',
      {
        onchange: change((v) => {
          cfg[d] = Number(v);
        }),
      },
      ...dimValues(prod.dims[d]).map((v) => h('option', { value: v, selected: v === cfg[d] }, fmtIn(v))),
    );
  box.append(
    h('h3', {}, `${prod.sku} · ${prod.name}`),
    h(
      'div',
      { class: 'kv' },
      ...field('Width', dimSel('width')),
      ...field('Height', dimSel('height')),
      ...field('Depth', dimSel('depth')),
      ...Object.entries(prod.options ?? {})
        .filter(([g]) => !(g === 'hand' && prod.corner?.kind === 'blind'))
        .flatMap(([g, vals]) =>
          field(
            g.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
            h(
              'select',
              {
                onchange: change((v) => {
                  cfg.options[g] = v;
                }),
              },
              ...vals.map((v) => h('option', { value: v, selected: cfg.options[g] === v }, optionName(g, v))),
            ),
          ),
        ),
    ),
    ...(prod.corner?.kind === 'blind' && prod.options?.hand
      ? [h('p', { class: 'muted' }, 'The blind side is set by the corner it goes into (R at the start of a wall, L at the end).')]
      : []),
    r.valid ? h('div', { class: 'price' }, money(r.priceCents)) : h('div', {}, ...r.problems.map((p) => h('div', { class: 'problem' }, p))),
    ...r.warnings.map((w) => h('div', { class: 'problem' }, w)),
    h(
      'div',
      { class: 'btnrow' },
      h('button', { class: 'primary', type: 'button', disabled: !r.valid || !app.view.runs.length, onclick: () => run('addItem') }, 'Add to wall'),
      h(
        'button',
        {
          class: 'ghost',
          type: 'button',
          onclick: () => {
            ui.product = null;
            ui.config = null;
            render();
          },
        },
        'Done',
      ),
    ),
    h(
      'p',
      { class: 'muted' },
      app.view.runs.length
        ? `Goes on ${runForSelection() ? 'the selected wall' : 'the first wall'}, or drag the catalog item onto the plan.`
        : 'Draw a room first.',
    ),
  );
}

// the front sketch and design summary of a shop-built cabinet, with the button for the designer
function shopDesignBlock(it) {
  const d = effectiveDesign(it, app.shopSettings),
    sketch = h('div', { class: 'front-sketch' });
  try {
    sketch.innerHTML = frontSketch(frontLayout(shopInput(it, app.shopSettings)));
  } catch {
    sketch.textContent = 'No sketch for this design';
  }
  return h(
    'div',
    { class: 'design' },
    sketch,
    h('p', { class: 'muted', id: 'design-summary' }, `${describeDesign(d)}${d.custom ? '' : ' (catalog options)'}`),
    h('div', { class: 'btnrow' }, h('button', { class: 'primary', type: 'button', onclick: () => run('designCabinet') }, 'Design\u2026')),
  );
}
function renderProps() {
  const box = $('props');
  box.replaceChildren();
  const s = ui.selection,
    v = app.view;
  if (ui.multi) {
    // several walls and furniture pieces: what can be changed for all of them at once
    const { walls, furniture } = ui.multi,
      ws = walls.map((id) => v.project.walls[id]).filter(Boolean),
      types = new Set(ws.map((w) => w.type ?? '')),
      heights = new Set(ws.map((w) => w.height));
    box.append(
      h('h3', {}, `${ws.length} wall(s), ${furniture.length} furniture piece(s) selected`),
      ...(ws.length
        ? [
            h(
              'div',
              { class: 'kv' },
              ...field(
                'Wall type',
                h(
                  'select',
                  {
                    'aria-label': 'Wall type for the selected walls',
                    onchange: (e) => e.target.value !== '*' && run2(() => app.setWallType(walls, e.target.value || null)),
                  },
                  ...(types.size > 1 ? [h('option', { value: '*', selected: true }, 'Mixed')] : []),
                  h('option', { value: '', selected: types.size === 1 && types.has('') }, 'Plain wall (no layers)'),
                  ...app.wallTypeList.map((t) => h('option', { value: t.id, selected: types.size === 1 && types.has(t.id) }, t.label)),
                ),
              ),
              ...field(
                'Height',
                h('input', {
                  type: 'text',
                  'aria-label': 'Height for the selected walls',
                  value: heights.size === 1 ? formatLength([...heights][0], ui.units) : '',
                  placeholder: heights.size > 1 ? 'Mixed' : '',
                  onchange: (e) => e.target.value.trim() && run2(() => app.setWallHeight(walls, parseLength(e.target.value))),
                }),
              ),
            ),
          ]
        : []),
      h('p', { class: 'muted' }, 'Shift + click adds or takes out one; Esc clears. Delete removes them all.'),
      h('div', { class: 'btnrow' }, h('button', { class: 'ghost', type: 'button', onclick: () => run('delete') }, 'Delete selected')),
    );
    return;
  }
  if (s?.type === 'item') {
    const f = itemOf(s),
      it = f?.item,
      prod = it && findProduct(catalog, it.sku);
    if (it) {
      const widthSel = h(
        'select',
        { onchange: (e) => run2(() => app.resize(s.runId, s.itemId, Number(e.target.value))) },
        ...dimValues(prod.dims.width).map((w) => h('option', { value: w, selected: w === it.width }, fmtIn(w))),
      );
      // height and depth can be changed where the catalog offers more than one size (the shop-built cabinets)
      const sizeSel = (key, now) => {
        const vals = dimValues(prod.dims[key]);
        return vals.length > 1
          ? h(
              'select',
              {
                'aria-label': key === 'height' ? 'Height' : 'Depth',
                onchange: (e) => run2(() => app.reshape(s.runId, s.itemId, { [key]: Number(e.target.value) })),
              },
              ...vals.map((x) => h('option', { value: x, selected: x === now }, fmtIn(x))),
            )
          : null;
      };
      const heightSel = sizeSel('height', it.top - it.bottom),
        depthSel = sizeSel('depth', it.depth);
      const pos = h('input', {
        type: 'text',
        value: formatLength(inchesToFeet(it.u)),
        'aria-label': 'Position from the left end of the wall',
        onchange: (e) => run2(() => app.move(s.runId, s.itemId, feetToInches(parseLength(e.target.value)))),
      });
      box.append(
        h('h3', {}, `${it.code ?? it.sku} · ${it.snapshot.name}`),
        h(
          'div',
          { class: 'kv' },
          ...field('Size', h('span', {}, `${fmtIn(it.width)} x ${fmtIn(it.top - it.bottom)} x ${fmtIn(it.depth)}`)),
          ...field('Width', widthSel),
          ...(heightSel ? field('Height', heightSel) : []),
          ...(depthSel ? field('Depth', depthSel) : []),
          ...field('From left', pos),
          ...field(
            'Mount',
            it.bottom > 0
              ? h('input', {
                  type: 'text',
                  id: 'mount-height',
                  value: fmtIn(it.bottom).replace('"', ''),
                  'aria-label': 'Mount height in inches, floor to the bottom of the cabinet',
                  title: 'Inches from the floor to the bottom of the cabinet',
                  onchange: (e) => run2(() => app.setMount(s.runId, s.itemId, toInches(e.target.value))),
                })
              : h('span', {}, 'floor'),
          ),
          ...(cutOutRange(it)
            ? field(
                'Appliance W x H',
                h('input', {
                  type: 'text',
                  id: 'appliance-size',
                  'aria-label': 'Size of the appliance, width x height in inches',
                  title: 'The cut-out takes an appliance this wide and this high (printed in the Spec Book); type yours to check it',
                  value: it.applianceSize ? `${fmtIn(it.applianceSize.width).replace('"', '')} x ${fmtIn(it.applianceSize.height).replace('"', '')}` : '',
                  placeholder: `${fmtIn(cutOutRange(it).minWidth).replace('"', '')}-${fmtIn(cutOutRange(it).maxWidth).replace('"', '')} x ${fmtIn(cutOutRange(it).minHeight).replace('"', '')}-${fmtIn(cutOutRange(it).maxHeight).replace('"', '')}`,
                  onchange: (e) =>
                    run2(() => {
                      const t = e.target.value.trim();
                      if (!t) {
                        app.setAppliance(s.runId, s.itemId, null);
                        return;
                      }
                      const [w, hh, ...rest] = t.split(/\s*[x\u00d7,]\s*/i);
                      if (!hh || rest.length) throw new Error('Type the appliance as width x height, for example 24 x 28');
                      app.setAppliance(s.runId, s.itemId, { width: toInches(w), height: toInches(hh) });
                    }),
                }),
              )
            : []),
          ...(it.corner ? field('Corner', h('span', {}, { blind: 'blind corner', lazySusan: 'lazy susan', diagonal: 'diagonal corner' }[it.corner.kind])) : []),
          ...(isShopItem(it) ? [] : Object.entries(it.snapshot.options).flatMap(([g, val]) => field(g, h('span', {}, optionName(g, val))))),
          ...field('Price', h('strong', {}, money(it.priceCents))),
        ),
        ...(isShopItem(it) ? [shopDesignBlock(it)] : []),
        h('div', { class: 'btnrow' }, h('button', { class: 'danger', type: 'button', onclick: () => run('delete') }, 'Delete')),
      );
    }
  } else if (s?.type === 'wall') {
    const w = v.project.walls[s.id],
      len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
      ops = Object.values(v.project.openings).filter((o) => o.wallId === w.id);
    box.append(
      h('h3', {}, 'Wall'),
      h(
        'div',
        { class: 'kv' },
        ...field(
          'Length',
          h('input', {
            type: 'text',
            value: formatLength(len, ui.units),
            'aria-label': 'Wall length',
            onchange: (e) => run2(() => app.resizeWall(w.id, parseLength(e.target.value))),
          }),
        ),
        ...field(
          'Move wall',
          h('input', {
            type: 'text',
            placeholder: '+/- distance',
            'aria-label': 'Move wall by',
            title: 'Positive moves toward the room, negative away',
            onchange: (e) => {
              const t = e.target.value;
              e.target.value = '';
              if (t.trim()) run2(() => app.moveWall(w.id, parseSigned(t)));
            },
          }),
        ),
        ...field(
          'Wall type',
          h(
            'select',
            { 'aria-label': 'Wall type', onchange: (e) => run2(() => app.setWallType([w.id], e.target.value || null)) },
            h('option', { value: '' }, w.type ? 'Plain wall' : 'Plain wall (no layers)'),
            ...app.wallTypeList.map((x) => h('option', { value: x.id, selected: x.id === w.type }, x.label)),
          ),
        ),
        ...field('Thickness', h('span', {}, fmt(w.thickness))),
        ...field('Height', h('span', {}, fmt(w.height))),
        ...field('Openings', h('span', {}, ops.length ? ops.map((o) => `${o.kind} ${fmt(o.width)}`).join(', ') : 'none')),
      ),
      ...(w.verified === false
        ? [
            h('p', { class: 'muted', id: 'wall-unverified' }, 'Traced from a photo and not measured. Type its measured length above, or confirm it as it is.'),
            h(
              'div',
              { class: 'btnrow' },
              h('button', { class: 'ghost', type: 'button', onclick: () => run2(() => app.confirmWall(w.id)) }, 'Confirm measurement'),
            ),
          ]
        : []),
      h(
        'div',
        { class: 'btnrow' },
        h('button', { class: 'ghost', type: 'button', onclick: () => run('addDoor') }, 'Add door'),
        h('button', { class: 'ghost', type: 'button', onclick: () => run('addWindow') }, 'Add window'),
      ),
    );
  } else if (s?.type === 'opening') {
    const o = v.project.openings[s.id];
    const sizeInput = (label, now, key) =>
      h('input', {
        type: 'text',
        value: formatLength(now, ui.units),
        'aria-label': `${o.kind === 'door' ? 'Door' : 'Window'} ${label.toLowerCase()}`,
        onchange: (e) => run2(() => app.resizeOpening(o.id, { [key]: parseLength(e.target.value) })),
      });
    const typeSel = h(
      'select',
      { 'aria-label': `${o.kind === 'door' ? 'Door' : 'Window'} type`, onchange: (e) => run2(() => app.updateOpening(o.id, { type: e.target.value })) },
      ...(o.type ? [] : [h('option', { value: '', selected: true }, 'Custom size')]),
      ...openingTypesFor(o.kind).map((x) => h('option', { value: x.id, selected: x.id === o.type }, `${x.group ? `${x.group}: ` : ''}${x.name}`)),
    );
    const casingSel = (key, label, outside) =>
      h(
        'select',
        { 'aria-label': label, onchange: (e) => run2(() => app.updateOpening(o.id, { [key]: e.target.value })) },
        ...CASINGS.filter((c) => outside || !c.exterior).map((c) => h('option', { value: c.id, selected: (o[key] ?? 'none') === c.id }, c.name)),
      );
    const lib = openingType(o.type),
      swings = o.kind === 'door' && (!lib || lib.operation === 'swing' || lib.operation === 'double-swing');
    const hingeSel = h(
      'select',
      { 'aria-label': 'Hinge side', onchange: (e) => run2(() => app.updateOpening(o.id, { hinge: e.target.value })) },
      ...[
        ['start', 'At the start of the wall'],
        ['end', 'At the end of the wall'],
      ].map(([val, txt]) => h('option', { value: val, selected: (o.hinge ?? 'start') === val }, txt)),
    );
    const swingSel = h(
      'select',
      { 'aria-label': 'Swing side', onchange: (e) => run2(() => app.updateOpening(o.id, { swing: e.target.value })) },
      ...[
        ['left', 'Left of the wall direction (into the room)'],
        ['right', 'Right of the wall direction'],
      ].map(([val, txt]) => h('option', { value: val, selected: (o.swing ?? 'left') === val }, txt)),
    );
    box.append(
      h('h3', {}, o.kind === 'door' ? 'Door' : 'Window'),
      h(
        'div',
        { class: 'kv' },
        ...field('Type', typeSel),
        ...(openingType(o.type)?.operation === 'bay'
          ? field(
              'Projects to',
              h(
                'select',
                { 'aria-label': 'Side the bay projects to', onchange: (e) => run2(() => app.updateOpening(o.id, { outside: e.target.value })) },
                ...[
                  ['right', 'The right of the wall direction (outside a room drawn counter-clockwise)'],
                  ['left', 'The left'],
                ].map(([val, txt]) => h('option', { value: val, selected: (o.outside ?? 'right') === val }, txt)),
              ),
            )
          : []),
        ...field('Casing inside', casingSel('casing', 'Casing on the inside', false)),
        ...field('Casing outside', casingSel('casingOut', 'Casing on the outside', true)),
        ...(swings && lib?.operation !== 'double-swing' ? field('Hinge', hingeSel) : []),
        ...(swings ? field('Swings', swingSel) : []),
        ...field('Width', sizeInput('Width', o.width, 'width')),
        ...field('Height', sizeInput('Height', o.height, 'height')),
        ...field('Sill', sizeInput('Sill', o.sill, 'sill')),
        ...field('Offset', h('span', {}, fmt(o.offset))),
      ),
      ...(o.verified === false
        ? [
            h('p', { class: 'muted', id: 'opening-unverified' }, 'Placed over a photo and not measured. Type its measured size above, or confirm it as it is.'),
            h(
              'div',
              { class: 'btnrow' },
              h(
                'button',
                { class: 'ghost', type: 'button', id: 'opening-confirm', onclick: () => run2(() => app.confirmOpening(o.id)) },
                'Confirm measurement',
              ),
            ),
          ]
        : []),
      h('div', { class: 'btnrow' }, h('button', { class: 'danger', type: 'button', onclick: () => run('delete') }, 'Delete')),
    );
  } else if (s?.type === 'arch') archUi.renderProps(box, s);
  if (ui.product) renderConfigurator(box);
  if (!box.children.length && !s) {
    const list = archUi.summary();
    if (list) box.append(list);
  }
  if (!box.children.length)
    box.append(
      h(
        'p',
        { class: 'muted' },
        Object.keys(v.project.walls).length
          ? 'Click a wall, door, window or cabinet to edit it, or pick an item in the catalog.'
          : 'Start with Room > New room.',
      ),
    );
}
async function run2(fn) {
  try {
    fn();
  } catch (e) {
    toast(e.message, true);
    renderProps();
  }
}

function renderLists() {
  const v = app.view,
    cur = catalog.currency;
  $('list-total').textContent = v.schedule.totalQty ? `${v.schedule.totalQty} item(s)` : '';
  $('itemlist').replaceChildren(
    ...(v.schedule.rows.length
      ? [
          h(
            'table',
            { class: 'list' },
            h('tr', {}, h('th', {}, 'Mark'), h('th', {}, 'Code'), h('th', {}, 'Size'), h('th', { class: 'n' }, 'Qty'), h('th', { class: 'n' }, 'Total')),
            ...v.schedule.rows.map((r) => {
              const [runId, itemId] = r.locations.split(' ')[0].split(':');
              return h(
                'tr',
                { tabindex: '0', style: 'cursor:pointer', onclick: () => select({ type: 'item', runId, itemId }) },
                h('td', {}, r.mark),
                h('td', {}, r.sku),
                h('td', {}, r.size),
                h('td', { class: 'n' }, String(r.qty)),
                h('td', { class: 'n' }, money(r.totalCents)),
              );
            }),
          ),
        ]
      : []),
  );
  // everything else in the project, not only cabinets: doors and windows, then each stair, roof, deck, furniture piece and so on (click a row to select it)
  const ops = Object.values(v.project.openings ?? {}),
    count = (k) => ops.filter((o) => o.kind === k).length,
    house = archUi.summaryRows().filter((r) => r[0]);
  if (ops.length || house.length)
    $('itemlist').append(
      h(
        'table',
        { class: 'list', style: v.schedule.rows.length ? 'margin-top:10px' : '' },
        h('tr', {}, h('th', { colspan: 2 }, 'House and furniture')),
        ...(ops.length ? [h('tr', {}, h('td', {}, 'Doors and windows'), h('td', {}, `${count('door')} door(s), ${count('window')} window(s)`))] : []),
        ...house.map(([kind, id, name, detail]) =>
          h('tr', { tabindex: '0', style: 'cursor:pointer', onclick: () => select({ type: 'arch', kind, id }) }, h('td', {}, name), h('td', {}, detail)),
        ),
      ),
    );
  if (!v.schedule.rows.length && !ops.length && !house.length) $('itemlist').append(h('p', { class: 'muted' }, 'Nothing placed yet.'));
  if (v.surfaces) {
    const sf = v.surfaces,
      priced = (c) => (c ? formatMoney(c, 'USD') : '');
    const note = (t) =>
      [t.pieces > 1 ? `${t.pieces} pieces` : '', t.cutouts.length ? `${t.cutouts.length} cutout${t.cutouts.length > 1 ? 's' : ''}` : '']
        .filter(Boolean)
        .join(', ');
    $('itemlist').append(
      h(
        'table',
        { class: 'list', style: 'margin-top:10px' },
        h('tr', {}, h('th', { colspan: 3 }, `Countertops \u00b7 ${sf.settings.material}`)),
        ...sf.tops.map((t) =>
          h(
            'tr',
            {},
            h(
              'td',
              {},
              t.island ?? `${t.kind === 'L' ? 'L-shaped, walls ' : 'Wall '}${t.walls.join(' + ')}`,
              note(t) ? h('div', { class: 'muted' }, note(t)) : null,
            ),
            h('td', { class: 'n' }, `${t.areaSqFt.toFixed(1)} sq ft`),
            h('td', { class: 'n' }, priced(t.priceCents)),
          ),
        ),
        ...(sf.backsplashes.length
          ? [
              h(
                'tr',
                {},
                h('td', {}, `Backsplash (${sf.settings.backsplash.style})`),
                h('td', { class: 'n' }, `${sf.totals.backsplashAreaSqFt.toFixed(1)} sq ft`),
                h('td', { class: 'n' }, priced(sf.totals.backsplashCents)),
              ),
            ]
          : []),
        ...(sf.tops.length ? [] : [h('tr', {}, h('td', { colspan: 3, class: 'muted' }, 'No base cabinets to put a top on yet.'))]),
      ),
    );
  }
  if (v.trim) {
    const tr = v.trim,
      t = tr.totals,
      ft = (inches) => `${inchesToFeet(inches).toFixed(1)} ft`,
      priced = (c) => (c ? formatMoney(c, 'USD') : '');
    const sizes = new Map();
    for (const p of tr.endPanels) {
      const k = `${fmtIn(p.lengthIn)} x ${fmtIn(p.widthIn)} x ${fmtIn(p.thickness)}`;
      sizes.set(k, (sizes.get(k) ?? 0) + 1);
    }
    const mitres = tr.crown.boards.reduce((a, b) => a + b.mitres, 0);
    $('itemlist').append(
      h(
        'table',
        { class: 'list', style: 'margin-top:10px' },
        h('tr', {}, h('th', { colspan: 3 }, 'Trim')),
        ...(tr.toeKick.boards.length
          ? [
              h(
                'tr',
                {},
                h(
                  'td',
                  {},
                  `Toe kick, ${tr.toeKick.boards.length} board${tr.toeKick.boards.length > 1 ? 's' : ''}`,
                  h('div', { class: 'muted' }, `${ft(t.toeKickIn)} measured, ${ft(t.toeKickOrderIn)} to order`),
                ),
                h('td', { class: 'n' }, ft(t.toeKickIn)),
                h('td', { class: 'n' }, priced(t.toeKickCents)),
              ),
            ]
          : []),
        ...(tr.endPanels.length
          ? [
              h(
                'tr',
                {},
                h('td', {}, `End panels, ${tr.endPanels.length}`, h('div', { class: 'muted' }, [...sizes].map(([k, n]) => `${n} \u00d7 ${k}`).join('; '))),
                h('td', { class: 'n' }, `${t.endPanelAreaSqFt.toFixed(1)} sq ft`),
                h('td', { class: 'n' }, priced(t.endPanelCents)),
              ),
            ]
          : []),
        ...(tr.crown.boards.length
          ? [
              h(
                'tr',
                {},
                h(
                  'td',
                  {},
                  `Crown, ${tr.crown.boards.length} run${tr.crown.boards.length > 1 ? 's' : ''}`,
                  h(
                    'div',
                    { class: 'muted' },
                    `${ft(t.crownIn)} measured, ${ft(t.crownOrderIn)} to order${mitres ? `, ${mitres} mitre${mitres > 1 ? 's' : ''}` : ''}`,
                  ),
                ),
                h('td', { class: 'n' }, ft(t.crownIn)),
                h('td', { class: 'n' }, priced(t.crownCents)),
              ),
            ]
          : []),
        ...(tr.toeKick.boards.length + tr.endPanels.length + tr.crown.boards.length
          ? []
          : [h('tr', {}, h('td', { colspan: 3, class: 'muted' }, 'No cabinets to trim yet.'))]),
      ),
    );
  }
  if (v.cutList) {
    const cl = v.cutList,
      t = cl.totals;
    $('itemlist').append(
      h(
        'table',
        { class: 'list', style: 'margin-top:10px' },
        h('tr', {}, h('th', { colspan: 3 }, 'Cut list')),
        h(
          'tr',
          { tabindex: '0', style: 'cursor:pointer', onclick: cmdCutList },
          h(
            'td',
            {},
            `${t.cabinets} shop-built cabinet${t.cabinets === 1 ? '' : 's'}`,
            h('div', { class: 'muted' }, `${t.parts} parts, ${t.sheets} sheet${t.sheets === 1 ? '' : 's'}; click for the full list`),
          ),
          h('td', { class: 'n' }, `${inchesToFeet(t.bandingIn).toFixed(0)} ft banding`),
          h('td', { class: 'n' }, t.cents ? formatMoney(t.cents, 'USD') : ''),
        ),
      ),
    );
  }
  const warns = v.warnings;
  $('check-count').textContent = warns.length ? `${warns.length} to review` : '';
  $('checks').replaceChildren(...(warns.length ? warns.map((w) => h('li', { class: 'warn' }, w)) : [h('li', { class: 'ok' }, 'No problems found.')]));
}

function renderBrowser() {
  const v = app.view,
    cur = catalog.currency;
  const sel = ui.selection,
    isSel = (t, id) => sel?.type === t && (t === 'item' ? sel.itemId === id : sel.id === id);
  const node = (label, note, t, id, onclick) =>
    h('button', { type: 'button', class: 'node', 'aria-current': String(isSel(t, id)), onclick }, label, note ? h('small', {}, note) : null);
  const walls = Object.values(v.project.walls);
  $('browser').replaceChildren(
    walls.length
      ? h(
          'div',
          {},
          h(
            'details',
            { open: true },
            h('summary', {}, `Rooms (${v.rooms.length})`),
            ...v.rooms.map((r, i) => h('div', { class: 'node', style: 'cursor:default' }, `Room ${i + 1}`, h('small', {}, `${Math.round(r.area)} sq ft`))),
          ),
          h(
            'details',
            { open: true },
            h('summary', {}, `Walls (${walls.length})`),
            ...walls.map((w, i) => {
              const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
                ops = Object.values(v.project.openings).filter((o) => o.wallId === w.id),
                run = v.runs.find((r) => r.wallId === w.id);
              return h(
                'details',
                { open: !!(ops.length || run?.items.length) },
                h(
                  'summary',
                  { onclick: () => select({ type: 'wall', id: w.id }) },
                  `Wall ${i + 1}`,
                  h('small', { class: 'muted', style: 'margin-left:6px' }, formatLength(L, ui.units)),
                ),
                ...ops.map((o) =>
                  node(o.kind === 'door' ? 'Door' : 'Window', formatLength(o.width, ui.units), 'opening', o.id, () => select({ type: 'opening', id: o.id })),
                ),
                ...(run?.items ?? []).map((it) =>
                  node(it.code ?? it.sku, `${fmtIn(it.width)} \u00b7 ${money(it.priceCents)}`, 'item', it.id, () =>
                    select({ type: 'item', runId: run.id, itemId: it.id }),
                  ),
                ),
              );
            }),
          ),
        )
      : h('p', { class: 'muted', style: 'padding:8px 10px' }, 'Nothing in the design yet.'),
  );
}

function renderTimeline() {
  const { labels, position } = app.history,
    box = $('timeline');
  box.replaceChildren(
    h('span', { class: 'tl-label' }, 'History'),
    h(
      'button',
      { type: 'button', 'aria-current': position === 0 ? 'step' : null, title: 'Go back to the start', onclick: () => run2(() => app.goTo(0)) },
      'Start',
    ),
    ...labels.map((l, i) =>
      h(
        'button',
        {
          type: 'button',
          class: i + 1 > position ? 'future' : '',
          'aria-current': i + 1 === position ? 'step' : null,
          title: `Go to the state after: ${l}`,
          onclick: () => run2(() => app.goTo(i + 1)),
        },
        l,
      ),
    ),
  );
  const cur = box.querySelector('[aria-current]');
  cur?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

// Kept measurements: the item a selection or menu hit stands for, and the items selected now (one, or all of a Shift-selection)
function measureTargetOf(s) {
  if (s?.type === 'wall' || s?.type === 'opening') return { type: s.type, id: s.id };
  if (s?.type === 'arch' && s.kind === 'furniture') return { type: 'furniture', id: s.id };
  return null;
}
function measureTargets() {
  if (ui.multi) return [...ui.multi.walls.map((id) => ({ type: 'wall', id })), ...ui.multi.furniture.map((id) => ({ type: 'furniture', id }))];
  const t = measureTargetOf(ui.selection);
  return t ? [t] : [];
}
const isMeasured = (t) => app.measuredItems().some((m) => m.type === t.type && m.id === t.id);

// Right-click menu on the plan: what you can do with whatever is under the pointer.
function showContextMenu(e, hit) {
  const m = $('ctx'),
    items = [];
  const add = (label, fn, cls = '') =>
    items.push(
      h(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          class: cls,
          onclick: () => {
            hideContextMenu();
            fn();
          },
        },
        label,
      ),
    );
  const head = (t) => items.push(h('div', { class: 'ctx-head' }, t));
  // keep the measurements on this item, or take them off
  const measureItem = () => {
    const t = measureTargetOf(hit);
    if (!t) return;
    const on = isMeasured(t);
    add(on ? 'Remove kept measurements' : 'Keep measurements', () => run2(() => (on ? app.clearMeasurements(t) : app.keepMeasurements(t))));
  };
  if (hit?.type === 'arch' && hit.kind === 'furniture') {
    head(app.arch.furniture?.[hit.id]?.name ?? 'Furniture');
    add('Properties', () => select(hit));
    measureItem();
    add(
      'Delete',
      () => {
        select(hit);
        run('delete');
      },
      'danger',
    );
  } else if (hit?.type === 'item') {
    const it = itemOf(hit)?.item;
    head(it?.code ?? it?.sku ?? 'Cabinet');
    add('Properties', () => select(hit));
    add('Pack wall left', () => {
      select(hit);
      run('pack');
    });
    add(
      'Delete',
      () => {
        select(hit);
        run('delete');
      },
      'danger',
    );
  } else if (hit?.type === 'opening') {
    head('Opening');
    add('Properties', () => select(hit));
    measureItem();
    add(
      'Delete',
      () => {
        select(hit);
        run('delete');
      },
      'danger',
    );
  } else if (hit?.type === 'wall') {
    head('Wall');
    add('Wall specification\u2026', () => {
      select(hit);
      run('wallSpec');
    });
    measureItem();
    // the wall types straight from the menu
    const cur = app.view.project.walls[hit.id]?.type ?? null;
    for (const t of [{ id: null, label: 'Plain wall' }, ...app.wallTypeList])
      add(
        `${t.id === cur ? '\u2713 ' : '\u2003'}${t.label}`,
        () => {
          select(hit);
          run2(() => app.setWallType([hit.id], t.id));
        },
        'sub',
      );
    add('Split wall here', () => {
      const w = app.view.project.walls[hit.id],
        q = ui.ctxPoint;
      if (!w || !q) return;
      const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
        at = inchesToFeet(Math.round(feetToInches(((q.x - w.start.x) * (w.end.x - w.start.x) + (q.y - w.start.y) * (w.end.y - w.start.y)) / L)));
      run2(() => {
        const nid = app.splitWall(hit.id, at);
        if (nid) toast(`Split into ${fmt(at)} and ${fmt(L - at)}.`);
      });
    });
    add('Wall length\u2026', () => {
      select(hit);
      run('wallLength');
    });
    add('Add door\u2026', () => {
      select(hit);
      run('addDoor');
    });
    add('Add window\u2026', () => {
      select(hit);
      run('addWindow');
    });
  } else {
    head('Plan');
    add('New room\u2026', () => run('newRoom'));
    add(ui.grid ? 'Hide grid' : 'Show grid', () => run('toggleGrid'));
    add('Fit to view', () => run('zoomFit'));
  }
  if (hit) select(hit);
  m.replaceChildren(...items);
  m.hidden = false;
  m.style.left = `${Math.min(e.clientX, innerWidth - 210)}px`;
  m.style.top = `${Math.min(e.clientY, innerHeight - 40 - items.length * 30)}px`;
  m.querySelector('button')?.focus();
}
const hideContextMenu = () => {
  $('ctx').hidden = true;
};

function renderStatus() {
  const s = ui.selection,
    v = app.view;
  const ARCH_NAMES = {
    furniture: 'Furniture',
    islands: 'Island or peninsula',
    stairs: 'Stairs',
    roofs: 'Roof',
    decks: 'Deck',
    railings: 'Railing',
    annotations: 'Annotation',
    play: 'Play equipment',
    surfacing: 'Surfacing',
    playRoutes: 'Accessible route',
    lots: 'Property',
    utilities: 'Utility line',
    plants: 'Plant',
    hardscape: 'Hardscape',
    beds: 'Bed or lawn',
    fences: 'Fence or wall',
    water: 'Water feature',
    sprinklers: 'Sprinkler',
    lights: 'Landscape light',
    electric: 'Electrical',
    fixtures: 'Plumbing fixture',
    plumbRuns: 'Plumbing run',
    hvac: 'HVAC',
    ducts: 'Duct',
    loads: 'Post',
    soffits: 'Soffit',
    walks: 'Walkthrough',
    comments: 'Comment',
    markups: 'Markup',
    structures: 'Outdoor structure',
    spots: 'Spot elevation',
    swales: 'Swale or berm',
    drains: 'Drain',
    drainRuns: 'Drain pipe',
    earthAreas: 'Graded area',
    irrPipes: 'Irrigation pipe',
    dormers: 'Dormer',
  };
  $('st-sel').textContent = ui.draw
    ? ui.draw.points.length
      ? `Drawing walls: ${ui.draw.points.length} point(s) placed`
      : 'Drawing walls: click a start point'
    : ui.pickWall
      ? `Click the wall for the ${ui.pickWall.kind} (Esc cancels)`
      : ui.multi
        ? `${ui.multi.walls.length} wall(s), ${ui.multi.furniture.length} furniture piece(s) selected`
        : !s
          ? 'Nothing selected'
          : s.type === 'item'
            ? `Cabinet ${itemOf(s)?.item?.code ?? itemOf(s)?.item?.sku ?? ''}`
            : s.type === 'wall'
              ? 'Wall'
              : s.type === 'arch'
                ? (ARCH_NAMES[s.kind] ?? s.kind.replace(/s$/, ''))
                : 'Opening';
  const lv = app.levels.length > 1 ? app.levels.find((l) => l.id === app.activeLevel) : null;
  for (const b of document.querySelectorAll('#status [data-snap]')) b.setAttribute('aria-pressed', String(!!ui.snaps[b.dataset.snap]));
  $('st-units').textContent = `${lv ? `Level: ${lv.name} \u00b7 ` : ''}${ui.units === 'imperial' ? 'Feet and inches' : 'Metric display'}`;
  $('st-total').textContent =
    v.schedule.totalQty && (catalog.priced !== false || surfaceLines().some((l) => l.priced))
      ? `${catalog.priced === false ? 'Extras' : 'Total'} ${grandTotal()}`
      : '';
  $('docname').textContent = v.project.name;
}

function render() {
  validSelection();
  $('workspace').classList.toggle('no-catalog', !ui.catalogOpen);
  $('workspace').classList.toggle('no-side', !ui.sideOpen);
  $('work').classList.toggle('single', ui.layout === 'single');
  renderRibbonNow();
  renderCatalog();
  renderBrowser();
  renderTimeline();
  renderPane('a');
  if (ui.layout === 'split') renderPane('b');
  else if (viewports.b) {
    viewports.b.dispose();
    delete viewports.b;
    $('body-b').replaceChildren();
  }
  renderProps();
  renderLists();
  renderStatus();
  safe(() => localStorage.setItem(LAYOUT_KEY, JSON.stringify(pickLayout(ui)))); // the arrangement of the screen is remembered
  try {
    writeSafe(localStorage, autosaveKey(), app.save());
    autosaveFailed = false;
  } catch (e) {
    if (!autosaveFailed && e?.name !== 'SecurityError') toast(`Autosave failed (${e.message}). Use File > Save to keep your work.`, true);
    autosaveFailed = true;
  }
}
function select(sel) {
  ui.selection = sel;
  ui.multi = null;
  if (sel?.type === 'item') ui.elevationRun = sel.runId;
  render();
}

// ---------- events ----------
function bind() {
  document.addEventListener('click', (e) => {
    const rb = e.target.closest('.rb');
    if (rb && !rb.disabled) return void run(rb.dataset.cmd);
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      ui.tab = tab.dataset.tab;
      return renderRibbonNow();
    }
  });
  document.querySelectorAll('[data-ltab]').forEach((b) =>
    b.addEventListener('click', () => {
      ui.ltab = b.dataset.ltab;
      applyLtab();
    }),
  );
  $('furn-search').addEventListener('input', (e) => {
    ui.furnSearch = e.target.value;
    renderFurnitureLib();
  });
  $('furn-list').addEventListener('dragstart', (e) => {
    const b = e.target.closest('[data-furn]');
    if (b) {
      e.dataTransfer.setData('application/x-furniture', b.dataset.furn);
      e.dataTransfer.setData('text/plain', `furniture:${b.dataset.furn}`);
      e.dataTransfer.effectAllowed = 'copy';
    }
  });
  $('furn-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-furn]');
    if (b) run2(() => placeFurniture(b.dataset.furn, null));
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#ctx')) hideContextMenu();
  });
  document.addEventListener('scroll', hideContextMenu, true);
  const pick = $('catalog-select');
  pick.replaceChildren(...CATALOGS.map((c) => h('option', { value: c.id }, c.label)));
  pick.value = catalogId;
  pick.addEventListener('change', () => {
    safe(() => localStorage.setItem('designapp.catalog', pick.value));
    const u = new URL(location.href);
    u.searchParams.delete('catalog');
    location.href = u.href;
  });
  $('ribbon-mode').addEventListener('click', () => {
    ui.simple = !ui.simple;
    renderRibbonNow();
  });
  $('catalog-search').addEventListener('input', (e) => {
    ui.search = e.target.value;
    renderCatalog();
  });
  $('catalog-list').addEventListener('click', (e) => {
    const b = e.target.closest('.prod');
    if (!b) return;
    ui.product = b.dataset.sku;
    ui.config = { sku: ui.product, ...defaultConfig(catalog, ui.product) };
    render();
  });
  $('catalog-list').addEventListener('dragstart', (e) => {
    const b = e.target.closest('.prod');
    if (b) {
      e.dataTransfer.setData('text/plain', b.dataset.sku);
      e.dataTransfer.effectAllowed = 'copy';
    }
  });
  for (const key of ['a', 'b']) {
    $(`view-${key}`).replaceChildren(
      ...[
        ['plan', 'Floor plan'],
        ['elevation', 'Cabinet wall elevation'],
        ['exterior', 'House elevation'],
        ['section', 'Building section'],
        ['3d', '3D view'],
      ].map(([v, t]) => h('option', { value: v }, t)),
    );
    $(`view-${key}`).addEventListener('change', (e) => {
      ui.panes[key] = e.target.value;
      ui.active = key;
      render();
    });
    const body = $(`body-${key}`);
    body.addEventListener(
      'pointerdown',
      () => {
        if (ui.active !== key) {
          ui.active = key;
          renderPane('a');
          if (ui.layout === 'split') renderPane('b');
        }
      },
      true,
    );
    body.addEventListener('click', (e) => {
      if (ui.panes[key] !== 'plan' || body._suppressClick) return;
      if (ui.draw) {
        try {
          drawClick(e, body);
        } catch (err) {
          toast(err.message, true);
        }
        return;
      }
      if (ui.calib) {
        calibClick(e, body).catch((err) => {
          ui.calib = null;
          toast(err.message, true);
          render();
        });
        return;
      }
      if (ui.placing) {
        archUi.placeClick(body, e);
        return;
      }
      if (ui.pickWall) {
        const wl = e.target.closest('[data-wall]'),
          w = wl && app.view.project.walls[wl.dataset.wall];
        if (!w) return toast(`Click a wall for the ${ui.pickWall.kind}, or press Esc.`, true);
        const { kind } = ui.pickWall,
          p = body._toWorld?.(e.clientX, e.clientY),
          dx = w.end.x - w.start.x,
          dy = w.end.y - w.start.y,
          L = Math.hypot(dx, dy),
          at = p && L ? Math.max(0, Math.min(L, ((p.x - w.start.x) * dx + (p.y - w.start.y) * dy) / L)) : null;
        ui.pickWall = null;
        select({ type: 'wall', id: w.id });
        cmdOpening(kind, at).catch((err) => toast(err.message, true));
        return;
      }
      const td = e.target.closest('[data-tempdim]');
      if (td) {
        editWallDistance(Number(td.dataset.tempdim)).catch((err) => toast(err.message, true));
        return;
      }
      const handle = e.target.closest('[data-handle]');
      if (handle && handle.dataset.handle !== 'move') return;
      // Shift + click adds a wall or furniture piece to the selection, or takes it out
      if (e.shiftKey) {
        const wEl = e.target.closest('[data-wall]'),
          fEl = e.target.closest('[data-arch^="furniture:"]');
        if (wEl || fEl) {
          toggleMulti(wEl ? 'walls' : 'furniture', wEl ? wEl.dataset.wall : fEl.dataset.arch.slice('furniture:'.length));
          return;
        }
      }
      const hit = e.target.closest('[data-item]'),
        // a plain click on a selected wall's Move handle counts as a click on the wall (so a double-click there opens it too)
        wall = handle ? { dataset: { wall: ui.selection?.type === 'wall' ? ui.selection.id : '' } } : e.target.closest('[data-wall]'),
        op = e.target.closest('[data-opening]'),
        ar = e.target.closest('[data-arch]');
      if (ar) {
        const [kind, id] = ar.dataset.arch.split(':');
        select({ type: 'arch', kind, id });
      } else if (hit) select({ type: 'item', runId: hit.dataset.run, itemId: hit.dataset.item });
      else if (op) select({ type: 'opening', id: op.dataset.opening });
      else if (wall) {
        // the second click of a double-click on the same wall opens its specification (the first click redraws the plan, so the browser's
        // own dblclick event never fires; its click count still says it was the second click)
        const again = e.detail >= 2 && lastWallClick === wall.dataset.wall;
        lastWallClick = wall.dataset.wall;
        select({ type: 'wall', id: wall.dataset.wall });
        if (again) run('wallSpec');
      } else select(null);
    });
    body.addEventListener('dblclick', (e) => {
      if (ui.draw && ui.panes[key] === 'plan') {
        try {
          finishDraw(false);
        } catch (err) {
          toast(err.message, true);
        }
        return;
      }
      // a double-click on a wall is caught in the click handler (two clicks on the same wall), which opens its specification
    });
    body.addEventListener('contextmenu', (e) => {
      if (ui.panes[key] !== 'plan') return;
      ui.ctxPoint = body._toWorld ? body._toWorld(e.clientX, e.clientY) : null;
      e.preventDefault();
      if (ui.draw) {
        try {
          finishDraw(false);
        } catch (err) {
          toast(err.message, true);
        }
        return;
      }
      const it = e.target.closest('[data-item]'),
        op = e.target.closest('[data-opening]'),
        w = e.target.closest('[data-wall]'),
        fu = e.target.closest('[data-arch^="furniture:"]');
      showContextMenu(
        e,
        it
          ? { type: 'item', runId: it.dataset.run, itemId: it.dataset.item }
          : fu
            ? { type: 'arch', kind: 'furniture', id: fu.dataset.arch.slice('furniture:'.length) }
            : op
              ? { type: 'opening', id: op.dataset.opening }
              : w
                ? { type: 'wall', id: w.dataset.wall }
                : null,
      );
    });
    body.addEventListener(
      'wheel',
      (e) => {
        // the wheel zooms the plan about the pointer (no key needed), as in Chief Architect and other CAD programs
        if (ui.panes[key] === 'plan') {
          e.preventDefault();
          ui.active = key;
          const step = Math.min(3, Math.max(0.2, Math.abs(e.deltaY) / 100));
          zoomPlanAt({ x: e.clientX, y: e.clientY }, Math.pow(1.15, e.deltaY < 0 ? step : -step));
        }
      },
      { passive: false },
    );
    // ---- two fingers on a touch screen: pinch to zoom about the fingers, drag both to move the view. One finger works as a mouse
    // (tap to select, drag an item, drag empty floor to pan); a second finger cancels what the first began and the gesture takes over.
    const touches = new Map();
    let pinch = null,
      pinchFrame = 0;
    const two = () => {
      const [a, b] = [...touches.values()];
      return { a, b };
    };
    body.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType !== 'touch' || ui.panes[key] !== 'plan' || !body._plan) return;
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          // whatever the first finger started (a pan, a drag, a selection box) is cancelled where it stands
          const [firstId, first] = [...touches.entries()][0];
          body.dispatchEvent(
            new PointerEvent('pointercancel', { pointerId: firstId, pointerType: 'touch', clientX: first.x, clientY: first.y, bubbles: true }),
          );
          ui.active = key;
          pinch = two();
          e.stopImmediatePropagation();
          e.preventDefault();
        } else if (touches.size > 2) e.stopImmediatePropagation();
      },
      { capture: true },
    );
    body.addEventListener(
      'pointermove',
      (e) => {
        if (!touches.has(e.pointerId)) return;
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (!pinch || touches.size < 2) return;
        e.stopImmediatePropagation();
        if (pinchFrame) return;
        pinchFrame = requestAnimationFrame(() => {
          pinchFrame = 0;
          if (!pinch || touches.size < 2) return;
          const now = two(),
            st = pinchStep(pinch, now);
          pinch = now;
          if (Math.abs(st.factor - 1) > 1e-3 || Math.hypot(st.dx, st.dy) > 0.5) zoomPlanAt(st.at, st.factor, { x: st.dx, y: st.dy });
        });
      },
      { capture: true },
    );
    const liftTouch = (e) => {
      // the cancel sent above for the first finger is for the other handlers; that finger is still down
      if (!e.isTrusted || !touches.has(e.pointerId)) return;
      touches.delete(e.pointerId);
      if (pinch) {
        e.stopImmediatePropagation();
        // the click a lifted finger makes after a pinch is not a tap on the plan
        body._suppressClick = true;
        setTimeout(() => {
          body._suppressClick = false;
        }, 0);
        if (touches.size < 2) pinch = null;
      }
    };
    body.addEventListener('pointerup', liftTouch, { capture: true });
    body.addEventListener('pointercancel', liftTouch, { capture: true });
    // ---- drag a cabinet along its wall, or onto another wall
    let drag = null,
      odrag = null,
      fdrag = null,
      wdrag = null;
    // ---- pan: drag with the middle button (or the wheel pressed), with Space held, or on empty floor; the plan moves under the pointer
    let pan = null;
    const startPan = (e) => {
      pan = { x: e.clientX, y: e.clientY, x0: ui.pan.x, y0: ui.pan.y, moved: false, pointerId: e.pointerId, svg: body.querySelector('svg') };
      body.setPointerCapture?.(e.pointerId);
    };
    body.addEventListener('pointerdown', (e) => {
      if (ui.panes[key] !== 'plan' || !body._plan) return;
      if (e.button === 1 || (e.button === 0 && spaceDown)) {
        e.preventDefault();
        startPan(e);
      }
    });
    body.addEventListener('pointermove', (e) => {
      if (!pan) return;
      const dx = e.clientX - pan.x,
        dy = e.clientY - pan.y;
      if (!pan.moved && Math.hypot(dx, dy) < 4) return;
      pan.moved = true;
      body.classList.add('panning');
      // move the drawing under the pointer now; the plan is redrawn (grid and all) when the button comes up
      if (pan.svg) for (const g of pan.svg.children) g.setAttribute('transform', `translate(${dx} ${dy})`);
    });
    const endPan = (e) => {
      if (!pan) return;
      const p0 = pan;
      pan = null;
      body.classList.remove('panning');
      body.releasePointerCapture?.(p0.pointerId);
      if (!p0.moved) return;
      body._suppressClick = true;
      setTimeout(() => {
        body._suppressClick = false;
      }, 0);
      ui.frame = ui.frame ?? body._plan?.frame ?? null;
      ui.pan = { x: p0.x0 + e.clientX - p0.x, y: p0.y0 + e.clientY - p0.y };
      render();
    };
    body.addEventListener('pointerup', endPan);
    body.addEventListener('pointercancel', endPan);
    // ---- selection box (Shift + drag on empty floor)
    let boxSel = null;
    const startBox = (e) => {
      const svg = body.querySelector('svg'),
        r = svg.getBoundingClientRect();
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('class', 'select-box');
      svg.append(rect);
      boxSel = { p0: body._toWorld(e.clientX, e.clientY), sx: e.clientX - r.left, sy: e.clientY - r.top, r, rect, pointerId: e.pointerId, moved: false };
      body.setPointerCapture?.(e.pointerId);
    };
    body.addEventListener('pointermove', (e) => {
      if (!boxSel) return;
      const x = e.clientX - boxSel.r.left,
        y = e.clientY - boxSel.r.top;
      if (!boxSel.moved && Math.hypot(x - boxSel.sx, y - boxSel.sy) < 4) return;
      boxSel.moved = true;
      Object.entries({ x: Math.min(x, boxSel.sx), y: Math.min(y, boxSel.sy), width: Math.abs(x - boxSel.sx), height: Math.abs(y - boxSel.sy) }).forEach(
        ([k, v]) => boxSel.rect.setAttribute(k, String(v)),
      );
    });
    const endBox = (e) => {
      if (!boxSel) return;
      const b = boxSel;
      boxSel = null;
      body.releasePointerCapture?.(b.pointerId);
      b.rect.remove();
      if (!b.moved || e.type === 'pointercancel') return;
      body._suppressClick = true;
      setTimeout(() => {
        body._suppressClick = false;
      }, 0);
      selectInBox(body, b.p0, body._toWorld(e.clientX, e.clientY));
    };
    body.addEventListener('pointerup', endBox);
    body.addEventListener('pointercancel', endBox);
    // stop the browser's own middle-click auto-scroll, which would swallow the next click
    body.addEventListener('mousedown', (e) => {
      if (e.button === 1 && ui.panes[key] === 'plan') e.preventDefault();
    });
    // a middle double-click fits the drawing in the pane
    body.addEventListener('auxclick', (e) => {
      if (e.button === 1 && e.detail === 2 && ui.panes[key] === 'plan') run('zoomFit');
    });
    body.addEventListener('pointerdown', (e) => {
      if (pan || ui.draw || ui.pickWall || ui.placing || e.button !== 0 || ui.panes[key] !== 'plan' || !body._toWorld) return;
      const hHit = e.target.closest('[data-handle]');
      if (hHit && ui.selection?.type === 'wall') {
        const w = app.view.project.walls[ui.selection.id];
        if (!w) return;
        wdrag = {
          mode: hHit.dataset.handle,
          wall: structuredClone(w),
          p0: body._toWorld(e.clientX, e.clientY),
          x: e.clientX,
          y: e.clientY,
          moved: false,
          pointerId: e.pointerId,
          r: null,
        };
        e.preventDefault();
        return;
      }
      const fHit = e.target.closest('[data-arch^="furniture:"], [data-arch^="play:"], [data-arch^="islands:"]');
      if (fHit) {
        // a furniture piece, play equipment or a kitchen island: drag it anywhere on the plan in 3 in steps
        const [fkind, id] = fHit.dataset.arch.split(':'),
          f = app.view.arch[fkind].find((x) => x.piece.id === id);
        if (!f) return;
        fdrag = {
          kind: fkind,
          id,
          el: fHit,
          p0: body._toWorld(e.clientX, e.clientY),
          x0: f.piece.x,
          y0: f.piece.y,
          x: e.clientX,
          y: e.clientY,
          to: null,
          moved: false,
          pointerId: e.pointerId,
        };
        return;
      }
      const opHit = e.target.closest('[data-opening]');
      if (opHit) {
        // a door or window: slide it along its wall
        const op = app.view.project.openings[opHit.dataset.opening],
          w = op && app.view.project.walls[op.wallId];
        if (!w) return;
        const L = wallLength(w),
          p = body._toWorld(e.clientX, e.clientY);
        odrag = {
          id: op.id,
          w,
          L,
          dir: { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L },
          width: op.width,
          offset0: op.offset,
          offset: op.offset,
          grab: ((p.x - w.start.x) * (w.end.x - w.start.x) + (p.y - w.start.y) * (w.end.y - w.start.y)) / L - op.offset,
          x: e.clientX,
          y: e.clientY,
          moved: false,
          pointerId: e.pointerId,
        };
        return;
      }
      const hit = e.target.closest('[data-item]');
      if (!hit) {
        // empty floor: drag to pan (a plain click still clears the selection)
        if (!e.target.closest('[data-wall], [data-arch], [data-opening], [data-photo], [data-handle], [data-tempdim], .levelchip, input, button, select')) {
          // Shift + drag on empty floor draws a selection box; a plain drag moves the view
          if (e.shiftKey) startBox(e);
          else startPan(e);
        }
        return;
      }
      const run0 = runById(hit.dataset.run),
        item = run0?.items.find((i) => i.id === hit.dataset.item);
      if (!item) return;
      const n = nearestRun([run0], body._toWorld(e.clientX, e.clientY));
      drag = { runId: run0.id, itemId: item.id, x: e.clientX, y: e.clientY, grab: n.u - item.u, moved: false, state: null, pointerId: e.pointerId };
    });
    const openingMove = (e) => {
      const d = odrag;
      if (!d) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
        d.moved = true;
        body.setPointerCapture?.(d.pointerId);
      }
      const p = body._toWorld(e.clientX, e.clientY),
        u = (p.x - d.w.start.x) * d.dir.x + (p.y - d.w.start.y) * d.dir.y - d.grab;
      d.offset = Math.min(Math.max(Math.round(u * 4) / 4, 0), d.L - d.width); // quarter-foot steps (3 in), kept on the wall
      const el = body.querySelector(`[data-opening="${d.id}"]`);
      if (el) {
        const a = body._plan.toScreen(d.w.start),
          b = body._plan.toScreen({ x: d.w.start.x + d.dir.x * (d.offset - d.offset0), y: d.w.start.y + d.dir.y * (d.offset - d.offset0) });
        el.setAttribute('transform', `translate(${(b.x - a.x).toFixed(2)} ${(b.y - a.y).toFixed(2)})`);
      }
      $('st-cursor').textContent = `${d.offset.toFixed(2)}' from the wall start`;
    };
    const furnMove = (e) => {
      const d = fdrag;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
        d.moved = true;
        body.setPointerCapture?.(d.pointerId);
      }
      const p = body._toWorld(e.clientX, e.clientY),
        snap = (v) => Math.round(v * 4) / 4;
      d.to = { x: snap(d.x0 + p.x - d.p0.x), y: snap(d.y0 + p.y - d.p0.y) };
      const a = body._plan.toScreen({ x: d.x0, y: d.y0 }),
        b = body._plan.toScreen(d.to);
      const tr = `translate(${(b.x - a.x).toFixed(2)} ${(b.y - a.y).toFixed(2)})`;
      d.el.setAttribute('transform', tr);
      d.el.nextElementSibling?.classList.contains('furn-front') && d.el.nextElementSibling.setAttribute('transform', tr);
      $('st-cursor').textContent = `Moving to ${fmt(d.to.x)}, ${fmt(d.to.y)}`;
    };
    const wallMove = (e) => {
      const d = wdrag;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return;
        d.moved = true;
        body.setPointerCapture?.(d.pointerId);
      }
      d.r = wallHandleDrag(d, body._toWorld(e.clientX, e.clientY), e.shiftKey);
      const line = body.querySelector('.wall-preview'),
        label = body.querySelector('.wall-preview-label');
      if (line) {
        const a = body._plan.toScreen(d.r.start),
          b = body._plan.toScreen(d.r.end);
        Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, visibility: 'visible' }).forEach(([k, v]) => line.setAttribute(k, String(v)));
        if (label) {
          label.setAttribute('x', String((a.x + b.x) / 2));
          label.setAttribute('y', String((a.y + b.y) / 2 - 12));
          label.setAttribute('visibility', 'visible');
          label.textContent = d.r.text;
        }
      }
      $('st-cursor').textContent = d.r.text;
    };
    const dragMove = (e) => {
      if (wdrag) return wallMove(e);
      if (fdrag) return furnMove(e);
      if (odrag) return openingMove(e);
      const d = drag;
      if (!d) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
        d.moved = true;
        ui.selection = { type: 'item', runId: d.runId, itemId: d.itemId };
        render();
        body.setPointerCapture?.(d.pointerId);
      }
      const src = runById(d.runId),
        item = src?.items.find((i) => i.id === d.itemId);
      if (!item) return;
      const tgt = chooseTarget(app.view.runs, d.runId, body._toWorld(e.clientX, e.clientY)),
        toRun = runById(tgt.runId);
      const s = snapMove(toRun, item, tgt.runId === d.runId ? tgt.u - d.grab : tgt.u - item.width / 2, { obstacles: crossRunObstacles(toRun, app.view.runs) });
      d.state = { runId: tgt.runId, ...s };
      const el = body.querySelector(`[data-item="${d.itemId}"]`),
        label = body.querySelector(`[data-label-for="${d.itemId}"]`);
      if (el) {
        el.setAttribute(
          'points',
          cabinetPolygon(toRun, item, s.u)
            .map((q) => {
              const t = body._plan.toScreen(q);
              return `${t.x.toFixed(2)},${t.y.toFixed(2)}`;
            })
            .join(' '),
        );
        el.classList.add('dragging');
        el.classList.toggle('invalid', !s.valid);
      }
      if (label) label.style.visibility = 'hidden';
      $('st-cursor').textContent = s.valid
        ? `${fmtIn(s.u)} from the left${s.snap !== 'none' ? ` \u00b7 snapped to ${s.snap}` : ''}`
        : `Cannot drop here: ${s.reason}`;
    };
    const dragEnd = (e) => {
      if (wdrag) {
        const d = wdrag;
        wdrag = null;
        if (!d.moved) return;
        body._suppressClick = true;
        setTimeout(() => {
          body._suppressClick = false;
        }, 0);
        body.releasePointerCapture?.(d.pointerId);
        if (e.type === 'pointercancel' || !d.r) return render();
        if (d.mode === 'move') {
          if (Math.abs(d.r.dist) < 1e-9) return render();
          run2(() => app.moveWall(d.wall.id, d.r.dist, { along: 'left' }));
        } else run2(() => app.moveWallEnd(d.wall.id, d.mode, d.r.to, { keepSquare: ui.snaps.square !== false }));
        ui.selection = { type: 'wall', id: d.wall.id };
        return render();
      }
      if (fdrag) {
        const d = fdrag;
        fdrag = null;
        if (!d.moved) return;
        body._suppressClick = true;
        setTimeout(() => {
          body._suppressClick = false;
        }, 0);
        body.releasePointerCapture?.(d.pointerId);
        if (e.type === 'pointercancel' || !d.to || (d.to.x === d.x0 && d.to.y === d.y0)) return render();
        ui.selection = { type: 'arch', kind: d.kind, id: d.id };
        run2(() => app.updateArch(d.kind, d.id, d.to));
        return render();
      }
      if (odrag) {
        const o = odrag;
        odrag = null;
        if (!o.moved) return;
        body._suppressClick = true;
        setTimeout(() => {
          body._suppressClick = false;
        }, 0);
        body.releasePointerCapture?.(o.pointerId);
        if (e.type === 'pointercancel' || Math.abs(o.offset - o.offset0) < 1e-9) return render();
        try {
          app.moveOpening(o.id, o.offset);
        } catch (err) {
          toast(err.message, true);
          render();
        }
        return;
      }
      const d = drag;
      drag = null;
      if (!d?.moved) return;
      body._suppressClick = true;
      setTimeout(() => {
        body._suppressClick = false;
      }, 0);
      body.releasePointerCapture?.(d.pointerId);
      const st = d.state,
        item = runById(d.runId)?.items.find((i) => i.id === d.itemId);
      if (e.type === 'pointercancel' || !st || !item) return render();
      if (!st.valid) {
        toast(`Cannot drop there: ${st.reason}`, true);
        return render();
      }
      if (st.runId === d.runId && Math.abs(st.u - item.u) < 1e-9) return render();
      try {
        const id = app.moveTo(d.runId, d.itemId, st.runId, st.u);
        ui.selection = { type: 'item', runId: st.runId, itemId: id };
        render();
      } catch (err) {
        toast(err.message, true);
        render();
      }
    };
    body.addEventListener('pointerup', dragEnd);
    body.addEventListener('pointercancel', dragEnd);
    body.addEventListener('pointermove', (e) => {
      if (drag || odrag || fdrag || wdrag) return dragMove(e);
      if (ui.draw && ui.panes[key] === 'plan' && body._toWorld) {
        ui.draw.pointer = body._toWorld(e.clientX, e.clientY);
        refreshPreview(!e.shiftKey);
        updateOverlay(body);
        const pv = ui.draw.preview;
        $('st-cursor').textContent = pv?.length
          ? `${formatLength(pv.length, ui.units)} at ${Math.round(pv.angleDeg)}\u00b0`
          : `${fmt(pv?.end.x ?? 0)}, ${fmt(pv?.end.y ?? 0)}`;
        return;
      }
      if (ui.panes[key] === 'plan' && body._toWorld) {
        const p = body._toWorld(e.clientX, e.clientY);
        $('st-cursor').textContent = `${fmt(p.x)}, ${fmt(p.y)}`;
      }
    });
    body.addEventListener('dragover', (e) => {
      if (ui.panes[key] === 'plan') {
        e.preventDefault();
        body.classList.add('drop');
      }
    });
    body.addEventListener('dragleave', () => body.classList.remove('drop'));
    body.addEventListener('drop', (e) => {
      e.preventDefault();
      body.classList.remove('drop');
      const furn = e.dataTransfer.getData('application/x-furniture') || (/^furniture:(\w+)$/.exec(e.dataTransfer.getData('text/plain')) ?? [])[1];
      if (furn && body._toWorld) return run2(() => placeFurniture(furn, body._toWorld(e.clientX, e.clientY)));
      const sku = e.dataTransfer.getData('text/plain');
      if (!sku || !findProduct(catalog, sku) || !body._toWorld) return;
      try {
        const n = nearestRun(app.view.runs, body._toWorld(e.clientX, e.clientY));
        if (!n || n.distance > 4) throw new Error('Drop the item next to a wall.');
        const prod = findProduct(catalog, sku),
          cfg = defaultConfig(catalog, sku),
          run0 = runById(n.runId);
        if (prod.corner) {
          // corner cabinets go into the nearer end of the wall, if that end is an inside corner
          app.placeCorner(n.runId, sku, autoHand({ sku, ...cfg }), n.u < run0.lengthIn / 2 ? 'start' : 'end');
        } else {
          const bottom = productBottom(prod),
            item = { id: '(new)', width: cfg.width, depth: cfg.depth, bottom, top: bottom + cfg.height };
          const snap = snapMove(run0, item, n.u - cfg.width / 2, { obstacles: crossRunObstacles(run0, app.view.runs) });
          if (!snap.valid) throw new Error(`Cannot drop there: ${snap.reason}`);
          app.place(n.runId, sku, cfg, snap.u);
        }
        const placed = runById(n.runId).items.reduce((a, c) => (Number(c.id.split('-').pop()) > Number(a.id.split('-').pop()) ? c : a));
        ui.selection = { type: 'item', runId: n.runId, itemId: placed.id };
        render();
      } catch (err) {
        toast(err.message, true);
      }
    });
  }
  $('catalog-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = addUserCatalog(localStorage, await f.text());
      safe(() => localStorage.setItem('designapp.catalog', r.id));
      location.href = new URL(location.pathname, location.href).href;
    } catch (err) {
      const list = err.problems?.length
        ? h(
            'ul',
            {},
            ...err.problems.slice(0, 20).map((p) => h('li', {}, p)),
            err.problems.length > 20 ? h('li', { class: 'muted' }, `and ${err.problems.length - 20} more`) : null,
          )
        : null;
      showInfo(`Could not import ${f.name}`, h('div', {}, h('p', {}, err.message), list));
    }
  });
  $('play-catalog-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = parsePlayCatalog(await f.text());
      if (!r.products.length) throw new Error(`No usable rows in ${f.name}${r.problems.length ? `: ${r.problems[0]}` : ''}`);
      app.importPlayCatalog(r.products);
      render();
      if (r.problems.length)
        showInfo(
          `Imported ${r.products.length} products; ${r.problems.length} rows skipped`,
          h('ul', {}, ...r.problems.slice(0, 20).map((t) => h('li', {}, t))),
        );
      else toast(`Imported ${r.products.length} playground products from ${f.name}. Play equipment lists them first.`);
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('opening-catalog-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = parseOpeningCatalog(await f.text());
      if (!r.types.length) throw new Error(`No usable rows in ${f.name}${r.skipped.length ? `: ${r.skipped[0].reason} (line ${r.skipped[0].line})` : ''}`);
      app.importOpeningTypes(r.types);
      render();
      if (r.skipped.length)
        showInfo(
          `Imported ${r.types.length} types; ${r.skipped.length} rows skipped`,
          h(
            'ul',
            {},
            ...r.skipped.slice(0, 20).map((s) => h('li', {}, `Line ${s.line}: ${s.reason}`)),
            r.skipped.length > 20 ? h('li', { class: 'muted' }, `and ${r.skipped.length - 20} more`) : null,
          ),
        );
      else toast(`Imported ${r.types.length} door and window types from ${f.name}. Add door and Add window list them under the maker and series.`);
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('dxf-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      await archUi.readDxf(f);
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('ifc-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      await archUi.readIfc(f);
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('survey-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      await archUi.readSurvey(f);
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('photo-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const p = await readPhoto(f);
      app.addReference(p);
      toast(`Added ${f.name}. Set its scale (Room > Photo > Set scale), then draw walls over it.`);
    } catch (err) {
      toast(`Could not add the photo: ${err.message}`, true);
    }
  });
  $('file-open').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      app.load(await f.text());
      ui.selection = null;
      toast(`Opened ${f.name}`);
    } catch (err) {
      toast(`Could not open file: ${err.message}`, true);
    }
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ') spaceDown = false;
  });
  window.addEventListener('blur', () => {
    spaceDown = false;
  });
  setupSnaps();
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName),
      mod = e.ctrlKey || e.metaKey;
    if (e.key === ' ' && !typing && !e.target.closest?.('button, [role=tab]')) {
      // Space held: a left drag pans the plan
      spaceDown = true;
      e.preventDefault();
      return;
    }
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      run(e.shiftKey ? 'redo' : 'undo');
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      run('redo');
    } else if (mod && !typing && e.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
      e.preventDefault();
      run('copySel');
    } else if (mod && !typing && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      run('pasteSel');
    } else if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      run('save');
    } else if (ui.pickWall && e.key === 'Escape') {
      ui.pickWall = null;
      render();
      toast('Cancelled.');
    } else if (
      ['hardscape', 'beds', 'fences', 'water', 'irrPipes', 'swales', 'drainRuns', 'earthAreas', 'plumbRuns', 'ducts', 'soffits', 'walks', 'markups'].includes(
        ui.placing?.kind,
      ) &&
      e.key === 'Enter'
    ) {
      e.preventDefault();
      archUi.finishPlacing();
    } else if (ui.placing && e.key === 'Escape') {
      e.preventDefault();
      ui.placing = null;
      toast('Left where it is');
    } else if (ui.calib && e.key === 'Escape') {
      e.preventDefault();
      ui.calib = null;
      toast('Stopped setting the photo scale');
      render();
    } else if (ui.draw && e.key === 'Escape') {
      e.preventDefault();
      if (ui.draw.points.length) {
        ui.draw.points = [];
        ui.draw.preview = null;
        render();
      } else toggleDraw();
    } else if (ui.draw && e.key === 'Backspace' && !typing) {
      e.preventDefault();
      ui.draw.points.pop();
      refreshPreview();
      render();
    } else if (ui.draw && e.key === 'Enter' && !typing) {
      try {
        finishDraw(false);
      } catch (err) {
        toast(err.message, true);
      }
    } else if (ui.draw && !typing && !mod && /^[0-9'"./-]$/.test(e.key)) {
      $('draw-len')?.focus();
    } else if (!typing && !mod && e.key === '?') {
      e.preventDefault();
      run('shortcuts');
    } else if (
      !typing &&
      !mod &&
      (e.key === 'r' || e.key === 'R') &&
      ui.selection?.type === 'arch' &&
      (ui.selection.kind === 'furniture' || ui.selection.kind === 'play')
    ) {
      // turn the selected furniture piece or play equipment a quarter turn (Shift+R the other way) about the middle of its footprint, so it stays where it is
      e.preventDefault();
      const kind = ui.selection.kind,
        f = app.view.arch[kind].find((x) => x.piece.id === ui.selection.id);
      if (f) {
        const pc = f.piece,
          step = e.shiftKey ? -90 : 90,
          rot = (pc.rotation + step + 360) % 360,
          w = kind === 'play' ? pc.w : inchesToFeet(f.bounds.w),
          d = kind === 'play' ? pc.d : inchesToFeet(f.bounds.d),
          ctr = (r) => {
            const c = Math.cos((r * Math.PI) / 180),
              s2 = Math.sin((r * Math.PI) / 180);
            return { x: (w / 2) * c - (d / 2) * s2, y: (w / 2) * s2 + (d / 2) * c };
          },
          a0 = ctr(pc.rotation),
          a1 = ctr(rot);
        run2(() =>
          app.updateArch(kind, pc.id, {
            rotation: rot,
            x: Math.round((pc.x + a0.x - a1.x) * 1000) / 1000,
            y: Math.round((pc.y + a0.y - a1.y) * 1000) / 1000,
          }),
        );
      }
    } else if (!typing && !mod && (e.key === 'm' || e.key === 'M') && measureTargets().length) {
      e.preventDefault();
      run('keepMeasure');
    } else if (!typing && (e.key === 'Delete' || e.key === 'Backspace') && flags().canDelete) {
      e.preventDefault();
      run('delete');
    } else if (e.key === 'Escape') {
      if (!$('ctx').hidden) hideContextMenu();
      else if (!typing) select(null);
    }
  });
}

function start() {
  app = createApp({ catalog });
  app.subscribe(render);
  if (typeof window !== 'undefined') window.__app = app; // the test and debugging hook follows File > New
  ui.selection = null;
  render();
}

// A catalog by id; a composed one ("mixed") is built from two others so one project can hold both.
const fetchCatalog = async (entry) => importCatalog(await (await fetch(new URL(`../data/${entry.file}`, import.meta.url))).text());
async function loadCatalog(id) {
  const entry = CATALOGS.find((c) => c.id === id);
  if (entry.user) return importCatalog(readUserCatalog(localStorage, id));
  if (!entry.compose) return fetchCatalog(entry);
  const [a, b] = await Promise.all(entry.compose.map((cid) => fetchCatalog(CATALOGS.find((c) => c.id === cid))));
  return composeCatalogs(a, b, { id, name: entry.name });
}
async function boot() {
  CATALOGS.push(...safe(() => listUserCatalogs(localStorage), []).map((c) => ({ id: c.id, label: `${c.label} (imported)`, user: true })));
  const wanted = new URLSearchParams(location.search).get('catalog') ?? safe(() => localStorage.getItem('designapp.catalog'));
  // the desktop app starts on the real catalogs (KraftMaid and shop-built together); the browser keeps the priced sample for trying things out
  // a hosted copy (https: the iPad or another device) is for real work too, so it also starts on the real catalogs
  const hosted = !host && location.protocol === 'https:';
  catalogId = CATALOGS.some((c) => c.id === wanted) ? wanted : host || hosted ? 'mixed' : 'sample';
  safe(() => localStorage.setItem('designapp.catalog', catalogId));
  catalog = await loadCatalog(catalogId);
  try {
    ({ createViewport } = await import('./viewport3d.js'));
  } catch (e) {
    console.warn('3D unavailable', e);
  }
  Object.assign(ui, sanitizeLayout(safe(() => JSON.parse(localStorage.getItem(LAYOUT_KEY)), null)));
  // on a narrow screen (an iPad held upright) the catalog and properties slide over the plan, so they start closed
  if (window.matchMedia?.('(max-width: 900px)').matches) {
    ui.catalogOpen = false;
    ui.sideOpen = false;
  }
  applyLtab();
  bind();
  app = createApp({ catalog });
  // the newest autosave that loads; an interrupted or damaged one falls back to the last good copy
  const saved = safe(
    () =>
      readSafe(localStorage, autosaveKey(), {
        validate: (t) => {
          createApp({ catalog }).load(t);
          return true;
        },
      }),
    null,
  );
  if (saved) {
    safe(() => app.load(saved.text));
    if (saved.recovered) setTimeout(() => toast('The last autosave was damaged; opened the one before it.', true), 400);
  }
  app.subscribe(render);
  render();
  let t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(render, 120);
  });
  host?.onCommand?.((cmd, arg) => {
    if (cmd === 'openRecent') host.openRecent(arg).then(adopt);
    else run(cmd);
  });
  // installed on an iPad or another device (a hosted https copy): keep the app working offline, and ask the browser to keep this
  // device's projects (Safari can otherwise clear a website's storage after weeks without a visit; a Home Screen app is kept)
  if (hosted) {
    navigator.serviceWorker?.register('sw.js').catch((e) => console.warn('offline copy not available', e));
    navigator.storage?.persist?.().catch(() => {});
  }
  window.__app = app;
  // open the ribbon tab that holds a command when it is not on screen (used by the browser checks; a command search could use it too)
  window.__openTabFor = (id) => {
    if (document.querySelector(`#ribbon [data-cmd="${id}"], #quick [data-cmd="${id}"]`)) return;
    const t = tabOf(id);
    if (t) {
      ui.tab = t;
      render();
    }
  };
  window.__ui = ui; // for tests and debugging
  window.__select = (s) => select(s);
}
boot().catch((e) => {
  document.body.prepend(h('pre', { style: 'color:#b42318;padding:12px' }, `Failed to start: ${e.message}`));
  console.error(e);
});
