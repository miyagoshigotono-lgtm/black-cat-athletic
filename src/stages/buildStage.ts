import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Physics } from '../core/Physics';
import type { BoxColor, BoxDef, SolidDef, StageDef } from './stageTypes';
import { beamFrame, clumpPoints } from './geometry';
import { boxUV, layOf, surface, surfaceTile, type SurfaceKind } from '../render/surfaces';
import { lookOf, type Look } from '../render/looks';
import { boxModel, roundModel } from '../render/models';
import { addGrass, addIvy, addLeaves } from '../render/foliage';
import { addDecor } from '../render/decor';
import type { QualitySettings } from '../render/quality';

/** 角を丸めない物（壁どうし・床どうしの継ぎ目に溝が出るため） */
const SHARP: ReadonlySet<BoxColor> = new Set<BoxColor>(['ground', 'wall', 'concrete', 'factory', 'roof', 'boards']);

/** 名前から決まる 0〜1 の値（同じ素材の物に、同じ模様が並ばないようにずらす） */
function nameOffset(name: string): number {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) >>> 0;
  return (h % 997) / 997;
}

/** 箱の見た目。外寸は当たり判定と同じで、角だけをわずかに丸めて光を拾わせる */
export function boxGeometry(w: number, h: number, d: number, color: BoxColor, name: string, kind: SurfaceKind = color): THREE.BufferGeometry {
  const min = Math.min(w, h, d);
  const geo = SHARP.has(color) || min < 0.02
    ? new THREE.BoxGeometry(w, h, d)
    : new RoundedBoxGeometry(w, h, d, 2, Math.min(0.018, min * 0.22));
  boxUV(geo, w, h, d, surfaceTile(kind), nameOffset(name), layOf(kind));
  return geo.index ? geo.toNonIndexed() : geo;
}

/**
 * 配置データ（StageDef）から、描画用メッシュと当たり判定を生成する。
 * 描画と物理は必ず同じ数値から作る（見た目と判定のずれを防ぐ）。
 * 草・葉・飾りは見た目だけで、当たり判定を持たない。
 * 爪の対象（interactables）は registry.ts が別に作る。
 */
export function buildStage(scene: THREE.Scene, physics: Physics, stage: StageDef, q: QualitySettings): void {
  // 描画は素材ごとに1つのメッシュへまとめる（どれも動かないので、ドローコールを減らせる）。
  // 当たり判定は1つずつ作る（数は変わらない）。
  const shapes = new Map<string, { kind: SurfaceKind; tint?: number; geos: THREE.BufferGeometry[] }>();
  const put = (kind: SurfaceKind, tint: number | undefined, geo: THREE.BufferGeometry): void => {
    const key = `${kind}/${tint ?? ''}`;
    const group = shapes.get(key);
    if (group) group.geos.push(geo);
    else shapes.set(key, { kind, tint, geos: [geo] });
  };

  for (const b of stage.boxes) {
    if (!DRAWN_ELSEWHERE.test(b.name)) {
      const look = lookOf(stage.id, b.name, b.color);
      const parts = boxModel(stage.id, b);
      if (parts) for (const p of parts) put(p.kind, p.tint, p.geo);
      else if (look.alt) putTwoFaced(b, look, put);
      else put(look.kind, look.tint, placedBox(b, look.kind));
    }
    // 中心 y = 上面 − 厚み/2
    physics.addStaticBox({ x: b.x, y: b.top - b.h / 2, z: b.z }, { x: b.w / 2, y: b.h / 2, z: b.d / 2 });
  }
  for (const s of stage.solids ?? []) {
    addSolidCollider(physics, s);
    const look = lookOf(stage.id, s.name, s.color);
    const parts = roundModel(stage.id, s);
    if (parts) for (const p of parts) put(p.kind, p.tint, p.geo);
    else put(look.kind, look.tint, solidGeometry(s, look.kind));
  }

  for (const { kind, tint, geos } of shapes.values()) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) throw new Error(`${kind}：形をまとめられない`);
    const mesh = new THREE.Mesh(merged, surface(kind, tint));
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  addLeaves(scene, stage, q);
  addIvy(scene, stage, q);
  addGrass(scene, stage, q);
  addDecor(scene, stage);

  if (stage.showGrid) {
    // 地面の目盛り（1m 間隔）。距離感をつかむため
    const grid = new THREE.GridHelper(30, 30, 0x4a5540, 0x5f6b52);
    grid.position.y = 0.002;
    scene.add(grid);
  }
}

/** 箱のままでは形が違いすぎるので、scenery.ts が別に描く物（当たり判定は箱のまま） */
const DRAWN_ELSEWHERE = /^(網戸|姿見|窓ガラス（.+）)$/;

/** 面の向きで素材を分ける（外壁の外側と内側など） */
function putTwoFaced(b: BoxDef, look: Look, put: (kind: SurfaceKind, tint: number | undefined, geo: THREE.BufferGeometry) => void): void {
  const alt = look.alt!;
  const n = new THREE.Vector3();
  for (const second of [false, true]) {
    const geo = placedBox(b, second ? alt.kind : look.kind);
    const nor = geo.getAttribute('normal');
    const keep: number[] = [];
    for (let i = 0; i < nor.count; i += 3) if (alt.where(n.fromBufferAttribute(nor, i)) === second) keep.push(i, i + 1, i + 2);
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const from = geo.getAttribute(name);
      const data = new Float32Array(keep.length * from.itemSize);
      keep.forEach((v, i) => { for (let k = 0; k < from.itemSize; k++) data[i * from.itemSize + k] = from.getComponent(v, k); });
      out.setAttribute(name, new THREE.BufferAttribute(data, from.itemSize));
    }
    geo.dispose();
    put(second ? alt.kind : look.kind, second ? alt.tint : look.tint, out);
  }
}

function placedBox(b: BoxDef, kind: SurfaceKind): THREE.BufferGeometry {
  const geo = boxGeometry(b.w, b.h, b.d, b.color, b.name, kind);
  geo.translate(b.x, b.top - b.h / 2, b.z);
  return geo;
}

function beamMatrix(s: Extract<SolidDef, { kind: 'beam' }>): { m: THREE.Matrix4; q: THREE.Quaternion; half: [number, number, number]; center: [number, number, number] } {
  const f = beamFrame(s);
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.axisX), new THREE.Vector3(...f.axisY), new THREE.Vector3(...f.axisZ));
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  m.setPosition(f.center[0], f.center[1], f.center[2]);
  return { m, q, half: f.half, center: f.center };
}

function addSolidCollider(physics: Physics, s: SolidDef): void {
  const world = physics.world;
  switch (s.kind) {
    case 'cylinder': {
      const h = s.top - s.bottom;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(s.x, s.bottom + h / 2, s.z));
      world.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, s.r), body);
      return;
    }
    case 'beam': {
      const { q, half, center } = beamMatrix(s);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(center[0], center[1], center[2])
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      );
      world.createCollider(RAPIER.ColliderDesc.cuboid(half[0], half[1], half[2]), body);
      return;
    }
    case 'clump': {
      // 当たり判定も見た目も、同じ頂点の凸包から作る
      const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(clumpPoints(s).flat()));
      if (!desc) throw new Error(`${s.name}：凸包を作れない`);
      world.createCollider(desc, world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
    }
  }
}

function solidGeometry(s: SolidDef, kind: SurfaceKind): THREE.BufferGeometry {
  const tile = surfaceTile(kind);
  const off = nameOffset(s.name);
  switch (s.kind) {
    case 'cylinder': {
      const h = s.top - s.bottom;
      const wood = s.color === 'bark' || s.color === 'branch';
      const geo = new THREE.CylinderGeometry(s.r, s.r, h, s.r > 0.15 ? 28 : 14, wood ? Math.max(1, Math.ceil(h / 0.5)) : 1);
      // 側面の模様を、周の長さと高さからメートルで貼る。周で継ぎ目が出ないよう整数回にする
      const uv = geo.getAttribute('uv');
      const n = geo.getAttribute('normal');
      const p = geo.getAttribute('position');
      const around = Math.max(1, Math.round((s.r * Math.PI * 2) / tile));
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, p.getX(i) / tile + off, p.getZ(i) / tile);
        else uv.setXY(i, uv.getX(i) * around + off, p.getY(i) / tile + off);
      }
      if (wood) {
        // 幹のわずかなうねり（内側へだけ。当たり判定より外へは出さない）
        for (let i = 0; i < p.count; i++) {
          const a = Math.atan2(p.getZ(i), p.getX(i));
          const k = 1 - 0.03 * (0.5 + 0.5 * Math.sin(a * 5 + p.getY(i) * 1.3 + off * 9));
          if (Math.abs(n.getY(i)) < 0.5) p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
        }
        geo.computeVertexNormals();
      }
      geo.translate(s.x, s.bottom + h / 2, s.z);
      return geo.toNonIndexed();
    }
    case 'beam': {
      const { m, half } = beamMatrix(s);
      const [w, h, d] = [half[0] * 2, half[1] * 2, half[2] * 2];
      const geo = s.color === 'branch' || s.color === 'bark' ? logGeometry(w, h, d, tile, off) : boxGeometry(w, h, d, s.color, s.name, kind);
      geo.applyMatrix4(m);
      return geo;
    }
    case 'clump': {
      const hull = new ConvexGeometry(clumpPoints(s).map((v) => new THREE.Vector3(...v)));
      hull.deleteAttribute('uv');
      if (s.color === 'rock') {
        // 岩：面の境目をならして、角の取れた石に見せる（形は当たり判定のまま）
        hull.deleteAttribute('normal');
        const soft = mergeVertices(hull, 1e-4);
        soft.computeVertexNormals();
        const flat = hull;
        flat.computeVertexNormals();
        const out = soft.toNonIndexed();
        const a = out.getAttribute('normal');
        const b = flat.getAttribute('normal');
        if (a.count === b.count) {
          for (let i = 0; i < a.count; i++) {
            const v = new THREE.Vector3(a.getX(i) + b.getX(i) * 0.8, a.getY(i) + b.getY(i) * 0.8, a.getZ(i) + b.getZ(i) * 0.8).normalize();
            a.setXYZ(i, v.x, v.y, v.z);
          }
        }
        facetUV(out, tile, off);
        return out;
      }
      // 葉の塊：葉の奥に見える暗い芯。葉の束の内側に隠れるよう一回り小さくする
      hull.translate(-s.x, -s.y, -s.z);
      hull.scale(0.94, 0.985, 0.94);
      hull.translate(s.x, s.y, s.z);
      boxUV(hull, 1, 1, 1, tile, off);
      return hull.index ? hull.toNonIndexed() : hull;
    }
  }
}

/**
 * 岩の模様を、三角形ごとに向きを決めて貼る。
 * 角をならした法線で頂点ごとに向きを選ぶと、1枚の面の中で投影が混ざって縞に伸びてしまう。
 */
function facetUV(geo: THREE.BufferGeometry, tile: number, off: number): void {
  const p = geo.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [u, v, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(v.subVectors(c, a)).normalize();
    // 面に沿った横向き u と、面に沿った上向き v
    if (Math.abs(n.y) > 0.97) u.set(1, 0, 0); else u.crossVectors(up, n).normalize();
    v.crossVectors(n, u);
    for (const [k, q] of [a, b, c].entries()) {
      uv[(i + k) * 2] = q.dot(u) / tile + off;
      uv[(i + k) * 2 + 1] = q.dot(v) / tile + off * 0.37;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** 枝・倒木：箱の当たり判定に内側から沿う、角の丸い丸太。上の面は箱と同じ高さで平らに近い */
function logGeometry(w: number, h: number, d: number, tile: number, off: number): THREE.BufferGeometry {
  const seg = 18;
  const rings = Math.max(1, Math.ceil(d / 0.35));
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const e = 0.62; // 1 で楕円、0 に近いほど四角
  for (let j = 0; j <= rings; j++) {
    const z = -d / 2 + (d * j) / rings;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      // 下側だけを少し不ぞろいに細らせる
      const under = s < 0 ? 1 - 0.09 * (0.5 + 0.5 * Math.sin(z * 4.1 + off * 20 + i)) : 1;
      pos.push(Math.sign(c) * Math.abs(c) ** e * (w / 2), Math.sign(s) * Math.abs(s) ** e * (h / 2) * under, z);
      uv.push(z / tile + off, (i / seg) * Math.max(1, Math.round(((w + h) * 2) / tile)));
    }
  }
  const row = seg + 1;
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = j * row + i;
    idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  // 両端の切り口
  for (const [j, flip] of [[0, true], [rings, false]] as Array<[number, boolean]>) {
    const base = pos.length / 3;
    pos.push(0, 0, j === 0 ? -d / 2 : d / 2);
    uv.push(off, off);
    for (let i = 0; i <= seg; i++) {
      const k = (j * row + i) * 3;
      pos.push(pos[k], pos[k + 1], pos[k + 2]);
      uv.push(pos[k] / tile + off, pos[k + 1] / tile + off);
    }
    for (let i = 0; i < seg; i++) idx.push(base, base + 1 + (flip ? i + 1 : i), base + 1 + (flip ? i : i + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const out = g.toNonIndexed();
  // 属性の並びをほかの形とそろえる（まとめるときに必要）
  return out;
}
