// Puts two catalogs side by side so one project can use both (a vendor's cabinets and the shop's own). The result is an ordinary catalog:
// every product of both, option groups merged. Each product keeps where it came from in `source`, and configureProduct copies that into the
// snapshot of a placed cabinet, so later code (the cut list asks "was this made in the shop?") still tells them apart.
// Prices: the first catalog's. A product with no price (priced: false, baseCents 0) stays at 0.
import { validateCatalog } from './catalog.js';

export function composeCatalogs(main, extra, { id, name } = {}) {
  for (const [tag, cat] of [
    ['first', main],
    ['second', extra],
  ]) {
    const problems = validateCatalog(cat);
    if (problems.length) throw new Error(`The ${tag} catalog is not valid:\n- ${problems.join('\n- ')}`);
  }
  const clash = extra.products.filter((p) => main.products.some((q) => q.sku === p.sku)).map((p) => p.sku);
  if (clash.length) throw new Error(`Both catalogs have these SKUs: ${clash.join(', ')}`);
  // an option group both catalogs use (say "drawers") is the union of their values; a product only offers the values it lists. The same value
  // defined two ways is a clash.
  const options = {};
  for (const cat of [main, extra])
    for (const [group, values] of Object.entries(cat.options)) {
      options[group] ??= {};
      for (const [value, def] of Object.entries(values)) {
        if (value in options[group] && JSON.stringify(options[group][value]) !== JSON.stringify(def))
          throw new Error(`Both catalogs define option "${group}" value "${value}" differently`);
        options[group][value] = def;
      }
    }
  const source = (cat) => ({ vendor: cat.vendor.id, collection: cat.collection, revision: cat.revision, pricedOn: cat.effective });
  const tag = (cat) => cat.products.map((p) => ({ ...p, source: p.source ?? source(cat) }));
  const out = {
    format: main.format,
    formatVersion: main.formatVersion,
    vendor: { id: id ?? `${main.vendor.id}+${extra.vendor.id}`, name: name ?? `${main.vendor.name} + ${extra.vendor.name}` },
    collection: `${main.collection} + ${extra.collection}`,
    revision: main.revision,
    effective: main.effective,
    currency: main.currency,
    options,
    products: [...tag(main), ...tag(extra)],
  };
  if (main.priced !== undefined) out.priced = main.priced;
  const note = [main.note, extra.note].filter(Boolean).join(' ');
  if (note) out.note = note;
  return out;
}
