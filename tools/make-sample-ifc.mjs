// Writes a sample IFC file (a small house with a door, windows, a bay, a roof and two cabinets) for checking the IFC export in another program.
// Usage: node tools/make-sample-ifc.mjs out.ifc
import { readFileSync, writeFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { defaultConfig } from '../app/catalogUi.js';
import { exportIfc } from '../src/export/ifc.js';
const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));
const app = createApp({ catalog: shop });
app.newRoom(30, 20);
app.updateLevel(app.levels[0].id, { height: 9 });
const ws = Object.values(app.view.project.walls);
app.addOpening(ws[0].id, 'door', 20, 3, 6.67, 0);
app.addOpening(ws[1].id, 'window', 4, 4, 4, 3);
app.addOpening(ws[2].id, 'window', 5, 7, 5, 2, 'bay-45-7x5');
const run = app.view.runs[0].id;
app.place(run, 'SB-TALL', { ...defaultConfig(shop, 'SB-TALL'), height: 96 }, 0);
app.place(run, 'SB-WALL', { ...defaultConfig(shop, 'SB-WALL'), height: 30 }, 40);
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
app.addArch('furniture', { template: 'table', x: 12, y: 8, rotation: 30 });
const r = exportIfc(app.view, { name: 'Sample house' });
writeFileSync(process.argv[2] ?? 'sample.ifc', r.text);
console.log(JSON.stringify(r.counts));
