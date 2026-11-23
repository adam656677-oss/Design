// Floor plan as SVG text. Pure function of the app view, so it can be tested without a browser.
// World units are feet (y up); the drawing flips y. Cabinets are drawn from the run's wall face into the room.
import { wallFootprint, wallLength } from '../src/core/geometry.js';
import { wallTypeById, exteriorSides, layerStrips } from '../src/arch/wallTypes.js';
import { archExtent, archLayers } from './archPlan.js';
import { stackLevels } from '../src/arch/levels.js';
import { openingType } from '../src/core/openingLibrary.js';
import { bayPlan } from '../src/core/openingShapes.js';
import { formatLength } from '../src/core/units.js';
import { inchesToFeet } from '../src/core/scale.js';
import { cornerEndOf } from '../src/cabinets/crossrun.js';
import { referenceCorners } from '../src/core/references.js';
import { doorLayout } from '../src/cabinets/doorChecks.js';
import { doorLeaves } from '../src/cabinets/swing.js';

const ARC_STEPS = 12; // segments in a drawn door swing
// What each plan tab shows. Tab names are this project's own.
// what a plan view id shows: one of the views below, or a saved layer set ('set:<id>'); anything else shows everything
export const resolveView = (id, arch) =>
  PLAN_VIEWS[id]?.show ?? (String(id).startsWith('set:') ? arch?.layerSets?.[String(id).slice(4)]?.show : null) ?? PLAN_VIEWS.all.show;
export const viewLabel = (id, arch) => PLAN_VIEWS[id]?.label ?? arch?.layerSets?.[String(id).slice(4)]?.name ?? 'All';
export const PLAN_VIEWS = {
  all: {
    label: 'All',
    show: {
      dims: true,
      cabinets: true,
      openings: true,
      tops: true,
      trim: true,
      stairs: true,
      site: true,
      sections: true,
      decks: true,
      retaining: true,
      furniture: true,
      play: true,
      plants: true,
      annotations: true,
      electric: true,
      plumbing: true,
      hvac: true,
    },
  },
  nodims: { label: 'No dimensions', show: { dims: false, cabinets: true, openings: true, tops: true, trim: true, stairs: true, site: true } },
  cabinets: { label: 'Cabinets', show: { dims: false, cabinets: true, openings: false, tops: false, trim: false } },
  countertops: { label: 'Countertops', show: { dims: true, cabinets: true, openings: true, tops: true, trim: false } },
  trim: { label: 'Trim', show: { dims: false, cabinets: true, openings: true, tops: false, trim: true } },
  architecture: {
    label: 'Architecture',
    show: {
      dims: true,
      cabinets: false,
      openings: true,
      tops: false,
      trim: false,
      stairs: true,
      roofs: true,
      framing: true,
      site: true,
      sections: true,
      decks: true,
      retaining: true,
      furniture: true,
      play: true,
      annotations: true,
      electric: true,
      plumbing: true,
      hvac: true,
    },
  },
  electrical: { label: 'Electrical', show: { dims: false, openings: true, stairs: true, electric: true } },
  plumbing: { label: 'Plumbing', show: { dims: false, openings: true, stairs: true, plumbing: true } },
  hvac: { label: 'HVAC', show: { dims: false, openings: true, stairs: true, hvac: true } },
  loads: { label: 'Load path', show: { dims: false, openings: true, stairs: true, loads: true } },
  ceiling: { label: 'Ceiling plan', show: { dims: false, openings: false, ceilings: true } },
  finishes: { label: 'Finishes', show: { dims: false, openings: true, finishes: true } },
  framing: { label: 'Framing', show: { dims: true, cabinets: false, openings: true, tops: false, trim: false, stairs: true, framing: true } },
  roof: { label: 'Roof', show: { dims: true, cabinets: false, openings: false, tops: false, trim: false, roofs: true } },
  furniture: { label: 'Furniture', show: { dims: false, cabinets: true, openings: true, tops: false, trim: false, furniture: true } },
  decks: { label: 'Decks', show: { dims: true, cabinets: false, openings: true, tops: false, trim: false, decks: true } },
  wallframing: { label: 'Wall framing', show: { dims: true, cabinets: false, openings: true, tops: false, trim: false, wallFraming: true } },
  foundation: { label: 'Foundation', show: { dims: true, cabinets: false, openings: false, tops: false, trim: false, foundation: true } },
  site: {
    label: 'Site',
    show: { dims: false, cabinets: false, openings: false, tops: false, trim: false, site: true, retaining: true, play: true, plants: true },
  },
  playground: {
    label: 'Playground',
    show: { dims: false, cabinets: false, openings: true, tops: false, trim: false, site: true, play: true, annotations: true },
  },
};
const SHOW_ALL = PLAN_VIEWS.all.show;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pts = (a) => a.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
const centroid = (poly) => ({ x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length });

// include: extra points (feet) the canvas must cover, e.g. while drawing walls. fit: { width, height } in px picks the scale so the plan fills that area; zoom multiplies it. show: what to draw (see PLAN_VIEWS); grid: 1 ft lines, 5 ft major.
// Plan outline (feet) of cabinet `it` of `run` if its left edge were at u inches; used for drawing and for the drag ghost.
// Diagonal corner cabinets have a cut front corner (five points); everything else is a rectangle (four points).
export function cabinetPolygon(run, it, u = it.u) {
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x };
  const at = (lu, lv) => ({
    x: origin.x + dir.x * inchesToFeet(u + lu) + n.x * inchesToFeet(lv),
    y: origin.y + dir.y * inchesToFeet(u + lu) + n.y * inchesToFeet(lv),
  });
  const W = it.width,
    D = it.depth;
  if (it.corner?.kind === 'diagonal') {
    const arm = Math.min(it.corner.arm ?? 24, W, D);
    const local =
      cornerEndOf(run, { ...it, u }) === 'end'
        ? [
            [W, 0],
            [0, 0],
            [0, arm],
            [W - arm, D],
            [W, D],
          ]
        : [
            [0, 0],
            [W, 0],
            [W, arm],
            [arm, D],
            [0, D],
          ];
    return local.map(([lu, lv]) => at(lu, lv));
  }
  return [at(0, 0), at(W, 0), at(W, D), at(0, D)];
}

// Basin symbol for a sink cabinet (corners in feet, going round the basin): the printed opening if the catalog gives one, otherwise the
// cabinet less 3 in at each side and 4 in at the front and back. It marks where the sink goes; it is not a plumbing drawing.
export function sinkMarks(run, it, u = it.u) {
  if (!it.sink || it.corner) return []; // corner sinks have an angled front: no symbol
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x };
  const at = (lu, lv) => ({
    x: origin.x + dir.x * inchesToFeet(u + lu) + n.x * inchesToFeet(lv),
    y: origin.y + dir.y * inchesToFeet(u + lu) + n.y * inchesToFeet(lv),
  });
  const w = Math.min(it.sink.opening?.width ?? it.width - 6, it.width),
    d = Math.min(it.sink.opening?.depth ?? it.depth - 8, it.depth);
  const x0 = (it.width - w) / 2,
    v0 = (it.depth - d) / 2;
  return [[at(x0, v0), at(x0 + w, v0), at(x0 + w, v0 + d), at(x0, v0 + d)]];
}

// Extra marks inside a corner cabinet: a circle for a lazy susan, a dashed line where the blind part ends. Returned in feet.
export function cornerMarks(run, it, u = it.u) {
  if (!it.corner) return [];
  const { origin, dir } = run.link,
    n = { x: -dir.y, y: dir.x };
  const at = (lu, lv) => ({
    x: origin.x + dir.x * inchesToFeet(u + lu) + n.x * inchesToFeet(lv),
    y: origin.y + dir.y * inchesToFeet(u + lu) + n.y * inchesToFeet(lv),
  });
  const W = it.width,
    D = it.depth,
    end = cornerEndOf(run, { ...it, u }) === 'end' ? 'end' : 'start';
  if (it.corner.kind === 'lazySusan')
    return [{ type: 'circle', c: at(end === 'start' ? W * 0.45 : W * 0.55, D * 0.5), r: inchesToFeet(Math.min(W, D) * 0.32) }];
  if (it.corner.kind === 'blind') {
    const b = Math.min(it.corner.blind ?? 24, W),
      x = end === 'start' ? b : W - b;
    return [{ type: 'line', a: at(x, 0), b: at(x, D) }];
  }
  return [];
}

export function planView(
  view,
  {
    scale = 40,
    margin = 70,
    selection = null,
    units = 'imperial',
    minWidth = 480,
    minHeight = 320,
    fit = null,
    show = SHOW_ALL,
    grid = false,
    zoom = 1,
    include = [],
    hint = true,
    marks = [],
    levelId = null,
    pan = null,
    frame = null,
    poche = false,
    refs = null,
  } = {},
) {
  if (fit) {
    minWidth = fit.width;
    minHeight = fit.height;
  }
  // one level at a time: its walls, rooms and cabinets, with the walls of the level below shown faintly under it
  const stack = stackLevels(view.project.levels ?? []),
    multi = stack.length > 1,
    lv = multi ? (stack.find((l) => l.id === levelId) ?? stack[0]) : null;
  const wallLevel = (w) => (stack.some((l) => l.id === w.level) ? w.level : stack[0]?.id);
  const allWalls = Object.values(view.project.walls),
    walls = multi ? allWalls.filter((w) => wallLevel(w) === lv.id) : allWalls,
    wallIds = new Set(walls.map((w) => w.id));
  const below = multi ? stack[stack.findIndex((l) => l.id === lv.id) - 1] : null,
    ghostWalls = below ? allWalls.filter((w) => wallLevel(w) === below.id) : [];
  const rooms = multi ? view.rooms.filter((r) => (r.levelId ?? stack[0].id) === lv.id) : view.rooms,
    runs = multi ? view.runs.filter((r) => wallIds.has(r.wallId) || (r.island && r.levelId === lv.id)) : view.runs;
  const empty = !walls.length && !archExtent(view, show).length;
  // reference photos sit under the drawing (show.photo is on unless a view turns it off); they count towards the extent so you can see what you trace
  const photos = show.photo === false ? [] : (view.references ?? []).filter((r) => r.visible && r.dataUrl);
  let feet = [
    ...[...walls, ...ghostWalls].flatMap((w) => wallFootprint(w)),
    ...include,
    ...photos.flatMap((r) => referenceCorners(r)),
    ...marks,
    ...archExtent(view, show),
  ];
  if (!feet.length)
    feet = [
      { x: -2, y: -2 },
      { x: 26, y: 18 },
    ]; // nothing drawn yet: a blank 28 x 20 ft sheet so there is something to draw on
  // frame: the extent (feet) to fit, kept fixed once the user has zoomed or panned so the view does not jump when the drawing grows
  const minX = frame ? frame.minX : Math.min(...feet.map((p) => p.x)),
    maxX = frame ? frame.maxX : Math.max(...feet.map((p) => p.x));
  const minY = frame ? frame.minY : Math.min(...feet.map((p) => p.y)),
    maxY = frame ? frame.maxY : Math.max(...feet.map((p) => p.y));
  const m = fit ? Math.min(margin, 48) : margin;
  if (fit) scale = Math.max(4, Math.min(90, Math.min((fit.width - 2 * m) / Math.max(maxX - minX, 1), (fit.height - 2 * m) / Math.max(maxY - minY, 1))));
  scale *= zoom;
  const spanX = (maxX - minX) * scale,
    spanY = (maxY - minY) * scale;
  // pan (screen px) turns the sheet into a window of the pane's own size that the plan moves under (the interactive plan); without it the
  // sheet grows to hold the whole plan (exports and printing)
  const viewport = !!(pan && fit);
  const width = viewport ? fit.width : Math.max(minWidth, spanX + 2 * m),
    height = viewport ? fit.height : Math.max(minHeight, spanY + 2 * m);
  const mx = (width - spanX) / 2 + (viewport ? pan.x : 0),
    my = (height - spanY) / 2 + (viewport ? pan.y : 0); // keep the plan centred when the pane is larger than the plan
  const toScreen = (p) => ({ x: mx + (p.x - minX) * scale, y: my + (maxY - p.y) * scale });
  const toWorld = (sx, sy) => ({ x: minX + (sx - mx) / scale, y: maxY - (sy - my) / scale });
  const S = (poly) => pts(poly.map(toScreen));
  const showTops = !!(view.surfaces && show.tops),
    showTrim = !!(view.trim && show.trim);
  const o = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" font-size="11">`,
  ];

  if (grid) {
    const x0 = Math.floor(toWorld(0, 0).x),
      x1 = Math.ceil(toWorld(width, 0).x),
      y0 = Math.floor(toWorld(0, height).y),
      y1 = Math.ceil(toWorld(0, 0).y);
    const step = scale >= 12 ? 1 : 5;
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
      const sx = toScreen({ x, y: 0 }).x.toFixed(1);
      o.push(`<line class="grid${x % 5 === 0 ? ' major' : ''}" x1="${sx}" x2="${sx}" y1="0" y2="${height}"/>`);
    }
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
      const sy = toScreen({ x: 0, y }).y.toFixed(1);
      o.push(`<line class="grid${y % 5 === 0 ? ' major' : ''}" y1="${sy}" y2="${sy}" x1="0" x2="${width}"/>`);
    }
  }
  for (const r of photos) {
    const c = toScreen({ x: r.cx, y: r.cy }),
      w = r.widthPx * r.feetPerPixel * scale,
      h = r.heightPx * r.feetPerPixel * scale;
    o.push(
      `<image class="photo" data-photo="${esc(r.id)}" href="${esc(r.dataUrl)}" x="${(c.x - w / 2).toFixed(1)}" y="${(c.y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" opacity="${r.opacity}" preserveAspectRatio="none" transform="rotate(${(-r.rotation).toFixed(3)} ${c.x.toFixed(1)} ${c.y.toFixed(1)})"/>`,
    );
  }
  for (const w of ghostWalls) o.push(`<polygon class="wall ghost" points="${S(wallFootprint(w))}"/>`);
  for (const room of rooms) {
    o.push(`<polygon class="room" points="${S(room.interior)}"/>`);
    const c = toScreen(centroid(room.interior));
    if (room.props?.name)
      o.push(
        `<text class="room-name" x="${c.x.toFixed(1)}" y="${(c.y - 14).toFixed(1)}" text-anchor="middle">${room.props.name.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])}</text>`,
      );
    o.push(`<text class="area" x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" text-anchor="middle">${Math.round(room.area)} sq ft</text>`);
  }
  for (const w of walls) {
    const sel = selection?.type === 'wall' && selection.id === w.id ? ' selected' : '';
    o.push(`<polygon class="wall${poche ? ' poche' : ''}${sel}" data-wall="${esc(w.id)}" points="${S(wallFootprint(w))}"/>`);
  }
  // each typed wall's layers as strips hatched by material (masonry, concrete, stone, studs, finishes); poche draws them solid instead
  if (!poche && walls.some((w) => w.type)) {
    const sides = exteriorSides(walls, rooms);
    o.push(
      '<defs><pattern id="h-brick" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" class="hatch-line"/></pattern><pattern id="h-stone" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" class="hatch-line"/><line x1="0" y1="0" x2="6" y2="0" class="hatch-line"/></pattern><pattern id="h-concrete" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="0.8" class="hatch-dot"/><circle cx="5.5" cy="5" r="0.6" class="hatch-dot"/></pattern></defs>',
    );
    for (const w of walls) {
      const t = w.type ? wallTypeById(view.arch?.wallTypes ?? {}, w.type) : null;
      if (!t || (selection?.type === 'wall' && selection.id === w.id)) continue; // the selected wall shows its highlight
      const L = wallLength(w);
      if (!(L > 0)) continue;
      const n = { x: -(w.end.y - w.start.y) / L, y: (w.end.x - w.start.x) / L },
        at = (p, off) => ({ x: p.x + n.x * off, y: p.y + n.y * off });
      for (const st of layerStrips(t, sides.get(w.id) ?? 'right'))
        o.push(`<polygon class="wl wl-${st.hatch}" points="${S([at(w.start, st.from), at(w.end, st.from), at(w.end, st.to), at(w.start, st.to)])}"/>`);
    }
  }
  if (show.openings)
    for (const op of Object.values(view.project.openings)) {
      const w = view.project.walls[op.wallId];
      if (!w || !wallIds.has(w.id)) continue;
      const L = wallLength(w),
        d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L },
        n = { x: -d.y, y: d.x },
        h = w.thickness / 2 + 0.02;
      const at = (u, v) => ({ x: w.start.x + d.x * u + n.x * v, y: w.start.y + d.y * u + n.y * v });
      const sel = selection?.type === 'opening' && selection.id === op.id ? ' selected' : '';
      o.push(
        `<polygon class="opening ${esc(op.kind)}${sel}" data-opening="${esc(op.id)}" points="${S([at(op.offset, -h), at(op.offset + op.width, -h), at(op.offset + op.width, h), at(op.offset, h)])}"/>`,
      );
      const bp = bayPlan(w, op);
      if (bp)
        o.push(
          `<polygon class="bay" points="${S(bp.outline)}"/>`,
          ...bp.panels.map((q) => {
            const p1 = toScreen(q.a),
              p2 = toScreen(q.b);
            return `<line class="bay-line" x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}"/>`;
          }),
        );
      // the symbol of its type: a window's glass line, a door's leaf and swing, a sliding door's two tracks
      const lib = openingType(op.type),
        oper = lib?.operation ?? (op.kind === 'door' ? 'swing' : 'fixed'),
        line = (a, b, cls) => {
          const p1 = toScreen(a),
            p2 = toScreen(b);
          return `<line class="${cls}" x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}"/>`;
        };
      if (op.kind === 'window') {
        o.push(
          line(at(op.offset, -h * 0.35), at(op.offset + op.width, -h * 0.35), 'win-glass'),
          line(at(op.offset, h * 0.35), at(op.offset + op.width, h * 0.35), 'win-glass'),
        );
      } else if (op.kind === 'door') {
        const side = op.swing === 'right' ? -1 : 1,
          hingeAtEnd = op.hinge === 'end';
        const leaf = (u0, u1, hingeEnd) => {
          // one leaf from u0 to u1 along the wall, hinged at the end named, swung 90 degrees to `side`
          const hu = hingeEnd ? u1 : u0,
            w2 = u1 - u0,
            free = hingeEnd ? -1 : 1,
            pts2 = [];
          for (let k = 0; k <= ARC_STEPS; k++) {
            const a = ((k / ARC_STEPS) * Math.PI) / 2;
            pts2.push(toScreen(at(hu + free * w2 * Math.cos(a), side * (h + w2 * Math.sin(a)))));
          }
          const hp = toScreen(at(hu, side * h)),
            op2 = toScreen(at(hu, side * (h + w2)));
          o.push(
            `<polyline class="door-swing" points="${pts2.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')}"/><line class="door-leaf" x1="${hp.x.toFixed(1)}" y1="${hp.y.toFixed(1)}" x2="${op2.x.toFixed(1)}" y2="${op2.y.toFixed(1)}"/>`,
          );
        };
        if (oper === 'swing') leaf(op.offset, op.offset + op.width, hingeAtEnd);
        else if (oper === 'double-swing') {
          leaf(op.offset, op.offset + op.width / 2, false);
          leaf(op.offset + op.width / 2, op.offset + op.width, true);
        } else if (oper === 'sliding')
          o.push(
            line(at(op.offset, -h * 0.4), at(op.offset + op.width * 0.55, -h * 0.4), 'door-leaf'),
            line(at(op.offset + op.width * 0.45, h * 0.4), at(op.offset + op.width, h * 0.4), 'door-leaf'),
          );
        else if (oper === 'pocket') o.push(line(at(op.offset, 0), at(op.offset + op.width, 0), 'door-leaf dashed'));
        else if (oper === 'bifold') {
          const n = lib?.leaves ?? 2,
            step = op.width / n;
          for (let k = 0; k < n; k++)
            o.push(
              line(at(op.offset + k * step, 0), at(op.offset + (k + 0.5) * step, side * h * 2.2), 'door-leaf'),
              line(at(op.offset + (k + 0.5) * step, side * h * 2.2), at(op.offset + (k + 1) * step, 0), 'door-leaf'),
            );
        } else if (oper === 'garage') o.push(line(at(op.offset, side * h * 2), at(op.offset + op.width, side * h * 2), 'door-leaf dashed'));
      }
      const mark = view.openings?.marks?.[op.id];
      if (show.dims && mark) {
        const m = toScreen(at(op.offset + op.width / 2, -(h + 0.55)));
        o.push(`<text class="mark-label" x="${m.x.toFixed(1)}" y="${(m.y + 3).toFixed(1)}" text-anchor="middle">${esc(mark)}</text>`);
      }
    }
  // islands and peninsulas, under their cabinets: the counter outline (click it to select the island, drag it to move), the stools along
  // the seating side, and the name and size
  if (show.cabinets)
    for (const ip of view.arch?.islands ?? []) {
      const isl = ip.island;
      if (multi && (isl.levelId || stack[0]?.id) !== lv.id) continue;
      const picked = selection?.type === 'arch' && selection.kind === 'islands' && selection.id === isl.id,
        r = Math.max(2, inchesToFeet(7) * scale),
        mid = toScreen({ x: isl.x, y: isl.y });
      o.push(
        `<g class="island${picked ? ' selected' : ''}" data-arch="islands:${esc(isl.id)}"><polygon class="island-top" points="${S(ip.counter)}"/><polygon class="island-cab" points="${S(ip.cabinets)}"/>${ip.seatAt
          .map((q) => {
            const c = toScreen(q);
            return `<circle class="island-seat" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${r.toFixed(1)}"/>`;
          })
          .join('')}</g>`,
      );
      if (!runs.find((x) => x.island?.id === isl.id)?.items.length)
        o.push(
          `<text class="island-label" x="${mid.x.toFixed(1)}" y="${(mid.y + 3).toFixed(1)}" text-anchor="middle">${esc(isl.name)} ${esc(formatLength(inchesToFeet(isl.lengthIn), units))}</text>`,
        );
    }
  if (show.cabinets)
    for (const run of runs) {
      for (const it of run.items) {
        const poly = cabinetPolygon(run, it);
        const cls = ['cabinet', it.bottom > 0 ? 'wallhung' : it.type, selection?.type === 'item' && selection.itemId === it.id ? 'selected' : '']
          .filter(Boolean)
          .join(' ');
        o.push(`<polygon class="${esc(cls)}" data-run="${esc(run.id)}" data-item="${esc(it.id)}" points="${S(poly)}"/>`);
        for (const m of showTops ? [] : sinkMarks(run, it)) o.push(`<polygon class="sink" points="${S(m)}"/>`);
        for (const m of cornerMarks(run, it)) {
          if (m.type === 'circle') {
            const c = toScreen(m.c);
            o.push(`<circle class="susan" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${(m.r * scale).toFixed(1)}"/>`);
          } else {
            const p1 = toScreen(m.a),
              p2 = toScreen(m.b);
            o.push(`<line class="blind" x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}"/>`);
          }
        }
        const c = toScreen(centroid(poly));
        o.push(
          `<text class="label" data-label-for="${esc(it.id)}" x="${c.x.toFixed(1)}" y="${(c.y + 3).toFixed(1)}" text-anchor="middle">${esc(it.code ?? it.sku)}</text>`,
        );
      }
    }
  // the doors of the selected cabinet, swung open 90 degrees (only where the door layout is known; see doorChecks.js)
  if (show.cabinets && selection?.type === 'item') {
    const run = runs.find((r) => r.id === selection.runId),
      it = run?.items.find((i) => i.id === selection.itemId),
      lay = it && doorLayout(it);
    if (lay && !(lay.count === 1 && lay.hinge === null)) {
      const { origin, dir } = run.link,
        n = { x: -dir.y, y: dir.x },
        at = (u, v) =>
          toScreen({ x: origin.x + dir.x * inchesToFeet(u) + n.x * inchesToFeet(v), y: origin.y + dir.y * inchesToFeet(u) + n.y * inchesToFeet(v) });
      for (const lf of doorLeaves(it, { count: lay.count, hinge: lay.hinge ?? 'left' }).leaves) {
        const sign = lf.quadrant === '+x' ? 1 : -1,
          pts = [];
        for (let k = 0; k <= ARC_STEPS; k++) {
          const a = ((k / ARC_STEPS) * Math.PI) / 2;
          pts.push(at(lf.cx + sign * lf.r * Math.cos(a), lf.cy + lf.r * Math.sin(a)));
        }
        const hinge = at(lf.cx, lf.cy),
          open = at(lf.cx, lf.cy + lf.r);
        o.push(
          `<polyline class="swing" points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/><line class="swing-leaf" x1="${hinge.x.toFixed(1)}" y1="${hinge.y.toFixed(1)}" x2="${open.x.toFixed(1)}" y2="${open.y.toFixed(1)}"/>`,
        );
      }
    }
  }
  if (showTops) {
    for (const t of view.surfaces.tops) {
      for (const poly of t.polygons) o.push(`<polygon class="top" data-top="${esc(t.id)}" points="${S(poly)}"/>`);
      for (const c of t.cutouts) o.push(`<polygon class="top-cut" points="${S(c.polygon)}"/>`);
    }
    for (const b of view.surfaces.backsplashes) for (const st of b.strips) o.push(`<polygon class="splash" points="${S(st.polygon)}"/>`);
  }
  if (showTrim) {
    for (const b of view.trim.toeKick.boards) o.push(`<polyline class="toe" points="${S(b.line)}"/>`);
    for (const p of view.trim.endPanels) o.push(`<polygon class="endpanel" data-item="${esc(p.itemId)}" points="${S(p.polygon)}"/>`);
    for (const c of view.trim.crown.boards) o.push(`<polygon class="crown" points="${S(c.polygon)}"/>`);
  }
  o.push(...archLayers(view, { show, S: toScreen, scale, units, selection, levelId: lv?.id ?? null, stack, refs }));
  if (show.dims)
    for (const w of walls) {
      const L = wallLength(w),
        d = { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L };
      const mid = toScreen({ x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 });
      // dimension sits a fixed 18 px outside the room (right of the wall direction for a counter-clockwise room; screen y is flipped)
      const c = { x: mid.x + d.y * 18, y: mid.y + d.x * 18 };
      o.push(
        `<text class="dim" x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" text-anchor="middle" data-wall="${esc(w.id)}">${esc(formatLength(L, units))}</text>`,
      );
    }
  if (marks.length) {
    const m = marks.map(toScreen);
    if (m.length > 1) o.push(`<line class="calib" x1="${m[0].x.toFixed(1)}" y1="${m[0].y.toFixed(1)}" x2="${m[1].x.toFixed(1)}" y2="${m[1].y.toFixed(1)}"/>`);
    for (const p of m) o.push(`<circle class="calib-pt" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5"/>`);
  }
  if (empty && hint)
    o.push(
      `<text class="empty" x="${(width / 2).toFixed(1)}" y="${(height / 2).toFixed(1)}" text-anchor="middle">No walls yet. Use Room &gt; Draw walls, or New room.</text>`,
    );
  o.push('</svg>');
  return { svg: o.join(''), width, height, toWorld, toScreen, scale, frame: { minX, maxX, minY, maxY }, levelId: lv?.id ?? null };
}
