// @ts-check
// Size tables you enter yourself. The framing checks (floor and ceiling joist spans, deck joist spans, header sizes over openings) need tables from the code book or an engineer's letter, and this
// app ships none: its own numbers are round placeholders. A project is in one of two modes. PLACEHOLDER: the built-in round numbers, and every note says so. MINE: the tables typed in here, with
// a name for where they come from (the book, edition and table, or the engineer and date); a size left out of a table is a size the checks will not accept, and the checks say so by name.
// Span tables are feet at 16 in on centre, the same convention as the placeholder (the other spacings scale from it, see joists.js); header tables are clear span in inches for a doubled header.
// Pure: plain objects in and out. Nothing here is a code table, a design or an engineer's stamp.
import { DEFAULT_SPAN_TABLE, LUMBER } from './joists.js';
import { HEADER_TABLE } from './wallFraming.js';

export const SIZE_TABLE_MODES = ['placeholder', 'mine'];
const SIZES = Object.keys(LUMBER).filter((s) => ['2x6', '2x8', '2x10', '2x12'].includes(s));

export function normalizeSizeTables(raw = {}) {
  const num = (v, max = 60) =>
    v === '' || v === null || v === undefined ? null : Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(max, Number(v)) : null;
  const span = (m) => Object.fromEntries(SIZES.map((s) => [s, num(raw[m]?.[s])]).filter(([, v]) => v !== null));
  const headers = (Array.isArray(raw.headers) ? raw.headers : [])
    .map((r) => ({ span: num(r?.span, 240), size: SIZES.includes(r?.size) ? r.size : null }))
    .filter((r) => r.span !== null && r.size)
    .sort((a, b) => a.span - b.span);
  return {
    mode: raw.mode === 'mine' ? 'mine' : 'placeholder',
    source: String(raw.source ?? '').slice(0, 160),
    floor: span('floor'),
    ceiling: span('ceiling'),
    headers,
  };
}

// what the engines use, and the label that goes on every result that depends on it
export function resolveSizeTables(t = {}) {
  const s = normalizeSizeTables(t);
  if (s.mode !== 'mine') return { mine: false, spanTable: DEFAULT_SPAN_TABLE, headerTable: HEADER_TABLE, label: 'placeholder table' };
  return {
    mine: true,
    spanTable: { floor: s.floor, ceiling: s.ceiling },
    headerTable: s.headers,
    label: s.source ? `your table (${s.source})` : 'your table (no source named)',
  };
}

export function sizeTableProblems(t = {}) {
  const s = normalizeSizeTables(t);
  if (s.mode !== 'mine') return [];
  const out = [];
  if (!s.source.trim())
    out.push('Your size tables name no source: write where the numbers come from (book, edition and table, or the engineer and date) so the sheets can say it');
  if (!Object.keys(s.floor).length && !Object.keys(s.ceiling).length)
    out.push('Your size tables have no joist spans: floor and ceiling joists, and a deck, cannot be checked until you enter some');
  if (!s.headers.length) out.push('Your size tables have no header sizes: headers over openings cannot be sized until you enter some');
  return out;
}

// what a check should say when the table has no entry for a size
export const missingEntry = (t, mode, size) => resolveSizeTables(t).mine && resolveSizeTables(t).spanTable[mode]?.[size] === undefined;
