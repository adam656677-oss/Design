// Wall mesh generation. Walls are { start, end, thickness, height, baseElevation? } in inches (see openings.js).
// The wall is cut into a grid of boxes at every opening edge; boxes inside an opening are dropped, and only faces
// that border empty space are kept, so the result is closed and has no hidden interior faces.
import { validateOpenings } from '../core/openings.js';
const uniq = (a) => [...new Set(a.map((x) => Math.round(x * 1e6) / 1e6))].sort((p, q) => p - q);

export function buildWallMesh(wall, openings = [], { extendStart = 0, extendEnd = 0 } = {}) {
  const L = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
  if (!(L > 0)) throw new Error('Zero-length wall');
  if (!(wall.thickness > 0) || !(wall.height > 0)) throw new Error('Wall thickness and height must be positive');
  if (!(extendStart >= 0) || !(extendEnd >= 0)) throw new Error('Wall extensions must be zero or positive');
  const problems = validateOpenings(wall, openings);
  if (problems.length) throw new Error(problems.join('; '));
  const H = wall.height,
    t = wall.thickness,
    base = wall.baseElevation ?? 0;
  const dx = (wall.end.x - wall.start.x) / L,
    dy = (wall.end.y - wall.start.y) / L;
  const us = uniq([-extendStart, 0, L, L + extendEnd, ...openings.flatMap((o) => [o.offset, o.offset + o.width])]);
  const vs = uniq([0, H, ...openings.flatMap((o) => [o.sill, o.sill + o.height])]);
  const solid = (i, j) => {
    if (i < 0 || j < 0 || i >= us.length - 1 || j >= vs.length - 1) return false;
    const cu = (us[i] + us[i + 1]) / 2,
      cv = (vs[j] + vs[j + 1]) / 2;
    return !openings.some((o) => cu > o.offset && cu < o.offset + o.width && cv > o.sill && cv < o.sill + o.height);
  };
  const map = (u, w, v) => [wall.start.x + dx * u - dy * w, wall.start.y + dy * u + dx * w, base + v];
  const nmap = ([a, b, c]) => [dx * a - dy * b, dy * a + dx * b, c];
  const positions = [],
    normals = [],
    indices = [];
  const face = (corners, n) => {
    const s = positions.length / 3,
      wn = nmap(n);
    for (const [u, w, v] of corners) {
      positions.push(...map(u, w, v).map((x) => Math.round(x * 1e6) / 1e6));
      normals.push(...wn);
    }
    indices.push(s, s + 1, s + 2, s, s + 2, s + 3);
  };
  const w0 = -t / 2,
    w1 = t / 2;
  for (let i = 0; i < us.length - 1; i++)
    for (let j = 0; j < vs.length - 1; j++) {
      if (!solid(i, j)) continue;
      const [u0, u1, v0, v1] = [us[i], us[i + 1], vs[j], vs[j + 1]];
      face(
        [
          [u1, w1, v0],
          [u0, w1, v0],
          [u0, w1, v1],
          [u1, w1, v1],
        ],
        [0, 1, 0],
      );
      face(
        [
          [u0, w0, v0],
          [u1, w0, v0],
          [u1, w0, v1],
          [u0, w0, v1],
        ],
        [0, -1, 0],
      );
      if (!solid(i + 1, j))
        face(
          [
            [u1, w0, v0],
            [u1, w1, v0],
            [u1, w1, v1],
            [u1, w0, v1],
          ],
          [1, 0, 0],
        );
      if (!solid(i - 1, j))
        face(
          [
            [u0, w1, v0],
            [u0, w0, v0],
            [u0, w0, v1],
            [u0, w1, v1],
          ],
          [-1, 0, 0],
        );
      if (!solid(i, j + 1))
        face(
          [
            [u0, w0, v1],
            [u1, w0, v1],
            [u1, w1, v1],
            [u0, w1, v1],
          ],
          [0, 0, 1],
        );
      if (!solid(i, j - 1))
        face(
          [
            [u0, w1, v0],
            [u1, w1, v0],
            [u1, w0, v0],
            [u0, w0, v0],
          ],
          [0, 0, -1],
        );
    }
  return { positions, normals, indices };
}
export function meshVolume(m) {
  let v = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.positions.slice(3 * m.indices[t + k], 3 * m.indices[t + k] + 3));
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}
export function wallToGlbNode(wall, openings = [], { name, color = [0.9, 0.9, 0.88, 1], extras = {}, ...ext } = {}) {
  return {
    name: name ?? `Wall ${wall.id ?? ''}`.trim(),
    mesh: buildWallMesh(wall, openings, ext),
    color,
    extras: { kind: 'wall', id: wall.id ?? null, ...extras },
  };
}
