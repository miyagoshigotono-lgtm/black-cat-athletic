/**
 * 重い端末で、描画の解像度を自動で下げる。
 * 端末そのものが 30fps に制限されている場合（省電力など）は、下げても速くならないので元へ戻して止める。
 */
const WINDOW = 45;
/** これより遅ければ下げる [s] */
const SLOW = 1 / 50;
const STEP = 0.82;
const MIN_SCALE = 0.55;

export class AdaptiveResolution {
  scale = 1;
  private readonly times: number[] = [];
  /** 1段下げる前の速さと倍率（効いたかどうかを見比べる） */
  private before: { time: number; scale: number } | null = null;
  private settle = 60;
  private stopped = false;

  /** 1フレームごとに呼ぶ。倍率が変わったら true */
  sample(dt: number): boolean {
    if (this.stopped || dt <= 0 || dt > 0.25) return false;
    if (this.settle > 0) { this.settle--; return false; }
    this.times.push(dt);
    if (this.times.length < WINDOW) return false;
    const time = [...this.times].sort((a, b) => a - b)[WINDOW >> 1];
    this.times.length = 0;
    if (this.before && time > this.before.time * 0.93) {
      this.scale = this.before.scale;
      this.stopped = true;
      return true;
    }
    if (time <= SLOW || this.scale * STEP < MIN_SCALE) { this.before = null; return false; }
    this.before = { time, scale: this.scale };
    this.scale *= STEP;
    this.settle = 20;
    return true;
  }
}
