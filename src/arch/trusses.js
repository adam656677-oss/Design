// @ts-check
// Roof trusses for a gable roof: a truss at the end of the ridge and one every `spacing` inches along it, each spanning the building from eave to eave. Trusses are designed and sold by the maker, so this gives
// what you quote them from: the count, the span, the pitch, the overhang and where they stand. Hip, shed and valley roofs are not laid out (they need girders and jacks): such a roof keeps its rafters and
// says so. Pure; plan feet.
const r3 = (x) => Math.round(x * 1000) / 1000;
export const TRUSS_RULES = { maxSpan: 40, spacings: [16, 19.2, 24] };

export function planTrusses(roofPlan) {
  const roof = roofPlan?.roof;
  if (!roof || roof.framing !== 'trusses') return null;
  const out = { notes: [], problems: [], lines: [], count: 0 };
  if (!roofPlan.ok) return null;
  const ridges = roofPlan.lines.filter((l) => l.kind === 'ridge'),
    eaves = roofPlan.lines.filter((l) => l.kind === 'eave');
  if (roof.type !== 'gable' || ridges.length !== 1 || eaves.length !== 2 || roofPlan.lines.some((l) => l.kind === 'hip' || l.kind === 'valley')) {
    out.notes.push(
      'Trusses are laid out for a plain gable roof only: this roof keeps its rafters (a hip, shed or cross-gabled roof needs girder and jack trusses from the maker).',
    );
    out.rafters = true;
    return out;
  }
  const rd = ridges[0],
    dx = rd.b.x - rd.a.x,
    dy = rd.b.y - rd.a.y,
    L = Math.hypot(dx, dy),
    ux = dx / L,
    uy = dy / L,
    nx = -uy,
    ny = ux;
  const e0 = eaves[0],
    span = Math.abs((e0.a.x - rd.a.x) * nx + (e0.a.y - rd.a.y) * ny) * 2,
    sp = roof.spacing / 12,
    count = Math.floor(L / sp + 1e-9) + 1,
    half = span / 2;
  const slope = roof.pitch / 12,
    rise = (half - roof.overhang / 12) * slope + 0;
  for (let k = 0; k < count; k++) {
    const s = k * sp,
      c = { x: rd.a.x + ux * Math.min(s, L), y: rd.a.y + uy * Math.min(s, L) };
    out.lines.push({ a: { x: r3(c.x + nx * half), y: r3(c.y + ny * half) }, b: { x: r3(c.x - nx * half), y: r3(c.y - ny * half) } });
  }
  if (L - (count - 1) * sp > 1e-6) {
    const c = rd.b;
    out.lines.push({ a: { x: r3(c.x + nx * half), y: r3(c.y + ny * half) }, b: { x: r3(c.x - nx * half), y: r3(c.y - ny * half) } });
  }
  out.count = out.lines.length;
  out.span = r3(span - (2 * roof.overhang) / 12);
  out.overallSpan = r3(span);
  out.spacing = roof.spacing;
  out.rise = r3(rise);
  out.length = r3(L);
  out.ridgeHeight = r3(rd.a.z);
  if (out.span > TRUSS_RULES.maxSpan)
    out.problems.push(`The trusses span ${out.span} ft: over ${TRUSS_RULES.maxSpan} ft is a long clear span; the maker must design and confirm it`);
  if (!TRUSS_RULES.spacings.includes(roof.spacing))
    out.notes.push(`Trusses are usually spaced 16, 19.2 or 24 in; ${roof.spacing} in is what the roof says: ask the maker`);
  out.notes.push('Trusses are engineered by their maker from the span, pitch, loads and bearing: this list is what you quote from, not a design.');
  return out;
}
