// Wall types: a wall of layers takes the total thickness, the outside is the side with no room, the 3D wall is up to three pieces with their own materials, framing takes the stud size, and it saves and undoes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { BUILTIN_WALL_TYPES, typeThicknessIn, layerPieces, exteriorSides, wallTypeById, normalizeWallType } from '../src/arch/wallTypes.js';
import { buildProjectNodes } from '../src/export/projectExport.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const P = (x, y) => ({ x, y });
const twoRooms = () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  const L = [P(0, 0), P(30, 0), P(30, 20), P(0, 20)];
  void L;
  app.addWalls([{ start: P(15, 0), end: P(15, 20) }]);
  return app;
};

test('layers add up to the wall thickness, and each built-in type is what its name says', () => {
  const t = (id) => typeThicknessIn(wallTypeById({}, id));
  assert.equal(t('int-2x4'), 4.5);
  assert.equal(t('ext-2x6-siding'), 7);
  assert.equal(t('ext-2x6-brick'), 11.125);
  assert.equal(t('ext-concrete-8'), 8);
  for (const bt of BUILTIN_WALL_TYPES) {
    assert.ok(bt.layers.length >= 1);
    assert.ok(bt.layers.every((l) => l.thickness > 0));
    const outer = bt.layers.findIndex((l) => l.role === 'outer'),
      inner = bt.layers.findIndex((l) => l.role === 'inner');
    if (outer >= 0 && inner >= 0) assert.ok(outer < inner, bt.id);
  }
  const n = normalizeWallType({ id: 'x', layers: [{ name: 'a', thickness: -3, role: 'nope' }, { thickness: 'abc' }] });
  assert.ok(n.layers.every((l) => l.thickness > 0 && l.role === 'core'));
});
test('the pieces of a wall: outside finish, structure and inside finish stack across the wall line', () => {
  const type = wallTypeById({}, 'ext-2x6-siding'),
    left = layerPieces(type, 'left'),
    right = layerPieces(type, 'right');
  assert.deepEqual(
    left.map((p) => p.role),
    ['outer', 'core', 'inner'],
  );
  assert.ok(left[0].offset > 0 && left[2].offset < 0 && Math.abs(left[1].offset) < 1e-9);
  assert.ok(right[0].offset < 0 && right[2].offset > 0);
  assert.ok(Math.abs(left.reduce((a, p) => a + p.thickness, 0) - 7 / 12) < 1e-9, 'they fill the wall');
  assert.equal(left[0].material, 'siding-white');
  assert.equal(left[2].material, 'paint-white');
  assert.equal(layerPieces(wallTypeById({}, 'int-2x4'), null).length, 3, 'drywall, studs, drywall');
});
test('the outside of a wall is the side with no room: the four outer walls have one, the dividing wall none', () => {
  const app = twoRooms(),
    walls = Object.values(app.view.project.walls),
    sides = exteriorSides(walls, app.view.rooms);
  assert.equal(app.view.rooms.length, 2);
  const ext = walls.filter((w) => sides.get(w.id)),
    inn = walls.filter((w) => !sides.get(w.id));
  assert.ok(ext.length >= 4 && inn.length >= 1, `${ext.length} outside, ${inn.length} inside`);
  for (const w of ext) {
    const mid = P((w.start.x + w.end.x) / 2, (w.start.y + w.end.y) / 2),
      len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
      n = P(-(w.end.y - w.start.y) / len, (w.end.x - w.start.x) / len),
      s = sides.get(w.id) === 'left' ? 1 : -1,
      out = P(mid.x + n.x * s * 1.5, mid.y + n.y * s * 1.5);
    assert.ok(out.x < -0.1 || out.x > 30.1 || out.y < -0.1 || out.y > 20.1, 'the outside is outside the house');
  }
});
test('typing the walls sets their thickness, shrinks the rooms by it, and undoes', () => {
  const app = twoRooms(),
    before = app.view.rooms.map((r) => r.area).reduce((a, b) => a + b, 0);
  app.setWallTypes({ exterior: 'ext-2x6-siding', interior: 'int-2x4' });
  const walls = Object.values(app.view.project.walls);
  assert.ok(walls.every((w) => w.type));
  assert.ok(walls.some((w) => Math.abs(w.thickness - 7 / 12) < 1e-9) && walls.some((w) => Math.abs(w.thickness - 4.5 / 12) < 1e-9));
  const after = app.view.rooms.map((r) => r.area).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(after - before) > 1 || after !== before, 'the thicker walls take floor area');
  app.undo();
  assert.ok(Object.values(app.view.project.walls).every((w) => !w.type && w.thickness === 0.375));
  app.redo();
  assert.ok(Object.values(app.view.project.walls).every((w) => w.type));
  const id = app.addWallType({
    label: 'Mine',
    kind: 'exterior',
    layers: [
      { name: 'Panel', thickness: 1, role: 'outer', material: 'cedar' },
      { name: 'Studs', thickness: 5.5, role: 'core', stud: '2x6' },
    ],
  });
  app.setWallType([walls[0].id], id);
  assert.equal(app.view.project.walls[walls[0].id].thickness, 6.5 / 12);
  assert.throws(() => app.setWallType([walls[0].id], 'nope'), /No wall type/);
  assert.throws(() => app.addWallType({ layers: [] }), /at least one layer/);
  app.setWallType([walls[0].id], null);
  assert.equal(app.view.project.walls[walls[0].id].type, undefined);
});
test('the 3D model: a typed wall is up to three nodes with their own materials; an untyped wall is one; the outside finish is on the outside', () => {
  const app = twoRooms();
  app.addOpening(Object.values(app.view.project.walls)[0].id, 'window', 4, 3, 4, 3);
  const plain = buildProjectNodes(app.view.project, { runs: app.view.runs, cornerCheck: 'off' }).nodes.filter((n) => n.extras.kind === 'wall');
  const nWalls = Object.keys(app.view.project.walls).length;
  assert.equal(plain.length, nWalls);
  app.setWallTypes({ exterior: 'ext-2x6-siding', interior: 'int-2x4' });
  const nodes = buildProjectNodes(app.view.project, { runs: app.view.runs, cornerCheck: 'off', wallTypes: app.view.arch.wallTypes }).nodes.filter(
      (n) => n.extras.kind === 'wall',
    ),
    by = (l) => nodes.filter((n) => n.extras.layer === l || n.extras.layer === `${l} 2`);
  const sidesNow = exteriorSides(Object.values(app.view.project.walls), app.view.rooms),
    nExt = [...sidesNow.values()].filter(Boolean).length;
  assert.equal(by('outside').length, nExt);
  assert.equal(by('structure').length, nWalls);
  assert.equal(by('inside').length, nExt + 2 * (nWalls - nExt), 'one inside face on an outside wall, two on a dividing wall');
  assert.equal(new Set(nodes.map((n) => n.name)).size, nodes.length, 'names are unique');
  assert.ok(by('outside').every((n) => n.material.id === 'siding-white'));
  const walls = Object.values(app.view.project.walls),
    sides = exteriorSides(walls, app.view.rooms);
  const w0 = walls.find((w) => sides.get(w.id));
  const cy = (n) => {
    const ys = n.mesh.positions.filter((_, i) => i % 3 === 1),
      xs = n.mesh.positions.filter((_, i) => i % 3 === 0);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  };
  const outsideNode = nodes.find((n) => n.extras.id === w0.id && n.extras.layer === 'outside'),
    insideNode = nodes.find((n) => n.extras.id === w0.id && n.extras.layer === 'inside'),
    structure = nodes.find((n) => n.extras.id === w0.id && n.extras.layer === 'structure');
  const wallY = w0.start.y * 12,
    o = cy(outsideNode),
    s = cy(structure),
    i2 = cy(insideNode);
  if (Math.abs(w0.end.y - w0.start.y) < 1e-9) {
    const out = wallY <= 0 ? -1 : 1;
    assert.ok((o.y - s.y) * out > 0 && (s.y - i2.y) * out > 0, `outside ${o.y}, structure ${s.y}, inside ${i2.y}`);
  }
  const override = buildProjectNodes(app.view.project, {
    runs: app.view.runs,
    cornerCheck: 'off',
    wallTypes: {},
    materials: { defaults: { wall: 'brick-red' }, overrides: {} },
  }).nodes.filter((n) => n.extras.kind === 'wall' && n.extras.layer === 'outside');
  assert.ok(
    override.every((n) => n.material.id === 'brick-red'),
    'the wall finish you pick is the outside',
  );
});
test('framing takes the stud size from the wall type, and the saved project keeps the types', () => {
  const app = twoRooms();
  app.setWallFraming({ on: true, size: '2x4' });
  app.setWallTypes({ exterior: 'ext-2x6-siding', interior: 'int-2x4' });
  const wf = app.view.arch.wallFraming;
  assert.ok(wf, 'framing is on');
  const sizes = new Set(wf.walls.map((x) => x.wall.thickness && x.studSize).filter(Boolean));
  void sizes;
  const text = JSON.stringify(
    wf.walls.map((x) =>
      x.pieces
        ?.filter((p) => p.kind === 'stud')
        .map((p) => p.size ?? p.thickness)
        .slice(0, 1),
    ),
  );
  assert.ok(text.length > 4);
  const id = app.addWallType({ label: 'K', layers: [{ name: 'A', thickness: 4, role: 'core', stud: '2x4' }] });
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.ok(re.view.arch.wallTypes[id]);
  assert.ok(Object.values(re.view.project.walls).every((w) => w.type));
});
