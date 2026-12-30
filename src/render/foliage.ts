import * as THREE from 'three';
import type { BoxDef, ClimbableDef, ClumpDef, StageDef } from '../stages/stageTypes';
import { solidAabb } from '../stages/geometry';
import { seeded } from './noise';
import type { QualitySettings } from './quality';

/**
 * 草と葉。どれも見た目だけで、当たり判定は持たない。
 * 葉の塊は「乗れる上面」を隠さないように、上の面では葉を寝かせて置く。
 */

/** 風の揺れ（全部の草・葉で共有する時刻） */
const wind = { value: 0 };

export function updateWind(dt: number): void {
  wind.value += dt;
}

/** 頂点を風で揺らす。根元（uv.y = 0）は動かさない */
function sway(material: THREE.MeshStandardMaterial, amount: number): void {
  material.onBeforeCompile = (s) => {
    s.uniforms.uWind = wind;
    s.vertexShader = `uniform float uWind;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 root = vec3(instanceMatrix[3]);
        float w = sin(uWind * 1.7 + root.x * 0.9 + root.z * 0.7) + 0.5 * sin(uWind * 3.9 + root.x * 3.1);
        transformed.x += w * ${amount.toFixed(4)} * uv.y * uv.y;
        transformed.z += w * ${(amount * 0.6).toFixed(4)} * uv.y * uv.y;
      #endif`);
  };
  material.customProgramCacheKey = () => `sway${amount}`;
}

/** 小枝に付いた葉の束を描いた、抜きのテクスチャ */
function leafTexture(hue: number, ivy: boolean): THREE.Texture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d')!;
  const rand = seeded(hue + (ivy ? 9 : 0));
  x.strokeStyle = '#4a3a26';
  x.lineWidth = 3;
  const twigs = ivy ? 1 : 5;
  for (let t = 0; t < twigs; t++) {
    const a = -Math.PI / 2 + (t - (twigs - 1) / 2) * 0.52;
    const bx = s / 2;
    const by = s * 0.96;
    const len = s * (0.68 + rand() * 0.2);
    x.beginPath();
    x.moveTo(bx, by);
    x.lineTo(bx + Math.cos(a) * len, by + Math.sin(a) * len);
    x.stroke();
    const leaves = ivy ? 9 : 11;
    for (let i = 0; i < leaves; i++) {
      const f = 0.2 + (i / leaves) * 0.82;
      const side = i % 2 === 0 ? 1 : -1;
      const la = a + side * (0.75 + rand() * 0.35);
      const l = (ivy ? 40 : 31) * (0.8 + rand() * 0.45);
      const px = bx + Math.cos(a) * len * f;
      const py = by + Math.sin(a) * len * f;
      x.save();
      x.translate(px, py);
      x.rotate(la);
      const light = 24 + rand() * 17;
      const g = x.createLinearGradient(0, 0, l, 0);
      g.addColorStop(0, `hsl(${hue + rand() * 14}, 44%, ${light * 0.75}%)`);
      g.addColorStop(1, `hsl(${hue - 6 + rand() * 14}, 46%, ${light}%)`);
      x.fillStyle = g;
      x.beginPath();
      if (ivy) {
        x.moveTo(0, 0); x.lineTo(l * 0.25, -l * 0.42); x.lineTo(l * 0.5, -l * 0.3); x.lineTo(l, 0);
        x.lineTo(l * 0.5, l * 0.3); x.lineTo(l * 0.25, l * 0.42);
      } else {
        x.moveTo(0, 0); x.quadraticCurveTo(l * 0.45, -l * 0.4, l, 0); x.quadraticCurveTo(l * 0.45, l * 0.4, 0, 0);
      }
      x.fill();
      x.strokeStyle = `hsla(${hue + 10}, 40%, 55%, 0.5)`;
      x.lineWidth = 1;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(l * 0.9, 0); x.stroke();
      x.strokeStyle = '#4a3a26'; x.lineWidth = 3;
      x.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function leafMaterial(hue: number, ivy: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map: leafTexture(hue, ivy), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.72, metalness: 0,
    // 日の当たる側から透けて見える葉の明るさ
    emissive: 0x2c3a10, emissiveIntensity: 0.35,
  });
  sway(m, ivy ? 0.01 : 0.03);
  return m;
}

/** 根元を原点に置いた1枚の葉の束（+Y が先） */
function cardGeometry(): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0, 0.5, 0);
  return g;
}

/** 葉の塊に、葉の束を貼り付ける */
export function addLeaves(scene: THREE.Scene, stage: StageDef, q: QualitySettings): void {
  const clumps = (stage.solids ?? []).filter((s): s is ClumpDef => s.kind === 'clump' && (s.color === 'leaves' || s.color === 'bush'));
  const bushes = stage.boxes.filter((b) => b.color === 'leaves' || b.color === 'bush');
  const rand = seeded(77);
  const list: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const p = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const twist = new THREE.Quaternion();
  const put = (size: number, tone: number): void => {
    quat.setFromUnitVectors(up, dir.normalize());
    twist.setFromAxisAngle(up, rand() * Math.PI * 2);
    quat.multiply(twist);
    list.push(new THREE.Matrix4().compose(p, quat, new THREE.Vector3(size, size, size)));
    tints.push(new THREE.Color().setHSL(0.2 + rand() * 0.07, 0.25, tone));
  };
  for (const c of clumps) {
    const top = c.topRatio ?? 0.6;
    const bottom = c.bottomRatio ?? 0.5;
    const area = 4 * Math.PI * c.r * (c.r + c.ry) * 0.5;
    const count = Math.round(area * 62 * q.foliage);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const pick = rand();
      if (pick < 0.24) {
        // 上の面：寝かせて、猫の足を隠さない
        const r = Math.sqrt(rand()) * c.r * top;
        p.set(c.x + Math.cos(a) * r, c.y + c.ry - 0.015, c.z + Math.sin(a) * r);
        dir.set(Math.cos(a), 0.05 + rand() * 0.12, Math.sin(a));
        put(0.17 + rand() * 0.1, 0.62 + rand() * 0.2);
        continue;
      }
      const upper = pick < 0.68;
      const t = rand();
      const r = c.r * (1 + ((upper ? top : bottom) - 1) * t) * 0.93;
      const y = c.y + (upper ? c.ry : -c.ry) * t;
      p.set(c.x + Math.cos(a) * r, y - (upper ? 0.06 : 0), c.z + Math.sin(a) * r);
      n.set(Math.cos(a), upper ? 0.35 : -0.3, Math.sin(a));
      dir.copy(n).add(new THREE.Vector3(rand() - 0.5, rand() - 0.6, rand() - 0.5).multiplyScalar(1.1));
      // 上の縁の葉は、乗れる面より上へ飛び出さないようにする
      if (upper && t > 0.6) dir.y = Math.min(dir.y, 0.05);
      const size = 0.2 + rand() * 0.18;
      put(size, upper ? 0.55 + rand() * 0.25 : 0.38 + rand() * 0.18);
    }
  }
  for (const b of bushes) {
    const count = Math.round((b.w * b.h * 2 + b.d * b.h * 2 + b.w * b.d) * 34 * q.foliage);
    for (let i = 0; i < count; i++) {
      const s = Math.floor(rand() * 5);
      const u = rand() - 0.5;
      const v = rand();
      if (s === 4) { p.set(b.x + u * b.w, b.top - 0.03, b.z + (v - 0.5) * b.d); n.set(0, 1, 0); }
      else if (s < 2) { p.set(b.x + (s ? 0.5 : -0.5) * b.w, b.top - v * b.h, b.z + u * b.d); n.set(s ? 1 : -1, 0.2, 0); }
      else { p.set(b.x + u * b.w, b.top - v * b.h, b.z + (s === 2 ? 0.5 : -0.5) * b.d); n.set(0, 0.2, s === 2 ? 1 : -1); }
      dir.copy(n).add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.2));
      put(0.26 + rand() * 0.2, 0.45 + rand() * 0.25);
    }
  }
  if (list.length > 0) scene.add(instanced(cardGeometry(), leafMaterial(88, false), list, tints, true));
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], tints: THREE.Color[], shadow: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, tints[i]); });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  return mesh;
}

/** 登れるツタに、立体の葉を付ける */
export function addIvy(scene: THREE.Scene, stage: StageDef, q: QualitySettings): void {
  const vines = stage.interactables.filter((d): d is ClimbableDef => d.kind === 'climbable' && d.look === 'vine');
  if (vines.length === 0) return;
  const rand = seeded(31);
  const list: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const v of vines) {
    const host = stage.solids?.find((o) => o.name === v.embeddedIn);
    if (!host || host.kind !== 'cylinder') continue; // 麻ひもの柱など、幹に絡んでいない物には葉を付けない
    const r = host.r + 0.015;
    const face = Math.atan2(v.x - host.x, v.z - host.z);
    const count = Math.round(v.w * v.h * 260 * Math.max(0.5, q.foliage));
    for (let i = 0; i < count; i++) {
      const a = face + (rand() - 0.5) * (v.w / r) * 1.1;
      const y = v.top - v.h + rand() * v.h;
      const dir = new THREE.Vector3(Math.sin(a) * 0.55 + (rand() - 0.5) * 0.8, 0.5 - rand() * 1.3, Math.cos(a) * 0.55 + (rand() - 0.5) * 0.8).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir);
      const s = 0.09 + rand() * 0.07;
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(host.x + Math.sin(a) * r, y, host.z + Math.cos(a) * r), quat, new THREE.Vector3(s, s, s)));
      tints.push(new THREE.Color().setHSL(0.24, 0.2, 0.55 + rand() * 0.3));
    }
  }
  scene.add(instanced(cardGeometry(), leafMaterial(100, true), list, tints, true));
}

/** 草むら：細い葉を数本束ねた株を、土の面に生やす */
export function addGrass(scene: THREE.Scene, stage: StageDef, q: QualitySettings): void {
  const soils = stage.boxes.filter((b) => b.color === 'ground');
  if (soils.length === 0) return;
  const solids = (stage.solids ?? []).map(solidAabb);
  const rand = seeded(12);
  const list: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  const blocked = (x: number, z: number, y: number, self: BoxDef): boolean =>
    stage.boxes.some((b) => b !== self && !b.isGround && b.top > y + 0.02 && b.top - b.h < y + 0.35
      && Math.abs(x - b.x) < b.w / 2 + 0.03 && Math.abs(z - b.z) < b.d / 2 + 0.03)
    || solids.some((s) => s.maxY > y && s.minY < y + 0.2 && x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ)
    // 家の中の床には生やさない
    || (stage.id === 'house' && ((Math.abs(x) < 8.3 && z > -7.3 && z < 5.3) || (x > -7 && x < 0.2 && z > 0 && z < 6.6)))
    // 沢の水の中
    || (stage.id === 'forest' && y < 0.1 && z > -6.05 && z < -3.15);
  const e = new THREE.Euler();
  const quat = new THREE.Quaternion();
  for (const g of soils) {
    const count = Math.round(g.w * g.d * 46 * q.foliage);
    for (let i = 0; i < count; i++) {
      const x = g.x + (rand() - 0.5) * g.w;
      const z = g.z + (rand() - 0.5) * g.d;
      // まばらな所と茂った所を作る
      const patch = Math.sin(x * 1.3 + Math.sin(z * 0.9) * 2) * Math.cos(z * 1.1 + x * 0.4);
      if (rand() > 0.55 + patch * 0.45 || blocked(x, z, g.top, g)) continue;
      const s = 0.55 + rand() * 0.75 + Math.max(0, patch) * 0.45;
      quat.setFromEuler(e.set(0, rand() * Math.PI * 2, 0));
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, g.top - 0.005, z), quat, new THREE.Vector3(s, s * (0.8 + rand() * 0.5), s)));
      tints.push(new THREE.Color().setHSL(0.17 + rand() * 0.09, 0.38 + rand() * 0.15, 0.13 + rand() * 0.12));
    }
  }
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
  sway(mat, 0.018);
  scene.add(instanced(tuftGeometry(), mat, list, tints, false));
  addLitter(scene, stage, q, soils, blocked);
}

/** 落ち葉：反り返った葉を1枚ずつ土の上へ撒く */
function addLitter(
  scene: THREE.Scene, stage: StageDef, q: QualitySettings, soils: BoxDef[],
  blocked: (x: number, z: number, y: number, self: BoxDef) => boolean,
): void {
  const rand = seeded(55);
  const list: THREE.Matrix4[] = [];
  const tints: THREE.Color[] = [];
  const e = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const density = stage.id === 'forest' ? 130 : 12;
  for (const g of soils) {
    const count = Math.round(g.w * g.d * density * q.foliage);
    for (let i = 0; i < count; i++) {
      const x = g.x + (rand() - 0.5) * g.w;
      const z = g.z + (rand() - 0.5) * g.d;
      const drift = Math.sin(x * 0.8 + 1.7) * Math.sin(z * 1.1 + x * 0.5);
      if (rand() > 0.5 + drift * 0.5 || blocked(x, z, g.top, g)) continue;
      const s = 0.022 + rand() * 0.032;
      quat.setFromEuler(e.set((rand() - 0.5) * 0.6, rand() * Math.PI * 2, (rand() - 0.5) * 0.6));
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, g.top + 0.004, z), quat, new THREE.Vector3(s, s, s)));
      tints.push(new THREE.Color().setHSL(0.055 + rand() * 0.06, 0.35 + rand() * 0.3, 0.07 + rand() * 0.13));
    }
  }
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, metalness: 0 });
  scene.add(instanced(litterGeometry(), mat, list, tints, false));
}

/** 葉1枚（長さ1）。中央の筋で折れ、先が少し反る */
function litterGeometry(): THREE.BufferGeometry {
  const mid = [[0, 0, -0.5], [0, 0.02, -0.15], [0, 0.03, 0.2], [0, 0.16, 0.5]];
  const half = [0, 0.27, 0.22, 0];
  const pos: number[] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const edge = (k: number): number[] => [s * half[k], mid[k][1] + half[k] * 0.45, mid[k][2]];
    if (half[i] > 0) pos.push(...mid[i], ...edge(i), ...mid[i + 1]);
    if (half[i + 1] > 0) pos.push(...(half[i] > 0 ? edge(i) : mid[i]), ...edge(i + 1), ...mid[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** 草1株：先の細い葉を5枚。法線は上向きにそろえ、地面となじむ明るさにする */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const rand = seeded(3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rand();
    const h = 0.055 + rand() * 0.05;
    const lean = 0.02 + rand() * 0.035;
    const w = 0.0035;
    const cx = Math.cos(a) * 0.014;
    const cz = Math.sin(a) * 0.014;
    const sx = -Math.sin(a) * w;
    const sz = Math.cos(a) * w;
    const mid = [cx + Math.cos(a) * lean * 0.35, h * 0.6, cz + Math.sin(a) * lean * 0.35];
    const tip = [cx + Math.cos(a) * lean, h, cz + Math.sin(a) * lean];
    const A = [cx - sx, 0, cz - sz];
    const B = [cx + sx, 0, cz + sz];
    const C = [mid[0] - sx * 0.7, mid[1], mid[2] - sz * 0.7];
    const D = [mid[0] + sx * 0.7, mid[1], mid[2] + sz * 0.7];
    for (const [v, t] of [[A, 0], [B, 0], [D, 0.6], [A, 0], [D, 0.6], [C, 0.6], [C, 0.6], [D, 0.6], [tip, 1]] as Array<[number[], number]>) {
      pos.push(...v);
      uv.push(0.5, t);
      nor.push(Math.cos(a) * 0.25, 0.97, Math.sin(a) * 0.25);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
