import { button, helpBody, openPanel, settingsBody } from './Panel';

/**
 * 一時停止メニュー（SPEC 9.1）。
 *
 * 高い所から落ちて登り直す気が失せたとき、ブラウザを再読み込みするしか手が無いのは不親切なので、
 * ゲーム中からいつでも「最初から」「もくじ」に戻れるようにする。
 *
 * 画面の隅の小さなボタンで開く。PC では Esc でポインターロックが外れた後に押せる。
 * キーボードからは P でも開閉できる。
 */
export interface PauseActions {
  /** 続ける（メニューを閉じる） */
  onResume: () => void;
  /** 同じステージを最初から */
  onRetry: () => void;
  /** もくじへ戻る */
  onSelect: () => void;
  /** 設定を閉じた（その場で効かせる物を反映する） */
  onSettings: () => void;
}

export class PauseMenu {
  private readonly button: HTMLButtonElement;
  private readonly overlay: HTMLDivElement;
  private open = false;
  private available = true;

  constructor(parent: HTMLElement, chapter: string, isTouch: () => boolean, private readonly actions: PauseActions) {
    this.button = button('', 'pause-button', () => this.setOpen(true));
    this.button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
    this.button.setAttribute('aria-label', '一時停止');

    this.overlay = document.createElement('div');
    this.overlay.className = 'pause-overlay';
    this.overlay.addEventListener('pointerdown', (e) => e.stopPropagation());
    const title = document.createElement('div');
    title.className = 'pause-title';
    title.textContent = 'ひとやすみ';
    const sub = document.createElement('div');
    sub.className = 'pause-sub';
    sub.textContent = chapter;
    const row = document.createElement('div');
    row.className = 'button-row';
    row.append(
      button('つづける', 'paper-button primary', () => { this.setOpen(false); this.actions.onResume(); }),
      button('最初から', 'paper-button', this.actions.onRetry),
      button('もくじへ', 'paper-button', this.actions.onSelect),
    );
    const small = document.createElement('div');
    small.className = 'button-row';
    small.append(
      button('設定', 'link-button', () => openPanel('設定', settingsBody(true), () => this.actions.onSettings())),
      button('遊び方', 'link-button', () => openPanel('遊び方', helpBody(isTouch()))),
    );
    this.overlay.append(title, sub, row, small);
    parent.append(this.button, this.overlay);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** 開閉する（閉じるときは呼び出し側で onResume 相当の後始末をする） */
  setOpen(open: boolean): void {
    this.open = open;
    this.overlay.classList.toggle('visible', open);
    this.syncButton();
  }

  /** ボタンごと隠す（導入演出中・クリア後） */
  setAvailable(available: boolean): void {
    this.available = available;
    if (!available) {
      this.open = false;
      this.overlay.classList.remove('visible');
    }
    this.syncButton();
  }

  /** ボタンは「使える状態」かつ「メニューを開いていない」ときだけ出す */
  private syncButton(): void {
    this.button.classList.toggle('hidden', !this.available || this.open);
  }
}
