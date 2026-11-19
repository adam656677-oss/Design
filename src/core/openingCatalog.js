// @ts-check
// A maker's door and window catalog as a CSV, turned into library types. This app ships no maker's data: a catalog is something you bring (from a maker's price book or spec sheet, typed
// in or exported to a spreadsheet), one product per row. Columns, by header name in any order and any case:
//   maker, series, sku, name, kind (door or window), unit (a unit-size code like 3050, 3'0" x 5'0"), unit_width_in, unit_height_in, ro_width_in, ro_height_in (rough opening),
//   sill_in, operation, leaves, grid_cols, grid_rows, glazing (0 to 1, doors), shape (arch or round), rise_ratio (arch: rise over width, 0.5 is a half circle), bay_angle, bay_depth_in, bay_panels (3 to 7: a bow instead of an angled bay), bay_pitch (roof pitch over a bay or bow, in 12) (operation bay).
// Sizes: the rough opening is used if given, otherwise the unit size plus 1/2 in each way (a common rule, not any maker's figure: use the maker's rough opening when you have it).
// Rows that cannot be used are skipped and reported by line, never guessed at. Pure: text in, plain objects out.
import { normalizeOpeningType, OPERATIONS, openingType } from './openingLibrary.js';
import { inchesToFeet } from './scale.js';

export const OPENING_CATALOG_HEADER =
  'maker,series,sku,name,kind,unit,unit_width_in,unit_height_in,ro_width_in,ro_height_in,sill_in,operation,leaves,grid_cols,grid_rows,glazing';
export const OPENING_CATALOG_TEMPLATE =
  [
    OPENING_CATALOG_HEADER,
    'Example Maker,Series A,DH3050,Double-hung 3050,window,3050,,,,,24,double-hung,1,1,2,',
    'Example Maker,Series A,CS2036,Casement 2036,window,,24,36,24.5,36.5,48,casement,1,1,1,',
    'Example Maker,Series B,ED3068,Entry door 3068 with glass,door,3068,,,,,0,swing,1,,,0.5',
  ].join('\n') + '\n';

// "3050" is 3'0" wide by 5'0" high; "30510" or "3050" read the way trade catalogs do: the first digit is feet and the next one or two inches (width), then the same for height
export function parseUnitCode(code) {
  const s = String(code ?? '').replace(/\D/g, '');
  if (s.length < 4 || s.length > 6) return null;
  const parts = s.length === 4 ? [s.slice(0, 2), s.slice(2)] : s.length === 5 ? [s.slice(0, 2), s.slice(2)] : [s.slice(0, 3), s.slice(3)];
  const dim = (p) => {
    const ft = Number(p[0]),
      inch = Number(p.slice(1));
    return Number.isFinite(ft) && Number.isFinite(inch) && inch < 12 ? ft * 12 + inch : null;
  };
  const w = dim(parts[0]),
    h = dim(parts[1]);
  return w && h ? { width: w, height: h } : null;
}
const slug = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
// split one CSV line, with "quoted, fields"
function cells(line) {
  const out = [];
  let cur = '',
    q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

export function parseOpeningCatalog(text) {
  const lines = String(text ?? '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/);
  const types = [],
    skipped = [],
    seen = new Set();
  const head = cells(lines[0] ?? '').map((h) => h.toLowerCase());
  if (!['sku', 'kind'].every((k) => head.includes(k)))
    throw new Error('The first line must name the columns, and include at least sku and kind (see the template: File > Door and window catalog template)');
  const col = (row, name) => {
      const i = head.indexOf(name);
      return i >= 0 ? row[i] : '';
    },
    num = (v) => (v === '' || v === undefined ? NaN : Number(v));
  lines.slice(1).forEach((line, k) => {
    if (!line.trim() || line.trim().startsWith('#')) return;
    const n = k + 2,
      row = cells(line),
      skip = (reason) => skipped.push({ line: n, reason }),
      kind = col(row, 'kind').toLowerCase(),
      sku = col(row, 'sku');
    if (!sku) return skip('no sku');
    if (kind !== 'door' && kind !== 'window') return skip(`kind "${kind}" is not door or window`);
    const unit =
      parseUnitCode(col(row, 'unit')) ??
      (num(col(row, 'unit_width_in')) > 0 && num(col(row, 'unit_height_in')) > 0
        ? { width: num(col(row, 'unit_width_in')), height: num(col(row, 'unit_height_in')) }
        : null);
    const roW = num(col(row, 'ro_width_in')),
      roH = num(col(row, 'ro_height_in')),
      roGiven = roW > 0 && roH > 0;
    if (!roGiven && !unit) return skip('no size: give a unit size code, the unit width and height, or the rough opening');
    const wIn = roGiven ? roW : unit.width + 0.5,
      hIn = roGiven ? roH : unit.height + 0.5;
    const op = col(row, 'operation').toLowerCase() || undefined;
    if (op && !OPERATIONS[kind].includes(op)) return skip(`operation "${op}" is not one of ${OPERATIONS[kind].join(', ')}`);
    const maker = col(row, 'maker'),
      series = col(row, 'series'),
      id = [slug(maker) || 'maker', slug(series), slug(sku)].filter(Boolean).join('-');
    if (seen.has(id) || (openingType(id) && !openingType(id).maker)) return skip(`"${sku}" is listed twice or clashes with a built-in type`);
    const t = normalizeOpeningType({
      id,
      name: col(row, 'name') || `${maker} ${series} ${sku}`.trim(),
      kind,
      width: inchesToFeet(wIn),
      height: inchesToFeet(hIn),
      sill: kind === 'door' ? 0 : inchesToFeet(Number.isFinite(num(col(row, 'sill_in'))) ? num(col(row, 'sill_in')) : 36),
      operation: op,
      leaves: num(col(row, 'leaves')) || 1,
      glazing: num(col(row, 'glazing')) || 0,
      grid: { cols: num(col(row, 'grid_cols')) || 1, rows: num(col(row, 'grid_rows')) || 1 },
      shape: col(row, 'shape').toLowerCase() || undefined,
      riseRatio: num(col(row, 'rise_ratio')) || undefined,
      bay:
        op === 'bay'
          ? {
              angle: num(col(row, 'bay_angle')) || 45,
              depth: inchesToFeet(num(col(row, 'bay_depth_in')) || 18),
              bow: num(col(row, 'bay_panels')) >= 3 ? num(col(row, 'bay_panels')) : undefined,
              pitch: col(row, 'bay_pitch') === '' ? undefined : num(col(row, 'bay_pitch')),
            }
          : undefined,
      group: [maker, series].filter(Boolean).join(' ') || 'Imported',
      maker,
      series,
      sku,
      unit: unit ? { width: inchesToFeet(unit.width), height: inchesToFeet(unit.height) } : undefined,
    });
    if (!t) return skip('the size is not a size a door or window can be (check the units: inches)');
    seen.add(id);
    types.push(t);
  });
  return { types, skipped };
}
