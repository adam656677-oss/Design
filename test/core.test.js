import test from "node:test"; import assert from "node:assert/strict";
import { createProject, serialize, deserialize, migrate } from "../src/core/project.js";
import { Editor, addWall, setWallLength, addOpening } from "../src/core/commands.js";
import { wallLength, wallFootprint, calibrateScale } from "../src/core/geometry.js";

const build = () => { const e = new Editor(createProject("House"));
  e.run(addWall({x:0,y:0},{x:12,y:0})); const id = Object.keys(e.project.walls)[0];
  e.run(addOpening(id,"door",2,3,6.67)); return { e, id }; };

test("save and reopen preserves state", () => {
  const { e } = build(); assert.deepEqual(deserialize(serialize(e.project)), e.project); });
test("undo/redo restore state", () => {
  const { e } = build(); const n = Object.keys(e.project.openings).length;
  e.undo(); assert.equal(Object.keys(e.project.openings).length, n-1);
  e.redo(); assert.equal(Object.keys(e.project.openings).length, n); });
test("change wall length keeps opening valid; too short rejected", () => {
  const { e, id } = build(); e.run(setWallLength(id, 20)); assert.ok(Math.abs(wallLength(e.project.walls[id]) - 20) < 1e-9);
  assert.throws(() => e.run(setWallLength(id, 4))); });
test("failed command does not mutate or push history", () => {
  const { e, id } = build(); const depth = e.undoStack.length; const snap = structuredClone(e.project);
  assert.throws(() => e.run(addOpening(id,"window",11,3,4))); assert.equal(e.undoStack.length, depth);
  assert.deepEqual(e.project, snap); });
test("footprint thickness", () => {
  const f = wallFootprint({start:{x:0,y:0},end:{x:10,y:0},thickness:1}); assert.equal(f[0].y, 0.5); assert.equal(f[3].y, -0.5); });
test("calibration", () => assert.equal(calibrateScale({x:0,y:0},{x:100,y:0},50), 0.5));
test("migrate v1 project", () => {
  const m = migrate({ schemaVersion:1, name:"old", units:"metric", levels:[], walls:{}, openings:{} });
  assert.equal(m.schemaVersion, 2); assert.deepEqual(m.references, {}); });
test("newer schema rejected", () => assert.throws(() => migrate({schemaVersion:99})));
