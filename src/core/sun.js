// Where the sun is: azimuth (degrees clockwise from north) and elevation above the horizon for a latitude, a day of the year and an hour of local solar time. The standard
// declination and hour-angle formulas (Cooper's declination), good to about a degree: enough for a shadow study of a building, not for surveying or solar design.
// Local SOLAR time: noon is when the sun is due south (north in the southern hemisphere); clock time and daylight saving are not applied. Pure.
const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];                     // days before the month (not a leap year)
export const dayOfYear = (month, day) => CUM[Math.min(11, Math.max(0, month - 1))] + Math.min(31, Math.max(1, day));

export function sunPosition({ latitude = 40, month = 6, day = 21, hour = 12 } = {}) {
  const lat = rad(Math.min(90, Math.max(-90, latitude))), n = dayOfYear(month, day);
  const decl = rad(23.45 * Math.sin(rad((360 * (284 + n)) / 365))), H = rad(15 * (hour - 12));      // hour angle: 15 degrees per hour from solar noon
  const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H), el = Math.asin(Math.max(-1, Math.min(1, sinEl)));
  const cosAz = (Math.sin(decl) - Math.sin(el) * Math.sin(lat)) / (Math.cos(el) * Math.cos(lat) || 1e-9);
  let az = deg(Math.acos(Math.max(-1, Math.min(1, cosAz)))); if (H > 0) az = 360 - az;              // afternoon: the sun is west of south
  // the formula measures from north: before noon the sun is east (0 to 180), after noon west (180 to 360)
  return { elevation: Math.round(deg(el) * 100) / 100, azimuth: Math.round(az * 100) / 100, declination: Math.round(deg(decl) * 100) / 100, up: el > 0 };
}
