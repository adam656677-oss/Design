// UI wiring: ribbon, catalog panel, work area panes, properties and lists. All design logic lives in store.js and src/.
import { createApp } from './store.js';
import { planView, PLAN_VIEWS, cabinetPolygon } from './planView.js';
import { wallLength } from '../src/core/geometry.js';
import { previewSegment, pointAlong, closesLoop, segmentsFromPoints, overlaySvg } from './wallTool.js';
import { snapMove, chooseTarget } from './dragMove.js';
import { crossRunObstacles } from '../src/cabinets/crossrun.js';
import { productBottom } from '../src/cabinets/run.js';
import { renderShell, findCommands, ICONS, COMMANDS } from './shell.js';
import { askForm, showInfo, toast } from './dialogs.js';
import { dimValues, defaultConfig, groupProducts, formatMoney } from './catalogUi.js';
import { importCatalog, configureProduct, findProduct } from '../src/catalog/catalog.js';
import { elevationSvg, fmtIn } from '../src/cabinets/elevation.js';
import { toCsv, CABINET_COLUMNS } from '../src/cabinets/schedule.js';
import { cutListRows, CUT_LIST_COLUMNS, isShopItem, effectiveDesign, shopInput, frontLayout, describeDesign, DESIGN_LIMITS } from '../src/cabinets/shopCutList.js';
import { frontSketch } from './frontView.js';
import { cutOutRange } from '../src/cabinets/applianceCheck.js';
import { buildSheets } from './sheets.js';
import { writeSafe, readSafe } from '../src/core/safeSave.js';
import { planSvg, planToDxf } from './planExport.js';
import { exportIfc } from '../src/export/ifc.js';
import { buildTakeoff, takeoffCsv } from '../src/arch/takeoff.js';
import { PAPERS, SCALES, TEXT_SIZES, DIM_TICKS, DIM_FORMATS } from '../src/arch/annotations.js';
import { sunPosition } from '../src/core/sun.js';
import { SHORTCUTS, sanitizeLayout, pickLayout } from './shortcuts.js';
import { addUserCatalog, listUserCatalogs, readUserCatalog, removeUserCatalog } from './userCatalogs.js';
import { extraLines, quoteTotals } from '../src/cabinets/quoteLines.js';
import { REFERENCE_LIMITS } from '../src/core/references.js';
import { composeCatalogs } from '../src/catalog/compose.js';
import { createArchUi } from './archUi.js';
import { exteriorElevation, buildingSection, defaultSections, FACES } from '../src/arch/houseViews.js';
import { houseSvg } from './houseSvg.js';
import { traceWalls, grayFromRgba, segmentsToWalls, splitAtJunctions } from '../src/core/planTrace.js';
import { imageToPlan } from '../src/core/references.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { nearestRun } from '../src/cabinets/link.js';
import { parseLength, formatLength } from '../src/core/units.js';
import { feetToInches, inchesToFeet } from '../src/core/scale.js';
import { OPENING_PRESETS } from '../src/core/openings.js';
import { openingType, openingTypesFor, DEFAULT_TYPE, CASINGS } from '../src/core/openingLibrary.js';
import { parseOpeningCatalog, OPENING_CATALOG_TEMPLATE } from '../src/core/openingCatalog.js';

const $ = (id) => document.getElementById(id);
const AUTOSAVE = 'designapp.autosave.v1';
// Catalogs the app can load. The choice is remembered; each catalog has its own autosave because a project's cabinets belong to one catalog.
const CATALOGS = [
  { id: 'sample', file: 'sample-catalog.json', label: 'Sample (invented test data)' },
  { id: 'kraftmaid', file: 'kraftmaid-2022-23-slice.json', label: 'KraftMaid 2022-23 Spec Book (corner slice, no prices)' },
  { id: 'shop', file: 'shop-catalog.json', label: 'Shop-built cabinets (custom, with cut list)' },
  { id: 'mixed', compose: ['kraftmaid', 'shop'], name: 'KraftMaid Spec Book + shop-built', label: 'KraftMaid + shop-built (one project)' },
];
let catalogId = 'sample';
const LAYOUT_KEY = 'designapp.layout.v1';
const autosaveKey = () => `${AUTOSAVE}.${catalogId}`;
let autosaveFailed = false;
const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };

// Small DOM builder: text goes in as text, never as HTML.
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

const host = typeof window !== 'undefined' ? window.designHost ?? null : null;
function adopt(opened) {
  if (!opened) return;
  try { app.load(opened.text); ui.selection = null; ui.file = { path: opened.path, name: opened.name }; toast(opened.recovered ? `Opened the backup of ${opened.name}: the file itself was damaged` : `Opened ${opened.name}`, !!opened.recovered); }
  catch (err) { toast(`Could not open ${opened.name}: ${err.message}`, true); }
}
async function saveToHost(existing) {
  const saved = await host.save({ text: app.save(), name: fileName('design.json'), path: existing ?? undefined });
  if (saved) { ui.file = saved; toast(`Saved ${saved.name}`); }
}
const ui = { explode: 0, look: { on: false, azimuth: 225, elevation: 45, latitude: 40, month: 6, day: 21, hour: 15 }, face: 'south', sectionId: null, tab: null, flyout: null, simple: false, theme: 'auto', layout: 'split', panes: { a: 'plan', b: 'elevation' }, active: 'a', units: 'imperial',
  catalogOpen: true, sideOpen: true, paletteOpen: true, layers: null, dockW: 330, selection: null, product: null, config: null, search: '', elevationRun: null, placeRun: '', placeOffset: '',
  ltab: 'catalog', planView: 'all', grid: true, zoom: 1, draw: null };
// Every plan layer that can be shown or hidden on its own (the presets in PLAN_VIEWS are sets of these).
const LAYERS = [['dims', 'Dimensions'], ['openings', 'Doors and windows'], ['cabinets', 'Cabinets'], ['tops', 'Countertops'], ['trim', 'Trim'], ['furniture', 'Furniture'], ['stairs', 'Stairs and railings'], ['roofs', 'Roofs'], ['framing', 'Floor framing'], ['wallFraming', 'Wall framing'], ['foundation', 'Foundation'], ['decks', 'Decks'], ['retaining', 'Retaining walls'], ['site', 'Site'], ['sections', 'Section lines'], ['annotations', 'Notes and dimensions'], ['photo', 'Photo']];
const planShow = () => (ui.planView === 'custom' && ui.layers ? ui.layers : (PLAN_VIEWS[ui.planView] ?? PLAN_VIEWS.all).show);
const VIEW_KINDS = [['plan', 'Floor plan'], ['elevation', 'Cabinet elevation'], ['exterior', 'House elevation'], ['section', 'Section'], ['3d', '3D']];
let app, catalog;
const money = (cents) => (catalog.priced === false ? '\u2014' : formatMoney(cents, catalog.currency));
const viewports = {}; // pane key -> viewport
let createViewport = null;

// ---------- selection helpers ----------
const runById = (id) => app.view.runs.find((r) => r.id === id);
const itemOf = (sel) => { const r = sel?.type === 'item' && runById(sel.runId); return r ? { run: r, item: r.items.find((i) => i.id === sel.itemId) } : null; };
const runForSelection = () => {
  const s = ui.selection;
  if (s?.type === 'item') return runById(s.runId);
  if (s?.type === 'wall') return app.view.runs.find((r) => r.wallId === s.id);
  return null;
};
const targetRun = () => runForSelection() ?? app.view.runs[0] ?? null;
const validSelection = () => {
  const s = ui.selection; if (!s) return;
  const ok = s.type === 'item' ? itemOf(s)?.item : s.type === 'wall' ? app.view.project.walls[s.id] : s.type === 'arch' ? (s.kind === 'site' ? app.arch.site.points.length : app.arch[s.kind]?.[s.id]) : app.view.project.openings[s.id];
  if (!ok) ui.selection = null;
};
const fmt = (feet) => formatLength(feet, ui.units);

// ---------- commands ----------
const download = (name, data, type) => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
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
const parseSigned = (text) => { const t = String(text).trim(); return t.startsWith('-') ? -parseLength(t.slice(1).trim(), ui.units) : parseLength(t.replace(/^\+/, ''), ui.units); };
async function cmdMoveWall() {
  const w = app.view.project.walls[ui.selection?.id]; if (!w) return;
  const r = await askForm('Move wall', [feetField('Distance', "1'", 'Positive moves the wall toward the room, negative away from it. Walls joined at its ends follow.')], { ok: 'Move' });
  if (r) app.moveWall(w.id, parseSigned(r.Distance));
}
async function cmdWallLength() {
  const w = app.view.project.walls[ui.selection?.id]; if (!w) return;
  const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  const r = await askForm('Wall length', [feetField('Length', formatLength(len), 'The far end of the wall moves.'),
    { name: 'Corners', label: 'Corners', type: 'select', value: 'square', options: [['square', 'Keep square (neighbour slides)'], ['corner', 'Only move the shared corner']] }], { ok: 'Apply' });
  if (r) app.resizeWall(w.id, parseLength(r.Length), { square: r.Corners === 'square' });
}
async function cmdOpening(kind) {
  const w = app.view.project.walls[ui.selection?.id];
  if (!w) { if (!Object.keys(app.view.project.walls).length) return toast('Draw a room first.', true); ui.pickWall = kind === 'door' ? 'addDoor' : 'addWindow'; if (ui.panes[ui.active] !== 'plan') ui.panes[ui.active] = 'plan'; render(); toast(`Click the wall the ${kind} goes in. Esc stops.`); return; }
  const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  const types = openingTypesFor(kind), groups = [...new Set(types.map((x) => x.group ?? ''))];
  const r = await askForm(`Add ${kind}`, [
    { name: 'type', label: 'Type', type: 'select', value: DEFAULT_TYPE[kind], options: types.map((x) => [x.id, `${x.group ? `${x.group}: ` : ''}${x.name}`]), hint: groups.length > 1 ? 'The opening takes the type\'s size; change it afterwards in Properties' : '' },
    feetField('Offset', '', 'Distance from the start of the wall to the left edge. Leave blank to centre it'),
  ], { ok: 'Add' });
  if (!r) return;
  const t = openingType(r.type), off = String(r.Offset ?? '').trim() ? parseLength(r.Offset) : Math.max(0, (len - t.width) / 2);
  app.addOpening(w.id, kind, off, undefined, undefined, undefined, r.type);
}
function cmdAddItem() {
  const run = runById(ui.placeRun) ?? targetRun();
  if (!ui.product) return toast('Pick an item in the catalog first.', true);
  if (!run) return toast('Draw a room first (Room > New room).', true);
  const corner = !!findProduct(catalog, ui.config.sku)?.corner;
  const at = String(ui.placeOffset ?? '').trim(), wallNo = app.view.runs.indexOf(run) + 1;
  if (corner) app.placeCorner(run.id, ui.config.sku, autoHand(ui.config), at === 'end' || at === 'start' ? at : undefined);
  else app.place(run.id, ui.config.sku, ui.config, at ? feetToInches(parseLength(at, ui.units)) : undefined);
  ui.placeArmed = false; render();
  toast(`Added ${ui.config.sku} ${corner ? 'in the corner of' : at ? `at ${at} on` : 'to'} wall ${wallNo}`);
}
// Where the chosen item would go if placed at a plan point: the nearest wall, the snapped offset (or the corner end), and whether that is allowed.
function placePreview(sku, cfg, pt) {
  const n = nearestRun(app.view.runs, pt); if (!n || n.distance > 4) return { valid: false, reason: 'Point at a wall' };
  const prod = findProduct(catalog, sku), run0 = runById(n.runId);
  if (prod.corner) return { valid: true, corner: true, runId: n.runId, end: n.u < run0.lengthIn / 2 ? 'start' : 'end', run: run0 };
  const bottom = productBottom(prod), item = { id: '(new)', width: cfg.width, depth: cfg.depth, bottom, top: bottom + cfg.height, corner: null };
  const snap = snapMove(run0, item, n.u - cfg.width / 2, { obstacles: crossRunObstacles(run0, app.view.runs) });
  return { ...snap, runId: n.runId, run: run0, item };
}
// Place the chosen item at a plan point (click-to-place and drag and drop), then select it.
function placeAtPoint(sku, cfg, pt) {
  const pv = placePreview(sku, cfg, pt);
  if (!pv.valid) throw new Error(pv.reason === 'Point at a wall' ? 'Click next to a wall.' : `Cannot place there: ${pv.reason}`);
  if (pv.corner) app.placeCorner(pv.runId, sku, autoHand({ sku, ...cfg }), pv.end); else app.place(pv.runId, sku, cfg, pv.u);
  const placed = runById(pv.runId).items.reduce((a, c) => (Number(c.id.split('-').pop()) > Number(a.id.split('-').pop()) ? c : a));
  ui.selection = { type: 'item', runId: pv.runId, itemId: placed.id }; ui.placeArmed = false; render();
}
// The ghost of the chosen cabinet under the pointer while placing by click.
function ghostAt(body, pt) {
  const svg = body.querySelector('svg'); if (!svg) return;
  let g = svg.querySelector('.ghost-cab'); const pv = placePreview(ui.product, ui.config, pt);
  if (!pv.valid || pv.corner) { g?.remove(); $('st-cursor').textContent = pv.corner ? `${ui.product} goes in the ${pv.end === 'start' ? 'first' : 'far'} corner of this wall` : pv.reason === 'Point at a wall' ? 'Point at a wall' : `Cannot place here: ${pv.reason}`; return; }
  if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'polygon'); g.setAttribute('class', 'cabinet ghost-cab'); svg.append(g); }
  g.setAttribute('points', cabinetPolygon(pv.run, pv.item, pv.u).map((q) => { const t = body._plan.toScreen(q); return `${t.x.toFixed(2)},${t.y.toFixed(2)}`; }).join(' '));
  $('st-cursor').textContent = `${ui.product} at ${fmtIn(pv.u)} from the left${pv.snap !== 'none' ? ` · snapped to ${pv.snap}` : ''}`;
}
// A blind corner's hand is set by which corner it goes in, so the configurator's hand is dropped before placing.
function autoHand(cfg) {
  const prod = findProduct(catalog, cfg.sku ?? '');
  if (!(prod?.corner?.kind === 'blind' && prod.options?.hand)) return cfg;
  const { hand, ...options } = cfg.options; return { ...cfg, options };
}
function cmdAddFillers() {
  const run = runForSelection(); if (!run) return;
  const r = app.addFillers(run.id);
  toast(`Added ${r.placed} filler${r.placed > 1 ? 's' : ''}${r.skipped.length ? `; ${r.skipped.length} gap${r.skipped.length > 1 ? 's' : ''} skipped: ${r.skipped[0]}` : ''}`, r.skipped.length > 0);
}
function cmdGaps() {
  const run = runForSelection(); if (!run) return;
  const gaps = app.view.gaps[run.id];
  const body = gaps.length
    ? h('table', { class: 'list' }, h('tr', {}, h('th', {}, 'Row'), h('th', {}, 'From'), h('th', {}, 'Width'), h('th', {}, 'Status')),
      ...gaps.map((g) => h('tr', {}, h('td', {}, g.layer), h('td', {}, fmtIn(g.u)), h('td', {}, fmtIn(g.width)), h('td', {}, { filler: 'needs a filler', tooSmall: 'too small to fill', open: 'open space' }[g.status]))))
    : h('p', {}, 'The run is completely filled.');
  showInfo(`Gaps along ${run.id}`, body);
}
// Countertop settings. Lengths are inches (type 1 1/4 or 1.25); money is dollars per square foot.
const dollars = (cents) => (cents / 100).toFixed(2);
const toCents = (text) => { const v = Number(String(text).replace(/[$,\s]/g, '')); if (!Number.isFinite(v) || v < 0) throw new Error(`"${text}" is not a price`); return Math.round(v * 100); };
const toInches = (text) => feetToInches(parseLength(String(text).trim().replace(/^([\d\s./]+)$/, '$1"'), 'imperial'));    // 1.25, 1 1/4 or 1 1/4"
async function cmdTopSettings() {
  const s = app.surfaceSettings, b = s.backsplash, field = (name, label, value, hint) => ({ name, label, value, hint });
  const r = await askForm('Countertop settings', [
    field('material', 'Material', s.material), field('rate', 'Price per sq ft ($)', dollars(s.pricePerSqFtCents), 'Leave 0 to list areas only'),
    field('front', 'Front overhang (in)', fmtIn(s.frontOverhang).replace('"', '')), field('free', 'Free-end overhang (in)', fmtIn(s.freeEndOverhang).replace('"', '')),
    field('thick', 'Thickness (in)', fmtIn(s.thickness).replace('"', ''), 'Used for the 3D model'),
    { name: 'seam', label: 'Corner seam', type: 'select', value: s.seam, options: [['miter', 'Mitre (diagonal)'], ['butt', 'Butt (one wall runs through)']] },
    { name: 'style', label: 'Backsplash', type: 'select', value: b.style, options: [['none', 'None'], ['short', 'Short (above the counter)'], ['full', 'Full (up to the wall cabinets)']] },
    field('bheight', 'Short backsplash height (in)', fmtIn(b.height).replace('"', '')), field('brate', 'Backsplash price per sq ft ($)', dollars(b.pricePerSqFtCents)),
  ], { ok: 'Apply' });
  if (!r) return;
  app.setSurfaces({ material: r.material.trim() || 'Countertop', pricePerSqFtCents: toCents(r.rate), frontOverhang: toInches(r.front), freeEndOverhang: toInches(r.free), thickness: toInches(r.thick),
    seam: r.seam, backsplash: { style: r.style, height: toInches(r.bheight), pricePerSqFtCents: toCents(r.brate) } });
}
// Trim settings. Lengths are inches; money is dollars per linear foot (toe kick, crown) or per square foot (end panels).
async function cmdTrimSettings() {
  const t = app.trimSettings, field = (name, label, value, hint) => ({ name, label, value, hint }), onOff = (name, label, v) => ({ name, label, type: 'select', value: v ? 'yes' : 'no', options: [['yes', 'Yes'], ['no', 'No']] });
  const r = await askForm('Trim settings', [
    onOff('toe', 'Toe kick', t.toeKick.on), field('setback', 'Toe kick setback (in)', fmtIn(t.toeKick.setback).replace('"', ''), 'Used for the return where a toe kick ends in the open'), field('toeRate', 'Toe kick price per foot ($)', dollars(t.toeKick.pricePerFootCents), 'Leave 0 to list lengths only'),
    onOff('panels', 'End panels', t.endPanels.on), field('pthick', 'End panel thickness (in)', fmtIn(t.endPanels.thickness).replace('"', '')), field('panelRate', 'End panel price per sq ft ($)', dollars(t.endPanels.pricePerSqFtCents)),
    onOff('crown', 'Crown molding on wall cabinets', t.crown.on), field('cheight', 'Crown height (in)', fmtIn(t.crown.height).replace('"', ''), 'Checked against the wall height'), field('cproj', 'Crown projection (in)', fmtIn(t.crown.projection).replace('"', ''), 'Length of a return at an open end'), field('crownRate', 'Crown price per foot ($)', dollars(t.crown.pricePerFootCents)),
    field('waste', 'Waste factor (1.1 = 10% extra)', String(t.toeKick.waste), 'Applied to toe kick and crown lengths'),
  ], { ok: 'Apply' });
  if (!r) return;
  const waste = Number(r.waste); if (!Number.isFinite(waste)) throw new Error(`"${r.waste}" is not a waste factor`);
  app.setTrim({ toeKick: { on: r.toe === 'yes', setback: toInches(r.setback), pricePerFootCents: toCents(r.toeRate), waste }, endPanels: { on: r.panels === 'yes', thickness: toInches(r.pthick), pricePerSqFtCents: toCents(r.panelRate) },
    crown: { on: r.crown === 'yes', height: toInches(r.cheight), projection: toInches(r.cproj), pricePerFootCents: toCents(r.crownRate), waste } });
}
// The designer for one shop-built cabinet: construction, doors, mullions, the heights of drawers and false fronts, shelves.
// Lists are inches separated by commas (6, 6 1/2, 9), top to bottom. Starting again goes back to the catalog options.
const heightList = (text) => String(text).split(',').map((t) => t.trim()).filter(Boolean).map((t) => { const v = toInches(t); if (!(v > 0)) throw new Error(`"${t}" is not a height`); return v; });
const listText = (xs) => xs.map((x) => fmtIn(x).replace('"', '')).join(', ');
async function cmdDesign() {
  const f = ui.selection?.type === 'item' ? itemOf(ui.selection) : null, run0 = f?.run, it = f?.item;
  if (!it || !isShopItem(it)) throw new Error('Select a shop-built cabinet to design it');
  const d = effectiveDesign(it, app.shopSettings), count = (name, label, v, max, min = 0) => ({ name, label, type: 'select', value: String(v), options: Array.from({ length: max - min + 1 }, (_, i) => [String(i + min), String(i + min)]) });
  const r = await askForm(`Design ${it.code ?? it.sku}`, [
    { name: 'construction', label: 'Construction', type: 'select', value: d.construction, options: [['frameless', 'Frameless'], ['face-frame', 'Face frame']] },
    { name: 'doorStyle', label: 'Door style (face frame)', type: 'select', value: d.doorStyle, options: [['overlay', 'Overlay'], ['inset', 'Inset']] },
    count('doors', 'Doors', d.doors, DESIGN_LIMITS.doors), count('shelves', 'Shelves', d.shelves, DESIGN_LIMITS.shelves),
    { name: 'drawers', label: 'Drawer fronts, top to bottom (in)', value: listText(d.drawers), hint: 'Heights, e.g. 6, 6, 9. Leave empty for none. A face-frame cabinet takes opening heights' },
    { name: 'falseFronts', label: 'False fronts above them (in)', value: listText(d.falseFronts), hint: 'Fixed fronts with no box, e.g. 3 over a sink' },
    count('mullionV', 'Vertical mullions in each door', d.mullions.vertical, DESIGN_LIMITS.mullions), count('mullionH', 'Horizontal mullions in each door', d.mullions.horizontal, DESIGN_LIMITS.mullions),
    { name: 'reset', label: 'Start again from the catalog options', type: 'select', value: 'no', options: [['no', 'No, apply what is above'], ['yes', 'Yes, drop the design']] },
  ], { ok: 'Apply' });
  if (!r) return;
  if (r.reset === 'yes') { app.setDesign(run0.id, it.id, null); toast('Back to the catalog options'); return; }
  app.setDesign(run0.id, it.id, { construction: r.construction, doorStyle: r.doorStyle, doors: Number(r.doors), shelves: Number(r.shelves), drawers: heightList(r.drawers), falseFronts: heightList(r.falseFronts),
    mullions: { vertical: Number(r.mullionV), horizontal: Number(r.mullionH) } });
}
// Presentation sheets: letter landscape pages shown over the app; Print (or Save as PDF) prints only the sheets.
function closeSheets() { $('sheets').hidden = true; $('sheets-pages').replaceChildren(); document.body.classList.remove('sheeting'); }
// Pictures of the saved 3D views for the sheets: a viewport is built out of sight, pointed at each view in turn, and thrown away.
function cameraImages() {
  const cams = app.view.arch.cameras; if (!cams.length || !createViewport) return [];
  const box = h('div', { style: 'position:fixed;left:-4000px;top:0;width:960px;height:600px' }); document.body.append(box);
  try {
    const vp = createViewport(box);
    vp.update(app.view.project, app.view.runs, app.view.surfaces, app.view.trim, archNodes(), app.view.materials, app.view.arch.wallTypes, app.arch.rooms);
    vp.setLook({ on: ui.look.on, azimuth: ui.look.azimuth, elevation: ui.look.elevation });
    const out = cams.map((c) => { vp.setCameraState(c); return { name: c.name, dataUrl: vp.image(1) }; });
    vp.dispose(); return out;
  } catch (e) { console.warn('3D views could not be drawn for the sheets', e); return []; } finally { box.remove(); }
}
function cmdSheets() {
  const pages = buildSheets(app.view, { catalog, units: ui.units, projectName: app.view.project.name || 'Project', setup: app.arch.sheet, images: cameraImages() });
  const paper = PAPERS[app.arch.sheet.paper]; let st = document.getElementById('page-size'); if (!st) { st = document.createElement('style'); st.id = 'page-size'; document.head.append(st); } st.textContent = `@page { size: ${paper.w}in ${paper.h}in; margin: 0; }`;
  $('sheets-pages').innerHTML = pages.map((p) => p.html).join('');
  $('sheets-count').textContent = `${pages.length} sheets, ${paper.label}, ${SCALES[app.arch.sheet.scale].label}`;
  $('sheets').hidden = false; document.body.classList.add('sheeting'); $('sheets-pages').scrollTop = 0;
}
$('sheets-print').addEventListener('click', () => window.print());
$('sheets-close').addEventListener('click', closeSheets);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheets').hidden && !document.querySelector('dialog[open]')) closeSheets(); });
// ---- reference photos: add one, set its scale from two points and a known distance, trace walls over it
// The picture is shrunk to at most 1600 px and re-encoded as JPEG so it fits in the project and the autosave.
async function readPhoto(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  let q = 0.85, url = c.toDataURL('image/jpeg', q);
  while (url.length > REFERENCE_LIMITS.maxDataUrlChars * 0.75 && q > 0.35) { q -= 0.1; url = c.toDataURL('image/jpeg', q); }
  return { name: file.name, dataUrl: url, widthPx: c.width, heightPx: c.height };
}
const pickPhoto = async () => {
  const list = app.references; if (!list.length) throw new Error('Add a photo first (Room > Photo > Add photo)');
  if (list.length === 1) return list[0];
  const r = await askForm('Which photo?', [{ name: 'id', label: 'Photo', type: 'select', value: list.at(-1).id, options: list.map((p) => [p.id, p.name]) }], { ok: 'Choose' });
  return r ? list.find((p) => p.id === r.id) : null;
};
async function cmdCalibratePhoto() {
  const ref = await pickPhoto(); if (!ref) return;
  if (ref.locked) throw new Error('The photo is locked: unlock it in Photo settings first');
  if (ui.draw) toggleDraw();
  ui.calib = { id: ref.id, points: [] }; ui.selection = null; ui.product = null; ui.config = null;
  if (ui.panes[ui.active] !== 'plan') ui.panes[ui.active] = 'plan';
  toast('Click two points on the photo whose real distance you know (two ends of a wall, a door width). Esc cancels.'); render();
}
async function calibClick(e, body) {
  if (!body._toWorld) return;
  const c = ui.calib; c.points.push(body._toWorld(e.clientX, e.clientY));
  if (c.points.length < 2) { render(); return; }
  render();
  const [a, b] = c.points;
  const r = await askForm('Set the photo scale', [{ name: 'dist', label: 'Real distance between the two points', value: '', hint: `Type a measured length, for example 10' 3"` }], { ok: 'Set scale' });
  ui.calib = null;
  if (r) { const ft = parseLength(r.dist, ui.units); app.calibrateReference(c.id, a, b, ft); toast(`Scale set: the points are now ${formatLength(ft, ui.units)} apart. Draw walls over the photo; they stay flagged until you measure them.`); }
  else render();
}
// Find walls in the photo (dark horizontal and vertical lines) and add them over it, flagged as not measured.
async function cmdTraceWalls() {
  const ref = await pickPhoto(); if (!ref) return;
  if (!ref.calibration) throw new Error('Set the photo scale first (Room > Photo > Set scale), so the walls come out the right size');
  const r = await askForm('Trace walls from the photo', [
    { name: 'minLen', label: 'Shortest wall', value: "3'", hint: 'Marks shorter than this are ignored' },
    { name: 'thick', label: 'Thickest wall line (in)', value: '12', hint: 'Filled blocks thicker than this are ignored' },
  ], { ok: 'Trace' });
  if (!r) return;
  const img = new Image(); await new Promise((ok2, no) => { img.onload = ok2; img.onerror = () => no(new Error('The photo could not be read')); img.src = ref.dataUrl; });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * scale)), hgt = Math.max(1, Math.round(img.height * scale));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, hgt);
  const ftPerPx = ref.feetPerPixel / scale, data = g.getImageData(0, 0, w, hgt);
  const found = traceWalls({ width: w, height: hgt, gray: grayFromRgba(data.data, w, hgt), minLength: Math.max(12, Math.round(parseLength(r.minLen, ui.units) / ftPerPx)), maxThickness: Math.max(3, Math.round(inchesToFeet(Number(r.thick || 12)) / ftPerPx)), snap: Math.max(6, Math.round(0.5 / ftPerPx)) });
  const q = (v) => Math.round(v * 192) / 192;                                   // to 1/16 in, so corners that meet are the same point
  const walls = splitAtJunctions(segmentsToWalls(found.segments, (p) => { const c = imageToPlan(ref, { x: p.x / scale, y: p.y / scale }); return { x: q(c.x), y: q(c.y) }; }));
  if (!walls.length) throw new Error('No walls were found. The photo needs dark wall lines on a light page, drawn straight; try a clearer picture, or trace the walls by hand (Room > Draw walls)');
  app.addWalls(walls, { fromPhoto: true });
  toast(`${walls.length} wall${walls.length > 1 ? 's' : ''} found and added. They are flagged as not measured: check them against the photo and type in the lengths you have measured.`);
}
async function cmdPhotoSettings() {
  const ref = await pickPhoto(); if (!ref) return;
  const yes = (name, label, v) => ({ name, label, type: 'select', value: v ? 'yes' : 'no', options: [['yes', 'Yes'], ['no', 'No']] });
  const r = await askForm(`Photo: ${ref.name}`, [
    { name: 'opacity', label: 'Opacity (%)', value: String(Math.round(ref.opacity * 100)) }, { name: 'rotation', label: 'Turn (degrees, counter-clockwise)', value: String(Math.round(ref.rotation * 100) / 100), hint: 'Use this to square the photo to the grid' },
    { name: 'dx', label: 'Move right by', value: '', hint: `Leave empty to stay, or type a length such as 2' 6"; negative moves left` }, { name: 'dy', label: 'Move up by', value: '' },
    yes('visible', 'Shown', ref.visible), yes('locked', 'Locked', ref.locked), { name: 'remove', label: 'Remove this photo', type: 'select', value: 'no', options: [['no', 'No'], ['yes', 'Yes, remove it']] },
  ], { ok: 'Apply' });
  if (!r) return;
  if (r.remove === 'yes') { app.removeReference(ref.id); toast('Photo removed'); return; }
  const move = {}, dx = r.dx.trim() ? parseLength(r.dx, ui.units) : 0, dy = r.dy.trim() ? parseLength(r.dy, ui.units) : 0;
  if (dx) move.cx = ref.cx + dx; if (dy) move.cy = ref.cy + dy;
  const rot = Number(r.rotation), pct = Number(r.opacity);
  if (!Number.isFinite(rot) || !Number.isFinite(pct)) throw new Error('Opacity and turn must be numbers');
  app.updateReference(ref.id, { opacity: pct / 100, visible: r.visible === 'yes', locked: r.locked === 'yes', ...(rot !== ref.rotation ? { rotation: rot } : {}), ...move });
}
// Shop prices. Sheet size and lengths are inches; money is dollars per sheet, per board foot or each.
async function cmdShopPrices() {
  const sh = app.shopSettings, p = sh.prices, field = (name, label, value, hint) => ({ name, label, value, hint });
  const r = await askForm('Shop prices', [
    field('sw', 'Sheet width (in)', fmtIn(sh.sheet.width).replace('"', '')), field('sl', 'Sheet length (in)', fmtIn(sh.sheet.length).replace('"', '')), field('dfh', 'Drawer front height beside doors (in)', fmtIn(sh.drawerFrontHeight).replace('"', ''), 'Drawers with no doors share the front equally'),
    field('ply75', '3/4 in plywood, per sheet ($)', dollars(p.sheets['plywood:0.75']), 'Leave 0 to list quantities only'), field('ply50', '1/2 in plywood, per sheet ($)', dollars(p.sheets['plywood:0.5'])), field('back', '1/4 in back panel, per sheet ($)', dollars(p.sheets['back:0.25'])),
    field('wood', 'Solid wood, per board foot ($)', dollars(p.hardwoodBoardFootCents)),
    field('hinge', 'Hinge, each ($)', dollars(p.hardware.hinges)), field('pull', 'Pull, each ($)', dollars(p.hardware.pulls)), field('slide', 'Drawer slides, per pair ($)', dollars(p.hardware.slidePairs)),
    field('pin', 'Shelf pin, each ($)', dollars(p.hardware.shelfPins)), field('pocket', 'Pocket screw, each ($)', dollars(p.hardware.pocketScrews)),
  ], { ok: 'Apply' });
  if (!r) return;
  app.setShop({ sheet: { width: toInches(r.sw), length: toInches(r.sl) }, drawerFrontHeight: toInches(r.dfh),
    prices: { sheets: { 'plywood:0.75': toCents(r.ply75), 'plywood:0.5': toCents(r.ply50), 'back:0.25': toCents(r.back) }, hardwoodBoardFootCents: toCents(r.wood),
      hardware: { hinges: toCents(r.hinge), pulls: toCents(r.pull), slidePairs: toCents(r.slide), shelfPins: toCents(r.pin), pocketScrews: toCents(r.pocket) } } });
}
// The cut list for the shop-built cabinets: totals, sheets, hardware, then every part. Sizes are the machining sizes (joinery allowances included).
function cmdCutList() {
  const cl = app.view.cutList; if (!cl) return;
  const t = cl.totals, priced = (c) => (c ? formatMoney(c, 'USD') : ''), th = (...x) => h('tr', {}, ...x.map((c, i) => h('th', { class: i && /^[\d$]/.test(String(c)) ? 'n' : '' }, c)));
  const rows = cutListRows(cl.cutList);
  showInfo('Cut list', h('div', {},
    h('p', { class: 'muted' }, `${t.cabinets} shop-built cabinet${t.cabinets === 1 ? '' : 's'}, ${t.parts} parts. Sizes are cut sizes with the joinery allowances applied. Sheet counts are an upper-bound packing, not a nesting layout.`),
    h('table', { class: 'list' }, h('tr', {}, h('th', {}, 'Material'), h('th', { class: 'n' }, 'Sheets'), h('th', { class: 'n' }, 'Used'), h('th', { class: 'n' }, 'Cost')),
      ...cl.sheets.map((x) => h('tr', {}, h('td', {}, x.label), h('td', { class: 'n' }, String(x.sheets)), h('td', { class: 'n' }, `${x.usedPct}%`), h('td', { class: 'n' }, priced(x.cents)))),
      ...(t.boardFeet ? [h('tr', {}, h('td', {}, 'Solid wood (with waste)'), h('td', { class: 'n' }, `${t.boardFeet.toFixed(1)} bd ft`), h('td', {}), h('td', { class: 'n' }, priced(t.hardwoodCents)))] : []),
      h('tr', {}, h('td', {}, 'Edge banding'), h('td', { class: 'n' }, `${inchesToFeet(t.bandingIn).toFixed(1)} ft`), h('td', {}), h('td', {})),
      ...cl.hardware.map((x) => h('tr', {}, h('td', {}, x.label), h('td', { class: 'n' }, String(x.qty)), h('td', {}), h('td', { class: 'n' }, priced(x.cents)))),
      ...cl.fasteners.map((x) => h('tr', {}, h('td', {}, x.label), h('td', { class: 'n' }, String(x.qty)), h('td', {}), h('td', {}))),
      h('tr', {}, h('th', { colspan: 3 }, 'Materials and hardware'), h('th', { class: 'n' }, t.cents ? formatMoney(t.cents, 'USD') : '\u2014'))),
    h('table', { class: 'list', style: 'margin-top:12px' }, h('tr', {}, ...['Qty', 'Part', 'Length', 'Width', 'Thick', 'Material', 'Cabinets'].map((c, i) => h('th', { class: i === 0 ? 'n' : '' }, c))),
      ...rows.map((r) => h('tr', {}, h('td', { class: 'n' }, String(r.qty)), h('td', {}, r.part), h('td', {}, r.length_in), h('td', {}, r.width_in), h('td', {}, r.thickness_in), h('td', {}, r.material), h('td', {}, r.cabinets)))),
    ...(cl.failed.length ? [h('p', { class: 'muted' }, `No parts for: ${cl.failed.map((f) => `${f.mark ?? ''} ${f.code} (${f.message})`).join('; ')}`)] : [])));
}
// priced lines beyond the cabinets: countertops, backsplash, then toe kick, end panels and crown
const surfaceLines = () => extraLines(app.view);
// cabinets (when the catalog has prices) plus any priced surfaces
const subtotalCents = () => (catalog.priced === false ? 0 : app.view.quote.totalCents) + surfaceLines().reduce((a, l) => a + (l.priced ? l.cents : 0), 0);
const hasPrices = () => catalog.priced !== false || surfaceLines().some((l) => l.priced);
const quoteSums = () => quoteTotals(subtotalCents(), app.quoteSettings);
function grandTotal() { return hasPrices() ? formatMoney(quoteSums().totalCents, catalog.currency) : '\u2014'; }
// Quote settings: who it is for, markup, discount and tax in percent, notes (terms, validity). The totals on the quote and the status bar follow them.
async function cmdQuoteSettings() {
  const q = app.quoteSettings, pct = (v) => String(v);
  const r = await askForm('Quote settings', [
    { name: 'company', label: 'Your company', value: q.company, hint: 'On the cover and in the title block of every sheet' }, { name: 'contact', label: 'Address, phone, email', value: q.contact },
    { name: 'customer', label: 'Prepared for', value: q.customer }, { name: 'markup', label: 'Markup (%)', value: pct(q.markupPct), hint: 'Added to the subtotal' },
    { name: 'discount', label: 'Discount (%)', value: pct(q.discountPct), hint: 'Taken off after the markup' }, { name: 'tax', label: 'Sales tax (%)', value: pct(q.taxPct), hint: 'On what is left after the discount' },
    { name: 'notes', label: 'Notes and terms', value: q.notes, hint: 'Shown at the foot of the quote and on the item list sheet' },
  ], { ok: 'Apply' });
  if (!r) return;
  const n = (t, what) => { const v = Number(String(t).replace('%', '').trim() || 0); if (!Number.isFinite(v)) throw new Error(`${what} must be a number`); return v; };
  app.setQuote({ company: r.company.trim(), contact: r.contact.trim(), customer: r.customer.trim(), markupPct: n(r.markup, 'Markup'), discountPct: n(r.discount, 'Discount'), taxPct: n(r.tax, 'Tax'), notes: r.notes.trim() });
}
// the steps between the subtotal and the total, only when markup, discount or tax change it
function quoteSumRows() {
  if (!hasPrices()) return [];
  const t = quoteSums(), q = app.quoteSettings, m = (c) => formatMoney(c, catalog.currency), row = (label, v) => h('tr', {}, h('td', { colspan: 5 }, label), h('td', { class: 'n' }, v));
  if (!t.changed) return [];
  return [row('Subtotal', m(t.subtotalCents)), ...(t.markupCents ? [row(`Markup ${q.markupPct}%`, m(t.markupCents))] : []), ...(t.discountCents ? [row(`Discount ${q.discountPct}%`, `\u2212${m(t.discountCents)}`)] : []), ...(t.taxCents ? [row(`Tax ${q.taxPct}%`, m(t.taxCents))] : [])];
}
function cmdQuote() {
  const q = app.view.quote, cur = catalog.currency;
  const rows = q.lines.map((l) => h('tr', {}, h('td', {}, l.sku), h('td', {}, l.name), h('td', {}, `${fmtIn(l.width)} x ${fmtIn(l.height)} x ${fmtIn(l.depth)}`), h('td', { class: 'n' }, String(l.qty)), h('td', { class: 'n' }, money(l.unitCents)), h('td', { class: 'n' }, money(l.totalCents))));
  showInfo('Quote', h('div', {},
    ...(app.quoteSettings.company ? [h('p', {}, h('strong', {}, app.quoteSettings.company), app.quoteSettings.contact ? ` \u00b7 ${app.quoteSettings.contact}` : '')] : []),
    ...(app.quoteSettings.customer ? [h('p', {}, `Prepared for ${app.quoteSettings.customer}`)] : []),
    h('table', { class: 'list' }, h('tr', {}, ...['Code', 'Item', 'Size', 'Qty', 'Each', 'Total'].map((t, i) => h('th', { class: i > 2 ? 'n' : '' }, t))), ...rows,
      ...surfaceLines().map((l) => h('tr', {}, h('td', {}, l.kind), h('td', { colspan: 2 }, l.label), h('td', { class: 'n' }, l.qty), h('td', { class: 'n' }, l.rate ? `${formatMoney(l.rate, 'USD')}/${l.unit}` : '\u2014'), h('td', { class: 'n' }, l.priced ? formatMoney(l.cents, 'USD') : '\u2014'))),
      ...quoteSumRows(),
      h('tr', {}, h('th', { colspan: 5 }, catalog.priced === false ? 'Total (materials, surfaces and trim only, the catalog has no cabinet prices)' : 'Total'), h('th', { class: 'n' }, grandTotal()))),
    ...(app.quoteSettings.notes ? [h('p', {}, app.quoteSettings.notes)] : []),
    h('p', { class: 'muted' }, catalog.priced === false ? `${catalog.vendor.name} ${catalog.revision} has no prices, so this is a list of items only.` : `Prices from ${catalog.vendor.name}, revision ${catalog.revision}, effective ${catalog.effective}.`)));
}
let archNodesFor = null, archNodesCache = null, archNodesExplode = 0;
const archNodes = () => { const a = app.view.arch; if (a !== archNodesFor || archNodesExplode !== ui.explode) { archNodesFor = a; archNodesExplode = ui.explode; const w = Object.values(app.view.project.walls); archNodesCache = buildArchNodes(a, { explode: ui.explode, levels: app.view.project.levels, ceilingHeightFt: w.length ? Math.max(...w.map((x) => x.height ?? 8)) : 8 }); } return archNodesCache; };
const archUi = createArchUi({ getApp: () => app, ui, h, askForm, toast, parseLength, formatLength, render: () => render(), select: (x) => select(x), field: (l, c) => field(l, c), run2: (fn) => run2(fn), units: () => ui.units });
const commands = {
  ...archUi.commands,
  async new() { if (app.canUndo && !(await askForm('Start a new project?', [], { ok: 'Discard and start new' }))) return; start(); },
  // with the desktop shell (window.designHost) files are real files, written crash-safely; in a browser they are a download and a file picker
  async open() { if (!host) { $('file-open').click(); return; } adopt(await host.open()); },
  async save() { if (!host) { download(fileName('design.json'), app.save(), 'application/json'); toast('Saved'); return; } await saveToHost(ui.file?.path); },
  async saveAs() { if (host) await saveToHost(null); else await commands.save(); },
  async openRecent() {
    const list = host ? await host.recent() : [];
    if (!list.length) { toast('No recent projects yet'); return; }
    const r = await askForm('Open a recent project', [{ name: 'file', label: 'Project', type: 'select', value: list[0].path, options: list.map((e) => [e.path, `${e.name}  (${e.path})`]) }], { ok: 'Open' });
    if (r) adopt(await host.openRecent(r.file));
  },
  glb() { const r = app.exportGlb(); download(fileName('glb'), r.glb, 'model/gltf-binary'); toast(`Exported 3D model${r.warnings.length ? ` with ${r.warnings.length} warning(s)` : ''}`); },
  ifc() { const r = exportIfc(app.view, { name: app.view.project.name || 'Project' }); download(fileName('ifc'), r.text, 'application/x-step'); toast(`Exported IFC: ${r.counts.walls} walls, ${r.counts.doors} doors, ${r.counts.windows} windows, ${r.counts.slabs} floors, ${r.counts.roofs} roofs, ${r.counts.cabinets} cabinets.${r.notes.length ? ` ${r.notes[0]}.` : ''}`); },
  glbNoSite() { const r = app.exportGlb({ site: false }); download(fileName('house.glb'), r.glb, 'model/gltf-binary'); toast(`Exported the 3D model without the terrain and retaining walls, grouped by level, for Twinmotion or another viewer with its own landscape${r.warnings.length ? ` (${r.warnings.length} warning(s))` : ''}`); },
  takeoffCsv() { const t = buildTakeoff(app.view); if (!t.rows.length) throw new Error('Nothing to count yet: add walls, a roof, a foundation or framing'); download(fileName('takeoff.csv'), takeoffCsv(t), 'text/csv'); toast(`Material takeoff: ${t.rows.length} lines in ${t.sections.length} sections, quantities only`); },
  planSvg() { download(fileName('plan.svg'), planSvg(app.view, { units: ui.units }), 'image/svg+xml'); toast('Exported the plan as SVG'); },
  planDxf() { download(fileName('plan.dxf'), planToDxf(app.view), 'application/dxf'); toast('Exported the plan as DXF (inches; layers WALLS, DOORS, WINDOWS, CAB-BASE, CAB-WALL, CAB-TALL, COUNTERTOPS, TRIM, LABELS)'); },
  // PNG: the SVG drawn onto a canvas at twice its size
  async planPng() {
    const svg = planSvg(app.view, { units: ui.units, width: 1400, height: 1000 }), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('The plan could not be drawn')); img.src = url; });
    const c = document.createElement('canvas'); c.width = img.width * 2; c.height = img.height * 2; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png')); download(fileName('plan.png'), blob, 'image/png'); toast('Exported the plan as PNG');
  },
  csv() { download(fileName('items.csv'), toCsv(app.view.schedule.rows, CABINET_COLUMNS), 'text/csv'); },
  undo() { app.undo(); }, redo() { app.redo(); },
  delete() {
    const s = ui.selection; if (!s) return;
    if (s.type === 'item') app.remove(s.runId, s.itemId); else if (s.type === 'opening') app.removeOpening(s.id); else if (s.type === 'arch' && s.kind !== 'site') app.removeArch(s.kind, s.id);
    ui.selection = null;
  },
  newRoom: cmdNewRoom, wallLength: cmdWallLength, moveWall: cmdMoveWall,
  drawWalls() { toggleDraw(); },
  importOpeningCatalog() { $('opening-catalog-open').click(); }, openingCatalogTemplate() { download(fileName('door-window-catalog-template.csv'), OPENING_CATALOG_TEMPLATE, 'text/csv'); toast('Template saved: one product per row, sizes in inches. Fill it in from a maker\'s spec sheet, then File > Door and window catalog.'); },
  addDoor: () => cmdOpening('door'), addWindow: () => cmdOpening('window'),
  addItem: cmdAddItem, addFillers: cmdAddFillers, toggleTops() { app.setSurfaces({ on: !app.surfaceSettings.on }); toast(app.surfaceSettings.on ? 'Countertops on (Items > Surfaces > Settings to change them)' : 'Countertops off'); }, topSettings: cmdTopSettings, toggleTrim() { app.setTrim({ on: !app.trimSettings.on }); toast(app.trimSettings.on ? 'Trim on (Items > Trim > Settings to change it)' : 'Trim off'); }, trimSettings: cmdTrimSettings, cutList: cmdCutList, shopPrices: cmdShopPrices, designCabinet: cmdDesign, cutCsv() { download(fileName('cutlist.csv'), toCsv(cutListRows(app.view.cutList.cutList), CUT_LIST_COLUMNS), 'text/csv'); toast('Exported the cut list'); }, pack() { const r = runForSelection(); if (r) app.pack(r.id); }, gaps: cmdGaps, quote: cmdQuote, sheets: cmdSheets, quoteSettings: cmdQuoteSettings,
  // catalogs: bring one in from a JSON file (checked first), save the current one, drop an imported one
  importCatalog() { $('catalog-open').click(); },
  exportCatalog() { download(`${catalog.vendor.id}-${catalog.revision}.catalog.json`, JSON.stringify(catalog, null, 1), 'application/json'); toast('Exported the catalog'); },
  async removeCatalog() {
    const entry = CATALOGS.find((c) => c.id === catalogId); if (!entry?.user) return;
    if (!(await askForm('Remove this catalog?', [], { ok: `Remove ${entry.label}` }))) return;
    removeUserCatalog(localStorage, entry.id); safe(() => localStorage.setItem('designapp.catalog', 'sample')); location.href = new URL(location.pathname, location.href).href;
  },
  // the list of keyboard shortcuts and gestures, grouped
  shortcuts() { const groups = [...new Set(SHORTCUTS.map((s) => s.group))]; showInfo('Keyboard shortcuts', h('div', {}, ...groups.flatMap((g) => [h('h3', { style: 'margin:10px 0 4px' }, g), h('table', { class: 'list' }, ...SHORTCUTS.filter((s) => s.group === g).map((s) => h('tr', {}, h('td', { style: 'white-space:nowrap' }, h('kbd', {}, s.keys)), h('td', {}, s.what))))]))); }, addPhoto() { $('photo-open').click(); }, calibratePhoto: cmdCalibratePhoto, photoSettings: cmdPhotoSettings, traceWalls: cmdTraceWalls, print() { window.print(); },
  layoutSingle() { ui.layout = 'single'; render(); }, layoutSplit() { ui.layout = 'split'; render(); }, layoutSide() { ui.layout = 'side'; render(); },
  // the select tool leaves whatever mode is on (drawing, setting a scale) and clears the selection
  selectTool() { if (ui.draw) toggleDraw(); if (ui.calib) ui.calib = null; ui.placing = null; ui.placeArmed = false; ui.pickWall = null; select(null); },
  levelUp() { stepLevel(1); }, levelDown() { stepLevel(-1); },
  togglePalette() { ui.paletteOpen = !ui.paletteOpen; render(); }, toggleLabels() { ui.simple = !ui.simple; render(); },
  themeLight() { setTheme('light'); }, themeDark() { setTheme('dark'); }, themeAuto() { setTheme('auto'); },
  findCommand() { const f = $('cmd-find'); f.focus(); f.select(); },
  // text and dimension style for the plan and the sheets
  async textStyle() {
    const t = app.arch.text;
    const r = await askForm('Text and dimension style', [
      { name: 'size', label: 'Text size', type: 'select', value: t.size, options: Object.entries(TEXT_SIZES).map(([k, v]) => [k, v.label]) },
      { name: 'ticks', label: 'Dimension ends', type: 'select', value: t.ticks, options: Object.entries(DIM_TICKS) },
      { name: 'format', label: 'Lengths written as', type: 'select', value: t.format, options: Object.entries(DIM_FORMATS), hint: 'Applies to the plan and the printed sheets; metric display is always metres' },
    ], { ok: 'Apply' });
    if (r) { app.setTextStyle(r); toast('Text style applied to the plan and the sheets'); }
  },
  // saved 3D views: where the camera stands and what it looks at, kept in the project file
  async saveCamera() {
    const vp = viewports[ui.active] ?? Object.values(viewports)[0]; if (!vp) throw new Error('Show a 3D view first, turn it to the view you want, then save it');
    const r = await askForm('Save this view', [{ name: 'name', label: 'Name', value: `View ${app.view.arch.cameras.length + 1}`, hint: 'Saved views are listed in the 3D pane and printed on the sheets' }], { ok: 'Save' });
    if (!r) return; app.addCamera({ name: r.name, ...vp.getCameraState() }); toast(`Saved ${r.name}`);
  },
  async forgetCamera() {
    const cams = app.view.arch.cameras; if (!cams.length) throw new Error('There are no saved views');
    const r = await askForm('Forget a saved view', [{ name: 'id', label: 'View', type: 'select', value: cams[0].id, options: cams.map((c) => [c.id, c.name]) }], { ok: 'Forget' });
    if (r) app.removeCamera(r.id);
  },
  properties() { openPropDialog(); },
  about() { showInfo('About this app', h('div', {}, h('p', {}, 'A Windows architecture, cabinet and custom furniture design app: a floor plan, wall elevations, house elevations, sections and a 3D view over one tested model, with real vendor cabinets, shop-built cabinets and printable sheets.'), h('p', { class: 'muted' }, 'Every size table is a placeholder until you enter your own, and every check says so. See CHECKLIST.md in the project for what is done and what is not.'))); },
  showPlan() { ui.panes[ui.active] = 'plan'; render(); }, showExterior() { ui.panes[ui.active] = 'exterior'; render(); }, showSection() { ui.panes[ui.active] = 'section'; render(); }, showElevation() { ui.panes[ui.active] = 'elevation'; render(); }, show3d() { ui.panes[ui.active] = '3d'; render(); },
  // render mode: sun, shadows and sky in the 3D views; the sun study places the sun from a latitude, a date and an hour of solar time
  explodeView() { ui.explode = ui.explode ? 0 : 0.7; render(); toast(ui.explode ? 'Parts pulled apart in the 3D view' : 'Parts back together'); },
  renderMode() { ui.look.on = !ui.look.on; render(); toast(ui.look.on ? 'Render mode on: sun and shadows. Use View > Sun study to move the sun. This is a lit view, not ray tracing.' : 'Render mode off'); },
  async sunStudy() {
    const r = await askForm('Sun study', [
      { name: 'lat', label: 'Latitude (degrees, south is negative)', value: String(ui.look.latitude), hint: 'About 40 for Philadelphia or Denver, 34 for Los Angeles, 47.6 for Seattle' },
      { name: 'month', label: 'Month', type: 'select', value: String(ui.look.month), options: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => [String(i + 1), m]) },
      { name: 'day', label: 'Day', value: String(ui.look.day) }, { name: 'hour', label: 'Hour of solar time (0 to 24)', value: String(ui.look.hour), hint: 'Solar noon is 12, when the sun is due south. Clock time and daylight saving are not applied.' },
    ], { ok: 'Place the sun' });
    if (!r) return;
    const lat = Number(r.lat), day = Number(r.day), hour = Number(r.hour); if (![lat, day, hour].every(Number.isFinite) || lat < -90 || lat > 90) throw new Error('Latitude is -90 to 90, the day 1 to 31 and the hour 0 to 24');
    const s = sunPosition({ latitude: lat, month: Number(r.month), day, hour });
    Object.assign(ui.look, { latitude: lat, month: Number(r.month), day, hour, azimuth: s.azimuth, elevation: Math.max(s.elevation, 0.5), on: true }); render();
    toast(s.up ? `Sun at ${s.azimuth} degrees from north, ${s.elevation} degrees up. North is the top of the plan.` : 'The sun is below the horizon at that time, so shadows are shown from just above the horizon.', !s.up);
  },
  saveImage() {
    const vp = Object.values(viewports)[0]; if (!vp) throw new Error('Show a 3D view first (View > 3D), then save the image');
    const url = vp.image(2), bin = atob(url.split(',')[1]), bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0)); download(fileName('view.png'), bytes, 'image/png'); toast('Saved the 3D view as a PNG at twice the pane size');
  },
  camPersp: () => cam('persp'), camIso: () => cam('iso'), camTop: () => cam('top'), camFront: () => cam('front'),
  zoomIn() { ui.zoom = Math.min(8, ui.zoom * 1.25); render(); }, zoomOut() { ui.zoom = Math.max(0.25, ui.zoom / 1.25); render(); },
  zoomFit() { ui.zoom = 1; render(); }, toggleGrid() { ui.grid = !ui.grid; render(); },
  toggleCatalog() { ui.catalogOpen = !ui.catalogOpen; render(); }, toggleSide() { ui.sideOpen = !ui.sideOpen; render(); },
  units() { ui.units = ui.units === 'imperial' ? 'metric' : 'imperial'; toast(`Showing ${ui.units} lengths. The project is stored in feet.`); render(); },
};
const cam = (k) => Object.values(viewports).forEach((v) => v.setCamera(k));
function stepLevel(by) {
  const L = app.levels, i = L.findIndex((l) => l.id === app.activeLevel), j = i + by;
  if (i < 0 || j < 0 || j >= L.length) return toast(by > 0 ? 'This is the top level (Build > Add level to add one)' : 'This is the lowest level');
  app.setActiveLevel(L[j].id); ui.selection = null; render(); toast(`Showing ${L[j].name}`);
}
function setTheme(t) { ui.theme = t; render(); }
const closeMenus = () => { const was = ui.tab || ui.flyout; ui.tab = null; ui.flyout = null; if (was) renderShellNow(); };
async function run(cmd) {
  ui.lastClick = null;                     // a command between two clicks means they were not a double-click
  try { await commands[cmd]?.(); } catch (e) { toast(e.message, true); console.warn(e); }      // a refused edit is a message for the user, not a program error
}

// ---------- rendering ----------
// ---------- wall drawing ----------
function toggleDraw() {
  if (ui.draw) { ui.draw = null; toast('Stopped drawing walls'); return render(); }
  ui.draw = { points: [], preview: null, pointer: null, refocus: false };
  ui.selection = null; ui.product = null; ui.config = null;
  if (ui.panes[ui.active] !== 'plan') ui.panes[ui.active] = 'plan';
  toast("Click to place the first point. Type a length and press Enter to place the next one. Enter finishes, Esc cancels.");
  render();
}
// Existing walls plus the chain drawn so far, so the pointer can snap to the chain's own corners (to close a loop).
const chainProject = () => {
  const walls = { ...app.view.project.walls };
  segmentsFromPoints(ui.draw.points).forEach((sg, i) => { walls[`chain${i}`] = { id: `chain${i}`, start: sg.start, end: sg.end }; });
  return { walls };
};
function refreshPreview(ortho = true) {
  const d = ui.draw; if (!d?.pointer) return;
  d.preview = previewSegment(chainProject(), d.points.at(-1) ?? null, d.pointer, { ortho });
}
function updateOverlay(body) {
  const g = body.querySelector('svg .overlay');
  if (g && body._plan && ui.draw) g.innerHTML = overlaySvg(ui.draw.points, ui.draw.preview, body._plan.toScreen, (ft) => formatLength(ft, ui.units));
}
function finishDraw(closed) {
  const d = ui.draw; if (!d) return;
  const segs = segmentsFromPoints(d.points, closed);
  d.points = []; d.preview = null;
  if (!segs.length) return render();
  app.addWalls(segs, { fromPhoto: app.references.some((r) => r.visible && r.calibration) });      // walls traced over a calibrated photo are flagged until measured
  toast(closed ? 'Room closed' : `Drew ${segs.length} wall${segs.length > 1 ? 's' : ''}`);
}
function addDrawPoint(end) {
  const d = ui.draw;
  if (d.points.length && Math.hypot(end.x - d.points.at(-1).x, end.y - d.points.at(-1).y) < 1e-6) return;   // same point twice (double click)
  if (closesLoop(d.points, end)) return finishDraw(true);
  d.points.push(end); refreshPreview(); render();
}
function drawClick(e, body) {
  if (!body._toWorld) return;
  const d = ui.draw; d.pointer = body._toWorld(e.clientX, e.clientY); refreshPreview(!e.shiftKey);
  addDrawPoint(d.preview.end);
}
function drawTyped(text) {
  const d = ui.draw, last = d.points.at(-1);
  if (!last) throw new Error('Click a start point on the plan first.');
  const end = pointAlong(last, d.preview?.end ?? last, parseLength(text, ui.units));
  d.refocus = true; addDrawPoint(end);
}

function flags() {
  const v = app.view, s = ui.selection;
  return {
    hasHost: !!host, userCatalog: !!CATALOGS.find((c) => c.id === catalogId)?.user, hasPhoto: app.references.length > 0, canUndo: app.canUndo, canRedo: app.canRedo, hasWalls: Object.keys(v.project.walls).length > 0, hasItems: v.schedule.totalQty > 0,
    canDelete: s?.type === 'item' || s?.type === 'opening' || (s?.type === 'arch' && s.kind !== 'site'), hasRooms: v.rooms.length > 0, hasRoof: v.arch.roofs.length > 0, materialTarget: s?.type === 'wall' || (s?.type === 'arch' && (s.kind === 'roofs' || s.kind === 'stairs')), hasSurvey: app.arch.site.points.length > 0, wallSelected: s?.type === 'wall', runSelected: !!runForSelection(),
    canAdd: !!ui.product && v.runs.length > 0, lookOn: ui.look.on, explodeOn: ui.explode > 0, drawing: !!ui.draw, topsOn: app.surfaceSettings.on, trimOn: app.trimSettings.on, hasCutList: !!app.view.cutList, shopSelected: s?.type === 'item' && isShopItem(itemOf(s)?.item), single: ui.layout === 'single', split: ui.layout === 'split', side: ui.layout === 'side', catalogOpen: ui.catalogOpen, sideOpen: ui.sideOpen,
    paletteOpen: ui.paletteOpen, labelsOn: !ui.simple, hasSelection: !!s, selecting: !ui.draw && !ui.calib && !ui.placeArmed && !ui.pickWall, placeArmed: !!ui.placeArmed, grid: ui.grid, themeLight: ui.theme === 'light', themeDark: ui.theme === 'dark', themeAuto: ui.theme === 'auto',
    viewPlan: ui.panes[ui.active] === 'plan', viewElevation: ui.panes[ui.active] === 'elevation', viewExterior: ui.panes[ui.active] === 'exterior', viewSection: ui.panes[ui.active] === 'section', view3d: ui.panes[ui.active] === '3d',
    hasLevelUp: levelIndex() < app.levels.length - 1, hasLevelDown: levelIndex() > 0, hasCameras: app.view.arch.cameras.length > 0, has3d: Object.keys(viewports).length > 0,
  };
}
const levelIndex = () => app.levels.findIndex((l) => l.id === app.activeLevel);
// What the selection is called, for the edit toolbar and the status bar.
function selectionTitle() {
  const s = ui.selection; if (!s) return 'Nothing selected';
  if (s.type === 'item') return `Cabinet ${itemOf(s)?.item?.code ?? itemOf(s)?.item?.sku ?? ''}`;
  if (s.type === 'wall') { const i = Object.keys(app.view.project.walls).indexOf(s.id); return `Wall ${i + 1}`; }
  if (s.type === 'opening') return app.view.project.openings[s.id]?.kind === 'door' ? 'Door' : 'Window';
  if (s.type === 'arch') return { roofs: 'Roof', stairs: 'Stairs', framing: 'Framing', decks: 'Deck', site: 'Site', dormers: 'Dormer', chimneys: 'Chimney', skylights: 'Skylight', retainingWalls: 'Retaining wall', furniture: 'Furniture', railings: 'Railing', sections: 'Section line', annotations: 'Annotation' }[s.kind] ?? 'Selection';
  return 'Selection';
}
function renderShellNow() {
  document.documentElement.dataset.theme = ui.theme === 'auto' ? '' : ui.theme;
  if (ui.theme === 'auto') delete document.documentElement.dataset.theme;
  renderShell({ menubarEl: $('tabs'), menuEl: $('ribbon'), toolbarsEl: $('toolbars'), flyoutEl: $('flyout'), paletteEl: $('palette'), editbarEl: $('editbar'), quickEl: $('quick'),
    openMenu: ui.tab, flyout: ui.flyout, flags: flags(), simple: ui.simple, levels: app.levels, activeLevel: app.activeLevel, selection: ui.selection, selectionTitle: selectionTitle() });
  $('ribbon-mode').textContent = ui.simple ? 'Show labels' : 'Hide labels';
  const dark = ui.theme === 'dark' || (ui.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('theme-mode').textContent = dark ? 'Light' : 'Dark';
}
// The command finder: matching commands under the box; Enter runs the first enabled one.
function renderFinder() {
  const box = $('cmd-results'), text = $('cmd-find').value, hits = findCommands(text, flags());
  box.hidden = !hits.length; if (!hits.length) { box.replaceChildren(); return; }
  const icon = (name) => { const t = document.createElement('template'); t.innerHTML = ICONS[name] ?? ''; return t.content.firstChild; };
  box.replaceChildren(...hits.map((c, i) => h('button', { type: 'button', role: 'option', 'aria-selected': String(i === 0), disabled: !c.enabled, onclick: () => runFound(c.id) }, icon(c.icon), c.label, h('small', {}, c.path))));
}
function runFound(id) { $('cmd-find').value = ''; $('cmd-results').hidden = true; run(id); }

// A schematic front for a library item: the catalog gives sizes and a type, not the door layout, so this is a guess from the type and the name.
function previewInput(prod, cfg) {
  const W = cfg.width, H = cfg.height, name = `${prod.name ?? ''}`.toLowerCase(), doors = W >= 30 ? 2 : 1;
  if (prod.type === 'wall') return { type: 'wall', width: W, height: H, doors };
  if (prod.type === 'tall') return { type: 'tall', width: W, height: H, doors };
  if (prod.corner) return { type: 'base', width: W, height: H, doors: 1 };
  if (/drawer/.test(name)) { const n = /4|four/.test(name) ? 4 : 3, top = 6, rest = (H - 4.5 - top - 1.5) / (n - 1); return { type: 'base', width: W, height: H, drawerFronts: [top, ...Array(n - 1).fill(rest)] }; }
  if (prod.sink || /sink/.test(name)) return { type: 'base', width: W, height: H, falseFronts: [6], doors };
  return { type: 'base', width: W, height: H, drawerFronts: [6], doors };
}
function renderPreview() {
  const box = $('lib-preview'); box.replaceChildren(); box.hidden = !ui.product;
  if (!ui.product) return;
  const prod = findProduct(catalog, ui.product), cfg = ui.config; if (!prod || !cfg) return;
  const sketch = h('div', { class: 'front-sketch' });
  try { sketch.innerHTML = frontSketch(frontLayout(previewInput(prod, cfg)), { maxWidth: 110, maxHeight: 120, label: `Schematic front of ${prod.sku}` }); } catch { sketch.textContent = ''; }
  box.append(sketch, h('div', { class: 'pv-text' }, h('strong', {}, prod.sku), h('div', {}, prod.name), h('div', { class: 'muted' }, `${fmtIn(cfg.width)} W × ${fmtIn(cfg.height)} H × ${fmtIn(cfg.depth)} D`), h('div', { class: 'muted' }, `${prod.type}${prod.corner ? `, ${prod.corner.kind} corner` : ''} · schematic front`)));
}
function renderCatalog() {
  const list = $('catalog-list'), groups = groupProducts(catalog, ui.search);
  renderPreview();
  const cfgBox = $('lib-config'); cfgBox.replaceChildren(); cfgBox.hidden = !ui.product; if (ui.product && ui.config) renderConfigurator(cfgBox);
  $('catalog-name').textContent = `${catalog.vendor.name.split(' (')[0]} · ${catalog.revision}`;
  list.replaceChildren(...(groups.length ? groups.map((g) => h('details', { open: true }, h('summary', {}, `${g.type} (${g.products.length})`),
    ...g.products.map((p) => {
      const cfg = safe(() => defaultConfig(catalog, p.sku)), r = cfg && configureProduct(catalog, p.sku, cfg);
      return h('button', { class: `prod${p.status === 'discontinued' ? ' disc' : ''}`, type: 'button', draggable: 'true', 'data-sku': p.sku, 'aria-pressed': String(ui.product === p.sku), title: 'Click to configure, or drag onto the plan' },
        h('span', { class: 'sku' }, p.sku), h('span', { class: 'nm' }, p.name), h('span', { class: 'pr' }, r?.valid && catalog.priced !== false ? `from ${money(r.priceCents)}` : ''));
    }))) : [h('p', { class: 'muted', style: 'padding:8px 10px' }, 'No items match.')]));
}

function renderPane(key) {
  const kind = ui.panes[key], body = $(`body-${key}`), extra = $(`extra-${key}`);
  const foot = $(`foot-${key}`);
  const planTabs = app.levels.length > 1 ? app.levels.slice().reverse().map((l) => h('button', { type: 'button', class: 'vtab', role: 'tab', 'data-view': 'plan', 'data-level': l.id, 'aria-selected': String(kind === 'plan' && l.id === app.activeLevel), title: `Floor plan of ${l.name}` }, l.name)) : [h('button', { type: 'button', class: 'vtab', role: 'tab', 'data-view': 'plan', 'aria-selected': String(kind === 'plan'), title: 'Floor plan' }, 'Floor plan')];
  $(`vtabs-${key}`).replaceChildren(...planTabs, ...VIEW_KINDS.filter(([v]) => v !== 'plan').map(([v, t]) => h('button', { type: 'button', class: 'vtab', role: 'tab', 'data-view': v, 'aria-selected': String(v === kind), title: t }, t)));
  extra.replaceChildren(); foot.replaceChildren();
  $(`pane-${key}`).classList.toggle('active', ui.layout !== 'single' && ui.active === key);
  if (kind !== '3d' && viewports[key]) { viewports[key].dispose(); delete viewports[key]; body.replaceChildren(); }
  if (kind === 'plan') {
    const fit = { width: Math.max(300, body.clientWidth - 2), height: Math.max(200, body.clientHeight - 2) };
    const keep = { x: body.scrollLeft, y: body.scrollTop };
    let include = [];
    if (ui.draw) {
      const pts = [...Object.values(app.view.project.walls).flatMap((w) => [w.start, w.end]), ...ui.draw.points];
      if (pts.length) { const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y); include = [{ x: Math.min(...xs) - 6, y: Math.min(...ys) - 6 }, { x: Math.max(...xs) + 6, y: Math.max(...ys) + 6 }]; }
    }
    const p = planView(app.view, { selection: ui.selection, units: ui.units, fit, show: planShow(), grid: ui.grid, zoom: ui.zoom, include, hint: !ui.draw, marks: ui.calib?.points ?? [], levelId: app.activeLevel });
    body._plan = p; body.classList.toggle('drawing', !!ui.draw || !!ui.calib);
    body.innerHTML = p.svg;
    body.scrollLeft = keep.x; body.scrollTop = keep.y;
    const svg = body.querySelector('svg');
    // a new, empty project gets a few clear ways to begin instead of a blank sheet
    if (!ui.draw && !ui.calib && !Object.keys(app.view.project.walls).length && !app.view.references.length && !app.view.arch.stairs.length && !app.view.arch.roofs.length && !app.arch.site.points.length) {
      const way = (cmd, title, text) => h('button', { type: 'button', class: 'start-way', onclick: () => run(cmd) }, h('strong', {}, title), h('span', {}, text));
      body.append(h('div', { class: 'start-card', role: 'region', 'aria-label': 'Ways to start' }, h('h2', {}, 'Start a design'),
        h('p', { class: 'muted' }, 'Pick one. You can mix them: trace a picture, then add rooms, cabinets, stairs and a roof.'),
        way('newRoom', 'A room of a known size', 'Type the width and depth. The walls and a floor appear at once.'),
        way('drawWalls', 'Draw walls', 'Click the corners, or type each wall length. Closed loops become rooms.'),
        way('addPhoto', 'Trace a picture', 'Add a photo or a floor-plan picture, set its scale from one known length, then Room > Trace walls.'),
        way('open', 'Open a saved project', 'Continue from a project file.')));
    }
    if (ui.draw) {
      svg.insertAdjacentHTML('beforeend', '<g class="overlay"></g>'); updateOverlay(body);
      const len = h('input', { id: 'draw-len', type: 'text', autocomplete: 'off', placeholder: `type a length, e.g. 12'6"`, 'aria-label': 'Wall length to place', onkeydown: (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        try { if (!e.target.value.trim()) finishDraw(false); else drawTyped(e.target.value); } catch (err) { toast(err.message, true); }
      } });
      extra.append(h('span', { class: 'drawhud' }, h('strong', {}, 'Draw walls'), len, h('small', { class: 'muted' }, 'click or type a length \u00b7 Shift: free angle \u00b7 Backspace: undo point \u00b7 Enter: finish \u00b7 Esc: cancel'),
        h('button', { type: 'button', class: 'ghost', onclick: () => run('drawWalls') }, 'Done')));
      if (ui.draw.refocus) { ui.draw.refocus = false; setTimeout(() => len.focus(), 0); }
    }
    extra.append(h('span', { class: 'navbar', role: 'group', 'aria-label': 'Plan navigation' },
      h('button', { type: 'button', 'aria-label': 'Zoom out', title: 'Zoom out (Ctrl + mouse wheel)', onclick: () => run('zoomOut') }, '\u2212'),
      h('button', { type: 'button', 'aria-label': 'Zoom in', title: 'Zoom in (Ctrl + mouse wheel)', onclick: () => run('zoomIn') }, '+'),
      h('button', { type: 'button', 'aria-label': 'Fit plan to view', title: 'Fit to view', onclick: () => run('zoomFit') }, 'Fit'),
      h('button', { type: 'button', 'aria-label': 'Grid', 'aria-pressed': String(ui.grid), title: 'Show or hide the grid', onclick: () => run('toggleGrid') }, 'Grid')));
    foot.append(...Object.entries(PLAN_VIEWS).map(([id, v]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(ui.planView === id), onclick: () => { ui.planView = id; render(); } }, v.label)));
    // the layer list: tick what the plan shows; any change makes a custom set that the presets can replace again
    const show = planShow();
    const placePop = (d) => { const pop = d.querySelector('.layers-pop'), r = d.querySelector('summary').getBoundingClientRect(); if (pop) { pop.style.right = `${Math.max(4, innerWidth - r.right)}px`; pop.style.bottom = `${innerHeight - r.top + 2}px`; } };
    foot.append(h('details', { class: 'layers', ontoggle: (e) => { ui.layersOpen = e.target.open; placePop(e.target); }, open: ui.layersOpen || null }, h('summary', { role: 'tab', 'aria-selected': String(ui.planView === 'custom'), title: 'Show or hide each layer of the plan' }, 'Layers'),
      h('div', { class: 'layers-pop', role: 'group', 'aria-label': 'Plan layers' }, ...LAYERS.map(([k, label]) => h('label', {}, h('input', { type: 'checkbox', 'data-layer': k, checked: show[k] !== false && (show[k] || k === 'photo') ? true : null, onchange: (e) => {
        ui.layers = { ...Object.fromEntries(LAYERS.map(([kk]) => [kk, show[kk] !== false && (show[kk] || kk === 'photo')])), [k]: e.target.checked }; ui.planView = 'custom'; render();
      } }), label)),
        h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'ghost', onclick: () => { ui.layers = null; ui.planView = 'all'; render(); } }, 'Show all')))));
    if (ui.layersOpen) placePop(foot.querySelector('.layers'));
    body._toWorld = (cx, cy) => { const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; const q = pt.matrixTransform(svg.getScreenCTM().inverse()); return p.toWorld(q.x, q.y); };
  } else if (kind === 'elevation') {
    const runs = app.view.runs, cur = runForSelection() ?? runById(ui.elevationRun) ?? runs.find((r) => r.items.length) ?? runs[0];
    if (!cur) { body.replaceChildren(h('p', { class: 'muted', style: 'padding:16px' }, 'Draw a room to see wall elevations.')); return; }
    extra.append(h('label', {}, 'Wall ', h('select', { 'aria-label': 'Wall to show', onchange: (e) => { ui.elevationRun = e.target.value; ui.selection = { type: 'wall', id: runById(e.target.value).wallId }; render(); } },
      ...runs.map((r, i) => h('option', { value: r.id, selected: r.id === cur.id }, `${i + 1}: ${fmtIn(r.lengthIn)} long${r.items.length ? `, ${r.items.length} item(s)` : ''}`)))));
    body.innerHTML = elevationSvg(cur, { scale: 4, selectedId: ui.selection?.type === 'item' && ui.selection.runId === cur.id ? ui.selection.itemId : null });
    // pointerdown, not click: the first press in a pane that is not active redraws it, which would swallow the click
    body.onpointerdown = (e) => { if (e.button !== 0) return; const hit = e.target.closest('[data-item]'); if (hit) select({ type: 'item', runId: cur.id, itemId: hit.dataset.item }); };
    const svg = body.querySelector('svg'); svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.maxHeight = '100%';
  } else if (kind === 'exterior') {
    extra.append(h('label', {}, 'Side ', h('select', { 'aria-label': 'Side of the house', onchange: (e) => { ui.face = e.target.value; render(); } }, ...Object.entries(FACES).map(([k, v]) => h('option', { value: k, selected: k === ui.face }, v.label)))));
    body.innerHTML = houseSvg(exteriorElevation(app.view, ui.face), { width: Math.max(400, body.clientWidth - 2), height: Math.max(260, body.clientHeight - 2), units: ui.units, uid: `ex${key}` });
  } else if (kind === 'section') {
    const stored = app.view.arch.sections.map((p) => p.section), list = stored.length ? stored : defaultSections(app.view), cur = list.find((s) => s.id === ui.sectionId) ?? list[0];
    extra.append(...(list.length ? [h('label', {}, 'Section ', h('select', { 'aria-label': 'Section to show', onchange: (e) => { ui.sectionId = e.target.value; render(); } }, ...list.map((s) => h('option', { value: s.id, selected: s.id === cur?.id }, s.name))))] : []),
      h('button', { type: 'button', title: 'Cut a new section through the house', onclick: () => run('addSection') }, '+ Section'));
    body.innerHTML = houseSvg(cur ? buildingSection(app.view, cur) : null, { width: Math.max(400, body.clientWidth - 2), height: Math.max(260, body.clientHeight - 2), units: ui.units, uid: `se${key}` });
  } else if (kind === '3d') {
    if (!viewports[key]) {
      if (!createViewport) { body.replaceChildren(h('p', { class: 'muted', style: 'padding:16px' }, '3D view is not available: Three.js did not load.')); return; }
      body.replaceChildren(); viewports[key] = createViewport(body);
    }
    const cams = app.view.arch.cameras;
    extra.append(h('label', {}, 'View ', h('select', { 'aria-label': 'Saved view', id: `cams-${key}`, onchange: (e) => { const c = cams.find((x) => x.id === e.target.value); if (c) viewports[key].setCameraState(c); e.target.value = ''; } }, h('option', { value: '' }, cams.length ? 'Saved views\u2026' : 'No saved views'), ...cams.map((c) => h('option', { value: c.id }, c.name)))),
      h('button', { type: 'button', title: 'Keep this camera position with the project', onclick: () => { ui.active = key; run('saveCamera'); } }, 'Save view'));
    const failed = viewports[key].update(app.view.project, app.view.runs, app.view.surfaces, app.view.trim, archNodes(), app.view.materials, app.view.arch.wallTypes, app.arch.rooms);
    if (failed && failed !== ui.lastViewFail) toast(`The 3D view could not be built: ${failed}`, true); ui.lastViewFail = failed ?? null;
    viewports[key].select(ui.selection?.type === 'item' ? ui.selection.itemId : null);
    const L = viewports[key].look; if (L.on !== ui.look.on || L.azimuth !== ui.look.azimuth || L.elevation !== ui.look.elevation) viewports[key].setLook({ on: ui.look.on, azimuth: ui.look.azimuth, elevation: ui.look.elevation });
  }
}

function field(label, control) { return [h('label', {}, label), control]; }
function optionName(group, value) { return catalog.options[group]?.[value]?.name ?? value; }

function renderConfigurator(box) {
  const prod = findProduct(catalog, ui.product), cfg = ui.config;
  const r = configureProduct(catalog, prod.sku, cfg);
  const change = (fn) => (e) => { fn(e.target.value); renderCatalog(); };
  const dimSel = (d) => h('select', { onchange: change((v) => { cfg[d] = Number(v); }) }, ...dimValues(prod.dims[d]).map((v) => h('option', { value: v, selected: v === cfg[d] }, fmtIn(v))));
  box.append(h('div', { class: 'kv' }, ...field('Width', dimSel('width')), ...field('Height', dimSel('height')), ...field('Depth', dimSel('depth')),
      ...Object.entries(prod.options ?? {}).filter(([g]) => !(g === 'hand' && prod.corner?.kind === 'blind')).flatMap(([g, vals]) => field(g.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
        h('select', { onchange: change((v) => { cfg.options[g] = v; }) }, ...vals.map((v) => h('option', { value: v, selected: cfg.options[g] === v }, optionName(g, v))))))),
    ...(prod.corner?.kind === 'blind' && prod.options?.hand ? [h('p', { class: 'muted' }, 'The blind side is set by the corner it goes into (R at the start of a wall, L at the end).')] : []),
    r.valid ? h('div', { class: 'price' }, money(r.priceCents)) : h('div', {}, ...r.problems.map((p) => h('div', { class: 'problem' }, p))),
    ...r.warnings.map((w) => h('div', { class: 'problem' }, w)),
    placeBox(prod),
    h('div', { class: 'btnrow' }, h('button', { class: 'primary', type: 'button', disabled: !r.valid || !app.view.runs.length, onclick: () => run('addItem') }, 'Add to wall'),
      h('button', { class: 'ghost', type: 'button', 'aria-pressed': String(!!ui.placeArmed), disabled: !r.valid || !app.view.runs.length, title: 'Then click a wall on the plan; the cabinet follows the pointer', onclick: () => { ui.placeArmed = !ui.placeArmed; render(); } }, 'Place by clicking'),
      h('button', { class: 'ghost', type: 'button', onclick: () => { ui.product = null; ui.config = null; ui.placeArmed = false; render(); } }, 'Done')),
    h('p', { class: 'muted' }, app.view.runs.length ? (ui.placeArmed ? 'Click a wall on the plan to place it there. Esc stops.' : 'Or drag the item onto the plan.') : 'Draw a room first.'));
}
// Where the item goes: a wall and, for a run cabinet, an offset from the start of that wall (blank: the next free spot); for a corner cabinet, which end.
function placeBox(prod) {
  const runs = app.view.runs; if (!runs.length) return null;
  const cur = runById(ui.placeRun) ?? runForSelection() ?? runs[0];
  const wallSel = h('select', { 'aria-label': 'Wall to place on', onchange: (e) => { ui.placeRun = e.target.value; } }, ...runs.map((r, i) => h('option', { value: r.id, selected: r.id === cur.id }, `Wall ${i + 1}: ${fmtIn(r.lengthIn)}${r.items.length ? `, ${r.items.length} item(s)` : ''}`)));
  const at = prod.corner
    ? h('select', { 'aria-label': 'Which corner', onchange: (e) => { ui.placeOffset = e.target.value; } }, h('option', { value: '', selected: !/^(start|end)$/.test(ui.placeOffset) }, 'The free corner'), h('option', { value: 'start', selected: ui.placeOffset === 'start' }, 'Corner at the start of the wall'), h('option', { value: 'end', selected: ui.placeOffset === 'end' }, 'Corner at the end of the wall'))
    : h('input', { type: 'text', 'aria-label': 'Offset from the start of the wall', placeholder: 'next free spot', value: /^(start|end)$/.test(ui.placeOffset) ? '' : ui.placeOffset, oninput: (e) => { ui.placeOffset = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); run('addItem'); } } });
  return h('div', { class: 'place' }, h('h4', {}, 'Place'), h('div', { class: 'kv' }, ...field('Wall', wallSel), ...field(prod.corner ? 'Corner' : 'Offset', at)));
}

// the front sketch and design summary of a shop-built cabinet, with the button for the designer
function shopDesignBlock(it) {
  const d = effectiveDesign(it, app.shopSettings), sketch = h('div', { class: 'front-sketch' });
  try { sketch.innerHTML = frontSketch(frontLayout(shopInput(it, app.shopSettings))); } catch { sketch.textContent = 'No sketch for this design'; }
  return h('div', { class: 'design' }, sketch, h('p', { class: 'muted', id: 'design-summary' }, `${describeDesign(d)}${d.custom ? '' : ' (catalog options)'}`),
    h('div', { class: 'btnrow' }, h('button', { class: 'primary', type: 'button', onclick: () => run('designCabinet') }, 'Design\u2026')));
}
function renderProps(box = $('props')) {
  box.replaceChildren();
  const s = ui.selection, v = app.view;
  if (s?.type === 'item') {
    const f = itemOf(s), it = f?.item, prod = it && findProduct(catalog, it.sku);
    if (it) {
      const widthSel = h('select', { onchange: (e) => run2(() => app.resize(s.runId, s.itemId, Number(e.target.value))) }, ...dimValues(prod.dims.width).map((w) => h('option', { value: w, selected: w === it.width }, fmtIn(w))));
      // height and depth can be changed where the catalog offers more than one size (the shop-built cabinets)
      const sizeSel = (key, now) => { const vals = dimValues(prod.dims[key]); return vals.length > 1 ? h('select', { 'aria-label': key === 'height' ? 'Height' : 'Depth', onchange: (e) => run2(() => app.reshape(s.runId, s.itemId, { [key]: Number(e.target.value) })) }, ...vals.map((x) => h('option', { value: x, selected: x === now }, fmtIn(x)))) : null; };
      const heightSel = sizeSel('height', it.top - it.bottom), depthSel = sizeSel('depth', it.depth);
      const pos = h('input', { type: 'text', value: formatLength(inchesToFeet(it.u)), 'aria-label': 'Position from the left end of the wall', onchange: (e) => run2(() => app.move(s.runId, s.itemId, feetToInches(parseLength(e.target.value)))) });
      box.append(h('h3', {}, `${it.code ?? it.sku} · ${it.snapshot.name}`),
        h('div', { class: 'kv' }, ...field('Size', h('span', {}, `${fmtIn(it.width)} x ${fmtIn(it.top - it.bottom)} x ${fmtIn(it.depth)}`)), ...field('Width', widthSel), ...(heightSel ? field('Height', heightSel) : []), ...(depthSel ? field('Depth', depthSel) : []), ...field('From left', pos),
          ...field('Mount', it.bottom > 0 ? h('input', { type: 'text', id: 'mount-height', value: fmtIn(it.bottom).replace('"', ''), 'aria-label': 'Mount height in inches, floor to the bottom of the cabinet', title: 'Inches from the floor to the bottom of the cabinet', onchange: (e) => run2(() => app.setMount(s.runId, s.itemId, toInches(e.target.value))) }) : h('span', {}, 'floor')),
          ...(cutOutRange(it) ? field('Appliance W x H', h('input', { type: 'text', id: 'appliance-size', 'aria-label': 'Size of the appliance, width x height in inches', title: 'The cut-out takes an appliance this wide and this high (printed in the Spec Book); type yours to check it',
            value: it.applianceSize ? `${fmtIn(it.applianceSize.width).replace('"', '')} x ${fmtIn(it.applianceSize.height).replace('"', '')}` : '', placeholder: `${fmtIn(cutOutRange(it).minWidth).replace('"', '')}-${fmtIn(cutOutRange(it).maxWidth).replace('"', '')} x ${fmtIn(cutOutRange(it).minHeight).replace('"', '')}-${fmtIn(cutOutRange(it).maxHeight).replace('"', '')}`,
            onchange: (e) => run2(() => { const t = e.target.value.trim(); if (!t) { app.setAppliance(s.runId, s.itemId, null); return; } const [w, hh, ...rest] = t.split(/\s*[x\u00d7,]\s*/i); if (!hh || rest.length) throw new Error('Type the appliance as width x height, for example 24 x 28'); app.setAppliance(s.runId, s.itemId, { width: toInches(w), height: toInches(hh) }); }) })) : []),
          ...(it.corner ? field('Corner', h('span', {}, { blind: 'blind corner', lazySusan: 'lazy susan', diagonal: 'diagonal corner' }[it.corner.kind])) : []),
          ...field('Price', h('strong', {}, money(it.priceCents)))),
        ...(isShopItem(it) ? [h('div', { class: 'opts' }, shopDesignBlock(it))] : Object.keys(it.snapshot.options).length ? [h('div', { class: 'kv opts' }, ...Object.entries(it.snapshot.options).flatMap(([g, val]) => field(g.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), h('span', {}, optionName(g, val)))))] : []),
        h('div', { class: 'btnrow' }, h('button', { class: 'danger', type: 'button', onclick: () => run('delete') }, 'Delete')));
    }
  } else if (s?.type === 'wall') {
    const w = v.project.walls[s.id], len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y), ops = Object.values(v.project.openings).filter((o) => o.wallId === w.id);
    box.append(h('h3', {}, 'Wall'), h('div', { class: 'kv' }, ...field('Length', h('input', { type: 'text', value: formatLength(len, ui.units), 'aria-label': 'Wall length', onchange: (e) => run2(() => app.resizeWall(w.id, parseLength(e.target.value))) })),
      ...field('Move wall', h('input', { type: 'text', placeholder: "+/- distance", 'aria-label': 'Move wall by', title: 'Positive moves toward the room, negative away', onchange: (e) => { const t = e.target.value; e.target.value = ''; if (t.trim()) run2(() => app.moveWall(w.id, parseSigned(t))); } })),
      ...field('Wall type', h('select', { 'aria-label': 'Wall type', onchange: (e) => run2(() => app.setWallType([w.id], e.target.value || null)) }, h('option', { value: '' }, w.type ? 'Plain wall' : 'Plain wall (no layers)'), ...app.wallTypeList.map((x) => h('option', { value: x.id, selected: x.id === w.type }, x.label)))), ...field('Thickness', h('span', {}, fmt(w.thickness))), ...field('Height', h('span', {}, fmt(w.height))), ...field('Openings', h('span', {}, ops.length ? ops.map((o) => `${o.kind} ${fmt(o.width)}`).join(', ') : 'none'))),
      ...(w.verified === false ? [h('p', { class: 'muted', id: 'wall-unverified' }, 'Traced from a photo and not measured. Type its measured length above, or confirm it as it is.'), h('div', { class: 'btnrow' }, h('button', { class: 'ghost', type: 'button', onclick: () => run2(() => app.confirmWall(w.id)) }, 'Confirm measurement'))] : []),
      h('div', { class: 'btnrow' }, h('button', { class: 'ghost', type: 'button', onclick: () => run('addDoor') }, 'Add door'), h('button', { class: 'ghost', type: 'button', onclick: () => run('addWindow') }, 'Add window')));
  } else if (s?.type === 'opening') {
    const o = v.project.openings[s.id];
    const sizeInput = (label, now, key) => h('input', { type: 'text', value: formatLength(now, ui.units), 'aria-label': `${o.kind === 'door' ? 'Door' : 'Window'} ${label.toLowerCase()}`, onchange: (e) => run2(() => app.resizeOpening(o.id, { [key]: parseLength(e.target.value) })) });
    const typeSel = h('select', { 'aria-label': `${o.kind === 'door' ? 'Door' : 'Window'} type`, onchange: (e) => run2(() => app.updateOpening(o.id, { type: e.target.value })) }, ...(o.type ? [] : [h('option', { value: '', selected: true }, 'Custom size')]), ...openingTypesFor(o.kind).map((x) => h('option', { value: x.id, selected: x.id === o.type }, `${x.group ? `${x.group}: ` : ''}${x.name}`)));
    const casingSel = (key, label, outside) => h('select', { 'aria-label': label, onchange: (e) => run2(() => app.updateOpening(o.id, { [key]: e.target.value })) }, ...CASINGS.filter((c) => outside || !c.exterior).map((c) => h('option', { value: c.id, selected: (o[key] ?? 'none') === c.id }, c.name)));
    const lib = openingType(o.type), swings = o.kind === 'door' && (!lib || lib.operation === 'swing' || lib.operation === 'double-swing');
    const hingeSel = h('select', { 'aria-label': 'Hinge side', onchange: (e) => run2(() => app.updateOpening(o.id, { hinge: e.target.value })) }, ...[['start', 'At the start of the wall'], ['end', 'At the end of the wall']].map(([val, txt]) => h('option', { value: val, selected: (o.hinge ?? 'start') === val }, txt)));
    const swingSel = h('select', { 'aria-label': 'Swing side', onchange: (e) => run2(() => app.updateOpening(o.id, { swing: e.target.value })) }, ...[['left', 'Left of the wall direction (into the room)'], ['right', 'Right of the wall direction']].map(([val, txt]) => h('option', { value: val, selected: (o.swing ?? 'left') === val }, txt)));
    box.append(h('h3', {}, o.kind === 'door' ? 'Door' : 'Window'), h('div', { class: 'kv' }, ...field('Type', typeSel), ...(openingType(o.type)?.operation === 'bay' ? field('Projects to', h('select', { 'aria-label': 'Side the bay projects to', onchange: (e) => run2(() => app.updateOpening(o.id, { outside: e.target.value })) }, ...[['right', 'The right of the wall direction (outside a room drawn counter-clockwise)'], ['left', 'The left']].map(([val, txt]) => h('option', { value: val, selected: (o.outside ?? 'right') === val }, txt)))) : []), ...field('Casing inside', casingSel('casing', 'Casing on the inside', false)), ...field('Casing outside', casingSel('casingOut', 'Casing on the outside', true)), ...(swings && lib?.operation !== 'double-swing' ? field('Hinge', hingeSel) : []), ...(swings ? field('Swings', swingSel) : []), ...field('Width', sizeInput('Width', o.width, 'width')), ...field('Height', sizeInput('Height', o.height, 'height')), ...field('Sill', sizeInput('Sill', o.sill, 'sill')), ...field('Offset', h('span', {}, fmt(o.offset)))),
      ...(o.verified === false ? [h('p', { class: 'muted', id: 'opening-unverified' }, 'Placed over a photo and not measured. Type its measured size above, or confirm it as it is.'), h('div', { class: 'btnrow' }, h('button', { class: 'ghost', type: 'button', id: 'opening-confirm', onclick: () => run2(() => app.confirmOpening(o.id)) }, 'Confirm measurement'))] : []),
      h('div', { class: 'btnrow' }, h('button', { class: 'danger', type: 'button', onclick: () => run('delete') }, 'Delete')));
  }
  else if (s?.type === 'arch') archUi.renderProps(box, s);
  if (!box.children.length && !s) { const list = archUi.summary(); if (list) box.append(list); }
  if (!box.children.length) box.append(h('p', { class: 'muted' }, Object.keys(v.project.walls).length ? 'Click a wall, door, window or cabinet to edit it, or pick an item in the catalog.' : 'Start with Room > New room.'));
}
async function run2(fn) { try { fn(); } catch (e) { toast(e.message, true); renderProps(); } }

function renderLists() {
  const v = app.view, cur = catalog.currency;
  $('list-total').textContent = v.schedule.totalQty ? `${v.schedule.totalQty} item(s)` : '';
  $('itemlist').replaceChildren(v.schedule.rows.length ? h('table', { class: 'list' }, h('tr', {}, h('th', {}, 'Mark'), h('th', {}, 'Code'), h('th', {}, 'Size'), h('th', { class: 'n' }, 'Qty'), h('th', { class: 'n' }, 'Total')),
    ...v.schedule.rows.map((r) => { const [runId, itemId] = r.locations.split(' ')[0].split(':'); return h('tr', { tabindex: '0', style: 'cursor:pointer', onclick: () => select({ type: 'item', runId, itemId }) }, h('td', {}, r.mark), h('td', {}, r.sku), h('td', {}, r.size), h('td', { class: 'n' }, String(r.qty)), h('td', { class: 'n' }, money(r.totalCents))); }))
    : h('p', { class: 'muted' }, 'No items placed yet.'));
  if (v.surfaces) {
    const sf = v.surfaces, priced = (c) => (c ? formatMoney(c, 'USD') : '');
    const note = (t) => [t.pieces > 1 ? `${t.pieces} pieces` : '', t.cutouts.length ? `${t.cutouts.length} cutout${t.cutouts.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
    $('itemlist').append(h('table', { class: 'list', style: 'margin-top:10px' }, h('tr', {}, h('th', { colspan: 3 }, `Countertops \u00b7 ${sf.settings.material}`)),
      ...sf.tops.map((t) => h('tr', {}, h('td', {}, `${t.kind === 'L' ? 'L-shaped, walls ' : 'Wall '}${t.walls.join(' + ')}`, note(t) ? h('div', { class: 'muted' }, note(t)) : null), h('td', { class: 'n' }, `${t.areaSqFt.toFixed(1)} sq ft`), h('td', { class: 'n' }, priced(t.priceCents)))),
      ...(sf.backsplashes.length ? [h('tr', {}, h('td', {}, `Backsplash (${sf.settings.backsplash.style})`), h('td', { class: 'n' }, `${sf.totals.backsplashAreaSqFt.toFixed(1)} sq ft`), h('td', { class: 'n' }, priced(sf.totals.backsplashCents)))] : []),
      ...(sf.tops.length ? [] : [h('tr', {}, h('td', { colspan: 3, class: 'muted' }, 'No base cabinets to put a top on yet.'))])));
  }
  if (v.trim) {
    const tr = v.trim, t = tr.totals, ft = (inches) => `${inchesToFeet(inches).toFixed(1)} ft`, priced = (c) => (c ? formatMoney(c, 'USD') : '');
    const sizes = new Map();
    for (const p of tr.endPanels) { const k = `${fmtIn(p.lengthIn)} x ${fmtIn(p.widthIn)} x ${fmtIn(p.thickness)}`; sizes.set(k, (sizes.get(k) ?? 0) + 1); }
    const mitres = tr.crown.boards.reduce((a, b) => a + b.mitres, 0);
    $('itemlist').append(h('table', { class: 'list', style: 'margin-top:10px' }, h('tr', {}, h('th', { colspan: 3 }, 'Trim')),
      ...(tr.toeKick.boards.length ? [h('tr', {}, h('td', {}, `Toe kick, ${tr.toeKick.boards.length} board${tr.toeKick.boards.length > 1 ? 's' : ''}`, h('div', { class: 'muted' }, `${ft(t.toeKickIn)} measured, ${ft(t.toeKickOrderIn)} to order`)), h('td', { class: 'n' }, ft(t.toeKickIn)), h('td', { class: 'n' }, priced(t.toeKickCents)))] : []),
      ...(tr.endPanels.length ? [h('tr', {}, h('td', {}, `End panels, ${tr.endPanels.length}`, h('div', { class: 'muted' }, [...sizes].map(([k, n]) => `${n} \u00d7 ${k}`).join('; '))), h('td', { class: 'n' }, `${t.endPanelAreaSqFt.toFixed(1)} sq ft`), h('td', { class: 'n' }, priced(t.endPanelCents)))] : []),
      ...(tr.crown.boards.length ? [h('tr', {}, h('td', {}, `Crown, ${tr.crown.boards.length} run${tr.crown.boards.length > 1 ? 's' : ''}`, h('div', { class: 'muted' }, `${ft(t.crownIn)} measured, ${ft(t.crownOrderIn)} to order${mitres ? `, ${mitres} mitre${mitres > 1 ? 's' : ''}` : ''}`)), h('td', { class: 'n' }, ft(t.crownIn)), h('td', { class: 'n' }, priced(t.crownCents)))] : []),
      ...(tr.toeKick.boards.length + tr.endPanels.length + tr.crown.boards.length ? [] : [h('tr', {}, h('td', { colspan: 3, class: 'muted' }, 'No cabinets to trim yet.'))])));
  }
  if (v.cutList) {
    const cl = v.cutList, t = cl.totals;
    $('itemlist').append(h('table', { class: 'list', style: 'margin-top:10px' }, h('tr', {}, h('th', { colspan: 3 }, 'Cut list')),
      h('tr', { tabindex: '0', style: 'cursor:pointer', onclick: cmdCutList }, h('td', {}, `${t.cabinets} shop-built cabinet${t.cabinets === 1 ? '' : 's'}`, h('div', { class: 'muted' }, `${t.parts} parts, ${t.sheets} sheet${t.sheets === 1 ? '' : 's'}; click for the full list`)), h('td', { class: 'n' }, `${inchesToFeet(t.bandingIn).toFixed(0)} ft banding`), h('td', { class: 'n' }, t.cents ? formatMoney(t.cents, 'USD') : ''))));
  }
  const warns = v.warnings;
  $('check-count').textContent = warns.length ? `${warns.length} to review` : '';
  $('checks').replaceChildren(...(warns.length ? warns.map((w) => h('li', { class: 'warn' }, w)) : [h('li', { class: 'ok' }, 'No problems found.')]));
}

function renderBrowser() {
  const v = app.view, cur = catalog.currency;
  const sel = ui.selection, isSel = (t, id) => sel?.type === t && (t === 'item' ? sel.itemId === id : sel.id === id);
  const node = (label, note, t, id, onclick) => h('button', { type: 'button', class: 'node', 'aria-current': String(isSel(t, id)), onclick }, label, note ? h('small', {}, note) : null);
  const walls = Object.values(v.project.walls);
  $('browser').replaceChildren(walls.length ? h('div', {},
    h('details', { open: true }, h('summary', {}, `Rooms (${v.rooms.length})`),
      ...v.rooms.map((r, i) => h('div', { class: 'node', style: 'cursor:default' }, `Room ${i + 1}`, h('small', {}, `${Math.round(r.area)} sq ft`)))),
    h('details', { open: true }, h('summary', {}, `Walls (${walls.length})`),
      ...walls.map((w, i) => {
        const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y), ops = Object.values(v.project.openings).filter((o) => o.wallId === w.id), run = v.runs.find((r) => r.wallId === w.id);
        return h('details', { open: !!(ops.length || run?.items.length) }, h('summary', { onclick: () => select({ type: 'wall', id: w.id }) }, `Wall ${i + 1}`, h('small', { class: 'muted', style: 'margin-left:6px' }, formatLength(L, ui.units))),
          ...ops.map((o) => node(o.kind === 'door' ? 'Door' : 'Window', formatLength(o.width, ui.units), 'opening', o.id, () => select({ type: 'opening', id: o.id }))),
          ...(run?.items ?? []).map((it) => node(it.code ?? it.sku, `${fmtIn(it.width)} \u00b7 ${money(it.priceCents)}`, 'item', it.id, () => select({ type: 'item', runId: run.id, itemId: it.id }))));
      }))) : h('p', { class: 'muted', style: 'padding:8px 10px' }, 'Nothing in the design yet.'));
}

function renderTimeline() {
  const { labels, position } = app.history, box = $('timeline');
  box.replaceChildren(h('span', { class: 'tl-label' }, 'History'),
    h('button', { type: 'button', 'aria-current': position === 0 ? 'step' : null, title: 'Go back to the start', onclick: () => run2(() => app.goTo(0)) }, 'Start'),
    ...labels.map((l, i) => h('button', { type: 'button', class: i + 1 > position ? 'future' : '', 'aria-current': i + 1 === position ? 'step' : null, title: `Go to the state after: ${l}`, onclick: () => run2(() => app.goTo(i + 1)) }, l)));
  const cur = box.querySelector('[aria-current]'); cur?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

// Right-click menu on the plan: what you can do with whatever is under the pointer.
function showContextMenu(e, hit) {
  const m = $('ctx'), items = [];
  const add = (label, fn, cls = '') => items.push(h('button', { type: 'button', role: 'menuitem', class: cls, onclick: () => { hideContextMenu(); fn(); } }, label));
  const head = (t) => items.push(h('div', { class: 'ctx-head' }, t));
  const sep = () => items.push(h('hr'));
  if (hit?.type === 'item') { const it = itemOf(hit)?.item; head(it?.code ?? it?.sku ?? 'Cabinet'); add('Properties\u2026', () => { select(hit); openPropDialog(); }); add('Pack wall left', () => { select(hit); run('pack'); }); add('Add fillers', () => { select(hit); run('addFillers'); }); add('Show gaps', () => { select(hit); run('gaps'); }); if (isShopItem(it)) add('Design cabinet\u2026', () => { select(hit); run('designCabinet'); }); sep(); add('Delete', () => { select(hit); run('delete'); }, 'danger'); }
  else if (hit?.type === 'opening') { head(app.view.project.openings[hit.id]?.kind === 'door' ? 'Door' : 'Window'); add('Properties\u2026', () => { select(hit); openPropDialog(); }); sep(); add('Delete', () => { select(hit); run('delete'); }, 'danger'); }
  else if (hit?.type === 'wall') { head('Wall'); add('Wall length\u2026', () => { select(hit); run('wallLength'); }); add('Move wall\u2026', () => { select(hit); run('moveWall'); }); add('Add door\u2026', () => { select(hit); run('addDoor'); }); add('Add window\u2026', () => { select(hit); run('addWindow'); }); sep(); add('Wall types\u2026', () => { select(hit); run('wallTypes'); }); add('Material\u2026', () => { select(hit); run('selectionMaterial'); }); add('Dimension', () => { select(hit); run('addDimension'); }); }
  else if (hit?.type === 'arch') { select(hit); head(selectionTitle()); add('Properties\u2026', () => { select(hit); openPropDialog(); }); const f = flags(); if (f.materialTarget) add('Material\u2026', () => run('selectionMaterial')); if (hit.kind === 'roofs') { add('Add dormer\u2026', () => run('addDormer')); add('Add skylight\u2026', () => run('addSkylight')); } if (f.canDelete) { sep(); add('Delete', () => run('delete'), 'danger'); } }
  else { head('Plan'); add('New room\u2026', () => run('newRoom')); add(ui.draw ? 'Stop drawing walls' : 'Draw walls', () => run('drawWalls')); add('Add level\u2026', () => run('addLevel')); sep(); add(ui.grid ? 'Hide grid' : 'Show grid', () => run('toggleGrid')); add('Fit to view', () => run('zoomFit')); add('Layers\u2026', () => { ui.layersOpen = true; render(); }); }
  if (hit) select(hit);
  m.replaceChildren(...items); m.hidden = false;
  m.style.left = `${Math.min(e.clientX, innerWidth - 210)}px`; m.style.top = `${Math.min(e.clientY, innerHeight - 40 - items.length * 30)}px`;
  m.querySelector('button')?.focus();
}
const hideContextMenu = () => { $('ctx').hidden = true; };

function renderStatus() {
  const s = ui.selection, v = app.view;
  $('st-sel').textContent = ui.draw ? (ui.draw.points.length ? `Drawing walls: ${ui.draw.points.length} point(s) placed` : 'Drawing walls: click a start point') : ui.pickWall ? `Click the wall for the ${ui.pickWall === 'addDoor' ? 'door' : 'window'} (Esc stops)` : ui.placeArmed && ui.product ? `Placing ${ui.product}: click a wall (Esc stops)` : selectionTitle();
  $('st-units').textContent = ui.units === 'imperial' ? 'Feet and inches' : 'Metric display';
  $('st-total').textContent = v.schedule.totalQty && (catalog.priced !== false || surfaceLines().some((l) => l.priced)) ? `${catalog.priced === false ? 'Extras' : 'Total'} ${grandTotal()}` : '';
  $('docname').textContent = v.project.name;
}

function render() {
  validSelection();
  $('workspace').classList.toggle('no-dock', !ui.catalogOpen && !ui.sideOpen); $('workspace').classList.toggle('no-palette', !ui.paletteOpen);
  $('dock').classList.toggle('no-catalog', !ui.catalogOpen); $('dock').classList.toggle('no-side', !ui.sideOpen);
  $('work').classList.toggle('single', ui.layout === 'single'); $('work').classList.toggle('side', ui.layout === 'side');
  for (const k of ['a', 'b']) $(`body-${k}`).classList.toggle('placing-cab', !!((ui.placeArmed && ui.product) || ui.pickWall) && ui.panes[k] === 'plan');
  $('workspace').style.setProperty('--dock-w', `${ui.dockW}px`);
  renderShellNow(); renderCatalog(); renderBrowser(); renderTimeline(); renderPane('a'); if (ui.layout !== 'single') renderPane('b'); else if (viewports.b) { viewports.b.dispose(); delete viewports.b; $('body-b').replaceChildren(); }
  renderProps(); renderLists(); renderStatus(); renderPropDialog();
  safe(() => localStorage.setItem(LAYOUT_KEY, JSON.stringify(pickLayout(ui))));      // the arrangement of the screen is remembered
  try { writeSafe(localStorage, autosaveKey(), app.save()); autosaveFailed = false; }
  catch (e) { if (!autosaveFailed && e?.name !== 'SecurityError') toast(`Autosave failed (${e.message}). Use File > Save to keep your work.`, true); autosaveFailed = true; }
}
function select(sel) {
  ui.selection = sel;
  if (sel?.type === 'item') ui.elevationRun = sel.runId;
  render();
}

// ---------- the properties dialog ----------
// Double-click (or Properties) opens the selection's properties in a dialog with tabs: General, Options, Material, Checks. The same controls as the dock; it redraws with every change.
function openPropDialog() { if (!ui.selection) return; ui.propTab = ui.propTab ?? 'general'; $('propdlg').showModal(); renderPropDialog(); }
function closePropDialog() { const d = $('propdlg'); if (d.open) d.close(); }
function renderPropDialog() {
  const d = $('propdlg'); if (!d.open) return; if (!ui.selection) return closePropDialog();
  const general = h('div'); renderProps(general);
  const opts = [...general.querySelectorAll('.opts')]; opts.forEach((n) => n.remove());
  const f = flags(), s = ui.selection, title = selectionTitle(), code = s.type === 'item' ? (itemOf(s)?.item?.code ?? itemOf(s)?.item?.sku ?? '') : '';
  const warns = app.view.warnings.filter((w) => !code || w.includes(code));
  const material = f.materialTarget ? h('div', {}, h('p', {}, 'The material this is drawn with in 3D and carried into the GLB.'), h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'primary', onclick: () => { closePropDialog(); run('selectionMaterial'); } }, 'Choose material\u2026')))
    : h('p', { class: 'muted' }, s.type === 'item' ? 'A cabinet takes its finish from its options. Materials apply to walls, roofs and stairs.' : 'Materials apply to walls, roofs and stairs.');
  const tabs = [['general', 'General', general], ['options', 'Options', opts.length ? h('div', {}, ...opts) : h('p', { class: 'muted' }, 'No options for this.')], ['material', 'Material', material],
    ['checks', `Checks${warns.length ? ` (${warns.length})` : ''}`, warns.length ? h('ul', { id: 'pd-checks' }, ...warns.map((w) => h('li', { class: 'warn' }, w))) : h('p', { class: 'muted' }, 'No problems found for this.')]];
  if (!tabs.some(([id]) => id === ui.propTab)) ui.propTab = 'general';
  $('pd-title').textContent = title;
  $('pd-tabs').replaceChildren(...tabs.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === ui.propTab), onclick: () => { ui.propTab = id; renderPropDialog(); } }, label)));
  $('pd-body').replaceChildren(tabs.find(([id]) => id === ui.propTab)[2]);
}

// ---------- events ----------
function bind() {
  $('pd-close').addEventListener('click', closePropDialog);
  $('propdlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) closePropDialog(); });
  document.addEventListener('click', (e) => {
    const rb = e.target.closest('.rb'); if (rb) { if (rb.disabled) return; const cmd = rb.dataset.cmd ?? rb.dataset.tool; closeMenus(); return void run(cmd); }
    const more = e.target.closest('[data-more]'); if (more) { ui.tab = null; ui.flyout = ui.flyout === more.dataset.more ? null : more.dataset.more; return renderShellNow(); }
    const tool = e.target.closest('[data-tool]'); if (tool) { if (!tool.disabled) run(tool.dataset.tool); return; }
    const tab = e.target.closest('[data-tab]'); if (tab) { ui.flyout = null; ui.tab = tab.dataset.tab; return renderShellNow(); }
    if (!e.target.closest('#ribbon, #flyout, #tabs')) closeMenus();
    if (!e.target.closest('#finder')) $('cmd-results').hidden = true;
  });
  // with a menu open, pointing at another title switches to it
  $('tabs').addEventListener('mouseover', (e) => { const t = e.target.closest('[data-tab]'); if (t && ui.tab && ui.tab !== t.dataset.tab) { ui.tab = t.dataset.tab; renderShellNow(); } });
  $('toolbars').addEventListener('change', (e) => { if (e.target.dataset.levelPick) { app.setActiveLevel(e.target.value); ui.selection = null; render(); } });
  // pointing at a tool says in the status bar what it does and where it lives
  document.addEventListener('mouseover', (e) => {
    const b = e.target.closest('[data-tool], [data-cmd], .vtab, [data-tab]'); const hint = $('st-hint');
    if (!b) { hint.textContent = ''; return; }
    const c = COMMANDS.get(b.dataset.tool ?? b.dataset.cmd);
    hint.textContent = c ? `${c.label} \u2014 ${c.path}${b.disabled ? ' (not available now)' : ''}` : b.title || b.textContent;
  });
  const resize = $('dock-resize');
  resize.addEventListener('pointerdown', (e) => {
    e.preventDefault(); resize.setPointerCapture(e.pointerId); resize.classList.add('active');
    const move = (ev) => { ui.dockW = Math.round(Math.max(240, Math.min(innerWidth - ev.clientX, 720))); $('workspace').style.setProperty('--dock-w', `${ui.dockW}px`); };
    const up = () => { resize.classList.remove('active'); resize.removeEventListener('pointermove', move); resize.removeEventListener('pointerup', up); render(); };
    resize.addEventListener('pointermove', move); resize.addEventListener('pointerup', up);
  });
  resize.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); ui.dockW = Math.max(240, Math.min(ui.dockW + (e.key === 'ArrowLeft' ? 24 : -24), 720)); render(); } });
  $('cmd-find').addEventListener('input', renderFinder);
  $('cmd-find').addEventListener('focus', renderFinder);
  $('cmd-find').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; $('cmd-results').hidden = true; e.target.blur(); }
    else if (e.key === 'Enter') { const hit = $('cmd-results').querySelector('button:not(:disabled)'); if (hit) hit.click(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); $('cmd-results').querySelector('button:not(:disabled)')?.focus(); }
  });
  $('cmd-results').addEventListener('keydown', (e) => { const b = e.target.closest('button'); if (!b) return; if (e.key === 'ArrowDown') { e.preventDefault(); (b.nextElementSibling ?? b)?.focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); (b.previousElementSibling ?? $('cmd-find')).focus(); } });
  $('theme-mode').addEventListener('click', () => { const dark = ui.theme === 'dark' || (ui.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); setTheme(dark ? 'light' : 'dark'); });
  // the splitter between the library and the properties in the dock
  const split = $('dock-split');
  split.addEventListener('pointerdown', (e) => {
    e.preventDefault(); split.setPointerCapture(e.pointerId); split.classList.add('active');
    const top = $('dock').getBoundingClientRect().top;
    const move = (ev) => { const px = Math.max(120, Math.min(ev.clientY - top, $('dock').clientHeight - 140)); $('dock').style.setProperty('--dock-top', `${px}px`); };
    const up = () => { split.classList.remove('active'); split.removeEventListener('pointermove', move); split.removeEventListener('pointerup', up); render(); };
    split.addEventListener('pointermove', move); split.addEventListener('pointerup', up);
  });
  split.addEventListener('keydown', (e) => { const cur = parseFloat(getComputedStyle($('dock')).getPropertyValue('--dock-top')) || $('catalog-panel').clientHeight; if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); $('dock').style.setProperty('--dock-top', `${Math.max(120, cur + (e.key === 'ArrowUp' ? -24 : 24))}px`); render(); } });
  document.querySelectorAll('[data-ltab]').forEach((b) => b.addEventListener('click', () => {
    ui.ltab = b.dataset.ltab;
    document.querySelectorAll('[data-ltab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $('ltab-catalog').hidden = ui.ltab !== 'catalog'; $('ltab-browser').hidden = ui.ltab !== 'browser';
  }));
  document.addEventListener('click', (e) => { if (!e.target.closest('#ctx')) hideContextMenu(); });
  document.addEventListener('scroll', hideContextMenu, true);
  const pick = $('catalog-select');
  pick.replaceChildren(...CATALOGS.map((c) => h('option', { value: c.id }, c.label))); pick.value = catalogId;
  pick.addEventListener('change', () => { safe(() => localStorage.setItem('designapp.catalog', pick.value)); const u = new URL(location.href); u.searchParams.delete('catalog'); location.href = u.href; });
  $('ribbon-mode').addEventListener('click', () => run('toggleLabels'));
  $('catalog-search').addEventListener('input', (e) => { ui.search = e.target.value; renderCatalog(); });
  $('catalog-list').addEventListener('click', (e) => {
    const b = e.target.closest('.prod'); if (!b) return;
    ui.product = b.dataset.sku; ui.config = { sku: ui.product, ...defaultConfig(catalog, ui.product) }; ui.placeArmed = app.view.runs.length > 0; render();
    if (ui.placeArmed) toast(`${ui.product}: click a wall on the plan to place it, or Add to wall. Esc stops.`);
  });
  $('catalog-list').addEventListener('dragstart', (e) => { const b = e.target.closest('.prod'); if (b) { e.dataTransfer.setData('text/plain', b.dataset.sku); e.dataTransfer.effectAllowed = 'copy'; } });
  for (const key of ['a', 'b']) {
    $(`vtabs-${key}`).addEventListener('click', (e) => { const t = e.target.closest('[data-view]'); if (!t) return; if (t.dataset.level && t.dataset.level !== app.activeLevel) { app.setActiveLevel(t.dataset.level); ui.selection = null; } ui.panes[key] = t.dataset.view; ui.active = key; render(); });
    const body = $(`body-${key}`);
    body.addEventListener('pointerdown', () => { if (ui.active !== key) { ui.active = key; renderPane('a'); if (ui.layout !== 'single') renderPane('b'); renderShellNow(); } }, true);
    body.addEventListener('click', (e) => {
      if (ui.panes[key] !== 'plan' || body._suppressClick) return;
      if (ui.draw) { try { drawClick(e, body); } catch (err) { toast(err.message, true); } return; }
      if (ui.calib) { calibClick(e, body).catch((err) => { ui.calib = null; toast(err.message, true); render(); }); return; }
      if (ui.placing) { archUi.placeClick(body, e); return; }
      if (ui.placeArmed && ui.product && body._toWorld) { try { placeAtPoint(ui.product, ui.config, body._toWorld(e.clientX, e.clientY)); toast(`Placed ${ui.product}`); } catch (err) { toast(err.message, true); } return; }
      const hit = e.target.closest('[data-item]'), wall = e.target.closest('[data-wall]'), op = e.target.closest('[data-opening]'), ar = e.target.closest('[data-arch]');
      if (ui.pickWall && wall) { const k = ui.pickWall; ui.pickWall = null; ui.selection = { type: 'wall', id: wall.dataset.wall }; run(k); return; }
      const next = ar ? (([kind, id]) => ({ type: 'arch', kind, id }))(ar.dataset.arch.split(':')) : hit ? { type: 'item', runId: hit.dataset.run, itemId: hit.dataset.item } : op ? { type: 'opening', id: op.dataset.opening } : wall ? { type: 'wall', id: wall.dataset.wall } : null;
      // a second click on the same thing within half a second is a double-click: the plan redraws between the clicks, so the browser's own dblclick never fires
      const now = performance.now(), again = next && ui.lastClick && now - ui.lastClick.t < 500 && JSON.stringify(ui.lastClick.sel) === JSON.stringify(next);
      ui.lastClick = { t: now, sel: next };
      select(next);
      if (again) openPropDialog();
    });
    body.addEventListener('dblclick', (e) => {
      if (ui.panes[key] !== 'plan') return;
      if (ui.draw) { try { finishDraw(false); } catch (err) { toast(err.message, true); } return; }
    });
    body.addEventListener('contextmenu', (e) => {
      if (ui.panes[key] !== 'plan') return;
      e.preventDefault();
      if (ui.draw) { try { finishDraw(false); } catch (err) { toast(err.message, true); } return; }
      const it = e.target.closest('[data-item]'), op = e.target.closest('[data-opening]'), w = e.target.closest('[data-wall]'), ar = e.target.closest('[data-arch]');
      const archHit = ar && (([kind, id]) => ({ type: 'arch', kind, id }))(ar.dataset.arch.split(':'));
      showContextMenu(e, archHit ?? (it ? { type: 'item', runId: it.dataset.run, itemId: it.dataset.item } : op ? { type: 'opening', id: op.dataset.opening } : w ? { type: 'wall', id: w.dataset.wall } : null));
    });
    body.addEventListener('wheel', (e) => { if (ui.panes[key] === 'plan' && e.ctrlKey) { e.preventDefault(); run(e.deltaY < 0 ? 'zoomIn' : 'zoomOut'); } }, { passive: false });
    // ---- drag a cabinet along its wall, or onto another wall
    let drag = null, odrag = null;
    body.addEventListener('pointerdown', (e) => {
      if (ui.draw || ui.placeArmed || e.button !== 0 || ui.panes[key] !== 'plan' || !body._toWorld) return;
      const opHit = e.target.closest('[data-opening]');
      if (opHit) {            // a door or window: slide it along its wall
        const op = app.view.project.openings[opHit.dataset.opening], w = op && app.view.project.walls[op.wallId]; if (!w) return;
        const L = wallLength(w), p = body._toWorld(e.clientX, e.clientY);
        odrag = { id: op.id, w, L, dir: { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L }, width: op.width, offset0: op.offset, offset: op.offset, grab: ((p.x - w.start.x) * (w.end.x - w.start.x) + (p.y - w.start.y) * (w.end.y - w.start.y)) / L - op.offset, x: e.clientX, y: e.clientY, moved: false, pointerId: e.pointerId };
        return;
      }
      const hit = e.target.closest('[data-item]'); if (!hit) return;
      const run0 = runById(hit.dataset.run), item = run0?.items.find((i) => i.id === hit.dataset.item); if (!item) return;
      const n = nearestRun([run0], body._toWorld(e.clientX, e.clientY));
      drag = { runId: run0.id, itemId: item.id, x: e.clientX, y: e.clientY, grab: n.u - item.u, moved: false, state: null, pointerId: e.pointerId };
    });
    const openingMove = (e) => {
      const d = odrag; if (!d) return;
      if (!d.moved) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return; d.moved = true; body.setPointerCapture?.(d.pointerId); }
      const p = body._toWorld(e.clientX, e.clientY), u = ((p.x - d.w.start.x) * d.dir.x + (p.y - d.w.start.y) * d.dir.y) - d.grab;
      d.offset = Math.min(Math.max(Math.round(u * 4) / 4, 0), d.L - d.width);                 // quarter-foot steps (3 in), kept on the wall
      const el = body.querySelector(`[data-opening="${d.id}"]`);
      if (el) { const a = body._plan.toScreen(d.w.start), b = body._plan.toScreen({ x: d.w.start.x + d.dir.x * (d.offset - d.offset0), y: d.w.start.y + d.dir.y * (d.offset - d.offset0) }); el.setAttribute('transform', `translate(${(b.x - a.x).toFixed(2)} ${(b.y - a.y).toFixed(2)})`); }
      $('st-cursor').textContent = `${d.offset.toFixed(2)}' from the wall start`;
    };
    const dragMove = (e) => {
      if (odrag) return openingMove(e);
      const d = drag; if (!d) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
        d.moved = true; ui.selection = { type: 'item', runId: d.runId, itemId: d.itemId };
        render(); body.setPointerCapture?.(d.pointerId);
      }
      const src = runById(d.runId), item = src?.items.find((i) => i.id === d.itemId); if (!item) return;
      const tgt = chooseTarget(app.view.runs, d.runId, body._toWorld(e.clientX, e.clientY)), toRun = runById(tgt.runId);
      const s = snapMove(toRun, item, tgt.runId === d.runId ? tgt.u - d.grab : tgt.u - item.width / 2, { obstacles: crossRunObstacles(toRun, app.view.runs) });
      d.state = { runId: tgt.runId, ...s };
      const el = body.querySelector(`[data-item="${d.itemId}"]`), label = body.querySelector(`[data-label-for="${d.itemId}"]`);
      if (el) {
        el.setAttribute('points', cabinetPolygon(toRun, item, s.u).map((q) => { const t = body._plan.toScreen(q); return `${t.x.toFixed(2)},${t.y.toFixed(2)}`; }).join(' '));
        el.classList.add('dragging'); el.classList.toggle('invalid', !s.valid);
      }
      if (label) label.style.visibility = 'hidden';
      $('st-cursor').textContent = s.valid ? `${fmtIn(s.u)} from the left${s.snap !== 'none' ? ` \u00b7 snapped to ${s.snap}` : ''}` : `Cannot drop here: ${s.reason}`;
    };
    const dragEnd = (e) => {
      if (odrag) {
        const o = odrag; odrag = null;
        if (!o.moved) return;
        body._suppressClick = true; setTimeout(() => { body._suppressClick = false; }, 0); body.releasePointerCapture?.(o.pointerId);
        if (e.type === 'pointercancel' || Math.abs(o.offset - o.offset0) < 1e-9) return render();
        try { app.moveOpening(o.id, o.offset); } catch (err) { toast(err.message, true); render(); }
        return;
      }
      const d = drag; drag = null;
      if (!d?.moved) return;
      body._suppressClick = true; setTimeout(() => { body._suppressClick = false; }, 0);
      body.releasePointerCapture?.(d.pointerId);
      const st = d.state, item = runById(d.runId)?.items.find((i) => i.id === d.itemId);
      if (e.type === 'pointercancel' || !st || !item) return render();
      if (!st.valid) { toast(`Cannot drop there: ${st.reason}`, true); return render(); }
      if (st.runId === d.runId && Math.abs(st.u - item.u) < 1e-9) return render();
      try { const id = app.moveTo(d.runId, d.itemId, st.runId, st.u); ui.selection = { type: 'item', runId: st.runId, itemId: id }; render(); }
      catch (err) { toast(err.message, true); render(); }
    };
    body.addEventListener('pointerup', dragEnd); body.addEventListener('pointercancel', dragEnd);
    body.addEventListener('pointermove', (e) => {
      if (drag || odrag) return dragMove(e);
      if (ui.draw && ui.panes[key] === 'plan' && body._toWorld) {
        ui.draw.pointer = body._toWorld(e.clientX, e.clientY); refreshPreview(!e.shiftKey); updateOverlay(body);
        const pv = ui.draw.preview; $('st-cursor').textContent = pv?.length ? `${formatLength(pv.length, ui.units)} at ${Math.round(pv.angleDeg)}\u00b0` : `${fmt(pv?.end.x ?? 0)}, ${fmt(pv?.end.y ?? 0)}`;
        return;
      }
      if (ui.panes[key] === 'plan' && body._toWorld) { const p = body._toWorld(e.clientX, e.clientY); $('st-cursor').textContent = `${fmt(p.x)}, ${fmt(p.y)}`; if (ui.placeArmed && ui.product) ghostAt(body, p); } });
    body.addEventListener('pointerleave', () => body.querySelector('.ghost-cab')?.remove());
    body.addEventListener('dragover', (e) => { if (ui.panes[key] === 'plan') { e.preventDefault(); body.classList.add('drop'); } });
    body.addEventListener('dragleave', () => body.classList.remove('drop'));
    body.addEventListener('drop', (e) => {
      e.preventDefault(); body.classList.remove('drop');
      const sku = e.dataTransfer.getData('text/plain'); if (!sku || !findProduct(catalog, sku) || !body._toWorld) return;
      try { placeAtPoint(sku, defaultConfig(catalog, sku), body._toWorld(e.clientX, e.clientY)); } catch (err) { toast(err.message, true); }
    });
  }
  $('catalog-open').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const r = addUserCatalog(localStorage, await f.text());
      safe(() => localStorage.setItem('designapp.catalog', r.id)); location.href = new URL(location.pathname, location.href).href;
    } catch (err) {
      const list = err.problems?.length ? h('ul', {}, ...err.problems.slice(0, 20).map((p) => h('li', {}, p)), err.problems.length > 20 ? h('li', { class: 'muted' }, `and ${err.problems.length - 20} more`) : null) : null;
      showInfo(`Could not import ${f.name}`, h('div', {}, h('p', {}, err.message), list));
    }
  });
  $('opening-catalog-open').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const r = parseOpeningCatalog(await f.text()); if (!r.types.length) throw new Error(`No usable rows in ${f.name}${r.skipped.length ? `: ${r.skipped[0].reason} (line ${r.skipped[0].line})` : ''}`);
      app.importOpeningTypes(r.types); render();
      if (r.skipped.length) showInfo(`Imported ${r.types.length} types; ${r.skipped.length} rows skipped`, h('ul', {}, ...r.skipped.slice(0, 20).map((s) => h('li', {}, `Line ${s.line}: ${s.reason}`)), r.skipped.length > 20 ? h('li', { class: 'muted' }, `and ${r.skipped.length - 20} more`) : null));
      else toast(`Imported ${r.types.length} door and window types from ${f.name}. Add door and Add window list them under the maker and series.`);
    } catch (err) { toast(err.message, true); }
  });
  $('dxf-open').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { await archUi.readDxf(f); } catch (err) { toast(err.message, true); }
  });
  $('ifc-open').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { await archUi.readIfc(f); } catch (err) { toast(err.message, true); }
  });
  $('survey-open').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { await archUi.readSurvey(f); } catch (err) { toast(err.message, true); }
  });
  $('photo-open').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const p = await readPhoto(f); app.addReference(p); toast(`Added ${f.name}. Set its scale (Room > Photo > Set scale), then draw walls over it.`); } catch (err) { toast(`Could not add the photo: ${err.message}`, true); }
  });
  $('file-open').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { app.load(await f.text()); ui.selection = null; toast(`Opened ${f.name}`); } catch (err) { toast(`Could not open file: ${err.message}`, true); }
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName), mod = e.ctrlKey || e.metaKey;
    ui.lastClick = null;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); run(e.shiftKey ? 'redo' : 'undo'); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); run('redo'); }
    else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); run('save'); }
    else if ((mod && e.key.toLowerCase() === 'k') || (!typing && !mod && e.key === '/')) { e.preventDefault(); run('findCommand'); }
    else if (e.key === 'Escape' && (ui.tab || ui.flyout)) { e.preventDefault(); closeMenus(); }
    else if (!typing && !mod && (e.key === 'PageUp' || e.key === 'PageDown')) { e.preventDefault(); stepLevel(e.key === 'PageUp' ? 1 : -1); }
    else if (ui.placing && e.key === 'Escape') { e.preventDefault(); ui.placing = null; toast('Left where it is'); }
    else if ((ui.placeArmed || ui.pickWall) && e.key === 'Escape') { e.preventDefault(); ui.placeArmed = false; ui.pickWall = null; render(); toast('Stopped placing'); }
    else if (ui.calib && e.key === 'Escape') { e.preventDefault(); ui.calib = null; toast('Stopped setting the photo scale'); render(); }
    else if (ui.draw && e.key === 'Escape') { e.preventDefault(); if (ui.draw.points.length) { ui.draw.points = []; ui.draw.preview = null; render(); } else toggleDraw(); }
    else if (ui.draw && e.key === 'Backspace' && !typing) { e.preventDefault(); ui.draw.points.pop(); refreshPreview(); render(); }
    else if (ui.draw && e.key === 'Enter' && !typing) { try { finishDraw(false); } catch (err) { toast(err.message, true); } }
    else if (ui.draw && !typing && !mod && /^[0-9'"./-]$/.test(e.key)) { $('draw-len')?.focus(); }
    else if (!typing && !mod && e.key === '?') { e.preventDefault(); run('shortcuts'); }
    else if (!typing && (e.key === 'Delete' || e.key === 'Backspace') && flags().canDelete) { e.preventDefault(); run('delete'); }
    else if (e.key === 'Escape') { if (!$('ctx').hidden) hideContextMenu(); else if (!typing) select(null); }
  });
}

function start() {
  app = createApp({ catalog });
  app.subscribe(render);
  if (typeof window !== 'undefined') window.__app = app;      // the test and debugging hook follows File > New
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
  catalogId = CATALOGS.some((c) => c.id === wanted) ? wanted : 'sample';
  safe(() => localStorage.setItem('designapp.catalog', catalogId));
  catalog = await loadCatalog(catalogId);
  try { ({ createViewport } = await import('./viewport3d.js')); } catch (e) { console.warn('3D unavailable', e); }
  Object.assign(ui, sanitizeLayout(safe(() => JSON.parse(localStorage.getItem(LAYOUT_KEY)), null)));
  bind(); app = createApp({ catalog });
  // the newest autosave that loads; an interrupted or damaged one falls back to the last good copy
  const saved = safe(() => readSafe(localStorage, autosaveKey(), { validate: (t) => { createApp({ catalog }).load(t); return true; } }), null);
  if (saved) { safe(() => app.load(saved.text)); if (saved.recovered) setTimeout(() => toast('The last autosave was damaged; opened the one before it.', true), 400); }
  app.subscribe(render);
  render();
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(render, 120); });
  host?.onCommand?.((cmd, arg) => { if (cmd === 'openRecent') host.openRecent(arg).then(adopt); else run(cmd); });
  window.__app = app; window.__ui = ui; // for tests and debugging
}
boot().catch((e) => { document.body.prepend(h('pre', { style: 'color:#b42318;padding:12px' }, `Failed to start: ${e.message}`)); console.error(e); });
