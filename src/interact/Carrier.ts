import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { boxGeometry } from '../stages/buildStage';
import { surface } from '../render/surfaces';
import type { Interactable, ClawHit, Powered } from './Interactable';
import type { CatController } from '../player/CatController';
import type { Physics } from '../core/Physics';
import { pendantBox, type CarrierDef } from '../stages/stageTypes';

/** 動き出し・止まり際の加減速 [m/s²]。急に動くと、猫も人も足をすくわれて見える */
const ACCEL = 1.6;
const LAMP_OFF = 0x5a2b22;
const LAMP_ON = 0xffb03a;

/**
 * 天井クレーンの荷。上に乗った猫ごと、2点の間を水平に運ぶ。
 * 荷の角の押しボタンか、つながったスイッチで向きが変わる。途中で押せば、その場から引き返す（可逆）。
 */
export class Carrier implements Interactable, Powered {
  readonly kind = 'carrier';
  readonly mode = 'instant' as const;
  readonly name: string;
  readonly colliders: readonly RAPIER.Collider[];

  private readonly world: RAPIER.World;
  private readonly body: RAPIER.RigidBody;
  private readonly home = new THREE.Vector3();
  private readonly away = new THREE.Vector3();
  private readonly current = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly length: number;
  private readonly speed: number;
  private readonly half: { x: number; y: number; z: number };
  /** 元の位置からの距離と、今の速さ（向き dir が正） */
  private at = 0;
  private velocity = 0;
  private toAway = false;
  private readonly load = new THREE.Group();
  private readonly bridge = new THREE.Group();
  private readonly lamp: THREE.MeshStandardMaterial;
  private readonly tmp = new THREE.Vector3();

  constructor(def: CarrierDef, physics: Physics, scene: THREE.Scene) {
    this.name = def.name;
    this.world = physics.world;
    this.speed = def.speed;
    const cy = def.top - def.h / 2;
    this.home.set(def.x, cy, def.z);
    this.away.set(def.x + def.moveX, cy, def.z + def.moveZ);
    this.dir.subVectors(this.away, this.home);
    this.length = this.dir.length();
    this.dir.normalize();
    this.current.copy(this.home);
    this.half = { x: def.w / 2, y: def.h / 2, z: def.d / 2 };

    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.home.x, this.home.y, this.home.z),
    );
    const p = pendantBox(def);
    const pendantAt = { x: p.x - def.x, y: p.top - p.h / 2 - cy, z: p.z - def.z };
    // 爪の対象は押しボタンだけ。荷まで対象にすると、荷の上で爪を出したときに足元の荷を掻いてしまい、ボタンに届かない
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(this.half.x, this.half.y, this.half.z), this.body);
    this.colliders = [
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(p.w / 2, p.h / 2, p.d / 2).setTranslation(pendantAt.x, pendantAt.y, pendantAt.z),
        this.body,
      ),
    ];

    // --- 荷：パレットに載せた木箱を、帯で締めてある ---
    const wood = surface('crate');
    const steel = surface('steel');
    const dark = new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.7, metalness: 0.3 });
    const put = (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(boxGeometry(w, h, d, 'crate', def.name), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const pallet = 0.13;
    put(this.load, def.w - 0.04, def.h - pallet, def.d - 0.04, 0, pallet / 2, 0, wood);
    for (const z of [-0.42, 0, 0.42]) put(this.load, def.w, pallet - 0.04, 0.12, 0, -this.half.y + (pallet - 0.04) / 2, z * def.d, wood);
    put(this.load, def.w, 0.04, def.d, 0, -this.half.y + pallet - 0.02, 0, wood);
    for (const x of [-0.27, 0.27]) put(this.load, 0.05, def.h - pallet + 0.012, def.d - 0.02, x * def.w, pallet / 2, 0, dark);

    // --- 吊り具：四隅の鎖 → フック → ワイヤ ---
    const hookY = 1.55;
    const cable = (a: THREE.Vector3, b: THREE.Vector3, r: number, parent: THREE.Object3D): void => {
      const len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), steel);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      m.castShadow = true;
      parent.add(m);
    };
    const hook = new THREE.Vector3(0, this.half.y + hookY, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      cable(new THREE.Vector3(sx * (this.half.x - 0.04), this.half.y - 0.02, sz * (this.half.z - 0.04)), hook, 0.014, this.load);
    }
    const yellow = new THREE.MeshStandardMaterial({ color: 0xd9a427, roughness: 0.55, metalness: 0.25 });
    put(this.load, 0.26, 0.34, 0.18, 0, hook.y + 0.18, 0, yellow);
    const up = def.rail.y - cy - 0.2;
    for (const x of [-0.07, 0.07]) cable(new THREE.Vector3(x, hook.y + 0.3, 0), new THREE.Vector3(x, up, 0), 0.011, this.load);

    // --- 押しボタン ---
    put(this.load, p.w, p.h, p.d, pendantAt.x, pendantAt.y, pendantAt.z, yellow);
    this.lamp = new THREE.MeshStandardMaterial({ color: LAMP_OFF, emissive: LAMP_OFF, emissiveIntensity: 0.4, roughness: 0.4 });
    for (const y of [0.08, -0.06]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, p.w + 0.03, 14), this.lamp);
      b.rotation.z = Math.PI / 2;
      b.position.set(pendantAt.x, pendantAt.y + y, pendantAt.z);
      this.load.add(b);
    }
    cable(new THREE.Vector3(pendantAt.x, pendantAt.y + p.h / 2, pendantAt.z), new THREE.Vector3(pendantAt.x * 0.2, up, 0), 0.008, this.load);

    // --- 桁と巻き上げ機（荷といっしょに走る） ---
    const span = def.rail.to - def.rail.from;
    const mid = (def.rail.from + def.rail.to) / 2 - def.x;
    for (const z of [-0.42, 0.42]) put(this.bridge, span, 0.36, 0.16, mid, 0, z, yellow);
    for (const x of [def.rail.from - def.x + 0.12, def.rail.to - def.x - 0.12]) put(this.bridge, 0.22, 0.3, 1.5, x, -0.02, 0, yellow);
    put(this.bridge, 0.7, 0.34, 0.66, 0, 0.02, 0, dark);
    this.bridge.position.set(def.x, def.rail.y, def.z);
    scene.add(this.load, this.bridge);

    // --- 走行レール（動かない）。壁ぎわに2本 ---
    const from = Math.min(this.home.z, this.away.z) - 1.1;
    const to = Math.max(this.home.z, this.away.z) + 1.1;
    for (const x of [def.rail.from + 0.12, def.rail.to - 0.12]) {
      put(scene, 0.2, 0.24, to - from, x, def.rail.y - 0.3, (from + to) / 2, steel);
    }
    this.place();
  }

  get isRunning(): boolean {
    return this.toAway;
  }

  /** 行き先を反対側へ切り替える */
  toggle(): boolean {
    this.toAway = !this.toAway;
    return this.toAway;
  }

  onClaw(_hit: ClawHit, _cat: CatController): boolean {
    this.toggle();
    return false;
  }

  fixedUpdate(dt: number, cat: CatController): void {
    const riding = this.catIsOn(cat);
    if (riding) cat.riding = true;
    const target = this.toAway ? this.length : 0;
    const left = target - this.at;
    // 残りの距離で止まりきれる速さまでに抑える（v² = 2as）
    const want = Math.sign(left) * Math.min(this.speed, Math.sqrt(2 * ACCEL * Math.abs(left)));
    const dv = THREE.MathUtils.clamp(want - this.velocity, -ACCEL * dt, ACCEL * dt);
    this.velocity += dv;
    let next = this.at + this.velocity * dt;
    if (Math.abs(target - next) < 0.004 && Math.abs(this.velocity) < 0.12) { next = target; this.velocity = 0; }
    const moved = next - this.at;
    this.at = next;
    const lit = moved !== 0;
    this.lamp.color.setHex(lit ? LAMP_ON : LAMP_OFF);
    this.lamp.emissive.setHex(lit ? LAMP_ON : LAMP_OFF);
    if (moved === 0) return;
    // 動く前の位置で、上に乗っているかを見る（同じ1歩で、床と猫が同じだけ動く）
    if (riding) cat.carry.addScaledVector(this.dir, moved / dt);
    this.place();
    // setNextKinematicTranslation（速度を持つ動き）だと、猫のコントローラーも床の速度を足してしまい、
    // carry と二重になって荷の上を滑る（実測で最大 1m）。位置を直接置き換え、運ぶのは carry だけにする
    this.body.setTranslation(this.current, true);
  }

  /** 元の位置に戻す（開発時のルート自動テスト用） */
  reset(): void {
    this.toAway = false;
    this.at = 0;
    this.velocity = 0;
    this.place();
    this.body.setTranslation(this.current, true);
  }

  private place(): void {
    this.current.copy(this.home).addScaledVector(this.dir, this.at);
    this.load.position.copy(this.current);
    this.bridge.position.x = this.current.x;
    this.bridge.position.z = this.current.z;
  }

  private catIsOn(cat: CatController): boolean {
    if (cat.isResting || cat.isClimbing) return false;
    const c = cat.getInterpolatedCenter(1, this.tmp);
    const feet = c.y - this.current.y - this.half.y;
    return Math.abs(c.x - this.current.x) < this.half.x + 0.12
      && Math.abs(c.z - this.current.z) < this.half.z + 0.12
      && feet > 0 && feet < 0.32 && cat.grounded;
  }
}
