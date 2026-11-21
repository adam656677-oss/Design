// @ts-check
// An aerial photo under the site plan from the USGS National Map orthoimagery (USGSImageryOnly), which is public domain (no licence
// needed): the request for the image covering a rectangle of the plan around the site, and where to place it (centre, feet per pixel,
// turn) so it lines up with the plan. The image is asked for in Web Mercator (EPSG:3857), whose pixels are square on the ground at the
// site's latitude after dividing by cos(latitude). Plan north may be turned from true north (location.north). Pure.
import { feetToLatLon } from './usgs.js';

export const USGS_IMAGERY = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export';
const R = 6378137; // Web Mercator sphere radius, metres
const FT_PER_M = 3.280839895;

/** plan vector to true east and north (feet) when true north is `north` degrees clockwise from plan up */
export function planToTrue(px, py, north = 0) {
  const n = (north * Math.PI) / 180;
  return { e: px * Math.cos(n) - py * Math.sin(n), n: px * Math.sin(n) + py * Math.cos(n) };
}

/**
 * @param {{ lat: number, lon: number, north?: number, x0: number, y0: number, x1: number, y1: number, maxPx?: number }} opt plan rectangle to cover (feet)
 * @returns {{ url: string, widthPx: number, heightPx: number, feetPerPixel: number, cx: number, cy: number, rotation: number }}
 */
export function aerialRequest({ lat, lon, north = 0, x0, y0, x1, y1, maxPx = 1600 }) {
  if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180)) throw new Error('Set the site location first (Roof & Site > Site location and sun)');
  if (!(x1 > x0 && y1 > y0)) throw new Error('The area to cover is empty');
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  // the plan rectangle's corners in true east/north about its centre: the image must cover them all
  const corners = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ].map(([x, y]) => planToTrue(x - cx, y - cy, north));
  const halfE = Math.max(...corners.map((c) => Math.abs(c.e))),
    halfN = Math.max(...corners.map((c) => Math.abs(c.n)));
  // the centre on the earth: the plan origin is (lat, lon); the centre is that far east and north of it
  const off = planToTrue(cx, cy, north),
    centre = feetToLatLon({ lat, lon }, off.e, off.n);
  const mx = (R * centre.lon * Math.PI) / 180,
    my = R * Math.log(Math.tan(Math.PI / 4 + (centre.lat * Math.PI) / 360)),
    stretch = 1 / Math.cos((centre.lat * Math.PI) / 180); // Web Mercator metres per ground metre
  const hx = (halfE / FT_PER_M) * stretch,
    hy = (halfN / FT_PER_M) * stretch;
  const wFt = 2 * halfE,
    hFt = 2 * halfN,
    feetPerPixel = Math.max(wFt, hFt) / maxPx,
    widthPx = Math.max(1, Math.round(wFt / feetPerPixel)),
    heightPx = Math.max(1, Math.round(hFt / feetPerPixel));
  const bbox = [mx - hx, my - hy, mx + hx, my + hy].map((v) => v.toFixed(2)).join(',');
  return {
    url: `${USGS_IMAGERY}?bbox=${bbox}&bboxSR=3857&imageSR=3857&size=${widthPx},${heightPx}&format=jpg&f=image`,
    widthPx,
    heightPx,
    feetPerPixel: Math.round((wFt / widthPx) * 1e6) / 1e6,
    cx,
    cy,
    // the image's up is true north; on the plan true north is turned `north` clockwise, which is a turn of -north (photos turn counter-clockwise)
    rotation: -north,
  };
}
