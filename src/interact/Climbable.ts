import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Interactable, ClawHit } from './Interactable';
import type { CatController } from '../player/CatController';
import type { ClimbableDef, StageDef } from '../stages/stageTypes';
import type { Physics } from '../core/Physics';

/**
 * 登れる面（金網・ツタ）。見た目が違うだけで動作は同じ。
 * **爪は要らない**：体を押し当てると自動で張り付く（SPEC 6.4）。
 * 離れ方はジャンプ（後ろへ飛び降り）・下まで降りる・上まで登って乗り越える。
 * 爪を当てた場合は、他の物と同じように爪痕が付くだけ。
 * 動きそのもの（登り降り・乗り越え）は CatController の「登り状態」が受け持つ。
 */
export class Climbable implements Interactable {
  readonly kind = 'climbable';
  readonly mode = 'touch' as const;
  readonly name: string;
  readonly colliders: readonly RAPIER.Collider[];

  constructor(
    private readonly def: ClimbableDef,
    physics: Physics,
    scene: THREE.Scene,
    stage: StageDef,
  ) {
    this.name = def.name;
    const cy = def.top - def.h / 2;
    this.colliders = [
      physics.addStaticBox({ x: def.x, y: cy, z: def.z }, { x: def.w / 2, y: def.h / 2, z: def.d / 2 }, def.sensor ?? false),
    ];

    // 見た目。登れる動作はどれも同じ
    const material = def.look === 'vine' && !def.name.includes('麻') ? createVineMaterial(def.w, def.h) : createMeshMaterial(def);
    const host = stage.solids?.find((o) => o.name === def.embeddedIn);
    if (host && host.kind === 'cylinder') {
      // 丸い幹：幹より 1cm 外側に、登れる範囲の幅だけ巻き付けた帯
      const r = host.r + 0.01;
      const facing = Math.atan2(def.x - host.x, def.z - host.z); // CylinderGeometry の角度は +Z が 0
      const arc = def.w / r;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r, r, def.h, 12, 1, true, facing - arc / 2, arc), material);
      band.position.set(host.x, cy, host.z);
      scene.add(band);
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.d), material);
      mesh.position.set(def.x, cy, def.z);
      scene.add(mesh);
    }
  }

  /** 爪では登らない（爪痕だけ） */
  onClaw(): boolean {
    return false;
  }

  onTouch(hit: ClawHit, cat: CatController): boolean {
    // 横向きの面にだけ張り付く（上面を引っかいても登りにはならない）
    if (Math.abs(hit.normal.y) > 0.5) return false;
    // 面の厚み（法線方向の寸法）
    const thickness = Math.abs(hit.normal.x) > Math.abs(hit.normal.z) ? this.def.w : this.def.d;
    return cat.startClimb({
      collider: hit.collider,
      point: hit.point,
      normal: hit.normal,
      topY: this.def.top,
      thickness,
    });
  }

}

/** 登れる面の見た目を、物の種類（名前）に合わせて描く：麻ひも・はしご・木パレット・荷崩れ防止ネット・金網 */
function createMeshMaterial(def: ClimbableDef): THREE.MeshStandardMaterial {
  const kind = def.name.includes('柱') || def.name.includes('麻') ? 'rope'
    : def.name.includes('はしご') ? 'ladder'
      : def.name.includes('パレット') ? 'pallet'
        : def.name.includes('ネット') ? 'net' : 'wire';
  // 模様1枚の広さ [m]
  const cell = { rope: 0.12, ladder: 0.3, pallet: 0.24, net: 0.12, wire: 0.05 }[kind];
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const x = canvas.getContext('2d')!;
  const bar = (x0: number, y0: number, w: number, h: number, light: string, dark: string, upright: boolean): void => {
    const g = upright ? x.createLinearGradient(x0, 0, x0 + w, 0) : x.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, dark);
    g.addColorStop(0.35, light);
    g.addColorStop(1, dark);
    x.fillStyle = g;
    x.fillRect(x0, y0, w, h);
  };
  if (kind === 'rope') {
    for (let i = 0; i < 8; i++) {
      bar(0, i * 16, size, 16, '#cdb07c', '#6e5633', false);
      x.strokeStyle = 'rgba(70, 50, 25, 0.5)';
      x.lineWidth = 2;
      for (let k = -1; k < 12; k++) { x.beginPath(); x.moveTo(k * 12, i * 16 + 15); x.lineTo(k * 12 + 11, i * 16 + 1); x.stroke(); }
    }
  } else if (kind === 'ladder') {
    bar(0, 52, size, 18, '#c9a43a', '#5d4712', false);
    bar(0, 0, 10, size, '#d1ab3d', '#5d4712', true);
  } else if (kind === 'pallet') {
    bar(0, 14, size, 74, '#b98f5b', '#8a6539', false);
    x.strokeStyle = 'rgba(80, 52, 24, 0.45)';
    for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(0, 20 + i * 8); x.bezierCurveTo(40, 16 + i * 8, 90, 25 + i * 8, size, 20 + i * 8); x.stroke(); }
  } else {
    const line = (w: number, color: string): void => {
      x.strokeStyle = color;
      x.lineWidth = w;
      x.beginPath();
      x.moveTo(-8, -8); x.lineTo(size + 8, size + 8);
      x.moveTo(size + 8, -8); x.lineTo(-8, size + 8);
      x.stroke();
    };
    if (kind === 'net') { line(17, '#1f3d2a'); line(8, '#3f7a52'); } else { line(15, '#4c5358'); line(6, '#c2c9ce'); }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.repeat.set(Math.max(1, Math.round(Math.max(def.w, def.d) / cell)), Math.max(1, Math.round(def.h / cell)));
  const metal = kind === 'wire' || kind === 'ladder';
  return new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: metal ? 0.4 : 0.9, metalness: metal ? 0.6 : 0,
  });
}

/** ツタ：葉と蔓を描いた半透明マテリアル（1枚 0.25m 四方を繰り返す） */
function createVineMaterial(w: number, h: number): THREE.MeshStandardMaterial {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 蔓（縦に波打つ線）
    ctx.strokeStyle = '#3d5a24';
    ctx.lineWidth = 5;
    for (const x0 of [30, 90]) {
      ctx.beginPath();
      for (let y = 0; y <= size; y += 8) {
        const x = x0 + Math.sin((y / size) * Math.PI * 2) * 10;
        if (y === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // 葉（決まった位置に楕円。毎回同じ模様にする）
    const leaves: Array<[number, number, number]> = [
      [20, 12, 0.5], [44, 30, -0.6], [18, 58, 0.4], [42, 84, -0.5], [22, 108, 0.6],
      [80, 20, -0.4], [104, 44, 0.5], [78, 70, -0.6], [102, 96, 0.4], [84, 118, -0.5],
    ];
    ctx.fillStyle = '#5f9a3a';
    for (const [x, y, r] of leaves) {
      ctx.beginPath();
      ctx.ellipse(x, y, 13, 8, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(w / 0.25, h / 0.25);
  return new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.3, roughness: 0.8, side: THREE.DoubleSide });
}
