/**
 * 描画の品質設定。重い効果はここで切り替える（遊びの中身・当たり判定には影響しない）。
 * 選んだ値はこの端末に残す。変更は次にステージを開いたときに効く。
 */
export type QualityLevel = 'low' | 'mid' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  /** 解像度倍率の上限 */
  pixelRatio: number;
  /** 影の解像度（0 で影なし） */
  shadowSize: number;
  /** 質感テクスチャの1辺 [px] */
  textureSize: number;
  /** 毛の層の数 */
  furShells: number;
  /** 猫の体の細かさ（格子の間隔 [m]） */
  catGrid: number;
  /** 草・葉の量の割合 */
  foliage: number;
  /** ブルームと色調整 */
  post: boolean;
  /** 環境遮蔽（すき間や物の際の影） */
  ao: boolean;
  /** 演出中の被写界深度 */
  dof: boolean;
  /** 影の出ない補助灯の数の上限 */
  lamps: number;
}

const PRESETS: Record<QualityLevel, QualitySettings> = {
  low: { level: 'low', pixelRatio: 1.25, shadowSize: 0, textureSize: 256, furShells: 6, catGrid: 0.0075, foliage: 0.25, post: false, ao: false, dof: false, lamps: 2 },
  mid: { level: 'mid', pixelRatio: 1.5, shadowSize: 1024, textureSize: 256, furShells: 10, catGrid: 0.0065, foliage: 0.5, post: true, ao: false, dof: false, lamps: 3 },
  high: { level: 'high', pixelRatio: 2, shadowSize: 2048, textureSize: 512, furShells: 18, catGrid: 0.0055, foliage: 1, post: true, ao: true, dof: true, lamps: 6 },
};

export const QUALITY_LABELS: Record<QualityLevel, string> = { low: '軽い', mid: '標準', high: '高画質' };

const KEY = 'kuroneko.quality';

/** 選んだことが無い端末では「標準」から始める（内蔵GPUの PC でも 60fps 近くで動く重さ） */
export function loadQuality(): QualityLevel {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'low' || v === 'mid' || v === 'high') return v;
  } catch {
    // 読めない環境では既定値を使う
  }
  return 'mid';
}

export function saveQuality(level: QualityLevel): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    // 保存できなくても遊びには影響しない
  }
}

/** URL の ?quality=low|mid|high は確認用（保存しない） */
export function currentQuality(): QualitySettings {
  const q = new URLSearchParams(location.search).get('quality');
  if (q === 'low' || q === 'mid' || q === 'high') return PRESETS[q];
  const chosen = PRESETS[loadQuality()];
  // PC の「標準」は、素材の細かさだけ高画質と同じにする（描く速さにはほぼ響かない）
  const phone = window.matchMedia('(pointer: coarse)').matches;
  return chosen.level === 'mid' && !phone ? { ...chosen, textureSize: 512 } : chosen;
}
