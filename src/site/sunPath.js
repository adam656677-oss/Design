// @ts-check
// A sun path diagram for the site: where the sun is through the day on the summer solstice, the equinoxes and the winter solstice, at the
// site's latitude, drawn as a polar chart (the centre straight up, the rim the horizon) turned so its north matches true north on the plan.
// Uses sunPosition (src/core/sun.js): local solar time, no clock time or daylight saving. Pure.
import { sunPosition } from '../core/sun.js';

export const SUN_DAYS = [
  { label: 'Jun 21', month: 6, day: 21 },
  { label: 'Mar 20 / Sep 22', month: 3, day: 20 },
  { label: 'Dec 21', month: 12, day: 21 },
];

/**
 * A direction on the plan for an azimuth from true north (degrees clockwise), when true north points `north` degrees clockwise from plan up.
 * @returns {{x:number,y:number}} unit vector in plan coordinates (plan +y is up)
 */
export const planDirection = (azimuth, north = 0) => {
  const a = ((azimuth + north) * Math.PI) / 180;
  return { x: Math.sin(a), y: Math.cos(a) };
};

/**
 * @param {{ lat: number, north?: number }} loc
 * @returns {{ days: { label: string, points: { hour: number, azimuth: number, elevation: number, x: number, y: number }[] }[], north: {x:number,y:number} }}
 *   x, y on a unit disc in plan coordinates: the rim is the horizon, the centre straight overhead
 */
export function sunPath({ lat, north = 0 }) {
  const days = SUN_DAYS.map((d) => {
    const points = [];
    for (let h = 4; h <= 20; h += 0.5) {
      const s = sunPosition({ latitude: lat, month: d.month, day: d.day, hour: h });
      if (s.elevation < 0) continue;
      const r = (90 - s.elevation) / 90,
        v = planDirection(s.azimuth, north);
      points.push({ hour: h, azimuth: s.azimuth, elevation: s.elevation, x: Math.round(v.x * r * 1e4) / 1e4, y: Math.round(v.y * r * 1e4) / 1e4 });
    }
    return { label: d.label, points };
  });
  return { days, north: planDirection(0, north) };
}
