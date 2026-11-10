"use strict";
const DEFAULTS = { thickness: 0.75, backThickness: 0.25, toeKick: 4.5, reveal: 0.0625, gap: 0.125,
  shelfClearance: 0.125, shelfInset: 1, minWidth: 6, minDepth: 10, maxDoorWidth: 24, maxShelfSpan: 36,
  sheet: { width: 48, length: 96, usable: 0.8 }, prices: { sheetCents: 0, hingeCents: 0, pinCents: 0, slideCents: 0, pullCents: 0 } };
const r16 = (x) => Math.round(x * 16) / 16;
const part = (name, qty, length, width, thickness, material, grain) => ({ name, qty, length: r16(length), width: r16(width), thickness, material, grain });

function buildCabinet(spec) {
  const s = { ...DEFAULTS, ...(spec.settings || {}), prices: { ...DEFAULTS.prices, ...((spec.settings || {}).prices || {}) } };
  const { type, width, height, depth } = spec;
  const shelves = spec.shelves ?? 0, doors = spec.doors ?? 0, drawers = spec.drawerFronts ?? [];
  if (spec.construction === "faceframe") throw new Error("Face-frame construction is not implemented in this module");
  if (!["base", "wall", "tall"].includes(type)) throw new Error("Unknown cabinet type: " + type);
  for (const [k, v] of [["width", width], ["height", height], ["depth", depth]]) if (!(v > 0)) throw new Error(k + " must be positive");
  if (!Number.isInteger(shelves) || shelves < 0) throw new Error("shelves must be a non-negative integer");
  if (!Number.isInteger(doors) || doors < 0) throw new Error("doors must be a non-negative integer");
  const t = s.thickness, bt = s.backThickness, inner = width - 2 * t;
  if (width < s.minWidth) throw new Error("Cabinet too narrow: " + width);
  if (depth < s.minDepth) throw new Error("Cabinet too shallow: " + depth);
  if (inner <= 0) throw new Error("Cabinet too narrow for panel thickness");
  const toe = type === "wall" ? 0 : s.toeKick;
  const opening = height - toe;
  const warnings = [], parts = [], hardware = {};
  const P = "plywood", add = (...a) => parts.push(part(...a));
  add("Side", 2, height, depth, t, P, "length");
  add("Bottom", 1, inner, depth - bt, t, P, "length");
  if (type === "base") add("Stretcher", 2, inner, 3, t, P, "length"); else add("Top", 1, inner, depth - bt, t, P, "length");
  add("Back", 1, inner, height - toe, bt, P, "none");
  if (toe) add("Toe kick", 1, inner, toe, t, P, "length");
  if (shelves) {
    const sl = inner - s.shelfClearance;
    add("Shelf", shelves, sl, depth - bt - s.shelfInset, t, P, "length");
    if (sl > s.maxShelfSpan) warnings.push("Shelf span " + sl + '" exceeds ' + s.maxShelfSpan + '"; consider a divider');
  }
  const doorH = opening - 2 * s.reveal;
  if (doors) {
    const dw = (width - 2 * s.reveal - (doors - 1) * s.gap) / doors;
    add("Door", doors, doorH, dw, t, P, "length");
    if (dw > s.maxDoorWidth) warnings.push("Door width " + r16(dw) + '" exceeds ' + s.maxDoorWidth + '"');
    hardware.hinges = doors * (doorH <= 40 ? 2 : doorH <= 60 ? 3 : 4);
    hardware.pulls = doors;
  }
  if (drawers.length) {
    const total = drawers.reduce((a, b) => a + b, 0) + (drawers.length - 1) * s.gap + 2 * s.reveal;
    if (drawers.some((d) => !(d > 0))) throw new Error("Drawer front heights must be positive");
    if (total > opening + 1e-9) throw new Error("Drawer fronts (" + total + '") taller than opening (' + opening + '")');
    const fw = width - 2 * s.reveal;
    drawers.forEach((h, i) => add("Drawer front " + (i + 1), 1, fw, h, t, P, "length"));
    const slide = [9, 12, 15, 18, 21].filter((l) => l <= depth - bt - 1).pop();
    if (!slide) throw new Error("Cabinet too shallow for drawer slides");
    const bw = inner - 1;
    drawers.forEach((h, i) => {
      const bh = Math.max(h - 1.5, 2);
      add("Drawer side " + (i + 1), 2, slide, bh, 0.5, P, "length");
      add("Drawer box front/back " + (i + 1), 2, bw - 1, bh, 0.5, P, "length");
      add("Drawer bottom " + (i + 1), 1, bw - 0.5, slide - 0.5, bt, P, "none");
    });
    hardware.slidePairs = drawers.length; hardware.slideLength = slide;
    hardware.pulls = (hardware.pulls || 0) + drawers.length;
  }
  if (shelves) hardware.shelfPins = shelves * 4;
  const area = parts.reduce((a, p) => a + p.qty * p.length * p.width, 0);
  const sh = s.sheet, sheets = Math.ceil(area / (sh.width * sh.length * sh.usable));
  const pr = s.prices;
  const costCents = sheets * pr.sheetCents + (hardware.hinges || 0) * pr.hingeCents + (hardware.shelfPins || 0) * pr.pinCents +
    (hardware.slidePairs || 0) * pr.slideCents + (hardware.pulls || 0) * pr.pullCents;
  return { spec: { type, width, height, depth, shelves, doors, drawerFronts: drawers }, parts, hardware, warnings,
    estimate: { areaSqIn: area, sheets, note: "Area-based upper-bound estimate, not a nesting layout" }, costCents };
}
function cutList(c) {
  return c.parts.map((p) => ({ name: p.name, qty: p.qty, length: p.length, width: p.width, thickness: p.thickness, material: p.material, grain: p.grain }));
}
module.exports = { buildCabinet, cutList, DEFAULTS };
