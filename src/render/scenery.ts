import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BoxDef, ClumpDef, StageDef } from '../stages/stageTypes';
import { addContactShadows } from './contact';
import { paintDetails } from './details';
import { fbm, seeded } from './noise';
import { Atlas, faceOf, MINCHO, Pen, type Face } from './pen';
import type { QualitySettings } from './quality';
import { surface, surfaceTile } from './surfaces';
import { addTown } from './town';

/**
 * 物語の舞台装置。描き込み・際の影・水たまり・あじさい・町並みと、話の中で動く物（画面・湯気・しずく）。
 * すべて見た目だけで、当たり判定は持たない（SPEC 3.4）。
 */
export interface Scenery {
  update(dt: number): void;
  /** 結びの間、始まってからの秒数で呼ばれる */
  ending(time: number): void;
}

type Actor = { update?: (dt: number) => void; ending?: (time: number) => void };

export function buildScenery(scene: THREE.Scene, stage: StageDef, q: QualitySettings): Scenery {
  const actors: Actor[] = [];
  const phone = window.matchMedia('(pointer: coarse)').matches;
  const atlas = new Atlas(q.level === 'low' ? 1024 : q.level === 'high' && !phone ? 4096 : 2048, q.level === 'low' ? 56 : q.level === 'high' && !phone ? 230 : 118);
  paintDetails(atlas, stage);
  const details = atlas.mesh();
  if (details) scene.add(details);
  if (import.meta.env.DEV) console.info(`描き込み：置き場所の ${Math.round(atlas.used * 100)}% を使用`);

  addContactShadows(scene, stage);
  addPuddles(scene, stage.id);
  addHydrangeas(scene, stage, q);
  if (stage.id === 'factory') { addTown(scene, { halfX: 16, halfZ: 24, lit: 0.12 }); actors.push(monitor(scene, box(stage, 'モニタの画面'))); }
  if (stage.id === 'house') { addTown(scene, { halfX: 12, halfZ: 14, lit: 0.62 }); houseSet(scene, stage, actors); }
  if (stage.id === 'forest') actors.push(drips(scene), stream(scene, stage));

  return {
    update: (dt) => { for (const a of actors) a.update?.(dt); },
    ending: (t) => { for (const a of actors) a.ending?.(t); },
  };
}

function box(stage: StageDef, name: string): BoxDef {
  const b = stage.boxes.find((o) => o.name === name);
  if (!b) throw new Error(`飾りの置き先が無い：${name}`);
  return b;
}

/** 雨あがりの水たまり。空を映す */
const PUDDLES: Record<string, ReadonlyArray<readonly [number, number, number, number]>> = {
  // x, 床の高さ, z, 大きさ
  forest: [[-1.0, 0, 3.7, 0.85], [1.0, 0, 5.1, 0.75], [-3.3, 0.4, -12.6, 0.9], [4.7, 0.4, -12.7, 0.75], [-0.2, 4, -20.0, 0.85], [3.6, 4, -20.4, 0.7], [-1.8, 5.2, -26.1, 0.6]],
  factory: [[8.4, 0, 21.7, 1.35], [4.4, 0, 21.1, 0.75], [12.4, 0, 14, 1.6], [-8.5, 0, -10.2, 0.6], [10.5, 0, -14, 1.6], [13, 0, 2, 1.1]],
  house: [[0.9, 0, 9.0, 0.7], [4.8, 0, 11.5, 1.0], [-5.4, 0, 11.6, 0.95], [9.7, 0, 3, 0.9]],
};

function addPuddles(scene: THREE.Scene, id: string): void {
  const list = PUDDLES[id];
  if (!list) return;
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const seg = 44;
  list.forEach(([x, y, z, r], k) => {
    const at = (i: number, f: number): [number, number] => {
      const a = (i / seg) * Math.PI * 2;
      const wob = 1 + 0.17 * Math.sin(a * 2 + k * 1.9) + 0.1 * Math.sin(a * 3 + k * 4.1) + 0.045 * Math.sin(a * 7 + k);
      return [x + Math.cos(a) * r * wob * f, z + Math.sin(a) * r * wob * f * 0.7];
    };
    const rings = [[0, 0.88], [0.8, 0.86], [0.93, 0.66], [1, 0.42], [1.09, 0]] as const;
    const put = ([px, pz]: [number, number], a: number): void => { pos.push(px, y + 0.007, pz); nor.push(0, 1, 0); col.push(1, 1, 1, a); };
    for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < seg; i++) {
      const [[f0, a0], [f1, a1]] = [rings[j], rings[j + 1]];
      put(at(i, f0), a0); put(at(i + 1, f1), a1); put(at(i, f1), a1);
      put(at(i, f0), a0); put(at(i + 1, f0), a0); put(at(i + 1, f1), a1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    color: 0x20262a, roughness: 0.035, metalness: 0.25, transparent: true, vertexColors: true, depthWrite: false,
    envMapIntensity: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }));
  m.receiveShadow = true;
  m.userData.noAO = true;
  scene.add(m);
}

/** あじさい：梅雨の町のどこにでも咲いている。3話をつなぐ花 */
function addHydrangeas(scene: THREE.Scene, stage: StageDef, q: QualitySettings): void {
  const hosts = (stage.solids ?? []).filter((s): s is ClumpDef => s.kind === 'clump' && s.color === 'leaves'
    && (/あじさい/.test(s.name) || /^(台地の)?下草(2|3|4|7|10|11|14|1)$/.test(s.name)));
  if (hosts.length === 0) return;
  const rand = seeded(64);
  // 花房：4枚の花びらの小花を、半球に並べる
  const petals: THREE.BufferGeometry[] = [];
  const n = q.level === 'low' ? 26 : 58;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const up = 1 - t * 1.25;
    const ring = Math.sqrt(Math.max(0, 1 - up * up));
    const a = i * 2.399963;
    const dir = new THREE.Vector3(Math.cos(a) * ring, up, Math.sin(a) * ring);
    const f = flower();
    f.rotateY(rand() * 6);
    f.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    f.translate(dir.x, dir.y * 0.8, dir.z);
    petals.push(f);
  }
  const head = mergeGeometries(petals);
  const list: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];
  for (const h of hosts) {
    const many = /あじさい/.test(h.name) ? 18 : 11;
    const hue = [0.76, 0.83, 0.9, 0.72][Math.floor(rand() * 4)];
    for (let i = 0; i < many; i++) {
      const a = (i / many) * Math.PI * 2 + rand() * 0.6;
      const inner = i % 3 === 0;
      const r = h.r * (inner ? 0.42 : 0.84);
      const y = h.y + h.ry * (inner ? 0.94 : 0.35 + rand() * 0.3);
      const s = 0.078 + rand() * 0.04;
      const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a) * (inner ? 0.25 : 0.9), 1, Math.sin(a) * (inner ? 0.25 : 0.9)).normalize());
      list.push({
        m: new THREE.Matrix4().compose(new THREE.Vector3(h.x + Math.cos(a) * r, y - s * 0.5, h.z + Math.sin(a) * r), tilt, new THREE.Vector3(s, s, s)),
        c: new THREE.Color().setHSL(hue + (rand() - 0.5) * 0.06, 0.44 + rand() * 0.18, 0.58 + rand() * 0.14),
      });
    }
  }
  const mesh = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), list.length);
  list.forEach((o, i) => { mesh.setMatrixAt(i, o.m); mesh.setColorAt(i, o.c); });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
}

/** 小花1つ（+Y を向く）。中心は濃く、花びらの先は淡い */
function flower(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const p = (r: number, d: number, y: number): number[] => [Math.cos(a + d) * r, y, Math.sin(a + d) * r];
    const [c, l, t, r] = [[0, 0, 0], p(0.27, -0.7, 0.02), p(0.4, 0, 0.05), p(0.27, 0.7, 0.02)];
    pos.push(...c, ...t, ...l, ...c, ...r, ...t);
    for (const v of [0.62, 1.1, 0.95, 0.62, 0.95, 1.1]) col.push(v, v, v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** 面に合わせた板を1枚置く */
function plate(scene: THREE.Scene, f: Face, w: number, h: number, x: number, y: number, mat: THREE.Material, lift = 0.004): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, h);
  const out = new THREE.Vector3().crossVectors(f.down, f.right);
  const m = new THREE.Mesh(g, mat);
  m.applyMatrix4(new THREE.Matrix4().makeBasis(f.right, f.down.clone().negate(), out)
    .setPosition(f.corner.clone().addScaledVector(f.right, x + w / 2).addScaledVector(f.down, y + h / 2).addScaledVector(out, lift)));
  scene.add(m);
  return m;
}

/** 光る画面。描き直せるように canvas を返す */
function display(w: number, h: number, perMeter: number, draw: (p: Pen) => void): { material: THREE.Material; redraw: (d: (p: Pen) => void) => void } {
  const c = document.createElement('canvas');
  c.width = Math.round(w * perMeter);
  c.height = Math.round(h * perMeter);
  const x = c.getContext('2d')!;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const redraw = (d: (p: Pen) => void): void => {
    x.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
    d(new Pen(x, w, h, 5));
    t.needsUpdate = true;
  };
  redraw(draw);
  return { material: new THREE.MeshBasicMaterial({ map: t }), redraw };
}

/** 事務所のパソコン：書きかけの日報。猫が寝ると、押されたキーの字が並ぶ */
function monitor(scene: THREE.Scene, b: BoxDef): Actor {
  const page = (typed: number) => (p: Pen): void => {
    p.rect(0, 0, p.w, p.h, '#dfe3df');
    p.rect(0, 0, p.w, 0.032, '#5d6f86');
    p.text('日報　山ねこ精機', 0.012, 0.017, 0.017, '#f3ecdb', { align: 'left' });
    p.rect(0.03, 0.05, p.w - 0.06, p.h - 0.07, '#fbf9f2');
    p.text('日　報', p.w / 2, 0.08, 0.026, '#26211d', { font: MINCHO });
    ['天気　　雨のち　くもり', '作業　　二号機　点検', 'ねこ　　'].forEach((s, i) => p.text(s, 0.055, 0.125 + i * 0.037, 0.018, '#26211d', { align: 'left', font: MINCHO, weight: 500 }));
    const perRow = 26;
    const s = 'ｆ'.repeat(typed);
    for (let r = 0; r * perRow <= typed && r < 8; r++) {
      p.text(s.slice(r * perRow, (r + 1) * perRow), r === 0 ? 0.13 : 0.055, 0.199 + r * 0.028, 0.0165, '#2b4e85', { align: 'left', font: MINCHO, weight: 500 });
    }
    if (typed === 0) p.rect(0.132, 0.19, 0.0022, 0.02, '#26211d');
  };
  const [w, h] = [b.w - 0.04, b.h - 0.04];
  const d = display(w, h, 900, page(0));
  plate(scene, faceOf(b, 's'), w, h, 0.02, 0.02, d.material, 0.003);
  let shown = 0;
  return {
    ending: (t) => {
      const n = Math.min(200, Math.max(0, Math.floor((t - 1.2) * 15)));
      if (n !== shown) { shown = n; d.redraw(page(n)); }
    },
  };
}

/** 葉先から落ちるしずく */
function drips(scene: THREE.Scene): Actor {
  const rand = seeded(91);
  const n = 90;
  const drops = Array.from({ length: n }, () => ({ x: (rand() - 0.5) * 13, z: 6 - rand() * 36, y: rand() * 5, v: 0 }));
  const pos = new Float32Array(n * 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xe6f0f4, transparent: true, opacity: 0.42, depthWrite: false }));
  lines.frustumCulled = false;
  lines.userData.noAO = true;
  scene.add(lines);
  return {
    update: (dt) => {
      drops.forEach((d, i) => {
        d.v += 9.8 * dt;
        d.y -= d.v * dt;
        const floor = d.z < -24.5 ? 5.2 : d.z < -15.5 ? 4 : d.z < -3.2 && d.z > -6 ? 0.07 : d.z < -0.7 ? 0.4 : 0;
        if (d.y < floor) { d.y = floor + 3.4 + rand() * 1.8; d.v = 0; d.x = (rand() - 0.5) * 13; }
        pos.set([d.x, d.y, d.z, d.x, d.y + 0.015 + d.v * 0.012, d.z], i * 6);
      });
      g.attributes.position.needsUpdate = true;
    },
  };
}

/** 沢の浅い水。流れに沿って、さざ波だけが動く（深さは無く、猫は底を歩く） */
function stream(scene: THREE.Scene, stage: StageDef): Actor {
  const [a, b] = [box(stage, '岸・南'), box(stage, '岸・北')];
  const [z1, z0] = [a.z - a.d / 2, b.z + b.d / 2];
  const size = 128;
  const h = (x: number, y: number): number => fbm(((x + size) % size) / size, ((y + size) % size) / size, 5, 9, 4, 71);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = new THREE.Vector3((h(x - 1, y) - h(x + 1, y)) * 3.2, (h(x, y - 1) - h(x, y + 1)) * 3.2, 1).normalize();
    data.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
  }
  const ripple = new THREE.DataTexture(data, size, size);
  ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping;
  ripple.magFilter = THREE.LinearFilter;
  ripple.minFilter = THREE.LinearMipmapLinearFilter;
  ripple.generateMipmaps = true;
  ripple.anisotropy = 8;
  ripple.repeat.set(b.w / 2.6, (z1 - z0) / 1.5);
  ripple.needsUpdate = true;
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(b.w, z1 - z0).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2f4238, roughness: 0.06, metalness: 0.1, normalMap: ripple, normalScale: new THREE.Vector2(0.7, 0.7), transparent: true, opacity: 0.62, depthWrite: false, envMapIntensity: 1.35 }),
  );
  water.position.set(b.x, 0.07, (z0 + z1) / 2);
  water.receiveShadow = true;
  water.userData.noAO = true;
  scene.add(water);
  return { update: (dt) => { ripple.offset.x = (ripple.offset.x + dt * 0.11) % 1; ripple.offset.y = (ripple.offset.y + dt * 0.013) % 1; } };
}

// ------------------------------------------------------------------ 家

function houseSet(scene: THREE.Scene, stage: StageDef, actors: Actor[]): void {
  const bar = (list: THREE.BufferGeometry[], x: number, y: number, z: number, w: number, h: number, d: number): void => {
    list.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  };
  const add = (list: THREE.BufferGeometry[], mat: THREE.Material): void => {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  };

  const [F1, F2] = [box(stage, '居間の床').top, box(stage, '渡り廊下').top];

  // 巾木（壁と床の境の板）
  const wood: THREE.BufferGeometry[] = [];
  const skirt = (xa: number, xb: number, za: number, zb: number, floor: number): void => bar(wood, (xa + xb) / 2, floor + 0.045, (za + zb) / 2, Math.max(0.014, xb - xa), 0.09, Math.max(0.014, zb - za));
  skirt(-8, 8, -6.993, -6.993, F1); skirt(7.993, 7.993, -7, 5, F1); skirt(-7.993, -7.993, -7, 5, F1);
  skirt(-8, -6.4, 4.993, 4.993, F1); skirt(-0.8, 3.2, 4.993, 4.993, F1); skirt(4.8, 8, 4.993, 4.993, F1);
  skirt(-8, 1.2, -6.993, -6.993, F2); skirt(5.9, 8, -6.993, -6.993, F2); skirt(7.993, 7.993, -7, 5, F2);
  skirt(-7.993, -7.993, -7, -1, F2); skirt(-7.993, -7.993, 3.6, 5, F2); skirt(-8, 8, 4.993, 4.993, F2);
  add(wood, surface('plank', 0x9a6f48));

  // 畳：居間と、2階の寝室
  const mats: THREE.BufferGeometry[] = [];
  const edges: THREE.BufferGeometry[] = [];
  const tile = surfaceTile('tatami');
  const lay = (x: number, y: number, z: number, w: number, d: number): void => {
    const g = new THREE.PlaneGeometry(w - 0.01, d - 0.01).rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * w) / tile, (uv.getY(k) * d) / tile);
    mats.push(g.translate(x, y + 0.004, z));
    // へりは長い辺に付く
    for (const s of [-1, 1]) edges.push((w > d ? new THREE.PlaneGeometry(w - 0.01, 0.045) : new THREE.PlaneGeometry(0.045, d - 0.01)).rotateX(-Math.PI / 2)
      .translate(x + (w > d ? 0 : s * (w / 2 - 0.027)), y + 0.006, z + (w > d ? s * (d / 2 - 0.027) : 0)));
  };
  for (const [x, y, z] of [[-4.6, F1, 1.15], [-6.95, F2, -5.05], [-4.6, F2, -2.55]]) {
    // 互い違いに敷く
    lay(x, y, z, 0.9, 1.8); lay(x + 0.9, y, z, 0.9, 1.8);
  }
  lay(-2.35, F1, 0.7, 1.8, 0.9); lay(-2.35, F1, 1.6, 1.8, 0.9); lay(-4.15, F1, 2.5, 1.8, 0.9); lay(-4.15, F1, 3.4, 1.8, 0.9);
  lay(-2.8, F1, 2.95, 0.9, 1.8); lay(-1.9, F1, 2.95, 0.9, 1.8);
  lay(-4.7, F2, -5.5, 1.8, 0.9); lay(-4.7, F2, -4.6, 1.8, 0.9); lay(-6.95, F2, -3.2, 1.8, 0.9); lay(-6.95, F2, -2.3, 1.8, 0.9);
  const tatami = new THREE.Mesh(mergeGeometries(mats), surface('tatami'));
  tatami.receiveShadow = true;
  const hem = new THREE.Mesh(mergeGeometries(edges), surface('fabric', 0x3b4a38));
  hem.receiveShadow = true;
  scene.add(tatami, hem);

  // 網戸：アルミの枠と、向こうが透ける網
  const net = box(stage, '網戸');
  const pane = box(stage, '窓ガラス（西）');
  const high = box(stage, '窓ガラス（高窓）');
  const alu: THREE.BufferGeometry[] = [];
  const mid = net.top - net.h / 2;
  for (const s of [-1, 0, 1]) bar(alu, net.x + (s * (net.w - 0.04)) / 2, mid, net.z, 0.04, net.h, net.d);
  for (const y of [net.top - 0.02, net.top - net.h + 0.03, net.top - net.h * 0.56]) bar(alu, net.x, y, net.z, net.w, 0.04, net.d * 0.9);
  for (const g of [pane, high]) {
    const y = g.top - g.h / 2;
    for (const s of g === pane ? [-1, 0, 1] : [-1, -0.33, 0.33, 1]) bar(alu, g.x + (s * (g.w - 0.05)) / 2, y, g.z, 0.05, g.h, 0.07);
    for (const s of [-1, 1]) bar(alu, g.x, y + (s * (g.h - 0.05)) / 2, g.z, g.w, 0.05, 0.07);
  }
  // 掃き出し窓の枠
  for (const [x, y, w, h] of [[-6.385, 1.4, 0.03, 1.9], [-0.815, 1.4, 0.03, 1.9], [-3.6, 2.335, 5.6, 0.03]]) bar(alu, x, y, 5.1, w, h, 0.24);
  add(alu, new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.38, metalness: 0.55 }));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(net.w - 0.08, net.h - 0.06), new THREE.MeshStandardMaterial({
    map: netTexture(net.w, net.h), color: 0x5d625f, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.8,
  }));
  mesh.position.set(net.x, mid, net.z);
  scene.add(mesh);
  const clear = new THREE.MeshStandardMaterial({ color: 0xc8d6d4, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2 });
  for (const g of [pane, high]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(g.w, g.h), clear);
    m.position.set(g.x, g.top - g.h / 2, g.z);
    m.userData.noAO = true;
    scene.add(m);
  }

  // 布：窓の左に束ねたカーテンと、台所の口ののれん
  const drape = (w: number, h: number, x: number, y: number, z: number, folds: number, deep: number, mat: THREE.Material): void => {
    const cloth = new THREE.PlaneGeometry(w, h, 72, 14);
    const p = cloth.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [px, py] = [p.getX(i), p.getY(i)];
      p.setZ(i, Math.sin((px / w) * Math.PI * folds + Math.sin(py * 1.4) * 0.35) * deep * (0.7 + (0.5 - py / h) * 0.6));
    }
    cloth.computeVertexNormals();
    const m = new THREE.Mesh(cloth, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  };
  const linen = surface('fabric', 0xd9c49c).clone();
  linen.side = THREE.DoubleSide;
  drape(0.42, 1.9, -6.2, F1 + 0.95, 4.94, 13, 0.03, linen);
  for (const [i, x] of [-6.6, -6.0].entries()) {
    const c = display(0.57, 0.52, 420, (p) => {
      p.rect(0, 0, p.w, p.h, '#2b4e85');
      p.waves(0, p.h * 0.62, p.w, p.h * 0.38, 0.055, 'rgba(236,228,210,0.55)');
      p.cat(i ? 0 : p.w, p.h * 0.32, 0.13, 'rgba(236,228,210,0.92)');
    });
    const map = (c.material as THREE.MeshBasicMaterial).map;
    c.material.dispose();
    drape(0.57, 0.52, x, 2.1, -1.05, 5, 0.012, new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.95 }));
  }
  const pole = new THREE.CylinderGeometry(0.012, 0.012, 1.2, 8).rotateZ(Math.PI / 2).translate(-6.3, 2.34, -1.05);
  add([pole], surface('plank', 0x6f4527));

  // 姿見
  const g = box(stage, '姿見');
  const frame: THREE.BufferGeometry[] = [];
  const gy = g.top - g.h / 2;
  bar(frame, g.x, gy, g.z, g.w - 0.02, g.h - 0.02, g.d * 0.5);
  for (const s of [-1, 1]) { bar(frame, g.x + (s * (g.w - 0.05)) / 2, gy, g.z, 0.05, g.h, g.d); bar(frame, g.x, gy + (s * (g.h - 0.05)) / 2, g.z, g.w, 0.05, g.d); }
  add(frame, surface('plank', 0x9a6f48));
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfd6d6, roughness: 0.03, metalness: 1, envMapIntensity: 1.3 });
  for (const side of ['n', 's'] as const) plate(scene, faceOf(g, side), g.w - 0.1, g.h - 0.1, 0.05, 0.05, glassMat, -0.02);

  // 庭から見える、あかりの付いた窓（部屋の中からは、暮れた外が見える）
  const wall = box(stage, '家・南壁（東）');
  const [outside, inside] = [faceOf(wall, 's'), faceOf(wall, 'n')];
  const [left, right] = [wall.x - wall.w / 2, wall.x + wall.w / 2];
  const sills: THREE.BufferGeometry[] = [];
  // 左の端 x・上の端 y・幅・高さ
  for (const [x, top, w, h] of [[5.0, 5.15, 1.9, 1.15], [0.7, 2.2, 1.6, 1.0], [0.8, 5.15, 1.6, 1.05]]) {
    const lit = display(w, h, 150, (pen) => windowPane(pen, true));
    plate(scene, outside, w, h, x - left, wall.top - top, lit.material);
    const dusk = display(w, h, 110, (pen) => windowPane(pen, false));
    plate(scene, inside, w, h, right - x - w, wall.top - top, dusk.material);
    for (const z of [wall.z + 0.11, wall.z - 0.11]) {
      const [cx, cy] = [x + w / 2, top - h / 2];
      for (const s of [-1, 1]) { bar(sills, cx + s * (w / 2 + 0.02), cy, z, 0.06, h + 0.1, 0.05); bar(sills, cx, cy + s * (h / 2 + 0.02), z, w + 0.1, 0.06, s < 0 ? 0.09 : 0.05); }
    }
  }
  add(sills, new THREE.MeshStandardMaterial({ color: 0x5d5449, roughness: 0.5, metalness: 0.2 }));

  // 屋根：切妻の瓦屋根（当たり判定は軒の高さの平らな板。庭からは届かない）と、雨どい
  const slab = box(stage, '家の屋根');
  const [rise, half] = [2.3, slab.d / 2 + 0.25];
  const side = new THREE.Shape([[-half, 0], [0, rise], [half, 0], [half, -0.14], [0, rise - 0.16], [-half, -0.14]].map(([a, b]) => new THREE.Vector2(a, b)));
  const long = slab.w + 0.5;
  const tiles = new THREE.ExtrudeGeometry(side, { depth: long, bevelEnabled: false }).translate(0, 0, -long / 2).rotateY(Math.PI / 2).translate(slab.x, slab.top + 0.06, slab.z);
  const roof = new THREE.Mesh(tiles, surface('roof', 0x7b858c));
  roof.castShadow = true;
  scene.add(roof);
  const gable = new THREE.Shape([[-half + 0.5, 0], [0, rise - 0.2], [half - 0.5, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
  const ends = [-1, 1].map((s) => new THREE.ExtrudeGeometry(gable, { depth: 0.1, bevelEnabled: false }).rotateY(Math.PI / 2).translate(slab.x + s * 8.1 - 0.05, slab.top, slab.z));
  add(ends, surface('siding'));
  const south = slab.z + slab.d / 2;
  const pipes = [-7.9, 7.9].map((x) => new THREE.CylinderGeometry(0.035, 0.035, 6.1, 10).translate(x, 3.05, 5.25));
  pipes.push(new THREE.CylinderGeometry(0.055, 0.055, slab.w, 10).rotateZ(Math.PI / 2).translate(slab.x, slab.top - 0.28, south + 0.05));
  add(pipes, new THREE.MeshStandardMaterial({ color: 0x6b6258, roughness: 0.5 }));

  // テレビ：天気予報
  const tv = box(stage, 'テレビ');
  const news = display(tv.d - 0.06, tv.h - 0.06, 420, (pen) => {
    const bg = pen.x.createLinearGradient(0, 0, 0, pen.h);
    bg.addColorStop(0, '#3b5a78'); bg.addColorStop(1, '#88a7b4');
    pen.x.fillStyle = bg; pen.x.fillRect(0, 0, pen.w, pen.h);
    pen.text('こんやの天気', 0.05, 0.075, 0.062, '#f7f2e4', { align: 'left' });
    pen.x.fillStyle = '#7d9a63';
    pen.x.beginPath(); pen.x.moveTo(0.52, 0.62); pen.x.bezierCurveTo(0.56, 0.4, 0.72, 0.42, 0.8, 0.2); pen.x.bezierCurveTo(0.95, 0.24, 0.94, 0.42, 0.82, 0.52); pen.x.bezierCurveTo(0.74, 0.62, 0.62, 0.68, 0.52, 0.62); pen.x.fill();
    pen.x.fillStyle = '#e9eef0';
    for (const [x, y, r] of [[0.17, 0.27, 0.06], [0.24, 0.23, 0.078], [0.32, 0.275, 0.056]]) { pen.x.beginPath(); pen.x.arc(x, y, r, 0, 7); pen.x.fill(); }
    pen.rect(0.13, 0.27, 0.23, 0.06, '#e9eef0');
    for (let i = 0; i < 5; i++) pen.line(0.155 + i * 0.045, 0.36, 0.14 + i * 0.045, 0.42, '#dbe8f4', 0.01);
    pen.text('雨のち　あすは晴れ', 0.05, 0.53, 0.052, '#f7f2e4', { align: 'left', max: 0.46 });
  });
  plate(scene, faceOf(tv, 'e'), tv.d - 0.06, tv.h - 0.06, 0.03, 0.03, news.material);

  // カレーの鍋：ふたと取っ手と湯気
  const pot = (stage.solids ?? []).find((s) => s.name === 'カレーの鍋');
  if (pot?.kind === 'cylinder') {
    const iron: THREE.BufferGeometry[] = [
      new THREE.CylinderGeometry(pot.r * 0.9, pot.r + 0.006, 0.016, 28).translate(pot.x, pot.top + 0.006, pot.z),
      new THREE.SphereGeometry(0.017, 12, 8).translate(pot.x, pot.top + 0.026, pot.z),
    ];
    for (const s of [-1, 1]) iron.push(new THREE.TorusGeometry(0.03, 0.007, 8, 16).rotateX(Math.PI / 2).translate(pot.x + s * (pot.r + 0.015), pot.top - 0.045, pot.z));
    add(iron, surface('enamel', 0x3a2a24));
    actors.push(steam(scene, new THREE.Vector3(pot.x, pot.top + 0.05, pot.z)));
  }
}

const windowPane = (p: Pen, lit: boolean): void => {
  const g = p.x.createLinearGradient(0, 0, 0, p.h);
  for (const [k, color] of (lit ? [[0, '#ffdf9f'], [1, '#e8a25a']] : [[0, '#5a6b8a'], [0.6, '#c48a6a'], [1, '#5b4a44']]) as Array<[number, string]>) g.addColorStop(k, color);
  p.x.fillStyle = g;
  p.x.fillRect(0, 0, p.w, p.h);
  if (lit) {
    for (const [x, w] of [[0, p.w * 0.2], [p.w * 0.8, p.w * 0.2]]) {
      p.rect(x, 0, w, p.h, 'rgba(206,150,92,0.85)');
      for (let i = 0; i < 6; i++) p.rect(x + (w * i) / 6, 0, w * 0.05, p.h, 'rgba(112,66,30,0.42)');
    }
    // 窓辺の植木鉢の影
    p.rect(p.w * 0.36, p.h * 0.84, p.w * 0.1, p.h * 0.16, 'rgba(70,40,22,0.9)');
    p.x.fillStyle = 'rgba(64,60,32,0.9)';
    for (const [a, b, r] of [[0.38, 0.72, -0.5], [0.41, 0.66, 0], [0.445, 0.73, 0.5]]) { p.x.beginPath(); p.x.ellipse(p.w * a, p.h * b, p.w * 0.022, p.h * 0.14, r, 0, 7); p.x.fill(); }
  }
  for (const x of [0, p.w / 2, p.w]) p.line(x, 0, x, p.h, '#4a4138', 0.055);
  for (const y of [0, p.h]) p.line(0, y, p.w, y, '#4a4138', 0.055);
};

function netTexture(w: number, h: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d')!;
  x.fillStyle = 'rgba(255,255,255,0.2)';
  x.fillRect(0, 0, 32, 32);
  x.fillStyle = 'rgba(255,255,255,0.85)';
  for (const i of [0, 16]) { x.fillRect(i, 0, 4, 32); x.fillRect(0, i, 32, 4); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 0.022, h / 0.022);
  t.anisotropy = 8;
  return t;
}

/** ゆらゆら昇る湯気 */
function steam(scene: THREE.Scene, at: THREE.Vector3): Actor {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,250,240,0.8)');
  g.addColorStop(1, 'rgba(255,250,240,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c);
  const puffs = Array.from({ length: 6 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 }));
    s.userData.noAO = true;
    scene.add(s);
    return { s, t: i / 6 };
  });
  let time = 0;
  return {
    update: (dt) => {
      time += dt;
      for (const [i, o] of puffs.entries()) {
        o.t = (o.t + dt * 0.24) % 1;
        o.s.position.set(at.x + Math.sin(time * 0.9 + i * 2) * 0.035 * (0.4 + o.t), at.y + o.t * 0.52, at.z + Math.cos(time * 0.7 + i) * 0.03 * o.t);
        o.s.scale.setScalar(0.09 + o.t * 0.24);
        (o.s.material as THREE.SpriteMaterial).opacity = Math.sin(o.t * Math.PI) * 0.17;
      }
    },
  };
}
