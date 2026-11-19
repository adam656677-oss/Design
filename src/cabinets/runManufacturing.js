// @ts-check
import { buildManufacturing } from './manufacturing.js';

// Run dimensions and construction inputs are inches. Construction depth is
// explicit: it is not assumed to equal the catalog envelope's overall depth.
export function buildRunManufacturing(run, inputs, options = {}) {
  if (!run || !Array.isArray(run.items)) throw new Error('Expected a run with items');
  if (!inputs || typeof inputs !== 'object') throw new Error('Expected construction inputs keyed by item ID');
  const seen = new Set(),
    cabinets = [],
    grouped = new Map();
  for (const item of run.items) {
    if (typeof item.id !== 'string' || !item.id || seen.has(item.id)) throw new Error('Run item IDs must be unique non-empty strings');
    seen.add(item.id);
    if (!Object.hasOwn(inputs, item.id)) throw new Error(`Missing construction input for ${item.id}`);
    const input = inputs[item.id];
    if (!input || typeof input !== 'object') throw new Error(`Invalid construction input for ${item.id}`);
    const height = item.top - item.bottom;
    if (![item.width, item.depth, item.bottom, item.top].every(Number.isFinite) || item.width <= 0 || item.depth <= 0 || height <= 0 || item.bottom < 0)
      throw new Error(`Invalid run dimensions for ${item.id}`);
    if (!Number.isFinite(input.height) || !Number.isFinite(input.depth) || !Number.isFinite(input.width))
      throw new Error(`Explicit width, height and carcass depth required for ${item.id}`);
    if (Math.abs(input.width - item.width) > 1e-6 || Math.abs(input.height - height) > 1e-6 || input.depth <= 0 || input.depth > item.depth + 1e-6)
      throw new Error(`Construction dimensions do not fit run item ${item.id}`);
    if (input.type !== item.type) throw new Error(`Construction type mismatch for ${item.id}`);
    const result = buildManufacturing(input, options);
    cabinets.push({ itemId: item.id, sku: item.sku ?? null, ...result });
    for (const p of result.cutList) {
      const key = JSON.stringify([p.name, p.length, p.width, p.thickness, p.material, p.grain]);
      let row = grouped.get(key);
      if (!row) {
        row = { ...p, qty: 0, sources: [] };
        grouped.set(key, row);
      }
      row.qty += p.qty;
      row.sources.push({ itemId: item.id, qty: p.qty });
    }
  }
  for (const id of Object.keys(inputs)) if (!seen.has(id)) throw new Error(`Construction input has no run item: ${id}`);
  return {
    runId: run.id ?? null,
    cabinets,
    cutList: [...grouped.values()],
    warnings: cabinets.flatMap((c) => c.warnings.map((message) => ({ itemId: c.itemId, message }))),
  };
}
