import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { composeCatalogs } from '../src/catalog/compose.js';
import { buildSheets } from '../app/sheets.js';

const load = (f) => importCatalog(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const mixed = composeCatalogs(load('kraftmaid-2022-23-slice.json'), load('shop-catalog.json'));
const titles = (pages) => pages.map((p) => p.title);
const built = (extra = () => {}) => {
  const app = createApp({ catalog: mixed, name: 'Kitchen <&> "Lee"' });
  app.newRoom(14, 10);
  const run = app.view.runs[0].id;
  app.place(run, 'B1D', defaultConfig(mixed, 'B1D'), 0);
  app.place(run, 'SB-BASE', defaultConfig(mixed, 'SB-BASE'), 24);
  extra(app);
  return app;
};

test('an empty room is a cover and a floor plan', () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(12, 10);
  const pages = buildSheets(app.view, { catalog: mixed, date: '2026-11-12' });
  assert.deepEqual(titles(pages), ['Cover', 'Floor plan', 'Exterior elevations', 'Building sections']);
  assert.match(pages[1].html, /<svg/);
});

test('cabinets add elevations, an item list and (for shop-built ones) a cut list', () => {
  const app = built();
  const pages = buildSheets(app.view, { catalog: mixed, date: '2026-11-12' });
  assert.deepEqual(titles(pages), [
    'Cover',
    'Floor plan',
    'Exterior elevations',
    'Building sections',
    'Elevations',
    'Item list',
    'Cut list summary',
    'Cut list parts',
  ]);
  assert.match(pages[4].html, /Wall 1/);
  assert.match(pages[5].html, /CB24/);
  assert.match(pages[7].html, /Side/);
  pages.forEach((p, i) => {
    assert.equal(p.number, i + 1);
    assert.equal(p.count, pages.length);
    assert.match(p.html, new RegExp(`Sheet ${i + 1} of ${pages.length}`));
    assert.match(p.html, /2026-11-12/);
  });
});

test('countertops, trim and checks get their own sheets only when there is something to say', () => {
  const app = built((a) => {
    a.setSurfaces({ on: true });
    a.setTrim({ on: true });
  });
  const t = titles(buildSheets(app.view, { catalog: mixed }));
  assert.ok(t.includes('Countertops and trim'));
  assert.ok(!t.includes('Checks'));
  const bad = built((a) =>
    a.place(
      a.view.runs[0].id,
      'SB-BASE',
      { ...defaultConfig(mixed, 'SB-BASE'), options: { construction: 'face-frame', doors: '2', drawers: '4', shelves: '0' } },
      72,
    ),
  );
  assert.ok(titles(buildSheets(bad.view, { catalog: mixed })).includes('Checks'));
});

test('long lists run onto more pages and every page says which it is', () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(60, 20);
  const run = app.view.runs[0].id;
  for (let i = 0; i < 28; i++) app.place(run, 'SB-BASE', { ...defaultConfig(mixed, 'SB-BASE'), width: 9 + i }, undefined); // 28 different widths: 28 item-list lines
  const pages = buildSheets(app.view, { catalog: mixed });
  const lists = pages.filter((p) => /^Item list/.test(p.title)),
    parts = pages.filter((p) => /^Cut list parts/.test(p.title));
  assert.ok(lists.length >= 2 && parts.length >= 2, titles(pages).join(', '));
  assert.ok(lists.every((p) => /Item list \d/.test(p.title)));
});

test('names are escaped: no markup from the project or a cabinet gets through', () => {
  const app = built();
  const pages = buildSheets(app.view, { catalog: mixed, projectName: 'Kitchen <img src=x onerror=alert(1)> & "Lee"' });
  for (const p of pages) {
    assert.ok(!/<img/i.test(p.html), p.title);
    assert.ok(!/onerror=alert/.test(p.html.replace(/&lt;img src=x onerror=alert\(1\)&gt;/g, '')));
  }
  assert.match(pages[0].html, /Kitchen &lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;Lee&quot;/);
});

test('an unpriced catalog shows no prices in the item list; a priced one does', () => {
  const app = built();
  assert.ok(!/\$\d/.test(buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Item list').html));
  const priced = JSON.parse(JSON.stringify(load('sample-catalog.json')));
  const a = createApp({ catalog: importCatalog(JSON.stringify(priced)) });
  a.newRoom(12, 10);
  a.place(a.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
  assert.match(buildSheets(a.view, { catalog: importCatalog(JSON.stringify(priced)) }).find((p) => p.title === 'Item list').html, /\$\d/);
});

test('stairs, framing, roof and site each get a sheet when the project has them, in a sensible order', () => {
  const app = built((a) => {
    a.addArch('stairs', { name: 'Main stair', totalRise: 108, x: 1, y: 1 });
    a.addArch('floors', { name: 'First floor', rect: { x0: 0, y0: 0, x1: 14, y1: 10 }, size: '2x8' });
    a.addArch('roofs', {
      name: 'Main roof',
      polygon: [
        { x: -1, y: -1 },
        { x: 15, y: -1 },
        { x: 15, y: 11 },
        { x: -1, y: 11 },
      ],
      type: 'gable',
    });
    const pts = [];
    for (let x = -10; x <= 30; x += 10) for (let y = -10; y <= 20; y += 10) pts.push({ x, y, z: 100 + x / 10 });
    a.setSite({
      points: pts,
      pad: {
        polygon: [
          { x: 0, y: 0 },
          { x: 14, y: 0 },
          { x: 14, y: 10 },
          { x: 0, y: 10 },
        ],
        elevation: 100.5,
      },
    });
  });
  const pages = buildSheets(app.view, { catalog: mixed, date: '2026-11-13' }),
    t = titles(pages);
  for (const name of ['Framing plan', 'Roof plan', 'Stairs: Main stair', 'Site plan']) assert.ok(t.includes(name), name);
  assert.ok(
    t.indexOf('Floor plan') < t.indexOf('Framing plan') &&
      t.indexOf('Framing plan') < t.indexOf('Roof plan') &&
      t.indexOf('Roof plan') < t.indexOf('Stairs: Main stair') &&
      t.indexOf('Stairs: Main stair') < t.indexOf('Site plan') &&
      t.indexOf('Site plan') < t.indexOf('Elevations'),
  );
  const by = (n) => pages.find((p) => p.title === n).html;
  assert.match(by('Framing plan'), /First floor: floor/);
  assert.match(by('Framing plan'), /placeholder values/);
  assert.match(by('Framing plan'), /class="joist/);
  assert.match(by('Roof plan'), /gable, 6:12/);
  assert.match(by('Roof plan'), /squares with 10% waste/);
  assert.match(by('Stairs: Main stair'), /14 risers at 7.714 in/);
  assert.match(by('Stairs: Main stair'), /<polyline/);
  assert.match(by('Stairs: Main stair'), /building department/);
  assert.match(by('Site plan'), /class="contour/);
  assert.match(by('Site plan'), /Cut/);
  assert.ok(
    pages.every((p) => p.count === pages.length),
    'page numbers count them all',
  );
  assert.ok(pages.find((p) => p.title === 'Cover').html.includes('Stairs: Main stair'), 'the cover lists the new sheets');
});
test('a project without them has none of those sheets', () =>
  assert.ok(!titles(buildSheets(built().view, { catalog: mixed })).some((n) => /Framing|Roof|Stairs|Site/.test(n))));

test('a playground gets its own sheet: plan with use zones, equipment schedule, surfacing takeoff and checks', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('play', { template: 'climber', model: 'CL-1', x: 0, y: 0, price: 5000 });
  app.addArch('surfacing', {
    material: 'sand',
    depth: 9,
    points: [
      { x: -6, y: -6 },
      { x: 16, y: -6 },
      { x: 16, y: 16 },
      { x: -6, y: 16 },
    ],
  });
  const pages = buildSheets(app.view, { catalog: mixed });
  const page = pages.find((p) => p.title === 'Playground plan');
  assert.ok(page, 'the sheet exists');
  assert.match(page.html, /class="play-zone/);
  assert.match(page.html, /CL-1/);
  assert.match(page.html, /484 sq ft/);
  assert.match(page.html, /protects to 4 ft but the fall height is 6 ft/);
  assert.ok(pages.find((p) => p.title === 'Cover').html.includes('Playground plan'), 'the cover lists it');
  assert.ok(!titles(buildSheets(createApp({ catalog: mixed }).view, { catalog: mixed })).includes('Playground plan'));
});

test('plants get a planting plan sheet with the schedule', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('plants', { species: 'boxwood', x: 0, y: 0, price: 30 });
  app.addArch('plants', { species: 'boxwood', x: 4, y: 0, price: 30 });
  app.addArch('plants', { species: 'red-maple', x: 20, y: 20 });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Planting plan');
  assert.ok(page);
  assert.match(page.html, /Buxus sempervirens/);
  assert.match(page.html, /<td class="n">2<\/td><td>Boxwood/);
  assert.match(page.html, /Plants: \$60\.00/);
  assert.match(page.html, /class="plant-mature/);
});

test('hardscape gets a hardscape plan sheet with the takeoff', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('hardscape', {
    type: 'patio',
    material: 'pavers',
    price: 12,
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
  });
  app.addArch('hardscape', {
    type: 'stones',
    points: [
      { x: 0, y: 12 },
      { x: 10, y: 12 },
    ],
  });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Hardscape plan');
  assert.ok(page);
  assert.match(page.html, /Concrete pavers 4 x 8 in/);
  assert.match(page.html, /5 stones/);
  assert.match(page.html, /Hardscape: \$1200\.00/);
  assert.match(page.html, /class="hard hard-pavers/);
});

test('beds and lawns are listed on the planting plan', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('beds', {
    kind: 'lawn',
    price: 0.6,
    points: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 50 },
      { x: 0, y: 50 },
    ],
  });
  app.addArch('beds', {
    species: 'creeping-phlox',
    spacing: 12,
    points: [
      { x: 40, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 6 },
      { x: 40, y: 6 },
    ],
  });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Planting plan');
  assert.ok(page);
  assert.match(page.html, /150 rolls Sod/);
  assert.match(page.html, /57 each Creeping phlox/);
  assert.match(page.html, /Beds and lawn: \$900\.00/);
  assert.match(page.html, /class="bed-plant"/);
});

test('fences get a fences and walls sheet with an elevation of each run', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('fences', {
    style: 'privacy',
    points: [
      { x: 0, y: 0 },
      { x: 24, y: 0 },
    ],
    gates: [{ at: 10, width: 4 }],
  });
  app.addArch('fences', {
    style: 'wall',
    height: 3,
    points: [
      { x: 0, y: 10 },
      { x: 20, y: 10 },
    ],
  });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Fences and walls');
  assert.ok(page);
  assert.equal((page.html.match(/class="fence-profile"/g) ?? []).length, 2);
  assert.match(page.html, /Gates/);
  assert.match(page.html, /Wall block 16 x 6 in face/);
  assert.match(page.html, /class="fence-post"/);
});

test('a pool gets a water features sheet and a barrier problem without a fence', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('water', {
    kind: 'pool',
    name: 'Pool',
    points: [
      { x: 0, y: 0 },
      { x: 32, y: 0 },
      { x: 32, y: 16 },
      { x: 0, y: 16 },
    ],
  });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Pools and water features');
  assert.ok(page);
  assert.match(page.html, /gal/);
  assert.match(page.html, /needs a barrier at least 48 in/);
  assert.match(page.html, /class="water water-pool/);
  // a closed metal fence 5 ft high round it clears the problem
  app.addArch('fences', {
    style: 'metal',
    height: 5,
    points: [
      { x: -5, y: -5 },
      { x: 37, y: -5 },
      { x: 37, y: 21 },
      { x: -5, y: 21 },
      { x: -5, y: -5 },
    ],
  });
  assert.ok(!app.view.arch.problems.some((t) => /needs a barrier/.test(t)));
});

test('sprinklers get an irrigation plan with the zone schedule and system settings', () => {
  const app = createApp({ catalog: mixed });
  for (const [x, y] of [
    [0, 0],
    [12, 0],
    [12, 12],
    [0, 12],
  ])
    app.addArch('sprinklers', { type: 'spray', zone: 1, x, y, radius: 12 });
  app.addArch('irrPipes', {
    zone: 1,
    size: 1,
    points: [
      { x: -10, y: 0 },
      { x: 12, y: 0 },
    ],
  });
  app.setIrrigation({ staticPsi: 55, supplyGpm: 12 });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Irrigation plan');
  assert.ok(page);
  assert.match(page.html, /Zone 1/);
  assert.match(page.html, /9\.56 gpm/);
  assert.match(page.html, /55 psi static/);
  assert.match(page.html, /Spray heads/);
  assert.match(page.html, /class="irr-throw"/);
  assert.equal(app.view.arch.irrigation.zones[0].minutesPerWeek, 69);
});

test('landscape lights get a lighting plan with fixtures, circuits and energy', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('lights', { type: 'transformer', x: 0, y: 0, rating: 150 });
  for (const x of [10, 20, 30]) app.addArch('lights', { type: 'path', x, y: 0, circuit: 1 });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Lighting plan');
  assert.ok(page);
  assert.match(page.html, /Path light/);
  assert.match(page.html, /12 V/);
  assert.match(page.html, /kWh a year/);
  assert.match(page.html, /class="light-cable/);
  assert.equal(app.view.arch.lighting.transformers[0].load, 9);
});

test('the planting plan says what age the plants are drawn at', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('plants', { species: 'boxwood', x: 0, y: 0 });
  app.setGrowthYears(5);
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Planting plan');
  assert.match(page.html, /drawn 5 years after planting/);
});

test('outdoor structures get a sheet with their takeoff and notes', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('structures', { type: 'pergola', x: 0, y: 0 });
  app.addArch('structures', { type: 'shed', x: 30, y: 0, width: 16, depth: 14 });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Outdoor structures');
  assert.ok(page);
  assert.match(page.html, /Rafters at 16 in/);
  assert.match(page.html, /224 sq ft/);
  assert.match(page.html, /class="st-post"/);
  assert.equal(app.view.arch.structures.length, 2);
});

test('proposed grading gets a grading plan with spots and earthwork', () => {
  const app = createApp({ catalog: mixed });
  const pts = [];
  for (let x = 0; x <= 100; x += 20) for (let y = 0; y <= 100; y += 20) pts.push({ x, y, z: 100 + 0.02 * x });
  app.setSite({
    points: pts,
    pad: {
      polygon: [
        { x: 40, y: 40 },
        { x: 60, y: 40 },
        { x: 60, y: 60 },
        { x: 40, y: 60 },
      ],
      elevation: 101,
    },
    grading: { on: true },
  });
  app.addArch('spots', { name: 'Drive', x: 90, y: 90, z: 103 });
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Grading plan');
  assert.ok(page);
  assert.match(page.html, /Drive/);
  assert.match(page.html, /fill 1.2 ft/);
  assert.match(page.html, /cu yd/);
  assert.match(page.html, /class="contour-prop/);
  assert.match(page.html, /class="slope-arrow/);
});

test('a driveway on a surveyed slope shows its grade and notes a steep one', () => {
  const app = createApp({ catalog: mixed });
  const pts = [];
  for (let x = 0; x <= 100; x += 20) for (let y = 0; y <= 100; y += 20) pts.push({ x, y, z: 100 + 0.2 * y });
  app.setSite({
    points: pts,
    pad: {
      polygon: [
        { x: 70, y: 70 },
        { x: 90, y: 70 },
        { x: 90, y: 90 },
        { x: 70, y: 90 },
      ],
      elevation: 116,
    },
  });
  app.addArch('hardscape', {
    type: 'driveway',
    points: [
      { x: 10, y: 10 },
      { x: 22, y: 10 },
      { x: 22, y: 50 },
      { x: 10, y: 50 },
    ],
  });
  const hp = app.view.arch.hardscape[0];
  assert.equal(hp.grade.running, 20);
  assert.ok(app.view.arch.notes.some((t) => /20 % at its steepest/.test(t)));
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Hardscape plan');
  assert.match(page.html, /20 % \/ 0 %/);
});

test('drainage: a swale shapes the proposed ground and a drainage plan lists the pipes and the runoff', () => {
  const app = createApp({ catalog: mixed });
  const pts = [];
  for (let x = 0; x <= 100; x += 20) for (let y = 0; y <= 100; y += 20) pts.push({ x, y, z: 100 - 0.02 * x });
  app.setSite({
    points: pts,
    pad: {
      polygon: [
        { x: 40, y: 40 },
        { x: 60, y: 40 },
        { x: 60, y: 60 },
        { x: 40, y: 60 },
      ],
      elevation: 100,
    },
  });
  app.addArch('swales', {
    name: 'Back swale',
    depth: 1,
    points: [
      { x: 10, y: 80 },
      { x: 90, y: 80 },
    ],
  });
  app.addArch('drains', { kind: 'basin', x: 90, y: 20, depth: 2 });
  app.addArch('drainRuns', {
    name: 'Downspout run',
    size: 4,
    serves: 600,
    points: [
      { x: 62, y: 20 },
      { x: 90, y: 20 },
    ],
  });
  const v = app.view.arch;
  assert.ok(v.grading, 'a swale switches the proposed ground on');
  // the swale bottom is a foot below the ground in the proposed surface
  assert.ok(Math.abs(v.grading.proposed.elevationAt(50, 80) - (100 - 0.02 * 50 - 1)) < 0.01);
  assert.equal(v.drainage.swales[0].slope, 2);
  assert.ok(v.drainage.runs[0].slope > 1);
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Drainage plan');
  assert.ok(page);
  assert.match(page.html, /Downspout run/);
  assert.match(page.html, /rational method/);
  assert.match(page.html, /class="swale swale-swale/);
});

test('the earthwork report lists cut, fill and topsoil by area', () => {
  const app = createApp({ catalog: mixed });
  const pts = [];
  for (let x = 0; x <= 100; x += 20) for (let y = 0; y <= 100; y += 20) pts.push({ x, y, z: 100 + 0.02 * x });
  app.setSite({
    points: pts,
    pad: {
      polygon: [
        { x: 40, y: 40 },
        { x: 60, y: 40 },
        { x: 60, y: 60 },
        { x: 40, y: 60 },
      ],
      elevation: 101,
    },
    grading: { on: true },
  });
  app.addArch('earthAreas', {
    name: 'Back yard',
    points: [
      { x: 70, y: 10 },
      { x: 95, y: 10 },
      { x: 95, y: 30 },
      { x: 70, y: 30 },
    ],
  });
  const E = app.view.arch.earthwork;
  assert.ok(E);
  assert.deepEqual(
    E.rows.map((r) => r.name),
    ['Building pad', 'Back yard', 'Whole graded site'],
  );
  // the pad is 400 sq ft: 6 in of topsoil is 7.41 cu yd
  assert.equal(E.rows[0].topsoilYards, 7.41);
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Earthwork report');
  assert.ok(page);
  assert.match(page.html, /Back yard/);
  assert.match(page.html, /truck load/);
});

test('the electrical plan sheet has the legend, the circuits and the checks', () => {
  const app = createApp({ catalog: mixed });
  const l = app.addArch('electric', { type: 'light', x: 5, y: 5, circuit: 2 });
  app.addArch('electric', { type: 'switch', x: 1, y: 1, circuit: 2, controls: [l] });
  app.addArch('electric', { type: 'switch3', x: 2, y: 1, circuit: 2, controls: [l] });
  const E = app.view.arch.electrical;
  assert.equal(E.legs.length, 2);
  assert.match(app.view.arch.problems.join(' '), /Electrical: .*work in pairs/);
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Electrical plan');
  assert.ok(page);
  assert.match(page.html, /Ceiling light/);
  assert.match(page.html, /class="elec-leg"/);
  assert.match(page.html, /work in pairs/);
});

test('the lumber list packs the wall framing onto stock boards with a cut plan', () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(14, 10);
  app.setWallFraming({ on: true });
  const L = app.view.arch.lumber;
  assert.ok(L);
  assert.deepEqual(L.sources, ['Walls']);
  // packing never buys more than a board for each cut
  assert.ok(L.totals.boardFeet <= L.totals.naiveBoardFeet);
  // the precut studs are bought precut
  assert.ok(L.groups.some((g) => g.rows.some((r) => /^precut/.test(r.label))));
  const pages = buildSheets(app.view, { catalog: mixed });
  const page = pages.find((p) => p.title === 'Lumber list');
  assert.ok(page);
  assert.match(page.html, /less than buying a board for each cut/);
  assert.ok(pages.some((p) => /^Cut plan/.test(p.title)));
  // the settings change the list: without precut studs, none are listed precut
  app.setLumber({ precut: false });
  assert.ok(!app.view.arch.lumber.groups.some((g) => g.rows.some((r) => /^precut/.test(r.label))));
});

test('the cost report prices the takeoff and the packed lumber from the price book', async () => {
  const { projectCosts } = await import('../src/arch/costReport.js');
  const app = createApp({ catalog: mixed });
  app.newRoom(14, 10);
  app.setWallFraming({ on: true });
  // no prices yet: no cost report sheet
  assert.ok(!buildSheets(app.view, { catalog: mixed }).some((p) => /^Cost report/.test(p.title)));
  const P = projectCosts(app.view);
  const studs = P.rows.find((r) => r.section === 'Framing lumber (packed)' && /precut/.test(r.item));
  assert.ok(studs);
  app.setCosts({ prices: { [studs.key]: { price: 4, hours: 0.25 } }, labourRate: 60, markupPct: 10 });
  const R = projectCosts(app.view).report;
  assert.equal(R.totals.material, studs.qty * 4);
  assert.equal(R.totals.labour, studs.qty * 0.25 * 60);
  assert.equal(R.totals.total, Math.round((studs.qty * 4 + studs.qty * 15) * 1.1 * 100) / 100);
  const pages = buildSheets(app.view, { catalog: mixed });
  const page = pages.find((p) => /^Cost report/.test(p.title));
  assert.ok(page);
  assert.match(page.html, /Markup \(10 %\)/);
  assert.match(page.html, /no price/);
  // a price set to null is forgotten
  app.setCosts({ prices: { [studs.key]: null } });
  assert.equal(projectCosts(app.view).report.priced, 0);
});

test('the plumbing plan sheet has the fixture schedule, the runs and the checks', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('fixtures', { type: 'toilet', x: 2, y: 1 });
  app.addArch('fixtures', { type: 'lavatory', x: 5, y: 1 });
  app.addArch('plumbRuns', {
    kind: 'drain',
    size: 2,
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
  });
  const P = app.view.arch.plumbing;
  assert.equal(P.runs[0].dfu, 4);
  assert.match(app.view.arch.problems.join(' '), /Plumbing: Drain: a drain serving a toilet needs to be at least 3 in/);
  assert.match(app.view.arch.problems.join(' '), /there is no vent/);
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Plumbing plan');
  assert.ok(page);
  assert.match(page.html, /Toilet \(1.6 gpf tank\)/);
  assert.match(page.html, /class="plumb-line"/);
  assert.match(page.html, /4 DFU/);
});

test('the HVAC plan sheet has the schedule, the ducts with their velocity and the checks', () => {
  const app = createApp({ catalog: mixed });
  app.addArch('hvac', { type: 'supply', x: 2, y: 1, cfm: 200 });
  app.addArch('hvac', { type: 'supply', x: 8, y: 1, cfm: 200 });
  app.addArch('hvac', { type: 'furnace', x: 0, y: 10, tons: 0.5 });
  app.addArch('ducts', {
    kind: 'supply',
    size: 8,
    trunk: true,
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
  });
  const M = app.view.arch.mechanical;
  assert.equal(M.ducts[0].cfm, 400);
  const t = app.view.arch.problems.join(' | ');
  assert.match(t, /HVAC: Supply duct: 400 CFM in 8 in round runs at 1146 fpm/);
  assert.match(t, /HVAC: .*it has supplies but no return grille/);
  assert.match(t, /HVAC: The equipment is 0.5 tons \(about 200 CFM\) for 400 CFM/);
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'HVAC plan');
  assert.ok(page);
  assert.match(page.html, /class="duct-body"/);
  assert.match(page.html, /1146 fpm/);
  assert.match(page.html, /not a Manual J/);
});

test('the load path traces the upper walls onto the walls below and finds a post with nothing under it', () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(20, 12);
  app.addLevel({ name: 'Upper', copyWalls: true });
  app.setLoadPath(true);
  const LP = app.view.arch.loadPath;
  assert.ok(LP);
  assert.equal(LP.gaps.length, 0);
  const upper = app.levels.find((l) => l.name === 'Upper');
  app.addArch('loads', { name: 'Post 1', x: 10, y: 6, levelId: upper.id });
  assert.match(app.view.arch.problems.join(' | '), /Load path: Post 1 on Upper has nothing under it/);
  const pages = buildSheets(app.view, { catalog: mixed });
  const page = pages.find((p) => /^Load path/.test(p.title));
  assert.ok(page);
  assert.match(page.html, /class="lp-bearing"/);
  assert.match(page.html, /Sits on/);
  // turning tracing off: the post keeps the trace on
  app.setLoadPath(false);
  assert.ok(app.view.arch.loadPath, 'posts keep the trace on');
});

test('the code check sheet lists every rule, the exit door and hallway checks, and what to fix', () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(20, 12);
  const room = app.view.rooms[0];
  app.setRoomProps(room.key, { use: 'living', name: 'Living' });
  const C = app.view.arch.codeCheck;
  assert.ok(C);
  const exit = C.rules.find((r) => r.id === 'exit');
  assert.equal(exit.status, 'issues');
  assert.match(app.view.arch.problems.join(' '), /Code: There is no outside door/);
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Code check');
  assert.ok(page);
  assert.match(page.html, /IRC R311.2/);
  assert.match(page.html, /1 to fix/);
  assert.match(page.html, /nothing to check/);
});

test('the energy envelope sheet appears once a climate zone is set and runs the UA check', () => {
  const app = createApp({ catalog: mixed });
  app.newRoom(20, 12);
  assert.ok(app.view.arch.energy);
  assert.ok(!buildSheets(app.view, { catalog: mixed }).some((p) => p.title === 'Energy envelope'));
  app.setEnergy({ zone: 5, u: { ceiling: 0.024, wall: 0.045 } });
  const E = app.view.arch.energy;
  assert.ok(E.rows.some((r) => r.part === 'ceiling' && r.area > 0));
  // a bare room has only a ceiling and walls, both with U-factors at the table's values: the check passes
  assert.equal(E.check.ok, true);
  const page = buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Energy envelope');
  assert.ok(page);
  assert.match(page.html, /Climate zone 5/);
  assert.match(page.html, /not a REScheck file/);
});
