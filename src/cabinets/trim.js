// @ts-check
// End panels, toe kick and crown molding for one straight cabinet run. Inches, positions along x.
export const TRIM_DEFAULTS = {
  tolerance: 0.01,
  panelThickness: 0.75,
  toeSetback: 3,
  crownProjection: 2.75,
  crownWaste: 1.1,
  sizes: { base: { height: 34.5, depth: 24 }, wall: { height: 30, depth: 12 }, tall: { height: 84, depth: 24 } },
};
const r16 = (x) => Math.round(x * 16) / 16;

// Splits cabinets into contiguous groups; a group end is exposed unless it sits on a wall.
export function groupRun(cabinets, run = {}, o = {}) {
  const s = { ...TRIM_DEFAULTS, ...o };
  const list = cabinets.map((c) => ({
    ...c,
    height: c.height ?? s.sizes[c.type]?.height,
    depth: c.depth ?? s.sizes[c.type]?.depth,
  }));
  for (const c of list) {
    if (!s.sizes[c.type]) throw new Error(`Unknown cabinet type: ${c.type}`);
    if (!(c.width > 0)) throw new Error('Cabinet width must be positive');
  }
  list.sort((a, b) => a.x - b.x);
  for (let i = 1; i < list.length; i++) if (list[i].x < list[i - 1].x + list[i - 1].width - s.tolerance) throw new Error('Cabinets overlap');
  const groups = [];
  for (const c of list) {
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    if (g && Math.abs(c.x - (last.x + last.width)) <= s.tolerance && c.type === last.type) g.push(c);
    else groups.push([c]);
  }
  return groups.map((cabs) => {
    const first = cabs[0],
      last = cabs[cabs.length - 1];
    const start = first.x,
      end = last.x + last.width;
    const onWallL = run.startWall !== undefined && Math.abs(start - run.startWall) <= s.tolerance;
    const onWallR = run.endWall !== undefined && Math.abs(end - run.endWall) <= s.tolerance;
    return { type: first.type, cabinets: cabs, start, end, width: r16(end - start), leftExposed: !onWallL, rightExposed: !onWallR };
  });
}

export function endPanels(cabinets, run = {}, o = {}) {
  const s = { ...TRIM_DEFAULTS, ...o };
  const out = [];
  for (const g of groupRun(cabinets, run, s)) {
    const make = (side, c) =>
      out.push({
        name: 'End panel',
        side,
        cabinetId: c.id,
        length: r16(c.height),
        width: r16(c.depth),
        thickness: s.panelThickness,
        qty: 1,
        material: 'plywood',
        grain: 'length',
      });
    if (g.leftExposed) make('left', g.cabinets[0]);
    if (g.rightExposed) make('right', g.cabinets[g.cabinets.length - 1]);
  }
  return out;
}

// One toe kick board per contiguous base/tall group, plus a return at each exposed end.
export function toeKicks(cabinets, run = {}, o = {}) {
  const s = { ...TRIM_DEFAULTS, ...o };
  return groupRun(cabinets, run, s)
    .filter((g) => g.type !== 'wall')
    .map((g) => {
      const returns = (g.leftExposed ? 1 : 0) + (g.rightExposed ? 1 : 0);
      return { start: g.start, front: g.width, returns, returnLength: r16(s.toeSetback), totalLength: r16(g.width + returns * s.toeSetback) };
    });
}

// Crown on wall cabinets: front length plus a return at each exposed end; waste factor applied.
export function crownMolding(cabinets, run = {}, o = {}) {
  const s = { ...TRIM_DEFAULTS, ...o };
  const pieces = groupRun(cabinets, run, s)
    .filter((g) => g.type === 'wall')
    .map((g) => {
      const returns = (g.leftExposed ? 1 : 0) + (g.rightExposed ? 1 : 0);
      return { start: g.start, front: g.width, returns, totalLength: r16(g.width + returns * s.crownProjection) };
    });
  const total = pieces.reduce((a, p) => a + p.totalLength, 0);
  return { pieces, totalLength: r16(total), orderLength: r16(total * s.crownWaste) };
}
