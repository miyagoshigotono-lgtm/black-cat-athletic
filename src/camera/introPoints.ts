import type { StageDef } from '../stages/stageTypes';

/** 導入演出の道の曲がりの強さ（Catmull-Rom の tension） */
export const INTRO_TENSION = 0.4;

/**
 * 導入演出でカメラが通る点（最後の「プレイ用カメラの位置」は含まない）。
 * 演出（IntroCamera）と検算（scripts/verify-course.ts）が同じ点を使うための、three に依らない計算。
 * ゴールの上面の少し斜め上から始め、あとはステージが指定した道だけを通る。
 */
export function introPoints(goal: readonly [number, number, number], path: StageDef['introPath']): Array<[number, number, number]> {
  const [x, y, z] = goal;
  return [
    [x + 0.75, y + 0.5, z + 0.8],
    ...(path ?? [[x + 1.8, y + 1.6, z + 2.4], [x, y + 12, z]] as const).map(([a, b, c]) => [a, b, c] as [number, number, number]),
  ];
}
