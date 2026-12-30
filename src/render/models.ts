import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { BoxDef, SolidDef } from '../stages/stageTypes';
import { boxUV, layOf, surfaceTile, type SurfaceKind } from './surfaces';

/**
 * 箱や円柱のままでは何だか分からない物を、部品から組み立てる（見た目だけ。当たり判定は配置データのまま）。
 *
 * 決まり：
 *  - 当たり判定の外へはみ出さない。はみ出すのは、猫の届かない所か、1cm ほどの出っぱりだけ
 *  - **上の面の高さは当たり判定と同じにする**（猫の足が浮いたり、埋まったりしない）
 */
export interface Part { kind: SurfaceKind; tint?: number; geo: THREE.BufferGeometry }

type V3 = readonly [number, number, number];

/** 部品を足していく台紙。x・z は物の中心から、y は物の底から測る */
class Kit {
  readonly parts: Part[] = [];

  constructor(private readonly ox: number, private readonly oy: number, private readonly oz: number, private readonly offset: number) {}

  add(kind: SurfaceKind, tint: number | undefined, geo: THREE.BufferGeometry): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.translate(this.ox, this.oy, this.oz);
    this.parts.push({ kind, ...(tint === undefined ? {} : { tint }), geo: g });
  }

  /** 箱。(x, z) が中心、y0 が底 */
  box(kind: SurfaceKind, tint: number | undefined, x: number, y0: number, z: number, w: number, h: number, d: number, turn = 0): void {
    const min = Math.min(w, h, d);
    const g = min < 0.03 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, Math.min(0.014, min * 0.2));
    boxUV(g, w, h, d, surfaceTile(kind), this.offset, layOf(kind));
    if (turn) g.rotateY(turn);
    this.add(kind, tint, g.translate(x, y0 + h / 2, z));
  }

  /** a から b へ渡した丸棒 */
  rod(kind: SurfaceKind, tint: number | undefined, a: V3, b: V3, r: number, seg = 10, r2 = r): void {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const len = p.distanceTo(q);
    const g = new THREE.CylinderGeometry(r2, r, len, seg);
    this.meters(g, kind, r, len);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
    const m = p.add(q).multiplyScalar(0.5);
    this.add(kind, tint, g.translate(m.x, m.y, m.z));
  }

  /** 回転体。[半径, 高さ] を下から並べる */
  turn(kind: SurfaceKind, tint: number | undefined, x: number, z: number, line: ReadonlyArray<readonly [number, number]>, seg = 28): void {
    const g = new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);
    const top = Math.max(...line.map(([, y]) => y));
    this.meters(g, kind, Math.max(...line.map(([r]) => r)), top);
    this.add(kind, tint, g.translate(x, 0, z));
  }

  /** つぶした球 */
  ball(kind: SurfaceKind, tint: number | undefined, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 18): void {
    const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
    this.meters(g, kind, Math.max(rx, rz), ry * 2);
    this.add(kind, tint, g.scale(rx, ry, rz).translate(x, y, z));
  }

  private meters(g: THREE.BufferGeometry, kind: SurfaceKind, r: number, len: number): void {
    const tile = surfaceTile(kind);
    const uv = g.getAttribute('uv');
    const around = Math.max(1, Math.round((r * Math.PI * 2) / tile));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around + this.offset, (uv.getY(i) * len) / tile + this.offset);
  }
}

type BoxModel = (k: Kit, b: BoxDef) => void;
type RoundModel = (k: Kit, s: Extract<SolidDef, { kind: 'cylinder' }>, h: number) => void;

// ------------------------------------------------------------------ 共通の部品

/** 木のパレット（桁3本と、すのこ） */
function pallet(k: Kit, y0: number, w: number, d: number, h: number, shift = 0): void {
  const slat = h * 0.2;
  const n = Math.max(4, Math.round(w / 0.19));
  const step = w / n;
  for (const z of [-1, 0, 1]) k.box('crate', undefined, shift, y0 + slat, z * (d / 2 - 0.045), w - 0.01, h - slat * 2, 0.08);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + step * (i + 0.5) + shift;
    k.box('crate', undefined, x, y0 + h - slat, 0, step * 0.82, slat, d);
    if (i % 2 === 0) k.box('crate', undefined, x, y0, 0, step * 0.82, slat, d);
  }
}

const palletStack: BoxModel = (k, b) => {
  const n = Math.max(1, Math.round(b.h / 0.14));
  const h = b.h / n;
  for (let i = 0; i < n; i++) pallet(k, i * h, b.w - 0.04, b.d - 0.02, h, i === n - 1 ? 0 : Math.sin(i * 2.7 + b.x) * 0.018);
};

/** 丸太を積んだ山。切り口が左右に見える */
const logs: BoxModel = (k, b) => {
  const r = 0.062;
  const cols = Math.round(b.d / (r * 2.05));
  const rows = Math.round(b.h / (r * 1.86));
  const dz = b.d / cols;
  const dy = (b.h - r * 2) / Math.max(1, rows - 1);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const wob = Math.sin(i * 12.9 + j * 78.2 + b.z * 3) * 0.5 + 0.5;
    const rr = j === rows - 1 ? r : r * (0.84 + wob * 0.16);
    const z = -b.d / 2 + dz * (i + 0.5) + (j % 2 && j < rows - 1 ? 0.012 : -0.012);
    const x = (wob - 0.5) * 0.03;
    k.rod('bark', undefined, [-b.w / 2 + 0.02 + x, r + j * dy, z], [b.w / 2 - 0.02 + x, r + j * dy, z], rr, 9);
    for (const s of [-1, 1]) {
      const g = new THREE.CircleGeometry(rr * 0.93, 9).rotateY((s * Math.PI) / 2).translate(s * (b.w / 2 - 0.018) + x, r + j * dy, z);
      k.add('rings', undefined, g);
    }
  }
  // 奥が透けないようにする芯
  k.box('bark', 0x4a3a2c, 0, 0.02, 0, b.w - 0.12, b.h - r * 1.4, b.d - 0.06);
};

const wheel = (k: Kit, x: number, y: number, z: number, r: number, w: number, axis: 'x' | 'z'): void => {
  const at = (s: number, t: number): V3 => (axis === 'x' ? [x + s * t, y, z] : [x, y, z + s * t]);
  k.rod('enamel', 0x1f1f1e, at(-1, w / 2), at(1, w / 2), r, 22);
  k.rod('enamel', 0xbcbdb6, at(-1, w / 2 + 0.006), at(1, w / 2 + 0.006), r * 0.52, 16);
  k.rod('enamel', 0x3a3b3a, at(-1, w / 2 + 0.012), at(1, w / 2 + 0.012), r * 0.18, 10);
};

/** 座面と4本の細い脚 */
const stool: BoxModel = (k, b) => {
  k.turn('fabric', 0x5d6a66, 0, 0, [[0, b.h - 0.055], [b.w * 0.46, b.h - 0.055], [b.w * 0.5, b.h - 0.035], [b.w * 0.49, b.h - 0.006], [b.w * 0.44, b.h], [0, b.h]]);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.rod('enamel', 0x9a9d9a, [sx * b.w * 0.44, 0, sz * b.d * 0.44], [sx * b.w * 0.3, b.h - 0.05, sz * b.d * 0.3], 0.012, 8);
  for (const s of [-1, 1]) { k.rod('enamel', 0x9a9d9a, [-b.w * 0.39, b.h * 0.35, s * b.d * 0.39], [b.w * 0.39, b.h * 0.35, s * b.d * 0.39], 0.008, 6); k.rod('enamel', 0x9a9d9a, [s * b.w * 0.39, b.h * 0.35, -b.d * 0.39], [s * b.w * 0.39, b.h * 0.35, b.d * 0.39], 0.008, 6); }
};

/** 素焼きの鉢と土 */
const pot = (k: Kit, r: number, h: number, tint: number): void => {
  k.turn('enamel', tint, 0, 0, [[0, 0], [r * 0.7, 0], [r * 0.9, h * 0.78], [r, h * 0.8], [r, h], [r * 0.86, h], [r * 0.82, h * 0.86], [0, h * 0.86]]);
  k.turn('ground', undefined, 0, 0, [[r * 0.85, h * 0.9], [0, h * 0.93]], 20);
};

// ------------------------------------------------------------------ 物ごと

const FOREST_BOXES: ReadonlyArray<readonly [RegExp, BoxModel]> = [
  [/^薪の山/, logs],
  // 荷台の下に隠れる上半分も含めて、丸い車輪にする
  [/^軽トラのタイヤ/, (k, b) => wheel(k, 0, 0.27, 0, 0.27, b.w, 'x')],
  [/^通行止めの柵/, (k, b) => {
    for (const s of [-1, 1]) k.box('boards', 0xb9aa9b, s * (b.w / 2 - 0.05), -0.34, 0, 0.08, b.h + 0.34, 0.07);
    k.box('enamel', 0xe9e4d4, 0, b.h - 0.42, 0.012, b.w, 0.34, 0.03);
    k.box('boards', 0xb9aa9b, 0, 0, 0.012, b.w, 0.16, 0.03);
    k.box('boards', 0xb9aa9b, 0, 0.27, 0.012, b.w, 0.14, 0.03);
  }],
  [/^ほこら$/, (k, b) => {
    k.box('plank', 0x8a6a4c, 0, 0, 0, b.w, 0.1, b.d);
    k.box('plank', 0x6f5139, 0, 0.1, -0.03, b.w - 0.14, b.h - 0.1, b.d - 0.12);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.rod('plank', 0x8a6a4c, [sx * (b.w / 2 - 0.05), 0.1, sz * (b.d / 2 - 0.05)], [sx * (b.w / 2 - 0.05), b.h, sz * (b.d / 2 - 0.05)], 0.035, 10);
    k.box('plank', 0x8a6a4c, 0, b.h - 0.2, b.d / 2 - 0.05, b.w, 0.07, 0.05);
    // しめ縄と紙垂
    k.rod('rattan', 0xe8d9ae, [-b.w / 2 + 0.06, b.h - 0.24, b.d / 2 - 0.02], [0, b.h - 0.29, b.d / 2 - 0.02], 0.018, 8, 0.03);
    k.rod('rattan', 0xe8d9ae, [0, b.h - 0.29, b.d / 2 - 0.02], [b.w / 2 - 0.06, b.h - 0.24, b.d / 2 - 0.02], 0.03, 8, 0.018);
    for (const x of [-0.3, 0, 0.3]) for (let i = 0; i < 3; i++) k.box('paper', undefined, x + (i % 2 ? 0.018 : 0), b.h - 0.38 - i * 0.055, b.d / 2 - 0.015, 0.05, 0.055, 0.004);
  }],
  // 猫の届かない高さなので、棟だけ当たり判定より上に出す
  [/^ほこらの屋根/, (k, b) => {
    const side = new THREE.Shape([[-b.w / 2, 0], [0, 0.4], [b.w / 2, 0], [b.w / 2 - 0.03, -0.05], [0, 0.31], [-b.w / 2 + 0.03, -0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
    k.add('roof', 0x74807a, new THREE.ExtrudeGeometry(side, { depth: b.d, bevelEnabled: false }).translate(0, 0.05, -b.d / 2));
    const gable = new THREE.Shape([[-b.w / 2 + 0.2, 0], [0, 0.32], [b.w / 2 - 0.2, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
    k.add('plank', 0x6f5139, new THREE.ExtrudeGeometry(gable, { depth: b.d - 0.3, bevelEnabled: false }).translate(0, 0, -b.d / 2 + 0.12));
    k.rod('enamel', 0x4d5652, [0, 0.45, -b.d / 2 - 0.02], [0, 0.45, b.d / 2 + 0.02], 0.045, 10);
  }],
  [/^さい銭箱/, (k, b) => {
    k.box('plank', 0x7a5a3e, 0, 0, 0, b.w, b.h - 0.03, b.d);
    k.box('enamel', 0x120d09, 0, b.h - 0.03, 0, b.w - 0.05, 0.006, b.d - 0.05);
    for (let i = 0; i < 8; i++) k.box('plank', 0x8a6a4c, -b.w / 2 + 0.05 + (i * (b.w - 0.1)) / 7, b.h - 0.026, 0, 0.034, 0.026, b.d);
  }],
  [/^排水口/, (k, b) => {
    // 石垣から突き出した、角ばった管。口の中は暗い
    const t = 0.035;
    k.box('concrete', undefined, 0, b.h - t, 0, b.w, t, b.d);
    k.box('concrete', undefined, 0, 0, 0, b.w, t, b.d);
    for (const s of [-1, 1]) k.box('concrete', undefined, s * (b.w / 2 - t / 2), 0, 0, t, b.h, b.d);
    k.box('enamel', 0x0c0d0b, 0, t, -0.05, b.w - t * 2, b.h - t * 2, b.d - 0.12);
  }],
  [/^じょうろ/, (k, b) => {
    k.turn('enamel', 0x6f8f78, 0.03, 0, [[0, 0], [0.095, 0], [0.1, 0.02], [0.085, 0.17], [0.09, 0.18], [0.03, 0.2], [0, 0.2]], 20);
    k.rod('enamel', 0x6f8f78, [-0.05, 0.06, 0], [-0.14, 0.2, 0], 0.016, 8, 0.01);
    k.turn('enamel', 0x5c7864, -0.13, 0, [[0.008, 0.19], [0.024, 0.225], [0, 0.23]], 12);
    const grip = new THREE.TorusGeometry(0.075, 0.009, 8, 18, Math.PI).translate(0.03, b.h - 0.09, 0);
    k.add('enamel', 0x6f8f78, grip);
  }],
];

const FACTORY_BOXES: ReadonlyArray<readonly [RegExp, BoxModel]> = [
  [/^(積んだ|外の|持ち上げた)?パレット/, palletStack],
  // 棚板：手前と奥に橙の梁、間に鉄の板
  [/^棚(西|東)[\d.]+$/, (k, b) => {
    for (const s of [-1, 1]) k.box('enamel', 0xc9662e, s * (b.w / 2 - 0.03), 0, 0, 0.06, b.h, b.d);
    k.box('platform', undefined, 0, b.h - 0.03, 0, b.w - 0.1, 0.03, b.d - 0.01);
    for (let z = -b.d / 2 + 0.35; z < b.d / 2; z += 0.7) k.box('steel', undefined, 0, 0.01, z, b.w - 0.1, 0.06, 0.05);
  }],
  [/^フォークリフトの車体/, (k, b) => {
    // フォークは西（−X）を向いている
    const [w, d] = [b.w, b.d];
    for (const [x, r] of [[-w / 2 + 0.27, 0.26], [w / 2 - 0.3, 0.23]]) for (const s of [-1, 1]) wheel(k, x, r, s * (d / 2 - 0.1), r, 0.17, 'z');
    k.box('enamel', 0xd58a24, 0, 0.17, 0, w - 0.04, 0.32, d - 0.42);
    k.box('enamel', 0xd58a24, 0.02, 0.5, 0, w - 0.04, b.h - 0.5, d);
    k.box('enamel', 0x2a2c2b, w / 2 - 0.2, 0.2, 0, 0.4, 0.34, d - 0.44);
    k.box('fabric', 0x35383a, 0.16, b.h - 0.012, 0, 0.5, 0.014, 0.48);
    k.box('platform', undefined, -0.42, b.h - 0.012, 0, 0.5, 0.014, d - 0.16);
  }],
  [/^フォークの柱/, (k, b) => {
    k.box('enamel', 0x2e3231, 0, 0.04, 0, b.w, b.h - 0.04, b.d);
    k.rod('enamel', 0xb9bdba, [-0.03, 0.1, b.z < 13.1 ? 0.07 : -0.07], [-0.03, b.h - 0.3, b.z < 13.1 ? 0.07 : -0.07], 0.022, 10);
  }],
  [/^プレス機/, (k, b) => {
    const { w, d, h } = b;
    k.box('machine', undefined, 0, 0, 0, w, 1.0, d);
    k.box('machine', undefined, 0, h - 1.1, 0, w, 1.1, d);
    // 左右の柱と、その間の暗い作業口
    for (const s of [-1, 1]) k.box('machine', 0xd8e6dc, s * (w / 2 - 0.17), 1.0, 0, 0.34, h - 2.1, d - 0.08);
    k.box('enamel', 0x141716, 0, 1.0, 0, w - 0.66, h - 2.1, d - 0.5);
    k.rod('enamel', 0xc3c8c6, [0, 1.5, 0], [0, h - 1.05, 0], 0.17, 20);
    k.box('steel', undefined, 0, 1.32, 0, w - 0.72, 0.2, d - 0.2);
    k.box('steel', undefined, 0, 0.98, 0, w - 0.72, 0.1, d - 0.12);
    for (const s of [-1, 1]) k.rod('enamel', 0xb9b2a0, [s * (w / 2 - 0.42), 1.05, d / 2 - 0.16], [s * (w / 2 - 0.42), h - 1.1, d / 2 - 0.16], 0.03, 10);
  }],
  [/^旋盤の台/, (k, b) => {
    const { w, d, h } = b;
    k.box('machine', undefined, 0, h - 0.24, 0, w, 0.24, d);
    for (const s of [-1, 1]) k.box('machine', undefined, s * (w / 2 - 0.36), 0, 0, 0.66, h - 0.22, d - 0.14);
    k.box('enamel', 0x1b1f1d, 0, 0, 0, w - 1.3, h - 0.22, d - 0.4);
    k.box('steel', undefined, 0, h - 0.4, 0, w - 1.0, 0.05, d - 0.02);
    for (const s of [-1, 1]) k.box('enamel', 0xc4c8c6, -0.42, h - 0.014, s * 0.17, w - 1.1, 0.016, 0.08);
  }],
  [/^旋盤の主軸台/, (k, b) => {
    const { w, d, h } = b;
    k.box('machine', undefined, 0.09, 0, 0, w - 0.18, h, d);
    // 材料をくわえる爪（心押し台のある西を向く）
    k.rod('enamel', 0xaeb3b1, [-w / 2, h * 0.46, 0], [-w / 2 + 0.2, h * 0.46, 0], 0.17, 24);
    k.rod('enamel', 0x2a2d2c, [-w / 2 - 0.005, h * 0.46, 0], [-w / 2 + 0.03, h * 0.46, 0], 0.045, 14);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.BoxGeometry(0.02, 0.1, 0.05).translate(-w / 2 - 0.004, 0.1, 0).rotateX((i / 3) * Math.PI * 2).translate(0, h * 0.46, 0);
      k.add('enamel', 0x5b605e, g);
    }
  }],
  [/^旋盤の心押し台/, (k, b) => {
    k.box('machine', undefined, 0, 0, 0, b.w, b.h * 0.45, b.d);
    k.box('machine', undefined, 0.02, b.h * 0.4, 0, b.w - 0.06, b.h * 0.6, b.d * 0.6);
  }],
  [/^休憩のベンチ/, (k, b) => {
    for (const s of [-1, 0, 1]) k.box('plank', 0x9fb39a, 0, b.h - 0.03, s * (b.d / 3), b.w, 0.03, b.d / 3 - 0.02);
    for (const s of [-1, 1]) { k.box('enamel', 0x5b605e, s * (b.w / 2 - 0.18), 0, 0, 0.05, b.h - 0.03, b.d - 0.08); }
  }],
  [/^台車/, (k, b) => {
    k.box('enamel', 0x3f6f6a, 0, b.h - 0.07, 0, b.w, 0.07, b.d);
    k.box('fabric', 0x33383a, 0, b.h - 0.006, 0, b.w - 0.06, 0.008, b.d - 0.06);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { wheel(k, sx * (b.w / 2 - 0.16), 0.085, sz * (b.d / 2 - 0.1), 0.085, 0.04, 'z'); k.box('steel', undefined, sx * (b.w / 2 - 0.16), 0.13, sz * (b.d / 2 - 0.1), 0.09, b.h - 0.2, 0.08); }
  }],
  [/^丸椅子/, stool],
  [/^屋根の上のバケツ/, (k, b) => {
    const r = b.w / 2;
    k.turn('enamel', 0x7f9fa0, 0, 0, [[0, 0], [r * 0.72, 0], [r * 0.95, b.h - 0.02], [r, b.h], [r * 0.93, b.h], [r * 0.7, 0.05], [0, 0.05]]);
    k.turn('enamel', 0x27343a, 0, 0, [[r * 0.88, b.h - 0.05], [0, b.h - 0.05]], 24);
  }],
  [/^庇の植木鉢/, (k, b) => pot(k, b.w / 2, b.h, 0xa9603f)],
  [/^万力/, (k, b) => {
    k.box('enamel', 0x4f5f58, 0, 0, 0, b.w * 0.8, b.h * 0.4, b.d * 0.7);
    for (const s of [-1, 1]) k.box('enamel', 0x4f5f58, 0, b.h * 0.35, s * (b.d / 2 - 0.05), b.w, b.h * 0.65, 0.08);
    k.rod('enamel', 0xb4b8b6, [0, b.h * 0.55, -b.d / 2], [0, b.h * 0.55, b.d / 2], 0.02, 10);
  }],
];

const HOUSE_BOXES: ReadonlyArray<readonly [RegExp, BoxModel]> = [
  [/^観葉植物の鉢/, (k, b) => pot(k, b.w / 2, b.h, 0x8c9a86)],
  [/^棚の植木鉢/, (k, b) => pot(k, b.w / 2, b.h, 0xa9603f)],
  [/^(ゴミ箱|傘立て)/, (k, b) => {
    const r = b.w / 2;
    k.turn('enamel', /傘/.test(b.name) ? 0x6b7a70 : 0x74706a, 0, 0, [[0, 0], [r * 0.82, 0], [r * 0.98, b.h - 0.015], [r, b.h], [r * 0.93, b.h], [r * 0.8, 0.05], [0, 0.05]]);
  }],
  // 縁側：細い板を並べる
  [/^縁側$/, (k, b) => {
    const n = 9;
    const d = b.d / n;
    for (let i = 0; i < n; i++) k.box('plank', i % 2 ? 0xb9936a : 0xc09b72, 0, 0, -b.d / 2 + d * (i + 0.5), b.w, b.h, d - 0.006);
  }],
  [/^ペンダント照明$/, (k, b) => {
    const r = b.w / 2;
    k.turn('enamel', 0xe9dcc0, 0, 0, [[r, 0], [r * 0.96, 0.06], [r * 0.5, b.h - 0.06], [0.05, b.h], [0, b.h]]);
    k.turn('enamel', 0xfff1cf, 0, 0, [[0, 0.02], [r * 0.93, 0.02]], 28);
  }],
];

const FOREST_ROUND: ReadonlyArray<readonly [RegExp, RoundModel]> = [
  // 石の猫：社の両わきで、背中を丸めて座っている
  [/^石の猫/, (k, s, h) => {
    const inward = s.x < 0 ? 0.035 : -0.035; // 2匹とも、すこし内を向く
    k.ball('rock', 0xd6d2c6, 0, h * 0.24, -0.04, 0.15, h * 0.24, 0.17);
    k.ball('rock', 0xd6d2c6, 0, h * 0.42, 0.0, 0.115, h * 0.27, 0.125);
    k.ball('rock', 0xd6d2c6, inward, h * 0.76, 0.035, 0.115, 0.1, 0.105);
    k.ball('rock', 0xd6d2c6, inward, h * 0.725, 0.12, 0.05, 0.036, 0.04);
    for (const e of [-1, 1]) {
      k.rod('rock', 0xd6d2c6, [inward + e * 0.066, h * 0.85, 0.02], [inward + e * 0.08, h * 0.995, 0.02], 0.042, 4, 0.002);
      k.rod('rock', 0xd6d2c6, [e * 0.055, 0.03, 0.12], [e * 0.05, h * 0.42, 0.08], 0.038, 10, 0.032);
      k.ball('rock', 0xd6d2c6, e * 0.055, 0.03, 0.145, 0.04, 0.03, 0.045, 10);
      k.ball('enamel', 0x2c2b27, inward + e * 0.045, h * 0.78, 0.128, 0.011, 0.014, 0.008, 8);
    }
    k.rod('fabric', 0xa8402f, [inward * 0.6, h * 0.6, 0.02], [inward * 0.6, h * 0.64, 0.022], 0.104, 18, 0.1);
    k.ball('enamel', 0xc9a43a, inward * 0.6, h * 0.59, 0.125, 0.02, 0.02, 0.02, 10);
  }],
  [/^石灯籠の台/, (k, s, h) => k.turn('rock', 0xc9c6ba, 0, 0, [[s.r, 0], [s.r, h * 0.45], [s.r * 0.82, h * 0.6], [s.r * 0.6, h], [0, h]], 6)],
  [/^石灯籠のさお/, (k, s, h) => k.turn('rock', 0xc9c6ba, 0, 0, [[s.r, 0], [s.r * 0.82, h * 0.1], [s.r * 0.78, h * 0.45], [s.r * 0.95, h * 0.48], [s.r * 0.95, h * 0.54], [s.r * 0.78, h * 0.58], [s.r * 0.82, h * 0.86], [s.r, h]], 18)],
  [/^石灯籠の火袋/, (k, s, h) => {
    k.turn('rock', 0xc9c6ba, 0, 0, [[0, 0], [s.r, 0], [s.r, h * 0.24], [s.r * 0.78, h * 0.27], [s.r * 0.78, h * 0.9], [s.r * 0.9, h], [0, h]], 6);
    for (const a of [0, Math.PI]) {
      const g = new THREE.BoxGeometry(0.15, h * 0.42, 0.02).translate(0, h * 0.58, s.r * 0.69).rotateY(a);
      k.add('enamel', 0x14130f, g);
    }
  }],
  [/^石灯籠の笠/, (k, s, h) => {
    k.turn('rock', 0xc9c6ba, 0, 0, [[0, 0], [s.r * 0.94, 0], [s.r, h * 0.42], [s.r * 0.5, h * 0.9], [s.r * 0.22, h], [0, h]], 6);
    k.turn('rock', 0xc9c6ba, 0, 0, [[0.05, h - 0.01], [0.075, h + 0.05], [0.055, h + 0.11], [0, h + 0.17]], 14);
  }],
  [/^竹/, (k, s, h) => {
    const line: Array<[number, number]> = [];
    const joint = 0.36 + ((Math.abs(s.z * 7.3) % 1) * 0.1);
    for (let y = 0; y < h; y += joint) {
      const r = s.r * (1 - (y / h) * 0.45);
      line.push([r * 0.94, y], [r * 0.94, Math.min(h, y + joint - 0.03)], [r * 1.08, Math.min(h, y + joint - 0.016)], [r * 0.94, Math.min(h, y + joint - 0.004)]);
    }
    k.turn('enamel', [0x7f9a4e, 0x8da356, 0x6f8c48][Math.floor(Math.abs(s.x * 13)) % 3], 0, 0, line, 9);
  }],
  [/^植木鉢/, (k, s, h) => pot(k, s.r, h, 0xa9603f)],
];

const FACTORY_ROUND: ReadonlyArray<readonly [RegExp, RoundModel]> = [
  [/^集じん機/, (k, s, h) => {
    const r = s.r;
    k.turn('enamel', 0x8fa39b, 0, 0, [[r * 0.62, 0], [r * 0.62, 0.75], [r * 0.3, 0.85], [r * 0.3, 1.05], [r * 0.98, 1.95], [r, 2.0], [r, h - 0.06], [r * 0.97, h], [0, h]], 32);
    for (const y of [2.02, 2.9, h - 0.08]) k.turn('steel', undefined, 0, 0, [[r * 0.99, y], [r * 1.015, y + 0.012], [r * 1.015, y + 0.05], [r * 0.99, y + 0.062]], 32);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.5; k.rod('steel', undefined, [Math.cos(a) * r * 0.9, 0, Math.sin(a) * r * 0.9], [Math.cos(a) * r * 0.92, 2.05, Math.sin(a) * r * 0.92], 0.035, 8); }
  }],
  [/^植木鉢/, (k, s, h) => pot(k, s.r, h, 0xa9603f)],
];

const BOXES: Record<string, typeof FOREST_BOXES> = { forest: FOREST_BOXES, factory: FACTORY_BOXES, house: HOUSE_BOXES };
const ROUNDS: Record<string, typeof FOREST_ROUND> = { forest: FOREST_ROUND, factory: FACTORY_ROUND };

/** 箱を部品から組み立てる。決めていない物は null（素直な箱として描く） */
export function boxModel(stageId: string, b: BoxDef): Part[] | null {
  const hit = BOXES[stageId]?.find(([on]) => on.test(b.name));
  if (!hit) return null;
  const k = new Kit(b.x, b.top - b.h, b.z, Math.abs(b.x * 0.37 + b.z * 0.61) % 1);
  hit[1](k, b);
  return k.parts;
}

export function roundModel(stageId: string, s: SolidDef): Part[] | null {
  if (s.kind !== 'cylinder') return null;
  const hit = ROUNDS[stageId]?.find(([on]) => on.test(s.name));
  if (!hit) return null;
  const k = new Kit(s.x, s.bottom, s.z, Math.abs(s.x * 0.37 + s.z * 0.61) % 1);
  hit[1](k, s, s.top - s.bottom);
  return k.parts;
}
