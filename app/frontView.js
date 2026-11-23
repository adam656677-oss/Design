// Front-of-cabinet sketch for the designer: the rectangles from frontLayout() as an SVG string (numbers only, safe to insert as HTML).
const KIND_CLASS = { door: 'f-door', drawer: 'f-drawer', falseFront: 'f-false', toe: 'f-toe', blind: 'f-blind' };
export function frontSketch(layout, { maxWidth = 150, maxHeight = 190, label = 'Front of the cabinet' } = {}) {
  const k = Math.min(maxWidth / layout.width, maxHeight / layout.height),
    px = (x) => (x * k).toFixed(1);
  const o = [
    `<svg class="front" xmlns="http://www.w3.org/2000/svg" width="${px(layout.width)}" height="${px(layout.height)}" viewBox="0 0 ${px(layout.width)} ${px(layout.height)}" role="img" aria-label="${label}">`,
    `<rect class="f-body" x="0" y="0" width="${px(layout.width)}" height="${px(layout.height)}"/>`,
  ];
  for (const r of layout.rects) {
    o.push(`<rect class="${KIND_CLASS[r.kind]}" data-kind="${r.kind}" x="${px(r.x)}" y="${px(r.y)}" width="${px(r.w)}" height="${px(r.h)}"/>`);
    if (r.kind === 'door' && r.profile && r.profile !== 'slab') {
      // a five-piece door: the frame's inner edge (2 1/4 in in), the glass tinted
      const F = Math.min(2.25, r.w / 3, r.h / 3);
      o.push(
        `<rect class="${r.profile === 'glass' ? 'f-glass' : 'f-panel'}" x="${px(r.x + F)}" y="${px(r.y + F)}" width="${px(r.w - 2 * F)}" height="${px(r.h - 2 * F)}"/>`,
      );
    }
    if (r.kind === 'door') {
      for (let i = 1; i <= r.bars.vertical; i++)
        o.push(
          `<line class="f-bar" x1="${px(r.x + (r.w * i) / (r.bars.vertical + 1))}" x2="${px(r.x + (r.w * i) / (r.bars.vertical + 1))}" y1="${px(r.y)}" y2="${px(r.y + r.h)}"/>`,
        );
      for (let i = 1; i <= r.bars.horizontal; i++)
        o.push(
          `<line class="f-bar" y1="${px(r.y + (r.h * i) / (r.bars.horizontal + 1))}" y2="${px(r.y + (r.h * i) / (r.bars.horizontal + 1))}" x1="${px(r.x)}" x2="${px(r.x + r.w)}"/>`,
        );
    }
  }
  o.push('</svg>');
  return o.join('');
}
