// Builds a catalog slice from the KraftMaid Specifications Guide 2022-2023 PDF (the owner's copy).
//   node tools/extract-spec-slice.mjs "Spec Book.pdf" [out.json]        (needs poppler's pdftotext on the PATH)
// Tables and order-code lists are parsed from the PDF text; geometry that only appears in the drawings (arm lengths, depths) is written
// below as labelled constants, checked by eye against the pages. The Spec Book has no prices, so every price is 0 and the catalog says priced: false.
// PDF page numbers (not the book's own E/F page labels): wall cabinets 145-147, wall corners 154-161, base cabinets 215, base corners 248-258, base fillers 264.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [pdf, out = new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url).pathname] = process.argv.slice(2);
if (!pdf) { console.error('usage: node tools/extract-spec-slice.mjs <Spec Book.pdf> [out.json]'); process.exit(2); }
const pages = (a, b = a) => execFileSync('pdftotext', ['-layout', '-f', String(a), '-l', String(b), pdf, '-'], { encoding: 'utf8', maxBuffer: 1 << 27 });

// "37 1/2\"" -> 37.5, "(2)13 1/2\"" -> { doors: 2, width: 13.5 }
const inches = (tok) => {
  const two = /^\(2\)\s*(.+)$/.exec(tok);
  if (two) return { doors: 2, width: inches(two[1]) };
  const m = /^(\d+)(?: (\d+)\/(\d+))?"$/.exec(tok.trim());
  if (!m) throw new Error(`Cannot read the length ${JSON.stringify(tok)}`);
  return Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
};
const TOKENS = /\(2\)\s*\d+(?: \d+\/\d+)?"|\d+(?: \d+\/\d+)?"/g;
const uniq = (xs) => [...new Set(xs)].sort((a, b) => a - b);

// One row of a blind-corner table: wall space A, exposed front B (min, max) for 1/2" overlay then full overlay, door opening C, cabinet width.
function tableRow(line, label) {
  const t = line.slice(line.indexOf(label) + label.length).match(TOKENS)?.map(inches);
  if (!t || t.length !== 12) throw new Error(`${label}: expected 12 values, found ${t?.length}`);
  const one = (o) => ({ wallSpace: [t[o], t[o + 1]], exposedFront: [t[o + 2], t[o + 3]] });
  return { halfInch: one(0), full: one(6), doorOpen: t[4], cabWidth: t[5] };
}
// Blind corner: A - B is the depth of the cabinet next to it (24 in for base, 12 in for wall). It is exact for BBC and WBC; the Universal
// blind corners (BBCU) are within 1/4 in of it for 1/2 in overlay doors (BBCU39: 37 1/2 - 13 3/4 = 23 3/4) and do not follow it for full overlay
// (BBCU39: 38 1/4 - 13 = 25 1/4); those values are kept as printed and only the 1/2 in overlay ones are checked.
const checkBlind = (label, row, blind, tol = 1e-9, kinds = ['halfInch', 'full']) => { for (const k of kinds) for (const i of [0, 1]) if (Math.abs(row[k].wallSpace[i] - row[k].exposedFront[i] - blind) > tol) throw new Error(`${label}: A - B is not ${blind} (within ${tol})`); };

const p255 = pages(255), p160 = pages(160);
const rows = (text, re) => text.split('\n').filter((l) => re.test(l));
const bbc = {}, bbcu = {}, wbc = {};
for (const l of rows(p255, /^\s*(P\/)?BBC\d+\*?\s/)) { const label = /^\s*((?:P\/)?BBC(\d+)\*?)/.exec(l); bbc[Number(label[2])] = tableRow(l, label[1]); checkBlind(label[1], bbc[label[2]], 24); }
for (const l of rows(p255, /^\s*BBCU\d+\s/)) { const label = /^\s*(BBCU(\d+))/.exec(l); bbcu[Number(label[2])] = tableRow(l, label[1]); checkBlind(label[1], bbcu[label[2]], 24, 0.25 + 1e-9, ['halfInch']); }
for (const l of rows(p160, /^\s*WBC\d+\s/)) { const label = /^\s*(WBC(\d+))/.exec(l); wbc[Number(label[2])] = tableRow(l, label[1]); checkBlind(label[1], wbc[label[2]], 12); }

// order-code lists: width -> heights
const codes = (text, re) => { const m = new Map(); for (const [, w, h] of text.matchAll(re)) { if (!m.has(+w)) m.set(+w, new Set()); m.get(+w).add(+h); } return m; };
// The book's height code 24 is a 23 1/2 in high cabinet (E1, E12, E16); every other code is the height itself. Heights are stored real,
// and heightCodes lets the order code say 24 again.
const realHeight = (code) => (code === 24 ? 23.5 : code);
const heights = (m, w) => uniq([...(m.get(w) ?? [])].map(realHeight));
const HEIGHT_CODES = { '23.5': '24' };
const wbcCodes = codes(pages(160, 161), /\bWBC(\d{2})(\d{2})\b/g);
const waCodes = codes(pages(156, 157), /\bWA(21|24|27)(\d{2})\b/g);
const wezrCodes = codes(pages(154), /\bWEZR(21|24)(\d{2})\b/g);
const wallStd = codes(pages(145, 147), /\bW(12|15|18|21|24)(\d{2})\b/g);
const p215 = pages(215);
const baseSingle = uniq([...p215.matchAll(/\bB(\d{1,2}) R or L/g)].map((m) => +m[1]));
const baseDouble = uniq([...p215.matchAll(/\bB(\d{1,2})(?: BUTT| \(Butt\))?(?!\d| R or L)/g)].map((m) => +m[1]).filter((w) => w >= 24 && w <= 39 && !baseSingle.includes(w) || w === 24));


// ---- sink bases (F9-F13 = PDF pages 223-227; corner sink angle on F40 = page 254)
const p223 = pages(223), p224 = pages(224), p225 = pages(225), p227 = pages(227), p254 = pages(254);
const codeSet = (text, re) => uniq([...text.matchAll(re)].map((m) => +m[1]));
const same = (label, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${label}: expected ${JSON.stringify(want)}, found ${JSON.stringify(got)}`); };
// widths printed on F10, 24 in deep and 27 in deep. A width of 24 is both a single door (R or L) and a BUTT double door.
const sb24 = codeSet(p224, /\bSB(\d{2})(?!\d)/g), sb27 = codeSet(p224, /\bSB(\d{2})27\b/g);
same('SB 24 in deep widths', sb24, [18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48]);
same('SB 27 in deep widths', sb27, [18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48]);
const SB_SINGLE = [18, 21, 24], SB_DOUBLE = [24, 27, 30, 33, 36, 39], SB_DRAWER = [42, 45, 48];
// "BUTT" in capitals is part of the order code; "(Butt)" (27) and no word (39) are informational
const BUTT = { 24: ' BUTT', 27: ' ', 30: ' BUTT', 33: ' BUTT', 36: ' BUTT', 39: ' ' };
const bySuffix = (list) => Object.fromEntries(list.map((w) => [w, BUTT[w]]));
// CoreGuard (F9): opening top width and depth per cabinet
const coreGuard = {};
// the table rows (the list above the table has no numbers)
for (const l of rows(p223, /^\s*SB\d{2}BUTT\.CG\s+\d/)) { const m = /^\s*SB(\d{2})/.exec(l); const t = l.slice(l.indexOf('.CG') + 3).match(TOKENS).map(inches); if (t.length !== 2) throw new Error(`CoreGuard row ${m[1]}: expected 2 values`); coreGuard[m[1]] = { opening: { width: t[0], depth: t[1] } }; }
same('CoreGuard widths', Object.keys(coreGuard).map(Number), [24, 27, 30, 33, 36]);
// roll-out tray (F11) and drawer (F13) tables: opening width, and the sink width the cabinet is designed for (stated in the notes)
const designedFor = {};
for (const m of (p225 + p227).matchAll(/SB(\d{2}) is designed for a (\d{2})[\u201d"] sink/g)) designedFor[m[1]] = +m[2];
same('designed-for sinks', designedFor, { 36: 30, 39: 33, 42: 36 });
const traySink = {}, drawerSink = {};
for (const [text, re, into] of [[p225, /^\s*SB(\d{2})\.2SBROT\s/, traySink], [p227, /^\s*SB(\d{2})\.2D\(1U&2U\)\s/, drawerSink]])
  for (const l of rows(text, re)) { const w = re.exec(l)[1]; const op = l.slice(l.search(/\s\d/)).match(TOKENS).map(inches)[0]; into[w] = { designedFor: designedFor[w], opening: { width: op } }; }
same('roll-out tray cabinets', Object.keys(traySink).map(Number), [36, 39, 42]); same('sink drawer cabinets', Object.keys(drawerSink).map(Number), [36, 39, 42]);
same('tray openings', Object.values(traySink).map((o) => o.opening.width), [33, 36, 39]);
same('clipped-corner widths', codeSet(p225, /\bSBCC(\d{2})27\b/g), [30, 33, 36, 42]);
same('wastebasket widths', codeSet(p227, /\bSBWB[RL](\d{2})\b/g), [30, 33, 36]);
if (!/double bowl sink/.test(p254) || !/SBA36/.test(p254) || !/SBA42/.test(p254)) throw new Error('Sink Base Angle page not as expected');

const BASE_H = 34.5, BASE_D = 24, WALL_D = 12;
const price = { baseCents: 0 };
const L_R = ['L', 'R'];
const prod = (sku, name, type, dims, extra = {}) => ({ sku, name, type, status: 'active', dims, ...(type === 'wall' && dims.height.values.includes(23.5) ? { heightCodes: HEIGHT_CODES } : {}), options: { ...(extra.hand ? { hand: L_R } : {}), ...(extra.trays ? { tray: ['1U', '2U'] } : {}), ...(extra.drawers ? { drawers: ['1U', '2U'] } : {}) }, price, ...Object.fromEntries(Object.entries(extra).filter(([k]) => !['hand', 'trays', 'drawers'].includes(k))) });
const v = (...xs) => ({ values: xs });
const products = [];

// standard base and wall cabinets (single door R or L; double door)
products.push(prod('B1D', 'Base Single Door', 'base', { width: v(...baseSingle), height: v(BASE_H), depth: v(BASE_D) }, { hand: true, codePattern: 'B{width} {hand}' }));
products.push(prod('B2D', 'Base Double Door', 'base', { width: v(...baseDouble), height: v(BASE_H), depth: v(BASE_D) }, { codePattern: 'B{width}{suffix}', codeSuffix: { 24: ' BUTT', 27: '', 30: ' BUTT', 33: ' BUTT', 36: ' BUTT', 39: '' } }));
for (const w of [12, 15, 18, 21, 24]) products.push(prod(`W${w}`, `Wall Single Door ${w}"`, 'wall', { width: v(w), height: v(...heights(wallStd, w)), depth: v(WALL_D) }, { hand: true, codePattern: 'W{width}{height} {hand}' }));

// base corner cabinets. arm = the length of each leg along its wall (24 in = standard base depth); read from the drawings on F34-F41
products.push(prod('EZR33', 'Easy Reach Corner 33"', 'corner', { width: v(33), height: v(BASE_H), depth: v(33) }, { hand: true, corner: { kind: 'diagonal', arm: 24, style: 'easyReach' }, codePattern: '{sku} {hand}' }));
products.push(prod('EZR36', 'Easy Reach Corner 36"', 'corner', { width: v(36), height: v(BASE_H), depth: v(36) }, { hand: true, corner: { kind: 'diagonal', arm: 24, style: 'easyReach' }, codePattern: '{sku} {hand}' }));
products.push(prod('EZR3633', 'Asymmetrical Easy Reach 36" x 33"', 'corner', { width: v(36), height: v(BASE_H), depth: v(33) }, { hand: true, corner: { kind: 'diagonal', arm: 24, square: false, style: 'easyReach' }, codePattern: '{sku} {hand}' }));
products.push(prod('EZR3336', 'Asymmetrical Easy Reach 33" x 36"', 'corner', { width: v(33), height: v(BASE_H), depth: v(36) }, { hand: true, corner: { kind: 'diagonal', arm: 24, square: false, style: 'easyReach' }, codePattern: '{sku} {hand}' }));
products.push(prod('LS36', 'Wood Lazy Susan', 'corner', { width: v(36), height: v(BASE_H), depth: v(36) }, { hand: true, corner: { kind: 'lazySusan' }, codePattern: '{sku} {hand}' }));
products.push(prod('LSA36', 'Wood Lazy Susan Angle', 'corner', { width: v(36), height: v(BASE_H), depth: v(36) }, { hand: true, corner: { kind: 'diagonal', arm: 24, style: 'lazySusanAngle' }, codePattern: '{sku} {hand}' }));
// blind corners: the code number is the wall space A (cabinet width plus the 3 in filler shipped with it); blind = 24 in behind the next cabinet
products.push(prod('BBC', 'Base Blind Corner', 'corner', { width: v(...Object.keys(bbc).map(Number).sort((a, b) => a - b)), height: v(BASE_H), depth: v(BASE_D) },
  { hand: true, corner: { kind: 'blind', blind: 24, filler: 3, table: bbc }, codePattern: 'BBC{width} {hand}' }));
products.push(prod('BBCU', 'Base Blind Corner Universal', 'corner', { width: v(...Object.keys(bbcu).map(Number).sort((a, b) => a - b)), height: v(BASE_H), depth: v(BASE_D) },
  { corner: { kind: 'blind', blind: 24, filler: 3, table: bbcu }, codePattern: 'BBCU{width}' }));

// wall corner cabinets
for (const w of Object.keys(wbc).map(Number).sort((a, b) => a - b))
  products.push(prod(`WBC${w}`, `Wall Blind Corner ${w}"`, 'wall', { width: v(w), height: v(...heights(wbcCodes, w)), depth: v(WALL_D) },
    { hand: true, corner: { kind: 'blind', blind: 12, filler: 3, table: { [w]: wbc[w] } }, codePattern: '{sku}{height} {hand}' }));
for (const [w, depth, arm] of [[21, 21, 12], [24, 24, 12], [27, 27, 15]])      // wall angle: 21 and 24 in are 12 in deep, 27 in is 15 in deep (E12)
  products.push(prod(`WA${w}`, `Wall Angle ${w}"`, 'wall', { width: v(w), height: v(...heights(waCodes, w)), depth: v(depth) }, { hand: true, corner: { kind: 'diagonal', arm }, codePattern: '{sku}{height} {hand}' }));
for (const w of [21, 24])
  products.push(prod(`WEZR${w}`, `Wall Easy Reach ${w}"`, 'wall', { width: v(w), height: v(...heights(wezrCodes, w)), depth: v(w) }, { hand: true, corner: { kind: 'diagonal', arm: 12, style: 'easyReach' }, codePattern: '{sku}{height} {hand}' }));

// sink bases. Door count is part of the code: single door R or L, BUTT double door (no centre stile), or two drawer fronts. 27 in deep versions add 27 to the code.
for (const [depth, sku, tag] of [[24, '', ''], [27, '27', '27']]) {
  const d = v(depth);
  products.push(prod(`SB1D${sku}`, `Sink Base Single Door${depth === 27 ? ' 27" Deep' : ''}`, 'base', { width: v(...SB_SINGLE), height: v(BASE_H), depth: d }, { hand: true, sink: {}, codePattern: `SB{width}${tag} {hand}.W` }));
  products.push(prod(`SB2D${sku}`, `Sink Base Double Door${depth === 27 ? ' 27" Deep' : ''}`, 'base', { width: v(...SB_DOUBLE), height: v(BASE_H), depth: d }, { sink: {}, codePattern: `SB{width}${tag}{suffix}.W`, codeSuffix: bySuffix(SB_DOUBLE) }));
  products.push(prod(`SBDF${sku}`, `Sink Base Two Drawer Fronts${depth === 27 ? ' 27" Deep' : ''}`, 'base', { width: v(...SB_DRAWER), height: v(BASE_H), depth: d }, { sink: {}, codePattern: `SB{width}${tag} .W` }));
}
products.push(prod('SBCG', 'CoreGuard Sink Base', 'base', { width: v(24, 27, 30, 33, 36), height: v(BASE_H), depth: v(BASE_D) }, { sink: { byWidth: coreGuard }, codePattern: 'SB{width}{suffix}.CG', codeSuffix: bySuffix([24, 27, 30, 33, 36]) }));
products.push(prod('SBCC', 'Sink Base Clipped Corners', 'base', { width: v(30, 33, 36, 42), height: v(BASE_H), depth: v(27) }, { sink: {}, codePattern: 'SBCC{width}27 BUTT' }));
products.push(prod('SBROT', 'Sink Base with Roll-Out Trays', 'base', { width: v(36, 39, 42), height: v(BASE_H), depth: v(BASE_D) }, { sink: { byWidth: traySink }, trays: true, codePattern: 'SB{width} .2SBROT.{tray}' }));
products.push(prod('SBD', 'Sink Base Drawer', 'base', { width: v(36, 39, 42), height: v(BASE_H), depth: v(BASE_D) }, { sink: { byWidth: drawerSink }, drawers: true, codePattern: 'SB{width} .2D{drawers}' }));
products.push(prod('SBWB', 'Sink Base Wastebasket', 'base', { width: v(30, 33, 36), height: v(BASE_H), depth: v(BASE_D) }, { hand: true, sink: { bowls: 1 }, codePattern: 'SBWB{hand}{width} BUTT.W' }));
// corner sink angle (F40): 36 in has 24 in legs like LSA36; the 42 in drawing shows 18 in legs. Single bowl only.
products.push(prod('SBA36', 'Sink Base Angle 36"', 'corner', { width: v(36), height: v(BASE_H), depth: v(36) }, { hand: true, sink: { bowls: 1 }, corner: { kind: 'diagonal', arm: 24, style: 'sinkAngle' }, codePattern: '{sku} {hand}' }));
products.push(prod('SBA42', 'Sink Base Angle 42"', 'corner', { width: v(42), height: v(BASE_H), depth: v(42) }, { hand: true, sink: { bowls: 1 }, corner: { kind: 'diagonal', arm: 18, style: 'sinkAngle' }, codePattern: '{sku} {hand}' }));

// base fillers (F50): 3/4 in solid wood, 30 in high, 3 or 6 in wide, and a 3 x 3 in 90 degree filler
products.push(prod('BF3', 'Base Filler 3"', 'filler', { width: v(3), height: v(30), depth: v(0.75) }, { codePattern: 'BF3' }));
products.push(prod('BF6', 'Base Filler 6"', 'filler', { width: v(6), height: v(30), depth: v(0.75) }, { codePattern: 'BF6' }));
products.push(prod('BF3X3', 'Base Filler 3" x 3" (90 degrees)', 'filler', { width: v(3), height: v(30), depth: v(3) }, { codePattern: 'BF3X3' }));

const catalog = {
  format: 'designapp-catalog', formatVersion: 1,
  vendor: { id: 'kraftmaid', name: 'KraftMaid' },
  collection: 'Specifications Guide 2022-2023 (corner, sink, base, wall and filler slice)',
  revision: '2022-2023', effective: '2022-01-01', currency: 'USD', priced: false,
  source: { document: 'KraftMaid Specifications Guide 2022-2023', extractedBy: 'tools/extract-spec-slice.mjs',
    note: 'No prices: the Spec Book has none. Door styles, finishes and construction options are not included. Blind-corner width is the wall space A (cabinet plus the 3 in filler).' },
  options: { hand: { L: { name: 'Left' }, R: { name: 'Right' } },
    tray: { '1U': { name: 'One full-width tray and one U-shaped tray' }, '2U': { name: 'Two U-shaped trays' } },
    drawers: { '1U': { name: 'One full-width drawer and one U-shaped drawer' }, '2U': { name: 'Two U-shaped drawers' } } },
  products,
};
writeFileSync(out, JSON.stringify(catalog, null, 1) + '\n');
console.log(`${products.length} products -> ${out}`);
