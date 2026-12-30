import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StageDef } from '../stages/stageTypes';
import { surface, surfaceTile } from './surfaces';

/**
 * 見た目だけの飾り。当たり判定は持たない。
 * **足場と見間違える物は置かない**：床に貼り付く薄い物か、天井ぎわ・手の届かない所だけにする。
 */
export function addDecor(scene: THREE.Scene, stage: StageDef): void {
  addCutFaces(scene, stage);
  if (stage.id === 'house') houseDecor(scene);
  if (stage.id === 'factory') factoryDecor(scene);
  if (stage.id === 'forest') lightShafts(scene);
}

/** 床に貼る面 */
function floorPanel(scene: THREE.Scene, mat: THREE.Material, x: number, z: number, w: number, d: number, y: number, tile: number): void {
  const geo = new THREE.PlaneGeometry(w, d);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * d) / tile);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.receiveShadow = true;
  scene.add(m);
}

function houseDecor(scene: THREE.Scene): void {
  // 玄関の土間（色の違う床）
  floorPanel(scene, surface('concrete'), 4.0, 4.3, 1.9, 1.3, 0.454, surfaceTile('concrete'));
  // 2階の書斎のラグ
  floorPanel(scene, surface('fabric', 0xa98f74), 5.9, 1.2, 1.5, 2.0, 3.204, surfaceTile('fabric'));
}

function factoryDecor(scene: THREE.Scene): void {
  // 天井の蛍光灯（屋根のすぐ下。猫の届く足場は近くに無い）
  const tube = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe6f3ff, emissiveIntensity: 5 });
  const cover = surface('metal');
  for (const [x, z] of [[-10.5, 14], [0.5, 14], [-10.5, 3], [1, 4]]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.34), cover);
    c.position.set(x, 8.92, z);
    scene.add(c);
    for (const o of [-0.08, 0.08]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 8), tube);
      t.rotation.z = Math.PI / 2;
      t.position.set(x, 8.85, z + o);
      scene.add(t);
    }
  }
  // 床の区画線（黄色い塗装）
  const paint = new THREE.MeshStandardMaterial({ color: 0xc39a1e, roughness: 0.8, transparent: true, opacity: 0.6 });
  for (const [x, z, w, d] of [[-1.9, 6, 0.1, 26], [-4, 18.2, 18, 0.1]]) floorPanel(scene, paint, x, z, w, d, 0.004, 1);
}

/** 木漏れ日：木の間から斜めに差す光の筋 */
function lightShafts(scene: THREE.Scene): void {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const x = c.getContext('2d')!;
  const img = x.createImageData(64, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 64; i++) {
    const side = Math.sin((i / 63) * Math.PI) ** 2;
    const along = Math.sin((j / 255) * Math.PI) ** 0.8;
    const k = (j * 64 + i) * 4;
    img.data[k] = 255; img.data[k + 1] = 232; img.data[k + 2] = 178;
    img.data[k + 3] = side * along * 255;
  }
  x.putImageData(img, 0, 0);
  const mat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, fog: false,
  });
  const dir = new THREE.Vector3(9, 13, 7).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  for (const [px, pz, w] of [[-3, 1, 1.1], [1.6, -1.5, 0.8], [3.8, 1.4, 1.2], [-1.4, -9, 1.4], [2.4, -12, 1], [-3, -20, 1.5], [1.5, -24, 1.1]]) {
    for (const turn of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 11), mat);
      m.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
      m.position.set(px, pz < -16 ? 8 : 4, pz).addScaledVector(dir, 1);
      m.userData.noAO = true;
      scene.add(m);
    }
  }
}

/** 切り株の切り口に年輪を見せる（低い幹だけ） */
function addCutFaces(scene: THREE.Scene, stage: StageDef): void {
  const faces: THREE.BufferGeometry[] = [];
  for (const s of stage.solids ?? []) {
    if (s.kind !== 'cylinder' || s.color !== 'bark' || s.top - s.bottom > 1.6) continue;
    faces.push(new THREE.CircleGeometry(s.r * 0.985, 40).rotateX(-Math.PI / 2).translate(s.x, s.top + 0.003, s.z));
  }
  if (faces.length === 0) return;
  const mesh = new THREE.Mesh(mergeGeometries(faces), surface('rings'));
  mesh.receiveShadow = true;
  scene.add(mesh);
}
