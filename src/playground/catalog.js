// @ts-check
// A playground equipment catalog read from a CSV file: one product per row, sizes in feet. A maker's product data can be typed or pasted
// into the template from their spec sheets; the app does not ship any maker's data (GameTime's needs their written permission first).
// Columns (header row, any order, case does not matter):
//   model, name, maker, kind, width, depth, height, fall_height, age, chain, elevated, ground_type, price
// kind: structure, slide, swing, tireSwing, climber, spinner, springRider, fitness. age: 2-5, 5-12 or 2-12.
// ground_type: swing, spinning, rocking, climbing, sliding, social, sensory, fitness, or empty. Pure.
import { PLAY_KINDS, AGE_GROUPS } from './playground.js';
import { GROUND_TYPES } from './access.js';

export const PLAY_CATALOG_TEMPLATE = [
  'model,name,maker,kind,width,depth,height,fall_height,age,chain,elevated,ground_type,price',
  'EX-100,Example structure,Example maker,structure,32,24,13,7,5-12,,8,,45000',
  'EX-200,Example two-bay swing,Example maker,swing,24,9,8,8,5-12,,0,swing,4200',
  'EX-300,Example spinner,Example maker,spinner,5,5,2.5,2,2-12,,0,spinning,2600',
].join('\n');

// one CSV line into fields: commas, double quotes around fields that hold commas, "" for a quote
function splitLine(line) {
  const out = [];
  let cur = '',
    q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/**
 * @param {string} text the CSV file
 * @returns {{ products: any[], problems: string[] }} products ready for normalizePlay (template 'catalog'), problems by row
 */
export function parsePlayCatalog(text) {
  const problems = [],
    products = [];
  const lines = String(text ?? '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (!lines.length) return { products, problems: ['The file is empty'] };
  const head = splitLine(lines[0]).map((h) => h.toLowerCase().replace(/[\s-]+/g, '_'));
  const col = (name) => head.indexOf(name);
  for (const need of ['model', 'kind', 'width', 'depth', 'fall_height']) if (col(need) < 0) problems.push(`The header has no "${need}" column`);
  if (problems.length) return { products, problems };
  const seen = new Set();
  lines.slice(1).forEach((line, i) => {
    const row = i + 2,
      f = splitLine(line),
      get = (n) => (col(n) >= 0 ? (f[col(n)] ?? '') : ''),
      num = (n) => {
        const v = get(n);
        return v === '' ? null : Number(v);
      };
    const model = get('model'),
      kind = get('kind'),
      bad = [];
    if (!model) bad.push('no model number');
    if (seen.has(model)) bad.push(`model ${model} is listed twice`);
    const kindKey = Object.keys(PLAY_KINDS).find((k) => k.toLowerCase() === kind.toLowerCase());
    if (!kindKey) bad.push(`kind "${kind}" is not one of ${Object.keys(PLAY_KINDS).join(', ')}`);
    const size = {};
    for (const [k, n, lo, hi] of /** @type {[string, string, number, number][]} */ ([
      ['w', 'width', 0.5, 200],
      ['d', 'depth', 0.5, 200],
      ['deck', 'fall_height', 0, 40],
    ])) {
      const v = num(n);
      if (v === null || !Number.isFinite(v) || v < lo || v > hi) bad.push(`${n} must be a number of feet from ${lo} to ${hi}`);
      else size[k] = v;
    }
    const height = num('height'),
      chain = num('chain'),
      elevated = num('elevated'),
      price = num('price');
    for (const [n, v] of /** @type {[string, number|null][]} */ ([
      ['height', height],
      ['chain', chain],
      ['elevated', elevated],
      ['price', price],
    ]))
      if (v !== null && (!Number.isFinite(v) || v < 0)) bad.push(`${n} must be a number`);
    const age = get('age') || '5-12';
    if (!AGE_GROUPS[age]) bad.push(`age "${age}" is not 2-5, 5-12 or 2-12`);
    const ground = get('ground_type');
    if (ground && !GROUND_TYPES[ground]) bad.push(`ground_type "${ground}" is not one of ${Object.keys(GROUND_TYPES).join(', ')}`);
    if (bad.length) {
      problems.push(`Row ${row}: ${bad.join('; ')}`);
      return;
    }
    seen.add(model);
    products.push({
      model,
      name: get('name') || model,
      maker: get('maker'),
      kind: kindKey,
      w: size.w,
      d: size.d,
      deck: size.deck,
      height: height ?? Math.max(size.deck + 2, 3),
      chain: chain ?? 5,
      age,
      elevated: elevated ?? 0,
      groundType: ground,
      price: price ?? 0,
    });
  });
  return { products, problems };
}
