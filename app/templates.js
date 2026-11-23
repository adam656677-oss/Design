// Project templates: a starting point for the common jobs, built with the same commands a person uses, so everything in them can be
// changed or deleted like anything drawn by hand. Sizes are ordinary starting values, not a design.
import { exteriorOutline } from '../src/arch/autoRoof.js';

// the wall on one side of the rectangle a room was made from: 'south' (y smallest), 'north', 'west' (x smallest), 'east'
function wallOn(app, side) {
  const walls = Object.values(app.view.project.walls),
    mid = (w, c) => (w.start[c] + w.end[c]) / 2,
    horiz = (w) => Math.abs(w.end.y - w.start.y) < 1e-6,
    pick = {
      south: (list) => list.filter(horiz).reduce((a, w) => (mid(w, 'y') < mid(a, 'y') ? w : a)),
      north: (list) => list.filter(horiz).reduce((a, w) => (mid(w, 'y') > mid(a, 'y') ? w : a)),
      west: (list) => list.filter((w) => !horiz(w)).reduce((a, w) => (mid(w, 'x') < mid(a, 'x') ? w : a)),
      east: (list) => list.filter((w) => !horiz(w)).reduce((a, w) => (mid(w, 'x') > mid(a, 'x') ? w : a)),
    };
  return pick[side](walls);
}
const len = (w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
const rect = (x0, y0, x1, y1) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

export const PROJECT_TEMPLATES = {
  house: {
    label: 'House',
    description:
      'A 36 x 28 ft one-storey house: 2x6 siding walls, a front door, windows on every side, a stem-wall foundation and a 6 in 12 gable roof with an overhang, fascia, soffit and gutters.',
    build(app) {
      app.newRoom(36, 28);
      app.setWallTypes({ exterior: 'ext-2x6-siding', interior: 'int-2x4' });
      const s = wallOn(app, 'south'),
        n = wallOn(app, 'north'),
        e = wallOn(app, 'east'),
        w = wallOn(app, 'west');
      app.addOpening(s.id, 'door', len(s) / 2 - 1.5, 3, 6.67, 0, 'door-entry-36');
      for (const off of [5, len(s) - 9]) app.addOpening(s.id, 'window', off, 4, 4, 3);
      for (const off of [6, len(n) / 2 - 2, len(n) - 10]) app.addOpening(n.id, 'window', off, 4, 4, 3);
      for (const wall of [e, w]) app.addOpening(wall.id, 'window', len(wall) / 2 - 2, 4, 4, 3);
      app.setFoundation({ on: true, type: 'stem' });
      const lv = app.levels[0],
        o = exteriorOutline(Object.values(app.view.project.walls), app.view.rooms);
      if (o.ok)
        app.addArch('roofs', {
          name: 'Main roof',
          levelId: lv.id,
          polygon: o.polygon,
          type: 'gable',
          pitch: 6,
          overhang: 16,
          rakeOverhang: 12,
          plateHeight: lv.height,
          trim: { soffit: true, fascia: true, gutters: true },
        });
    },
  },
  kitchen: {
    label: 'Kitchen remodel',
    description:
      'A 14 x 12 ft kitchen with a window over the sink wall and a doorway, ready for cabinets: pick a catalog and use Items > Kitchen layout or drag cabinets onto the walls.',
    build(app) {
      app.newRoom(14, 12);
      const n = wallOn(app, 'north'),
        s = wallOn(app, 'south');
      app.addOpening(n.id, 'window', len(n) / 2 - 2, 4, 3.5, 3.5);
      app.addOpening(s.id, 'door', len(s) - 4.5, 3, 6.67, 0);
    },
  },
  backyard: {
    label: 'Backyard',
    description:
      'A 60 x 100 ft lot with its setbacks, a 20 x 30 ft house footprint, a paver patio, a lawn, a privacy fence along the back and sides, and a few trees and shrubs.',
    build(app) {
      app.newRoom(20, 30, { x: 20, y: 30 });
      app.addArch('lots', {
        name: 'Lot',
        start: { x: 0, y: 0 },
        calls: [
          { bearing: 'N 0 E', distance: 100, setback: 8 },
          { bearing: 'N 90 E', distance: 60, setback: 25 },
          { bearing: 'S 0 E', distance: 100, setback: 8 },
          { bearing: 'S 90 W', distance: 60, setback: 25 },
        ],
      });
      app.addArch('hardscape', { type: 'patio', material: 'pavers', points: rect(22, 62, 38, 74) });
      app.addArch('beds', { kind: 'lawn', points: rect(2, 76, 58, 98) });
      app.addArch('fences', {
        style: 'privacy',
        points: [
          { x: 0.5, y: 62 },
          { x: 0.5, y: 99.5 },
          { x: 59.5, y: 99.5 },
          { x: 59.5, y: 62 },
        ],
        gates: [{ at: 10, width: 4 }],
      });
      for (const [species, x, y] of [
        ['red-maple', 10, 90],
        ['red-maple', 50, 90],
        ['boxwood', 24, 76],
        ['boxwood', 30, 76],
        ['boxwood', 36, 76],
      ])
        app.addArch('plants', { species, x, y });
    },
  },
  playground: {
    label: 'Playground',
    description:
      'A play structure for ages 5-12, a freestanding slide and two belt swings on wood chips 9 in deep (the handbook table: protects to a 10 ft fall), with benches. The use zones and checks show at once; move the pieces to suit the site.',
    build(app) {
      app.addArch('surfacing', { material: 'woodChips', depth: 9, points: rect(-8, -8, 78, 40) });
      app.addArch('play', { template: 'structure512', x: 0, y: 0 });
      app.addArch('play', { template: 'slide', x: 44, y: 0 });
      app.addArch('play', { template: 'swing2', x: 58, y: 10 });
      app.addArch('play', { template: 'bench', x: 0, y: 46 });
      app.addArch('play', { template: 'bench', x: 30, y: 46 });
    },
  },
};
