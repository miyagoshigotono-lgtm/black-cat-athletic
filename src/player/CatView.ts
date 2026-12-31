import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CAT_SHAPE } from './CatParams';
import { BONES, EYE, TAIL_BONES, buildCatGeometry, shape } from './cat/catBody';
import { catUniforms, furMaterial, skinMaterial, withFade, type CatUniforms } from './cat/catFur';
import type { CatSkin } from './cat/catSkins';
import type { QualitySettings } from '../render/quality';

/**
 * 猫の見た目。体の形は catBody、毛と毛色は catFur が受け持ち、ここでは骨を動かす。
 *
 * 寸法の基準：root の原点 = 当たり判定の箱の中心。猫は -Z を向く。
 * 当たり判定は X ±0.07 / Y ±0.13 / Z ±0.22 の箱のままで、見た目はそれに触れない。
 *
 * 動きの作り方：
 * - 足先の位置を先に決め、脚の関節は逆算する（着いている足は床の上で滑らない）
 * - 歩きは常歩（左後 → 左前 → 右後 → 右前）、走りは後脚 → 前脚とそろえて蹴る駆け足
 * - 跳ぶ・落ちる・着地・爪・登り・座る・丸くなる は、効き具合（0〜1）でなめらかに混ぜる
 */
const GROUND = -0.13;
const SWIPE_DURATION = 0.34;
/** 立ち止まってから座るまで [s] */
const SIT_AFTER = 6;

interface Leg {
  front: boolean;
  /** 付け根・中の関節・先の骨 */
  bones: [THREE.Bone, THREE.Bone, THREE.Bone];
  l1: number;
  l2: number;
  /** 立ち姿での角度 */
  a1: number;
  a2: number;
  /** 立ち姿での足首の位置 */
  ankle: THREE.Vector3;
  walk: number;
  run: number;
}

const smooth = (a: number, b: number, x: number): number => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class CatView {
  readonly root = new THREE.Group();
  private readonly bones = new Map<string, THREE.Bone>();
  private readonly legs: Leg[] = [];
  private readonly tail: THREE.Bone[] = [];
  private readonly eyes: THREE.Mesh[] = [];
  private readonly ears: THREE.Object3D[] = [];
  private readonly uniforms: CatUniforms;

  private phase = 0;
  private time = 0;
  private walkBlend = 0;
  private runBlend = 0;
  private airBlend = 0;
  private restBlend = 0;
  private sitBlend = 0;
  private stillTime = 0;
  private swipeTime = -1;
  /** 着地の沈み込み（ばね） */
  private squash = 0;
  private squashSpeed = 0;
  private fall = 0;
  private lastY: number | null = null;
  private wasGrounded = true;
  private lastFacing: number | null = null;
  private turn = 0;
  private blink = 0;
  private nextBlink = 2;
  private visualPitch = 0;
  private resting = false;

  private readonly shadowRoot = new THREE.Group();
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly shadowPower: number;
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly inv = new THREE.Matrix4();
  private readonly hip = new THREE.Vector3();
  private readonly foot = new THREE.Vector3();

  constructor(scene: THREE.Object3D, skin: CatSkin, q: QualitySettings) {
    this.uniforms = catUniforms(skin);

    // --- 骨 ---
    for (const b of BONES) {
      const bone = new THREE.Bone();
      bone.name = b.name;
      const parent = b.parent ? BONES.find((o) => o.name === b.parent)! : null;
      bone.position.set(b.rest[0] - (parent?.rest[0] ?? 0), b.rest[1] - (parent?.rest[1] ?? 0), b.rest[2] - (parent?.rest[2] ?? 0));
      if (b.parent) this.bones.get(b.parent)!.add(bone);
      this.bones.set(b.name, bone);
    }
    const skeleton = new THREE.Skeleton(BONES.map((b) => this.bones.get(b.name)!));
    this.root.add(this.bone('hub'));
    this.root.updateMatrixWorld(true);
    skeleton.calculateInverses();

    // --- 体と毛 ---
    const geo = buildCatGeometry(q.catGrid, q.furShells);
    const body = new THREE.SkinnedMesh(geo.core, skinMaterial(this.uniforms));
    const fur = new THREE.SkinnedMesh(geo.fur, furMaterial(this.uniforms));
    for (const m of [body, fur]) {
      this.root.add(m);
      m.bind(skeleton, new THREE.Matrix4());
      m.frustumCulled = false;
      m.receiveShadow = true;
    }
    body.castShadow = true;
    fur.userData.noAO = true;
    // 毛の透け具合は「何点を塗るか」を決めるためだけに使い、画面の透明度には書き込まない。
    // 書き込むと、画面へ合成されるときに毛の色が崩れ、金色の粒が出る
    fur.onBeforeRender = (r) => r.getContext().colorMask(true, true, true, false);
    fur.onAfterRender = (r) => r.getContext().colorMask(true, true, true, true);

    this.addFace(skin);

    // --- 脚の寸法 ---
    for (const [side, x] of [['L', 0], ['R', 1]] as const) {
      for (const kind of ['H', 'F'] as const) {
        const d = ['U', 'M', 'P'].map((p) => BONES.find((b) => b.name === `${kind}${p}${side}`)!);
        const seg = (i: number): [number, number] => [d[i + 1].rest[1] - d[i].rest[1], d[i + 1].rest[2] - d[i].rest[2]];
        const [y1, z1] = seg(0);
        const [y2, z2] = seg(1);
        this.legs.push({
          front: kind === 'F',
          bones: d.map((b) => this.bone(b.name)) as Leg['bones'],
          l1: Math.hypot(y1, z1), l2: Math.hypot(y2, z2), a1: Math.atan2(z1, y1), a2: Math.atan2(z2, y2),
          ankle: new THREE.Vector3(...d[2].rest),
          walk: (kind === 'H' ? 0 : 0.25) + x * 0.5,
          run: (kind === 'H' ? 0 : 0.46) + x * 0.09,
        });
      }
    }
    for (let i = 0; i < TAIL_BONES; i++) this.tail.push(this.bone(`tail${i}`));
    scene.add(this.root);

    // 足元の接地影（影の描画がある品質では薄く添えるだけにする）
    this.shadowPower = q.shadowSize > 0 ? 0.42 : 0.6;
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: contactShadow(), color: 0x000000, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1,
    });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(CAT_SHAPE.width * 2.3, CAT_SHAPE.length * 1.25), this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 1;
    shadow.userData.noAO = true;
    this.shadowRoot.visible = false; // 置く場所が決まるまで（選択画面ではずっと）出さない
    this.shadowRoot.add(shadow);
    scene.add(this.shadowRoot);
  }

  private bone(name: string): THREE.Bone {
    return this.bones.get(name)!;
  }

  /** 目・鼻・耳・ひげ（頭の骨に付ける） */
  private addFace(skin: CatSkin): void {
    const head = this.bone('head');
    const origin = BONES.find((b) => b.name === 'head')!.rest;
    const place = (o: THREE.Object3D, x: number, y: number, z: number): void => {
      const p = shape([x, y, z]);
      o.position.set(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
      head.add(o);
    };
    const u = this.uniforms;

    const eyeGeo = new THREE.SphereGeometry(0.0112, 24, 16);
    eyeGeo.rotateX(-Math.PI / 2); // 極（瞳の中心）を前へ向ける
    const eyeMat = withFade(new THREE.MeshStandardMaterial({
      map: irisTexture(skin.eye), roughness: 0.06, metalness: 0, envMapIntensity: 1.6,
      emissive: skin.eye, emissiveIntensity: 0.06,
    }), u);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.rotation.set(0.08, -s * 0.34, 0);
      place(eye, s * EYE[0], EYE[1], EYE[2] + 0.0034);
      this.eyes.push(eye);
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), withFade(new THREE.MeshStandardMaterial({ color: skin.nose, roughness: 0.38 }), u));
    nose.scale.set(0.0058, 0.0038, 0.0036);
    place(nose, 0, 0.1056, -0.2172);

    const outer = skinMaterial(u);
    const inner = withFade(new THREE.MeshStandardMaterial({
      color: skin.style === 0 && skin.sheen > 0.4 ? 0x4a3436 : 0xc99088, roughness: 0.85, side: THREE.DoubleSide,
    }), u);
    for (const s of [-1, 1]) {
      const ear = new THREE.Group();
      for (const [scale, mat, z] of [[1, outer, 0], [0.76, inner, -0.0016]] as const) {
        const geo = earGeometry(scale, s);
        // 模様を決める座標（頭の中での位置）
        const at = geo.getAttribute('position').clone();
        for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i) + s * 0.0238, at.getY(i) + 0.133, at.getZ(i) - 0.166);
        geo.setAttribute('aRest', at);
        const m = new THREE.Mesh(geo, mat);
        m.position.z = z;
        m.castShadow = scale === 1;
        ear.add(m);
      }
      ear.rotation.set(0.12, -s * 0.28, -s * 0.26);
      place(ear, s * 0.0238, 0.1335, -0.165);
      this.ears.push(ear);
    }

    // ひげと、目の上の長い毛
    const pts: number[] = [];
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const y0 = 0.0985 - (i % 3) * 0.0024;
        const spread = (i / 6 - 0.45) * 0.03;
        let prev = [s * 0.011, y0, -0.2085];
        for (let k = 1; k <= 5; k++) {
          const t = k / 5;
          const p = [s * (0.011 + t * 0.05), y0 + spread * t - 0.009 * t * t, -0.2085 + t * 0.012 + t * t * 0.012];
          pts.push(...prev, ...p);
          prev = p;
        }
      }
      for (let i = 0; i < 3; i++) pts.push(s * (0.014 + i * 0.003), 0.129, -0.193, s * (0.022 + i * 0.009), 0.152 + i * 0.002, -0.196);
    }
    for (let i = 0; i < pts.length; i += 3) {
      const p = shape([pts[i], pts[i + 1], pts[i + 2]]);
      for (let c = 0; c < 3; c++) pts[i + c] = p[c] - origin[c];
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const hair = withFade(new THREE.LineBasicMaterial({ color: 0xe8e4de, transparent: true, opacity: 0.4 }), u);
    const whiskers = new THREE.LineSegments(wg, hair);
    // 線の太さは画面の1px より細くできない。遠いと束になって白い塊に見えるので、離れるほど薄くする
    const at = new THREE.Vector3();
    whiskers.onBeforeRender = (_r, _s, camera) => {
      const d = at.setFromMatrixPosition(whiskers.matrixWorld).distanceTo(camera.position);
      hair.opacity = 0.4 * Math.min(1, (0.75 / d) ** 3);
    };
    head.add(whiskers);
  }

  /**
   * @param center 補間済みの当たり判定の中心
   * @param facing 猫の向き（Y軸回り）
   * @param pitch 体の傾き（0 = 四つ足、π/2 = 登り姿勢）
   * @param opacity カメラが近いときの不透明度（0 で非表示）
   * @param speed 水平方向の速さ [m/s]（歩きアニメーション用）
   * @param grounded 接地しているか
   */
  update(
    dt: number,
    world: RAPIER.World,
    catCollider: RAPIER.Collider,
    center: THREE.Vector3,
    facing: number,
    pitch: number,
    opacity: number,
    speed: number,
    grounded: boolean,
  ): void {
    this.root.position.copy(center);
    this.visualPitch += (pitch - this.visualPitch) * (1 - Math.exp(-18 * dt));
    this.root.rotation.set(this.visualPitch, facing, 0, 'YXZ');

    // 上下の速さと曲がる速さは、見た目の姿勢だけに使う
    const vy = this.lastY === null || dt <= 0 ? 0 : THREE.MathUtils.clamp((center.y - this.lastY) / dt, -12, 8);
    this.lastY = center.y;
    const turning = this.lastFacing === null || dt <= 0 ? 0 : THREE.MathUtils.clamp(wrapAngle(facing - this.lastFacing) / dt, -8, 8);
    this.lastFacing = facing;
    this.turn += (turning - this.turn) * (1 - Math.exp(-10 * dt));

    this.pose(dt, speed, grounded, vy);
    this.root.visible = opacity > 0.01;
    this.uniforms.uFade.value = opacity;
    this.placeShadow(world, catCollider, center, facing, opacity);
  }

  private placeShadow(world: RAPIER.World, catCollider: RAPIER.Collider, center: THREE.Vector3, facing: number, opacity: number): void {
    this.ray.origin = { x: center.x, y: center.y - CAT_SHAPE.height / 2 + 0.02, z: center.z };
    const hit = world.castRay(this.ray, 20, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, catCollider);
    this.shadowRoot.visible = hit !== null;
    if (!hit) return;
    const drop = hit.timeOfImpact;
    this.shadowRoot.position.set(center.x, this.ray.origin.y - drop + 0.011, center.z);
    this.shadowRoot.rotation.y = facing;
    // 高いほど大きくぼやけて薄く
    const s = THREE.MathUtils.clamp(1 - drop * 0.35, 0.25, 1);
    this.shadowRoot.scale.setScalar(2 - s);
    this.shadowMat.opacity = this.shadowPower * s * s * opacity;
  }

  /** 引っかく仕草を始める */
  playSwipe(): void {
    this.swipeTime = 0;
    this.stillTime = 0;
  }

  /** 丸くなって休む姿勢にする（ゴール） */
  setResting(resting: boolean): void {
    this.resting = resting;
  }

  /** 骨の姿勢を1フレーム進める */
  pose(dt: number, speed: number, grounded: boolean, vy = 0): void {
    this.time += dt;
    const T = this.time;
    const ease = (rate: number): number => 1 - Math.exp(-rate * dt);

    // --- 効き具合 ---
    const moving = speed > 0.05;
    this.walkBlend += ((grounded && moving ? Math.min(1, speed / 0.25) : 0) - this.walkBlend) * ease(12);
    this.runBlend += (smooth(1.3, 2.5, speed) - this.runBlend) * ease(9);
    this.airBlend += ((grounded ? 0 : 1) - this.airBlend) * ease(grounded ? 20 : 13);
    this.restBlend += ((this.resting ? 1 : 0) - this.restBlend) * ease(3.2);
    this.stillTime = moving || !grounded || this.resting || this.visualPitch > 0.2 ? 0 : this.stillTime + dt;
    this.sitBlend += ((this.stillTime > SIT_AFTER ? 1 : 0) - this.sitBlend) * ease(this.stillTime > SIT_AFTER ? 3 : 11);

    // 着地：落ちてきた速さの分だけ沈み、ばねで戻る
    if (!grounded) this.fall = Math.max(0, -vy);
    else if (!this.wasGrounded) {
      this.squashSpeed += Math.min(1, this.fall * 0.14);
      this.fall = 0;
    }
    this.wasGrounded = grounded;
    const sub = Math.min(dt, 0.05);
    this.squashSpeed += (-190 * this.squash - 19 * this.squashSpeed) * sub;
    this.squash = THREE.MathUtils.clamp(this.squash + this.squashSpeed * sub, -0.012, 0.05);

    // 進んだ距離に合わせて足を運ぶ
    const run = this.runBlend;
    const stride = THREE.MathUtils.lerp(0.33, 0.92, run);
    if (grounded) this.phase = (this.phase + (speed / stride) * dt) % 1;
    const w = this.walkBlend * (1 - this.airBlend);
    const air = this.airBlend;
    const rest = this.restBlend;
    const sit = this.sitBlend * (1 - rest);
    const P = this.phase * Math.PI * 2;
    const breath = Math.sin(T * (rest > 0.5 ? 1.5 : 2.3));

    // --- 胴 ---
    const hub = this.bone('hub');
    const pelvis = this.bone('pelvis');
    const chest = this.bone('chest');
    const up = smooth(0.2, 2.5, vy) * air;
    const down = smooth(0.4, -3, vy) * air;
    const gallop = Math.sin(P) * run * w;
    hub.position.set(0, 0.05
      + (Math.sin(P * 2) * 0.0035 * (1 - run) + Math.cos(P + 0.6) * 0.011 * run) * w
      - run * w * 0.008 - this.squash - sit * 0.047 - rest * 0.072 + breath * 0.0007, BONES[0].rest[2]);
    const hubX = 0.13 * up - 0.16 * down + Math.sin(P + 0.9) * 0.07 * run * w + sit * 0.56 + this.squash * 2.2;
    const lean = THREE.MathUtils.clamp(this.turn * 0.035, -0.2, 0.2) * w;
    hub.rotation.set(hubX, 0, lean, 'YXZ');
    // 背のしなり（駆け足で伸び縮みし、跳ぶと伸びる）。丸くなるときは体の前後を同じ側へ曲げる
    const pelvisX = -gallop * 0.2 + up * 0.12 - down * 0.1 - sit * 0.3;
    const chestX = gallop * 0.14 - sit * 0.02 + down * 0.05;
    const bend = THREE.MathUtils.clamp(this.turn * 0.05, -0.28, 0.28);
    const hipSway = Math.sin(P) * 0.055 * (1 - run) * w;
    pelvis.rotation.set(pelvisX, -bend * 0.5 + hipSway - rest * 1.0, 0, 'YXZ');
    chest.rotation.set(chestX, bend * 0.6 - hipSway * 0.7 + rest * 0.95, 0, 'YXZ');
    chest.scale.setScalar(1 + breath * 0.006);

    // --- 首・頭 ---
    const idle = (1 - w) * (1 - air) * (1 - rest);
    const lookYaw = (Math.sin(T * 0.37) * 0.45 + Math.sin(T * 0.83 + 1.3) * 0.25) * idle * smooth(1, 3, this.stillTime);
    const lookPitch = Math.sin(T * 0.51 + 0.6) * 0.12 * idle;
    // 体が揺れても頭は水平を保つ（猫は走っていても頭がぶれない）
    const headX = -(hubX + chestX) + lookPitch - run * w * 0.06 + down * -0.3 + this.visualPitch * -0.35;
    const neck = this.bone('neck');
    const head = this.bone('head');
    neck.rotation.set(headX * 0.45 - rest * 0.42, lookYaw * 0.4 + bend * 0.5 + rest * 0.75, 0, 'YXZ');
    head.rotation.set(headX * 0.55 - rest * 0.1, lookYaw * 0.6 + bend * 0.5 + rest * 0.5, lookYaw * -0.12 + rest * 0.25, 'YXZ');

    // --- 脚 ---
    this.root.updateMatrixWorld(true);
    this.inv.copy(this.root.matrixWorld).invert();
    const duty = THREE.MathUtils.lerp(0.64, 0.3, run);
    const reach = Math.min(0.1, (stride * duty) / 2);
    const swipe = this.stepSwipe(dt);
    for (const leg of this.legs) this.poseLeg(leg, { w, run, duty, reach, up, down, air, sit, rest, swipe, hubX, pelvisX, chestX });

    // --- 尾：止まると先だけゆっくり、歩くと立ち、走ると後ろへ流れる ---
    const lift = -0.75 * w * (1 - run) - 0.1 * run * w + 0.42 * (1 - w) - down * 0.75 + up * 0.35;
    for (let i = 0; i < this.tail.length; i++) {
      const f = i / (this.tail.length - 1);
      const wave = Math.sin(T * (1.3 + w * 3) - i * 0.62);
      const base = i === 0 ? lift - (hubX + pelvisX) * 0.7 : (-0.17 * f * (1 - w) - 0.09 * w * (1 - run) * f);
      const yaw = wave * (0.05 + 0.13 * f) * (1 + w * 0.3) - bend * 0.35;
      this.tail[i].rotation.set(
        THREE.MathUtils.lerp(base + Math.cos(T * 0.9 - i * 0.5) * 0.03, i === 0 ? 0.5 - rest * 0.38 : -0.05 + rest * 0.05, Math.max(rest, sit * 0.9)),
        THREE.MathUtils.lerp(THREE.MathUtils.lerp(yaw, i === 0 ? 0.4 : 0.42, sit), -0.42, rest),
        0, 'YXZ');
    }

    // --- 耳とまばたき ---
    const flick = Math.max(0, Math.sin(T * 0.9) - 0.96) * 25;
    this.ears.forEach((ear, i) => {
      const s = i === 0 ? -1 : 1;
      ear.rotation.y = -s * (0.28 + air * 0.35 + run * w * 0.2) + (i === 0 ? flick * Math.sin(T * 40) * 0.25 : 0);
      ear.rotation.x = 0.12 + air * 0.2 + run * w * 0.18;
    });
    this.nextBlink -= dt;
    if (this.nextBlink < 0) { this.blink = 1; this.nextBlink = 2.2 + Math.random() * 4; }
    this.blink = Math.max(0, this.blink - dt * 6);
    const shut = Math.max(Math.sin(this.blink * Math.PI), smooth(0.5, 0.95, rest));
    for (const eye of this.eyes) eye.scale.y = 1 - 0.93 * shut;
  }

  private stepSwipe(dt: number): number {
    if (this.swipeTime < 0) return -1;
    this.swipeTime += dt;
    const t = this.swipeTime / SWIPE_DURATION;
    if (t < 1) return t;
    this.swipeTime = -1;
    return -1;
  }

  /** 足先の行き先を決め、付け根と中の関節の角度を逆算する */
  private poseLeg(leg: Leg, s: {
    w: number; run: number; duty: number; reach: number; up: number; down: number; air: number;
    sit: number; rest: number; swipe: number; hubX: number; pelvisX: number; chestX: number;
  }): void {
    const foot = this.foot.copy(leg.ankle);
    let toe = 0;

    // 歩き・走り：着いている間は後ろへ一定の速さ、離れたら弧を描いて前へ
    const p = (this.phase + THREE.MathUtils.lerp(leg.walk, leg.run, s.run)) % 1;
    if (p < s.duty) {
      foot.z += THREE.MathUtils.lerp(-s.reach, s.reach, p / s.duty) * s.w;
      toe = -0.5 * smooth(0.75, 1, p / s.duty) * s.w;
    } else {
      const t = (p - s.duty) / (1 - s.duty);
      foot.z += Math.cos(t * Math.PI) * s.reach * s.w;
      foot.y += Math.sin(t * Math.PI) ** 0.8 * THREE.MathUtils.lerp(0.024, 0.045, s.run) * s.w;
      toe = -0.85 * Math.sin(t * Math.PI) * s.w;
    }
    // 空中：跳び上がりは前へ伸ばして後ろで蹴り、落ちるときは前足から降りる構え
    if (leg.front) {
      foot.z += -0.075 * s.up - 0.05 * s.down;
      foot.y += 0.055 * s.up + 0.012 * s.down;
    } else {
      foot.z += 0.085 * s.up - 0.045 * s.down;
      foot.y += 0.012 * s.up + 0.034 * s.down;
      toe -= 0.6 * s.up;
    }
    // 座る：後足は体の下へ、前足はそろえて立てる
    foot.z += (leg.front ? 0.03 : -0.05) * s.sit;
    if (!leg.front) foot.y -= 0.036 * s.sit;
    if (!leg.front) toe += 1.1 * s.sit;
    // 丸くなる：どの足も腹の下へたたむ
    if (s.rest > 0.001) {
      foot.z = THREE.MathUtils.lerp(foot.z, leg.front ? -0.075 : 0.03, s.rest);
      foot.y = THREE.MathUtils.lerp(foot.y, GROUND + 0.016, s.rest);
      toe += (leg.front ? 0.25 : 0.5) * s.rest;
    }
    // 爪：右前足を振り上げ、前へ払い下ろす
    if (s.swipe >= 0 && leg.front && leg.ankle.x > 0) {
      const rise = Math.sin(Math.min(1, s.swipe / 0.45) * Math.PI * 0.5) * (1 - smooth(0.7, 1, s.swipe));
      const strike = smooth(0.35, 0.65, s.swipe) * (1 - smooth(0.75, 1, s.swipe));
      foot.y += rise * 0.115 - strike * 0.05;
      foot.z += -rise * 0.055 - strike * 0.035;
      toe += rise * 0.9 - strike * 1.3;
    }

    const [upper, lower, paw] = leg.bones;
    this.hip.setFromMatrixPosition(upper.matrixWorld).applyMatrix4(this.inv);
    const dy = foot.y - this.hip.y;
    const dz = foot.z - this.hip.z;
    const d = THREE.MathUtils.clamp(Math.hypot(dy, dz), Math.abs(leg.l1 - leg.l2) + 0.004, leg.l1 + leg.l2 - 0.0008);
    const aim = Math.atan2(dz, dy);
    const open = Math.acos(THREE.MathUtils.clamp((leg.l1 * leg.l1 + d * d - leg.l2 * leg.l2) / (2 * leg.l1 * d), -1, 1));
    // ひじは後ろへ、ひざは前へ曲がる
    const a1 = aim + (leg.front ? -open : open);
    const a2 = Math.atan2(Math.sin(aim) * d - Math.sin(a1) * leg.l1, Math.cos(aim) * d - Math.cos(a1) * leg.l1);
    const parent = s.hubX + (leg.front ? s.chestX : s.pelvisX);
    const r1 = wrapAngle(a1 - leg.a1);
    const r2 = wrapAngle(a2 - leg.a2);
    upper.rotation.x = wrapAngle(r1 - parent);
    lower.rotation.x = wrapAngle(r2 - r1);
    paw.rotation.x = wrapAngle(toe - r2);
  }
}

/** 耳：前へ開いた、丸みのある三角 */
function earGeometry(scale: number, side: number): THREE.BufferGeometry {
  const w = 0.0195 * scale;
  const h = 0.036 * scale;
  const cols = 10;
  const rows = 8;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    // 付け根は広く、先は丸くすぼまる
    const half = w * (1 - t ** 1.55) + 0.0008;
    for (let i = 0; i <= cols; i++) {
      const u = (i / cols) * 2 - 1;
      pos.push(u * half + side * t * 0.003, t * h, (1 - u * u) * 0.0105 * (1 - t * 0.55) * scale);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i;
    idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 目：縦に細い瞳、放射状のすじ、濃いふち */
function irisTexture(color: number): THREE.Texture {
  const s = 256;
  const data = new Uint8Array(s * s * 4);
  const c = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
    const a = (i / s) * Math.PI * 2;
    const r = (1 - j / (s - 1)) * Math.PI; // 中心からの角度
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    const ray = 0.8 + 0.2 * Math.sin(a * 46 + Math.sin(a * 17) * 2) * smooth(0.2, 0.7, r);
    let k = ray * (1.18 - 0.4 * smooth(0.35, 1.05, r));
    k *= 1 - smooth(0.98, 1.16, r) * 0.95;
    const slit = Math.abs(x) - 0.25 * Math.sqrt(Math.max(0, 1 - (y / 0.86) ** 2));
    const pupil = Math.abs(y) < 0.86 ? 1 - smooth(-0.03, 0.03, slit) : 0;
    k *= 1 - pupil;
    const o = (j * s + i) * 4;
    for (let n = 0; n < 3; n++) data[o + n] = Math.min(255, c[n] * k + 4);
    data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, s, s);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function contactShadow(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.62)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
