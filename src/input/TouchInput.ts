import { InputState, lookParams } from './InputState';
import type { TouchControls } from '../ui/TouchControls';
import { buzz, settings } from '../core/settings';

/** スティックを受け付ける範囲（画面幅に対する割合） */
const JOYSTICK_AREA_RATIO = 0.42;
/** スティックの遊び（この割合より小さい傾きは0扱い） */
const JOYSTICK_DEAD_ZONE = 0.12;
/**
 * 歩きと走りの境目（可動半径に対する割合）。行き来でちらつかないよう幅を持たせる。
 * 速さは「歩き 1.0」「走り 3.0」の2段だけにする：間の速さがあると、跳べる距離が毎回変わってしまう。
 */
const RUN_ABOVE = 0.72;
const WALK_BELOW = 0.6;

/**
 * スマホ用入力。
 * - 片側：触れた位置を中心にした仮想スティック。浅く倒すと歩き、深く倒すと走り
 * - 反対側：なぞると視点、2本指でつまむとカメラの距離
 * - ボタン：跳ぶ・爪。押した指をそのままずらしても視点が動く（跳びながら見回せる）
 * 複数の指を pointerId ごとに役割分担して扱う。
 */
export class TouchInput {
  private joyPointer: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private walking = true;
  /** 視点を動かしている指（2本ならつまむ操作） */
  private readonly lookPointers = new Map<number, { x: number; y: number }>();

  /** 初めてタッチされたときの通知（タッチUIを表示するため） */
  onFirstTouch: () => void = () => {};

  constructor(
    private readonly input: InputState,
    private readonly ui: TouchControls,
    /** 画面全体のタッチを拾う要素 */
    surface: HTMLElement,
  ) {
    surface.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e));

    this.bindButton(ui.jumpButton, () => input.pressJump(), () => input.releaseJump());
    this.bindButton(ui.clawButton, () => input.pressClaw(), () => input.releaseClaw());

    // iOS Safari のピンチ操作による拡大を止める
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  /** 一時停止などで指の行方を見失ったときに、すべて離したことにする */
  release(): void {
    this.joyPointer = null;
    this.lookPointers.clear();
    this.ui.hideJoystick();
  }

  private onDown(e: PointerEvent): void {
    if (e.pointerType !== 'touch') return;
    // 設定やメニューの上は、ふつうの画面として操作させる
    if ((e.target as Element | null)?.closest?.('.panel, .pause-overlay, .clear-overlay')) return;
    this.onFirstTouch();
    e.preventDefault();

    const x = settings.leftHanded ? window.innerWidth - e.clientX : e.clientX;
    if (x < window.innerWidth * JOYSTICK_AREA_RATIO) {
      if (this.joyPointer !== null) return;
      this.joyPointer = e.pointerId;
      this.joyOrigin = { x: e.clientX, y: e.clientY };
      this.walking = true;
      this.ui.placeJoystick(e.clientX, e.clientY);
      this.ui.moveKnob(0, 0, true);
      this.setMove(0, 0);
    } else if (this.lookPointers.size < 2) {
      this.lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  }

  private onMove(e: PointerEvent): void {
    if (e.pointerId === this.joyPointer) {
      const r = this.ui.joystickRadius;
      let dx = e.clientX - this.joyOrigin.x;
      let dy = e.clientY - this.joyOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > r) {
        // 指が輪の外へ出たら土台を引きずる（切り返しがすぐ効き、親指の置き場所がずれても困らない）
        const over = (len - r) / len;
        this.joyOrigin.x += dx * over;
        this.joyOrigin.y += dy * over;
        dx -= dx * over;
        dy -= dy * over;
        this.ui.placeJoystick(this.joyOrigin.x, this.joyOrigin.y);
      }
      // 画面の上方向（dy が負）を「前」にする
      this.setMove(dx / r, -dy / r);
      this.ui.moveKnob(dx, dy, this.walking);
      return;
    }
    const last = this.lookPointers.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    if (this.lookPointers.size === 2) {
      const other = [...this.lookPointers].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 1 && after > 1) this.input.addZoom(before / after);
    } else {
      this.look(dx, dy);
    }
    last.x = e.clientX;
    last.y = e.clientY;
  }

  private onUp(e: PointerEvent): void {
    if (e.pointerId === this.joyPointer) {
      this.joyPointer = null;
      this.ui.hideJoystick();
      this.setMove(0, 0);
    }
    this.lookPointers.delete(e.pointerId);
  }

  private look(dx: number, dy: number): void {
    const s = lookParams.touchSensitivity * settings.lookSpeed;
    this.input.addLook(-dx * s, dy * s * (settings.invertY ? -1 : 1));
  }

  /** 傾きを、向きと「歩き／走り」の2段に直して入力へ渡す */
  private setMove(x: number, y: number): void {
    const len = Math.hypot(x, y);
    if (len < JOYSTICK_DEAD_ZONE) {
      this.input.moveX = 0;
      this.input.moveY = 0;
      this.input.walkHeld = false;
      this.walking = true;
      return;
    }
    const walking = this.walking ? len < RUN_ABOVE : len < WALK_BELOW;
    if (walking !== this.walking) buzz(6);
    this.walking = walking;
    this.input.walkHeld = walking;
    // 遊びのすぐ外だけは、そっと動き出せるように弱める
    const k = Math.min(1, (len - JOYSTICK_DEAD_ZONE) / 0.16) / len;
    this.input.moveX = x * k;
    this.input.moveY = y * k;
  }

  private bindButton(button: HTMLButtonElement, press: () => void, release: () => void): void {
    let last: { x: number; y: number } | null = null;
    button.addEventListener('pointerdown', (e) => {
      // 下の層（スティック・視点）に伝えない
      e.stopPropagation();
      e.preventDefault();
      this.onFirstTouch();
      this.ui.setPressed(button, true);
      last = { x: e.clientX, y: e.clientY };
      buzz(8);
      press();
      // 指がボタンの外へずれても離すまで押しっぱなし扱いにする（失敗しても押下は有効）
      try {
        button.setPointerCapture(e.pointerId);
      } catch {
        // 取得できない環境では何もしない
      }
    });
    button.addEventListener('pointermove', (e) => {
      if (!last) return;
      this.look(e.clientX - last.x, e.clientY - last.y);
      last = { x: e.clientX, y: e.clientY };
    });
    const up = () => {
      if (!last) return;
      last = null;
      this.ui.setPressed(button, false);
      release();
    };
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('lostpointercapture', up);
  }
}
