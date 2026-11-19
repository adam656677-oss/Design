// Draws a house view (exterior elevation or building section, from src/arch/houseViews.js) as SVG text. Pure: drawing in, text out. Feet in; the picture is scaled to fit.
import { formatLength } from '../src/core/units.js';
import { openingType } from '../src/core/openingLibrary.js';
import { shapeOutline, hasShape } from '../src/core/openingShapes.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const f1 = (n) => n.toFixed(1);

// a door or window drawn in a rectangle (screen pixels) by its type: panes and muntins for windows, panels, glass or sectional lines for doors
function openingGlyph(o, x, y, w, h, kind) {
  const lib = openingType(o.type),
    oper = lib?.operation ?? (o.openingKind === 'door' ? 'swing' : 'fixed'),
    out = [];
  const fr = Math.max(1.5, Math.min(w, h) * 0.06);
  if (hasShape(lib)) {
    // an arched or round head: the glazing follows the shape, the corners stay wall
    const poly = (bx, by, bw, bh) =>
      shapeOutline(lib.shape, bw, bh, lib.riseRatio ?? 0.5)
        .map((q) => `${f1(bx + q.u)},${f1(by + bh - q.v)}`)
        .join(' ');
    out.push(`<polygon class="${o.openingKind === 'door' ? 'h-door' : 'h-frame'}" points="${poly(x, y, w, h)}"/>`);
    const gx = x + fr,
      gy = y + fr,
      gw = w - 2 * fr,
      gh = h - 2 * fr;
    if (o.openingKind === 'window' || (lib.glazing ?? 0) > 0) out.push(`<polygon class="h-glass" points="${poly(gx, gy, gw, gh)}"/>`);
    const cols = lib.grid?.cols ?? 1;
    for (let k = 1; k < cols; k++)
      out.push(`<line class="h-muntin" x1="${f1(gx + (gw * k) / cols)}" x2="${f1(gx + (gw * k) / cols)}" y1="${f1(gy)}" y2="${f1(gy + gh)}"/>`);
    return out.join('');
  }
  if (o.openingKind === 'window') {
    out.push(`<rect class="h-frame" x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}"/>`);
    const gx = x + fr,
      gy = y + fr,
      gw = w - 2 * fr,
      gh = h - 2 * fr,
      grid = lib?.grid ?? { cols: 1, rows: 1 },
      leaves = lib?.leaves ?? 1;
    out.push(`<rect class="h-glass" x="${f1(gx)}" y="${f1(gy)}" width="${f1(gw)}" height="${f1(gh)}"/>`);
    if (oper === 'double-hung' || oper === 'single-hung')
      out.push(`<line class="h-mullion" x1="${f1(gx)}" x2="${f1(gx + gw)}" y1="${f1(gy + gh / 2)}" y2="${f1(gy + gh / 2)}"/>`);
    if (oper === 'slider' || leaves > 1)
      for (let k = 1; k < leaves; k++)
        out.push(`<line class="h-mullion" x1="${f1(gx + (gw * k) / leaves)}" x2="${f1(gx + (gw * k) / leaves)}" y1="${f1(gy)}" y2="${f1(gy + gh)}"/>`);
    if (grid.cols > 1)
      for (let k = 1; k < grid.cols; k++)
        out.push(`<line class="h-muntin" x1="${f1(gx + (gw * k) / grid.cols)}" x2="${f1(gx + (gw * k) / grid.cols)}" y1="${f1(gy)}" y2="${f1(gy + gh)}"/>`);
    if (grid.rows > 2)
      for (let k = 1; k < grid.rows; k++)
        out.push(`<line class="h-muntin" x1="${f1(gx)}" x2="${f1(gx + gw)}" y1="${f1(gy + (gh * k) / grid.rows)}" y2="${f1(gy + (gh * k) / grid.rows)}"/>`);
    if (oper === 'casement' || oper === 'awning' || oper === 'hopper')
      out.push(
        `<polyline class="h-swing" points="${oper === 'casement' ? `${f1(gx + gw)},${f1(gy)} ${f1(gx)},${f1(gy + gh / 2)} ${f1(gx + gw)},${f1(gy + gh)}` : `${f1(gx)},${f1(gy + gh)} ${f1(gx + gw / 2)},${f1(gy)} ${f1(gx + gw)},${f1(gy + gh)}`}"/>`,
      );
    return out.join('');
  }
  // doors
  out.push(`<rect class="h-door" x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}"/>`);
  if (oper === 'garage')
    for (let k = 1; k < 4; k++) out.push(`<line class="h-mullion" x1="${f1(x)}" x2="${f1(x + w)}" y1="${f1(y + (h * k) / 4)}" y2="${f1(y + (h * k) / 4)}"/>`);
  else if (oper === 'sliding') {
    out.push(
      `<rect class="h-glass" x="${f1(x + fr)}" y="${f1(y + fr)}" width="${f1(w / 2 - fr)}" height="${f1(h - 2 * fr)}"/><rect class="h-glass" x="${f1(x + w / 2)}" y="${f1(y + fr)}" width="${f1(w / 2 - fr)}" height="${f1(h - 2 * fr)}"/>`,
    );
  } else {
    const leaves = lib?.leaves ?? 1,
      lw = w / leaves,
      glaze = lib?.glazing ?? 0;
    for (let k = 0; k < leaves; k++) {
      const lx = x + k * lw;
      if (k > 0) out.push(`<line class="h-mullion" x1="${f1(lx)}" x2="${f1(lx)}" y1="${f1(y)}" y2="${f1(y + h)}"/>`);
      if (glaze > 0)
        out.push(`<rect class="h-glass" x="${f1(lx + lw * 0.15)}" y="${f1(y + h * 0.08)}" width="${f1(lw * 0.7)}" height="${f1(h * glaze * 0.85)}"/>`);
      else
        out.push(
          `<rect class="h-panel" x="${f1(lx + lw * 0.18)}" y="${f1(y + h * 0.1)}" width="${f1(lw * 0.64)}" height="${f1(h * 0.34)}"/><rect class="h-panel" x="${f1(lx + lw * 0.18)}" y="${f1(y + h * 0.52)}" width="${f1(lw * 0.64)}" height="${f1(h * 0.36)}"/>`,
        );
      if (oper !== 'pocket' && oper !== 'bifold')
        out.push(
          `<circle class="h-knob" cx="${f1(k === 0 && leaves > 1 ? lx + lw * 0.88 : leaves > 1 ? lx + lw * 0.12 : lx + lw * 0.86)}" cy="${f1(y + h * 0.52)}" r="${f1(Math.max(1.2, w * 0.02))}"/>`,
        );
    }
  }
  return out.join('');
}

export function houseSvg(d, { width = 760, height = 460, units = 'imperial', uid = 'h', title = d?.label ?? '' } = {}) {
  const o = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" font-size="11">`,
  ];
  if (!d || d.empty || !d.extent) {
    o.push(
      `<text class="empty" x="${width / 2}" y="${height / 2}" text-anchor="middle">${esc(d?.empty && d.axis ? 'The cut line does not pass through the house' : 'Nothing to show yet: draw walls first')}</text></svg>`,
    );
    return o.join('');
  }
  const e = d.extent,
    m = 44,
    padX = 2,
    padZ = 1.5,
    x0 = e.x0 - padX,
    x1 = e.x1 + padX,
    z0 = Math.min(e.z0, d.groundZ) - padZ,
    z1 = e.z1 + padZ;
  const sc = Math.min((width - 2 * m) / (x1 - x0), (height - 2 * m - 18) / (z1 - z0)),
    X = (x) => m + (x - x0) * sc + (width - 2 * m - (x1 - x0) * sc) / 2,
    Z = (z) => height - m - 10 - (z - z0) * sc;
  o.push(
    `<defs><pattern id="${uid}-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#d9d9d4"/><line x1="0" y1="0" x2="0" y2="6" stroke="#555" stroke-width="1.2"/></pattern></defs>`,
  );
  // ground: earth under the ground line, a line along it
  const gp =
      d.ground && d.ground.length > 1
        ? d.ground
        : [
            { x: x0, z: d.groundZ },
            { x: x1, z: d.groundZ },
          ],
    clampX = (v) => Math.min(x1, Math.max(x0, v));
  o.push(
    `<polygon class="h-earth" points="${[...gp.map((q) => `${f1(X(clampX(q.x)))},${f1(Z(q.z))}`), `${f1(X(clampX(gp.at(-1).x)))},${f1(Z(z0))}`, `${f1(X(clampX(gp[0].x)))},${f1(Z(z0))}`].join(' ')}"/>`,
  );
  for (const i of d.items) {
    if (i.pts) {
      const pts = i.pts.map((p) => `${f1(X(p.x))},${f1(Z(p.z))}`).join(' ');
      o.push(
        i.kind === 'cut'
          ? `<polygon class="h-cut" fill="url(#${uid}-hatch)" points="${pts}"/>`
          : `<polygon class="h-${i.kind}" ${i.fill ? `style="fill:${i.fill}" ` : ''}points="${pts}"/>`,
      );
      continue;
    }
    const rx = X(i.x0),
      ry = Z(i.z1),
      rw = (i.x1 - i.x0) * sc,
      rh = (i.z1 - i.z0) * sc;
    if (i.kind === 'bay-panel') o.push(openingGlyph({ openingKind: 'window', type: null }, rx, ry, rw, rh));
    else if (i.kind === 'opening' || i.kind === 'cut-opening')
      o.push(
        i.kind === 'opening' ? openingGlyph(i, rx, ry, rw, rh) : `<rect class="h-glass" x="${f1(rx)}" y="${f1(ry)}" width="${f1(rw)}" height="${f1(rh)}"/>`,
      );
    else if (i.kind === 'cut')
      o.push(
        `<rect class="h-cut" fill="${i.fill && i.what !== 'wall' && i.what !== 'floor' ? 'url(#' + uid + '-hatch)' : 'url(#' + uid + '-hatch)'}" x="${f1(rx)}" y="${f1(ry)}" width="${f1(Math.max(rw, 1.2))}" height="${f1(rh)}"/>`,
      );
    else o.push(`<rect class="h-${i.kind}" ${i.fill ? `style="fill:${i.fill}" ` : ''}x="${f1(rx)}" y="${f1(ry)}" width="${f1(rw)}" height="${f1(rh)}"/>`);
  }
  o.push(`<polyline class="h-ground" fill="none" points="${gp.map((q) => `${f1(X(clampX(q.x)))},${f1(Z(q.z))}`).join(' ')}"/>`);
  // levels: a dashed line and a label at each floor
  for (const l of d.levels ?? [])
    if (d.levels.length > 1 || l.z !== 0) {
      o.push(
        `<line class="h-level" x1="${f1(X(e.x0 - 0.8))}" x2="${f1(X(e.x1 + 0.8))}" y1="${f1(Z(l.z))}" y2="${f1(Z(l.z))}"/><text class="h-label" x="${f1(X(e.x0 - 0.9))}" y="${f1(Z(l.z) - 3)}" text-anchor="end">${esc(l.name)} ${esc(formatLength(l.z, units))}</text>`,
      );
    }
  // overall height on the right, overall width below
  const hx = X(e.x1) + 22;
  o.push(
    `<line class="h-dim" x1="${f1(hx)}" x2="${f1(hx)}" y1="${f1(Z(d.groundZ))}" y2="${f1(Z(e.z1))}"/><line class="h-dim" x1="${f1(hx - 4)}" x2="${f1(hx + 4)}" y1="${f1(Z(d.groundZ))}" y2="${f1(Z(d.groundZ))}"/><line class="h-dim" x1="${f1(hx - 4)}" x2="${f1(hx + 4)}" y1="${f1(Z(e.z1))}" y2="${f1(Z(e.z1))}"/><text class="h-label" x="${f1(hx + 6)}" y="${f1((Z(d.groundZ) + Z(e.z1)) / 2)}">${esc(formatLength(d.height, units))}</text>`,
  );
  const wy = Z(z0) + 14;
  o.push(
    `<line class="h-dim" x1="${f1(X(e.x0))}" x2="${f1(X(e.x1))}" y1="${f1(wy)}" y2="${f1(wy)}"/><text class="h-label" x="${f1((X(e.x0) + X(e.x1)) / 2)}" y="${f1(wy + 12)}" text-anchor="middle">${esc(formatLength(d.width, units))}</text>`,
  );
  o.push(`<text class="h-title" x="${f1(width / 2)}" y="${f1(height - 8)}" text-anchor="middle">${esc(title)}</text></svg>`);
  return o.join('');
}
