import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';

const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));
const room = () => { const app = createApp({ catalog: shop }); app.newRoom(14, 10); return app; };

test('a cabinet no taller than the wall raises nothing; a taller one is a check naming the excess', () => {
  const app = room(); const run = app.view.runs[0].id;
  app.place(run, 'SB-TALL', { ...defaultConfig(shop, 'SB-TALL'), height: 96 }, 0);              // exactly the 8 ft wall
  assert.equal(app.view.warnings.length, 0);
  app.place(run, 'SB-WALL', { ...defaultConfig(shop, 'SB-WALL'), height: 48 }, 30);             // mounted at 54 in: top at 102
  assert.equal(app.view.warnings.length, 1);
  assert.match(app.view.warnings[0], /^CW\d+x48 \(wall 1\): 6\.0 in too tall, its top is at 102 in and the wall is 96 in high$/);
});

test('undoing the placement clears the check', () => {
  const app = room(); const run = app.view.runs[0];
  app.place(run.id, 'SB-TALL', { ...defaultConfig(shop, 'SB-TALL'), height: 96 }, 0);
  const wall = Object.values(app.view.project.walls).find((w) => w.id === run.wallId);
  assert.equal(wall.height, 8);
  app.place(run.id, 'SB-WALL', { ...defaultConfig(shop, 'SB-WALL'), height: 48 }, 30);
  assert.equal(app.view.warnings.length, 1);
  app.undo(); assert.equal(app.view.warnings.length, 0);
});
