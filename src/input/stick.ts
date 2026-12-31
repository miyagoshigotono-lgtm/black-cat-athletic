import { catParams } from '../player/CatParams.ts';

/**
 * 仮想スティックの倒し具合（0〜1、可動半径に対する割合）を速さに直す曲線。
 * 歩きと走りの切り替えは無く、倒した分だけなめらかに速くなる。
 */
export const stickCurve = {
  /** 遊び：触れた所からここまでは動かない */
  deadZone: 0.18,
  /** ここから先は最大の速さ（輪のふちぎりぎりまで押し込まなくても、いちばん遠くへ跳べるように） */
  fullAt: 0.92,
  /** 遊びを抜けた瞬間の速さ [m/s] */
  startSpeed: 0.12,
  /** 曲がり具合：大きいほど、浅い所でゆっくりの幅が広い */
  power: 1.7,
};

/** 倒し具合 → 走る速さに対する割合（0〜1） */
export function stickAmount(tilt: number): number {
  const c = stickCurve;
  if (tilt <= c.deadZone) return 0;
  const t = Math.min(1, (tilt - c.deadZone) / (c.fullAt - c.deadZone));
  const start = c.startSpeed / catParams.runSpeed;
  return start + (1 - start) * t ** c.power;
}
