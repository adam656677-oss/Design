// @ts-check
// The priced lines of a quote beyond the cabinets (countertops, backsplash, toe kick, end panels, crown, materials for shop-built cabinets), and the
// totals: subtotal, markup, discount, tax. Money is integer cents; every step is rounded to a cent, in this order: markup on the subtotal, discount on
// subtotal plus markup, tax on what is left after the discount.
import { inchesToFeet } from '../core/scale.js';
export const QUOTE_DEFAULTS = { company: '', contact: '', customer: '', markupPct: 0, discountPct: 0, taxPct: 0, notes: '', logo: '' };
// a company logo: a PNG or JPEG as a data URL, no larger than this many characters (about 200 KB of picture); SVG is not taken (it can carry script)
export const LOGO_MAX = 280000;

export function normalizeQuote(input = {}) {
  const q = { ...QUOTE_DEFAULTS, ...input };
  const pct = (v, max, what) => {
    if (!(Number.isFinite(v) && v >= 0 && v <= max)) throw new Error(`${what} must be a number from 0 to ${max}`);
  };
  pct(q.markupPct, 500, 'Markup');
  pct(q.discountPct, 100, 'Discount');
  pct(q.taxPct, 30, 'Tax');
  q.company = String(q.company).slice(0, 120);
  q.contact = String(q.contact).slice(0, 200);
  q.customer = String(q.customer).slice(0, 120);
  q.notes = String(q.notes).slice(0, 2000);
  q.logo = typeof q.logo === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(q.logo) && q.logo.length <= LOGO_MAX ? q.logo : '';
  return q;
}

// subtotal: cents. Returns every step, so a quote can show them.
export function quoteTotals(subtotalCents, settings) {
  const q = normalizeQuote(settings),
    markupCents = Math.round((subtotalCents * q.markupPct) / 100),
    marked = subtotalCents + markupCents;
  const discountCents = Math.round((marked * q.discountPct) / 100),
    net = marked - discountCents,
    taxCents = Math.round((net * q.taxPct) / 100);
  return {
    subtotalCents,
    markupCents,
    discountCents,
    netCents: net,
    taxCents,
    totalCents: net + taxCents,
    changed: !!(markupCents || discountCents || taxCents),
  };
}

export function extraLines(view) {
  const rows = [],
    sf = view.surfaces,
    tr = view.trim;
  if (sf) {
    const s = sf.settings;
    if (sf.tops.length)
      rows.push({
        kind: 'Surface',
        label: `Countertop, ${s.material}`,
        qty: `${sf.totals.countertopAreaSqFt.toFixed(1)} sq ft`,
        unit: 'sq ft',
        rate: s.pricePerSqFtCents,
        priced: !!s.pricePerSqFtCents,
        cents: sf.totals.countertopCents,
      });
    if (sf.backsplashes.length)
      rows.push({
        kind: 'Surface',
        label: `Backsplash (${s.backsplash.style})`,
        qty: `${sf.totals.backsplashAreaSqFt.toFixed(1)} sq ft`,
        unit: 'sq ft',
        rate: s.backsplash.pricePerSqFtCents,
        priced: !!s.backsplash.pricePerSqFtCents,
        cents: sf.totals.backsplashCents,
      });
  }
  if (tr) {
    const s = tr.settings,
      t = tr.totals;
    if (tr.toeKick.boards.length)
      rows.push({
        kind: 'Trim',
        label: `${s.toeKick.material} (incl. ${Math.round((s.toeKick.waste - 1) * 100)}% waste)`,
        qty: `${inchesToFeet(t.toeKickOrderIn).toFixed(1)} ft`,
        unit: 'ft',
        rate: s.toeKick.pricePerFootCents,
        priced: !!s.toeKick.pricePerFootCents,
        cents: t.toeKickCents,
      });
    if (tr.endPanels.length)
      rows.push({
        kind: 'Trim',
        label: `${s.endPanels.material} (${tr.endPanels.length})`,
        qty: `${t.endPanelAreaSqFt.toFixed(1)} sq ft`,
        unit: 'sq ft',
        rate: s.endPanels.pricePerSqFtCents,
        priced: !!s.endPanels.pricePerSqFtCents,
        cents: t.endPanelCents,
      });
    if (tr.crown.boards.length)
      rows.push({
        kind: 'Trim',
        label: `${s.crown.material} (incl. ${Math.round((s.crown.waste - 1) * 100)}% waste)`,
        qty: `${inchesToFeet(t.crownOrderIn).toFixed(1)} ft`,
        unit: 'ft',
        rate: s.crown.pricePerFootCents,
        priced: !!s.crown.pricePerFootCents,
        cents: t.crownCents,
      });
  }
  const cl = view.cutList;
  if (cl) {
    // materials for the shop-built cabinets: only the priced lines are money
    const t = cl.totals;
    if (t.sheetCents)
      rows.push({
        kind: 'Materials',
        label: 'Sheet goods for shop-built cabinets',
        qty: `${t.sheets} sheet${t.sheets > 1 ? 's' : ''}`,
        rate: 0,
        priced: true,
        cents: t.sheetCents,
      });
    if (t.hardwoodCents)
      rows.push({ kind: 'Materials', label: 'Solid wood', qty: `${t.boardFeet.toFixed(1)} bd ft`, rate: 0, priced: true, cents: t.hardwoodCents });
    if (t.hardwareCents)
      rows.push({
        kind: 'Materials',
        label: 'Hardware',
        qty: `${cl.hardware.reduce((a, x) => a + (x.cents ? x.qty : 0), 0)} pieces`,
        rate: 0,
        priced: true,
        cents: t.hardwareCents,
      });
  }
  return rows;
}
