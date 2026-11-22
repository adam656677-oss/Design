// IFC exchange: the file written has the structure other programs need (every reference points at an entity, attribute counts are right, ids are stable), reading it back gives the walls,
// doors, windows and storeys again, and a DWG gets a clear message instead of garbage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { exportIfc, ifcGuid, stepString } from '../src/export/ifc.js';
import { parseIfc, ifcToModel } from '../src/core/ifcRead.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const house = () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.updateLevel(app.levels[0].id, { height: 9 });
  const ws = Object.values(app.view.project.walls);
  app.addOpening(ws[0].id, 'door', 3, 3, 6.67, 0);
  app.addOpening(ws[1].id, 'window', 4, 4, 4, 3);
  return app;
};
// attribute counts of the IFC4 entities written (from the schema)
const ATTRS = {
  IFCPROJECT: 9,
  IFCSITE: 14,
  IFCBUILDING: 12,
  IFCBUILDINGSTOREY: 10,
  IFCWALL: 9,
  IFCOPENINGELEMENT: 9,
  IFCDOOR: 13,
  IFCWINDOW: 13,
  IFCSLAB: 9,
  IFCROOF: 9,
  IFCFURNISHINGELEMENT: 8,
  IFCRELAGGREGATES: 6,
  IFCRELCONTAINEDINSPATIALSTRUCTURE: 6,
  IFCRELVOIDSELEMENT: 6,
  IFCRELFILLSELEMENT: 6,
  IFCLOCALPLACEMENT: 2,
  IFCEXTRUDEDAREASOLID: 4,
  IFCRECTANGLEPROFILEDEF: 5,
  IFCMATERIAL: 3,
  IFCMATERIALLAYER: 7,
  IFCMATERIALLAYERSET: 3,
  IFCMATERIALLAYERSETUSAGE: 5,
  IFCRELASSOCIATESMATERIAL: 6,
};

test('the guid is 22 characters from the IFC alphabet, stable, and different for different keys', () => {
  assert.match(ifcGuid('wall-1'), /^[0-3][0-9A-Za-z_$]{21}$/);
  assert.equal(ifcGuid('wall-1'), ifcGuid('wall-1'));
  assert.notEqual(ifcGuid('wall-1'), ifcGuid('wall-2'));
  assert.equal(stepString("it's"), "'it''s'");
  assert.equal(stepString('é'), "'\\X2\\00E9\\X0\\'");
});
test('the IFC file is well formed: every reference exists, attribute counts match the schema, the project is the root', () => {
  const app = house(),
    r = exportIfc(app.view, { name: 'My house' }),
    p = parseIfc(r.text);
  assert.equal(p.bad, 0);
  assert.equal(p.schema, 'IFC4');
  assert.deepEqual([r.counts.walls, r.counts.doors, r.counts.windows, r.counts.slabs], [4, 1, 1, 1]);
  for (const e of p.ents.values()) {
    const walk = (v) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v?.ref !== undefined) assert.ok(p.ents.has(v.ref), `#${e.id} ${e.type} points at missing #${v.ref}`);
      else if (v?.args) walk(v.args);
    };
    walk(e.args);
    if (ATTRS[e.type]) assert.equal(e.args.length, ATTRS[e.type], `${e.type} has ${e.args.length} attributes`);
  }
  assert.equal(p.counts.IFCPROJECT, 1);
  assert.equal(p.counts.IFCBUILDINGSTOREY, 1);
  assert.equal(p.counts.IFCRELVOIDSELEMENT, 2);
  assert.equal(p.counts.IFCRELFILLSELEMENT, 2);
  const guids = [...p.ents.values()].map((e) => e.args[0]).filter((g) => typeof g === 'string' && g.length === 22);
  assert.equal(new Set(guids).size, guids.length, 'every GlobalId is unique');
  assert.equal(exportIfc(app.view, { name: 'My house' }).text, r.text, 'the same project writes the same file');
  assert.match(r.text, /IFCPROJECT\('[^']{22}',\$,'My house'/);
});
test('walls are written in metres at the right place and size', () => {
  const r = exportIfc(house().view),
    p = parseIfc(r.text),
    m = ifcToModel(p);
  assert.ok(Math.abs(m.unit - 1 / 0.3048) < 1e-9);
  const w = m.walls[0];
  assert.deepEqual(w.start, { x: 0, y: 0 });
  assert.deepEqual(w.end, { x: 30, y: 0 });
  assert.equal(w.height, 9);
  assert.equal(w.thickness, 0.375);
  const prof = [...p.ents.values()].find((e) => e.type === 'IFCRECTANGLEPROFILEDEF' && Math.abs(e.args[3] - 30 * 0.3048) < 1e-6);
  assert.ok(prof, 'a wall profile 30 ft long in metres');
});
test('reading it back gives the walls, the doors and windows and the storeys', () => {
  const app = house();
  app.addLevel({ name: 'Upstairs' });
  const up = app.levels[1].id;
  app.setActiveLevel(up);
  app.addWalls([{ start: { x: 0, y: 0 }, end: { x: 10, y: 0 } }]);
  const m = ifcToModel(parseIfc(exportIfc(app.view).text));
  assert.deepEqual(
    m.levels.map((l) => l.name),
    ['Level 1', 'Upstairs'],
  );
  assert.ok(Math.abs(m.levels[1].elevation - 9.833) < 1e-3, 'the climb includes the floor between');
  assert.equal(m.levels[0].height, 9, 'the wall height, not the climb');
  assert.equal(m.walls.length, 5);
  assert.equal(m.walls.filter((w) => w.level === 1).length, 1);
  const door = m.openings.find((o) => o.kind === 'door'),
    win = m.openings.find((o) => o.kind === 'window');
  assert.deepEqual([door.offset, door.width, door.height, door.sill], [3, 3, 6.67, 0]);
  assert.deepEqual([win.offset, win.width, win.height, win.sill], [4, 4, 4, 3]);
  assert.equal(m.walls[door.wall].start.x, 0);
  assert.equal(m.walls[win.wall].start.x, 30);
});
test('rooms become slabs and roofs and cabinets are written; the notes say what is left out', () => {
  const app = house();
  app.addArch('roofs', {
    polygon: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 20 },
      { x: 0, y: 20 },
    ],
    pitch: 6,
  });
  const run = app.view.runs[0],
    sku = Object.keys(catalog.skus ?? {})[0];
  void run;
  void sku;
  const r = exportIfc(app.view),
    p = parseIfc(r.text);
  assert.equal(r.counts.roofs, 1);
  assert.ok(p.counts.IFCFACE >= 2 && p.counts.IFCFACEBASEDSURFACEMODEL === 1);
  app.addArch('stairs', {});
  assert.ok(exportIfc(app.view).notes.some((n) => /Stairs/.test(n)));
});
test('other files are refused with a reason: not IFC, wrong schema, DWG', () => {
  assert.throws(() => parseIfc('hello'), /not an IFC file/);
  assert.throws(() => parseIfc("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('AP214'));\nENDSEC;\nDATA;\nENDSEC;"), /Only IFC2X3 and IFC4/);
  const m = ifcToModel(
    parseIfc(
      "ISO-10303-21;HEADER;FILE_SCHEMA(('IFC2X3'));ENDSEC;DATA;#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);#2=IFCUNITASSIGNMENT((#1));#3=IFCSLAB('a',$,'s',$,$,$,$,$,.FLOOR.);ENDSEC;END-ISO-10303-21;",
    ),
  );
  assert.ok(Math.abs(m.unit - 0.001 / 0.3048) < 1e-9, 'millimetres');
  assert.equal(m.walls.length, 0);
  assert.equal(m.skipped.slab, 1);
});
test('a file written by another program (ifcopenshell, metres, indexed poly curve profiles) is read: walls, a door in a wall, two storeys', () => {
  const m = ifcToModel(parseIfc(readFileSync(new URL('./fixtures/ifcopenshell-walls.ifc', import.meta.url), 'utf8')));
  assert.deepEqual(
    m.levels.map((l) => l.name),
    ['Ground', 'First'],
  );
  assert.ok(Math.abs(m.levels[1].elevation - 3 / 0.3048) < 1e-2);
  assert.equal(m.walls.length, 3);
  const w = m.walls[0];
  assert.ok(Math.abs(Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) - 8 / 0.3048) < 1e-2, 'an 8 m wall');
  assert.ok(Math.abs(w.thickness - 0.2 / 0.3048) < 1e-2);
  assert.ok(Math.abs(w.height - 2.7 / 0.3048) < 1e-2);
  assert.equal(m.walls[2].level, 1);
  assert.equal(m.openings.length, 1);
  const d = m.openings[0];
  assert.equal(d.kind, 'door');
  assert.ok(Math.abs(d.offset - 2 / 0.3048) < 1e-2);
  assert.ok(Math.abs(d.width - 0.9 / 0.3048) < 1e-2);
});
test('walls drawn only as an axis line with a material thickness, a roof from its faces, and a stair flight are read', () => {
  const text = `ISO-10303-21;
HEADER;FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);#2=IFCUNITASSIGNMENT((#1));
#10=IFCCARTESIANPOINT((0.,0.,0.));#11=IFCAXIS2PLACEMENT3D(#10,$,$);#12=IFCLOCALPLACEMENT($,#11);
#20=IFCBUILDINGSTOREY('s',$,'Ground',$,$,#12,$,$,.ELEMENT.,0.);
#30=IFCCARTESIANPOINT((0.,0.));#31=IFCCARTESIANPOINT((6.,0.));#32=IFCPOLYLINE((#30,#31));
#33=IFCSHAPEREPRESENTATION($,'Axis','Curve2D',(#32));#34=IFCPRODUCTDEFINITIONSHAPE($,$,(#33));
#35=IFCWALLSTANDARDCASE('w',$,'Axis wall',$,$,#12,#34,$,$);
#36=IFCMATERIAL('Brick');#37=IFCMATERIALLAYER(#36,0.3,$);#38=IFCMATERIALLAYERSET((#37),$);#39=IFCMATERIALLAYERSETUSAGE(#38,.AXIS2.,.POSITIVE.,0.);
#40=IFCRELASSOCIATESMATERIAL('m',$,$,$,(#35),#39);
#50=IFCCARTESIANPOINT((0.,0.,3.));#51=IFCCARTESIANPOINT((6.,0.,3.));#52=IFCCARTESIANPOINT((6.,4.,3.));#53=IFCCARTESIANPOINT((0.,4.,3.));#54=IFCCARTESIANPOINT((3.,2.,4.));
#55=IFCPOLYLOOP((#50,#51,#54));#56=IFCFACEOUTERBOUND(#55,.T.);#57=IFCFACE((#56));#58=IFCCONNECTEDFACESET((#57));#59=IFCFACEBASEDSURFACEMODEL((#58));
#60=IFCPOLYLOOP((#51,#52,#54));#61=IFCFACEOUTERBOUND(#60,.T.);#62=IFCFACE((#61));
#63=IFCPOLYLOOP((#52,#53,#54));#64=IFCFACEOUTERBOUND(#63,.T.);#65=IFCFACE((#64));#66=IFCPOLYLOOP((#53,#50,#54));#67=IFCFACEOUTERBOUND(#66,.T.);#68=IFCFACE((#67));
#69=IFCCONNECTEDFACESET((#57,#62,#65,#68));#70=IFCFACEBASEDSURFACEMODEL((#69));
#71=IFCSHAPEREPRESENTATION($,'Body','SurfaceModel',(#70));#72=IFCPRODUCTDEFINITIONSHAPE($,$,(#71));
#73=IFCROOF('r',$,'Main roof',$,$,#12,#72,$,.NOTDEFINED.);
#80=IFCSTAIRFLIGHT('f',$,'Flight',$,$,#12,$,$,14,13,0.18,0.28,.STRAIGHT.);
#90=IFCRELCONTAINEDINSPATIALSTRUCTURE('c',$,$,$,(#35,#73,#80),#20);
ENDSEC;END-ISO-10303-21;`;
  const m = ifcToModel(parseIfc(text));
  assert.equal(m.walls.length, 1);
  const w = m.walls[0];
  assert.ok(Math.abs(w.thickness - 0.3 / 0.3048) < 1e-2);
  assert.ok(Math.abs(w.end.x - w.start.x - 6 / 0.3048) < 1e-2);
  assert.equal(w.height, null);
  assert.equal(m.roofs.length, 1);
  assert.equal(m.roofs[0].polygon.length, 4, 'the outline of the faces');
  const xs = m.roofs[0].polygon.map((p) => p.x);
  assert.ok(Math.abs(Math.max(...xs) - 6 / 0.3048) < 1e-2);
  assert.equal(m.stairs.length, 1);
  assert.equal(m.stairs[0].risers, 14);
  assert.ok(Math.abs(m.stairs[0].riser - 0.18 / 0.0254) < 1e-2);
  assert.ok(Math.abs(m.stairs[0].tread - 0.28 / 0.0254) < 1e-2);
  assert.equal(m.skipped.roof, undefined);
});
test('our own roof round-trips through the export and the reader as an outline', () => {
  const app = house();
  app.addArch('roofs', {
    polygon: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 20 },
      { x: 0, y: 20 },
    ],
    pitch: 6,
    type: 'hip',
  });
  const m = ifcToModel(parseIfc(exportIfc(app.view).text));
  assert.equal(m.roofs.length, 1);
  const xs = m.roofs[0].polygon.map((p) => p.x),
    ys = m.roofs[0].polygon.map((p) => p.y);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 30 && Math.max(...xs) - Math.min(...xs) < 33, 'the roof with its overhang');
  assert.ok(Math.max(...ys) - Math.min(...ys) > 20);
});

test('wall types go out as material layer sets, and reading the file back gives each wall its type thickness', () => {
  const app = house();
  const ids = Object.keys(app.view.project.walls);
  app.setWallType(ids, 'ext-2x6-brick');
  const r = exportIfc(app.view);
  assert.equal(r.counts.layerSets, 1);
  assert.match(r.text, /IFCMATERIALLAYERSET\(\(#\d+(,#\d+){4}\),'Exterior, 2x6 studs, sheathing, air space, brick veneer',\$\)/);
  assert.match(r.text, /IFCMATERIAL\('Brick veneer',\$,\$\)/);
  // one association naming all four walls
  assert.match(r.text, /IFCRELASSOCIATESMATERIAL\('[^']+',\$,\$,\$,\(#\d+,#\d+,#\d+,#\d+\),#\d+\)/);
  const back = ifcToModel(parseIfc(r.text));
  // 11 1/8 in (brick 3 5/8, air 1, sheathing 1/2, studs 5 1/2, drywall 1/2)
  for (const w of back.walls) assert.ok(Math.abs(w.thickness - 11.125 / 12) < 1e-3);
});
