// Furniture: templates make parts of real sizes, the bill of materials and cut list add up, the checks fire on the rules they state, and a piece lives in the document, the plan and the 3D model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { planFurniture, normalizeFurniture, templateParts, TEMPLATES } from '../src/furniture/furniture.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { archLayers } from '../app/archPlan.js';
import { exportIfc } from '../src/export/ifc.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const sumVol = (parts) => parts.reduce((a, q) => a + q.w * q.d * q.h, 0);

test('every template makes parts that stay inside the piece and stand on the floor', () => {
  for (const t of Object.keys(TEMPLATES).filter((k) => k !== 'custom')) {
    const p = planFurniture({ template: t }),
      T = TEMPLATES[t];
    assert.ok(p.parts.length >= 4, t);
    assert.ok(
      p.parts.every((q) => q.w > 0 && q.d > 0 && q.h > 0 && q.z >= -1e-6 && q.x >= -1e-6 && q.y >= -1e-6),
      t,
    );
    assert.ok(p.bounds.w <= T.w + 1e-6 && p.bounds.d <= T.d + 1e-6 && Math.abs(p.bounds.h - T.h) < 1e-6, `${t}: ${JSON.stringify(p.bounds)}`);
    assert.ok(Math.min(...p.parts.map((q) => q.z)) < 1e-6, 'something touches the floor');
  }
});
test('a table: four legs of the right length, four aprons between them, a top of the stated size', () => {
  const p = planFurniture({ template: 'table', w: 60, d: 36, h: 30 }),
    legs = p.parts.filter((q) => q.kind === 'leg'),
    top = p.parts.find((q) => q.kind === 'top');
  assert.equal(legs.length, 4);
  assert.ok(legs.every((q) => q.h === 29 && q.w === 2.5));
  assert.deepEqual([top.w, top.d, top.h, top.z], [60, 36, 1, 29]);
  assert.equal(p.parts.filter((q) => /apron/.test(q.name)).length, 4);
  const front = p.parts.find((q) => q.name === 'Front apron');
  assert.equal(front.w, 60 - 3 - 5, 'between the legs');
  assert.ok(front.z + front.h <= 29 + 1e-9, 'under the top');
});
test('a bookcase: shelves are evenly spaced between the bottom and the top and the back closes the case', () => {
  const p = planFurniture({ template: 'bookcase', w: 30, d: 12, h: 72, shelves: 4 }),
    sh = p.parts.filter((q) => q.kind === 'shelf'),
    zs = sh.map((q) => q.z).sort((a, b) => a - b);
  assert.equal(sh.length, 4);
  const gaps = zs.slice(1).map((z, i) => z - zs[i]);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.02);
  assert.equal(planFurniture({ template: 'bookcase', shelves: 0 }).parts.filter((q) => q.kind === 'shelf').length, 0);
  assert.ok(p.parts.some((q) => q.name === 'Back' && q.h > 60));
  assert.deepEqual(p.problems, []);
});
test('the bill of materials: board feet with waste, sheets from the area at 80 percent yield, identical parts merged in the cut list', () => {
  const p = planFurniture({ template: 'table' }),
    legRow = p.cutList.find((c) => c.name === 'Leg');
  assert.equal(legRow.qty, 4);
  assert.equal(
    p.cutList.reduce((a, c) => a + c.qty, 0),
    p.parts.length,
  );
  const bf = p.parts.reduce((a, q) => {
    const d = [q.w, q.d, q.h].sort((x, y) => x - y);
    return a + (d[0] * d[1] * d[2]) / 144;
  }, 0);
  assert.ok(Math.abs(p.bom.boardFeet - Math.round(bf * 1.15 * 100) / 100) < 0.011);
  const bc = planFurniture({ template: 'bookcase', w: 30, d: 12, h: 72 });
  assert.equal(bc.bom.boardFeet, 0);
  const s34 = bc.bom.sheets.find((s) => s.stock === '3/4 in sheet');
  assert.ok(s34.count >= 1 && s34.count === Math.ceil(s34.area / (32 * 0.8) - 1e-9));
  assert.ok(Math.abs(sumVol(bc.parts) - bc.parts.reduce((a, q) => a + q.w * q.d * q.h, 0)) < 1e-9);
});
test('checks: a long shelf sags, a tall narrow piece must be anchored, usual heights, a part under the floor', () => {
  assert.ok(planFurniture({ template: 'bookcase', w: 40, d: 12, h: 72 }).problems.some((x) => /sag over about 32/.test(x)));
  assert.ok(!planFurniture({ template: 'bookcase', w: 33, d: 12, h: 72 }).problems.length);
  assert.ok(planFurniture({ template: 'bookcase', w: 30, d: 12, h: 72 }).notes.some((x) => /anchor it to the wall/.test(x)));
  assert.ok(!planFurniture({ template: 'table' }).notes.some((x) => /anchor/.test(x)));
  assert.ok(planFurniture({ template: 'table', h: 40 }).notes.some((x) => /outside the usual/.test(x)));
  assert.ok(planFurniture({ template: 'bench', h: 30 }).notes.some((x) => /seat/.test(x)));
  assert.ok(planFurniture({ template: 'custom', parts: [{ name: 'x', w: 4, d: 4, h: 4, z: -3 }] }).problems.some((x) => /below the floor/.test(x)));
  assert.ok(planFurniture({ template: 'custom', parts: [] }).problems.some((x) => /no parts/.test(x)));
});
test('the footprint turns about the piece corner; a custom piece keeps the parts it was given', () => {
  const a = planFurniture({ template: 'table', x: 5, y: 5, rotation: 0 }),
    b = planFurniture({ template: 'table', x: 5, y: 5, rotation: 90 });
  assert.deepEqual(a.footprint[0], { x: 5, y: 5 });
  assert.ok(Math.abs(a.footprint[2].x - (5 + 5)) < 1e-3 && Math.abs(a.footprint[2].y - (5 + 3)) < 1e-3);
  assert.ok(Math.abs(b.footprint[1].x - 5) < 1e-3 && Math.abs(b.footprint[1].y - 10) < 1e-3, 'width now runs up the plan');
  const c = planFurniture({
    ...normalizeFurniture({ template: 'table' }),
    parts: templateParts(normalizeFurniture({ template: 'table' })).map((q, i) => (i === 0 ? { ...q, w: 70 } : q)),
  });
  assert.equal(c.bounds.w, 70);
  assert.equal(c.piece.parts.length, 9);
});
test('a piece is in the document, the plan, the 3D model (and pulls apart), the IFC file, and saves and undoes', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const id = app.addArch('furniture', { template: 'table', x: 4, y: 4, finish: 'walnut' });
  const p = () => app.view.arch.furniture.find((x) => x.piece.id === id);
  assert.equal(p().ok, true);
  app.updateArch('furniture', id, { w: 72 });
  assert.equal(p().bounds.w, 72);
  const svg = archLayers(app.view, { show: { furniture: true }, S: (q) => ({ x: q.x * 10, y: -q.y * 10 }), scale: 10 }).join('');
  assert.match(svg, /class="furn"/);
  assert.match(svg, /data-arch="furniture:/);
  const n = buildArchNodes(app.view.arch, { levels: app.levels }).find((x) => x.extras?.kind === 'furniture');
  assert.ok(n && n.mesh.positions.length === 9 * 8 * 3);
  assert.deepEqual(n.color.slice(0, 3), [0.36, 0.24, 0.16]);
  const span = (nodes) => {
    const xs = nodes.find((x) => x.extras?.kind === 'furniture').mesh.positions.filter((_, i) => i % 3 === 0);
    return Math.max(...xs) - Math.min(...xs);
  };
  assert.ok(
    span(buildArchNodes(app.view.arch, { levels: app.levels, explode: 0.8 })) > span(buildArchNodes(app.view.arch, { levels: app.levels })) * 1.3,
    'exploded',
  );
  const ifc = exportIfc(app.view);
  assert.equal(ifc.counts.furniture, 1);
  assert.ok(/IFCFURNISHINGELEMENT\('[^']+',\$,'Table'/.test(ifc.text));
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.arch.furniture[0].bounds.w, 72);
  app.undo();
  assert.equal(p().bounds.w, 60);
  app.updateArch('furniture', id, { parts: p().parts.map((q) => ({ ...q })) });
  assert.ok(p().piece.parts.length === 9, 'edited parts are kept');
  app.removeArch('furniture', id);
  assert.equal(app.view.arch.furniture.length, 0);
});

// ---- the furniture library ----
import { CATEGORIES, FINISHES } from '../src/furniture/furniture.js';
const LIB = Object.keys(TEMPLATES).filter((k) => k !== 'custom');
test('the library covers every room with at least 40 pieces, each in a category', () => {
  assert.ok(LIB.length >= 40, String(LIB.length));
  for (const c of ['Living room', 'Dining', 'Bedroom', 'Office', 'Kitchen and laundry', 'Bath', 'Outdoor', 'Other']) assert.ok(CATEGORIES.includes(c), c);
  for (const k of LIB) {
    assert.ok(TEMPLATES[k].cat && TEMPLATES[k].label, k);
    assert.ok(FINISHES[TEMPLATES[k].finish], `${k} finish`);
  }
  assert.equal(new Set(LIB.map((k) => TEMPLATES[k].label)).size, LIB.length, 'labels are unique');
});
test('every piece keeps its parts inside its size, on the floor, at any size you type', () => {
  for (const k of LIB)
    for (const s of [0.7, 1, 1.3, 1.6]) {
      const T = TEMPLATES[k],
        w = T.w * s,
        d = T.d * s,
        h = Math.max(3, T.h * (s > 1 ? 1.2 : s < 1 ? 0.85 : 1)),
        p = planFurniture({ template: k, w, d, h });
      assert.ok(p.parts.length >= 4, `${k} parts`);
      assert.ok(
        p.parts.every((q) => q.w > 0 && q.d > 0 && q.h > 0 && q.x >= -1e-6 && q.y >= -1e-6 && q.z >= -1e-6),
        `${k} x${s} positive`,
      );
      assert.ok(p.bounds.w <= w + 1e-6 && p.bounds.d <= d + 1e-6 && Math.abs(p.bounds.h - h) < 0.011, `${k} x${s} ${JSON.stringify(p.bounds)}`);
      assert.ok(
        p.parts.every((q) => FINISHES[q.finish]),
        `${k} finishes`,
      );
    }
});
test('upholstered pieces have one cushion per seat, beds sleep the right mattress, chairs stand on four legs', () => {
  assert.equal(planFurniture({ template: 'sofa' }).parts.filter((q) => /^Seat cushion/.test(q.name)).length, 3);
  assert.equal(planFurniture({ template: 'loveseat' }).parts.filter((q) => /^Seat cushion/.test(q.name)).length, 2);
  assert.ok(
    planFurniture({ template: 'bedKing' }).bounds.w > planFurniture({ template: 'bed' }).bounds.w &&
      planFurniture({ template: 'bed' }).bounds.w > planFurniture({ template: 'bedFull' }).bounds.w &&
      planFurniture({ template: 'bedFull' }).bounds.w > planFurniture({ template: 'bedTwin' }).bounds.w,
  );
  assert.equal(planFurniture({ template: 'diningChair' }).parts.filter((q) => q.kind === 'leg').length, 4);
  assert.equal(planFurniture({ template: 'barStool' }).parts.filter((q) => /Back/.test(q.name)).length, 0);
  assert.equal(planFurniture({ template: 'dresser' }).parts.filter((q) => /^Drawer front/.test(q.name)).length, 6);
  assert.equal(planFurniture({ template: 'chest' }).parts.filter((q) => /^Drawer front/.test(q.name)).length, 5);
});
test('notes: usual heights, tall pieces, and the fixed starting-value notes', () => {
  assert.ok(planFurniture({ template: 'barStool', h: 18 }).notes.some((x) => /outside the usual/.test(x)));
  assert.ok(!planFurniture({ template: 'barStool' }).notes.some((x) => /outside the usual/.test(x)));
  assert.ok(planFurniture({ template: 'chest' }).notes.some((x) => /anchored|anchor it/.test(x)));
  assert.ok(planFurniture({ template: 'toilet' }).notes.some((x) => /21 in/.test(x)));
  assert.ok(planFurniture({ template: 'dryer' }).notes.some((x) => /vent/.test(x)));
});
test('a room full of the whole library exports to GLB and IFC and saves', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 24);
  LIB.forEach((k, i) => app.addArch('furniture', { template: k, x: (i % 8) * 3, y: Math.floor(i / 8) * 3 }));
  assert.equal(app.view.arch.furniture.length, LIB.length);
  assert.ok(
    app.view.arch.furniture.every((f) => f.ok),
    app.view.arch.furniture
      .filter((f) => !f.ok)
      .map((f) => f.piece.template + f.problems)
      .join(),
  );
  const ifc = exportIfc(app.view);
  assert.equal(ifc.counts.furniture, LIB.length);
  const glb = app.exportGlb().glb;
  assert.ok(glb.length > 1000);
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.arch.furniture.length, LIB.length);
});

test('in the GLB each piece hangs under a node at the middle of its footprint, turned like the piece, so a viewer can swap in its own model', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  app.addArch('furniture', { template: 'sofa', x: 6, y: 4, rotation: 90 });
  app.addArch('furniture', { template: 'sofa', x: 12, y: 8 });
  const glb = app.exportGlb().glb,
    b = Buffer.from(glb),
    len = b.readUInt32LE(12),
    json = JSON.parse(b.subarray(20, 20 + len).toString());
  const parents = json.nodes.filter((n) => n.extras?.template === 'sofa');
  assert.deepEqual(parents.map((n) => n.name).sort(), ['Sofa 1', 'Sofa 2']);
  const turned = parents.find((n) => n.rotation);
  assert.ok(turned && turned.children.length >= 2, 'the turned sofa has a rotation and its meshes as children');
  // a 90 degree turn about the up axis: quaternion (0, sin 45, 0, cos 45)
  assert.ok(Math.abs(turned.rotation[1] - Math.SQRT1_2) < 1e-9 && Math.abs(turned.rotation[3] - Math.SQRT1_2) < 1e-9);
  // the pivot is the middle of the footprint on the floor: the sofa is 84 x 38 in, turned about its corner at (6, 4) ft
  const M = 0.0254,
    c = { x: 6 * 12 + -38 / 2, y: 4 * 12 + 84 / 2 };
  assert.ok(
    Math.abs(turned.translation[0] - c.x * M) < 1e-6 && Math.abs(turned.translation[2] + c.y * M) < 1e-6 && Math.abs(turned.translation[1]) < 1e-9,
    JSON.stringify(turned.translation),
  );
  // the child meshes sit round the origin in the piece's own frame: 84 in across x, 38 in deep along -z
  const acc = json.accessors[json.meshes[json.nodes[turned.children[0]].mesh].primitives[0].attributes.POSITION];
  assert.ok(acc.min[0] >= (-84 / 2) * M - 1e-6 && acc.max[0] <= (84 / 2) * M + 1e-6 && acc.min[1] >= -1e-9, JSON.stringify(acc));
});
