// The architecture part of a project document: stairs, roofs, floor and ceiling framing, and the site (survey points, building pad). Stored as plain objects by id; `buildArch`
// turns them into what the interface and the sheets show (plans, quantities, problems). Pure. Each part has its own engine in this folder; this file keeps them together so the
// store, the file format and the sheets agree.
import { normalizeStair, planStair } from './stairs.js';
import { normalizeRoof, planRoof } from './roof.js';
import { normalizeFloor, layoutJoists } from './joists.js';
import { normalizeSite, buildSite } from './terrain.js';

export const ARCH_KINDS = { stairs: { normalize: normalizeStair, plan: planStair, label: 'Stair' }, roofs: { normalize: normalizeRoof, plan: planRoof, label: 'Roof' }, floors: { normalize: normalizeFloor, plan: layoutJoists, label: 'Framing' } };

export function normalizeArch(raw = {}) {
  const out = { site: normalizeSite(raw.site ?? {}) };
  for (const [kind, k] of Object.entries(ARCH_KINDS)) {
    out[kind] = {};
    for (const [id, item] of Object.entries(raw[kind] ?? {})) out[kind][id] = k.normalize({ ...item, id });
  }
  return out;
}

export function buildArch(arch) {
  const out = { problems: [], notes: [] };
  for (const [kind, k] of Object.entries(ARCH_KINDS)) {
    out[kind] = Object.values(arch[kind]).map((item) => k.plan(item));
    for (const p of out[kind]) { const name = (p.stair ?? p.roof ?? p.floor).name; out.problems.push(...p.problems.map((t) => `${name}: ${t}`)); }
  }
  out.site = buildSite(arch.site);
  if (arch.site.points.length || arch.site.pad) out.problems.push(...out.site.problems.map((t) => `Site: ${t}`));     // an empty site is not a problem
  return out;
}
