/** 端がつながる（繰り返しても継ぎ目が出ない）ノイズ。質感テクスチャを作るのに使う */

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const wrap = (n: number, p: number): number => ((n % p) + p) % p;

/** 値ノイズ（0〜1）。x・y は格子の単位、px・py が繰り返しの周期（整数） */
export function noise(x: number, y: number, px: number, py: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = wrap(xi, px);
  const x1 = wrap(xi + 1, px);
  const y0 = wrap(yi, py);
  const y1 = wrap(yi + 1, py);
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** 重ねたノイズ（0〜1）。u・v は 0〜1、fu・fv は最初の細かさ（整数） */
export function fbm(u: number, v: number, fu: number, fv: number, octaves: number, seed = 0): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(u * fu, v * fv, fu, fv, seed + i * 17) * amp;
    total += amp;
    amp *= 0.5;
    fu *= 2;
    fv *= 2;
  }
  return sum / total;
}

/** ひび・石の割れ目。最も近い点と次に近い点の距離の差（0 で境目）と、そのます目の乱数 */
export function cells(u: number, v: number, n: number, seed = 0): { edge: number; id: number; near: number } {
  const x = u * n;
  const y = v * n;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let d1 = 9;
  let d2 = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = wrap(xi + i, n);
    const cy = wrap(yi + j, n);
    const dx = xi + i + hash(cx, cy, seed) - x;
    const dy = yi + j + hash(cx, cy, seed + 5) - y;
    const d = Math.hypot(dx, dy);
    if (d < d1) { d2 = d1; d1 = d; id = hash(cx, cy, seed + 9); } else if (d < d2) d2 = d;
  }
  return { edge: d2 - d1, id, near: d1 };
}

/** 毎回同じ並びになる乱数 */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
