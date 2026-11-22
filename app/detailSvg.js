// Draws a construction detail (src/arch/details.js) as SVG. The shapes are scaled to fit the box, leaving a column on the right for the
// labels; each label has a leader to its shape. Hatches: concrete is stippled, wood is crossed, masonry is lined, earth is shown by the grade line.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const f1 = (v) => (Math.round(v * 10) / 10).toString();
const centre = (s) =>
  s.kind === 'poly'
    ? { x: s.pts.reduce((a, p) => a + p.x, 0) / s.pts.length, y: s.pts.reduce((a, p) => a + p.y, 0) / s.pts.length }
    : { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };

export function detailSvg(detail, { width = 480, height = 360, uid = 'd' } = {}) {
  const pts = detail.shapes.flatMap((s) => (s.kind === 'poly' ? s.pts : [s.a, s.b]));
  const minX = Math.min(...pts.map((p) => p.x)),
    maxX = Math.max(...pts.map((p) => p.x)),
    minY = Math.min(...pts.map((p) => p.y)),
    maxY = Math.max(...pts.map((p) => p.y));
  const labelW = Math.min(220, width * 0.42),
    pad = 18,
    k = Math.min((width - labelW - 2 * pad) / Math.max(maxX - minX, 1), (height - 2 * pad) / Math.max(maxY - minY, 1)),
    ox = pad + (width - labelW - 2 * pad - (maxX - minX) * k) / 2,
    oy = pad + (height - 2 * pad - (maxY - minY) * k) / 2;
  const S = (p) => ({ x: ox + (p.x - minX) * k, y: oy + (maxY - p.y) * k });
  const o = [
    `<svg xmlns="http://www.w3.org/2000/svg" class="detail-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" font-size="9">`,
    `<defs><pattern id="${uid}-concrete" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="0.7" fill="#777"/><circle cx="4.5" cy="4" r="0.5" fill="#999"/></pattern>` +
      `<pattern id="${uid}-wood" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 0L8 8M8 0L0 8" stroke="#b08850" stroke-width="0.6"/></pattern>` +
      `<pattern id="${uid}-masonry" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#a0522d" stroke-width="1"/></pattern></defs>`,
  ];
  const fill = {
    concrete: `url(#${uid}-concrete)`,
    wood: `url(#${uid}-wood)`,
    masonry: `url(#${uid}-masonry)`,
    finish: '#f4f1ea',
    air: '#fff',
    metal: '#d8dde2',
  };
  for (const s of detail.shapes) {
    if (s.kind === 'poly')
      o.push(
        `<polygon class="dt-${s.cls}" points="${s.pts.map((p) => `${f1(S(p).x)},${f1(S(p).y)}`).join(' ')}" fill="${fill[s.cls] ?? '#eee'}" stroke="#222" stroke-width="0.8"/>`,
      );
    else if (s.kind === 'line') {
      const a = S(s.a),
        b = S(s.b),
        dash = s.cls === 'frost' ? ' stroke-dasharray="6 3"' : '';
      o.push(
        `<line class="dt-${s.cls}" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}" stroke="#222" stroke-width="${s.cls === 'grade' ? 1.6 : 1}"${dash}/>`,
      );
      if (s.cls === 'grade')
        for (let x = Math.min(a.x, b.x); x < Math.max(a.x, b.x); x += 6)
          o.push(`<line x1="${f1(x)}" y1="${f1(a.y)}" x2="${f1(x - 4)}" y2="${f1(a.y + 4)}" stroke="#555" stroke-width="0.6"/>`);
    } else if (s.kind === 'dim') {
      const a = S(s.a),
        b = S(s.b),
        vert = Math.abs(a.x - b.x) < 0.5,
        m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      o.push(
        `<g class="dt-dim"><line x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}" stroke="#333" stroke-width="0.7"/>` +
          [a, b]
            .map((q) => `<line x1="${f1(q.x - 3)}" y1="${f1(q.y + 3)}" x2="${f1(q.x + 3)}" y2="${f1(q.y - 3)}" stroke="#333" stroke-width="0.9"/>`)
            .join('') +
          `<text x="${f1(m.x + (vert ? -4 : 0))}" y="${f1(m.y + (vert ? 0 : -3))}" text-anchor="middle"${vert ? ` transform="rotate(-90 ${f1(m.x - 4)} ${f1(m.y)})"` : ''}>${esc(s.text)}</text></g>`,
      );
    }
  }
  // the labels: in a column on the right, in the order of their shapes from top to bottom, each with a leader
  const labelled = detail.shapes
    .filter((s) => s.note)
    .map((s) => ({ s, at: S(centre(s)) }))
    .sort((p, q) => p.at.y - q.at.y);
  const step = Math.max(12, Math.min(26, (height - 2 * pad) / Math.max(labelled.length, 1))),
    lx = width - labelW + 8;
  let y = Math.max(pad, (height - step * labelled.length) / 2);
  for (const { s, at } of labelled) {
    o.push(
      `<line class="dt-leader" x1="${f1(at.x)}" y1="${f1(at.y)}" x2="${f1(lx - 4)}" y2="${f1(y - 3)}" stroke="#666" stroke-width="0.5"/><circle cx="${f1(at.x)}" cy="${f1(at.y)}" r="1.4" fill="#222"/><text class="dt-label" x="${f1(lx)}" y="${f1(y)}">${esc(s.note)}</text>`,
    );
    y += step;
  }
  o.push('</svg>');
  return o.join('');
}
