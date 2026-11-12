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

const BASE_H = 34.5, BASE_D = 24, WALL_D = 12;
const price = { baseCents: 0 };
const L_R = ['L', 'R'];
const prod = (sku, name, type, dims, extra = {}) => ({ sku, name, type, status: 'active', dims, ...(type === 'wall' && dims.height.values.includes(23.5) ? { heightCodes: HEIGHT_CODES } : {}), options: extra.hand ? { hand: L_R } : {}, price, ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'hand')) });
const v = (...xs) => ({ values: xs });
const products = [];

// standard base and wall cabinets (single door R or L; double door)
products.push(prod('B1D', 'Base Single Door', 'base', { width: v(...baseSingle), height: v(BASE_H), depth: v(BASE_D) }, { hand: true, codePattern: 'B{width} {hand}' }));
products.push(prod('B2D', 'Base Double Door', 'base', { width: v(...baseDouble), height: v(BASE_H), depth: v(BASE_D) }, { codePattern: 'B{width}' }));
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

// base fillers (F50): 3/4 in solid wood, 30 in high, 3 or 6 in wide, and a 3 x 3 in 90 degree filler
products.push(prod('BF3', 'Base Filler 3"', 'filler', { width: v(3), height: v(30), depth: v(0.75) }, { codePattern: 'BF3' }));
products.push(prod('BF6', 'Base Filler 6"', 'filler', { width: v(6), height: v(30), depth: v(0.75) }, { codePattern: 'BF6' }));
products.push(prod('BF3X3', 'Base Filler 3" x 3" (90 degrees)', 'filler', { width: v(3), height: v(30), depth: v(3) }, { codePattern: 'BF3X3' }));

const catalog = {
  format: 'designapp-catalog', formatVersion: 1,
  vendor: { id: 'kraftmaid', name: 'KraftMaid' },
  collection: 'Specifications Guide 2022-2023 (corner, base, wall and filler slice)',
  revision: '2022-2023', effective: '2022-01-01', currency: 'USD', priced: false,
  source: { document: 'KraftMaid Specifications Guide 2022-2023', extractedBy: 'tools/extract-spec-slice.mjs',
    note: 'No prices: the Spec Book has none. Door styles, finishes and construction options are not included. Blind-corner width is the wall space A (cabinet plus the 3 in filler).' },
  options: { hand: { L: { name: 'Left' }, R: { name: 'Right' } } },
  products,
};
writeFileSync(out, JSON.stringify(catalog, null, 1) + '\n');
console.log(`${products.length} products -> ${out}`);
