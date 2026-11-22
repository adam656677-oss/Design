// @ts-check
// Code checks gathered in one report by rule: emergency escape openings, the exit door, hallway width, room size and ceiling height,
// stairs, guards and handrails, smoke alarms and carbon monoxide alarms. Most of the checks are the engines' own (rooms, stairs, railings,
// decks, electrical); this file adds the exit door, hallway width and smoke alarms outside the sleeping rooms, and sorts everything under
// the rule it comes from, with how many things were checked, so a clean rule reads as checked rather than missing.
// THE RULES ARE THE COMMONLY ADOPTED IRC SECTIONS AND VALUES AS STARTING VALUES TO CONFIRM with the edition the local authority has adopted;
// the report is a design aid, not a plan review. Plan feet. Pure.
import { exteriorSides } from './wallTypes.js';
import { pointInPolygon } from '../core/rooms.js';

export const CODE_RULES = [
  { id: 'egress', title: 'Emergency escape openings', ref: 'IRC R310' },
  { id: 'exit', title: 'Exit door', ref: 'IRC R311.2' },
  { id: 'halls', title: 'Hallway width', ref: 'IRC R311.6' },
  { id: 'rooms', title: 'Room size and ceiling height', ref: 'IRC R304, R305' },
  { id: 'stairs', title: 'Stairs', ref: 'IRC R311.7' },
  { id: 'guards', title: 'Guards and handrails', ref: 'IRC R312, R311.7.8' },
  { id: 'smoke', title: 'Smoke alarms', ref: 'IRC R314' },
  { id: 'co', title: 'Carbon monoxide alarms', ref: 'IRC R315' },
];
export const EXIT_DOOR = { width: 3, height: 6 + 8 / 12 }; // ft: a 36 x 80 door gives the 32 in by 78 in clear opening
export const HALL_MIN = 3; // ft
export const SMOKE_VICINITY = 10; // ft from a bedroom to the alarm outside it: a starting value for "in the immediate vicinity"
const r2 = (x) => Math.round(x * 100) / 100;

const distToPoly = (p, poly) =>
  pointInPolygon(p, poly)
    ? 0
    : Math.min(
        ...poly.map((a, i) => {
          const b = poly[(i + 1) % poly.length],
            dx = b.x - a.x,
            dy = b.y - a.y,
            L2 = dx * dx + dy * dy,
            t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
          return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
        }),
      );

/** at least one outside door wide and tall enough to be the exit door (garage doors do not count) */
export function exitDoorCheck(walls, openings, rooms, openingType = (_type) => null) {
  if (!rooms.length) return { checked: 0, problems: [] };
  const sides = exteriorSides(walls, rooms),
    outsideDoors = openings.filter((o) => o.kind === 'door' && sides.get(o.wallId) && openingType(o.type)?.operation !== 'garage');
  const ok = outsideDoors.some((o) => o.width >= EXIT_DOOR.width - 1e-6 && o.height >= EXIT_DOOR.height - 1e-6);
  return {
    checked: outsideDoors.length || 1,
    problems: ok
      ? []
      : [
          outsideDoors.length
            ? `No outside door is at least 36 in wide and 80 in high: the exit door needs a clear opening of 32 in by 78 in (widest now ${r2(Math.max(...outsideDoors.map((o) => o.width)) * 12)} in)`
            : 'There is no outside door other than a garage door: the house needs an exit door with a clear opening of 32 in by 78 in',
        ],
  };
}

/** hallways at least 3 ft across at their narrowest */
export function hallCheck(rooms) {
  const halls = rooms.filter((r) => r.props?.use === 'hall'),
    problems = [];
  halls.forEach((r) => {
    const P = r.interior ?? r.polygon ?? [],
      xs = P.map((q) => q.x),
      ys = P.map((q) => q.y),
      narrow = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (narrow < HALL_MIN - 1e-6) problems.push(`${r.props.name || 'A hallway'}: ${r2(narrow * 12)} in across: a hallway needs at least 36 in`);
  });
  return { checked: halls.length, problems };
}

/** a smoke alarm outside each bedroom, on its level and within SMOKE_VICINITY ft of it */
export function smokeVicinityCheck(rooms, devices) {
  const beds = rooms.filter((r) => r.props?.use === 'bedroom'),
    alarms = devices.filter((d) => d.type === 'smoke' || d.type === 'combo'),
    problems = [];
  if (!alarms.length) return { checked: beds.length, problems };
  const inBed = (d) => beds.some((b) => (!b.levelId || !d.levelId || b.levelId === d.levelId) && pointInPolygon(d, b.interior ?? b.polygon));
  beds.forEach((b, i) => {
    const near = alarms.some(
      (d) => !inBed(d) && (!b.levelId || !d.levelId || b.levelId === d.levelId) && distToPoly(d, b.interior ?? b.polygon) <= SMOKE_VICINITY + 1e-6,
    );
    if (!near)
      problems.push(`${b.props.name || `Bedroom ${i + 1}`}: no smoke alarm outside it within ${SMOKE_VICINITY} ft (one is needed outside each sleeping area)`);
  });
  return { checked: beds.length, problems };
}

/**
 * The report: each rule with what was checked and what was found.
 * @param {Record<string, { checked: number, problems: string[] }>} found by rule id
 */
export function codeReport(found) {
  const rules = CODE_RULES.map((r) => {
    const f = found[r.id] ?? { checked: 0, problems: [] };
    return { ...r, checked: f.checked, problems: f.problems, status: f.problems.length ? 'issues' : f.checked ? 'ok' : 'not checked' };
  });
  return { rules, issues: rules.reduce((a, r) => a + r.problems.length, 0) };
}

/** sort the room checks (src/arch/roomProps.js) into escape openings and room size */
export const splitRoomChecks = (msgs) => ({
  egress: msgs.filter((m) => /escape|window or door to the outside/.test(m)),
  rooms: msgs.filter((m) => !/escape|window or door to the outside/.test(m)),
});
