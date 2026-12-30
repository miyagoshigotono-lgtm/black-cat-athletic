import * as THREE from 'three';
import type { BoxDef } from '../stages/stageTypes';
import { seeded } from './noise';

/**
 * 物の面に描き込む細部（継ぎ目・引き出し・ラベル・貼り紙・汚れ）。
 * 1ステージ分を1枚の大きな絵（アトラス）に並べ、下地の質感の上へ1回の描画で重ねる。
 * スマホでも、描く回数を増やさずに物の見分けが付くようにするため。
 */
export const MINCHO = "'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', 'Noto Serif CJK JP', serif";
export const GOTHIC = "'Hiragino Sans', 'Yu Gothic', 'Noto Sans JP', 'Noto Sans CJK JP', sans-serif";

/** メートル単位で描ける筆。原点は面の左上、下が +y */
export class Pen {
  readonly rand: () => number;

  constructor(readonly x: CanvasRenderingContext2D, readonly w: number, readonly h: number, seed: number) {
    this.rand = seeded(seed);
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    this.x.fillStyle = color;
    this.x.fillRect(x, y, w, h);
  }

  frame(x: number, y: number, w: number, h: number, color: string, line = 0.004): void {
    this.x.strokeStyle = color;
    this.x.lineWidth = line;
    this.x.strokeRect(x, y, w, h);
  }

  line(x0: number, y0: number, x1: number, y1: number, color: string, width = 0.004): void {
    this.x.strokeStyle = color;
    this.x.lineWidth = width;
    this.x.beginPath();
    this.x.moveTo(x0, y0);
    this.x.lineTo(x1, y1);
    this.x.stroke();
  }

  dot(x: number, y: number, r: number, color: string): void {
    this.x.fillStyle = color;
    this.x.beginPath();
    this.x.arc(x, y, r, 0, 7);
    this.x.fill();
  }

  /** 文字。y は文字の中心。長すぎるときは幅 max に収める */
  text(s: string, x: number, y: number, size: number, color: string, o: { font?: string; weight?: number; align?: CanvasTextAlign; max?: number; upright?: boolean } = {}): void {
    const c = this.x;
    c.save();
    c.translate(x, y);
    // 小さすぎる文字の大きさは丸められてしまうので、拡大して描く
    const k = size / 100;
    c.scale(k, k);
    c.font = `${o.weight ?? 600} 100px ${o.font ?? GOTHIC}`;
    c.fillStyle = color;
    c.textBaseline = 'middle';
    c.textAlign = o.align ?? 'center';
    if (o.upright) [...s].forEach((ch, i) => c.fillText(ch, 0, i * 108));
    else c.fillText(s, 0, 0, o.max ? o.max / k : undefined);
    c.restore();
  }

  /** 奥まった板（扉・引き出し・点検口）。上と左に影、下と右に光 */
  panel(x: number, y: number, w: number, h: number, depth = 0.006): void {
    this.frame(x, y, w, h, 'rgba(10,8,6,0.62)', depth * 0.8);
    this.line(x + depth, y + depth, x + w - depth, y + depth, 'rgba(255,255,255,0.26)', depth * 0.6);
    this.line(x + depth, y + depth, x + depth, y + h - depth, 'rgba(255,255,255,0.16)', depth * 0.6);
    this.line(x + depth, y + h - depth, x + w - depth, y + h - depth, 'rgba(0,0,0,0.24)', depth * 0.8);
  }

  bolt(x: number, y: number, r = 0.012): void {
    this.dot(x + r * 0.2, y + r * 0.35, r * 1.25, 'rgba(0,0,0,0.42)');
    this.dot(x, y, r, 'rgba(150,152,150,0.9)');
    this.dot(x - r * 0.3, y - r * 0.3, r * 0.45, 'rgba(255,255,255,0.5)');
  }

  bolts(x: number, y: number, w: number, h: number, r = 0.012): void {
    for (const [a, b] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) this.bolt(a, b, r);
  }

  /** 横長の通気口 */
  vents(x: number, y: number, w: number, rows: number, gap = 0.028): void {
    for (let i = 0; i < rows; i++) {
      this.rect(x, y + i * gap, w, gap * 0.42, 'rgba(8,8,8,0.72)');
      this.rect(x, y + i * gap + gap * 0.42, w, gap * 0.14, 'rgba(255,255,255,0.28)');
    }
  }

  /** 黄と黒の縞 */
  hazard(x: number, y: number, w: number, h: number): void {
    const c = this.x;
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    this.rect(x, y, w, h, 'rgba(206,158,34,0.92)');
    c.fillStyle = 'rgba(26,24,22,0.92)';
    for (let i = -h; i < w + h; i += h * 1.5) {
      c.beginPath();
      c.moveTo(x + i, y + h);
      c.lineTo(x + i + h, y);
      c.lineTo(x + i + h * 1.7, y);
      c.lineTo(x + i + h * 0.7, y + h);
      c.fill();
    }
    c.restore();
    this.wear(x, y, w, h, 40, 'erase');
  }

  /** 塗装のかすれ（erase：下地が見える）か、こすれ跡（dark） */
  wear(x: number, y: number, w: number, h: number, count: number, mode: 'erase' | 'dark'): void {
    const c = this.x;
    c.save();
    if (mode === 'erase') c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < count; i++) {
      const px = x + this.rand() * w;
      const py = y + this.rand() * h;
      const r = 0.002 + this.rand() ** 3 * 0.02;
      c.fillStyle = mode === 'erase' ? `rgba(0,0,0,${0.4 + this.rand() * 0.6})` : `rgba(30,22,14,${0.08 + this.rand() * 0.16})`;
      c.beginPath();
      c.ellipse(px, py, r * (1 + this.rand() * 2), r, this.rand() * 3, 0, 7);
      c.fill();
    }
    c.restore();
  }

  /** 足元に溜まる汚れと、角の黒ずみ */
  grime(strength = 0.4): void {
    const c = this.x;
    const g = c.createLinearGradient(0, this.h * 0.55, 0, this.h);
    g.addColorStop(0, 'rgba(38,30,22,0)');
    g.addColorStop(1, `rgba(38,30,22,${strength})`);
    c.fillStyle = g;
    c.fillRect(0, 0, this.w, this.h);
    for (let i = 0; i < this.w * 9; i++) {
      const px = this.rand() * this.w;
      const len = 0.05 + this.rand() * this.h * 0.35;
      const top = this.rand() * 0.06;
      const d = c.createLinearGradient(0, top, 0, top + len);
      d.addColorStop(0, `rgba(50,34,20,${0.12 + this.rand() * 0.14})`);
      d.addColorStop(1, 'rgba(50,34,20,0)');
      c.fillStyle = d;
      c.fillRect(px, top, 0.004 + this.rand() * 0.012, len);
    }
  }

  /** 紙：少し黄ばみ、端が反った影 */
  sheet(x: number, y: number, w: number, h: number, color = '#efe9da', tape = true): void {
    this.rect(x + 0.006, y + 0.008, w, h, 'rgba(0,0,0,0.3)');
    this.rect(x, y, w, h, color);
    const g = this.x.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(120,96,50,0.2)');
    this.x.fillStyle = g;
    this.x.fillRect(x, y, w, h);
    if (tape) for (const px of [x - 0.012, x + w - 0.035]) this.rect(px, y - 0.012, 0.047, 0.026, 'rgba(226,212,166,0.72)');
  }

  /** 猫の顔のしるし（山ねこ精機の社章にも使う） */
  cat(x: number, y: number, r: number, color: string): void {
    const c = this.x;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x - r * 0.95, y - r * 1.05);
    c.lineTo(x - r * 0.3, y - r * 0.68);
    c.lineTo(x + r * 0.3, y - r * 0.68);
    c.lineTo(x + r * 0.95, y - r * 1.05);
    c.bezierCurveTo(x + r * 1.25, y + r * 0.2, x + r * 0.8, y + r * 0.8, x, y + r * 0.8);
    c.bezierCurveTo(x - r * 0.8, y + r * 0.8, x - r * 1.25, y + r * 0.2, x - r * 0.95, y - r * 1.05);
    c.fill();
    c.save();
    c.globalCompositeOperation = 'destination-out';
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(x + s * r * 0.42, y - r * 0.02, r * 0.13, r * 0.17, 0, 0, 7); c.fill(); }
    c.beginPath(); c.arc(x, y + r * 0.28, r * 0.08, 0, 7); c.fill();
    c.restore();
  }

  /** 肉球の跡 */
  paw(x: number, y: number, r: number, color: string): void {
    this.x.fillStyle = color;
    this.x.beginPath();
    this.x.ellipse(x, y + r * 0.35, r * 0.62, r * 0.5, 0, 0, 7);
    this.x.fill();
    for (const [a, b] of [[-0.72, -0.12], [-0.27, -0.55], [0.27, -0.55], [0.72, -0.12]]) this.dot(x + a * r, y + b * r, r * 0.25, color);
  }

  /** 藍の布の柄：青海波 */
  waves(x: number, y: number, w: number, h: number, r: number, color: string): void {
    const c = this.x;
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.strokeStyle = color;
    for (let j = 0; j * r * 0.5 < h + r; j++) for (let i = -1; i * r * 2 < w + r * 2; i++) {
      for (const k of [0.95, 0.66, 0.36]) {
        c.lineWidth = r * 0.07;
        c.beginPath();
        c.arc(x + i * r * 2 + (j % 2) * r, y + j * r * 0.5, r * k, Math.PI * 1.17, Math.PI * 1.83);
        c.stroke();
      }
    }
    c.restore();
  }
}

export type Side = 'n' | 's' | 'e' | 'w' | 't';
/** 面：左上の角・横向き・下向きの単位ベクトルと大きさ [m] */
export interface Face { corner: THREE.Vector3; right: THREE.Vector3; down: THREE.Vector3; w: number; h: number }

/** 箱の1つの面（外から見て左上が角） */
export function faceOf(b: Pick<BoxDef, 'x' | 'z' | 'w' | 'd' | 'top' | 'h'>, side: Side): Face {
  const [hw, hd] = [b.w / 2, b.d / 2];
  const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  switch (side) {
    case 's': return { corner: v(b.x - hw, b.top, b.z + hd), right: v(1, 0, 0), down: v(0, -1, 0), w: b.w, h: b.h };
    case 'n': return { corner: v(b.x + hw, b.top, b.z - hd), right: v(-1, 0, 0), down: v(0, -1, 0), w: b.w, h: b.h };
    case 'e': return { corner: v(b.x + hw, b.top, b.z + hd), right: v(0, 0, -1), down: v(0, -1, 0), w: b.d, h: b.h };
    case 'w': return { corner: v(b.x - hw, b.top, b.z - hd), right: v(0, 0, 1), down: v(0, -1, 0), w: b.d, h: b.h };
    case 't': return { corner: v(b.x - hw, b.top, b.z - hd), right: v(1, 0, 0), down: v(0, 0, 1), w: b.w, h: b.d };
  }
}

interface Cell { u0: number; v0: number; u1: number; v1: number }

/** アトラス。同じ絵は1つの場所を使い回す */
export class Atlas {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly cells = new Map<string, Cell>();
  private penX = 2;
  private penY = 2;
  private row = 0;
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];

  constructor(private readonly size: number, private readonly perMeter: number) {
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** 面 f の (x, y) から w × h [m] の所へ、draw で描いた絵を貼る。key が同じなら絵は1回だけ描く */
  put(key: string, f: Face, draw: (p: Pen, name: string) => void, area?: { x: number; y: number; w: number; h: number; scale?: number }): void {
    const a = area ?? { x: 0, y: 0, w: f.w, h: f.h };
    const cell = this.cell(`${key}/${a.w.toFixed(2)}x${a.h.toFixed(2)}`, a.w, a.h, a.scale ?? 1, draw);
    if (!cell) return;
    const n = new THREE.Vector3().crossVectors(f.down, f.right);
    const lift = n.clone().multiplyScalar(0.0025);
    const at = (x: number, y: number): THREE.Vector3 => f.corner.clone().addScaledVector(f.right, x).addScaledVector(f.down, y).add(lift);
    this.quad(at(a.x, a.y), at(a.x + a.w, a.y), at(a.x, a.y + a.h), at(a.x + a.w, a.y + a.h), [n, n], cell);
  }

  /** 円柱の側面に巻く。angle は向き（+Z が 0）、arc は巻く角度 */
  wrap(key: string, c: { x: number; z: number; r: number }, top: number, h: number, angle: number, arc: number, draw: (p: Pen, name: string) => void, scale = 1): void {
    const w = c.r * arc;
    const cell = this.cell(`${key}/${w.toFixed(2)}x${h.toFixed(2)}`, w, h, scale, draw);
    if (!cell) return;
    const steps = Math.max(2, Math.ceil(arc / 0.3));
    const r = c.r + 0.003;
    for (let i = 0; i < steps; i++) {
      const [t0, t1] = [i / steps, (i + 1) / steps];
      const n = [t0, t1].map((t) => { const a = angle + (t - 0.5) * arc; return new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); });
      const p = (k: number, y: number): THREE.Vector3 => new THREE.Vector3(c.x + n[k].x * r, y, c.z + n[k].z * r);
      const sub = { u0: cell.u0 + (cell.u1 - cell.u0) * t0, u1: cell.u0 + (cell.u1 - cell.u0) * t1, v0: cell.v0, v1: cell.v1 };
      this.quad(p(0, top), p(1, top), p(0, top - h), p(1, top - h), [n[0], n[1]], sub);
    }
  }

  private quad(tl: THREE.Vector3, tr: THREE.Vector3, bl: THREE.Vector3, br: THREE.Vector3, n: THREE.Vector3[], c: Cell): void {
    for (const [p, u, v, k] of [[tl, c.u0, c.v0, 0], [bl, c.u0, c.v1, 0], [br, c.u1, c.v1, 1], [tl, c.u0, c.v0, 0], [br, c.u1, c.v1, 1], [tr, c.u1, c.v0, 1]] as Array<[THREE.Vector3, number, number, number]>) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n[k].x, n[k].y, n[k].z);
      this.uv.push(u, v);
    }
  }

  private cell(key: string, w: number, h: number, scale: number, draw: (p: Pen, name: string) => void): Cell | null {
    const hit = this.cells.get(key);
    if (hit) return hit;
    const s = Math.min(this.perMeter * scale, 1000 / Math.max(w, h));
    const pw = Math.max(4, Math.round(w * s));
    const ph = Math.max(4, Math.round(h * s));
    if (this.penX + pw + 4 > this.size) { this.penX = 2; this.penY += this.row + 4; this.row = 0; }
    if (this.penY + ph + 4 > this.size) {
      if (import.meta.env.DEV) console.warn(`描き込みの置き場所が足りない：${key}`);
      return null;
    }
    const x = this.ctx;
    x.save();
    x.beginPath();
    x.rect(this.penX, this.penY, pw, ph);
    x.clip();
    x.translate(this.penX, this.penY);
    x.scale(pw / w, ph / h);
    let seed = 7;
    for (let i = 0; i < key.length; i++) seed = (Math.imul(seed, 31) + key.charCodeAt(i)) >>> 0;
    draw(new Pen(x, w, h, seed), '');
    x.restore();
    const c = { u0: this.penX / this.size, v0: 1 - this.penY / this.size, u1: (this.penX + pw) / this.size, v1: 1 - (this.penY + ph) / this.size };
    this.penX += pw + 4;
    this.row = Math.max(this.row, ph);
    this.cells.set(key, c);
    return c;
  }

  /** 使った高さの割合（置き場所の余りの確認用） */
  get used(): number {
    return (this.penY + this.row) / this.size;
  }

  mesh(): THREE.Mesh | null {
    if (this.pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      map: t, transparent: true, depthWrite: false, roughness: 0.62, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.renderOrder = 1;
    m.userData.noAO = true;
    return m;
  }
}
