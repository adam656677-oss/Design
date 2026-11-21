// @ts-check
// Survey import: point files in the column orders surveyors use (PNEZD and the like), LandXML (CgPoints and surface points), and lidar point
// clouds (LAS, the ASPRS format), all turned into plan points { x: easting, y: northing, z: elevation } in feet, optionally moved near 0, 0.
// Surveys come in state plane or UTM coordinates (hundreds of thousands of feet or metres): moving them near the origin keeps the plan
// workable; the offset is reported so it can be written on the drawings. Pure.

export const ORDERS = {
  PNEZD: { label: 'Point, northing, easting, elevation, description (PNEZD)', cols: ['p', 'n', 'e', 'z'] },
  PENZD: { label: 'Point, easting, northing, elevation, description (PENZD)', cols: ['p', 'e', 'n', 'z'] },
  NEZ: { label: 'Northing, easting, elevation', cols: ['n', 'e', 'z'] },
  ENZ: { label: 'Easting, northing, elevation (x, y, z)', cols: ['e', 'n', 'z'] },
};
// a US survey foot (1200/3937 m) is 1.000002 international feet: a surveyor's feet are taken as feet (2 ft in 1000 miles)
export const UNITS_TO_FT = { ft: 1, usft: 1, m: 3.280839895 };

/** guess the column order from the first data line: 5 or 4 columns with a whole number first is P-first; the larger of two big coordinates is usually northing in the US */
export function guessOrder(text) {
  const line = String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#') && /^[-+]?\d/.test(l));
  if (!line) return 'ENZ';
  const cells = line.split(/[,;\t ]+/),
    nums = cells.map(Number);
  const pFirst = cells.length >= 4 && Number.isInteger(nums[0]) && nums.slice(1, 4).every(Number.isFinite);
  return pFirst ? 'PNEZD' : 'ENZ';
}

/**
 * @param {string} text
 * @param {{ order?: keyof typeof ORDERS, unit?: keyof typeof UNITS_TO_FT }} [opt]
 */
export function parsePointFile(text, { order = 'PNEZD', unit = 'ft' } = {}) {
  const cols = ORDERS[order]?.cols ?? ORDERS.PNEZD.cols,
    k = UNITS_TO_FT[unit] ?? 1,
    points = [],
    skipped = [];
  String(text ?? '')
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const t = raw.trim();
      if (!t || t.startsWith('#')) return;
      const cells = t.split(/\s*[,;\t]\s*|\s+/);
      const v = {};
      cols.forEach((c, j) => (v[c] = cells[j]));
      const e = Number(v.e),
        n = Number(v.n),
        z = Number(v.z);
      if (![e, n, z].every(Number.isFinite) || v.e === '' || v.n === '' || v.z === '') {
        if (i > 0 || !/[a-z]/i.test(t)) skipped.push({ line: i + 1, text: t.slice(0, 60) });
        return;
      }
      const desc = cells.slice(cols.length).join(' ').trim();
      points.push({ x: e * k, y: n * k, z: z * k, name: v.p ?? '', desc });
    });
  return { points, skipped };
}

const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(tag);
  return m ? m[1] : null;
};
/** LandXML 1.x: CgPoint (northing easting elevation) and surface points (P elements in Pnts), with the linear unit from Units */
export function parseLandXml(text) {
  const src = String(text ?? '');
  if (!/<LandXML\b/.test(src)) throw new Error('This is not a LandXML file (no LandXML element)');
  const units = /<Units>([\s\S]*?)<\/Units>/.exec(src)?.[1] ?? '';
  const lin = attr(/<(Imperial|Metric)\b[^>]*>/.exec(units)?.[0] ?? '', 'linearUnit') ?? '';
  const k = /meter|metre/i.test(lin) ? UNITS_TO_FT.m : /millimeter/i.test(lin) ? UNITS_TO_FT.m / 1000 : 1;
  const points = [],
    skipped = [];
  const read = (body, name, desc) => {
    const v = body.trim().split(/\s+/).map(Number);
    if (v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) {
      skipped.push({ name, text: body.trim().slice(0, 60) });
      return;
    }
    points.push({ x: v[1] * k, y: v[0] * k, z: v[2] * k, name, desc });
  };
  for (const m of src.matchAll(/<CgPoint\b([^>]*)>([^<]*)<\/CgPoint>/g)) read(m[2], attr(m[1], 'name') ?? '', attr(m[1], 'desc') ?? attr(m[1], 'code') ?? '');
  const seen = new Set(points.map((p) => `${p.x},${p.y}`));
  for (const m of src.matchAll(/<P\b([^>]*)>([^<]*)<\/P>/g)) {
    const before = points.length;
    read(m[2], attr(m[1], 'id') ?? '', 'surface');
    const p = points[points.length - 1];
    if (points.length > before && seen.has(`${p.x},${p.y}`)) points.pop();
  }
  if (!points.length) throw new Error('The LandXML file has no CgPoints or surface points (breaklines and alignments are not read)');
  return { points, skipped, unit: lin || 'foot (assumed)' };
}

/**
 * LAS lidar (ASPRS 1.0 to 1.4, point formats 0 to 10): the ground points (class 2) when the file is classified, otherwise all points,
 * thinned to the lowest point in each cell of a grid so a few thousand points remain.
 * @param {ArrayBuffer|Uint8Array} buffer
 * @param {{ unit?: keyof typeof UNITS_TO_FT, max?: number }} [opt]
 */
export function parseLas(buffer, { unit = 'm', max = 4000 } = {}) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 227 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'LASF') throw new Error('This is not a LAS lidar file');
  if (bytes[24] === 0 && bytes[25] === 0) throw new Error('This LAS file has no version');
  const offset = dv.getUint32(96, true),
    format = bytes[104] & 0x3f,
    recLen = dv.getUint16(105, true),
    legacyCount = dv.getUint32(107, true);
  if (bytes[104] & 0x80) throw new Error('This LAS file is compressed (LAZ): decompress it to LAS first (for example with LAStools or PDAL)');
  if (format > 10) throw new Error(`LAS point format ${format} is not supported`);
  const minor = bytes[25];
  const count = legacyCount || (minor >= 4 && bytes.byteLength >= 255 ? Number(dv.getBigUint64(247, true)) : 0);
  const sx = dv.getFloat64(131, true),
    sy = dv.getFloat64(139, true),
    sz = dv.getFloat64(147, true),
    ox = dv.getFloat64(155, true),
    oy = dv.getFloat64(163, true),
    oz = dv.getFloat64(171, true);
  const k = UNITS_TO_FT[unit] ?? 1;
  const n = Math.min(count, Math.floor((bytes.byteLength - offset) / recLen));
  const classOf = (o) => (format >= 6 ? bytes[o + 16] : bytes[o + 15] & 0x1f);
  let classified = false;
  for (let i = 0; i < n && !classified; i += Math.max(1, Math.floor(n / 2000))) if (classOf(offset + i * recLen) === 2) classified = true;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const o = offset + i * recLen;
    if (classified && classOf(o) !== 2) continue;
    pts.push({ x: (dv.getInt32(o, true) * sx + ox) * k, y: (dv.getInt32(o + 4, true) * sy + oy) * k, z: (dv.getInt32(o + 8, true) * sz + oz) * k });
  }
  if (!pts.length) throw new Error('The LAS file has no points');
  // thin: the lowest point in each cell of a square grid sized so about `max` cells are filled
  const x0 = Math.min(...pts.map((p) => p.x)),
    x1 = Math.max(...pts.map((p) => p.x)),
    y0 = Math.min(...pts.map((p) => p.y)),
    y1 = Math.max(...pts.map((p) => p.y));
  const cell = Math.max(Math.sqrt(((x1 - x0) * (y1 - y0)) / max), 0.01);
  const cells = new Map();
  for (const p of pts) {
    const key = `${Math.floor((p.x - x0) / cell)},${Math.floor((p.y - y0) / cell)}`,
      cur = cells.get(key);
    if (!cur || p.z < cur.z) cells.set(key, p);
  }
  const r = (v) => Math.round(v * 1000) / 1000;
  return {
    points: [...cells.values()].map((p) => ({ x: r(p.x), y: r(p.y), z: r(p.z) })),
    total: n,
    ground: classified,
    cell: r(cell),
  };
}

/** move points so the lower-left one sits near 0, 0 (whole hundreds of feet, so the offset is easy to write on a drawing) */
export function moveNearOrigin(points) {
  if (!points.length) return { points, offset: { x: 0, y: 0 } };
  const ox = Math.floor(Math.min(...points.map((p) => p.x)) / 100) * 100,
    oy = Math.floor(Math.min(...points.map((p) => p.y)) / 100) * 100;
  return { points: points.map((p) => ({ ...p, x: Math.round((p.x - ox) * 1000) / 1000, y: Math.round((p.y - oy) * 1000) / 1000 })), offset: { x: ox, y: oy } };
}
