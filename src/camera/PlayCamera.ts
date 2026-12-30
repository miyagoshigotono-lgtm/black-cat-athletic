import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { InputState } from '../input/InputState';

/** プレイ用カメラの調整値（デバッグパネルから変更可） */
export const playCameraParams = {
  /** 猫からの標準距離 [m] */
  distance: 1.8,
  /** スマホの標準距離 [m]。画面が小さく、1.8 では猫が指先より小さくなる */
  phoneDistance: 1.45,
  /** つまむ・ホイールで変えられる範囲 [m] */
  minDistance: 0.95,
  maxDistance: 2.6,
  /** 横へ走ったときに後ろへ回り込む速さ [rad/s] */
  followSpeed: 1.15,
  /** 自分で視点を動かしてから、回り込みを再開するまで [s] */
  followDelay: 0.7,
  /**
   * 注視点の高さ（猫の当たり判定の中心からの上乗せ）[m]。
   * 地面から 0.14 + 0.08 = 0.22。高さ 0.35 のトンネル内でも判定球（0.16〜0.28）が天井に触れない値。
   */
  targetHeight: 0.08,
  /** 見下ろし角の下限・上限 [rad]（負で見上げ） */
  minPitch: -0.35,
  maxPitch: 1.3,
  /**
   * めり込み判定に飛ばす球の半径 [m]。ニアクリップ面（0.03m・画角60°・横長比 2.2 まで）の
   * 四隅までの距離 約 0.051 を覆う大きさ。
   */
  probeRadius: 0.06,
  /** 障害物が無くなった後に標準距離へ戻る速さ [1/s] */
  returnSpeed: 4,
  /** この距離より近いと猫を半透明にし始める [m] */
  fadeStart: 0.55,
  /** この距離より近いと猫を完全に消す [m] */
  fadeEnd: 0.28,
};

/**
 * 三人称のプレイ用カメラ（注視点の周りを回るオービット型）。
 *
 * 壁・狭所でのめり込み対策（作者と合意した A＋D 案）：
 *  A. 注視点から理想のカメラ位置へ球を飛ばし（Rapier の castShape）、
 *     当たった地点の手前にカメラを置く。寄るときは即座に、離れるときはゆっくり。
 *  D. カメラが猫に近づきすぎたら猫を半透明→非表示にし、画面が猫で埋まらないようにする。
 *
 * 導入演出用カメラとは別系統（SPEC 5章）。切り替えは CameraRig が担当する。
 */
export class PlayCamera {
  /** 水平角。0 のときカメラは猫の +Z 側にいて -Z を向く */
  yaw = 0;
  /** 見下ろし角 */
  pitch = 0.35;
  /** 現在のカメラ距離（めり込み対策で縮む） */
  currentDistance = playCameraParams.distance;
  /** 選ばれている距離 [m]（つまむ・ホイールで変わる） */
  distance = playCameraParams.distance;
  /** 横へ走ったとき、ゆっくり後ろへ回り込むか（スマホで両手が塞がるのを補う） */
  follow = false;
  private followWait = 0;
  /** 猫の不透明度（D 案の結果。描画側が使う） */
  catOpacity = 1;

  private probe: RAPIER.Ball;
  private readonly target = new THREE.Vector3();

  /** 今の注視点（猫の少し上）。導入演出カメラが終わりの向きを合わせるのに使う */
  get lookTarget(): THREE.Vector3 {
    return this.target;
  }

  private readonly dir = new THREE.Vector3();
  private readonly identityRot = { x: 0, y: 0, z: 0, w: 1 };

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly world: RAPIER.World,
    /** 判定から除外する猫のコライダー */
    private readonly ignoreCollider: RAPIER.Collider,
  ) {
    this.probe = new RAPIER.Ball(playCameraParams.probeRadius);
  }

  /**
   * 描画フレームごとの更新。
   * @param catCenter 補間済みの猫カプセル中心
   */
  update(dt: number, input: InputState, catCenter: THREE.Vector3): void {
    const p = playCameraParams;

    // --- 視点入力 ---
    const look = input.consumeLook();
    this.yaw += look.yaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + look.pitch, p.minPitch, p.maxPitch);
    this.distance = THREE.MathUtils.clamp(this.distance * input.consumeZoom(), p.minDistance, p.maxDistance);

    // --- 回り込み（自分で視点を動かしている間は手を出さない） ---
    this.followWait = look.yaw !== 0 || look.pitch !== 0 ? p.followDelay : Math.max(0, this.followWait - dt);
    if (this.follow && this.followWait === 0) this.yaw -= input.moveX * p.followSpeed * dt;

    // --- 注視点とカメラ方向 ---
    this.target.set(catCenter.x, catCenter.y + p.targetHeight, catCenter.z);
    const cp = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);

    // --- A 案：球を飛ばして障害物までの距離を得る ---
    if (this.probe.radius !== p.probeRadius) this.probe = new RAPIER.Ball(p.probeRadius);
    let allowed = this.distance;
    const hit = this.world.castShape(
      this.target,
      this.identityRot,
      this.dir, // 単位ベクトルなので time_of_impact がそのまま距離[m]になる
      this.probe,
      0,
      this.distance,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.ignoreCollider,
    );
    if (hit) allowed = Math.max(0, hit.time_of_impact);

    // 寄るときは即座に（めり込みを1フレームも見せない）、離れるときはなめらかに
    if (allowed < this.currentDistance) {
      this.currentDistance = allowed;
    } else {
      const k = 1 - Math.exp(-p.returnSpeed * dt);
      this.currentDistance += (allowed - this.currentDistance) * k;
    }

    this.camera.position.copy(this.target).addScaledVector(this.dir, this.currentDistance);
    // lookAt は距離0で向きが不定になるため、角度から直接向きを決める
    this.camera.rotation.set(-this.pitch, this.yaw, 0, 'YXZ');

    // --- D 案：近すぎるときは猫を消す ---
    this.catOpacity = THREE.MathUtils.clamp(
      (this.currentDistance - p.fadeEnd) / (p.fadeStart - p.fadeEnd),
      0,
      1,
    );
  }
}
