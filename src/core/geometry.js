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

export function openingFits(wall, op) {
  return op.offset >= 0 && op.offset + op.width <= wallLength(wall);
}

export function calibrateScale(p1, p2, knownDistance) {
  const px = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (px === 0 || !(knownDistance > 0)) throw new Error("Invalid calibration");
  return knownDistance / px;
}
