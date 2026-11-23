// @ts-check
// Straighten a photo taken at an angle: four points that are the corners of a rectangle on the real thing (a room's floor, a sheet of a
// printed plan, a tiled area), in order round it, and the rectangle's real width and length. A projective transform (a homography) maps
// the photo onto a top-down picture at a set number of pixels a foot, so walls can be traced over it at scale like any other photo.
//
// It straightens one flat surface: what lies in that plane (the floor, the sheet) comes out true; anything standing out of it (furniture,
// the walls' height) does not. Lens distortion is not removed. A starting point to trace over and check with a tape measure. Pure.

// solve the 8 unknowns of the homography that takes src[i] to dst[i] (four point pairs), by Gaussian elimination
export function homography(src, dst) {
  if (src.length !== 4 || dst.length !== 4) throw new Error('Four corners are needed');
  const A = [],
    b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i],
      { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) throw new Error('The four corners must not lie on one line; click them in order round the rectangle');
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}
export function applyH(H, p) {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
}

// are four points a simple (not crossed) quadrilateral, in order round it
export function convexQuad(P) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = P[i],
      b = P[(i + 1) % 4],
      c = P[(i + 2) % 4],
      cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-9) return false;
    if (sign && Math.sign(cr) !== sign) return false;
    sign = Math.sign(cr);
  }
  return true;
}

/**
 * The straightened picture: the rectangle at `pxPerFt`, with `margin` of its size kept round it on each side.
 * @param {{ data: Uint8ClampedArray | Uint8Array, width: number, height: number }} img RGBA pixels
 * @param {{x:number,y:number}[]} corners the rectangle's corners in the photo (pixels), in order round it, starting at any corner
 * @param {{ widthFt: number, lengthFt: number, pxPerFt?: number, margin?: number, maxSide?: number }} size widthFt runs from corner 1 to 2
 */
export function rectify(img, corners, { widthFt, lengthFt, pxPerFt = 20, margin = 0.5, maxSide = 1600 }) {
  if (!(widthFt > 0 && lengthFt > 0)) throw new Error('Type the width and length of the rectangle');
  if (!convexQuad(corners)) throw new Error('The four corners must go round the rectangle in order, without crossing');
  // keep the output a workable size
  const span = Math.max(widthFt, lengthFt) * (1 + 2 * margin);
  const ppf = Math.min(pxPerFt, maxSide / span),
    mx = widthFt * margin * ppf,
    my = lengthFt * margin * ppf,
    W = Math.round(widthFt * ppf + 2 * mx),
    Hh = Math.round(lengthFt * ppf + 2 * my);
  const dst = [
    { x: mx, y: my },
    { x: mx + widthFt * ppf, y: my },
    { x: mx + widthFt * ppf, y: my + lengthFt * ppf },
    { x: mx, y: my + lengthFt * ppf },
  ];
  // from each output pixel back into the photo (the inverse transform), sampled bilinearly; outside the photo is white
  const back = homography(dst, corners),
    out = new Uint8ClampedArray(W * Hh * 4),
    { data, width, height } = img;
  const px = (x, y, ch) => data[(y * width + x) * 4 + ch];
  for (let y = 0; y < Hh; y++)
    for (let x = 0; x < W; x++) {
      const s = applyH(back, { x: x + 0.5, y: y + 0.5 }),
        sx = s.x - 0.5,
        sy = s.y - 0.5,
        o = (y * W + x) * 4;
      if (!(sx >= 0 && sy >= 0 && sx <= width - 1 && sy <= height - 1)) {
        out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 255;
        continue;
      }
      const x0 = Math.floor(sx),
        y0 = Math.floor(sy),
        x1 = Math.min(x0 + 1, width - 1),
        y1 = Math.min(y0 + 1, height - 1),
        fx = sx - x0,
        fy = sy - y0;
      for (let ch = 0; ch < 4; ch++)
        out[o + ch] = Math.round(
          px(x0, y0, ch) * (1 - fx) * (1 - fy) + px(x1, y0, ch) * fx * (1 - fy) + px(x0, y1, ch) * (1 - fx) * fy + px(x1, y1, ch) * fx * fy,
        );
    }
  // where the rectangle's first corner ends up, and the scale, so the caller can place the new picture
  return { data: out, width: W, height: Hh, feetPerPixel: 1 / ppf, corner: dst[0], rect: dst };
}
