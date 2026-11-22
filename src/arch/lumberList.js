// @ts-check
// The lumber list by length: every framing cut the engines lay out (wall studs, plates, headers, sills and cripples; floor and ceiling joists,
// rims, headers and blocking; deck joists, ledgers, rims and beams; roof rafters) gathered by size and packed onto stock boards so the offcuts
// of one cut feed the next. Packing is best-fit decreasing: the longest cuts go first, each onto the board with the least room left that still
// holds it, a new board opening at the longest usual length; then each board is bought at the shortest stock length that holds its cuts.
// The result is set against buying each cut on its own board (what the engines' own lists do) to show the saving.
// Studs that match a precut length (92 5/8, 104 5/8, 116 5/8, 140 5/8 in) are bought precut. A cut longer than the longest stock is split
// into equal pieces to be joined over a support. THE STOCK LENGTHS, THE 1/8 IN SAW KERF AND THE 16 FT LONGEST USUAL BOARD ARE STARTING
// VALUES TO CONFIRM with the lumber yard. Inches for cuts; feet for stock. Pure: the derived arch view in, the list out.
import { PRECUT_STUDS } from './wallFraming.js';

export const STOCK_LENGTHS = [8, 10, 12, 14, 16, 18, 20]; // ft
export const KERF_IN = 0.125;
export const LONGEST_USUAL = 16; // ft: boards open at this length; longer cuts get the stock that holds them
const TOL = 1e-6;
const r2 = (x) => Math.round(x * 100) / 100;
const STUD_KINDS = new Set(['stud', 'king', 'corner', 'backer']);

export function normalizeLumberSettings(raw = {}) {
  /** @type {any} */
  const g = raw && typeof raw === 'object' ? raw : {};
  const stock = Array.isArray(g.stock) ? [...new Set(g.stock.map(Number).filter((v) => Number.isFinite(v) && v >= 4 && v <= 40))].sort((a, b) => a - b) : [];
  const kerf = Number(g.kerfIn),
    longest = Number(g.longest);
  return {
    stock: stock.length ? stock : STOCK_LENGTHS,
    kerfIn: Number.isFinite(kerf) && kerf >= 0 && kerf <= 0.5 && g.kerfIn !== '' && g.kerfIn !== null ? kerf : KERF_IN,
    longest: Number.isFinite(longest) && longest >= 8 && longest <= 40 ? longest : LONGEST_USUAL,
    precut: g.precut !== false,
  };
}

/** nominal board feet of `count` boards of a size ("2x8", "4x4", "5/4x6") `feet` long; 0 for a size that is not w x d */
export function boardFeet(size, feet, count = 1) {
  return r2(perFoot(size) * feet * count);
}
// board feet in one foot of a nominal size
function perFoot(size) {
  const m = /^(\d+(?:\/\d+)?)x(\d+(?:\.\d+)?)/.exec(String(size).trim());
  if (!m) return 0;
  const frac = (s) => (s.includes('/') ? Number(s.split('/')[0]) / Number(s.split('/')[1]) : Number(s));
  return (frac(m[1]) * Number(m[2])) / 12;
}

/**
 * The framing cuts of the derived arch view, each with its size, length in inches and where it comes from.
 * @returns {{ size: string, lengthIn: number, kind: string, source: string, precut?: boolean }[]}
 */
export function collectCuts(arch) {
  const cuts = [];
  const push = (size, lengthIn, kind, source, precut = false) => {
    if (size && lengthIn > 0.5) cuts.push({ size: String(size), lengthIn: r2(lengthIn), kind, source, ...(precut ? { precut: true } : {}) });
  };
  for (const w of arch?.wallFraming?.walls ?? [])
    for (const p of w.pieces ?? []) {
      const along = p.kind === 'bottomPlate' || p.kind === 'topPlate' || p.kind === 'sill' || p.kind === 'header';
      push(p.size, along ? p.u1 - p.u0 : p.z1 - p.z0, p.kind, 'Walls', STUD_KINDS.has(p.kind));
    }
  for (const f of arch?.floors ?? []) for (const p of f.pieces ?? []) push(p.size, p.length * 12, p.kind, f.floor?.mode === 'ceiling' ? 'Ceilings' : 'Floors');
  for (const d of arch?.decks ?? []) for (const p of d.pieces ?? []) push(p.size, p.length * 12, p.kind, 'Decks');
  for (const r of arch?.roofs ?? []) {
    if (r.trusses && !r.trusses.rafters) continue; // laid out as trusses: bought from the truss maker
    for (const p of r.rafters ?? []) push(r.roof?.rafterSize, p.length * 12, 'rafter', 'Roofs');
  }
  return cuts;
}

/**
 * Pack the cuts onto boards, size by size.
 * @param {{ size: string, lengthIn: number, kind?: string, precut?: boolean }[]} cuts
 */
export function optimiseCuts(cuts, settings = {}) {
  const s = normalizeLumberSettings(settings),
    maxStock = s.stock[s.stock.length - 1],
    open = Math.min(maxStock, Math.max(...s.stock.filter((v) => v <= s.longest + TOL), s.stock[0]));
  const shortestHolding = (inches) => s.stock.find((v) => v * 12 >= inches - TOL) ?? null;
  const sizes = [...new Set(cuts.map((c) => c.size))].sort();
  const groups = [],
    notes = [];
  for (const size of sizes) {
    const mine = cuts.filter((c) => c.size === size);
    const precut = new Map();
    const pieces = [];
    for (const c of mine) {
      const pre = s.precut && c.precut ? PRECUT_STUDS.find((p) => p >= c.lengthIn - TOL) : null;
      if (pre) {
        precut.set(pre, (precut.get(pre) ?? 0) + 1);
        continue;
      }
      if (c.lengthIn > maxStock * 12 + TOL) {
        // too long for any board: equal pieces joined over a support
        const n = Math.ceil(c.lengthIn / (maxStock * 12) - TOL);
        for (let i = 0; i < n; i++) pieces.push(r2(c.lengthIn / n));
        notes.push(
          `A ${size} ${c.kind ?? 'piece'} ${r2(c.lengthIn / 12)} ft long is longer than ${maxStock} ft: it is cut in ${n} pieces to join over a support`,
        );
      } else pieces.push(c.lengthIn);
    }
    pieces.sort((a, b) => b - a);
    /** @type {{ cap: number, used: number, cuts: number[] }[]} */
    const boards = [];
    for (const len of pieces) {
      let best = null;
      for (const b of boards) {
        const room = b.cap - b.used - (b.cuts.length ? s.kerfIn : 0);
        if (room >= len - TOL && (!best || room < best.room)) best = { b, room };
      }
      if (best) {
        best.b.used += (best.b.cuts.length ? s.kerfIn : 0) + len;
        best.b.cuts.push(len);
      } else {
        const cap = Math.max(open, shortestHolding(len) ?? maxStock) * 12;
        boards.push({ cap, used: len, cuts: [len] });
      }
    }
    // buy each board at the shortest stock that holds what was cut from it
    const bought = boards.map((b) => {
      const stock = shortestHolding(b.used) ?? maxStock;
      return { stock, cuts: b.cuts, wasteIn: r2(stock * 12 - b.used) };
    });
    // the same cuts each on its own board
    const naive = pieces.reduce((a, len) => a + (shortestHolding(len) ?? maxStock), 0) + [...precut].reduce((a, [p, n]) => a + (p / 12) * n, 0);
    const byStock = new Map();
    for (const b of bought) byStock.set(b.stock, (byStock.get(b.stock) ?? 0) + 1);
    const rows = [
      ...[...precut]
        .sort((a, b) => a[0] - b[0])
        .map(([p, n]) => ({ stock: r2(p / 12), label: `precut ${p} in`, count: n, boardFeet: boardFeet(size, p / 12, n) })),
      ...[...byStock].sort((a, b) => a[0] - b[0]).map(([st, n]) => ({ stock: st, label: `${st} ft`, count: n, boardFeet: boardFeet(size, st, n) })),
    ];
    const boughtFeet = bought.reduce((a, b) => a + b.stock, 0) + [...precut].reduce((a, [p, n]) => a + (p / 12) * n, 0),
      cutFeet = pieces.reduce((a, l) => a + l, 0) / 12 + [...precut].reduce((a, [p, n]) => a + (p / 12) * n, 0);
    groups.push({
      size,
      cuts: mine.length,
      rows,
      boards: bought,
      feet: r2(boughtFeet),
      boardFeet: r2(rows.reduce((a, r) => a + r.boardFeet, 0)),
      wastePct: boughtFeet > 0 ? r2((100 * (boughtFeet - cutFeet)) / boughtFeet) : 0,
      naiveFeet: r2(naive),
      naiveBoardFeet: boardFeet(size, naive),
    });
  }
  const bf = r2(groups.reduce((a, g) => a + g.boardFeet, 0)),
    naiveBf = r2(groups.reduce((a, g) => a + g.naiveBoardFeet, 0)),
    exact = groups.reduce((a, g) => a + perFoot(g.size) * g.feet, 0),
    exactNaive = groups.reduce((a, g) => a + perFoot(g.size) * g.naiveFeet, 0);
  return {
    settings: s,
    groups,
    totals: {
      cuts: cuts.length,
      boards: groups.reduce((a, g) => a + g.boards.length + g.rows.filter((r) => /^precut/.test(r.label)).reduce((x, r) => x + r.count, 0), 0),
      boardFeet: bf,
      naiveBoardFeet: naiveBf,
      savedPct: exactNaive > 0 ? r2((100 * (exactNaive - exact)) / exactNaive) : 0,
    },
    notes: [...new Set(notes)],
  };
}

/** the whole list for the derived arch view: null when nothing is framed */
export function lumberList(arch, settings = {}) {
  const cuts = collectCuts(arch);
  return cuts.length ? { ...optimiseCuts(cuts, settings), sources: [...new Set(cuts.map((c) => c.source))] } : null;
}

/** CSV: size, stock, count, board feet, then each board's cuts */
export function lumberCsv(list) {
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const lines = ['size,stock,count,board_feet'];
  for (const g of list?.groups ?? []) for (const r of g.rows) lines.push([g.size, r.label, r.count, r.boardFeet].map(q).join(','));
  lines.push('', 'size,board,stock_ft,cuts_in,waste_in');
  for (const g of list?.groups ?? []) g.boards.forEach((b, i) => lines.push([g.size, i + 1, b.stock, b.cuts.join(' + '), b.wasteIn].map(q).join(',')));
  return lines.join('\n') + '\n';
}
