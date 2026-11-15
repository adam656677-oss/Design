// Notes on the drawings: dimension strings between two points, text notes, leaders (an arrow to a thing with a note) and a north arrow. They sit on a level, are drawn in the plan and on the printed floor-plan
// sheets, and do not change the model. A dimension reads the distance between its two points (in the project's units) unless you type other text. Pure; plan feet.
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p, d = { x: 0, y: 0 }) => (p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) ? { x: Number(p.x), y: Number(p.y) } : d);

export const ANNOTATION_KINDS = ['dimension', 'text', 'leader', 'north'];
// An anchor ties a point to the start or end of a wall, so a dimension follows the wall when it moves.
const anchor = (r) => (r && typeof r.wallId === 'string' && r.wallId && ['start', 'end'].includes(r.end) ? { wallId: r.wallId, end: r.end } : null);
export function normalizeAnnotation(raw = {}) {
  const kind = ANNOTATION_KINDS.includes(raw.kind) ? raw.kind : 'text';
  const out = { id: String(raw.id ?? ''), name: String(raw.name ?? ({ dimension: 'Dimension', text: 'Note', leader: 'Leader', north: 'North arrow' }[kind])).slice(0, 60), levelId: String(raw.levelId ?? ''), kind, a: pt(raw.a), b: pt(raw.b, { x: 1, y: 1 }),
    offset: num(raw.offset, 2, -50, 50), text: String(raw.text ?? '').slice(0, 400), size: ['S', 'M', 'L'].includes(raw.size) ? raw.size : 'M', angle: num(raw.angle, 0, -360, 360) };
  const aRef = anchor(raw.aRef), bRef = anchor(raw.bRef); if (aRef) out.aRef = aRef; if (bRef) out.bRef = bRef;
  return out;
}
// The annotation with its anchored points moved to where their walls are now; a point whose wall is gone keeps its last place.
export function resolveAnchors(a, walls = {}) {
  const at = (ref, fallback) => { const w = ref && walls[ref.wallId]; return w ? { x: w[ref.end].x, y: w[ref.end].y } : fallback; };
  if (!a.aRef && !a.bRef) return a;
  return { ...a, a: at(a.aRef, a.a), b: at(a.bRef, a.b) };
}

// Text and dimension style for the plan and the sheets: text size, the mark at the ends of a dimension, and how a length is written.
export const TEXT_SIZES = { S: { label: 'Small', k: 0.85 }, M: { label: 'Medium', k: 1 }, L: { label: 'Large', k: 1.25 } };
export const DIM_TICKS = { dot: 'Dots', tick: 'Slashes (architectural)', arrow: 'Arrows' };
export const DIM_FORMATS = { ftin: 'Feet and inches (12\'-6")', in: 'Inches (150")', decimal: 'Decimal feet (12.50 ft)' };
export function normalizeTextStyle(raw = {}) { return { size: TEXT_SIZES[raw.size] ? raw.size : 'M', ticks: DIM_TICKS[raw.ticks] ? raw.ticks : 'dot', format: DIM_FORMATS[raw.format] ? raw.format : 'ftin' }; }
// A length in feet written in the chosen format (metric display ignores the format: it is always metres).
export function formatDim(feet, units, style, formatLength) {
  if (units !== 'imperial' || !style || style.format === 'ftin') return formatLength(feet, units);
  if (style.format === 'in') { const inches = Math.round(feet * 12 * 8) / 8, whole = Math.floor(inches), frac = inches - whole, f = { 0.125: '1/8', 0.25: '1/4', 0.375: '3/8', 0.5: '1/2', 0.625: '5/8', 0.75: '3/4', 0.875: '7/8' }[frac]; return `${whole}${f ? ` ${f}` : ''}"`; }
  return `${(Math.round(feet * 100) / 100).toFixed(2)} ft`;
}

// Saved 3D views: a name, where the camera stands and what it looks at (metres, the 3D scene's frame).
const vec = (v) => (Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(Number(n))) ? v.map(Number) : null);
export function normalizeCamera(raw = {}) { const position = vec(raw.position), target = vec(raw.target); return position && target ? { id: String(raw.id ?? ''), name: String(raw.name ?? 'View').slice(0, 60), position, target } : null; }
export function normalizeCameras(raw = []) { return (Array.isArray(raw) ? raw : []).map(normalizeCamera).filter(Boolean); }
export function planAnnotation(input) {
  const a = normalizeAnnotation(input), problems = [], notes = [];
  const length = Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y);
  if (a.kind === 'dimension' && length < 0.01) problems.push('The dimension has the same point at both ends');
  if ((a.kind === 'text' || a.kind === 'leader') && !a.text.trim()) problems.push('The note has no text');
  return { annotation: a, ok: problems.length === 0, problems, notes, length: Math.round(length * 1000) / 1000 };
}
// the geometry of a dimension string in plan feet: the two points, the line offset to the side, and the extension lines
export function dimensionGeometry(a) {
  const dx = a.b.x - a.a.x, dy = a.b.y - a.a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, o = a.offset;
  const p = { x: a.a.x + nx * o, y: a.a.y + ny * o }, q = { x: a.b.x + nx * o, y: a.b.y + ny * o };
  return { line: [p, q], ext: [[a.a, { x: p.x + nx * 0.25 * Math.sign(o || 1), y: p.y + ny * 0.25 * Math.sign(o || 1) }], [a.b, { x: q.x + nx * 0.25 * Math.sign(o || 1), y: q.y + ny * 0.25 * Math.sign(o || 1) }]], mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

// sheet setup: the paper and the scale the floor plans are drawn at
export const PAPERS = { letter: { w: 11, h: 8.5, label: 'Letter, 11 x 8.5 in' }, legal: { w: 14, h: 8.5, label: 'Legal, 14 x 8.5 in' }, tabloid: { w: 17, h: 11, label: 'Tabloid, 17 x 11 in' }, a4: { w: 11.69, h: 8.27, label: 'A4, 297 x 210 mm' }, a3: { w: 16.54, h: 11.69, label: 'A3, 420 x 297 mm' }, archC: { w: 24, h: 18, label: 'Arch C, 24 x 18 in' }, archD: { w: 36, h: 24, label: 'Arch D, 36 x 24 in' } };
// inches of paper per foot of building (null: fit the drawing to the sheet)
export const SCALES = { fit: { label: 'Fit to the sheet', inPerFt: null }, '1/8': { label: '1/8 in = 1 ft (1:96)', inPerFt: 0.125 }, '3/16': { label: '3/16 in = 1 ft (1:64)', inPerFt: 0.1875 }, '1/4': { label: '1/4 in = 1 ft (1:48)', inPerFt: 0.25 }, '3/8': { label: '3/8 in = 1 ft (1:32)', inPerFt: 0.375 }, '1/2': { label: '1/2 in = 1 ft (1:24)', inPerFt: 0.5 }, '1:50': { label: '1:50 (metric)', inPerFt: 12 / 50 }, '1:100': { label: '1:100 (metric)', inPerFt: 12 / 100 } };
export function normalizeSheetSetup(raw = {}) { return { paper: PAPERS[raw.paper] ? raw.paper : 'letter', scale: SCALES[raw.scale] ? raw.scale : 'fit' }; }
// the drawing area inside the margins and the title block, in inches (letter: 10 x 6.55)
export const bodyInches = (paper) => ({ w: PAPERS[paper].w - 1, h: PAPERS[paper].h - 1.95 });
