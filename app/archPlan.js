// Plan drawing of stairs, roofs, floor framing and the site (contours, survey points, building pad). Pure: takes the derived view and a feet-to-screen function, returns SVG text
// and the plan points the drawing covers, so planView can include them in its extent. Classes are styled in styles.css.
import { DRAIN_KINDS } from '../src/site/drainage.js';
import { LIGHT_TYPES } from '../src/landscape/lighting.js';
import { PIPE_SIZES, throwOutline } from '../src/landscape/irrigation.js';
import { UTILITY_KINDS } from '../src/site/utilities.js';
import { formatLength } from '../src/core/units.js';
import { inchesToFeet, feetToInches } from '../src/core/scale.js';
import { dimensionGeometry, cloudPath } from '../src/arch/annotations.js';
import { DEVICE_TYPES } from '../src/arch/electrical.js';
import { FIXTURES, sizeLabel as PIPE_LABEL } from '../src/arch/plumbing.js';
import { HVAC_TYPES } from '../src/arch/hvac.js';
import { STUD_SIZES } from '../src/arch/wallFraming.js';
import { MARKUP_COLORS } from '../src/core/comments.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const f1 = (n) => n.toFixed(1);
const pts = (a, S) =>
  a
    .map((p) => {
      const q = S(p);
      return `${f1(q.x)},${f1(q.y)}`;
    })
    .join(' ');

// local stair inches -> plan feet
const stairToPlan = (s) => {
  const c = Math.cos((s.rotation * Math.PI) / 180),
    n = Math.sin((s.rotation * Math.PI) / 180);
  return (x, y) => ({ x: s.x + inchesToFeet(x * c - y * n), y: s.y + inchesToFeet(x * n + y * c) });
};
const stairCorners = (p) => {
  const T = stairToPlan(p.stair);
  return p.rects.flatMap((r) => [T(r.x0, r.y0), T(r.x1, r.y0), T(r.x1, r.y1), T(r.x0, r.y1)]);
};

export function archExtent(view, show = {}) {
  const arch = view.arch;
  if (!arch) return [];
  const out = [];
  if (show.stairs) for (const p of arch.stairs) out.push(...stairCorners(p));
  if (show.decks) for (const dp of arch.decks ?? []) if (dp.rect) out.push({ x: dp.rect.x0, y: dp.rect.y0 }, { x: dp.rect.x1, y: dp.rect.y1 });
  if (show.retaining) for (const rp of arch.retainingWalls ?? []) if (rp.outline) out.push(...rp.footing);
  if (show.furniture) for (const fp of arch.furniture ?? []) out.push(...fp.footprint);
  if (show.play) {
    for (const pp of arch.play ?? []) out.push(...pp.extent);
    for (const sp of arch.surfacing ?? []) out.push(...sp.surfacing.points);
    for (const rp of arch.playRoutes ?? []) out.push(...rp.route.points);
  }
  if (show.stairs) for (const rp of arch.railings ?? []) for (const r of rp.runs) out.push(r.a, r.b);
  if (show.annotations)
    for (const ap of arch.annotations ?? []) {
      const a = ap.annotation;
      out.push(a.a);
      if (a.kind === 'north') out.push({ x: a.a.x + 2.5, y: a.a.y + 2.5 }, { x: a.a.x - 2.5, y: a.a.y - 2.5 });
      if (a.kind === 'text') out.push({ x: a.a.x + Math.min(12, a.text.length * 0.5), y: a.a.y });
      if (a.kind === 'measure') {
        out.pop();
        for (const dd of ap.dims ?? []) out.push(...dimensionGeometry(dd).line);
      } else if (a.kind === 'dimension') {
        const g = dimensionGeometry(a);
        out.push(...g.line);
      } else if (a.kind === 'leader') out.push(a.b);
    }
  if (show.roofs) for (const r of arch.roofs) out.push(...(r.outline ?? []));
  if (show.framing) for (const f of arch.floors) if (f.rect) out.push({ x: f.rect.x0, y: f.rect.y0 }, { x: f.rect.x1, y: f.rect.y1 });
  if (show.site) {
    for (const lp of arch.lots ?? []) out.push(...(lp.polygon ?? lp.points));
    for (const up of arch.utilities ?? []) out.push(...up.utility.points);
    for (const hp of arch.hardscape ?? []) out.push(...hp.hardscape.points);
    for (const fp of arch.fences ?? []) out.push(...fp.fence.points);
    for (const wp of arch.water ?? []) out.push(...wp.water.points);
    for (const hp of arch.sprinklers ?? [])
      out.push({ x: hp.head.x - hp.head.radius, y: hp.head.y - hp.head.radius }, { x: hp.head.x + hp.head.radius, y: hp.head.y + hp.head.radius });
    for (const pp of arch.irrPipes ?? []) out.push(...pp.pipe.points);
    for (const lp of arch.lights ?? []) out.push({ x: lp.light.x, y: lp.light.y });
    for (const sp of arch.structures ?? []) out.push(...sp.footprint);
  }
  if (show.plants) {
    for (const bp of arch.beds ?? []) out.push(...bp.bed.points);
    for (const pp of arch.plants ?? []) {
      const r = pp.mature.spread / 2;
      out.push({ x: pp.plant.x - r, y: pp.plant.y - r }, { x: pp.plant.x + r, y: pp.plant.y + r });
    }
    if (arch.sunPath) {
      const { center: c, radius: r } = arch.sunPath;
      out.push({ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r });
    }
    if (arch.northArrow) out.push({ x: arch.northArrow.at.x + 4, y: arch.northArrow.at.y + 6 });
    out.push(...arch.site.terrain.points.map((p) => ({ x: p.x, y: p.y })));
    for (const sp of arch.spots ?? []) out.push({ x: sp.spot.x, y: sp.spot.y });
    for (const sw of arch.swales ?? []) out.push(...sw.swale.points);
    for (const d of arch.drains ?? []) out.push({ x: d.drain.x, y: d.drain.y });
    for (const r of arch.drainRuns ?? []) out.push(...r.run.points);
    for (const e of arch.earthAreas ?? []) out.push(...e.area.points);
  }
  if (show.electric) {
    for (const e of arch.electric ?? []) out.push({ x: e.device.x, y: e.device.y });
  }
  if (show.loads) for (const p of arch.loads ?? []) out.push({ x: p.post.x, y: p.post.y });
  if (show.ceilings) for (const s of arch.soffits ?? []) out.push(...s.soffit.points);
  if (show.hvac) {
    for (const u of arch.hvac ?? []) out.push({ x: u.unit.x, y: u.unit.y });
    for (const d of arch.ducts ?? []) out.push(...d.duct.points);
  }
  if (show.plumbing) {
    for (const f of arch.fixtures ?? []) out.push({ x: f.fixture.x, y: f.fixture.y });
    for (const r of arch.plumbRuns ?? []) out.push(...r.line.points);
    if (arch.site.terrain.site.pad) out.push(...arch.site.terrain.site.pad.polygon);
  }
  // section lines run 3 ft past the walls with a bubble beyond: keep room for them
  if (show.sections && arch.sections?.length) {
    const pts2 = Object.values(view.project.walls).flatMap((w) => [w.start, w.end]);
    if (pts2.length) {
      const xs = pts2.map((p) => p.x),
        ys = pts2.map((p) => p.y);
      for (const sp of arch.sections)
        if (sp.section.axis === 'y') out.push({ x: Math.min(...xs) - 5, y: sp.section.at }, { x: Math.max(...xs) + 5, y: sp.section.at });
        else out.push({ x: sp.section.at, y: Math.min(...ys) - 5 }, { x: sp.section.at, y: Math.max(...ys) + 5 });
    }
  }
  if (show.annotations) for (const wp of arch.walks ?? []) out.push(...wp.walk.points);
  if (show.annotations) for (const cp of arch.comments ?? []) out.push({ x: cp.comment.x, y: cp.comment.y });
  if (show.annotations) for (const mp of arch.markups ?? []) out.push(...mp.markup.points);
  // detail circles: the whole circle
  if (show.annotations)
    for (const ap of arch.annotations ?? []) {
      const a = ap.annotation;
      if (a.kind !== 'detail') continue;
      const r = Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y);
      out.push({ x: a.a.x - r, y: a.a.y - r }, { x: a.a.x + r, y: a.a.y + r });
    }
  return out;
}

export function archLayers(view, { show = {}, S, scale, units = 'imperial', selection = null, levelId = null, stack = [], refs = null } = {}) {
  const arch = view.arch,
    o = [];
  if (!arch) return o;
  const sel = (kind, id) => (selection?.type === 'arch' && selection.kind === kind && selection.id === id ? ' selected' : '');

  // a callout bubble: the mark on top, the sheet it is drawn on underneath (when known), a link to that sheet in the printed set
  const bubble = (x, y, top, sheet, cls = 'section') =>
    sheet
      ? `<a href="#sheet-${sheet}"><circle class="${cls}-tag" cx="${f1(x)}" cy="${f1(y)}" r="11"/><line class="${cls}-split" x1="${f1(x - 11)}" y1="${f1(y)}" x2="${f1(x + 11)}" y2="${f1(y)}"/><text class="${cls}-text" x="${f1(x)}" y="${f1(y - 2.5)}" text-anchor="middle">${top}</text><text class="${cls}-sheet" x="${f1(x)}" y="${f1(y + 8.5)}" text-anchor="middle">${sheet}</text></a>`
      : `<circle class="${cls}-tag" cx="${f1(x)}" cy="${f1(y)}" r="8"/><text class="${cls}-text" x="${f1(x)}" y="${f1(y + 3.5)}" text-anchor="middle">${top}</text>`;
  const detailNo = new Map((arch.annotations ?? []).filter((ap) => ap.annotation.kind === 'detail').map((ap, i) => [ap.annotation.id, i + 1]));
  // annotations: dimension strings, notes, leaders and the north arrow
  if (show.annotations)
    for (const ap of arch.annotations ?? []) {
      const a = ap.annotation;
      const onLevel = a.kind === 'measure' ? ap.levelId : a.levelId;
      if (levelId && onLevel && onLevel !== levelId) continue;
      const id = a.id,
        fs = { S: 10, M: 12, L: 16 }[a.size],
        cls = `annot${sel('annotations', id)}`,
        tx = (s) => esc(s);
      // one dimension string: the line, extension lines, ticks and the reading
      const dimSvg = (dd, label) => {
        const g = dimensionGeometry(dd),
          p1 = S(g.line[0]),
          p2 = S(g.line[1]),
          m = S(g.mid),
          ang = -g.angle,
          flip = ang > 90 || ang < -90 ? ang + 180 : ang;
        return [
          `<line class="dim-line" x1="${f1(p1.x)}" y1="${f1(p1.y)}" x2="${f1(p2.x)}" y2="${f1(p2.y)}"/>`,
          ...g.ext.map(([u, v]) => {
            const e1 = S(u),
              e2 = S(v);
            return `<line class="dim-ext" x1="${f1(e1.x)}" y1="${f1(e1.y)}" x2="${f1(e2.x)}" y2="${f1(e2.y)}"/>`;
          }),
          ...[p1, p2].map((q) => `<circle class="dim-tick" cx="${f1(q.x)}" cy="${f1(q.y)}" r="2.4"/>`),
          `<text class="dim-text" x="${f1(m.x)}" y="${f1(m.y - 3)}" text-anchor="middle" font-size="${fs}" transform="rotate(${f1(flip)} ${f1(m.x)} ${f1(m.y)})">${tx(label)}</text>`,
        ].join('');
      };
      if (a.kind === 'dimension') {
        o.push(`<g class="${cls}" data-arch="annotations:${esc(id)}">${dimSvg(a, a.text.trim() || formatLength(ap.length, units))}</g>`);
      } else if (a.kind === 'measure') {
        if (!ap.dims?.length) continue;
        o.push(
          `<g class="${cls} measure" data-arch="annotations:${esc(id)}">${ap.dims.map((dd) => dimSvg({ a: dd.a, b: dd.b, offset: dd.offset }, formatLength(dd.length, units))).join('')}</g>`,
        );
      } else if (a.kind === 'text') {
        const c = S(a.a);
        o.push(
          `<g class="${cls}" data-arch="annotations:${esc(id)}">${a.text
            .split('\n')
            .map((line, k) => `<text class="note-text" x="${f1(c.x)}" y="${f1(c.y + k * (fs + 3))}" font-size="${fs}">${tx(line)}</text>`)
            .join('')}</g>`,
        );
      } else if (a.kind === 'leader') {
        const tip = S(a.a),
          end = S(a.b),
          ang = Math.atan2(tip.y - end.y, tip.x - end.x),
          h1 = { x: tip.x - Math.cos(ang - 0.4) * 9, y: tip.y - Math.sin(ang - 0.4) * 9 },
          h2 = { x: tip.x - Math.cos(ang + 0.4) * 9, y: tip.y - Math.sin(ang + 0.4) * 9 };
        o.push(
          `<g class="${cls}" data-arch="annotations:${esc(id)}"><line class="leader-line" x1="${f1(end.x)}" y1="${f1(end.y)}" x2="${f1(tip.x)}" y2="${f1(tip.y)}"/><polygon class="leader-head" points="${f1(tip.x)},${f1(tip.y)} ${f1(h1.x)},${f1(h1.y)} ${f1(h2.x)},${f1(h2.y)}"/><text class="note-text" x="${f1(end.x + 4)}" y="${f1(end.y - 4)}" font-size="${fs}">${tx(a.text)}</text></g>`,
        );
      } else if (a.kind === 'cloud') {
        const p = S(a.a),
          q = S(a.b),
          tx0 = Math.max(p.x, q.x),
          ty0 = Math.min(p.y, q.y);
        o.push(
          `<g class="${cls}" data-arch="annotations:${esc(id)}"><path class="rev-cloud" d="${cloudPath(p, q)}"/><polygon class="rev-tag" points="${f1(tx0)},${f1(ty0 - 18)} ${f1(tx0 - 10)},${f1(ty0 - 1)} ${f1(tx0 + 10)},${f1(ty0 - 1)}"/><text class="rev-num" x="${f1(tx0)}" y="${f1(ty0 - 4)}" text-anchor="middle">${tx(a.text || '1')}</text></g>`,
        );
      } else if (a.kind === 'detail') {
        // a dashed circle round the part drawn larger, a leader to a bubble with the detail number over its sheet, and the title
        const c = S(a.a),
          e = S(a.b),
          r = Math.max(6, Math.hypot(e.x - c.x, e.y - c.y)),
          bx = c.x + (r + 22) * Math.SQRT1_2,
          by = c.y - (r + 22) * Math.SQRT1_2,
          ref = refs?.details?.[id];
        o.push(
          `<g class="${cls}" data-arch="annotations:${esc(id)}"><circle class="detail-ring" cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(r)}"/><line class="detail-leader" x1="${f1(c.x + r * Math.SQRT1_2)}" y1="${f1(c.y - r * Math.SQRT1_2)}" x2="${f1(bx - 8)}" y2="${f1(by + 8)}"/>${bubble(bx, by, String(ref?.num ?? detailNo.get(id) ?? 1), ref?.sheet ?? 0, 'detail')}<text class="note-text" x="${f1(bx + 14)}" y="${f1(by + 4)}" font-size="${fs}">${tx(a.text)}</text></g>`,
        );
      } else if (a.kind === 'north') {
        const c = S(a.a),
          r = { S: 18, M: 28, L: 40 }[a.size];
        o.push(
          `<g class="${cls}" data-arch="annotations:${esc(id)}" transform="rotate(${-a.angle} ${f1(c.x)} ${f1(c.y)})"><circle class="north-ring" cx="${f1(c.x)}" cy="${f1(c.y)}" r="${r}"/><polygon class="north-arrow" points="${f1(c.x)},${f1(c.y - r - 6)} ${f1(c.x - r * 0.35)},${f1(c.y + r * 0.5)} ${f1(c.x)},${f1(c.y + r * 0.2)} ${f1(c.x + r * 0.35)},${f1(c.y + r * 0.5)}"/><text class="north-n" x="${f1(c.x)}" y="${f1(c.y - r - 10)}" text-anchor="middle" font-size="${fs + 2}">N</text></g>`,
        );
      }
    }
  // pen markup, then comment pins numbered in the order they were made (resolved ones faded)
  if (show.annotations) {
    for (const mp of arch.markups ?? []) {
      const m = mp.markup;
      if (levelId && m.levelId && m.levelId !== levelId) continue;
      o.push(
        `<polyline class="markup${sel('markups', m.id)}" data-arch="markups:${esc(m.id)}" points="${m.points
          .map((q) => S(q))
          .map((q) => `${f1(q.x)},${f1(q.y)}`)
          .join(' ')}" stroke="${MARKUP_COLORS[m.color]}" stroke-width="${m.width}"/>`,
      );
    }
    (arch.comments ?? []).forEach((cp, i) => {
      const c = cp.comment;
      if (levelId && c.levelId && c.levelId !== levelId) return;
      const q = S({ x: c.x, y: c.y });
      o.push(
        `<g class="comment-pin ${c.status}${sel('comments', c.id)}" data-arch="comments:${esc(c.id)}"><title>${esc(c.text)}</title><path d="M${f1(q.x)} ${f1(q.y)} l-6 -10 a 8 8 0 1 1 12 0 z"/><text x="${f1(q.x)}" y="${f1(q.y - 13)}" text-anchor="middle">${i + 1}</text></g>`,
      );
    });
  }
  // walkthrough paths: dashed, an eye at the start, an arrow at the end, the name and the time it takes
  if (show.annotations)
    for (const wp of arch.walks ?? []) {
      const w = wp.walk;
      if (levelId && w.levelId && w.levelId !== levelId) continue;
      const P = w.points.map(S),
        a = P.at(-2),
        b = P.at(-1),
        ang = Math.atan2(b.y - a.y, b.x - a.x),
        h1 = { x: b.x - Math.cos(ang - 0.45) * 10, y: b.y - Math.sin(ang - 0.45) * 10 },
        h2 = { x: b.x - Math.cos(ang + 0.45) * 10, y: b.y - Math.sin(ang + 0.45) * 10 };
      o.push(
        `<g class="walk${sel('walks', w.id)}" data-arch="walks:${esc(w.id)}"><polyline class="walk-path" points="${P.map((q) => `${f1(q.x)},${f1(q.y)}`).join(' ')}"/><polygon class="walk-head" points="${f1(b.x)},${f1(b.y)} ${f1(h1.x)},${f1(h1.y)} ${f1(h2.x)},${f1(h2.y)}"/><circle class="walk-eye" cx="${f1(P[0].x)}" cy="${f1(P[0].y)}" r="5"/><text class="walk-label" x="${f1(P[0].x + 8)}" y="${f1(P[0].y - 6)}">${esc(w.name)} (${Math.round(wp.seconds)} s)</text></g>`,
      );
    }
  // railings: the rail as a heavy line, a dot at every post
  if (show.stairs)
    for (const rp of arch.railings ?? []) {
      if (!rp.runs.length || (levelId && rp.railing.levelId && rp.railing.levelId !== levelId)) continue;
      const id = rp.railing.id;
      for (const r of rp.runs) {
        const a = S(r.a),
          b = S(r.b);
        o.push(`<line class="rail${sel('railings', id)}" data-arch="railings:${esc(id)}" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
      }
      for (const q of rp.posts) {
        const c = S(q);
        o.push(`<rect class="rail-post" x="${f1(c.x - 2.5)}" y="${f1(c.y - 2.5)}" width="5" height="5"/>`);
      }
    }
  // furniture: the footprint of each piece with its front edge heavier, and its name and size
  if (show.furniture)
    for (const fp of arch.furniture ?? []) {
      if (levelId && fp.piece.levelId && fp.piece.levelId !== levelId) continue;
      const id = fp.piece.id,
        F = fp.footprint,
        a = S(F[0]),
        b = S(F[1]),
        mid = S({ x: (F[0].x + F[2].x) / 2, y: (F[0].y + F[2].y) / 2 });
      o.push(
        `<polygon class="furn${sel('furniture', id)}" data-arch="furniture:${esc(id)}" points="${pts(F, S)}"/>`,
        `<line class="furn-front" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`,
        `<text class="framing-label" x="${f1(mid.x)}" y="${f1(mid.y)}" text-anchor="middle">${esc(fp.piece.name)} ${esc(formatLength(inchesToFeet(fp.bounds.w), units))} x ${esc(formatLength(inchesToFeet(fp.bounds.d), units))}</text>`,
      );
    }
  // playground: surfacing areas tinted with their material and depth; each piece's use zones dashed (the zones nothing may overlap in orange),
  // the footprint solid with its name and fall height. A piece's drawing is one group, so dragging it moves its zones too.
  if (show.play) {
    for (const sp of arch.surfacing ?? []) {
      const s = sp.surfacing;
      if (levelId && s.levelId && s.levelId !== levelId) continue;
      const P = s.points,
        c = S({ x: P.reduce((a, q) => a + q.x, 0) / P.length, y: P.reduce((a, q) => a + q.y, 0) / P.length });
      o.push(
        `<polygon class="play-surf surf-${esc(s.material)}${sel('surfacing', s.id)}" data-arch="surfacing:${esc(s.id)}" points="${pts(P, S)}"/>`,
        `<text class="play-surf-label" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="middle">${esc(s.name)}: ${esc(sp.protects ? `protects to ${formatLength(sp.protects, units)}` : 'not rated')}</text>`,
      );
    }
    // accessible routes: a wide translucent band as wide as the route, with its name and width
    for (const rp of arch.playRoutes ?? []) {
      const r = rp.route;
      if (levelId && r.levelId && r.levelId !== levelId) continue;
      const P = r.points.map(S),
        wpx = Math.max(3, inchesToFeet(r.width) * scale),
        d = P.map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`).join(' '),
        m = P[Math.floor(P.length / 2) - (P.length % 2 ? 0 : 1)];
      o.push(
        `<g class="play-route${sel('playRoutes', r.id)}" data-arch="playRoutes:${esc(r.id)}"><path class="play-route-band" d="${d}" stroke-width="${f1(wpx)}"/><path class="play-route-line" d="${d}"/><text class="play-sub" x="${f1(m.x + 6)}" y="${f1(m.y - 6)}">${esc(r.name)}, ${r.width} in</text></g>`,
      );
    }
    for (const pp of arch.play ?? []) {
      const p = pp.piece;
      if (levelId && p.levelId && p.levelId !== levelId) continue;
      const F = pp.footprint,
        mid = S({ x: (F[0].x + F[2].x) / 2, y: (F[0].y + F[2].y) / 2 });
      o.push(
        `<g class="play${sel('play', p.id)}" data-arch="play:${esc(p.id)}">`,
        ...pp.zones.map((z) => `<polygon class="play-zone${z.noOverlap ? ' no-overlap' : ''}" points="${pts(z.poly, S)}"/>`),
        `<polygon class="play-foot${pp.topLines ? ' traced' : ''}" points="${pts(F, S)}"/>`,
        ...(pp.topLines ?? []).map(([a, b]) => {
          const A = S(a),
            B = S(b);
          return `<line class="play-top" x1="${f1(A.x)}" y1="${f1(A.y)}" x2="${f1(B.x)}" y2="${f1(B.y)}"/>`;
        }),
        `<text class="framing-label" x="${f1(mid.x)}" y="${f1(mid.y)}" text-anchor="middle">${esc(p.name)}</text>`,
        pp.zones.length
          ? `<text class="play-sub" x="${f1(mid.x)}" y="${f1(mid.y + 12)}" text-anchor="middle">fall height ${esc(formatLength(pp.fallHeight, units))}, ages ${esc(p.age)}</text>`
          : '',
        `</g>`,
      );
    }
  }
  // retaining walls: the footing faintly, the stem solid, ticks on the side that is held back, and a label with the height
  if (show.retaining)
    for (const rp of arch.retainingWalls ?? []) {
      if (!rp.outline) continue;
      const id = rp.wall.id,
        q = rp.quantities,
        mid = S({ x: (rp.wall.a.x + rp.wall.b.x) / 2, y: (rp.wall.a.y + rp.wall.b.y) / 2 });
      o.push(
        `<polygon class="retain-footing" points="${pts(rp.footing, S)}"/>`,
        `<polygon class="retain${sel('retainingWalls', id)}" data-arch="retainingWalls:${esc(id)}" points="${pts(rp.outline, S)}"/>`,
      );
      const L = rp.length,
        n = Math.max(2, Math.round(L / 2));
      for (let k = 0; k <= n; k++) {
        const t = k / n,
          a = { x: rp.wall.a.x + (rp.wall.b.x - rp.wall.a.x) * t, y: rp.wall.a.y + (rp.wall.b.y - rp.wall.a.y) * t },
          b = { x: a.x + rp.hi.x * 0.9, y: a.y + rp.hi.y * 0.9 },
          A = S(a),
          B = S(b);
        o.push(`<line class="retain-tick" x1="${f1(A.x)}" y1="${f1(A.y)}" x2="${f1(B.x)}" y2="${f1(B.y)}"/>`);
      }
      o.push(
        `<text class="framing-label" x="${f1(mid.x)}" y="${f1(mid.y - 6)}" text-anchor="middle">${esc(rp.wall.name)} ${esc(formatLength(q.maxHeight, units))} high${q.engineer ? ' (engineer)' : ''}</text>`,
      );
    }
  // decks and porches: the surface, the joists faintly, the beam, the posts, the railing and a label
  if (show.decks)
    for (const dp of arch.decks ?? []) {
      if (!dp.rect || (levelId && dp.deck.levelId && dp.deck.levelId !== levelId)) continue;
      const r = dp.rect,
        id = dp.deck.id,
        A = S({ x: r.x0, y: r.y1 }),
        B = S({ x: r.x1, y: r.y0 });
      o.push(
        `<rect class="deck${sel('decks', id)}" data-arch="decks:${esc(id)}" x="${f1(A.x)}" y="${f1(A.y)}" width="${f1(B.x - A.x)}" height="${f1(B.y - A.y)}"/>`,
      );
      for (const pc of dp.pieces) {
        const a = S(pc.from),
          b = S(pc.to);
        o.push(`<line class="deck-${pc.kind === 'joist' ? 'joist' : 'beam'}" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
      }
      if (dp.stairs) {
        // stairs: the flight with a line per tread, an arrow down, and the landing pad
        const s = dp.stairs,
          r2_ = s.rect,
          A2 = S({ x: r2_.x0, y: r2_.y1 }),
          B2 = S({ x: r2_.x1, y: r2_.y0 }),
          horiz = s.side === 'south' || s.side === 'north',
          lr = s.landing,
          LA = S({ x: lr.x0, y: lr.y1 }),
          LB = S({ x: lr.x1, y: lr.y0 });
        o.push(
          `<rect class="deck-landing" x="${f1(LA.x)}" y="${f1(LA.y)}" width="${f1(LB.x - LA.x)}" height="${f1(LB.y - LA.y)}"/>`,
          `<rect class="deck-stair" x="${f1(A2.x)}" y="${f1(A2.y)}" width="${f1(B2.x - A2.x)}" height="${f1(B2.y - A2.y)}"/>`,
        );
        for (let k = 1; k <= s.treads; k++) {
          const f = k / (s.treads + 1),
            a = horiz
              ? S({ x: r2_.x0, y: s.side === 'south' ? r2_.y1 - (r2_.y1 - r2_.y0) * f : r2_.y0 + (r2_.y1 - r2_.y0) * f })
              : S({ x: s.side === 'west' ? r2_.x1 - (r2_.x1 - r2_.x0) * f : r2_.x0 + (r2_.x1 - r2_.x0) * f, y: r2_.y0 }),
            b = horiz
              ? S({ x: r2_.x1, y: s.side === 'south' ? r2_.y1 - (r2_.y1 - r2_.y0) * f : r2_.y0 + (r2_.y1 - r2_.y0) * f })
              : S({ x: s.side === 'west' ? r2_.x1 - (r2_.x1 - r2_.x0) * f : r2_.x0 + (r2_.x1 - r2_.x0) * f, y: r2_.y1 });
          o.push(`<line class="deck-tread" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
        }
      }
      for (const c of dp.columns ?? []) {
        const a = S({ x: c.x - c.size / 24, y: c.y + c.size / 24 }),
          b = S({ x: c.x + c.size / 24, y: c.y - c.size / 24 });
        o.push(`<rect class="deck-column" x="${f1(a.x)}" y="${f1(a.y)}" width="${f1(b.x - a.x)}" height="${f1(b.y - a.y)}"/>`);
      }
      for (const q of dp.posts) {
        const c = S(q);
        o.push(`<rect class="deck-post" x="${f1(c.x - 3)}" y="${f1(c.y - 3)}" width="6" height="6"/>`);
      }
      for (const l of dp.railLines) {
        const a = S(l.a),
          b = S(l.b);
        o.push(`<line class="deck-rail" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
      }
      const c = S({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
      o.push(
        `<text class="framing-label" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="middle">${esc(dp.deck.name)} ${esc(formatLength(r.x1 - r.x0, units))} x ${esc(formatLength(r.y1 - r.y0, units))}, ${esc(dp.deck.joistSize)} @ ${esc(dp.deck.spacing)}</text>`,
      );
    }

  // section lines: a chain line across the house with the name at each end and arrows toward the side being looked at
  if (show.sections && arch.sections?.length) {
    const ws = Object.values(view.project.walls),
      pts2 = ws.flatMap((w) => [w.start, w.end]);
    if (pts2.length)
      for (const sp of arch.sections) {
        const s = sp.section,
          lo = (c) => Math.min(...pts2.map((p) => p[c])) - 3,
          hi = (c) => Math.max(...pts2.map((p) => p[c])) + 3;
        const a = s.axis === 'y' ? { x: lo('x'), y: s.at } : { x: s.at, y: lo('y') },
          b = s.axis === 'y' ? { x: hi('x'), y: s.at } : { x: s.at, y: hi('y') },
          p1 = S(a),
          p2 = S(b);
        const look = s.axis === 'y' ? { x: 0, y: s.dir } : { x: s.dir, y: 0 },
          lx = look.x * 14,
          ly = -look.y * 14,
          tag = esc((s.name.match(/[A-Z](?=-)/) ?? [s.name.slice(0, 1)])[0]);
        o.push(
          `<g class="section-line${sel('sections', s.id)}" data-arch="sections:${esc(s.id)}"><line class="section-hit" x1="${f1(p1.x)}" y1="${f1(p1.y)}" x2="${f1(p2.x)}" y2="${f1(p2.y)}"/><line class="section-chain" x1="${f1(p1.x)}" y1="${f1(p1.y)}" x2="${f1(p2.x)}" y2="${f1(p2.y)}"/>` +
            [p1, p2]
              .map(
                (q) =>
                  `<line class="section-arrow" x1="${f1(q.x)}" y1="${f1(q.y)}" x2="${f1(q.x + lx)}" y2="${f1(q.y + ly)}"/>${bubble(q.x + lx * 1.6, q.y + ly * 1.6, tag, refs?.sections?.[s.id] ?? 0)}`,
              )
              .join('') +
            '</g>',
        );
      }
  }

  // the sun path over the house: a ring for the horizon, an arc for each of the solstices and equinoxes, and the hours along the summer arc;
  // a true-north arrow beside the house
  if (show.site && arch.sunPath) {
    const sp = arch.sunPath,
      c = S(sp.center),
      edge = S({ x: sp.center.x + sp.radius, y: sp.center.y }),
      R = Math.abs(edge.x - c.x),
      at = (q) => ({ x: c.x + q.x * R, y: c.y - q.y * R });
    o.push(`<circle class="sun-ring" cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(R)}"/>`);
    sp.days.forEach((d, i) => {
      if (d.points.length < 2) return;
      const P = d.points.map(at);
      o.push(`<polyline class="sun-arc sun-arc-${i}" points="${P.map((q) => `${f1(q.x)},${f1(q.y)}`).join(' ')}"/>`);
      const tip = P[Math.floor(P.length / 2)];
      o.push(`<text class="sun-label" x="${f1(tip.x)}" y="${f1(tip.y - 4)}" text-anchor="middle">${esc(d.label)}</text>`);
      if (i === 0)
        for (const q of d.points.filter((p) => Number.isInteger(p.hour) && p.hour % 2 === 0)) {
          const s = at(q);
          o.push(
            `<circle class="sun-hour" cx="${f1(s.x)}" cy="${f1(s.y)}" r="2"/><text class="sun-label" x="${f1(s.x + 4)}" y="${f1(s.y + 3)}">${q.hour}</text>`,
          );
        }
    });
  }
  if (show.site && arch.northArrow) {
    const n = arch.northArrow,
      c = S(n.at),
      ang = (Math.atan2(n.dir.x, n.dir.y) * 180) / Math.PI;
    o.push(
      `<g class="true-north" transform="rotate(${f1(ang)} ${f1(c.x)} ${f1(c.y)})"><polygon points="${f1(c.x)},${f1(c.y - 22)} ${f1(c.x - 7)},${f1(c.y + 8)} ${f1(c.x)},${f1(c.y + 2)} ${f1(c.x + 7)},${f1(c.y + 8)}"/><text x="${f1(c.x)}" y="${f1(c.y - 26)}" text-anchor="middle">N</text></g>`,
    );
  }
  // hardscape: areas tinted with their material and labelled with the area; stepping stones as squares along their path; edging and curbs as lines
  if (show.site)
    for (const hp of arch.hardscape ?? []) {
      const h = hp.hardscape;
      if (levelId && h.levelId && h.levelId !== levelId) continue;
      const P = h.points;
      if (hp.form === 'area') {
        const c = S({ x: P.reduce((a, q) => a + q.x, 0) / P.length, y: P.reduce((a, q) => a + q.y, 0) / P.length });
        o.push(
          `<g class="hard hard-${esc(h.material)}${h.edged ? ' hard-edged' : ''}${sel('hardscape', h.id)}" data-arch="hardscape:${esc(h.id)}"><polygon points="${pts(P, S)}"/><text class="hard-label" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="middle">${esc(h.name)}, ${hp.area} sq ft${hp.grade ? `, ${hp.grade.running} %` : ''}</text></g>`,
        );
      } else {
        const d = P.map(S)
          .map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`)
          .join(' ');
        let marks = '';
        if (h.type === 'stones') {
          const half = h.stone / 24;
          marks = (hp.stones ?? [])
            .map(
              (q) =>
                `<polygon class="hard-stone" points="${pts(
                  [
                    { x: q.x - half, y: q.y - half },
                    { x: q.x + half, y: q.y - half },
                    { x: q.x + half, y: q.y + half },
                    { x: q.x - half, y: q.y + half },
                  ],
                  S,
                )}"/>`,
            )
            .join('');
        }
        o.push(
          `<g class="hard hard-${esc(h.type)}${sel('hardscape', h.id)}" data-arch="hardscape:${esc(h.id)}"><path class="hard-line" d="${d}"/>${marks}</g>`,
        );
      }
    }
  // irrigation: pipes as lines in their zone's colour with the size, each head's throw as a light circle or wedge, the head as a dot
  if (show.site) {
    const zc = (z) => `zone-c${z % 8}`;
    for (const pp of arch.irrPipes ?? []) {
      const p = pp.pipe;
      if (levelId && p.levelId && p.levelId !== levelId) continue;
      const P = p.points.map(S),
        d = P.map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`).join(' '),
        m = P[Math.floor((P.length - 1) / 2)],
        n = P[Math.floor((P.length - 1) / 2) + 1] ?? m;
      o.push(
        `<g class="irr-pipe ${p.zone === 0 ? 'irr-main' : zc(p.zone)}${sel('irrPipes', p.id)}" data-arch="irrPipes:${esc(p.id)}"><path d="${d}"/><text class="irr-label" x="${f1((m.x + n.x) / 2)}" y="${f1((m.y + n.y) / 2 - 4)}" text-anchor="middle">${esc(PIPE_SIZES[p.size].label)}${p.zone ? ` Z${p.zone}` : ' main'}</text></g>`,
      );
    }
    for (const hp of arch.sprinklers ?? []) {
      const h = hp.head;
      if (levelId && h.levelId && h.levelId !== levelId) continue;
      const c = S({ x: h.x, y: h.y }),
        wedge = throwOutline(h),
        k = Math.abs(S({ x: h.x + 1, y: h.y }).x - c.x),
        shape = wedge
          ? `<polygon class="irr-throw" points="${pts(wedge, S)}"/>`
          : `<circle class="irr-throw" cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(h.radius * k)}"/>`;
      o.push(
        `<g class="irr-head irr-${esc(h.type)} ${zc(h.zone)}${sel('sprinklers', h.id)}" data-arch="sprinklers:${esc(h.id)}">${h.type === 'spray' || h.type === 'rotor' || h.type === 'rotary' ? shape : ''}<circle class="irr-dot" cx="${f1(c.x)}" cy="${f1(c.y)}" r="3"/></g>`,
      );
    }
  }
  // outdoor structures: the outline (with the overhang), posts as filled squares, rafters as thin lines, the counter of a kitchen, and the name
  if (show.site)
    for (const sp of arch.structures ?? []) {
      const s = sp.structure;
      if (levelId && s.levelId && s.levelId !== levelId) continue;
      const c = Math.cos((s.rotation * Math.PI) / 180),
        sn = Math.sin((s.rotation * Math.PI) / 180),
        P = (lx, ly) => S({ x: s.x + lx * c - ly * sn, y: s.y + lx * sn + ly * c }),
        rect = (q) => [P(q.x0, q.y0), P(q.x1, q.y0), P(q.x1, q.y1), P(q.x0, q.y1)].map((v) => `${f1(v.x)},${f1(v.y)}`).join(' ');
      const bits = [];
      for (const q of sp.parts) {
        if (q.kind === 'post') bits.push(`<polygon class="st-post" points="${rect(q)}"/>`);
        else if (q.kind === 'rafter' || q.kind === 'beam') bits.push(`<polygon class="st-${q.kind}" points="${rect(q)}"/>`);
        else if (q.kind === 'counter' || q.kind === 'wall') bits.push(`<polygon class="st-${q.kind}" points="${rect(q)}"/>`);
        else if (q.kind === 'grill' || q.kind === 'front') bits.push(`<polygon class="st-item st-${esc(q.item ?? q.kind)}" points="${rect(q)}"/>`);
      }
      const m = P(0, 0);
      o.push(
        `<g class="st st-${esc(s.type)}${sel('structures', s.id)}" data-arch="structures:${esc(s.id)}"><polygon class="st-outline" points="${pts(sp.footprint, S)}"/>${bits.join('')}<text class="hard-label" x="${f1(m.x)}" y="${f1(m.y)}" text-anchor="middle">${esc(s.name)}</text></g>`,
      );
    }
  // landscape lighting: each circuit's cable dashed from its transformer, fixtures as a ring with their letter, the transformer as a square
  // load path: bearing walls on this level in a heavy band, the lengths with nothing under them dashed in red, posts as filled squares
  if (show.loads && arch.loadPath) {
    const LP = arch.loadPath,
      lvId = levelId ?? stack[0]?.id ?? null,
      ids = new Set(lvId ? (LP.bearing[lvId] ?? []) : Object.values(LP.bearing).flat());
    for (const w of Object.values(view.project.walls ?? {})) {
      if (!ids.has(w.id)) continue;
      const a = S(w.start),
        b = S(w.end);
      o.push(`<line class="lp-bearing" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
    }
    for (const g of LP.gaps) {
      if (lvId && g.levelId !== lvId) continue;
      const a = S(g.a),
        b = S(g.b);
      o.push(
        `<line class="lp-gap" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/><text class="lp-label" x="${f1((a.x + b.x) / 2)}" y="${f1((a.y + b.y) / 2 - 6)}" text-anchor="middle">beam? ${g.length} ft</text>`,
      );
    }
    for (const pp of arch.loads ?? []) {
      const p = pp.post;
      if (lvId && p.levelId && p.levelId !== lvId) continue;
      const c = S({ x: p.x, y: p.y }),
        row = LP.rows.find((r) => r.id === p.id),
        bad = row?.on === 'nothing';
      o.push(
        `<g class="lp-post${bad ? ' lp-bad' : ''}${sel('loads', p.id)}" data-arch="loads:${esc(p.id)}"><rect x="${f1(c.x - 5)}" y="${f1(c.y - 5)}" width="10" height="10"/><text class="lp-label" x="${f1(c.x)}" y="${f1(c.y - 8)}" text-anchor="middle">${esc(p.name)}</text></g>`,
      );
    }
  }
  // HVAC: ducts drawn at their width (supply blue, return grey) with the size, then registers, grilles and equipment by their symbols
  // finishes: each room's tile layout clipped to the room, tinted with its wall colour, and its finish label
  if (show.finishes && arch.finishes) {
    arch.finishes.rows.forEach((f, i) => {
      if (levelId && f.levelId && f.levelId !== levelId) return;
      const pid = `fin-${i}-${(levelId ?? 'all').replace(/[^\w-]/g, '')}`,
        xs = f.outline.map((q) => q.x),
        ys = f.outline.map((q) => q.y),
        m = S({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
      const lines = (f.tiles?.lines ?? [])
        .map(([a0, b0]) => {
          const a = S(a0),
            b = S(b0);
          return `<line class="fin-grout" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`;
        })
        .join('');
      o.push(
        `<g class="fin"><clipPath id="${pid}"><polygon points="${pts(f.outline, S)}"/></clipPath><polygon class="fin-room" points="${pts(f.outline, S)}"${f.wallColor ? ` style="stroke:${f.wallColor}"` : ''}/><g clip-path="url(#${pid})">${lines}</g><text class="fin-label" x="${f1(m.x)}" y="${f1(m.y + 14)}" text-anchor="middle">${esc(f.tile || 'No tile')}</text></g>`,
      );
    });
  }
  // the ceiling plan: each room's ceiling outline and label, a tray's raised middle, coffer beams (clipped to the room), a vault's ridge,
  // soffits with their underside height, and the lights and fans on the ceiling
  if (show.ceilings && (arch.ceilings || arch.soffits?.length)) {
    for (const c of arch.ceilings?.rooms ?? []) {
      if (levelId && c.levelId && c.levelId !== levelId) continue;
      const pid = `clg-${c.roomIndex}-${(levelId ?? 'all').replace(/[^\w-]/g, '')}`,
        xs = c.outline.map((q) => q.x),
        ys = c.outline.map((q) => q.y),
        m = S({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
      const bits = [`<polygon class="clg-room clg-${esc(c.kind)}" points="${pts(c.outline, S)}"/>`];
      if (c.tray) bits.push(`<polygon class="clg-tray" points="${pts(c.tray, S)}"/>`);
      if (c.coffers.length)
        bits.push(
          `<clipPath id="${pid}"><polygon points="${pts(c.outline, S)}"/></clipPath><g clip-path="url(#${pid})">${c.coffers
            .map((l) => {
              const a = S(l.a),
                b = S(l.b);
              return `<line class="clg-beam" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`;
            })
            .join('')}</g>`,
        );
      if (c.ridge) {
        const a = S(c.ridge.a),
          b = S(c.ridge.b);
        bits.push(`<line class="clg-ridge" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
      }
      bits.push(`<text class="clg-label" x="${f1(m.x)}" y="${f1(m.y + 14)}" text-anchor="middle">${esc(c.label)}</text>`);
      o.push(`<g class="clg">${bits.join('')}</g>`);
    }
    for (const sp of arch.soffits ?? []) {
      const s = sp.soffit;
      if (levelId && s.levelId && s.levelId !== levelId) continue;
      const xs = s.points.map((q) => q.x),
        ys = s.points.map((q) => q.y),
        m = S({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
      o.push(
        `<g class="clg-soffit${sel('soffits', s.id)}" data-arch="soffits:${esc(s.id)}"><polygon points="${pts(s.points, S)}"/><text class="clg-label" x="${f1(m.x)}" y="${f1(m.y + 3)}" text-anchor="middle">${esc(s.name)} at ${s.bottom} ft</text></g>`,
      );
    }
    for (const ep of arch.electric ?? []) {
      const d = ep.device;
      if (d.height !== 0 || (levelId && d.levelId && d.levelId !== levelId)) continue;
      const c = S({ x: d.x, y: d.y });
      o.push(`<g class="elec elec-${esc(d.type)}">${electricSymbol(d.type, c.x, c.y)}</g>`);
    }
  }
  if (show.hvac && (arch.hvac?.length || arch.ducts?.length)) {
    const k = Math.abs(S({ x: 1, y: 0 }).x - S({ x: 0, y: 0 }).x);
    for (const dp of arch.ducts ?? []) {
      const D = dp.duct;
      if (levelId && D.levelId && D.levelId !== levelId) continue;
      const d = D.points
          .map(S)
          .map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`)
          .join(' '),
        m = S({ x: (D.points[0].x + D.points[1].x) / 2, y: (D.points[0].y + D.points[1].y) / 2 });
      o.push(
        `<g class="duct duct-${esc(D.kind)}${sel('ducts', D.id)}" data-arch="ducts:${esc(D.id)}"><path class="duct-body" d="${d}" style="stroke-width:${f1(Math.max(3, inchesToFeet(D.size) * k))}px"/><path class="duct-axis" d="${d}"/><text class="duct-size" x="${f1(m.x)}" y="${f1(m.y + 3)}" text-anchor="middle">${D.size}"</text></g>`,
      );
    }
    for (const up of arch.hvac ?? []) {
      const u = up.unit;
      if (levelId && u.levelId && u.levelId !== levelId) continue;
      const c = S({ x: u.x, y: u.y }),
        X = c.x,
        Y = c.y,
        T = HVAC_TYPES[u.type];
      let mark;
      if (u.type === 'supply')
        mark = `<rect class="hvac-reg" x="${f1(X - 5)}" y="${f1(Y - 5)}" width="10" height="10"/><path class="hvac-mark" d="M${f1(X - 5)} ${f1(Y - 5)}L${f1(X + 5)} ${f1(Y + 5)}M${f1(X + 5)} ${f1(Y - 5)}L${f1(X - 5)} ${f1(Y + 5)}"/>`;
      else if (u.type === 'return')
        mark = `<rect class="hvac-ret" x="${f1(X - 7)}" y="${f1(Y - 5)}" width="14" height="10"/><path class="hvac-mark" d="M${f1(X - 7)} ${f1(Y - 2)}H${f1(X + 7)}M${f1(X - 7)} ${f1(Y + 2)}H${f1(X + 7)}"/>`;
      else if (u.type === 'thermostat')
        mark = `<circle class="hvac-eq" cx="${f1(X)}" cy="${f1(Y)}" r="6"/><text class="hvac-letter" x="${f1(X)}" y="${f1(Y + 2.5)}" text-anchor="middle">T</text>`;
      else
        mark = `<rect class="hvac-eq" x="${f1(X - 10)}" y="${f1(Y - 7)}" width="20" height="14"/><text class="hvac-letter" x="${f1(X)}" y="${f1(Y + 3)}" text-anchor="middle">${T.letter}</text>`;
      o.push(`<g class="hvac hvac-${esc(u.type)}${sel('hvac', u.id)}" data-arch="hvac:${esc(u.id)}">${mark}</g>`);
    }
  }
  // plumbing: runs as lines by kind (cold blue, hot red dashed, drain green and heavy, vent grey dash-dot) with their size, fixtures as their outline and letters
  if (show.plumbing && (arch.fixtures?.length || arch.plumbRuns?.length)) {
    for (const rp of arch.plumbRuns ?? []) {
      const L = rp.line;
      if (levelId && L.levelId && L.levelId !== levelId) continue;
      const d = L.points
          .map(S)
          .map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`)
          .join(' '),
        m = S({ x: (L.points[0].x + L.points[1].x) / 2, y: (L.points[0].y + L.points[1].y) / 2 });
      o.push(
        `<g class="plumb-run plumb-${esc(L.kind)}${sel('plumbRuns', L.id)}" data-arch="plumbRuns:${esc(L.id)}"><path class="plumb-hit" d="${d}"/><path class="plumb-line" d="${d}"/><text class="plumb-size" x="${f1(m.x)}" y="${f1(m.y - 4)}" text-anchor="middle">${esc(PIPE_LABEL(L.size))}"</text></g>`,
      );
    }
    for (const fp of arch.fixtures ?? []) {
      const f = fp.fixture;
      if (levelId && f.levelId && f.levelId !== levelId) continue;
      const T = FIXTURES[f.type],
        c = Math.cos((f.rotation * Math.PI) / 180),
        sn = Math.sin((f.rotation * Math.PI) / 180),
        P = (lx, ly) => S({ x: f.x + lx * c - ly * sn, y: f.y + lx * sn + ly * c }),
        corners = [P(-T.w / 2, -T.d / 2), P(T.w / 2, -T.d / 2), P(T.w / 2, T.d / 2), P(-T.w / 2, T.d / 2)].map((v) => `${f1(v.x)},${f1(v.y)}`).join(' '),
        m = S({ x: f.x, y: f.y });
      o.push(
        `<g class="plumb-fix plumb-${esc(f.type)}${sel('fixtures', f.id)}" data-arch="fixtures:${esc(f.id)}"><polygon class="plumb-outline" points="${corners}"/><text class="plumb-letter" x="${f1(m.x)}" y="${f1(m.y + 3)}" text-anchor="middle">${T.letter}</text></g>`,
      );
    }
  }
  // electrical: each switch's leg as a dashed curve to what it works, then the devices by their symbols
  if (show.electric && arch.electric?.length) {
    for (const g of arch.electrical?.legs ?? []) {
      if (levelId && g.levelId && g.levelId !== levelId) continue;
      const a = S(g.a),
        b = S(g.b),
        mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2;
      o.push(`<path class="elec-leg" d="M${f1(a.x)} ${f1(a.y)} Q${f1(mx - (b.y - a.y) * 0.25)} ${f1(my + (b.x - a.x) * 0.25)} ${f1(b.x)} ${f1(b.y)}"/>`);
    }
    for (const ep of arch.electric) {
      const d = ep.device;
      if (levelId && d.levelId && d.levelId !== levelId) continue;
      const c = S({ x: d.x, y: d.y });
      o.push(`<g class="elec elec-${esc(d.type)}${sel('electric', d.id)}" data-arch="electric:${esc(d.id)}">${electricSymbol(d.type, c.x, c.y)}</g>`);
    }
  }
  if (show.site && arch.lighting) {
    for (const T of arch.lighting.transformers)
      for (const c of T.circuits) {
        const d = c.route
          .map(S)
          .map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`)
          .join(' ');
        o.push(`<path class="light-cable light-c${c.circuit % 8}" d="${d}"/>`);
      }
    for (const lp of arch.lights ?? []) {
      const l = lp.light;
      if (levelId && l.levelId && l.levelId !== levelId) continue;
      const c = S({ x: l.x, y: l.y }),
        T = LIGHT_TYPES[l.type],
        mark =
          l.type === 'transformer'
            ? `<rect class="light-trans" x="${f1(c.x - 6)}" y="${f1(c.y - 6)}" width="12" height="12"/>`
            : `<circle class="light-fix" cx="${f1(c.x)}" cy="${f1(c.y)}" r="5"/>`;
      o.push(
        `<g class="light light-${esc(l.type)}${sel('lights', l.id)}" data-arch="lights:${esc(l.id)}">${mark}<text class="light-letter" x="${f1(c.x)}" y="${f1(c.y + 3)}" text-anchor="middle">${T.letter}</text></g>`,
      );
    }
  }
  // water: the outline in blue with its coping, the name, depth and volume
  if (show.site)
    for (const wp of arch.water ?? []) {
      const w = wp.water;
      if (levelId && w.levelId && w.levelId !== levelId) continue;
      const P = w.points,
        c = S({ x: P.reduce((a, q) => a + q.x, 0) / P.length, y: P.reduce((a, q) => a + q.y, 0) / P.length }),
        depth = w.shallow === w.deep ? `${w.deep} ft deep` : `${w.shallow} to ${w.deep} ft deep`;
      o.push(
        `<g class="water water-${esc(w.kind)}${w.coping ? ' water-coped' : ''}${sel('water', w.id)}" data-arch="water:${esc(w.id)}"><polygon points="${pts(P, S)}"/><text class="hard-label" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="middle">${esc(w.name)}, ${esc(depth)}, ${wp.gallons.toLocaleString('en-US')} gal</text></g>`,
      );
    }
  // fences and landscape walls: the run (gate openings left out), a square at each post, gates as a swing arc; walls as a thick band
  if (show.site)
    for (const fp of arch.fences ?? []) {
      const f = fp.fence;
      if (levelId && f.levelId && f.levelId !== levelId) continue;
      const parts = [];
      for (const b of fp.bays) {
        const a = S(fp.posts[b.a]),
          c = S(fp.posts[b.b]);
        if (!b.gate) parts.push(`<line class="fence-run" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(c.x)}" y2="${f1(c.y)}"/>`);
        else {
          const r = Math.hypot(c.x - a.x, c.y - a.y);
          parts.push(
            `<path class="fence-gate" d="M${f1(a.x)} ${f1(a.y)} L${f1(c.x)} ${f1(c.y)} A${f1(r)} ${f1(r)} 0 0 0 ${f1(a.x + (a.y - c.y))} ${f1(a.y + (c.x - a.x))} Z"/>`,
          );
        }
      }
      if (!fp.wall)
        for (const p of fp.posts) {
          const q = S(p);
          parts.push(`<rect class="fence-post" x="${f1(q.x - 2)}" y="${f1(q.y - 2)}" width="4" height="4"/>`);
        }
      o.push(`<g class="fence fence-${esc(f.style)}${sel('fences', f.id)}" data-arch="fences:${esc(f.id)}">${parts.join('')}</g>`);
    }
  // beds and lawns: tinted outlines with their name and area; mass planting as small dots at each plant
  if (show.plants)
    for (const bp of arch.beds ?? []) {
      const b = bp.bed;
      if (levelId && b.levelId && b.levelId !== levelId) continue;
      const P = b.points,
        c = S({ x: P.reduce((a, q) => a + q.x, 0) / P.length, y: P.reduce((a, q) => a + q.y, 0) / P.length }),
        dots = (bp.mass ?? []).map((q) => {
          const m = S(q);
          return `<circle class="bed-plant" cx="${f1(m.x)}" cy="${f1(m.y)}" r="1.8"/>`;
        });
      o.push(
        `<g class="bed bed-${esc(b.kind)} cover-${esc(b.cover)}${sel('beds', b.id)}" data-arch="beds:${esc(b.id)}"><polygon points="${pts(P, S)}"/>${dots.join('')}<text class="hard-label" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="middle">${esc(b.name)}, ${bp.area} sq ft</text></g>`,
      );
    }
  // plants: the mature spread dashed, the size now solid, a mark for the kind of plant (a dot for trees, spikes for evergreens)
  if (show.plants)
    for (const pp of arch.plants ?? []) {
      const p = pp.plant,
        c = S({ x: p.x, y: p.y }),
        edge = S({ x: p.x + pp.mature.spread / 2, y: p.y }),
        k = Math.abs(edge.x - c.x) / (pp.mature.spread / 2 || 1),
        rm = (pp.mature.spread / 2) * k,
        rn = Math.max(2, (pp.now.spread / 2) * k),
        t = pp.species.type;
      let mark = '';
      if (t === 'evergreen') {
        const spikes = [];
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8,
            rr = i % 2 ? rn * 0.55 : rn;
          spikes.push(`${f1(c.x + rr * Math.cos(a))},${f1(c.y + rr * Math.sin(a))}`);
        }
        mark = `<polygon class="plant-now evergreen" points="${spikes.join(' ')}"/>`;
      } else mark = `<circle class="plant-now ${esc(t)}" cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(rn)}"/>`;
      o.push(
        `<g class="plant${sel('plants', p.id)}" data-arch="plants:${esc(p.id)}"><circle class="plant-mature" cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(rm)}"/>${mark}<circle class="plant-dot" cx="${f1(c.x)}" cy="${f1(c.y)}" r="1.6"/></g>`,
      );
    }
  // utility lines in the APWA colours with their letter along them, the easement as a light band
  if (show.site)
    for (const up of arch.utilities ?? []) {
      const u = up.utility,
        K = UTILITY_KINDS[u.kind],
        P = u.points.map(S),
        d = P.map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`).join(' ');
      for (const b of up.easementBands) o.push(`<polygon class="util-easement" points="${pts(b, S)}" style="fill:${K.color}"/>`);
      o.push(
        `<g class="util${u.existing ? '' : ' proposed'}${sel('utilities', u.id)}" data-arch="utilities:${esc(u.id)}"><path class="util-hit" d="${d}"/><path class="util-line" d="${d}" style="stroke:${K.color}"/>`,
      );
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i],
          b = P[i + 1],
          m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        if (ang > 90 || ang < -90) ang += 180;
        o.push(
          `<text class="util-label" x="${f1(m.x)}" y="${f1(m.y + 3)}" text-anchor="middle" style="fill:${K.color}" transform="rotate(${f1(ang)} ${f1(m.x)} ${f1(m.y)})">${esc(K.letter)}${u.size ? ` ${u.size}"` : ''}</text>`,
        );
      }
      o.push('</g>');
    }
  // property lines: the boundary heavy and dashed with its bearing and distance on each line, the setback line lighter inside it
  if (show.site)
    for (const lp of arch.lots ?? []) {
      const id = lp.lot.id;
      if (lp.polygon) o.push(`<polygon class="lot-line${sel('lots', id)}" data-arch="lots:${esc(id)}" points="${pts(lp.polygon, S)}"/>`);
      else o.push(`<polyline class="lot-line open${sel('lots', id)}" data-arch="lots:${esc(id)}" points="${pts(lp.points, S)}"/>`);
      if (lp.setbackLine) o.push(`<polygon class="setback-line" points="${pts(lp.setbackLine, S)}"/>`);
      for (const leg of lp.legs) {
        const a = S(leg.from),
          b = S(leg.to),
          m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        if (ang > 90 || ang < -90) ang += 180;
        o.push(
          `<text class="lot-call" x="${f1(m.x)}" y="${f1(m.y - 4)}" text-anchor="middle" transform="rotate(${f1(ang)} ${f1(m.x)} ${f1(m.y)})">${esc(leg.bearing)} ${esc(formatLength(leg.distance, units))}</text>`,
        );
      }
    }
  if (show.site) {
    const site = arch.site,
      t = site.terrain;
    if (t.triangles.length) {
      const maxLabel = site.contours.length;
      site.contours.forEach((c, k) => {
        const major = Math.round(c.level / t.site.interval) % 5 === 0;
        for (const line of c.lines) {
          o.push(`<polyline class="contour${major ? ' major' : ''}${arch.grading ? ' existing' : ''}" points="${pts(line, S)}"/>`);
          if (major || maxLabel <= 8) {
            const m = line[Math.floor(line.length / 2)],
              q = S(m);
            o.push(`<text class="contour-label" x="${f1(q.x)}" y="${f1(q.y)}" text-anchor="middle">${esc(c.level)}</text>`);
          }
        }
      });
    }
    for (const p of t.points) {
      const q = S(p);
      o.push(`<path class="survey-pt" d="M${f1(q.x - 3)},${f1(q.y)}h6M${f1(q.x)},${f1(q.y - 3)}v6"/>`);
      if (t.points.length <= 40) o.push(`<text class="survey-label" x="${f1(q.x + 4)}" y="${f1(q.y - 4)}">${esc(p.z)}</text>`);
    }
    // proposed grading: proposed contours solid over the existing ones (dashed), the graded ring, slope arrows, spot elevations
    const G = arch.grading;
    if (G) {
      for (const c of G.contours) {
        const major = Math.round(c.level / t.site.interval) % 5 === 0;
        for (const line of c.lines) {
          o.push(`<polyline class="contour-prop${major ? ' major' : ''}" points="${pts(line, S)}"/>`);
          if (major || G.contours.length <= 8) {
            const q = S(line[Math.floor(line.length / 2)]);
            o.push(`<text class="contour-prop-label" x="${f1(q.x)}" y="${f1(q.y)}" text-anchor="middle">${esc(c.level)}</text>`);
          }
        }
      }
      if (G.ring) o.push(`<polygon class="grade-ring" points="${pts(G.ring, S)}"/>`);
      for (const a of G.arrows) {
        if (a.downhill === null) continue;
        const ang = (a.downhill * Math.PI) / 180,
          len = Math.min(G.grading.arrowSpacing * 0.35, 4),
          p0 = S({ x: a.x - (Math.cos(ang) * len) / 2, y: a.y - (Math.sin(ang) * len) / 2 }),
          p1 = S({ x: a.x + (Math.cos(ang) * len) / 2, y: a.y + (Math.sin(ang) * len) / 2 }),
          dx = p1.x - p0.x,
          dy = p1.y - p0.y,
          L = Math.hypot(dx, dy) || 1,
          ux = dx / L,
          uy = dy / L,
          cls = a.percent < 1 ? ' flat' : a.percent > 33.3 ? ' steep' : '';
        o.push(
          `<g class="slope-arrow${cls}"><line x1="${f1(p0.x)}" y1="${f1(p0.y)}" x2="${f1(p1.x)}" y2="${f1(p1.y)}"/><polygon points="${f1(p1.x)},${f1(p1.y)} ${f1(p1.x - ux * 5 - uy * 3)},${f1(p1.y - uy * 5 + ux * 3)} ${f1(p1.x - ux * 5 + uy * 3)},${f1(p1.y - uy * 5 - ux * 3)}"/><text x="${f1(p0.x)}" y="${f1(p0.y - 3)}">${esc(a.percent.toFixed(1))}%</text></g>`,
        );
      }
      for (const r of G.spots) {
        const q = S(r.spot);
        o.push(
          `<g class="spot${sel('spots', r.spot.id)}" data-arch="spots:${esc(r.spot.id)}"><path class="spot-mark" d="M${f1(q.x - 4)},${f1(q.y)}h8M${f1(q.x)},${f1(q.y - 4)}v8"/><circle class="spot-ring" cx="${f1(q.x)}" cy="${f1(q.y)}" r="5"/><text class="spot-label" x="${f1(q.x + 7)}" y="${f1(q.y - 3)}">${esc(r.proposed.toFixed(2))}</text>${r.existing === null ? '' : `<text class="spot-existing" x="${f1(q.x + 7)}" y="${f1(q.y + 8)}">(${esc(r.existing.toFixed(2))})</text>`}</g>`,
        );
      }
    }
    // graded areas for the earthwork report: a dashed outline with the name
    for (const ep of arch.earthAreas ?? []) {
      const e = ep.area,
        c = S({ x: e.points.reduce((a, q) => a + q.x, 0) / e.points.length, y: e.points.reduce((a, q) => a + q.y, 0) / e.points.length });
      o.push(
        `<g class="earth-area${sel('earthAreas', e.id)}" data-arch="earthAreas:${esc(e.id)}"><polygon points="${pts(e.points, S)}"/><text class="hard-label" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="middle">${esc(e.name)}</text></g>`,
      );
    }
    // drainage: swales as a dashed flow line with arrows the way they fall, berms as a hatched band, drain pipes with their size and slope, drains as squares
    const DR = arch.drainage;
    const flowArrows = (P, toEnd) => {
      const bits = [];
      for (let i = 0; i + 1 < P.length; i++) {
        const a = S(toEnd ? P[i] : P[i + 1]),
          b = S(toEnd ? P[i + 1] : P[i]),
          m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          L = Math.hypot(b.x - a.x, b.y - a.y) || 1,
          ux = (b.x - a.x) / L,
          uy = (b.y - a.y) / L;
        bits.push(
          `<polygon class="flow-arrow" points="${f1(m.x + ux * 5)},${f1(m.y + uy * 5)} ${f1(m.x - ux * 3 - uy * 4)},${f1(m.y - uy * 3 + ux * 4)} ${f1(m.x - ux * 3 + uy * 4)},${f1(m.y - uy * 3 - ux * 4)}"/>`,
        );
      }
      return bits.join('');
    };
    for (const sw of arch.swales ?? []) {
      const s = sw.swale,
        row = DR?.swales.find((r) => r.swale.id === s.id),
        d = s.points
          .map(S)
          .map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`)
          .join(' ');
      o.push(
        `<g class="swale swale-${esc(s.kind)}${sel('swales', s.id)}" data-arch="swales:${esc(s.id)}"><path class="swale-band" d="${d}"/><path class="swale-line" d="${d}"/>${s.kind === 'swale' && row?.toEnd !== undefined ? flowArrows(s.points, row.toEnd) : ''}</g>`,
      );
    }
    for (const rp of arch.drainRuns ?? []) {
      const r = rp.run,
        row = DR?.runs.find((x) => x.run.id === r.id),
        P = r.points.map(S),
        d = P.map((q, i) => `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`).join(' '),
        m = P[Math.floor((P.length - 1) / 2)],
        n = P[Math.floor((P.length - 1) / 2) + 1] ?? m;
      o.push(
        `<g class="drain-run${row?.slope !== null && row?.slope < 1 ? ' bad' : ''}${sel('drainRuns', r.id)}" data-arch="drainRuns:${esc(r.id)}"><path d="${d}"/>${flowArrows(r.points, true)}<text class="drain-label" x="${f1((m.x + n.x) / 2)}" y="${f1((m.y + n.y) / 2 - 5)}" text-anchor="middle">${esc(r.size)} in${row?.slope !== null && row?.slope !== undefined ? ` @ ${esc(row.slope)} %` : ''}</text></g>`,
      );
    }
    for (const dp of arch.drains ?? []) {
      const d = dp.drain,
        q = S(d),
        row = DR?.drains.find((x) => x.drain.id === d.id);
      o.push(
        `<g class="drain drain-${esc(d.kind)}${sel('drains', d.id)}" data-arch="drains:${esc(d.id)}"><rect x="${f1(q.x - 5)}" y="${f1(q.y - 5)}" width="10" height="10"/><text class="drain-label" x="${f1(q.x + 8)}" y="${f1(q.y - 2)}">${esc(DRAIN_KINDS[d.kind].letter)}${row?.rim !== null && row?.rim !== undefined ? ` rim ${esc(row.rim.toFixed(2))}` : ''}</text>${row?.invert !== null && row?.invert !== undefined ? `<text class="drain-label" x="${f1(q.x + 8)}" y="${f1(q.y + 8)}">inv ${esc(row.invert.toFixed(2))}</text>` : ''}</g>`,
      );
    }
    const pad = t.site.pad;
    if (pad) {
      const c = pad.polygon.reduce((a, p) => ({ x: a.x + p.x / pad.polygon.length, y: a.y + p.y / pad.polygon.length }), { x: 0, y: 0 }),
        q = S(c);
      o.push(`<polygon class="pad${sel('site', 'pad')}" data-arch="site:pad" points="${pts(pad.polygon, S)}"/>`);
      o.push(`<text class="pad-label" x="${f1(q.x)}" y="${f1(q.y)}" text-anchor="middle">Pad ${esc(pad.elevation)}</text>`);
      for (const d of site.drainage)
        if (d.ok === false) {
          const m = S(d.midpoint);
          o.push(
            `<circle class="drain-bad" cx="${f1(m.x)}" cy="${f1(m.y)}" r="6"><title>Ground out from this edge falls only ${esc(d.percent)}%</title></circle>`,
          );
        }
    }
  }

  // wall framing, cut at 4 ft above the floor: every stud, king, jack and cripple the cut passes through
  if (show.wallFraming && arch.wallFraming)
    for (const wf of arch.wallFraming.walls) {
      const w = wf.wall,
        onLevel = !levelId || (w.level ?? stack[0]?.id) === levelId;
      if (!onLevel) continue;
      const L = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
      if (!L) continue;
      const d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L },
        nn = { x: -d.y, y: d.x },
        half = inchesToFeet((STUD_SIZES[wf.size]?.d ?? 3.5) / 2);
      const at = (u, v) => ({ x: w.start.x + d.x * inchesToFeet(u) + nn.x * v, y: w.start.y + d.y * inchesToFeet(u) + nn.y * v });
      for (const p of wf.pieces) {
        if (p.kind === 'topPlate' || p.kind === 'bottomPlate' || p.z0 > 48 || p.z1 < 48) continue;
        o.push(`<polygon class="stud ${p.kind}" points="${pts([at(p.u0, -half), at(p.u1, -half), at(p.u1, half), at(p.u0, half)], S)}"/>`);
      }
      const m = S(at(feetToInches(L) / 2, 0));
      if (show.dims !== false)
        o.push(
          `<text class="framing-label" x="${f1(m.x + nn.y * 14)}" y="${f1(m.y + nn.x * 14)}" text-anchor="middle">${esc(wf.size)} @ ${esc(wf.spacing)}</text>`,
        );
    }

  // foundation: footings (dashed), stem wall (solid line) and the slab outline
  if (show.foundation && arch.foundation) {
    const fd = arch.foundation,
      s = fd.settings;
    for (const sl of fd.slabs ?? []) o.push(`<polygon class="slab-outline" points="${pts(sl, S)}"/>`);
    for (const f of fd.footings) {
      const L = Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y),
        d = { x: (f.b.x - f.a.x) / L, y: (f.b.y - f.a.y) / L },
        nn = { x: -d.y, y: d.x };
      const strip = (wd) => {
        const h = inchesToFeet(wd) / 2,
          a = { x: f.a.x - d.x * h, y: f.a.y - d.y * h },
          b = { x: f.b.x + d.x * h, y: f.b.y + d.y * h };
        return [
          { x: a.x - nn.x * h, y: a.y - nn.y * h },
          { x: b.x - nn.x * h, y: b.y - nn.y * h },
          { x: b.x + nn.x * h, y: b.y + nn.y * h },
          { x: a.x + nn.x * h, y: a.y + nn.y * h },
        ];
      };
      o.push(`<polygon class="footing" points="${pts(strip(s.footingWidth), S)}"/>`);
      if (s.type !== 'slab') o.push(`<polygon class="stem" points="${pts(strip(s.stemThickness), S)}"/>`);
    }
    const q = arch.foundation.quantities;
    if (q && fd.footings.length) {
      const a = fd.footings[0],
        m = S({ x: (a.a.x + a.b.x) / 2, y: (a.a.y + a.b.y) / 2 });
      o.push(
        `<text class="framing-label" x="${f1(m.x)}" y="${f1(m.y - 14)}" text-anchor="middle">${esc(s.type)} foundation: ${esc(s.footingWidth)} x ${esc(s.footingDepth)} in footing</text>`,
      );
    }
  }

  if (show.framing)
    for (const fl of arch.floors) {
      if (!fl.rect || (levelId && fl.floor.levelId && fl.floor.levelId !== levelId)) continue;
      const r = fl.rect,
        id = fl.floor.id,
        c = S({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
      o.push(
        `<rect class="framing-area${sel('floors', id)}" data-arch="floors:${esc(id)}" x="${f1(Math.min(S({ x: r.x0, y: r.y0 }).x, S({ x: r.x1, y: r.y1 }).x))}" y="${f1(Math.min(S({ x: r.x0, y: r.y0 }).y, S({ x: r.x1, y: r.y1 }).y))}" width="${f1(Math.abs(r.x1 - r.x0) * scale)}" height="${f1(Math.abs(r.y1 - r.y0) * scale)}"/>`,
      );
      for (const p of fl.pieces) {
        const a = S(p.from),
          b = S(p.to);
        o.push(`<line class="joist ${p.kind}" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
      }
      if (fl.totals)
        o.push(
          `<text class="framing-label" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="middle">${esc(fl.floor.size)} @ ${esc(fl.floor.spacing)} OC, ${esc(formatLength(fl.totals.spanOfJoists, units))} span</text>`,
        );
    }

  if (show.roofs)
    for (const rf of arch.roofs) {
      if (!rf.outline) continue;
      const id = rf.roof.id,
        c = S(rf.outline.reduce((a, p) => ({ x: a.x + p.x / rf.outline.length, y: a.y + p.y / rf.outline.length }), { x: 0, y: 0 }));
      o.push(`<polygon class="roof-outline${sel('roofs', id)}" data-arch="roofs:${esc(id)}" points="${pts(rf.outline, S)}"/>`);
      for (const f of rf.faces) o.push(`<polygon class="roof-face" points="${pts(f.poly2, S)}"/>`);
      for (const l of rf.lines)
        if (l.kind === 'ridge' || l.kind === 'hip' || l.kind === 'valley') {
          const a = S(l.a),
            b = S(l.b);
          o.push(`<line class="roof-${l.kind}" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
        }
      for (const l of rf.trusses?.lines ?? []) {
        const a = S(l.a),
          b = S(l.b);
        o.push(`<line class="roof-truss" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
      }
      // an arrow down each roof plane, drawn from the middle of its eave edge
      o.push(`<text class="roof-label" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="middle">${esc(rf.roof.type)} ${esc(rf.roof.pitch)}:12</text>`);
    }

  if (show.roofs)
    for (const dm of arch.dormers ?? []) {
      const g = dm.geometry;
      if (!g) continue;
      const id = dm.dormer.id,
        poly = (arr) =>
          arr
            .map((q) => {
              const s = S(q);
              return `${f1(s.x)},${f1(s.y)}`;
            })
            .join(' '),
        line = (a, b, cls) => {
          const p1 = S(a),
            p2 = S(b);
          return `<line class="${cls}" x1="${f1(p1.x)}" y1="${f1(p1.y)}" x2="${f1(p2.x)}" y2="${f1(p2.y)}"/>`;
        };
      o.push(
        `<polygon class="dormer${sel('dormers', id)}" data-arch="dormers:${esc(id)}" points="${poly(g.outline)}"/>`,
        ...(g.ridge ? [line(g.ridge[0], g.ridge[1], 'roof-ridge')] : []),
        ...g.valleys.map(([a, b]) => line(a, b, 'roof-valley')),
        ...(g.hips ?? []).map(([a, b]) => line(a, b, 'roof-hip')),
        ...(g.flashing ?? []).map(([a, b]) => line(a, b, 'roof-valley')),
        line(g.eave[0], g.eave[1], 'dormer-front'),
      );
    }
  if (show.roofs) {
    const poly = (arr) =>
        arr
          .map((q) => {
            const s = S(q);
            return `${f1(s.x)},${f1(s.y)}`;
          })
          .join(' '),
      ln = (a, b, cls) => {
        const p1 = S(a),
          p2 = S(b);
        return `<line class="${cls}" x1="${f1(p1.x)}" y1="${f1(p1.y)}" x2="${f1(p2.x)}" y2="${f1(p2.y)}"/>`;
      };
    for (const ch of arch.chimneys ?? []) {
      const g = ch.geometry;
      if (!g) continue;
      o.push(
        `<polygon class="chimney${sel('chimneys', ch.chimney.id)}" data-arch="chimneys:${esc(ch.chimney.id)}" points="${poly(g.corners)}"/>`,
        ln(g.corners[0], g.corners[2], 'chimney-x'),
        ln(g.corners[1], g.corners[3], 'chimney-x'),
      );
    }
    for (const sk of arch.skylights ?? []) {
      const g = sk.geometry;
      if (!g) continue;
      o.push(
        `<polygon class="skylight${sel('skylights', sk.skylight.id)}" data-arch="skylights:${esc(sk.skylight.id)}" points="${poly(g.outline)}"/>`,
        ln(g.outline[0], g.outline[2], 'skylight-x'),
        ln(g.outline[1], g.outline[3], 'skylight-x'),
      );
    }
  }
  if (show.stairs)
    for (const p of arch.stairs) {
      // with levels: a stair is drawn going up on the level it starts from and as an opening going down on the level it reaches
      const from = p.stair.levelId,
        upIdx = stack.findIndex((l) => l.id === from),
        arrives = upIdx >= 0 && stack[upIdx + 1]?.id === levelId;
      if (levelId && from && from !== levelId && !arrives) continue;
      if (arrives) {
        const T2 = stairToPlan(p.stair);
        for (const r of p.rects) o.push(`<polygon class="stair ghost" points="${pts([T2(r.x0, r.y0), T2(r.x1, r.y0), T2(r.x1, r.y1), T2(r.x0, r.y1)], S)}"/>`);
        const q = S(T2(p.width / 2, 8));
        o.push(`<text class="stair-label" x="${f1(q.x)}" y="${f1(q.y)}">DN ${p.risers} R</text>`);
        continue;
      }
      const T = stairToPlan(p.stair),
        id = p.stair.id;
      for (const r of p.rects)
        o.push(
          `<polygon class="stair${sel('stairs', id)}" data-arch="stairs:${esc(id)}" points="${pts([T(r.x0, r.y0), T(r.x1, r.y0), T(r.x1, r.y1), T(r.x0, r.y1)], S)}"/>`,
        );
      for (const [x0, y0, x1, y1] of p.treadLines) {
        const a = S(T(x0, y0)),
          b = S(T(x1, y1));
        o.push(`<line class="stair-tread" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/>`);
      }
      // an arrow up the first flight and the count
      const f0 = p.flights[0],
        mid = p.width / 2,
        a = S(T(mid, 2)),
        b = S(T(mid, Math.max(8, f0.run - 4))),
        lbl = S(T(mid, Math.max(8, f0.run) / 2));
      o.push(
        `<line class="stair-arrow" x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}"/><circle class="stair-start" cx="${f1(a.x)}" cy="${f1(a.y)}" r="3"/>`,
      );
      o.push(`<text class="stair-label" x="${f1(lbl.x + 10)}" y="${f1(lbl.y)}">UP ${p.risers} R</text>`);
    }
  return o;
}

// A side view of a stair, the flights laid end to end: the steps, the floors, the rise and the run. Inches in, SVG out.
// the plan symbol of an electrical device at (x, y) in drawing units: outlets as a circle with two lines (three for 240 V) and GFI or WP
// beside, ceiling lights as a circle with a cross, recessed lights as a ring and dot, fans as a circle with blades, the rest as letters
export function electricSymbol(type, x, y) {
  const T = DEVICE_TYPES[type] ?? DEVICE_TYPES.outlet,
    X = f1(x),
    Y = f1(y),
    line = (x1, y1, x2, y2) => `<line class="elec-line" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>`,
    text = (t, dy = 3, cls = 'elec-text') => `<text class="${cls}" x="${X}" y="${f1(y + dy)}" text-anchor="middle">${t}</text>`;
  if (T.symbol === 'outlet' || T.symbol === 'outlet240')
    return (
      `<circle class="elec-dev" cx="${X}" cy="${Y}" r="5"/>` +
      line(x - 8, y - 2, x + 8, y - 2) +
      line(x - 8, y + 2, x + 8, y + 2) +
      (T.symbol === 'outlet240' ? line(x, y - 8, x, y + 8) : '') +
      (type === 'gfci' ? text('GFI', 14, 'elec-sub') : type === 'wpOutlet' ? text('WP', 14, 'elec-sub') : '')
    );
  if (T.symbol === 'light') return `<circle class="elec-dev" cx="${X}" cy="${Y}" r="7"/>` + line(x - 5, y - 5, x + 5, y + 5) + line(x - 5, y + 5, x + 5, y - 5);
  if (T.symbol === 'recessed') return `<circle class="elec-dev" cx="${X}" cy="${Y}" r="5"/><circle class="elec-dot" cx="${X}" cy="${Y}" r="1.6"/>`;
  if (T.symbol === 'fan')
    return `<circle class="elec-dev" cx="${X}" cy="${Y}" r="8"/>` + line(x, y, x, y - 8) + line(x, y, x - 7, y + 4) + line(x, y, x + 7, y + 4);
  if (T.symbol === 'wall')
    return `<circle class="elec-dev" cx="${X}" cy="${Y}" r="5"/>` + line(x - 7, y + 6, x + 7, y + 6) + (type === 'exterior' ? text('WP', 16, 'elec-sub') : '');
  if (T.group === 'switch') return text(esc(T.symbol), 3, 'elec-switch');
  return `<circle class="elec-dev elec-${T.group}" cx="${X}" cy="${Y}" r="7"/>` + text(esc(T.symbol), 2.5);
}

export function stairSectionSvg(p, { width = 520, height = 230 } = {}) {
  const R = p.riserHeight,
    T = p.treadDepth,
    w = p.width,
    pts = [];
  let x = 0,
    z = 0;
  pts.push([0, 0]);
  p.flights.forEach((f, fi) => {
    for (let k = 1; k <= f.risers; k++) {
      z = f.startRise + k * R;
      pts.push([x, z]);
      const last = k === f.risers;
      if (!last) {
        x += T;
        pts.push([x, z]);
      } else if (fi < p.flights.length - 1) {
        x += w;
        pts.push([x, z]);
      } // a landing, one flight wide
    }
  });
  const run = x,
    rise = p.stair.totalRise,
    pad = 34,
    sc = Math.min((width - 2 * pad) / Math.max(run, 1), (height - 2 * pad) / Math.max(rise, 1));
  const X = (v) => pad + v * sc,
    Y = (v) => height - pad - v * sc,
    o = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" font-size="10">`,
    ];
  o.push(`<line x1="${f1(X(-20))}" y1="${f1(Y(0))}" x2="${f1(X(run * 0.12))}" y2="${f1(Y(0))}" stroke="#333" stroke-width="1.5"/>`);
  o.push(`<polyline fill="none" stroke="#333" stroke-width="1.6" points="${pts.map(([a, b]) => `${f1(X(a))},${f1(Y(b))}`).join(' ')}"/>`);
  o.push(`<line x1="${f1(X(run))}" y1="${f1(Y(rise))}" x2="${f1(X(run + 40))}" y2="${f1(Y(rise))}" stroke="#333" stroke-width="1.5"/>`);
  o.push(
    `<rect x="${f1(X(run))}" y="${f1(Y(rise))}" width="${f1(Math.max(4, 40 * sc))}" height="${f1(Math.max(2, p.stair.floorThickness * sc))}" fill="#bbb" stroke="#555"/>`,
  );
  o.push(`<line x1="${f1(X(run) + 20)}" y1="${f1(Y(0))}" x2="${f1(X(run) + 20)}" y2="${f1(Y(rise))}" stroke="#a33" stroke-dasharray="3 2"/>`);
  o.push(`<text x="${f1(X(run) + 24)}" y="${f1(Y(rise / 2))}" fill="#a33">${esc(formatLength(inchesToFeet(rise), 'imperial'))}</text>`);
  o.push(
    `<text x="${f1(X(run / 2))}" y="${f1(Y(0) + 16)}" text-anchor="middle">${esc(p.risers)} risers at ${esc(p.riserHeight)} in, ${esc(p.treads)} treads at ${esc(p.treadDepth)} in</text>`,
  );
  o.push('</svg>');
  return o.join('');
}
