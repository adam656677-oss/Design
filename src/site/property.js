// @ts-check
// Property lines from a deed or plat: a traverse of calls (a bearing and a distance each) from a point of beginning, its closure, area and
// perimeter, and the setback line inside it (front, side and rear setbacks per line), with checks that the house, decks and other
// structures stand inside the setbacks.
// Bearings are quadrant bearings as written on deeds and plats: N 45°30'15" E, S 12-05-00 W, N 90 E, or an azimuth in degrees (123.5).
// Plan feet; north is plan +y, east is plan +x. Curves (arcs) in a deed are not read yet: enter their chords.
// THE SETBACK DISTANCES COME FROM THE LOCAL ZONING CODE: the app has no zoning data; it uses what is typed. Pure.

/** a quadrant bearing or an azimuth, as degrees clockwise from north (0 to 360) */
export function parseBearing(text) {
  const s = String(text ?? '')
    .trim()
    .toUpperCase()
    .replace(/[º°]/g, ' ')
    .replace(/[′']/g, ' ')
    .replace(/[″"]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ');
  if (/^\d+(\.\d+)?$/.test(s)) {
    const az = Number(s);
    if (az < 0 || az > 360) throw new Error(`An azimuth must be from 0 to 360 degrees: "${text}"`);
    return az % 360;
  }
  const m = s.match(/^([NS])\s*(\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?))?(?:\s+(\d+(?:\.\d+)?))?\s*([EW])$/);
  if (!m) throw new Error(`"${text}" is not a bearing. Write it like N 45°30'00" E, S 12-05-00 W, or an azimuth such as 123.5`);
  const deg = Number(m[2]),
    min = Number(m[3] ?? 0),
    sec = Number(m[4] ?? 0);
  if (deg > 90 || min >= 60 || sec >= 60) throw new Error(`"${text}": a quadrant bearing is at most 90 degrees, with minutes and seconds under 60`);
  const a = deg + min / 60 + sec / 3600;
  return m[1] === 'N' ? (m[5] === 'E' ? a : (360 - a) % 360) : m[5] === 'E' ? 180 - a : 180 + a;
}

/** degrees clockwise from north as a quadrant bearing, N 45°30'15" E */
export function formatBearing(az) {
  const a = ((az % 360) + 360) % 360;
  const [ns, ew, q] = a <= 90 ? ['N', 'E', a] : a <= 180 ? ['S', 'E', 180 - a] : a <= 270 ? ['S', 'W', a - 180] : ['N', 'W', 360 - a];
  let total = Math.round(q * 3600);
  const d = Math.floor(total / 3600);
  total -= d * 3600;
  const m = Math.floor(total / 60),
    sec = total - m * 60;
  return `${ns} ${d}°${String(m).padStart(2, '0')}'${String(sec).padStart(2, '0')}" ${ew}`;
}

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);

export function normalizeLot(raw = {}) {
  const calls = (Array.isArray(raw.calls) ? raw.calls : [])
    .slice(0, 200)
    .map((c) => ({
      bearing: String(c?.bearing ?? '').slice(0, 40),
      distance: num(c?.distance, 0, 0, 1e6),
      setback: num(c?.setback, 0, 0, 1000),
      label: String(c?.label ?? '').slice(0, 20),
    }));
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Property').slice(0, 80),
    levelId: String(raw.levelId ?? ''),
    start: { x: num(raw.start?.x, 0, -1e6, 1e6), y: num(raw.start?.y, 0, -1e6, 1e6) },
    calls: calls.length
      ? calls
      : [
          { bearing: 'N 0 E', distance: 100, setback: 25, label: 'front' },
          { bearing: 'N 90 E', distance: 60, setback: 8, label: 'side' },
          { bearing: 'S 0 E', distance: 100, setback: 25, label: 'rear' },
          { bearing: 'S 90 W', distance: 60, setback: 8, label: 'side' },
        ],
  };
}

const area2 = (P) => {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
};

/** the polygon inside P with each edge i moved inward by d[i] (each edge's offset line meets the next one's) */
export function insetPolygon(P, d) {
  const n = P.length,
    s = area2(P) > 0 ? 1 : -1; // counter-clockwise: inward is to the left of each edge
  const lines = P.map((p, i) => {
    const q = P[(i + 1) % n],
      L = Math.hypot(q.x - p.x, q.y - p.y) || 1,
      nx = (-(q.y - p.y) / L) * s,
      ny = ((q.x - p.x) / L) * s;
    return { p: { x: p.x + nx * d[i], y: p.y + ny * d[i] }, v: { x: q.x - p.x, y: q.y - p.y } };
  });
  const out = [];
  for (let i = 0; i < n; i++) {
    const A = lines[(i - 1 + n) % n],
      B = lines[i],
      den = A.v.x * B.v.y - A.v.y * B.v.x;
    if (Math.abs(den) < 1e-12) {
      out.push({ ...B.p });
      continue;
    }
    const t = ((B.p.x - A.p.x) * B.v.y - (B.p.y - A.p.y) * B.v.x) / den;
    out.push({ x: Math.round((A.p.x + A.v.x * t) * 1e4) / 1e4, y: Math.round((A.p.y + A.v.y * t) * 1e4) / 1e4 });
  }
  // the inset turns inside out when the setbacks are larger than the lot
  return Math.sign(area2(out)) === Math.sign(area2(P)) ? out : null;
}

export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** the traverse: corner points, closure error and precision, area, perimeter, the setback line */
export function planLot(input) {
  const lot = normalizeLot(input),
    problems = [],
    notes = [];
  const pts = [{ ...lot.start }];
  let perimeter = 0;
  const legs = [];
  lot.calls.forEach((c, i) => {
    let az = null;
    try {
      az = parseBearing(c.bearing);
    } catch (e) {
      problems.push(`Line ${i + 1}: ${e.message}`);
    }
    if (az === null || !(c.distance > 0)) {
      if (az !== null) problems.push(`Line ${i + 1} has no distance`);
      return;
    }
    const r = (az * Math.PI) / 180,
      p = pts[pts.length - 1],
      q = { x: p.x + c.distance * Math.sin(r), y: p.y + c.distance * Math.cos(r) };
    pts.push(q);
    perimeter += c.distance;
    legs.push({ ...c, azimuth: az, bearing: formatBearing(az), from: p, to: q });
  });
  if (problems.length || legs.length < 3) {
    if (legs.length < 3 && !problems.length) problems.push('A property needs at least three lines');
    return { lot, ok: false, problems, notes, legs, points: pts, polygon: null, setbackLine: null };
  }
  const end = pts[pts.length - 1],
    miss = { x: end.x - lot.start.x, y: end.y - lot.start.y },
    misclosure = Math.hypot(miss.x, miss.y);
  const precision = misclosure > 1e-9 ? Math.round(perimeter / misclosure) : Infinity;
  // surveys close to 1 in 10,000 or better on a typical urban lot; a big miss is a typing mistake in the calls
  if (misclosure > 0.5) problems.push(`The lines do not close: the last one ends ${misclosure.toFixed(2)} ft from the start. Check the bearings and distances`);
  else if (misclosure > 0.01)
    notes.push(`Closure: misses by ${misclosure.toFixed(3)} ft (1 in ${precision}); the corners are adjusted in proportion to the distances`);
  // spread the miss over the corners in proportion to the distance run (the compass rule)
  let run = 0;
  const polygon = legs.map((leg, i) => {
    const t = run / perimeter;
    run += leg.distance;
    const p = i === 0 ? lot.start : legs[i - 1].to;
    return { x: Math.round((p.x - miss.x * t) * 1e4) / 1e4, y: Math.round((p.y - miss.y * t) * 1e4) / 1e4 };
  });
  const area = Math.abs(area2(polygon));
  const setbackLine = legs.some((l) => l.setback > 0)
    ? insetPolygon(
        polygon,
        legs.map((l) => l.setback),
      )
    : null;
  if (legs.some((l) => l.setback > 0) && !setbackLine) problems.push('The setbacks are larger than the lot: nothing can be built');
  return {
    lot,
    ok: problems.length === 0,
    problems,
    notes,
    legs,
    points: pts,
    polygon,
    setbackLine,
    misclosure: Math.round(misclosure * 1000) / 1000,
    precision,
    area: Math.round(area * 100) / 100,
    acres: Math.round((area / 43560) * 10000) / 10000,
    perimeter: Math.round(perimeter * 100) / 100,
    buildableArea: setbackLine ? Math.round(Math.abs(area2(setbackLine)) * 100) / 100 : null,
  };
}

/**
 * Structures outside the setback line, or off the lot.
 * @param {any} lp planLot result
 * @param {{ name: string, points: {x:number,y:number}[] }[]} structures
 */
export function setbackChecks(lp, structures) {
  const problems = [];
  if (!lp.polygon) return problems;
  for (const s of structures) {
    if (!s.points.length) continue;
    const off = s.points.some((q) => !pointInPolygon(q, lp.polygon));
    if (off) problems.push(`${s.name} is outside the property lines of ${lp.lot.name}`);
    else if (lp.setbackLine && s.points.some((q) => !pointInPolygon(q, lp.setbackLine)))
      problems.push(
        `${s.name} is inside the setbacks of ${lp.lot.name}: move it inside the setback line (or confirm a smaller setback with the zoning office)`,
      );
  }
  return problems;
}
