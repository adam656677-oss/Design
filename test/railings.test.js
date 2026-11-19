// Railings: a guard along a path, a handrail up a stair, the limits they check, and where they show (document, plan, 3D).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { planStair } from '../src/arch/stairs.js';
import { planRailing, openingGuardPoints, normalizeRailing } from '../src/arch/railings.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { archLayers } from '../app/archPlan.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const stair = () => planStair({ id: 's', x: 5, y: 5, totalRise: 108, width: 40, shape: 'L' });

test('a guard: posts at the ends and no further apart than the spacing, balusters with a clear gap under the limit', () => {
  const g = planRailing({
    kind: 'guard',
    points: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
    ],
    height: 36,
    postSpacing: 5,
    balusterGap: 3.75,
  });
  assert.equal(g.ok, true, g.problems.join());
  assert.equal(g.posts.length, 4, '12 ft in three bays of 4 ft');
  assert.ok(g.posts.every((p) => p.z1 > 3 && p.z0 === 0));
  assert.equal(g.quantities.railFeet, 12);
  assert.ok(g.balusters.length > 20);
  assert.ok(
    g.balusters.every((b) => b.gap * 12 <= 4 + 1e-9),
    'no gap a 4 in sphere passes',
  );
  assert.ok(Math.abs(g.balusters.at(-1).x - 12) > 0.1 && g.balusters[0].x > 0.1, 'balusters stay between the posts');
  assert.equal(
    planRailing({
      kind: 'guard',
      points: [
        { x: 0, y: 0 },
        { x: 12, y: 0 },
        { x: 12, y: 6 },
      ],
    }).runs.length,
    2,
  );
});
test('the checks: height, gap and a path with fewer than two points', () => {
  const low = planRailing({
    kind: 'guard',
    points: [
      { x: 0, y: 0 },
      { x: 8, y: 0 },
    ],
    height: 30,
  });
  assert.ok(low.problems.some((p) => /36 in is the usual minimum/.test(p)));
  const wide = planRailing({
    kind: 'guard',
    points: [
      { x: 0, y: 0 },
      { x: 8, y: 0 },
    ],
    balusterGap: 5,
  });
  assert.ok(wide.problems.some((p) => /4 in is the usual limit/.test(p)));
  assert.equal(planRailing({ kind: 'guard', points: [{ x: 0, y: 0 }] }).ok, false);
  assert.equal(normalizeRailing({ kind: 'stair', side: 'x' }).side, 'both');
  assert.equal(planRailing({ kind: 'stair', stairId: 'zz' }).ok, false);
});
test('a stair railing climbs with the stair: its rail rises as fast as the nosing line, at the set height above it', () => {
  const sp = stair(),
    r = planRailing({ kind: 'stair', stairId: 's', height: 36, side: 'both' }, { stairs: new Map([['s', sp]]) });
  assert.equal(r.runs.length, 4, 'two flights, two sides');
  assert.equal(r.ok, true, r.problems.join());
  const f = r.runs[0],
    run = Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y),
    rise = f.b.z - f.a.z;
  assert.ok(Math.abs(rise / run - sp.riserHeight / sp.treadDepth) < 1e-3, `slope ${rise / run}`);
  assert.ok(Math.abs(f.a.z - f.a.zb - 3) < 1e-9, '36 in above the nosing line');
  assert.equal(r.runs.filter((x) => x.side === 0).length, 2);
  const top = Math.max(...r.runs.map((x) => x.b.z));
  assert.ok(top > 108 / 12 - 1 && top < 108 / 12 + 3.2, `${top}`);
  assert.ok(planRailing({ kind: 'stair', stairId: 's', height: 40 }, { stairs: new Map([['s', sp]]) }).problems.some((p) => /34 to 38 in/.test(p)));
  assert.equal(planRailing({ kind: 'stair', stairId: 's', side: 'a' }, { stairs: new Map([['s', sp]]) }).runs.length, 2);
});
test('the guard round the stair well leaves open the edge the flight arrives at', () => {
  const sp = stair(),
    pts = openingGuardPoints(sp);
  assert.equal(pts.length, 4);
  const g = planRailing({ kind: 'guard', points: pts });
  assert.equal(g.runs.length, 3);
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 3 && Math.max(...ys) - Math.min(...ys) > 3);
});
test('in the document: a stair with no handrail is a check, a railing clears it; plan, 3D and save', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  app.addLevel({ name: 'Upstairs' });
  const [g, up] = app.levels.map((l) => l.id);
  const sid = app.addArch('stairs', { levelId: g, x: 4, y: 4, width: 40, shape: 'straight' });
  assert.ok(app.view.arch.problems.some((p) => /no handrail/.test(p)));
  const rid = app.addArch('railings', { kind: 'stair', stairId: sid, levelId: g, height: 36 });
  assert.ok(!app.view.arch.problems.some((p) => /no handrail/.test(p)), app.view.arch.problems.join('|'));
  const gid = app.addArch('railings', { kind: 'guard', levelId: up, points: openingGuardPoints(app.view.arch.stairs[0]), height: 36 });
  const svg = archLayers(app.view, { show: { stairs: true }, S: (q) => ({ x: q.x * 10, y: -q.y * 10 }), scale: 10 }).join('');
  assert.match(svg, /class="rail"/);
  assert.match(svg, /data-arch="railings:/);
  assert.match(svg, /class="rail-post"/);
  const nodes = buildArchNodes(app.view.arch, { levels: app.levels }).filter((n) => n.extras?.kind === 'railing');
  assert.equal(nodes.length, 2);
  assert.ok(nodes.every((n) => n.mesh.positions.length > 300));
  const zs = (id) => {
    const n = nodes.find((x) => x.extras.id === id);
    const z = n.mesh.positions.filter((_, i) => i % 3 === 2);
    return [Math.min(...z), Math.max(...z)];
  };
  assert.ok(zs(rid)[1] - zs(rid)[0] > 100, 'the stair rail climbs');
  assert.ok(zs(gid)[0] > 100, 'the guard stands on the upper floor');
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.arch.railings.length, 2);
  app.undo();
  assert.equal(app.view.arch.railings.length, 1);
  assert.equal(app.exportGlb().warnings.length, 0);
});
