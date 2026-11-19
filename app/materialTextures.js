// Paints the pattern of a material (brick, siding, shingles and so on) onto a canvas for the 3D view. Drawing only: which material goes where is src/core/materials.js.
const rng = (seed) => {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};
const parse = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const shade = (hex, f) => {
  const [r, g, b] = parse(hex);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
};

export function paintPattern(ctx, size, pattern, hex) {
  const R = rng(pattern.length * 7919 + parse(hex)[0]),
    S = size;
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, S, S);
  const speckle = (n, lo, hi, dot = 1.5) => {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = shade(hex, lo + R() * (hi - lo));
      ctx.fillRect(R() * S, R() * S, dot, dot);
    }
  };
  if (pattern === 'brick') {
    const rows = 8,
      h = S / rows,
      w = S / 4;
    for (let r = 0; r < rows; r++)
      for (let c = -1; c < 5; c++) {
        ctx.fillStyle = shade(hex, 0.85 + R() * 0.3);
        ctx.fillRect(c * w + (r % 2 ? w / 2 : 0) + 1, r * h + 1, w - 2, h - 2);
      }
    speckle(200, 0.8, 1.15);
  } else if (pattern === 'siding') {
    const rows = 6,
      h = S / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = shade(hex, 0.78);
      ctx.fillRect(0, r * h + h - 3, S, 3);
      ctx.fillStyle = shade(hex, 1.06);
      ctx.fillRect(0, r * h, S, 2);
    }
  } else if (pattern === 'shingle') {
    const rows = 8,
      h = S / rows,
      w = S / 6;
    for (let r = 0; r < rows; r++)
      for (let c = -1; c < 7; c++) {
        const x = c * w + (r % 2 ? w / 2 : 0);
        ctx.fillStyle = shade(hex, 0.82 + R() * 0.3);
        ctx.fillRect(x + 1, r * h, w - 2, h);
        ctx.fillStyle = shade(hex, 0.6);
        ctx.fillRect(x, r * h + h - 2, w, 2);
      }
  } else if (pattern === 'planks') {
    const n = 6,
      w = S / n;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = shade(hex, 0.88 + R() * 0.22);
      ctx.fillRect(i * w, 0, w, S);
      ctx.fillStyle = shade(hex, 0.7);
      ctx.fillRect(i * w, 0, 1.5, S);
      for (let k = 0; k < 10; k++) {
        ctx.fillStyle = shade(hex, 0.8 + R() * 0.2);
        ctx.fillRect(i * w + R() * w, R() * S, 1, 6 + R() * 20);
      }
    }
  } else if (pattern === 'tile') {
    const n = 4,
      w = S / n;
    ctx.fillStyle = shade(hex, 0.62);
    ctx.fillRect(0, 0, S, S);
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        ctx.fillStyle = shade(hex, 0.94 + R() * 0.1);
        ctx.fillRect(c * w + 2, r * w + 2, w - 4, w - 4);
      }
  } else if (pattern === 'stone') {
    ctx.fillStyle = shade(hex, 0.6);
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const x = R() * S,
        y = R() * S,
        w = 18 + R() * 28,
        h = 12 + R() * 18;
      ctx.fillStyle = shade(hex, 0.8 + R() * 0.35);
      ctx.fillRect(x, y, w, h);
      ctx.fillRect(x - S, y, w, h);
      ctx.fillRect(x, y - S, w, h);
    }
  } else if (pattern === 'grass') {
    speckle(1400, 0.6, 1.3, 2);
  } else if (pattern === 'metal') {
    const n = 4,
      w = S / n;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = shade(hex, 0.7);
      ctx.fillRect(i * w, 0, 2.5, S);
      ctx.fillStyle = shade(hex, 1.15);
      ctx.fillRect(i * w + 3, 0, 2, S);
    }
  } else if (pattern === 'concrete' || pattern === 'stucco') {
    speckle(1800, 0.82, 1.15, 2);
  }
}

// a three.js texture for a pattern, cached by pattern and colour
export function createTextureCache(THREE) {
  const cache = new Map();
  return {
    get(pattern, hex) {
      const key = `${pattern}|${hex}`;
      if (cache.has(key)) return cache.get(key);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      paintPattern(canvas.getContext('2d'), 128, pattern, hex);
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      cache.set(key, tex);
      return tex;
    },
    dispose() {
      for (const t of cache.values()) t.dispose();
      cache.clear();
    },
  };
}
