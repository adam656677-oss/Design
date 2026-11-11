import { buildCabinet, cutList, estimateSheets, costCabinet } from './custom.js';
import { buildJoinery } from './joinery.js';

// Fasteners that can be priced by count. Shelf-pin holes are holes, not fasteners, so they are not priced.
export const PRICEABLE_FASTENERS = ['backFasteners', 'pocketScrews', 'toeKickScrews', 'frameBrads', 'slideScrews'];

// prices: integer cents each, keyed by fastener name. A non-zero count with no valid price throws.
export function priceFasteners(fasteners, prices, { skip = [] } = {}) {
  const lines = [];
  let cents = 0;
  for (const name of PRICEABLE_FASTENERS) {
    const qty = fasteners[name] ?? 0;
    if (!qty || skip.includes(name)) continue;
    const eachCents = prices?.[name];
    if (!Number.isSafeInteger(eachCents) || eachCents < 0) throw new Error(`Missing fastener price for ${name}`);
    lines.push({ name, qty, eachCents, totalCents: qty * eachCents });
    cents += qty * eachCents;
  }
  return { lines, cents };
}

// All dimensions are inches. Keep the design cabinet separate from machining
// stock sizes so a second call cannot apply allowances twice to the design.
export function buildManufacturing(input, options = {}) {
  const cabinet = buildCabinet(input, options.construction ?? {});
  const joinery = buildJoinery(cabinet, options.joinery ?? {});
  const parts = cabinet.parts.map((p) => ({ ...p }));
  const applied = new Set();
  for (const a of joinery.adjustments) {
    if (!['length', 'width', 'thickness'].includes(a.dimension))
      throw new Error(`Unknown adjusted dimension: ${a.dimension}`);
    const matches = parts.filter((p) => p.name === a.part);
    if (matches.length !== 1) throw new Error(`Expected one part named ${a.part}`);
    const key = `${a.part}:${a.dimension}`;
    if (applied.has(key)) throw new Error(`Duplicate allowance: ${key}`);
    const p = matches[0];
    if (Math.abs(p[a.dimension] - a.from) > 1e-6)
      throw new Error(`Allowance source mismatch for ${key}`);
    if (!Number.isFinite(a.to) || a.to <= 0)
      throw new Error(`Invalid adjusted size for ${key}`);
    p[a.dimension] = a.to;
    applied.add(key);
  }
  const machiningCabinet = { ...cabinet, parts };
  const cost = options.prices ? costCabinet(machiningCabinet, options.prices, options.sheet) : null;
  // Fasteners are separate from the existing hardware bill. When the hardware bill already holds pocket screws
  // (face-frame), the stretcher pocket screws are not priced again.
  const skip = (cabinet.hardware?.pocketScrews ?? 0) > 0 ? ['pocketScrews'] : [];
  const fastenerCost = options.fastenerPrices ? priceFasteners(joinery.fasteners, options.fastenerPrices, { skip }) : null;
  const warnings = [...cabinet.warnings, ...joinery.warnings];
  if (fastenerCost && skip.length && (joinery.fasteners.pocketScrews ?? 0) > 0)
    warnings.push('Stretcher pocket screws are not priced because the hardware bill already holds pocket screws');
  return {
    cabinet,
    machiningCabinet,
    joinery,
    cutList: cutList(machiningCabinet),
    sheets: estimateSheets(machiningCabinet, options.sheet),
    cost,
    fasteners: { ...joinery.fasteners },
    fastenerCost,
    totalCents: cost && fastenerCost ? cost.cents + fastenerCost.cents : null,
    warnings,
  };
}
