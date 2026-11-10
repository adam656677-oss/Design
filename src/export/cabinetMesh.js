// Cabinet boxes placed along linked runs (see link.js and run.js).
// Item sizes (u, width, depth, bottom, top) are inches; run.link.origin is the plan position in feet of the run's
// finished-face start; run.link.dir is the unit direction along the wall. Cabinets stand to the left of that direction,
// which is the room side for runs built by createRunsForRoom. Output positions are inches.
const COLORS = { base: [0.72, 0.58, 0.42, 1], wall: [0.8, 0.68, 0.52, 1], tall: [0.66, 0.52, 0.38, 1], corner: [0.7, 0.55, 0.4, 1], vanity: [0.7, 0.6, 0.5, 1], filler: [0.6, 0.6, 0.6, 1], panel: [0.6, 0.6, 0.6, 1] };

const FACES = (x0, x1, y0, y1, z0, z1) => [
  [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]], [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [-1, 0, 0]],
  [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [0, 1, 0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]],
  [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]], [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [0, 0, -1]],
];

export function buildCabinetMesh(item, run, { elevation = 0 } = {}) {
  const link = run?.link;
  if (!link?.origin || !link?.dir) throw new Error(`Run ${run?.id ?? '?'} has no plan link (create runs with createRunsForRoom)`);
  const { origin, dir } = link;
  if (Math.abs(Math.hypot(dir.x, dir.y) - 1) > 1e-6) throw new Error(`Run ${run.id}: link.dir must be a unit vector`);
  const { u, width, depth, bottom, top } = item;
  if (!Number.isFinite(u) || !(width > 0) || !(depth > 0) || !(bottom >= 0) || !(top > bottom)) throw new Error(`Cabinet ${item.id ?? '?'}: invalid size or position`);
  const ox = origin.x * 12, oy = origin.y * 12, z0 = elevation * 12;
  const map = (a, w, v) => [ox + dir.x * a - dir.y * w, oy + dir.y * a + dir.x * w, z0 + v].map((x) => Math.round(x * 1e6) / 1e6);
  const nmap = ([a, b, c]) => [dir.x * a - dir.y * b, dir.y * a + dir.x * b, c];
  const positions = [], normals = [], indices = [];
  FACES(u, u + width, 0, depth, bottom, top).forEach((f, i) => {
    for (let k = 0; k < 4; k++) { positions.push(...map(...f[k])); normals.push(...nmap(f[4])); }
    indices.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3);
  });
  return { positions, normals, indices };
}

export function buildCabinetNodes(run, { elevation = 0 } = {}) {
  return (run.items ?? []).map((item) => ({
    itemId: item.id,
    name: `${item.snapshot?.name ?? item.sku} ${item.id}`,
    mesh: buildCabinetMesh(item, run, { elevation }),
    color: COLORS[item.type] ?? [0.7, 0.7, 0.7, 1],
    extras: { sku: item.sku, type: item.type, runId: run.id, wallId: run.wallId ?? null, name: item.snapshot?.name ?? null,
      widthIn: item.width, heightIn: item.top - item.bottom, depthIn: item.depth, priceCents: item.priceCents ?? null },
  }));
}
