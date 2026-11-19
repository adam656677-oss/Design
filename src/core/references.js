// @ts-check
// Reference photos: an image placed in the plan (feet) under the drawing, scaled from a known distance, so walls can be traced over it.
// A reference is { id, name, dataUrl, widthPx, heightPx, cx, cy, feetPerPixel, rotation, opacity, visible, locked, calibration }.
// (cx, cy) is where the image's centre sits in the plan, rotation is degrees counter-clockwise, and the image's own pixel (0,0) is its top left.
// calibration is null until the scale has been set from two points and a distance, then { a, b, distanceFt } (a, b in image pixels).
// Nothing here is measurement-grade: one photo carries perspective and lens distortion. Walls traced over a photo are flagged until measured.
import { calibrateScale } from './geometry.js';

export const REFERENCE_LIMITS = { maxDataUrlChars: 2_000_000, maxCount: 4 };
const rad = (deg) => (deg * Math.PI) / 180;
const isNum = (v) => Number.isFinite(v);

export function normalizeReference(input) {
  const r = { opacity: 0.5, visible: true, locked: false, rotation: 0, calibration: null, ...input };
  if (typeof r.id !== 'string' || !r.id) throw new Error('A photo needs an id');
  if (typeof r.dataUrl !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(r.dataUrl)) throw new Error('The photo must be a PNG, JPEG or WebP image');
  if (r.dataUrl.length > REFERENCE_LIMITS.maxDataUrlChars)
    throw new Error('The photo is too large to keep in the project (about 1.5 MB at most); use a smaller picture');
  if (!(Number.isInteger(r.widthPx) && r.widthPx > 0 && Number.isInteger(r.heightPx) && r.heightPx > 0)) throw new Error('The photo needs its size in pixels');
  if (!(isNum(r.cx) && isNum(r.cy))) throw new Error('The photo needs a position');
  if (!(isNum(r.feetPerPixel) && r.feetPerPixel > 0)) throw new Error('The photo needs a scale above zero');
  if (!isNum(r.rotation)) throw new Error('Rotation must be a number');
  if (!(isNum(r.opacity) && r.opacity >= 0.05 && r.opacity <= 1)) throw new Error('Opacity must be from 5% to 100%');
  r.name = String(r.name ?? 'Photo');
  r.visible = !!r.visible;
  r.locked = !!r.locked;
  if (r.calibration !== null && !(r.calibration && isNum(r.calibration.distanceFt) && r.calibration.distanceFt > 0 && r.calibration.a && r.calibration.b))
    throw new Error("The photo's calibration is not valid");
  return r;
}

// image pixel -> plan feet, and back
export function imageToPlan(ref, px) {
  const dx = (px.x - ref.widthPx / 2) * ref.feetPerPixel,
    dy = -(px.y - ref.heightPx / 2) * ref.feetPerPixel,
    c = Math.cos(rad(ref.rotation)),
    s = Math.sin(rad(ref.rotation));
  return { x: ref.cx + dx * c - dy * s, y: ref.cy + dx * s + dy * c };
}
export function planToImage(ref, p) {
  const c = Math.cos(rad(ref.rotation)),
    s = Math.sin(rad(ref.rotation)),
    x = p.x - ref.cx,
    y = p.y - ref.cy;
  const dx = x * c + y * s,
    dy = -x * s + y * c;
  return { x: dx / ref.feetPerPixel + ref.widthPx / 2, y: -dy / ref.feetPerPixel + ref.heightPx / 2 };
}
export const referenceCorners = (ref) =>
  [
    [0, 0],
    [ref.widthPx, 0],
    [ref.widthPx, ref.heightPx],
    [0, ref.heightPx],
  ].map(([x, y]) => imageToPlan(ref, { x, y }));

// A photo that has just been added: centred on `centre`, scaled so its width spans `spanFt` (a guess; calibrate it).
export const placeReference = ({ id, name, dataUrl, widthPx, heightPx }, centre = { x: 0, y: 0 }, spanFt = 16) =>
  normalizeReference({ id, name, dataUrl, widthPx, heightPx, cx: centre.x, cy: centre.y, feetPerPixel: spanFt / widthPx });

// Set the scale from two plan points that the user says are `distanceFt` apart on the real thing. The photo grows or shrinks about the first point,
// so that point stays where it is. Returns the new reference (the old is not changed).
export function calibrateReference(ref, a, b, distanceFt) {
  const k = calibrateScale(a, b, distanceFt); // how much the photo must grow: the real distance over the distance it shows now
  if (!(k > 0.01 && k < 100)) throw new Error(`That would change the photo's size by a factor of ${k.toFixed(3)}; check the two points and the distance`);
  const pa = planToImage(ref, a),
    pb = planToImage(ref, b);
  return { ...ref, feetPerPixel: ref.feetPerPixel * k, cx: a.x + k * (ref.cx - a.x), cy: a.y + k * (ref.cy - a.y), calibration: { a: pa, b: pb, distanceFt } };
}
