// Dialogs moved out of main.js: countertop and trim settings, the shop-cabinet designer, presentation sheets, reference photos and wall tracing,
// shop prices, the cut list and the quote. main.js passes in what they share with the rest of the screen (env); `env.app` and `env.catalog` are read
// each time because opening a project or switching catalogs replaces them.
import { formatMoney } from './catalogUi.js';
import { cutListRows, isShopItem, effectiveDesign, DESIGN_LIMITS } from '../src/cabinets/shopCutList.js';
import { buildSheets } from './sheets.js';
import { PAPERS, SCALES } from '../src/arch/annotations.js';
import { extraLines, quoteTotals } from '../src/cabinets/quoteLines.js';
import { REFERENCE_LIMITS, imageToPlan, planToImage } from '../src/core/references.js';
import { rectify } from '../src/core/rectify.js';
import { traceWalls, grayFromRgba, segmentsToWalls, splitAtJunctions, findOpenings } from '../src/core/planTrace.js';
import { parseLength, formatLength } from '../src/core/units.js';
import { feetToInches, inchesToFeet } from '../src/core/scale.js';
import { fmtIn } from '../src/cabinets/elevation.js';
import { askForm, showInfo, toast } from './dialogs.js';

export function createShopUi(env) {
  const { h, ui, $, render, money, itemOf, toggleDraw } = env;
  // Countertop settings. Lengths are inches (type 1 1/4 or 1.25); money is dollars per square foot.
  const dollars = (cents) => (cents / 100).toFixed(2);
  const toCents = (text) => {
    const v = Number(String(text).replace(/[$,\s]/g, ''));
    if (!Number.isFinite(v) || v < 0) throw new Error(`"${text}" is not a price`);
    return Math.round(v * 100);
  };
  const toInches = (text) =>
    feetToInches(
      parseLength(
        String(text)
          .trim()
          .replace(/^([\d\s./]+)$/, '$1"'),
        'imperial',
      ),
    ); // 1.25, 1 1/4 or 1 1/4"
  async function cmdTopSettings() {
    const s = env.app.surfaceSettings,
      b = s.backsplash,
      field = (name, label, value, hint) => ({ name, label, value, hint });
    const r = await askForm(
      'Countertop settings',
      [
        field('material', 'Material', s.material),
        field('rate', 'Price per sq ft ($)', dollars(s.pricePerSqFtCents), 'Leave 0 to list areas only'),
        field('front', 'Front overhang (in)', fmtIn(s.frontOverhang).replace('"', '')),
        field('free', 'Free-end overhang (in)', fmtIn(s.freeEndOverhang).replace('"', '')),
        field('thick', 'Thickness (in)', fmtIn(s.thickness).replace('"', ''), 'Used for the 3D model'),
        {
          name: 'seam',
          label: 'Corner seam',
          type: 'select',
          value: s.seam,
          options: [
            ['miter', 'Mitre (diagonal)'],
            ['butt', 'Butt (one wall runs through)'],
          ],
        },
        {
          name: 'style',
          label: 'Backsplash',
          type: 'select',
          value: b.style,
          options: [
            ['none', 'None'],
            ['short', 'Short (above the counter)'],
            ['full', 'Full (up to the wall cabinets)'],
          ],
        },
        field('bheight', 'Short backsplash height (in)', fmtIn(b.height).replace('"', '')),
        field('brate', 'Backsplash price per sq ft ($)', dollars(b.pricePerSqFtCents)),
      ],
      { ok: 'Apply' },
    );
    if (!r) return;
    env.app.setSurfaces({
      material: r.material.trim() || 'Countertop',
      pricePerSqFtCents: toCents(r.rate),
      frontOverhang: toInches(r.front),
      freeEndOverhang: toInches(r.free),
      thickness: toInches(r.thick),
      seam: r.seam,
      backsplash: { style: r.style, height: toInches(r.bheight), pricePerSqFtCents: toCents(r.brate) },
    });
  }
  // Trim settings. Lengths are inches; money is dollars per linear foot (toe kick, crown) or per square foot (end panels).
  async function cmdTrimSettings() {
    const t = env.app.trimSettings,
      field = (name, label, value, hint) => ({ name, label, value, hint }),
      onOff = (name, label, v) => ({
        name,
        label,
        type: 'select',
        value: v ? 'yes' : 'no',
        options: [
          ['yes', 'Yes'],
          ['no', 'No'],
        ],
      });
    const r = await askForm(
      'Trim settings',
      [
        onOff('toe', 'Toe kick', t.toeKick.on),
        field('setback', 'Toe kick setback (in)', fmtIn(t.toeKick.setback).replace('"', ''), 'Used for the return where a toe kick ends in the open'),
        field('toeRate', 'Toe kick price per foot ($)', dollars(t.toeKick.pricePerFootCents), 'Leave 0 to list lengths only'),
        onOff('panels', 'End panels', t.endPanels.on),
        field('pthick', 'End panel thickness (in)', fmtIn(t.endPanels.thickness).replace('"', '')),
        field('panelRate', 'End panel price per sq ft ($)', dollars(t.endPanels.pricePerSqFtCents)),
        onOff('crown', 'Crown molding on wall cabinets', t.crown.on),
        field('cheight', 'Crown height (in)', fmtIn(t.crown.height).replace('"', ''), 'Checked against the wall height'),
        field('cproj', 'Crown projection (in)', fmtIn(t.crown.projection).replace('"', ''), 'Length of a return at an open end'),
        field('crownRate', 'Crown price per foot ($)', dollars(t.crown.pricePerFootCents)),
        field('waste', 'Waste factor (1.1 = 10% extra)', String(t.toeKick.waste), 'Applied to toe kick and crown lengths'),
      ],
      { ok: 'Apply' },
    );
    if (!r) return;
    const waste = Number(r.waste);
    if (!Number.isFinite(waste)) throw new Error(`"${r.waste}" is not a waste factor`);
    env.app.setTrim({
      toeKick: { on: r.toe === 'yes', setback: toInches(r.setback), pricePerFootCents: toCents(r.toeRate), waste },
      endPanels: { on: r.panels === 'yes', thickness: toInches(r.pthick), pricePerSqFtCents: toCents(r.panelRate) },
      crown: { on: r.crown === 'yes', height: toInches(r.cheight), projection: toInches(r.cproj), pricePerFootCents: toCents(r.crownRate), waste },
    });
  }
  // The designer for one shop-built cabinet: construction, doors and how they are made (slab, shaker, glass), mullions, a blind corner, the heights
  // of drawers and false fronts and how the drawer boxes are made, shelves.
  // Lists are inches separated by commas (6, 6 1/2, 9), top to bottom. Starting again goes back to the catalog options.
  const heightList = (text) =>
    String(text)
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => {
        const v = toInches(t);
        if (!(v > 0)) throw new Error(`"${t}" is not a height`);
        return v;
      });
  const listText = (xs) => xs.map((x) => fmtIn(x).replace('"', '')).join(', ');
  async function cmdDesign() {
    const f = ui.selection?.type === 'item' ? itemOf(ui.selection) : null,
      run0 = f?.run,
      it = f?.item;
    if (!it || !isShopItem(it)) throw new Error('Select a shop-built cabinet to design it');
    // a lazy Susan corner is built as it is (src/cabinets/custom.js): only how its pie-cut doors are made is a choice
    if (it.corner?.kind === 'lazySusan') {
      const cur = it.design?.doorProfile ?? 'slab',
        r = await askForm(
          `Design ${it.code ?? it.sku}`,
          [
            {
              name: 'doorProfile',
              label: 'Doors (a pie-cut pair)',
              type: 'select',
              value: cur,
              options: [
                ['slab', 'Slab'],
                ['shaker', 'Shaker'],
                ['glass', 'Glass'],
              ],
            },
          ],
          { ok: 'Apply' },
        );
      if (r) env.app.setDesign(run0.id, it.id, { construction: 'frameless', doors: 2, shelves: 0, doorProfile: r.doorProfile });
      return;
    }
    const d = effectiveDesign(it, env.app.shopSettings),
      count = (name, label, v, max, min = 0) => ({
        name,
        label,
        type: 'select',
        value: String(v),
        options: Array.from({ length: max - min + 1 }, (_, i) => [String(i + min), String(i + min)]),
      });
    const r = await askForm(
      `Design ${it.code ?? it.sku}`,
      [
        {
          name: 'construction',
          label: 'Construction',
          type: 'select',
          value: d.construction,
          options: [
            ['frameless', 'Frameless'],
            ['face-frame', 'Face frame'],
          ],
        },
        {
          name: 'doorStyle',
          label: 'Door style (face frame)',
          type: 'select',
          value: d.doorStyle,
          options: [
            ['overlay', 'Overlay'],
            ['inset', 'Inset'],
          ],
        },
        count('doors', 'Doors', d.doors, DESIGN_LIMITS.doors),
        count('shelves', 'Shelves', d.shelves, DESIGN_LIMITS.shelves),
        {
          name: 'drawers',
          label: 'Drawer fronts, top to bottom (in)',
          value: listText(d.drawers),
          hint: 'Heights, e.g. 6, 6, 9. Leave empty for none. A face-frame cabinet takes opening heights',
        },
        { name: 'falseFronts', label: 'False fronts above them (in)', value: listText(d.falseFronts), hint: 'Fixed fronts with no box, e.g. 3 over a sink' },
        count('mullionV', 'Vertical mullions in each door', d.mullions.vertical, DESIGN_LIMITS.mullions),
        count('mullionH', 'Horizontal mullions in each door', d.mullions.horizontal, DESIGN_LIMITS.mullions),
        {
          name: 'doorProfile',
          label: 'Doors',
          type: 'select',
          value: d.doorProfile,
          options: [
            ['slab', 'Slab (one panel, edge banded)'],
            ['shaker', 'Shaker (hardwood frame, flat panel)'],
            ['glass', 'Glass (hardwood frame, glass pane)'],
          ],
        },
        {
          name: 'blindSide',
          label: 'Blind corner (frameless)',
          type: 'select',
          value: d.blind?.side ?? 'none',
          options: [
            ['none', 'No'],
            ['left', 'Blind on the left'],
            ['right', 'Blind on the right'],
          ],
        },
        {
          name: 'blindWidth',
          label: 'Blind panel width (in)',
          value: d.blind ? fmtIn(d.blind.width).replace('"', '') : '15',
          hint: 'The part of the front the next run covers',
        },
        {
          name: 'boxSides',
          label: 'Drawer box sides',
          type: 'select',
          value: String(d.drawerBox.sides),
          options: [
            ['0.5', '1/2 in'],
            ['0.625', '5/8 in'],
          ],
        },
        {
          name: 'boxMaterial',
          label: 'Drawer box material',
          type: 'select',
          value: d.drawerBox.material,
          options: [
            ['plywood', 'Plywood'],
            ['hardwood', 'Hardwood'],
          ],
        },
        {
          name: 'boxJoinery',
          label: 'Drawer box corners',
          type: 'select',
          value: d.drawerBox.joinery,
          options: [
            ['butt', 'Rabbeted (front and back between the sides)'],
            ['dovetail', 'Dovetailed'],
          ],
        },
        {
          name: 'boxSlide',
          label: 'Drawer slides',
          type: 'select',
          value: d.drawerBox.slide,
          options: [
            ['side', 'Side-mount'],
            ['under', 'Undermount'],
          ],
        },
        {
          name: 'reset',
          label: 'Start again from the catalog options',
          type: 'select',
          value: 'no',
          options: [
            ['no', 'No, apply what is above'],
            ['yes', 'Yes, drop the design'],
          ],
        },
      ],
      { ok: 'Apply' },
    );
    if (!r) return;
    if (r.reset === 'yes') {
      env.app.setDesign(run0.id, it.id, null);
      toast('Back to the catalog options');
      return;
    }
    env.app.setDesign(run0.id, it.id, {
      construction: r.construction,
      doorStyle: r.doorStyle,
      doors: Number(r.doors),
      shelves: Number(r.shelves),
      drawers: heightList(r.drawers),
      falseFronts: heightList(r.falseFronts),
      mullions: { vertical: Number(r.mullionV), horizontal: Number(r.mullionH) },
      doorProfile: r.doorProfile,
      drawerBox: { sides: Number(r.boxSides), material: r.boxMaterial, joinery: r.boxJoinery, slide: r.boxSlide },
      blind: r.blindSide === 'none' ? null : { side: r.blindSide, width: toInches(r.blindWidth) },
    });
  }
  // Presentation sheets: letter landscape pages shown over the app; Print (or Save as PDF) prints only the sheets.
  function closeSheets() {
    $('sheets').hidden = true;
    $('sheets-pages').replaceChildren();
    document.body.classList.remove('sheeting');
  }
  function cmdSheets() {
    const pages = buildSheets(env.app.view, {
      catalog: env.catalog,
      units: ui.units,
      projectName: env.app.view.project.name || 'Project',
      setup: env.app.arch.sheet,
    });
    const paper = PAPERS[env.app.arch.sheet.paper];
    let st = document.getElementById('page-size');
    if (!st) {
      st = document.createElement('style');
      st.id = 'page-size';
      document.head.append(st);
    }
    st.textContent = `@page { size: ${paper.w}in ${paper.h}in; margin: 0; }`;
    $('sheets-pages').innerHTML = pages.map((p) => p.html).join('');
    $('sheets-count').textContent = `${pages.length} sheets, ${paper.label}, ${SCALES[env.app.arch.sheet.scale].label}`;
    $('sheets').hidden = false;
    document.body.classList.add('sheeting');
    $('sheets-pages').scrollTop = 0;
  }
  $('sheets-print').addEventListener('click', () => window.print());
  $('sheets-close').addEventListener('click', closeSheets);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('sheets').hidden && !document.querySelector('dialog[open]')) closeSheets();
  });
  // ---- reference photos: add one, set its scale from two points and a known distance, trace walls over it
  // The picture is shrunk to at most 1600 px and re-encoded as JPEG so it fits in the project and the autosave.
  async function readPhoto(file) {
    const bmp = await createImageBitmap(file),
      k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    let q = 0.85,
      url = c.toDataURL('image/jpeg', q);
    while (url.length > REFERENCE_LIMITS.maxDataUrlChars * 0.75 && q > 0.35) {
      q -= 0.1;
      url = c.toDataURL('image/jpeg', q);
    }
    return { name: file.name, dataUrl: url, widthPx: c.width, heightPx: c.height };
  }
  const pickPhoto = async () => {
    const list = env.app.references;
    if (!list.length) throw new Error('Add a photo first (Room > Photo > Add photo)');
    if (list.length === 1) return list[0];
    const r = await askForm('Which photo?', [{ name: 'id', label: 'Photo', type: 'select', value: list.at(-1).id, options: list.map((p) => [p.id, p.name]) }], {
      ok: 'Choose',
    });
    return r ? list.find((p) => p.id === r.id) : null;
  };
  async function cmdCalibratePhoto() {
    const ref = await pickPhoto();
    if (!ref) return;
    if (ref.locked) throw new Error('The photo is locked: unlock it in Photo settings first');
    if (ui.draw) toggleDraw();
    ui.calib = { id: ref.id, points: [] };
    ui.selection = null;
    ui.product = null;
    ui.config = null;
    if (ui.panes[ui.active] !== 'plan') ui.panes[ui.active] = 'plan';
    toast('Click two points on the photo whose real distance you know (two ends of a wall, a door width). Esc cancels.');
    render();
  }
  // Straighten a photo taken at an angle (src/core/rectify.js): the size of a rectangle in it, then its four corners clicked in order.
  async function cmdStraightenPhoto() {
    const ref = await pickPhoto();
    if (!ref) return;
    const r = await askForm(
      'Straighten the photo',
      [
        {
          name: 'w',
          label: 'Width: first corner to second',
          value: "10'",
          hint: 'A rectangle on the floor or the page whose size you know: a room, a rug, a tiled area, a printed sheet',
        },
        { name: 'l', label: 'Length: second corner to third', value: "10'" },
      ],
      { ok: 'Then click its four corners' },
    );
    if (!r) return;
    const widthFt = parseLength(r.w, ui.units),
      lengthFt = parseLength(r.l, ui.units);
    if (!(widthFt > 0 && lengthFt > 0)) throw new Error('Type the width and length of the rectangle');
    if (ui.draw) toggleDraw();
    ui.calib = { id: ref.id, points: [], rectify: { widthFt, lengthFt } };
    ui.selection = null;
    if (ui.panes[ui.active] !== 'plan') ui.panes[ui.active] = 'plan';
    toast('Click the four corners of the rectangle on the photo, in order round it. Esc cancels.');
    render();
  }
  async function straighten(c) {
    const ref = env.app.references.find((x) => x.id === c.id);
    if (!ref) throw new Error('The photo is gone');
    const img = new Image();
    await new Promise((ok2, no) => {
      img.onload = ok2;
      img.onerror = () => no(new Error('The photo could not be read'));
      img.src = ref.dataUrl;
    });
    const cv = document.createElement('canvas');
    cv.width = ref.widthPx;
    cv.height = ref.heightPx;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, ref.widthPx, ref.heightPx);
    const src = g.getImageData(0, 0, ref.widthPx, ref.heightPx),
      corners = c.points.map((p) => planToImage(ref, p)),
      out = rectify({ data: src.data, width: src.width, height: src.height }, corners, { ...c.rectify, pxPerFt: 24 });
    const oc = document.createElement('canvas');
    oc.width = out.width;
    oc.height = out.height;
    oc.getContext('2d').putImageData(new ImageData(out.data, out.width, out.height), 0, 0);
    const dataUrl = oc.toDataURL('image/jpeg', 0.85),
      id = env.app.addReference({ name: `${ref.name} (straightened)`, dataUrl, widthPx: out.width, heightPx: out.height });
    // to scale, with the rectangle's first corner where the first click was and its width along the plan's x
    const [a0] = c.points,
      fpp = out.feetPerPixel,
      b = { x: out.corner.x + c.rectify.widthFt / fpp, y: out.corner.y };
    env.app.updateReference(id, {
      feetPerPixel: fpp,
      cx: a0.x - (out.corner.x - out.width / 2) * fpp,
      cy: a0.y + (out.corner.y - out.height / 2) * fpp,
      calibration: { a: out.corner, b, distanceFt: c.rectify.widthFt },
    });
    env.app.updateReference(ref.id, { visible: false });
    toast('Straightened and to scale: the original is hidden (Photo settings). Trace or draw the walls over the new photo; they stay flagged until measured.');
  }
  async function calibClick(e, body) {
    if (!body._toWorld) return;
    const c = ui.calib;
    c.points.push(body._toWorld(e.clientX, e.clientY));
    if (c.rectify) {
      if (c.points.length < 4) {
        render();
        return;
      }
      ui.calib = null;
      await straighten(c);
      return;
    }
    if (c.points.length < 2) {
      render();
      return;
    }
    render();
    const [a, b] = c.points;
    const r = await askForm(
      'Set the photo scale',
      [{ name: 'dist', label: 'Real distance between the two points', value: '', hint: `Type a measured length, for example 10' 3"` }],
      { ok: 'Set scale' },
    );
    ui.calib = null;
    if (r) {
      const ft = parseLength(r.dist, ui.units);
      env.app.calibrateReference(c.id, a, b, ft);
      toast(`Scale set: the points are now ${formatLength(ft, ui.units)} apart. Draw walls over the photo; they stay flagged until you measure them.`);
    } else render();
  }
  // Find walls in the photo (dark horizontal and vertical lines) and add them over it, flagged as not measured.
  async function cmdTraceWalls() {
    const ref = await pickPhoto();
    if (!ref) return;
    if (!ref.calibration) throw new Error('Set the photo scale first (Room > Photo > Set scale), so the walls come out the right size');
    const r = await askForm(
      'Trace walls from the photo',
      [
        { name: 'minLen', label: 'Shortest wall', value: "3'", hint: 'Marks shorter than this are ignored' },
        { name: 'thick', label: 'Thickest wall line (in)', value: '12', hint: 'Filled blocks thicker than this are ignored' },
        {
          name: 'openings',
          label: 'Doors and windows',
          type: 'select',
          value: 'yes',
          options: [
            ['yes', 'Find them in the gaps in the walls'],
            ['no', 'Walls only'],
          ],
        },
      ],
      { ok: 'Trace' },
    );
    if (!r) return;
    const img = new Image();
    await new Promise((ok2, no) => {
      img.onload = ok2;
      img.onerror = () => no(new Error('The photo could not be read'));
      img.src = ref.dataUrl;
    });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height)),
      w = Math.max(1, Math.round(img.width * scale)),
      hgt = Math.max(1, Math.round(img.height * scale));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = hgt;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, hgt);
    const ftPerPx = ref.feetPerPixel / scale,
      data = g.getImageData(0, 0, w, hgt);
    const found = traceWalls({
      width: w,
      height: hgt,
      gray: grayFromRgba(data.data, w, hgt),
      minLength: Math.max(12, Math.round(parseLength(r.minLen, ui.units) / ftPerPx)),
      maxThickness: Math.max(3, Math.round(inchesToFeet(Number(r.thick || 12)) / ftPerPx)),
      snap: Math.max(6, Math.round(0.5 / ftPerPx)),
    });
    const q = (v) => Math.round(v * 192) / 192; // to 1/16 in, so corners that meet are the same point
    const toPlan = (p) => {
      const c = imageToPlan(ref, { x: p.x / scale, y: p.y / scale });
      return { x: q(c.x), y: q(c.y) };
    };
    // doors and windows: gaps of 1 ft 6 in to 8 ft in a wall line (src/core/planTrace.js findOpenings); the walls are joined across them
    const ops =
      r.openings === 'no'
        ? { segments: found.segments, openings: [] }
        : findOpenings(
            found.segments,
            { gray: grayFromRgba(data.data, w, hgt), width: w, height: hgt, threshold: found.threshold },
            { minGap: Math.round(1.5 / ftPerPx), maxGap: Math.round(8 / ftPerPx) },
          );
    const walls = splitAtJunctions(segmentsToWalls(ops.segments, toPlan));
    if (!walls.length)
      throw new Error(
        'No walls were found. The photo needs dark wall lines on a light page, drawn straight; try a clearer picture, or trace the walls by hand (Room > Draw walls)',
      );
    env.app.addWalls(walls, { fromPhoto: true });
    // each opening goes on the traced wall that runs through its middle, as a door or window of the width of the gap
    let placed = 0;
    for (const o of ops.openings) {
      const mid = toPlan(o.mid),
        [e0, e1] = o.ends.map(toPlan),
        width = Math.hypot(e1.x - e0.x, e1.y - e0.y);
      const wall = Object.values(env.app.view.project.walls).find((wl) => {
        const L = Math.hypot(wl.end.x - wl.start.x, wl.end.y - wl.start.y),
          t = ((mid.x - wl.start.x) * (wl.end.x - wl.start.x) + (mid.y - wl.start.y) * (wl.end.y - wl.start.y)) / (L * L),
          px = wl.start.x + t * (wl.end.x - wl.start.x),
          py = wl.start.y + t * (wl.end.y - wl.start.y);
        return wl.verified === false && t > 0 && t < 1 && Math.hypot(mid.x - px, mid.y - py) < 0.25;
      });
      if (!wall) continue;
      const L = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y),
        along = ((mid.x - wall.start.x) * (wall.end.x - wall.start.x) + (mid.y - wall.start.y) * (wall.end.y - wall.start.y)) / L,
        rw = inchesToFeet(Math.round(feetToInches(width))); // to the inch
      try {
        env.app.addOpening(wall.id, o.kind, Math.max(0, along - rw / 2), rw);
        placed++;
      } catch {
        // an opening that does not fit its wall (too close to a corner) is left for the user to add
      }
    }
    toast(
      `${walls.length} wall${walls.length > 1 ? 's' : ''}${placed ? ` and ${placed} door${placed > 1 ? 's and windows' : ' or window'}` : ''} found and added. They are flagged as not measured: check them against the photo and type in the sizes you have measured.`,
    );
  }
  async function cmdPhotoSettings() {
    const ref = await pickPhoto();
    if (!ref) return;
    const yes = (name, label, v) => ({
      name,
      label,
      type: 'select',
      value: v ? 'yes' : 'no',
      options: [
        ['yes', 'Yes'],
        ['no', 'No'],
      ],
    });
    const r = await askForm(
      `Photo: ${ref.name}`,
      [
        { name: 'opacity', label: 'Opacity (%)', value: String(Math.round(ref.opacity * 100)) },
        {
          name: 'rotation',
          label: 'Turn (degrees, counter-clockwise)',
          value: String(Math.round(ref.rotation * 100) / 100),
          hint: 'Use this to square the photo to the grid',
        },
        { name: 'dx', label: 'Move right by', value: '', hint: `Leave empty to stay, or type a length such as 2' 6"; negative moves left` },
        { name: 'dy', label: 'Move up by', value: '' },
        yes('visible', 'Shown', ref.visible),
        yes('locked', 'Locked', ref.locked),
        {
          name: 'remove',
          label: 'Remove this photo',
          type: 'select',
          value: 'no',
          options: [
            ['no', 'No'],
            ['yes', 'Yes, remove it'],
          ],
        },
      ],
      { ok: 'Apply' },
    );
    if (!r) return;
    if (r.remove === 'yes') {
      env.app.removeReference(ref.id);
      toast('Photo removed');
      return;
    }
    const move = {},
      dx = r.dx.trim() ? parseLength(r.dx, ui.units) : 0,
      dy = r.dy.trim() ? parseLength(r.dy, ui.units) : 0;
    if (dx) move.cx = ref.cx + dx;
    if (dy) move.cy = ref.cy + dy;
    const rot = Number(r.rotation),
      pct = Number(r.opacity);
    if (!Number.isFinite(rot) || !Number.isFinite(pct)) throw new Error('Opacity and turn must be numbers');
    env.app.updateReference(ref.id, {
      opacity: pct / 100,
      visible: r.visible === 'yes',
      locked: r.locked === 'yes',
      ...(rot !== ref.rotation ? { rotation: rot } : {}),
      ...move,
    });
  }
  // Shop prices. Sheet size and lengths are inches; money is dollars per sheet, per board foot or each.
  async function cmdShopPrices() {
    const sh = env.app.shopSettings,
      p = sh.prices,
      field = (name, label, value, hint) => ({ name, label, value, hint });
    const r = await askForm(
      'Shop prices',
      [
        field('sw', 'Sheet width (in)', fmtIn(sh.sheet.width).replace('"', '')),
        field('sl', 'Sheet length (in)', fmtIn(sh.sheet.length).replace('"', '')),
        field('dfh', 'Drawer front height beside doors (in)', fmtIn(sh.drawerFrontHeight).replace('"', ''), 'Drawers with no doors share the front equally'),
        field('ply75', '3/4 in plywood, per sheet ($)', dollars(p.sheets['plywood:0.75']), 'Leave 0 to list quantities only'),
        field('ply50', '1/2 in plywood, per sheet ($)', dollars(p.sheets['plywood:0.5'])),
        field('back', '1/4 in back panel, per sheet ($)', dollars(p.sheets['back:0.25'])),
        field('wood', 'Solid wood, per board foot ($)', dollars(p.hardwoodBoardFootCents)),
        field('hinge', 'Hinge, each ($)', dollars(p.hardware.hinges)),
        field('pull', 'Pull, each ($)', dollars(p.hardware.pulls)),
        field('slide', 'Drawer slides, per pair ($)', dollars(p.hardware.slidePairs)),
        field('pin', 'Shelf pin, each ($)', dollars(p.hardware.shelfPins)),
        field('pocket', 'Pocket screw, each ($)', dollars(p.hardware.pocketScrews)),
      ],
      { ok: 'Apply' },
    );
    if (!r) return;
    env.app.setShop({
      sheet: { width: toInches(r.sw), length: toInches(r.sl) },
      drawerFrontHeight: toInches(r.dfh),
      prices: {
        sheets: { 'plywood:0.75': toCents(r.ply75), 'plywood:0.5': toCents(r.ply50), 'back:0.25': toCents(r.back) },
        hardwoodBoardFootCents: toCents(r.wood),
        hardware: {
          hinges: toCents(r.hinge),
          pulls: toCents(r.pull),
          slidePairs: toCents(r.slide),
          shelfPins: toCents(r.pin),
          pocketScrews: toCents(r.pocket),
        },
      },
    });
  }
  // The cut list for the shop-built cabinets: totals, sheets, hardware, then every part. Sizes are the machining sizes (joinery allowances included).
  function cmdCutList() {
    const cl = env.app.view.cutList;
    if (!cl) return;
    const t = cl.totals,
      priced = (c) => (c ? formatMoney(c, 'USD') : ''),
      th = (...x) => h('tr', {}, ...x.map((c, i) => h('th', { class: i && /^[\d$]/.test(String(c)) ? 'n' : '' }, c)));
    const rows = cutListRows(cl.cutList);
    showInfo(
      'Cut list',
      h(
        'div',
        {},
        h(
          'p',
          { class: 'muted' },
          `${t.cabinets} shop-built cabinet${t.cabinets === 1 ? '' : 's'}, ${t.parts} parts. Sizes are cut sizes with the joinery allowances applied. Sheet counts are an upper-bound packing, not a nesting layout.`,
        ),
        h(
          'table',
          { class: 'list' },
          h('tr', {}, h('th', {}, 'Material'), h('th', { class: 'n' }, 'Sheets'), h('th', { class: 'n' }, 'Used'), h('th', { class: 'n' }, 'Cost')),
          ...cl.sheets.map((x) =>
            h(
              'tr',
              {},
              h('td', {}, x.label),
              h('td', { class: 'n' }, String(x.sheets)),
              h('td', { class: 'n' }, `${x.usedPct}%`),
              h('td', { class: 'n' }, priced(x.cents)),
            ),
          ),
          ...(t.boardFeet
            ? [
                h(
                  'tr',
                  {},
                  h('td', {}, 'Solid wood (with waste)'),
                  h('td', { class: 'n' }, `${t.boardFeet.toFixed(1)} bd ft`),
                  h('td', {}),
                  h('td', { class: 'n' }, priced(t.hardwoodCents)),
                ),
              ]
            : []),
          h('tr', {}, h('td', {}, 'Edge banding'), h('td', { class: 'n' }, `${inchesToFeet(t.bandingIn).toFixed(1)} ft`), h('td', {}), h('td', {})),
          ...cl.hardware.map((x) =>
            h('tr', {}, h('td', {}, x.label), h('td', { class: 'n' }, String(x.qty)), h('td', {}), h('td', { class: 'n' }, priced(x.cents))),
          ),
          ...cl.fasteners.map((x) => h('tr', {}, h('td', {}, x.label), h('td', { class: 'n' }, String(x.qty)), h('td', {}), h('td', {}))),
          // glass doors: the panes to order from a glass shop (not priced here)
          ...(cl.glass ?? []).map((g) =>
            h(
              'tr',
              {},
              h('td', {}, `Glass ${fmtIn(g.width)} x ${fmtIn(g.height)} (${g.marks.join(', ')})`),
              h('td', { class: 'n' }, String(g.qty)),
              h('td', {}),
              h('td', {}),
            ),
          ),
          h('tr', {}, h('th', { colspan: 3 }, 'Materials and hardware'), h('th', { class: 'n' }, t.cents ? formatMoney(t.cents, 'USD') : '\u2014')),
        ),
        h(
          'table',
          { class: 'list', style: 'margin-top:12px' },
          h('tr', {}, ...['Qty', 'Part', 'Length', 'Width', 'Thick', 'Material', 'Cabinets'].map((c, i) => h('th', { class: i === 0 ? 'n' : '' }, c))),
          ...rows.map((r) =>
            h(
              'tr',
              {},
              h('td', { class: 'n' }, String(r.qty)),
              h('td', {}, r.part),
              h('td', {}, r.length_in),
              h('td', {}, r.width_in),
              h('td', {}, r.thickness_in),
              h('td', {}, r.material),
              h('td', {}, r.cabinets),
            ),
          ),
        ),
        ...(cl.failed.length
          ? [h('p', { class: 'muted' }, `No parts for: ${cl.failed.map((f) => `${f.mark ?? ''} ${f.code} (${f.message})`).join('; ')}`)]
          : []),
      ),
    );
  }
  // priced lines beyond the cabinets: countertops, backsplash, then toe kick, end panels and crown
  const surfaceLines = () => extraLines(env.app.view);
  // cabinets (when the catalog has prices) plus any priced surfaces
  const subtotalCents = () =>
    (env.catalog.priced === false ? 0 : env.app.view.quote.totalCents) + surfaceLines().reduce((a, l) => a + (l.priced ? l.cents : 0), 0);
  const hasPrices = () => env.catalog.priced !== false || surfaceLines().some((l) => l.priced);
  const quoteSums = () => quoteTotals(subtotalCents(), env.app.quoteSettings);
  function grandTotal() {
    return hasPrices() ? formatMoney(quoteSums().totalCents, env.catalog.currency) : '\u2014';
  }
  // Quote settings: who it is for, markup, discount and tax in percent, notes (terms, validity). The totals on the quote and the status bar follow them.
  async function cmdQuoteSettings() {
    const q = env.app.quoteSettings,
      pct = (v) => String(v);
    const r = await askForm(
      'Quote settings',
      [
        { name: 'company', label: 'Your company', value: q.company, hint: 'On the cover and in the title block of every sheet' },
        { name: 'contact', label: 'Address, phone, email', value: q.contact },
        { name: 'customer', label: 'Prepared for', value: q.customer },
        { name: 'markup', label: 'Markup (%)', value: pct(q.markupPct), hint: 'Added to the subtotal' },
        { name: 'discount', label: 'Discount (%)', value: pct(q.discountPct), hint: 'Taken off after the markup' },
        { name: 'tax', label: 'Sales tax (%)', value: pct(q.taxPct), hint: 'On what is left after the discount' },
        { name: 'notes', label: 'Notes and terms', value: q.notes, hint: 'Shown at the foot of the quote and on the item list sheet' },
      ],
      { ok: 'Apply' },
    );
    if (!r) return;
    const n = (t, what) => {
      const v = Number(String(t).replace('%', '').trim() || 0);
      if (!Number.isFinite(v)) throw new Error(`${what} must be a number`);
      return v;
    };
    env.app.setQuote({
      company: r.company.trim(),
      contact: r.contact.trim(),
      customer: r.customer.trim(),
      markupPct: n(r.markup, 'Markup'),
      discountPct: n(r.discount, 'Discount'),
      taxPct: n(r.tax, 'Tax'),
      notes: r.notes.trim(),
    });
  }
  // the steps between the subtotal and the total, only when markup, discount or tax change it
  function quoteSumRows() {
    if (!hasPrices()) return [];
    const t = quoteSums(),
      q = env.app.quoteSettings,
      m = (c) => formatMoney(c, env.catalog.currency),
      row = (label, v) => h('tr', {}, h('td', { colspan: 5 }, label), h('td', { class: 'n' }, v));
    if (!t.changed) return [];
    return [
      row('Subtotal', m(t.subtotalCents)),
      ...(t.markupCents ? [row(`Markup ${q.markupPct}%`, m(t.markupCents))] : []),
      ...(t.discountCents ? [row(`Discount ${q.discountPct}%`, `\u2212${m(t.discountCents)}`)] : []),
      ...(t.taxCents ? [row(`Tax ${q.taxPct}%`, m(t.taxCents))] : []),
    ];
  }
  function cmdQuote() {
    const q = env.app.view.quote,
      cur = env.catalog.currency;
    const rows = q.lines.map((l) =>
      h(
        'tr',
        {},
        h('td', {}, l.sku),
        h('td', {}, l.name),
        h('td', {}, `${fmtIn(l.width)} x ${fmtIn(l.height)} x ${fmtIn(l.depth)}`),
        h('td', { class: 'n' }, String(l.qty)),
        h('td', { class: 'n' }, money(l.unitCents)),
        h('td', { class: 'n' }, money(l.totalCents)),
      ),
    );
    showInfo(
      'Quote',
      h(
        'div',
        {},
        ...(env.app.quoteSettings.company
          ? [h('p', {}, h('strong', {}, env.app.quoteSettings.company), env.app.quoteSettings.contact ? ` \u00b7 ${env.app.quoteSettings.contact}` : '')]
          : []),
        ...(env.app.quoteSettings.customer ? [h('p', {}, `Prepared for ${env.app.quoteSettings.customer}`)] : []),
        h(
          'table',
          { class: 'list' },
          h('tr', {}, ...['Code', 'Item', 'Size', 'Qty', 'Each', 'Total'].map((t, i) => h('th', { class: i > 2 ? 'n' : '' }, t))),
          ...rows,
          ...surfaceLines().map((l) =>
            h(
              'tr',
              {},
              h('td', {}, l.kind),
              h('td', { colspan: 2 }, l.label),
              h('td', { class: 'n' }, l.qty),
              h('td', { class: 'n' }, l.rate ? `${formatMoney(l.rate, 'USD')}/${l.unit}` : '\u2014'),
              h('td', { class: 'n' }, l.priced ? formatMoney(l.cents, 'USD') : '\u2014'),
            ),
          ),
          ...quoteSumRows(),
          h(
            'tr',
            {},
            h('th', { colspan: 5 }, env.catalog.priced === false ? 'Total (materials, surfaces and trim only, the catalog has no cabinet prices)' : 'Total'),
            h('th', { class: 'n' }, grandTotal()),
          ),
        ),
        ...(env.app.quoteSettings.notes ? [h('p', {}, env.app.quoteSettings.notes)] : []),
        h(
          'p',
          { class: 'muted' },
          env.catalog.priced === false
            ? `${env.catalog.vendor.name} ${env.catalog.revision} has no prices, so this is a list of items only.`
            : `Prices from ${env.catalog.vendor.name}, revision ${env.catalog.revision}, effective ${env.catalog.effective}.`,
        ),
      ),
    );
  }
  return {
    cmdTopSettings,
    cmdTrimSettings,
    cmdDesign,
    cmdSheets,
    closeSheets,
    readPhoto,
    cmdCalibratePhoto,
    cmdStraightenPhoto,
    calibClick,
    cmdTraceWalls,
    cmdPhotoSettings,
    cmdShopPrices,
    cmdCutList,
    surfaceLines,
    subtotalCents,
    hasPrices,
    quoteSums,
    grandTotal,
    cmdQuoteSettings,
    quoteSumRows,
    cmdQuote,
    toInches,
    toCents,
    dollars,
  };
}
