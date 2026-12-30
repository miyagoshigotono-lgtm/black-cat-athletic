import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { boxGeometry } from '../stages/buildStage';
import { surface } from '../render/surfaces';
import type { Interactable, ClawHit } from './Interactable';
import type { CatController } from '../player/CatController';
import type { Physics } from '../core/Physics';
import type { MovableDef } from '../stages/stageTypes';
import { Atlas, faceOf } from '../render/pen';
import { fusuma, tansu } from '../render/details';

/** 押されたときに動く速さ [m/s] */
const SLIDE_SPEED = 1.2;

/**
 * 押して動かせる台車（SPEC 7「決まった位置間のスライド」）。
 * 爪を当てるたびに、ずらした位置 ↔ 元の位置 を行き来する（可逆）。
 * 猫が上に乗っている間は動かない（乗ったまま運ばれて、変な所へ行かないように）。
 */
export class Movable implements Interactable {
  readonly kind = 'movable';
  readonly mode = 'instant' as const;
  readonly name: string;
  readonly colliders: readonly RAPIER.Collider[];

  private readonly body: RAPIER.RigidBody;
  private readonly mesh: THREE.Mesh;
  private readonly world: RAPIER.World;
  private readonly home = new THREE.Vector3();
  private readonly away = new THREE.Vector3();
  private readonly current = new THREE.Vector3();
  private readonly half: { x: number; y: number; z: number };
  /** 今どちらへ向かっているか（null なら止まっている） */
  private goal: THREE.Vector3 | null = null;
  private atHome = true;

  constructor(def: MovableDef, physics: Physics, scene: THREE.Scene) {
    this.name = def.name;
    this.world = physics.world;
    const cy = def.top - def.h / 2;
    this.home.set(def.x, cy, def.z);
    this.away.set(def.x + def.moveX, cy, def.z + def.moveZ);
    this.current.copy(this.home);
    this.half = { x: def.w / 2, y: def.h / 2, z: def.d / 2 };

    // 動かすのでキネマティック（当たり判定は動くが、物理で押されはしない）
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.home.x, this.home.y, this.home.z),
    );
    this.colliders = [this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(this.half.x, this.half.y, this.half.z),
      this.body,
    )];

    // ふすまは紙。引き出しは箪笥と同じ木、工場の台車は鉄
    const paper = def.name.startsWith('ふすま');
    const kind = paper ? 'paper' : def.insideOf ? 'plank' : 'metal';
    this.mesh = new THREE.Mesh(
      boxGeometry(def.w, def.h, def.d, paper || def.insideOf ? 'wood' : 'metal', def.name, kind),
      surface(kind, paper ? 0xf0e8d4 : def.insideOf ? 0x8f5a38 : 0xc9b06a),
    );
    const print = new Atlas(1024, 280);
    const own = { x: 0, z: 0, w: def.w, d: def.d, top: def.h / 2, h: def.h };
    for (const side of ['n', 's', 'e', 'w'] as const) {
      print.put(`面${side === 'n' || side === 's'}`, faceOf(own, side), (p) => {
        if (paper) { if (p.w > 0.3) fusuma(p, ''); return; }
        if (def.insideOf) { tansu(1)(p, ''); return; }
        p.panel(0.05, 0.05, p.w - 0.1, p.h - 0.4, 0.014);
        p.bolts(0.12, 0.12, p.w - 0.24, p.h - 0.54);
        p.cat(p.w / 2, p.h * 0.36, 0.14, 'rgba(38,32,26,0.8)');
        p.text('移動台', p.w / 2, p.h * 0.53, 0.14, 'rgba(38,32,26,0.8)');
        p.hazard(0, p.h - 0.3, p.w, 0.14);
        p.rect(0, p.h - 0.12, p.w, 0.12, 'rgba(14,12,10,0.8)');
        for (const x of [0.16, p.w - 0.16]) { p.dot(x, p.h - 0.07, 0.068, '#1c1b1a'); p.dot(x, p.h - 0.07, 0.03, '#8b8d8c'); }
        p.wear(0, 0, p.w, p.h, 110, 'dark');
        p.grime(0.4);
      });
    }
    const printed = print.mesh();
    if (printed) this.mesh.add(printed);
    this.mesh.position.copy(this.home);
    scene.add(this.mesh);
  }

  onClaw(_hit: ClawHit, cat: CatController): boolean {
    if (this.goal) return false; // 動いている最中
    if (this.catIsOn(cat)) return false; // 乗っている間は動かない
    this.goal = this.atHome ? this.away : this.home;
    return false;
  }

  fixedUpdate(dt: number, _cat: CatController): void {
    if (!this.goal) return;
    const step = SLIDE_SPEED * dt;
    const left = this.current.distanceTo(this.goal);
    if (left <= step) {
      this.current.copy(this.goal);
      this.atHome = this.goal === this.home;
      this.goal = null;
    } else {
      this.current.lerp(this.goal, step / left);
    }
    this.body.setNextKinematicTranslation(this.current);
    this.mesh.position.copy(this.current);
  }

  /**
   * 元の位置に戻す（開発時のルート自動テスト用）。
   * 1回の読み込みで複数のルートを続けて走らせるとき、前のルートで開けたままだと
   * 次のルートの爪が「閉じる」側に働いてしまうため、ルートごとにここから戻す。
   */
  reset(): void {
    this.goal = null;
    this.atHome = true;
    this.current.copy(this.home);
    this.body.setNextKinematicTranslation(this.home);
    this.body.setTranslation(this.home, true);
    this.mesh.position.copy(this.home);
  }

  /** 猫が台車の上に乗っているか（上面の少し上に体があるか） */
  private catIsOn(cat: CatController): boolean {
    const c = cat.getInterpolatedCenter(1, new THREE.Vector3());
    return Math.abs(c.x - this.current.x) < this.half.x + 0.25
      && Math.abs(c.z - this.current.z) < this.half.z + 0.25
      && c.y > this.current.y && c.y < this.current.y + this.half.y + 0.5;
  }
}
