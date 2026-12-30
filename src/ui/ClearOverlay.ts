import { hasMemory } from '../core/progress';
import type { Chapter } from '../story/story';
import { button } from './Panel';

/**
 * 1話の終わり（SPEC 9.1）。「おしまい」と題、見つけたにおいの数、次の行き先を出す。
 */
export interface ClearActions {
  /** もう一度同じステージを遊ぶ */
  onRetry: () => void;
  /** 次の話へ（次が無ければ渡さない） */
  onNext?: () => void;
  /** もくじへ戻る */
  onSelect: () => void;
}

export class ClearOverlay {
  private readonly el = document.createElement('div');
  private readonly count = document.createElement('div');

  constructor(parent: HTMLElement, private readonly stageId: string, private readonly chapter: Chapter | null, name: string, actions: ClearActions) {
    this.el.className = 'clear-overlay';
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    const sub = document.createElement('div');
    sub.className = 'clear-sub';
    sub.textContent = chapter ? `${chapter.number}　${chapter.title}` : name;
    const title = document.createElement('div');
    title.className = 'clear-title';
    title.textContent = actions.onNext || !chapter ? 'つづく' : 'おしまい';
    this.count.className = 'clear-count';
    const row = document.createElement('div');
    row.className = 'button-row';
    if (actions.onNext) row.appendChild(button('つぎの話へ', 'paper-button primary', actions.onNext));
    row.append(button('もう一度', 'paper-button', actions.onRetry), button('もくじへ', `paper-button${actions.onNext ? '' : ' primary'}`, actions.onSelect));
    this.el.append(sub, title, this.count, row);
    parent.appendChild(this.el);
  }

  show(): void {
    if (this.chapter) {
      const all = this.chapter.memories;
      const found = all.filter((m) => hasMemory(this.stageId, m.id)).length;
      this.count.textContent = `においの記憶　${found} ／ ${all.length}`;
    }
    this.el.classList.add('visible');
  }
}
