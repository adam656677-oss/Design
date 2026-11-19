// Cabinet runs along one wall. All dimensions in inches; u = distance from the run's left end.
import { configureProduct, findProduct, resolveSink } from '../catalog/catalog.js';
import { feetToInches } from '../core/scale.js';

export const DEFAULT_WALL_MOUNT = 54;
const EPS = 1e-9;
const FLOOR_TYPES = ['base', 'tall', 'corner', 'vanity', 'filler', 'panel'];

// Whether a product stands on the floor or hangs on the wall: its own `mount` if the catalog says so, otherwise by type.
export const productBottom = (prod, mountHeight = DEFAULT_WALL_MOUNT) =>
  (prod.mount ?? (FLOOR_TYPES.includes(prod.type) ? 'floor' : 'wall')) === 'floor' ? 0 : mountHeight;

export const createRun = (id, wallId, lengthIn) => {
  if (!(lengthIn > 0)) throw new Error('Run length must be positive');
  return { id, wallId, lengthIn, items: [], nextId: 1 };
};

// Wall-opening (feet, from openings.js) -> inch rectangle for collision checks.
export const openingToInches = (o) => ({
  id: o.id,
  u: feetToInches(o.offset),
  width: feetToInches(o.width),
  bottom: feetToInches(o.sill),
  top: feetToInches(o.sill + o.height),
});

const overlap = (a, b) => a.u < b.u + b.width - EPS && b.u < a.u + a.width - EPS && a.bottom < b.top - EPS && b.bottom < a.top - EPS;

function checkFit(run, cand, openings, ignoreId) {
  if (cand.u < -EPS || cand.u + cand.width > run.lengthIn + EPS) throw new Error(`${cand.sku} does not fit within the ${run.lengthIn}" run`);
  for (const o of run.items) if (o.id !== ignoreId && overlap(cand, o)) throw new Error(`${cand.sku} overlaps ${o.sku} (${o.id})`);
  for (const op of openings) if (overlap(cand, op)) throw new Error(`${cand.sku} collides with opening ${op.id ?? ''}`.trim());
}

export function placeCabinet(run, catalog, sku, selection, { u, mountHeight = DEFAULT_WALL_MOUNT, openings = [], mount } = {}) {
  const r = configureProduct(catalog, sku, selection);
  if (!r.valid) throw new Error(r.problems.join('; '));
  const prod = findProduct(catalog, sku);
  const bottom = mount ? (mount === 'floor' ? 0 : mountHeight) : productBottom(prod, mountHeight);
  const start = u ?? run.items.filter((i) => (i.bottom === 0) === (bottom === 0)).reduce((m, i) => Math.max(m, i.u + i.width), 0);
  const item = {
    id: `${run.id}-${run.nextId}`,
    sku,
    type: prod.type,
    u: start,
    width: selection.width,
    bottom,
    top: bottom + selection.height,
    depth: selection.depth,
    snapshot: r.snapshot,
    priceCents: r.priceCents,
    warnings: r.warnings,
    ...(prod.corner ? { corner: { ...prod.corner } } : {}),
    ...(prod.sink ? { sink: resolveSink(prod, selection.width) } : {}),
    ...(prod.design ? { design: structuredClone(prod.design) } : {}),
    ...(prod.appliance ? { appliance: structuredClone(prod.appliance) } : {}),
    ...(prod.install ? { install: { ...prod.install } } : {}),
    ...(r.snapshot.code ? { code: r.snapshot.code } : {}),
  };
  checkFit(run, item, openings);
  return { ...run, nextId: run.nextId + 1, items: [...run.items, item].sort((a, b) => a.u - b.u || a.bottom - b.bottom) };
}

// Hang a wall cabinet at a new height above the floor (inches to its bottom edge). Floor cabinets stay on the floor.
export const MIN_MOUNT = 12;
export function mountCabinet(run, id, bottom, openings = []) {
  const it = run.items.find((i) => i.id === id);
  if (!it) throw new Error(`No cabinet ${id}`);
  if (!(it.bottom > 0)) throw new Error('Only wall cabinets can be hung at another height');
  if (!Number.isFinite(bottom) || bottom < MIN_MOUNT) throw new Error(`A wall cabinet must hang at least ${MIN_MOUNT} in above the floor`);
  const cand = { ...it, bottom, top: bottom + (it.top - it.bottom) };
  checkFit(run, cand, openings, id);
  return { ...run, items: run.items.map((i) => (i.id === id ? cand : i)).sort((a, b) => a.u - b.u || a.bottom - b.bottom) };
}

// Record the size of the appliance that will go in a cabinet's cut-out ({ width, height } in inches), or null to forget it.
export function setApplianceSize(run, id, size) {
  const it = run.items.find((i) => i.id === id);
  if (!it) throw new Error(`No cabinet ${id}`);
  if (!it.appliance) throw new Error('This cabinet has no appliance cut-out');
  if (size !== null && !(size && Number.isFinite(size.width) && size.width > 0 && Number.isFinite(size.height) && size.height > 0))
    throw new Error('Appliance width and height must be positive numbers');
  const next = { ...it };
  if (size) next.applianceSize = { width: size.width, height: size.height };
  else delete next.applianceSize;
  return { ...run, items: run.items.map((i) => (i.id === id ? next : i)) };
}

export function removeCabinet(run, id) {
  if (!run.items.some((i) => i.id === id)) throw new Error(`No cabinet ${id}`);
  return { ...run, items: run.items.filter((i) => i.id !== id) };
}

export function moveCabinet(run, id, newU, openings = []) {
  const it = run.items.find((i) => i.id === id);
  if (!it) throw new Error(`No cabinet ${id}`);
  const cand = { ...it, u: newU };
  checkFit(run, cand, openings, id);
  return { ...run, items: run.items.map((i) => (i.id === id ? cand : i)).sort((a, b) => a.u - b.u || a.bottom - b.bottom) };
}

// Change a cabinet's width, height and/or depth (those not given stay). A wall cabinet keeps its bottom and moves its top.
export function reshapeCabinet(run, catalog, id, dims, openings = []) {
  const it = run.items.find((i) => i.id === id);
  if (!it) throw new Error(`No cabinet ${id}`);
  const s = it.snapshot,
    width = dims.width ?? it.width,
    height = dims.height ?? s.height,
    depth = dims.depth ?? s.depth;
  const r = configureProduct(catalog, it.sku, { width, height, depth, options: s.options });
  if (!r.valid) throw new Error(r.problems.join('; '));
  const prod = findProduct(catalog, it.sku);
  const cand = {
    ...it,
    ...(prod?.sink ? { sink: resolveSink(prod, width) } : {}),
    width,
    top: it.bottom + height,
    depth,
    snapshot: r.snapshot,
    priceCents: r.priceCents,
    warnings: r.warnings,
    ...(r.snapshot.code ? { code: r.snapshot.code } : {}),
  };
  checkFit(run, cand, openings, id);
  return { ...run, items: run.items.map((i) => (i.id === id ? cand : i)) };
}
export const resizeCabinet = (run, catalog, id, newWidth, openings = []) => reshapeCabinet(run, catalog, id, { width: newWidth }, openings);

export function packLeft(run) {
  const next = [];
  for (const floor of [true, false]) {
    let cursor = 0;
    for (const it of run.items.filter((i) => (i.bottom === 0) === floor).sort((a, b) => a.u - b.u)) {
      next.push({ ...it, u: cursor });
      cursor += it.width;
    }
  }
  return { ...run, items: next.sort((a, b) => a.u - b.u || a.bottom - b.bottom) };
}

export function analyzeGaps(run, { maxFiller = 3, minFiller = 0.75 } = {}) {
  const gaps = [];
  for (const [layer, floor] of [
    ['floor', true],
    ['wall', false],
  ]) {
    const items = run.items.filter((i) => (i.bottom === 0) === floor).sort((a, b) => a.u - b.u);
    let cursor = 0;
    const emit = (end) => {
      const width = end - cursor;
      if (width > EPS) gaps.push({ layer, u: cursor, width, status: width < minFiller ? 'tooSmall' : width <= maxFiller ? 'filler' : 'open' });
    };
    for (const it of items) {
      emit(it.u);
      cursor = it.u + it.width;
    }
    emit(run.lengthIn);
  }
  return gaps;
}

export function bestFit(catalog, sku, gap, { maxFiller = 3, maxCount = 4 } = {}) {
  const prod = findProduct(catalog, sku);
  if (!prod) throw new Error(`unknown sku ${sku}`);
  const spec = prod.dims.width;
  const widths = Array.isArray(spec.values)
    ? [...spec.values]
    : Array.from({ length: Math.floor((spec.max - spec.min) / spec.step + 1e-9) + 1 }, (_, k) => spec.min + k * spec.step);
  widths.sort((a, b) => a - b);
  let best = null;
  const walk = (start, picks, sum) => {
    if (picks.length) {
      const filler = gap - sum;
      if (filler >= -EPS && filler <= maxFiller + EPS) {
        const spread = Math.max(...picks) - Math.min(...picks);
        const cand = { widths: [...picks], filler: Math.max(0, filler), count: picks.length, spread };
        if (
          !best ||
          cand.count < best.count ||
          (cand.count === best.count && (cand.filler < best.filler - EPS || (Math.abs(cand.filler - best.filler) < EPS && cand.spread < best.spread)))
        )
          best = cand;
      }
    }
    if (picks.length === maxCount) return;
    for (let i = start; i < widths.length; i++) {
      if (sum + widths[i] > gap + EPS) break;
      picks.push(widths[i]);
      walk(i, picks, sum + widths[i]);
      picks.pop();
    }
  };
  walk(0, [], 0);
  return best;
}

export function bomLines(runs) {
  const map = new Map();
  for (const run of runs)
    for (const it of run.items) {
      const s = it.snapshot,
        key = JSON.stringify([it.sku, s.width, s.height, s.depth, s.options, s.revision]);
      const line = map.get(key) ?? {
        sku: it.code ?? it.sku,
        name: s.name,
        width: s.width,
        height: s.height,
        depth: s.depth,
        options: s.options,
        revision: s.revision,
        qty: 0,
        unitCents: it.priceCents,
        totalCents: 0,
      };
      line.qty += 1;
      line.totalCents += it.priceCents;
      map.set(key, line);
    }
  return [...map.values()].sort((a, b) => a.sku.localeCompare(b.sku) || a.width - b.width);
}

export function quote(runs, { markupBp = 0 } = {}) {
  const lines = bomLines(runs);
  const subtotalCents = lines.reduce((s, l) => s + l.totalCents, 0);
  const totalCents = Math.round((subtotalCents * (10000 + markupBp)) / 10000);
  return { lines, subtotalCents, markupCents: totalCents - subtotalCents, totalCents };
}
