/** スティックの可動半径の標準 [px] */
export const JOYSTICK_RADIUS = 58;

/**
 * スマホ用の画面内操作部品（見た目だけ）。
 * - 片側：触れた所に出る仮想スティック。倒すほどつまみが濃くなり、最大の速さで輪も光る
 * - 反対側：跳ぶ・爪のボタン
 * 入力の処理は TouchInput が行う。
 */
export class TouchControls {
  /** タッチを受け付ける全画面の層 */
  readonly layer: HTMLDivElement;
  readonly jumpButton: HTMLButtonElement;
  readonly clawButton: HTMLButtonElement;
  /** スティックの可動半径 [px]（大きさは設定で変わる） */
  joystickRadius = JOYSTICK_RADIUS;

  private readonly joyBase: HTMLDivElement;
  private readonly joyKnob: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.layer = el('div', 'touch-layer');
    this.joyBase = el('div', 'joy-base');
    this.joyKnob = el('div', 'joy-knob');
    this.joyBase.append(this.joyKnob);

    this.jumpButton = el('button', 'touch-btn touch-btn-jump');
    this.jumpButton.innerHTML = JUMP_ICON;
    this.jumpButton.setAttribute('aria-label', '跳ぶ');
    this.clawButton = el('button', 'touch-btn touch-btn-claw');
    this.clawButton.innerHTML = CLAW_ICON;
    this.clawButton.setAttribute('aria-label', '爪');

    for (const b of [this.jumpButton, this.clawButton]) {
      b.type = 'button';
      // 長押しメニューやフォーカス枠を出さない
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    this.layer.append(this.joyBase, this.jumpButton, this.clawButton);
    parent.appendChild(this.layer);
    this.hideJoystick();
  }

  setVisible(visible: boolean): void {
    this.layer.classList.toggle('visible', visible);
  }

  get visible(): boolean {
    return this.layer.classList.contains('visible');
  }

  /** 左きき用の並びにする */
  setLeftHanded(on: boolean): void {
    this.layer.classList.toggle('left-handed', on);
  }

  /** スティックの大きさを変える（1 が標準） */
  setJoystickSize(scale: number): void {
    this.joystickRadius = JOYSTICK_RADIUS * scale;
    this.joyBase.style.setProperty('--r', `${this.joystickRadius}px`);
  }

  /** スティックを画面座標 (x, y) に表示する（指が大きく動いたら土台ごと付いていく） */
  placeJoystick(x: number, y: number): void {
    this.joyBase.style.display = 'block';
    this.joyBase.style.transform = `translate(${x}px, ${y}px)`;
  }

  /**
   * つまみを中心からのずれ (dx, dy)[px] に動かす。
   * @param amount 速さ（0〜1）
   */
  moveKnob(dx: number, dy: number, amount: number): void {
    this.joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.joyKnob.style.opacity = String(0.5 + 0.5 * amount);
    this.joyBase.classList.toggle('full', amount >= 1);
  }

  hideJoystick(): void {
    this.joyBase.style.display = 'none';
  }

  setPressed(button: HTMLButtonElement, pressed: boolean): void {
    button.classList.toggle('pressed', pressed);
  }
}

/** 跳ぶ：背を伸ばして跳び上がる猫 */
const JUMP_ICON = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 39c1-9 5-15 12-19 2-4 5-7 9-8l1-5 4 4 4-1-1 5c2 3 1 6-2 7l-5 1c-2 5-6 8-11 9 0 3-2 5-5 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/><path d="M9 39c-3-6-2-12 3-17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M30 41h10M34 36h6" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg>`;
/** 爪：3本の爪痕 */
const CLAW_ICON = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M15 9c-1 11-3 20-8 29 7-8 11-17 12-27zM26 8c-1 12-3 22-8 32 7-9 11-20 12-31zM37 10c-1 11-3 20-8 29 7-8 11-17 12-27z" fill="currentColor"/></svg>`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}
