/**
 * スマホの画面まわり（SPEC 11章-4）。
 * - 縦向きのときは「横にしてください」を出す（表示の切り替えは CSS のメディアクエリ。タッチ主体の端末に限る）
 * - 最初に触ったとき、できる端末（Android の Chrome など）では全画面にして横向きに固定する。
 *   iPhone のブラウザはどちらもできないので、ホーム画面に追加して開いてもらう
 * - 遊んでいる間、画面が暗くならないようにする
 */
export class OrientationOverlay {
  constructor(parent: HTMLElement) {
    const el = document.createElement('div');
    el.className = 'orientation-overlay';
    el.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="21" y="8" width="22" height="40" rx="4" fill="none" stroke="currentColor" stroke-width="2" opacity=".4"/><rect x="8" y="30" width="44" height="24" rx="4" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M50 12a14 14 0 0 1 6 12m-4-3 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><div>スマホを横にしてください</div>';
    parent.appendChild(el);

    if (!window.matchMedia('(pointer: coarse)').matches) return;
    // 指を離したときでないと、全画面を頼めない
    window.addEventListener('pointerup', () => void enterFullscreen(), { once: true });
    const awake = (): void => {
      if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {});
    };
    window.addEventListener('pointerup', awake, { once: true });
    document.addEventListener('visibilitychange', awake);
  }
}

async function enterFullscreen(): Promise<void> {
  try {
    // ホーム画面から開いたときは、はじめから全画面
    if (!window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    }
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    await o?.lock?.('landscape');
  } catch {
    // できない端末では、そのままの画面で遊ぶ
  }
}
