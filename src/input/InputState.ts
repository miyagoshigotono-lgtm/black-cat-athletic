/** 視点操作の感度。遊ぶ人が変える倍率と上下反転は core/settings.ts */
export const lookParams = {
  /** マウス：1ピクセルあたりの回転量 [rad] */
  mouseSensitivity: 0.0025,
  /** タッチ：1ピクセルあたりの回転量 [rad] */
  touchSensitivity: 0.006,
};

/**
 * PC・スマホどちらの入力も、この共通の形に揃える。
 * 猫やカメラはこのクラスだけを見れば良く、入力元を意識しない。
 */
export class InputState {
  // 向きと大きさ。大きさ（0〜1）がそのまま速さの割合になる（キーは常に 1、スティックは倒した分）
  /** 移動入力（左右）：-1（左）〜 1（右） */
  moveX = 0;
  /** 移動入力（前後）：-1（後ろ）〜 1（前） */
  moveY = 0;

  /** このフレームで溜まった視点回転量（ラジアン）。カメラが読んだら消す */
  lookYaw = 0;
  lookPitch = 0;

  /** このフレームで溜まったカメラの距離の倍率（1 で変化なし） */
  private zoom = 1;

  /** ジャンプを押している */
  jumpHeld = false;
  /** 爪を押している（① では動作なし） */
  clawHeld = false;
  /**
   * 歩くボタン（PC の Shift）を押している。スマホはスティックの倒し具合で加減するので使わない。
   * 猫はふだん走っていて、**押している間だけ歩く**（遅くなる）。
   * 細い枝・梁・棚の上など、行き過ぎると落ちる所で使う。
   */
  walkHeld = false;

  /** 押した瞬間のイベント（物理ステップで消費するまで保持） */
  private jumpQueued = false;
  private clawQueued = false;

  // --- 入力元から呼ぶ ---

  pressJump(): void {
    this.jumpQueued = true;
    this.jumpHeld = true;
  }

  releaseJump(): void {
    this.jumpHeld = false;
  }

  pressClaw(): void {
    this.clawQueued = true;
    this.clawHeld = true;
  }

  releaseClaw(): void {
    this.clawHeld = false;
  }

  addLook(yaw: number, pitch: number): void {
    this.lookYaw += yaw;
    this.lookPitch += pitch;
  }

  /** カメラの距離を変える（1 より大きいと離れる） */
  addZoom(factor: number): void {
    this.zoom *= factor;
  }

  // --- 利用側から呼ぶ ---

  consumeZoom(): number {
    const v = this.zoom;
    this.zoom = 1;
    return v;
  }

  /** ジャンプの押下を1回分取り出す */
  consumeJump(): boolean {
    const v = this.jumpQueued;
    this.jumpQueued = false;
    return v;
  }

  /** 爪の押下を1回分取り出す（② で使用予定） */
  consumeClaw(): boolean {
    const v = this.clawQueued;
    this.clawQueued = false;
    return v;
  }

  /** 押しっぱなしの状態をすべて捨てる（一時停止の前後など、入力を見ていない間の取りこぼし対策） */
  reset(): void {
    this.moveX = 0;
    this.moveY = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.zoom = 1;
    this.jumpHeld = false;
    this.clawHeld = false;
    this.walkHeld = false;
    this.jumpQueued = false;
    this.clawQueued = false;
  }

  /** 視点回転量を取り出して消す */
  consumeLook(): { yaw: number; pitch: number } {
    const v = { yaw: this.lookYaw, pitch: this.lookPitch };
    this.lookYaw = 0;
    this.lookPitch = 0;
    return v;
  }
}
