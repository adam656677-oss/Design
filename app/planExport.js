// The plan as files other programs can open: a standalone SVG (styles inside, light colours, no photo), and a DXF drawing (ASCII, R12 style, lines and
// text on named layers, inches) for CAD. Pure: takes the derived view and returns text. PNG is made from the SVG in the browser (main.js).
import { planView, cabinetPolygon, PLAN_VIEWS } from './planView.js';
import { wallFootprint, wallLength } from '../src/core/geometry.js';
import { feetToInches } from '../src/core/scale.js';

const STYLE = `.room{fill:#eef2ef}.area{fill:#5d6676;font-size:12px}.wall{fill:#3b3f48}.opening{stroke:#3b3f48;stroke-width:1}.opening.door{fill:#fff}.opening.window{fill:#bfe0f5}
.cabinet{fill:#e8d9bd;stroke:#6b5436;stroke-width:1.2}.cabinet.wallhung{fill:#f6efe0;fill-opacity:.4;stroke-dasharray:5 3}.cabinet.corner{fill:#cfcdb6}
.label{fill:#1d2330;font-size:10px}.dim{fill:#5d6676;font-size:11px}text{fill:#1d2330;font-family:sans-serif}
.top{fill:rgba(107,84,54,.32);stroke:#6b5436;stroke-width:1.6}.top-cut{fill:rgba(191,224,245,.7);stroke:#6b5436;stroke-width:1}.splash{fill:#3b3f48;opacity:.75}
.sink{fill:rgba(191,224,245,.55);stroke:#6b5436;stroke-width:1}.susan{fill:none;stroke:#6b5436;stroke-width:1}.blind{stroke:#6b5436;stroke-width:1.2;stroke-dasharray:3 3}
.toe{fill:none;stroke:#6b5436;stroke-width:2.2;stroke-dasharray:6 3}.endpanel{fill:#6b5436;opacity:.9}.crown{fill:none;stroke:#6b5436;stroke-width:1.3;stroke-dasharray:2 3}
.swing{fill:none;stroke:#6b5436;stroke-width:1.2;stroke-dasharray:4 3}.swing-leaf{stroke:#6b5436;stroke-width:2}`;

// A standalone SVG of the whole plan with its dimensions (no selection, no photo, no grid).
export function planSvg(view, { units = 'imperial', width = 1400, height = 1000 } = {}) {
  // the dimension labels sit outside the walls: leave room for them
  const pts = Object.values(view.project.walls).flatMap((w) => wallFootprint(w)),
    pad = 1.8;
  const include = pts.length
    ? [
        { x: Math.min(...pts.map((q) => q.x)) - pad, y: Math.min(...pts.map((q) => q.y)) - pad },
        { x: Math.max(...pts.map((q) => q.x)) + pad, y: Math.max(...pts.map((q) => q.y)) + pad },
      ]
    : [];
  const p = planView(view, {
    units,
    fit: { width, height },
    show: { ...PLAN_VIEWS.all.show, photo: false },
    grid: false,
    hint: false,
    minWidth: 100,
    minHeight: 100,
    include,
  });
  return p.svg.replace(/^<svg ([^>]*)>/, (_, attrs) => `<svg ${attrs}><style>${STYLE}</style><rect width="100%" height="100%" fill="#ffffff"/>`);
}

// DXF: group codes and values, one per line. Inches. Layers: WALLS, DOORS, WINDOWS, CAB-BASE, CAB-WALL, CAB-TALL, COUNTERTOPS, TRIM, LABELS.
const LAYERS = [
  ['WALLS', 7],
  ['DOORS', 3],
  ['WINDOWS', 5],
  ['CAB-BASE', 30],
  ['CAB-WALL', 8],
  ['CAB-TALL', 40],
  ['COUNTERTOPS', 6],
  ['TRIM', 1],
  ['LABELS', 7],
];
const fmt = (v) => (Math.round(v * 1e4) / 1e4).toString();
export function planToDxf(view) {
  const g = [];
  const put = (code, value) => g.push(String(code).padStart(3, ' '), String(value));
  const line = (layer, a, b) => {
    put(0, 'LINE');
    put(8, layer);
    put(10, fmt(feetToInches(a.x)));
    put(20, fmt(feetToInches(a.y)));
    put(30, 0);
    put(11, fmt(feetToInches(b.x)));
    put(21, fmt(feetToInches(b.y)));
    put(31, 0);
  };
  const poly = (layer, pts) => pts.forEach((p, i) => line(layer, p, pts[(i + 1) % pts.length]));
  const text = (layer, p, height, s) => {
    put(0, 'TEXT');
    put(8, layer);
    put(10, fmt(feetToInches(p.x)));
    put(20, fmt(feetToInches(p.y)));
    put(30, 0);
    put(40, fmt(height));
    put(1, String(s).replace(/[\r\n]/g, ' '));
    put(72, 1);
    put(11, fmt(feetToInches(p.x)));
    put(21, fmt(feetToInches(p.y)));
    put(31, 0);
    put(73, 2);
  };

  put(0, 'SECTION');
  put(2, 'HEADER');
  put(9, '$ACADVER');
  put(1, 'AC1009');
  put(9, '$INSUNITS');
  put(70, 1);
  put(0, 'ENDSEC');
  put(0, 'SECTION');
  put(2, 'TABLES');
  put(0, 'TABLE');
  put(2, 'LAYER');
  put(70, LAYERS.length);
  for (const [name, color] of LAYERS) {
    put(0, 'LAYER');
    put(2, name);
    put(70, 0);
    put(62, color);
    put(6, 'CONTINUOUS');
  }
  put(0, 'ENDTAB');
  put(0, 'ENDSEC');
  put(0, 'SECTION');
  put(2, 'ENTITIES');
  const walls = Object.values(view.project.walls);
  for (const w of walls) poly('WALLS', wallFootprint(w));
  for (const op of Object.values(view.project.openings)) {
    const w = view.project.walls[op.wallId];
    if (!w) continue;
    const L = wallLength(w),
      d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L },
      n = { x: -d.y, y: d.x },
      t = w.thickness / 2;
    const at = (u, v) => ({ x: w.start.x + d.x * u + n.x * v, y: w.start.y + d.y * u + n.y * v });
    poly(op.kind === 'window' ? 'WINDOWS' : 'DOORS', [at(op.offset, -t), at(op.offset + op.width, -t), at(op.offset + op.width, t), at(op.offset, t)]);
  }
  for (const run of view.runs)
    for (const it of run.items) {
      const pts = cabinetPolygon(run, it);
      poly(it.bottom > 0 ? 'CAB-WALL' : it.type === 'tall' ? 'CAB-TALL' : 'CAB-BASE', pts);
      text('LABELS', { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length }, 2, it.code ?? it.sku);
    }
  if (view.surfaces)
    for (const t of view.surfaces.tops) {
      for (const pl of t.polygons) poly('COUNTERTOPS', pl);
      for (const c of t.cutouts) poly('COUNTERTOPS', c.polygon);
    }
  if (view.trim) {
    for (const p of view.trim.endPanels) poly('TRIM', p.polygon);
    for (const c of view.trim.crown.boards) poly('TRIM', c.polygon);
  }
  put(0, 'ENDSEC');
  put(0, 'EOF');
  return `${g.join('\n')}\n`;
}
