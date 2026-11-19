import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtIn, elevationData, elevationSvg } from '../src/cabinets/elevation.js';
import { cabinetSchedule, openingSchedule, toCsv, CABINET_COLUMNS, OPENING_COLUMNS } from '../src/cabinets/schedule.js';
const item = (id, sku, u, width, o = {}) => ({
  id,
  sku,
  type: 'base',
  u,
  width,
  depth: 24,
  bottom: 0,
  top: 34.5,
  priceCents: 10000,
  snapshot: { name: 'Base, 2 door' },
  ...o,
});
const run = {
  id: 'R1',
  lengthIn: 120,
  items: [item('i1', 'B30', 0, 30), item('i2', 'B30', 30, 30), item('i3', 'W30', 0, 30, { type: 'wall', bottom: 54, top: 84, depth: 12 })],
  openings: [{ id: 'win', u: 70, width: 30, bottom: 42, top: 78 }],
};
test('fraction formatting', () => {
  assert.equal(fmtIn(14.9375), '14 15/16"');
  assert.equal(fmtIn(24), '24"');
  assert.equal(fmtIn(0.5), '1/2"');
  assert.equal(fmtIn(0), '0"');
});
test('elevation data has a dimension chain with gaps', () => {
  const d = elevationData(run);
  const floor = d.chain.filter((c) => c.layer === 'floor');
  assert.deepEqual(
    floor.map((c) => [c.u0, c.u1, c.label]),
    [
      [0, 30, 'B30'],
      [30, 60, 'B30'],
      [60, 120, 'gap'],
    ],
  );
  assert.equal(d.items.find((i) => i.id === 'i3').kind, 'wall');
});
test('svg contains cabinets, openings and escapes text', () => {
  const svg = elevationSvg({ ...run, items: [...run.items, item('i4', 'A&B', 60, 20)] });
  assert.ok(svg.startsWith('<svg'));
  assert.equal((svg.match(/class="cabinet/g) ?? []).length, 4);
  assert.equal((svg.match(/class="opening"/g) ?? []).length, 1);
  assert.ok(svg.includes('A&amp;B'));
  assert.ok(svg.includes('Overall 120&quot;') || svg.includes('Overall 120"'));
});
test('cabinet schedule groups and totals', () => {
  const s = cabinetSchedule([run]);
  assert.equal(s.rows.length, 2);
  const b = s.rows.find((r) => r.sku === 'B30');
  assert.equal(b.qty, 2);
  assert.equal(b.mark, 'B1');
  assert.equal(b.totalCents, 20000);
  assert.equal(s.rows.find((r) => r.sku === 'W30').mark, 'W1');
  assert.equal(s.totalCents, 30000);
  assert.equal(s.totalQty, 3);
  assert.equal(b.size, '30" x 34 1/2" x 24"');
});
test('csv quotes commas', () => {
  const csv = toCsv(cabinetSchedule([run]).rows, CABINET_COLUMNS);
  assert.ok(csv.split('\n')[0] === CABINET_COLUMNS.join(','));
  assert.ok(csv.includes('"Base, 2 door"'));
});
test('opening schedule', () => {
  const s = openingSchedule([
    { id: 'a', wallId: 'S', kind: 'door', width: 3, height: 6 + 8 / 12, sill: 0 },
    { id: 'b', wallId: 'N', kind: 'door', width: 3, height: 6 + 8 / 12, sill: 0 },
    { id: 'c', wallId: 'W', kind: 'window', width: 3, height: 4, sill: 3 },
  ]);
  assert.equal(s.rows.length, 2);
  const d = s.rows.find((r) => r.kind === 'door');
  assert.equal(d.qty, 2);
  assert.equal(d.mark, 'D1');
  assert.equal(d.size, '36" x 80"');
  assert.equal(d.walls, 'N S');
  assert.equal(s.rows.find((r) => r.kind === 'window').sill, '36"');
  assert.ok(toCsv(s.rows, OPENING_COLUMNS).includes('D1,door'));
});
test('elevation dimensions: heights chain up the wall and wall cabinets get their own widths', () => {
  const d = elevationData(run);
  assert.equal(d.heightChain[0].v0, 0);
  assert.equal(d.heightChain.at(-1).v1, d.wallHeight);
  assert.equal(
    d.heightChain.reduce((a, c) => a + (c.v1 - c.v0), 0),
    d.wallHeight,
  );
  const svg = elevationSvg(run);
  assert.equal((svg.match(/class="dim-height"/g) ?? []).length, d.heightChain.length);
  assert.ok((svg.match(/class="dim-wall"/g) ?? []).length >= 1);
  const flat = elevationSvg({ ...run, items: run.items.filter((i) => i.bottom === 0) });
  assert.ok(!/dim-wall/.test(flat), 'no wall cabinets, no upper chain');
});
test('openings are labelled with their size and sill, and a narrow one is left unlabelled', () => {
  const svg = elevationSvg(run, { scale: 3.2 });
  assert.match(svg, /class="opening-size"[^>]*>30&quot; x 36&quot;</);
  assert.match(svg, /class="opening-sill"[^>]*>sill 42&quot;</);
  const door = elevationSvg({ ...run, openings: [{ id: 'd', u: 70, width: 36, bottom: 0, top: 80 }] }, { scale: 3.2 });
  assert.match(door, /36&quot; x 80&quot;/);
  assert.ok(!/opening-sill/.test(door), 'a door on the floor has no sill');
  assert.ok(!/opening-size/.test(elevationSvg({ ...run, openings: [{ id: 'n', u: 70, width: 8, bottom: 0, top: 80 }] }, { scale: 3.2 })), 'too narrow to read');
});
