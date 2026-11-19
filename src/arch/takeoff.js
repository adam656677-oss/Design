// @ts-check
// A material takeoff for the whole house: every quantity the engines already work out (framing lumber, sheathing and drywall sheets, concrete, roofing, trim, decks, stairs, railings, doors and windows)
// gathered into one list, with the finishes on the walls and floors measured from the walls and rooms. QUANTITIES ONLY: there is no price book, so take the list to your supplier's prices. Waste factors are
// the ones the engines state (10 percent on roofing, 15 percent on lumber for furniture); other items are net. Areas are net of openings. Pure: the derived view in, rows out.
import { wallTypeById, exteriorSides } from './wallTypes.js';
import { materialById } from '../core/materials.js';

const r2 = (x) => Math.round(x * 100) / 100;
export function buildTakeoff(view, { wallTypes = view.arch?.wallTypes ?? {} } = {}) {
  const A = view.arch ?? {},
    sections = [],
    add = (title, rows) => {
      const rs = rows.filter((x) => x && x.qty > 0).map((x) => ({ ...x, qty: r2(x.qty) }));
      if (rs.length) sections.push({ title, rows: rs });
    };
  const R = (item, qty, unit, note = '') => ({ item, qty, unit, note }),
    walls = Object.values(view.project?.walls ?? {}),
    openings = Object.values(view.project?.openings ?? {});

  // walls: framing from the wall framing engine, finishes measured here
  const wf = A.wallFraming;
  if (wf)
    add('Wall framing', [
      ...wf.lumber.map((l) => R(`${l.size} x ${l.stock} ft`, l.count, 'pieces', `${l.boardFeet} board ft`)),
      R('Wall sheathing, 4 x 8 sheets', wf.totals.sheathingSheets, 'sheets'),
      R('Drywall, 4 x 8 sheets', wf.totals.drywallSheets, 'sheets', 'both faces of every wall'),
    ]);
  const sides = exteriorSides(walls, view.rooms ?? []),
    outer = new Map(),
    inner = new Map();
  let extArea = 0,
    plain = 0;
  for (const w of walls) {
    const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
      open = openings.filter((o) => o.wallId === w.id).reduce((a, o) => a + o.width * o.height, 0),
      area = Math.max(0, L * (w.height ?? 8) - open),
      type = wallTypeById(wallTypes, w.type);
    if (!type) {
      plain += area;
      continue;
    }
    const isExt = !!sides.get(w.id);
    if (isExt) extArea += area;
    for (const l of type.layers) {
      if (l.role === 'outer') outer.set(l.name, (outer.get(l.name) ?? 0) + area);
      else if (l.role === 'inner') inner.set(l.name, (inner.get(l.name) ?? 0) + area);
    }
  }
  add('Wall finishes (net of openings)', [
    ...[...outer].map(([n, a]) => R(`Outside: ${n}`, a, 'sq ft')),
    ...[...inner].map(([n, a]) => R(`Inside: ${n}`, a, 'sq ft')),
    R('Insulation in the outside walls', extArea, 'sq ft', 'the stud cavity'),
    R('Walls with no type (plain walls), one face', plain, 'sq ft'),
  ]);
  // floors
  const fin = new Map();
  for (const r of view.rooms ?? []) if (r.props?.floor) fin.set(r.props.floor, (fin.get(r.props.floor) ?? 0) + r.area);
  add(
    'Floor finishes',
    [...fin].map(([id, a]) => R(materialById(id)?.name ?? id, a, 'sq ft')),
  );
  add(
    'Floor framing',
    (A.floors ?? []).flatMap((f) => (f.lumber ?? []).map((l) => R(`${f.floor.name}: ${l.size} x ${l.stock} ft`, l.count, 'pieces', `${l.boardFeet} board ft`))),
  );
  // foundation and site
  const fq = A.foundation?.quantities;
  if (fq)
    add('Foundation', [
      R('Concrete, footings', fq.footingYards, 'cu yd'),
      R('Concrete, stem walls', fq.stemYards, 'cu yd'),
      R('Concrete, slab', fq.slabYards, 'cu yd'),
      R('Rebar', fq.rebarFeet, 'ft'),
      R('Anchor bolts', fq.anchorBolts, 'each'),
      R('Sill plate', fq.sillPlateFeet, 'ft'),
      R('Drain tile', fq.drainTileFeet, 'ft'),
      R('Gravel', fq.gravelYards, 'cu yd'),
      R('Damp-proofing', fq.dampproofSqft, 'sq ft'),
      R('Excavation', fq.excavationYards, 'cu yd'),
    ]);
  add(
    'Retaining walls',
    (A.retainingWalls ?? [])
      .filter((p) => p.quantities)
      .flatMap((p) => [
        R(`${p.wall.name}: concrete`, p.quantities.totalYards, 'cu yd'),
        R(`${p.wall.name}: drain tile`, p.quantities.drainFeet, 'ft'),
        R(`${p.wall.name}: gravel`, p.quantities.gravelYards, 'cu yd'),
        R(`${p.wall.name}: rebar`, p.quantities.rebarFeet, 'ft'),
      ]),
  );
  // roof
  add(
    'Roofing',
    (A.roofs ?? [])
      .filter((p) => p.quantities)
      .flatMap((p) => [
        R(`${p.roof.name}: roofing with waste`, p.quantities.squaresWithWaste, 'squares'),
        R(`${p.roof.name}: ridge`, p.quantities.ridgeLength, 'ft'),
        R(`${p.roof.name}: hips`, p.quantities.hipLength, 'ft'),
        R(`${p.roof.name}: valleys`, p.quantities.valleyLength, 'ft'),
        R(`${p.roof.name}: eaves (drip edge)`, p.quantities.eaveLength, 'ft'),
        R(`${p.roof.name}: rakes`, p.quantities.rakeLength, 'ft'),
        ...(p.trusses
          ? [R(`${p.roof.name}: trusses`, p.trusses.count, 'each', `${p.trusses.span} ft span, ${p.roof.pitch}:12`)]
          : [R(`${p.roof.name}: rafters (${p.roof.rafterSize})`, p.quantities.rafters, 'pieces', `${p.quantities.rafterFeet} ft in all`)]),
        ...(p.trim?.quantities
          ? [
              R(`${p.roof.name}: fascia`, p.trim.quantities.fasciaFeet, 'ft'),
              R(`${p.roof.name}: soffit`, p.trim.quantities.soffitArea, 'sq ft'),
              R(`${p.roof.name}: gutters`, p.trim.quantities.gutterFeet, 'ft'),
              R(`${p.roof.name}: downspouts`, p.trim.quantities.downspouts, 'each', `${p.trim.quantities.downspoutFeet} ft`),
            ]
          : []),
      ]),
  );
  // decks, stairs, railings
  add(
    'Decks and porches',
    (A.decks ?? [])
      .filter((p) => p.totals)
      .flatMap((p) => [
        ...p.lumber.map((l) => R(`${p.deck.name}: ${l.size} x ${l.stock} ft`, l.count, 'pieces', `${l.boardFeet} board ft`)),
        R(`${p.deck.name}: decking`, p.totals.boardFeet, 'board ft'),
        R(`${p.deck.name}: railing`, p.totals.railFeet, 'ft', `${p.totals.balusters} balusters, ${p.totals.railPosts} posts`),
        R(`${p.deck.name}: footings`, p.totals.footingYards, 'cu yd'),
        R(`${p.deck.name}: joist hangers`, p.totals.hangers, 'each'),
        R(`${p.deck.name}: ledger bolts`, p.totals.ledgerBolts, 'each'),
      ]),
  );
  add(
    'Stairs',
    (A.stairs ?? []).flatMap((p) => [
      R(`${p.stair.name}: stringers`, p.lumber.stringers, 'each', `${p.lumber.stringerLength} in long`),
      R(`${p.stair.name}: treads`, p.lumber.treads, 'each'),
      R(`${p.stair.name}: risers`, p.lumber.risers, 'each'),
    ]),
  );
  add(
    'Railings and guards',
    (A.railings ?? [])
      .filter((p) => p.quantities)
      .flatMap((p) => [
        R(`${p.railing.name}: rail`, p.quantities.railFeet, 'ft'),
        R(`${p.railing.name}: posts`, p.quantities.posts, 'each'),
        R(`${p.railing.name}: balusters`, p.quantities.balusters, 'each'),
      ]),
  );
  // doors and windows
  add(
    'Doors and windows',
    (view.openings?.rows ?? []).map((r) => R(`${r.mark}: ${r.name}`, r.qty, 'each', r.size)),
  );
  return { sections, rows: sections.flatMap((s) => s.rows.map((r) => ({ section: s.title, ...r }))) };
}
const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
export const takeoffCsv = (t) =>
  ['Section,Item,Quantity,Unit,Note', ...t.rows.map((r) => [q(r.section), q(r.item), r.qty, q(r.unit), q(r.note)].join(','))].join('\r\n');
