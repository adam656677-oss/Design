// @ts-check
// Ground elevations from the USGS 3D Elevation Program (3DEP) through the Elevation Point Query Service:
// https://epqs.nationalmap.gov/v1/json?x=<longitude>&y=<latitude>&units=Feet&wkid=4326 returns { value: <elevation in feet> } for one point
// (about 1 m data where it exists, otherwise coarser; the service reports -1000000 where it has no data, such as outside the United States).
// The job's location is a latitude and longitude for the plan's 0, 0; plan feet are turned into degrees with a flat-earth approximation,
// which is good to well under a foot across a building site. North is plan +y, east plan +x.
// The fetch is passed in, so this stays pure and testable; the app passes the browser's fetch.

export const EPQS = 'https://epqs.nationalmap.gov/v1/json';
const FT_PER_DEG_LAT = 364000; // about 69.0 miles per degree of latitude
export const NO_DATA = -1000000;

export function feetToLatLon({ lat, lon }, x, y) {
  return {
    lat: lat + y / FT_PER_DEG_LAT,
    lon: lon + x / (FT_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180)),
  };
}

/**
 * A grid of points over a rectangle of the plan, each with its latitude and longitude.
 * @param {{ lat: number, lon: number, x0: number, y0: number, x1: number, y1: number, spacing?: number, max?: number }} opt
 */
export function gridPoints({ lat, lon, x0, y0, x1, y1, spacing = 20, max = 400 }) {
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new Error('Type the latitude (-90 to 90) and longitude (-180 to 180) of the site');
  if (!(x1 > x0 && y1 > y0)) throw new Error('The area to sample is empty');
  let s = Math.max(1, spacing);
  // keep the number of requests reasonable: widen the spacing until the grid fits
  while (Math.floor((x1 - x0) / s + 1) * Math.floor((y1 - y0) / s + 1) > max) s *= 1.25;
  const nx = Math.floor((x1 - x0) / s) + 1,
    ny = Math.floor((y1 - y0) / s) + 1,
    out = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = Math.round((x0 + i * s) * 100) / 100,
        y = Math.round((y0 + j * s) * 100) / 100;
      out.push({ x, y, ...feetToLatLon({ lat, lon }, x, y) });
    }
  return { points: out, spacing: Math.round(s * 100) / 100 };
}

/**
 * Ask the service for every point, a few at a time.
 * @param {{x:number,y:number,lat:number,lon:number}[]} points
 * @param {{ fetch: (url: string) => Promise<any>, concurrency?: number, onProgress?: (done: number, total: number) => void }} opt
 * @returns {Promise<{ points: {x:number,y:number,z:number}[], missing: number }>}
 */
export async function fetchElevations(points, { fetch, concurrency = 6, onProgress = () => {} }) {
  const out = new Array(points.length).fill(null);
  let next = 0,
    done = 0;
  const one = async (k) => {
    const p = points[k],
      url = `${EPQS}?x=${p.lon.toFixed(7)}&y=${p.lat.toFixed(7)}&units=Feet&wkid=4326&includeDate=false`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`The USGS elevation service answered ${res.status}`);
    const body = await res.json();
    const z = Number(body?.value);
    out[k] = Number.isFinite(z) && z > NO_DATA + 1 ? Math.round(z * 100) / 100 : null;
    onProgress(++done, points.length);
  };
  const worker = async () => {
    while (next < points.length) await one(next++);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, points.length) }, worker));
  const ok = points.map((p, k) => (out[k] === null ? null : { x: p.x, y: p.y, z: out[k] })).filter(Boolean);
  return { points: /** @type {{x:number,y:number,z:number}[]} */ (ok), missing: points.length - ok.length };
}
