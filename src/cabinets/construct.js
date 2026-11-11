// Frameless cabinet construction: parts, cut list, hardware, cost. Inches; money in integer cents.
// SUPERSEDED by custom.js, which also does face-frame construction and feeds joinery.js and manufacturing.js.
// Kept only because test/construct.test.js still covers it. Known differences from custom.js:
// door/drawer gap is 1/8 in here (custom.js uses the shared DOOR_GAP of 1/16 in), the bottom and back panel sizes differ,
// the sheet size is 49 x 97 (custom.js uses 48 x 96), there is no face-frame, no pocket-screw count and no joinery.
// Do not use it for new work.
export const DEFAULTS = {
  carcassT: 0.75, backT: 0.25, toeKick: 4.5, reveal: 0.0625, gap: 0.125,
  shelfClear: 0.0625, bandT: 0.75, maxDoorW: 24, maxShelfSpan: 36,
  sheet: { w: 49, l: 97 }, minWidth: 9,
};
const r16 = (x) => Math.round(x * 16) / 16;
export const frac = (x) => {
  const t = Math.round(x * 16), w = Math.floor(t / 16), n = t % 16;
  if (!n) return `${w}"`;
  let a = n, b = 16; while (a % 2 === 0) { a /= 2; b /= 2; }
  return w ? `${w} ${a}/${b}"` : `${a}/${b}"`;
};
const SLIDES = [9, 12, 15, 18, 21];

export function buildCabinet(spec, opt = {}) {
  const o = { ...DEFAULTS, ...opt };
  const { type, width: W, height: H, depth: D } = spec;
  const shelves = spec.shelves ?? 0, doors = spec.doors ?? 0, drawers = spec.drawerFronts ?? [];
  if (spec.construction && spec.construction !== 'frameless') throw new Error('Face-frame construction is not implemented');
  if (!['base', 'wall', 'tall'].includes(type)) throw new Error(`Unknown cabinet type: ${type}`);
  for (const [k, v] of [['width', W], ['height', H], ['depth', D]]) if (!(v > 0)) throw new Error(`${k} must be positive`);
  if (!Number.isInteger(shelves) || shelves < 0) throw new Error('shelves must be a non-negative integer');
  if (!Number.isInteger(doors) || doors < 0) throw new Error('doors must be a non-negative integer');
  if (W < o.minWidth) throw new Error(`Cabinet too narrow (min ${o.minWidth}")`);
  const t = o.carcassT, warnings = [], parts = [], hw = { hinges: 0, shelfPins: 0, slidePairs: 0, pulls: 0 };
  const toe = type === 'wall' ? 0 : o.toeKick;
  const sideH = H - toe, innerW = W - 2 * t;
  const add = (name, qty, length, width, thick, material, grain = 'length') =>
    parts.push({ name, qty, length: r16(length), width: r16(width), thickness: thick, material, grain });
  add('Side', 2, sideH, D - o.backT, t, 'carcass', 'length');
  if (type === 'base') {
    add('Bottom', 1, innerW, D - o.backT - 0.75, t, 'carcass', 'width');
    add('Stretcher front', 1, innerW, 3, t, 'carcass', 'length');
    add('Stretcher rear', 1, innerW, 3, t, 'carcass', 'length');
    add('Toe kick', 1, innerW, toe, t, 'carcass', 'length');
  } else {
    add('Top', 1, innerW, D - o.backT, t, 'carcass', 'width');
    add('Bottom', 1, innerW, D - o.backT, t, 'carcass', 'width');
  }
  add('Back', 1, sideH, W, o.backT, 'back', 'none');
  if (shelves) {
    add('Shelf', shelves, innerW - o.shelfClear, D - o.backT - 0.75, t, 'carcass', 'width');
    hw.shelfPins = shelves * 4;
    if (innerW > o.maxShelfSpan) warnings.push(`Shelf span ${frac(innerW)} exceeds ${o.maxShelfSpan}"`);
  }
  const openH = type === 'base' ? sideH - 0 : sideH;
  const fronts = [];
  if (drawers.length) {
    if (D - 3 < SLIDES[0]) throw new Error('Cabinet too shallow for drawer slides');
    const slide = [...SLIDES].reverse().find((s) => s <= D - 3);
    const total = drawers.reduce((a, b) => a + b, 0);
    if (total > H - toe) throw new Error('Drawer fronts taller than opening');
    for (const h of drawers) {
      if (!(h > 0)) throw new Error('Drawer front height must be positive');
      add('Drawer front', 1, W - 2 * o.reveal, h - o.gap, t, 'door');
    }
    const bw = innerW - 1.0;
    add('Drawer box side', 2 * drawers.length, slide, 4, 0.5, 'drawer');
    add('Drawer box front/back', 2 * drawers.length, bw - 1, 4, 0.5, 'drawer');
    add('Drawer bottom', drawers.length, bw - 0.5, slide - 0.5, 0.25, 'back', 'none');
    hw.slidePairs = drawers.length; hw.pulls += drawers.length;
  }
  if (doors) {
    const doorH = (type === 'base' && drawers.length ? openH - drawers.reduce((a, b) => a + b, 0) : H - (type === 'base' ? toe : 0)) - o.reveal * 2;
    const dw = (W - 2 * o.reveal - (doors - 1) * o.gap) / doors;
    add('Door', doors, doorH, dw, t, 'door');
    hw.hinges = doors * (doorH > 60 ? 4 : doorH > 40 ? 3 : 2); hw.pulls += doors;
    if (dw > o.maxDoorW) warnings.push(`Door width ${frac(dw)} exceeds ${o.maxDoorW}"`);
  }
  const band = parts.reduce((s, p) => s + (['Side', 'Bottom', 'Top', 'Shelf', 'Door', 'Drawer front'].includes(p.name) ? p.qty * (p.name === 'Side' ? p.length : p.name === 'Bottom' || p.name === 'Top' || p.name === 'Shelf' ? p.length : 2 * (p.length + p.width)) : 0), 0);
  return { spec, parts, hardware: hw, edgeBandInches: r16(band), warnings };
}

export function cutList(c) {
  return c.parts.map((p) => ({ ...p, label: `${p.name} x${p.qty}: ${frac(p.length)} x ${frac(p.width)} x ${p.thickness}" ${p.material} (grain: ${p.grain})` }));
}

export function sheetEstimate(c, opt = {}) {
  const o = { ...DEFAULTS, ...opt }, byMat = {};
  for (const p of c.parts) {
    const pieces = byMat[p.material] ??= [];
    for (let i = 0; i < p.qty; i++) pieces.push(p);
  }
  const out = {};
  for (const [m, ps] of Object.entries(byMat)) {
    ps.sort((a, b) => b.length - a.length);
    let sheets = 0, rowsLeft = 0, rowX = 0, rowH = 0, y = 0;
    const cap = o.sheet.l, sw = o.sheet.w;
    let used = 0, rowW = 0;
    for (const p of ps) {
      const [l, w] = [Math.max(p.length, p.width), Math.min(p.length, p.width)];
      if (l > cap || w > sw) throw new Error(`${p.name} does not fit on a sheet`);
      if (!sheets) { sheets = 1; used = 0; rowW = 0; rowH = 0; }
      if (rowH && rowW + w <= sw && l <= rowH) { rowW += w; continue; }
      if (used + l > cap) { sheets++; used = 0; }
      used += l; rowH = l; rowW = w;
    }
    out[m] = sheets;
  }
  return out;
}

export function costCabinet(c, prices) {
  const sheets = sheetEstimate(c);
  let cents = 0;
  for (const [m, n] of Object.entries(sheets)) {
    if (!Number.isInteger(prices.sheet?.[m])) throw new Error(`Missing sheet price for ${m}`);
    cents += n * prices.sheet[m];
  }
  for (const k of Object.keys(c.hardware)) {
    if (c.hardware[k] && !Number.isInteger(prices.hardware?.[k])) throw new Error(`Missing hardware price for ${k}`);
    cents += c.hardware[k] * (prices.hardware?.[k] ?? 0);
  }
  return { sheets, cents };
}
