import type { Chapter } from '../story/story';

/** 話の扉：ステージを組み立てている間に見せる（題・時刻・場所） */
export function showDoor(chapter: Chapter | null): void {
  const el = document.getElementById('loading');
  if (!el) return;
  el.classList.remove('hidden');
  if (!chapter) return;
  const line = (cls: string, text: string): HTMLElement => {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    return d;
  };
  el.querySelectorAll('div').forEach((d) => d.remove());
  el.append(
    line('door-number', chapter.number),
    line('door-title', chapter.title),
    line('door-place', `${chapter.time}　${chapter.place}`),
  );
}

export function hideDoor(): void {
  document.getElementById('loading')?.classList.add('hidden');
}

/** 画面に扉が出るのを待つ（この後の組み立てで、しばらく画面が止まるため） */
export function painted(): Promise<void> {
  return new Promise((done) => {
    const timer = window.setTimeout(done, 200);
    requestAnimationFrame(() => requestAnimationFrame(() => { window.clearTimeout(timer); done(); }));
  });
}
