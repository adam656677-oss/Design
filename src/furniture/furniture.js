// Furniture and custom pieces made of parts. A piece is a template (table, bookcase, desk, bed frame, bench) turned into parts of real sizes, or a custom piece whose parts you add yourself. Every part is a
// box in the piece's own frame (inches: x across the width, y from the front to the back, z up, the origin at the front left corner of the bottom). Editing a part's size or position turns a template piece
// into a custom one (the parts are kept as they are). The piece reports a bill of materials (board feet with waste, sheets of plywood), a cut list (identical parts merged), and checks.
//
// THE RULES ARE ROUGH WOODWORKING RULES, NOT ENGINEERING: shelves sag over about 32 in at 3/4 in (more thickness, more span), a tall narrow piece should be anchored to the wall, usual heights for
// tables, desks and seats, 15 percent waste on boards and 80 percent yield on sheets. No joinery strength, no wood movement, no load rating. Pure: plain objects in and out.
import { inchesToFeet } from '../core/scale.js';

export const TEMPLATES = {
  table: { label: 'Table', w: 60, d: 36, h: 30 }, bookcase: { label: 'Bookcase', w: 30, d: 12, h: 72 }, desk: { label: 'Desk', w: 60, d: 30, h: 30 },
  bed: { label: 'Bed frame (queen)', w: 62, d: 82, h: 40 }, bench: { label: 'Bench', w: 48, d: 15, h: 18 }, custom: { label: 'Custom (add parts yourself)', w: 36, d: 24, h: 30 },
};
export const FINISHES = { oak: [0.74, 0.58, 0.38], walnut: [0.36, 0.24, 0.16], maple: [0.84, 0.7, 0.5], cherry: [0.6, 0.32, 0.2], birch: [0.86, 0.76, 0.58], white: [0.95, 0.95, 0.93], black: [0.14, 0.14, 0.15], gray: [0.55, 0.57, 0.6] };
const SHEET_AREA = 32, YIELD = 0.8, WASTE = 1.15, r2 = (x) => Math.round(x * 100) / 100;

export function normalizePart(raw = {}, i = 0) {
  const n = (v, d, lo = -1e4, hi = 1e4) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return { id: String(raw.id ?? `p${i + 1}`), name: String(raw.name ?? `Part ${i + 1}`).slice(0, 60), kind: ['panel', 'board', 'leg', 'shelf', 'top'].includes(raw.kind) ? raw.kind : 'board',
    w: n(raw.w, 12, 0.05, 400), d: n(raw.d, 12, 0.05, 400), h: n(raw.h, 0.75, 0.05, 400), x: n(raw.x, 0), y: n(raw.y, 0), z: n(raw.z, 0), finish: raw.finish && FINISHES[raw.finish] ? raw.finish : '' };
}

export function normalizeFurniture(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const template = TEMPLATES[raw.template] ? raw.template : 'table', T = TEMPLATES[template];
  return {
    id: String(raw.id ?? ''), name: String(raw.name ?? T.label.replace(/ \(.*/, '')).slice(0, 60), levelId: String(raw.levelId ?? ''), template,
    w: n(raw.w, T.w, 6, 240), d: n(raw.d, T.d, 4, 240), h: n(raw.h, T.h, 3, 144), x: n(raw.x, 0, -1000, 1000), y: n(raw.y, 0, -1000, 1000), rotation: n(raw.rotation, 0, -360, 360),
    finish: FINISHES[raw.finish] ? raw.finish : template === 'bookcase' || template === 'desk' ? 'birch' : 'oak', shelves: Math.round(n(raw.shelves, 3, 0, 12)), panel: n(raw.panel, 0.75, 0.25, 2),
    parts: Array.isArray(raw.parts) ? raw.parts.map(normalizePart) : null,                                          // null: made from the template; an array: your own parts
  };
}

// the parts a template makes from the piece's overall size
export function templateParts(p) {
  const { w, d, h } = p, t = p.panel, out = [], add = (name, kind, pw, pd, ph, x, y, z) => out.push({ name, kind, w: r2(pw), d: r2(pd), h: r2(ph), x: r2(x), y: r2(y), z: r2(z) });
  if (p.template === 'table') {
    const top = 1, leg = 2.5, over = 1.5, ap = 3.5, apt = 0.75, lh = h - top;
    add('Top', 'top', w, d, top, 0, 0, lh);
    [[over, over], [w - over - leg, over], [over, d - over - leg], [w - over - leg, d - over - leg]].forEach(([x, y], i) => add(`Leg ${i + 1}`, 'leg', leg, leg, lh, x, y, 0));
    add('Front apron', 'board', w - 2 * over - 2 * leg, apt, ap, over + leg, over, lh - ap); add('Back apron', 'board', w - 2 * over - 2 * leg, apt, ap, over + leg, d - over - apt, lh - ap);
    add('Left apron', 'board', apt, d - 2 * over - 2 * leg, ap, over, over + leg, lh - ap); add('Right apron', 'board', apt, d - 2 * over - 2 * leg, ap, w - over - apt, over + leg, lh - ap);
  } else if (p.template === 'bookcase') {
    const back = 0.25, kick = Math.min(3.5, h / 8), inner = w - 2 * t;
    add('Left side', 'panel', t, d, h, 0, 0, 0); add('Right side', 'panel', t, d, h, w - t, 0, 0);
    add('Bottom', 'panel', inner, d - back, t, t, 0, kick); add('Top', 'panel', inner, d - back, t, t, 0, h - t);
    const free = h - t - (kick + t), gap = free / (p.shelves + 1);
    for (let i = 1; i <= p.shelves; i++) add(`Shelf ${i}`, 'shelf', inner, d - back - 0.5, t, t, 0.5, kick + t + gap * i - t / 2);
    add('Back', 'panel', inner + 0.5, back, h - kick, t - 0.25, d - back, kick);
  } else if (p.template === 'desk') {
    const top = 1, side = t, setIn = 1.5;
    add('Top', 'top', w, d, top, 0, 0, h - top); add('Left panel', 'panel', side, d - 2, h - top, setIn, 1, 0); add('Right panel', 'panel', side, d - 2, h - top, w - setIn - side, 1, 0);
    add('Modesty panel', 'panel', w - 2 * setIn - 2 * side, side, 12, setIn + side, d - 4, h - top - 12);
  } else if (p.template === 'bed') {
    const post = 3, rail = 1.5, railH = 7.25, mw = w - 2 * post, ml = d - 2 * post, legH = 10;
    add('Headboard', 'board', w, 1.5, h, 0, d - 1.5, 0); add('Footboard', 'board', w, 1.5, Math.min(h, 18), 0, 0, 0);
    add('Left rail', 'board', rail, ml, railH, 0.5, post, legH); add('Right rail', 'board', rail, ml, railH, w - 0.5 - rail, post, legH);
    add('Ledger left', 'board', 1.5, ml, 1.5, 0.5 + rail, post, legH); add('Ledger right', 'board', 1.5, ml, 1.5, w - 0.5 - rail - 1.5, post, legH);
    const slats = Math.ceil(ml / 3.5 / 2) ; for (let i = 0; i < slats; i++) add(`Slat ${i + 1}`, 'board', mw - 0.5, 3.5, 0.75, post + 0.25, post + (ml - 3.5) * (slats === 1 ? 0 : i / (slats - 1)), legH + railH - 2.25);
  } else if (p.template === 'bench') {
    const seat = 1.5, leg = 2, lh = h - seat, over = 1;
    add('Seat', 'top', w, d, seat, 0, 0, lh);
    [[over, over], [w - over - leg, over], [over, d - over - leg], [w - over - leg, d - over - leg]].forEach(([x, y], i) => add(`Leg ${i + 1}`, 'leg', leg, leg, lh, x, y, 0));
    add('Stretcher', 'board', w - 2 * over - 2 * leg, 1.5, 3, over + leg, d / 2 - 0.75, 8);
  }
  return out;
}

export function planFurniture(input) {
  const p = normalizeFurniture(input), problems = [], notes = [];
  const parts = (p.parts ?? templateParts(p)).map((q, i) => ({ ...normalizePart(q, i), finish: q.finish && FINISHES[q.finish] ? q.finish : p.finish }));
  if (!parts.length) problems.push('The piece has no parts: add some in the properties panel');
  const bw = parts.length ? Math.max(...parts.map((q) => q.x + q.w)) : p.w, bd = parts.length ? Math.max(...parts.map((q) => q.y + q.d)) : p.d, bh = parts.length ? Math.max(...parts.map((q) => q.z + q.h)) : p.h;
  // plan footprint (feet): the bounding rectangle of the parts, turned about the piece's origin
  const c = Math.cos((p.rotation * Math.PI) / 180), s = Math.sin((p.rotation * Math.PI) / 180), at = (lx, ly) => ({ x: Math.round((p.x + inchesToFeet(lx * c - ly * s)) * 1e4) / 1e4, y: Math.round((p.y + inchesToFeet(lx * s + ly * c)) * 1e4) / 1e4 });
  const footprint = [at(0, 0), at(bw, 0), at(bw, bd), at(0, bd)];
  // bill of materials and cut list: the smallest dimension is the thickness, the largest the length
  const dims = (q) => { const a = [q.w, q.d, q.h].sort((x, y) => x - y); return { thickness: a[0], width: a[1], length: a[2] }; };
  const isSheet = (q) => q.kind === 'panel' || q.kind === 'shelf' || (q.kind === 'top' && p.template === 'desk' && false);
  const sheetOf = (th) => (Math.abs(th - 0.75) < 0.01 ? '3/4 in sheet' : Math.abs(th - 0.25) < 0.01 ? '1/4 in sheet' : `${r2(th)} in sheet`);
  const rows = new Map(), sheetArea = new Map(); let boardFeet = 0;
  for (const q of parts) {
    const dm = dims(q), sheet = isSheet(q), stock = sheet ? sheetOf(dm.thickness) : `${r2(dm.thickness)} x ${r2(dm.width)} in board`, key = `${q.name.replace(/ \d+$/, '')}|${stock}|${r2(dm.length)}|${r2(dm.width)}`;
    const row = rows.get(key) ?? { name: q.name.replace(/ \d+$/, ''), stock, length: r2(dm.length), width: r2(dm.width), thickness: r2(dm.thickness), qty: 0 }; row.qty += 1; rows.set(key, row);
    if (sheet) sheetArea.set(stock, (sheetArea.get(stock) ?? 0) + inchesToFeet(dm.length) * inchesToFeet(dm.width)); else boardFeet += (dm.thickness * dm.width * dm.length) / 144;
  }
  const sheets = [...sheetArea].map(([stock, area]) => ({ stock, area: r2(area), count: Math.ceil(area / (SHEET_AREA * YIELD) - 1e-9) }));
  const cutList = [...rows.values()].sort((a, b) => a.stock.localeCompare(b.stock) || b.length - a.length);
  const bom = { parts: parts.length, boardFeet: r2(boardFeet * WASTE), sheets, sheetCount: sheets.reduce((a, x) => a + x.count, 0) };
  // checks: rough rules (see the top of the file)
  for (const q of parts) { if (q.kind === 'shelf') { const L = Math.max(q.w, q.d), limit = 32 * (dims(q).thickness / 0.75); if (L > limit + 1e-6) problems.push(`${q.name} spans ${r2(L)} in at ${r2(dims(q).thickness)} in thick: shelves sag over about ${r2(limit)} in; add a center support, a front stiffener or thicker stock`); } }
  if (bh / Math.min(bw, bd) > 4 && bh > 48) notes.push(`This piece is ${r2(bh)} in tall on a ${r2(Math.min(bw, bd))} in base: anchor it to the wall so it cannot tip over`);
  if (p.template === 'table' && (bh < 26 || bh > 32)) notes.push(`A table ${r2(bh)} in high is outside the usual 28 to 31 in for dining`);
  if (p.template === 'desk' && (bh < 27 || bh > 31)) notes.push(`A desk ${r2(bh)} in high is outside the usual 28 to 30 in`);
  if (p.template === 'bench' && (bh < 15 || bh > 20)) notes.push(`A seat ${r2(bh)} in high is outside the usual 16 to 19 in`);
  if (parts.some((q) => q.z < -1e-6)) problems.push('A part sits below the floor (its height is negative): move it up');
  notes.push('Shelf spans, heights and waste are rough woodworking rules, not engineering: joinery strength, wood movement and load rating are not checked.');
  return { piece: { ...p, parts: p.parts }, ok: problems.length === 0, problems, notes, parts, footprint, bounds: { w: r2(bw), d: r2(bd), h: r2(bh) }, bom, cutList };
}

// the parts as a custom piece (what editing a template piece does first)
export const detach = (p) => normalizeFurniture({ ...p, template: p.template, parts: templateParts(normalizeFurniture(p)) });
