import * as THREE from 'three';
import type { BoxColor } from '../stages/stageTypes';
import { cells, fbm, noise } from './noise';
import { currentQuality } from './quality';

/**
 * 素材ごとの質感。色・凹凸・ざらつきを計算で作るので、画像の読み込みは要らない。
 * 凹凸（高さ）から法線マップを起こし、光の当たり方で木目や錆が立って見えるようにする。
 */

/** 1点の質感：色（0〜1、画面の色）・高さ（0〜1）・ざらつき・金属らしさ */
interface Texel { r: number; g: number; b: number; h: number; rough: number; metal: number }

interface SurfaceDef {
  /** テクスチャ1枚が覆う広さ [m] */
  tile: number;
  /** 凹凸の強さ */
  bump: number;
  at: (u: number, v: number, o: Texel) => void;
}

const clamp = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (c: number): [number, number, number] => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
function mix(o: Texel, a: readonly number[], b: readonly number[], t: number): void {
  o.r = a[0] + (b[0] - a[0]) * t;
  o.g = a[1] + (b[1] - a[1]) * t;
  o.b = a[2] + (b[2] - a[2]) * t;
}
function toward(o: Texel, c: readonly number[], t: number): void {
  o.r += (c[0] - o.r) * t;
  o.g += (c[1] - o.g) * t;
  o.b += (c[2] - o.b) * t;
}
function shade(o: Texel, k: number): void { o.r *= k; o.g *= k; o.b *= k; }

/** 木の板。u 方向が木目の向き、v 方向に planks 枚並ぶ */
function planks(light: number, dark: number, count: number, tile: number, gap: number, rough: number, wear = 0): SurfaceDef {
  const a = hex(light);
  const b = hex(dark);
  return {
    tile, bump: 2.2,
    at(u, v, o) {
      const row = Math.floor(v * count);
      const f = v * count - row;
      const tone = noise(row, 3, count, 8, 41);
      const shift = noise(row, 5, count, 8, 7);
      // 木目：長手方向へ引き伸ばしたノイズに、年輪のうねりを重ねる
      const warp = fbm(u, v, 3, count * 2, 3, 3 + row) * 0.9;
      const ring = 0.5 + 0.5 * Math.sin((f * 5 + warp * 7 + shift * 20) * Math.PI);
      const fine = noise((u + shift) * 12, v * 260, 12, 260, 19);
      mix(o, a, b, clamp(0.18 + ring * 0.3 + (fine - 0.5) * 0.36 + (tone - 0.5) * 0.45));
      const seam = Math.min(f, 1 - f) / count * tile;
      const s = smooth(0, gap, seam);
      // 板の継ぎ目（長手方向）
      const end = Math.abs(((u + shift) % 1) - 0.5) * tile;
      const e = smooth(0, gap, end);
      const k = Math.min(s, e);
      shade(o, 0.35 + 0.65 * k);
      o.h = 0.55 * k + 0.2 * (1 - ring) + 0.2 * fine;
      const w = wear * smooth(0.5, 0.75, fbm(u, v, 4, 4, 4, 77));
      toward(o, [0.42, 0.39, 0.35], w * 0.6);
      o.rough = rough + fine * 0.12 + w * 0.2;
      o.metal = 0;
    },
  };
}

/** 重なり合った葉（葉の塊の地。ここへ foliage が立体の葉を足す） */
function leafBed(u: number, v: number, o: Texel, dark: readonly number[], light: readonly number[]): void {
  mix(o, dark, light, 0);
  shade(o, 0.55);
  o.h = 0;
  o.rough = 0.78;
  o.metal = 0;
  // 奥から手前へ4段。升目ごとに1枚、向きと位置をずらした葉を置き、手前の段ほど明るくする
  for (let layer = 0; layer < 4; layer++) {
    const n = 15 + layer * 2;
    const x = u * n + layer * 0.37;
    const y = v * n + layer * 0.61;
    let best = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const cx = Math.floor(x) + a;
      const cy = Math.floor(y) + b;
      const r1 = noise(cx, cy, n, n, 100 + layer);
      const r2 = noise(cx, cy, n, n, 120 + layer);
      const r3 = noise(cx, cy, n, n, 140 + layer);
      if (r3 < best) continue;
      const dx = x - cx - r2;
      const dy = y - cy - r1;
      const ang = noise(cx, cy, n, n, 160 + layer) * Math.PI * 2;
      const along = (dx * Math.cos(ang) + dy * Math.sin(ang)) / 0.72;
      const across = Math.abs(dy * Math.cos(ang) - dx * Math.sin(ang)) / 0.72;
      if (Math.abs(along) >= 1) continue;
      const half = 0.36 * (1 - along * along) * (1 - along * 0.25);
      if (across >= half) continue;
      best = r3;
      const vein = across < 0.03 ? 1.25 : 1;
      mix(o, dark, light, clamp(0.08 + layer * 0.2 + r3 * 0.35));
      shade(o, vein * (1 - 0.3 * (across / half) ** 3));
      o.h = 0.15 + layer * 0.2 + (1 - across / half) * 0.12;
    }
  }
}

/** 塗装した金属。剥げと錆の量を変えられる */
function painted(color: number, rust: number, rough: number, metal: number, tile = 1.6): SurfaceDef {
  const c = hex(color);
  return {
    tile, bump: 1.1,
    at(u, v, o) {
      const big = fbm(u, v, 3, 3, 5, 11);
      const fine = fbm(u, v, 24, 24, 3, 23);
      const streak = fbm(u, v, 40, 3, 3, 31);
      mix(o, c, [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72], clamp(big * 0.7 + (streak - 0.5) * 0.5));
      const r = smooth(1 - rust, 1 - rust + 0.16, big * 0.72 + fine * 0.38);
      const tone = noise(u * 90, v * 90, 90, 90, 5);
      toward(o, [0.29 + tone * 0.13, 0.18 + tone * 0.07, 0.11 + tone * 0.02], r * 0.92);
      const scratch = smooth(0.94, 0.985, noise(u * 6, v * 300, 6, 300, 61)) * 0.25;
      toward(o, [0.7, 0.7, 0.7], scratch * (1 - r));
      o.h = 0.5 - r * 0.25 + fine * 0.12 + r * tone * 0.25;
      o.rough = rough + r * 0.4 + (fine - 0.5) * 0.18;
      o.metal = metal * (1 - r * 0.9);
    },
  };
}

/** 波板（工場の壁・屋根） */
function corrugated(color: number, rust: number, waves: number): SurfaceDef {
  const base = painted(color, rust, 0.5, 0.55, 2);
  return {
    tile: 2, bump: 7,
    at(u, v, o) {
      base.at(u, v, o);
      const w = 0.5 + 0.5 * Math.cos(u * waves * Math.PI * 2);
      const drip = smooth(0.55, 0.8, fbm(u, v, 30, 2, 3, 91)) * rust;
      toward(o, [0.33, 0.17, 0.1], drip * 0.6);
      shade(o, 0.72 + 0.28 * w);
      o.h = w * 0.85 + o.h * 0.15;
    },
  };
}

/** 地形の色分けに加えて、見た目のためだけに使う素材 */
export type SurfaceKind = BoxColor | 'rings' | 'fabric' | 'ceiling'
  | 'enamel' | 'siding' | 'block' | 'shutter' | 'duct' | 'vinyl' | 'rattan' | 'tatami' | 'plank' | 'stones';

const SURFACES: Record<SurfaceKind, SurfaceDef> = {
  // 明るい起毛の布（猫ベッド・ラグ）。色は tint で付ける
  fabric: {
    tile: 0.3, bump: 2.2,
    at(u, v, o) {
      const f = fbm(u, v, 40, 40, 3, 82);
      const big = fbm(u, v, 5, 5, 4, 83);
      const k = 0.62 + f * 0.36 + (big - 0.5) * 0.18;
      o.r = k; o.g = k * 0.985; o.b = k * 0.96;
      o.h = f; o.rough = 1; o.metal = 0;
    },
  },
  // 焼き付け塗装・樹脂（冷蔵庫・ロッカー・室外機など）。色は tint で付ける
  enamel: {
    tile: 1.2, bump: 0.35,
    at(u, v, o) {
      const big = fbm(u, v, 3, 3, 4, 201);
      const orange = fbm(u, v, 90, 90, 2, 202); // ゆず肌
      const scuff = smooth(0.955, 0.99, noise(u * 9, v * 260, 9, 260, 203)) * smooth(0.45, 0.6, big);
      const k = 0.93 + (big - 0.5) * 0.1 - scuff * 0.16;
      o.r = k; o.g = k; o.b = k * 0.99;
      const grime = smooth(0.6, 0.82, fbm(u, v, 5, 5, 5, 204));
      toward(o, [0.55, 0.5, 0.42], grime * 0.2);
      o.h = orange * 0.5 - scuff * 0.4;
      o.rough = 0.3 + grime * 0.3 + scuff * 0.2;
      o.metal = 0;
    },
  },
  // 外壁の横張り板（窯業サイディング）。板の下端に影の落ちる段がある
  siding: {
    tile: 1.8, bump: 3.4,
    at(u, v, o) {
      const rows = 8;
      const row = Math.floor(v * rows);
      const f = v * rows - row;
      const grain = fbm(u, v, 8, 90, 3, 211);
      const fine = fbm(u, v, 60, 60, 2, 212);
      const tone = noise(row, 2, rows, 8, 213);
      mix(o, hex(0xddd2bd), hex(0xc4b69d), clamp(grain * 0.7 + (tone - 0.5) * 0.25 + (fine - 0.5) * 0.2));
      const lap = smooth(0, 0.055, f);
      const joint = smooth(0, 0.0022, Math.abs(((u + (row % 2) * 0.5) % 1) - 0.5));
      shade(o, (0.45 + 0.55 * lap) * (0.55 + 0.45 * joint));
      // 雨だれの筋
      const drip = smooth(0.56, 0.8, fbm(u, v, 46, 2, 3, 214));
      toward(o, [0.45, 0.42, 0.35], drip * 0.22);
      o.h = lap * (0.95 - f * 0.4) * joint + grain * 0.12;
      o.rough = 0.8 + fine * 0.12;
      o.metal = 0;
    },
  },
  // ブロック塀（39 × 19cm の目地。日本の町の塀）
  block: {
    tile: 1.6, bump: 3.2,
    at(u, v, o) {
      const rows = 8;
      const row = Math.floor(v * rows);
      const fy = v * rows - row;
      const x = u * 4 + (row % 2) * 0.5;
      const col = Math.floor(x) % 4;
      const fx = x - Math.floor(x);
      const edge = Math.min(Math.min(fx, 1 - fx) * 0.4, Math.min(fy, 1 - fy) * 0.2);
      const face = smooth(0.003, 0.0085, edge);
      const fine = fbm(u, v, 80, 80, 3, 221);
      const big = fbm(u, v, 3, 3, 5, 222);
      const tone = noise(col, row, 4, rows, 223);
      mix(o, hex(0xa7a49b), hex(0x7f7c74), clamp(big * 0.5 + tone * 0.35 + (fine - 0.5) * 0.7));
      shade(o, 0.68 + 0.32 * face);
      // 雨の当たる所から広がる黒ずみと苔
      const damp = smooth(0.5, 0.72, fbm(u, v, 6, 3, 5, 224) + (fine - 0.5) * 0.25);
      toward(o, [0.27, 0.28, 0.23], damp * 0.5);
      toward(o, [0.33, 0.39, 0.2], smooth(0.62, 0.74, fbm(u, v, 5, 5, 4, 225)) * (1 - face * 0.5) * 0.6);
      o.h = face * 0.6 + fine * 0.35;
      o.rough = 0.95 - damp * 0.15;
      o.metal = 0;
    },
  },
  // シャッターの細い横板（スラット）
  shutter: {
    tile: 1.6, bump: 5,
    at(u, v, o) {
      const f = (v * 16) % 1;
      const curve = Math.sin(clamp(f / 0.86) * Math.PI);
      const big = fbm(u, v, 3, 3, 5, 231);
      const fine = fbm(u, v, 40, 40, 3, 232);
      const drip = smooth(0.5, 0.76, fbm(u, v, 36, 2, 3, 233));
      mix(o, hex(0xb4bab6), hex(0x8f9793), clamp(big * 0.8 + (fine - 0.5) * 0.3));
      shade(o, 0.5 + 0.5 * smooth(0, 0.35, curve));
      toward(o, [0.36, 0.24, 0.16], drip * smooth(0.45, 0.7, big) * 0.65);
      o.h = curve * 0.9 + fine * 0.06;
      o.rough = 0.48 + drip * 0.3;
      o.metal = 0.35;
    },
  },
  // 亜鉛めっきのダクト（結晶の模様と、1m ごとの継ぎ目）
  duct: {
    tile: 1, bump: 1.4,
    at(u, v, o) {
      const c = cells(u, v, 26, 241);
      const big = fbm(u, v, 3, 3, 4, 242);
      const k = 0.58 + (c.id - 0.5) * 0.12 + (big - 0.5) * 0.16;
      o.r = k; o.g = k * 1.015; o.b = k * 1.03;
      const joint = Math.abs(u - 0.5);
      const rib = 1 - smooth(0.012, 0.03, joint);
      shade(o, 1 - (smooth(0.02, 0.03, joint) - smooth(0.03, 0.06, joint)) * 0.35);
      const dust = smooth(0.52, 0.76, fbm(u, v, 6, 6, 5, 243));
      toward(o, [0.42, 0.38, 0.32], dust * 0.4);
      o.h = rib * 0.8 + c.id * 0.05;
      o.rough = 0.34 + c.id * 0.14 + dust * 0.35;
      o.metal = 0.82 - dust * 0.4;
    },
  },
  // 事務所の床（45cm 角のビニル床タイル。1枚おきに流れ模様の向きが変わる）
  vinyl: {
    tile: 0.9, bump: 0.8,
    at(u, v, o) {
      const cx = Math.floor(u * 2);
      const cy = Math.floor(v * 2);
      const turn = (cx + cy) % 2 === 0;
      const fx = u * 2 - cx;
      const fy = v * 2 - cy;
      const flow = turn ? fbm(u, v, 40, 5, 4, 251) : fbm(u, v, 5, 40, 4, 252);
      const speck = smooth(0.82, 0.92, noise(u * 120, v * 120, 120, 120, 253));
      mix(o, hex(0xb6ae9a), hex(0x958d79), clamp(flow * 0.9 + (turn ? 0.06 : -0.02)));
      toward(o, [0.42, 0.38, 0.32], speck * 0.35);
      const line = smooth(0, 0.007, Math.min(fx, 1 - fx, fy, 1 - fy));
      shade(o, 0.55 + 0.45 * line);
      const wax = fbm(u, v, 4, 4, 4, 254);
      o.h = line * 0.5 + flow * 0.05;
      o.rough = 0.3 + smooth(0.4, 0.7, wax) * 0.34;
      o.metal = 0;
    },
  },
  // 石垣・石の細工（大きさの違う石を噛み合わせ、目地に苔がたまる）
  stones: {
    tile: 2.2, bump: 5,
    at(u, v, o) {
      const c = cells(u, v, 6, 301);
      const fine = fbm(u, v, 60, 60, 3, 302);
      const big = fbm(u, v, 3, 3, 5, 303);
      const face = smooth(0.015, 0.11, c.edge + (fine - 0.5) * 0.03);
      mix(o, hex(0xa3a097), hex(0x6d6a62), clamp(c.id * 0.6 + big * 0.3 + (fine - 0.5) * 0.7));
      shade(o, 0.34 + 0.66 * face);
      toward(o, [0.29, 0.34, 0.17], smooth(0.5, 0.68, big + (fine - 0.5) * 0.3 + (1 - face) * 0.16) * 0.72);
      toward(o, [0.68, 0.69, 0.61], smooth(0.64, 0.73, fbm(u, v, 9, 9, 4, 304)) * face * 0.35);
      o.h = face * 0.75 + fine * 0.2 + big * 0.1;
      o.rough = 0.93;
      o.metal = 0;
    },
  },
  // 籐・竹を編んだかご
  rattan: {
    tile: 0.24, bump: 4,
    at(u, v, o) {
      const n = 10;
      const x = u * n;
      const y = v * n * 2;
      const over = (Math.floor(x) + Math.floor(y)) % 2 === 0;
      const a = Math.sin((x % 1) * Math.PI);
      const b = Math.sin((y % 1) * Math.PI);
      const h = over ? a * 0.55 + 0.45 : a * 0.35;
      const fine = fbm(u, v, 30, 90, 2, 261);
      mix(o, hex(0x6e4c28), hex(0xc99e63), clamp(h * b * 1.1 + (fine - 0.5) * 0.4));
      o.h = h * b; o.rough = 0.72; o.metal = 0;
    },
  },
  // 畳表（い草の目）
  tatami: {
    tile: 0.6, bump: 1.8,
    at(u, v, o) {
      const f = (v * 40) % 1;
      const rib = Math.sin(f * Math.PI);
      const straw = noise(u * 60, Math.floor(v * 40) * 3, 60, 120, 271);
      const big = fbm(u, v, 3, 3, 4, 272);
      mix(o, hex(0xb9ae74), hex(0x9a8c55), clamp(big * 0.6 + (straw - 0.5) * 0.7 + 0.1));
      shade(o, 0.66 + 0.34 * rib);
      o.h = rib; o.rough = 0.86; o.metal = 0;
    },
  },
  // 継ぎ目の見えない無垢の一枚板（家具）。色は tint で付ける
  plank: planks(0xe2cba6, 0xb8956a, 1, 1.6, 0, 0.46),
  // 家の天井（杉の羽目板）
  ceiling: planks(0xc79c6c, 0x9a6f45, 10, 1.6, 0.005, 0.62),
  // 切り株の切り口（中心が 0.5, 0.5。1枚で面全体を覆う）
  rings: {
    tile: 1, bump: 1.6,
    at(u, v, o) {
      const x = u - 0.5;
      const y = v - 0.5;
      const warp = fbm(u, v, 4, 4, 4, 91);
      const r = Math.hypot(x, y) * 2 + (warp - 0.5) * 0.1;
      const a = Math.atan2(y, x);
      const ring = 0.5 + 0.5 * Math.sin(r * 105 + warp * 9);
      const fine = fbm(u, v, 80, 80, 2, 92);
      mix(o, hex(0xa98a62), hex(0x6f5236), clamp(ring * 0.5 + r * 0.25 + (fine - 0.5) * 0.7));
      // 中心から外へ走る乾き割れ
      const split = (1 - smooth(0.0, 0.05, Math.abs(Math.sin(a * 2.5 + warp * 2.4)) * r)) * smooth(0.12, 0.3, r);
      shade(o, 1 - split * 0.7);
      toward(o, [0.2, 0.15, 0.11], smooth(0.9, 0.95, r));
      toward(o, [0.3, 0.34, 0.2], smooth(0.56, 0.7, fbm(u, v, 5, 5, 4, 93)) * 0.5);
      o.h = 0.5 + ring * 0.15 + fine * 0.2 - split * 0.4;
      o.rough = 0.92;
      o.metal = 0;
    },
  },
  // 腐葉土と苔、小石（落ち葉そのものは foliage が立体で撒く）
  ground: {
    tile: 2.4, bump: 3,
    at(u, v, o) {
      const big = fbm(u, v, 3, 3, 5, 1);
      const mid = fbm(u, v, 14, 14, 4, 6);
      const fine = fbm(u, v, 64, 64, 3, 2);
      mix(o, hex(0x35291d), hex(0x5a4934), clamp(mid * 0.7 + (fine - 0.5) * 1.3));
      // 苔は低い所からまだらに広がる
      const moss = smooth(0.46, 0.62, big + (mid - 0.5) * 0.45 + (fine - 0.5) * 0.25);
      const green = hex(0x46502a);
      toward(o, [green[0] * (0.6 + fine * 0.8), green[1] * (0.6 + fine * 0.8), green[2] * (0.6 + fine * 0.8)], moss * 0.85);
      // 小枝や朽ちた葉のかけら
      const bit = smooth(0.7, 0.8, noise(u * 90 + mid * 9, v * 34, 90, 34, 9)) * (1 - moss);
      toward(o, [0.42, 0.33, 0.22], bit * 0.45);
      const stone = cells(u, v, 22, 4);
      const peb = stone.id > 0.9 ? 1 - smooth(0.16, 0.24, stone.near + (fine - 0.5) * 0.12) : 0;
      toward(o, [0.44, 0.42, 0.38], peb * 0.8);
      o.h = 0.2 + fine * 0.35 + mid * 0.2 + moss * 0.1 + peb * 0.25 + bit * 0.08;
      o.rough = 0.96;
      o.metal = 0;
    },
  },
  // 室内の壁（塗り壁）
  wall: {
    tile: 2.4, bump: 0.7,
    at(u, v, o) {
      const f = fbm(u, v, 30, 30, 4, 8);
      const big = fbm(u, v, 2, 2, 4, 9);
      mix(o, hex(0xe9e0d0), hex(0xd6cab6), big * 0.7 + f * 0.3);
      o.h = f;
      o.rough = 0.92;
      o.metal = 0;
    },
  },
  step: planks(0xc99a63, 0x8b5f36, 6, 1.4, 0.004, 0.6),
  // 縞鋼板（すべり止めの付いた鉄板）
  platform: {
    tile: 0.4, bump: 3,
    at(u, v, o) {
      const n = 8;
      const x = u * n;
      const y = v * n;
      const odd = (Math.floor(x) + Math.floor(y)) % 2 === 0;
      const fx = (x % 1) - 0.5;
      const fy = (y % 1) - 0.5;
      const p = odd ? fx + fy : fx - fy;
      const q = odd ? fx - fy : fx + fy;
      const bar = 1 - smooth(0.1, 0.18, Math.abs(p)) * 1;
      const along = 1 - smooth(0.5, 0.62, Math.abs(q));
      const d = Math.max(0, bar * along);
      const f = fbm(u, v, 12, 12, 4, 14);
      mix(o, hex(0x5f6468), hex(0x43474a), f);
      toward(o, [0.72, 0.73, 0.74], d * 0.45);
      toward(o, [0.34, 0.2, 0.12], smooth(0.62, 0.8, f) * 0.5);
      o.h = d * 0.8 + f * 0.15;
      o.rough = 0.55 - d * 0.18 + f * 0.15;
      o.metal = 0.75;
    },
  },
  fence: painted(0x9aa0a4, 0.35, 0.45, 0.8),
  furniture: planks(0x7a4c2c, 0x3f2414, 3, 1.2, 0.0015, 0.42),
  tunnel: painted(0x9a6a5a, 0.4, 0.6, 0.2),
  factory: corrugated(0x8b938f, 0.42, 14),
  bush: {
    tile: 1, bump: 2,
    at(u, v, o) {
      leafBed(u, v, o, hex(0x16240f), hex(0x3a5524));
    },
  },
  // 樹皮：縦に長い皮が、ずれながら重なる（v 方向が幹の長さ）
  bark: {
    tile: 1.1, bump: 5,
    at(u, v, o) {
      // 割れ目は「うねりの谷」。縦へ引き伸ばし、横へ少しだけ蛇行させる
      const w = (fbm(u, v, 5, 4, 3, 6) - 0.5) * 0.11;
      const a = Math.abs(fbm(u + w + 1, v, 9, 2, 3, 12) - 0.5) * 2;
      const b = Math.abs(fbm(u + w * 1.6 + 1, v, 19, 5, 3, 13) - 0.5) * 2;
      const crack = smooth(0.01, 0.2, a) * (0.55 + 0.45 * smooth(0.0, 0.16, b));
      // 皮の横割れと、薄くはがれた段
      const flake = fbm(u + w, v, 14, 22, 3, 14);
      const fine = fbm(u, v, 70, 18, 3, 16);
      const tone = fbm(u, v, 5, 3, 4, 17);
      mix(o, hex(0x57483a), hex(0x8a7a67), clamp(tone * 0.7 + (fine - 0.5) * 0.8 + (flake - 0.5) * 0.5));
      shade(o, 0.3 + 0.7 * crack);
      toward(o, [0.31, 0.35, 0.2], smooth(0.55, 0.7, fbm(u, v, 3, 3, 4, 71) + (fine - 0.5) * 0.2) * 0.5);
      // 白っぽい地衣類
      toward(o, [0.55, 0.57, 0.5], smooth(0.66, 0.74, fbm(u, v, 7, 7, 4, 72)) * crack * 0.45);
      o.h = crack * 0.7 + smooth(0.4, 0.6, flake) * 0.14 + fine * 0.16;
      o.rough = 0.95;
      o.metal = 0;
    },
  },
  branch: {
    tile: 0.9, bump: 4,
    at(u, v, o) {
      const ridge = fbm(u, v, 4, 26, 4, 33);
      const fine = fbm(u, v, 30, 60, 3, 34);
      mix(o, hex(0x35261a), hex(0x86705a), smooth(0.25, 0.75, ridge) * 0.8 + fine * 0.2);
      toward(o, [0.3, 0.36, 0.17], smooth(0.58, 0.74, fbm(u, v, 3, 3, 4, 35)) * 0.6);
      o.h = ridge * 0.75 + fine * 0.25;
      o.rough = 0.92;
      o.metal = 0;
    },
  },
  leaves: {
    tile: 1, bump: 2,
    at(u, v, o) {
      leafBed(u, v, o, hex(0x14220d), hex(0x385422));
    },
  },
  rock: {
    tile: 2, bump: 4,
    at(u, v, o) {
      const big = fbm(u, v, 3, 3, 6, 3);
      const strata = fbm(u, v + (big - 0.5) * 0.2, 9, 9, 4, 21);
      const fine = fbm(u, v, 60, 60, 3, 24);
      // 割れ目は所々にだけ入れる
      const vein = Math.abs(fbm(u, v, 4, 4, 5, 25) - 0.5) * 2;
      const crack = 1 - (1 - smooth(0.0, 0.035, vein)) * smooth(0.42, 0.6, fbm(u, v, 3, 3, 3, 26));
      mix(o, hex(0x66635c), hex(0x9b978e), clamp(big * 0.55 + strata * 0.4 + (fine - 0.5) * 0.7));
      shade(o, 0.62 + 0.38 * crack);
      const lichen = smooth(0.62, 0.7, fbm(u, v, 9, 9, 4, 28));
      toward(o, [0.66, 0.66, 0.58], lichen * 0.4);
      toward(o, [0.27, 0.31, 0.16], smooth(0.54, 0.68, fbm(u, v, 4, 4, 5, 27) + (fine - 0.5) * 0.25) * 0.65);
      o.h = big * 0.35 + strata * 0.3 + crack * 0.15 + fine * 0.2;
      o.rough = 0.93;
      o.metal = 0;
    },
  },
  boards: planks(0x9c8262, 0x5c4730, 7, 1.4, 0.007, 0.85, 1),
  cardboard: {
    tile: 0.8, bump: 0.5,
    at(u, v, o) {
      const flute = 0.5 + 0.5 * Math.sin(v * 200 * Math.PI);
      const f = fbm(u, v, 40, 40, 3, 44);
      const stain = fbm(u, v, 3, 3, 4, 45);
      mix(o, hex(0xbd9464), hex(0x9c7548), stain * 0.8 + (f - 0.5) * 0.4);
      shade(o, 0.985 + flute * 0.015);
      o.h = flute * 0.05 + f * 0.4;
      o.rough = 0.88;
      o.metal = 0;
    },
  },
  metal: painted(0x8d959a, 0.3, 0.42, 0.7),
  concrete: {
    tile: 4, bump: 1.1,
    at(u, v, o) {
      const big = fbm(u, v, 3, 3, 5, 51);
      const fine = fbm(u, v, 60, 60, 3, 52);
      // 細いひびが所々に走り、途中で消える
      const vein = Math.abs(fbm(u, v, 2, 2, 6, 53) - 0.5) * 2;
      const crack = 1 - (1 - smooth(0.0, 0.011, vein)) * smooth(0.5, 0.64, fbm(u, v, 3, 3, 3, 56));
      const pit = smooth(0.86, 0.96, noise(u * 190, v * 190, 190, 190, 54));
      mix(o, hex(0xa09c93), hex(0x77736b), big * 0.85 + (fine - 0.5) * 0.4);
      shade(o, (0.68 + 0.32 * crack) * (1 - pit * 0.12));
      const oil = smooth(0.63, 0.78, fbm(u, v, 4, 4, 4, 55));
      toward(o, [0.2, 0.19, 0.17], oil * 0.45);
      o.h = 0.4 * crack + fine * 0.4 - pit * 0.1 + 0.15;
      o.rough = 0.9 - oil * 0.35;
      o.metal = 0;
    },
  },
  machine: painted(0x4f6b62, 0.32, 0.45, 0.25),
  steel: painted(0x6a4a3e, 0.45, 0.6, 0.35),
  roof: corrugated(0x767d82, 0.36, 14),
  crate: planks(0xc6a06a, 0x8a6236, 6, 0.9, 0.006, 0.8, 0.5),
  desk: planks(0xa88a66, 0x86694a, 1, 1.4, 0, 0.38),
  screen: {
    tile: 1, bump: 0,
    at(_u, _v, o) { o.r = 0.018; o.g = 0.02; o.b = 0.024; o.h = 0; o.rough = 0.12; o.metal = 0; },
  },
  paper: {
    tile: 0.6, bump: 0.4,
    at(u, v, o) {
      const f = fbm(u, v, 40, 40, 3, 66);
      mix(o, hex(0xf0ece2), hex(0xd9d3c4), f);
      o.h = f; o.rough = 0.95; o.metal = 0;
    },
  },
  // 織った布
  cloth: {
    tile: 0.24, bump: 2.4,
    at(u, v, o) {
      const n = 48;
      const over = (Math.floor(u * n) + Math.floor(v * n)) % 2 === 0;
      const a = Math.sin((u * n % 1) * Math.PI);
      const b = Math.sin((v * n % 1) * Math.PI);
      const t = over ? a : b;
      const f = fbm(u, v, 6, 6, 4, 81);
      mix(o, hex(0x7d8c86), hex(0x5a6a66), 1 - t * 0.6 + (f - 0.5) * 0.4);
      o.h = t; o.rough = 0.97; o.metal = 0;
    },
  },
  wood: planks(0xb98d5c, 0x7a5230, 5, 1.5, 0.002, 0.4),
};

/** 名前から作った質感の控え（1つの素材は1回だけ作る） */
const cache = new Map<string, THREE.MeshStandardMaterial>();

/** テクスチャ1枚が覆う広さ [m]（形の側で UV をメートルから求めるのに使う） */
export function surfaceTile(kind: SurfaceKind): number {
  return SURFACES[kind].tile;
}

/** 素材の質感を付けた材料。tint で色味だけ変えた物も作れる */
export function surface(kind: SurfaceKind, tint?: number): THREE.MeshStandardMaterial {
  const key = `${kind}/${tint ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const base = tint === undefined ? null : surface(kind);
  const material = base ? base.clone() : build(SURFACES[kind], kind);
  if (tint !== undefined) material.color.setHex(tint);
  cache.set(key, material);
  return material;
}

/** 画面を大きく占める素材。スマホでもこれだけは細かく作る */
const CLOSE_UP: ReadonlySet<SurfaceKind> = new Set<SurfaceKind>(['ground', 'concrete', 'wood', 'bark', 'crate', 'stones']);

function build(def: SurfaceDef, kind: SurfaceKind): THREE.MeshStandardMaterial {
  const q = currentQuality();
  const size = q.level !== 'low' && CLOSE_UP.has(kind) ? Math.max(512, q.textureSize) : q.textureSize;
  const n = size * size;
  const color = new Uint8Array(n * 4);
  const orm = new Uint8Array(n * 4);
  const height = new Float32Array(n);
  const t: Texel = { r: 0, g: 0, b: 0, h: 0, rough: 0, metal: 0 };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    def.at(x / size, y / size, t);
    const i = y * size + x;
    color[i * 4] = clamp(t.r) * 255;
    color[i * 4 + 1] = clamp(t.g) * 255;
    color[i * 4 + 2] = clamp(t.b) * 255;
    color[i * 4 + 3] = 255;
    orm[i * 4] = 255;
    orm[i * 4 + 1] = clamp(t.rough) * 255;
    orm[i * 4 + 2] = clamp(t.metal) * 255;
    orm[i * 4 + 3] = 255;
    height[i] = t.h;
  }
  const params: THREE.MeshStandardMaterialParameters = {
    map: texture(color, size, true),
    roughnessMap: texture(orm, size, false),
    metalnessMap: null,
    roughness: 1,
    metalness: 1,
  };
  params.metalnessMap = params.roughnessMap;
  if (def.bump > 0) {
    const normal = new Uint8Array(n * 4);
    // 高さの差から面の傾きを求める。細かさが変わっても同じ見え方になるよう、画素数で補正する
    const k = def.bump * (size / 512) * 2;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (height[y * size + ((x + 1) % size)] - height[y * size + ((x - 1 + size) % size)]) * k;
      const dy = (height[((y + 1) % size) * size + x] - height[((y - 1 + size) % size) * size + x]) * k;
      const l = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      normal[i] = (-dx * l * 0.5 + 0.5) * 255;
      normal[i + 1] = (-dy * l * 0.5 + 0.5) * 255;
      normal[i + 2] = (l * 0.5 + 0.5) * 255;
      normal[i + 3] = 255;
    }
    params.normalMap = texture(normal, size, false);
  }
  return new THREE.MeshStandardMaterial(params);
}

function texture(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** 模様の向き：long＝面の長い方に沿う／upright＝縦に張る（板塀・波板）／level＝横に積む（ブロック・外壁・シャッター） */
export type Lay = 'long' | 'upright' | 'level';

export function layOf(kind: SurfaceKind): Lay {
  if (kind === 'boards' || kind === 'factory') return 'upright';
  return kind === 'siding' || kind === 'block' || kind === 'shutter' || kind === 'stones' ? 'level' : 'long';
}

/**
 * 箱の6面に、メートル単位で模様を貼る（大きさの違う箱でも木目の細かさがそろう）。
 * 模様の u 方向（木目の向き）は、その面の長い方に合わせる。形は原点中心のまま渡すこと。
 */
export function boxUV(geo: THREE.BufferGeometry, w: number, h: number, d: number, tile: number, offset: number, lay: Lay = 'long'): void {
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let a: number;
    let b: number;
    let along: boolean;
    if (ay >= ax && ay >= az) { a = p.getX(i); b = p.getZ(i); along = w >= d; }
    else if (ax >= az) { a = p.getZ(i); b = p.getY(i); along = d >= h; }
    else { a = p.getX(i); b = p.getY(i); along = w >= h; }
    // 板塀や波板は、横長の壁でも縦に張る
    if (lay !== 'long' && ay < Math.max(ax, az)) along = lay === 'level';
    uv[i * 2] = (along ? a : b) / tile + offset;
    uv[i * 2 + 1] = (along ? b : a) / tile + offset * 0.37;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
