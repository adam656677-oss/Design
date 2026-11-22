// Rooms with a name, a use, a floor finish and a ceiling. Rooms come from the walls (they are found again after every edit), so what you say about a room is kept by the walls that bound it: the
// key is the sorted list of those walls, and if a wall is split or moved so the key changes, the room is matched to the nearest room of the same level with the same centre (within 4 ft).
// Checks (habitable room size and ceiling height, a bedroom's escape window) use common residential minimums as STARTING VALUES, not your code: 7 ft ceilings, 70 sq ft and 7 ft across for a habitable
// room, a bedroom window of 5.7 sq ft net opening with a sill no higher than 44 in. Net opening is estimated from the window's operation (a casement opens about 90 percent, a double-hung half).
// Pure.
import { inchesToFeet } from '../core/scale.js';
import { normalizeFinish } from './finishes.js';

export const ROOM_USES = {
  bedroom: { label: 'Bedroom', habitable: true, egress: true },
  living: { label: 'Living room', habitable: true },
  kitchen: { label: 'Kitchen', habitable: true, exemptSize: true },
  dining: { label: 'Dining room', habitable: true },
  office: { label: 'Office or study', habitable: true },
  bathroom: { label: 'Bathroom', habitable: false },
  laundry: { label: 'Laundry', habitable: false },
  hall: { label: 'Hall', habitable: false },
  closet: { label: 'Closet', habitable: false },
  garage: { label: 'Garage', habitable: false },
  utility: { label: 'Utility or mechanical', habitable: false },
  other: { label: 'Other', habitable: false },
};
export const CEILING_KINDS = { flat: 'Flat', vaulted: 'Vaulted', tray: 'Tray', cathedral: 'Cathedral', coffered: 'Coffered' };
const OPEN_FRACTION = { fixed: 0, 'single-hung': 0.5, 'double-hung': 0.5, slider: 0.5, casement: 0.9, awning: 0.75, hopper: 0.75, bay: 0.5 };
const r2 = (x) => Math.round(x * 100) / 100;

export const roomKey = (room) => [...(room.walls ?? [])].map(String).sort().join('+');
export function normalizeRoomProps(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return {
    name: String(raw.name ?? '').slice(0, 60),
    use: ROOM_USES[raw.use] ? raw.use : 'other',
    floor: raw.floor ? String(raw.floor) : '',
    ceilingKind: CEILING_KINDS[raw.ceilingKind] ? raw.ceilingKind : 'flat',
    ceilingHeight: raw.ceilingHeight === null || raw.ceilingHeight === undefined || raw.ceilingHeight === '' ? null : n(raw.ceilingHeight, null, 4, 40),
    // ceiling details for the ceiling plan (src/arch/ceilings.js): a tray's inset from the walls (ft) and rise (in), coffer spacing (ft), a vault's peak (ft)
    trayInset: n(raw.trayInset, 1.5, 0.5, 10),
    trayRise: n(raw.trayRise, 12, 2, 48),
    cofferSpacing: n(raw.cofferSpacing, 4, 1, 20),
    // floor tiles, paint and trim (src/arch/finishes.js); null when not set
    finish: raw.finish && typeof raw.finish === 'object' ? normalizeFinish(raw.finish) : null,
    peakHeight: raw.peakHeight === null || raw.peakHeight === undefined || raw.peakHeight === '' ? null : n(raw.peakHeight, null, 6, 60),
    cx: n(raw.cx, 0, -1e4, 1e4),
    cy: n(raw.cy, 0, -1e4, 1e4),
    levelId: String(raw.levelId ?? ''),
  };
}
export const normalizeRoomsProps = (raw = {}) => Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k, normalizeRoomProps(v)]));

const centroid = (poly) => {
  let a = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      c = p.x * q.y - q.x * p.y;
    a += c;
    x += (p.x + q.x) * c;
    y += (p.y + q.y) * c;
  }
  a /= 2;
  return Math.abs(a) < 1e-9 ? { x: poly[0].x, y: poly[0].y } : { x: x / (6 * a), y: y / (6 * a) };
};
export const roomCentre = (room) => centroid(room.interior ?? room.polygon);
// the saved properties of a room: its own key, else the saved room of the same level whose centre is within 4 ft
export function propsFor(stored, room, levelId) {
  const key = roomKey(room);
  if (stored?.[key]) return stored[key];
  const c = roomCentre(room);
  let best = null,
    bd = 4;
  for (const v of Object.values(stored ?? {})) {
    if (v.levelId && levelId && v.levelId !== levelId) continue;
    const d = Math.hypot(v.cx - c.x, v.cy - c.y);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}

// one row per room: for the schedule sheet and the checks
export function roomSchedule(rooms, levels = [], { defaultCeiling = 8 } = {}) {
  return rooms.map((r, i) => {
    const p = r.props ?? normalizeRoomProps({}),
      lv = levels.find((l) => l.id === r.levelId),
      h = p.ceilingHeight ?? lv?.height ?? defaultCeiling,
      c = roomCentre(r);
    const xs = (r.interior ?? []).map((q) => q.x),
      ys = (r.interior ?? []).map((q) => q.y);
    return {
      index: i + 1,
      key: roomKey(r),
      name: p.name || `Room ${i + 1}`,
      use: p.use,
      useLabel: ROOM_USES[p.use].label,
      level: lv?.name ?? '',
      area: r2(r.area),
      perimeter: r2(r.perimeter ?? 0),
      ceiling: r2(h),
      ceilingKind: CEILING_KINDS[p.ceilingKind],
      volume: r2(r.area * h),
      floor: p.floor,
      width: r2(Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))),
      centre: { x: r2(c.x), y: r2(c.y) },
    };
  });
}

// checks for the rooms that have a use set (a room left at "Other" is not checked); walls: project walls by id; openings: project openings by id
export function roomChecks(rooms, { levels = [], walls = {}, openings = {}, openingType = () => null } = {}) {
  const out = [];
  rooms.forEach((r, i) => {
    const p = r.props;
    if (!p || p.use === 'other') return;
    const use = ROOM_USES[p.use],
      lv = levels.find((l) => l.id === r.levelId),
      name = p.name || `${use.label} ${i + 1}`,
      h = p.ceilingHeight ?? lv?.height ?? 8,
      area = r.area;
    const xs = (r.interior ?? []).map((q) => q.x),
      ys = (r.interior ?? []).map((q) => q.y),
      narrow = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (use.habitable) {
      if (h < 7 - 1e-9) out.push(`${name}: the ceiling is ${r2(h)} ft: 7 ft is the usual minimum for a habitable room`);
      if (!use.exemptSize && area < 70 - 1e-9) out.push(`${name}: ${r2(area)} sq ft: a habitable room is usually at least 70 sq ft`);
      if (!use.exemptSize && narrow < 7 - 1e-9) out.push(`${name}: ${r2(narrow)} ft across at its narrowest: 7 ft is the usual minimum`);
    }
    if (use.egress) {
      const wins = Object.values(openings).filter((o) => o.kind === 'window' && (r.walls ?? []).includes(o.wallId));
      const net = wins.map((o) => {
        const t = openingType(o.type),
          frac = OPEN_FRACTION[t?.operation ?? 'single-hung'] ?? 0.5,
          sill = (o.sill ?? 0) * 12;
        return { sill, net: o.width * o.height * frac, h: o.height * 12, w: o.width * 12, frac };
      });
      const ok = net.some((x) => x.net >= 5.7 - 1e-9 && x.sill <= 44 + 1e-9 && x.h >= 24 && x.w >= 20);
      if (!wins.length) out.push(`${name}: a bedroom needs a window or door to the outside that people can escape through (none found)`);
      else if (!ok)
        out.push(
          `${name}: no window gives an escape opening of 5.7 sq ft with a sill at most 44 in high (best estimate ${r2(Math.max(...net.map((x) => x.net)))} sq ft; net opening is estimated from how the window opens)`,
        );
    }
  });
  return out;
}
void inchesToFeet;
