export const wallLength = (w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);

export function wallFootprint(w) {
  const L = wallLength(w);
  if (L === 0) throw new Error("Zero-length wall");
  const nx = -(w.end.y - w.start.y) / L * (w.thickness / 2);
  const ny = (w.end.x - w.start.x) / L * (w.thickness / 2);
  return [
    { x: w.start.x + nx, y: w.start.y + ny }, { x: w.end.x + nx, y: w.end.y + ny },
    { x: w.end.x - nx, y: w.end.y - ny }, { x: w.start.x - nx, y: w.start.y - ny },
  ];
}

// why an opening does not fit its wall, or null: along its length, or too tall to leave a header under the top of the wall
export function openingProblem(wall, op) {
  const EDGE = 0.01;                                                                                // the export needs a sliver of wall at each end (1/8 in); refuse here what it would refuse later
  if (!(op.offset >= 0 && op.offset + op.width <= wallLength(wall) + 1e-9)) return 'The opening would run off the wall';
  if (op.offset < EDGE - 1e-9 || op.offset + op.width > wallLength(wall) - EDGE + 1e-9) return 'The opening touches the end of the wall: leave at least 1/8 in of wall at each end (more in practice: the corner framing needs room)';
  if (Number.isFinite(op.height) && (op.sill ?? 0) + op.height >= (wall.height ?? 8) - 1e-6) return `The opening is too tall for this ${wall.height ?? 8} ft wall: there is no room left for a header (the top of the opening is at ${Math.round(((op.sill ?? 0) + op.height) * 100) / 100} ft)`;
  return null;
}
export function openingFits(wall, op) {
  return openingProblem(wall, op) === null;
}

export function calibrateScale(p1, p2, knownDistance) {
  const px = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (px === 0 || !(knownDistance > 0)) throw new Error("Invalid calibration");
  return knownDistance / px;
}
