import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './noise';

/**
 * 塀の向こうに広がる町。瓦屋根の家と電柱・電線。
 * 工場の屋根から見える町と、家の庭から見える町は同じ物（3話はひとつの町の1日の話）。
 * 当たり判定は無く、遊べる範囲の外にだけ置く。
 */
export interface TownOptions {
  /** 遊べる範囲の半分の大きさ（この外に建てる） */
  halfX: number;
  halfZ: number;
  /** 窓のあかりが付いている割合 */
  lit: number;
}

const WALLS = [0xd8cfbd, 0xc9bda6, 0xb9b3a6, 0xe0d9ca, 0xa99a84];
const ROOFS = [0x4d555c, 0x5a6167, 0x6b4a3c, 0x454b50, 0x59655c];

export function addTown(scene: THREE.Scene, o: TownOptions): void {
  const rand = seeded(23);
  const geos: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
    const c = new THREE.Color(color);
    const n = g.getAttribute('position').count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  };
  const step = 11;
  for (let gx = -6; gx <= 6; gx++) for (let gz = -7; gz <= 7; gz++) {
    const x = gx * step + (rand() - 0.5) * 3;
    const z = gz * step + (rand() - 0.5) * 3;
    const [w, d] = [6 + rand() * 3, 5.5 + rand() * 2.5];
    const wall = WALLS[Math.floor(rand() * WALLS.length)];
    const roof = ROOFS[Math.floor(rand() * ROOFS.length)];
    const h = rand() < 0.72 ? 5.2 : 2.8;
    const turn = rand() < 0.5;
    if (Math.abs(x) < o.halfX + 6 && Math.abs(z) < o.halfZ + 6) continue;
    if (Math.hypot(x, z) > 78) continue;
    const place = (g: THREE.BufferGeometry): THREE.BufferGeometry => (turn ? g.rotateY(Math.PI / 2) : g).translate(x, 0, z);
    geos.push(paint(place(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)), wall));
    // 切妻の屋根。軒を出す
    const rise = d * 0.27;
    const shape = new THREE.Shape([[-d / 2 - 0.6, 0], [0, rise], [d / 2 + 0.6, 0], [d / 2 + 0.6, -0.16], [0, rise - 0.18], [-d / 2 - 0.6, -0.16]].map(([a, b]) => new THREE.Vector2(a, b)));
    geos.push(paint(place(new THREE.ExtrudeGeometry(shape, { depth: w + 0.9, bevelEnabled: false }).translate(0, 0, -(w + 0.9) / 2).rotateY(Math.PI / 2).translate(0, h, 0)), roof));
    const gable = new THREE.Shape([[-d / 2, -0.1], [0, rise - 0.2], [d / 2, -0.1]].map(([a, b]) => new THREE.Vector2(a, b)));
    for (const s of [-1, 1]) geos.push(paint(place(new THREE.ExtrudeGeometry(gable, { depth: 0.05, bevelEnabled: false }).rotateY(Math.PI / 2).translate(s * (w / 2 - 0.05), h, 0)), wall));
    // 窓
    for (const side of [0, 1, 2, 3]) for (let floor = 0; floor < (h > 4 ? 2 : 1); floor++) for (const u of [-0.24, 0.24]) {
      if (rand() < 0.35) continue;
      const g = new THREE.PlaneGeometry(1.3, 1.05);
      const long = side < 2;
      const off = (long ? d : w) / 2 + 0.03;
      g.translate((long ? w : d) * u, 1.5 + floor * 2.6, off).rotateY([0, Math.PI, Math.PI / 2, -Math.PI / 2][side]);
      // あかりの無い窓は暗いガラス
      if (rand() < o.lit) lights.push(paint(place(g), rand() < 0.3 ? 0xffe9c4 : 0xffc97e));
      else geos.push(paint(place(g), 0x39434c));
    }
  }
  // 電柱と電線（塀のすぐ外を通る）
  const wires: number[] = [];
  const poles: Array<[number, number]> = [];
  const px = o.halfX + 1.6;
  for (let z = -48; z <= 48; z += 16) poles.push([px, z]);
  for (const [i, [x, z]] of poles.entries()) {
    geos.push(paint(new THREE.CylinderGeometry(0.11, 0.17, 10, 10).translate(x, 5, z), 0x8d8a83));
    for (const [y, w] of [[9.3, 1.9], [8.5, 1.4]]) geos.push(paint(new THREE.BoxGeometry(w, 0.09, 0.09).translate(x, y, z), 0x6f6c66));
    if (i % 2 === 1) geos.push(paint(new THREE.CylinderGeometry(0.26, 0.26, 0.75, 14).translate(x - 0.42, 7.6, z), 0x9a9a95));
    const next = poles[i + 1];
    if (!next) continue;
    for (const [y, ox] of [[9.42, -0.85], [9.42, 0], [9.42, 0.85], [8.62, -0.6], [8.62, 0.6], [6.9, 0]]) {
      for (let k = 0; k < 12; k++) for (const t of [k / 12, (k + 1) / 12]) {
        wires.push(x + ox, y - Math.sin(t * Math.PI) * 0.42, z + (next[1] - z) * t);
      }
    }
  }
  const town = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }));
  town.matrixAutoUpdate = false;
  town.userData.scenery = true;
  scene.add(town);
  if (lights.length > 0) {
    const m = new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.matrixAutoUpdate = false;
    scene.add(m);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x23262a })));
  // 町の地面（遊べる範囲の地面より少し低い）
  const ground = new THREE.Mesh(new THREE.CircleGeometry(84, 48).rotateX(-Math.PI / 2).translate(0, -0.12, 0), new THREE.MeshStandardMaterial({ color: 0x5b5d5a, roughness: 0.95 }));
  ground.receiveShadow = false;
  scene.add(ground);
}
