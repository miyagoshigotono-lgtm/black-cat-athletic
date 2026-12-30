/**
 * 物語の文を出す所。
 *  - line：画面の下に1行ずつ（導入・結び）
 *  - whisper：遊んでいる最中に、画面の上へ小さく（においの記憶）
 */
export class StoryCaption {
  private readonly lineEl = document.createElement('div');
  private readonly whisperEl = document.createElement('div');
  private whisperTimer = 0;

  constructor(parent: HTMLElement) {
    this.lineEl.className = 'story-line';
    this.whisperEl.className = 'story-whisper';
    this.lineEl.setAttribute('aria-live', 'polite');
    this.whisperEl.setAttribute('aria-live', 'polite');
    parent.append(this.lineEl, this.whisperEl);
  }

  /** 1行見せる。null で消す */
  line(text: string | null): void {
    if (text === null) {
      this.lineEl.classList.remove('visible');
      return;
    }
    const span = document.createElement('span');
    span.textContent = text;
    // 作り直すと、文ごとに浮かび上がる動きがやり直しになる
    this.lineEl.replaceChildren(span);
    this.lineEl.classList.add('visible');
  }

  whisper(text: string): void {
    this.whisperEl.textContent = text;
    this.whisperEl.classList.add('visible');
    window.clearTimeout(this.whisperTimer);
    this.whisperTimer = window.setTimeout(() => this.whisperEl.classList.remove('visible'), 2200 + text.length * 110);
  }

  clearWhisper(): void {
    this.whisperEl.classList.remove('visible');
  }
}
