// Cut list for the shop-built cabinets of a project. A cabinet placed from the shop catalog (vendor id SHOP_VENDOR) carries its construction as
// catalog options (frameless or face-frame, number of doors, drawers and shelves); this turns each one into parts with custom.js and joinery.js,
// then adds them up for the whole project: one grouped cut list, sheets by material and thickness, edge banding, solid wood, hardware, fasteners
// and (when prices are given) the cost of materials. Inches; money is integer cents. Cabinets from any other catalog are not built here: the
// maker supplies them already made.
//
// Assumptions (none confirmed by a cabinetmaker; see the Default dimension review in CHECKLIST.md): the carcass is 3/4 in shallower than the cabinet
// (doors and drawer fronts take the front 3/4 in); drawers beside doors are 6 in high, otherwise equal drawers fill the front; the sheet count is an
// upper-bound row packing, not a nesting layout.
import { buildManufacturing } from './manufacturing.js';
import { estimateSheets, bandingLength, hardwoodBoardFeet } from './custom.js';
import { TOE_KICK_HEIGHT, EDGE_REVEAL, DOOR_GAP, FRONT_THICKNESS } from './dimensions.js';
import { fmtIn } from './elevation.js';

export const SHOP_VENDOR = 'shop-built';
export const isShopItem = (it) => it?.snapshot?.vendor === SHOP_VENDOR;

export const SHOP_DEFAULTS = {
  sheet: { width: 48, length: 96 }, drawerFrontHeight: 6,
  prices: { sheets: { 'plywood:0.75': 0, 'plywood:0.5': 0, 'back:0.25': 0 }, hardwoodBoardFootCents: 0, hardware: { hinges: 0, shelfPins: 0, slidePairs: 0, pulls: 0, pocketScrews: 0 } },
};
const HARDWARE_LABELS = { hinges: 'Hinges', shelfPins: 'Shelf pins', slidePairs: 'Drawer slide pairs', pulls: 'Pulls', pocketScrews: 'Pocket screws' };
const FASTENER_LABELS = { backFasteners: 'Back fasteners', pocketScrews: 'Stretcher pocket screws', toeKickScrews: 'Toe kick screws', frameBrads: 'Frame brads', slideScrews: 'Slide screws', pinHoles: 'Shelf-pin holes (drilled)' };
export const sheetLabel = (material, thickness) => `${material === 'back' ? 'Back panel' : material === 'plywood' ? 'Plywood' : material} ${fmtIn(thickness)}`;

export function normalizeShop(input = {}) {
  const s = { ...SHOP_DEFAULTS, ...input, sheet: { ...SHOP_DEFAULTS.sheet, ...(input.sheet ?? {}) },
    prices: { ...SHOP_DEFAULTS.prices, ...(input.prices ?? {}), sheets: { ...SHOP_DEFAULTS.prices.sheets, ...(input.prices?.sheets ?? {}) }, hardware: { ...SHOP_DEFAULTS.prices.hardware, ...(input.prices?.hardware ?? {}) } } };
  for (const [k, label] of [['width', 'Sheet width'], ['length', 'Sheet length']]) if (!(Number.isFinite(s.sheet[k]) && s.sheet[k] > 0)) throw new Error(`${label} must be a positive number`);
  if (!(Number.isFinite(s.drawerFrontHeight) && s.drawerFrontHeight > 0)) throw new Error('Drawer front height must be a positive number');
  const cents = (v, what) => { if (!Number.isSafeInteger(v) || v < 0) throw new Error(`${what} must be integer cents, zero or more`); };
  for (const [k, v] of Object.entries(s.prices.sheets)) cents(v, `Sheet price (${k})`);
  cents(s.prices.hardwoodBoardFootCents, 'Hardwood price');
  for (const [k, v] of Object.entries(s.prices.hardware)) cents(v, `Hardware price (${k})`);
  return s;
}

// plywood first, then back panels, then anything else; thickest first
const RANK = { plywood: 0, back: 1 };
const byMaterial = (a, b) => (RANK[a.material] ?? 2) - (RANK[b.material] ?? 2) || a.material.localeCompare(b.material) || b.thickness - a.thickness;
const floor16 = (x) => Math.floor(x * 16 + 1e-9) / 16;

// A placed shop cabinet -> input for custom.js buildCabinet.
export function shopInput(item, { drawerFrontHeight = SHOP_DEFAULTS.drawerFrontHeight } = {}) {
  const o = item.snapshot?.options ?? {};
  const construction = o.construction ?? 'frameless', doors = Number(o.doors ?? 0), drawers = Number(o.drawers ?? 0), shelves = Number(o.shelves ?? 0);
  const height = item.top - item.bottom, toe = item.type === 'wall' ? 0 : TOE_KICK_HEIGHT, frontH = height - toe;
  let fronts = [];
  if (drawers) {
    if (doors) fronts = Array(drawers).fill(drawerFrontHeight);
    else if (construction === 'face-frame') fronts = Array(drawers).fill(floor16((frontH - 4 - 2 * (drawers - 1)) / drawers));      // leaves room for rails of up to 2 in
    else fronts = Array(drawers).fill(floor16((frontH - 2 * EDGE_REVEAL - (drawers - 1) * DOOR_GAP) / drawers));
  }
  return { type: item.type, construction, width: item.width, height, depth: item.depth - FRONT_THICKNESS, doors, shelves,
    ...(drawers ? (construction === 'face-frame' ? { drawerOpenings: fronts } : { drawerFronts: fronts }) : {}) };
}

const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);

export function buildProjectCutList(runs, settings, { marks } = {}) {
  const s = normalizeShop(settings);
  const wallNo = new Map(runs.map((r, i) => [r.id, i + 1]));
  const cabinets = [], failed = [], problems = [];
  for (const run of runs) for (const item of run.items.filter(isShopItem)) {
    const code = item.code ?? item.sku, mark = marks?.get(item.id);
    try {
      const input = shopInput(item, s);
      const m = buildManufacturing(input);
      cabinets.push({ runId: run.id, wall: wallNo.get(run.id), itemId: item.id, mark, code, sku: item.sku, input, parts: m.machiningCabinet.parts, hardware: m.cabinet.hardware,
        fasteners: m.fasteners, warnings: m.warnings });
    } catch (e) { failed.push({ runId: run.id, wall: wallNo.get(run.id), itemId: item.id, mark, code, message: e.message }); }
  }
  for (const f of failed) problems.push(`${f.mark ? `${f.mark} ` : ''}${f.code} (wall ${f.wall}): no parts, ${f.message}`);
  for (const c of cabinets) for (const w of c.warnings) problems.push(`${c.mark ? `${c.mark} ` : ''}${c.code} (wall ${c.wall}): ${w}`);

  // one list for the project: identical parts from different cabinets are one line
  const grouped = new Map();
  for (const c of cabinets) for (const p of c.parts) {
    const key = JSON.stringify([p.name, p.length, p.width, p.thickness, p.material, p.grain]);
    const row = grouped.get(key) ?? { name: p.name, length: p.length, width: p.width, thickness: p.thickness, material: p.material, grain: p.grain, qty: 0, sources: [] };
    row.qty += p.qty;
    const src = row.sources.find((x) => x.itemId === c.itemId);
    if (src) src.qty += p.qty; else row.sources.push({ itemId: c.itemId, mark: c.mark, code: c.code, qty: p.qty });
    grouped.set(key, row);
  }
  const cutList = [...grouped.values()].sort((a, b) => byMaterial(a, b) || b.length - a.length || a.name.localeCompare(b.name));

  // sheets by material and thickness (a 1/2 in drawer side does not share a sheet with a 3/4 in side)
  const allParts = cabinets.flatMap((c) => c.parts);
  const sheetArea = s.sheet.width * s.sheet.length;
  const sheets = [];
  for (const key of new Set(allParts.filter((p) => p.material !== 'hardwood').map((p) => `${p.material}:${p.thickness}`))) {
    const [material, thickness] = key.split(':'), parts = allParts.filter((p) => p.material === material && p.thickness === Number(thickness));
    try {
      const n = estimateSheets({ parts }, s.sheet)[material], areaSqFt = sum(parts, (p) => p.length * p.width * p.qty) / 144;
      const priceKey = `${material}:${Number(thickness)}`, each = s.prices.sheets[priceKey] ?? 0;
      sheets.push({ key: priceKey, material, thickness: Number(thickness), label: sheetLabel(material, Number(thickness)), sheets: n, areaSqFt, usedPct: Math.round(100 * areaSqFt * 144 / (n * sheetArea)), eachCents: each, cents: n * each });
    } catch (e) { problems.push(e.message); }
  }
  sheets.sort(byMaterial);

  const hardware = {}, fasteners = {};
  for (const c of cabinets) {
    for (const [k, n] of Object.entries(c.hardware)) if (k !== 'slideLength' && n) hardware[k] = (hardware[k] ?? 0) + n;
    for (const [k, n] of Object.entries(c.fasteners)) if (n) fasteners[k] = (fasteners[k] ?? 0) + n;
  }
  const hardwareLines = Object.entries(hardware).map(([k, qty]) => ({ key: k, label: HARDWARE_LABELS[k] ?? k, qty, eachCents: s.prices.hardware[k] ?? 0, cents: qty * (s.prices.hardware[k] ?? 0) }));
  const fastenerLines = Object.entries(fasteners).map(([k, qty]) => ({ key: k, label: FASTENER_LABELS[k] ?? k, qty }));
  const boardFeet = hardwoodBoardFeet({ parts: allParts });
  const totals = {
    cabinets: cabinets.length, parts: sum(allParts, (p) => p.qty), sheets: sum(sheets, (x) => x.sheets), bandingIn: bandingLength({ parts: allParts }), boardFeet,
    sheetCents: sum(sheets, (x) => x.cents), hardwoodCents: Math.round(boardFeet * s.prices.hardwoodBoardFootCents), hardwareCents: sum(hardwareLines, (x) => x.cents),
  };
  totals.cents = totals.sheetCents + totals.hardwoodCents + totals.hardwareCents;
  return { settings: s, cabinets, failed, cutList, sheets, hardware: hardwareLines, fasteners: fastenerLines, problems, totals };
}

// Rows for the CSV (and the on-screen table): sizes in fractional inches without the inch mark (the header says inches), cabinets as marks (or codes)
// with the number of parts each contributes.
export const CUT_LIST_COLUMNS = ['qty', 'part', 'length_in', 'width_in', 'thickness_in', 'material', 'grain', 'cabinets'];
const plain = (x) => fmtIn(x).replace(/"$/, '');
export function cutListRows(cutList) {
  return cutList.map((r) => {
    const by = new Map();
    for (const x of r.sources) by.set(x.mark ?? x.code, (by.get(x.mark ?? x.code) ?? 0) + x.qty);
    return { qty: r.qty, part: r.name, length_in: plain(r.length), width_in: plain(r.width), thickness_in: plain(r.thickness), material: r.material === 'back' ? 'back panel' : r.material, grain: r.grain,
      cabinets: [...by].map(([k, n]) => `${k}${n > 1 ? ` x${n}` : ''}`).join(' ') };
  });
}
