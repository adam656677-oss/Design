
export const DEFAULTS = {
  thickness: 0.75, backThickness: 0.25, toeKick: 4.5, reveal: 0.0625,
  shelfClearance: 0.0625, shelfSetback: 1, minWidth: 9, stretcherWidth: 3,
  maxDoorWidthWarn: 24, maxShelfSpanWarn: 36,
  sheet: { width: 48, length: 96 }, slideLengths: [9, 12, 15, 18, 21],
  sizes: { base: { height: 34.5, depth: 24 }, wall: { height: 30, depth: 12 }, tall: { height: 84, depth: 24 } },
};
const r16 = (x) => Math.round(x * 16) / 16;
const part = (name, length, width, thickness, o = {}) => ({
  name, length: r16(length), width: r16(width), thickness, qty: 1,
  material: 'plywood', grain: 'length', banding: 0, ...o,
});

export function buildCabinet(input, overrides = {}) {
  const s = { ...DEFAULTS, ...overrides };
  const type = input.type;
  if (!s.sizes[type]) throw new Error(`Unknown cabinet type: ${type}`);
  if (input.construction === 'face-frame') throw new Error('Face-frame construction is not implemented');
  const width = input.width;
  const height = input.height ?? s.sizes[type].height;
  const depth = input.depth ?? s.sizes[type].depth;
  const shelves = input.shelves ?? 0;
  const doors = input.doors ?? 0;
  const drawers = input.drawerFronts ?? [];
  const t = s.thickness, bt = s.backThickness;
  if (!(width > 0) || !(height > 0) || !(depth > 0)) throw new Error('Dimensions must be positive');
  if (!Number.isInteger(shelves) || shelves < 0) throw new Error('Shelves must be a non-negative integer');
  if (!Number.isInteger(doors) || doors < 0) throw new Error('Doors must be a non-negative integer');
  if (width < s.minWidth) throw new Error(`Width ${width}" is below the minimum of ${s.minWidth}"`);
  const toe = type === 'wall' ? 0 : s.toeKick;
  const inner = width - 2 * t;
  const warnings = [];
  const parts = [];
  parts.push(part('Side', height, depth, t, { qty: 2, banding: height }));
  parts.push(part('Bottom', inner, depth - bt, t, { banding: inner }));
  if (type === 'base') {
    parts.push(part('Front stretcher', inner, s.stretcherWidth, t));
    parts.push(part('Rear stretcher', inner, s.stretcherWidth, t));
  } else parts.push(part('Top', inner, depth - bt, t, { banding: inner }));
  if (toe) parts.push(part('Toe kick', inner, toe, t));
  parts.push(part('Back', inner, height - toe, bt, { material: 'back', grain: 'none' }));
  const shelfLen = inner - s.shelfClearance;
  if (shelves && shelfLen > s.maxShelfSpanWarn) warnings.push(`Shelf span ${r16(shelfLen)}" exceeds ${s.maxShelfSpanWarn}"`);
  if (shelves) parts.push(part('Shelf', shelfLen, depth - bt - s.shelfSetback, t, { qty: shelves, banding: shelfLen }));

  const frontH = height - toe;
  const hardware = { hinges: 0, shelfPins: shelves * 4, slidePairs: 0, pulls: 0 };
  const dsum = drawers.reduce((a, b) => a + b, 0);
  for (const h of drawers) if (!(h > 0)) throw new Error('Drawer front height must be positive');
  const doorH = frontH - dsum - s.reveal * (drawers.length + 2);
  if (drawers.length && doors && !(doorH > 0)) throw new Error('Drawer fronts leave no room for doors');
  if (drawers.length && !doors && dsum + s.reveal * (drawers.length + 1) > frontH + 1e-9)
    throw new Error('Drawer fronts are taller than the opening');
  if (doors) {
    const h = drawers.length ? doorH : frontH - 2 * s.reveal;
    const w = (width - s.reveal * (doors + 1)) / doors;
    if (w > s.maxDoorWidthWarn) warnings.push(`Door width ${r16(w)}" exceeds ${s.maxDoorWidthWarn}"`);
    parts.push(part('Door', h, w, t, { qty: doors, banding: 2 * (h + w) }));
    hardware.hinges += doors * (h <= 40 ? 2 : h <= 60 ? 3 : 4);
    hardware.pulls += doors;
  }
  if (drawers.length) {
    const avail = depth - bt - 1;
    const slide = [...s.slideLengths].reverse().find((l) => l <= avail);
    if (!slide) throw new Error(`Cabinet depth ${depth}" is too shallow for drawer slides`);
    const boxW = inner - 2 * 0.5 - 0.0; // 1/2" slide clearance each side
    drawers.forEach((h, i) => {
      const n = i + 1;
      parts.push(part(`Drawer front ${n}`, width - 2 * s.reveal, h, t, { banding: 2 * (width - 2 * s.reveal + h) }));
      const boxH = Math.max(h - 1.5, 2);
      parts.push(part(`Drawer ${n} side`, slide, boxH, 0.5, { qty: 2 }));
      parts.push(part(`Drawer ${n} front/back`, boxW - 1, boxH, 0.5, { qty: 2 }));
      parts.push(part(`Drawer ${n} bottom`, slide - 0.5, boxW - 0.5, bt, { material: 'back', grain: 'none' }));
      hardware.slidePairs += 1; hardware.pulls += 1;
    });
    hardware.slideLength = slide;
  }
  return { type, width, height, depth, parts, hardware, warnings };
}

export function cutList(cab) {
  return cab.parts.map((p) => ({ name: p.name, qty: p.qty, length: p.length, width: p.width,
    thickness: p.thickness, material: p.material, grain: p.grain }));
}
export function bandingLength(cab) {
  return r16(cab.parts.reduce((a, p) => a + p.banding * p.qty, 0));
}

// Upper-bound row packing; not a cutting plan.
export function estimateSheets(cab, sheet = DEFAULTS.sheet) {
  const out = {};
  for (const mat of new Set(cab.parts.map((p) => p.material))) {
    const items = [];
    for (const p of cab.parts.filter((q) => q.material === mat))
      for (let i = 0; i < p.qty; i++) {
        let [l, w] = [p.length, p.width];
        if (l > sheet.length || w > sheet.width) [l, w] = [w, l];
        if (l > sheet.length || w > sheet.width) throw new Error(`Part ${p.name} does not fit on a sheet`);
        items.push({ l, w });
      }
    items.sort((a, b) => b.w - a.w);
    let sheets = 1, usedW = 0, rowW = 0, rowL = 0;
    for (const it of items) {
      if (rowW && rowL + it.l <= sheet.length && it.w <= rowW) { rowL += it.l; continue; }
      if (usedW + rowW + it.w > sheet.width) { sheets++; usedW = 0; }
      else usedW += rowW;
      rowW = it.w; rowL = it.l;
    }
    out[mat] = sheets;
  }
  return out;
}
export function costCabinet(cab, prices, sheet) {
  const sheets = estimateSheets(cab, sheet);
  let cents = 0;
  for (const [m, n] of Object.entries(sheets)) {
    if (!Number.isInteger(prices.sheets?.[m])) throw new Error(`Missing sheet price for ${m}`);
    cents += n * prices.sheets[m];
  }
  for (const [k, n] of Object.entries(cab.hardware)) {
    if (k === 'slideLength' || !n) continue;
    if (!Number.isInteger(prices.hardware?.[k])) throw new Error(`Missing hardware price for ${k}`);
    cents += n * prices.hardware[k];
  }
  return { sheets, cents };
}
