// @ts-check
// Notes on the drawings: dimension strings between two points, text notes, leaders (an arrow to a thing with a note) and a north arrow. They sit on a level, are drawn in the plan and on the printed floor-plan
// sheets, and do not change the model. A dimension reads the distance between its two points (in the project's units) unless you type other text. Pure; plan feet.
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const pt = (p, d = { x: 0, y: 0 }) => (p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) ? { x: Number(p.x), y: Number(p.y) } : d);

export const ANNOTATION_KINDS = ['dimension', 'text', 'leader', 'north', 'measure', 'cloud', 'detail'];
const TARGETS = ['wall', 'furniture', 'opening'];
export function normalizeAnnotation(raw = {}) {
  const kind = ANNOTATION_KINDS.includes(raw.kind) ? raw.kind : 'text';
  return {
    id: String(raw.id ?? ''),
    name: String(
      raw.name ??
        {
          dimension: 'Dimension',
          text: 'Note',
          leader: 'Leader',
          north: 'North arrow',
          measure: 'Kept measurements',
          cloud: 'Revision cloud',
          detail: 'Detail callout',
        }[kind],
    ).slice(0, 60),
    levelId: String(raw.levelId ?? ''),
    kind,
    a: pt(raw.a),
    b: pt(raw.b, { x: 1, y: 1 }),
    offset: num(raw.offset, 2, -50, 50),
    text: String(raw.text ?? '').slice(0, 400),
    size: ['S', 'M', 'L'].includes(raw.size) ? raw.size : 'M',
    angle: num(raw.angle, 0, -360, 360),
    // measure: the item the measurements stay on (worked out again from the project each time, see src/core/measure.js)
    target: kind === 'measure' && raw.target && TARGETS.includes(raw.target.type) ? { type: raw.target.type, id: String(raw.target.id ?? '') } : null,
  };
}
export function planAnnotation(input) {
  const a = normalizeAnnotation(input),
    problems = [],
    notes = [];
  const length = Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y);
  if (a.kind === 'dimension' && length < 0.01) problems.push('The dimension has the same point at both ends');
  if ((a.kind === 'text' || a.kind === 'leader') && !a.text.trim()) problems.push('The note has no text');
  if (a.kind === 'measure' && !a.target) problems.push('The kept measurements are not tied to an item');
  if (a.kind === 'cloud' && (Math.abs(a.b.x - a.a.x) < 0.1 || Math.abs(a.b.y - a.a.y) < 0.1))
    problems.push('The revision cloud has no area: drag its two corners apart');
  if (a.kind === 'detail' && length < 0.5) problems.push('The detail circle is too small: make it at least 6 in across');
  return { annotation: a, ok: problems.length === 0, problems, notes, length: Math.round(length * 1000) / 1000 };
}
// the geometry of a dimension string in plan feet: the two points, the line offset to the side, and the extension lines
export function dimensionGeometry(a) {
  const dx = a.b.x - a.a.x,
    dy = a.b.y - a.a.y,
    L = Math.hypot(dx, dy) || 1,
    nx = -dy / L,
    ny = dx / L,
    o = a.offset;
  const p = { x: a.a.x + nx * o, y: a.a.y + ny * o },
    q = { x: a.b.x + nx * o, y: a.b.y + ny * o };
  return {
    line: [p, q],
    ext: [
      [a.a, { x: p.x + nx * 0.25 * Math.sign(o || 1), y: p.y + ny * 0.25 * Math.sign(o || 1) }],
      [a.b, { x: q.x + nx * 0.25 * Math.sign(o || 1), y: q.y + ny * 0.25 * Math.sign(o || 1) }],
    ],
    mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

// sheet setup: the paper and the scale the floor plans are drawn at
export const PAPERS = {
  letter: { w: 11, h: 8.5, label: 'Letter, 11 x 8.5 in' },
  legal: { w: 14, h: 8.5, label: 'Legal, 14 x 8.5 in' },
  tabloid: { w: 17, h: 11, label: 'Tabloid, 17 x 11 in' },
  a4: { w: 11.69, h: 8.27, label: 'A4, 297 x 210 mm' },
  a3: { w: 16.54, h: 11.69, label: 'A3, 420 x 297 mm' },
  archC: { w: 24, h: 18, label: 'Arch C, 24 x 18 in' },
  archD: { w: 36, h: 24, label: 'Arch D, 36 x 24 in' },
};
// inches of paper per foot of building (null: fit the drawing to the sheet)
export const SCALES = {
  fit: { label: 'Fit to the sheet', inPerFt: null },
  '1/8': { label: '1/8 in = 1 ft (1:96)', inPerFt: 0.125 },
  '3/16': { label: '3/16 in = 1 ft (1:64)', inPerFt: 0.1875 },
  '1/4': { label: '1/4 in = 1 ft (1:48)', inPerFt: 0.25 },
  '3/8': { label: '3/8 in = 1 ft (1:32)', inPerFt: 0.375 },
  '1/2': { label: '1/2 in = 1 ft (1:24)', inPerFt: 0.5 },
  '1:50': { label: '1:50 (metric)', inPerFt: 12 / 50 },
  '1:100': { label: '1:100 (metric)', inPerFt: 12 / 100 },
};
export function normalizeSheetSetup(raw = {}) {
  // walls: 'layers' draws each wall type's layers hatched by material; 'poche' fills the cut walls solid, as many plan sets do
  // planView: which plan view or saved layer set ('set:<id>') the floor plan sheets use
  return {
    paper: PAPERS[raw.paper] ? raw.paper : 'letter',
    scale: SCALES[raw.scale] ? raw.scale : 'fit',
    walls: raw.walls === 'poche' ? 'poche' : 'layers',
    planView: /^(set:)?[\w-]{1,44}$/.test(String(raw.planView ?? '')) ? String(raw.planView) : 'all',
    // labels: a sheet of part labels for the shop (one per part of the shop-built cabinets)
    labels: raw.labels === true,
  };
}
// the drawing area inside the margins and the title block, in inches (letter: 10 x 6.55)
export const bodyInches = (paper) => ({ w: PAPERS[paper].w - 1, h: PAPERS[paper].h - 1.95 });

// revisions: the list on the cover and the latest in every title block; a revision cloud names its revision by number
export function normalizeRevisions(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .filter((r) => r && typeof r === 'object')
    .slice(0, 99)
    .map((r, i) => ({
      number: Math.max(1, Math.round(Number(r.number) || i + 1)),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.date ?? '')) ? String(r.date) : '',
      description: String(r.description ?? '').slice(0, 200),
      by: String(r.by ?? '').slice(0, 40),
    }))
    .sort((a, b) => a.number - b.number);
}
// a scalloped outline (a revision cloud) round the rectangle p-q in drawing units: arcs bulging outward along each side, about `r` across
export function cloudPath(p, q, r = 8) {
  const x0 = Math.min(p.x, q.x),
    x1 = Math.max(p.x, q.x),
    y0 = Math.min(p.y, q.y),
    y1 = Math.max(p.y, q.y),
    f = (v) => Math.round(v * 10) / 10,
    corners = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
  let d = `M${f(x0)} ${f(y0)}`;
  for (let i = 0; i < 4; i++) {
    const a = corners[i],
      b = corners[(i + 1) % 4],
      L = Math.hypot(b.x - a.x, b.y - a.y),
      n = Math.max(1, Math.round(L / r)),
      rr = L / n / 2;
    for (let k = 1; k <= n; k++) d += ` A${f(rr)} ${f(rr)} 0 0 1 ${f(a.x + ((b.x - a.x) * k) / n)} ${f(a.y + ((b.y - a.y) * k) / n)}`;
  }
  return d + ' Z';
}

// the layers a plan view can show or hide, and saved layer sets: a name and which layers are on
export const LAYER_KEYS = {
  dims: 'Dimensions',
  cabinets: 'Cabinets',
  openings: 'Doors and windows',
  tops: 'Countertops',
  trim: 'Trim',
  stairs: 'Stairs and railings',
  roofs: 'Roofs',
  framing: 'Floor framing',
  wallFraming: 'Wall framing',
  foundation: 'Foundation',
  site: 'Site and landscape',
  sections: 'Section marks',
  decks: 'Decks',
  retaining: 'Retaining walls',
  furniture: 'Furniture',
  play: 'Playground',
  plants: 'Plants',
  annotations: 'Annotations',
  electric: 'Electrical',
  plumbing: 'Plumbing',
  hvac: 'HVAC',
  loads: 'Load path',
  ceilings: 'Ceilings',
  finishes: 'Finishes',
};
export function normalizeLayerSets(raw) {
  const out = {};
  for (const [id, v] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    if (!/^[\w-]{1,40}$/.test(id) || !v || typeof v !== 'object') continue;
    out[id] = {
      name: String(v.name ?? 'Layer set').slice(0, 60),
      show: Object.fromEntries(Object.keys(LAYER_KEYS).map((k) => [k, v.show?.[k] === true])),
    };
  }
  return out;
}

// callouts: which sheet each building section and each detail is drawn on, so the marks on the plans can name it (and link to it).
// sheetNames is the printed set in order; sections are drawn two to a 'Building sections' sheet and details four to a 'Details' sheet.
// Returns { sections: { id: sheet }, details: { id: { num, sheet } } }; sheet numbers start at 1 and are 0 when the sheet is not in the set.
export function calloutRefs(sheetNames, sections = [], details = []) {
  const pagesOf = (re) =>
    sheetNames
      .map((n, i) => [n, i + 1])
      .filter(([n]) => re.test(n))
      .map(([, i]) => i);
  const secPages = pagesOf(/^Building sections/),
    detPages = pagesOf(/^Details/);
  return {
    sections: Object.fromEntries(sections.map((s, i) => [s.id, secPages[Math.floor(i / 2)] ?? 0])),
    details: Object.fromEntries(details.map((d, i) => [d.id, { num: i + 1, sheet: detPages[Math.floor(i / 4)] ?? 0 }])),
  };
}
