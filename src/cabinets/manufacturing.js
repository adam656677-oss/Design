import { buildCabinet, cutList, estimateSheets, costCabinet } from './custom.js';
import { buildJoinery } from './joinery.js';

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
  return {
    cabinet,
    machiningCabinet,
    joinery,
    cutList: cutList(machiningCabinet),
    sheets: estimateSheets(machiningCabinet, options.sheet),
    cost: options.prices ? costCabinet(machiningCabinet, options.prices, options.sheet) : null,
    // Fasteners are separate from the existing hardware bill; they are not
    // automatically priced or added, avoiding duplicate frame pocket screws.
    fasteners: { ...joinery.fasteners },
    warnings: [...cabinet.warnings, ...joinery.warnings],
  };
}
