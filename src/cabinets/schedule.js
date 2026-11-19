// @ts-check
// Cabinet and opening schedules with CSV output. Money in integer cents.
import { openingType, casingById, casingFeet } from '../core/openingLibrary.js';
import { fmtIn } from './elevation.js';
import { feetToInches } from '../core/scale.js';
const PREFIX = { base: 'B', wall: 'W', tall: 'T', corner: 'C', vanity: 'V', filler: 'F', panel: 'P' };
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows, columns) => [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\n');

export function cabinetSchedule(runs) {
  const map = new Map();
  for (const run of runs)
    for (const it of run.items) {
      const w = it.width,
        h = it.top - it.bottom,
        d = it.depth;
      const kind = it.bottom > 0 ? 'wall' : it.type;
      const key = JSON.stringify([kind, it.sku, it.code ?? null, w, h, d, it.snapshot?.options ?? null, it.design ?? null]);
      const row = map.get(key) ?? {
        kind,
        sku: it.code ?? it.sku ?? '',
        name: it.snapshot?.name ?? '',
        width: w,
        height: h,
        depth: d,
        size: `${fmtIn(w)} x ${fmtIn(h)} x ${fmtIn(d)}`,
        qty: 0,
        unitCents: it.priceCents ?? 0,
        totalCents: 0,
        locations: [],
      };
      row.qty += 1;
      row.totalCents += it.priceCents ?? 0;
      row.locations.push(`${run.id}:${it.id}`);
      map.set(key, row);
    }
  const rows = [...map.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.sku.localeCompare(b.sku) || a.width - b.width);
  const counters = {};
  for (const r of rows) {
    const p = PREFIX[r.kind] ?? (r.kind[0] ?? 'X').toUpperCase();
    counters[p] = (counters[p] ?? 0) + 1;
    r.mark = `${p}${counters[p]}`;
    r.locations = r.locations.join(' ');
  }
  return { rows, totalQty: rows.reduce((s, r) => s + r.qty, 0), totalCents: rows.reduce((s, r) => s + r.totalCents, 0) };
}
export const CABINET_COLUMNS = ['mark', 'sku', 'name', 'size', 'qty', 'unitCents', 'totalCents', 'locations'];

// openings: array or object of { id, wallId, kind, width, height, sill, offset } in feet (as in openings.js).
export function openingSchedule(openings) {
  const list = Array.isArray(openings) ? openings : Object.values(openings);
  const map = new Map();
  for (const o of list) {
    const key = JSON.stringify([o.kind, o.width, o.height, o.sill, o.type ?? '']);
    const wIn = feetToInches(o.width),
      hIn = feetToInches(o.height),
      sIn = feetToInches(o.sill);
    const row = map.get(key) ?? {
      kind: o.kind,
      type: o.type ?? null,
      name:
        ((ty) => (ty ? `${ty.name}${ty.maker ? ` (${ty.maker} ${ty.sku ?? ''})`.replace(' )', ')') : ''}` : null))(openingType(o.type)) ??
        (o.kind === 'door' ? 'Door' : o.kind === 'window' ? 'Window' : o.kind),
      ids: [],
      widthIn: wIn,
      heightIn: hIn,
      sillIn: sIn,
      size: `${fmtIn(wIn)} x ${fmtIn(hIn)}`,
      sill: fmtIn(sIn),
      qty: 0,
      walls: new Set(),
    };
    row.qty += 1;
    row.walls.add(o.wallId ?? '');
    if (o.id) row.ids.push(o.id);
    map.set(key, row);
  }
  const rows = [...map.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.widthIn - b.widthIn);
  const n = {};
  for (const r of rows) {
    const p = r.kind === 'door' ? 'D' : r.kind === 'window' ? 'W' : (r.kind[0] ?? 'X').toUpperCase();
    n[p] = (n[p] ?? 0) + 1;
    r.mark = `${p}${n[p]}`;
    r.walls = [...r.walls].filter(Boolean).sort().join(' ');
  }
  const marks = {};
  for (const r of rows) for (const id of r.ids) marks[id] = r.mark;
  // casing (trim) by style and side, with 10% for waste
  const trim = new Map();
  for (const o of list)
    for (const [side, id] of [
      ['Inside', o.casing],
      ['Outside', o.casingOut],
    ]) {
      const c = casingById(id);
      if (!c) continue;
      const k = `${id}|${side}`,
        cur = trim.get(k) ?? { id, name: c.name, width: c.width, side, openings: 0, feet: 0 };
      cur.openings += 1;
      cur.feet += casingFeet(o, id);
      trim.set(k, cur);
    }
  const trimRows = [...trim.values()]
    .map((r) => ({ ...r, feet: Math.round(r.feet * 100) / 100, feetWithWaste: Math.round(r.feet * 110) / 100 }))
    .sort((a, b) => a.side.localeCompare(b.side) || a.name.localeCompare(b.name));
  return { rows, totalQty: rows.reduce((s, r) => s + r.qty, 0), marks, trim: trimRows };
}
export const OPENING_COLUMNS = ['mark', 'kind', 'size', 'sill', 'qty', 'walls'];
