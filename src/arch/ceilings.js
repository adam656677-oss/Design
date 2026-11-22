// @ts-check
// Ceiling plans (a reflected ceiling plan): each room's ceiling by its kind and height, from the room properties, and soffits drawn as
// outlines with the height of their underside. A tray ceiling shows its raised middle (inset from the walls, rising a set amount); a
// coffered ceiling its grid of beams; a vaulted or cathedral ceiling its ridge along the room's long middle and its peak. The checks: a
// soffit's underside at least 6 ft 4 in (IRC R305.1 lets beams, ducts and soffits project to there) and a note under 7 ft; a tray inset
// that leaves no raised middle; a vault peak below the walls. THE IRC HEIGHT IS THE COMMONLY ADOPTED VALUE AS A STARTING VALUE TO CONFIRM.
// Plan feet; plan +y up. Pure.
import { offsetPolygon } from '../core/rooms.js';

export const SOFFIT_MIN = 6 + 4 / 12; // ft
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p) => ({ x: num(p?.x, 0, -1e5, 1e5), y: num(p?.y, 0, -1e5, 1e5) });
const r2 = (x) => Math.round(x * 100) / 100;
const area = (P) => P.reduce((a, p, i) => a + p.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * p.y, 0) / 2;

export function normalizeSoffit(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points.map(pt) : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Soffit').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    bottom: num(raw.bottom, 7, 4, 30), // ft above the floor to its underside
    points: pts.length >= 3 ? pts : [pt({ x: 0, y: 0 }), pt({ x: 4, y: 0 }), pt({ x: 4, y: 2 }), pt({ x: 0, y: 2 })],
  };
}
export function planSoffit(input) {
  const soffit = normalizeSoffit(input),
    problems = [],
    notes = [];
  if (soffit.bottom < SOFFIT_MIN - 1e-9) problems.push(`Its underside is ${r2(soffit.bottom)} ft: a soffit may come down to 6 ft 4 in at the lowest`);
  else if (soffit.bottom < 7 - 1e-9) notes.push(`Its underside is ${r2(soffit.bottom)} ft, under 7 ft: fine for a soffit, but keep it off walkways`);
  return { soffit, area: r2(Math.abs(area(soffit.points))), problems, notes, ok: !problems.length };
}

/**
 * The ceiling of each room with a ceiling set: outline, label, and the tray, coffers or ridge to draw.
 * @param {any[]} rooms rooms with props (src/arch/roomProps.js)
 * @param {{ wallHeight?: (levelId:string)=>number }} [opts]
 */
export function ceilingPlan(rooms, { wallHeight = () => 8 } = {}) {
  const out = [],
    problems = [];
  rooms.forEach((r, i) => {
    const p = r.props;
    if (!p) return;
    const P0 = r.interior ?? r.polygon;
    if (!P0?.length) return;
    const P = area(P0) < 0 ? [...P0].reverse() : P0, // counterclockwise for the inward offset
      name = p.name || `Room ${i + 1}`,
      h = p.ceilingHeight ?? wallHeight(r.levelId),
      kind = p.ceilingKind ?? 'flat',
      xs = P.map((q) => q.x),
      ys = P.map((q) => q.y),
      box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
      row = { roomIndex: i, levelId: r.levelId ?? '', name, kind, height: r2(h), outline: P, tray: null, coffers: [], ridge: null, peak: null, label: '' };
    if (kind === 'tray') {
      const inset = p.trayInset ?? 1.5,
        rise = (p.trayRise ?? 12) / 12;
      if (Math.min(box.x1 - box.x0, box.y1 - box.y0) <= 2 * inset + 0.5)
        problems.push(`${name}: the tray inset of ${inset} ft leaves no raised middle in this room`);
      else
        row.tray = offsetPolygon(
          P,
          P.map(() => inset),
        );
      row.label = `Tray: ${r2(h)} ft, ${r2(h + rise)} ft in the middle`;
    } else if (kind === 'coffered') {
      const s = Math.max(1, p.cofferSpacing ?? 4);
      for (let x = box.x0 + s; x < box.x1 - 0.25; x += s) row.coffers.push({ a: { x, y: box.y0 }, b: { x, y: box.y1 } });
      for (let y = box.y0 + s; y < box.y1 - 0.25; y += s) row.coffers.push({ a: { x: box.x0, y }, b: { x: box.x1, y } });
      row.label = `Coffered: ${r2(h)} ft, beams every ${s} ft`;
    } else if (kind === 'vaulted' || kind === 'cathedral') {
      const along = box.x1 - box.x0 >= box.y1 - box.y0,
        peak = p.peakHeight ?? h + 4;
      row.ridge = along
        ? { a: { x: box.x0, y: (box.y0 + box.y1) / 2 }, b: { x: box.x1, y: (box.y0 + box.y1) / 2 } }
        : { a: { x: (box.x0 + box.x1) / 2, y: box.y0 }, b: { x: (box.x0 + box.x1) / 2, y: box.y1 } };
      row.peak = r2(peak);
      if (peak <= h + 1e-9) problems.push(`${name}: the ${kind} peak (${r2(peak)} ft) is not above the walls (${r2(h)} ft)`);
      row.label = `${kind === 'vaulted' ? 'Vaulted' : 'Cathedral'}: ${r2(h)} ft at the walls, ${r2(peak)} ft at the peak`;
    } else row.label = `${r2(h)} ft`;
    out.push(row);
  });
  return { rooms: out, problems };
}
