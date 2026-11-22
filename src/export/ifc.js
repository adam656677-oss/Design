// IFC export: the building as an IFC4 file (STEP physical file, .ifc) that other BIM and CAD programs open. It carries the project, site, building and its storeys (levels); walls with their
// thickness and height; doors and windows cut into their walls (a void, and the door or window filling it); a floor slab for every room; the roof faces; and every cabinet as a furnishing
// element with its size and position. Geometry is simple extrusions and one faceted surface model per roof, not parametric: the aim is that the building arrives in the right place at the
// right size, with names, levels and openings, not that every detail of the 3D view comes through. Stairs, decks, dormers, chimneys, framing and foundations are not written (they are in
// the GLB export). Units are metres (IFC's own), so a feet-and-inches project is converted here. Ids are deterministic: the same project writes the same file.
// Pure: a derived view in, text out.
import { inchesToFeet } from '../core/scale.js';
import { stackLevels } from '../arch/levels.js';
import { wallTypeById } from '../arch/wallTypes.js';

const FT = 0.3048; // metres in a foot (exact)
const GUID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
// a 22 character IFC GlobalId from a key: four 32 bit hashes make 128 bits
export function ifcGuid(key) {
  const hs = [0x811c9dc5, 0x01000193, 0x9e3779b1, 0x85ebca6b].map((seed, k) => {
    let h = seed ^ (k * 0x27d4eb2f);
    for (let i = 0; i < key.length; i++) {
      h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
      h ^= h >>> 13;
    }
    return h >>> 0;
  });
  let bits = '';
  for (const h of hs) bits += h.toString(2).padStart(32, '0');
  let out = GUID_CHARS[parseInt(bits.slice(0, 2), 2)];
  for (let i = 2; i < 128; i += 6) out += GUID_CHARS[parseInt(bits.slice(i, i + 6), 2)];
  return out;
}
const num = (x) => {
  const v = Math.round(x * 1e6) / 1e6,
    s = String(Object.is(v, -0) ? 0 : v);
  return /[.eE]/.test(s) ? s : `${s}.`;
};
export const stepString = (s) =>
  `'${String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "''")
    .replace(/[^\x20-\x7e]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`)}'`;
const list = (a) => `(${a.join(',')})`;

export function exportIfc(view, { name = 'Project', author = '', levels: levelsIn } = {}) {
  const project = view.project ?? {},
    stack = stackLevels(levelsIn ?? project.levels ?? []),
    levels = stack.length ? stack : [{ id: undefined, name: 'Level 1', elevation: 0, height: 8, floorThickness: 0.5 }];
  const lines = [],
    notes = [];
  let n = 0;
  const add = (body) => {
    n += 1;
    lines.push(`#${n}=${body};`);
    return `#${n}`;
  };
  const pt = (x, y, z) => add(`IFCCARTESIANPOINT(${list([num(x), num(y), ...(z === undefined ? [] : [num(z)])])})`),
    dir = (x, y, z) => add(`IFCDIRECTION(${list([num(x), num(y), ...(z === undefined ? [] : [num(z)])])})`);
  const axis3 = (o = [0, 0, 0], z = [0, 0, 1], x = [1, 0, 0]) => add(`IFCAXIS2PLACEMENT3D(${pt(...o)},${dir(...z)},${dir(...x)})`),
    axis2 = (o = [0, 0], x = [1, 0]) => add(`IFCAXIS2PLACEMENT2D(${pt(...o)},${dir(...x)})`);
  const place = (rel, parent = null) => add(`IFCLOCALPLACEMENT(${parent ?? '$'},${rel})`);
  const guid = (key) => `'${ifcGuid(key)}'`;

  // units, context, project
  const lenU = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'),
    areaU = add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    volU = add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
    angU = add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)');
  const units = add(`IFCUNITASSIGNMENT(${list([lenU, areaU, volU, angU])})`),
    world = axis3(),
    ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${world},$)`);
  const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const proj = add(`IFCPROJECT(${guid('project')},$,${stepString(name)},$,$,$,$,${list([ctx])},${units})`);
  const sitePl = place(world),
    site = add(`IFCSITE(${guid('site')},$,'Site',$,$,${sitePl},$,$,.ELEMENT.,$,$,$,$,$)`),
    bldPl = place(axis3(), sitePl),
    bld = add(`IFCBUILDING(${guid('building')},$,${stepString(name)},$,$,${bldPl},$,$,.ELEMENT.,$,$,$)`);
  const storeys = levels.map((lv, i) => {
    const pl = place(axis3([0, 0, lv.elevation * FT]), bldPl);
    return {
      lv,
      pl,
      ref: add(`IFCBUILDINGSTOREY(${guid(`storey${i}`)},$,${stepString(lv.name)},$,$,${pl},$,$,.ELEMENT.,${num(lv.elevation * FT)})`),
      items: [],
    };
  });
  add(`IFCRELAGGREGATES(${guid('agg-site')},$,$,$,${proj},${list([site])})`);
  add(`IFCRELAGGREGATES(${guid('agg-bld')},$,$,$,${site},${list([bld])})`);
  add(`IFCRELAGGREGATES(${guid('agg-storeys')},$,$,$,${bld},${list(storeys.map((s) => s.ref))})`);
  const storeyOf = (id) => storeys.find((s) => s.lv.id === id) ?? storeys[0];
  const solid = (profile, depth, at = axis3()) => add(`IFCEXTRUDEDAREASOLID(${profile},${at},${dir(0, 0, 1)},${num(depth)})`);
  const shape = (items, type = 'SweptSolid') =>
    add(`IFCPRODUCTDEFINITIONSHAPE($,$,${list([add(`IFCSHAPEREPRESENTATION(${body},'Body','${type}',${list(items)})`)])})`);
  const rect = (w, d, cx, cy = 0) => add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${axis2([cx, cy])},${num(w)},${num(d)})`);
  const counts = { walls: 0, doors: 0, windows: 0, slabs: 0, roofs: 0, cabinets: 0, furniture: 0, layerSets: 0 };

  // walls, with their doors and windows
  const wallRef = new Map(),
    ops = Object.values(project.openings ?? {});
  for (const w of Object.values(project.walls ?? {})) {
    const st = storeyOf(w.level),
      dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y,
      L = Math.hypot(dx, dy);
    if (L < 1e-9) continue;
    const ux = dx / L,
      uy = dy / L,
      wp = place(axis3([w.start.x * FT, w.start.y * FT, 0], [0, 0, 1], [ux, uy, 0]), st.pl),
      h = w.height ?? st.lv.height;
    const ref = add(
      `IFCWALL(${guid(`wall-${w.id}`)},$,${stepString(`Wall ${w.id}`)},$,$,${wp},${shape([solid(rect(L * FT, w.thickness * FT, (L * FT) / 2), h * FT)])},$,.STANDARD.)`,
    );
    wallRef.set(w.id, { ref, wp, L, w, st });
    st.items.push(ref);
    counts.walls += 1;
  }
  // wall types: each type's layers as a material layer set, from the outside face in, centred on the wall line (the walls are drawn on it)
  const byType = new Map();
  for (const { ref, w } of wallRef.values()) if (w.type) byType.set(w.type, [...(byType.get(w.type) ?? []), ref]);
  const mats = new Map(),
    matRef = (nm) => mats.get(nm) ?? (mats.set(nm, add(`IFCMATERIAL(${stepString(nm)},$,$)`)), mats.get(nm));
  for (const [typeId, refs] of byType) {
    const t = wallTypeById(view.arch?.wallTypes ?? {}, typeId);
    if (!t?.layers?.length) continue;
    const layers = t.layers.map((l) => add(`IFCMATERIALLAYER(${matRef(l.name)},${num(inchesToFeet(l.thickness) * FT)},$,${stepString(l.name)},$,$,$)`)),
      total = t.layers.reduce((a, l) => a + l.thickness, 0),
      set = add(`IFCMATERIALLAYERSET(${list(layers)},${stepString(t.label ?? typeId)},$)`),
      usage = add(`IFCMATERIALLAYERSETUSAGE(${set},.AXIS2.,.POSITIVE.,${num((-inchesToFeet(total) / 2) * FT)},$)`);
    add(`IFCRELASSOCIATESMATERIAL(${guid(`mat-${typeId}`)},$,$,$,${list(refs)},${usage})`);
    counts.layerSets += 1;
  }
  for (const op of ops) {
    const wr = wallRef.get(op.wallId);
    if (!wr) continue;
    const t = wr.w.thickness,
      sill = op.sill ?? 0,
      kind = op.kind === 'door' ? 'DOOR' : 'WINDOW';
    const at = axis3([op.offset * FT, 0, sill * FT]),
      vp = place(at, wr.wp),
      fp = place(axis3([op.offset * FT, 0, sill * FT]), wr.wp);
    const opening = add(
      `IFCOPENINGELEMENT(${guid(`open-${op.id}`)},$,${stepString(`Opening ${op.id}`)},$,$,${vp},${shape([solid(rect(op.width * FT, (t + 0.2) * FT, (op.width * FT) / 2), op.height * FT)])},$,.OPENING.)`,
    );
    add(`IFCRELVOIDSELEMENT(${guid(`void-${op.id}`)},$,$,$,${wr.ref},${opening})`);
    const fill = add(
      `IFC${kind}(${guid(`fill-${op.id}`)},$,${stepString(`${kind === 'DOOR' ? 'Door' : 'Window'} ${op.id}${op.type ? ` (${op.type})` : ''}`)},$,$,${fp},${shape([solid(rect(op.width * FT, Math.min(t, 0.2) * FT, (op.width * FT) / 2), op.height * FT)])},$,${num(op.height * FT)},${num(op.width * FT)},$,$,$)`,
    );
    add(`IFCRELFILLSELEMENT(${guid(`fills-${op.id}`)},$,$,$,${opening},${fill})`);
    wr.st.items.push(fill);
    counts[kind === 'DOOR' ? 'doors' : 'windows'] += 1;
  }

  // a floor slab for every room, down from the level's floor
  for (const [i, room] of (view.rooms ?? []).entries()) {
    const poly = room.polygon ?? [];
    if (poly.length < 3) continue;
    const st = storeyOf(room.levelId),
      th = st.lv.floorThickness ?? 0.5;
    const profile = add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE(${list([...poly, poly[0]].map((p) => pt(p.x * FT, p.y * FT)))})`)})`);
    const slab = add(
      `IFCSLAB(${guid(`slab-${i}`)},$,${stepString(`Floor ${i + 1}`)},$,$,${place(axis3([0, 0, -th * FT]), st.pl)},${shape([solid(profile, th * FT)])},$,.FLOOR.)`,
    );
    st.items.push(slab);
    counts.slabs += 1;
  }

  // roofs: each face a polygon of one faceted surface model, at its own level
  for (const p of view.arch?.roofs ?? []) {
    if (!p.faces?.length) continue;
    const st = storeyOf(p.roof.levelId),
      up = st.lv.elevation;
    const faces = p.faces
      .filter((f) => f.poly3.length >= 3)
      .map((f) =>
        add(`IFCFACE(${list([add(`IFCFACEOUTERBOUND(${add(`IFCPOLYLOOP(${list(f.poly3.map((q) => pt(q.x * FT, q.y * FT, (q.z + up) * FT)))})`)},.T.)`)])})`),
      );
    if (!faces.length) continue;
    const roof = add(
      `IFCROOF(${guid(`roof-${p.roof.id}`)},$,${stepString(p.roof.name)},$,$,${place(axis3(), bldPl)},${shape([add(`IFCFACEBASEDSURFACEMODEL(${list([add(`IFCCONNECTEDFACESET(${list(faces)})`)])})`)], 'SurfaceModel')},$,.NOTDEFINED.)`,
    );
    storeys.at(-1).items.push(roof);
    counts.roofs += 1;
  }

  // cabinets: a box each, standing where it does in the room (inches in the run's own frame)
  for (const run of view.runs ?? []) {
    const link = run.link;
    if (!link?.origin || !link?.dir) continue;
    const st = storeyOf(run.levelId);
    for (const it of run.items ?? []) {
      if (!(it.width > 0 && it.depth > 0 && it.top > it.bottom)) continue;
      const W = inchesToFeet(it.width) * FT,
        D = inchesToFeet(it.depth) * FT,
        H = inchesToFeet(it.top - it.bottom) * FT,
        u = inchesToFeet(it.u);
      const at = axis3(
        [(link.origin.x + link.dir.x * u) * FT, (link.origin.y + link.dir.y * u) * FT, inchesToFeet(it.bottom) * FT],
        [0, 0, 1],
        [link.dir.x, link.dir.y, 0],
      );
      const ref = add(
        `IFCFURNISHINGELEMENT(${guid(`cab-${run.id}-${it.id}`)},$,${stepString(it.code ?? it.sku ?? it.name ?? `Cabinet ${it.id}`)},${stepString(it.description ?? it.name ?? '')},$,${place(at, st.pl)},${shape([solid(rect(W, D, W / 2, D / 2), H)])},$)`,
      );
      st.items.push(ref);
      counts.cabinets += 1;
    }
  }
  // furniture: one furnishing element per piece, each part an extruded box in the piece's own frame
  for (const fp of view.arch?.furniture ?? []) {
    const pc = fp.piece,
      st = storeyOf(pc.levelId),
      a = (pc.rotation * Math.PI) / 180;
    const items = fp.parts.map((q) =>
      solid(
        rect(inchesToFeet(q.w) * FT, inchesToFeet(q.d) * FT, inchesToFeet(q.x + q.w / 2) * FT, inchesToFeet(q.y + q.d / 2) * FT),
        inchesToFeet(q.h) * FT,
        axis3([0, 0, inchesToFeet(q.z) * FT]),
      ),
    );
    if (!items.length) continue;
    const ref = add(
      `IFCFURNISHINGELEMENT(${guid(`furn-${pc.id}`)},$,${stepString(pc.name)},${stepString(pc.template)},$,${place(axis3([pc.x * FT, pc.y * FT, 0], [0, 0, 1], [Math.cos(a), Math.sin(a), 0]), st.pl)},${shape(items)},$)`,
    );
    st.items.push(ref);
    counts.furniture += 1;
  }
  for (const s of storeys)
    if (s.items.length) add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid(`contain-${s.lv.id ?? 0}-${s.items.length}`)},$,$,$,${list(s.items)},${s.ref})`);
  if (view.arch?.stairs?.length || view.arch?.decks?.length)
    notes.push('Stairs, decks, dormers, chimneys, framing and foundations are not in the IFC file (they are in the GLB export)');

  const stamp = '2000-01-01T00:00:00';
  const text = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');",
    `FILE_NAME(${stepString(`${name}.ifc`)},'${stamp}',(${stepString(author)}),(''),'','Design','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
  return { text, counts, notes, entities: n };
}
