import test from 'node:test';
import assert from 'node:assert/strict';
import { tileLayout, finishSchedule, normalizeFinish } from '../src/arch/finishes.js';

const sq = (x0, y0, w, h) => [
  { x: x0, y: y0 },
  { x: x0 + w, y: y0 },
  { x: x0 + w, y: y0 + h },
  { x: x0, y: y0 + h },
];

test('finish settings are bounded', () => {
  const f = normalizeFinish({ pattern: 'zigzag', wallColor: 'blue', ceilingColor: '#FFFFFF', coats: 9 });
  assert.equal(f.pattern, null);
  assert.equal(f.wallColor, null);
  assert.equal(f.ceilingColor, '#ffffff');
  assert.equal(f.coats, 4);
});

test('a straight lay of 12 in tiles in a 10 x 8 room laid from the centre', () => {
  const t = tileLayout(sq(0, 0, 10, 8), { pattern: 'straight', tileW: 12, tileL: 12, grout: 0 });
  // 10 x 8 ft centred on whole feet: 80 full tiles, nothing cut
  assert.equal(t.full, 80);
  assert.equal(t.cut, 0);
  assert.equal(t.tiles, 88);
  assert.ok(t.lines.length > 0);
  // a 10.5 ft room laid from the centre: ten full columns and a 3 in sliver cut at each end
  const odd = tileLayout(sq(0, 0, 10.5, 8), { pattern: 'straight', tileW: 12, tileL: 12, grout: 0 });
  assert.equal(odd.full, 80);
  assert.equal(odd.cut, 16);
  assert.equal(tileLayout(sq(0, 0, 10, 8), {}), null);
});

test('diagonal and herringbone count more cuts and more waste; boxes round up', () => {
  const d = tileLayout(sq(0, 0, 10, 8), { pattern: 'diagonal', tileW: 12, tileL: 12, grout: 0, tilesPerBox: 15 });
  assert.ok(d.cut > 0);
  assert.equal(d.tiles, Math.ceil((d.full + d.cut) * 1.15 - 1e-9));
  assert.equal(d.boxes, Math.ceil(d.tiles / 15));
  const h = tileLayout(sq(0, 0, 10, 8), { pattern: 'herringbone', tileW: 3, tileL: 12, grout: 0 });
  // about 80 sq ft of 3 x 12 in planks (4 a sq ft): over 300 pieces
  assert.ok(h.full + h.cut > 300);
  const r = tileLayout(sq(0, 0, 10, 8), { pattern: 'running', tileW: 12, tileL: 24, grout: 0 });
  assert.ok(r.cut > 0);
});

test('the schedule: paint net of openings, baseboard stopping at doors, crown, and totals by colour', () => {
  const rooms = [
    {
      interior: sq(0, 0, 12, 10),
      area: 120,
      walls: ['a'],
      props: { name: 'Den', finish: { wallColor: '#aabbcc', ceilingColor: '#ffffff', base: 'colonial', crown: 'cove', coats: 2 } },
    },
    { interior: sq(20, 0, 10, 10), area: 100, walls: ['b'], props: { name: 'Bed', finish: { wallColor: '#aabbcc' } } },
    { interior: sq(40, 0, 10, 10), area: 100, walls: [], props: { name: 'Plain' } },
  ];
  const openings = [
    { wallId: 'a', kind: 'door', width: 3, height: 6.75 },
    { wallId: 'a', kind: 'window', width: 4, height: 4 },
  ];
  const S = finishSchedule(rooms, { openings, walls: { a: {}, b: {} }, height: () => 8 });
  assert.equal(S.rows.length, 2);
  const den = S.rows[0];
  // 44 ft x 8 ft = 352, less 20.25 + 16 = 315.75 sq ft; two coats at 350 sq ft a gallon: 1.8 gallons
  assert.equal(den.wallArea, 315.75);
  assert.equal(den.wallGallons, 1.8);
  assert.equal(den.ceilingGallons, 0.69);
  assert.equal(den.baseFeet, 41);
  assert.equal(den.crownFeet, 44);
  const blue = S.paint.find((p) => p.color === '#aabbcc');
  // the bed: 40 x 8 = 320 sq ft, two coats: 1.83 gallons; with the den 3.63, buy 4
  assert.equal(blue.gallons, 3.63);
  assert.equal(blue.buy, 4);
  assert.deepEqual(
    S.trim.map((t) => t.item),
    ['Base: Colonial 3.5 in', 'Crown: Cove'],
  );
});

test('the finish schedule sheet: a tiled, painted room with trim', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApp } = await import('../app/store.js');
  const { importCatalog } = await import('../src/catalog/catalog.js');
  const { buildSheets } = await import('../app/sheets.js');
  const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  assert.equal(app.view.arch.finishes, null);
  app.setRoomProps(app.view.rooms[0].key, { name: 'Bath', finish: { pattern: 'straight', tileW: 12, tileL: 24, wallColor: '#d8e4ec', base: 'square' } });
  const F = app.view.arch.finishes;
  assert.equal(F.rows[0].name, 'Bath');
  assert.ok(F.rows[0].tiles.tiles > 40);
  const page = buildSheets(app.view, { catalog }).find((p) => p.title === 'Finish schedule');
  assert.ok(page);
  assert.match(page.html, /class="fin-grout"/);
  assert.match(page.html, /#d8e4ec/);
  assert.match(page.html, /Base: Square edge/);
});
