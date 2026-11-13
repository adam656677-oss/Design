
// Elevation of one cabinet run: data first, SVG second. Inches; u along the wall, v up from the floor.
const EPS = 1e-9;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function fmtIn(x) {
  const total = Math.round(x * 16);
  const whole = Math.trunc(total / 16);
  let n = total % 16, d = 16;
  while (n && n % 2 === 0) { n /= 2; d /= 2; }
  return `${n ? (whole ? `${whole} ${n}/${d}` : `${n}/${d}`) : whole}"`;
}

export function elevationData(run, { wallHeight = 96, counterHeight = 36 } = {}) {
  const items = run.items.map((i) => ({ id: i.id, label: i.code ?? i.sku ?? i.id, kind: i.bottom > 0 ? 'wall' : i.type, x: i.u, y: i.bottom, w: i.width, h: i.top - i.bottom }));
  const openings = (run.openings ?? []).map((o) => ({ id: o.id, x: o.u, y: o.bottom, w: o.width, h: o.top - o.bottom }));
  const chain = [];
  for (const floor of [true, false]) {
    const layer = items.filter((i) => (i.y === 0) === floor).sort((a, b) => a.x - b.x);
    let cur = 0;
    const push = (u0, u1, label) => { if (u1 - u0 > EPS) chain.push({ layer: floor ? 'floor' : 'wall', u0, u1, label }); };
    for (const it of layer) { push(cur, it.x, 'gap'); push(it.x, it.x + it.w, it.label); cur = it.x + it.w; }
    push(cur, run.lengthIn, 'gap');
  }
  return { lengthIn: run.lengthIn, wallHeight, counterHeight, items, openings, chain };
}

export function elevationSvg(run, opts = {}) {
  const { scale = 4, margin = 40 } = opts;
  const d = elevationData(run, opts);
  const W = d.lengthIn * scale + 2 * margin, H = d.wallHeight * scale + 2 * margin + 30;
  const X = (u) => margin + u * scale, Y = (v) => margin + (d.wallHeight - v) * scale;
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif" font-size="10">`];
  o.push(`<rect x="${X(0)}" y="${Y(d.wallHeight)}" width="${d.lengthIn * scale}" height="${d.wallHeight * scale}" fill="#fafafa" stroke="#333"/>`);
  for (const op of d.openings)
    o.push(`<rect class="opening" x="${X(op.x)}" y="${Y(op.y + op.h)}" width="${op.w * scale}" height="${op.h * scale}" fill="#cfe8ff" stroke="#369"/>`);
  for (const it of d.items) {
    o.push(`<rect class="cabinet ${esc(it.kind)}${it.id === opts.selectedId ? ' selected' : ''}" data-item="${esc(it.id)}" style="cursor:pointer" x="${X(it.x)}" y="${Y(it.y + it.h)}" width="${it.w * scale}" height="${it.h * scale}" fill="#f1e4cc" stroke="#543"/>`);
    o.push(`<text x="${X(it.x + it.w / 2)}" y="${Y(it.y + it.h / 2)}" text-anchor="middle" pointer-events="none">${esc(it.label)}</text>`);
  }
  o.push(`<line class="counter" x1="${X(0)}" x2="${X(d.lengthIn)}" y1="${Y(d.counterHeight)}" y2="${Y(d.counterHeight)}" stroke="#a33" stroke-dasharray="4 3"/>`);
  const yDim = Y(0) + 18;
  for (const c of d.chain.filter((c) => c.layer === 'floor')) {
    o.push(`<line x1="${X(c.u0)}" x2="${X(c.u1)}" y1="${yDim}" y2="${yDim}" stroke="#000"/>`);
    o.push(`<text x="${X((c.u0 + c.u1) / 2)}" y="${yDim + 12}" text-anchor="middle">${esc(fmtIn(c.u1 - c.u0))}</text>`);
  }
  o.push(`<text x="${X(d.lengthIn / 2)}" y="${yDim + 26}" text-anchor="middle">Overall ${esc(fmtIn(d.lengthIn))}</text>`);
  o.push('</svg>');
  return o.join('\n');
}
