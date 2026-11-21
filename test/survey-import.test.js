// Survey import: point files by column order, LandXML, LAS lidar, moving state plane coordinates near the origin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePointFile, guessOrder, parseLandXml, parseLas, moveNearOrigin } from '../src/site/surveyImport.js';

test('PNEZD: northing is y and easting is x; descriptions are kept; a header line is fine', () => {
  const txt = 'Point,Northing,Easting,Elevation,Desc\n1,1500210.25,2300100.50,812.30,IRON PIN\n2,1500250.00,2300180.00,815.10,TOP BANK\nbad line here 3';
  assert.equal(guessOrder(txt), 'PNEZD');
  const r = parsePointFile(txt, { order: 'PNEZD' });
  assert.equal(r.points.length, 2);
  assert.deepEqual(r.points[0], { x: 2300100.5, y: 1500210.25, z: 812.3, name: '1', desc: 'IRON PIN' });
  assert.equal(r.skipped.length, 1);
  const enz = parsePointFile('10 20 5\n11 21 6', { order: 'ENZ' });
  assert.deepEqual([enz.points[1].x, enz.points[1].y], [11, 21]);
  assert.equal(guessOrder('10.5 20 5'), 'ENZ');
  const m = parsePointFile('1,10,20,3', { order: 'PNEZD', unit: 'm' });
  assert.ok(Math.abs(m.points[0].y - 32.808) < 1e-3);
});

test('LandXML: CgPoints and surface points, metres turned into feet, duplicates dropped', () => {
  const xml = `<?xml version="1.0"?><LandXML version="1.2"><Units><Metric linearUnit="meter" areaUnit="squareMeter"/></Units>
  <CgPoints><CgPoint name="1" desc="PIN">100.0 200.0 50.0</CgPoint><CgPoint name="2" code="BM">110 210 51</CgPoint></CgPoints>
  <Surfaces><Surface name="EG"><Definition surfType="TIN"><Pnts><P id="1">100.0 200.0 50.0</P><P id="2">120 205 52</P></Pnts></Definition></Surface></Surfaces></LandXML>`;
  const r = parseLandXml(xml);
  assert.equal(r.points.length, 3);
  assert.equal(r.unit, 'meter');
  assert.ok(Math.abs(r.points[0].x - 200 * 3.280839895) < 1e-6 && Math.abs(r.points[0].y - 100 * 3.280839895) < 1e-6);
  assert.equal(r.points[1].desc, 'BM');
  assert.throws(() => parseLandXml('<xml/>'), /not a LandXML/);
});

// a LAS 1.2 file, point format 1 (28 bytes a point): x, y, z as scaled integers, classification in byte 15
function lasFile(points) {
  const hdr = 227,
    rec = 28,
    buf = new ArrayBuffer(hdr + rec * points.length),
    dv = new DataView(buf),
    b = new Uint8Array(buf);
  b.set([76, 65, 83, 70], 0); // LASF
  b[24] = 1;
  b[25] = 2;
  dv.setUint16(94, hdr, true);
  dv.setUint32(96, hdr, true);
  b[104] = 1;
  dv.setUint16(105, rec, true);
  dv.setUint32(107, points.length, true);
  for (const [o, v] of [
    [131, 0.01],
    [139, 0.01],
    [147, 0.01],
    [155, 1000],
    [163, 2000],
    [171, 0],
  ])
    dv.setFloat64(o, v, true);
  points.forEach(([x, y, z, cls], i) => {
    const o = hdr + i * rec;
    dv.setInt32(o, Math.round((x - 1000) / 0.01), true);
    dv.setInt32(o + 4, Math.round((y - 2000) / 0.01), true);
    dv.setInt32(o + 8, Math.round(z / 0.01), true);
    b[o + 15] = cls;
  });
  return b;
}

test('LAS lidar: ground points only when classified, thinned to the lowest point per cell, units turned into feet', () => {
  const pts = [];
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) pts.push([1000 + i, 2000 + j, 100 + i * 0.1, 2], [1000 + i, 2000 + j, 110, 5]); // ground and trees
  const r = parseLas(lasFile(pts), { unit: 'm', max: 100 });
  assert.equal(r.total, 800);
  assert.equal(r.ground, true);
  assert.ok(r.points.length <= 130 && r.points.length >= 50, String(r.points.length));
  assert.ok(
    r.points.every((p) => p.z < 110 * 3.28),
    'the trees are left out',
  );
  assert.ok(Math.abs(Math.min(...r.points.map((p) => p.x)) - 1000 * 3.280839895) < 0.01);
  assert.throws(() => parseLas(new Uint8Array(300)), /not a LAS/);
});

test('state plane coordinates are moved near the origin by whole hundreds', () => {
  const m = moveNearOrigin([
    { x: 2300100.5, y: 1500210.25, z: 1 },
    { x: 2300180, y: 1500250, z: 2 },
  ]);
  assert.deepEqual(m.offset, { x: 2300100, y: 1500200 });
  assert.deepEqual([m.points[0].x, m.points[0].y], [0.5, 10.25]);
});
