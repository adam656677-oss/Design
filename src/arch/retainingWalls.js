// @ts-check
// Retaining walls: a poured wall along a plan line that holds back higher ground. The retained side is the side where the ground is higher. With a survey and a building pad the height is the
// difference of the ground on the two sides (sampled every foot along the wall); without one, or when you type a height, that height is used. The wall stands on a footing that goes below
// the frost line on the low side, with a drain tile and gravel behind it.
//
// THE SIZES ARE PLACEHOLDERS: stem thickness by height, footing width of 0.6 x the height, a 12 in minimum footing, the frost depth and the 4 ft rule for "needs an engineer" are common
// starting values, not a design. A retaining wall holds back soil that pushes with real force (more with a slope above, a driveway or a building nearby, or water): have every one checked,
// and every one over 4 ft (measured from the bottom of the footing) must be designed by an engineer in most places.
// Plan feet for position and height, inches for member sizes. Pure: no document, no drawing.
import { feetToInches, inchesToFeet } from '../core/scale.js';

const r2 = (x) => Math.round(x * 100) / 100,
  r3 = (x) => Math.round(x * 1000) / 1000;

export function normalizeRetainingWall(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const pt = (p) => (p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) ? { x: Number(p.x), y: Number(p.y) } : null);
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Retaining wall'),
    a: pt(raw.a),
    b: pt(raw.b),
    high: raw.high === 'right' ? 'right' : 'left', // which side of a to b the higher ground is on
    height: raw.height === null || raw.height === undefined || raw.height === '' ? null : n(raw.height, null, 0.5, 30), // feet: null reads the ground
    frost: n(raw.frost, 12, 0, 96),
    drain: raw.drain !== false, // frost depth in inches below the low-side ground
  };
}

const stemFor = (hFt) => (hFt <= 3 ? 8 : hFt <= 4 ? 10 : hFt <= 6 ? 12 : 16); // placeholder stem thickness (in) by exposed height

// grade: (x, y) => ground height or null, as arch.grade gives it (relative to the main floor)
export function planRetainingWall(input, { grade = null } = {}) {
  const w = normalizeRetainingWall(input),
    problems = [],
    notes = [];
  if (!w.a || !w.b) return { wall: w, ok: false, problems: ['The wall needs two ends'], notes, samples: [], quantities: null };
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  if (L < 1) return { wall: w, ok: false, problems: ['The wall is under 1 ft long'], notes, samples: [], quantities: null };
  const d = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L },
    left = { x: -d.y, y: d.x },
    hi = w.high === 'left' ? left : { x: -left.x, y: -left.y }; // hi: toward the retained ground
  const n = Math.max(2, Math.ceil(L)),
    samples = [];
  let derived = false;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      p = { x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t };
    let high = null,
      low = null,
      h = w.height ?? 4;
    if (grade) {
      const gh = grade(p.x + hi.x * 1.5, p.y + hi.y * 1.5),
        gl = grade(p.x - hi.x * 1.5, p.y - hi.y * 1.5);
      if (gh !== null && gh !== undefined && gl !== null && gl !== undefined) {
        high = gh;
        low = gl;
        if (w.height === null) {
          h = Math.max(0, gh - gl);
          derived = true;
        }
      }
    }
    samples.push({ ...p, t: r3(t), high, low, h: r3(h) });
  }
  const hMax = Math.max(...samples.map((s) => s.h)),
    hAvg = samples.reduce((a, s) => a + s.h, 0) / samples.length;
  if (hMax < 0.5)
    problems.push(
      'The ground is nearly level on both sides of this wall, so there is nothing for it to hold back: move it, change the survey, or type a height',
    );
  const stem = stemFor(hMax),
    embed = Math.max(w.frost, 6),
    footT = Math.max(12, stem),
    footW = Math.max(16, Math.ceil((0.6 * feetToInches(hMax)) / 2) * 2),
    toe = Math.round(footW / 3);
  const totalH = hMax + inchesToFeet(embed); // from the bottom of the footing to the top of the wall
  if (totalH > 4 + 1e-9)
    problems.push(
      `The wall is ${r2(totalH)} ft from the bottom of the footing to the top: a wall over 4 ft needs an engineer's design (soil, drainage, slope and loads above)`,
    );
  if (w.height !== null && derived === false && grade) notes.push('A typed height is used instead of the ground from the survey');
  if (!grade && w.height === null) notes.push('No survey and pad: the wall is 4 ft high until you type a height or add a survey');
  notes.push(
    'Backfill with gravel and a perforated drain tile at the bottom, drained to daylight or a sump; solid soil against the wall holds water and pushes much harder',
  );
  // the plan outline: the stem is the line a to b with its thickness on the retained side; the footing is wider, with a toe on the low side
  const off = (p, k) => ({ x: r3(p.x + hi.x * k), y: r3(p.y + hi.y * k) }),
    stemFt = inchesToFeet(stem),
    toeFt = inchesToFeet(toe),
    footFt = inchesToFeet(footW);
  const outline = [w.a, w.b, off(w.b, stemFt), off(w.a, stemFt)],
    footing = [off(w.a, -toeFt), off(w.b, -toeFt), off(w.b, footFt - toeFt), off(w.a, footFt - toeFt)];
  // quantities: concrete by cubic yards, drain and gravel behind, and the dirt dug for the footing
  let stemCu = 0;
  for (let i = 0; i < n; i++) {
    const hh = (samples[i].h + samples[i + 1].h) / 2 + inchesToFeet(embed) - inchesToFeet(footT);
    stemCu += (L / n) * stemFt * Math.max(0, hh);
  }
  const footCu = L * footFt * inchesToFeet(footT),
    yards = (cf) => r2(cf / 27);
  const quantities = {
    length: r2(L),
    maxHeight: r2(hMax),
    averageHeight: r2(hAvg),
    stemThickness: stem,
    footingWidth: footW,
    footingThickness: footT,
    toe,
    embed,
    bottomBelowLow: r2(inchesToFeet(embed)),
    stemYards: yards(stemCu),
    footingYards: yards(footCu),
    totalYards: yards(stemCu + footCu),
    drainFeet: w.drain ? r2(L) : 0,
    gravelYards: yards(L * 1 * Math.max(0, hAvg)),
    excavationYards: yards(L * (footFt + 2) * (inchesToFeet(embed) + hAvg / 2)),
    rebarFeet: r2(L * 3 + Math.ceil(L / (16 / 12)) * (hAvg + inchesToFeet(embed))),
    engineer: totalH > 4 + 1e-9,
  };
  return { wall: w, ok: true, derived, length: r2(L), samples, outline, footing, hi, quantities, problems, notes };
}
