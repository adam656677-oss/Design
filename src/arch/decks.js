// Decks and porches: the framing, decking, railing, posts and footings of a rectangular deck, with the lumber list and a few checks. A deck is a rectangle beside the house. If one side is
// attached (the ledger side) the joists run from the ledger out to a beam near the far edge, with a short cantilever past it; a freestanding deck has a beam each side. Posts stand under the
// beam; decking boards run across the joists; a railing goes round every side but the ledger. A porch is a deck that is meant to be roofed: add the roof with Add roof over it.
//
// THE SIZES ARE PLACEHOLDERS: the joist span table is the same placeholder as the floor framing (src/arch/joists.js), the post spacing, footing size and depth, railing and baluster limits are
// common residential starting values (guard height 36 in, openings under 4 in, a guard once the drop is over 30 in), not a code check or a design. Have a deck checked before building.
// Plan feet for position, inches for member sizes. Pure: no document, no drawing.
import { LUMBER, maxSpan } from './joists.js';
import { feetToInches, inchesToFeet } from '../core/scale.js';

export const DECK_SIDES = ['south', 'north', 'east', 'west', 'none'];
const r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;
const stock = (lenFt) => Math.min(20, Math.max(8, Math.ceil(lenFt - 1e-6) + (Math.ceil(lenFt - 1e-6) % 2)));

export function normalizeDeck(raw = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const rect = raw.rect && ['x0', 'y0', 'x1', 'y1'].every((k) => Number.isFinite(raw.rect[k])) ? { x0: Math.min(raw.rect.x0, raw.rect.x1), y0: Math.min(raw.rect.y0, raw.rect.y1), x1: Math.max(raw.rect.x0, raw.rect.x1), y1: Math.max(raw.rect.y0, raw.rect.y1) } : null;
  const rail = raw.railing ?? {};
  return {
    id: String(raw.id ?? ''), name: String(raw.name ?? (raw.kind === 'porch' ? 'Porch' : 'Deck')), levelId: String(raw.levelId ?? ''), kind: raw.kind === 'porch' ? 'porch' : 'deck', rect,
    ledger: DECK_SIDES.includes(raw.ledger) ? raw.ledger : 'south',
    top: n(raw.top, -0.08, -5, 30), groundDrop: n(raw.groundDrop, 3, 0, 20),                // surface height above the level's floor (feet); how far down the ground is from the surface (feet)
    joistSize: LUMBER[raw.joistSize] ? raw.joistSize : '2x8', spacing: n(raw.spacing, 16, 12, 24), beamSize: LUMBER[raw.beamSize] ? raw.beamSize : '2x10', postSize: raw.postSize === '4x4' ? '4x4' : '6x6',
    postSpacing: n(raw.postSpacing, 8, 4, 12), cantilever: n(raw.cantilever, 1.5, 0, 4), footingDia: n(raw.footingDia, 12, 8, 36), footingDepth: n(raw.footingDepth, 36, 12, 72),
    boardWidth: n(raw.boardWidth, 5.5, 3.5, 11.25), boardGap: n(raw.boardGap, 0.125, 0, 0.5), boardThickness: n(raw.boardThickness, 1, 0.75, 1.5),
    railing: { on: rail.on !== false, height: n(rail.height, 36, 24, 60), balusterGap: n(rail.balusterGap, 3.75, 2, 8), postSpacing: n(rail.postSpacing, 6, 3, 8) },
  };
}

export function planDeck(input) {
  const d = normalizeDeck(input), problems = [], notes = [];
  if (!d.rect) return { deck: d, ok: false, problems: ['The deck needs a rectangle'], notes, pieces: [], lumber: [], totals: null };
  const { x0, y0, x1, y1 } = d.rect, W = x1 - x0, D = y1 - y0;
  if (W < 3 || D < 3) return { deck: d, ok: false, problems: ['The deck is under 3 ft in a direction: make it bigger'], notes, pieces: [], lumber: [], totals: null };
  // joists run away from the ledger; freestanding decks run them the short way
  const attached = d.ledger !== 'none', alongY = attached ? d.ledger === 'south' || d.ledger === 'north' : D <= W;
  const S = alongY ? D : W, across = alongY ? W : D, jd = LUMBER[d.joistSize].d, bd = LUMBER[d.beamSize].d, jt = inchesToFeet(LUMBER[d.joistSize].t);
  const ledgerAtLow = d.ledger === 'south' || d.ledger === 'west';                       // the ledger is on the low side of the span axis
  const at = (a, p) => (alongY ? { x: x0 + p, y: ledgerAtLow || !attached ? y0 + a : y1 - a } : { x: ledgerAtLow || !attached ? x0 + a : x1 - a, y: y0 + p });   // a along the joists from the ledger side, p across them
  const cant = attached ? Math.min(d.cantilever, S / 4) : 0, beamAt = attached ? S - cant : S - Math.min(d.cantilever, S / 4);
  const pieces = [];
  const add = (kind, size, a0, a1, p0, p1) => { if (Math.hypot(a1 - a0, p1 - p0) > 0.02) pieces.push({ kind, size, length: r3(Math.hypot(a1 - a0, p1 - p0)), from: at(a0, p0), to: at(a1, p1) }); };
  const spacingFt = inchesToFeet(d.spacing), ps = []; for (let p = 0; p < across - 1e-6; p += spacingFt) ps.push(r3(p)); ps.push(r3(across));
  for (const p of ps) add('joist', d.joistSize, 0, S, p, p);
  add('rim', d.joistSize, S, S, 0, across);                                              // rim joist along the outer edge
  if (attached) add('ledger', d.joistSize, 0, 0, 0, across); else add('rim', d.joistSize, 0, 0, 0, across);
  // beams and posts: a beam near the far edge (a freestanding deck has one each side)
  const beams = attached ? [beamAt] : [S - Math.min(d.cantilever, S / 4), Math.min(d.cantilever, S / 4)];
  const postN = Math.max(2, Math.ceil(across / d.postSpacing) + 1), posts = [];
  for (const b of beams) { add('beam', d.beamSize, b, b, 0, across); for (let k = 0; k < postN; k++) { const p = r3((across * k) / (postN - 1)); posts.push({ ...at(b, Math.min(across - 0.25, Math.max(0.25, p))), beam: r3(b) }); } }
  const postHeight = Math.max(0, d.groundDrop - inchesToFeet(jd + bd + d.boardThickness));
  // decking boards run across the joists
  const pitch = inchesToFeet(d.boardWidth + d.boardGap), boards = Math.ceil(S / pitch - 1e-9), boardFeet = r2(boards * across * 1.05);
  // railing: every side but the ledger; the corners of the rectangle in plan
  const corners = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], sides = [['south', corners[0], corners[1]], ['east', corners[1], corners[2]], ['north', corners[2], corners[3]], ['west', corners[3], corners[0]]];
  const railLines = d.railing.on ? sides.filter(([s]) => s !== d.ledger).map(([side, a, b]) => ({ side, a, b, length: r3(Math.hypot(b.x - a.x, b.y - a.y)) })) : [];
  const railFeet = r2(railLines.reduce((a, l) => a + l.length, 0)), railPosts = railLines.reduce((a, l) => a + Math.ceil(l.length / d.railing.postSpacing) + 1, 0), balusters = railLines.reduce((a, l) => a + Math.ceil(feetToInches(l.length) / (d.railing.balusterGap + 1.5)), 0);
  // lumber list: joists by stock length, ledger, rims, beams (doubled), posts
  const bag = new Map(), buy = (size, lenFt, count = 1) => { const s = stock(lenFt), k = `${size}|${s}`, cur = bag.get(k) ?? { size, stock: s, count: 0 }; cur.count += count; bag.set(k, cur); };
  for (const p of pieces) { const mult = p.kind === 'beam' ? 2 : 1; if (p.length > 20) buy(p.kind === 'beam' ? d.beamSize : d.joistSize, 20, mult * Math.ceil(p.length / 20)); else buy(p.size, p.length, mult); }
  for (const p of posts) void p; if (posts.length) buy(d.postSize === '6x6' ? '6x6' : '4x4', Math.max(4, postHeight + 1.5), posts.length);
  const lumber = [...bag.values()].map((l) => { const dim = l.size === '6x6' ? [5.5, 5.5] : l.size === '4x4' ? [3.5, 3.5] : [LUMBER[l.size].t, LUMBER[l.size].d]; return { ...l, boardFeet: r2((dim[0] * dim[1] / 12) * l.stock * l.count) }; }).sort((a, b) => a.size.localeCompare(b.size) || a.stock - b.stock);
  const footingYards = r2((Math.PI * (inchesToFeet(d.footingDia) / 2) ** 2 * inchesToFeet(d.footingDepth) * posts.length) / 27);
  const totals = {
    joists: ps.length, spanOfJoists: r3(beamAt), cantilever: r3(cant), beams: beams.length, posts: posts.length, postHeight: r3(postHeight), area: r2(W * D), boards, boardFeet,
    hangers: attached ? ps.length * 2 : ps.length * 4, ledgerBolts: attached ? Math.ceil(feetToInches(across) / 16) * 2 : 0, railFeet, railPosts, balusters, footingYards, boardFeetLumber: r2(lumber.reduce((a, l) => a + l.boardFeet, 0)),
  };
  // checks (placeholders, see the top of the file)
  const limit = maxSpan(d.joistSize, 'floor', d.spacing);
  if (beamAt > limit + 1e-6) problems.push(`The joists span ${r2(beamAt)} ft to the beam and a ${d.joistSize} at ${d.spacing} in is set to span ${limit} ft here (placeholder table): use a bigger joist, closer spacing, or add a beam`);
  if (d.groundDrop * 12 > 30 && !d.railing.on) problems.push(`The deck is ${r2(d.groundDrop * 12)} in above the ground: a guard is needed once the drop is over 30 in`);
  if (d.railing.on && d.railing.height < 36 && d.groundDrop * 12 > 30) problems.push(`The railing is ${d.railing.height} in high: 36 in is the usual minimum for a guard`);
  if (d.railing.on && d.railing.balusterGap > 4) problems.push(`The balusters leave a ${d.railing.balusterGap} in gap: a 4 in sphere must not pass through a guard`);
  if (attached) notes.push('Fasten the ledger to the house framing with bolts or structural screws and flash it; never rely on nails, and not over brick veneer.');
  if (d.kind === 'porch') notes.push('A porch needs a roof: use Build > Add roof over it, and posts big enough to carry it.');
  notes.push('Footing size and depth, post spacing and the span table are placeholder values: have the deck checked against the code and the soil.');
  if (postHeight < 0.2 && d.groundDrop > 0) notes.push('The posts are very short: check the beam and joist depth against the height of the deck above the ground.');
  return { deck: d, ok: problems.length === 0, problems, notes, pieces, posts, railLines, lumber, totals, alongY, rect: d.rect };
}
