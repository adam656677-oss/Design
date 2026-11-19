// @ts-check
// The furniture library: every piece is a template that turns an overall size (inches) into parts of real sizes. Parts are boxes in the piece's own frame (x across the width, y from the front to the
// back, z up, the origin at the front left corner of the bottom), so a piece reads in the plan, the 3D view, the bill of materials, the cut list, IFC and GLB the same way as one you build yourself.
//
// THE SIZES ARE COMMON STARTING SIZES, NOT A STANDARD OR A SPECIFICATION: change width, depth and height to the piece you actually have. Everything is made of boxes: no round tops, no curved backs, no
// turned legs, no real upholstery shape. A piece made here is a stand-in for layout, clearance, takeoff and a rough picture, not a model of a particular maker's product.
// Pure: each generator is (p, add) where p has w, d, h (inches), panel (sheet thickness) and shelves, and add(name, kind, w, d, h, x, y, z, finish?) records one part.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const legs4 = (add, w, d, lh, s, ox, oy, fin) =>
  [
    [ox, oy],
    [w - ox - s, oy],
    [ox, d - oy - s],
    [w - ox - s, d - oy - s],
  ].forEach(([x, y], i) => add(`Leg ${i + 1}`, 'leg', s, s, lh, x, y, 0, fin));

// ---- the pieces that were here first, unchanged ----
function table(p, add, o = {}) {
  const { w, d, h } = p,
    top = o.top ?? 1,
    leg = o.leg ?? 2.5,
    over = o.over ?? 1.5,
    ap = Math.min(o.apron ?? 3.5, h / 3),
    apt = 0.75,
    lh = h - top;
  add('Top', 'top', w, d, top, 0, 0, lh);
  legs4(add, w, d, lh, leg, over, over);
  const iw = Math.max(0.5, w - 2 * over - 2 * leg),
    id = Math.max(0.5, d - 2 * over - 2 * leg);
  add('Front apron', 'board', iw, apt, ap, over + leg, over, lh - ap);
  add('Back apron', 'board', iw, apt, ap, over + leg, d - over - apt, lh - ap);
  add('Left apron', 'board', apt, id, ap, over, over + leg, lh - ap);
  add('Right apron', 'board', apt, id, ap, w - over - apt, over + leg, lh - ap);
}
function bookcase(p, add) {
  const { w, d, h } = p,
    t = p.panel,
    back = 0.25,
    kick = Math.min(3.5, h / 8),
    inner = w - 2 * t;
  add('Left side', 'panel', t, d, h, 0, 0, 0);
  add('Right side', 'panel', t, d, h, w - t, 0, 0);
  add('Bottom', 'panel', inner, d - back, t, t, 0, kick);
  add('Top', 'panel', inner, d - back, t, t, 0, h - t);
  const free = h - t - (kick + t),
    gap = free / (p.shelves + 1);
  for (let i = 1; i <= p.shelves; i++) add(`Shelf ${i}`, 'shelf', inner, d - back - 0.5, t, t, 0.5, kick + t + gap * i - t / 2);
  add('Back', 'panel', inner + 0.5, back, h - kick, t - 0.25, d - back, kick);
}
function desk(p, add) {
  const { w, d, h } = p,
    top = 1,
    side = p.panel,
    setIn = 1.5;
  add('Top', 'top', w, d, top, 0, 0, h - top);
  add('Left panel', 'panel', side, d - 2, h - top, setIn, 1, 0);
  add('Right panel', 'panel', side, d - 2, h - top, w - setIn - side, 1, 0);
  add('Modesty panel', 'panel', w - 2 * setIn - 2 * side, side, 12, setIn + side, d - 4, h - top - 12);
}
function bed(p, add, o = {}) {
  const { w, d, h } = p,
    post = 3,
    rail = 1.5,
    railH = 7.25,
    mw = w - 2 * post,
    ml = d - 2 * post,
    legH = o.legH ?? 10;
  add('Headboard', 'board', w, 1.5, h, 0, d - 1.5, 0);
  add('Footboard', 'board', w, 1.5, Math.min(h, 18), 0, 0, 0);
  add('Left rail', 'board', rail, ml, railH, 0.5, post, legH);
  add('Right rail', 'board', rail, ml, railH, w - 0.5 - rail, post, legH);
  add('Ledger left', 'board', 1.5, ml, 1.5, 0.5 + rail, post, legH);
  add('Ledger right', 'board', 1.5, ml, 1.5, w - 0.5 - rail - 1.5, post, legH);
  const slats = Math.ceil(ml / 3.5 / 2);
  for (let i = 0; i < slats; i++)
    add(`Slat ${i + 1}`, 'board', mw - 0.5, 3.5, 0.75, post + 0.25, post + (ml - 3.5) * (slats === 1 ? 0 : i / (slats - 1)), legH + railH - 2.25);
  if (o.mattress)
    add(
      'Mattress',
      'cushion',
      w - 2 * 1.5,
      d - 2 * 1.5 - 0,
      Math.min(o.mattress, Math.max(1, h - legH - railH + 2.25 - 0.01)),
      1.5,
      1.5,
      legH + railH - 1.5,
      'fabric-beige',
    );
}
function bench(p, add) {
  const { w, d, h } = p,
    seat = 1.5,
    leg = 2,
    lh = h - seat,
    over = 1;
  add('Seat', 'top', w, d, seat, 0, 0, lh);
  legs4(add, w, d, lh, leg, over, over);
  add('Stretcher', 'board', w - 2 * over - 2 * leg, 1.5, 3, over + leg, d / 2 - 0.75, Math.min(8, lh - 3));
}

// shelves that never span more than 32 in: a divider stands between segments of a wide case, so the piece does not fail its own sag check
function shelvesIn(add, { inner, t, x0, y, depth, z0, H, count, label }) {
  if (count <= 0) return;
  const segs = Math.max(1, Math.ceil(inner / 31.5 - 1e-9)),
    sw = (inner - (segs - 1) * t) / segs;
  for (let g = 1; g < segs; g++) add(`${label} divider ${g}`, 'panel', t, depth, H, x0 + g * sw + (g - 1) * t, y, z0);
  for (let g = 0; g < segs; g++)
    for (let i = 1; i <= count; i++) add(`${label} ${g * count + i}`, 'shelf', sw, depth, t, x0 + g * (sw + t), y, z0 + (H * i) / (count + 1));
}

// ---- cabinets with drawers or doors ----
// opts: rows x cols of fronts, front name, kick (toe space), H (carcass height; the rest of h is added by the caller), rod (a hanging rod for a wardrobe), shelves inside
function casegoods(p, add, o = {}) {
  const { w, d } = p,
    h = o.H ?? p.h,
    t = p.panel,
    kick = o.kick ?? 3,
    rows = Math.max(1, o.rows ?? 1),
    cols = Math.max(1, o.cols ?? 1),
    fT = 0.75,
    name = o.front ?? (rows > 1 ? 'Drawer front' : 'Door'),
    inner = w - 2 * t,
    bd = d - fT;
  add('Left side', 'panel', t, bd, h, 0, fT, 0);
  add('Right side', 'panel', t, bd, h, w - t, fT, 0);
  add('Top', 'top', w, d, 1, 0, 0, h - 1);
  add('Bottom', 'panel', inner, bd, t, t, fT, kick);
  add('Back', 'panel', inner, 0.25, h - kick - 1, t, d - 0.25, kick);
  const fh = (h - kick - 1 - (rows - 1) * 0.125) / rows,
    fw = (inner - (cols - 1) * 0.125) / cols;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      add(rows * cols > 1 ? `${name} ${r * cols + c + 1}` : name, 'panel', fw, fT, fh, t + c * (fw + 0.125), 0, kick + r * (fh + 0.125));
  shelvesIn(add, { inner, t, x0: t, y: fT + 0.25, depth: bd - 0.5, z0: kick, H: h - kick - 1, count: o.shelves ?? 0, label: 'Shelf' });
  if (o.rod) add('Hanging rod', 'board', inner, 1, 1, t, d / 2, h - 6);
  if (o.legs) {
    add('Plinth front', 'board', inner, 0.75, kick, t, 1, 0);
    add('Plinth back', 'board', inner, 0.75, kick, t, d - 1.75, 0);
  }
}

// ---- seating ----
// a chair or stool: seatH is the top of the seat; a back goes up to the full height unless back is false
function chair(p, add, o = {}) {
  const { w, d, h } = p,
    seatH = o.seatH ?? 18,
    st = 1.5,
    leg = o.leg ?? 1.75,
    sz = clamp(leg, 0.75, Math.min(w, d) / 4);
  add('Seat', 'top', w, d, st, 0, 0, seatH - st);
  add('Front leg 1', 'leg', sz, sz, seatH - st, 0.5, 0.5, 0);
  add('Front leg 2', 'leg', sz, sz, seatH - st, w - 0.5 - sz, 0.5, 0);
  const rear = o.back === false ? seatH - st : h - 0;
  add('Rear leg 1', 'leg', sz, sz, rear, 0.5, d - 0.5 - sz, 0);
  add('Rear leg 2', 'leg', sz, sz, rear, w - 0.5 - sz, d - 0.5 - sz, 0);
  if (o.back === false) {
    const rh = Math.min(1.5, seatH / 6),
      rz = Math.min(o.rail ?? seatH * 0.4, seatH - st - rh);
    add('Foot rail front', 'board', w - 1 - 2 * sz, 0.75, rh, 0.5 + sz, 0.5, rz);
    add('Foot rail back', 'board', w - 1 - 2 * sz, 0.75, rh, 0.5 + sz, d - 1.25, rz);
    return;
  }
  const bw = w - 1 - 2 * sz,
    top = h - 0;
  add('Back top rail', 'board', bw, 0.75, 3, 0.5 + sz, d - 0.5 - 0.75, top - 3);
  add('Back middle rail', 'board', bw, 0.75, 2, 0.5 + sz, d - 0.5 - 0.75, seatH + (top - seatH) * 0.35);
  add('Side stretcher', 'board', 0.75, d - 1 - 2 * sz, 1.25, 0.5 + (sz - 0.75) / 2, 0.5 + sz, Math.min(seatH * 0.35, seatH - st - 1.25));
  if (o.arms) {
    const ah = seatH + 7;
    add('Left arm', 'board', 2, d - 1, 1.25, -0 + 0, 0.5, ah - 1.25 > seatH ? ah - 1.25 : seatH);
    add('Right arm', 'board', 2, d - 1, 1.25, w - 2, 0.5, ah - 1.25 > seatH ? ah - 1.25 : seatH);
  }
}
// a sofa, loveseat or armchair: frame, arms, back and loose cushions
function upholstered(p, add, o = {}) {
  const { w, d, h } = p,
    seats = Math.max(1, o.seats ?? 1),
    armW = o.armW ?? 6,
    legH = 3,
    seatH = Math.min(o.seatH ?? 18, h * 0.6),
    cushT = 5,
    backD = o.backD ?? 6,
    armTop = Math.min(h - 3, seatH + 7);
  legs4(add, w, d, legH, 2.5, 1, 1, 'walnut');
  add('Seat frame', 'cushion', w - 2 * armW, d - backD, Math.max(1, seatH - cushT - legH), armW, 0, legH);
  add('Left arm', 'cushion', armW, d, armTop - legH, 0, 0, legH);
  add('Right arm', 'cushion', armW, d, armTop - legH, w - armW, 0, legH);
  add('Back', 'cushion', w - 2 * armW, backD, h - legH, armW, d - backD, legH);
  const cw = (w - 2 * armW) / seats;
  for (let i = 0; i < seats; i++) add(`Seat cushion ${i + 1}`, 'cushion', cw, d - backD, cushT, armW + i * cw, 0, seatH - cushT);
  for (let i = 0; i < seats; i++) add(`Back cushion ${i + 1}`, 'cushion', cw, 4, Math.max(2, h - seatH - 2), armW + i * cw, d - backD - 4, seatH);
}
function ottoman(p, add) {
  const { w, d, h } = p;
  legs4(add, w, d, 3, 2, 1, 1, 'walnut');
  add('Base', 'cushion', w, d, h - 3 - 4, 0, 0, 3);
  add('Cushion', 'cushion', w - 1, d - 1, 4, 0.5, 0.5, h - 4);
}
function officeChair(p, add) {
  const { w, d, h } = p,
    base = Math.min(w, d);
  add('Column', 'leg', 3, 3, 14, w / 2 - 1.5, d / 2 - 1.5, 2);
  add('Base arm 1', 'leg', base, 2, 2, w / 2 - base / 2, d / 2 - 1, 0, 'black');
  add('Base arm 2', 'leg', 2, base, 2, w / 2 - 1, d / 2 - base / 2, 0, 'black');
  add('Seat', 'cushion', w - 4, d - 4, 4, 2, 2, 16, 'fabric-gray');
  add('Back', 'cushion', w - 6, 3, h - 20 - 0, 3, d - 5, 20, 'fabric-gray');
  add('Left arm', 'board', 2, d - 8, 1.5, 0, 3, 23, 'black');
  add('Right arm', 'board', 2, d - 8, 1.5, w - 2, 3, 23, 'black');
}

// ---- tables and desks ----
function lDesk(p, add) {
  const { w, d, h } = p,
    top = 1,
    dep = 30,
    side = p.panel;
  add('Main top', 'top', w, dep, top, 0, 0, h - top);
  add('Return top', 'top', dep, d - dep, top, w - dep, dep, h - top);
  add('Left panel', 'panel', side, dep - 2, h - top, 1.5, 1, 0);
  add('Corner panel', 'panel', side, dep - 2, h - top, w - dep + 1.5, 1, 0);
  add('Return end panel', 'panel', dep - 3, side, h - top, w - dep + 1.5, d - 1.5 - side, 0);
}
function picnicTable(p, add) {
  const { w, d, h } = p,
    bw = Math.min(10, d / 5),
    tw = Math.max(18, d - 2 * bw - 12),
    tx = (d - tw) / 2,
    bz = Math.min(17, h - 3),
    tt = 1.5,
    planks = 3,
    pw = tw / planks;
  for (let i = 0; i < planks; i++) add(`Table board ${i + 1}`, 'board', w, pw - 0.25, tt, 0, tx + i * pw, h - tt);
  add('Front bench', 'board', w, bw, tt, 0, 0, bz);
  add('Back bench', 'board', w, bw, tt, 0, d - bw, bz);
  [4, w - 7.5].forEach((x, i) => add(`Table leg ${i + 1}`, 'leg', 3.5, tw - 2, h - tt, x, tx + 1, 0));
  [4, w - 7.5].forEach((x, i) => add(`Bench leg ${i + 1}`, 'leg', 3.5, d, bz, x, 0, 0));
}
function chaise(p, add) {
  const { w, d, h } = p,
    legH = 8,
    rail = 3.5,
    n = Math.max(3, Math.round((d - 14) / 4)),
    backH = h - legH - 1;
  legs4(add, w, d, legH, 2.5, 0.5, 0.5);
  add('Left rail', 'board', 1.5, d, rail, 0, 0, legH);
  add('Right rail', 'board', 1.5, d, rail, w - 1.5, 0, legH);
  for (let i = 0; i < n; i++) add(`Slat ${i + 1}`, 'board', w - 3, 3, 0.75, 1.5, 0.25 + (d - 14 - 3.5) * (n === 1 ? 0 : i / (n - 1)), legH + rail - 0.75);
  add('Back support', 'board', w - 3, 14, backH - rail, 1.5, d - 14, legH + rail);
  add(
    'Back cushion',
    'cushion',
    w - 3,
    4,
    0.01 + Math.max(1, h - legH - rail - 0.01 - (backH - rail) + (backH - rail)) - 0,
    1.5,
    d - 14,
    legH + rail,
    'fabric-beige',
  );
}

// ---- kitchen, bath and appliances ----
function appliance(p, add, kind) {
  const { w, d, h } = p;
  if (kind === 'fridge') {
    const ft = Math.min(34, h * 0.4);
    add('Body', 'fixture', w, d - 1, h, 0, 1, 0, 'stainless');
    add('Freezer door', 'fixture', w - 0.5, 1, ft, 0.25, 0, 1, 'stainless');
    add('Fridge door', 'fixture', w - 0.5, 1, h - ft - 2, 0.25, 0, ft + 1.5, 'stainless');
    add('Freezer handle', 'fixture', 1, 1, Math.min(16, ft * 0.6), w - 3, 0, 1 + ft * 0.2, 'black');
    add('Fridge handle', 'fixture', 1, 1, Math.min(28, (h - ft) * 0.6), w - 3, 0, ft + 1.5 + (h - ft) * 0.2, 'black');
  } else if (kind === 'range') {
    add('Body', 'fixture', w, d - 1, h - 1.5, 0, 1, 0, 'stainless');
    add('Cooktop', 'fixture', w, d, 1, 0, 0, h - 1.5, 'black');
    const bw = Math.min(8, w / 3.2),
      bd = Math.min(8, d / 3.2);
    [
      [0.2, 0.2],
      [0.8, 0.2],
      [0.2, 0.8],
      [0.8, 0.8],
    ].forEach(([fx, fy], i) => add(`Burner ${i + 1}`, 'fixture', bw, bd, 0.5, (w - bw) * fx, (d - bd) * fy, h - 0.5, 'black'));
    add('Oven door', 'fixture', w - 2, 1, (h - 1) * 0.6, 1, 0, 3, 'stainless');
    add('Oven handle', 'fixture', w - 6, 1, 1, 3, 0, (h - 1) * 0.6, 'black');
  } else if (kind === 'dishwasher') {
    add('Body', 'fixture', w, d - 1, h, 0, 1, 0, 'stainless');
    add('Door', 'fixture', w, 1, h - 5, 0, 0, 0, 'stainless');
    add('Control strip', 'fixture', w, 1, 4, 0, 0, h - 4, 'black');
    add('Handle', 'fixture', w - 6, 1, 1, 3, -0 + 0, h - 8, 'black');
  } else {
    // washer or dryer
    add('Body', 'fixture', w, d - 1, h, 0, 1, 0, 'white');
    add('Control panel', 'fixture', w, 1, 5, 0, 0, h - 5, 'gray');
    const dia = Math.min(w - 6, h * 0.5);
    add('Door', 'fixture', dia, 1, dia, (w - dia) / 2, 0, (h - 5 - dia) / 2, 'stainless');
    add('Door glass', 'fixture', dia * 0.6, 1, dia * 0.6, (w - dia * 0.6) / 2, -0 + 0, (h - 5 - dia * 0.6) / 2 + 0.0, 'mirror');
  }
}
function bathtub(p, add) {
  const { w, d, h } = p,
    wall = 2,
    base = 4;
  add('Base', 'fixture', w, d, base, 0, 0, 0, 'porcelain');
  add('Front side', 'fixture', w, wall, h - base, 0, 0, base, 'porcelain');
  add('Back side', 'fixture', w, wall, h - base, 0, d - wall, base, 'porcelain');
  add('Left end', 'fixture', wall, d - 2 * wall, h - base, 0, wall, base, 'porcelain');
  add('Right end', 'fixture', wall, d - 2 * wall, h - base, w - wall, wall, base, 'porcelain');
}
function toilet(p, add) {
  const { w, d, h } = p,
    tank = Math.min(8, d * 0.3),
    sh = Math.min(16.5, h * 0.55);
  add('Tank', 'fixture', w, tank, h - sh, 0, d - tank, sh, 'porcelain');
  add('Bowl', 'fixture', w - 1, d - tank + 2, sh - 2.5, 0.5, 0, 2.5 - 2.5 + 0, 'porcelain');
  add('Seat', 'fixture', w - 1.5, d - tank - 1, 1.5, 0.75, 0, sh - 1.5 + 0.01, 'white');
  add('Base', 'fixture', w * 0.6, d * 0.6, 2.5, w * 0.2, d * 0.15, 0, 'porcelain');
}
function vanity(p, add) {
  const { w, d, h } = p,
    split = 4;
  casegoods({ ...p, h: h - split }, add, { H: h - split, rows: 1, cols: Math.max(1, Math.round(w / 18)), front: 'Door', kick: 3.5 });
  add('Backsplash', 'top', w, 1, split, 0, d - 1, h - split);
}
function showerBase(p, add) {
  const { w, d, h } = p,
    rim = Math.min(1.5, d / 8),
    rh = h - Math.min(2, h / 2);
  add('Pan', 'fixture', w, d, h - rh + (rh - 0), 0, 0, 0, 'porcelain');
  add('Rim front', 'fixture', w, rim, rh, 0, 0, h - rh, 'porcelain');
  add('Rim back', 'fixture', w, rim, rh, 0, d - rim, h - rh, 'porcelain');
  add('Rim left', 'fixture', rim, d - 2 * rim, rh, 0, rim, h - rh, 'porcelain');
  add('Rim right', 'fixture', rim, d - 2 * rim, rh, w - rim, rim, h - rh, 'porcelain');
}

// ---- other ----
function mirror(p, add) {
  const { w, d, h } = p,
    f = 2.5,
    fd = Math.min(2, d),
    y = (d - fd) / 2;
  add('Frame bottom', 'board', w, fd, f, 0, y, 3);
  add('Frame top', 'board', w, fd, f, 0, y, h - f);
  add('Frame left', 'board', f, fd, h - 3 - 2 * f, 0, y, 3 + f);
  add('Frame right', 'board', f, fd, h - 3 - 2 * f, w - f, y, 3 + f);
  add('Mirror', 'board', w - 2 * f, 0.25, h - 3 - 2 * f, f, d / 2, 3 + f, 'mirror');
  add('Foot 1', 'leg', 2, d, 3, 1, 0, 0);
  add('Foot 2', 'leg', 2, d, 3, w - 3, 0, 0);
}
function floorLamp(p, add) {
  const { w, d, h } = p,
    shade = Math.min(w, d),
    sh = Math.min(10, h / 5);
  add('Base', 'fixture', w * 0.8, d * 0.8, 1.5, w * 0.1, d * 0.1, 0, 'black');
  add('Pole', 'leg', 1, 1, h - sh - 1.5, w / 2 - 0.5, d / 2 - 0.5, 1.5, 'black');
  add('Shade', 'fixture', shade, shade, sh, (w - shade) / 2, (d - shade) / 2, h - sh, 'fabric-beige');
  add('Collar', 'fixture', 2, 2, 1, w / 2 - 1, d / 2 - 1, h - sh - 1, 'black');
}
function hallTree(p, add) {
  const { w, d, h } = p,
    bh = Math.min(18, h / 4);
  add('Back panel', 'panel', w, 1.5, h, 0, d - 1.5, 0);
  add('Bench seat', 'top', w, d - 1.5, 1.5, 0, 0, bh - 1.5);
  add('Bench side left', 'panel', p.panel, d - 1.5, bh - 1.5, 0, 0, 0);
  add('Bench side right', 'panel', p.panel, d - 1.5, bh - 1.5, w - p.panel, 0, 0);
  add('Hook rail', 'board', w - 4, 1, 3, 2, d - 2.5, h - 12);
}
function piano(p, add) {
  const { w, d, h } = p,
    kd = Math.min(8, d / 3);
  add('Lower cabinet', 'panel', w, d - kd, h * 0.38, 0, kd, 0, 'black');
  add('Key bed', 'board', w, kd, 3, 0, 0, h * 0.38 - 3, 'black');
  add('Keys', 'board', w - 4, kd - 1, 1, 2, 0, h * 0.38, 'white');
  add('Upper case', 'panel', w, d - kd - 2, h - h * 0.38, 0, kd + 2, h * 0.38, 'black');
  add('Music desk', 'board', w - 12, 1, 6, 6, kd + 1, h * 0.38 + 3, 'black');
  add('Pedal board', 'board', 10, 4, 1, w / 2 - 5, 0, 0, 'black');
}
function filing(p, add) {
  casegoods(p, add, { rows: 2, front: 'Drawer front', kick: 1 });
}

// ---- the library ----
// cat: the group the piece is listed under; finish: the starting finish; usual: when to note a height outside the usual (lo, hi are the trigger limits, text what the note says); note: one fixed starting-value note
const F = (cat, label, w, d, h, gen, extra = {}) => ({ cat, label, w, d, h, gen, ...extra });
export const LIBRARY = {
  // Living room
  sofa: F('Living room', 'Sofa (3 seat)', 84, 38, 34, (p, a) => upholstered(p, a, { seats: 3 }), {
    finish: 'fabric-gray',
    usual: { lo: 28, hi: 40, noun: 'sofa', text: '30 to 38 in' },
  }),
  loveseat: F('Living room', 'Loveseat (2 seat)', 60, 36, 34, (p, a) => upholstered(p, a, { seats: 2 }), { finish: 'fabric-gray' }),
  armchair: F('Living room', 'Armchair', 36, 36, 34, (p, a) => upholstered(p, a, { seats: 1 }), { finish: 'fabric-blue' }),
  ottoman: F('Living room', 'Ottoman', 24, 24, 17, ottoman, { finish: 'fabric-beige' }),
  coffeeTable: F('Living room', 'Coffee table', 48, 24, 17, (p, a) => table(p, a, { leg: 2, over: 1, apron: 3 }), {
    finish: 'walnut',
    usual: { lo: 14, hi: 20, noun: 'coffee table', text: '15 to 19 in' },
  }),
  sideTable: F('Living room', 'Side table', 22, 22, 24, (p, a) => table(p, a, { leg: 1.75, over: 1, apron: 3 }), { finish: 'walnut' }),
  consoleTable: F('Living room', 'Console table', 48, 14, 30, (p, a) => table(p, a, { leg: 2, over: 1.5, apron: 3 }), { finish: 'walnut' }),
  tvStand: F('Living room', 'TV stand', 60, 18, 24, (p, a) => casegoods(p, a, { rows: 1, cols: 2, front: 'Door', kick: 3, shelves: 1 }), {
    finish: 'walnut',
    note: 'Check the TV stand is wide enough for the screen: a 55 in screen is about 48 in wide.',
  }),
  // Dining
  table: F('Dining', 'Table', 60, 36, 30, table, { usual: { lo: 26, hi: 32, noun: 'table', text: '28 to 31 in' } }),
  diningChair: F('Dining', 'Dining chair', 18, 20, 36, (p, a) => chair(p, a, { seatH: 18 }), {
    usual: { lo: 33, hi: 40, noun: 'chair back', text: '34 to 38 in' },
  }),
  barStool: F('Dining', 'Bar stool', 16, 16, 30, (p, a) => chair(p, a, { seatH: p.h, back: false }), {
    usual: { lo: 28, hi: 32, noun: 'seat', text: '29 to 31 in (bar height 40 to 42 in)' },
  }),
  counterStool: F('Dining', 'Counter stool', 16, 16, 25, (p, a) => chair(p, a, { seatH: p.h, back: false }), {
    usual: { lo: 23, hi: 27, noun: 'seat', text: '24 to 26 in (counter height 36 in)' },
  }),
  sideboard: F('Dining', 'Sideboard', 60, 18, 34, (p, a) => casegoods(p, a, { rows: 1, cols: 3, front: 'Door', kick: 3, shelves: 1 }), { finish: 'walnut' }),
  chinaCabinet: F(
    'Dining',
    'China cabinet',
    40,
    16,
    78,
    (p, a) => {
      const lh = Math.round(p.h * 0.42),
        t = p.panel;
      casegoods(p, a, { H: lh, rows: 1, cols: 2, front: 'Lower door', kick: 3 });
      const hh = p.h - lh,
        hd = p.d - 4,
        inner = p.w - 2 * t;
      a('Hutch left', 'panel', t, hd, hh, 0, 4, lh);
      a('Hutch right', 'panel', t, hd, hh, p.w - t, 4, lh);
      a('Hutch top', 'panel', inner, hd, t, t, 4, p.h - t);
      a('Hutch back', 'panel', inner, 0.25, hh - t, t, p.d - 0.25, lh);
      shelvesIn(a, { inner, t, x0: t, y: 4.25, depth: hd - 0.5, z0: lh, H: hh - t, count: 2, label: 'Hutch shelf' });
      a('Hutch door 1', 'panel', inner / 2 - 0.0625, 0.75, hh - t - 1, t, 3.25, lh + 0.5);
      a('Hutch door 2', 'panel', inner / 2 - 0.0625, 0.75, hh - t - 1, t + inner / 2 + 0.0625, 3.25, lh + 0.5);
    },
    { finish: 'cherry' },
  ),
  // Bedroom
  bedTwin: F('Bedroom', 'Bed, twin', 41, 80, 40, bed, { note: 'A twin mattress is about 38 x 75 in.' }),
  bedFull: F('Bedroom', 'Bed, full', 56, 80, 40, bed, { note: 'A full mattress is about 53 x 75 in.' }),
  bed: F('Bedroom', 'Bed, queen', 62, 82, 40, bed, { note: 'A queen mattress is about 60 x 80 in.' }),
  bedKing: F('Bedroom', 'Bed, king', 78, 82, 40, bed, { note: 'A king mattress is about 76 x 80 in.' }),
  nightstand: F('Bedroom', 'Nightstand', 24, 16, 26, (p, a) => casegoods(p, a, { rows: 2, front: 'Drawer front', kick: 3 }), { finish: 'walnut' }),
  dresser: F('Bedroom', 'Dresser', 60, 18, 34, (p, a) => casegoods(p, a, { rows: 3, cols: 2, front: 'Drawer front', kick: 3 }), { finish: 'walnut' }),
  chest: F('Bedroom', 'Chest of drawers', 32, 18, 48, (p, a) => casegoods(p, a, { rows: 5, front: 'Drawer front', kick: 3 }), {
    finish: 'walnut',
    note: 'A tall chest should be anchored to the wall so it cannot tip over when drawers are open.',
  }),
  wardrobe: F('Bedroom', 'Wardrobe', 40, 24, 78, (p, a) => casegoods(p, a, { rows: 1, cols: 2, front: 'Door', kick: 3, rod: true }), { finish: 'birch' }),
  vanityTable: F('Bedroom', 'Dressing table', 42, 18, 30, (p, a) => table(p, a, { leg: 2, over: 1, apron: 4 }), { finish: 'white' }),
  // Office
  desk: F('Office', 'Desk', 60, 30, 30, desk, { finish: 'birch', usual: { lo: 27, hi: 31, noun: 'desk', text: '28 to 30 in' } }),
  lDesk: F('Office', 'Desk, L-shaped', 66, 66, 30, lDesk, { finish: 'birch', usual: { lo: 27, hi: 31, noun: 'desk', text: '28 to 30 in' } }),
  officeChair: F('Office', 'Office chair', 26, 26, 38, officeChair, { finish: 'black' }),
  filingCabinet: F('Office', 'Filing cabinet (2 drawer)', 15, 25, 28, filing, { finish: 'gray' }),
  bookcase: F('Office', 'Bookcase', 30, 12, 72, bookcase, { finish: 'birch' }),
  // Kitchen and laundry
  island: F('Kitchen and laundry', 'Kitchen island', 48, 30, 36, (p, a) => casegoods(p, a, { rows: 1, cols: 3, front: 'Door', kick: 4, shelves: 0 }), {
    finish: 'white',
    note: 'Leave about 42 in of clear floor around an island where one cook works and 48 in for two (a common starting rule).',
  }),
  refrigerator: F('Kitchen and laundry', 'Refrigerator', 36, 30, 70, (p, a) => appliance(p, a, 'fridge'), {
    finish: 'stainless',
    note: 'Leave about 1 in at the sides and top for air and the door swing; read the maker sheet for the real size.',
  }),
  range: F('Kitchen and laundry', 'Range (30 in)', 30, 26, 36, (p, a) => appliance(p, a, 'range'), {
    finish: 'stainless',
    note: 'A range needs a hood or vent and a clearance to combustible surfaces: follow the maker sheet and your code.',
  }),
  dishwasher: F('Kitchen and laundry', 'Dishwasher', 24, 24, 34, (p, a) => appliance(p, a, 'dishwasher'), { finish: 'stainless' }),
  washer: F('Kitchen and laundry', 'Washer', 27, 27, 39, (p, a) => appliance(p, a, 'washer'), { finish: 'white' }),
  dryer: F('Kitchen and laundry', 'Dryer', 27, 29, 39, (p, a) => appliance(p, a, 'dryer'), {
    finish: 'white',
    note: 'A dryer needs a vent to the outdoors and room behind it for the duct.',
  }),
  // Bath
  bathtub: F('Bath', 'Bathtub', 60, 30, 20, bathtub, { finish: 'porcelain' }),
  toilet: F('Bath', 'Toilet', 15, 28, 30, toilet, {
    finish: 'porcelain',
    note: 'A common starting rule: 15 in from the center line to a side wall or tub and 21 in clear in front (check your code).',
  }),
  bathVanity: F('Bath', 'Vanity with backsplash', 30, 21, 36, vanity, { finish: 'white' }),
  showerBase: F('Bath', 'Shower base', 36, 36, 4, showerBase, { finish: 'porcelain' }),
  // Outdoor
  picnicTable: F('Outdoor', 'Picnic table', 72, 60, 30, picnicTable, { finish: 'oak' }),
  patioChair: F('Outdoor', 'Patio chair', 24, 26, 34, (p, a) => chair(p, a, { seatH: 17, arms: true, leg: 2 }), { finish: 'oak' }),
  chaise: F('Outdoor', 'Chaise lounge', 26, 76, 30, chaise, { finish: 'oak' }),
  // Other
  hallTree: F('Other', 'Hall tree with bench', 30, 14, 72, hallTree, { finish: 'oak' }),
  floorLamp: F('Other', 'Floor lamp', 14, 14, 62, floorLamp, { finish: 'black' }),
  floorMirror: F('Other', 'Floor mirror', 24, 12, 66, mirror, { finish: 'oak' }),
  piano: F('Other', 'Upright piano', 58, 26, 48, piano, { finish: 'black' }),
  bench: F('Other', 'Bench', 48, 15, 18, bench, { usual: { lo: 15, hi: 20, noun: 'seat', text: '16 to 19 in' } }),
};
export const CATEGORIES = [...new Set(Object.values(LIBRARY).map((x) => x.cat))];
