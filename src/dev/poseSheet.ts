import * as THREE from 'three';
import { CatView } from '../player/CatView';
import { findSkin } from '../player/cat/catSkins';
import { currentQuality } from '../render/quality';

/**
 * 猫の姿勢をコマ送りで並べて見る（開発時だけ。ゲームには含まれない）。
 * ブラウザのコンソールで `(await import('/src/dev/poseSheet.ts')).poseSheet()`
 */
export function poseSheet(skin = 'chatora', angle = -Math.PI / 2): void {
  const cols = 6;
  const rows: Array<[string, (v: CatView, i: number) => void]> = [
    ['歩き', (v, i) => run(v, i === 0 ? 60 : 6.9, 0.8, true)],
    ['走り', (v, i) => run(v, i === 0 ? 60 : 4, 3, true)],
    ['跳ぶ', (v, i) => run(v, i === 0 ? 5 : 6, 2.5, false, [3.4, 2.4, 1, -0.6, -2.4, -3.6][i])],
    ['着地・爪', (v, i) => { if (i === 3) v.playSwipe(); run(v, i < 3 ? 3 : 5, 0, true); }],
    ['座る・休む', (v, i) => { if (i === 3) v.setResting(true); run(v, i === 0 ? 420 : i === 3 ? 25 : i > 3 ? 70 : 40, 0, true); }],
  ];
  const canvas = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  const [w, h] = [200, 150];
  r.setSize(cols * w, rows.length * h);
  r.setScissorTest(true);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  canvas.style.cssText += ';position:fixed;left:0;top:0;z-index:9999';
  canvas.addEventListener('click', () => { canvas.remove(); r.dispose(); });
  document.body.appendChild(canvas);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8c9298);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a6258, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-2, 3, -1);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2, 0.01, 2), new THREE.MeshStandardMaterial({ color: 0x5c6066 }));
  floor.position.y = -0.135;
  scene.add(floor);
  const view = new CatView(scene, findSkin(skin), currentQuality());
  const cam = new THREE.PerspectiveCamera(24, w / h, 0.05, 10);
  cam.position.set(Math.sin(angle) * 1.45, 0.12, Math.cos(angle) * 1.45);
  cam.lookAt(0, 0.0, 0.04);
  rows.forEach(([, step], row) => {
    for (let i = 0; i < cols; i++) {
      step(view, i);
      r.setViewport(i * w, (rows.length - 1 - row) * h, w, h);
      r.setScissor(i * w, (rows.length - 1 - row) * h, w, h);
      r.render(scene, cam);
    }
  });
}

function run(v: CatView, frames: number, speed: number, grounded: boolean, vy = 0): void {
  for (let i = 0; i < frames; i++) v.pose(1 / 60, speed, grounded, vy);
}
