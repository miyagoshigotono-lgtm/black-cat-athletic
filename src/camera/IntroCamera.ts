import * as THREE from 'three';
import type { StageDef } from '../stages/stageTypes';
import { INTRO_TENSION, introPoints } from './introPoints';

/** 見る向きの移り変わり（道のりの割合）：ゴール → 進む先 → 猫 */
const LOOK_AHEAD: readonly [number, number] = [0.16, 0.42];
const LOOK_CAT: readonly [number, number] = [0.62, 0.92];
/** 「進む先」は道のりのどれだけ先か */
const AHEAD = 0.1;

/**
 * 導入演出のカメラ（SPEC 9.2）。
 * ゴールを映す → ドローンのように引いて高い所から全体を見せる → 猫へ寄る → そのままプレイ視点へ。
 *
 * 通る点は「ゴールのそば → ステージが指定した道（introPath）→ プレイ用カメラの位置」。
 * 最後の点は毎フレーム、プレイ用カメラの今の位置を入れるので、終わった瞬間に位置と向きがそろう。
 * 画面のどこかを触る・クリック・キーを押すと飛ばせる。
 */
export class IntroCamera {
  private elapsed = 0;
  private finished = false;
  private readonly curve = new THREE.CatmullRomCurve3(
    [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    false,
    'catmullrom',
    INTRO_TENSION,
  );
  private readonly points: THREE.Vector3[];
  private readonly look = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly mat = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();

  constructor(
    /** ゴールの位置（最初に映す所） */
    private readonly goal: THREE.Vector3,
    /** 途中で通る点（ステージごと。窓の外・屋根の上など） */
    path: StageDef['introPath'],
    /** 演出の長さ [s]（重ねる文が読める長さ） */
    private readonly duration: number,
  ) {
    // ゴールの少し斜め上 → 指定の点 → （最後はプレイ用カメラの位置。毎フレーム入れ替える）
    this.points = [
      ...introPoints([goal.x, goal.y, goal.z], path).map((p) => new THREE.Vector3(...p)),
      new THREE.Vector3(),
    ];
    this.curve.points = this.points;
  }

  get done(): boolean {
    return this.finished;
  }

  /** 始まってからの時間 [s] */
  get time(): number {
    return this.elapsed;
  }

  /** 注視点までの距離 [m]（ピントを合わせる所） */
  get focus(): number {
    return this.pos.distanceTo(this.look);
  }

  /** 飛ばす（入力があったとき） */
  skip(): void {
    this.finished = true;
  }

  /**
   * カメラを演出の位置へ動かす。
   * @param playPos プレイ用カメラの今の位置（演出の最後の点）
   * @param playLook プレイ用カメラの注視点（猫）
   */
  update(dt: number, camera: THREE.PerspectiveCamera, playPos: THREE.Vector3, playLook: THREE.Vector3): void {
    this.points[this.points.length - 1].copy(playPos);
    this.elapsed += dt;
    const raw = Math.min(1, this.elapsed / this.duration);
    // ゆっくり始まり、ゆっくり終わる
    const s = raw * raw * (3 - 2 * raw);
    this.curve.getPoint(s, this.pos);
    camera.position.copy(this.pos);

    // 見る向き：ゴール → 進む先（通り抜ける場所を見せる）→ 猫。
    // 注視点どうしを混ぜると途中でカメラ自身をまたいで裏返ることがあるので、向き（クォータニオン）を混ぜる
    const m = THREE.MathUtils.smoothstep(s, ...LOOK_CAT);
    this.face(this.goal, camera.quaternion);
    if (s < LOOK_CAT[1]) {
      this.curve.getPoint(Math.min(1, s + AHEAD), this.ahead);
      this.ahead.y -= 0.12 * this.ahead.distanceTo(this.pos); // 少し見下ろす
      camera.quaternion.slerp(this.face(this.ahead, this.turn), THREE.MathUtils.smoothstep(s, ...LOOK_AHEAD));
    }
    camera.quaternion.slerp(this.face(playLook, this.turn), m);
    this.look.copy(m > 0.5 ? playLook : s < LOOK_AHEAD[1] ? this.goal : this.ahead);

    if (raw >= 1) this.finished = true;
  }

  /** 今の位置から p を見る向き */
  private face(p: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
    return out.setFromRotationMatrix(this.mat.lookAt(this.pos, p, THREE.Object3D.DEFAULT_UP));
  }
}
