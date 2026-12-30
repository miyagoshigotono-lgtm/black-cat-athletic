import RAPIER from '@dimforge/rapier3d-compat';
import './style.css';
import { Game } from './core/Game';
import { getStageFromUrl, STAGE_ENTRIES } from './stages';
import { showStageSelect } from './ui/StageSelect';
import { hideDoor, painted, showDoor } from './ui/Door';
import { CHAPTERS } from './story/story';

async function boot(): Promise<void> {
  // Rapier（WASM埋め込み版）は使う前に初期化が必要
  await RAPIER.init();

  const container = document.getElementById('app');
  if (!container) throw new Error('#app が見つかりません');

  // URL で指定が無ければステージ選択画面を出す（?stage=forest などなら、そのまま始める）
  const fromUrl = getStageFromUrl();
  let stage = fromUrl;
  if (!stage) {
    const chosen = showStageSelect(document.body, STAGE_ENTRIES);
    hideDoor();
    stage = await chosen;
  }
  // 話の扉を見せている間に組み立てる
  showDoor(CHAPTERS[stage.id] ?? null);
  await painted();

  const game = new Game(container, stage);
  game.start();
  hideDoor();

  if (import.meta.env.DEV) {
    (window as unknown as { game: Game }).game = game;
    // ルートの自動テスト（開発時のみ読み込む。本番ビルドには含まれない）
    const { runRouteTests } = await import('./dev/routeTests');
    (window as unknown as { runRouteTests: () => string }).runRouteTests = () => runRouteTests(game);
  }
}

boot().catch((err) => {
  console.error(err);
  const loading = document.getElementById('loading');
  loading?.classList.remove('hidden');
  if (loading) loading.textContent = `起動に失敗しました：${err instanceof Error ? err.message : String(err)}`;
});
