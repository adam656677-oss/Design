import test from 'node:test'; import assert from 'node:assert/strict';
import { SHORTCUTS, sanitizeLayout, pickLayout, LAYOUT_KEYS } from '../app/shortcuts.js';

test('every shortcut has a group, keys and what it does, and none is listed twice in a group', () => {
  const seen = new Set();
  for (const s of SHORTCUTS) {
    assert.ok(s.group && s.keys && s.what, JSON.stringify(s));
    const k = `${s.group}|${s.keys}`; assert.ok(!seen.has(k), `${k} twice`); seen.add(k);
  }
  assert.ok(['Ctrl+Z', 'Ctrl+S', '?'].every((k) => SHORTCUTS.some((s) => s.keys.includes(k))));
});

test('a stored layout is kept only where it is valid', () => {
  const good = { layout: 'single', panes: { a: '3d', b: 'plan' }, catalogOpen: false, sideOpen: true, ltab: 'browser', planView: 'trim', grid: false, units: 'metric', simple: true, paletteOpen: false, theme: 'dark', layers: { cabinets: false, dims: true }, dockW: 400 };
  assert.deepEqual(sanitizeLayout(good), good);
  assert.deepEqual(sanitizeLayout({ layout: 'banana', panes: { a: 'plan' }, catalogOpen: 'yes', ltab: 'x', planView: '<script>', units: 7, theme: 'blue', layers: [1], dockW: 50 }), {});
  assert.deepEqual(sanitizeLayout({ layout: 'split', junk: 1 }), { layout: 'split' });
  for (const bad of [null, undefined, 5, 'x', []]) assert.deepEqual(sanitizeLayout(bad), {});
});

test('picking the layout out of the screen state takes exactly the remembered keys', () => {
  const ui = { layout: 'split', panes: { a: 'plan', b: 'elevation' }, catalogOpen: true, sideOpen: true, ltab: 'catalog', planView: 'all', grid: true, units: 'imperial', simple: false, paletteOpen: true, theme: 'auto', layers: { dims: true }, dockW: 330, selection: { type: 'wall' }, zoom: 3, draw: {} };
  assert.deepEqual(Object.keys(pickLayout(ui)), LAYOUT_KEYS);
  assert.deepEqual(sanitizeLayout(pickLayout(ui)), pickLayout(ui));
});
