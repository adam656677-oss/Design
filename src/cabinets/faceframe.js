"use strict";
// Face-frame parts for FULL OVERLAY fronts. Carcass panels come from construction.js.
const DEFAULTS = { frameThickness: 0.75, stile: 1.5, rail: 1.5, reveal: 0.0625, gap: 0.125, toeKick: 4.5,
  minOpening: 2.5, drawerBoxClearance: 1, maxDoorWidth: 24, midStile: false };
const r16 = (x) => Math.round(x * 16) / 16;
const part = (name, qty, length, width, thickness, grain = "length") => ({ name, qty, length: r16(length), width: r16(width), thickness, material: "hardwood", grain });

function buildFaceFrame(spec) {
  const s = { ...DEFAULTS, ...(spec.settings || {}) };
  const { type, width, height } = spec;
  const doors = spec.doors ?? 0, drawers = spec.drawerFronts ?? [];
  if ((spec.overlay ?? "full") !== "full") throw new Error("Only full overlay is implemented");
  if (!["base", "wall", "tall"].includes(type)) throw new Error("Unknown cabinet type: " + type);
  if (!(width > 0) || !(height > 0)) throw new Error("width and height must be positive");
  if (!Number.isInteger(doors) || doors < 0) throw new Error("doors must be a non-negative integer");
  if (doors && drawers.length) throw new Error("Combined doors and drawers are not implemented");
  if (drawers.some((d) => !(d > 0))) throw new Error("Drawer front heights must be positive");
  const H = type === "wall" ? height : height - s.toeKick;
  const openW = width - 2 * s.stile;
  if (openW <= 0) throw new Error("Cabinet too narrow for face-frame stiles");
  const t = s.frameThickness, warnings = [], parts = [], hardware = {};
  parts.push(part("Frame stile", 2, H, s.stile, t));
  parts.push(part("Frame top rail", 1, openW, s.rail, t));
  parts.push(part("Frame bottom rail", 1, openW, s.rail, t));
  let railCount = 2, midStiles = 0;
  const fronts = [];
  const edge = (n) => (width - 2 * s.reveal - (n - 1) * s.gap) / n;
  if (doors) {
    const dh = H - 2 * s.reveal, dw = edge(doors);
    parts.push(part("Door", doors, dh, dw, 0.75));
    if (dw > s.maxDoorWidth) warnings.push("Door width " + r16(dw) + '" exceeds ' + s.maxDoorWidth + '"');
    hardware.hinges = doors * (dh <= 40 ? 2 : dh <= 60 ? 3 : 4);
    hardware.pulls = doors;
    if (doors > 1 && s.midStile) { midStiles = doors - 1; parts.push(part("Frame mid stile", midStiles, H - 2 * s.rail, s.stile, t)); }
    fronts.push({ kind: "door", count: doors, width: r16(dw), height: r16(dh), overlayPerSideOnStile: r16(s.stile - s.reveal) });
  }
  let openings = [];
  if (drawers.length) {
    const total = drawers.reduce((a, b) => a + b, 0) + (drawers.length - 1) * s.gap + 2 * s.reveal;
    if (total > H + 1e-9) throw new Error("Drawer fronts (" + total + '") taller than frame (' + H + '")');
    const fw = width - 2 * s.reveal;
    let y = s.reveal; const edges = [];
    drawers.forEach((h, i) => { parts.push(part("Drawer front " + (i + 1), 1, fw, h, 0.75)); edges.push([y, y + h]); y += h + s.gap; });
    const midCenters = edges.slice(0, -1).map((e, i) => (e[1] + edges[i + 1][0]) / 2);
    if (midCenters.length) { parts.push(part("Frame mid rail", midCenters.length, openW, s.rail, t)); railCount += midCenters.length; }
    // each opening runs from the top of one rail to the bottom of the next
    const lows = [s.rail, ...midCenters.map((c) => c + s.rail / 2)];
    const highs = [...midCenters.map((c) => c - s.rail / 2), H - s.rail];
    openings = lows.map((lo, i) => r16(highs[i] - lo));
    openings.forEach((o, i) => { if (o < s.minOpening) throw new Error("Drawer opening " + (i + 1) + " is only " + o + '" high'); });
    hardware.slidePairs = drawers.length; hardware.pulls = drawers.length;
    hardware.maxDrawerBoxWidth = r16(openW - s.drawerBoxClearance);
    fronts.push({ kind: "drawer", count: drawers.length, midRailCenters: midCenters.map(r16), openingHeights: openings });
  }
  hardware.pocketScrews = railCount * 4 + midStiles * 4;
  return { spec: { type, width, height, overlay: "full", doors, drawerFronts: drawers }, frame: { height: r16(H), openingWidth: r16(openW), railCount, midStiles },
    parts, fronts, hardware, warnings };
}
module.exports = { buildFaceFrame, DEFAULTS };
