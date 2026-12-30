import type { StageDef } from '../stages/stageTypes';
import { hasMemory, isCleared } from '../core/progress';
import { CHAPTERS, EPILOGUE, SUBTITLE } from '../story/story';
import { CoverScene } from './CoverScene';
import { button, helpBody, memoryBody, openPanel, settingsBody } from './Panel';

/** シリーズのタイトル画面（「ねこのアクション」側）。ここから両方のゲームに入れる */
const TITLE_URL = 'https://miyagoshigotono-lgtm.github.io/shobon/';

/** 選べるステージの並び（プレイ順）。文は story.ts にある */
export interface StageEntry {
  id: string;
  stage: StageDef;
}

/** 話ごとの背の色：朝の若葉・昼の鉄・夕方のあかり */
const SPINE: Record<string, string> = { forest: '#7d9a63', factory: '#8296a3', house: '#dc8d4e' };

/**
 * 表紙（起動時）。左に猫、右に話の一覧。
 * URL に ?stage= が付いているときは出さない（検証用に直接開くため）。
 * 選ばれたステージを返す。
 */
export function showStageSelect(parent: HTMLElement, entries: StageEntry[]): Promise<StageDef> {
  return new Promise((resolve) => {
    const finished = entries.every((e) => isCleared(e.id));
    const el = document.createElement('div');
    el.className = 'cover';
    const scene = new CoverScene(el, finished);

    const side = document.createElement('div');
    side.className = 'cover-side';
    const title = document.createElement('h1');
    title.className = 'cover-title';
    title.textContent = 'ねこのアクション２';
    const sub = document.createElement('div');
    sub.className = 'cover-sub';
    sub.textContent = finished ? EPILOGUE : SUBTITLE;
    const heading = document.createElement('div');
    heading.append(title, sub);
    side.appendChild(heading);

    for (const entry of entries) {
      side.appendChild(chapterButton(entry, () => {
        scene.dispose();
        el.remove();
        resolve(entry.stage);
      }));
    }

    const links = document.createElement('div');
    links.className = 'cover-links';
    const touch = window.matchMedia('(pointer: coarse)').matches;
    /** 「ねこのアクション」のタイトル画面へ戻る。2本は同じシリーズで、入り口は向こうにまとめてある */
    const back = document.createElement('a');
    back.href = TITLE_URL;
    back.textContent = '１へもどる';
    links.append(
      button('思い出帖', 'link-button', () => openPanel('思い出帖', memoryBody())),
      button('遊び方', 'link-button', () => openPanel('遊び方', helpBody(touch))),
      button('設定', 'link-button', () => openPanel('設定', settingsBody(false))),
      back,
    );
    side.appendChild(links);

    el.appendChild(side);
    parent.appendChild(el);
  });
}

function chapterButton(entry: StageEntry, run: () => void): HTMLButtonElement {
  const c = CHAPTERS[entry.id];
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chapter';
  b.style.setProperty('--chapter', SPINE[entry.id] ?? '#888');
  const name = document.createElement('span');
  name.className = 'chapter-name';
  const small = document.createElement('small');
  small.textContent = c.number;
  name.append(small, c.title);
  const note = document.createElement('span');
  note.className = 'chapter-note';
  note.textContent = `${c.time}　${c.note}`;
  const sideEl = document.createElement('span');
  sideEl.className = 'chapter-side';
  if (isCleared(entry.id)) {
    const stamp = document.createElement('span');
    stamp.className = 'chapter-stamp';
    stamp.textContent = '済';
    sideEl.appendChild(stamp);
  }
  const found = c.memories.filter((m) => hasMemory(entry.id, m.id)).length;
  if (found > 0) sideEl.append(`におい ${found}／${c.memories.length}`);
  b.append(name, note, sideEl);
  b.addEventListener('click', run);
  return b;
}
