// Rooms with names, uses, floor finishes and ceilings: kept by the walls round them, drawn in the plan, on the 3D floor and the schedule sheet, and checked against common minimums.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { roomKey, roomSchedule, propsFor, normalizeRoomProps } from '../src/arch/roomProps.js';
import { planView } from '../app/planView.js';
import { buildSheets } from '../app/sheets.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const twoRooms = () => {
  const app = createApp({ catalog });
  app.newRoom(20, 12);
  app.addWalls([{ start: { x: 10, y: 0 }, end: { x: 10, y: 12 } }]);
  return app;
};

test('a room keeps what you set under the key of its walls; a room never named has no props', () => {
  const app = twoRooms(),
    [a, b] = app.view.rooms;
  assert.equal(app.view.rooms.length, 2);
  assert.equal(a.props, null);
  assert.notEqual(roomKey(a), roomKey(b));
  app.setRoomProps(a.key, { name: 'Kitchen', use: 'kitchen', floor: 'tile-light', ceilingHeight: 9, ceilingKind: 'tray' });
  const k = app.view.rooms.find((r) => r.key === a.key).props;
  assert.deepEqual([k.name, k.use, k.floor, k.ceilingHeight, k.ceilingKind], ['Kitchen', 'kitchen', 'tile-light', 9, 'tray']);
  assert.equal(app.view.rooms.find((r) => r.key === b.key).props, null);
  app.setRoomProps(a.key, { name: 'Galley' });
  assert.equal(app.view.rooms.find((r) => r.key === a.key).props.use, 'kitchen', 'a change keeps the rest');
  assert.equal(Object.keys(app.arch.rooms).length, 1);
  assert.throws(() => app.setRoomProps('nope', { name: 'x' }), /not there/);
  app.undo();
  assert.equal(app.view.rooms.find((r) => r.key === a.key).props.name, 'Kitchen');
});
test('the properties follow the room when a wall moves and the key changes', () => {
  const app = twoRooms(),
    a = app.view.rooms.find((r) => r.interior.every((p) => p.x < 10.5));
  app.setRoomProps(a.key, { name: 'West room' });
  const wall = Object.values(app.view.project.walls).find((w) => Math.abs(w.start.x - 10) < 1e-6 && Math.abs(w.end.x - 10) < 1e-6);
  app.moveWall(wall.id, 1);
  const moved = app.view.rooms.map((r) => r.props?.name).filter(Boolean);
  assert.deepEqual(moved, ['West room']);
  const lone = propsFor({ x: { cx: 50, cy: 50, levelId: 'l', name: 'far' } }, a, a.levelId);
  assert.equal(lone, null, 'a room far from every saved one is not matched');
});
test('the plan names the room, the schedule counts area and air, the 3D floor takes the finish', () => {
  const app = twoRooms(),
    [a] = app.view.rooms;
  app.setRoomProps(a.key, { name: 'Den', use: 'living', floor: 'oak', ceilingHeight: 10 });
  assert.match(planView(app.view, {}).svg, /class="room-name"[^>]*>Den</);
  const rows = roomSchedule(app.view.rooms, app.levels);
  const den = rows.find((r) => r.name === 'Den');
  assert.equal(den.use, 'living');
  assert.equal(den.ceiling, 10);
  assert.ok(Math.abs(den.volume - den.area * 10) < 0.02);
  assert.ok(rows.some((r) => /^Room \d/.test(r.name)));
  const page = buildSheets(app.view, { catalog }).find((p) => p.title === 'Room schedule');
  assert.ok(page && /Den/.test(page.html) && /Oak flooring/.test(page.html), 'a schedule sheet');
  const glb = app.exportGlb(),
    floor = JSON.parse(
      Buffer.from(glb.glb)
        .subarray(20, 20 + Buffer.from(glb.glb).readUInt32LE(12))
        .toString(),
    );
  assert.ok(floor.nodes.some((n) => /^Floor Den/.test(n.name)) && floor.materials.some((m) => m.name === 'Oak flooring'));
  assert.equal(
    buildSheets(createApp({ catalog }).view, { catalog }).some((p) => p.title === 'Room schedule'),
    false,
  );
});
test('checks: ceiling height, size, width, and a bedroom needs an escape window', () => {
  const app = createApp({ catalog });
  app.newRoom(8, 8);
  const r = app.view.rooms[0];
  app.updateLevel(app.levels[0].id, { height: 6.5 });
  app.setRoomProps(r.key, { name: 'Box', use: 'bedroom' });
  let msgs = app.view.arch.problems.join('|');
  assert.match(msgs, /Box: the ceiling is 6\.5 ft/);
  assert.match(msgs, /a bedroom needs a window/);
  assert.match(msgs, /Box: .* sq ft: a habitable room is usually at least 70 sq ft/, 'an 8 ft room is under 70 sq ft inside the walls');
  app.updateLevel(app.levels[0].id, { height: 8 });
  const w = Object.values(app.view.project.walls)[0];
  app.addOpening(w.id, 'window', 2, 3, 4, 3, 'win-pic-4848');
  msgs = app.view.arch.problems.join('|');
  assert.match(msgs, /no window gives an escape opening/, 'a fixed window does not open');
  app.addOpening(w.id, 'window', 5, 2.5, 4, 2.5, 'win-cs-3648');
  msgs = app.view.arch.problems.join('|');
  assert.ok(!/Box: no window gives/.test(msgs) || /best estimate/.test(msgs));
  app.setRoomProps(r.key, { use: 'other' });
  assert.ok(!app.view.arch.problems.some((p) => /^Box:/.test(p)), 'a room with no use is not checked');
});
test('properties are saved with the project', () => {
  const app = twoRooms(),
    [a] = app.view.rooms;
  app.setRoomProps(a.key, { name: 'Study', use: 'office' });
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.rooms.find((r) => r.key === a.key).props.name, 'Study');
  assert.equal(normalizeRoomProps({ use: 'zzz' }).use, 'other');
});
