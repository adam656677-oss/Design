// @ts-check
// The edge of a roof: fascia (the board on the eave edge), soffit (the underside of the overhang, level, between the wall and the fascia), gutters and downspouts. It follows the eave lines the roof
// engine finds, so it works for any roof the engine builds: gable, hip, shed or flat, over a rectangle or an L. Rake edges (the sloped ends of a gable) get no soffit, gutter or downspout.
//
// THE SIZES ARE TYPICAL, NOT DESIGNED: a 6 in fascia board 1 1/2 in thick, a 5 in K-style gutter, 2 x 3 in downspouts with one at least every 40 ft of gutter and one at each end of a run, a 3/8 in soffit
// panel. Size gutters and downspouts to the roof area and the rainfall where you build. Plan feet for positions and heights, inches for the board and gutter sizes. Pure.
import { inchesToFeet } from '../core/scale.js';

const r2 = (x) => Math.round(x * 100) / 100,
  r3 = (x) => Math.round(x * 1000) / 1000;
export const TRIM_DEFAULTS = { fascia: 6, gutterWidth: 5, gutterDepth: 4, downspoutEvery: 40 };

const inside = (p, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

// roofPlan: what planRoof returns ({ roof, outline, lines }); groundZ: the ground, in the same height scale as the roof (feet; below the roof's own level it is negative)
export function planRoofTrim(roofPlan, { groundZ = 0 } = {}) {
  const roof = roofPlan?.roof,
    tr = roof?.trim ?? {};
  if (!roof || !roofPlan.ok || !(tr.soffit || tr.fascia || tr.gutters)) return null;
  const outline = roofPlan.outline ?? [],
    eaves = roofPlan.lines.filter((l) => l.kind === 'eave'),
    fasciaFt = inchesToFeet(TRIM_DEFAULTS.fascia),
    over = inchesToFeet(roof.overhang);
  const out = { fascia: [], soffit: [], gutters: [], downspouts: [], problems: [], notes: [] };
  for (const e of eaves) {
    const dx = e.b.x - e.a.x,
      dy = e.b.y - e.a.y,
      len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const ux = dx / len,
      uy = dy / len;
    let nx = -uy,
      ny = ux;
    const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
    if (!inside({ x: mid.x + nx * 0.3, y: mid.y + ny * 0.3 }, outline)) {
      nx = -nx;
      ny = -ny;
    } // (nx, ny): from the eave toward the wall (inward)
    const z = e.a.z;
    if (tr.fascia)
      out.fascia.push({
        a: { x: e.a.x, y: e.a.y },
        b: { x: e.b.x, y: e.b.y },
        length: r3(len),
        top: r3(z + 0.1),
        bottom: r3(z + 0.1 - fasciaFt),
        outward: { x: -nx, y: -ny },
      });
    if (tr.soffit && over > 0.05) {
      const zs = r3(z + 0.1 - fasciaFt),
        back = { a: { x: e.a.x + nx * over, y: e.a.y + ny * over }, b: { x: e.b.x + nx * over, y: e.b.y + ny * over } };
      out.soffit.push({ poly: [e.a, e.b, back.b, back.a].map((p) => ({ x: r3(p.x), y: r3(p.y), z: zs })), area: r2(len * over) });
    }
    if (tr.gutters) {
      const gw = inchesToFeet(TRIM_DEFAULTS.gutterWidth),
        gd = inchesToFeet(TRIM_DEFAULTS.gutterDepth),
        top = z - 0.04;
      out.gutters.push({
        a: { x: e.a.x - nx * (gw / 2 + 0.04), y: e.a.y - ny * (gw / 2 + 0.04) },
        b: { x: e.b.x - nx * (gw / 2 + 0.04), y: e.b.y - ny * (gw / 2 + 0.04) },
        length: r3(len),
        top: r3(top),
        bottom: r3(top - gd),
        width: gw,
        outward: { x: -nx, y: -ny },
      });
      const n = Math.max(1, Math.ceil(len / TRIM_DEFAULTS.downspoutEvery - 1e-9)) + (len > 8 ? 1 : 0) - 0; // one at each end of a run, more on a long run
      const count = Math.max(1, Math.ceil(len / TRIM_DEFAULTS.downspoutEvery - 1e-9)),
        spots = count === 1 ? [0] : Array.from({ length: count }, (_, i) => i / (count - 1)); // along the run (0 is its start)
      for (const t of count === 1 ? [0] : spots)
        out.downspouts.push({
          x: r3(e.a.x + ux * len * t - nx * (gw / 2 + 0.04) + (t === 0 ? ux * 0.3 : -ux * 0.3)),
          y: r3(e.a.y + uy * len * t - ny * (gw / 2 + 0.04) + (t === 0 ? uy * 0.3 : -uy * 0.3)),
          top: r3(top - gd),
          bottom: r3(groundZ),
          outward: { x: -nx, y: -ny },
        });
      void n;
    }
  }
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  out.quantities = {
    fasciaFeet: r2(sum(out.fascia, (x) => x.length)),
    soffitArea: r2(sum(out.soffit, (x) => x.area)),
    gutterFeet: r2(sum(out.gutters, (x) => x.length)),
    downspouts: out.downspouts.length,
    downspoutFeet: r2(sum(out.downspouts, (x) => Math.max(0, x.top - x.bottom))),
  };
  if (tr.gutters)
    out.notes.push(
      `Gutters ${TRIM_DEFAULTS.gutterWidth} in K-style and 2 x 3 in downspouts, one every ${TRIM_DEFAULTS.downspoutEvery} ft at most: typical sizes, not designed for your roof area and rainfall.`,
    );
  if (tr.soffit && over <= 0.05) out.notes.push('The roof has no overhang, so there is no soffit.');
  return out;
}
