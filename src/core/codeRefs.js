// @ts-check
// Code-reference labels (IRC 2024) for model elements. Stores section numbers and short titles only,
// never code text. Status says how well a reference is backed: nothing here replaces the licensed code book.
export const CODE = 'IRC 2024';
export const STATUS = ['icc-source', 'secondary-source', 'conflicting-sources', 'user-supplied'];
const ref = (section, title, status, note = '') => ({ code: CODE, section, title, status, note });
const DEFAULTS = {
  window: [
    ref('R310.1', 'Emergency escape and rescue opening required', 'secondary-source', 'Basements, habitable attics, sleeping rooms'),
    ref('R310.2.1', 'Minimum opening area', 'icc-source', 'Area figure also seen on ICC site; other limits from secondary sources'),
    ref(
      'R308.4 / R324.4',
      'Safety glazing in hazardous locations',
      'conflicting-sources',
      'Sources disagree on 2024 numbering (R308 vs R324); check the code book',
    ),
  ],
  door: [
    ref('R311.2', 'Egress door', 'secondary-source', 'Applies to the required egress door only'),
    ref('R311.3', 'Floors and landings at exterior doors', 'secondary-source'),
    ref('R308.4.1 / R324.4.1', 'Glazing in doors', 'conflicting-sources', 'Numbering differs between sources'),
  ],
  countertop: [ref('E3901.4', 'Countertop and work surface receptacle outlets', 'icc-source', 'Section number and title seen on ICC site')],
};
export function createCodeRegistry() {
  return new Map(Object.entries(DEFAULTS).map(([k, v]) => [k, v.map((r) => ({ ...r }))]));
}
export function addReference(reg, kind, r) {
  if (!kind || typeof kind !== 'string') throw new Error('Element kind is required');
  if (!r || !r.section || !r.title) throw new Error('A reference needs a section and a title');
  const status = r.status ?? 'user-supplied';
  if (!STATUS.includes(status)) throw new Error(`Unknown status: ${status}`);
  reg.set(kind, [...(reg.get(kind) ?? []), ref(String(r.section), String(r.title), status, r.note ?? '')]);
}
export function labelElement(reg, el) {
  const own = (el.codeRefs ?? []).map((r) => ref(String(r.section), String(r.title), 'user-supplied', r.note ?? ''));
  const refs = [...(reg.get(el.kind) ?? []), ...own];
  return {
    id: el.id ?? null,
    kind: el.kind,
    refs,
    labels: refs.map((r) => `${r.code} ${r.section} - ${r.title}`),
    needsVerification: refs.some((r) => r.status !== 'icc-source'),
  };
}
export function labelAll(reg, elements) {
  const labeled = elements.map((e) => labelElement(reg, e));
  return { labeled, unlabeled: labeled.filter((l) => l.refs.length === 0).map((l) => l.id ?? l.kind) };
}
const need = (v, n) => {
  if (!(v >= 0)) throw new Error(`${n} is required (net clear size, not rough opening)`);
};
export function checkEgressWindow(o) {
  need(o.netWidth, 'netWidth');
  need(o.netHeight, 'netHeight');
  need(o.sill, 'sill');
  const area = (o.netWidth * o.netHeight) / 144,
    minArea = o.gradeFloor ? 5.0 : 5.7,
    failures = [];
  if (area < minArea) failures.push(`Net clear area ${area.toFixed(2)} sq ft is under ${minArea}`);
  if (o.netHeight < 24) failures.push('Net clear height is under 24"');
  if (o.netWidth < 20) failures.push('Net clear width is under 20"');
  if (o.sill > 44) failures.push('Sill is higher than 44"');
  return { pass: failures.length === 0, failures, area, basis: 'IRC 2024 R310 per secondary sources; verify against the code book' };
}
export function checkEgressDoor(o) {
  need(o.clearWidth, 'clearWidth');
  need(o.clearHeight, 'clearHeight');
  const failures = [];
  if (o.clearWidth < 32) failures.push('Clear width is under 32"');
  if (o.clearHeight < 78) failures.push('Clear height is under 78"');
  return { pass: failures.length === 0, failures, basis: 'IRC 2024 R311.2 per secondary sources; verify against the code book' };
}
