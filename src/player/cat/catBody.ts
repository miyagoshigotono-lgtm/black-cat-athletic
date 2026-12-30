import * as THREE from 'three';

/**
 * 猫の体の形。丸みのある部品（楕円体・先細りの筒）をなめらかにつないだ距離関数を作り、
 * その表面を網目にする。骨との結び付き（ウェイト）も、骨からの近さで自動的に決める。
 *
 * 座標：原点 = 当たり判定の箱の中心、猫は -Z を向く。足裏は y = -0.13。
 */
type V = [number, number, number];

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const step = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** 骨の一覧。rest は付け根の位置、tip は先の位置（ウェイトを決める線分にも使う） */
export interface BoneDef { name: string; parent: string | null; rest: V; tip: V }

export const TAIL_BONES = 7;
export const TAIL_STEP = 0.034;

const legs = (side: 'L' | 'R', x: number): BoneDef[] => [
  { name: `FU${side}`, parent: 'chest', rest: [x * 0.034, 0.015, -0.085], tip: [x * 0.036, -0.04, -0.068] },
  { name: `FM${side}`, parent: `FU${side}`, rest: [x * 0.036, -0.04, -0.068], tip: [x * 0.034, -0.1, -0.088] },
  { name: `FP${side}`, parent: `FM${side}`, rest: [x * 0.034, -0.1, -0.088], tip: [x * 0.034, -0.12, -0.103] },
  { name: `HU${side}`, parent: 'pelvis', rest: [x * 0.03, 0.035, 0.1], tip: [x * 0.037, -0.03, 0.072] },
  { name: `HM${side}`, parent: `HU${side}`, rest: [x * 0.037, -0.03, 0.072], tip: [x * 0.034, -0.072, 0.132] },
  { name: `HP${side}`, parent: `HM${side}`, rest: [x * 0.034, -0.072, 0.132], tip: [x * 0.034, -0.12, 0.112] },
];

/** 下書き（細身の体）の骨。体型を変える前の座標で、毛の長さ・模様・ウェイトを決めるのに使う */
const DRAFT_BONES: readonly BoneDef[] = [
  { name: 'hub', parent: null, rest: [0, 0.05, 0.02], tip: [0, 0.05, 0.03] },
  { name: 'pelvis', parent: 'hub', rest: [0, 0.05, 0.05], tip: [0, 0.04, 0.14] },
  { name: 'chest', parent: 'hub', rest: [0, 0.05, -0.01], tip: [0, 0.035, -0.1] },
  { name: 'neck', parent: 'chest', rest: [0, 0.062, -0.11], tip: [0, 0.095, -0.15] },
  { name: 'head', parent: 'neck', rest: [0, 0.1, -0.155], tip: [0, 0.108, -0.2] },
  ...legs('L', -1),
  ...legs('R', 1),
  ...Array.from({ length: TAIL_BONES }, (_, i): BoneDef => ({
    name: `tail${i}`, parent: i === 0 ? 'pelvis' : `tail${i - 1}`,
    rest: [0, 0.072, 0.158 + i * TAIL_STEP], tip: [0, 0.072, 0.158 + (i + 1) * TAIL_STEP],
  })),
];

/**
 * 体型：下書きの座標を、日本の猫らしいずんぐりした体つきの座標へ移す。
 * 頭は大きく丸顔、胴は太く短く腹が低い、脚は短め、尾は短め。足裏の高さ（y = -0.13）は変えない。
 * 骨・顔の部品・体の表面のすべてに同じ変形をかけるので、互いにずれない。
 */
export function shape([x, y, z]: V): V {
  const head = step(-0.12, -0.162, z) * step(0.045, 0.078, y);
  // 腹と、ひじ・ひざを下げる（足先と背中はそのまま）
  const low = step(0.055, -0.025, y) * step(-0.122, -0.03, y);
  // ほおは耳の辺りより広げて、下ぶくれの丸顔にする
  const cheek = step(0.135, 0.098, y);
  const wide = 1.05 + (0.11 + 0.1 * cheek) * head;
  let Y = y - 0.027 * low;
  let Z = z > 0.158 ? 0.158 * 0.93 + (z - 0.158) * 0.72 : z * 0.93;
  // 額は平たく、頭全体を少し低く構える
  Y += ((y - 0.105) * 0.1 - 0.006 - Math.max(0, y - 0.128) * 0.45) * head;
  // 鼻先は短く
  Z += (0.004 + Math.max(0, -0.19 - z) * 0.08) * head;
  return [x * (z > 0.158 ? 1 : wide), Y, Z];
}

/** 骨の一覧（体型を変えた後の、実際に使う位置） */
export const BONES: readonly BoneDef[] = DRAFT_BONES.map((b) => ({ ...b, rest: shape(b.rest), tip: shape(b.tip) }));

// ---------- 距離関数 ----------
const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

function ellipsoid(x: number, y: number, z: number, c: V, r: V): number {
  const px = (x - c[0]) / r[0];
  const py = (y - c[1]) / r[1];
  const pz = (z - c[2]) / r[2];
  const k0 = Math.hypot(px, py, pz);
  const k1 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
}

/** 先細りの筒 */
function limb(x: number, y: number, z: number, a: V, b: V, ra: number, rb: number): number {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(x - a[0] - bx * t, y - a[1] - by * t, z - a[2] - bz * t) - (ra + (rb - ra) * t);
}

/** 体の表面までの距離。左右対称なので x は絶対値で考える（尾の先までを含む） */
function body(x0: number, y: number, z: number): number {
  const x = Math.abs(x0);
  // 胴：胸・腹・腰。背はゆるく反り、腹は後ろへ向かって引き締まる
  let d = ellipsoid(x, y, z, [0, 0.032, -0.062], [0.048, 0.058, 0.08]);
  d = smin(d, ellipsoid(x, y, z, [0, 0.043, 0.028], [0.049, 0.05, 0.09]), 0.03);
  d = smin(d, ellipsoid(x, y, z, [0, 0.042, 0.108], [0.048, 0.052, 0.06]), 0.03);
  // 首と頭
  d = smin(d, limb(x, y, z, [0, 0.052, -0.105], [0, 0.098, -0.155], 0.041, 0.035), 0.03);
  let head = ellipsoid(x, y, z, [0, 0.112, -0.168], [0.039, 0.036, 0.038]);
  head = smin(head, ellipsoid(x, y, z, [0.02, 0.099, -0.183], [0.02, 0.0165, 0.018]), 0.012); // ほお
  head = smin(head, ellipsoid(x, y, z, [0.0078, 0.0965, -0.2085], [0.0112, 0.0088, 0.0105]), 0.006); // 口もとのふくらみ
  head = smin(head, ellipsoid(x, y, z, [0, 0.108, -0.2025], [0.0085, 0.0085, 0.0135]), 0.01); // 鼻すじ
  head = smin(head, ellipsoid(x, y, z, [0, 0.0865, -0.2], [0.0105, 0.0065, 0.0115]), 0.008); // あご
  d = smin(d, head, 0.014);
  // 前脚
  let f = limb(x, y, z, [0.031, 0.026, -0.082], [0.036, -0.036, -0.069], 0.029, 0.0195);
  f = smin(f, limb(x, y, z, [0.036, -0.036, -0.069], [0.034, -0.1, -0.088], 0.0185, 0.013), 0.012);
  f = smin(f, ellipsoid(x, y, z, [0.034, -0.1185, -0.098], [0.0155, 0.0112, 0.0195]), 0.012);
  d = smin(d, f, 0.02);
  // 後脚：太もも → すね → かかとから先
  let b = limb(x, y, z, [0.027, 0.03, 0.105], [0.036, -0.026, 0.076], 0.039, 0.025);
  b = smin(b, limb(x, y, z, [0.037, -0.03, 0.074], [0.034, -0.072, 0.13], 0.022, 0.0135), 0.016);
  b = smin(b, limb(x, y, z, [0.034, -0.072, 0.13], [0.034, -0.112, 0.118], 0.0128, 0.012), 0.01);
  b = smin(b, ellipsoid(x, y, z, [0.034, -0.1188, 0.105], [0.015, 0.011, 0.0215]), 0.012);
  d = smin(d, b, 0.02);
  // 尾
  const end = 0.158 + TAIL_BONES * TAIL_STEP - 0.012;
  d = smin(d, limb(x, y, z, [0, 0.07, 0.15], [0, 0.072, end], 0.0145, 0.0115), 0.014);
  return d;
}

export interface CatGeometry {
  /** 肌（毛の土台） */
  core: THREE.BufferGeometry;
  /** 毛の層をまとめた形 */
  fur: THREE.BufferGeometry;
}

/** 目の位置（毛をよけるのにも使う） */
export const EYE: V = [0.0178, 0.1165, -0.1965];


/** 毛の長さ [m]。顔・足先は短く、腹・尾は長い */
function furLength(x: number, y: number, z: number): number {
  if (z > 0.165) return 0.0135;
  let l = 0.0095 + 0.003 * step(0.03, -0.01, y);
  const leg = step(-0.005, -0.05, y);
  l += (0.0062 - 0.004 * step(-0.05, -0.115, y) - l) * leg;
  if (z < -0.13 && y > 0.05) {
    l = 0.0095 - 0.0062 * step(-0.145, -0.185, z);
    const eye = Math.hypot(Math.abs(x) - EYE[0], y - EYE[1], z - EYE[2]);
    l *= 0.12 + 0.88 * step(0.0095, 0.018, eye);
    l *= 0.15 + 0.85 * step(0.006, 0.016, Math.hypot(x, y - 0.107, z + 0.214));
  }
  return l;
}

/** 毛の流れる向き */
function comb(y: number, z: number): V {
  if (z > 0.165) return [0, -0.1, 1];
  const leg = step(0.01, -0.045, y);
  return [0, -0.35 - 0.65 * leg, 1 - 0.85 * leg];
}

export function buildCatGeometry(grid: number, shells: number): CatGeometry {
  const min: V = [-0.078, -0.137, -0.226];
  const max: V = [0.078, 0.158, 0.158 + TAIL_BONES * TAIL_STEP + 0.01];
  const nx = Math.ceil((max[0] - min[0]) / grid) + 1;
  const ny = Math.ceil((max[1] - min[1]) / grid) + 1;
  const nz = Math.ceil((max[2] - min[2]) / grid) + 1;
  const val = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    const z = min[2] + k * grid;
    const y = min[1] + j * grid;
    for (let i = 0; i < nx; i++) val[at(i, j, k)] = body(min[0] + i * grid, y, z);
  }

  // 表面をまたぐ升目ごとに頂点を1つ置き、隣どうしをつないで面にする
  const pos: number[] = [];
  const index: number[] = [];
  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const e = 0.0012;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) if (val[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) neg++;
    if (neg === 0 || neg === 8) continue;
    // 升目の中心から、距離関数に沿って表面まで寄せる
    let x = min[0] + (i + 0.5) * grid;
    let y = min[1] + (j + 0.5) * grid;
    let z = min[2] + (k + 0.5) * grid;
    for (let it = 0; it < 3; it++) {
      const d = body(x, y, z);
      const g = gradient(x, y, z, e);
      x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    }
    cell[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[at(i, j, k)] < 0;
    if (s !== val[at(i + 1, j, k)] < 0) quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)], !s);
    if (s !== val[at(i, j + 1, k)] < 0) quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)], !s);
    if (s !== val[at(i, j, k + 1)] < 0) quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)], !s);
  }

  const n = pos.length / 3;
  const nor = new Float32Array(n * 3);
  const len = new Float32Array(n);
  const flow = new Float32Array(n * 3);
  const skinI = new Uint16Array(n * 4);
  const skinW = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    nor.set(gradient(x, y, z, e), v * 3);
    len[v] = furLength(x, y, z);
    flow.set(comb(y, z), v * 3);
    weights(x, y, z, v, skinI, skinW);
  }

  // 模様は下書きの座標で決めるので、変形する前の位置も持たせる
  const rest = new Float32Array(pos);
  for (let v = 0; v < n; v++) {
    const q = shape([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]);
    for (let c = 0; c < 3; c++) pos[v * 3 + c] = q[c];
  }

  const core = new THREE.BufferGeometry();
  core.setAttribute('aRest', new THREE.BufferAttribute(rest, 3));
  core.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  core.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  core.setAttribute('skinIndex', new THREE.BufferAttribute(skinI, 4));
  core.setAttribute('skinWeight', new THREE.BufferAttribute(skinW, 4));
  core.setIndex(index);
  core.computeVertexNormals();
  nor.set(core.getAttribute('normal').array);

  // 毛の層：同じ形を shells 枚重ね、内側から外側の順に並べる
  const P = new Float32Array(n * 3 * shells);
  const N = new Float32Array(n * 3 * shells);
  const R = new Float32Array(n * 3 * shells);
  const F = new Float32Array(n * 3 * shells);
  const S = new Float32Array(n * 2 * shells);
  const I = new Uint16Array(n * 4 * shells);
  const W = new Float32Array(n * 4 * shells);
  const T = new Uint32Array(index.length * shells);
  for (let s = 0; s < shells; s++) {
    P.set(pos, n * 3 * s);
    N.set(nor, n * 3 * s);
    R.set(rest, n * 3 * s);
    F.set(flow, n * 3 * s);
    I.set(skinI, n * 4 * s);
    W.set(skinW, n * 4 * s);
    for (let v = 0; v < n; v++) {
      S[(n * s + v) * 2] = (s + 1) / shells;
      S[(n * s + v) * 2 + 1] = len[v];
    }
    for (let t = 0; t < index.length; t++) T[index.length * s + t] = index[t] + n * s;
  }
  const fur = new THREE.BufferGeometry();
  fur.setAttribute('position', new THREE.BufferAttribute(P, 3));
  fur.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  fur.setAttribute('aRest', new THREE.BufferAttribute(R, 3));
  fur.setAttribute('aFlow', new THREE.BufferAttribute(F, 3));
  fur.setAttribute('aShell', new THREE.BufferAttribute(S, 2));
  fur.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4));
  fur.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
  fur.setIndex(new THREE.BufferAttribute(T, 1));
  return { core, fur };
}

function gradient(x: number, y: number, z: number, e: number): V {
  const gx = body(x + e, y, z) - body(x - e, y, z);
  const gy = body(x, y + e, z) - body(x, y - e, z);
  const gz = body(x, y, z + e) - body(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

/** 近い骨ほど強く結び付ける（上位4本） */
function weights(x: number, y: number, z: number, v: number, idx: Uint16Array, w: Float32Array): void {
  const best: Array<[number, number]> = [];
  DRAFT_BONES.forEach((b, i) => {
    const leg = /^[FH][UMP]/.test(b.name);
    if (leg && Math.sign(b.rest[0]) !== Math.sign(x) && Math.abs(x) > 1e-4) return; // 反対側の脚には付けない
    if (b.name.startsWith('tail') && z < 0.15) return;
    if (!b.name.startsWith('tail') && z > 0.185) return;
    const d = Math.max(0, limb(x, y, z, b.rest, b.tip, 0, 0));
    // 胴の骨は太いので、その分だけ近いとみなす
    const thick = leg ? 0.006 : b.name.startsWith('tail') ? 0 : b.name === 'head' ? 0.03 : 0.022;
    best.push([i, 1 / (Math.max(0.0015, d - thick) ** 3)]);
  });
  best.sort((a, b) => b[1] - a[1]);
  const top = best.slice(0, 4);
  const sum = top.reduce((s, t) => s + t[1], 0);
  top.forEach(([i, k], c) => { idx[v * 4 + c] = i; w[v * 4 + c] = k / sum; });
}
