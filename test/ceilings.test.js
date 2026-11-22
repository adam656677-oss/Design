import test from 'node:test';
import assert from 'node:assert/strict';
import { ceilingPlan, planSoffit, normalizeSoffit } from '../src/arch/ceilings.js';

const sq = (x0, y0, w, h) => [
  { x: x0, y: y0 },
  { x: x0 + w, y: y0 },
  { x: x0 + w, y: y0 + h },
  { x: x0, y: y0 + h },
];
const room = (props, w = 12, h = 10) => ({ interior: sq(0, 0, w, h), levelId: 'L1', props: { name: 'Room', ...props } });

test('a tray ceiling: its raised middle inset from the walls', () => {
  const c = ceilingPlan([room({ ceilingKind: 'tray', ceilingHeight: 9, trayInset: 2, trayRise: 12 })]);
  const r = c.rooms[0];
  assert.equal(r.label, 'Tray: 9 ft, 10 ft in the middle');
  const xs = r.tray.map((p) => p.x),
    ys = r.tray.map((p) => p.y);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [2, 10, 2, 8]);
  // an inset too deep for the room
  assert.match(ceilingPlan([room({ ceilingKind: 'tray', trayInset: 5 })]).problems[0], /leaves no raised middle/);
  // the same tray from a clockwise outline
  const cw = ceilingPlan([{ interior: [...sq(0, 0, 12, 10)].reverse(), props: { ceilingKind: 'tray', trayInset: 2 } }]).rooms[0];
  assert.ok(Math.min(...cw.tray.map((p) => p.x)) > 1.99);
});

test('coffers, vaults and flat ceilings', () => {
  const cof = ceilingPlan([room({ ceilingKind: 'coffered', cofferSpacing: 4 })], { wallHeight: () => 8 }).rooms[0];
  // lines at x 4 and 8, y 4 and 8
  assert.equal(cof.coffers.length, 4);
  assert.equal(cof.label, 'Coffered: 8 ft, beams every 4 ft');
  const v = ceilingPlan([room({ ceilingKind: 'vaulted', ceilingHeight: 8, peakHeight: 13 })]).rooms[0];
  assert.deepEqual(v.ridge, { a: { x: 0, y: 5 }, b: { x: 12, y: 5 } });
  assert.equal(v.peak, 13);
  assert.match(ceilingPlan([room({ ceilingKind: 'cathedral', ceilingHeight: 9, peakHeight: 9 })]).problems[0], /not above the walls/);
  assert.equal(ceilingPlan([room({})]).rooms[0].label, '8 ft');
  assert.equal(ceilingPlan([{ interior: sq(0, 0, 2, 2) }]).rooms.length, 0);
});

test('soffits: underside height checks', () => {
  assert.equal(normalizeSoffit({ bottom: 2 }).bottom, 4);
  assert.match(planSoffit({ bottom: 6 }).problems[0], /6 ft 4 in at the lowest/);
  assert.match(planSoffit({ bottom: 6.5 }).notes[0], /under 7 ft/);
  const ok = planSoffit({ bottom: 7.5, points: sq(0, 0, 6, 2) });
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.area, 12);
});

test('the ceiling plan sheet: a tray room and a soffit, drawn and listed', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApp } = await import('../app/store.js');
  const { importCatalog } = await import('../src/catalog/catalog.js');
  const { buildSheets } = await import('../app/sheets.js');
  const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  const app = createApp({ catalog });
  app.newRoom(16, 12);
  assert.equal(app.view.arch.ceilings, null);
  app.setRoomProps(app.view.rooms[0].key, { name: 'Den', ceilingKind: 'tray', ceilingHeight: 9 });
  app.addArch('soffits', { name: 'Duct soffit', bottom: 6, points: sq(1, 1, 6, 2) });
  const C = app.view.arch.ceilings;
  assert.equal(C.rooms[0].label, 'Tray: 9 ft, 10 ft in the middle');
  assert.match(app.view.arch.problems.join(' | '), /Duct soffit: Its underside is 6 ft/);
  const page = buildSheets(app.view, { catalog }).find((p) => p.title === 'Ceiling plan');
  assert.ok(page);
  assert.match(page.html, /class="clg-tray"/);
  assert.match(page.html, /Duct soffit at 6 ft/);
});
