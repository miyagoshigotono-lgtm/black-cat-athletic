import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { boxGeometry } from '../stages/buildStage';
import { surface } from '../render/surfaces';
import type { Interactable, ClawHit } from './Interactable';
import type { CatController } from '../player/CatController';
import type { Physics } from '../core/Physics';
import { goalParts, type GoalDef } from '../stages/stageTypes';
import { CAT_SHAPE } from '../player/CatParams';
import { AI_BLUE, makeUmbrella } from '../render/umbrella';
import { Atlas, faceOf } from '../render/pen';
import { mikan } from '../render/details';

/**
 * ゴール：爪を当てるとクリアになる物（SPEC 8・9.1）。着いただけでは自動クリアしない。
 *  - 段ボール（森）：傘が差してあり布が敷かれた箱。猫は中に入って丸くなる
 *  - キーボード（工場の事務所）：机の上のキーボード。猫はその上で丸くなる
 */
export class Goal implements Interactable {
  readonly kind = 'goal';
  readonly mode = 'instant' as const;
  readonly name: string;
  readonly colliders: readonly RAPIER.Collider[];
  private cleared = false;

  constructor(
    private readonly def: GoalDef,
    physics: Physics,
    scene: THREE.Scene,
    private readonly onGoal: () => void,
  ) {
    this.name = def.name;
    const look = def.look ?? 'cardboard';
    const keyboard = look === 'keyboard';
    const base = def.baseY ?? 0;
    const kind = look === 'bed' ? 'cloth' : 'cardboard';
    const body = keyboard
      ? new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.5 })
      : look === 'bed' ? surface('fabric', 0xe2cdb0) : surface('cardboard');
    const colliders: RAPIER.Collider[] = [];
    for (const p of goalParts(def)) {
      const cy = p.top - p.h / 2;
      colliders.push(physics.addStaticBox({ x: p.x, y: cy, z: p.z }, { x: p.w / 2, y: p.h / 2, z: p.d / 2 }));
      const mesh = new THREE.Mesh(boxGeometry(p.w, p.h, p.d, kind, p.name), body);
      mesh.position.set(p.x, cy, p.z);
      scene.add(mesh);
    }
    this.colliders = colliders;

    if (look === 'bed') {
      // ふちの丸いクッション（見た目だけ）
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(Math.min(def.w, def.d) / 2, def.height * 0.55, 16, 40),
        plush(),
      );
      rim.position.set(def.x, base + def.height, def.z);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(def.w / Math.min(def.w, def.d), 1, def.d / Math.min(def.w, def.d));
      scene.add(rim);
      // 中に敷いた藍の毛布（見た目だけ。「あの人」の物はどれも藍）
      const blanket = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), surface('fabric', AI_BLUE));
      blanket.position.set(def.x, base + def.height, def.z);
      blanket.scale.set(def.w / 2 - 0.05, 0.022, def.d / 2 - 0.05);
      blanket.receiveShadow = true;
      scene.add(blanket);
      return;
    }

    if (keyboard) {
      // キーの面（見た目だけ）：本体の上に薄く重ねる
      const keys = new THREE.Mesh(
        new THREE.BoxGeometry(def.w - 0.04, 0.004, def.d - 0.03),
        new THREE.MeshStandardMaterial({ map: keyTexture(), roughness: 0.6 }),
      );
      keys.position.set(def.x, base + def.height + 0.002, def.z);
      scene.add(keys);
      return;
    }

    // 布（見た目だけ）：底の上に厚み 0.03
    const cloth = new THREE.Mesh(
      boxGeometry(def.w - 2 * def.wall - 0.02, 0.03, def.d - 2 * def.wall - 0.02, 'cloth', '布'),
      surface('fabric', 0xeadfcd),
    );
    cloth.position.set(def.x, base + def.wall + 0.015, def.z);
    scene.add(cloth);

    // 傘の布（見た目だけ）。柄は配置データの「傘の柄」（高さ 1.0、段ボールの右壁の外）
    const canopy = makeUmbrella(0.6);
    canopy.position.set(def.x + def.w / 2 + 0.035, base + 1.02, def.z);
    canopy.rotation.z = 0.25; // 段ボールの上へ少し傾ける

    // 箱はみかんの段ボール
    const print = new Atlas(512, 380);
    const outer = { x: def.x, z: def.z, w: def.w, d: def.d, top: base + def.height, h: def.height };
    for (const side of ['n', 's', 'e', 'w'] as const) print.put('みかん', faceOf(outer, side), (p) => mikan(p, ''));
    const printed = print.mesh();
    if (printed) scene.add(printed);
    scene.add(canopy);
  }

  /** 開発時のルート自動テスト用：何度もクリアを試せるように戻す */
  reset(): void {
    this.cleared = false;
  }

  onClaw(_hit: ClawHit, cat: CatController): boolean {
    if (this.cleared) return false;
    this.cleared = true;
    // 体を X 方向（物の長い方）に向けて丸くなる。段ボールは中の底の上、キーボードはその上
    const base = this.def.baseY ?? 0;
    const kind = this.def.look ?? 'cardboard';
    const floor = kind === 'cardboard' ? base + this.def.wall : base + this.def.height;
    const center = new THREE.Vector3(this.def.x, floor + CAT_SHAPE.height / 2 + CAT_SHAPE.offset, this.def.z);
    cat.rest(center, Math.PI / 2);
    this.onGoal();
    return false;
  }
}

/** 猫ベッドのふち：起毛した布 */
function plush(): THREE.MeshStandardMaterial {
  const m = surface('fabric', 0xf0dfc6).clone();
  for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) {
    const tex = m[t]?.clone();
    if (!tex) continue;
    tex.repeat.set(14, 3);
    m[t] = tex;
  }
  return m;
}

/** キーボードのキー（6段） */
function keyTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  const x = c.getContext('2d')!;
  x.fillStyle = '#15171a';
  x.fillRect(0, 0, 1024, 320);
  const rows = [15, 14, 14, 13, 12, 8];
  rows.forEach((n, r) => {
    const w = 1008 / n;
    for (let i = 0; i < n; i++) {
      const wide = r === 5 && i === 3;
      const kx = 8 + i * w;
      const g = x.createLinearGradient(0, r * 52, 0, r * 52 + 46);
      g.addColorStop(0, '#4b4f55');
      g.addColorStop(1, '#303338');
      x.fillStyle = g;
      x.beginPath();
      x.roundRect(kx + 3, 7 + r * 52, w - 6, 45, 6);
      x.fill();
      x.fillStyle = '#c9ccd0';
      if (!wide) x.fillRect(kx + 12, 16 + r * 52, 9 + ((i * 7 + r) % 3) * 3, 3);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
