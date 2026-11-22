import { createApp } from '../app/store.js';
// Plant library, growth over time, hardiness zones, crowding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLANTS, PLANT_TYPES, planPlant, sizeAt, normalizePlant, plantChecks } from '../src/landscape/plants.js';

test('the library is complete and consistent', () => {
  const list = Object.values(PLANTS);
  assert.ok(list.length >= 45);
  for (const p of list) {
    assert.ok(PLANT_TYPES[p.type], p.label);
    assert.ok(p.height > 0 && p.spread > 0 && p.zoneLo <= p.zoneHi && p.years > 0, p.label);
  }
  for (const t of Object.keys(PLANT_TYPES))
    assert.ok(
      list.some((p) => p.type === t),
      t,
    );
});

test('growth: planted size now, mature size at maturity, in between on the way', () => {
  const p = normalizePlant({ species: 'red-maple' });
  assert.equal(sizeAt(p, 0).spread, 5);
  assert.equal(sizeAt(p, 30).spread, 35);
  assert.equal(sizeAt(p, 60).spread, 35);
  const mid = sizeAt(p, 15);
  assert.ok(mid.spread === 20 && mid.height > 20 && mid.height < 50);
});

test('zones and crowding', () => {
  assert.match(planPlant({ species: 'live-oak' }, { zone: 5 }).problems.join(), /zones 8 to 10/);
  assert.equal(planPlant({ species: 'red-maple' }, { zone: 5 }).ok, true);
  const a = planPlant({ id: 'a', species: 'red-maple', x: 0, y: 0 }),
    b = planPlant({ id: 'b', species: 'red-maple', x: 15, y: 0 }),
    c = planPlant({ id: 'c', species: 'red-maple', x: 40, y: 0 });
  assert.match(plantChecks([a, b]).notes.join(), /crowd/);
  assert.equal(plantChecks([a, c]).notes.length, 0);
  assert.match(plantChecks([a], [{ x: 5, y: 0 }]).notes.join(), /5\.0 ft from the house/);
});

test('the schedule groups by species and planted size, with counts, closest spacing and cost, trees first', async () => {
  const { plantSchedule } = await import('../src/landscape/plants.js');
  const P = (id, species, x, y, price = 0, planted) => planPlant({ id, species, x, y, price, planted });
  const rows = plantSchedule([
    P('a', 'boxwood', 0, 0, 30),
    P('b', 'boxwood', 3, 0, 30),
    P('c', 'boxwood', 9, 0, 30),
    P('d', 'red-maple', 0, 20, 250),
    P('e', 'red-maple', 30, 20, 400, '3 in caliper'),
  ]);
  assert.deepEqual(
    rows.map((r) => [r.label, r.planted, r.count, r.spacing, r.cost]),
    [
      ['Red maple', '2 in caliper', 1, null, 250],
      ['Red maple', '3 in caliper', 1, null, 400],
      ['Boxwood', '3 gal', 3, 3, 90],
    ],
  );
});

test('the project draws plants at a number of years after planting', () => {
  const app = createApp({ catalog: { items: [] } });
  app.addArch('plants', { species: 'red-maple', x: 0, y: 0 });
  const planted = app.view.arch.plants[0].now.spread;
  app.setGrowthYears(15);
  assert.equal(app.view.arch.growthYears, 15);
  const at15 = app.view.arch.plants[0].now.spread;
  assert.ok(at15 > planted && at15 < 35, `${planted} -> ${at15}`);
  app.setGrowthYears(100);
  assert.equal(app.view.arch.plants[0].now.spread, 35);
  app.setGrowthYears(-4);
  assert.equal(app.view.arch.growthYears, 0);
});
