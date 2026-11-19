// Builds a catalog slice from the KraftMaid Specifications Guide 2022-2023 PDF (the owner's copy).
//   node tools/extract-spec-slice.mjs "Spec Book.pdf" [out.json]        (needs poppler's pdftotext on the PATH)
// Tables and order-code lists are parsed from the PDF text; geometry that only appears in the drawings (arm lengths, depths) is written
// below as labelled constants, checked by eye against the pages. The Spec Book has no prices, so every price is 0 and the catalog says priced: false.
// PDF page numbers (not the book's own E/F page labels): wall cabinets 145-147, wall corners 154-161, base cabinets 215, base corners 248-258, base fillers 264.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [pdf, out = new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url).pathname] = process.argv.slice(2);
if (!pdf) {
  console.error('usage: node tools/extract-spec-slice.mjs <Spec Book.pdf> [out.json]');
  process.exit(2);
}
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
  const t = line
    .slice(line.indexOf(label) + label.length)
    .match(TOKENS)
    ?.map(inches);
  if (!t || t.length !== 12) throw new Error(`${label}: expected 12 values, found ${t?.length}`);
  const one = (o) => ({ wallSpace: [t[o], t[o + 1]], exposedFront: [t[o + 2], t[o + 3]] });
  return { halfInch: one(0), full: one(6), doorOpen: t[4], cabWidth: t[5] };
}
// Blind corner: A - B is the depth of the cabinet next to it (24 in for base, 12 in for wall). It is exact for BBC and WBC; the Universal
// blind corners (BBCU) are within 1/4 in of it for 1/2 in overlay doors (BBCU39: 37 1/2 - 13 3/4 = 23 3/4) and do not follow it for full overlay
// (BBCU39: 38 1/4 - 13 = 25 1/4); those values are kept as printed and only the 1/2 in overlay ones are checked.
const checkBlind = (label, row, blind, tol = 1e-9, kinds = ['halfInch', 'full']) => {
  for (const k of kinds)
    for (const i of [0, 1])
      if (Math.abs(row[k].wallSpace[i] - row[k].exposedFront[i] - blind) > tol) throw new Error(`${label}: A - B is not ${blind} (within ${tol})`);
};

const p255 = pages(255),
  p160 = pages(160);
const rows = (text, re) => text.split('\n').filter((l) => re.test(l));
const bbc = {},
  bbcu = {},
  wbc = {};
for (const l of rows(p255, /^\s*(P\/)?BBC\d+\*?\s/)) {
  const label = /^\s*((?:P\/)?BBC(\d+)\*?)/.exec(l);
  bbc[Number(label[2])] = tableRow(l, label[1]);
  checkBlind(label[1], bbc[label[2]], 24);
}
for (const l of rows(p255, /^\s*BBCU\d+\s/)) {
  const label = /^\s*(BBCU(\d+))/.exec(l);
  bbcu[Number(label[2])] = tableRow(l, label[1]);
  checkBlind(label[1], bbcu[label[2]], 24, 0.25 + 1e-9, ['halfInch']);
}
for (const l of rows(p160, /^\s*WBC\d+\s/)) {
  const label = /^\s*(WBC(\d+))/.exec(l);
  wbc[Number(label[2])] = tableRow(l, label[1]);
  checkBlind(label[1], wbc[label[2]], 12);
}

// order-code lists: width -> heights
const codes = (text, re) => {
  const m = new Map();
  for (const [, w, h] of text.matchAll(re)) {
    if (!m.has(+w)) m.set(+w, new Set());
    m.get(+w).add(+h);
  }
  return m;
};
// The book's height code 24 is a 23 1/2 in high cabinet (E1, E12, E16); every other code is the height itself. Heights are stored real,
// and heightCodes lets the order code say 24 again.
const realHeight = (code) => (code === 24 ? 23.5 : code);
const heights = (m, w) => uniq([...(m.get(w) ?? [])].map(realHeight));
const HEIGHT_CODES = { 23.5: '24' };
const wbcCodes = codes(pages(160, 161), /\bWBC(\d{2})(\d{2})\b/g);
const waCodes = codes(pages(156, 157), /\bWA(21|24|27)(\d{2})\b/g);
const wezrCodes = codes(pages(154), /\bWEZR(21|24)(\d{2})\b/g);
const wallStd = codes(pages(145, 147), /\bW(12|15|18|21|24)(\d{2})\b/g);
const p215 = pages(215);
const baseSingle = uniq([...p215.matchAll(/\bB(\d{1,2}) R or L/g)].map((m) => +m[1]));
const baseDouble = uniq(
  [...p215.matchAll(/\bB(\d{1,2})(?: BUTT| \(Butt\))?(?!\d| R or L)/g)]
    .map((m) => +m[1])
    .filter((w) => (w >= 24 && w <= 39 && !baseSingle.includes(w)) || w === 24),
);

// ---- sink bases (F9-F13 = PDF pages 223-227; corner sink angle on F40 = page 254)
const p223 = pages(223),
  p224 = pages(224),
  p225 = pages(225),
  p227 = pages(227),
  p254 = pages(254);
const codeSet = (text, re) => uniq([...text.matchAll(re)].map((m) => +m[1]));
const same = (label, got, want) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${label}: expected ${JSON.stringify(want)}, found ${JSON.stringify(got)}`);
};
// widths printed on F10, 24 in deep and 27 in deep. A width of 24 is both a single door (R or L) and a BUTT double door.
const sb24 = codeSet(p224, /\bSB(\d{2})(?!\d)/g),
  sb27 = codeSet(p224, /\bSB(\d{2})27\b/g);
same('SB 24 in deep widths', sb24, [18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48]);
same('SB 27 in deep widths', sb27, [18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48]);
const SB_SINGLE = [18, 21, 24],
  SB_DOUBLE = [24, 27, 30, 33, 36, 39],
  SB_DRAWER = [42, 45, 48];
// "BUTT" in capitals is part of the order code; "(Butt)" (27) and no word (39) are informational
const BUTT = { 24: ' BUTT', 27: ' ', 30: ' BUTT', 33: ' BUTT', 36: ' BUTT', 39: ' ' };
const bySuffix = (list) => Object.fromEntries(list.map((w) => [w, BUTT[w]]));
// CoreGuard (F9): opening top width and depth per cabinet
const coreGuard = {};
// the table rows (the list above the table has no numbers)
for (const l of rows(p223, /^\s*SB\d{2}BUTT\.CG\s+\d/)) {
  const m = /^\s*SB(\d{2})/.exec(l);
  const t = l
    .slice(l.indexOf('.CG') + 3)
    .match(TOKENS)
    .map(inches);
  if (t.length !== 2) throw new Error(`CoreGuard row ${m[1]}: expected 2 values`);
  coreGuard[m[1]] = { opening: { width: t[0], depth: t[1] } };
}
same('CoreGuard widths', Object.keys(coreGuard).map(Number), [24, 27, 30, 33, 36]);
// roll-out tray (F11) and drawer (F13) tables: opening width, and the sink width the cabinet is designed for (stated in the notes)
const designedFor = {};
for (const m of (p225 + p227).matchAll(/SB(\d{2}) is designed for a (\d{2})[\u201d"] sink/g)) designedFor[m[1]] = +m[2];
same('designed-for sinks', designedFor, { 36: 30, 39: 33, 42: 36 });
const traySink = {},
  drawerSink = {};
for (const [text, re, into] of [
  [p225, /^\s*SB(\d{2})\.2SBROT\s/, traySink],
  [p227, /^\s*SB(\d{2})\.2D\(1U&2U\)\s/, drawerSink],
])
  for (const l of rows(text, re)) {
    const w = re.exec(l)[1];
    const op = l.slice(l.search(/\s\d/)).match(TOKENS).map(inches)[0];
    into[w] = { designedFor: designedFor[w], opening: { width: op } };
  }
same('roll-out tray cabinets', Object.keys(traySink).map(Number), [36, 39, 42]);
same('sink drawer cabinets', Object.keys(drawerSink).map(Number), [36, 39, 42]);
same(
  'tray openings',
  Object.values(traySink).map((o) => o.opening.width),
  [33, 36, 39],
);
same('clipped-corner widths', codeSet(p225, /\bSBCC(\d{2})27\b/g), [30, 33, 36, 42]);
same('wastebasket widths', codeSet(p227, /\bSBWB[RL](\d{2})\b/g), [30, 33, 36]);
if (!/double bowl sink/.test(p254) || !/SBA36/.test(p254) || !/SBA42/.test(p254)) throw new Error('Sink Base Angle page not as expected');

const BASE_H = 34.5,
  BASE_D = 24,
  WALL_D = 12;
const price = { baseCents: 0 };
const L_R = ['L', 'R'];
const prod = (sku, name, type, dims, extra = {}) => ({
  sku,
  name,
  type,
  status: 'active',
  dims,
  ...(type === 'wall' && dims.height.values.includes(23.5) ? { heightCodes: HEIGHT_CODES } : {}),
  options: { ...(extra.hand ? { hand: L_R } : {}), ...(extra.trays ? { tray: ['1U', '2U'] } : {}), ...(extra.drawers ? { drawers: ['1U', '2U'] } : {}) },
  price,
  ...Object.fromEntries(Object.entries(extra).filter(([k]) => !['hand', 'trays', 'drawers'].includes(k))),
});
const v = (...xs) => ({ values: xs });
const products = [];

// standard base and wall cabinets (single door R or L; double door)
products.push(
  prod('B1D', 'Base Single Door', 'base', { width: v(...baseSingle), height: v(BASE_H), depth: v(BASE_D) }, { hand: true, codePattern: 'B{width} {hand}' }),
);
products.push(
  prod(
    'B2D',
    'Base Double Door',
    'base',
    { width: v(...baseDouble), height: v(BASE_H), depth: v(BASE_D) },
    { codePattern: 'B{width}{suffix}', codeSuffix: { 24: ' BUTT', 27: '', 30: ' BUTT', 33: ' BUTT', 36: ' BUTT', 39: '' } },
  ),
);
for (const w of [12, 15, 18, 21, 24])
  products.push(
    prod(
      `W${w}`,
      `Wall Single Door ${w}"`,
      'wall',
      { width: v(w), height: v(...heights(wallStd, w)), depth: v(WALL_D) },
      { hand: true, codePattern: 'W{width}{height} {hand}' },
    ),
  );

// base corner cabinets. arm = the length of each leg along its wall (24 in = standard base depth); read from the drawings on F34-F41
products.push(
  prod(
    'EZR33',
    'Easy Reach Corner 33"',
    'corner',
    { width: v(33), height: v(BASE_H), depth: v(33) },
    { hand: true, corner: { kind: 'diagonal', arm: 24, style: 'easyReach' }, codePattern: '{sku} {hand}' },
  ),
);
products.push(
  prod(
    'EZR36',
    'Easy Reach Corner 36"',
    'corner',
    { width: v(36), height: v(BASE_H), depth: v(36) },
    { hand: true, corner: { kind: 'diagonal', arm: 24, style: 'easyReach' }, codePattern: '{sku} {hand}' },
  ),
);
products.push(
  prod(
    'EZR3633',
    'Asymmetrical Easy Reach 36" x 33"',
    'corner',
    { width: v(36), height: v(BASE_H), depth: v(33) },
    { hand: true, corner: { kind: 'diagonal', arm: 24, square: false, style: 'easyReach' }, codePattern: '{sku} {hand}' },
  ),
);
products.push(
  prod(
    'EZR3336',
    'Asymmetrical Easy Reach 33" x 36"',
    'corner',
    { width: v(33), height: v(BASE_H), depth: v(36) },
    { hand: true, corner: { kind: 'diagonal', arm: 24, square: false, style: 'easyReach' }, codePattern: '{sku} {hand}' },
  ),
);
products.push(
  prod(
    'LS36',
    'Wood Lazy Susan',
    'corner',
    { width: v(36), height: v(BASE_H), depth: v(36) },
    { hand: true, corner: { kind: 'lazySusan' }, codePattern: '{sku} {hand}' },
  ),
);
products.push(
  prod(
    'LSA36',
    'Wood Lazy Susan Angle',
    'corner',
    { width: v(36), height: v(BASE_H), depth: v(36) },
    { hand: true, corner: { kind: 'diagonal', arm: 24, style: 'lazySusanAngle' }, codePattern: '{sku} {hand}' },
  ),
);
// blind corners: the code number is the wall space A (cabinet width plus the 3 in filler shipped with it); blind = 24 in behind the next cabinet
products.push(
  prod(
    'BBC',
    'Base Blind Corner',
    'corner',
    {
      width: v(
        ...Object.keys(bbc)
          .map(Number)
          .sort((a, b) => a - b),
      ),
      height: v(BASE_H),
      depth: v(BASE_D),
    },
    { hand: true, corner: { kind: 'blind', blind: 24, filler: 3, table: bbc }, codePattern: 'BBC{width} {hand}' },
  ),
);
products.push(
  prod(
    'BBCU',
    'Base Blind Corner Universal',
    'corner',
    {
      width: v(
        ...Object.keys(bbcu)
          .map(Number)
          .sort((a, b) => a - b),
      ),
      height: v(BASE_H),
      depth: v(BASE_D),
    },
    { corner: { kind: 'blind', blind: 24, filler: 3, table: bbcu }, codePattern: 'BBCU{width}' },
  ),
);

// wall corner cabinets
for (const w of Object.keys(wbc)
  .map(Number)
  .sort((a, b) => a - b))
  products.push(
    prod(
      `WBC${w}`,
      `Wall Blind Corner ${w}"`,
      'wall',
      { width: v(w), height: v(...heights(wbcCodes, w)), depth: v(WALL_D) },
      { hand: true, corner: { kind: 'blind', blind: 12, filler: 3, table: { [w]: wbc[w] } }, codePattern: '{sku}{height} {hand}' },
    ),
  );
for (const [w, depth, arm] of [
  [21, 21, 12],
  [24, 24, 12],
  [27, 27, 15],
])
  // wall angle: 21 and 24 in are 12 in deep, 27 in is 15 in deep (E12)
  products.push(
    prod(
      `WA${w}`,
      `Wall Angle ${w}"`,
      'wall',
      { width: v(w), height: v(...heights(waCodes, w)), depth: v(depth) },
      { hand: true, corner: { kind: 'diagonal', arm }, codePattern: '{sku}{height} {hand}' },
    ),
  );
for (const w of [21, 24])
  products.push(
    prod(
      `WEZR${w}`,
      `Wall Easy Reach ${w}"`,
      'wall',
      { width: v(w), height: v(...heights(wezrCodes, w)), depth: v(w) },
      { hand: true, corner: { kind: 'diagonal', arm: 12, style: 'easyReach' }, codePattern: '{sku}{height} {hand}' },
    ),
  );

// sink bases. Door count is part of the code: single door R or L, BUTT double door (no centre stile), or two drawer fronts. 27 in deep versions add 27 to the code.
for (const [depth, sku, tag] of [
  [24, '', ''],
  [27, '27', '27'],
]) {
  const d = v(depth);
  products.push(
    prod(
      `SB1D${sku}`,
      `Sink Base Single Door${depth === 27 ? ' 27" Deep' : ''}`,
      'base',
      { width: v(...SB_SINGLE), height: v(BASE_H), depth: d },
      { hand: true, sink: {}, codePattern: `SB{width}${tag} {hand}.W` },
    ),
  );
  products.push(
    prod(
      `SB2D${sku}`,
      `Sink Base Double Door${depth === 27 ? ' 27" Deep' : ''}`,
      'base',
      { width: v(...SB_DOUBLE), height: v(BASE_H), depth: d },
      { sink: {}, codePattern: `SB{width}${tag}{suffix}.W`, codeSuffix: bySuffix(SB_DOUBLE) },
    ),
  );
  products.push(
    prod(
      `SBDF${sku}`,
      `Sink Base Two Drawer Fronts${depth === 27 ? ' 27" Deep' : ''}`,
      'base',
      { width: v(...SB_DRAWER), height: v(BASE_H), depth: d },
      { sink: {}, codePattern: `SB{width}${tag} .W` },
    ),
  );
}
products.push(
  prod(
    'SBCG',
    'CoreGuard Sink Base',
    'base',
    { width: v(24, 27, 30, 33, 36), height: v(BASE_H), depth: v(BASE_D) },
    { sink: { byWidth: coreGuard }, codePattern: 'SB{width}{suffix}.CG', codeSuffix: bySuffix([24, 27, 30, 33, 36]) },
  ),
);
products.push(
  prod(
    'SBCC',
    'Sink Base Clipped Corners',
    'base',
    { width: v(30, 33, 36, 42), height: v(BASE_H), depth: v(27) },
    { sink: {}, codePattern: 'SBCC{width}27 BUTT' },
  ),
);
products.push(
  prod(
    'SBROT',
    'Sink Base with Roll-Out Trays',
    'base',
    { width: v(36, 39, 42), height: v(BASE_H), depth: v(BASE_D) },
    { sink: { byWidth: traySink }, trays: true, codePattern: 'SB{width} .2SBROT.{tray}' },
  ),
);
products.push(
  prod(
    'SBD',
    'Sink Base Drawer',
    'base',
    { width: v(36, 39, 42), height: v(BASE_H), depth: v(BASE_D) },
    { sink: { byWidth: drawerSink }, drawers: true, codePattern: 'SB{width} .2D{drawers}' },
  ),
);
products.push(
  prod(
    'SBWB',
    'Sink Base Wastebasket',
    'base',
    { width: v(30, 33, 36), height: v(BASE_H), depth: v(BASE_D) },
    { hand: true, sink: { bowls: 1 }, codePattern: 'SBWB{hand}{width} BUTT.W' },
  ),
);
// corner sink angle (F40): 36 in has 24 in legs like LSA36; the 42 in drawing shows 18 in legs. Single bowl only.
products.push(
  prod(
    'SBA36',
    'Sink Base Angle 36"',
    'corner',
    { width: v(36), height: v(BASE_H), depth: v(36) },
    { hand: true, sink: { bowls: 1 }, corner: { kind: 'diagonal', arm: 24, style: 'sinkAngle' }, codePattern: '{sku} {hand}' },
  ),
);
products.push(
  prod(
    'SBA42',
    'Sink Base Angle 42"',
    'corner',
    { width: v(42), height: v(BASE_H), depth: v(42) },
    { hand: true, sink: { bowls: 1 }, corner: { kind: 'diagonal', arm: 18, style: 'sinkAngle' }, codePattern: '{sku} {hand}' },
  ),
);

// base fillers (F50): 3/4 in solid wood, 30 in high, 3 or 6 in wide, and a 3 x 3 in 90 degree filler
products.push(prod('BF3', 'Base Filler 3"', 'filler', { width: v(3), height: v(30), depth: v(0.75) }, { codePattern: 'BF3' }));
products.push(prod('BF6', 'Base Filler 6"', 'filler', { width: v(6), height: v(30), depth: v(0.75) }, { codePattern: 'BF6' }));
products.push(prod('BF3X3', 'Base Filler 3" x 3" (90 degrees)', 'filler', { width: v(3), height: v(30), depth: v(3) }, { codePattern: 'BF3X3' }));

// ---- second slice: tall utility (PDF pages 289-294), oven cabinets (313, 318), vanity cabinets (342, 343, 349) ----
// These pages print every order code, so sizes come from the codes: the last two digits are the height, the two before them the depth, the rest the
// width (U122466 = 12 wide, 24 deep, 66 high). A family is one product only if its codes cover every width x height (a full grid); otherwise it is split.
// What the codes do not say (door counts, hand) comes from the "R or L" / BUTT words beside them. Prices: none. Appliance cut-outs: only the table on page 318.
const decode = (digits) => ({ width: +digits.slice(0, -4), depth: +digits.slice(-4, -2), h: +digits.slice(-2) });
const collect = (text, rx) =>
  [...text.matchAll(rx)].map((m) => ({
    ...decode(m.groups.digits),
    single: /R or L/.test(m.groups.door ?? ''),
    butt: /BUTT/.test(m.groups.door ?? ''),
    tag: m.groups.tag ?? '',
  }));
const groupBy = (list, keyOf) => {
  const g = new Map();
  for (const x of list) {
    const k = keyOf(x);
    (g.get(k) ?? g.set(k, []).get(k)).push(x);
  }
  return g;
};
const fullGrid = (label, items, wOf, hOf) => {
  const widths = uniq(items.map((i) => wOf(i.width))),
    hs = uniq(items.map((i) => hOf(i.h))),
    have = new Set(items.map((i) => `${wOf(i.width)}|${hOf(i.h)}`));
  for (const w of widths) for (const h of hs) if (!have.has(`${w}|${h}`)) throw new Error(`${label}: there is no code for ${w} x ${h}`);
  return { widths, hs };
};
const needText = (label, text, re) => {
  if (!re.test(text)) throw new Error(`${label}: the page no longer prints what was expected (${re})`);
};
const suffixMap = (items, wOf, tag = '') => {
  const m = {};
  for (const i of items) {
    const w = wOf(i.width),
      want = i.butt ? ` BUTT${tag}` : tag;
    if (w in m && m[w] !== want) throw new Error(`Two different codes for width ${w}`);
    m[w] = want;
  }
  return m;
};
const second = [];

// tall utility with shelves: single door R or L, double door BUTT; 66 and 54 in high, extended top and bottom 84-96 in high; 24 and 12 in deep
const UTIL = /\bU(?<digits>\d{5,6})(?<door> R or L| BUTT| \(Butt\))(?<tag>(?:\.E[TB])?)\.SH\b/g;
const utilTitle = {
  '': (hs) => `Utility ${hs[0]}" High w/Shelves`,
  '.ET': () => 'Utility Extended Top w/Shelves',
  '.EB': () => 'Utility Extended Bottom w/Shelves',
};
for (const page of [289, 290, 291, 292, 293, 294]) {
  const text = pages(page);
  for (const re of [/9˝, 12˝, 15˝,/, /18˝, 21˝, 24˝/, /24˝, 27˝,/, /33˝, 36˝/]) needText(`page ${page} printed widths`, text, re); // the widths are printed in the drawing; the codes must agree (checked below)
  for (const [key, items] of groupBy(collect(text, UTIL), (i) => `${i.tag}|${i.depth}|${i.single}`)) {
    const [tag, depth, single] = key.split('|'),
      isSingle = single === 'true',
      label = `page ${page} ${key}`;
    const { widths, hs } = fullGrid(
      label,
      items,
      (w) => w,
      (h) => h,
    );
    same(`${label} widths`, widths, isSingle ? [9, 12, 15, 18, 21, 24] : [24, 27, 30, 33, 36]);
    same(`${label} heights`, hs, tag ? [84, 87, 90, 93, 96] : [page === 289 ? 66 : 54]);
    const sku = `U${tag ? tag.slice(1) : hs[0]}-${depth}-${isSingle ? '1D' : '2D'}`,
      door = isSingle ? 'Single Door' : 'Double Door';
    second.push(
      prod(
        sku,
        `${utilTitle[tag](hs)} ${depth}" Deep, ${door}`,
        'tall',
        { width: v(...widths), height: v(...hs), depth: v(+depth) },
        isSingle
          ? { hand: true, codePattern: `U{width}${depth}{height} {hand}${tag}.SH` }
          : { codePattern: `U{width}${depth}{height}{suffix}${tag}.SH`, codeSuffix: suffixMap(items, (w) => w) },
      ),
    );
  }
}

// oven cabinets with 3 in stiles, 24 in deep, 84-96 in high; D = double oven opening, S = single oven opening. 31 1/2 in is ordered as 31.
const OC = /\bOC(?<digits>\d{6})(?<door> ?\(Butt\)| ?BUTT)?(?<tag>[DS])(?=\s|$)/g,
  ocWidth = (c) => (c === 31 ? 31.5 : c),
  OC_WIDTH_CODES = { 31.5: '31' };
const ovenFits = {};
{
  const t318 = pages(318);
  for (const l of rows(t318, /^\s*(\d{2}|\d{2} \d\/\d)"\s+\d/)) {
    const t = l.match(TOKENS).map(inches);
    if (t.length !== 5) throw new Error(`Oven cut-out row: expected 5 values in ${JSON.stringify(l)}`);
    ovenFits[t[0]] = { minWidth: t[1], maxWidth: t[2], minHeight: t[3], maxHeight: t[4] };
  }
  same(
    'oven cut-out table widths',
    Object.keys(ovenFits)
      .map(Number)
      .sort((a, b) => a - b),
    [24, 27, 30, 31.5, 33],
  );
}
for (const [page, tag, title, sku] of [
  [313, 'D', 'Oven Cabinet Double w/3" Stiles', 'OC3D'],
  [318, 'S', 'Oven Cabinet Single w/3" Stiles', 'OC3S'],
]) {
  const text = pages(page);
  needText(`page ${page} widths`, text, /24˝, 27˝, 30˝, 31 ½˝, 33˝/);
  const items = collect(text, OC).filter((i) => i.tag === tag);
  const { widths, hs } = fullGrid(`page ${page}`, items, ocWidth, (h) => h);
  same(`page ${page} widths`, widths, [24, 27, 30, 31.5, 33]);
  same(`page ${page} heights`, hs, [84, 87, 90, 93, 96]);
  same(`page ${page} depths`, uniq(items.map((i) => i.depth)), [24]);
  second.push(
    prod(
      sku,
      title,
      'tall',
      { width: v(...widths), height: v(...hs), depth: v(24) },
      {
        widthCodes: OC_WIDTH_CODES,
        codePattern: 'OC{width}24{height}{suffix}',
        codeSuffix: suffixMap(items, ocWidth, tag),
        ...(tag === 'S' ? { appliance: { kind: 'oven', cutOut: ovenFits } } : { appliance: { kind: 'oven', count: 2 } }),
      },
    ),
  );
}

// vanity cabinets: 18 and 21 in deep, 31 1/2 and 34 1/2 in high (codes 31 and 34). One product for each depth and height.
const VANITY_H = { 31: 31.5, 34: 34.5 },
  VANITY_HC = { 31.5: '31', 34.5: '34' };
const VAN = (prefix) => new RegExp(`\\b${prefix}(?<digits>\\d{6})(?<door> R or L)?(?=\\s|$)`, 'g');
// Not included: the full-height door vanity cabinet (VC, page 342): its single and double door widths cannot be told apart from the page text.
const VANITY_WIDTHS = {
  VBD: { '18|31': [12, 15, 18], '18|34': [12, 15, 18, 21, 24, 27, 30, 33, 36], '21|31': [12, 15, 18], '21|34': [12, 15, 18, 21, 24, 27, 30, 33, 36] },
  VSB: Object.fromEntries(['18|31', '18|34', '21|31', '21|34'].map((k) => [k, [24, 27, 30, 33, 36, 39, 42, 45, 48, 60]])),
};
for (const [page, prefix, title, kind] of [
  [343, 'VBD', 'Vanity Base Drawer', 'drawer'],
  [349, 'VSB', 'Vanity Sink Base Double Door', 'sink'],
]) {
  const items = collect(pages(page), VAN(prefix));
  for (const [key, group] of groupBy(items, (i) => `${i.depth}|${i.h}|${i.single}`)) {
    const [depth, hc, single] = key.split('|'),
      h = VANITY_H[hc],
      isSingle = single === 'true',
      label = `page ${page} ${key}`;
    if (!h) throw new Error(`${label}: unexpected height code ${hc}`);
    if (![18, 21].includes(+depth)) throw new Error(`${label}: unexpected depth ${depth}`);
    const widths = uniq(group.map((i) => i.width));
    same(`${label} widths`, widths, VANITY_WIDTHS[prefix][`${depth}|${hc}`]);
    if (isSingle) throw new Error(`${label}: single-door vanity codes were not expected on this page`);
    second.push(
      prod(
        `${prefix}-${depth}-${hc}`,
        `${title} ${depth}" Deep, ${h === 31.5 ? '31 1/2' : '34 1/2'}" High`,
        'vanity',
        { width: v(...widths), height: v(h), depth: v(+depth) },
        { heightCodes: VANITY_HC, ...(kind === 'sink' ? { sink: {} } : {}), codePattern: `${prefix}{width}${depth}{height}` },
      ),
    );
  }
}
// wall microwave cabinets (PDF pages 188 and 189): WMC and WMCE, 27 and 30 in wide (code 27 prints "(Butt)", 30 prints BUTT), 36-45 in high
for (const [page, prefix, title, sku, depths] of [
  [188, 'WMC', 'Wall Microwave Cabinet', 'WMC', [18, 21, 24]],
  [189, 'WMCE', 'Wall Microwave Cabinet Extended Opening', 'WMCE', [21, 24]],
]) {
  const items = collect(pages(page), new RegExp(`\\b${prefix}(?<digits>\\d{6})(?<door> ?\\(Butt\\)| ?BUTT)`, 'g'));
  const { widths, hs } = fullGrid(
    `page ${page}`,
    items,
    (w) => w,
    (h) => h,
  );
  same(`page ${page} widths`, widths, [27, 30]);
  same(`page ${page} heights`, hs, [36, 39, 42, 45]);
  same(`page ${page} depths`, uniq(items.map((i) => i.depth)), depths);
  fullGrid(
    `page ${page} depth x height`,
    items.map((i) => ({ width: i.depth, h: i.h })),
    (w) => w,
    (h) => h,
  );
  let appliance;
  if (prefix === 'WMCE') {
    // the cut-out table printed under the codes: appliance size range for each cabinet width and height
    const cutOut = {};
    for (const m of pages(189).matchAll(/^\s*WMCE(\d{2})_(\d{2})\s+(\d+)"\s+(\d+)"\s+(\d+)"\s+(\d+(?: \d+\/\d+)?)"/gm))
      cutOut[`${m[1]}x${m[2]}`] = { minWidth: +m[3], maxWidth: +m[4], minHeight: +m[5], maxHeight: inches(`${m[6]}"`) };
    same('microwave cut-out rows', Object.keys(cutOut).sort(), ['27x36', '27x39', '27x42', '27x45', '30x36', '30x39', '30x42', '30x45']);
    appliance = { kind: 'microwave', cutOut };
  } else appliance = { kind: 'microwave' };
  second.push(
    prod(
      sku,
      title,
      'wall',
      { width: v(...widths), height: v(...hs), depth: v(...depths) },
      { appliance, codePattern: `${prefix}{width}{depth}{height}{suffix}`, codeSuffix: suffixMap(items, (w) => w) },
    ),
  );
}
products.push(...second);

// ---- third slice: wall top hinge cabinets (PDF page 170) ----
// WTHG (12 in deep) and WRTHG (refrigerator, 24 in deep) print an irregular grid: not every width exists at every height. So each height is its own product
// and its widths are the codes printed for it. A code is WTHG + width + height (WTHG1512 = 15 wide, 12 high; 24 is the 23 1/2 in high cabinet). The doors lift
// from the top, so there is no hand. The page says they cannot go directly against the ceiling; that is kept in the source note, not checked by the app yet.
{
  const text = pages(170),
    third = [];
  needText('page 170 ceiling note', text, /unable to be\s+installed directly against the\s+ceiling/);
  const TOP_H = { 12: 12, 15: 15, 18: 18, 21: 21, 24: 23.5 },
    TOP_HC = { 23.5: '24' };
  const W15_48 = [15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 48],
    W30_48 = [30, 33, 36, 39, 42, 48];
  const expected = {
    WTHG: { 12: W15_48, 15: W15_48, 18: W15_48, 21: [27, 30, 33, 36, 39, 42, 48], 24: W15_48 },
    WRTHG: { 12: W30_48, 15: W30_48, 18: W30_48, 21: W30_48, 24: W30_48 },
  };
  for (const [prefix, title, depth] of [
    ['WTHG', 'Wall Top Hinge', 12],
    ['WRTHG', 'Wall Refrigerator Top Hinge', 24],
  ]) {
    needText(`page 170 ${prefix}`, text, new RegExp(`${title}(?: Cabinet)? ${depth}\u201d Deep`));
    const codes = [...text.matchAll(new RegExp(`\\b${prefix}(\\d{2})(\\d{2})\\b`, 'g'))].map((m) => ({ width: +m[1], h: +m[2] }));
    if (new Set(codes.map((c) => `${c.width}|${c.h}`)).size !== codes.length) throw new Error(`page 170 ${prefix}: a code is printed twice`);
    const byHeight = groupBy(codes, (c) => c.h);
    same(
      `page 170 ${prefix} heights`,
      [...byHeight.keys()].sort((a, b) => a - b),
      Object.keys(expected[prefix]).map(Number),
    );
    for (const [h, items] of [...byHeight].sort((a, b) => a[0] - b[0])) {
      const widths = uniq(items.map((i) => i.width));
      same(`page 170 ${prefix} ${h} widths`, widths, expected[prefix][h]);
      third.push(
        prod(
          `${prefix}${h}`,
          `${title} Cabinet ${depth}" Deep, ${TOP_H[h] === 23.5 ? '23 1/2' : TOP_H[h]}" High`,
          'wall',
          { width: v(...widths), height: v(TOP_H[h]), depth: v(depth) },
          { heightCodes: TOP_HC, install: { notAtCeiling: true }, codePattern: `${prefix}{width}{height}` },
        ),
      );
    }
  }
  products.push(...third);
}

// Page 173: "Wall Hoods must be installed between two (2) cabinets, a cabinet and a wall or anchored to the ceiling or wall."
const HOOD_INSTALL = { support: 'between' };
// wall hood boxes (PDF page 173): WHB + width + nominal depth + height. The 18 in nominal depth is 19 in and the 21 in nominal depth is 22 5/16 in in
// real life; the product depth is the real one, the order code keeps the nominal one. 30 and 36 wide come in the shallow box, 36 and 42 in the deep one.
// The valance, component packages and the other hood families on pages 174-186 are not read yet.
{
  const text = pages(173);
  needText('page 173 hoods', text, /Wall Hood Box/);
  needText('page 173 hood support', text, /installed between\s+two \(2\)\s+cabinets,\s+a cabinet and a wall/);
  needText('page 173 depths', text, /19˝, 22/);
  const codes = [...text.matchAll(/\bWHB(\d{2})(\d{2})(\d{2})\b/g)].map((m) => ({ width: +m[1], depth: +m[2], h: +m[3] }));
  if (new Set(codes.map((c) => `${c.width}|${c.depth}|${c.h}`)).size !== codes.length) throw new Error('page 173 WHB: a code is printed twice');
  const REAL_DEPTH = { 18: 19, 21: 22.3125 },
    WIDTHS = { 18: [30, 36], 21: [36, 42] },
    HEIGHTS = [18, 24, 30, 36],
    HC = { 24: 23.5 };
  same('page 173 WHB depths', uniq(codes.map((c) => c.depth)), [18, 21]);
  for (const [depth, items] of groupBy(codes, (c) => c.depth)) {
    same(`page 173 WHB ${depth} widths`, uniq(items.map((i) => i.width)), WIDTHS[depth]);
    same(`page 173 WHB ${depth} heights`, uniq(items.map((i) => i.h)), HEIGHTS);
    fullGrid(
      `page 173 WHB ${depth}`,
      items,
      (w) => w,
      (h) => h,
    );
    products.push(
      prod(
        `WHB-${depth}`,
        `Wall Hood Box ${depth}" nominal depth (${REAL_DEPTH[depth] === 19 ? '19' : '22 5/16'}" actual)`,
        'wall',
        { width: v(...WIDTHS[depth]), height: v(...HEIGHTS.map((h) => HC[h] ?? h)), depth: v(REAL_DEPTH[depth]) },
        { heightCodes: { 23.5: '24' }, install: HOOD_INSTALL, codePattern: `WHB{width}${depth}{height}` },
      ),
    );
  }
  // with a cove (.CV) or straight (.ST) valance (page 174): the printed height already includes the valance, which adds 3 in to the box. The book also says a valance
  // adds 5/32 in to each side of the width; that, the fillers and the component packages are not modelled.
  const valance = pages(174);
  needText('page 174 valances', valance, /Cove Valance/);
  needText('page 174 valances', valance, /Straight Valance/);
  const VH = { 21: 21, 27: 26.5, 33: 33, 39: 39 },
    VHC = { 26.5: '27' };
  for (const [kind, label, tag] of [
    ['CV', 'Cove', '.CV'],
    ['ST', 'Straight', '.ST'],
  ]) {
    const vcodes = [...valance.matchAll(new RegExp(`\\bWHB(\\d{2})(\\d{2})(\\d{2}) ?\\${tag}\\b`, 'g'))].map((m) => ({ width: +m[1], depth: +m[2], h: +m[3] }));
    if (new Set(vcodes.map((c) => `${c.width}|${c.depth}|${c.h}`)).size !== vcodes.length) throw new Error(`page 174 WHB ${kind}: a code is printed twice`);
    for (const [depth, items] of groupBy(vcodes, (c) => c.depth)) {
      same(`page 174 WHB ${kind} ${depth} widths`, uniq(items.map((i) => i.width)), WIDTHS[depth]);
      same(`page 174 WHB ${kind} ${depth} heights`, uniq(items.map((i) => i.h)), Object.keys(VH).map(Number));
      fullGrid(
        `page 174 WHB ${kind} ${depth}`,
        items,
        (w) => w,
        (h) => h,
      );
      products.push(
        prod(
          `WHB-${depth}-${kind}`,
          `Wall Hood Box ${depth}" nominal depth, ${label} Valance`,
          'wall',
          { width: v(...WIDTHS[depth]), height: v(...Object.values(VH)), depth: v(REAL_DEPTH[depth]) },
          { heightCodes: VHC, install: HOOD_INSTALL, codePattern: `WHB{width}${depth}{height}${tag}` },
        ),
      );
    }
    same(`page 174 WHB ${kind} depths`, uniq(vcodes.map((c) => c.depth)), [18, 21]);
  }
}

// vanity wall cabinets (PDF page 364): VW + width + depth code + height. Single door (12 and 15 wide, hand R or L printed) and double door (24 and 27 wide, butt doors,
// nothing added to the code); 4 5/8 in deep (code 04) or 8 in deep (code 08); 30 or 36 in high. One product for each depth and door count. The boutique and the
// other families on pages 364-370 (linen, lift door, mirrors) are not read yet.
{
  const text = pages(364);
  needText('page 364 vanity wall', text, /Vanity Wall Cabinet\s*\n\s*4 5\/8”\s+Deep\s+8” Deep/);
  const codes = [...text.matchAll(/\bVW(\d{2})(\d{2})(\d{2})( R or L)?(?=\s|$)/gm)].map((m) => ({ width: +m[1], depth: m[2], h: +m[3], single: !!m[4] }));
  if (new Set(codes.map((c) => `${c.width}|${c.depth}|${c.h}`)).size !== codes.length) throw new Error('page 364 VW: a code is printed twice');
  const REAL = { '04': 4.625, '08': 8 },
    DOORS = { true: [12, 15], false: [24, 27] };
  same('page 364 VW depths', uniq(codes.map((c) => +c.depth)), [4, 8]);
  for (const [key, items] of groupBy(codes, (c) => `${c.depth}|${c.single}`)) {
    const [depth, single] = key.split('|'),
      isSingle = single === 'true',
      label = `page 364 VW ${key}`;
    same(`${label} widths`, uniq(items.map((i) => i.width)), DOORS[isSingle]);
    same(`${label} heights`, uniq(items.map((i) => i.h)), [30, 36]);
    fullGrid(
      label,
      items,
      (w) => w,
      (h) => h,
    );
    products.push(
      prod(
        `VW-${depth}-${isSingle ? '1D' : '2D'}`,
        `Vanity Wall Cabinet ${depth === '04' ? '4 5/8' : '8'}" Deep, ${isSingle ? 'Single' : 'Double'} Door`,
        'wall',
        { width: v(...DOORS[isSingle]), height: v(30, 36), depth: v(REAL[depth]) },
        isSingle ? { hand: true, codePattern: `VW{width}${depth}{height} {hand}` } : { codePattern: `VW{width}${depth}{height}` },
      ),
    );
  }
  same(
    'page 364 VW products',
    products
      .filter((x) => x.sku.startsWith('VW-'))
      .map((x) => x.sku)
      .sort(),
    ['VW-04-1D', 'VW-04-2D', 'VW-08-1D', 'VW-08-2D'],
  );
}

// vanity linen cabinets (PDF pages 361 and 365): VLC + width + depth + height, then R or L for the hand, then .3 or .4 (three or four drawers) or .2 or .3 (two or three drawers in
// the short cabinet). Each family prints its own grid, so each is checked on its own: the 88 1/2 in cabinet is 15, 18 and 21 wide in 12, 18 and 21 deep; its drawer versions are 15 and 18
// wide in 18 and 21 deep; the 48 in cabinet is 15 and 18 wide in 12, 15, 18 and 21 deep; the 52 1/2 in drawer versions are 15 wide in those four depths. The hamper, roll-out tray and
// towel storage cabinets on pages 361-363, and the families on pages 366-370, are not read yet.
{
  const VLC = /\bVLC(\d{2})(\d{2})(\d{2}) R or L(\.\d)?(?=\s|$)/gm;
  const codesOf = (page) => [...pages(page).matchAll(VLC)].map((m) => ({ width: +m[1], depth: +m[2], h: +m[3], tag: m[4] ?? '' }));
  const t361 = pages(361),
    t365 = pages(365);
  needText('page 361 linen', t361, /Vanity Linen Cabinet 88 1\/2” H/);
  needText('page 361 linen', t361, /Three Drawer/);
  needText('page 361 linen', t361, /Four Drawer/);
  needText('page 365 linen', t365, /Vanity Linen Cabinet 48” H/);
  needText('page 365 linen', t365, /Short Two Drawer/);
  needText('page 365 linen', t365, /Short Three Drawer/);
  const families = [
    // page, tag, height code, real height, widths, depths, sku, title
    [361, '', 88, 88.5, [15, 18, 21], [12, 18, 21], 'VLC-88', 'Vanity Linen Cabinet 88 1/2" High'],
    [361, '.3', 88, 88.5, [15, 18], [18, 21], 'VLC-88-3DR', 'Vanity Linen Cabinet 88 1/2" High, Three Drawer'],
    [361, '.4', 88, 88.5, [15, 18], [18, 21], 'VLC-88-4DR', 'Vanity Linen Cabinet 88 1/2" High, Four Drawer'],
    [365, '', 48, 48, [15, 18], [12, 15, 18, 21], 'VLC-48', 'Vanity Linen Cabinet 48" High'],
    [365, '.2', 52, 52.5, [15], [12, 15, 18, 21], 'VLC-52-2DR', 'Vanity Linen Short Two Drawer, 52 1/2" High'],
    [365, '.3', 52, 52.5, [15], [12, 15, 18, 21], 'VLC-52-3DR', 'Vanity Linen Short Three Drawer, 52 1/2" High'],
  ];
  for (const [page, tag, hc, real, widths, depths, sku, title] of families) {
    const items = codesOf(page).filter((c) => c.tag === tag && c.h === hc);
    if (new Set(items.map((c) => `${c.width}|${c.depth}`)).size !== items.length) throw new Error(`${sku}: a code is printed twice`);
    same(`${sku} widths`, uniq(items.map((i) => i.width)), widths);
    same(`${sku} depths`, uniq(items.map((i) => i.depth)), depths);
    fullGrid(
      `${sku}`,
      items.map((i) => ({ width: i.width, h: i.depth })),
      (w) => w,
      (h) => h,
    );
    products.push(
      prod(
        sku,
        title,
        'tall',
        { width: v(...widths), height: v(real), depth: v(...depths) },
        { hand: true, heightCodes: { [real]: String(hc) }, codePattern: `VLC{width}{depth}{height} {hand}${tag}` },
      ),
    );
  }
}

// vanity utility (tall) cabinets with an extended top (PDF pages 357-360): VU + width + depth + height, then R or L (single door) or BUTT (double door; 27 in prints "(Butt)" and
// adds nothing to the code), then .ET.SH (shelves) or .ET.4DXROT (four deluxe roll-out trays). 84 to 96 in high, 18 or 21 in deep. Every family is a full grid.
// The other families of pages 357-362 (linen, hamper, wastebasket) are handled above or not read yet.
{
  const VU = /\bVU(?<digits>\d{5,6})(?<door> R or L| BUTT| \(Butt\))(?<tag>\.ET\.(?:SH|4DXROT))(?=\s|$)/g;
  const FAMILIES = [
    [357, 21, '.ET.4DXROT', 'Roll-out Trays', 'ROT', [15, 18, 21, 24]],
    [358, 18, '.ET.4DXROT', 'Roll-out Trays', 'ROT', [15, 18, 21, 24]],
    [359, 21, '.ET.SH', 'Shelves', 'SH', [9, 12, 15, 18, 21, 24]],
    [360, 18, '.ET.SH', 'Shelves', 'SH', [9, 12, 15, 18, 21, 24]],
  ];
  for (const [page, depth, tagText, what, short, singleWidths] of FAMILIES) {
    const text = pages(page);
    needText(`page ${page} vanity utility`, text, /Vanity Utility Extended Top/);
    const items = collect(text, VU);
    same(`page ${page} VU depths`, uniq(items.map((i) => i.depth)), [depth]);
    for (const [isSingle, widths, door] of [
      [true, singleWidths, 'Single Door'],
      [false, [24, 27, 30, 33, 36], 'Double Door'],
    ]) {
      const group = items.filter((i) => i.single === isSingle && i.tag === tagText);
      const { widths: got, hs } = fullGrid(
        `page ${page} VU ${door}`,
        group,
        (w) => w,
        (h) => h,
      );
      same(`page ${page} VU ${door} widths`, got, widths);
      same(`page ${page} VU ${door} heights`, hs, [84, 87, 90, 93, 96]);
      products.push(
        prod(
          `VU-${depth}-${short}-${isSingle ? '1D' : '2D'}`,
          `Vanity Utility Extended Top w/${what} ${depth}" Deep, ${door}`,
          'tall',
          { width: v(...got), height: v(...hs), depth: v(depth) },
          isSingle
            ? { hand: true, codePattern: `VU{width}${depth}{height} {hand}${tagText}` }
            : { codePattern: `VU{width}${depth}{height}{suffix}${tagText}`, codeSuffix: suffixMap(group, (w) => w) },
        ),
      );
    }
  }
}

// tall stack, pantry and walk-through cabinets (PDF pages 295-303): PREFIX + width + depth + height, then R or L (single door) or BUTT (double door; 27 in prints "(Butt)" and adds
// nothing), then a tag: .ET.SH / .EB.SH (utility stack, extended top or bottom, shelves), .ET / .EB (multi storage pantry, tall pantry pull-out), .2 / .3 / .4 (pantry storage with
// two, three or four drawers), none (walk-through pantry). All 84 to 96 in high. Every code on these pages must be read (the count is checked) and every family must be a full grid.
// The corner and end angle cabinets, message center and walk-in pantry corner on pages 304-309 have angled shapes and are not read.
{
  const KINDS = [
    // prefix, pages, title, single widths, double widths
    ['UST', [295, 296, 297, 298], 'Utility Stack w/Shelves', [9, 12, 15, 18, 21, 24], [24, 27, 30, 33, 36]],
    ['PS', [301, 302], 'Pantry Storage', [15, 18, 21, 24], [24, 27, 30, 33, 36]],
    ['MSP', [299, 300], 'Multi Storage Pantry', [24], [36]],
    ['TPP', [302, 303], 'Tall Pantry Pull-Out', [9, 12, 15], []],
    ['WTP', [303], 'Walk Through Pantry', [], [33, 36]],
  ];
  const TAGS = {
    '.ET.SH': 'Extended Top',
    '.EB.SH': 'Extended Bottom',
    '.ET': 'Extended Top',
    '.EB': 'Extended Bottom',
    '.2': '2 Drawer',
    '.3': '3 Drawer',
    '.4': '4 Drawer',
    '': '',
  };
  for (const [prefix, pageList, title, singles, doubles] of KINDS) {
    const items = [];
    for (const page of pageList) {
      const text = pages(page);
      const want = [...text.matchAll(new RegExp(`\\b${prefix}\\d{5,6}\\b`, 'g'))].length;
      const got = collect(text, new RegExp(`\\b${prefix}(?<digits>\\d{5,6})(?<door> R or L| BUTT| \\(Butt\\))?(?<tag>(?:\\.[A-Z0-9]+)*)(?=\\s|$)`, 'gm'));
      if (want !== got.length) throw new Error(`page ${page} ${prefix}: ${want} codes are printed but ${got.length} were read`);
      items.push(...got.filter((i) => i.tag in TAGS));
    }
    for (const [key, group] of groupBy(items, (i) => `${i.tag}|${i.depth}|${i.single}`)) {
      const [tag, depth, single] = key.split('|'),
        isSingle = single === 'true',
        label = `${prefix} ${key}`;
      const { widths, hs } = fullGrid(
        label,
        group,
        (w) => w,
        (h) => h,
      );
      same(`${label} widths`, widths, isSingle ? singles : doubles);
      same(`${label} heights`, hs, [84, 87, 90, 93, 96]);
      const sku = `${prefix}-${depth}${tag ? `-${tag.slice(1).replace(/\./g, '')}` : ''}-${isSingle ? '1D' : '2D'}`;
      products.push(
        prod(
          sku,
          `${title}${TAGS[tag] ? ` ${TAGS[tag]}` : ''} ${depth}" Deep, ${isSingle ? 'Single' : 'Double'} Door`,
          'tall',
          { width: v(...widths), height: v(...hs), depth: v(+depth) },
          isSingle
            ? { hand: true, codePattern: `${prefix}{width}${depth}{height} {hand}${tag}` }
            : { codePattern: `${prefix}{width}${depth}{height}{suffix}${tag}`, codeSuffix: suffixMap(group, (w) => w) },
        ),
      );
    }
    for (const [isSingle, list] of [
      [true, singles],
      [false, doubles],
    ])
      if (list.length && !items.some((i) => i.single === isSingle)) throw new Error(`${prefix}: no ${isSingle ? 'single' : 'double'} door codes were read`);
  }
}

// single-code vanity cabinets (PDF pages 361-363 and 366): the hamper linen cabinet (VHLC), the top mount hamper (VHLCT), the towel storage (VTL), the top mount double wastebasket
// linen cabinet (VLCWBT.2) and the vertical lift door wall cabinet (VV, 18 wide, 52 1/2 in high, 12, 15, 18 or 21 deep). Each code is checked on its page. The recessed wall
// cabinet (VWR), the mirror cabinets and the framed mirrors are not read: they are not box cabinets this app places.
{
  const one = (page, rx, name) => {
    const m = [...pages(page).matchAll(rx)];
    if (m.length !== 1) throw new Error(`page ${page}: expected one ${name} code, found ${m.length}`);
    return m[0];
  };
  const lin = [
    [361, /\bVHLC(\d{2})(\d{2})(\d{2}) R or L(?=\s|$)/g, 'VHLC', 'Vanity Hamper Linen Cabinet', ' {hand}'],
    [362, /\bVHLCT(\d{2})(\d{2})(\d{2}) R or L(?=\s|$)/g, 'VHLCT', 'Vanity Hamper Linen Cabinet Top Mount', ' {hand}'],
    [362, /\bVTL(\d{2})(\d{2})(\d{2})(?=\s|$)/g, 'VTL', 'Vanity Linen Towel Storage', ''],
    [363, /\bVLCWBT(\d{2})(\d{2})(\d{2}) R or L\.2(?=\s|$)/g, 'VLCWBT', 'Vanity Linen Cabinet Top Mount Wastebasket, Double', ' {hand}.2'],
  ];
  for (const [page, rx, prefix, name, tail] of lin) {
    const m = one(page, rx, prefix),
      [w, d, h] = [+m[1], +m[2], +m[3]];
    same(`${prefix} size code`, [w, d, h], prefix === 'VTL' ? [24, 21, 88] : prefix === 'VLCWBT' ? [15, 21, 88] : [18, 21, 88]);
    products.push(
      prod(
        prefix,
        name,
        'tall',
        { width: v(w), height: v(88.5), depth: v(d) },
        { ...(tail.includes('{hand}') ? { hand: true } : {}), heightCodes: { 88.5: '88' }, codePattern: `${prefix}{width}{depth}{height}${tail}` },
      ),
    );
  }
  needText('page 366 lift door height', pages(366), /52 ½˝/);
  for (const pg of [361, 362, 363]) needText(`page ${pg} linen height`, pages(pg), /88 (?:1\/2”|½˝)/);
  const vv = [...pages(366).matchAll(/\bVV(\d{2})(\d{2})(\d{2}) R or L(?=\s|$)/g)].map((m) => ({ width: +m[1], depth: +m[2], h: +m[3] }));
  same(
    'VV codes',
    vv.map((c) => [c.width, c.depth, c.h]),
    [
      [18, 12, 52],
      [18, 15, 52],
      [18, 18, 52],
      [18, 21, 52],
    ],
  );
  products.push(
    prod(
      'VV',
      'Vanity Vertical Lift Door Wall Cabinet',
      'wall',
      { width: v(18), height: v(52.5), depth: v(12, 15, 18, 21) },
      { hand: true, heightCodes: { 52.5: '52' }, codePattern: 'VV{width}{depth}{height} {hand}' },
    ),
  );
}

const catalog = {
  format: 'designapp-catalog',
  formatVersion: 1,
  vendor: { id: 'kraftmaid', name: 'KraftMaid' },
  collection: 'Specifications Guide 2022-2023 (corner, sink, base, wall, filler, tall utility, oven, vanity, wall microwave and top hinge slice)',
  revision: '2022-2023',
  effective: '2022-01-01',
  currency: 'USD',
  priced: false,
  source: {
    document: 'KraftMaid Specifications Guide 2022-2023',
    extractedBy: 'tools/extract-spec-slice.mjs',
    note: 'No prices: the Spec Book has none. Door styles, finishes and construction options are not included. Blind-corner width is the wall space A (cabinet plus the 3 in filler).',
  },
  options: {
    hand: { L: { name: 'Left' }, R: { name: 'Right' } },
    tray: { '1U': { name: 'One full-width tray and one U-shaped tray' }, '2U': { name: 'Two U-shaped trays' } },
    drawers: { '1U': { name: 'One full-width drawer and one U-shaped drawer' }, '2U': { name: 'Two U-shaped drawers' } },
  },
  products,
};
writeFileSync(out, JSON.stringify(catalog, null, 1) + '\n');
console.log(`${products.length} products -> ${out}`);
