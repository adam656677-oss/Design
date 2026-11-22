// @ts-check
// The cost report: the material takeoff priced from your supplier's price book, with labour hours per unit at your labour rate, sales tax on
// materials, contingency and markup. Prices are kept by a price key, the item without the object's name and with its unit ("ridge|ft",
// "2x4 x 8 ft|pieces"), so one price covers every roof's ridge or every 8 ft 2x4. Export a price book template with every key the project
// uses, fill in the prices from your supplier, and import it. When the lumber list is on, the framing lumber is priced from the packed list
// (src/arch/lumberList.js) instead of a board for each cut. NOTHING HERE IS A PRICE: every price, labour hour, rate and percentage is yours to
// enter; lines with no price are listed as unpriced and left out of the totals. Dollars, rounded to cents. Pure.

import { buildTakeoff } from './takeoff.js';

const r2 = (x) => Math.round(x * 100) / 100;
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
const LUMBER_ROW = /^\d+(?:\/\d+)?x\d+(?:\.\d+)? x [\d.]+ ft$/;

/** the price key of a takeoff row: the item after the object's name ("Roof 1: ridge" -> "ridge"), lower case, with the unit */
export function priceKey(item, unit) {
  const s = String(item ?? ''),
    i = s.lastIndexOf(': ');
  return `${(i >= 0 ? s.slice(i + 2) : s).trim().toLowerCase()}|${String(unit ?? '')
    .trim()
    .toLowerCase()}`;
}

export function normalizeCosts(raw = {}) {
  /** @type {any} */
  const g = raw && typeof raw === 'object' ? raw : {};
  const prices = {};
  for (const [k, v] of Object.entries(g.prices && typeof g.prices === 'object' ? g.prices : {})) {
    if (!k.includes('|')) continue;
    const price = num(v?.price, null, 0, 1e7),
      hours = num(v?.hours, null, 0, 1e4);
    if (price !== null || hours !== null) prices[k.slice(0, 200)] = { price, hours };
  }
  return {
    labourRate: num(g.labourRate, 0, 0, 1e4), // per hour
    taxPct: num(g.taxPct, 0, 0, 50), // on materials
    contingencyPct: num(g.contingencyPct, 0, 0, 100),
    markupPct: num(g.markupPct, 0, 0, 500),
    currency: /^[A-Z]{3}$/.test(String(g.currency ?? '')) ? String(g.currency) : 'USD',
    prices,
  };
}

/**
 * The rows to price: the takeoff's rows, with the framing lumber swapped for the packed lumber list when there is one.
 * @param {{ sections: { title: string, rows: { item: string, qty: number, unit: string, note?: string }[] }[] }} takeoff
 * @param {any} [lumber] the lumber list (src/arch/lumberList.js), or null
 */
export function costRows(takeoff, lumber = null) {
  const rows = [];
  for (const s of takeoff?.sections ?? [])
    for (const r of s.rows) {
      const key = priceKey(r.item, r.unit),
        bare = key.split('|')[0];
      // with the lumber list, framing lumber comes from it: drop the takeoff's board-for-each-cut rows of the same lumber
      if (lumber && r.unit === 'pieces' && (LUMBER_ROW.test(bare) || (lumber.sources?.includes('Roofs') && /^rafters \(/.test(bare)))) continue;
      rows.push({ section: s.title, item: r.item, qty: r.qty, unit: r.unit, note: r.note ?? '', key });
    }
  if (lumber)
    for (const g of lumber.groups)
      for (const r of g.rows)
        rows.push({
          section: 'Framing lumber (packed)',
          item: `${g.size} x ${r.label}`,
          qty: r.count,
          unit: 'pieces',
          note: `${r.boardFeet} board ft`,
          key: priceKey(`${g.size} x ${r.label}`, 'pieces'),
        });
  return rows;
}

/**
 * Price the rows.
 * @param {{ section: string, item: string, qty: number, unit: string, note?: string, key: string }[]} rows
 */
export function costReport(rows, costs = {}) {
  const c = normalizeCosts(costs);
  const priced = rows.map((r) => {
    const p = c.prices[r.key],
      price = p?.price ?? null,
      hours = p?.hours ?? null;
    return {
      ...r,
      unitPrice: price,
      material: price === null ? null : r2(price * r.qty),
      hours: hours === null ? null : r2(hours * r.qty),
      labour: hours === null ? null : r2(hours * r.qty * c.labourRate),
    };
  });
  const sections = [...new Set(priced.map((r) => r.section))].map((title) => {
    const rs = priced.filter((r) => r.section === title);
    return {
      title,
      rows: rs,
      material: r2(rs.reduce((a, r) => a + (r.material ?? 0), 0)),
      hours: r2(rs.reduce((a, r) => a + (r.hours ?? 0), 0)),
      labour: r2(rs.reduce((a, r) => a + (r.labour ?? 0), 0)),
    };
  });
  const material = r2(sections.reduce((a, s) => a + s.material, 0)),
    labour = r2(sections.reduce((a, s) => a + s.labour, 0)),
    hours = r2(sections.reduce((a, s) => a + s.hours, 0)),
    tax = r2((material * c.taxPct) / 100),
    cost = r2(material + tax + labour),
    contingency = r2((cost * c.contingencyPct) / 100),
    markup = r2(((cost + contingency) * c.markupPct) / 100),
    total = r2(cost + contingency + markup);
  const unpriced = priced.filter((r) => r.unitPrice === null && r.hours === null);
  const notes = [];
  if (unpriced.length)
    notes.push(
      `${unpriced.length} line${unpriced.length === 1 ? ' has' : 's have'} no price or labour yet and ${unpriced.length === 1 ? 'is' : 'are'} left out of the totals`,
    );
  if (hours > 0 && c.labourRate === 0) notes.push('Labour hours are set but the labour rate is 0: set the rate per hour');
  return {
    settings: c,
    sections,
    totals: { material, tax, labour, hours, cost, contingency, markup, total },
    unpriced: unpriced.length,
    priced: priced.length - unpriced.length,
    notes,
  };
}

const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
/** the price book as CSV: one row for each key the project uses (with an example item), with the prices already set */
export function priceBookCsv(rows, costs = {}) {
  const c = normalizeCosts(costs),
    seen = new Map();
  for (const r of rows) if (!seen.has(r.key)) seen.set(r.key, r.item);
  for (const k of Object.keys(c.prices)) if (!seen.has(k)) seen.set(k, '');
  const lines = ['key,unit,unit_price,labour_hours_per_unit,example'];
  for (const [k, ex] of [...seen].sort((a, b) => a[0].localeCompare(b[0]))) {
    const p = c.prices[k],
      [name, unit] = k.split('|');
    lines.push([name, unit, p?.price ?? '', p?.hours ?? '', ex].map(q).join(','));
  }
  return lines.join('\n') + '\n';
}

function cells(line) {
  const out = [];
  let cur = '',
    inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

/** read a price book CSV (key, unit, unit_price, labour_hours_per_unit): the prices to merge, and the lines skipped */
export function parsePriceBook(text) {
  const lines = String(text ?? '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const head = cells(lines[0] ?? '').map((h) => h.toLowerCase());
  if (!head.includes('key') || !head.includes('unit_price'))
    throw new Error('The first line must name the columns, with at least key and unit_price (export the price book template to start from)');
  const col = (row, name) => {
    const i = head.indexOf(name);
    return i >= 0 ? (row[i] ?? '') : '';
  };
  const prices = {},
    skipped = [];
  lines.slice(1).forEach((line, i) => {
    const row = cells(line),
      name = col(row, 'key').toLowerCase(),
      unit = col(row, 'unit').toLowerCase(),
      ps = col(row, 'unit_price').replace(/[$,]/g, ''),
      hs = col(row, 'labour_hours_per_unit');
    if (!name) return skipped.push(`line ${i + 2}: no key`);
    const price = ps === '' ? null : Number(ps),
      hours = hs === '' ? null : Number(hs);
    if ((price !== null && !(price >= 0)) || (hours !== null && !(hours >= 0))) return skipped.push(`line ${i + 2}: the price or hours is not a number`);
    if (price === null && hours === null) return;
    prices[`${name}|${unit}`] = { price, hours };
  });
  return { prices, skipped };
}

/** the whole project priced: the rows and the report, or null when there is nothing to count */
export function projectCosts(view) {
  const rows = costRows(buildTakeoff(view), view.arch?.lumber ?? null);
  return rows.length ? { rows, report: costReport(rows, view.arch?.costs ?? {}) } : null;
}
