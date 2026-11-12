// Catalog helpers for the UI: option lists, a starting configuration, grouping and search. Pure, no DOM.
import { configureProduct, findProduct } from '../src/catalog/catalog.js';

export function dimValues(spec) {
  if (Array.isArray(spec.values)) return [...spec.values];
  const n = Math.floor((spec.max - spec.min) / spec.step + 1e-9);
  return Array.from({ length: n + 1 }, (_, k) => spec.min + k * spec.step);
}

// First choice per option, width nearest 24 in; if a rule rejects that combination, try other first choices until one is valid.
export function defaultConfig(catalog, sku) {
  const prod = findProduct(catalog, sku);
  if (!prod) throw new Error(`Unknown sku ${sku}`);
  const widths = dimValues(prod.dims.width).sort((a, b) => Math.abs(a - 24) - Math.abs(b - 24) || a - b);
  const d = prod.defaults ?? {};                    // a product can say where a range starts (a base cabinet 34 1/2 high, not the smallest allowed)
  const cfg = { width: d.width ?? widths[0], height: d.height ?? dimValues(prod.dims.height)[0], depth: d.depth ?? dimValues(prod.dims.depth)[0], options: {} };
  for (const [g, vals] of Object.entries(prod.options ?? {})) cfg.options[g] = vals[0];
  if (configureProduct(catalog, sku, cfg).valid) return cfg;
  const groups = Object.entries(prod.options ?? {});
  const search = (i) => {
    if (i === groups.length) return configureProduct(catalog, sku, cfg).valid;
    for (const v of groups[i][1]) { cfg.options[groups[i][0]] = v; if (search(i + 1)) return true; }
    return false;
  };
  search(0);
  return cfg;
}

export function groupProducts(catalog, query = '') {
  const q = query.trim().toLowerCase();
  const groups = new Map();
  for (const p of catalog.products) {
    if (q && !p.sku.toLowerCase().includes(q) && !p.name.toLowerCase().includes(q)) continue;
    if (!groups.has(p.type)) groups.set(p.type, []);
    groups.get(p.type).push(p);
  }
  return [...groups].map(([type, products]) => ({ type, products }));
}

export const formatMoney = (cents, currency = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
