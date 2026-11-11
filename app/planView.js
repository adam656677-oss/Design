// Floor plan as SVG text. Pure function of the app view, so it can be tested without a browser.
// World units are feet (y up); the drawing flips y. Cabinets are drawn from the run's wall face into the room.
import { wallFootprint, wallLength } from '../src/core/geometry.js';
import { formatLength } from '../src/core/units.js';
import { inchesToFeet } from '../src/core/scale.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pts = (a) => a.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
const centroid = (poly) => ({ x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length });

// fit: { width, height } in px picks the scale so the plan fills that area.
export function planView(view, { scale = 40, margin = 70, selection = null, units = 'imperial', minWidth = 480, minHeight = 320, fit = null } = {}) {
  if (fit) { minWidth = fit.width; minHeight = fit.height; }
  const walls = Object.values(view.project.walls);
  if (!walls.length) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${minWidth}" height="${minHeight}" viewBox="0 0 ${minWidth} ${minHeight}"><text x="${minWidth / 2}" y="${minHeight / 2}" text-anchor="middle" class="empty">No walls yet. Use Room &gt; New room.</text></svg>`;
    return { svg, width: minWidth, height: minHeight, toWorld: (x, y) => ({ x, y }), toScreen: (p) => p };
  }
  const feet = walls.flatMap((w) => wallFootprint(w));
  const minX = Math.min(...feet.map((p) => p.x)), maxX = Math.max(...feet.map((p) => p.x));
  const minY = Math.min(...feet.map((p) => p.y)), maxY = Math.max(...feet.map((p) => p.y));
  if (fit) scale = Math.max(8, Math.min(90, Math.min((fit.width - 2 * margin) / Math.max(maxX - minX, 1), (fit.height - 2 * margin) / Math.max(maxY - minY, 1))));
  const width = Math.max(minWidth, (maxX - minX) * scale + 2 * margin), height = Math.max(minHeight, (maxY - minY) * scale + 2 * margin);
  const toScreen = (p) => ({ x: margin + (p.x - minX) * scale, y: margin + (maxY - p.y) * scale });
  const toWorld = (sx, sy) => ({ x: minX + (sx - margin) / scale, y: maxY - (sy - margin) / scale });
  const S = (poly) => pts(poly.map(toScreen));
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" font-size="11">`];

  for (const room of view.rooms) {
    o.push(`<polygon class="room" points="${S(room.interior)}"/>`);
    const c = toScreen(centroid(room.interior));
    o.push(`<text class="area" x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" text-anchor="middle">${Math.round(room.area)} sq ft</text>`);
  }
  for (const w of walls) {
    const sel = selection?.type === 'wall' && selection.id === w.id ? ' selected' : '';
    o.push(`<polygon class="wall${sel}" data-wall="${esc(w.id)}" points="${S(wallFootprint(w))}"/>`);
  }
  for (const op of Object.values(view.project.openings)) {
    const w = view.project.walls[op.wallId]; if (!w) continue;
    const L = wallLength(w), d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L }, n = { x: -d.y, y: d.x }, h = w.thickness / 2 + 0.02;
    const at = (u, v) => ({ x: w.start.x + d.x * u + n.x * v, y: w.start.y + d.y * u + n.y * v });
    o.push(`<polygon class="opening ${esc(op.kind)}" data-opening="${esc(op.id)}" points="${S([at(op.offset, -h), at(op.offset + op.width, -h), at(op.offset + op.width, h), at(op.offset, h)])}"/>`);
  }
  for (const run of view.runs) {
    const { origin, dir } = run.link, n = { x: -dir.y, y: dir.x };
    for (const it of run.items) {
      const a = { x: origin.x + dir.x * inchesToFeet(it.u), y: origin.y + dir.y * inchesToFeet(it.u) };
      const wd = inchesToFeet(it.width), dp = inchesToFeet(it.depth);
      const poly = [a, { x: a.x + dir.x * wd, y: a.y + dir.y * wd }, { x: a.x + dir.x * wd + n.x * dp, y: a.y + dir.y * wd + n.y * dp }, { x: a.x + n.x * dp, y: a.y + n.y * dp }];
      const cls = ['cabinet', it.bottom > 0 ? 'wallhung' : it.type, selection?.type === 'item' && selection.itemId === it.id ? 'selected' : ''].filter(Boolean).join(' ');
      o.push(`<polygon class="${esc(cls)}" data-run="${esc(run.id)}" data-item="${esc(it.id)}" points="${S(poly)}"/>`);
      const c = toScreen(centroid(poly));
      o.push(`<text class="label" x="${c.x.toFixed(1)}" y="${(c.y + 3).toFixed(1)}" text-anchor="middle">${esc(it.sku)}</text>`);
    }
  }
  for (const w of walls) {
    const L = wallLength(w), d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L };
    const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 }, off = 0.9;
    // dimension sits on the outside of the room: right of the wall direction for a counter-clockwise room
    const c = toScreen({ x: mid.x + d.y * off, y: mid.y - d.x * off });
    o.push(`<text class="dim" x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" text-anchor="middle" data-wall="${esc(w.id)}">${esc(formatLength(L, units))}</text>`);
  }
  o.push('</svg>');
  return { svg: o.join(''), width, height, toWorld, toScreen };
}
