import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOpeningCatalog, parseUnitCode, OPENING_CATALOG_TEMPLATE } from '../src/core/openingCatalog.js';
import { openingType, openingTypesFor, setCustomOpeningTypes, normalizeOpeningType, casingFeet, casingById, CASINGS } from '../src/core/openingLibrary.js';

test('unit-size codes read as feet and inches: 3050 is 3 ft 0 in by 5 ft 0 in, 2036 is 2 ft 0 in by 3 ft 6 in', () => {
  assert.deepEqual(parseUnitCode('3050'), { width: 36, height: 60 });
  assert.deepEqual(parseUnitCode('2036'), { width: 24, height: 42 });
  assert.deepEqual(parseUnitCode('3068'), { width: 36, height: 80 });
  assert.deepEqual(parseUnitCode('30510'), { width: 36, height: 70 });
  assert.equal(parseUnitCode('12'), null);
  assert.equal(parseUnitCode('30120'), null);
});
test('the template parses to three types with the rough opening from the unit plus 1/2 in or as given', () => {
  const r = parseOpeningCatalog(OPENING_CATALOG_TEMPLATE);
  assert.equal(r.skipped.length, 0, JSON.stringify(r.skipped));
  assert.equal(r.types.length, 3);
  const dh = r.types[0];
  assert.equal(dh.id, 'example-maker-series-a-dh3050');
  assert.equal(dh.kind, 'window');
  assert.ok(Math.abs(dh.width - 36.5 / 12) < 1e-9 && Math.abs(dh.height - 60.5 / 12) < 1e-9);
  assert.equal(dh.group, 'Example Maker Series A');
  assert.equal(dh.grid.rows, 2);
  assert.ok(Math.abs(r.types[1].width - 24.5 / 12) < 1e-9, 'the rough opening given wins');
  assert.equal(r.types[2].kind, 'door');
  assert.equal(r.types[2].sill, 0);
  assert.equal(r.types[2].glazing, 0.5);
});
test('bad rows are skipped with their line number and the reason, good rows still come in', () => {
  const r = parseOpeningCatalog(
    [
      'maker,series,sku,kind,unit,operation',
      'A,S,1,window,3050,double-hung',
      'A,S,2,gate,3050,',
      'A,S,,window,3050,',
      'A,S,4,window,,casement',
      'A,S,5,window,3050,teleport',
      'A,S,1,window,3050,double-hung',
      'A,S,7,window,9999,',
    ].join('\n'),
  );
  assert.equal(r.types.length, 1);
  assert.deepEqual(
    r.skipped.map((s) => s.line),
    [3, 4, 5, 6, 7, 8],
  );
  assert.match(r.skipped[0].reason, /not door or window/);
  assert.match(r.skipped[1].reason, /no sku/);
  assert.match(r.skipped[2].reason, /no size/);
  assert.match(r.skipped[3].reason, /operation/);
  assert.match(r.skipped[4].reason, /twice/);
});
test('quoted fields, comments, blank lines and a byte-order mark are handled; a file without columns is refused', () => {
  const r = parseOpeningCatalog('﻿kind,sku,name,unit_width_in,unit_height_in\n# a comment\n\nwindow,X1,"Picture, 4 x 4",48,48\n');
  assert.equal(r.types.length, 1);
  assert.equal(r.types[0].name, 'Picture, 4 x 4');
  assert.throws(() => parseOpeningCatalog('a,b\n1,2'), /name the columns/);
});
test('imported types are found by id once registered, listed with the built-ins, and dropped when cleared', () => {
  const r = parseOpeningCatalog(OPENING_CATALOG_TEMPLATE);
  assert.equal(openingType(r.types[0].id), null);
  setCustomOpeningTypes(r.types);
  try {
    assert.equal(openingType(r.types[0].id).sku, 'DH3050');
    assert.ok(openingTypesFor('window').some((x) => x.id === r.types[0].id));
    assert.ok(openingTypesFor('door').some((x) => x.id === r.types[2].id));
    assert.ok(openingTypesFor('window').length > 14);
  } finally {
    setCustomOpeningTypes([]);
  }
  assert.equal(openingType(r.types[0].id), null);
});
test('a type with an impossible size or an unknown kind is refused, an unknown operation falls back', () => {
  assert.equal(normalizeOpeningType({ id: 'a', kind: 'window', width: 100, height: 3 }), null);
  assert.equal(normalizeOpeningType({ id: 'a', kind: 'gate', width: 3, height: 3 }), null);
  assert.equal(normalizeOpeningType({ kind: 'window', width: 3, height: 3 }), null);
  assert.equal(normalizeOpeningType({ id: 'a', kind: 'window', width: 3, height: 3, operation: 'x' }).operation, 'fixed');
});
test('casing: lineal feet per side from the head, the jambs, and for a craftsman casing the head cap, stool and apron', () => {
  const win = { kind: 'window', width: 3, height: 5 },
    door = { kind: 'door', width: 3, height: 6.67 };
  assert.equal(casingFeet(win, 'colonial-2.25'), 13);
  assert.equal(casingFeet(win, 'craftsman-3.5'), 3 + 10 + 6 + 3);
  assert.equal(casingFeet(door, 'craftsman-3.5'), 3 + 13.34 + 3);
  assert.equal(casingFeet(win, 'none'), 0);
  assert.equal(casingFeet(win, undefined), 0);
  assert.equal(casingById('nope'), null);
  assert.ok(CASINGS.every((c) => c.id && c.name));
});

import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildSheets } from '../app/sheets.js';
import { exteriorElevation } from '../src/arch/houseViews.js';
import { buildOpeningParts } from '../src/export/openingMesh.js';
import { planView } from '../app/planView.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));

test('an imported catalog lives in the project: it is listed, used, saved, loaded, replaced and removed, with undo', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const wid = app.view.runs[0].wallId;
  const r = parseOpeningCatalog(OPENING_CATALOG_TEMPLATE);
  assert.equal(app.importOpeningTypes(r.types), 3);
  assert.ok(openingTypesFor('window').some((x) => x.sku === 'DH3050'));
  app.addOpening(wid, 'window', 3, undefined, undefined, undefined, 'example-maker-series-a-dh3050');
  const op = Object.values(app.view.project.openings)[0];
  assert.ok(Math.abs(op.width - 36.5 / 12) < 1e-9);
  assert.equal(app.view.openings.rows[0].name, 'Double-hung 3050 (Example Maker DH3050)');
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(again.openingLibrary.length, 3);
  assert.ok(openingTypesFor('window').some((x) => x.sku === 'DH3050'));
  assert.equal(app.importOpeningTypes(r.types), 3);
  assert.equal(app.openingLibrary.length, 3, 'the same ids replace, they do not pile up');
  app.removeOpeningCatalog('Example Maker Series A');
  assert.equal(app.openingLibrary.length, 1);
  assert.throws(() => app.removeOpeningCatalog('Nobody'), /No catalog/);
  app.undo();
  assert.equal(app.openingLibrary.length, 3);
  assert.throws(() => app.importOpeningTypes([]), /nothing to import/);
});
test('casing is chosen per opening, inside and outside, shows in the elevation, the 3D parts and the schedule', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const wid = app.view.runs[0].wallId;
  app.addOpening(wid, 'window', 3, undefined, undefined, undefined, 'win-dh-3660');
  const id = Object.keys(app.view.project.openings)[0];
  app.updateOpening(id, { casing: 'craftsman-3.5', casingOut: 'brickmould-2' });
  assert.equal(app.view.project.openings[id].casing, 'craftsman-3.5');
  assert.throws(() => app.updateOpening(id, { casing: 'gold' }), /Unknown casing/);
  const e = exteriorElevation(app.view, 'south'),
    cs = e.items.filter((i) => i.kind === 'casing');
  assert.equal(cs.length, 3, 'brickmould has a head and two jambs, no apron');
  assert.ok(cs[0].x1 - cs[0].x0 > 3);
  const parts = buildOpeningParts(app.view.project.walls[wid], app.view.project.openings[id], 0),
    cas = parts.find((p) => p.name === 'casing');
  assert.ok(cas);
  assert.equal(cas.mesh.length, 4 + 3, 'inside: head, 2 jambs and the apron; outside: head and 2 jambs');
  const rows = app.view.openings.trim;
  assert.deepEqual(
    rows.map((r) => [r.side, r.name]),
    [
      ['Inside', 'Craftsman with head cap, 3 1/2 in'],
      ['Outside', 'Brickmould, 2 in (outside)'],
    ],
  );
  assert.equal(rows[0].feet, 3 + 10 + 6 + 3);
  assert.ok(rows[0].feetWithWaste > rows[0].feet);
  const p = buildSheets(app.view, { catalog }).find((s) => s.title === 'Door and window schedule');
  assert.match(p.html, /Casing/);
  assert.match(p.html, /Brickmould/);
  app.updateOpening(id, { casing: 'none', casingOut: '' });
  assert.equal(app.view.project.openings[id].casing, undefined);
  assert.equal(exteriorElevation(app.view, 'south').items.filter((i) => i.kind === 'casing').length, 0);
  assert.ok(planView(app.view).svg.length > 100);
});
