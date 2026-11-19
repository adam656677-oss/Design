// @ts-check
// Vendor catalog package: format, validation, configuration, pricing, revision tracking.
// Dimensions are inches. Prices are integer cents (avoids floating-point money errors).
export const CATALOG_FORMAT = 'designapp-catalog';
export const CATALOG_FORMAT_VERSION = 1;
export const PRODUCT_TYPES = ['base', 'wall', 'tall', 'corner', 'vanity', 'filler', 'panel', 'molding', 'accessory'];
export const PRODUCT_STATUS = ['active', 'discontinued'];
// Corner cabinets: blind (one arm hidden behind the neighbouring run), lazySusan (square, round shelves), diagonal (square with an angled front).
export const CORNER_KINDS = ['blind', 'lazySusan', 'diagonal'];
const CORNER_TYPES = ['base', 'wall', 'tall', 'corner'];
export const MOUNTS = ['floor', 'wall'];
// Order codes: a product may give a pattern such as "B{width}" or "BBC{width} {hand}" that turns a configured size into the code
// a maker's price list uses (B24, WBC2436, BBC48 R). Tokens: sku, width, height, depth, hand. `heightCodes` (and `widthCodes`, for a 31 1/2 in cabinet ordered as 31) map a real height or width to the digits
// the code uses where they differ (23.5 in high is ordered as 24). `codeSuffix` maps a width to extra nomenclature for {suffix}, such as
// " BUTT" on a double door with no centre stile.
export const CODE_TOKENS = ['sku', 'width', 'height', 'depth', 'hand', 'suffix']; // plus any option group the product offers, e.g. {tray}
export function orderCode(prod, sel) {
  if (!prod.codePattern) return undefined;
  const num = (v) => String(Number(v));
  return prod.codePattern
    .replace(/\{(\w+)\}/g, (_, k) =>
      k === 'sku'
        ? prod.sku
        : k === 'hand'
          ? (sel.options?.hand ?? '')
          : k === 'height'
            ? (prod.heightCodes?.[num(sel.height)] ?? num(sel.height))
            : k === 'width'
              ? (prod.widthCodes?.[num(sel.width)] ?? num(sel.width))
              : k === 'suffix'
                ? (prod.codeSuffix?.[num(sel.width)] ?? '')
                : k in (prod.options ?? {})
                  ? (sel.options?.[k] ?? '')
                  : num(sel[k]),
    )
    .replace(/\s+/g, ' ')
    .trim();
}
// Lazy susan and diagonal units fill a square at the corner; a blind unit is a normal rectangle.
// Sink details for a chosen width: the product's sink object with its byWidth entry for that width merged in (undefined if not a sink cabinet).
export function resolveSink(prod, width) {
  if (!prod?.sink) return undefined;
  const { byWidth, ...base } = prod.sink;
  return { ...base, ...(byWidth?.[String(Number(width))] ?? {}) };
}
// A corner product with `square: false` (an asymmetrical easy-reach unit, say) has legs of different lengths.
export const isSquareCorner = (prod) => !!prod.corner && prod.corner.kind !== 'blind' && prod.corner.square !== false;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const near = (a, b) => Math.abs(a - b) < 1e-9;

// Dimension spec: { values: [..] } or { min, max, step }
export function dimensionAllowed(spec, v) {
  if (!Number.isFinite(v)) return false;
  if (Array.isArray(spec.values)) return spec.values.some((x) => near(x, v));
  if (v < spec.min - 1e-9 || v > spec.max + 1e-9) return false;
  const k = (v - spec.min) / spec.step;
  return near(k, Math.round(k));
}

function validateDimSpec(spec, tag, problems) {
  if (!isObj(spec)) return problems.push(`${tag}: dimension spec missing`);
  if (Array.isArray(spec.values)) {
    if (!spec.values.length || !spec.values.every((x) => Number.isFinite(x) && x > 0)) problems.push(`${tag}: values must be positive numbers`);
  } else if (!(Number.isFinite(spec.min) && Number.isFinite(spec.max) && Number.isFinite(spec.step) && spec.min > 0 && spec.max >= spec.min && spec.step > 0)) {
    problems.push(`${tag}: needs values[] or valid min/max/step`);
  }
}

export function validateCatalog(cat) {
  const p = [];
  if (!isObj(cat)) return ['catalog must be an object'];
  if (cat.format !== CATALOG_FORMAT) p.push(`format must be "${CATALOG_FORMAT}"`);
  if (cat.formatVersion !== CATALOG_FORMAT_VERSION) p.push(`unsupported formatVersion ${cat.formatVersion}`);
  if (!isObj(cat.vendor) || !cat.vendor.id || !cat.vendor.name) p.push('vendor.id and vendor.name are required');
  if (!cat.collection) p.push('collection is required');
  if (!cat.revision) p.push('revision is required');
  if (!isDate(cat.effective)) p.push('effective must be YYYY-MM-DD');
  if (!cat.currency) p.push('currency is required');
  if (!isObj(cat.options)) p.push('options (option groups) are required');
  if (cat.priced !== undefined && typeof cat.priced !== 'boolean') p.push('priced must be true or false');
  if (!Array.isArray(cat.products) || !cat.products.length) {
    p.push('products[] is required');
    return p;
  }

  const seen = new Set();
  for (const prod of cat.products) {
    const tag = `product ${prod?.sku ?? '?'}`;
    if (!isObj(prod)) {
      p.push('product must be an object');
      continue;
    }
    if (!prod.sku) p.push(`${tag}: sku required`);
    else if (seen.has(prod.sku)) p.push(`${tag}: duplicate sku`);
    seen.add(prod.sku);
    if (!prod.name) p.push(`${tag}: name required`);
    if (!PRODUCT_TYPES.includes(prod.type)) p.push(`${tag}: unknown type "${prod.type}"`);
    if (!PRODUCT_STATUS.includes(prod.status)) p.push(`${tag}: status must be active or discontinued`);
    for (const d of ['width', 'height', 'depth']) validateDimSpec(prod.dims?.[d], `${tag}: ${d}`, p);
    if (prod.codePattern !== undefined) {
      const bad =
        typeof prod.codePattern !== 'string'
          ? 'must be text'
          : [...prod.codePattern.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((t) => !CODE_TOKENS.includes(t) && !(t in (prod.options ?? {})));
      if (typeof bad === 'string') p.push(`${tag}: codePattern ${bad}`);
      else if (bad.length) p.push(`${tag}: codePattern has unknown token {${bad[0]}} (use ${[...CODE_TOKENS, ...Object.keys(prod.options ?? {})].join(', ')})`);
    }
    if (prod.codeSuffix !== undefined && !(isObj(prod.codeSuffix) && Object.values(prod.codeSuffix).every((x) => typeof x === 'string')))
      p.push(`${tag}: codeSuffix must map widths to text`);
    if (prod.sink !== undefined) {
      const k = prod.sink,
        num = (v) => Number.isFinite(v) && v > 0;
      if (!isObj(k)) p.push(`${tag}: sink must be an object`);
      else {
        const check = (o, where) => {
          if (o.designedFor !== undefined && !num(o.designedFor)) p.push(`${tag}: ${where}designedFor must be a positive number`);
          if (o.opening !== undefined && !(isObj(o.opening) && num(o.opening.width) && (o.opening.depth === undefined || num(o.opening.depth))))
            p.push(`${tag}: ${where}opening needs a positive width (and a positive depth if given)`);
          if (o.bowls !== undefined && ![1, 2].includes(o.bowls)) p.push(`${tag}: ${where}bowls must be 1 or 2`);
        };
        check(k, 'sink ');
        if (k.byWidth !== undefined) {
          if (!isObj(k.byWidth)) p.push(`${tag}: sink byWidth must map widths to details`);
          else
            for (const [w, o] of Object.entries(k.byWidth)) isObj(o) ? check(o, `sink byWidth ${w} `) : p.push(`${tag}: sink byWidth ${w} must be an object`);
        }
      }
    }
    if (prod.widthCodes !== undefined && !(isObj(prod.widthCodes) && Object.values(prod.widthCodes).every((x) => typeof x === 'string')))
      p.push(`${tag}: widthCodes must map widths to text`);
    if (prod.appliance !== undefined && !isObj(prod.appliance)) p.push(`${tag}: appliance must be an object`);
    if (prod.install !== undefined) {
      if (!isObj(prod.install)) p.push(`${tag}: install must be an object`);
      else {
        if (prod.install.support !== undefined && prod.install.support !== 'between') p.push(`${tag}: install.support must be "between"`);
        if (prod.install.notAtCeiling !== undefined && typeof prod.install.notAtCeiling !== 'boolean')
          p.push(`${tag}: install.notAtCeiling must be true or false`);
        for (const k of Object.keys(prod.install)) if (!['support', 'notAtCeiling'].includes(k)) p.push(`${tag}: unknown install rule "${k}"`);
      }
    }
    if (prod.heightCodes !== undefined && !(isObj(prod.heightCodes) && Object.values(prod.heightCodes).every((x) => typeof x === 'string')))
      p.push(`${tag}: heightCodes must map heights to text`);
    if (prod.mount !== undefined && !MOUNTS.includes(prod.mount)) p.push(`${tag}: mount must be ${MOUNTS.join(' or ')}`);
    if (prod.corner !== undefined) {
      const k = prod.corner;
      if (!isObj(k) || !CORNER_KINDS.includes(k.kind)) p.push(`${tag}: corner kind must be one of ${CORNER_KINDS.join(', ')}`);
      else {
        if (!CORNER_TYPES.includes(prod.type)) p.push(`${tag}: corner cabinets must have type ${CORNER_TYPES.join(', ')} (not "${prod.type}")`);
        if (k.kind === 'diagonal' && !(Number.isFinite(k.arm) && k.arm > 0)) p.push(`${tag}: a diagonal corner needs a positive arm length`);
        if (k.blind !== undefined && !(Number.isFinite(k.blind) && k.blind > 0)) p.push(`${tag}: corner blind length must be a positive number`);
        if (k.square !== undefined && typeof k.square !== 'boolean') p.push(`${tag}: corner square must be true or false`);
        if (k.kind === 'diagonal' && Number.isFinite(k.arm) && isObj(prod.dims)) {
          const small = (spec) => (Array.isArray(spec?.values) ? Math.min(...spec.values) : spec?.min);
          const leg = Math.min(small(prod.dims.width) ?? Infinity, small(prod.dims.depth) ?? Infinity);
          if (k.arm > leg) p.push(`${tag}: corner arm ${k.arm} is longer than the smallest leg ${leg}`);
        }
      }
    }

    const opts = prod.options ?? {};
    for (const [group, vals] of Object.entries(opts)) {
      if (!isObj(cat.options) || !isObj(cat.options[group])) {
        p.push(`${tag}: unknown option group "${group}"`);
        continue;
      }
      if (!Array.isArray(vals) || !vals.length) p.push(`${tag}: option "${group}" needs at least one value`);
      else for (const v of vals) if (!(v in cat.options[group])) p.push(`${tag}: option "${group}" references unknown value "${v}"`);
    }
    // defaults: the size a new cabinet starts at, for products whose sizes are ranges; design: the designer's starting choices (shop-built cabinets)
    if (prod.defaults !== undefined) {
      if (!isObj(prod.defaults)) p.push(`${tag}: defaults must be an object`);
      else
        for (const [d, v] of Object.entries(prod.defaults)) {
          if (!['width', 'height', 'depth'].includes(d)) p.push(`${tag}: defaults has unknown size "${d}"`);
          else if (isObj(prod.dims?.[d]) && !dimensionAllowed(prod.dims[d], v)) p.push(`${tag}: default ${d} ${v} is not an offered size`);
        }
    }
    if (prod.design !== undefined && !isObj(prod.design)) p.push(`${tag}: design must be an object`);
    if (prod.source !== undefined && !(isObj(prod.source) && typeof prod.source.vendor === 'string' && prod.source.vendor))
      p.push(`${tag}: source needs a vendor id`);
    const pr = prod.price;
    if (!isObj(pr)) p.push(`${tag}: price is required`);
    else {
      if (!Number.isInteger(pr.baseCents) || pr.baseCents < 0) p.push(`${tag}: price.baseCents must be a non-negative integer`);
      if (pr.perInchCents !== undefined && (!Number.isInteger(pr.perInchCents) || !Number.isFinite(pr.baseWidth)))
        p.push(`${tag}: perInchCents needs integer value and baseWidth`);
      for (const [k, v] of Object.entries(pr.optionCents ?? {})) {
        const [g, val] = k.split(':');
        if (!(g in opts) || !opts[g].includes(val)) p.push(`${tag}: price option "${k}" is not an offered option`);
        if (!Number.isInteger(v)) p.push(`${tag}: price option "${k}" must be integer cents`);
      }
    }
    for (const [i, r] of (prod.rules ?? []).entries()) {
      if (!isObj(r.when) || !isObj(r.restrict)) {
        p.push(`${tag}: rule ${i} needs when{} and restrict{}`);
        continue;
      }
      for (const [g, v] of Object.entries(r.when)) if (!(g in opts) || !opts[g].includes(v)) p.push(`${tag}: rule ${i} "when" ${g}=${v} is not offered`);
      for (const [g, vs] of Object.entries(r.restrict))
        if (!(g in opts) || !Array.isArray(vs) || vs.some((v) => !opts[g].includes(v))) p.push(`${tag}: rule ${i} "restrict" ${g} invalid`);
    }
  }
  return p;
}

export function importCatalog(text) {
  let cat;
  try {
    cat = JSON.parse(text);
  } catch (e) {
    throw new Error(`Catalog is not valid JSON: ${e.message}`);
  }
  if (isObj(cat) && cat.formatVersion > CATALOG_FORMAT_VERSION)
    throw new Error(`Catalog format v${cat.formatVersion} is newer than supported v${CATALOG_FORMAT_VERSION}`);
  const problems = validateCatalog(cat);
  if (problems.length) throw new Error(`Invalid catalog:\n- ${problems.join('\n- ')}`);
  return cat;
}

export const findProduct = (cat, sku) => cat.products.find((x) => x.sku === sku);

// selection: { width, height, depth, options: { group: value } }
export function configureProduct(cat, sku, selection) {
  const prod = findProduct(cat, sku);
  if (!prod) return { valid: false, problems: [`unknown sku ${sku}`], warnings: [] };
  const problems = [],
    warnings = [];
  for (const d of ['width', 'height', 'depth'])
    if (!dimensionAllowed(prod.dims[d], selection[d])) problems.push(`${d} ${selection[d]} is not offered for ${sku}`);
  const sel = selection.options ?? {};
  for (const [g, vals] of Object.entries(prod.options ?? {})) {
    if (sel[g] === undefined) problems.push(`option "${g}" must be chosen`);
    else if (!vals.includes(sel[g])) problems.push(`${g} "${sel[g]}" is not offered for ${sku}`);
  }
  if (isSquareCorner(prod) && selection.width !== selection.depth) problems.push(`width and depth must match for a ${prod.corner.kind} corner cabinet`);
  for (const g of Object.keys(sel)) if (!(g in (prod.options ?? {}))) problems.push(`option group "${g}" does not apply to ${sku}`);
  for (const r of prod.rules ?? []) {
    if (!Object.entries(r.when).every(([g, v]) => sel[g] === v)) continue;
    for (const [g, allowed] of Object.entries(r.restrict))
      if (sel[g] !== undefined && !allowed.includes(sel[g]))
        problems.push(
          r.message ??
            `${g} "${sel[g]}" is not allowed with ${Object.entries(r.when)
              .map(([a, b]) => `${a} ${b}`)
              .join(', ')}`,
        );
  }
  if (prod.status === 'discontinued') warnings.push(`${sku} is discontinued`);
  if (problems.length) return { valid: false, problems, warnings };

  const pr = prod.price;
  let cents = pr.baseCents;
  if (pr.perInchCents) cents += Math.round((selection.width - pr.baseWidth) * pr.perInchCents);
  for (const [g, v] of Object.entries(sel)) cents += pr.optionCents?.[`${g}:${v}`] ?? 0;
  return {
    valid: true,
    problems: [],
    warnings,
    priceCents: cents,
    snapshot: {
      ...(prod.source ?? { vendor: cat.vendor.id, collection: cat.collection, revision: cat.revision, pricedOn: cat.effective }),
      currency: cat.currency,
      sku,
      name: prod.name,
      width: selection.width,
      height: selection.height,
      depth: selection.depth,
      options: { ...sel },
      priceCents: cents,
      ...(prod.codePattern ? { code: orderCode(prod, selection) } : {}),
    },
  };
}

// Compare two catalog revisions: what changed for a project's decision-making.
export function diffCatalogs(oldCat, newCat) {
  const o = new Map(oldCat.products.map((x) => [x.sku, x])),
    n = new Map(newCat.products.map((x) => [x.sku, x]));
  const out = { added: [], removed: [], priceChanged: [], statusChanged: [], optionsRemoved: [] };
  for (const [sku, np] of n) {
    const op = o.get(sku);
    if (!op) {
      out.added.push(sku);
      continue;
    }
    if (JSON.stringify(op.price) !== JSON.stringify(np.price)) out.priceChanged.push(sku);
    if (op.status !== np.status) out.statusChanged.push({ sku, from: op.status, to: np.status });
    for (const [g, vals] of Object.entries(op.options ?? {}))
      for (const v of vals) if (!(np.options?.[g] ?? []).includes(v)) out.optionsRemoved.push({ sku, group: g, value: v });
  }
  for (const sku of o.keys()) if (!n.has(sku)) out.removed.push(sku);
  return out;
}

// Re-check a saved project item against a newer catalog without silently changing it.
export function checkSnapshot(snapshot, cat) {
  if (!findProduct(cat, snapshot.sku)) return { status: 'removed', oldCents: snapshot.priceCents };
  const r = configureProduct(cat, snapshot.sku, { width: snapshot.width, height: snapshot.height, depth: snapshot.depth, options: snapshot.options });
  if (!r.valid) return { status: 'invalid', problems: r.problems, oldCents: snapshot.priceCents };
  if (r.warnings.length) return { status: 'discontinued', oldCents: snapshot.priceCents, newCents: r.priceCents };
  if (r.priceCents !== snapshot.priceCents) return { status: 'priceChanged', oldCents: snapshot.priceCents, newCents: r.priceCents };
  return { status: 'ok', oldCents: snapshot.priceCents, newCents: r.priceCents };
}
